
import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/supabase';
import { z } from 'zod';

export const dynamic = 'force-dynamic';

// ==============================================
// 1. Supported application values
// ==============================================

const MANUSCRIPT_STATUSES = [
  'idea_stage',
  'outline_completed',
  'writing_in_progress',
  'first_draft_completed',
  'editing_in_progress',
  'manuscript_completed',
  'publication_ready',
  'already_published',
] as const;

const PUBLICATION_STATUSES = [
  'unpublished',
  'previously_self_published',
  'previously_traditionally_published',
  'revised_edition',
  'republication',
] as const;

const PUBLICATION_FORMATS = [
  'ebook',
  'paperback',
  'hardcover',
  'audiobook',
] as const;

const DISTRIBUTION_PLATFORMS = [
  'amazon_kdp',
  'ingramspark',
  'apple_books',
  'kobo',
  'google_play_books',
  'barnes_and_noble',
  'draft2digital',
  'audible',
  'direct_sales',
  'undecided',
] as const;

const BUDGET_RANGES = [
  'under_500',
  '500_to_1000',
  '1000_to_2500',
  '2500_to_5000',
  '5000_to_10000',
  'over_10000',
  'prefer_to_discuss',
  'not_yet_determined',
] as const;

// ==============================================
// 2. Reusable validation helpers
// ==============================================

const nonZeroUuid = z
  .string()
  .uuid()
  .refine(
    (value) =>
      value !== '00000000-0000-0000-0000-000000000000',
    {
      message: 'A valid application identifier is required.',
    }
  );

function optionalText(maxLength: number) {
  return z
    .string()
    .trim()
    .max(maxLength)
    .nullable()
    .optional();
}

function isValidPublicationDate(value: string) {
  if (value === '') {
    return true;
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  if (value.startsWith('0000-')) {
    return false;
  }

  const parsed = new Date(
    `${value}T00:00:00.000Z`
  );

  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

// ==============================================
// 3. Application changes validation
// ==============================================

const changesSchema = z
  .object({
    book_title: z
      .string()
      .trim()
      .min(1, 'Book title is required.')
      .max(250)
      .optional(),

    subtitle: optionalText(250),

    genre: optionalText(150),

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

    book_description: optionalText(10000),

    target_audience: optionalText(3000),

    manuscript_status: z
      .enum(MANUSCRIPT_STATUSES)
      .nullable()
      .optional(),

    word_count: z
      .number()
      .int()
      .min(1)
      .max(2000000)
      .nullable()
      .optional(),

    publication_status: z
      .enum(PUBLICATION_STATUSES)
      .nullable()
      .optional(),

    publishing_objectives: optionalText(5000),

    marketing_objectives: optionalText(5000),

    preferred_formats: z
      .array(z.enum(PUBLICATION_FORMATS))
      .max(PUBLICATION_FORMATS.length)
      .refine(
        (values) =>
          new Set(values).size === values.length,
        {
          message:
            'Duplicate publication formats are not allowed.',
        }
      )
      .nullable()
      .optional(),

    preferred_platforms: z
      .array(z.enum(DISTRIBUTION_PLATFORMS))
      .max(DISTRIBUTION_PLATFORMS.length)
      .refine(
        (values) =>
          new Set(values).size === values.length,
        {
          message:
            'Duplicate distribution platforms are not allowed.',
        }
      )
      .refine(
        (values) =>
          !values.includes('undecided') ||
          values.length === 1,
        {
          message:
            'Undecided cannot be combined with other platforms.',
        }
      )
      .nullable()
      .optional(),

    budget_range: z
      .enum(BUDGET_RANGES)
      .nullable()
      .optional(),

    target_publication_date: z
      .string()
      .trim()
      .refine(
        isValidPublicationDate,
        {
          message:
            'Enter a valid publication date using YYYY-MM-DD.',
        }
      )
      .nullable()
      .optional(),

    additional_information: optionalText(10000),
  })
  .strict()
  .refine(
    (changes) => Object.keys(changes).length > 0,
    {
      message:
        'At least one application field is required.',
    }
  );

// ==============================================
// 4. Complete request validation
// ==============================================

const requestSchema = z
  .object({
    application_id: nonZeroUuid,

    expected_updated_at: z
      .string()
      .datetime({ offset: true }),

    changes: changesSchema,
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
// 5. Update author onboarding application
// ==============================================

export async function POST(request: Request) {
  try {
    // ==========================================
    // 6. Authenticate current user
    // ==========================================

    const { db, user } = await currentUser();

    if (!user) {
      return errorResponse(
        401,
        'AUTHENTICATION_REQUIRED',
        'Please sign in to update your publishing application.'
      );
    }

    // ==========================================
    // 7. Verify author account authorization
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
        'Only authors can update publishing applications.'
      );
    }

    // ==========================================
    // 8. Parse and validate request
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
            'Please check the application information.',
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
    // 9. Verify application ownership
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
        'Author application lookup failed:',
        {
          code: applicationError.code,
        }
      );

      return errorResponse(
        500,
        'APPLICATION_LOOKUP_FAILED',
        'Unable to retrieve your application.'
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
    // 10. Verify editable application status
    // ==========================================

    if (
      existingApplication.status !== 'draft' &&
      existingApplication.status !==
        'clarification_required'
    ) {
      return errorResponse(
        409,
        'APPLICATION_NOT_EDITABLE',
        'This application cannot be edited in its current status.'
      );
    }

    // ==========================================
    // 11. Normalize permitted changes
    // ==========================================

    const changes = {
      ...input.changes,
    };

    // Preserve omitted fields.
    // Normalize explicitly supplied blank text.
    // Database validation remains authoritative.

    for (const key of Object.keys(changes)) {
      const field = key as keyof typeof changes;

      const value = changes[field];

      if (typeof value === 'string') {
        if (value.trim() === '') {
          Object.assign(changes, {
            [field]: null,
          });
        }
      }
    }

    if (changes.preferred_formats === null) {
      changes.preferred_formats = [];
    }

    if (changes.preferred_platforms === null) {
      changes.preferred_platforms = [];
    }

    // ==========================================
    // 12. Execute authorized database function
    // ==========================================

    // Preserve the original database timestamp.
    // Never convert the concurrency token through
    // JavaScript Date, which loses microseconds.
    //
    // The database function performs final role,
    // ownership, lifecycle and concurrency checks.

    const {
      data: application,
      error: updateError,
    } = await db.rpc(
      'update_author_onboarding_application',
      {
        p_application_id: input.application_id,

        p_expected_updated_at:
          input.expected_updated_at,

        p_changes: changes,
      }
    );

    // ==========================================
    // 13. Handle database errors
    // ==========================================

    if (updateError) {
      switch (updateError.code) {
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
            'Your application has changed. Refresh before saving again.'
          );

        case 'P0001':
          if (
            updateError.message ===
            'Application cannot be edited in its current status'
          ) {
            return errorResponse(
              409,
              'APPLICATION_NOT_EDITABLE',
              'This application cannot be edited in its current status.'
            );
          }

          return errorResponse(
            422,
            'INVALID_APPLICATION_CHANGES',
            'The supplied application changes could not be accepted.'
          );

        case '23505':
          return errorResponse(
            409,
            'APPLICATION_CONFLICT',
            'An application conflict occurred. Refresh before continuing.'
          );

        case '23514':
        case '22023':
        case '22001':
        case '22003':
        case '22007':
        case '22008':
        case '22P02':
          return errorResponse(
            422,
            'INVALID_APPLICATION_CHANGES',
            'One or more application fields contain invalid information.'
          );

        default:
          console.error(
            'Author application update failed:',
            {
              code: updateError.code,
            }
          );

          return errorResponse(
            500,
            'UPDATE_APPLICATION_FAILED',
            'Unable to confirm the application update. Refresh before trying again.'
          );
      }
    }

    // ==========================================
    // 14. Verify returned application
    // ==========================================

    if (
      !application ||
      typeof application !== 'object' ||
      application.id !== existingApplication.id ||
      application.author_id !== user.id ||
      typeof application.application_number !==
        'string' ||
      typeof application.book_title !== 'string' ||
      typeof application.created_at !== 'string' ||
      typeof application.updated_at !== 'string' ||
      !Array.isArray(
        application.preferred_formats
      ) ||
      !Array.isArray(
        application.preferred_platforms
      ) ||
      ![
        'draft',
        'clarification_required',
      ].includes(application.status)
    ) {
      console.error(
        'Unexpected application update result.'
      );

      return errorResponse(
        500,
        'INVALID_UPDATE_RESULT',
        'Unable to confirm the saved application. Refresh before continuing.'
      );
    }

    // ==========================================
    // 15. Return the saved application state
    // ==========================================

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

        book_description:
          application.book_description,

        target_audience:
          application.target_audience,

        manuscript_status:
          application.manuscript_status,

        word_count: application.word_count,

        publication_status:
          application.publication_status,

        publishing_objectives:
          application.publishing_objectives,

        marketing_objectives:
          application.marketing_objectives,

        preferred_formats:
          application.preferred_formats,

        preferred_platforms:
          application.preferred_platforms,

        budget_range: application.budget_range,

        target_publication_date:
          application.target_publication_date,

        additional_information:
          application.additional_information,

        can_edit: true,

        message:
          'Your publishing application has been saved successfully.',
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
    // 16. Handle unexpected failures
    // ==========================================

    console.error(
      'Unexpected author application update failure.'
    );

    return errorResponse(
      500,
      'INTERNAL_SERVER_ERROR',
      'Unable to confirm your application update. Refresh before trying again.'
    );
  }
}
