import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/supabase';

export const dynamic = 'force-dynamic';
type Data = Record<string, unknown>;
const obj = (v: unknown): Data => v && typeof v === 'object' && !Array.isArray(v) ? v as Data : {};
const DAY = 86400000;
const date = (n: number) => new Date(n).toISOString().slice(0,10);
function show(v: unknown, suffix = '') {
  return typeof v === 'number' && Number.isFinite(v) ? v.toLocaleString('en-GB',{maximumFractionDigits:2}) + suffix : 'Not available';
}
type Field = [string,string,string?];
function Metrics({data,fields}: {data:Data;fields:Field[]}) {
  return <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 mt-5">{fields.map(([key,label,suffix]) => <div key={key} className="border rounded-lg p-4"><dt className="text-sm text-slate-600">{label}</dt><dd className="font-serif text-3xl mt-2">{show(data[key],suffix)}</dd></div>)}</dl>;
}
const productivity: Field[] = [
 ['distinct_completed_tasks','Distinct completed tasks'],['completion_events','Completion events'],['on_time_completions','On-time completions'],['late_completions','Late completions'],['on_time_completion_percentage','On-time completion rate','%'],['deadline_measured_completions','Completions measured against deadlines'],['completions_without_deadline','Completions without deadlines'],['completions_with_context_changes','Completions with changed assignment or deadline'],['average_observed_cycle_hours','Average elapsed task cycle',' hrs'],['measured_completion_cycles','Measured task cycles'],['revision_transitions','Revision transitions'],['reopening_events','Reopening events']
];
const quality: Field[] = [
 ['total_submissions','Deliverables submitted'],['reviewed_submissions','Reviewed submissions'],['approved_submissions','Approved submissions'],['revision_requested_submissions','Revision requests'],['rejected_submissions','Rejected submissions'],['pending_or_unverified_submissions','Pending or unverified'],['approval_percentage','Approval rate','%'],['revision_percentage','Revision rate','%'],['rejection_percentage','Rejection rate','%'],['formally_resolved_submissions','Formally resolved submissions'],['unresolved_problem_submissions','Unresolved problem submissions'],['average_review_turnaround_hours','Average management review turnaround',' hrs'],['average_correction_turnaround_hours','Average correction turnaround',' hrs'],['measured_correction_turnarounds','Measured corrections']
];
export default async function SpecialistPerformancePage({searchParams}: {searchParams:Promise<{period?:string|string[]}>}) {
 const {db,user}=await currentUser();
 if(!user) redirect('/login');
 const {data:profile,error:profileError}=await db.from('profiles').select('role').eq('id',user.id).single();
 if(profileError || profile?.role!=='specialist') redirect('/staff');
 const query=await searchParams;
 const period=query.period==='7'?7:query.period==='90'?90:30;
 const now=Date.now();
 const start=new Date(date(now-(period-1)*DAY)+'T00:00:00Z').toISOString();
 const end=new Date(now).toISOString();
 const {data,error}=await db.rpc('get_my_specialist_performance',{p_period_start:start,p_period_end:end});
 const report=obj(data), p=obj(report.productivity), q=obj(report.quality);
 const valid=!error && report.performance_version==='1.0' && report.specialist_id===user.id && p.specialist_id===user.id && q.specialist_id===user.id && report.reporting_timezone==='UTC' && typeof report.observation_window_available==='boolean' && typeof report.historical_coverage_complete==='boolean' && Array.isArray(report.weekly_trends);
 const trends=valid && Array.isArray(report.weekly_trends)?report.weekly_trends.map(obj):[];
 const max=Math.max(1,...trends.map(t=>typeof t.completion_events==='number' && Number.isFinite(t.completion_events)?t.completion_events:0));
 return <main className="max-w-7xl mx-auto px-5 py-14">
  <p className="eyebrow">LEGAVORA TEAM WORKSPACE</p><h1 className="heading text-4xl mt-3">My Professional Performance</h1>
  <p className="text-slate-600 mt-3">Your recorded production activity and deliverable review outcomes.</p>
  <nav className="flex flex-wrap gap-3 mt-6"><Link className="btn" href="/staff">Staff Dashboard</Link><Link className="btn" href="/staff/tasks">My Production Tasks</Link></nav>
  <section className="panel mt-8"><h2 className="font-semibold">Reporting period (UTC)</h2><form method="get" className="flex flex-wrap items-end gap-3 mt-4"><label className="text-sm">Period<select name="period" defaultValue={String(period)} className="block border rounded-lg p-3 mt-1 bg-white"><option value="7">Last 7 calendar days</option><option value="30">Last 30 calendar days</option><option value="90">Last 90 calendar days</option></select></label><button className="btn" type="submit">Apply</button></form><p className="text-sm text-slate-600 mt-3">{start.slice(0,10)} to {end.slice(0,10)} (today through report generation).</p></section>
  {!valid ? <p role="alert" className="panel mt-6 text-red-700">Performance report temporarily unavailable. Please refresh or contact management.</p> : <>
   <section className="panel mt-8"><h2 className="heading text-2xl">Production Productivity</h2><p className="text-sm text-slate-600 mt-3">Completion means recorded management-approved task status. Elapsed cycles include waiting and review time, not actual working hours.</p>
   {report.historical_coverage_complete!==true && <p className="border rounded-lg p-4 mt-4 text-sm">The requested period includes time before recorded tracking or outside the available observation window. Figures cover recorded activity only.</p>}
   {report.observation_window_available===true ? <Metrics data={p} fields={productivity}/> : <p className="mt-4">No production tracking coverage for this period.</p>}
   <p className="text-sm text-slate-600 mt-4">Deadline rates exclude completions with changed assignment or deadline at completion. Missing-deadline and changed-context counts may overlap.</p></section>
   <section className="panel mt-8"><h2 className="heading text-2xl">Weekly Completion Trends</h2><p className="text-sm text-slate-600 mt-2">UTC weeks beginning Monday. Partial weeks and unavailable tracking are identified.</p>
   {trends.length===0 ? <p className="mt-4">No weekly records available.</p> : <div className="space-y-4 mt-5">{trends.map((t,i)=>{const count=t.completion_events;const available=(t.coverage==='covered'||t.coverage==='partial')&&typeof count==='number'&&Number.isFinite(count)&&count>=0;return <div key={i}><div className="flex flex-wrap justify-between gap-2 text-sm"><span>Week of {typeof t.week_start==='string'?t.week_start:'Unknown'} {t.coverage==='partial'?' (partial tracking)':''}</span><span>{available?show(count):'Not available'}</span></div>{available&&<div className="h-3 bg-slate-100 rounded-full mt-2 overflow-hidden"><div className="h-full bg-[#a67c36] rounded-full" style={{width:`${Math.min(100,Number(count)/max*100)}%`}}/></div>}</div>;})}</div>}</section>
   <section className="panel mt-8"><h2 className="heading text-2xl">Deliverable Quality</h2><p className="text-sm text-slate-600 mt-3">Submissions created in the selected period, with retained review outcomes as of the reporting cutoff. Rates use reviewed submissions only.</p><Metrics data={q} fields={quality}/></section>
   <p className="text-sm text-slate-600 mt-6">These indicators are descriptive, not a performance ranking. No automatic personnel decisions are made.</p>
  </>}
 </main>;
}
