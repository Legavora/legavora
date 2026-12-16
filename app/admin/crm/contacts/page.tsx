import Link from 'next/link';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { currentUser } from '@/lib/supabase';
import type { ReactNode } from 'react';

export const dynamic = 'force-dynamic';

const route = '/admin/crm/contacts';
const crm = '/admin/crm';
const linkClass = 'text-sm font-semibold underline text-[#a67c36]';
const inputClass = 'block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 mt-2';
const sources = ['manual_research','website_inquiry','referral','existing_author','event','other'];
const preferences = ['not_assessed','contact_requested','do_not_contact'];
type Data = Record<string, unknown>;
type Query = Record<string, string | string[] | undefined>;

function object(value: unknown): Data {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Data : {};
}
function rows(value: unknown): Data[] { return Array.isArray(value) ? value.map(object) : []; }
function textValue(value: unknown, fallback = ''): string {
  return typeof value === 'string' && value.trim() ? value : fallback;
}
function label(value: unknown): string {
  return textValue(value,'Unavailable').replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase());
}
function uuid(value: unknown): string | null {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) ? value.toLowerCase() : null;
}
function integer(value:unknown): number|null {
  if ((typeof value!=='number'&&typeof value!=='string')||(typeof value==='string'&&!/^\d+$/.test(value))) return null;
  const n=Number(value);
  return Number.isSafeInteger(n)&&n>=0?n:null;
}
function count(value:unknown):string { const n=integer(value);return n===null?'Unavailable':n.toLocaleString('en-US'); }
function pageNumber(value:unknown):number { const n=integer(value);return n!==null&&n>=1&&n<=100000?n:1; }
function choice(value:unknown,allowed:string[],fallback:string):string {
  return typeof value==='string'&&allowed.includes(value)?value:fallback;
}
function field(form:FormData,name:string):string {
  const value=form.get(name);
  return typeof value==='string'?value.trim():'';
}
function href(params:Record<string,string>):string {
  const q=new URLSearchParams();
  for(const [key,value] of Object.entries(params)) if(value) q.set(key,value);
  return q.size?route+'?'+q.toString():route;
}
function contactHref(id:string|null,params:Record<string,string>={}):string {
  return href({...params,...(id?{id}:{mode:'new'})});
}
function detailHref(id:string):string {
  return crm+'?'+new URLSearchParams({tab:'contacts',record:id}).toString();
}
function date(value:unknown):string {
  if(typeof value!=='string')return 'Unavailable';
  const d=new Date(value);
  return Number.isFinite(d.getTime())?d.toLocaleString('en-GB',{timeZone:'UTC',dateStyle:'medium',timeStyle:'short'})+' UTC':'Unavailable';
}
function notice(children:ReactNode,error=false) {
  return <div role={error?'alert':'status'} className={`panel mt-5 ${error?'text-red-700':'text-slate-600'}`}>{children}</div>;
}
const messages:Record<string,{message:string;error:boolean}> = {
  created:{message:'Contact created successfully. Review the contact record below.',error:false},
  saved:{message:'Contact details saved successfully.',error:false},
  preference:{message:'Outreach preference updated and documented.',error:false},
  archived:{message:'Contact archived. Its history and outreach preference are preserved.',error:false},
  restored:{message:'Contact restored. Its existing outreach preference remains unchanged.',error:false},
  invalid:{message:'Check the contact fields, confirmation and selected author or assignee. Re-enter any unsaved details before submitting again.',error:true},
  duplicate:{message:'An existing contact already uses the email or registered-author link. Review the directory, including archived contacts, before creating another record.',error:true},
  stale:{message:'The contact changed while you were working. Review the current record before resubmitting.',error:true},
  denied:{message:'The requested contact operation is not authorized or the record is unavailable.',error:true},
  rejected:{message:'The database rejected the operation. Review the contact state, author linkage, outreach restrictions and any open opportunities before retrying.',error:true},
  unavailable:{message:'The operation could not be confirmed. Review the current record or search the directory before retrying.',error:true},
};
function failure(error:{code?:string}|null):string {
  switch(error?.code){
    case '42501':return 'denied';
    case '23505':return 'duplicate';
    case '40001':case '40P01':return 'stale';
    case '22023':case '23514':case '23503':return 'rejected';
    default:return 'unavailable';
  }
}
function finish(id:string|null,result:string):never { redirect(contactHref(id,{result})); }
async function authorized() {
  const {db,user}=await currentUser();
  if(!user)redirect('/login');
  const {data:profile,error}=await db.from('profiles').select('role').eq('id',user.id).single();
  if(error||!profile||!['admin','manager'].includes(profile.role))redirect('/dashboard');
  return {db,user};
}
function refresh(){revalidatePath(crm);revalidatePath(route);}
type Db=Awaited<ReturnType<typeof currentUser>>['db'];

function Pager({params,page,total,size,pageKey='page'}:{params:Record<string,string>;page:number;total:number;size:number;pageKey?:string}){
  const last=Math.min(100000,Math.max(1,Math.ceil(total/size)));
  const go=(n:number)=>href({...params,[pageKey]:String(n)});
  return <nav aria-label="Results pagination" className="flex flex-wrap items-center gap-4 mt-5 text-sm">
    <span className="text-slate-600">{total.toLocaleString('en-US')} records · Page {page} of {last}</span>
    {page>1&&<Link className={linkClass} href={go(Math.min(page-1,last))}>Previous</Link>}
    {page<last&&<Link className={linkClass} href={go(page+1)}>Next</Link>}
  </nav>;
}
async function Directory({db,query}:{db:Db;query:Query}){
  const search=textValue(query.q).trim().slice(0,150),page=pageNumber(query.page);
  const archive=choice(query.archive,['active','archived','all'],'active');
  const {data,error}=await db.rpc('get_crm_contact_directory',{p_search:search||null,p_page:page,p_archive_filter:archive,p_outreach_preference:null});
  const report=object(data),total=integer(report.total_contacts),size=integer(report.page_size);
  const valid=!error&&report.page===page&&total!==null&&size!==null&&size>0&&Array.isArray(report.contacts);
  return <section className="mt-8">
    <div className="flex flex-wrap gap-4 items-center justify-between"><h2 className="heading text-3xl">Contact directory</h2><Link className="btn" href={contactHref(null)}>Create contact</Link></div>
    <form action={route} method="get" className="panel grid gap-4 sm:grid-cols-3 sm:items-end mt-5">
      <label className="text-sm font-medium">Search<input name="q" defaultValue={search} maxLength={150} placeholder="Name, email or author number" className={inputClass}/></label>
      <label className="text-sm font-medium">Contact state<select name="archive" defaultValue={archive} className={inputClass}><option value="active">Active</option><option value="archived">Archived</option><option value="all">All</option></select></label>
      <button type="submit" className="btn">Find contacts</button>
    </form>
    {!valid?notice('The contact directory is unavailable. Refresh before relying on its records.',true):<div className="panel mt-5">
      {rows(report.contacts).length===0?<p className="text-slate-600">{total===0?'No matching contacts yet.':'No contacts on this page.'}</p>:
      <div className="overflow-x-auto"><table className="w-full text-sm text-left">
        <thead className="border-b border-slate-200"><tr>{['Contact','Outreach preference','Assigned to','Open opportunities','State'].map(h=><th key={h} scope="col" className="p-3 font-semibold whitespace-nowrap">{h}</th>)}</tr></thead>
        <tbody>{rows(report.contacts).map((c,i)=>{const id=uuid(c.id);return <tr key={id??String(i)} className="border-b border-slate-100 last:border-0">
          <th scope="row" className="p-3 font-medium min-w-[180px]">{id?<Link className={linkClass} href={contactHref(id)}>{textValue(c.display_name,'Unnamed contact')}</Link>:textValue(c.display_name,'Unavailable')}<p className="mt-1 font-normal text-xs text-slate-500 break-all">{textValue(c.email,'No email recorded')}</p></th>
          <td className="p-3">{label(c.outreach_preference)}</td><td className="p-3">{textValue(c.assignee_name,'Unassigned')}</td>
          <td className="p-3 tabular-nums">{count(c.open_opportunity_count)}</td><td className="p-3">{c.archived_at===null?'Active':c.archived_at?'Archived':'Unavailable'}</td>
        </tr>;})}</tbody>
      </table></div>}
      <Pager params={{q:search,archive}} page={page} total={total!} size={size!}/>
    </div>}
  </section>;
}

export default async function CrmContactManagementPage({searchParams}:{searchParams:Promise<Query>}){
  const {db}=await authorized();
  const query=await searchParams;
  const id=uuid(query.id);
  const isNew=query.mode==='new'&&query.id===undefined;
  const invalidId=query.id!==undefined&&!id;
  const isEditor=!invalidId&&(isNew||id!==null);
  const resultCode=typeof query.result==='string'&&Object.prototype.hasOwnProperty.call(messages,query.result)?query.result:'';
  const banner=resultCode?messages[resultCode]:null;
  const authorSearch=textValue(query.author_q).trim().slice(0,150),authorPage=pageNumber(query.author_page);
  const detailResult=id?await db.rpc('get_crm_contact_detail',{p_contact_id:id}):null;
  const detail=object(detailResult?.data),contact=object(detail.contact);
  const detailValid=isNew||(id!==null&&detailResult!==null&&!detailResult.error&&uuid(contact.id)===id&&(integer(contact.record_version)??0)>0&&
    (contact.archived_at===null||typeof contact.archived_at==='string')&&preferences.includes(textValue(contact.outreach_preference)));
  const version=id?integer(contact.record_version):null;
  const archived=id!==null&&typeof contact.archived_at==='string';
  const authorId=uuid(contact.author_id);
  const assigneeId=uuid(contact.assigned_to);
  const optionsResult=isEditor&&detailValid&&!archived?await db.rpc('get_crm_contact_options',{p_author_search:authorSearch||null,p_author_page:authorPage}):null;
  const options=object(optionsResult?.data),authorTotal=integer(options.total_authors),authorSize=integer(options.page_size);
  const optionsValid=optionsResult!==null&&!optionsResult.error&&options.author_page===authorPage&&authorTotal!==null&&authorSize!==null&&authorSize>0&&Array.isArray(options.authors)&&Array.isArray(options.assignable_staff);
  const staff=rows(options.assignable_staff).filter(s=>uuid(s.id)&&['admin','manager'].includes(textValue(s.role)));
  const authors=rows(options.authors).filter(a=>uuid(a.id));
  const eligibleAuthors=authors.filter(a=>a.existing_contact_id===null||uuid(a.existing_contact_id)===id&&id!==null);
  const currentAssigneeAvailable=assigneeId===null||staff.some(s=>uuid(s.id)===assigneeId);
  const currentPreference=textValue(contact.outreach_preference);
  const permittedPreferences=preferences.filter(p=>p!==currentPreference&&!(currentPreference==='do_not_contact'&&p==='not_assessed')&&(!archived||p==='do_not_contact'));
  const knownOpen=rows(detail.opportunities).some(o=>typeof o.stage==='string'&&!['won','lost'].includes(o.stage));

  async function saveContact(form:FormData){
    'use server';
    const {db:actionDb}=await authorized();
    // The expected version is captured from the rendered record; do not silently
    // substitute a newer version if another manager has edited the contact.
    if(!isEditor||!detailValid||archived||!optionsValid||(!isNew&&(!id||!version)))finish(id,'denied');
    const name=field(form,'display_name'),email=field(form,'email'),website=field(form,'website_url'),country=field(form,'country_code').toUpperCase();
    const language=field(form,'preferred_language'),source=field(form,'source_type'),reference=field(form,'source_reference');
    const assigneeInput=field(form,'assigned_to'),authorInput=field(form,'author_id');
    const assignee=uuid(assigneeInput),selectedAuthor=authorId??uuid(authorInput);
    const confirmed=field(form,'author_link_confirmed')==='yes';
    if(!name||name.length>250||!sources.includes(source)||email.length>254||
      (email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))||
      website.length>2048||(website&&!/^https?:\/\/[^\s]+$/i.test(website))||
      (country&&!/^[A-Z]{2}$/.test(country))||language.length>80||reference.length>500||
      (assigneeInput&&!assignee)||(authorInput&&!uuid(authorInput))||(authorId&&authorInput&&uuid(authorInput)!==authorId)||
      (source==='existing_author'&&!selectedAuthor)||(!authorId&&selectedAuthor&&!confirmed))finish(id,'invalid');
    // The RPC independently checks role, record versions, author ownership,
    // duplicate identities, assignable staff and explicit link confirmation.
    const {data,error}=await actionDb.rpc('save_crm_contact',{
      p_contact_id:id,p_expected_version:version,p_display_name:name,p_email:email||null,
      p_website_url:website||null,p_country_code:country||null,p_preferred_language:language||null,
      p_source_type:source,p_source_reference:reference||null,p_assigned_to:assignee,
      p_author_id:selectedAuthor,p_author_link_confirmed:confirmed
    });
    if(error)finish(id,failure(error));
    const returned=object(data),savedId=uuid(returned.contact_id);
    if(!savedId||(id&&savedId!==id)||!integer(returned.record_version))finish(id,'unavailable');
    refresh();
    finish(savedId,id?'saved':'created');
  }
  async function changePreference(form:FormData){
    'use server';
    const {db:actionDb}=await authorized();
    if(!id||!detailValid||!version)finish(id,'denied');
    const preference=field(form,'preference'),reason=field(form,'reason'),confirmed=field(form,'confirmed')==='yes';
    if(!permittedPreferences.includes(preference)||!reason||reason.length>1000||!confirmed)finish(id,'invalid');
    const {data,error}=await actionDb.rpc('set_crm_contact_outreach_preference',{
      p_contact_id:id,p_expected_version:version,p_preference:preference,p_reason:reason,p_confirmed:confirmed
    });
    if(error)finish(id,failure(error));
    const returned=object(data);
    if(uuid(returned.contact_id)!==id||returned.outreach_preference!==preference||!integer(returned.record_version))finish(id,'unavailable');
    refresh();finish(id,'preference');
  }
  async function changeArchive(form:FormData){
    'use server';
    const {db:actionDb}=await authorized();
    if(!id||!detailValid||!version)finish(id,'denied');
    const reason=field(form,'reason'),confirmed=field(form,'confirmed')==='yes';
    if(!reason||reason.length>1000||!confirmed)finish(id,'invalid');
    const archive=!archived;
    // The database rejects archival when any opportunity is still open.
    const {data,error}=await actionDb.rpc('set_crm_contact_archive_state',{
      p_contact_id:id,p_expected_version:version,p_archive:archive,p_reason:reason,p_confirmed:confirmed
    });
    if(error)finish(id,failure(error));
    const returned=object(data);
    if(uuid(returned.contact_id)!==id||!integer(returned.record_version)||
      (archive?typeof returned.archived_at!=='string':returned.archived_at!==null))finish(id,'unavailable');
    refresh();finish(id,archive?'archived':'restored');
  }

  return <main className="max-w-6xl mx-auto px-5 py-16">
    <p className="eyebrow">LEGAVORA OPERATIONS</p>
    <h1 className="heading text-4xl mt-3">CRM Contact Management</h1>
    <p className="mt-3 text-slate-600">Maintain prospect and registered-author relationships while preserving their contact preferences and history.</p>
    <nav aria-label="Contact navigation" className="flex flex-wrap gap-4 mt-6">
      <Link className={linkClass} href={crm}>CRM overview</Link><Link className={linkClass} href={route}>Contact directory</Link>
      <Link className={linkClass} href={contactHref(null)}>Create contact</Link>
      {id&&detailValid&&<Link className={linkClass} href={detailHref(id)}>View contact history</Link>}
    </nav>
    {banner&&notice(banner.message,banner.error)}
    {invalidId?notice('Invalid contact identifier. Return to the contact directory.',true):!isEditor?<Directory db={db} query={query}/>:!detailValid?notice('This contact is unavailable. Return to the contact directory.',true):<>
      <section className="mt-8">
        <h2 className="heading text-3xl break-words">{isNew?'Create contact':textValue(contact.display_name,'Contact')}</h2>
        {!isNew&&<div className="mt-3 flex flex-wrap gap-3 text-sm"><span className={`rounded-full px-3 py-1 font-semibold ${archived?'bg-amber-50 text-amber-900':'bg-slate-100 text-slate-700'}`}>{archived?'Archived':'Active'}</span>
          <span className={`rounded-full px-3 py-1 font-semibold ${currentPreference==='do_not_contact'?'bg-amber-50 text-amber-900':'bg-slate-100 text-slate-700'}`}>{label(currentPreference)}</span>
          <span className="text-slate-500 py-1">Version {count(version)} · Updated {date(contact.updated_at)}</span></div>}
        {archived?notice('This contact is archived and cannot be edited. Restore it explicitly before changing its details. Its history and do-not-contact preference remain protected.'):!optionsValid?notice('Author and assignee options are unavailable. Contact changes have been disabled until they can be loaded.',true):<>
          {!authorId&&<div className="panel mt-6">
            <h3 className="font-serif text-xl">Find a registered author (optional)</h3>
            <p className="text-sm text-slate-600 mt-2">Search before entering contact details, because changing the search reloads the form. A matching name or email does not establish ownership.</p>
            <form action={route} method="get" className="flex flex-wrap gap-3 items-end mt-4">
              {id?<input type="hidden" name="id" value={id}/>:<input type="hidden" name="mode" value="new"/>}
              <label className="flex-1 min-w-[180px] text-sm font-medium">Author name or number<input className={inputClass} name="author_q" maxLength={150} defaultValue={authorSearch}/></label>
              <button type="submit" className="btn">Search authors</button>
            </form>
            <Pager params={{...(id?{id}:{mode:'new'}),author_q:authorSearch}} page={authorPage} total={authorTotal!} size={authorSize!} pageKey="author_page"/>
            {authors.some(a=>uuid(a.existing_contact_id)&&uuid(a.existing_contact_id)!==id)&&<div className="mt-4"><p className="text-sm text-slate-600">These results already have a CRM record:</p><ul className="mt-2 space-y-2">
              {authors.filter(a=>uuid(a.existing_contact_id)&&uuid(a.existing_contact_id)!==id).map(a=><li key={uuid(a.id)!}><Link href={contactHref(uuid(a.existing_contact_id)!)} className={linkClass}>{textValue(a.full_name,'Registered author')}</Link> {a.existing_contact_archived_at?' (archived contact)':''}</li>)}
            </ul></div>}
          </div>}
          <form action={saveContact} className="panel mt-6">
            <h3 className="font-serif text-2xl">Contact details</h3>
            <div className="grid sm:grid-cols-2 gap-5 mt-5">
              <label className="text-sm font-medium">Full name or display name<input className={inputClass} name="display_name" defaultValue={textValue(contact.display_name)} required maxLength={250}/></label>
              <label className="text-sm font-medium">Email address<input className={inputClass} type="email" name="email" defaultValue={textValue(contact.email)} maxLength={254}/></label>
              <label className="text-sm font-medium">Website URL<input className={inputClass} type="url" name="website_url" defaultValue={textValue(contact.website_url)} placeholder="https://" maxLength={2048}/></label>
              <label className="text-sm font-medium">Country code<input className={inputClass} name="country_code" defaultValue={textValue(contact.country_code)} placeholder="NG, US, GB" maxLength={2} pattern="[A-Za-z]{2}"/><span className="block text-xs text-slate-500 mt-1">Two-letter country code.</span></label>
              <label className="text-sm font-medium">Preferred language<input className={inputClass} name="preferred_language" defaultValue={textValue(contact.preferred_language)} placeholder="English, German..." maxLength={80}/></label>
              <label className="text-sm font-medium">Acquisition source<select className={inputClass} name="source_type" defaultValue={choice(contact.source_type,sources,'manual_research')} required>
                {sources.map(s=><option key={s} value={s}>{label(s)}</option>)}
              </select></label>
              <label className="text-sm font-medium sm:col-span-2">Source reference<textarea className={inputClass} name="source_reference" defaultValue={textValue(contact.source_reference)} placeholder="Where or how the contact was acquired" maxLength={500} rows={3}/></label>
              <label className="text-sm font-medium">Assigned to<select name="assigned_to" className={inputClass} defaultValue={assigneeId??''}>
                <option value="">Unassigned</option>
                {!currentAssigneeAvailable&&assigneeId&&<option value={assigneeId}>Current assignee unavailable — select a replacement</option>}
                {staff.map(s=><option key={uuid(s.id)!} value={uuid(s.id)!}>{textValue(s.full_name,'Unnamed staff member')} ({label(s.role)})</option>)}
              </select></label>
              {authorId?<div className="text-sm"><p className="font-medium">Linked registered author</p><p className="mt-2 text-slate-700">{textValue(contact.linked_author_name,'Linked author unavailable')} {contact.author_number!==null&&contact.author_number!==undefined?<span>({String(contact.author_number)})</span>:null}</p><p className="mt-1 text-xs text-slate-500">Established links cannot be cleared or reassigned here.</p>{contact.author_link_current===false&&<p className="text-amber-800 text-sm mt-2">Author linkage requires review.</p>}</div>:
                <label className="text-sm font-medium">Link registered author<select name="author_id" defaultValue="" className={inputClass}>
                  <option value="">No author link</option>
                  {eligibleAuthors.map(a=><option value={uuid(a.id)!} key={uuid(a.id)!}>{textValue(a.full_name,'Unnamed author')}{a.author_number!==null&&a.author_number!==undefined?' ('+String(a.author_number)+')':''}</option>)}
                </select><span className="block text-xs text-slate-500 mt-1">Only available author results are selectable.</span></label>}
            </div>
            {!authorId&&<label className="flex gap-3 items-start mt-5 text-sm"><input type="checkbox" name="author_link_confirmed" value="yes" className="mt-1"/><span>If I selected an author, I confirm this contact represents that registered author.</span></label>}
            <p className="mt-5 text-sm text-slate-600">{isNew?'New contacts begin with an unassessed outreach preference.':'Saving details does not change the outreach preference or archival state.'} No message is sent.</p>
            <button type="submit" className="btn mt-5">{isNew?'Create contact':'Save contact details'}</button>
          </form>
        </>}
      </section>
      {!isNew&&id&&<div className="grid gap-6 lg:grid-cols-2 mt-8">
        <section className="panel">
          <h3 className="font-serif text-2xl">Outreach preference</h3>
          <p className="text-sm text-slate-600 mt-2">Current: <strong>{label(currentPreference)}</strong>.</p>
          <p className="text-sm text-slate-600 mt-2">Recording a contact request requires evidence. This preference is not marketing consent or authorization to send automated messages.</p>
          {permittedPreferences.length===0?<p className="text-sm text-slate-600 mt-4">No preference change is permitted in the current contact state.</p>:<form action={changePreference} className="space-y-4 mt-5">
            <label className="text-sm font-medium block">New preference<select name="preference" defaultValue="" required className={inputClass}><option value="" disabled>Select preference</option>{permittedPreferences.map(p=><option key={p} value={p}>{label(p)}</option>)}</select></label>
            <label className="text-sm font-medium block">Reason and supporting evidence<textarea name="reason" className={inputClass} required maxLength={1000} rows={4} placeholder="Document the request, opt-out or other evidence"/></label>
            <label className="flex gap-3 items-start text-sm"><input type="checkbox" name="confirmed" value="yes" required className="mt-1"/><span>I confirm that this reflects the contact's documented preference.</span></label>
            <button type="submit" className="btn">Update outreach preference</button>
          </form>}
        </section>
        <section className="panel">
          <h3 className="font-serif text-2xl">{archived?'Restore contact':'Archive contact'}</h3>
          <p className="text-sm text-slate-600 mt-2">{archived?'Restoring does not reset outreach suppression.':'Archiving preserves records and suppresses reminders. Contacts with open opportunities cannot be archived.'}</p>
          {(!archived&&knownOpen)?<div className="mt-4"><p className="text-sm text-amber-800">Open opportunities are associated with this contact.</p><Link className={linkClass} href={crm+'?'+new URLSearchParams({tab:'pipeline',contact:id,stage:'open'}).toString()}>Review open opportunities</Link></div>:
          <form action={changeArchive} className="space-y-4 mt-5">
            <label className="text-sm font-medium block">Reason<textarea name="reason" className={inputClass} required rows={4} maxLength={1000}/></label>
            <label className="flex gap-3 items-start text-sm"><input type="checkbox" name="confirmed" value="yes" required className="mt-1"/><span>I confirm this {archived?'restoration':'archive'} action and understand that the contact history and previous outreach preference will be retained.</span></label>
            <button type="submit" className="btn">{archived?'Restore contact':'Archive contact'}</button>
          </form>}
        </section>
      </div>}
      {id&&!isNew&&<div className="panel mt-6"><h3 className="font-serif text-xl">Contact activity and relationships</h3><p className="text-sm text-slate-600 mt-2">{count(detail.opportunity_count)} opportunities · {count(detail.event_count)} audit events.</p>
        <div className="flex flex-wrap gap-4 mt-4"><Link className={linkClass} href={detailHref(id)}>Communication and audit history</Link>
          <Link className={linkClass} href={crm+'?'+new URLSearchParams({tab:'pipeline',contact:id}).toString()}>Related opportunities</Link>
          <Link className={linkClass} href={crm+'?'+new URLSearchParams({tab:'follow-ups',contact:id,filter:'all'}).toString()}>Related follow-ups</Link>
          <Link className={linkClass} href={crm+'?'+new URLSearchParams({tab:'proposals',contact:id}).toString()}>Related proposals</Link></div>
      </div>}
    </>}
  </main>;
}



