
import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/supabase';
import { z } from 'zod';

export const dynamic = 'force-dynamic';

// ==============================================
// Request validation
// ==============================================

const createAssessmentSchema = z
  .object({
    application_id: z.string().uuid(),

    expected_updated_at: z
      .string()
      .datetime({ offset: true }),
  })
  .strict();

export async function POST(request: Request) {
  try {
    // ==============================================
    // 1. Authenticate the current user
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
    // 2. Verify management authorization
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
    // 3. Validate the request body
    // ==============================================

    const body = await request.json().catch(() => null);

    const parsed = createAssessmentSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          code: 'VALIDATION_ERROR',
          error: 'Invalid assessment creation information.',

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
    // 4. Verify authorized application access
    // ==============================================

    let applicationQuery = db
      .from('author_onboarding_applications')
      .select('id,application_number,assigned_to,status')
      .eq('id', input.application_id);

    // Managers may only create assessments for
    // applications assigned to their own account.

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
        'Assessment application access check failed:',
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
    // 5. Execute the secure assessment creation RPC
    // ==============================================

    // Preserve the original PostgreSQL timestamp.
    // Do not convert it through JavaScript Date.
    //
    // The database remains the final authority for:
    //
    // - Management authorization
    // - Assignment eligibility
    // - Application lifecycle validation
    // - Duplicate draft prevention
    // - Assessment version allocation
    // - Concurrent request protection
    // - Timestamp synchronization
    // - Audit event recording

    const { data: assessment, error: rpcError } =
      await db.rpc(
        'create_author_onboarding_assessment',
        {
          p_application_id: input.application_id,

          p_expected_updated_at:
            input.expected_updated_at,
        }
      );

    // ==============================================
    // 6. Handle controlled database errors
    // ==============================================

    if (rpcError) {
      if (rpcError.code === '42501') {
        return NextResponse.json(
          {
            ok: false,
            code: 'ACCESS_DENIED',
            error:
              'This application is unavailable or you are not authorized to create its assessment.',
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
              'The application has changed. Refresh the application before creating an assessment.',
          },
          { status: 409 }
        );
      }

      if (rpcError.code === 'P0001') {
        return NextResponse.json(
          {
            ok: false,
            code: 'ASSESSMENT_NOT_AVAILABLE',
            error:
              'An assessment cannot be created. Verify the application status, management assignment and existing assessment drafts.',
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
              'An assessment creation conflict occurred. Refresh the application before trying again.',
          },
          { status: 409 }
        );
      }

      if (
        rpcError.code === '23514' ||
        rpcError.code === '22023'
      ) {
        return NextResponse.json(
          {
            ok: false,
            code: 'INVALID_ASSESSMENT_OPERATION',
            error:
              'The application does not meet the requirements for assessment creation.',
          },
          { status: 422 }
        );
      }

      console.error(
        'Create onboarding assessment RPC failed:',
        {
          code: rpcError.code,
        }
      );

      return NextResponse.json(
        {
          ok: false,
          code: 'CREATE_ASSESSMENT_FAILED',
          error:
            'Unable to create the onboarding assessment.',
        },
        { status: 500 }
      );
    }

    // ==============================================
    // 7. Validate the returned assessment
    // ==============================================

    if (
      !assessment ||
      typeof assessment.id !== 'string' ||
      assessment.application_id !== input.application_id ||
      assessment.reviewer_id !== user.id ||
      assessment.review_type !== 'assessment' ||
      assessment.status !== 'draft' ||
      typeof assessment.version_number !== 'number' ||
      !Number.isInteger(assessment.version_number) ||
      assessment.version_number < 1 ||
      typeof assessment.created_at !== 'string' ||
      typeof assessment.updated_at !== 'string' ||
      assessment.released_at !== null ||
      assessment.author_decision !== null ||
      assessment.currency !== 'USD'
    ) {
      console.error(
        'Unexpected create onboarding assessment RPC result.'
      );

      return NextResponse.json(
        {
          ok: false,
          code: 'UNEXPECTED_RESPONSE',
          error:
            'Unable to confirm assessment creation. Refresh the application and verify its assessment history before trying again.',
        },
        { status: 500 }
      );
    }

    // ==============================================
    // 8. Return the successful assessment result
    // ==============================================

    // The assessment creation RPC synchronizes the
    // application and review updated_at timestamps.
    //
    // Returning both versions allows subsequent
    // operations to preserve concurrency protection.

    return NextResponse.json(
      {
        ok: true,

        application_id: assessment.application_id,

        application_number:
          existingApplication.application_number,

        application_status: 'under_review',

        application_updated_at:
          assessment.updated_at,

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

        review_created_at: assessment.created_at,

        review_updated_at: assessment.updated_at,

        message:
          'The onboarding assessment draft has been created successfully.',
      },
      { status: 201 }
    );
  } catch {
    console.error(
      'Management create onboarding assessment endpoint failed.'
    );

    return NextResponse.json(
      {
        ok: false,
        code: 'INTERNAL_SERVER_ERROR',
        error:
          'Unable to process the assessment creation request.',
      },
      { status: 500 }
    );
  }
}
