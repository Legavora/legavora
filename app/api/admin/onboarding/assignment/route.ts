
import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/supabase';
import { z } from 'zod';

export const dynamic = 'force-dynamic';

const assignmentSchema = z
  .object({
    application_id: z.string().uuid(),

    expected_updated_at: z
      .string()
      .datetime({ offset: true }),

    assigned_to: z.string().uuid(),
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
    // 2. Verify administrator authorization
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
      profile.role !== 'admin'
    ) {
      return NextResponse.json(
        {
          ok: false,
          code: 'ACCESS_DENIED',
          error:
            'Administrator access is required to assign onboarding applications.',
        },
        { status: 403 }
      );
    }

    // ==============================================
    // 3. Validate assignment information
    // ==============================================

    const body = await request.json().catch(() => null);

    const parsed = assignmentSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          code: 'VALIDATION_ERROR',
          error: 'Invalid application assignment information.',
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
    // 4. Execute the secure assignment RPC
    // ==============================================

    // Preserve the original PostgreSQL timestamp.
    // Do not convert it through JavaScript Date.
    //
    // The database remains responsible for validating
    // application eligibility, management account
    // eligibility, authorization and audit recording.

    const { data: application, error: rpcError } =
      await db.rpc(
        'assign_author_onboarding_application',
        {
          p_application_id: input.application_id,

          p_expected_updated_at:
            input.expected_updated_at,

          p_assigned_to: input.assigned_to,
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
              'This application is unavailable or you are not authorized to assign it.',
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
              'The application has changed. Refresh the application before attempting another assignment.',
          },
          { status: 409 }
        );
      }

      if (rpcError.code === 'P0001') {
        return NextResponse.json(
          {
            ok: false,
            code: 'ASSIGNMENT_NOT_AVAILABLE',
            error:
              'The assignment could not be completed. Verify the application status and selected management account.',
          },
          { status: 409 }
        );
      }

      if (
        rpcError.code === '23503' ||
        rpcError.code === '23514' ||
        rpcError.code === '22023'
      ) {
        return NextResponse.json(
          {
            ok: false,
            code: 'INVALID_ASSIGNMENT',
            error:
              'The selected assignment does not meet the application requirements.',
          },
          { status: 422 }
        );
      }

      console.error(
        'Onboarding assignment RPC failed:',
        {
          code: rpcError.code,
        }
      );

      return NextResponse.json(
        {
          ok: false,
          code: 'ASSIGNMENT_FAILED',
          error:
            'Unable to complete the onboarding application assignment.',
        },
        { status: 500 }
      );
    }

    // ==============================================
    // 6. Validate the returned application
    // ==============================================

    if (
      !application ||
      application.id !== input.application_id ||
      application.assigned_to !== input.assigned_to ||
      typeof application.updated_at !== 'string'
    ) {
      console.error(
        'Unexpected onboarding assignment RPC result.'
      );

      return NextResponse.json(
        {
          ok: false,
          code: 'UNEXPECTED_RESPONSE',
          error:
            'Unable to confirm the assignment. Refresh the application and verify its current assignment before trying again.',
        },
        { status: 500 }
      );
    }

    // ==============================================
    // 7. Return the successful assignment result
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
          'Onboarding application assignment completed successfully.',
      },
      { status: 200 }
    );
  } catch {
    console.error(
      'Management onboarding assignment endpoint failed.'
    );

    return NextResponse.json(
      {
        ok: false,
        code: 'INTERNAL_SERVER_ERROR',
        error:
          'Unable to process the onboarding application assignment.',
      },
      { status: 500 }
    );
  }
}
