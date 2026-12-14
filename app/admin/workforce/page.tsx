import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

type RecordData = Record<string, unknown>;
function record(value: unknown): RecordData {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as RecordData : {};
}
function rows(value: unknown): RecordData[] {
  return Array.isArray(value) ? value.filter(v => v && typeof v === 'object' && !Array.isArray(v)).map(record) : [];
}
function display(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value)) return value.toLocaleString('en-GB');
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'string' && value.trim()) return value;
  return 'Not specified';
}
function readable(value: unknown) {
  return display(value).replaceAll('_', ' ').replace(/\b\w/g, c => c.toUpperCase());
}
function dateTime(value: unknown) {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) return 'Not specified';
  return new Date(value).toLocaleString('en-GB', {timeZone:'UTC', dateStyle:'medium', timeStyle:'short'}) + ' UTC';
}
function projectLink(value: unknown) {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) ? `/admin/projects/${value}` : null;
}
function Metrics({data, fields}: {data: RecordData; fields: [string,string][]}) {
  return <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mt-5">{fields.map(([key,label]) => <div className="panel" key={key}><p className="text-sm text-slate-600">{label}</p><p className="text-2xl font-semibold mt-2">{display(data[key])}{key.endsWith('_percentage') && typeof data[key] === 'number' ? '%' : ''}</p></div>)}</div>;
}
function Details({data, fields}: {data:RecordData; fields:string[]}) {
  return <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 mt-4">{fields.map(key => <div key={key}><dt className="text-sm text-slate-500">{readable(key)}</dt><dd className="font-medium break-words">{display(data[key])}{key.endsWith('_percentage') && typeof data[key] === 'number' ? '%' : ''}</dd></div>)}</dl>;
}
function Unavailable() {return <p role="alert" className="panel mt-5 text-red-700">Monitoring data is unavailable. Refresh the page to try again.</p>;}
function valid(data: RecordData, version: string, summary: string, list: string) {
  return data[version] === '1.0' && Object.keys(record(data[summary])).length > 0 && Array.isArray(data[list]);
}
export default async function WorkforcePage() {
  const {db,user} = await currentUser();
  if (!user) redirect('/login');
  const {data:profile,error:profileError} = await db.from('profiles').select('role').eq('id',user.id).single();
  if (profileError || !profile || !['admin','manager'].includes(profile.role)) redirect('/dashboard');
  const [workloadResult,riskResult,deadlineResult] = await Promise.all([
    db.rpc('get_workforce_workload'), db.rpc('get_workforce_risks'), db.rpc('get_workforce_deadlines')
  ]);
  const workload = record(workloadResult.data), risk = record(riskResult.data), deadline = record(deadlineResult.data);
  const workloadOK = !workloadResult.error && valid(workload,'monitoring_version','workforce_summary','specialists') && Object.keys(record(workload.project_summary)).length > 0 && Object.keys(record(workload.task_summary)).length > 0;
  const riskOK = !riskResult.error && valid(risk,'risk_engine_version','risk_summary','risks');
  const deadlineOK = !deadlineResult.error && valid(deadline,'deadline_monitoring_version','deadline_summary','production_deadlines') && Array.isArray(deadline.specialist_availability) && Object.keys(record(deadline.availability_summary)).length > 0;
  const specialists = rows(workload.specialists), risks = rows(risk.risks), deadlines = rows(deadline.production_deadlines), availability = rows(deadline.specialist_availability);
  return <main className="max-w-7xl mx-auto px-5 py-16">
    <p className="eyebrow">LEGAVORA OPERATIONS</p>
    <h1 className="heading text-4xl mt-3">Workforce Monitoring</h1>
    <p className="text-slate-600 mt-3">Management oversight of specialist capacity, production risks, deadlines and availability.</p>
    <nav className="flex flex-wrap gap-4 mt-6"><Link className="btn" href="/admin">Administration</Link><Link className="btn" href="/admin/workforce">Refresh monitoring</Link><Link className="btn" href="/admin/workforce/productivity">Productivity Analytics</Link>{[['overview','Overview'],['specialists','Specialists'],['risks','Risks'],['deadlines','Deadlines'],['availability','Availability']].map(([id,label])=><a key={id} href={`#${id}`} className="btn">{label}</a>)}</nav>
    <p className="mt-5 text-sm text-slate-500">Read-only, on-demand assessments. Sections are calculated separately and may reflect slightly different snapshots. No assignments or availability settings are changed automatically.</p>
    <section id="overview" className="mt-12 scroll-mt-8"><h2 className="heading text-3xl">Workforce overview</h2>
    {!workloadOK ? <Unavailable/> : <><p className="text-sm text-slate-500 mt-2">Calculated: {dateTime(workload.generated_at)}</p>
    <Metrics data={record(workload.workforce_summary)} fields={[
      ['total_specialists','Total specialists'],['configured_specialists','Configured specialists'],['unconfigured_specialists','Configuration required'],['overloaded_specialists','Overloaded specialists'],['available_specialists','Available specialists'],['limited_specialists','Limited availability'],['unavailable_specialists','Unavailable specialists'],['specialists_on_leave','On leave'],['availability_reviews_required','Availability reviews required'],['specialists_with_project_capacity','Specialists with project capacity'],['specialists_with_task_capacity','Specialists with task capacity'],['active_project_commitments','Specialist project commitments'],['total_active_assignments','Active assignments'],['available_project_slots','Available project slots'],['available_task_slots','Available task slots'],['available_configured_weekly_hours','Configured available weekly hours'],['average_project_utilization_percentage','Mean project utilization'],['average_task_utilization_percentage','Mean task utilization'],['assigned_outstanding_tasks','Specialist outstanding tasks'],['assigned_in_progress_tasks','Specialist tasks in progress'],['assigned_awaiting_review_tasks','Specialist tasks awaiting review'],['assigned_revision_required_tasks','Specialist tasks requiring revision'],['assigned_on_hold_tasks','Specialist tasks on hold'],['assigned_overdue_tasks','Specialist overdue tasks']
    ]}/><p className="text-sm text-slate-500 mt-4">Project commitments count each specialist separately. Weekly hours are configured capacity, not hours worked. Utilization averages exclude undefined percentages and are not weighted.</p>
    <h3 className="font-serif text-xl mt-8">Project and task coverage</h3><Metrics data={record(workload.project_summary)} fields={[["total_open_projects","Open projects"],["projects_with_active_specialists","Projects with active specialists"]]}/><Metrics data={record(workload.task_summary)} fields={[["total_outstanding_tasks","Outstanding tasks"],["unassigned_outstanding_tasks","Unassigned tasks"],["invalid_specialist_allocations","Invalid allocations"],["total_overdue_tasks","Overdue tasks"],["unassigned_overdue_tasks","Unassigned overdue tasks"]]}/></>}
    </section>
    <section id="specialists" className="mt-12 scroll-mt-8"><h2 className="heading text-3xl">Individual specialist workloads</h2>{!workloadOK ? <Unavailable/> : specialists.length === 0 ? <p className="panel mt-5">No specialist accounts found.</p> : <div className="grid gap-4 mt-5">{specialists.map((s,i)=><details className="panel" key={String(s.specialist_id ?? i)}><summary className="cursor-pointer font-semibold">{s.specialist_name ? display(s.specialist_name) : `Specialist ${display(s.specialist_id)}`} — {readable(record(s.workload).availability_status)}</summary><Details data={record(s.workload)} fields={['capacity_configured','weekly_capacity_hours','max_active_projects','max_active_tasks','active_projects','active_assignments','outstanding_tasks','in_progress_tasks','awaiting_review_tasks','revision_required_tasks','on_hold_tasks','overdue_tasks','active_expertise_count','remaining_project_capacity','remaining_task_capacity','project_utilization_percentage','task_utilization_percentage','project_limit_exceeded','task_limit_exceeded','project_capacity_available','task_capacity_available','availability_review_required']}/></details>)}</div>}</section>
    <section id="risks" className="mt-12 scroll-mt-8"><h2 className="heading text-3xl">Operational risks</h2>{!riskOK ? <Unavailable/> : <><p className="mt-2 text-sm text-slate-600">Overall risk: <strong>{readable(risk.overall_risk_level)}</strong> · Calculated: {dateTime(risk.generated_at)}</p><Metrics data={record(risk.risk_summary)} fields={[["total_risks","Risk indicators"],["critical_risks","Critical"],["high_risks","High"],["medium_risks","Medium"],["affected_specialists","Specialists with direct alerts"],["affected_production_tasks","Affected tasks"],["affected_projects","Projects with task alerts"]]}/><p className="text-sm text-slate-500 mt-4">Capacity warning threshold: {display(risk.high_utilization_threshold_percentage)}%. Multiple indicators may apply to one task. Review and revision indicators do not establish poor performance.</p>{risks.length === 0 ? <p className="panel mt-5">No risk indicators detected.</p> : <div className="grid gap-3 mt-5">{risks.slice(0,100).map((r,i)=>{const href=projectLink(r.project_id);return <article className="panel" key={`${display(r.risk_code)}-${display(r.entity_id)}-${i}`}><p className={`text-sm font-semibold ${r.severity==='critical'?'text-red-700':r.severity==='high'?'text-amber-800':'text-slate-600'}`}>{readable(r.severity)} · {readable(r.risk_code)}</p><h3 className="font-semibold mt-2">{display(r.message)}</h3><p className="text-sm mt-2">{r.entity_type==='production_task'?readable(r.entity_name):display(r.entity_name ?? r.entity_id)} · Affected count: {display(r.affected_count)}</p>{href && <Link className="underline text-sm mt-2 inline-block" href={href}>View project</Link>}</article>})}<p className="text-sm text-slate-500">Showing {Math.min(100,risks.length)} of {risks.length} risk indicators, ordered by engine priority.</p></div>}</>}</section>
    <section id="deadlines" className="mt-12 scroll-mt-8"><h2 className="heading text-3xl">Production deadlines</h2>{!deadlineOK ? <Unavailable/> : <><p className="text-sm text-slate-500 mt-2">Monitoring date: {display(deadline.monitoring_date)} UTC · Calculated: {dateTime(deadline.generated_at)}</p><Metrics data={record(deadline.deadline_summary)} fields={[["total_outstanding_tasks","Outstanding tasks"],["overdue_tasks","Overdue"],["tasks_due_today","Due today"],["tasks_due_within_3_days","Due in 1–3 days"],["tasks_due_in_4_to_7_days","Due in 4–7 days"],["tasks_due_in_8_to_14_days","Due in 8–14 days"],["future_tasks","Future"],["unscheduled_tasks","Unscheduled"],["urgent_unassigned_tasks","Urgent unassigned tasks"],["urgent_unavailable_specialist_tasks","Urgent tasks with unavailable specialists"],["urgent_pending_reviews","Urgent pending reviews"],["projects_with_overdue_tasks","Projects with overdue tasks"],["invalid_specialist_allocations","Invalid allocations"]]}/>{deadlines.length===0?<p className="panel mt-5">No outstanding production tasks.</p>:<div className="grid gap-3 mt-5">{deadlines.slice(0,100).map((t,i)=>{const href=projectLink(t.project_id);return <article className="panel" key={String(t.task_id??i)}><p className={`text-sm font-semibold ${t.deadline_classification==='overdue'?'text-red-700':'text-slate-600'}`}>{readable(t.deadline_classification)}</p><h3 className="font-semibold mt-2">{readable(t.task_type)}</h3><p className="mt-1">{href?<Link href={href} className="underline">{display(t.project_title)}</Link>:display(t.project_title)}</p><Details data={t} fields={['task_status','due_date','days_until_due','specialist_name','unassigned','invalid_specialist_allocation']}/>{t.unassigned!==true && <p className="text-sm mt-3">Specialist availability: {readable(t.specialist_availability)}</p>}</article>})}<p className="text-sm text-slate-500">Showing {Math.min(100,deadlines.length)} of {deadlines.length} outstanding tasks, ordered by deadline priority.</p></div>}</>}</section>
    <section id="availability" className="mt-12 scroll-mt-8"><h2 className="heading text-3xl">Specialist availability</h2>{!deadlineOK ? <Unavailable/> : <><Metrics data={record(deadline.availability_summary)} fields={[["total_specialists","Total specialists"],["expired_availability_periods","Return reviews required"],["configuration_required","Configuration required"],["expected_returns_within_3_days","Expected returns within 3 days"],["expected_returns_in_4_to_7_days","Expected returns in 4–7 days"],["unavailable_without_return_date","Unavailable without return date"],["unavailable_specialists_with_work","Unavailable specialists with work"],["outstanding_tasks_with_unavailable_specialists","Outstanding tasks with unavailable specialists"]]}/><p className="text-sm text-slate-500 mt-4">Expected return dates are not confirmation of availability. Management must review expired periods.</p>{availability.length===0?<p className="panel mt-5">No specialist accounts found.</p>:<div className="grid gap-3 mt-5">{availability.map((s,i)=><article className="panel" key={String(s.specialist_id??i)}><h3 className="font-semibold">{display(s.specialist_name??s.specialist_id)}</h3><p className="mt-2">{readable(s.availability_classification)}</p><Details data={s} fields={['availability_status','outstanding_tasks','capacity_configured','availability_review_required','outstanding_work_requires_review']}/><p className="text-sm mt-3">Expected return: {dateTime(s.unavailable_until)}</p></article>)}</div>}</>}</section>
  </main>;
}
