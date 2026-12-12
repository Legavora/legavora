
import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/supabase';
import { z } from 'zod';

export const dynamic = 'force-dynamic';

// ==============================================
// 1. Supported submission requirements
// ==============================================

const MISSING_FIELD_LABELS: Record<string, string> = {
  author_profile:
    'Professional author profile',

  author_profile_completion:
    'Completed professional author profile',

  book_title:
    'Book title',

  genre:
    'Book genre',

  book_language:
    'Book language',

  book_description:
    'Book description',

  target_audience:
    'Target audience',

  manuscript_status:
    'Manuscript status',

  publication_status:
    'Publication status',

  publishing_objectives:
    'Publishing objectives',

  preferred_formats:
    'Preferred publication formats',

  preferred_platforms:
    'Preferred distribution platforms',

  budget_range:
    'Indicative budget range',

  requested_services:
    'Requested professional services',
};

// ==============================================
// 2. Request validation
// ==============================================

const nonZeroUuid = z
  .string()
  .uuid()
  .refine(
    (value) =>
      value !== '00000000-0000-0000-0000-000000000000',
    {
      message:
        'A valid application identifier is required.',
    }
  );

const requestSchema = z
  .object({
    application_id: nonZeroUuid,

    expected_updated_at: z
      .string()
      .datetime({ offset: true }),
  })
  .strict();

// ==============================================
// 3. Standard error response
// ==============================================

function errorResponse(
  status: number,
  code: string,
  message: string
) {
  return NextResponse.json(
    {
      ok: false,
      code,
      message,
    },
    {
      status,
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}

// ==============================================
// 4. Parse approved missing-field information
// ==============================================

function parseMissingFields(
  details: string | null | undefined
): string[] {
  if (!details) {
    return [];
  }

  try {
    const parsed = JSON.parse(details);

    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !Array.isArray(parsed.missing_fields)
    ) {
      return [];
    }

    const approvedFields: string[] =
      parsed.missing_fields.filter(
        (field: unknown): field is string =>
          typeof field === 'string' &&
          Object.prototype.hasOwnProperty.call(
            MISSING_FIELD_LABELS,
            field
          )
      );

    return Array.from(
      new Set(approvedFields)
    );
  } catch {
    return [];
  }
}

// ==============================================
// 5. Submit author onboarding application
// ==============================================

export async function POST(request: Request) {
  try {
    // ==========================================
    // 6. Authenticate current user
    // ==========================================

    const { db, user } = await currentUser();

    if (!user) {
      return errorResponse(
        401,
        'AUTHENTICATION_REQUIRED',
        'Please sign in to submit your publishing application.'
      );
    }

    // ==========================================
    // 7. Verify author account authorization
    // ==========================================

    const {
      data: profile,
      error: profileError,
    } = await db
      .from('profiles')
      .select('id,role')
      .eq('id', user.id)
      .single();

    if (profileError || !profile) {
      return errorResponse(
        403,
        'ACCESS_DENIED',
        'Unable to verify your author account.'
      );
    }

    if (profile.role !== 'author') {
      return errorResponse(
        403,
        'ACCESS_DENIED',
        'Only authors can submit publishing applications.'
      );
    }

    // ==========================================
    // 8. Parse and validate request
    // ==========================================

    const body = await request.json().catch(
      () => null
    );

    const validation =
      requestSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json(
        {
          ok: false,

          code: 'INVALID_REQUEST',

          message:
            'Please check your application submission request.',

          details: validation.error.issues.map(
            (issue) => ({
              field: issue.path.join('.'),
              message: issue.message,
            })
          ),
        },
        {
          status: 400,
          headers: {
            'Cache-Control': 'no-store',
          },
        }
      );
    }

    const input = validation.data;

    // ==========================================
    // 9. Verify application ownership
    // ==========================================

    const {
      data: existingApplication,
      error: applicationError,
    } = await db
      .from('author_onboarding_applications')
      .select(`
        id,
        author_id,
        application_number,
        status
      `)
      .eq('id', input.application_id)
      .eq('author_id', user.id)
      .maybeSingle();

    if (applicationError) {
      if (applicationError.code === '42501') {
        return errorResponse(
          403,
          'ACCESS_DENIED',
          'The application is unavailable.'
        );
      }

      console.error(
        'Author application submission lookup failed:',
        {
          code: applicationError.code,
        }
      );

      return errorResponse(
        500,
        'APPLICATION_LOOKUP_FAILED',
        'Unable to retrieve your publishing application.'
      );
    }

    if (!existingApplication) {
      return errorResponse(
        403,
        'ACCESS_DENIED',
        'The application is unavailable.'
      );
    }

    // ==========================================
    // 10. Verify submission lifecycle
    // ==========================================

    if (
      existingApplication.status === 'submitted'
    ) {
      return errorResponse(
        409,
        'APPLICATION_ALREADY_SUBMITTED',
        'Your publishing application has already been submitted.'
      );
    }

    if (
      existingApplication.status !== 'draft'
    ) {
      return errorResponse(
        409,
        'APPLICATION_NOT_SUBMITTABLE',
        'This application cannot be submitted in its current status.'
      );
    }

    // ==========================================
    // 11. Execute authorized submission function
    // ==========================================

    // The database function performs the final
    // ownership, profile, completeness, service,
    // lifecycle and concurrency checks.
    //
    // Preserve the original timestamp exactly.
    // Do not convert it through JavaScript Date.

    const {
      data: application,
      error: submissionError,
    } = await db.rpc(
      'submit_author_onboarding_application',
      {
        p_application_id:
          input.application_id,

        p_expected_updated_at:
          input.expected_updated_at,
      }
    );

    // ==========================================
    // 12. Handle database submission errors
    // ==========================================

    if (submissionError) {
      switch (submissionError.code) {
        case '42501':
          return errorResponse(
            403,
            'ACCESS_DENIED',
            'The application is unavailable.'
          );

        case 'PT409':
        case '40001':
          return errorResponse(
            409,
            'UPDATE_CONFLICT',
            'Your application has changed. Refresh and review it before submitting again.'
          );

        case 'P0001': {
          // ====================================
          // A. Incomplete application
          // ====================================

          if (
            submissionError.message ===
            'Application is incomplete'
          ) {
            const missingFields =
              parseMissingFields(
                submissionError.details
              );

            const requiresProfileCompletion =
              missingFields.includes(
                'author_profile'
              ) ||
              missingFields.includes(
                'author_profile_completion'
              );

            return NextResponse.json(
              {
                ok: false,

                code: 'APPLICATION_INCOMPLETE',

                message:
                  'Please complete all required information before submitting your application.',

                missing_fields: missingFields,

                missing_count:
                  missingFields.length,

                missing_requirements:
                  missingFields.map((field) => ({
                    field,

                    label:
                      MISSING_FIELD_LABELS[field],
                  })),

                requires_profile_completion:
                  requiresProfileCompletion,

                requirements_available:
                  missingFields.length > 0,
              },
              {
                status: 422,
                headers: {
                  'Cache-Control': 'no-store',
                },
              }
            );
          }

          // ====================================
          // B. Duplicate submission
          // ====================================

          if (
            submissionError.message ===
            'Application has already been submitted'
          ) {
            return errorResponse(
              409,
              'APPLICATION_ALREADY_SUBMITTED',
              'Your publishing application has already been submitted.'
            );
          }

          // ====================================
          // C. Invalid lifecycle status
          // ====================================

          if (
            submissionError.message ===
            'Application cannot be submitted in its current status'
          ) {
            return errorResponse(
              409,
              'APPLICATION_NOT_SUBMITTABLE',
              'This application cannot be submitted in its current status.'
            );
          }

          // ====================================
          // D. Invalid lifecycle information
          // ====================================

          if (
            submissionError.message ===
            'Application contains invalid draft lifecycle information'
          ) {
            console.error(
              'Invalid author application lifecycle.'
            );

            return errorResponse(
              409,
              'INVALID_APPLICATION_LIFECYCLE',
              'This application requires verification before it can be submitted. Please contact support.'
            );
          }

          // ====================================
          // E. Other submission validation errors
          // ====================================

          return errorResponse(
            422,
            'SUBMISSION_VALIDATION_FAILED',
            'Your application contains information that must be corrected before submission.'
          );
        }

        case '23505':
          return errorResponse(
            409,
            'SUBMISSION_CONFLICT',
            'An application submission conflict occurred. Refresh before continuing.'
          );

        case '23514':
        case '22023':
        case '22001':
        case '22003':
        case '22007':
        case '22008':
        case '22P02':
          return errorResponse(
            422,
            'INVALID_APPLICATION_SUBMISSION',
            'Your application contains invalid information.'
          );

        default:
          console.error(
            'Author onboarding submission failed:',
            {
              code: submissionError.code,
            }
          );

          return errorResponse(
            500,
            'SUBMIT_APPLICATION_FAILED',
            'Unable to confirm your application submission. Refresh your application before trying again.'
          );
      }
    }

    // ==========================================
    // 13. Verify returned application state
    // ==========================================

    if (
      !application ||
      typeof application !== 'object' ||
      application.id !== existingApplication.id ||
      application.author_id !== user.id ||
      typeof application.application_number !==
        'string' ||
      typeof application.book_title !== 'string' ||
      application.status !== 'submitted' ||
      typeof application.submitted_at !==
        'string' ||
      typeof application.updated_at !==
        'string' ||
      application.submitted_at !==
        application.updated_at ||
      application.assigned_to !== null ||
      application.project_id !== null ||
      application.assessment_completed_at !== null ||
      application.accepted_at !== null ||
      application.converted_at !== null
    ) {
      console.error(
        'Unexpected application submission result.'
      );

      return errorResponse(
        500,
        'INVALID_SUBMISSION_RESULT',
        'Unable to confirm the submitted application state. Refresh your applications before continuing.'
      );
    }

    // ==========================================
    // 14. Return successful submission
    // ==========================================

    return NextResponse.json(
      {
        ok: true,

        application_id:
          application.id,

        application_number:
          application.application_number,

        application_status:
          application.status,

        application_updated_at:
          application.updated_at,

        book_title:
          application.book_title,

        submitted_at:
          application.submitted_at,

        assigned_to:
          application.assigned_to,

        can_edit: false,

        can_submit: false,

        awaiting_management_review: true,

        message:
          'Your publishing application has been submitted successfully and is awaiting professional review by the Legavora team.',
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch {
    // ==========================================
    // 15. Handle unexpected failures
    // ==========================================

    console.error(
      'Unexpected author application submission failure.'
    );

    return errorResponse(
      500,
      'INTERNAL_SERVER_ERROR',
      'Unable to confirm your application submission. Refresh your application before trying again.'
    );
  }
}
