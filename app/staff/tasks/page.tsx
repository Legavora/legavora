import Link from 'next/link';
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

export default async function SpecialistTasksPage() {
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
  const metrics = [ ['Outstanding tasks',outstanding.length], ['In progress',outstanding.filter(t=>t.status==='in_progress').length], ['Awaiting review',outstanding.filter(t=>t.status==='awaiting_review').length], ['Revision required',outstanding.filter(t=>t.status==='revision_required').length], ['Overdue',overdue.length], ['Due today through next 7 days',upcoming.length] ] as const;
  return <main className="max-w-7xl mx-auto px-5 py-14">
    <p className="eyebrow">LEGAVORA TEAM WORKSPACE</p>
    <h1 className="heading text-4xl mt-3">My Production Tasks</h1>
    <p className="text-slate-600 mt-3">Monitor your assigned production work and deadlines. Dates are evaluated in UTC.</p>
    <nav className="flex flex-wrap gap-3 mt-6"><Link className="btn" href="/staff">Back to Staff Dashboard</Link><Link className="btn" href="/staff/tasks">Refresh tasks</Link></nav>
    {!valid ? <p role="alert" className="panel mt-8 text-red-700">Your production tasks are temporarily unavailable. Refresh or contact management.</p> : <>
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-8" aria-label="Personal workload">{metrics.map(([label,count])=><article key={label} className="panel"><p className="text-sm text-slate-600">{label}</p><p className="font-serif text-4xl mt-3">{count}</p></article>)}</section>
      <section className="mt-10"><h2 className="heading text-3xl">Assigned production work</h2><p className="text-sm text-slate-600 mt-3">Only tasks with a current compatible active project assignment are shown. This is not a lifetime task history.</p>
      {tasks.length===0 ? <p className="panel mt-5">No authorized production tasks are currently assigned to you.</p> : <div className="grid gap-4 mt-5">{tasks.map(t=><article className="panel space-y-3" key={t.task_id}>
        <div className="flex flex-wrap justify-between gap-3"><div><p className="text-sm text-slate-600">{t.project_title}</p><h3 className="font-serif text-xl">{readable(t.task_type)}</h3></div><span className="text-sm font-semibold">{readable(t.status)}</span></div>
        <p className="text-sm">Deadline: {t.due_date || 'Not scheduled'} {t.project_open && t.status!=='completed' && t.due_date && t.due_date<today && <strong className="text-red-700"> · Overdue</strong>}</p>
        <p className="text-sm text-slate-600">{!t.project_open ? 'Project closed' : t.permitted_next_status ? `Next permitted status: ${readable(t.permitted_next_status)}` : 'No specialist status change available'}</p>
        <Link className="btn" href={`/staff/projects/${encodeURIComponent(t.project_id)}`}>Open Project Workspace</Link>
      </article>)}</div>}
      </section></>}
  </main>;
}
