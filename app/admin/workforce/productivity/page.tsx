import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/supabase';

export const dynamic = 'force-dynamic';
type Data = Record<string, unknown>;
type Query = Record<string, string | string[] | undefined>;
const obj = (v: unknown): Data => v && typeof v === 'object' && !Array.isArray(v) ? v as Data : {};
const rows = (v: unknown): Data[] => Array.isArray(v) ? v.map(obj) : [];
const label = (s: string) => s.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());
function show(v: unknown, key = ''): string {
  if (typeof v === 'number' && Number.isFinite(v)) return v.toLocaleString('en-GB', {maximumFractionDigits: 2}) + (key.endsWith('_percentage') ? '%' : '');
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'string' && v.trim()) return v;
  return 'Not available';
}
function Metrics({data, fields}: {data: Data; fields?: string[]}) {
  return <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 mt-4">{(fields ?? Object.keys(data)).map(k => <div key={k} className="border rounded-lg p-4"><dt className="text-sm text-slate-600">{label(k)}</dt><dd className="text-xl font-semibold mt-1 break-words">{show(data[k],k)}</dd></div>)}</dl>;
}
function Records({data, name, fields}: {data: Data[]; name: string; fields?: string[]}) {
  return data.length === 0 ? <p className="mt-4 text-slate-600">No records returned for this period.</p> : <div className="grid gap-3 mt-4">{data.slice(0,100).map((r,i) => <details className="panel" key={i}><summary className="cursor-pointer font-semibold">{show(r[name] ?? r.specialist_id)}{r.current_specialist === false ? ' (historical or non-specialist account)' : ''}</summary><Metrics data={r} fields={fields ?? Object.keys(r).filter(k=>k!==name)}/></details>)}<p className="text-sm text-slate-500">Showing {Math.min(data.length,100)} of {data.length} records.</p></div>;
}
function valid(d: Data, version: string, arrays: string[], objects: string[] = []) {
  return d[version] === '1.0' && arrays.every(k=>Array.isArray(d[k])) && objects.every(k=>Object.keys(obj(d[k])).length>0);
}
function ErrorNotice() {return <p role="alert" className="panel mt-4 text-red-700">This report is unavailable. Try refreshing or selecting another reporting period.</p>;}
function day(s: unknown): number | null {
  if(typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const n=Date.parse(s+'T00:00:00Z');
  return Number.isFinite(n) && new Date(n).toISOString().slice(0,10)===s ? n : null;
}
const date = (n: number) => new Date(n).toISOString().slice(0,10);
const DAY=86400000;
export default async function ProductivityPage({searchParams}: {searchParams: Promise<Query>}) {
  const {db,user}=await currentUser();
  if(!user) redirect('/login');
  const {data:profile,error}=await db.from('profiles').select('role').eq('id',user.id).single();
  if(error || !profile || !['admin','manager'].includes(profile.role)) redirect('/dashboard');
  const q=await searchParams;
  const today=Date.now();
  const endDefault=date(today);
  const startDefault=date(today-29*DAY);
  const start=q.start===undefined?startDefault:q.start;
  const end=q.end===undefined?endDefault:q.end;
  const granularity=q.granularity===undefined?'week':q.granularity;
  const a=day(start), b=day(end);
  const accepted=a!==null && b!==null && a<=b && b-a<366*DAY && a<=today && b<=Date.parse(endDefault+'T00:00:00Z') && (granularity==='week'||granularity==='month');
  let p:Data={}, quality:Data={}, h:Data={};
  let pOK=false,qOK=false,hOK=false;
  if(accepted && a!==null && b!==null) {
    const args={p_period_start:new Date(a).toISOString(),p_period_end:new Date(b+DAY).toISOString()};
    const [pr,qr,hr]=await Promise.all([db.rpc('get_specialist_productivity',args),db.rpc('get_deliverable_quality',args),db.rpc('get_historical_performance',{...args,p_granularity:granularity})]);
    p=obj(pr.data);quality=obj(qr.data);h=obj(hr.data);
    pOK=!pr.error && valid(p,'productivity_version',['specialists'],['workforce_summary']);
    qOK=!qr.error && valid(quality,'quality_analytics_version',['specialists'],['workforce_summary','management_review_summary']);
    hOK=!hr.error && valid(h,'historical_analytics_version',['historical_trends','production_task_performance','service_performance']);
  }
  const trends=rows(h.historical_trends);
  return <main className="max-w-7xl mx-auto px-5 py-16">
    <p className="eyebrow">LEGAVORA OPERATIONS</p><h1 className="heading text-4xl mt-3">Productivity Analytics</h1>
    <p className="mt-3 text-slate-600">Evidence-based production, quality and service reporting. Management access only.</p>
    <nav className="flex flex-wrap gap-3 mt-6"><Link className="btn" href="/admin">Administration</Link><Link className="btn" href="/admin/workforce">Workforce monitoring</Link><a className="btn" href="#production">Production</a><a className="btn" href="#quality">Quality</a><a className="btn" href="#history">Historical trends</a></nav>
    <form method="get" className="panel mt-6 grid gap-4 sm:grid-cols-4 items-end">
      <label className="text-sm">Start date (UTC)<input className="block border rounded p-2 w-full mt-1" type="date" name="start" required defaultValue={typeof start==='string'?start:startDefault} max={endDefault}/></label>
      <label className="text-sm">End date (inclusive, UTC)<input className="block border rounded p-2 w-full mt-1" type="date" name="end" required defaultValue={typeof end==='string'?end:endDefault} max={endDefault}/></label>
      <label className="text-sm">Trend interval<select className="block border rounded p-2 w-full mt-1" name="granularity" defaultValue={granularity==='month'?'month':'week'}><option value="week">Weekly</option><option value="month">Monthly</option></select></label>
      <button className="btn" type="submit">Apply reporting period</button>
    </form>
    <p className="text-sm text-slate-500 mt-3">Maximum 366 calendar days. Today is reported only through the current database time. Reports are separate read-only snapshots; no automatic rankings or personnel actions.</p>
    {!accepted?<p role="alert" className="panel mt-5 text-red-700">Choose valid dates, in order, no later than today, spanning at most 366 days.</p>:<>
    <section id="production" className="mt-12 scroll-mt-8"><h2 className="heading text-3xl">Production productivity</h2>{!pOK?<ErrorNotice/>:<>
      <p className="mt-3 text-sm">Tracking began: {show(p.tracking_started_at)}. Effective window: {show(p.effective_period_start)} to {show(p.effective_period_end)} (exclusive).</p>
      {p.observation_window_available!==true?<p className="panel mt-4">No observed production history in this period. Production metrics are unavailable.</p>:<>{p.historical_coverage_complete!==true&&<p className="mt-3 text-amber-800">Partial reporting coverage. Counts reflect observed events only.</p>}<Metrics data={obj(p.workforce_summary)}/><h3 className="font-semibold text-xl mt-6">Individual recorded activity</h3><Records data={rows(p.specialists)} name="specialist_name"/></>}
      <p className="text-sm text-slate-500 mt-4">Completions are attributed to recorded assignees, not proven individual contributions. Deadline rates use the deadline at completion and exclude simultaneous deadline or assignment changes. Earlier extensions may affect rates. Cycle duration includes waiting and review, not working hours.</p>
    </>}</section>
    <section id="quality" className="mt-12 scroll-mt-8"><h2 className="heading text-3xl">Deliverable quality</h2>{!qOK?<ErrorNotice/>:<><p className="text-sm mt-3">Submission cohort assessed through {show(quality.effective_period_end)} (exclusive).</p><Metrics data={obj(quality.workforce_summary)}/><h3 className="font-semibold text-xl mt-6">Management reviews during period</h3><Metrics data={obj(quality.management_review_summary)}/><h3 className="font-semibold text-xl mt-6">Individual submission outcomes</h3><Records data={rows(quality.specialists)} name="specialist_name"/><p className="text-sm text-slate-500 mt-4">Approval, revision and rejection percentages use reviewed submissions. Resolution percentage uses unsuccessful submissions. Pending or unverified submissions are excluded from review rates. Revision requests are not proof of poor performance.</p></>}</section>
    <section id="history" className="mt-12 scroll-mt-8"><h2 className="heading text-3xl">Historical performance</h2>{!hOK?<ErrorNotice/>:<><p className="text-sm mt-3">UTC {show(h.granularity)} reporting. Production tracking began {show(h.task_tracking_started_at)}. Earlier production history is unavailable.</p><Metrics data={h} fields={['service_verification_events','distinct_verified_services']}/>
      <div className="overflow-x-auto mt-5"><table className="w-full text-sm text-left"><thead><tr className="border-b">{['Period start (UTC)','Coverage','Task completions','Submissions','Reviews','Service verifications'].map(k=><th key={k} className="p-3">{k}</th>)}</tr></thead><tbody>{trends.map((r,i)=><tr key={i} className="border-b"><td className="p-3">{show(r.period_start)}</td><td className="p-3">{show(r.task_tracking_coverage)}</td><td className="p-3">{show(obj(r.production).completion_events)}</td><td className="p-3">{show(obj(r.deliverables).submissions)}</td><td className="p-3">{show(obj(r.management_reviews).reviews_performed)}</td><td className="p-3">{show(obj(r.service_verifications).service_verification_events)}</td></tr>)}</tbody></table></div>{trends.length===0&&<p className="mt-3">No reporting buckets returned.</p>}
      <h3 className="font-semibold text-xl mt-6">Production task type performance</h3><Records data={rows(h.production_task_performance)} name="task_type"/><h3 className="font-semibold text-xl mt-6">Service performance</h3><Records data={rows(h.service_performance)} name="service_code"/><p className="text-sm text-slate-500 mt-4">Repeated verifications may relate to the same service. Service duration uses the retained start date and includes waiting. Historical deliverable and service records may be incomplete; matching current completion is not an independent evidence audit.</p></>}</section>
    </>}
  </main>;
}
