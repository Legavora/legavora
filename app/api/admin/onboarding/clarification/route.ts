
import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/supabase';
import { z } from 'zod';

export const dynamic = 'force-dynamic';

const clarificationSchema = z
  .object({
    application_id: z.string().uuid(),

    expected_updated_at: z
      .string()
      .datetime({ offset: true }),

    questions: z
      .string()
      .trim()
      .min(1, 'Clarification questions are required.')
      .max(
        10000,
        'Clarification questions must not exceed 10000 characters.'
      ),
  })
  .strict();

const allowedBusinessErrors = new Set([
  'Application must be assigned before clarification can be requested',
  'Application must have an eligible management assignee',
  'An outstanding clarification request already exists',
  'Clarification cannot be requested in the current application status',
  'An active assessment release prevents clarification',
  'The previous clarification request has not been completed',
  'An unfinished clarification record already exists',
  'Review version limit has been reached',
]);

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
        .select('role')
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
          error: 'Management access required.',
        },
        { status: 403 }
      );
    }

    // ==============================================
    // 3. Validate the request body
    // ==============================================

    const body = await request.json().catch(() => null);

    const parsed = clarificationSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Invalid clarification request information.',
          code: 'VALIDATION_ERROR',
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
    // 4. Execute the secure clarification RPC
    // ==============================================

    // Preserve the original database timestamp.
    // Do not convert it through JavaScript Date,
    // which may discard microsecond precision.

    const { data: review, error: rpcError } =
      await db.rpc(
        'request_author_onboarding_clarification',
        {
          p_application_id: input.application_id,
          p_expected_updated_at: input.expected_updated_at,
          p_questions: input.questions,
        }
      );

    // ==============================================
    // 5. Handle controlled database errors
    // ==============================================

    if (rpcError) {
      if (rpcError.code === '42501') {
        return NextResponse.json(
          {
            ok: false,
            code: 'ACCESS_DENIED',
            error:
              'You are not authorized to request clarification for this application.',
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
              'The application has changed. Refresh the page before requesting clarification again.',
          },
          { status: 409 }
        );
      }

      if (
        rpcError.code === 'P0001' &&
        allowedBusinessErrors.has(rpcError.message)
      ) {
        return NextResponse.json(
          {
            ok: false,
            code: 'CLARIFICATION_NOT_AVAILABLE',
            error: rpcError.message,
          },
          { status: 409 }
        );
      }

      console.error(
        'Onboarding clarification RPC failed:',
        {
          code: rpcError.code,
        }
      );

      return NextResponse.json(
        {
          ok: false,
          code: 'CLARIFICATION_REQUEST_FAILED',
          error:
            'Unable to request onboarding clarification.',
        },
        { status: 500 }
      );
    }

    // ==============================================
    // 6. Validate the returned clarification record
    // ==============================================

    if (
      !review ||
      !review.id ||
      review.application_id !== input.application_id ||
      review.review_type !== 'clarification_request' ||
      review.status !== 'released'
    ) {
      console.error(
        'Unexpected onboarding clarification RPC result.'
      );

      return NextResponse.json(
        {
          ok: false,
          code: 'UNEXPECTED_RESPONSE',
          error:
            'Unable to confirm the clarification request. Refresh the application before trying again.',
        },
        { status: 500 }
      );
    }

    // ==============================================
    // 7. Return the successful clarification result
    // ==============================================

    return NextResponse.json(
      {
        ok: true,

        application_id: review.application_id,
        application_status: 'clarification_required',

        review_id: review.id,
        review_type: review.review_type,
        review_status: review.status,
        version_number: review.version_number,

        released_at: review.released_at,
        review_updated_at: review.updated_at,

        message:
          'Clarification request released successfully.',
      },
      { status: 201 }
    );
  } catch {
    console.error(
      'Management onboarding clarification endpoint failed.'
    );

    return NextResponse.json(
      {
        ok: false,
        code: 'INTERNAL_SERVER_ERROR',
        error:
          'Unable to process the clarification request.',
      },
      { status: 500 }
    );
  }
}
