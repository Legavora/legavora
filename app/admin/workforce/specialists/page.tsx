import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/supabase';
export const dynamic = 'force-dynamic';
const route = '/admin/workforce/specialists';
const statuses = ['not_configured','available','limited','unavailable','on_leave'];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function management() {
  const {db,user} = await currentUser();
  if (!user) redirect('/login');
  const {data,error} = await db.from('profiles').select('role').eq('id',user.id).single();
  if (error || !data || !['admin','manager'].includes(data.role)) redirect('/dashboard');
  return db;
}
async function saveCapacity(form: FormData) {
  'use server';
  const db = await management();
  const id = String(form.get('specialist_id') ?? '');
  const version = String(form.get('version') ?? '');
  const status = String(form.get('availability') ?? '');
  const number = (key:string) => { const s = String(form.get(key) ?? '').trim(); return s === '' ? null : Number(s); };
  const hours = number('hours'), projects = number('projects'), tasks = number('tasks');
  const until = String(form.get('until') ?? '').trim();
  if (!uuid.test(id) || !statuses.includes(status) || (version && !Number.isFinite(Date.parse(version))) || (hours !== null && (!Number.isFinite(hours) || hours < 0 || hours > 168)) || (projects !== null && (!Number.isInteger(projects) || projects < 0 || projects > 1000)) || (tasks !== null && (!Number.isInteger(tasks) || tasks < 0 || tasks > 10000)) || (until && (!Number.isFinite(Date.parse(until)) || !/(Z|[+-]\d\d:\d\d)$/i.test(until)))) redirect(route+'?result=invalid');
  const {error} = await db.rpc('save_specialist_capacity', {
    p_specialist_id:id, p_expected_updated_at:version || null,
    p_availability_status:status, p_weekly_capacity_hours:hours,
    p_max_active_projects:projects, p_max_active_tasks:tasks,
    p_unavailable_until:until || null
  });
  redirect(route+'?result='+(error ? (['PT409','40001','40P01'].includes(error.code) ? 'conflict' : 'rejected') : 'saved'));
}
export default async function SpecialistCapacityPage({searchParams}:{searchParams:Promise<{result?:string}>}) {
  const db = await management();
  const params = await searchParams;
  const [staff,capacity,workload] = await Promise.all([
    db.from('profiles').select('id,full_name').eq('role','specialist').order('id').limit(100),
    db.from('specialist_capacity').select('specialist_id,availability_status,weekly_capacity_hours,max_active_projects,max_active_tasks,unavailable_until,updated_at').order('specialist_id').limit(1000),
    db.rpc('get_workforce_workload')
  ]);
  const messages:Record<string,string> = {saved:'Capacity configuration saved.',conflict:'Configuration changed since loading. Review the latest values before saving again.',invalid:'Invalid configuration values.',rejected:'Configuration was not saved. Check the values and current specialist eligibility.'};
  const metrics = workload.data?.monitoring_version === '1.0' && Array.isArray(workload.data.specialists) && !workload.error ? workload.data.specialists : [];
  return <main className="max-w-7xl mx-auto px-5 py-16">
    <p className="eyebrow">LEGAVORA OPERATIONS</p><h1 className="heading text-4xl mt-3">Specialist Capacity Management</h1>
    <p className="mt-3 text-slate-600">Configure specialist availability and workload limits. Changes do not automatically reassign existing work.</p>
    <nav className="flex flex-wrap gap-4 mt-6"><Link className="btn" href="/admin/workforce">Workforce Monitoring</Link><Link className="btn" href={route}>Refresh</Link></nav>
    {params.result && messages[params.result] && <p role="status" className="panel mt-5">{messages[params.result]}</p>}
    {staff.error || capacity.error ? <p role="alert" className="panel mt-6">Unable to load configuration records. Editing is disabled.</p> : <>
      <p className="text-sm text-slate-500 mt-6">Showing up to 100 specialists. Capacity is configured availability, not measured working hours. Return dates require management review.</p>
      {!(staff.data ?? []).length && <p className="panel mt-6">No specialists registered.</p>}
      <div className="grid gap-5 mt-6">{(staff.data ?? []).map(s=>{
        const c = (capacity.data ?? []).find(x=>x.specialist_id===s.id);
        const w = metrics.find((x:{specialist_id:string})=>x.specialist_id===s.id)?.workload;
        return <article className="panel" key={s.id}><h2 className="font-serif text-xl">{s.full_name || s.id}</h2>
          <p className="text-sm mt-2">{c ? 'Configuration recorded' : 'Configuration not recorded'}</p>
          {w ? <p className="text-sm mt-2">Active projects: {w.active_projects ?? 'Unavailable'} · Outstanding tasks: {w.outstanding_tasks ?? 'Unavailable'} · Remaining project slots: {w.remaining_project_capacity ?? 'Not configured'} · Remaining task slots: {w.remaining_task_capacity ?? 'Not configured'}</p> : <p className="text-sm mt-2">Workload snapshot unavailable.</p>}
          {!c && (capacity.data ?? []).length >= 1000 ? <p className="mt-4">Configuration lookup limit reached. Editing disabled for this record.</p> : <form action={saveCapacity} className="grid gap-4 mt-5">
            <input type="hidden" name="specialist_id" value={s.id}/><input type="hidden" name="version" value={c?.updated_at ?? ''}/>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <label className="grid gap-1">Availability<select name="availability" className="border rounded p-2" defaultValue={c?.availability_status ?? 'not_configured'}>{statuses.map(v=><option key={v} value={v}>{v.replaceAll('_',' ')}</option>)}</select></label>
              <label className="grid gap-1">Weekly capacity hours<input className="border rounded p-2" name="hours" type="number" min="0" max="168" step="0.01" defaultValue={c?.weekly_capacity_hours ?? ''}/></label>
              <label className="grid gap-1">Maximum active projects<input className="border rounded p-2" name="projects" type="number" min="0" max="1000" step="1" defaultValue={c?.max_active_projects ?? ''}/></label>
              <label className="grid gap-1">Maximum active tasks<input className="border rounded p-2" name="tasks" type="number" min="0" max="10000" step="1" defaultValue={c?.max_active_tasks ?? ''}/></label>
            </div>
            <label className="grid gap-1">Expected return (ISO 8601 with timezone; unavailable or on leave only)<input className="border rounded p-2" name="until" placeholder="2027-01-15T09:00:00Z" defaultValue={c?.unavailable_until ?? ''}/></label>
            <p className="text-sm text-slate-500">Configured statuses require all three capacity limits. Available and limited require positive limits. Clear the return date when changing to an available status.</p>
            <div><button className="btn" type="submit">Save capacity configuration</button></div>
          </form>}
        </article>;
      })}</div>
    </>}
  </main>;
}
