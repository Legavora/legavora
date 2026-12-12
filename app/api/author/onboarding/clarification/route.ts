
import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/supabase';
import { z } from 'zod';

export const dynamic = 'force-dynamic';

const clarificationResponseSchema = z
  .object({
    application_id: z.string().uuid(),

    review_id: z.string().uuid(),

    expected_application_updated_at: z
      .string()
      .datetime({ offset: true }),

    expected_review_updated_at: z
      .string()
      .datetime({ offset: true }),

    response: z
      .string()
      .trim()
      .min(1, 'A clarification response is required.')
      .max(
        10000,
        'Clarification response must not exceed 10000 characters.'
      ),
  })
  .strict();

const allowedBusinessErrors = new Set([
  'Application is not awaiting clarification',
  'Clarification has already been answered',
  'Duplicate publication formats are not allowed',
  'Duplicate distribution platforms are not allowed',
  'Undecided cannot be combined with other platforms',
  'Too many requested services',
  'Duplicate requested services are not allowed',
  'Unsure cannot be combined with other services',
]);

const allowedMissingFields = new Set([
  'author_profile',
  'author_profile_completion',
  'book_title',
  'genre',
  'book_language',
  'book_description',
  'target_audience',
  'manuscript_status',
  'publication_status',
  'publishing_objectives',
  'preferred_formats',
  'preferred_platforms',
  'budget_range',
  'requested_services',
]);

function extractMissingFields(
  details: string | null | undefined
): string[] {
  if (!details) return [];

  try {
    const parsed = JSON.parse(details);

    if (!Array.isArray(parsed?.missing_fields)) {
      return [];
    }

    return Array.from(
      new Set<string>(
        parsed.missing_fields.filter(
          (field: unknown): field is string =>
            typeof field === 'string' &&
            allowedMissingFields.has(field)
        )
      )
    );
  } catch {
    return [];
  }
}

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
    // 2. Verify author authorization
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
      profile.role !== 'author'
    ) {
      return NextResponse.json(
        {
          ok: false,
          code: 'ACCESS_DENIED',
          error:
            'Only authors can respond to onboarding clarification.',
        },
        { status: 403 }
      );
    }

    // ==============================================
    // 3. Validate request information
    // ==============================================

    const body = await request.json().catch(() => null);

    const parsed =
      clarificationResponseSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          code: 'VALIDATION_ERROR',
          error: 'Invalid clarification response information.',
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
    // 4. Execute the secure author response RPC
    // ==============================================

    // Preserve the original database timestamps.
    // JavaScript Date conversion may discard
    // PostgreSQL microsecond precision.

    const { data: application, error: rpcError } =
      await db.rpc(
        'respond_to_author_onboarding_clarification',
        {
          p_application_id: input.application_id,

          p_review_id: input.review_id,

          p_expected_application_updated_at:
            input.expected_application_updated_at,

          p_expected_review_updated_at:
            input.expected_review_updated_at,

          p_response: input.response,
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
              'This application or clarification request is unavailable.',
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
              'The application or clarification request has changed. Refresh the page before responding again.',
          },
          { status: 409 }
        );
      }

      if (
        rpcError.code === 'P0001' &&
        rpcError.message === 'Application is incomplete'
      ) {
        const missingFields = extractMissingFields(
          rpcError.details
        );

        return NextResponse.json(
          {
            ok: false,
            code: 'APPLICATION_INCOMPLETE',
            error:
              'Complete the required application information before submitting your clarification response.',
            missing_fields: missingFields,
          },
          { status: 422 }
        );
      }

      if (
        rpcError.code === 'P0001' &&
        allowedBusinessErrors.has(rpcError.message)
      ) {
        return NextResponse.json(
          {
            ok: false,
            code: 'CLARIFICATION_RESPONSE_NOT_AVAILABLE',
            error: rpcError.message,
          },
          { status: 409 }
        );
      }

      console.error(
        'Author onboarding clarification RPC failed:',
        {
          code: rpcError.code,
        }
      );

      return NextResponse.json(
        {
          ok: false,
          code: 'CLARIFICATION_RESPONSE_FAILED',
          error:
            'Unable to submit the clarification response.',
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
      application.author_id !== user.id ||
      application.status !== 'under_review'
    ) {
      console.error(
        'Unexpected author clarification RPC result.'
      );

      return NextResponse.json(
        {
          ok: false,
          code: 'UNEXPECTED_RESPONSE',
          error:
            'Unable to confirm your response. Refresh the application before trying again.',
        },
        { status: 500 }
      );
    }

    // ==============================================
    // 7. Return the successful response
    // ==============================================

    return NextResponse.json(
      {
        ok: true,

        application_id: application.id,

        application_number:
          application.application_number,

        application_status: application.status,

        application_updated_at:
          application.updated_at,

        review_id: input.review_id,

        author_decision: 'clarification_provided',

        message:
          'Your clarification response has been submitted successfully. Your application has returned to management review.',
      },
      { status: 200 }
    );
  } catch {
    console.error(
      'Author onboarding clarification endpoint failed.'
    );

    return NextResponse.json(
      {
        ok: false,
        code: 'INTERNAL_SERVER_ERROR',
        error:
          'Unable to process the clarification response.',
      },
      { status: 500 }
    );
  }
}
