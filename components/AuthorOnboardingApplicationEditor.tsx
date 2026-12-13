'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

const stages = ['Book Information','Manuscript & Publication','Publishing Requirements','Marketing & Author Growth','Services, Budget & Timeline','Review & Submit'];
const manuscript = ['idea_stage','outline_completed','writing_in_progress','first_draft_completed','editing_in_progress','manuscript_completed','publication_ready','already_published'];
const publication = ['unpublished','previously_self_published','previously_traditionally_published','revised_edition','republication'];
const formats = ['ebook','paperback','hardcover','audiobook'];
const platforms = ['amazon_kdp','ingramspark','apple_books','kobo','google_play_books','barnes_and_noble','draft2digital','audible','direct_sales','undecided'];
const budgets = ['under_500','500_to_1000','1000_to_2500','2500_to_5000','5000_to_10000','over_10000','prefer_to_discuss','not_yet_determined'];
const groups = [
 ['Editorial & Manuscript Development','manuscript_assessment','developmental_editing','copyediting','proofreading'],
 ['Book Design & Production','interior_formatting','cover_design','ebook_conversion','audiobook_production'],
 ['Publishing & Distribution','publishing_assistance','isbn_guidance','amazon_kdp_setup','ingramspark_setup','wide_distribution'],
 ['Marketing & Author Growth','book_marketing','community_outreach','author_branding','author_website','ai_marketing_automation'],
 ['Professional Consultation','publishing_consultation','other','unsure'],
];
const labels: Record<string,string> = {ebook:'eBook',amazon_kdp:'Amazon KDP',ingramspark:'IngramSpark',isbn_guidance:'ISBN Guidance',amazon_kdp_setup:'Amazon KDP Setup',ingramspark_setup:'IngramSpark Setup',ai_marketing_automation:'AI Marketing Automation',unsure:'Professional guidance required',under_500:'Under $500','500_to_1000':'$500–$1,000','1000_to_2500':'$1,000–$2,500','2500_to_5000':'$2,500–$5,000','5000_to_10000':'$5,000–$10,000',over_10000:'Over $10,000'};
const readable = (s:string) => labels[s] ?? s.replace(/_/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
export type ApplicationFields = {
 book_title:string; subtitle:string|null; genre:string|null; book_language:string|null; book_description:string|null; target_audience:string|null; manuscript_status:string|null; word_count:number|null; publication_status:string|null; publishing_objectives:string|null; marketing_objectives:string|null; preferred_formats:string[]; preferred_platforms:string[]; budget_range:string|null; target_publication_date:string|null; additional_information:string|null;
};
export type RequestedService = {service_code:string; priority:string; author_notes:string|null};
type Props = {applicationId:string; applicationNumber:string; applicationStatus:string; expectedUpdatedAt:string; initialFields:ApplicationFields; initialServices:RequestedService[]; profileComplete:boolean; profileAvailable:boolean; servicesAvailable:boolean};
const fieldClass='mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm text-slate-900 focus:border-[#a67c36] focus:outline-none focus:ring-2 focus:ring-amber-100';
const primary='rounded-lg bg-[#10243c] px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50';
const secondary='rounded-lg border border-slate-300 px-5 py-3 text-sm font-semibold text-[#10243c] disabled:opacity-50';
function normalize(f:ApplicationFields):ApplicationFields {
 const result={...f};
 for(const key of Object.keys(result) as (keyof ApplicationFields)[]) {
  const value=result[key];
  if(typeof value==='string') Object.assign(result,{[key]:key==='book_title'?value.trim():value.trim()||null});
 }
 return result;
}
function normalizeServices(s:RequestedService[]) {return s.map(x=>({service_code:x.service_code,priority:x.priority,author_notes:x.author_notes?.trim()||null})).sort((a,b)=>a.service_code.localeCompare(b.service_code));}
function equal(a:unknown,b:unknown){return JSON.stringify(a)===JSON.stringify(b);}
function requirements(f:ApplicationFields,s:RequestedService[],profile:boolean){return [
 {label:'Book title',ok:!!f.book_title.trim(),stage:0},{label:'Genre',ok:!!f.genre?.trim(),stage:0},{label:'Book language',ok:!!f.book_language?.trim(),stage:0},{label:'Book description',ok:!!f.book_description?.trim(),stage:0},
 {label:'Manuscript status',ok:!!f.manuscript_status,stage:1},{label:'Publication status',ok:!!f.publication_status,stage:1},{label:'Publishing objectives',ok:!!f.publishing_objectives?.trim(),stage:2},{label:'Publishing formats',ok:f.preferred_formats.length>0,stage:2},{label:'Distribution platforms',ok:f.preferred_platforms.length>0,stage:2},{label:'Target audience',ok:!!f.target_audience?.trim(),stage:3},{label:'Budget range',ok:!!f.budget_range,stage:4},{label:'Requested services',ok:s.length>0,stage:4},{label:'Professional author profile',ok:profile,stage:5}];}
class SaveError extends Error {constructor(message:string,public blocked:boolean,public missing:string[]=[]){super(message);}}
async function post(path:string,payload:object){
 const response=await fetch('/api/author/onboarding/'+path,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
 const data=await response.json();
 if(!response.ok||data.ok!==true){
  const details=Array.isArray(data.details)?data.details.map((x:{field?:string;message?:string})=>`${x.field||'Field'}: ${x.message||'Invalid value'}`).join('; '):'';
  throw new SaveError([typeof data.message==='string'?data.message:'Unable to confirm operation.',details].filter(Boolean).join(' '),![400,422].includes(response.status),Array.isArray(data.missing_requirements)?data.missing_requirements.map((x:{label:string})=>x.label):[]);
 }
 return data;
}
export default function AuthorOnboardingApplicationEditor(props:Props){
 const router=useRouter();
 const [fields,setFields]=useState(()=>normalize(props.initialFields));
 const [services,setServices]=useState(()=>normalizeServices(props.initialServices));
 const [savedFields,setSavedFields]=useState(fields);
 const [savedServices,setSavedServices]=useState(services);
 const [version,setVersion]=useState(props.expectedUpdatedAt);
 const [stage,setStage]=useState(0);
 const [busy,setBusy]=useState(false);
 const [blocked,setBlocked]=useState(false);
 const [submitted,setSubmitted]=useState(false);
 const [confirmed,setConfirmed]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const [missing,setMissing]=useState<string[]>([]);
 const lock=useRef(false);
 const dirty=!equal(normalize(fields),savedFields)||!equal(normalizeServices(services),savedServices);
 const clarificationMode=props.applicationStatus==='clarification_required';
 const editable=(props.applicationStatus==='draft'||clarificationMode)&&props.servicesAvailable&&!blocked&&!submitted;
 const checks=requirements(fields,services,props.profileAvailable&&props.profileComplete);
 const progress=Math.round(checks.filter(x=>x.ok).length/checks.length*100);
 useEffect(()=>{if(!dirty&&!busy)return; const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[dirty,busy]);
 function change<K extends keyof ApplicationFields>(key:K,value:ApplicationFields[K]){setFields(old=>({...old,[key]:value}));setConfirmed(false);setNotice('');}
 function toggle(key:'preferred_formats'|'preferred_platforms',value:string){const old=fields[key];change(key,old.includes(value)?old.filter(x=>x!==value):value==='undecided'?[value]:[...old.filter(x=>x!=='undecided'),value]);}
 function toggleService(code:string){setServices(old=>old.some(x=>x.service_code===code)?old.filter(x=>x.service_code!==code):[...(code==='unsure'?[]:old.filter(x=>x.service_code!=='unsure')),{service_code:code,priority:'normal',author_notes:null}]);setConfirmed(false);setNotice('');}
 function editService(code:string,patch:Partial<RequestedService>){setServices(old=>old.map(x=>x.service_code===code?{...x,...patch}:x));setConfirmed(false);setNotice('');}
 function validate(){const f=normalize(fields);if(!f.book_title)throw new SaveError('Book title is required.',false);if(f.book_language&&!/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(f.book_language))throw new SaveError('Enter a valid language code, such as en or en-GB.',false);if(f.word_count!==null&&(!Number.isInteger(f.word_count)||f.word_count<1||f.word_count>2000000))throw new SaveError('Word count must be a whole number from 1 to 2,000,000.',false);}
 function verify(data:any,status:string){if(data.application_id!==props.applicationId||data.application_status!==status||typeof data.application_updated_at!=='string'||!data.application_updated_at)throw new SaveError('Unexpected saved application state. Reload before continuing.',true);return data.application_updated_at as string;}
 async function save(){validate();let token=version;const next=normalize(fields);const changes:Partial<ApplicationFields>={};for(const key of Object.keys(next) as (keyof ApplicationFields)[])if(!equal(next[key],savedFields[key]))Object.assign(changes,{[key]:next[key]});
  if(Object.keys(changes).length){const data=await post('update',{application_id:props.applicationId,expected_updated_at:token,changes});token=verify(data,props.applicationStatus);const returned={...next};for(const key of Object.keys(next) as (keyof ApplicationFields)[]){if(!(key in data))throw new SaveError('Saved fields could not be confirmed. Reload the application.',true);Object.assign(returned,{[key]:data[key]});}setVersion(token);setFields(returned);setSavedFields(returned);}
  const selection=normalizeServices(services);if(!equal(selection,savedServices)){const data=await post('services',{application_id:props.applicationId,expected_updated_at:token,services:selection});token=verify(data,props.applicationStatus);if(!Array.isArray(data.requested_services)||!equal(normalizeServices(data.requested_services),selection))throw new SaveError('Saved services could not be confirmed. Reload the application.',true);setVersion(token);setServices(selection);setSavedServices(selection);}
  return token;
 }
 async function run(action:'save'|'next'|'submit'){
  if(lock.current||!editable)return;if(action==='submit'&&(clarificationMode||!confirmed||checks.some(x=>!x.ok)||dirty))return;
  lock.current=true;setBusy(true);setError('');setNotice('');setMissing([]);
  try{if(action==='submit'){const data=await post('submit',{application_id:props.applicationId,expected_updated_at:version});verify(data,'submitted');if(data.can_edit!==false||data.can_submit!==false)throw new SaveError('Submission could not be confirmed. Reload before continuing.',true);setSubmitted(true);setNotice(data.message);router.refresh();}else{await save();setNotice(clarificationMode?'Your changes have been saved. Reload the workspace before responding.':'Your draft has been saved.');if(action==='next')setStage(s=>Math.min(5,s+1));}}
  catch(e){if(e instanceof SaveError){setError(e.message);setMissing(e.missing);if(e.blocked)setBlocked(true);}else{setError('The operation could not be confirmed. Some changes may have been saved. Reload before trying again.');setBlocked(true);}setConfirmed(false);}
  finally{lock.current=false;setBusy(false);}
 }
 function text(key:keyof ApplicationFields,label:string,max:number,multiline=false,required=false){const value=String(fields[key]??'');return <label className="block text-sm font-medium text-slate-700">{label}{required?' (required)':' (optional)'}{multiline?<textarea className={fieldClass} rows={5} maxLength={max} value={value} onChange={e=>change(key,e.target.value)} />:<input className={fieldClass} maxLength={max} value={value} onChange={e=>change(key,e.target.value)}/>}<span className="mt-1 block text-xs text-slate-500">{value.length}/{max}</span></label>;}
 function select(key:keyof ApplicationFields,label:string,options:string[]){return <label className="block text-sm font-medium text-slate-700">{label} (required)<select className={fieldClass} value={String(fields[key]??'')} onChange={e=>change(key,e.target.value||null)}><option value="">Select an option</option>{options.map(x=><option key={x} value={x}>{readable(x)}</option>)}</select></label>;}
 function choices(key:'preferred_formats'|'preferred_platforms',label:string,options:string[]){return <fieldset><legend className="text-sm font-semibold">{label} (required)</legend><div className="mt-3 grid gap-2 sm:grid-cols-2">{options.map(x=><label key={x} className="flex items-center gap-3 rounded-lg border p-3 text-sm"><input type="checkbox" checked={fields[key].includes(x)} onChange={()=>toggle(key,x)}/>{readable(x)}</label>)}</div></fieldset>;}
 if(submitted)return <section className="panel"><h2 className="font-serif text-3xl text-[#10243c]">Application submitted</h2><p className="mt-4 text-sm">{notice}</p><Link className="mt-6 inline-block underline" href="/dashboard/onboarding">Back to publishing applications</Link></section>;
 if(props.applicationStatus!=='draft'&&!clarificationMode)return null;
 return <section className="panel mt-8"><header><p className="eyebrow">{props.applicationNumber}</p><h2 className="mt-3 font-serif text-3xl text-[#10243c]">Complete Your Publishing Application</h2><p className="mt-3 text-sm text-slate-600">Save your draft at any time. Submission is a separate, explicit action.</p><p className="mt-5 text-sm font-semibold">{progress}% of preparation requirements recorded</p><div role="progressbar" aria-label="Preparation progress" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} className="mt-2 h-2 rounded-full bg-slate-200"><div className="h-2 rounded-full bg-[#a67c36]" style={{width:`${progress}%`}}/></div></header>
 <nav aria-label="Application stages" className="my-6 grid gap-2 sm:grid-cols-3">{stages.map((name,i)=><button type="button" key={name} disabled={busy||!editable} aria-current={stage===i?'step':undefined} onClick={()=>{setStage(i);setConfirmed(false);}} className={`rounded-lg border p-3 text-left text-sm ${stage===i?'border-[#10243c] bg-[#10243c] text-white':'bg-slate-50 text-slate-700'}`}>{i+1}. {name}</button>)}</nav>
 {!props.servicesAvailable&&<p role="alert" className="mb-4 rounded-lg bg-red-50 p-4 text-red-800">Services could not be retrieved. Editing is disabled until the application is reloaded.</p>}
 {error&&<div role="alert" className="mb-4 rounded-lg bg-red-50 p-4 text-sm text-red-800">{error}{missing.length>0&&<ul className="mt-2 list-disc pl-5">{missing.map(x=><li key={x}>{x}</li>)}</ul>}</div>}
 {notice&&<p role="status" className="mb-4 rounded-lg bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</p>}
 {(blocked||!props.servicesAvailable)&&<button className={secondary+' mb-4'} onClick={()=>{if(!dirty||window.confirm('Reload and discard unsaved local changes?'))window.location.reload();}}>Reload latest application</button>}
 <fieldset disabled={busy||!editable} className="space-y-6"><legend className="mb-5 font-serif text-2xl text-[#10243c]">{stages[stage]}</legend>
 {stage===0&&<>{text('book_title','Book title',250,false,true)}{text('subtitle','Subtitle',250)}{text('genre','Genre',150,false,true)}{text('book_language','Book language code (e.g. en, fr, de)',35,false,true)}{text('book_description','Book description',10000,true,true)}</>}
 {stage===1&&<>{select('manuscript_status','Manuscript status',manuscript)}<label className="block text-sm font-medium">Word count (optional)<input type="number" min={1} max={2000000} step={1} className={fieldClass} value={fields.word_count??''} onChange={e=>change('word_count',e.target.value===''?null:Number(e.target.value))}/></label>{select('publication_status','Publication status',publication)}</>}
 {stage===2&&<>{text('publishing_objectives','Publishing objectives',5000,true,true)}{choices('preferred_formats','Publishing formats',formats)}{choices('preferred_platforms','Distribution platforms',platforms)}</>}
 {stage===3&&<>{text('target_audience','Target audience',3000,true,true)}{text('marketing_objectives','Marketing objectives',5000,true)}{text('additional_information','Additional information',10000,true)}</>}
 {stage===4&&<>{select('budget_range','Indicative budget (USD)',budgets)}<label className="block text-sm font-medium">Target publication date (optional)<input type="date" className={fieldClass} value={fields.target_publication_date??''} onChange={e=>change('target_publication_date',e.target.value||null)}/></label><p className="text-sm text-slate-600">Select your requested services. Professional guidance required is exclusive of other selections.</p>{groups.map(([name,...codes])=><section key={name} className="space-y-3"><h3 className="font-semibold text-[#10243c]">{name}</h3>{codes.map(code=>{const service=services.find(x=>x.service_code===code);return <div key={code} className="rounded-lg border p-4"><label className="flex items-center gap-3 text-sm font-medium"><input type="checkbox" checked={!!service} onChange={()=>toggleService(code)}/>{readable(code)}</label>{service&&<div className="mt-4 space-y-3"><label className="block text-sm">Priority<select className={fieldClass} value={service.priority} onChange={e=>editService(code,{priority:e.target.value})}>{['low','normal','high','essential'].map(x=><option key={x} value={x}>{readable(x)}</option>)}</select></label><label className="block text-sm">Service notes (optional)<textarea rows={3} maxLength={5000} className={fieldClass} value={service.author_notes??''} onChange={e=>editService(code,{author_notes:e.target.value})}/></label></div>}</div>;})}</section>)}</>}
 {stage===5&&<><div className="space-y-2">{checks.map(x=><div key={x.label} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm"><span>{x.label}</span>{x.ok?<span className="text-emerald-700">Complete</span>:x.stage===5?<Link href="/dashboard/profile" onClick={e=>{if(dirty&&!window.confirm('Leave without saving local changes?'))e.preventDefault();}} className="underline">Manage profile</Link>:<button type="button" className="underline" onClick={()=>setStage(x.stage)}>Complete field</button>}</div>)}</div><h3 className="font-semibold">Application summary</h3><dl className="space-y-3">{Object.entries(fields).map(([key,value])=><div key={key} className="rounded-lg bg-slate-50 p-3"><dt className="text-xs font-semibold text-slate-600">{readable(key)}</dt><dd className="mt-1 whitespace-pre-wrap break-words text-sm">{Array.isArray(value)?value.map(readable).join(', ')||'Not specified':String(value??'Not specified')}</dd></div>)}</dl><h3 className="font-semibold">Requested services</h3>{services.map(s=><div key={s.service_code} className="rounded-lg border p-3 text-sm"><strong>{readable(s.service_code)}</strong> — {readable(s.priority)}<p className="whitespace-pre-wrap break-words">{s.author_notes}</p></div>)}<p className="rounded-lg bg-slate-50 p-4 text-sm">Submission sends your application for professional review. It does not initiate payment or create a publishing project.</p>{dirty&&<p className="text-sm text-amber-800">Save outstanding changes before confirming submission.</p>}{clarificationMode?<p className="text-sm text-slate-600">Save all changes, then reload the workspace to submit your clarification response.</p>:<><label className="flex items-start gap-3 text-sm"><input type="checkbox" disabled={dirty||checks.some(x=>!x.ok)} checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>I have reviewed my saved application and confirm that the information is accurate.</label><button type="button" className={primary} disabled={dirty||!confirmed||checks.some(x=>!x.ok)} onClick={()=>void run('submit')}>Submit Publishing Application</button></>}</>}
 </fieldset><div className="mt-8 flex flex-wrap items-center gap-3 border-t pt-5"><button type="button" className={secondary} disabled={busy||stage===0} onClick={()=>{setStage(s=>s-1);setConfirmed(false);}}>Previous</button><button type="button" className={secondary} disabled={busy||!editable||!dirty} onClick={()=>void run('save')}>{busy?'Please wait…':clarificationMode?'Save Changes':'Save Draft'}</button>{stage<5&&<button type="button" className={primary} disabled={busy||!editable} onClick={()=>void run('next')}>Save & Continue</button>}<span className="text-xs text-slate-500">{dirty?'Unsaved changes':'No unsaved changes'}</span></div></section>;
}
