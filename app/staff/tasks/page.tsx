import Link from 'next/link';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

type Task = {
  task_id: string; project_id: string; project_title: string;
  task_type: string; status: string; due_date: string | null;
  updated_at: string; project_open: boolean; permitted_next_status: string | null;
};
const statuses = ['not_started','in_progress','awaiting_review','revision_required','on_hold','completed'];
function isTask(value: unknown): value is Task {
  if (!value || typeof value !== 'object') return false;
  const t = value as Task;
  return typeof t.task_id === 'string' && typeof t.project_id === 'string' &&
    typeof t.project_title === 'string' && typeof t.task_type === 'string' &&
    statuses.includes(t.status) && typeof t.updated_at === 'string' &&
    typeof t.project_open === 'boolean' && (t.due_date === null ||
    (typeof t.due_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.due_date))) &&
    (t.permitted_next_status === null || ['in_progress','awaiting_review'].includes(t.permitted_next_status));
}
function readable(value: string) { return value.replace(/_/g,' ').replace(/\b\w/g,c=>c.toUpperCase()); }

async function executeTask(projectId: string, taskId: string, version: string, nextStatus: string, formData: FormData) {
  'use server';
  const { db, user } = await currentUser();
  if (!user) redirect('/login');
  const { data: profile, error: profileError } = await db.from('profiles').select('role').eq('id',user.id).single();
  if (profileError || profile?.role !== 'specialist') redirect('/staff');
  if (formData.get('confirm') !== 'yes' || !['in_progress','awaiting_review'].includes(nextStatus)) redirect('/staff/tasks?result=invalid');
  const { data, error } = await db.rpc('update_my_production_task', {
    p_project_id: projectId, p_task_id: taskId, p_expected_updated_at: version, p_status: nextStatus
  });
  if (error) redirect('/staff/tasks?result='+(['PT409','40001','40P01'].includes(error.code) ? 'conflict' : 'rejected'));
  revalidatePath('/staff/tasks');
  revalidatePath('/staff');
  revalidatePath(`/staff/projects/${projectId}`);
  revalidatePath(`/admin/projects/${projectId}`);
  if (data?.task_id !== taskId || data?.project_id !== projectId || data?.status !== nextStatus) redirect('/staff/tasks?result=unconfirmed');
  redirect('/staff/tasks?result=saved');
}

export default async function SpecialistTasksPage({searchParams}: {searchParams: Promise<{result?: string}>}) {
  const query = await searchParams;
  const { db, user } = await currentUser();
  if (!user) redirect('/login');
  const { data: profile, error: profileError } = await db.from('profiles').select('role').eq('id',user.id).single();
  if (profileError || profile?.role !== 'specialist') redirect('/staff');
  const { data, error } = await db.rpc('get_my_production_tasks');
  const valid = !error && data?.workspace_version === '1.0' && data?.specialist_id === user.id && Array.isArray(data.tasks) && data.tasks.every(isTask);
  const tasks: Task[] = valid ? data.tasks : [];
  const today = new Date().toISOString().slice(0,10);
  const nextWeek = new Date(Date.parse(today+'T00:00:00Z')+7*86400000).toISOString().slice(0,10);
  const outstanding = tasks.filter(t=>t.project_open && t.status !== 'completed');
  const overdue = outstanding.filter(t=>t.due_date !== null && t.due_date < today);
  const upcoming = outstanding.filter(t=>t.due_date !== null && t.due_date >= today && t.due_date <= nextWeek);
  const metrics = [ ['Outstanding tasks',outstanding.length], ['In progress',outstanding.filter(t=>t.status==='in_progress').length], ['Awaiting review',outstanding.filter(t=>t.status==='awaiting_review').length], ['Revision required',outstanding.filter(t=>t.status==='revision_required').length], ['Overdue',overdue.length], ['Unscheduled',outstanding.filter(t=>t.due_date===null).length], ['Due today through next 7 days',upcoming.length] ] as const;
  return <main className="max-w-7xl mx-auto px-5 py-14">
    <p className="eyebrow">LEGAVORA TEAM WORKSPACE</p>
    <h1 className="heading text-4xl mt-3">My Production Tasks</h1>
    <p className="text-slate-600 mt-3">Manage your assigned production work and monitor deadlines. Dates are evaluated in UTC.</p>
    <nav className="flex flex-wrap gap-3 mt-6"><Link className="btn" href="/staff">Back to Staff Dashboard</Link><Link className="btn" href="/staff/tasks">Refresh tasks</Link></nav>
    {query.result && <p role={query.result==='saved'?'status':'alert'} className="panel mt-5">{query.result==='saved'?'Task status updated.':query.result==='conflict'?'Task changed or is no longer actionable. Review the refreshed task before trying again.':query.result==='unconfirmed'?'Update outcome could not be confirmed. Check the current task status before retrying.':query.result==='invalid'?'Confirm the requested action before submitting.':'Task update was rejected or unavailable. Refresh or contact management.'}</p>}
    {!valid ? <p role="alert" className="panel mt-8 text-red-700">Your production tasks are temporarily unavailable. Refresh or contact management.</p> : <>
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-8" aria-label="Personal workload">{metrics.map(([label,count])=><article key={label} className="panel"><p className="text-sm text-slate-600">{label}</p><p className="font-serif text-4xl mt-3">{count}</p></article>)}</section>
      <section className="mt-10"><h2 className="heading text-3xl">Assigned production work</h2><p className="text-sm text-slate-600 mt-3">Only tasks with a current compatible active project assignment are shown. This is not a lifetime task history.</p>
      {tasks.length===0 ? <p className="panel mt-5">No authorized production tasks are currently assigned to you.</p> : <div className="grid gap-4 mt-5">{tasks.map(t=><article className="panel space-y-3" key={t.task_id}>
        <div className="flex flex-wrap justify-between gap-3"><div><p className="text-sm text-slate-600">{t.project_title}</p><h3 className="font-serif text-xl">{readable(t.task_type)}</h3></div><span className="text-sm font-semibold">{readable(t.status)}</span></div>
        <p className="text-sm">Deadline: {t.due_date || 'Not scheduled'} {t.project_open && t.status!=='completed' && t.due_date && t.due_date<today && <strong className="text-red-700"> · Overdue</strong>}</p>
        <p className="text-sm text-slate-600">{!t.project_open ? 'Project closed' : t.permitted_next_status ? `Next permitted status: ${readable(t.permitted_next_status)}` : 'No specialist status change available'}</p>
        {t.project_open && ((['not_started','revision_required'].includes(t.status) && t.permitted_next_status==='in_progress') || (t.status==='in_progress' && t.permitted_next_status==='awaiting_review')) && t.permitted_next_status && <form className="border-t pt-3 space-y-3" action={executeTask.bind(null,t.project_id,t.task_id,t.updated_at,t.permitted_next_status)}>
          <p className="text-sm text-slate-600">{t.permitted_next_status==='awaiting_review'?'Submit any required deliverables in the project workspace first. This action requests management review; it does not approve deliverables or complete the task.':'Confirm that you are beginning or resuming this assigned work.'}</p>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="confirm" value="yes" required /> Confirm status change</label>
          <button type="submit" className="rounded-lg bg-[#0d1928] text-white px-5 py-3 text-sm font-semibold">{t.status==='not_started'?'Start Work':t.status==='revision_required'?'Resume Work':'Submit for Review'}</button>
        </form>}
        <Link className="btn" href={`/staff/projects/${encodeURIComponent(t.project_id)}`}>Open Project Workspace</Link>
      </article>)}</div>}
      </section></>}
  </main>;
}
