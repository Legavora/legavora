
import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/supabase';
import { z } from 'zod';

export const dynamic = 'force-dynamic';

// ==============================================
// 1. Request validation
// ==============================================

const nonZeroUuid = z
  .string()
  .uuid()
  .refine(
    (value) =>
      value !== '00000000-0000-0000-0000-000000000000',
    {
      message: 'A valid request identifier is required.',
    }
  );

const requestSchema = z
  .object({
    request_id: nonZeroUuid,

    book_title: z
      .string()
      .trim()
      .min(1, 'Book title is required.')
      .max(250),

    subtitle: z
      .string()
      .trim()
      .max(250)
      .nullable()
      .optional(),

    genre: z
      .string()
      .trim()
      .max(150)
      .nullable()
      .optional(),

    book_language: z
      .string()
      .trim()
      .max(35)
      .refine(
        (value) =>
          value === '' ||
          /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(value),
        {
          message: 'Invalid book language code.',
        }
      )
      .nullable()
      .optional(),
  })
  .strict();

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
// 2. Create author onboarding application
// ==============================================

export async function POST(request: Request) {
  try {
    // ==========================================
    // 3. Authenticate current user
    // ==========================================

    const { db, user } = await currentUser();

    if (!user) {
      return errorResponse(
        401,
        'AUTHENTICATION_REQUIRED',
        'Please sign in to create a publishing application.'
      );
    }

    // ==========================================
    // 4. Verify author account role
    // ==========================================

    const { data: profile, error: profileError } =
      await db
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
        'Only authors can create publishing applications.'
      );
    }

    // ==========================================
    // 5. Parse and validate request
    // ==========================================

    const body = await request.json().catch(() => null);

    const validation = requestSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json(
        {
          ok: false,
          code: 'INVALID_REQUEST',
          message: 'Please check the application information.',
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

    const normalizedSubtitle =
      input.subtitle?.trim() || null;

    const normalizedGenre =
      input.genre?.trim() || null;

    const normalizedLanguage =
      input.book_language?.trim() || null;

    // ==========================================
    // 6. Create or recover the application
    // ==========================================

    // The request identifier must remain stable
    // when retrying the same creation operation.
    //
    // The database function is authoritative for
    // ownership, role checks and duplicate prevention.

    const {
      data: applicationId,
      error: creationError,
    } = await db.rpc(
      'create_author_onboarding_application',
      {
        p_request_id: input.request_id,
        p_book_title: input.book_title,
        p_subtitle: normalizedSubtitle,
        p_genre: normalizedGenre,
        p_book_language: normalizedLanguage,
      }
    );

    // ==========================================
    // 7. Handle database errors
    // ==========================================

    if (creationError) {
      switch (creationError.code) {
        case '42501':
          return errorResponse(
            403,
            'ACCESS_DENIED',
            'The application request is unavailable.'
          );

        case 'PT409':
        case '40001':
          return errorResponse(
            409,
            'CREATION_CONFLICT',
            'Application creation encountered a conflict. Retry using the same request identifier.'
          );

        case '23505':
          return errorResponse(
            409,
            'APPLICATION_CONFLICT',
            'An application creation conflict occurred. Retry using the same request identifier.'
          );

        case 'P0001':
        case '23514':
        case '22023':
        case '22001':
        case '22P02':
          return errorResponse(
            422,
            'INVALID_APPLICATION',
            'The supplied application information could not be accepted.'
          );

        default:
          console.error(
            'Author onboarding creation failed:',
            {
              code: creationError.code,
            }
          );

          return errorResponse(
            500,
            'CREATE_APPLICATION_FAILED',
            'Unable to confirm application creation. Retry using the same request identifier.'
          );
      }
    }

    // ==========================================
    // 8. Verify returned application identifier
    // ==========================================

    if (
      typeof applicationId !== 'string' ||
      applicationId.toLowerCase() !==
        input.request_id.toLowerCase()
    ) {
      console.error(
        'Unexpected onboarding creation result.'
      );

      return errorResponse(
        500,
        'INVALID_CREATION_RESULT',
        'Unable to confirm the application identifier. Retry using the same request identifier.'
      );
    }

    // ==========================================
    // 9. Retrieve the authorized application
    // ==========================================

    const {
      data: application,
      error: applicationError,
    } = await db
      .from('author_onboarding_applications')
      .select(`
        id,
        application_number,
        author_id,
        book_title,
        subtitle,
        genre,
        book_language,
        status,
        created_at,
        updated_at
      `)
      .eq('id', applicationId)
      .eq('author_id', user.id)
      .maybeSingle();

    if (applicationError) {
      console.error(
        'Created application retrieval failed:',
        {
          code: applicationError.code,
        }
      );

      return errorResponse(
        503,
        'APPLICATION_REFRESH_REQUIRED',
        'Application creation was processed, but its current details could not be retrieved. Retry using the same request identifier.'
      );
    }

    if (!application) {
      return errorResponse(
        409,
        'APPLICATION_REFRESH_REQUIRED',
        'The application could not be retrieved. Refresh your applications before continuing.'
      );
    }

    // ==========================================
    // 10. Validate the retrieved application
    // ==========================================

    if (
      application.id !== applicationId ||
      application.author_id !== user.id ||
      typeof application.application_number !== 'string' ||
      typeof application.status !== 'string' ||
      typeof application.book_title !== 'string' ||
      typeof application.created_at !== 'string' ||
      typeof application.updated_at !== 'string'
    ) {
      console.error(
        'Unexpected onboarding application data.'
      );

      return errorResponse(
        500,
        'INVALID_APPLICATION_RESULT',
        'Unable to confirm the application details. Refresh your applications before continuing.'
      );
    }

    // ==========================================
    // 11. Return the current application state
    // ==========================================

    // A repeated request may return an existing
    // application that has already progressed
    // beyond draft status.
    //
    // Never assume every successful request
    // created a new draft.

    const isEditable =
      application.status === 'draft' ||
      application.status === 'clarification_required';

    return NextResponse.json(
      {
        ok: true,

        application_id: application.id,

        application_number:
          application.application_number,

        application_status: application.status,

        application_created_at:
          application.created_at,

        application_updated_at:
          application.updated_at,

        book_title: application.book_title,

        subtitle: application.subtitle,

        genre: application.genre,

        book_language: application.book_language,

        can_edit: isEditable,

        message:
          application.status === 'draft'
            ? 'Your publishing application is ready to complete.'
            : 'Your existing publishing application has been retrieved.',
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
    // 12. Handle unexpected failures
    // ==========================================

    console.error(
      'Unexpected author onboarding creation failure.'
    );

    return errorResponse(
      500,
      'INTERNAL_SERVER_ERROR',
      'Unable to confirm application creation. Retry using the same request identifier.'
    );
  }
}
