
import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/supabase';
import { z } from 'zod';

export const dynamic = 'force-dynamic';

// ==============================================
// 1. Supported assessment service codes
// ==============================================

const assessmentServiceCodes = [
  'manuscript_assessment',
  'developmental_editing',
  'copyediting',
  'proofreading',
  'interior_formatting',
  'cover_design',
  'ebook_conversion',
  'audiobook_production',
  'publishing_assistance',
  'isbn_guidance',
  'amazon_kdp_setup',
  'ingramspark_setup',
  'wide_distribution',
  'book_marketing',
  'community_outreach',
  'author_branding',
  'author_website',
  'ai_marketing_automation',
  'publishing_consultation',
  'other',
] as const;

const assessmentServiceSchema = z.enum(
  assessmentServiceCodes
);

// ==============================================
// 2. Assessment changes validation
// ==============================================

const assessmentChangesSchema = z
  .object({
    assessment_summary: z
      .string()
      .trim()
      .max(10000)
      .nullable()
      .optional(),

    recommended_services: z
      .array(assessmentServiceSchema)
      .max(20)
      .refine(
        (services) =>
          new Set(services).size === services.length,
        {
          message:
            'Recommended services must not contain duplicates.',
        }
      )
      .optional(),

    recommended_roadmap: z
      .string()
      .trim()
      .max(20000)
      .nullable()
      .optional(),

    estimated_duration_weeks: z
      .number()
      .int()
      .min(1)
      .max(260)
      .nullable()
      .optional(),

    estimated_budget_min_cents: z
      .number()
      .int()
      .min(0)
      .max(1000000000)
      .nullable()
      .optional(),

    estimated_budget_max_cents: z
      .number()
      .int()
      .min(0)
      .max(1000000000)
      .nullable()
      .optional(),
  })
  .strict()
  .superRefine((changes, context) => {
    if (Object.keys(changes).length === 0) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          'At least one assessment field must be provided.',
      });
    }

    const minimum =
      changes.estimated_budget_min_cents;

    const maximum =
      changes.estimated_budget_max_cents;

    // When both budget fields are supplied,
    // validate their relationship immediately.
    //
    // When only one field is supplied, the database
    // validates it against the existing draft.

    if (
      minimum !== undefined &&
      maximum !== undefined
    ) {
      if (
        (minimum === null && maximum !== null) ||
        (minimum !== null && maximum === null)
      ) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['estimated_budget_max_cents'],
          message:
            'Both budget estimates must be provided or both must be empty.',
        });
      }

      if (
        typeof minimum === 'number' &&
        typeof maximum === 'number' &&
        maximum < minimum
      ) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['estimated_budget_max_cents'],
          message:
            'The maximum estimated budget cannot be lower than the minimum.',
        });
      }
    }
  });

// ==============================================
// 3. Request validation
// ==============================================

const updateAssessmentSchema = z
  .object({
    application_id: z.string().uuid(),

    review_id: z.string().uuid(),

    expected_updated_at: z
      .string()
      .datetime({ offset: true }),

    changes: assessmentChangesSchema,
  })
  .strict();

export async function POST(request: Request) {
  try {
    // ==============================================
    // 4. Authenticate the current user
    // ==============================================

    const { db, user } = await currentUser();

    if (!user) {
      return NextResponse.json(
        {
          ok: false,
          code: 'AUTHENTICATION_REQUIRED',
          error: 'Authentication required.',
        },
        { status: 401 }
      );
    }

    // ==============================================
    // 5. Verify management authorization
    // ==============================================

    const { data: profile, error: profileError } =
      await db
        .from('profiles')
        .select('id,role')
        .eq('id', user.id)
        .single();

    if (
      profileError ||
      !profile ||
      !['admin', 'manager'].includes(profile.role)
    ) {
      return NextResponse.json(
        {
          ok: false,
          code: 'ACCESS_DENIED',
          error: 'Management access required.',
        },
        { status: 403 }
      );
    }

    // ==============================================
    // 6. Validate the request body
    // ==============================================

    const body = await request.json().catch(() => null);

    const parsed = updateAssessmentSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          code: 'VALIDATION_ERROR',
          error: 'Invalid assessment update information.',

          details: parsed.error.issues.map((issue) => ({
            field: issue.path.join('.'),
            message: issue.message,
          })),
        },
        { status: 400 }
      );
    }

    const input = parsed.data;

    // ==============================================
    // 7. Verify authorized application access
    // ==============================================

    let applicationQuery = db
      .from('author_onboarding_applications')
      .select(
        'id,application_number,assigned_to,status,updated_at'
      )
      .eq('id', input.application_id);

    if (profile.role === 'manager') {
      applicationQuery = applicationQuery.eq(
        'assigned_to',
        user.id
      );
    }

    const {
      data: existingApplication,
      error: applicationError,
    } = await applicationQuery.maybeSingle();

    if (applicationError) {
      if (applicationError.code === '42501') {
        return NextResponse.json(
          {
            ok: false,
            code: 'ACCESS_DENIED',
            error: 'This application is unavailable.',
          },
          { status: 403 }
        );
      }

      console.error(
        'Assessment update application lookup failed:',
        {
          code: applicationError.code,
        }
      );

      return NextResponse.json(
        {
          ok: false,
          code: 'APPLICATION_LOOKUP_FAILED',
          error: 'Unable to verify the application.',
        },
        { status: 500 }
      );
    }

    if (!existingApplication) {
      return NextResponse.json(
        {
          ok: false,
          code: 'ACCESS_DENIED',
          error: 'This application is unavailable.',
        },
        { status: 403 }
      );
    }

    // ==============================================
    // 8. Verify the assessment belongs to the
    //    authorized application
    // ==============================================

    const {
      data: existingAssessment,
      error: assessmentError,
    } = await db
      .from('author_onboarding_reviews')
      .select(
        'id,application_id,review_type,status,updated_at'
      )
      .eq('id', input.review_id)
      .eq('application_id', input.application_id)
      .eq('review_type', 'assessment')
      .maybeSingle();

    if (assessmentError) {
      if (assessmentError.code === '42501') {
        return NextResponse.json(
          {
            ok: false,
            code: 'ACCESS_DENIED',
            error: 'This assessment is unavailable.',
          },
          { status: 403 }
        );
      }

      console.error(
        'Assessment update review lookup failed:',
        {
          code: assessmentError.code,
        }
      );

      return NextResponse.json(
        {
          ok: false,
          code: 'ASSESSMENT_LOOKUP_FAILED',
          error: 'Unable to verify the assessment.',
        },
        { status: 500 }
      );
    }

    if (!existingAssessment) {
      return NextResponse.json(
        {
          ok: false,
          code: 'ACCESS_DENIED',
          error: 'This assessment is unavailable.',
        },
        { status: 403 }
      );
    }

    // ==============================================
    // 9. Execute the secure assessment update RPC
    // ==============================================

    // Preserve the original PostgreSQL timestamp.
    //
    // The database remains the final authority for:
    //
    // - Management authorization
    // - Assignment eligibility
    // - Draft assessment restrictions
    // - Application lifecycle restrictions
    // - Allowed assessment fields
    // - Budget consistency
    // - Recommended service validation
    // - Concurrent update protection
    // - Timestamp synchronization
    // - Audit event recording
    // - No-op update handling

    const { data: assessment, error: rpcError } =
      await db.rpc(
        'update_author_onboarding_assessment',
        {
          p_review_id: input.review_id,

          p_expected_updated_at:
            input.expected_updated_at,

          p_changes: input.changes,
        }
      );

    // ==============================================
    // 10. Handle controlled database errors
    // ==============================================

    if (rpcError) {
      if (rpcError.code === '42501') {
        return NextResponse.json(
          {
            ok: false,
            code: 'ACCESS_DENIED',
            error:
              'This assessment is unavailable or you are not authorized to update it.',
          },
          { status: 403 }
        );
      }

      if (rpcError.code === 'PT409' || rpcError.code === '40001') {
        return NextResponse.json(
          {
            ok: false,
            code: 'UPDATE_CONFLICT',
            error:
              'The assessment has changed. Refresh the application before saving your changes.',
          },
          { status: 409 }
        );
      }

      if (rpcError.code === 'P0001') {
        return NextResponse.json(
          {
            ok: false,
            code: 'ASSESSMENT_UPDATE_NOT_AVAILABLE',
            error:
              'The assessment could not be updated. Verify its current status, management assignment and assessment information.',
          },
          { status: 409 }
        );
      }

      if (rpcError.code === '23505') {
        return NextResponse.json(
          {
            ok: false,
            code: 'ASSESSMENT_CONFLICT',
            error:
              'An assessment conflict occurred. Refresh the application before trying again.',
          },
          { status: 409 }
        );
      }

      if (
        rpcError.code === '23514' ||
        rpcError.code === '22023' ||
        rpcError.code === '22003' ||
        rpcError.code === '22P02'
      ) {
        return NextResponse.json(
          {
            ok: false,
            code: 'INVALID_ASSESSMENT_OPERATION',
            error:
              'The assessment information does not meet the required validation rules.',
          },
          { status: 422 }
        );
      }

      console.error(
        'Update onboarding assessment RPC failed:',
        {
          code: rpcError.code,
        }
      );

      return NextResponse.json(
        {
          ok: false,
          code: 'UPDATE_ASSESSMENT_FAILED',
          error:
            'Unable to update the onboarding assessment.',
        },
        { status: 500 }
      );
    }

    // ==============================================
    // 11. Validate the returned assessment
    // ==============================================

    if (
      !assessment ||
      assessment.id !== input.review_id ||
      assessment.application_id !== input.application_id ||
      assessment.review_type !== 'assessment' ||
      assessment.status !== 'draft' ||
      typeof assessment.reviewer_id !== 'string' ||
      typeof assessment.version_number !== 'number' ||
      !Number.isInteger(assessment.version_number) ||
      assessment.version_number < 1 ||
      typeof assessment.created_at !== 'string' ||
      typeof assessment.updated_at !== 'string' ||
      !Array.isArray(assessment.recommended_services) ||
      assessment.released_at !== null ||
      assessment.author_decision !== null ||
      assessment.currency !== 'USD'
    ) {
      console.error(
        'Unexpected update onboarding assessment RPC result.'
      );

      return NextResponse.json(
        {
          ok: false,
          code: 'UNEXPECTED_RESPONSE',
          error:
            'Unable to confirm the assessment update. Refresh the application and verify the saved information before trying again.',
        },
        { status: 500 }
      );
    }

    // ==============================================
    // 12. Verify the current application version
    // ==============================================

    // A no-op assessment update may leave the
    // application and review timestamps different.
    //
    // Read the current application timestamp instead
    // of assuming that both versions are identical.

    let updatedApplicationQuery = db
      .from('author_onboarding_applications')
      .select(
        'id,application_number,status,assigned_to,updated_at'
      )
      .eq('id', input.application_id);

    if (profile.role === 'manager') {
      updatedApplicationQuery =
        updatedApplicationQuery.eq(
          'assigned_to',
          user.id
        );
    }

    const {
      data: updatedApplication,
      error: updatedApplicationError,
    } = await updatedApplicationQuery.maybeSingle();

    if (
      updatedApplicationError ||
      !updatedApplication ||
      updatedApplication.status !== 'under_review' ||
      typeof updatedApplication.updated_at !== 'string'
    ) {
      console.error(
        'Unable to verify application version after assessment update.',
        {
          code: updatedApplicationError?.code,
        }
      );

      return NextResponse.json(
        {
          ok: false,
          code: 'APPLICATION_REFRESH_REQUIRED',
          error:
            'The assessment update was processed, but the current application version could not be confirmed. Refresh the application before continuing.',
        },
        { status: 409 }
      );
    }

    // ==============================================
    // 13. Return the successful assessment result
    // ==============================================

    return NextResponse.json(
      {
        ok: true,

        application_id: assessment.application_id,

        application_number:
          updatedApplication.application_number,

        application_status:
          updatedApplication.status,

        assigned_to:
          updatedApplication.assigned_to,

        application_updated_at:
          updatedApplication.updated_at,

        review_id: assessment.id,

        reviewer_id: assessment.reviewer_id,

        review_type: assessment.review_type,

        review_status: assessment.status,

        version_number: assessment.version_number,

        assessment_summary:
          assessment.assessment_summary,

        recommended_services:
          assessment.recommended_services,

        recommended_roadmap:
          assessment.recommended_roadmap,

        estimated_duration_weeks:
          assessment.estimated_duration_weeks,

        estimated_budget_min_cents:
          assessment.estimated_budget_min_cents,

        estimated_budget_max_cents:
          assessment.estimated_budget_max_cents,

        currency: assessment.currency,

        review_created_at:
          assessment.created_at,

        review_updated_at:
          assessment.updated_at,

        message:
          'The onboarding assessment draft has been saved successfully.',
      },
      { status: 200 }
    );
  } catch {
    console.error(
      'Management update onboarding assessment endpoint failed.'
    );

    return NextResponse.json(
      {
        ok: false,
        code: 'INTERNAL_SERVER_ERROR',
        error:
          'Unable to process the assessment update request.',
      },
      { status: 500 }
    );
  }
}
