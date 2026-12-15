import Link from 'next/link';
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

export default async function MilestoneManagementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { db, user } = await currentUser();
  if (!user) redirect('/login');
  const { data: profile, error: profileError } = await db.from('profiles').select('role').eq('id', user.id).single();
  if (profileError || !profile) throw new Error('Unable to verify management access');
  if (!['admin', 'manager'].includes(profile.role)) redirect('/dashboard');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  const { data: project, error: projectError } = await db.from('projects').select('id,title').eq('id', id).single();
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
  const closed = overview.project_status === 'completed' || overview.project_stage === 'completed';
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
      <section className="panel space-y-4"><h2>Project Milestones</h2>{!rows.length && <p>No milestones registered for this project.</p>}
      {rows.map(row => { const p = record(row.progress), d = record(row.deadline), v = record(row.verification); const progress = percent(p.production_progress_percentage); return <article key={String(p.milestone_id)} className="rounded-lg border p-5 space-y-3">
        <div className="flex flex-wrap justify-between gap-2"><h3 className="font-semibold">{String(p.title)}</h3><span className={v.currently_verified === true ? 'text-green-700 font-semibold' : v.verification_state === 'reverification_required' ? 'text-red-700 font-semibold' : 'text-slate-700'}>{label(v.verification_state)}</span></div>
        <p>{count(p.completed_tasks)} / {count(p.required_tasks)} tasks completed · {progress === null ? 'Progress unavailable' : `${progress}%`}</p>
        {progress !== null && <progress className="w-full" max={100} value={progress} aria-label={`${String(p.title)} production progress`}/>}
        <div className="grid sm:grid-cols-2 gap-2 text-sm"><p>Production state: {label(p.production_state)}</p><p>Missing tasks: {count(p.missing_tasks)}</p><p>Planned start: {date(p.planned_start_date)}</p><p>Due date: {date(p.due_date)}</p><p>Production deadline: {label(d.deadline_classification)}</p><p>Verification deadline: {label(row.verification_deadline_classification)}</p><p>Incomplete prerequisites: {codes(p.incomplete_prerequisites)}</p><p>Invalid prerequisite approvals: {codes(v.invalid_prerequisites)}</p></div>
        {d.planned_start_passed === true && <p className="text-amber-800 text-sm">Planned start has passed.</p>}{d.prerequisite_schedule_risk === true && <p className="text-amber-800 text-sm">Incomplete prerequisites may affect this schedule.</p>}{d.prerequisite_schedule_overlap === true && <p className="text-amber-800 text-sm">Prerequisite deadline overlaps planned start.</p>}
        {typeof v.verified_at === 'string' && <p className="text-sm">Latest recorded verification: {v.verified_at}</p>}
      </article>; })}</section>
    </>}
  </main>;
}
