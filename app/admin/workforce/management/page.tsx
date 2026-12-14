import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/supabase';

export const dynamic = 'force-dynamic';
type Data = Record<string, unknown>;
function record(v: unknown): Data { return v && typeof v === 'object' && !Array.isArray(v) ? v as Data : {}; }
function display(v: unknown) { return typeof v === 'number' && Number.isFinite(v) ? v.toLocaleString('en-GB') : 'Unavailable'; }
function Summary({title, data, fields, href}: {title:string; data:Data|null; fields:[string,string][]; href:string}) {
  return <section className="panel"><h2 className="font-serif text-2xl">{title}</h2>{data === null ? <p role="alert" className="mt-4 text-red-700">Report unavailable. Refresh to retry.</p> : <dl className="grid grid-cols-2 gap-4 mt-5">{fields.map(([key,label]) => <div key={key}><dt className="text-sm text-slate-600">{label}</dt><dd className="text-2xl font-semibold mt-1">{display(data[key])}</dd></div>)}</dl>}<Link className="btn inline-block mt-6" href={href}>View detailed report</Link></section>;
}
function count(v: unknown): number | null { return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null; }
function Bars({title,items,note}: {title:string;items:{label:string;value:unknown}[];note?:string}) {
  const max=Math.max(1,...items.map(i=>count(i.value)??0));
  return <section className="panel"><h3 className="font-serif text-xl">{title}</h3>{items.length===0?<p className="mt-4 text-sm text-slate-500">No records available.</p>:<div className="grid gap-3 mt-5">{items.map((i,index)=>{const n=count(i.value);return <div key={index}><div className="flex justify-between gap-3 text-sm"><span>{i.label}</span><strong>{n===null?'Unavailable':display(n)}</strong></div>{n!==null&&<div aria-hidden="true" className="h-2 rounded bg-slate-200 mt-1 overflow-hidden"><div className="h-full rounded bg-[#a67c36]" style={{width:`${n/max*100}%`}}/></div>}</div>})}</div>}{note&&<p className="text-xs text-slate-500 mt-4">{note}</p>}</section>;
}
function items(data:Data|null,fields:[string,string][]) {return fields.map(([key,label])=>({label,value:data?.[key]}));}
export default async function WorkforceManagementPage() {
  const {db,user} = await currentUser();
  if (!user) redirect('/login');
  const {data:profile,error} = await db.from('profiles').select('role').eq('id',user.id).single();
  if (error || !profile || !['admin','manager'].includes(profile.role)) redirect('/dashboard');
  const end = new Date();
  const start = new Date(end.getTime()-30*86400000);
  const period = {p_period_start:start.toISOString(),p_period_end:end.toISOString()};
  const [w,r,d,p,q,h] = await Promise.all([db.rpc('get_workforce_workload'),db.rpc('get_workforce_risks'),db.rpc('get_workforce_deadlines'),db.rpc('get_specialist_productivity',period),db.rpc('get_deliverable_quality',period),db.rpc('get_historical_performance',{...period,p_granularity:'week'})]);
  function summary(result:{data:unknown;error:unknown},version:string,key:string) { const data=record(result.data); const s=record(data[key]); return !result.error && data[version]==='1.0' && Object.keys(s).length ? s : null; }
  const workload=summary(w,'monitoring_version','workforce_summary');
  const risks=summary(r,'risk_engine_version','risk_summary');
  const deadlines=summary(d,'deadline_monitoring_version','deadline_summary');
  const productivity=record(p.data).observation_window_available===true ? summary(p,'productivity_version','workforce_summary') : null;
  const quality=summary(q,'quality_analytics_version','workforce_summary');
  const history=record(h.data);
  const historyOK=!h.error&&history.historical_analytics_version==='1.0'&&Array.isArray(history.historical_trends);
  const trends=historyOK?(history.historical_trends as unknown[]).map(record):[];
  const weekly=(key:string,metric:string)=>trends.map(t=>({label:typeof t.period_start==='string'?t.period_start.slice(0,10)+(key==='production'&&t.task_tracking_coverage==='partial'?' (partial)':''):'Unknown period',value:record(t[key])[metric]}));
  const modules=[['Capacity management','Configure availability, weekly capacity and workload limits.','/admin/workforce/specialists'],['Expertise management','Manage professional skills and proficiency.','/admin/workforce/specialists/expertise'],['Workforce monitoring','Inspect workloads, risks, deadlines and availability.','/admin/workforce'],['Productivity and quality analytics','Explore production, review and service verification reports.','/admin/workforce/productivity']];
  return <main className="max-w-7xl mx-auto px-5 py-16">
    <p className="eyebrow">LEGAVORA OPERATIONS</p><h1 className="heading text-4xl mt-3">Workforce Management Centre</h1><p className="mt-3 text-slate-600">Central management oversight of specialist resources and production performance.</p>
    <nav className="flex flex-wrap gap-3 mt-6"><Link className="btn" href="/admin">Administration</Link><Link className="btn" href="/admin/workforce/management">Refresh overview</Link>{profile.role==='admin' && <Link className="btn" href="/admin/staff">Staff administration</Link>}</nav>
    <section className="mt-10"><h2 className="heading text-3xl">Management modules</h2><div className="grid gap-4 md:grid-cols-2 mt-5">{modules.map(([title,description,href])=><article className="panel" key={href}><h3 className="font-serif text-xl">{title}</h3><p className="text-slate-600 mt-2">{description}</p><Link className="btn inline-block mt-4" href={href}>Open module</Link></article>)}</div></section>
    <section className="mt-12"><h2 className="heading text-3xl">Current operational overview</h2><p className="text-sm text-slate-500 mt-2">Read-only assessments calculated independently on page load.</p><div className="grid gap-4 lg:grid-cols-3 mt-5">
      <Summary title="Workforce" data={workload} href="/admin/workforce#overview" fields={[["total_specialists","Specialists"],["unconfigured_specialists","Configuration required"],["overloaded_specialists","Overloaded specialists"],["assigned_outstanding_tasks","Assigned outstanding tasks"]]}/>
      <Summary title="Operational risks" data={risks} href="/admin/workforce#risks" fields={[["total_risks","Risk indicators"],["critical_risks","Critical"],["high_risks","High"],["medium_risks","Medium"]]}/>
      <Summary title="Deadlines" data={deadlines} href="/admin/workforce#deadlines" fields={[["overdue_tasks","Overdue"],["tasks_due_today","Due today"],["tasks_due_within_3_days","Due in 1–3 days"],["unscheduled_tasks","Unscheduled"]]}/>
    </div></section>
    <section className="mt-12"><h2 className="heading text-3xl">Recent performance</h2><p className="text-sm text-slate-500 mt-2">Rolling 30 days: {start.toISOString()} to {end.toISOString()} (UTC, end exclusive). Production figures cover recorded events only.</p>{record(p.data).historical_coverage_complete!==true && <p className="mt-3 text-sm text-amber-800">Full production history is not confirmed for this period. Missing history must not be interpreted as inactivity.</p>}<div className="grid gap-4 md:grid-cols-2 mt-5">
      <Summary title="Production productivity" data={productivity} href="/admin/workforce/productivity" fields={[["recorded_completion_events","Completion events"],["distinct_completed_tasks","Distinct completed tasks"],["on_time_completions","On-time completions"],["unattributed_completion_events","Unattributed completions"]]}/>
      <Summary title="Deliverable quality" data={quality} href="/admin/workforce/productivity" fields={[["total_submissions","Submissions"],["approved_submissions","Approved"],["revision_requested_submissions","Revision requested"],["pending_or_unverified_submissions","Pending or unverified"]]}/>
    </div><p className="text-sm text-slate-500 mt-4">Review outcomes do not establish individual fault. These reports do not measure actual working hours or perform automatic personnel decisions.</p></section>
    <section className="mt-12"><h2 className="heading text-3xl">Visual operational indicators</h2><p className="text-sm text-slate-500 mt-2">Bars are scaled independently within each chart. Counts are shown alongside every bar.</p><div className="grid gap-4 md:grid-cols-2 mt-5">
      <Bars title="Specialist availability" items={items(workload,[["available_specialists","Available"],["limited_specialists","Limited"],["unavailable_specialists","Unavailable"],["specialists_on_leave","On leave"],["unconfigured_specialists","Configuration required"]])} note="Configuration indicators may overlap availability categories."/>
      <Bars title="Operational risk indicators" items={items(risks,[["critical_risks","Critical"],["high_risks","High"],["medium_risks","Medium"]])} note="Multiple indicators may apply to one task or specialist."/>
      <Bars title="Production deadlines" items={items(deadlines,[["overdue_tasks","Overdue"],["tasks_due_today","Today"],["tasks_due_within_3_days","1–3 days"],["tasks_due_in_4_to_7_days","4–7 days"],["tasks_due_in_8_to_14_days","8–14 days"],["future_tasks","Future"],["unscheduled_tasks","Unscheduled"]])}/>
      <Bars title="Deliverable outcomes — 30 days" items={items(quality,[["approved_submissions","Approved"],["revision_requested_submissions","Revision requested"],["rejected_submissions","Rejected"],["pending_or_unverified_submissions","Pending or unverified"]])} note="Submission cohort; outcomes recorded before the reporting cutoff."/>
      <Bars title="Weekly recorded task completions" items={weekly('production','completion_events')} note="UTC reporting periods. Partial weeks and incomplete tracking coverage limit comparisons. Unavailable history is not zero activity."/>
      <Bars title="Weekly service verifications" items={weekly('service_verifications','service_verification_events')} note="Retained verification records; repeated verifications count separately."/>
    </div>{!historyOK&&<p role="alert" className="mt-4 text-red-700">Historical report unavailable. Refresh to retry.</p>}</section>
  </main>;
}
