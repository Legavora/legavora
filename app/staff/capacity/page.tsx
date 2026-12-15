import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/supabase';

export const dynamic = 'force-dynamic';
type Data = Record<string, unknown>;
const object = (v: unknown): Data => v && typeof v === 'object' && !Array.isArray(v) ? v as Data : {};
const label = (v: unknown) => typeof v === 'string' ? v.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) : 'Not available';
const number = (v: unknown, suffix = '') => typeof v === 'number' && Number.isFinite(v) ? v.toLocaleString('en-GB', {maximumFractionDigits: 2}) + suffix : 'Not available';
const date = (v: unknown) => typeof v === 'string' && Number.isFinite(Date.parse(v)) ? new Date(v).toLocaleString('en-GB', {timeZone:'UTC', dateStyle:'medium', timeStyle:'short'}) + ' UTC' : 'Not recorded';
const fields = [
 ['weekly_capacity_hours','Configured weekly capacity',' hrs'],
 ['max_active_projects','Maximum active projects',''],
 ['max_active_tasks','Maximum outstanding tasks',''],
 ['active_projects','Active projects',''],
 ['outstanding_tasks','Outstanding tasks',''],
 ['remaining_project_capacity','Remaining project slots',''],
 ['remaining_task_capacity','Remaining task slots',''],
 ['in_progress_tasks','Tasks in progress',''],
 ['awaiting_review_tasks','Awaiting review',''],
 ['revision_required_tasks','Revision required',''],
 ['on_hold_tasks','On hold',''],
 ['overdue_tasks','Overdue tasks',''],
];
function Utilization({title,value}:{title:string;value:unknown}) {
 const valid=typeof value==='number' && Number.isFinite(value) && value>=0;
 return <div className="border rounded-lg p-4"><div className="flex justify-between gap-3"><h3 className="font-semibold">{title}</h3><span>{valid?number(value,'%'):'Not available'}</span></div>{valid && <div className="h-3 rounded-full bg-slate-200 overflow-hidden mt-3"><div className={`h-full ${value>100?'bg-red-700':'bg-[#a67c36]'}`} style={{width:`${Math.min(value,100)}%`}}/></div>}{valid && value>100 && <p className="text-sm text-red-700 mt-2">Configured limit exceeded. Contact management.</p>}</div>;
}
export default async function PersonalCapacityPage() {
 const {db,user}=await currentUser();
 if(!user) redirect('/login');
 const {data:profile,error:profileError}=await db.from('profiles').select('role').eq('id',user.id).single();
 if(profileError || profile?.role!=='specialist') redirect('/staff');
 const [capacity,expertise]=await Promise.all([
  db.rpc('get_specialist_capacity_status',{p_specialist_id:user.id}),
  db.from('specialist_expertise').select('skill_code,proficiency_level,is_active,verified_at').eq('specialist_id',user.id).order('skill_code').limit(100)
 ]);
 const c=object(capacity.data);
 const valid=!capacity.error && c.specialist_id===user.id && c.calculation_version==='1.0' && typeof c.capacity_configured==='boolean';
 const skills=expertise.data ?? [];
 return <main className="max-w-7xl mx-auto px-5 py-14">
  <p className="eyebrow">LEGAVORA TEAM WORKSPACE</p>
  <h1 className="heading text-4xl mt-3">My Capacity &amp; Expertise</h1>
  <p className="text-slate-600 mt-3">Review your management-configured availability, workload limits and verified professional skills.</p>
  <nav className="flex flex-wrap gap-3 mt-6"><Link className="btn" href="/staff">Staff Dashboard</Link><Link className="btn" href="/staff/tasks">My Production Tasks</Link><Link className="btn" href="/staff/performance">My Performance</Link><Link className="btn" href="/staff/capacity">Refresh</Link></nav>
  <section className="panel mt-8"><h2 className="heading text-2xl">Availability &amp; Workload</h2>
   {!valid ? <p role="alert" className="mt-4">Capacity information is temporarily unavailable.</p> : <>
    <p className="mt-4 font-semibold">Availability: {label(c.availability_status)}</p>
    {c.capacity_configured===false && <p className="mt-2 text-slate-600">Your capacity has not been configured by management.</p>}
    {typeof c.unavailable_until==='string' && <p className="mt-2">Expected return: {date(c.unavailable_until)}</p>}
    {c.availability_review_required===true && <p role="status" className="mt-3 text-amber-800">Your recorded return date requires management review. Availability does not change automatically.</p>}
    <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 mt-6">{fields.map(([key,title,suffix])=><div key={key} className="border rounded-lg p-4"><dt className="text-sm text-slate-600">{title}</dt><dd className="font-serif text-3xl mt-2">{number(c[key],suffix)}</dd></div>)}</dl>
    <div className="grid gap-4 md:grid-cols-2 mt-6"><Utilization title="Project utilization" value={c.project_utilization_percentage}/><Utilization title="Task utilization" value={c.task_utilization_percentage}/></div>
    <p className="text-sm text-slate-600 mt-5">Weekly capacity is configured availability, not measured working hours. Workload counts reflect open projects and outstanding assigned tasks. Deadline calculations use UTC.</p>
   </>}
  </section>
  <section className="panel mt-8"><h2 className="heading text-2xl">My Verified Expertise</h2>
   {expertise.error ? <p role="alert" className="mt-4">Expertise records are temporarily unavailable.</p> : skills.length===0 ? <p className="mt-4">No professional skills have been recorded yet.</p> : <>
    <p className="mt-3 text-slate-600">{skills.filter(s=>s.is_active===true).length} active verified skills. Inactive skills are retained for reference and are not active qualifications.</p>
    <div className="grid gap-4 md:grid-cols-2 mt-5">{skills.map(s=><article className="border rounded-lg p-4" key={s.skill_code}><h3 className="font-semibold">{label(s.skill_code)}</h3><p className="mt-2">{label(s.proficiency_level)} · {s.is_active?'Active':'Inactive'}</p><p className="text-sm text-slate-600 mt-2">Last verified: {date(s.verified_at)}</p></article>)}</div>
   </>}
  </section>
  <section className="panel mt-8"><h2 className="heading text-2xl">Configuration Requests</h2><p className="mt-3 text-slate-600">This workspace is read-only. Contact your Legavora publishing manager if your availability, capacity or professional expertise needs updating.</p></section>
 </main>;
}
