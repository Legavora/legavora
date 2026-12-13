import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/supabase';
import { z } from 'zod';

export const dynamic = 'force-dynamic';
const schema = z.object({
  application_id: z.string().uuid().refine(v => v !== '00000000-0000-0000-0000-000000000000'),
  expected_updated_at: z.string().datetime({ offset: true }),
}).strict();

function fail(status: number, code: string, message: string) {
  return NextResponse.json({ ok: false, code, error: message, message }, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  try {
    const { db, user } = await currentUser();
    if (!user) return fail(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
    const { data: profile, error: profileError } = await db.from('profiles').select('role').eq('id', user.id).maybeSingle();
    if (profileError || !profile || !['admin', 'manager'].includes(profile.role)) return fail(403, 'ACCESS_DENIED', 'Management access required.');
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return fail(400, 'VALIDATION_ERROR', 'Invalid conversion request.');
    const input = parsed.data;
    const { data: existing, error: lookupError } = await db.from('author_onboarding_applications').select('id,author_id,assigned_to').eq('id', input.application_id).maybeSingle();
    if (lookupError) return fail(lookupError.code === '42501' ? 403 : 500, 'APPLICATION_LOOKUP_FAILED', 'Unable to verify application access.');
    if (!existing || (profile.role === 'manager' && existing.assigned_to !== user.id)) return fail(403, 'ACCESS_DENIED', 'Application is unavailable.');
    // Preserve the original PostgreSQL timestamp; the RPC is the final authority.
    const { data: application, error } = await db.rpc('convert_author_onboarding_application', {
      p_application_id: input.application_id,
      p_expected_updated_at: input.expected_updated_at,
    });
    if (error) {
      if (error.code === '42501') return fail(403, 'ACCESS_DENIED', 'Application is unavailable or conversion is not authorized.');
      if (['PT409', '40001', '23505'].includes(error.code)) return fail(409, 'UPDATE_CONFLICT', 'Refresh the application and verify whether conversion has already occurred.');
      if (error.code === 'P0001') return fail(409, 'CONVERSION_NOT_AVAILABLE', 'Conversion requirements are not satisfied. Refresh and verify the accepted assessment and management assignment.');
      console.error('Onboarding conversion failed:', { code: error.code });
      return fail(500, 'CONVERSION_FAILED', 'Unable to confirm conversion. Refresh before trying again.');
    }
    if (!application || application.id !== input.application_id || application.author_id !== existing.author_id || application.status !== 'converted_to_project' || !z.string().uuid().safeParse(application.project_id).success || typeof application.application_number !== 'string' || typeof application.updated_at !== 'string' || application.converted_at !== application.updated_at || typeof application.accepted_at !== 'string') {
      return fail(500, 'UNEXPECTED_RESPONSE', 'Conversion could not be confirmed. Refresh before trying again.');
    }
    return NextResponse.json({
      ok: true,
      application_id: application.id,
      application_number: application.application_number,
      application_status: application.status,
      application_updated_at: application.updated_at,
      project_id: application.project_id,
      converted_at: application.converted_at,
      message: 'Application successfully converted into a publishing project.',
    }, { status: 200, headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return fail(500, 'INTERNAL_SERVER_ERROR', 'Unable to confirm conversion. Refresh before trying again.');
  }
}
