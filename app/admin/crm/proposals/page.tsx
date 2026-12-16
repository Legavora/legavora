import Link from 'next/link';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { currentUser } from '@/lib/supabase';
import type { ReactNode } from 'react';

export const dynamic='force-dynamic';

const route='/admin/crm/proposals';
const crm='/admin/crm';
const contacts='/admin/crm/contacts';
const pipeline='/admin/crm/pipeline';
const linkClass='text-sm font-semibold underline text-[#a67c36]';
const inputClass='block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 mt-2';
const statuses=['draft','sent_recorded','revision_requested','accepted_recorded','declined_recorded','withdrawn','superseded'];
const stages=['new','contacted','qualified','proposal_preparation','proposal_sent','negotiation','nurture','on_hold','won','lost'];
const revisionStatuses=['revision_requested','declined_recorded','withdrawn'];
type Data=Record<string,unknown>;
type Query=Record<string,string|string[]|undefined>;
type Db=Awaited<ReturnType<typeof currentUser>>['db'];

function object(v:unknown):Data{return v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Data:{};}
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
function cents(v:string):number|null{
  if(!/^\d{1,14}(\.\d{1,2})?$/.test(v))return null;
  const [whole,fraction='']=v.split('.');
  const n=Number(whole+fraction.padEnd(2,'0'));
  return Number.isSafeInteger(n)&&n>0?n:null;
}
function dollars(v:unknown):string|null{
  const d=typeof v==='string'&&/^\d+$/.test(v)?v:integer(v)===null?null:String(v);
  if(d===null)return null;
  const n=d.replace(/^0+(?=\d)/,'').padStart(3,'0');return n.slice(0,-2)+'.'+n.slice(-2);
}
function money(v:unknown,currency:unknown):string{
  if(currency!=='USD')return 'Currency unavailable';
  if(v===null)return 'Not specified';
  const n=dollars(v);if(n===null)return 'Unavailable';
  const [whole,fraction]=n.split('.');return '$'+whole.replace(/\B(?=(\d{3})+(?!\d))/g,',')+'.'+fraction;
}
function dateOnly(v:unknown):string|null{
  if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||v<'0001-01-01')return null;
  const d=new Date(v+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v?v:null;
}
function date(v:unknown,time=false):string{
  if(v===null)return 'Not set';
  if(typeof v!=='string')return 'Unavailable';
  const d=new Date(v);
  return Number.isFinite(d.getTime())?(time?d.toLocaleString('en-GB',{timeZone:'UTC',dateStyle:'medium',timeStyle:'short'})+' UTC':d.toLocaleDateString('en-GB',{timeZone:'UTC',dateStyle:'medium'})):'Unavailable';
}
function href(params:Record<string,string>={}):string{
  const q=new URLSearchParams();for(const [k,v] of Object.entries(params))if(v)q.set(k,v);
  return q.toString()?route+'?'+q.toString():route;
}
function contactHref(id:string):string{return contacts+'?'+new URLSearchParams({id}).toString();}
function oppHref(id:string):string{return pipeline+'?'+new URLSearchParams({id}).toString();}
function notice(children:ReactNode,error=false){return <div className={`panel mt-5 ${error?'text-red-700':'text-slate-600'}`} role={error?'alert':'status'}>{children}</div>;}
const messages:Record<string,{message:string;error:boolean}>={
  created:{message:'Proposal draft created. No proposal has been sent.',error:false},
  saved:{message:'Current proposal draft saved.',error:false},
  revised:{message:'New revision draft created. The previous version is preserved. No proposal has been sent.',error:false},
  status:{message:'Proposal status recorded. No contract, invoice, payment or opportunity stage has been changed.',error:false},
  invalid:{message:'Check the title, scope, amount, date, document reference and required confirmation. Re-enter unsaved fields before retrying.',error:true},
  stale:{message:'The proposal or latest version changed. Review the current version before submitting again.',error:true},
  denied:{message:'The proposal or opportunity is unavailable or this operation is not authorized.',error:true},
  rejected:{message:'The database rejected the operation. Review the current proposal version, transition, expiry, outreach preference and opportunity state.',error:true},
  unavailable:{message:'The operation could not be confirmed. Review the latest proposal before retrying.',error:true},
};
function failure(error:{code?:string}|null):string{
  switch(error?.code){case '42501':return 'denied';case '23505':case '40001':case '40P01':return 'stale';case '22023':case '23503':case '23514':return 'rejected';default:return 'unavailable';}
}
function finish(params:Record<string,string>,result:string):never{redirect(href({...params,result}));}
async function authorized(){
  const {db,user}=await currentUser();if(!user)redirect('/login');
  const {data:profile,error}=await db.from('profiles').select('role').eq('id',user.id).single();
  if(error||!profile||!['admin','manager'].includes(profile.role))redirect('/dashboard');
  return {db,user};
}
function refresh(){revalidatePath(crm);revalidatePath(route);revalidatePath(pipeline);revalidatePath(contacts);}
function Pager({params,page,total,size,title='Records'}:{params:Record<string,string>;page:number;total:number;size:number;title?:string}){
  const last=Math.min(100000,Math.max(1,Math.ceil(total/size)));
  const go=(n:number)=>href({...params,page:String(n)});
  return <nav aria-label={title+' pagination'} className="flex flex-wrap items-center gap-4 mt-5 text-sm">
    <span className="text-slate-600">{total.toLocaleString('en-US')} {title.toLowerCase()} · Page {page} of {last}</span>
    {page>1&&<Link className={linkClass} href={go(Math.min(page-1,last))}>Previous</Link>}
    {page<last&&<Link className={linkClass} href={go(page+1)}>Next</Link>}
  </nav>;
}
function Status({value}:{value:unknown}){
  const status=textValue(value);
  return <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${status==='accepted_recorded'?'bg-emerald-50 text-emerald-800':['revision_requested','declined_recorded','withdrawn','superseded'].includes(status)?'bg-amber-50 text-amber-900':'bg-slate-100 text-slate-700'}`}>{label(value)}</span>;
}
function Table({headers,data,empty}:{headers:string[];data:{key:string;cells:ReactNode[]}[];empty:string}){
  if(!data.length)return <p className="text-sm mt-4 text-slate-600">{empty}</p>;
  return <div className="overflow-x-auto mt-4"><table className="w-full text-left text-sm">
    <thead className="border-b border-slate-200"><tr>{headers.map(h=><th scope="col" className="p-3 font-semibold whitespace-nowrap" key={h}>{h}</th>)}</tr></thead>
    <tbody>{data.map(r=><tr key={r.key} className="border-b border-slate-100 last:border-0">{r.cells.map((v,i)=>i===0?<th scope="row" key={i} className="p-3 font-medium align-top min-w-[160px]">{v}</th>:<td key={i} className="p-3 align-top">{v}</td>)}</tr>)}</tbody>
  </table></div>;
}

async function Directory({db,query}:{db:Db;query:Query}){
  const page=pageNumber(query.page),status=choice(query.status,['all',...statuses],'all'),versions=choice(query.versions,['latest','all'],'latest');
  const opportunity=uuid(query.opportunity),contact=uuid(query.contact);
  if((query.opportunity!==undefined&&!opportunity)||(query.contact!==undefined&&!contact))return notice('Invalid record filter. Reset the proposal directory.',true);
  const {data,error}=await db.rpc('get_crm_proposal_directory',{p_page:page,p_status:status,p_opportunity_id:opportunity,p_contact_id:contact,p_latest_only:versions==='latest'});
  const report=object(data),total=integer(report.total_proposals),size=integer(report.page_size);
  const valid=!error&&report.page===page&&report.latest_only===(versions==='latest')&&total!==null&&size!==null&&size>0&&Array.isArray(report.proposals);
  return <section className="mt-8"><div className="flex flex-wrap justify-between gap-4 items-center"><h2 className="heading text-3xl">Proposal directory</h2><Link className="btn" href={href({mode:'new',opportunity:opportunity??'',contact:contact??''})}>Create proposal draft</Link></div>
    <form method="get" action={route} className="panel grid gap-4 sm:grid-cols-3 sm:items-end mt-5">
      {opportunity&&<input type="hidden" name="opportunity" value={opportunity}/>}
      {contact&&<input type="hidden" name="contact" value={contact}/>}
      <label className="text-sm font-medium">Status<select name="status" className={inputClass} defaultValue={status}>{['all',...statuses].map(s=><option key={s} value={s}>{label(s)}</option>)}</select></label>
      <label className="text-sm font-medium">Versions<select className={inputClass} name="versions" defaultValue={versions}><option value="latest">Latest only</option><option value="all">All versions</option></select></label>
      <button type="submit" className="btn">Apply filters</button>
      <div className="flex flex-wrap gap-4"><Link className={linkClass} href={route}>Reset filters</Link>{opportunity&&<Link className={linkClass} href={oppHref(opportunity)}>Selected opportunity</Link>}{contact&&<Link className={linkClass} href={contactHref(contact)}>Selected contact</Link>}</div>
    </form>
    {!valid?notice('The proposal directory is unavailable. Refresh before relying on the records.',true):<div className="panel mt-5">
      <Table headers={['Proposal','Contact','Opportunity','Status','Proposed value','Valid until']} empty={total===0?'No matching proposal records yet.':'No proposal records on this page.'} data={rows(report.proposals).map((p,i)=>{
        const id=uuid(p.id),cid=uuid(p.contact_id),oid=uuid(p.opportunity_id);
        return {key:id??String(i),cells:[
          <div>{id?<Link className={linkClass} href={href({id})}>{textValue(p.title,'Untitled proposal')}</Link>:textValue(p.title,'Unavailable')}<p className="text-xs font-normal text-slate-500 mt-1">Version {count(p.version_number)}{p.is_latest===true?' · Latest':''}</p></div>,
          cid?<Link className={linkClass} href={contactHref(cid)}>{textValue(p.contact_name,'Contact')}</Link>:textValue(p.contact_name,'Unavailable'),
          oid?<Link className={linkClass} href={oppHref(oid)}>{textValue(p.opportunity_title,'Opportunity')}</Link>:textValue(p.opportunity_title,'Unavailable'),
          <Status value={p.status}/>,money(p.proposed_value_cents,p.currency),date(p.valid_until)
        ]};
      })}/>
      <Pager params={{status,versions,opportunity:opportunity??'',contact:contact??''}} page={page} total={total!} size={size!} title="Proposals"/>
    </div>}
  </section>;
}
async function SelectOpportunity({db,query}:{db:Db;query:Query}){
  const page=pageNumber(query.page),search=textValue(query.q).trim().slice(0,150),contact=uuid(query.contact);
  if(query.contact!==undefined&&!contact)return notice('Invalid contact filter.',true);
  const {data,error}=await db.rpc('get_crm_opportunity_directory',{p_search:search||null,p_page:page,p_stage:'open',p_assigned_to:null,p_contact_id:contact});
  const report=object(data),total=integer(report.total_opportunities),size=integer(report.page_size);
  const valid=!error&&report.page===page&&total!==null&&size!==null&&size>0&&Array.isArray(report.opportunities);
  return <section className="mt-8"><h2 className="heading text-3xl">Choose an open opportunity</h2>
    <p className="mt-2 text-slate-600">Each proposal belongs to an existing opportunity. If one already has a proposal, review the latest version before creating a revision.</p>
    <form method="get" action={route} className="panel flex flex-wrap items-end gap-4 mt-5"><input type="hidden" name="mode" value="new"/>
      {contact&&<input type="hidden" name="contact" value={contact}/>}
      <label className="text-sm font-medium flex-1 min-w-[180px]">Search<input name="q" className={inputClass} maxLength={150} defaultValue={search} placeholder="Opportunity title, contact or email"/></label>
      <button className="btn" type="submit">Search</button><Link className={linkClass} href={pipeline}>Manage opportunities</Link>
    </form>
    {!valid?notice('Open opportunities are unavailable.',true):<div className="panel mt-5">
      {rows(report.opportunities).length===0?<p className="text-slate-600">No matching open opportunities on this page.</p>:<ul className="divide-y divide-slate-100">
        {rows(report.opportunities).map((o,i)=>{const oid=uuid(o.id);return <li className="py-3 flex flex-wrap justify-between items-center gap-3" key={oid??String(i)}>
          <div><p className="font-medium">{textValue(o.title,'Opportunity')}</p><p className="text-sm mt-1 text-slate-600">{textValue(o.contact_name,'Contact')} · {label(o.stage)} · {label(o.outreach_preference)}</p></div>
          {oid&&o.contact_archived_at===null&&<Link className={linkClass} href={href({mode:'new',opportunity:oid})}>Select opportunity</Link>}
        </li>;})}
      </ul>}
      <Pager params={{mode:'new',q:search,contact:contact??''}} page={page} total={total!} size={size!} title="Opportunities"/>
    </div>}
  </section>;
}

function DraftForm({action,proposal,revision,isNew}:{action:(form:FormData)=>Promise<void>;proposal:Data;revision:boolean;isNew:boolean}){
  return <form action={action} className="panel mt-6">
    <h3 className="font-serif text-2xl">{revision?'Create revision draft':isNew?'Create first proposal draft':'Edit current draft'}</h3>
    <p className="text-sm text-slate-600 mt-2">Record the proposed scope and investment. These values are not contracted revenue, invoice amounts or received payments.</p>
    <div className="grid gap-5 sm:grid-cols-2 mt-5">
      <label className="text-sm font-medium sm:col-span-2">Proposal title<input name="title" className={inputClass} required maxLength={250} defaultValue={textValue(proposal.title)}/></label>
      <label className="text-sm font-medium sm:col-span-2">Scope summary<textarea name="scope_summary" className={inputClass} required rows={7} maxLength={5000} defaultValue={textValue(proposal.scope_summary)}/></label>
      <label className="text-sm font-medium">Proposed value (USD)<input className={inputClass} name="value" inputMode="decimal" maxLength={17} pattern="[0-9]{1,14}(\.[0-9]{1,2})?" placeholder="Optional, e.g. 1500.00" defaultValue={dollars(proposal.proposed_value_cents)??''}/></label>
      <label className="text-sm font-medium">Valid until (UTC date)<input type="date" className={inputClass} name="valid_until" defaultValue={revision?'':dateOnly(proposal.valid_until)??''}/></label>
      <label className="text-sm font-medium sm:col-span-2">Document reference<input name="document_reference" className={inputClass} maxLength={500} defaultValue={revision?'':textValue(proposal.document_reference)} placeholder="Document filename, reference number or authorized storage reference"/><span className="text-xs text-slate-500 block mt-1">Record an identifying reference, not confidential credentials or signed access URLs. The platform does not upload or send a document from this form.</span></label>
    </div>
    {revision&&<label className="flex gap-3 items-start mt-5 text-sm"><input className="mt-1" type="checkbox" name="revision_confirmed" value="yes" required/><span>I confirm creating a new version from this latest proposal. A requested revision becomes superseded atomically; earlier content and history remain immutable.</span></label>}
    <p className="text-sm text-slate-600 mt-5">A draft does not dispatch a proposal. A value and document reference must be recorded before dispatch status is eligible.</p>
    <button type="submit" className="btn mt-5">{revision?'Create revision draft':isNew?'Create draft':'Save draft'}</button>
  </form>;
}
function parseDraft(form:FormData){
  const title=field(form,'title'),scope=field(form,'scope_summary'),valueInput=field(form,'value'),expiryInput=field(form,'valid_until'),reference=field(form,'document_reference');
  const value=valueInput?cents(valueInput):null,expiry=expiryInput?dateOnly(expiryInput):null;
  return {title,scope,value,expiry,reference,valid:!!title&&title.length<=250&&!!scope&&scope.length<=5000&&reference.length<=500&&(!valueInput||value!==null)&&(!expiryInput||expiry!==null)};
}

async function FirstDraft({db,opportunityId}:{db:Db;opportunityId:string}){
  const [opportunityResult,latestResult]=await Promise.all([
    db.rpc('get_crm_opportunity_detail',{p_opportunity_id:opportunityId}),
    db.rpc('get_crm_proposal_directory',{p_page:1,p_status:'all',p_opportunity_id:opportunityId,p_contact_id:null,p_latest_only:true})
  ]);
  const opportunity=object(object(opportunityResult.data).opportunity),latest=object(latestResult.data),total=integer(latest.total_proposals),latestRows=rows(latest.proposals);
  const cid=uuid(opportunity.contact_id);
  const valid=!opportunityResult.error&&uuid(opportunity.id)===opportunityId&&cid!==null&&stages.includes(textValue(opportunity.stage))&&typeof opportunity.is_closed==='boolean'&&(opportunity.contact_archived_at===null||typeof opportunity.contact_archived_at==='string')&&
    !latestResult.error&&latest.page===1&&latest.latest_only===true&&total!==null&&total<=1&&Array.isArray(latest.proposals)&&latestRows.length===total&&latestRows.every(p=>uuid(p.opportunity_id)===opportunityId&&p.is_latest===true&&uuid(p.id)!==null);
  const canCreate=valid&&total===0&&opportunity.contact_archived_at===null&&opportunity.is_closed===false&&!['won','lost'].includes(textValue(opportunity.stage));
  async function create(form:FormData){
    'use server';
    const {db:actionDb}=await authorized();
    const back={mode:'new',opportunity:opportunityId};
    if(!canCreate)finish(back,'denied');
    const draft=parseDraft(form);if(!draft.valid)finish(back,'invalid');
    const {data,error}=await actionDb.rpc('save_crm_proposal_draft',{
      p_proposal_id:null,p_expected_version:null,p_opportunity_id:opportunityId,p_title:draft.title,p_scope_summary:draft.scope,
      p_proposed_value_cents:draft.value,p_valid_until:draft.expiry,p_document_reference:draft.reference||null,
      p_expected_latest_id:null,p_expected_latest_version:null,p_revision_confirmed:false
    });
    if(error)finish(back,failure(error));
    const result=object(data),id=uuid(result.proposal_id);
    if(!id||uuid(result.opportunity_id)!==opportunityId||result.status!=='draft'||integer(result.version_number)!==1||!integer(result.record_version))finish(back,'unavailable');
    refresh();finish({id},'created');
  }
  if(!valid)return notice('The opportunity or current proposal state is unavailable. Refresh before creating a draft.',true);
  return <section className="mt-8"><h2 className="heading text-3xl">{textValue(opportunity.title,'Opportunity')}</h2>
    <p className="mt-3 text-sm text-slate-600">Contact: {cid&&<Link className={linkClass} href={contactHref(cid)}>{textValue(opportunity.contact_name,'Contact')}</Link>} · {label(opportunity.stage)}</p>
    {opportunity.outreach_preference==='do_not_contact'&&notice('Outreach is suppressed. Internal draft preparation is permitted, but proposal dispatch must not be recorded for this contact.')}
    {total===1?<div className="panel mt-6"><h3 className="font-serif text-xl">An existing proposal was found</h3><p className="mt-2 text-sm text-slate-600">Version {count(latestRows[0].version_number)} · {label(latestRows[0].status)}. Review it before making changes or creating a revision.</p><Link className={linkClass+' inline-block mt-4'} href={href({id:uuid(latestRows[0].id)!})}>Open latest proposal</Link></div>:
      canCreate?<DraftForm action={create} proposal={{}} revision={false} isNew/>:notice('Closed opportunities and archived contacts have read-only proposal records.')}
  </section>;
}

async function ProposalDetail({db,id,revision}:{db:Db;id:string;revision:boolean}){
  const {data,error}=await db.rpc('get_crm_proposal_detail',{p_proposal_id:id});
  const report=object(data),p=object(report.proposal),cid=uuid(p.contact_id),oid=uuid(p.opportunity_id),version=integer(p.record_version),versionNumber=integer(p.version_number);
  const status=textValue(p.status),stage=textValue(p.opportunity_stage);
  const valid=!error&&uuid(p.id)===id&&cid!==null&&oid!==null&&(version??0)>0&&(versionNumber??0)>0&&statuses.includes(status)&&stages.includes(stage)&&typeof p.is_latest==='boolean'&&p.currency==='USD'&&
    (p.contact_archived_at===null||typeof p.contact_archived_at==='string')&&['not_assessed','contact_requested','do_not_contact'].includes(textValue(p.outreach_preference));
  const canWrite=valid&&p.is_latest===true&&p.contact_archived_at===null&&!['won','lost'].includes(stage);
  const canEdit=canWrite&&status==='draft';
  const canRevise=canWrite&&revisionStatuses.includes(status);
  const expired=p.valid_until!==null&&(!dateOnly(p.valid_until)||String(p.valid_until)<new Date().toISOString().slice(0,10));
  const canRecordDispatch=canEdit&&p.outreach_preference!=='do_not_contact'&&(integer(p.proposed_value_cents)??0)>0&&!!textValue(p.document_reference)&&!expired;
  const transitions=canWrite?(status==='draft'?[...(canRecordDispatch?['sent_recorded']:[]),'withdrawn']:
    status==='sent_recorded'?['revision_requested','accepted_recorded','declined_recorded','withdrawn']:status==='revision_requested'?['withdrawn']:[]):[];
  async function save(form:FormData){
    'use server';
    const {db:actionDb}=await authorized();
    const back={id,...(revision?{mode:'revision'}:{})};
    if(!oid||!version||!(revision?canRevise:canEdit))finish(back,'denied');
    const draft=parseDraft(form),confirmed=field(form,'revision_confirmed')==='yes';
    if(!draft.valid||(revision&&!confirmed))finish(back,'invalid');
    // Preserve the rendered record version, including the expected latest
    // version for a revision. The RPC locks the opportunity and version chain.
    const {data,error}=await actionDb.rpc('save_crm_proposal_draft',{
      p_proposal_id:revision?null:id,p_expected_version:revision?null:version,p_opportunity_id:oid,
      p_title:draft.title,p_scope_summary:draft.scope,p_proposed_value_cents:draft.value,p_valid_until:draft.expiry,p_document_reference:draft.reference||null,
      p_expected_latest_id:revision?id:null,p_expected_latest_version:revision?version:null,p_revision_confirmed:revision&&confirmed
    });
    if(error)finish(back,failure(error));
    const result=object(data),savedId=uuid(result.proposal_id);
    if(!savedId||(!revision&&savedId!==id)||uuid(result.opportunity_id)!==oid||result.status!=='draft'||!integer(result.record_version)||
      (revision?(uuid(result.previous_proposal_id)!==id||integer(result.version_number)!==(versionNumber??0)+1):integer(result.version_number)!==versionNumber))finish(back,'unavailable');
    refresh();finish({id:savedId},revision?'revised':'saved');
  }
  async function recordStatus(form:FormData){
    'use server';
    const {db:actionDb}=await authorized();
    if(!canWrite||!oid||!version)finish({id},'denied');
    const next=field(form,'status'),reason=field(form,'reason'),confirmed=field(form,'confirmed')==='yes';
    if(!transitions.includes(next)||!reason||reason.length>2000||!confirmed)finish({id},'invalid');
    const {data,error}=await actionDb.rpc('record_crm_proposal_status',{
      p_proposal_id:id,p_expected_version:version,p_status:next,p_reason:reason,p_confirmed:confirmed
    });
    if(error)finish({id},failure(error));
    const result=object(data);
    if(uuid(result.proposal_id)!==id||uuid(result.opportunity_id)!==oid||result.status!==next||!integer(result.record_version))finish({id},'unavailable');
    refresh();finish({id},'status');
  }
  if(!valid||!cid||!oid)return notice('The proposal record is not available.',true);
  return <section className="mt-8"><h2 className="heading text-3xl break-words">{textValue(p.title,'Proposal')}</h2>
    <div className="flex flex-wrap items-center gap-3 mt-3 text-sm"><Status value={status}/><span className="text-slate-600">Version {count(versionNumber)}{p.is_latest===true?' · Latest':' · Historical'} · Record version {count(version)}</span></div>
    {p.outreach_preference==='do_not_contact'&&notice('Outreach is suppressed. Do not initiate contact. Genuine past response records and internal draft preparation remain separate from sending.')}
    {!canWrite&&notice('Historical versions, closed opportunities and archived contacts are read-only.')}
    <section className="panel mt-5"><h3 className="font-serif text-xl">Recorded proposal</h3><dl className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 mt-4">
      {[
        {title:'Contact',value:<Link href={contactHref(cid)} className={linkClass}>{textValue(p.contact_name,'Contact')}</Link>},
        {title:'Opportunity',value:<Link href={oppHref(oid)} className={linkClass}>{textValue(p.opportunity_title,'Opportunity')}</Link>},
        {title:'Opportunity stage',value:label(stage)},{title:'Outreach preference',value:label(p.outreach_preference)},
        {title:'Proposed value (not revenue)',value:money(p.proposed_value_cents,p.currency)},{title:'Valid until',value:date(p.valid_until)},
        {title:'Document reference',value:textValue(p.document_reference,'Not recorded')},{title:'Dispatch recorded at',value:date(p.sent_recorded_at,true)},
        {title:'Response recorded at',value:date(p.response_recorded_at,true)},{title:'Response type',value:p.response_type===null?'Not recorded':label(p.response_type)},
        {title:'Status reason',value:textValue(p.status_reason,'Not recorded')},{title:'Updated',value:date(p.updated_at,true)}
      ].map(x=><div key={x.title} className="min-w-0"><dt className="text-xs text-slate-500">{x.title}</dt><dd className="text-sm mt-1 break-words whitespace-pre-wrap">{x.value}</dd></div>)}
    </dl><div className="mt-5"><h4 className="text-sm font-semibold">Scope summary</h4><p className="mt-2 text-sm text-slate-700 whitespace-pre-wrap break-words">{textValue(p.scope_summary,'Not recorded')}</p></div>
    <div className="flex flex-wrap mt-5 gap-4">
      <Link className={linkClass} href={href({opportunity:oid,versions:'all'})}>All proposal versions</Link>
      {uuid(p.previous_proposal_id)&&<Link className={linkClass} href={href({id:uuid(p.previous_proposal_id)!})}>Previous proposal version</Link>}
      {canRevise&&!revision&&<Link className={linkClass} href={href({id,mode:'revision'})}>Create revision draft</Link>}
      {revision&&<Link className={linkClass} href={href({id})}>Cancel revision</Link>}
    </div></section>
    {revision?(canRevise?<DraftForm action={save} proposal={p} revision isNew={false}/>:notice('This version cannot be revised. Only the latest revision-requested, declined or withdrawn proposal on an open opportunity is eligible.',true)):
      canEdit?<DraftForm action={save} proposal={p} revision={false} isNew={false}/>:null}
    {!revision&&transitions.length>0&&<section className="panel mt-6"><h3 className="font-serif text-2xl">Record proposal status</h3>
      <p className="text-sm text-slate-600 mt-2">Record only a genuine dispatch, client response or withdrawal. This does not send a proposal, create an agreement, change the opportunity stage or recognize revenue.</p>
      {status==='draft'&&!canRecordDispatch&&<p className="mt-3 text-sm text-amber-800">Dispatch is unavailable until the current saved draft has a proposed value, document reference, nonexpired validity if set and an unsuppressed contact.</p>}
      <form action={recordStatus} className="space-y-4 mt-5">
        <label className="block text-sm font-medium">New status<select name="status" className={inputClass} defaultValue="" required><option value="" disabled>Select status</option>{transitions.map(s=><option value={s} key={s}>{label(s)}</option>)}</select></label>
        <label className="block text-sm font-medium">Reason and communication evidence<textarea name="reason" className={inputClass} required rows={4} maxLength={2000} placeholder="Record the actual dispatch reference, author response or reason for withdrawal"/></label>
        <label className="flex gap-3 items-start text-sm"><input type="checkbox" className="mt-1" name="confirmed" value="yes" required/><span>I confirm that this reflects an actual communication outcome or withdrawal, not a planned action.</span></label>
        <button type="submit" className="btn">Record status</button>
      </form>
    </section>}
    <section className="panel mt-6"><h3 className="font-serif text-xl">Proposal audit history</h3>
      {!Array.isArray(report.events)?<p className="text-red-700 mt-3" role="alert">Audit history unavailable.</p>:<>
        <p className="mt-2 text-sm text-slate-600">Showing {rows(report.events).length} of {count(report.event_count)} events.</p>
        <Table headers={['Event','Record version','Recorded by','Recorded at','Status / reason']} empty="No audit events returned." data={rows(report.events).map((e,i)=>({key:uuid(e.id)??String(i),cells:[
          label(e.event_type),count(e.record_version),textValue(e.actor_name,'Unavailable'),date(e.created_at,true),
          <div>{label(object(e.details).status)}<p className="text-sm mt-1 text-slate-600 break-words whitespace-pre-wrap">{textValue(object(e.details).reason,'—')}</p></div>
        ]}))}/>
      </>}
    </section>
  </section>;
}

export default async function CrmProposalManagementPage({searchParams}:{searchParams:Promise<Query>}){
  const {db}=await authorized();
  const query=await searchParams,id=uuid(query.id),opportunity=uuid(query.opportunity),contact=uuid(query.contact);
  const invalid=(query.id!==undefined&&!id)||(query.opportunity!==undefined&&!opportunity)||(query.contact!==undefined&&!contact);
  const mode=choice(query.mode,['new','revision'],'');
  const code=typeof query.result==='string'&&Object.prototype.hasOwnProperty.call(messages,query.result)?query.result:'';
  const banner=code?messages[code]:null;
  return <main className="max-w-6xl mx-auto px-5 py-16">
    <p className="eyebrow">LEGAVORA OPERATIONS</p><h1 className="heading text-4xl mt-3">CRM Proposal Management</h1>
    <p className="mt-3 text-slate-600">Prepare proposal records, document actual client responses and manage version history.</p>
    <nav aria-label="Proposal navigation" className="flex flex-wrap gap-4 mt-6">
      <Link className={linkClass} href={crm}>CRM overview</Link><Link className={linkClass} href={contacts}>Contact management</Link>
      <Link className={linkClass} href={pipeline}>Sales pipeline</Link><Link className={linkClass} href={route}>Proposal directory</Link>
      <Link className={linkClass} href={href({mode:'new'})}>Create draft</Link>
    </nav>
    {banner&&notice(banner.message,banner.error)}
    {invalid?notice('Invalid proposal or opportunity identifier. Return to the proposal directory.',true):
      id?<ProposalDetail db={db} id={id} revision={mode==='revision'}/>:
      mode==='new'?(opportunity?<FirstDraft db={db} opportunityId={opportunity}/>:<SelectOpportunity db={db} query={query}/>):
      mode==='revision'?notice('Choose an eligible latest proposal to create a revision.',true):<Directory db={db} query={query}/>}
  </main>;
}



