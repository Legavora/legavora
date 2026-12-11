
import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/supabase';
import { z } from 'zod';

export const dynamic = 'force-dynamic';

// ==============================================
// LEGAVORA PROFESSIONAL AUTHOR PROFILE API
// Secure profile retrieval and saving
// ==============================================

// ==============================================
// 1. Supported publishing experience options
// ==============================================

const publishingExperienceOptions = [
  'first_time_author',
  'previously_self_published',
  'previously_traditionally_published',
  'hybrid_publishing_experience',
  'other',
] as const;

// ==============================================
// 2. Profile database fields
// ==============================================

const PROFILE_FIELDS = `
  author_id,
  pen_name,
  biography,
  country_code,
  website_url,
  preferred_language,
  publishing_experience,
  published_books_count,
  publishing_goals,
  target_audience,
  marketing_goals,
  completed_at,
  created_at,
  updated_at
`;

type AuthorProfile = {
  author_id: string;
  pen_name: string | null;
  biography: string | null;
  country_code: string | null;
  website_url: string | null;
  preferred_language: string;
  publishing_experience: string | null;
  published_books_count: number | null;
  publishing_goals: string | null;
  target_audience: string | null;
  marketing_goals: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
};

// ==============================================
// 3. Mandatory profile completion requirements
// ==============================================

const REQUIRED_PROFILE_FIELDS = [
  {
    field: 'country_code',
    label: 'Country',
  },
  {
    field: 'preferred_language',
    label: 'Preferred language',
  },
  {
    field: 'publishing_experience',
    label: 'Publishing experience',
  },
  {
    field: 'published_books_count',
    label: 'Number of published books',
  },
  {
    field: 'publishing_goals',
    label: 'Publishing goals',
  },
] as const;

// ==============================================
// 4. Standard response helpers
// ==============================================

function jsonResponse(
  body: Record<string, unknown>,
  status = 200
) {
  return NextResponse.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store',
    },
  });
}

function errorResponse(
  status: number,
  code: string,
  message: string
) {
  return jsonResponse(
    {
      ok: false,
      code,
      message,
    },
    status
  );
}

// ==============================================
// 5. Normalize optional text fields
// ==============================================

function optionalText(maxLength: number) {
  return z
    .string()
    .trim()
    .max(maxLength)
    .nullable()
    .transform((value) => {
      if (value === null || value === '') {
        return null;
      }

      return value;
    });
}

// ==============================================
// 6. Country code validation
// ==============================================

const countryCodeSchema = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase())
  .refine(
    (value) =>
      value === '' || /^[A-Z]{2}$/.test(value),
    {
      message:
        'Country code must contain two letters.',
    }
  )
  .nullable()
  .transform((value) => value || null);

// ==============================================
// 7. Website validation
// ==============================================

const websiteSchema = z
  .string()
  .trim()
  .max(2048)
  .refine(
    (value) => {
      if (value === '') {
        return true;
      }

      return (
        value.length >= 9 &&
        /^https:\/\/[^\s]+$/.test(value)
      );
    },
    {
      message:
        'Please provide an HTTPS website address.',
    }
  )
  .nullable()
  .transform((value) => value || null);

// ==============================================
// 8. Preferred language validation
// ==============================================

const languageSchema = z
  .string()
  .trim()
  .min(1)
  .max(35)
  .regex(
    /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/,
    {
      message:
        'Please select a valid language code.',
    }
  );

// ==============================================
// 9. Complete profile save request validation
// ==============================================

const saveProfileSchema = z
  .object({

    pen_name: optionalText(150),

    biography: optionalText(5000),

    country_code: countryCodeSchema,

    website_url: websiteSchema,

    preferred_language: languageSchema,

    publishing_experience: z
      .enum(publishingExperienceOptions)
      .nullable(),

    published_books_count: z
      .number()
      .int()
      .min(0)
      .max(100000)
      .nullable(),

    publishing_goals: optionalText(5000),

    target_audience: optionalText(3000),

    marketing_goals: optionalText(5000),

    expected_updated_at: z
      .string()
      .datetime({ offset: true })
      .nullable(),

  })
  .strict();

// ==============================================
// 10. Calculate profile completion information
// ==============================================

function getCompletionInformation(
  profile: AuthorProfile | null
) {
  const missingRequirements =
    REQUIRED_PROFILE_FIELDS.filter(
      (requirement) => {

        if (!profile) {
          return true;
        }

        const value =
          profile[requirement.field];

        if (
          value === null ||
          value === undefined
        ) {
          return true;
        }

        if (typeof value === 'string') {
          return value.trim().length === 0;
        }

        return false;
      }
    );

  const totalRequirements =
    REQUIRED_PROFILE_FIELDS.length;

  const completedRequirements =
    totalRequirements -
    missingRequirements.length;

  const completionPercentage = Math.round(
    (completedRequirements /
      totalRequirements) *
      100
  );

  const isComplete = Boolean(
    profile &&
    profile.completed_at &&
    missingRequirements.length === 0
  );

  return {
    is_complete: isComplete,

    completion_percentage:
      completionPercentage,

    completed_requirements:
      completedRequirements,

    total_requirements:
      totalRequirements,

    missing_fields:
      missingRequirements.map(
        (requirement) =>
          requirement.field
      ),

    missing_requirements:
      missingRequirements.map(
        (requirement) => ({
          field: requirement.field,
          label: requirement.label,
        })
      ),

    completed_at:
      profile?.completed_at ?? null,
  };
}

// ==============================================
// 11. Verify authenticated author account
// ==============================================

async function authorizeAuthor() {
  const { db, user } = await currentUser();

  if (!user) {
    return {
      authorized: false as const,

      response: errorResponse(
        401,
        'AUTHENTICATION_REQUIRED',
        'Please sign in to access your professional author profile.'
      ),
    };
  }

  const {
    data: account,
    error: accountError,
  } = await db
    .from('profiles')
    .select('id,role')
    .eq('id', user.id)
    .maybeSingle();

  if (accountError) {

    if (accountError.code === '42501') {
      return {
        authorized: false as const,

        response: errorResponse(
          403,
          'ACCESS_DENIED',
          'Unable to verify your author account.'
        ),
      };
    }

    console.error(
      'Professional profile account lookup failed:',
      {
        code: accountError.code,
      }
    );

    return {
      authorized: false as const,

      response: errorResponse(
        500,
        'ACCOUNT_LOOKUP_FAILED',
        'Unable to verify your account at this time.'
      ),
    };
  }

  if (
    !account ||
    account.role !== 'author'
  ) {
    return {
      authorized: false as const,

      response: errorResponse(
        403,
        'ACCESS_DENIED',
        'Only authors can manage professional author profiles.'
      ),
    };
  }

  return {
    authorized: true as const,
    db,
    user,
  };
}

// ==============================================
// 12. Validate returned profile structure
// ==============================================

function isValidProfile(
  value: unknown,
  authorId: string
): value is AuthorProfile {

  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value)
  ) {
    return false;
  }

  const profile =
    value as Record<string, unknown>;

  const nullableTextFields = [
    'pen_name',
    'biography',
    'country_code',
    'website_url',
    'publishing_experience',
    'publishing_goals',
    'target_audience',
    'marketing_goals',
    'completed_at',
  ];

  const validNullableFields =
    nullableTextFields.every(
      (field) =>
        profile[field] === null ||
        typeof profile[field] === 'string'
    );

  const booksCount =
    profile.published_books_count;

  const validBooksCount =
    booksCount === null ||
    (
      typeof booksCount === 'number' &&
      Number.isInteger(booksCount) &&
      booksCount >= 0 &&
      booksCount <= 100000
    );

  return (

    profile.author_id === authorId &&

    typeof profile.preferred_language ===
      'string' &&

    typeof profile.created_at ===
      'string' &&

    typeof profile.updated_at ===
      'string' &&

    validNullableFields &&

    validBooksCount

  );
}

// ==============================================
// 13. GET: Retrieve professional author profile
// ==============================================

export async function GET() {

  try {

    const authorization =
      await authorizeAuthor();

    if (authorization.authorized === false) {
      return authorization.response;
    }

    const { db, user } = authorization;

    // ==========================================
    // Retrieve only the authenticated author's
    // own professional profile.
    // ==========================================

    const {
      data: profile,
      error: profileError,
    } = await db
      .from('author_extended_profiles')
      .select(PROFILE_FIELDS)
      .eq('author_id', user.id)
      .maybeSingle();

    if (profileError) {

      if (profileError.code === '42501') {
        return errorResponse(
          403,
          'ACCESS_DENIED',
          'Your professional profile is unavailable.'
        );
      }

      console.error(
        'Professional profile retrieval failed:',
        {
          code: profileError.code,
        }
      );

      return errorResponse(
        500,
        'PROFILE_LOOKUP_FAILED',
        'Unable to retrieve your professional profile.'
      );
    }

    // ==========================================
    // First-time author: no extended profile yet
    // ==========================================

    if (!profile) {

      return jsonResponse({

        ok: true,

        profile_exists: false,

        profile: null,

        expected_updated_at: null,

        completion:
          getCompletionInformation(null),

        can_edit: true,

        message:
          'You have not created your professional author profile yet.',

      });
    }

    // ==========================================
    // Verify returned profile
    // ==========================================

    if (!isValidProfile(profile, user.id)) {

      console.error(
        'Unexpected professional profile retrieval result.'
      );

      return errorResponse(
        500,
        'INVALID_PROFILE_RESULT',
        'Unable to verify your professional profile.'
      );
    }

    return jsonResponse({

      ok: true,

      profile_exists: true,

      profile,

      expected_updated_at:
        profile.updated_at,

      completion:
        getCompletionInformation(profile),

      can_edit: true,

      message:
        'Your professional author profile was retrieved successfully.',

    });

  } catch {

    console.error(
      'Unexpected professional profile retrieval failure.'
    );

    return errorResponse(
      500,
      'INTERNAL_SERVER_ERROR',
      'Unable to retrieve your professional profile at this time.'
    );
  }
}

// ==============================================
// 14. POST: Create or update author profile
// ==============================================

export async function POST(request: Request) {

  try {

    // ==========================================
    // Authenticate and authorize current author
    // ==========================================

    const authorization =
      await authorizeAuthor();

    if (authorization.authorized === false) {
      return authorization.response;
    }

    const { db, user } = authorization;

    // ==========================================
    // Parse and validate complete request
    // ==========================================

    const body = await request.json().catch(
      () => null
    );

    const validation =
      saveProfileSchema.safeParse(body);

    if (!validation.success) {

      return jsonResponse(
        {
          ok: false,

          code: 'INVALID_REQUEST',

          message:
            'Please review your professional profile information.',

          details:
            validation.error.issues.map(
              (issue) => ({
                field: issue.path.join('.'),
                message: issue.message,
              })
            ),
        },
        400
      );
    }

    const input = validation.data;

    // ==========================================
    // Execute hardened database function
    // ==========================================

    // The database determines author identity.
    //
    // A null expected timestamp is permitted
    // only for first-time profile creation.
    //
    // Existing profiles require the exact
    // current database timestamp.
    //
    // Do not convert the timestamp using Date.

    const {
      data: profile,
      error: saveError,
    } = await db.rpc(
      'save_author_extended_profile',
      {

        p_pen_name:
          input.pen_name,

        p_biography:
          input.biography,

        p_country_code:
          input.country_code,

        p_website_url:
          input.website_url,

        p_preferred_language:
          input.preferred_language,

        p_publishing_experience:
          input.publishing_experience,

        p_published_books_count:
          input.published_books_count,

        p_publishing_goals:
          input.publishing_goals,

        p_target_audience:
          input.target_audience,

        p_marketing_goals:
          input.marketing_goals,

        p_expected_updated_at:
          input.expected_updated_at,

      }
    );

    // ==========================================
    // Handle database errors safely
    // ==========================================

    if (saveError) {

      switch (saveError.code) {

        case '42501':

          return errorResponse(
            403,
            'ACCESS_DENIED',
            'You are not authorized to modify this professional profile.'
          );

        // PT409 is an intentional optimistic concurrency conflict.
        // Keep 40001 for compatibility with genuine serialization failures.
        case 'PT409':
        case '40001':

          return errorResponse(
            409,
            'UPDATE_CONFLICT',
            'Your professional profile has changed. Refresh your profile before saving again.'
          );

        case '23505':

          return errorResponse(
            409,
            'PROFILE_CONFLICT',
            'A profile save conflict occurred. Refresh your profile before continuing.'
          );

        case 'P0001':
        case '23514':
        case '22023':
        case '22001':
        case '22003':
        case '22007':
        case '22008':
        case '22P02':

          return errorResponse(
            422,
            'PROFILE_VALIDATION_FAILED',
            'Your professional profile contains information that must be corrected.'
          );

        default:

          console.error(
            'Professional profile save failed:',
            {
              code: saveError.code,
            }
          );

          return errorResponse(
            500,
            'PROFILE_SAVE_FAILED',
            'Unable to confirm your profile save. Refresh your profile before trying again.'
          );
      }
    }

    // ==========================================
    // Verify securely saved profile
    // ==========================================

    if (!isValidProfile(profile, user.id)) {

      console.error(
        'Unexpected professional profile save result.'
      );

      return errorResponse(
        500,
        'INVALID_PROFILE_RESULT',
        'Unable to confirm the saved profile. Refresh your profile before continuing.'
      );
    }

    // ==========================================
    // Calculate saved profile completion
    // ==========================================

    const completion =
      getCompletionInformation(profile);

    // ==========================================
    // Return successful profile save
    // ==========================================

    return jsonResponse({

      ok: true,

      profile_exists: true,

      profile,

      expected_updated_at:
        profile.updated_at,

      completion,

      can_edit: true,

      message: completion.is_complete

        ? 'Your professional author profile is complete and has been saved successfully.'

        : 'Your professional author profile has been saved. You can complete the remaining requirements at any time.',

    });

  } catch {

    console.error(
      'Unexpected professional profile save failure.'
    );

    return errorResponse(
      500,
      'INTERNAL_SERVER_ERROR',
      'Unable to confirm your profile save. Refresh your profile before trying again.'
    );
  }
}
