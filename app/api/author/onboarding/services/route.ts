
import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/supabase';
import { z } from 'zod';

export const dynamic = 'force-dynamic';

// ==============================================
// 1. Supported professional services
// ==============================================

const SERVICE_CODES = [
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
  'unsure',
] as const;

const SERVICE_PRIORITIES = [
  'low',
  'normal',
  'high',
  'essential',
] as const;

// ==============================================
// 2. Application identifier validation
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

// ==============================================
// 3. Individual service validation
// ==============================================

const serviceSchema = z
  .object({
    service_code: z.enum(SERVICE_CODES),

    priority: z
      .enum(SERVICE_PRIORITIES)
      .default('normal'),

    author_notes: z
      .string()
      .trim()
      .max(5000)
      .nullable()
      .optional(),
  })
  .strict();

// ==============================================
// 4. Complete service selection validation
// ==============================================

const servicesSchema = z
  .array(serviceSchema)
  .max(SERVICE_CODES.length)
  .superRefine((services, context) => {
    const selectedCodes = new Set<string>();

    services.forEach((service, index) => {
      if (
        selectedCodes.has(service.service_code)
      ) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: [index, 'service_code'],
          message:
            'Duplicate requested services are not allowed.',
        });
      }

      selectedCodes.add(service.service_code);
    });

    if (
      selectedCodes.has('unsure') &&
      services.length > 1
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          'Unsure cannot be combined with other requested services.',
      });
    }
  });

const requestSchema = z
  .object({
    application_id: nonZeroUuid,

    expected_updated_at: z
      .string()
      .datetime({ offset: true }),

    services: servicesSchema,
  })
  .strict();

// ==============================================
// 5. Standard error response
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
// 6. Save requested professional services
// ==============================================

export async function POST(request: Request) {
  try {
    // ==========================================
    // 7. Authenticate current user
    // ==========================================

    const { db, user } = await currentUser();

    if (!user) {
      return errorResponse(
        401,
        'AUTHENTICATION_REQUIRED',
        'Please sign in to manage your requested professional services.'
      );
    }

    // ==========================================
    // 8. Verify author account authorization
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
        'Only authors can manage requested professional services.'
      );
    }

    // ==========================================
    // 9. Parse and validate request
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
            'Please check your requested professional services.',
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
    // 10. Verify application ownership
    // ==========================================

    const {
      data: existingApplication,
      error: applicationError,
    } = await db
      .from('author_onboarding_applications')
      .select('id,author_id,status')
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
        'Author service application lookup failed:',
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
    // 11. Verify editable application status
    // ==========================================

    if (
      existingApplication.status !== 'draft' &&
      existingApplication.status !==
        'clarification_required'
    ) {
      return errorResponse(
        409,
        'SERVICES_NOT_EDITABLE',
        'Requested services cannot be edited in the current application status.'
      );
    }

    // ==========================================
    // 12. Normalize requested services
    // ==========================================

    const normalizedServices =
      input.services.map((service) => ({
        service_code: service.service_code,

        priority: service.priority,

        author_notes:
          service.author_notes?.trim() || null,
      }));

    // An empty array is permitted while drafting.
    // The submission function requires at least
    // one requested service before submission.
    //
    // The complete service selection is supplied
    // to the database, not an incremental patch.

    // ==========================================
    // 13. Execute authorized database function
    // ==========================================

    const {
      data: application,
      error: servicesError,
    } = await db.rpc(
      'save_author_onboarding_services',
      {
        p_application_id: input.application_id,

        p_expected_updated_at:
          input.expected_updated_at,

        p_services: normalizedServices,
      }
    );

    // ==========================================
    // 14. Handle database errors
    // ==========================================

    if (servicesError) {
      switch (servicesError.code) {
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
            'Your application has changed. Refresh before saving your requested services again.'
          );

        case 'P0001':
          if (
            servicesError.message ===
            'Requested services cannot be edited in the current application status'
          ) {
            return errorResponse(
              409,
              'SERVICES_NOT_EDITABLE',
              'Requested services cannot be edited in the current application status.'
            );
          }

          return errorResponse(
            422,
            'INVALID_REQUESTED_SERVICES',
            'The supplied professional service selections could not be accepted.'
          );

        case '23505':
          return errorResponse(
            409,
            'SERVICE_SELECTION_CONFLICT',
            'A service selection conflict occurred. Refresh before continuing.'
          );

        case '23514':
        case '22023':
        case '22001':
        case '22003':
        case '22P02':
          return errorResponse(
            422,
            'INVALID_REQUESTED_SERVICES',
            'One or more requested services contain invalid information.'
          );

        default:
          console.error(
            'Author onboarding service update failed:',
            {
              code: servicesError.code,
            }
          );

          return errorResponse(
            500,
            'SAVE_SERVICES_FAILED',
            'Unable to confirm your service selections. Refresh before trying again.'
          );
      }
    }

    // ==========================================
    // 15. Validate returned application
    // ==========================================

    if (
      !application ||
      typeof application !== 'object' ||
      application.id !== existingApplication.id ||
      application.author_id !== user.id ||
      typeof application.application_number !==
        'string' ||
      typeof application.updated_at !== 'string' ||
      ![
        'draft',
        'clarification_required',
      ].includes(application.status)
    ) {
      console.error(
        'Unexpected onboarding service update result.'
      );

      return errorResponse(
        500,
        'INVALID_SERVICES_RESULT',
        'Unable to confirm the saved service selections. Refresh before continuing.'
      );
    }

    // ==========================================
    // 16. Return successful service selection
    // ==========================================

    // The application timestamp comes directly
    // from the database function.
    //
    // The service selection below represents
    // the normalized request accepted by the
    // database, not a separate database read.

    return NextResponse.json(
      {
        ok: true,

        application_id: application.id,

        application_number:
          application.application_number,

        application_status: application.status,

        application_updated_at:
          application.updated_at,

        requested_service_count:
          normalizedServices.length,

        requested_services:
          normalizedServices,

        can_edit: true,

        message:
          normalizedServices.length === 0
            ? 'Your requested service selections have been cleared.'
            : 'Your requested professional services have been saved successfully.',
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
    // 17. Handle unexpected failures
    // ==========================================

    console.error(
      'Unexpected author onboarding service update failure.'
    );

    return errorResponse(
      500,
      'INTERNAL_SERVER_ERROR',
      'Unable to confirm your requested services. Refresh before trying again.'
    );
  }
}
