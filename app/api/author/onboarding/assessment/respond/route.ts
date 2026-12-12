
import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/supabase';
import { z } from 'zod';

export const dynamic = 'force-dynamic';

// ==============================================
// 1. Request validation
// ==============================================

const assessmentResponseSchema = z
  .object({
    application_id: z.string().uuid(),

    review_id: z.string().uuid(),

    expected_application_updated_at: z
      .string()
      .datetime({ offset: true }),

    expected_review_updated_at: z
      .string()
      .datetime({ offset: true }),

    decision: z.enum([
      'accepted',
      'declined',
    ]),

    response: z
      .string()
      .trim()
      .max(10000)
      .nullable()
      .optional(),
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
    // 3. Verify author authorization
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
      profile.role !== 'author'
    ) {
      return NextResponse.json(
        {
          ok: false,
          code: 'ACCESS_DENIED',
          error: 'Author access required.',
        },
        { status: 403 }
      );
    }

    // ==============================================
    // 4. Validate the request body
    // ==============================================

    const body = await request.json().catch(() => null);

    const parsed =
      assessmentResponseSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          code: 'VALIDATION_ERROR',
          error: 'Invalid assessment response information.',

          details: parsed.error.issues.map((issue) => ({
            field: issue.path.join('.'),
            message: issue.message,
          })),
        },
        { status: 400 }
      );
    }

    const input = parsed.data;

    // Normalize optional author feedback.

    const normalizedResponse =
      input.response?.trim() || null;

    // ==============================================
    // 5. Verify application ownership
    // ==============================================

    const {
      data: existingApplication,
      error: applicationError,
    } = await db
      .from('author_onboarding_applications')
      .select(
        'id,application_number,author_id,status,updated_at'
      )
      .eq('id', input.application_id)
      .eq('author_id', user.id)
      .maybeSingle();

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
        'Author assessment application lookup failed:',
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
    // 6. Verify released assessment ownership
    // ==============================================

    const {
      data: existingAssessment,
      error: assessmentError,
    } = await db
      .from('author_onboarding_reviews')
      .select(
        'id,application_id,review_type,status,released_at,author_decision,updated_at'
      )
      .eq('id', input.review_id)
      .eq('application_id', input.application_id)
      .eq('review_type', 'assessment')
      .eq('status', 'released')
      .not('released_at', 'is', null)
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
        'Author assessment review lookup failed:',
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
    // 7. Execute the secure author response RPC
    // ==============================================

    // Preserve both original PostgreSQL timestamps.
    // Never convert them through JavaScript Date.
    //
    // The database remains the final authority for:
    //
    // - Author authorization
    // - Application ownership
    // - Assessment ownership
    // - Released assessment eligibility
    // - Application lifecycle validation
    // - Supported author decisions
    // - Duplicate decision prevention
    // - Decision reversal prevention
    // - Concurrent response protection
    // - Response normalization
    // - Timestamp synchronization
    // - Audit event recording

    const { data: application, error: rpcError } =
      await db.rpc(
        'respond_to_author_onboarding_assessment',
        {
          p_application_id:
            input.application_id,

          p_review_id:
            input.review_id,

          p_expected_application_updated_at:
            input.expected_application_updated_at,

          p_expected_review_updated_at:
            input.expected_review_updated_at,

          p_decision:
            input.decision,

          p_response:
            normalizedResponse,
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
              'This assessment is unavailable or you are not authorized to respond to it.',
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
              'The application or assessment has changed. Refresh the assessment before submitting your decision.',
          },
          { status: 409 }
        );
      }

      if (rpcError.code === 'P0001') {
        return NextResponse.json(
          {
            ok: false,
            code: 'ASSESSMENT_RESPONSE_NOT_AVAILABLE',
            error:
              'Your assessment decision could not be submitted. The assessment may no longer be awaiting a response. Refresh the application and verify its current status.',
          },
          { status: 409 }
        );
      }

      if (rpcError.code === '23505') {
        return NextResponse.json(
          {
            ok: false,
            code: 'ASSESSMENT_RESPONSE_CONFLICT',
            error:
              'An assessment response conflict occurred. Refresh the application before trying again.',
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
            code: 'INVALID_ASSESSMENT_RESPONSE',
            error:
              'The assessment response does not meet the required validation rules.',
          },
          { status: 422 }
        );
      }

      console.error(
        'Author onboarding assessment response RPC failed:',
        {
          code: rpcError.code,
        }
      );

      return NextResponse.json(
        {
          ok: false,
          code: 'ASSESSMENT_RESPONSE_FAILED',
          error:
            'Unable to submit your assessment decision.',
        },
        { status: 500 }
      );
    }

    // ==============================================
    // 9. Determine the expected application status
    // ==============================================

    const expectedApplicationStatus =
      input.decision === 'accepted'
        ? 'author_accepted'
        : 'declined';

    // ==============================================
    // 10. Validate the returned application
    // ==============================================

    if (
      !application ||
      application.id !== input.application_id ||
      application.author_id !== user.id ||
      application.status !== expectedApplicationStatus ||
      typeof application.application_number !== 'string' ||
      typeof application.updated_at !== 'string' ||
      typeof application.assessment_completed_at !== 'string' ||
      application.converted_at !== null ||
      application.project_id !== null ||
      (
        input.decision === 'accepted' &&
        (
          typeof application.accepted_at !== 'string' ||
          application.accepted_at !== application.updated_at
        )
      ) ||
      (
        input.decision === 'declined' &&
        application.accepted_at !== null
      )
    ) {
      console.error(
        'Unexpected author onboarding assessment response RPC result.'
      );

      return NextResponse.json(
        {
          ok: false,
          code: 'UNEXPECTED_RESPONSE',
          error:
            'Unable to confirm your assessment decision. Refresh the application and verify its current status before trying again.',
        },
        { status: 500 }
      );
    }

    // ==============================================
    // 11. Return the successful author decision
    // ==============================================

    // The database synchronizes the application
    // and review timestamps in one transaction.
    //
    // Return the committed decision snapshot.
    //
    // Assessment acceptance does not automatically
    // create a project or initiate a payment.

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

        assessment_completed_at:
          application.assessment_completed_at,

        accepted_at:
          application.accepted_at,

        converted_at:
          application.converted_at,

        project_id:
          application.project_id,

        review_id:
          input.review_id,

        review_status:
          'released',

        review_updated_at:
          application.updated_at,

        author_decision:
          input.decision,

        author_response:
          normalizedResponse,

        author_responded_at:
          application.updated_at,

        message:
          input.decision === 'accepted'
            ? 'Your assessment has been accepted successfully. The Legavora team can now coordinate the next steps with you.'
            : 'Your assessment decision has been recorded successfully.',
      },
      { status: 200 }
    );
  } catch {
    console.error(
      'Author onboarding assessment response endpoint failed.'
    );

    return NextResponse.json(
      {
        ok: false,
        code: 'INTERNAL_SERVER_ERROR',
        error:
          'Unable to process your assessment response.',
      },
      { status: 500 }
    );
  }
}
