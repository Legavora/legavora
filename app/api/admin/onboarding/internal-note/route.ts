
import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/supabase';
import { z } from 'zod';

export const dynamic = 'force-dynamic';

const nonZeroUuid = z.string().uuid().refine(
  (value) =>
    value !== '00000000-0000-0000-0000-000000000000',
  'A valid identifier is required.'
);

const internalNoteSchema = z
  .object({
    application_id: nonZeroUuid,

    expected_updated_at: z
      .string()
      .datetime({ offset: true }),

    request_id: nonZeroUuid,

    note: z
      .string()
      .trim()
      .min(1, 'Internal note content is required.')
      .max(
        10000,
        'Internal note must not exceed 10000 characters.'
      ),
  })
  .strict();

const validationErrors = new Set([
  'A valid application identifier is required',
  'A valid note request identifier is required',
  'A valid expected update timestamp is required',
  'Internal note content is required',
  'Internal note input is too large',
  'Internal note must not exceed 10000 characters',
  'Internal note exceeds the supported storage size',
]);

const businessErrors = new Set([
  'Application has an invalid management assignee',
  'Internal notes cannot be added in the current application status',
  'Application contains invalid note lifecycle information',
  'Application contains invalid active lifecycle information',
  'Application contains invalid assessment lifecycle information',
  'Application contains invalid acceptance lifecycle information',
]);

function respond(
  body: Record<string, unknown>,
  status: number
) {
  return NextResponse.json(body, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
    },
  });
}

export async function POST(request: Request) {
  try {
    // ==============================================
    // 1. Authenticate the current user
    // ==============================================

    const { db, user } = await currentUser();

    if (!user) {
      return respond(
        {
          ok: false,
          code: 'AUTHENTICATION_REQUIRED',
          error: 'Authentication required.',
        },
        401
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
      return respond(
        {
          ok: false,
          code: 'ACCESS_DENIED',
          error: 'Management access required.',
        },
        403
      );
    }

    // ==============================================
    // 3. Validate the request
    // ==============================================

    const body = await request.json().catch(() => null);

    const parsed = internalNoteSchema.safeParse(body);

    if (!parsed.success) {
      return respond(
        {
          ok: false,
          code: 'VALIDATION_ERROR',
          error: 'Invalid internal note information.',
          details: parsed.error.issues.map((issue) => ({
            field: issue.path.join('.'),
            message: issue.message,
          })),
        },
        400
      );
    }

    const input = parsed.data;

    // ==============================================
    // 4. Verify authorized application access
    // ==============================================

    let applicationQuery = db
      .from('author_onboarding_applications')
      .select('id,assigned_to')
      .eq('id', input.application_id);

    if (profile.role === 'manager') {
      applicationQuery = applicationQuery.eq(
        'assigned_to',
        user.id
      );
    }

    const {
      data: application,
      error: applicationError,
    } = await applicationQuery.maybeSingle();

    if (applicationError) {
      if (applicationError.code === '42501') {
        return respond(
          {
            ok: false,
            code: 'ACCESS_DENIED',
            error: 'This application is unavailable.',
          },
          403
        );
      }

      console.error(
        'Internal note application lookup failed:',
        { code: applicationError.code }
      );

      return respond(
        {
          ok: false,
          code: 'APPLICATION_LOOKUP_FAILED',
          error: 'Unable to verify the application.',
        },
        500
      );
    }

    if (!application) {
      return respond(
        {
          ok: false,
          code: 'ACCESS_DENIED',
          error: 'This application is unavailable.',
        },
        403
      );
    }

    // ==============================================
    // 5. Execute the secure internal note RPC
    // ==============================================

    // Preserve the original PostgreSQL timestamp.
    // The request identifier must be retained when
    // retrying the same logical note submission.
    //
    // The database enforces final authorization,
    // lifecycle eligibility, concurrency protection
    // and duplicate request prevention.

    const { data: event, error: rpcError } =
      await db.rpc(
        'add_author_onboarding_internal_note',
        {
          p_application_id: input.application_id,

          p_expected_updated_at:
            input.expected_updated_at,

          p_request_id: input.request_id,

          p_note: input.note,
        }
      );

    // ==============================================
    // 6. Handle controlled database errors
    // ==============================================

    if (rpcError) {
      if (rpcError.code === '42501') {
        return respond(
          {
            ok: false,
            code: 'ACCESS_DENIED',
            error:
              'The application or note request is unavailable, or you are not authorized to add this note.',
          },
          403
        );
      }

      if (
        rpcError.code === 'PT409' ||
        rpcError.code === '40001'
      ) {
        return respond(
          {
            ok: false,
            code: 'UPDATE_CONFLICT',
            error:
              'The application or note request has encountered a conflict. Refresh and verify the note history before continuing.',
          },
          409
        );
      }

      if (
        rpcError.code === 'P0001' &&
        validationErrors.has(rpcError.message)
      ) {
        return respond(
          {
            ok: false,
            code: 'VALIDATION_ERROR',
            error: rpcError.message,
          },
          422
        );
      }

      if (
        rpcError.code === 'P0001' &&
        businessErrors.has(rpcError.message)
      ) {
        return respond(
          {
            ok: false,
            code: 'INTERNAL_NOTE_NOT_AVAILABLE',
            error: rpcError.message,
          },
          409
        );
      }

      if (
        rpcError.code === '23514' ||
        rpcError.code === '22023' ||
        rpcError.code === '22021' ||
        rpcError.code === '22P02'
      ) {
        return respond(
          {
            ok: false,
            code: 'INVALID_NOTE_OPERATION',
            error:
              'The internal note does not meet the required validation rules.',
          },
          422
        );
      }

      // Never log confidential note content,
      // database details or the request payload.

      console.error(
        'Onboarding internal note RPC failed:',
        { code: rpcError.code }
      );

      return respond(
        {
          ok: false,
          code: 'INTERNAL_NOTE_FAILED',
          error:
            'Unable to confirm the internal note operation. Verify the note history before trying again.',
        },
        500
      );
    }

    // ==============================================
    // 7. Validate the returned confidential record
    // ==============================================

    const details = event?.details;

    if (
      !event ||
      event.id !== input.request_id ||
      event.application_id !== input.application_id ||
      event.actor_id !== user.id ||
      event.event_type !== 'internal_note_added' ||
      typeof event.created_at !== 'string' ||
      !details ||
      typeof details !== 'object' ||
      Array.isArray(details) ||
      details.visibility !== 'management_only' ||
      details.source !== 'management_portal' ||
      details.request_id !== input.request_id ||
      details.note !== input.note
    ) {
      console.error(
        'Unexpected onboarding internal note RPC result.'
      );

      return respond(
        {
          ok: false,
          code: 'UNEXPECTED_RESPONSE',
          error:
            'Unable to verify the saved note. Refresh the application and inspect its note history before trying again.',
        },
        500
      );
    }

    // ==============================================
    // 8. Return minimal confirmation metadata
    // ==============================================

    // HTTP 200 supports both successful creation
    // and recovery of an identical saved request.
    //
    // Do not return the full confidential event
    // details or claim the application was updated.

    return respond(
      {
        ok: true,

        application_id: event.application_id,

        note_id: event.id,

        request_id: input.request_id,

        event_type: event.event_type,

        visibility: 'management_only',

        created_at: event.created_at,

        message: 'Internal note saved successfully.',
      },
      200
    );
  } catch {
    console.error(
      'Management onboarding internal note endpoint failed.'
    );

    return respond(
      {
        ok: false,
        code: 'INTERNAL_SERVER_ERROR',
        error:
          'Unable to process the internal note request.',
      },
      500
    );
  }
}
