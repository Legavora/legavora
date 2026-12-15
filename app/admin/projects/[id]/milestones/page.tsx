import Link from 'next/link';
import { revalidatePath } from 'next/cache';
import { notFound, redirect } from 'next/navigation';
import { currentUser } from '@/lib/supabase';

export const dynamic = 'force-dynamic';
type RecordValue = Record<string, unknown>;
const record = (v: unknown): RecordValue => v !== null && typeof v === 'object' && !Array.isArray(v) ? v as RecordValue : {};
const label = (v: unknown) => typeof v === 'string' && v ? v.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) : 'Unavailable';
const count = (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? String(v) : 'Unavailable';
const percent = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100 ? v : null;
const date = (v: unknown) => typeof v === 'string' ? v : v === null ? 'Not scheduled' : 'Unavailable';
const codes = (v: unknown) => Array.isArray(v) && v.every(x => typeof x === 'string') ? v.map(label).join(', ') || 'None' : 'Unavailable';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const parsed = new Date(value + 'T00:00:00Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
async function saveSchedule(projectId: string, milestoneId: string, version: string, formData: FormData) {
  'use server';
  if (!uuid.test(projectId) || !uuid.test(milestoneId)) throw new Error('Invalid milestone identifier');
  const destination = `/admin/projects/${projectId}/milestones`;
  const start = formData.get('planned_start_date');
  const due = formData.get('due_date');
  if (typeof start !== 'string' || typeof due !== 'string' || (start !== '' && !validDate(start)) || (due !== '' && !validDate(due)) || (start && due && start > due) || !Number.isFinite(Date.parse(version)) || formData.get('confirm_schedule') !== 'yes') redirect(`${destination}?schedule=invalid#milestone-${milestoneId}`);
  const { db, user } = await currentUser();
  if (!user) redirect('/login');
  const { data: profile, error: profileError } = await db.from('profiles').select('role').eq('id', user.id).single();
  if (profileError || !profile || !['admin', 'manager'].includes(profile.role)) throw new Error('Management authorization required');
  const { data, error } = await db.rpc('save_project_milestone_schedule', {
    p_project_id: projectId, p_milestone_id: milestoneId, p_expected_project_updated_at: version,
    p_planned_start_date: start || null, p_due_date: due || null,
  });
  const result = record(data);
  const outcome = error ? (['PT409', '40001', '40P01'].includes(error.code) ? 'conflict' : 'rejected') : result.schedule_version === '1.0' && result.project_id === projectId && result.milestone_id === milestoneId && result.planned_start_date === (start || null) && result.due_date === (due || null) ? 'saved' : 'unconfirmed';
  revalidatePath(destination);
  revalidatePath(`/admin/projects/${projectId}`);
  revalidatePath(`/dashboard/projects/${projectId}`);
  revalidatePath('/admin');
  redirect(`${destination}?schedule=${outcome}#milestone-${milestoneId}`);
}

async function verifyMilestone(projectId: string, milestoneId: string, version: string, formData: FormData) {
  'use server';
  if (!uuid.test(projectId) || !uuid.test(milestoneId)) throw new Error('Invalid milestone identifier');
  const destination = `/admin/projects/${projectId}/milestones`;
  const raw = formData.get('verification_notes');
  const notes = typeof raw === 'string' ? raw.trim() : '';
  if (!notes || notes.length > 5000 || !Number.isFinite(Date.parse(version)) || formData.get('confirm_verification') !== 'yes') redirect(`${destination}?approval=invalid#milestone-${milestoneId}`);
  const { db, user } = await currentUser();
  if (!user) redirect('/login');
  const { data: profile, error: profileError } = await db.from('profiles').select('role').eq('id', user.id).single();
  if (profileError || !profile || !['admin', 'manager'].includes(profile.role)) throw new Error('Management authorization required');
  const { data, error } = await db.rpc('verify_project_milestone', {
    p_project_id: projectId, p_milestone_id: milestoneId, p_expected_project_updated_at: version, p_verification_notes: notes,
  });
  const result = record(data);
  const outcome = error ? (['PT409', '40001', '40P01'].includes(error.code) ? 'conflict' : 'rejected') : result.project_id === projectId && result.milestone_id === milestoneId && typeof result.verification_id === 'string' && uuid.test(result.verification_id) && typeof result.verified_at === 'string' && Number.isFinite(Date.parse(result.verified_at)) && result.service_completion_performed === false ? 'saved' : 'unconfirmed';
  revalidatePath(destination);
  revalidatePath(`/admin/projects/${projectId}`);
  revalidatePath(`/dashboard/projects/${projectId}`);
  revalidatePath('/admin');
  redirect(`${destination}?approval=${outcome}#milestone-${milestoneId}`);
}

export default async function MilestoneManagementPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ schedule?: string; approval?: string }> }) {
  const { id } = await params;
  const { schedule, approval } = await searchParams;
  const { db, user } = await currentUser();
  if (!user) redirect('/login');
  const { data: profile, error: profileError } = await db.from('profiles').select('role').eq('id', user.id).single();
  if (profileError || !profile) throw new Error('Unable to verify management access');
  if (!['admin', 'manager'].includes(profile.role)) redirect('/dashboard');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  const { data: project, error: projectError } = await db.from('projects').select('id,title,status,stage').eq('id', id).single();
  if (projectError || !project) notFound();
  const { data, error } = await db.rpc('get_project_milestone_overview', { p_project_id: id });
  const overview = record(data);
  const rows = Array.isArray(overview.milestones) ? overview.milestones.map(record) : [];
  const available = !error && overview.overview_version === '1.0' && overview.project_id === id && overview.assessment_complete === true && Array.isArray(overview.milestones) && rows.every(row => {
    const p = record(row.progress), d = record(row.deadline), v = record(row.verification);
    return typeof p.milestone_id === 'string' && typeof p.title === 'string' && d.milestone_id === p.milestone_id && v.milestone_id === p.milestone_id && typeof v.currently_verified === 'boolean';
  });
  const production = record(overview.production_summary), verification = record(overview.verification_summary), deadlines = record(overview.deadline_summary), approvalDeadlines = record(overview.verification_deadline_summary), integrity = record(overview.dependency_integrity);
  const overall = percent(overview.production_progress_percentage);
  const closed = overview.project_status === 'completed' || overview.project_stage === 'completed' || project.status === 'completed' || project.stage === 'completed';
  const version = typeof overview.project_updated_at === 'string' ? overview.project_updated_at : '';
  const canSchedule = available && !closed && Number.isFinite(Date.parse(version));
  return <main className="container py-12 space-y-8">
    <div className="flex flex-wrap gap-4 text-sm"><Link className="underline" href={`/admin/projects/${id}`}>Back to Project Management</Link><Link className="underline" href="/admin">Administrator Dashboard</Link></div>
    <header className="space-y-3"><p className="eyebrow">Legavora Project Intelligence</p><h1>Milestone Management Centre</h1><p>{project.title}</p><Link className="btn" href={`/admin/projects/${id}/milestones`}>Refresh assessment</Link></header>
    {!available ? <section className="panel"><p role="alert" className="text-red-700">Milestone assessment unavailable or incomplete. Refresh before relying on milestone information.</p></section> : <>
      <section className="panel space-y-4"><h2>Project Milestone Overview</h2><p className="text-sm">Status: {label(overview.project_status)} · Stage: {label(overview.project_stage)} · Monitoring date (UTC): {date(overview.monitoring_date)}</p>
      {closed && <p className="font-semibold">Closed project. Milestone information is read-only.</p>}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">{[
        ['Production progress', overall === null ? 'Unavailable' : `${overall}%`],
        ['Verified milestones', `${count(verification.verified_milestones)} / ${count(production.total_milestones)}`],
        ['Overdue production', count(deadlines.overdue_milestones)],
        ['Overdue verification', count(approvalDeadlines.overdue)],
        ['Reverification required', count(verification.reverification_required)],
        ['Ready for verification', count(verification.ready_for_verification)],
        ['Due within 7 days (production)', count(deadlines.due_within_7_days)],
        ['Unscheduled outstanding', count(deadlines.unscheduled_outstanding)],
      ].map(([title, value]) => <div key={title} className="rounded-lg border p-4"><p className="text-sm text-slate-600">{title}</p><p className="text-2xl font-semibold">{value}</p></div>)}</div>
      {overall !== null && <progress className="w-full" max={100} value={overall} aria-label="Overall production progress"/>}
      <p className="text-xs text-slate-600">Progress counts completed distinct tasks, not estimated effort. Milestone verification is separate from service verification and final project closure.</p>
      <details className="text-sm"><summary>Dependency integrity diagnostics</summary><pre className="whitespace-pre-wrap break-words">{JSON.stringify(integrity, null, 2)}</pre></details></section>
      <section className="panel space-y-4"><h2>Project Milestones</h2>
      {approval && <p role="status" className={approval === 'saved' ? 'text-green-700' : 'text-red-700'}>{approval === 'saved' ? 'Milestone verification recorded. Review the refreshed current verification status below.' : approval === 'conflict' ? 'Project or evidence changed, prerequisites are outstanding, or verification already exists. Review current records before retrying.' : approval === 'invalid' ? 'Provide verification notes and explicit confirmation.' : 'Verification rejected or unconfirmed. Review current records before retrying.'}</p>}
      {schedule && <p role="status" className={schedule === 'saved' ? 'text-green-700' : 'text-red-700'}>{schedule === 'saved' ? 'Milestone schedule saved.' : schedule === 'conflict' ? 'Project changed or is closed. Review current records before retrying.' : schedule === 'invalid' ? 'Check dates and confirmation.' : 'Schedule update rejected or unconfirmed. Review current records before retrying.'}</p>}{!rows.length && <p>No milestones registered for this project.</p>}
      {rows.map(row => { const p = record(row.progress), d = record(row.deadline), v = record(row.verification); const progress = percent(p.production_progress_percentage); return <article id={`milestone-${String(p.milestone_id)}`} key={String(p.milestone_id)} className="rounded-lg border p-5 space-y-3">
        <div className="flex flex-wrap justify-between gap-2"><h3 className="font-semibold">{String(p.title)}</h3><span className={v.currently_verified === true ? 'text-green-700 font-semibold' : v.verification_state === 'reverification_required' ? 'text-red-700 font-semibold' : 'text-slate-700'}>{label(v.verification_state)}</span></div>
        <p>{count(p.completed_tasks)} / {count(p.required_tasks)} tasks completed · {progress === null ? 'Progress unavailable' : `${progress}%`}</p>
        {progress !== null && <progress className="w-full" max={100} value={progress} aria-label={`${String(p.title)} production progress`}/>}
        <div className="grid sm:grid-cols-2 gap-2 text-sm"><p>Production state: {label(p.production_state)}</p><p>Missing tasks: {count(p.missing_tasks)}</p><p>Planned start: {date(p.planned_start_date)}</p><p>Due date: {date(p.due_date)}</p><p>Production deadline: {label(d.deadline_classification)}</p><p>Verification deadline: {label(row.verification_deadline_classification)}</p><p>Incomplete prerequisites: {codes(p.incomplete_prerequisites)}</p><p>Invalid prerequisite approvals: {codes(v.invalid_prerequisites)}</p></div>
        {d.planned_start_passed === true && <p className="text-amber-800 text-sm">Planned start has passed.</p>}{d.prerequisite_schedule_risk === true && <p className="text-amber-800 text-sm">Incomplete prerequisites may affect this schedule.</p>}{d.prerequisite_schedule_overlap === true && <p className="text-amber-800 text-sm">Prerequisite deadline overlaps planned start.</p>}
        {typeof v.verified_at === 'string' && <p className="text-sm">Latest recorded verification: {v.verified_at}</p>}
        {canSchedule && uuid.test(String(p.milestone_id)) && (p.planned_start_date === null || (typeof p.planned_start_date === 'string' && validDate(p.planned_start_date))) && (p.due_date === null || (typeof p.due_date === 'string' && validDate(p.due_date))) ? <form action={saveSchedule.bind(null, id, String(p.milestone_id), version)} key={`${String(p.milestone_id)}-${version}`} className="rounded-lg border p-4 space-y-3">
          <h4 className="font-semibold">Manage milestone schedule</h4>
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="block text-sm">Planned start<input className="w-full" type="date" name="planned_start_date" defaultValue={typeof p.planned_start_date === 'string' ? p.planned_start_date : ''}/></label>
            <label className="block text-sm">Target completion<input className="w-full" type="date" name="due_date" defaultValue={typeof p.due_date === 'string' ? p.due_date : ''}/></label>
          </div>
          <p className="text-xs text-slate-600">Leave a date blank to clear it. The target completion date also applies to formal milestone verification. Dependent schedules are not changed automatically.</p>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="confirm_schedule" value="yes" required/><span>I confirm these schedule changes.</span></label>
          <button type="submit" className="btn">Save milestone schedule</button>
        </form> : <p className="text-sm text-slate-600">Schedule editing unavailable for this milestone.</p>}
        <div className="rounded-lg border p-4 space-y-3">
          <h4 className="font-semibold">Formal milestone verification</h4>
          {closed ? <p className="text-sm">Closed project: historical verification information is read-only.</p> : v.currently_verified === true ? <p className="text-green-700 text-sm">Current production evidence matches the recorded verification.</p> : canSchedule && uuid.test(String(p.milestone_id)) && v.ready_for_verification === true && p.ready_for_management_review === true && v.currently_verified === false && (v.verification_state === 'ready_for_verification' || (v.verification_state === 'reverification_required' && v.snapshot_matches === false)) ? <form action={verifyMilestone.bind(null, id, String(p.milestone_id), version)} key={`verify-${String(p.milestone_id)}-${version}`} className="space-y-3">
            <p className="text-sm">{v.verification_state === 'reverification_required' ? 'Previous approval is no longer current. Review the changed production evidence before recording a new verification.' : 'Production and prerequisite verification requirements are satisfied. Review the work before approving.'}</p>
            <label className="block text-sm">Management verification notes<textarea name="verification_notes" required maxLength={5000} rows={4} className="w-full" placeholder="Document the production work and evidence reviewed."/></label>
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="confirm_verification" value="yes" required/><span>I confirm that I have reviewed the current milestone work and authorize formal milestone verification.</span></label>
            <button type="submit" className="btn">{v.verification_state === 'reverification_required' ? 'Reverify milestone' : 'Verify milestone'}</button>
          </form> : <p className="text-sm text-slate-600">Verification unavailable. Review production readiness, prerequisite approvals and current evidence before retrying.</p>}
          <p className="text-xs text-slate-600">Milestone verification preserves prior approval records. It does not verify service completion or close the project.</p>
        </div>
      </article>; })}</section>
    </>}
  </main>;
}
