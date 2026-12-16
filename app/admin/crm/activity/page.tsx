import Link from 'next/link';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { randomUUID } from 'node:crypto';
import { currentUser } from '@/lib/supabase';
import type { ReactNode } from 'react';

export const dynamic = 'force-dynamic';

const route='/admin/crm/activity';
const crm='/admin/crm';
const contactRoute='/admin/crm/contacts';
const pipeline='/admin/crm/pipeline';
const linkClass='text-sm font-semibold underline text-[#a67c36]';
const inputClass='block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 mt-2';
const channels=['email','phone','website_form','social_media','meeting','other','internal_note'];
const directions=['inbound','outbound','internal'];
const kinds=['outreach','internal_review'];
const filters=['all','pending','due','upcoming','suppressed','completed','cancelled'];
const states=['due','upcoming','contact_archived','outreach_suppressed','assignee_unavailable','completed','cancelled'];
type Data=Record<string,unknown>;
type Query=Record<string,string|string[]|undefined>;
type Db=Awaited<ReturnType<typeof currentUser>>['db'];

function object(v:unknown):Data {return v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Data:{};}
function rows(v:unknown):Data[]{return Array.isArray(v)?v.map(object):[];}
function textValue(v:unknown,fallback=''):string{return typeof v==='string'&&v.trim()?v:fallback;}
function label(v:unknown):string{return textValue(v,'Unavailable').replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase());}
function uuid(v:unknown):string|null{return typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)?v.toLowerCase():null;}
function integer(v:unknown):number|null{
  if((typeof v!=='number'&&typeof v!=='string')||(typeof v==='string'&&!/^\d+$/.test(v)))return null;
  const n=Number(v);return Number.isSafeInteger(n)&&n>=0?n:null;
}
function count(v:unknown):string{const n=integer(v);return n===null?'Unavailable':n.toLocaleString('en-US');}
function pageNumber(v:unknown):number{const n=integer(v);return n!==null&&n>=1&&n<=100000?n:1;}
function choice(v:unknown,allowed:string[],fallback:string):string{return typeof v==='string'&&allowed.includes(v)?v:fallback;}
function field(f:FormData,k:string):string{const v=f.get(k);return typeof v==='string'?v.trim():'';}
function timestamp(v:string):string|null{
  // The form explicitly asks for UTC. Do not interpret datetime-local in the
  // server's or the browser's timezone. Preserve seconds when supplied.
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?$/.test(v)||v<'0001-01-01T00:00')return null;
  const date=new Date(v+'Z');
  if(!Number.isFinite(date.getTime()))return null;
  const iso=date.toISOString();
  return iso.slice(0,16)===v.slice(0,16)&&(v.length<19||iso.slice(0,19)===v.slice(0,19))?iso:null;
}
function timeInput(v:unknown):string{
  if(typeof v!=='string')return '';
  const d=new Date(v);return Number.isFinite(d.getTime())?d.toISOString().slice(0,19):'';
}
function time(v:unknown):string{
  if(v===null)return 'Not set';
  if(typeof v!=='string')return 'Unavailable';
  const d=new Date(v);return Number.isFinite(d.getTime())?d.toLocaleString('en-GB',{timeZone:'UTC',dateStyle:'medium',timeStyle:'medium'})+' UTC':'Unavailable';
}
function href(params:Record<string,string>={}):string{
  const q=new URLSearchParams();for(const [k,v] of Object.entries(params))if(v)q.set(k,v);
  return q.toString()?route+'?'+q.toString():route;
}
function contactHref(cid:string):string{return contactRoute+'?'+new URLSearchParams({id:cid}).toString();}
function opportunityHref(id:string):string{return pipeline+'?'+new URLSearchParams({id}).toString();}
function notice(children:ReactNode,error=false){return <div className={`panel mt-5 ${error?'text-red-700':'text-slate-600'}`} role={error?'alert':'status'}>{children}</div>;}
const messages:Record<string,{message:string;error:boolean}>={
  logged:{message:'Communication recorded. No message was sent.',error:false},
  replayed:{message:'This communication was already recorded; no duplicate was created.',error:false},
  created:{message:'Follow-up created. No outbound communication or notification was sent.',error:false},
  saved:{message:'Follow-up updated.',error:false},
  completed:{message:'Follow-up completion recorded.',error:false},
  cancelled:{message:'Follow-up cancelled. Its history remains available.',error:false},
  invalid:{message:'Check required fields, UTC date/time, selected records and confirmation. Re-enter any unsaved fields.',error:true},
  stale:{message:'The follow-up changed since this page loaded. Review its latest state before resubmitting.',error:true},
  duplicate:{message:'This communication request conflicts with a recorded request. Review the communication history before logging another record.',error:true},
  denied:{message:'The requested activity operation is not authorized or the record is unavailable.',error:true},
  rejected:{message:'The database rejected the operation. Check contact identity, outreach suppression, archival state, staff assignment and current follow-up status.',error:true},
  unavailable:{message:'The operation could not be confirmed. Review the history and reminders before retrying to avoid duplicate records.',error:true},
};
function failure(error:{code?:string}|null):string{
  switch(error?.code){case '42501':return 'denied';case '40001':case '40P01':return 'stale';case '23505':return 'duplicate';case '22023':case '23503':case '23514':return 'rejected';default:return 'unavailable';}
}
function finish(cid:string|null,id:string|null,result:string):never{redirect(href({...(id?{id}:cid?{contact:cid}:{}),result}));}
async function authorized(){
  const {db,user}=await currentUser();if(!user)redirect('/login');
  const {data:profile,error}=await db.from('profiles').select('role').eq('id',user.id).single();
  if(error||!profile||!['admin','manager'].includes(profile.role))redirect('/dashboard');
  return {db,user};
}
function refresh(){revalidatePath(crm);revalidatePath(route);revalidatePath(contactRoute);revalidatePath(pipeline);}
function Pager({params,page,total,size,pageKey='page',title='Records'}:{params:Record<string,string>;page:number;total:number;size:number;pageKey?:string;title?:string}){
  const last=Math.min(100000,Math.max(1,Math.ceil(total/size)));
  const go=(n:number)=>href({...params,[pageKey]:String(n)});
  return <nav aria-label={title+' pagination'} className="flex flex-wrap gap-4 items-center mt-4 text-sm">
    <span className="text-slate-600">{total.toLocaleString('en-US')} {title.toLowerCase()} · Page {page} of {last}</span>
    {page>1&&<Link className={linkClass} href={go(Math.min(page-1,last))}>Previous</Link>}
    {page<last&&<Link className={linkClass} href={go(page+1)}>Next</Link>}
  </nav>;
}
function Status({value}:{value:unknown}){
  const v=textValue(value);
  return <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${['due','outreach_suppressed','contact_archived','assignee_unavailable','cancelled'].includes(v)?'bg-amber-50 text-amber-900':v==='completed'?'bg-emerald-50 text-emerald-800':'bg-slate-100 text-slate-700'}`}>{label(value)}</span>;
}
function Table({headers,data,empty}:{headers:string[];data:{key:string;cells:ReactNode[]}[];empty:string}){
  if(!data.length)return <p className="mt-4 text-slate-600 text-sm">{empty}</p>;
  return <div className="overflow-x-auto mt-4"><table className="w-full text-left text-sm">
    <thead className="border-b border-slate-200"><tr>{headers.map(h=><th scope="col" className="p-3 font-semibold whitespace-nowrap" key={h}>{h}</th>)}</tr></thead>
    <tbody>{data.map(r=><tr key={r.key} className="border-b border-slate-100 last:border-0">{r.cells.map((v,i)=>i===0?<th scope="row" key={i} className="p-3 font-medium align-top min-w-[160px]">{v}</th>:<td key={i} className="p-3 align-top">{v}</td>)}</tr>)}</tbody>
  </table></div>;
}
function FollowUpTable({items,showContact=false}:{items:Data[];showContact?:boolean}){
  return <Table headers={['Follow-up',...(showContact?['Contact']:[]),'Kind','Reminder state','Due (UTC)','Assignee']}
    empty="No follow-ups on this page." data={items.map((f,i)=>{const id=uuid(f.id),cid=uuid(f.contact_id);return {key:id??String(i),cells:[
      id?<Link className={linkClass} href={href({id})}>{textValue(f.title,'Untitled follow-up')}</Link>:textValue(f.title,'Unavailable'),
      ...(showContact?[cid?<Link className={linkClass} href={href({contact:cid})}>{textValue(f.contact_name,'Contact')}</Link>:textValue(f.contact_name,'Unavailable')]:[]),
      label(f.task_kind),<Status value={f.reminder_state}/>,time(f.due_at),textValue(f.assignee_name,'Unavailable')
    ]};})}/>;
}
function StaffSelect({staff,current}:{staff:Data[];current:string|null}){
  return <label className="block text-sm font-medium">Assigned to<select className={inputClass} name="assigned_to" required defaultValue={current??''}>
    <option value="" disabled>Select management staff</option>
    {current&&!staff.some(s=>uuid(s.id)===current)&&<option value={current} disabled>Previous assignee unavailable — select a replacement</option>}
    {staff.map(s=><option key={uuid(s.id)!} value={uuid(s.id)!}>{textValue(s.full_name,'Unnamed staff member')} ({label(s.role)})</option>)}
  </select></label>;
}
function OpportunitySelect({opportunities}:{opportunities:Data[]}){
  return <label className="block text-sm font-medium">Related opportunity (optional)<select name="opportunity_id" className={inputClass} defaultValue="">
    <option value="">Contact only</option>{opportunities.map(o=><option key={uuid(o.id)!} value={uuid(o.id)!}>{textValue(o.title,'Opportunity')} · {label(o.stage)}</option>)}
  </select></label>;
}

async function Directory({db,query,userId}:{db:Db;query:Query;userId:string}){
  const page=pageNumber(query.page),filter=choice(query.filter,filters,'pending'),assigned=choice(query.assigned,['all','mine'],'all');
  const {data,error}=await db.rpc('get_crm_follow_up_directory',{p_page:page,p_filter:filter,p_assigned_to:assigned==='mine'?userId:null,p_contact_id:null});
  const report=object(data),total=integer(report.total_follow_ups),size=integer(report.page_size);
  const available=!error&&report.page===page&&total!==null&&size!==null&&size>0&&Array.isArray(report.follow_ups);
  return <section className="mt-8"><div className="flex flex-wrap items-center justify-between gap-4"><h2 className="heading text-3xl">Follow-up reminders</h2>
    <Link className="btn" href={href({mode:'contact'})}>Choose contact to record activity</Link></div>
    <form className="panel grid gap-4 sm:grid-cols-3 sm:items-end mt-5" action={route} method="get">
      <label className="text-sm font-medium">Reminder state<select className={inputClass} name="filter" defaultValue={filter}>{filters.map(f=><option key={f} value={f}>{label(f)}</option>)}</select></label>
      <label className="text-sm font-medium">Assigned to<select className={inputClass} name="assigned" defaultValue={assigned}><option value="all">All</option><option value="mine">Assigned to me</option></select></label>
      <button className="btn" type="submit">Apply filters</button>
    </form>
    {!available?notice('Follow-up reminders are unavailable. Refresh before relying on the records.',true):<>
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mt-5">
        {[['Due',report.due_count],['Upcoming',report.upcoming_count],['Upcoming within 7 days',report.due_next_7_days_count],['Suppressed',report.suppressed_count],['Completed',report.completed_count],['Cancelled',report.cancelled_count]].map(([title,value])=><div key={String(title)} className="panel"><dt className="text-sm text-slate-600">{String(title)}</dt><dd className="text-2xl mt-3 font-semibold tabular-nums">{count(value)}</dd></div>)}
      </dl>
      <p className="text-xs text-slate-500 mt-3">Counts reflect the assignee filter, independent of the selected reminder state. Current as of {time(report.as_of)}. Suppressed reminders are not actionable.</p>
      <div className="panel mt-5"><FollowUpTable items={rows(report.follow_ups)} showContact/><Pager params={{filter,assigned}} page={page} total={total!} size={size!} title="Follow-ups"/></div>
    </>}
  </section>;
}

async function SelectContact({db,query}:{db:Db;query:Query}){
  const page=pageNumber(query.page),search=textValue(query.q).trim().slice(0,150),archive=choice(query.archive,['all','active','archived'],'all');
  const {data,error}=await db.rpc('get_crm_contact_directory',{p_search:search||null,p_page:page,p_archive_filter:archive,p_outreach_preference:null});
  const report=object(data),total=integer(report.total_contacts),size=integer(report.page_size);
  const available=!error&&report.page===page&&total!==null&&size!==null&&size>0&&Array.isArray(report.contacts);
  return <section className="mt-8"><h2 className="heading text-3xl">Choose contact</h2>
    <p className="mt-2 text-slate-600">Choose the contact whose communication history or follow-ups you want to manage. Archived contacts can retain historical activity; new reminders are prohibited.</p>
    <form method="get" action={route} className="panel mt-5 grid gap-4 sm:grid-cols-3 sm:items-end"><input type="hidden" name="mode" value="contact"/>
      <label className="text-sm font-medium">Search<input className={inputClass} name="q" maxLength={150} defaultValue={search} placeholder="Name, email or author number"/></label>
      <label className="text-sm font-medium">Contact state<select name="archive" defaultValue={archive} className={inputClass}>{['all','active','archived'].map(a=><option value={a} key={a}>{label(a)}</option>)}</select></label>
      <button className="btn" type="submit">Search contacts</button>
    </form>
    {!available?notice('Contact directory is unavailable.',true):<div className="panel mt-5">
      {rows(report.contacts).length===0?<p className="text-slate-600">No matching contacts on this page.</p>:<ul className="divide-y divide-slate-100">{rows(report.contacts).map((c,i)=>{
        const id=uuid(c.id);return <li key={id??String(i)} className="py-3 flex flex-wrap justify-between items-center gap-3"><div className="min-w-0"><p className="font-medium break-words">{textValue(c.display_name,'Contact')}</p><p className="text-xs mt-1 text-slate-600 break-all">{textValue(c.email,'No email recorded')} · {label(c.outreach_preference)}{c.archived_at?' · Archived':''}</p></div>{id&&<Link className={linkClass} href={href({contact:id})}>Manage activity</Link>}</li>;
      })}</ul>}
      <Pager params={{mode:'contact',q:search,archive}} page={page} total={total!} size={size!} title="Contacts"/>
    </div>}
  </section>;
}

async function ContactActivity({db,cid,query,userId}:{db:Db;cid:string;query:Query;userId:string}){
  const communicationPage=pageNumber(query.communication_page),followUpPage=pageNumber(query.follow_up_page),opportunityPage=pageNumber(query.opportunity_page);
  const [activityResult,opportunitiesResult]=await Promise.all([
    db.rpc('get_crm_contact_activity',{p_contact_id:cid,p_communication_page:communicationPage,p_follow_up_page:followUpPage}),
    db.rpc('get_crm_opportunity_directory',{p_search:null,p_page:opportunityPage,p_stage:'all',p_assigned_to:null,p_contact_id:cid})
  ]);
  const activity=object(activityResult.data),opportunityReport=object(opportunitiesResult.data);
  const communicationCount=integer(activity.communication_count),followUpCount=integer(activity.follow_up_count),size=integer(activity.page_size);
  const opportunityCount=integer(opportunityReport.total_opportunities),opportunitySize=integer(opportunityReport.page_size);
  const available=!activityResult.error&&uuid(activity.contact_id)===cid&&activity.communication_page===communicationPage&&activity.follow_up_page===followUpPage&&communicationCount!==null&&followUpCount!==null&&size!==null&&size>0&&Array.isArray(activity.communications)&&Array.isArray(activity.follow_ups)&&Array.isArray(activity.assignable_staff)&&(activity.archived_at===null||typeof activity.archived_at==='string')&&['not_assessed','contact_requested','do_not_contact'].includes(textValue(activity.outreach_preference));
  const opportunitiesAvailable=!opportunitiesResult.error&&opportunityReport.page===opportunityPage&&opportunityCount!==null&&opportunitySize!==null&&opportunitySize>0&&Array.isArray(opportunityReport.opportunities);
  const opportunities=rows(opportunityReport.opportunities).filter(o=>uuid(o.id)&&uuid(o.contact_id)===cid);
  const staff=rows(activity.assignable_staff).filter(s=>uuid(s.id)&&['admin','manager'].includes(textValue(s.role)));
  const archived=activity.archived_at!==null;
  const suppressed=activity.outreach_preference==='do_not_contact';
  // A server-rendered UUID is bound to this form submission. An identical
  // replay from the same form returns the same communication record.
  const requestId=randomUUID();
  const nowInput=new Date().toISOString().slice(0,16);
  const base={contact:cid,communication_page:String(communicationPage),follow_up_page:String(followUpPage),opportunity_page:String(opportunityPage)};

  async function recordCommunication(form:FormData){
    'use server';
    const {db:actionDb}=await authorized();
    if(!available||!opportunitiesAvailable)finish(cid,null,'denied');
    const opportunityInput=field(form,'opportunity_id'),opportunity=uuid(opportunityInput);
    const channel=field(form,'channel'),direction=field(form,'direction'),subject=field(form,'subject'),summary=field(form,'summary');
    const occurred=timestamp(field(form,'occurred_at')),confirmed=field(form,'confirmed')==='yes';
    if((opportunityInput&&!opportunity)||!channels.includes(channel)||!directions.includes(direction)||(channel==='internal_note')!==(direction==='internal')||
      !subject||subject.length>250||!summary||summary.length>5000||!occurred||Date.parse(occurred)>Date.now()+300000||!confirmed)finish(cid,null,'invalid');
    const {data,error}=await actionDb.rpc('record_crm_communication',{
      p_request_id:requestId,p_contact_id:cid,p_opportunity_id:opportunity,p_channel:channel,p_direction:direction,p_subject:subject,p_summary:summary,p_occurred_at:occurred,p_confirmed:confirmed
    });
    if(error)finish(cid,null,failure(error));
    const result=object(data);
    if(uuid(result.communication_id)!==requestId||uuid(result.contact_id)!==cid||typeof result.replayed!=='boolean')finish(cid,null,'unavailable');
    refresh();finish(cid,null,result.replayed?'replayed':'logged');
  }
  async function createFollowUp(form:FormData){
    'use server';
    const {db:actionDb}=await authorized();
    if(!available||!opportunitiesAvailable||archived)finish(cid,null,'denied');
    const opportunityInput=field(form,'opportunity_id'),opportunity=uuid(opportunityInput),kind=field(form,'task_kind'),title=field(form,'title'),notes=field(form,'notes');
    const due=timestamp(field(form,'due_at')),assignee=uuid(field(form,'assigned_to'));
    if((opportunityInput&&!opportunity)||!kinds.includes(kind)||(kind==='outreach'&&suppressed)||!title||title.length>250||notes.length>3000||!due||!assignee)finish(cid,null,'invalid');
    const {data,error}=await actionDb.rpc('save_crm_follow_up',{
      p_follow_up_id:null,p_expected_version:null,p_contact_id:cid,p_opportunity_id:opportunity,p_task_kind:kind,p_title:title,p_notes:notes||null,p_due_at:due,p_assigned_to:assignee
    });
    if(error)finish(cid,null,failure(error));
    const result=object(data),id=uuid(result.follow_up_id);
    if(!id||uuid(result.contact_id)!==cid||result.status!=='pending'||!integer(result.record_version))finish(cid,null,'unavailable');
    refresh();finish(cid,id,'created');
  }

  if(!available)return notice('This contact activity record is unavailable. Choose another contact or refresh.',true);
  return <section className="mt-8">
    <div className="flex flex-wrap justify-between items-start gap-4"><div><h2 className="heading text-3xl break-words">{textValue(activity.contact_name,'Contact activity')}</h2>
      <p className="text-sm mt-3">Outreach preference: <Status value={activity.outreach_preference}/> {archived&&<span className="text-amber-800 ml-2">Archived contact</span>}</p></div>
      <Link className={linkClass} href={contactHref(cid)}>Manage contact</Link>
    </div>
    {archived?notice('Archived contact: historical communications can still be documented. New follow-ups and completion are blocked.'):suppressed?notice('Outreach is suppressed for this contact. Record only genuine past activity, or create an internal review reminder. Do not initiate outreach.'):null}
    {!opportunitiesAvailable?notice('Related opportunities are unavailable. Activity creation is disabled until they load.',true):<>
      {(opportunityCount??0)>(opportunitySize??0)&&<div className="panel mt-5"><p className="text-sm text-slate-600">Select the required opportunity page before entering information. Pagination reloads unsaved fields.</p><Pager params={base} page={opportunityPage} total={opportunityCount!} size={opportunitySize!} pageKey="opportunity_page" title="Related opportunities"/></div>}
      <div className="grid gap-6 lg:grid-cols-2 mt-6">
        <section className="panel"><h3 className="font-serif text-2xl">Record communication</h3><p className="text-sm text-slate-600 mt-2">Log a real communication or internal note that already occurred. This does not send messages or authorize future outreach.</p>
          <form action={recordCommunication} className="space-y-4 mt-5">
            <OpportunitySelect opportunities={opportunities}/>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-medium">Channel<select name="channel" className={inputClass} defaultValue="" required><option value="" disabled>Select channel</option>{channels.map(c=><option key={c} value={c}>{label(c)}</option>)}</select></label>
              <label className="block text-sm font-medium">Direction<select name="direction" className={inputClass} defaultValue="" required><option value="" disabled>Select direction</option>{directions.map(d=><option key={d} value={d}>{label(d)}</option>)}</select></label>
            </div><p className="text-xs text-slate-500">Internal direction must use the internal note channel.</p>
            <label className="block text-sm font-medium">Subject<input name="subject" className={inputClass} required maxLength={250}/></label>
            <label className="block text-sm font-medium">Summary<textarea name="summary" className={inputClass} required rows={5} maxLength={5000}/></label>
            <label className="block text-sm font-medium">Occurred at (UTC)<input type="datetime-local" name="occurred_at" className={inputClass} required defaultValue={nowInput} step={60}/><span className="block mt-1 text-xs text-slate-500">Enter UTC date and time, not local time.</span></label>
            <label className="flex gap-3 items-start text-sm"><input className="mt-1" type="checkbox" name="confirmed" value="yes" required/><span>I confirm this communication or internal note already occurred and the summary is accurate.</span></label>
            <button className="btn" type="submit">Record communication</button>
          </form>
        </section>
        <section className="panel"><h3 className="font-serif text-2xl">Create follow-up</h3>
          {archived?<p className="text-sm text-amber-800 mt-3">Archived contacts cannot receive new follow-ups.</p>:staff.length===0?<p className="text-sm text-red-700 mt-3">No assignable management staff are available.</p>:
          <><p className="text-sm text-slate-600 mt-2">Create a management reminder. No automatic email or message is sent.</p>
            <form action={createFollowUp} className="space-y-4 mt-5"><OpportunitySelect opportunities={opportunities}/>
              <label className="block text-sm font-medium">Follow-up kind<select name="task_kind" className={inputClass} defaultValue={suppressed?'internal_review':''} required>
                <option value="" disabled>Select kind</option>{kinds.filter(k=>!suppressed||k==='internal_review').map(k=><option key={k} value={k}>{label(k)}</option>)}
              </select></label>
              <label className="block text-sm font-medium">Title<input name="title" className={inputClass} maxLength={250} required/></label>
              <label className="block text-sm font-medium">Notes<textarea name="notes" className={inputClass} rows={4} maxLength={3000}/></label>
              <label className="block text-sm font-medium">Due date and time (UTC)<input className={inputClass} type="datetime-local" name="due_at" step={60} required/><span className="block mt-1 text-xs text-slate-500">Enter the intended time in UTC.</span></label>
              <StaffSelect staff={staff} current={staff.some(s=>uuid(s.id)===userId)?userId:null}/>
              <button type="submit" className="btn">Create follow-up</button>
            </form>
          </>}
        </section>
      </div>
    </>}
    <section className="panel mt-6"><h3 className="font-serif text-xl">Communication history</h3>
      <Table headers={['Communication','Channel / direction','Occurred','Recorded by','Preference when recorded']} empty="No communications on this page." data={rows(activity.communications).map((c,i)=>({key:uuid(c.id)??String(i),cells:[
        <div className="min-w-[220px]"><p>{textValue(c.subject,'Communication')}</p><p className="mt-1 whitespace-pre-wrap break-words font-normal text-slate-600">{textValue(c.summary)}</p>{uuid(c.opportunity_id)&&<Link className={linkClass} href={opportunityHref(uuid(c.opportunity_id)!)}>Related opportunity</Link>}</div>,
        <span>{label(c.channel)} · {label(c.direction)}</span>,time(c.occurred_at),textValue(c.recorder_name,'Unavailable'),
        <span>{label(c.contact_preference_at_recording)}{c.contact_archived_at_recording===true?' · Archived':''}</span>
      ]}))}/>
      <Pager params={base} page={communicationPage} total={communicationCount!} size={size!} title="Communications" pageKey="communication_page"/>
    </section>
    <section className="panel mt-6"><h3 className="font-serif text-xl">Follow-up history</h3><FollowUpTable items={rows(activity.follow_ups)}/>
      <Pager params={base} page={followUpPage} total={followUpCount!} size={size!} title="Follow-ups" pageKey="follow_up_page"/>
    </section>
  </section>;
}

async function FollowUpEditor({db,id}:{db:Db;id:string}){
  const result=await db.rpc('get_crm_follow_up_detail',{p_follow_up_id:id});
  const report=object(result.data),follow=object(report.follow_up),cid=uuid(follow.contact_id),version=integer(follow.record_version);
  const state=textValue(follow.reminder_state),status=textValue(follow.status),kind=textValue(follow.task_kind),opportunity=uuid(follow.opportunity_id);
  const valid=!result.error&&uuid(follow.id)===id&&cid!==null&&(version??0)>0&&states.includes(state)&&['pending','completed','cancelled'].includes(status)&&kinds.includes(kind);
  const activityResult=valid&&cid&&status==='pending'?await db.rpc('get_crm_contact_activity',{p_contact_id:cid,p_communication_page:1,p_follow_up_page:1}):null;
  const activity=object(activityResult?.data);
  const staffAvailable=activityResult!==null&&!activityResult.error&&uuid(activity.contact_id)===cid&&Array.isArray(activity.assignable_staff);
  const staff=rows(activity.assignable_staff).filter(s=>uuid(s.id)&&['admin','manager'].includes(textValue(s.role)));
  // A missing assignee can be repaired by selecting active management staff.
  // Archived contacts and opted-out outreach cannot be edited or completed.
  const canEdit=valid&&status==='pending'&&staffAvailable&&staff.length>0&&['due','upcoming','assignee_unavailable'].includes(state);
  const canComplete=valid&&status==='pending'&&['due','upcoming'].includes(state);
  const canCancel=valid&&status==='pending';
  const dueDefault=timeInput(follow.due_at);
  async function saveFollowUp(form:FormData){
    'use server';
    const {db:actionDb}=await authorized();
    if(!canEdit||!cid||!version)finish(cid,id,'denied');
    const title=field(form,'title'),notes=field(form,'notes'),due=timestamp(field(form,'due_at')),assigned=uuid(field(form,'assigned_to'));
    if(!title||title.length>250||notes.length>3000||!due||!assigned)finish(cid,id,'invalid');
    // Preserve original contact, opportunity, task kind and record version.
    const {data,error}=await actionDb.rpc('save_crm_follow_up',{
      p_follow_up_id:id,p_expected_version:version,p_contact_id:cid,p_opportunity_id:opportunity,p_task_kind:kind,p_title:title,p_notes:notes||null,p_due_at:due,p_assigned_to:assigned
    });
    if(error)finish(cid,id,failure(error));
    const result=object(data);
    if(uuid(result.follow_up_id)!==id||uuid(result.contact_id)!==cid||result.status!=='pending'||!integer(result.record_version))finish(cid,id,'unavailable');
    refresh();finish(cid,id,'saved');
  }
  async function resolveFollowUp(form:FormData){
    'use server';
    const {db:actionDb}=await authorized();
    if(!canCancel||!cid||!version)finish(cid,id,'denied');
    const next=field(form,'status'),reason=field(form,'resolution_notes'),confirmed=field(form,'confirmed')==='yes';
    if(!['completed','cancelled'].includes(next)||(next==='completed'&&!canComplete)||!reason||reason.length>2000||!confirmed)finish(cid,id,'invalid');
    // The database re-evaluates suppression and the expected record version.
    const {data,error}=await actionDb.rpc('resolve_crm_follow_up',{
      p_follow_up_id:id,p_expected_version:version,p_status:next,p_resolution_notes:reason,p_confirmed:confirmed
    });
    if(error)finish(cid,id,failure(error));
    const result=object(data);
    if(uuid(result.follow_up_id)!==id||uuid(result.contact_id)!==cid||result.status!==next||!integer(result.record_version))finish(cid,id,'unavailable');
    refresh();finish(cid,id,next);
  }
  if(!valid||!cid)return notice('This follow-up record is unavailable.',true);
  return <section className="mt-8">
    <div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="heading text-3xl break-words">{textValue(follow.title,'Follow-up')}</h2><p className="text-sm mt-3"><Status value={state}/> <span className="ml-2 text-slate-500">Version {count(version)}</span></p></div><Link className={linkClass} href={href({contact:cid})}>Contact activity</Link></div>
    <div className="panel mt-5"><dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {[
        {title:'Contact',value:<Link className={linkClass} href={contactHref(cid)}>{textValue(follow.contact_name,'Contact')}</Link>},
        {title:'Opportunity',value:opportunity?<Link className={linkClass} href={opportunityHref(opportunity)}>{textValue(follow.opportunity_title,'Opportunity')}</Link>:'Not linked'},
        {title:'Kind',value:label(kind)},{title:'Current contact preference',value:label(follow.outreach_preference)},
        {title:'Assigned to',value:textValue(follow.assignee_name,'Unavailable')},{title:'Due (UTC)',value:time(follow.due_at)},
        {title:'Notes',value:textValue(follow.notes,'Not recorded')},{title:'Status',value:label(status)},
        {title:'Resolution',value:textValue(follow.resolution_notes,'Not recorded')},{title:'Resolved at',value:time(follow.resolved_at)},
      ].map(x=><div key={x.title} className="min-w-0"><dt className="text-xs text-slate-500">{x.title}</dt><dd className="mt-1 text-sm whitespace-pre-wrap break-words">{x.value}</dd></div>)}
    </dl></div>
    {status!=='pending'?notice('This follow-up is resolved and read-only. It cannot be reopened.'):!canEdit?notice('This follow-up cannot be edited in its current state. Cancellation remains available.'):state==='assignee_unavailable'?notice('Reassign this follow-up to an available management staff member before completion.'):null}
    <div className="grid gap-6 lg:grid-cols-2 mt-6">
      {canEdit&&<form action={saveFollowUp} className="panel space-y-4"><h3 className="font-serif text-2xl">Edit follow-up</h3>
        <p className="text-sm text-slate-600">Contact, related opportunity and kind remain unchanged.</p>
        <label className="block text-sm font-medium">Title<input name="title" className={inputClass} defaultValue={textValue(follow.title)} maxLength={250} required/></label>
        <label className="block text-sm font-medium">Notes<textarea name="notes" className={inputClass} defaultValue={textValue(follow.notes)} maxLength={3000} rows={4}/></label>
        <label className="block text-sm font-medium">Due date and time (UTC)<input name="due_at" type="datetime-local" className={inputClass} defaultValue={dueDefault} step={1} required/></label>
        <StaffSelect staff={staff} current={uuid(follow.assigned_to)}/><button className="btn" type="submit">Save follow-up</button>
      </form>}
      {canCancel&&<form action={resolveFollowUp} className="panel space-y-4"><h3 className="font-serif text-2xl">Resolve follow-up</h3>
        <p className="text-sm text-slate-600">Completion documents actual work performed. Cancellation preserves the reminder history. Resolved reminders cannot be reopened.</p>
        {!canComplete&&<p className="text-sm text-amber-800">Completion is unavailable because this reminder is suppressed. You may cancel it.</p>}
        <label className="block text-sm font-medium">Resolution<select className={inputClass} name="status" defaultValue="" required><option value="" disabled>Select resolution</option>{canComplete&&<option value="completed">Completed</option>}<option value="cancelled">Cancelled</option></select></label>
        <label className="block text-sm font-medium">Resolution notes<textarea className={inputClass} name="resolution_notes" rows={4} maxLength={2000} required/></label>
        <label className="flex items-start gap-3 text-sm"><input className="mt-1" type="checkbox" name="confirmed" value="yes" required/><span>I confirm the actual resolution and understand it is final.</span></label>
        <button className="btn" type="submit">Record resolution</button>
      </form>}
    </div>
    <section className="panel mt-6"><h3 className="font-serif text-xl">Follow-up audit history</h3>
      {!Array.isArray(report.events)?<p role="alert" className="mt-3 text-red-700">History unavailable.</p>:<><p className="text-sm text-slate-600 mt-2">Showing {rows(report.events).length} of {count(report.event_count)} events.</p>
        <Table headers={['Event','Version','Recorded by','Time','Status / reason']} empty="No audit history returned." data={rows(report.events).map((e,i)=>({key:uuid(e.id)??String(i),cells:[label(e.event_type),count(e.record_version),textValue(e.actor_name,'Unavailable'),time(e.created_at),
          <div>{label(object(e.details).status)}<p className="text-slate-600 whitespace-pre-wrap break-words mt-1">{textValue(object(e.details).resolution_notes,textValue(object(e.details).reason,'—'))}</p></div>]}))}/>
      </>}
    </section>
  </section>;
}

export default async function CrmActivityManagementPage({searchParams}:{searchParams:Promise<Query>}){
  const {db,user}=await authorized();
  const query=await searchParams,id=uuid(query.id),cid=uuid(query.contact);
  const invalid=(query.id!==undefined&&!id)||(query.contact!==undefined&&!cid);
  const code=typeof query.result==='string'&&Object.prototype.hasOwnProperty.call(messages,query.result)?query.result:'';
  const banner=code?messages[code]:null;
  return <main className="max-w-7xl mx-auto px-5 py-16">
    <p className="eyebrow">LEGAVORA OPERATIONS</p><h1 className="heading text-4xl mt-3">CRM Communications &amp; Follow-ups</h1>
    <p className="mt-3 text-slate-600">Maintain communication history and actionable management reminders, respecting contact restrictions.</p>
    <nav aria-label="Activity navigation" className="flex flex-wrap gap-4 mt-6">
      <Link className={linkClass} href={crm}>CRM overview</Link><Link className={linkClass} href={contactRoute}>Contact management</Link><Link className={linkClass} href={pipeline}>Sales pipeline</Link>
      <Link className={linkClass} href={route}>Reminder directory</Link><Link className={linkClass} href={href({mode:'contact'})}>Choose contact</Link>
    </nav>
    {banner&&notice(banner.message,banner.error)}
    {invalid?notice('Invalid record identifier. Return to the reminder directory.',true):id?<FollowUpEditor db={db} id={id}/>:cid?<ContactActivity db={db} cid={cid} query={query} userId={user.id}/>:query.mode==='contact'?<SelectContact db={db} query={query}/>:<Directory db={db} query={query} userId={user.id}/>}
  </main>;
}



