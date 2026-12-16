import Link from 'next/link';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { currentUser } from '@/lib/supabase';
import type { ReactNode } from 'react';

export const dynamic = 'force-dynamic';

const route = '/admin/crm/pipeline';
const crm = '/admin/crm';
const contacts = '/admin/crm/contacts';
const linkClass = 'text-sm font-semibold underline text-[#a67c36]';
const inputClass = 'block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 mt-2';
const stages = ['new','contacted','qualified','proposal_preparation','proposal_sent','negotiation','nurture','on_hold','won','lost'];
const types = ['new_author','existing_author_service','other'];
type Data = Record<string, unknown>;
type Query = Record<string, string | string[] | undefined>;
type Db = Awaited<ReturnType<typeof currentUser>>['db'];

function object(value:unknown):Data { return value!==null&&typeof value==='object'&&!Array.isArray(value)?value as Data:{}; }
function rows(value:unknown):Data[] { return Array.isArray(value)?value.map(object):[]; }
function textValue(value:unknown,fallback=''):string { return typeof value==='string'&&value.trim()?value:fallback; }
function label(value:unknown):string { return textValue(value,'Unavailable').replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase()); }
function uuid(value:unknown):string|null { return typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)?value.toLowerCase():null; }
function integer(value:unknown):number|null {
  if((typeof value!=='number'&&typeof value!=='string')||(typeof value==='string'&&!/^\d+$/.test(value)))return null;
  const n=Number(value);return Number.isSafeInteger(n)&&n>=0?n:null;
}
function count(value:unknown):string { const n=integer(value);return n===null?'Unavailable':n.toLocaleString('en-US'); }
function pageNumber(value:unknown):number { const n=integer(value);return n!==null&&n>=1&&n<=100000?n:1; }
function choice(value:unknown,allowed:string[],fallback:string):string { return typeof value==='string'&&allowed.includes(value)?value:fallback; }
function field(form:FormData,key:string):string { const v=form.get(key);return typeof v==='string'?v.trim():''; }
function cents(value:string):number|null {
  if(!/^\d{1,14}(\.\d{1,2})?$/.test(value))return null;
  const [whole,fraction='']=value.split('.');
  const n=Number(whole+fraction.padEnd(2,'0'));
  return Number.isSafeInteger(n)&&n>0?n:null;
}
function dollars(value:unknown):string|null {
  const d=typeof value==='string'&&/^\d+$/.test(value)?value:integer(value)===null?null:String(value);
  if(d===null)return null;
  const n=d.replace(/^0+(?=\d)/,'').padStart(3,'0');
  return n.slice(0,-2)+'.'+n.slice(-2);
}
function money(value:unknown,currency:unknown):string {
  if(currency!=='USD')return 'Currency unavailable';
  if(value===null)return 'Not estimated';
  const d=dollars(value);if(d===null)return 'Unavailable';
  const [whole,fraction]=d.split('.');
  return '$'+whole.replace(/\B(?=(\d{3})+(?!\d))/g,',')+'.'+fraction;
}
function dateOnly(value:unknown):string|null {
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value<'0001-01-01')return null;
  const d=new Date(value+'T00:00:00Z');
  return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value?value:null;
}
function showDate(value:unknown,time=false):string {
  if(value===null)return 'Not set';
  if(typeof value!=='string')return 'Unavailable';
  const d=new Date(value);
  return Number.isFinite(d.getTime())?(time?d.toLocaleString('en-GB',{timeZone:'UTC',dateStyle:'medium',timeStyle:'short'})+' UTC':d.toLocaleDateString('en-GB',{timeZone:'UTC',dateStyle:'medium'})):'Unavailable';
}
function href(params:Record<string,string>={}):string {
  const q=new URLSearchParams();for(const [k,v] of Object.entries(params))if(v)q.set(k,v);
  return q.toString()?route+'?'+q.toString():route;
}
function editorHref(id:string|null,contact:string|null,params:Record<string,string>={}):string {
  return href({...params,...(id?{id}:{mode:'new',contact:contact??''})});
}
function detailHref(id:string):string {return crm+'?'+new URLSearchParams({tab:'pipeline',record:id}).toString();}
function contactHref(id:string):string {return contacts+'?'+new URLSearchParams({id}).toString();}
function notice(children:ReactNode,error=false){return <div className={`panel mt-5 ${error?'text-red-700':'text-slate-600'}`} role={error?'alert':'status'}>{children}</div>;}
const messages:Record<string,{message:string;error:boolean}>={
  created:{message:'Opportunity created. Review its details and current stage below.',error:false},
  saved:{message:'Opportunity details saved.',error:false},
  stage:{message:'Opportunity stage updated and documented.',error:false},
  invalid:{message:'Check the required fields, amount, date, selections and confirmation. Unsaved details must be re-entered.',error:true},
  duplicate:{message:'This onboarding application or acceptance evidence is already associated with another opportunity. Review the existing record.',error:true},
  stale:{message:'The opportunity has changed. Review its latest state before submitting again.',error:true},
  denied:{message:'This opportunity or operation is unavailable or not authorized.',error:true},
  rejected:{message:'The operation was rejected. Review the contact state, links, assignee and current opportunity stage. A won opportunity requires matching accepted onboarding or commercial agreement evidence; closing is final.',error:true},
  unavailable:{message:'The operation could not be confirmed. Review the current opportunity or directory before retrying.',error:true},
};
function failure(error:{code?:string}|null):string {
  switch(error?.code){case '42501':return 'denied';case '23505':return 'duplicate';case '40001':case '40P01':return 'stale';
  case '22023':case '23514':case '23503':return 'rejected';default:return 'unavailable';}
}
function finish(id:string|null,contact:string|null,result:string):never {redirect(editorHref(id,contact,{result}));}
async function authorized() {
  const {db,user}=await currentUser();if(!user)redirect('/login');
  const {data:profile,error}=await db.from('profiles').select('role').eq('id',user.id).single();
  if(error||!profile||!['admin','manager'].includes(profile.role))redirect('/dashboard');
  return {db,user};
}
function refresh(){revalidatePath(crm);revalidatePath(route);revalidatePath(contacts);}
function Pager({params,page,total,size,pageKey='page',title='Records'}:{params:Record<string,string>;page:number;total:number;size:number;pageKey?:string;title?:string}){
  const last=Math.min(100000,Math.max(1,Math.ceil(total/size)));
  const go=(n:number)=>href({...params,[pageKey]:String(n)});
  return <nav aria-label={title+' pagination'} className="flex flex-wrap items-center gap-4 mt-4 text-sm">
    <span className="text-slate-600">{total.toLocaleString('en-US')} {title.toLowerCase()} · Page {page} of {last}</span>
    {page>1&&<Link className={linkClass} href={go(Math.min(page-1,last))}>Previous</Link>}
    {page<last&&<Link className={linkClass} href={go(page+1)}>Next</Link>}
  </nav>;
}
function Metrics({items}:{items:{title:string;value:string;note?:string}[]}){
  return <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mt-5">{items.map(x=><div key={x.title} className="panel min-w-0"><dt className="text-sm text-slate-600">{x.title}</dt><dd className="mt-3 text-2xl tabular-nums font-semibold break-words">{x.value}</dd>{x.note&&<p className="mt-2 text-sm text-slate-500">{x.note}</p>}</div>)}</dl>;
}

async function Directory({db,query,userId}:{db:Db;query:Query;userId:string}){
  const search=textValue(query.q).trim().slice(0,150),page=pageNumber(query.page);
  const stage=choice(query.stage,['all','open',...stages],'all');
  const assigned=choice(query.assigned,['all','mine'],'all');
  const contact=uuid(query.contact);
  if(query.contact!==undefined&&!contact)return notice('Invalid contact filter. Return to the pipeline directory.',true);
  const {data,error}=await db.rpc('get_crm_opportunity_directory',{p_search:search||null,p_page:page,p_stage:stage,p_assigned_to:assigned==='mine'?userId:null,p_contact_id:contact});
  const report=object(data),total=integer(report.total_opportunities),size=integer(report.page_size);
  const available=!error&&report.page===page&&report.currency==='USD'&&total!==null&&size!==null&&size>0&&Array.isArray(report.opportunities)&&Array.isArray(report.stage_counts);
  return <section className="mt-8">
    <div className="flex flex-wrap gap-4 items-center justify-between"><h2 className="heading text-3xl">Opportunity directory</h2>
      <Link href={editorHref(null,contact)} className="btn">Create opportunity</Link>
    </div>
    <form method="get" action={route} className="panel mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
      {contact&&<input type="hidden" name="contact" value={contact}/>}
      <label className="text-sm font-medium">Search<input name="q" defaultValue={search} maxLength={150} className={inputClass} placeholder="Title, contact or email"/></label>
      <label className="text-sm font-medium">Stage<select className={inputClass} name="stage" defaultValue={stage}>{['all','open',...stages].map(s=><option key={s} value={s}>{label(s)}</option>)}</select></label>
      <label className="text-sm font-medium">Assignee<select name="assigned" defaultValue={assigned} className={inputClass}><option value="all">All</option><option value="mine">Assigned to me</option></select></label>
      <button type="submit" className="btn">Apply filters</button>
      <div className="flex flex-wrap gap-4"><Link className={linkClass} href={route}>Reset filters</Link>{contact&&<Link className={linkClass} href={contactHref(contact)}>Selected contact</Link>}</div>
    </form>
    {!available?notice('The sales pipeline is unavailable. Refresh before relying on the results.',true):<>
      <Metrics items={[
        {title:'Open opportunities',value:count(report.open_opportunities)},
        {title:'Open estimate (USD)',value:money(report.open_estimated_value_cents,report.currency),note:count(report.open_estimate_count)+' estimated opportunities; not revenue'},
        {title:'Open without estimate',value:count(report.open_unestimated_count)},
        {title:'Overdue expected closure',value:count(report.overdue_expected_close_count)},
      ]}/>
      <div className="panel mt-5"><h3 className="font-serif text-xl">Stage breakdown</h3><p className="text-sm text-slate-600 mt-2">Counts reflect the search, assignee and contact filters independently of the selected stage.</p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5 mt-4">{rows(report.stage_counts).map((s,i)=>{
          const stageName=textValue(s.stage);return <Link className="p-3 rounded-md border border-slate-200 hover:bg-slate-50" key={stageName||String(i)} href={href({q:search,stage:stageName,assigned,contact:contact??''})}>
          <span className="block text-xs text-slate-600">{label(stageName)}</span><span className="block text-lg font-semibold mt-1">{count(s.opportunity_count)}</span></Link>;
        })}</div>
      </div>
      <div className="panel mt-5">
        {rows(report.opportunities).length===0?<p className="text-slate-600">{total===0?'No matching opportunities yet.':'No opportunities on this page.'}</p>:
        <div className="overflow-x-auto"><table className="w-full text-sm text-left">
          <thead className="border-b border-slate-200"><tr>{['Opportunity','Contact','Stage','Estimate (USD)','Assignee','Expected close'].map(h=><th key={h} scope="col" className="p-3 font-semibold whitespace-nowrap">{h}</th>)}</tr></thead>
          <tbody>{rows(report.opportunities).map((o,i)=>{const id=uuid(o.id),cid=uuid(o.contact_id);return <tr key={id??String(i)} className="border-b border-slate-100 last:border-0">
            <th scope="row" className="p-3 font-medium min-w-[160px]">{id?<Link className={linkClass} href={editorHref(id,null)}>{textValue(o.title,'Untitled opportunity')}</Link>:textValue(o.title,'Unavailable')}<p className="font-normal text-xs text-slate-500 mt-1">{label(o.opportunity_type)}</p></th>
            <td className="p-3">{cid?<Link className={linkClass} href={contactHref(cid)}>{textValue(o.contact_name,'Contact')}</Link>:textValue(o.contact_name,'Unavailable')}</td>
            <td className="p-3">{label(o.stage)}</td><td className="p-3 tabular-nums">{money(o.estimated_value_cents,o.currency)}</td>
            <td className="p-3">{textValue(o.assignee_name,'Unassigned')}</td><td className="p-3">{showDate(o.expected_close_date)}{o.expected_close_overdue===true&&<p className="mt-1 text-xs text-amber-800">Overdue</p>}</td>
          </tr>;})}</tbody>
        </table></div>}
        <Pager params={{q:search,stage,assigned,contact:contact??''}} page={page} total={total!} size={size!} title="Opportunities"/>
      </div>
    </>}
  </section>;
}

async function SelectContact({db,query}:{db:Db;query:Query}){
  const search=textValue(query.q).trim().slice(0,150),page=pageNumber(query.page);
  const {data,error}=await db.rpc('get_crm_contact_directory',{p_search:search||null,p_page:page,p_archive_filter:'active',p_outreach_preference:null});
  const report=object(data),total=integer(report.total_contacts),size=integer(report.page_size);
  const available=!error&&report.page===page&&total!==null&&size!==null&&size>0&&Array.isArray(report.contacts);
  return <section className="mt-8"><h2 className="heading text-3xl">Select a contact</h2>
    <p className="mt-2 text-slate-600">An opportunity belongs to one active contact. Create the contact first if it is not listed.</p>
    <form action={route} method="get" className="panel flex flex-wrap gap-4 items-end mt-5">
      <input type="hidden" name="mode" value="new"/>
      <label className="text-sm font-medium flex-1 min-w-[180px]">Search contacts<input name="q" defaultValue={search} maxLength={150} className={inputClass} placeholder="Name, email or author number"/></label>
      <button className="btn" type="submit">Search</button><Link className={linkClass} href={contacts+'?mode=new'}>Create contact</Link>
    </form>
    {!available?notice('Contacts are unavailable. Refresh before selecting a record.',true):<div className="panel mt-5">
      {rows(report.contacts).length===0?<p className="text-slate-600">No matching active contacts on this page.</p>:<ul className="divide-y divide-slate-100">
        {rows(report.contacts).map((c,i)=>{const id=uuid(c.id);return <li key={id??String(i)} className="py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0"><p className="font-medium break-words">{textValue(c.display_name,'Contact')}</p><p className="mt-1 text-xs text-slate-600 break-all">{textValue(c.email,'No email recorded')} · {label(c.outreach_preference)}{uuid(c.author_id)?' · Linked author':''}</p></div>
          {id&&<Link className={linkClass} href={editorHref(null,id)}>Select contact</Link>}
        </li>;})}
      </ul>}
      <Pager params={{mode:'new',q:search}} page={page} total={total!} size={size!} title="Contacts"/>
    </div>}
  </section>;
}

export default async function CrmSalesPipelinePage({searchParams}:{searchParams:Promise<Query>}){
  const {db,user}=await authorized();
  const query=await searchParams;
  const id=uuid(query.id);
  const isNew=query.mode==='new'&&query.id===undefined;
  const requestedContact=uuid(query.contact);
  const invalid=(query.id!==undefined&&!id)||(query.contact!==undefined&&!requestedContact);
  const isEditor=!invalid&&(id!==null||(isNew&&requestedContact!==null));
  const resultCode=typeof query.result==='string'&&Object.prototype.hasOwnProperty.call(messages,query.result)?query.result:'';
  const banner=resultCode?messages[resultCode]:null;
  const detailResult=!invalid&&id?await db.rpc('get_crm_opportunity_detail',{p_opportunity_id:id}):null;
  const detail=object(detailResult?.data),opportunity=object(detail.opportunity);
  const cid=id?uuid(opportunity.contact_id):requestedContact;
  const version=id?integer(opportunity.record_version):null;
  const stage=textValue(opportunity.stage);
  const detailValid=isNew?cid!==null:(id!==null&&detailResult!==null&&!detailResult.error&&uuid(opportunity.id)===id&&cid!==null&&(version??0)>0&&stages.includes(stage)&&typeof opportunity.is_closed==='boolean');
  const closed=id!==null&&(opportunity.is_closed===true||['won','lost'].includes(stage));
  const applicationPage=pageNumber(query.application_page),projectPage=pageNumber(query.project_page);
  const optionsResult=isEditor&&detailValid&&cid&&!closed?await db.rpc('get_crm_opportunity_options',{p_contact_id:cid,p_application_page:applicationPage,p_project_page:projectPage}):null;
  const options=object(optionsResult?.data),applicationTotal=integer(options.total_applications),projectTotal=integer(options.total_projects),size=integer(options.page_size);
  const optionsValid=optionsResult!==null&&!optionsResult.error&&cid!==null&&uuid(options.contact_id)===cid&&options.application_page===applicationPage&&options.project_page===projectPage&&
    applicationTotal!==null&&projectTotal!==null&&size!==null&&size>0&&Array.isArray(options.applications)&&Array.isArray(options.projects)&&Array.isArray(options.assignable_staff)&&(options.archived_at===null||typeof options.archived_at==='string');
  const archived=optionsValid?options.archived_at!==null:opportunity.contact_archived_at!==null&&opportunity.contact_archived_at!==undefined;
  const canEdit=isEditor&&detailValid&&!closed&&optionsValid&&!archived&&cid!==null;
  const authorId=uuid(options.author_id);
  const establishedApplication=uuid(opportunity.onboarding_application_id),establishedProject=uuid(opportunity.project_id),assignee=uuid(opportunity.assigned_to);
  const applications=rows(options.applications).filter(a=>uuid(a.id)&&(a.existing_opportunity_id===null||(id!==null&&uuid(a.existing_opportunity_id)===id)));
  const projects=rows(options.projects).filter(p=>uuid(p.id));
  const staff=rows(options.assignable_staff).filter(p=>uuid(p.id)&&['admin','manager'].includes(textValue(p.role)));
  const currentAssigneeAvailable=assignee===null||staff.some(s=>uuid(s.id)===assignee);
  const permittedStages=stages.filter(s=>s!==stage&&(s!=='won'||authorId!==null));
  const editorParams:Record<string,string>=id?{id}:{mode:'new',contact:cid??''};

  async function saveOpportunity(form:FormData){
    'use server';
    const {db:actionDb}=await authorized();
    if(!canEdit||!cid||(!isNew&&(!id||!version)))finish(id,cid,'denied');
    const title=field(form,'title'),type=field(form,'opportunity_type'),interest=field(form,'service_interest'),notes=field(form,'qualification_notes');
    const estimateInput=field(form,'estimate'),estimate=estimateInput?cents(estimateInput):null;
    const expectedInput=field(form,'expected_close_date'),expected=expectedInput?dateOnly(expectedInput):null;
    const staffInput=field(form,'assigned_to'),staffId=uuid(staffInput);
    const appInput=field(form,'application_id'),projectInput=field(form,'project_id');
    const application=establishedApplication??uuid(appInput),project=establishedProject??uuid(projectInput);
    const confirmed=field(form,'link_confirmed')==='yes';
    if(!title||title.length>250||!types.includes(type)||interest.length>2000||notes.length>3000||
      (type==='existing_author_service'&&!authorId)||(estimateInput&&estimate===null)||(expectedInput&&!expected)||
      (staffInput&&!staffId)||(appInput&&!uuid(appInput))||(projectInput&&!uuid(projectInput))||
      (establishedApplication&&appInput&&uuid(appInput)!==establishedApplication)||(establishedProject&&projectInput&&uuid(projectInput)!==establishedProject)||
      (application!==establishedApplication||project!==establishedProject)&&!confirmed)finish(id,cid,'invalid');
    const {data,error}=await actionDb.rpc('save_crm_opportunity',{
      p_opportunity_id:id,p_expected_version:version,p_contact_id:cid,p_title:title,p_opportunity_type:type,
      p_service_interest:interest||null,p_qualification_notes:notes||null,p_assigned_to:staffId,
      p_estimated_value_cents:estimate,p_expected_close_date:expected,p_onboarding_application_id:application,p_project_id:project,p_link_confirmed:confirmed
    });
    if(error)finish(id,cid,failure(error));
    const result=object(data),savedId=uuid(result.opportunity_id);
    if(!savedId||(id&&savedId!==id)||uuid(result.contact_id)!==cid||!integer(result.record_version)||!stages.includes(textValue(result.stage)))finish(id,cid,'unavailable');
    refresh();finish(savedId,cid,id?'saved':'created');
  }
  async function changeStage(form:FormData){
    'use server';
    const {db:actionDb}=await authorized();
    if(!canEdit||!id||!cid||!version)finish(id,cid,'denied');
    const next=field(form,'stage'),reason=field(form,'reason'),confirmed=field(form,'confirmed')==='yes';
    if(!permittedStages.includes(next)||!reason||reason.length>2000||!confirmed)finish(id,cid,'invalid');
    // The RPC verifies the captured version, contact ownership, real acceptance
    // evidence for won, and prevents both duplicate evidence and reopening.
    const {data,error}=await actionDb.rpc('set_crm_opportunity_stage',{
      p_opportunity_id:id,p_expected_version:version,p_stage:next,p_reason:reason,p_confirmed:confirmed
    });
    if(error)finish(id,cid,failure(error));
    const result=object(data);
    if(uuid(result.opportunity_id)!==id||uuid(result.contact_id)!==cid||result.stage!==next||!integer(result.record_version))finish(id,cid,'unavailable');
    refresh();finish(id,cid,'stage');
  }

  return <main className="max-w-6xl mx-auto px-5 py-16">
    <p className="eyebrow">LEGAVORA OPERATIONS</p><h1 className="heading text-4xl mt-3">CRM Sales Pipeline</h1>
    <p className="text-slate-600 mt-3">Track service qualification, author acquisition, existing-author expansion and opportunity outcomes.</p>
    <nav className="flex flex-wrap gap-4 mt-6" aria-label="Sales pipeline navigation">
      <Link className={linkClass} href={crm}>CRM overview</Link><Link className={linkClass} href={contacts}>Contact management</Link><Link className={linkClass} href={route}>Pipeline directory</Link>
      <Link className={linkClass} href={editorHref(null,null)}>Create opportunity</Link>
      {id&&detailValid&&<Link className={linkClass} href={detailHref(id)}>View opportunity history</Link>}
    </nav>
    {banner&&notice(banner.message,banner.error)}
    {invalid?notice('Invalid record identifier. Return to the pipeline directory.',true):
      !isEditor?(isNew?<SelectContact db={db} query={query}/>:<Directory db={db} query={query} userId={user.id}/>):
      !detailValid?notice('The opportunity is unavailable.',true):<>
      <section className="mt-8"><h2 className="heading text-3xl break-words">{isNew?'Create opportunity':textValue(opportunity.title,'Opportunity')}</h2>
        <p className="text-sm text-slate-600 mt-3">Contact: {cid?<Link className={linkClass} href={contactHref(cid)}>{textValue(options.contact_name,textValue(opportunity.contact_name,'Selected contact'))}</Link>:'Unavailable'}</p>
        {!isNew&&<div className="flex flex-wrap gap-3 text-sm mt-3">
          <span className="px-3 py-1 rounded-full bg-slate-100 font-semibold">{label(stage)}</span>
          <span className="py-1 text-slate-500">Version {count(version)} · Updated {showDate(opportunity.updated_at,true)}</span>
        </div>}
        <p className="text-sm text-slate-600 mt-2">Outreach preference: <strong>{label(optionsValid?options.outreach_preference:opportunity.outreach_preference)}</strong>. This does not grant marketing consent or send communication.</p>
        {closed?<>
          {notice('This opportunity is closed and its details cannot be changed or reopened.')}
          <div className="panel mt-5"><h3 className="font-serif text-xl">Recorded opportunity details</h3><dl className="grid gap-5 sm:grid-cols-2 mt-5">
            {[['Opportunity type',label(opportunity.opportunity_type)],['Estimate (not revenue)',money(opportunity.estimated_value_cents,opportunity.currency)],['Assigned to',textValue(opportunity.assignee_name,'Unassigned')],['Service interest',textValue(opportunity.service_interest,'Not recorded')],['Qualification notes',textValue(opportunity.qualification_notes,'Not recorded')],['Expected closure',showDate(opportunity.expected_close_date)],['Closed at',showDate(opportunity.closed_at,true)],['Closing reason',textValue(opportunity.closing_notes,'Not recorded')],['Linked project',establishedProject?textValue(opportunity.project_title,'Linked'):'Not linked'],['Onboarding application',establishedApplication?'Linked':'Not linked']].map(([title,value])=><div key={title}><dt className="text-xs text-slate-500">{title}</dt><dd className="mt-1 text-sm break-words whitespace-pre-wrap">{value}</dd></div>)}
          </dl></div>
        </>:!optionsValid?notice('Opportunity options are unavailable. Changes are disabled until they can be loaded.',true):archived?notice('Restore this contact before creating or editing opportunities.',true):<>
          {authorId&&(!establishedApplication||!establishedProject)&&<section className="panel mt-6"><h3 className="font-serif text-xl">Available author records</h3>
            <p className="mt-2 text-sm text-slate-600">Review available pages before entering the form. Changing the page reloads unsaved fields. Only the selected contact’s author records are eligible. Managers can establish onboarding links only within their assignment scope.</p>
            {!establishedApplication&&<Pager params={{...editorParams,project_page:String(projectPage)}} page={applicationPage} total={applicationTotal!} size={size!} pageKey="application_page" title="Onboarding applications"/>}
            {!establishedProject&&<Pager params={{...editorParams,application_page:String(applicationPage)}} page={projectPage} total={projectTotal!} size={size!} pageKey="project_page" title="Projects"/>}
          </section>}
          <form action={saveOpportunity} className="panel mt-6">
            <h3 className="font-serif text-2xl">Opportunity details</h3>
            <div className="grid gap-5 sm:grid-cols-2 mt-5">
              <label className="text-sm font-medium">Opportunity title<input className={inputClass} name="title" defaultValue={textValue(opportunity.title)} maxLength={250} required/></label>
              <label className="text-sm font-medium">Opportunity type<select className={inputClass} name="opportunity_type" defaultValue={choice(opportunity.opportunity_type,types,'new_author')} required>
                {types.map(t=><option key={t} value={t} disabled={t==='existing_author_service'&&!authorId}>{label(t)}</option>)}</select>
                {!authorId&&<span className="block mt-1 text-xs text-slate-500">Link the contact to a registered author before selecting existing-author service.</span>}
              </label>
              <label className="text-sm font-medium sm:col-span-2">Service interest<textarea name="service_interest" className={inputClass} rows={3} maxLength={2000} defaultValue={textValue(opportunity.service_interest)}/></label>
              <label className="text-sm font-medium sm:col-span-2">Qualification notes<textarea name="qualification_notes" className={inputClass} rows={4} maxLength={3000} defaultValue={textValue(opportunity.qualification_notes)}/></label>
              <label className="text-sm font-medium">Estimated value (USD)<input className={inputClass} name="estimate" inputMode="decimal" defaultValue={dollars(opportunity.estimated_value_cents)??''} placeholder="Optional, e.g. 1500.00" pattern="[0-9]{1,14}(\.[0-9]{1,2})?"/><span className="block mt-1 text-xs text-slate-500">Potential service value only; leave blank if unknown.</span></label>
              <label className="text-sm font-medium">Expected close date<input type="date" className={inputClass} name="expected_close_date" defaultValue={dateOnly(opportunity.expected_close_date)??''}/></label>
              <label className="text-sm font-medium">Assigned to<select className={inputClass} name="assigned_to" defaultValue={assignee??''}><option value="">Unassigned</option>
                {!currentAssigneeAvailable&&assignee&&<option value={assignee}>Current assignee unavailable — select a replacement</option>}
                {staff.map(s=><option key={uuid(s.id)!} value={uuid(s.id)!}>{textValue(s.full_name,'Unnamed staff member')} ({label(s.role)})</option>)}</select></label>
            </div>
            <div className="border-t border-slate-200 mt-6 pt-5"><h4 className="font-semibold">Onboarding and project linkage</h4>
              <p className="text-sm text-slate-600 mt-2">Optional for prospects. Links are not inferred, and established links cannot be cleared or reassigned here.</p>
              {!authorId?<p className="text-sm mt-3 text-slate-600">Link the contact to its registered author before establishing onboarding or project links.</p>:
                <div className="grid gap-5 sm:grid-cols-2 mt-4">
                  {establishedApplication?<div className="text-sm"><p className="font-medium">Onboarding application</p><p className="mt-2 text-slate-600">Existing link preserved.</p></div>:<label className="text-sm font-medium">Onboarding application<select name="application_id" className={inputClass} defaultValue=""><option value="">No application link</option>{applications.map(a=><option key={uuid(a.id)!} value={uuid(a.id)!}>{textValue(a.book_title,'Untitled application')} · {a.application_number===null||a.application_number===undefined?'':String(a.application_number)+' · '}{label(a.status)}</option>)}</select></label>}
                  {establishedProject?<div className="text-sm"><p className="font-medium">Project</p><p className="mt-2 text-slate-600">{textValue(opportunity.project_title,'Existing link preserved.')}</p></div>:<label className="text-sm font-medium">Project<select name="project_id" className={inputClass} defaultValue=""><option value="">No project link</option>{projects.map(p=><option key={uuid(p.id)!} value={uuid(p.id)!}>{textValue(p.title,'Untitled project')} · {label(p.status)}</option>)}</select></label>}
                </div>}
              {authorId&&(!establishedApplication||!establishedProject)&&<label className="flex items-start gap-3 text-sm mt-5"><input className="mt-1" type="checkbox" name="link_confirmed" value="yes"/><span>I confirm any newly selected application or project belongs to this opportunity.</span></label>}
            </div>
            <button type="submit" className="btn mt-6">{isNew?'Create opportunity':'Save opportunity details'}</button>
          </form>
        </>}
      </section>
      {id&&canEdit&&<section className="panel mt-6"><h3 className="font-serif text-2xl">Change opportunity stage</h3>
        <p className="text-sm text-slate-600 mt-2">Open stages can be changed with a documented reason. Won and lost are final. Recording a won opportunity requires valid accepted onboarding or commercial agreement evidence; existing-author service expansion requires an accepted commercial agreement. Proposal response alone is insufficient.</p>
        <p className="text-sm text-slate-600 mt-2">A won opportunity is a business acquisition outcome, not evidence of revenue or payment. A stage change does not send messages, issue invoices or convert an application.</p>
        <form action={changeStage} className="space-y-4 mt-5">
          <label className="block text-sm font-medium">New stage<select className={inputClass} name="stage" required defaultValue=""><option value="" disabled>Select stage</option>{permittedStages.map(s=><option key={s} value={s}>{label(s)}</option>)}</select></label>
          <label className="block text-sm font-medium">Reason and evidence<textarea className={inputClass} name="reason" rows={4} maxLength={2000} required placeholder="Document the actual discussion, outcome or accepted agreement supporting the change"/></label>
          <label className="flex gap-3 items-start text-sm"><input className="mt-1" type="checkbox" name="confirmed" value="yes" required/><span>I confirm the recorded stage reflects the actual opportunity status and understand a won or lost outcome cannot be reopened.</span></label>
          <button className="btn" type="submit">Record stage change</button>
        </form>
      </section>}
      {id&&<section className="panel mt-6"><h3 className="font-serif text-xl">Related records</h3><p className="text-sm text-slate-600 mt-2">{count(detail.event_count)} audit events recorded.</p>
        <div className="flex flex-wrap gap-4 mt-4">
          <Link className={linkClass} href={detailHref(id)}>Opportunity audit history</Link>
          <Link className={linkClass} href={crm+'?'+new URLSearchParams({tab:'proposals',opportunity:id,versions:'all'}).toString()}>Proposal versions</Link>
          {cid&&<><Link className={linkClass} href={contactHref(cid)}>Manage contact</Link><Link className={linkClass} href={crm+'?'+new URLSearchParams({tab:'follow-ups',contact:cid,filter:'all'}).toString()}>Contact follow-ups</Link></>}
        </div>
      </section>}
    </>}
  </main>;
}



