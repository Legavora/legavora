
import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/supabase';
import { z } from 'zod';

export const dynamic = 'force-dynamic';

const startReviewSchema = z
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

    const parsed = startReviewSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          code: 'VALIDATION_ERROR',
          error: 'Invalid application review information.',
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
      .select('id,assigned_to,status')
      .eq('id', input.application_id);

    // Managers may only review applications
    // assigned to their authenticated account.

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
        'Onboarding review access check failed:',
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
    // 5. Execute the secure start-review RPC
    // ==============================================

    // Preserve the original PostgreSQL timestamp.
    // Do not convert it through JavaScript Date.
    //
    // The database remains responsible for final
    // authorization, assignment eligibility,
    // lifecycle transitions, concurrency protection
    // and audit recording.

    const { data: application, error: rpcError } =
      await db.rpc(
        'start_author_onboarding_review',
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
              'This application is unavailable or you are not authorized to start its review.',
          },
          { status: 403 }
        );
      }

      if (
        rpcError.code === 'PT409' ||
        rpcError.code === '40001'
      ) {
        return NextResponse.json(
          {
            ok: false,
            code: 'UPDATE_CONFLICT',
            error:
              'The application has changed. Refresh the application before starting its review.',
          },
          { status: 409 }
        );
      }

      if (rpcError.code === 'P0001') {
        return NextResponse.json(
          {
            ok: false,
            code: 'REVIEW_NOT_AVAILABLE',
            error:
              'The application review cannot be started. Verify its current status and management assignment.',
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
            code: 'INVALID_REVIEW_OPERATION',
            error:
              'The application does not meet the requirements for starting a review.',
          },
          { status: 422 }
        );
      }

      console.error(
        'Start onboarding review RPC failed:',
        {
          code: rpcError.code,
        }
      );

      return NextResponse.json(
        {
          ok: false,
          code: 'START_REVIEW_FAILED',
          error:
            'Unable to start the onboarding application review.',
        },
        { status: 500 }
      );
    }

    // ==============================================
    // 7. Validate the returned application
    // ==============================================

    if (
      !application ||
      application.id !== input.application_id ||
      application.status !== 'under_review' ||
      typeof application.updated_at !== 'string'
    ) {
      console.error(
        'Unexpected start onboarding review RPC result.'
      );

      return NextResponse.json(
        {
          ok: false,
          code: 'UNEXPECTED_RESPONSE',
          error:
            'Unable to confirm the review operation. Refresh the application and verify its current status before trying again.',
        },
        { status: 500 }
      );
    }

    // ==============================================
    // 8. Return the successful review result
    // ==============================================

    return NextResponse.json(
      {
        ok: true,

        application_id: application.id,

        application_number:
          application.application_number,

        application_status: application.status,

        assigned_to: application.assigned_to,

        application_updated_at:
          application.updated_at,

        message:
          'The onboarding application review has started successfully.',
      },
      { status: 200 }
    );
  } catch {
    console.error(
      'Management start onboarding review endpoint failed.'
    );

    return NextResponse.json(
      {
        ok: false,
        code: 'INTERNAL_SERVER_ERROR',
        error:
          'Unable to process the application review request.',
      },
      { status: 500 }
    );
  }
}
