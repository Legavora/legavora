
import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/supabase';
import { z } from 'zod';

export const dynamic = 'force-dynamic';

// ==============================================
// 1. Request validation
// ==============================================

const releaseAssessmentSchema = z
  .object({
    application_id: z.string().uuid(),

    review_id: z.string().uuid(),

    expected_application_updated_at: z
      .string()
      .datetime({ offset: true }),

    expected_review_updated_at: z
      .string()
      .datetime({ offset: true }),
  })
  .strict();

export async function POST(request: Request) {
  try {
    // ==============================================
    // 2. Authenticate the current user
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
    // 3. Verify management authorization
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
    // 4. Validate the request body
    // ==============================================

    const body = await request.json().catch(() => null);

    const parsed = releaseAssessmentSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          code: 'VALIDATION_ERROR',
          error: 'Invalid assessment release information.',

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
    // 5. Verify authorized application access
    // ==============================================

    let applicationQuery = db
      .from('author_onboarding_applications')
      .select(
        'id,application_number,assigned_to,status,updated_at'
      )
      .eq('id', input.application_id);

    // Managers may only release assessments for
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
        'Assessment release application lookup failed:',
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
    // 6. Verify assessment ownership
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
        'Assessment release review lookup failed:',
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
    // 7. Execute the secure assessment release RPC
    // ==============================================

    // Preserve both original PostgreSQL timestamps.
    // Never convert them through JavaScript Date.
    //
    // The database remains the final authority for:
    //
    // - Management authorization
    // - Assignment eligibility
    // - Application lifecycle validation
    // - Assessment completeness
    // - Draft assessment restrictions
    // - Outstanding clarification protection
    // - Concurrent release protection
    // - Previous clarification supersession
    // - Application status transition
    // - Assessment visibility
    // - Timestamp synchronization
    // - Audit event recording

    const { data: assessment, error: rpcError } =
      await db.rpc(
        'release_author_onboarding_assessment',
        {
          p_application_id:
            input.application_id,

          p_review_id:
            input.review_id,

          p_expected_application_updated_at:
            input.expected_application_updated_at,

          p_expected_review_updated_at:
            input.expected_review_updated_at,
        }
      );

    // ==============================================
    // 8. Handle controlled database errors
    // ==============================================

    if (rpcError) {
      if (rpcError.code === '42501') {
        return NextResponse.json(
          {
            ok: false,
            code: 'ACCESS_DENIED',
            error:
              'This assessment is unavailable or you are not authorized to release it.',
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
              'The application or assessment has changed. Refresh the application before releasing the assessment.',
          },
          { status: 409 }
        );
      }

      if (rpcError.code === 'P0001') {
        return NextResponse.json(
          {
            ok: false,
            code: 'ASSESSMENT_RELEASE_NOT_AVAILABLE',
            error:
              'The assessment cannot be released. Verify that the assessment is complete, the application is under review, and all clarification requests have been resolved.',
          },
          { status: 409 }
        );
      }

      if (rpcError.code === '23505') {
        return NextResponse.json(
          {
            ok: false,
            code: 'ASSESSMENT_RELEASE_CONFLICT',
            error:
              'An assessment release conflict occurred. Refresh the application before trying again.',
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
              'The assessment does not meet the required release conditions.',
          },
          { status: 422 }
        );
      }

      console.error(
        'Release onboarding assessment RPC failed:',
        {
          code: rpcError.code,
        }
      );

      return NextResponse.json(
        {
          ok: false,
          code: 'RELEASE_ASSESSMENT_FAILED',
          error:
            'Unable to release the onboarding assessment.',
        },
        { status: 500 }
      );
    }

    // ==============================================
    // 9. Validate the returned released assessment
    // ==============================================

    if (
      !assessment ||
      assessment.id !== input.review_id ||
      assessment.application_id !== input.application_id ||
      assessment.review_type !== 'assessment' ||
      assessment.status !== 'released' ||
      typeof assessment.reviewer_id !== 'string' ||
      typeof assessment.version_number !== 'number' ||
      !Number.isInteger(assessment.version_number) ||
      assessment.version_number < 1 ||
      typeof assessment.assessment_summary !== 'string' ||
      assessment.assessment_summary.trim().length === 0 ||
      typeof assessment.recommended_roadmap !== 'string' ||
      assessment.recommended_roadmap.trim().length === 0 ||
      !Array.isArray(assessment.recommended_services) ||
      assessment.recommended_services.length === 0 ||
      typeof assessment.created_at !== 'string' ||
      typeof assessment.released_at !== 'string' ||
      typeof assessment.updated_at !== 'string' ||
      assessment.released_at !== assessment.updated_at ||
      assessment.author_decision !== null ||
      assessment.author_response !== null ||
      assessment.author_responded_at !== null ||
      assessment.clarification_questions !== null ||
      assessment.currency !== 'USD'
    ) {
      console.error(
        'Unexpected release onboarding assessment RPC result.'
      );

      return NextResponse.json(
        {
          ok: false,
          code: 'UNEXPECTED_RESPONSE',
          error:
            'Unable to confirm assessment release. Refresh the application and verify its current assessment status before trying again.',
        },
        { status: 500 }
      );
    }

    // ==============================================
    // 10. Return the successful release result
    // ==============================================

    // The release RPC synchronizes the application
    // and assessment timestamps in one transaction.
    //
    // Return the committed release snapshot.
    // A subsequent author decision may change the
    // application after this transaction completes.

    return NextResponse.json(
      {
        ok: true,

        application_id:
          assessment.application_id,

        application_number:
          existingApplication.application_number,

        application_status:
          'assessment_completed',

        application_updated_at:
          assessment.updated_at,

        assessment_completed_at:
          assessment.released_at,

        review_id:
          assessment.id,

        reviewer_id:
          assessment.reviewer_id,

        review_type:
          assessment.review_type,

        review_status:
          assessment.status,

        version_number:
          assessment.version_number,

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

        currency:
          assessment.currency,

        review_created_at:
          assessment.created_at,

        review_updated_at:
          assessment.updated_at,

        released_at:
          assessment.released_at,

        author_decision:
          assessment.author_decision,

        author_response:
          assessment.author_response,

        author_responded_at:
          assessment.author_responded_at,

        message:
          'The onboarding assessment has been released successfully and is now available for the author to review.',
      },
      { status: 200 }
    );
  } catch {
    console.error(
      'Management release onboarding assessment endpoint failed.'
    );

    return NextResponse.json(
      {
        ok: false,
        code: 'INTERNAL_SERVER_ERROR',
        error:
          'Unable to process the assessment release request.',
      },
      { status: 500 }
    );
  }
}
