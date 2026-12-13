import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/supabase';
import { z } from 'zod';

export const dynamic = 'force-dynamic';

const stages = [
  'assessment',
  'agreement',
  'editing',
  'cover_design',
  'formatting',
  'proof_approval',
  'distribution',
  'published',
  'completed',
] as const;

const statuses = [
  'submitted',
  'in_review',
  'in_progress',
  'awaiting_author',
  'completed',
  'on_hold',
] as const;

const schema = z.object({
  project_id: z.string().uuid().refine(
    (value) =>
      value !== '00000000-0000-0000-0000-000000000000',
    'Invalid project identifier'
  ),
  stage: z.enum(stages),
  status: z.enum(statuses),
  expected_updated_at: z
    .string()
    .datetime({ offset: true })
    .optional(),
}).strict();

function errorResponse(
  message: string,
  status: number,
  code: string
) {
  return NextResponse.json(
    {
      ok: false,
      error: message,
      code,
    },
    { status }
  );
}

export async function PATCH(req: Request) {
  try {
    // 1. Authenticate the requesting user.

    const { db, user } = await currentUser();

    if (!user) {
      return errorResponse(
        'Authentication required.',
        401,
        'AUTHENTICATION_REQUIRED'
      );
    }

    // 2. Verify management authorization.

    const { data: profile, error: profileError } = await db
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single();

    if (
      profileError ||
      !profile ||
      !['admin', 'manager'].includes(profile.role)
    ) {
      return errorResponse(
        'Management authorization required.',
        403,
        'FORBIDDEN'
      );
    }

    // 3. Validate the request body.

    const body = await req.json().catch(() => null);
    const parsed = schema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Invalid project update request.',
          code: 'VALIDATION_ERROR',
          details: parsed.error.issues.map((issue) => ({
            field: issue.path.join('.'),
            message: issue.message,
          })),
        },
        { status: 422 }
      );
    }

    const input = parsed.data;

    // 4. Require a confirmed project version.
    // Older clients must refresh after the frontend upgrade.

    if (!input.expected_updated_at) {
      return errorResponse(
        'Refresh the project workspace before updating.',
        409,
        'PROJECT_REFRESH_REQUIRED'
      );
    }

    // 5. Verify project availability.

    const {
      data: project,
      error: projectError,
    } = await db
      .from('projects')
      .select('id,stage,status,updated_at')
      .eq('id', input.project_id)
      .maybeSingle();

    if (projectError) {
      console.error(
        'Project availability check failed:',
        projectError.code
      );

      return errorResponse(
        'Unable to verify the publishing project.',
        500,
        'PROJECT_LOOKUP_FAILED'
      );
    }

    if (!project) {
      return errorResponse(
        'Publishing project is unavailable.',
        404,
        'PROJECT_NOT_FOUND'
      );
    }

    // 6. Execute the controlled lifecycle operation.
    // The database remains the final authorization
    // and concurrency authority.

    const { data, error } = await db.rpc(
      'update_project_lifecycle',
      {
        p_project_id: input.project_id,
        p_expected_updated_at: input.expected_updated_at,
        p_stage: input.stage,
        p_status: input.status,
      }
    );

    // 7. Handle database responses.

    if (error) {
      if (error.code === '42501') {
        return errorResponse(
          'You are not authorized to update this project.',
          403,
          'FORBIDDEN'
        );
      }

      if (
        error.code === 'PT409' ||
        error.code === '40001'
      ) {
        return errorResponse(
          'Project has changed. Refresh before updating.',
          409,
          'PROJECT_CONFLICT'
        );
      }

      if (error.code === 'P0001') {
        return errorResponse(
          error.message ||
            'The requested lifecycle transition is not permitted.',
          409,
          'LIFECYCLE_REJECTED'
        );
      }

      if (
        error.code === '23514' ||
        error.code === '22007' ||
        error.code === '22P02'
      ) {
        return errorResponse(
          'Invalid project lifecycle values.',
          422,
          'INVALID_LIFECYCLE_VALUES'
        );
      }

      console.error(
        'Project lifecycle update failed:',
        error.code
      );

      return errorResponse(
        'Unable to update the publishing project.',
        500,
        'PROJECT_UPDATE_FAILED'
      );
    }

    // 8. Verify the returned project record.

    const updatedProject = Array.isArray(data)
      ? data.length === 1
        ? data[0]
        : null
      : data;

    if (
      !updatedProject ||
      updatedProject.id !== input.project_id ||
      updatedProject.stage !== input.stage ||
      updatedProject.status !== input.status ||
      typeof updatedProject.updated_at !== 'string' ||
      !z.string().datetime({ offset: true })
        .safeParse(updatedProject.updated_at).success
    ) {
      return errorResponse(
        'Project update could not be confirmed. Refresh before retrying.',
        409,
        'PROJECT_REFRESH_REQUIRED'
      );
    }

    // 9. Return the confirmed project state.

    return NextResponse.json({
      ok: true,
      project: {
        id: updatedProject.id,
        stage: updatedProject.stage,
        status: updatedProject.status,
        updated_at: updatedProject.updated_at,
      },
      message: 'Project updated successfully.',
    });

  } catch (error: unknown) {
    console.error(
      'Unexpected project lifecycle API error:',
      error instanceof Error
        ? error.name
        : 'UnknownError'
    );

    return errorResponse(
      'An unexpected error occurred while updating the project.',
      500,
      'INTERNAL_ERROR'
    );
  }
}
