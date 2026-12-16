import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/supabase';
import type { ReactNode } from 'react';

export const dynamic = 'force-dynamic';

const route = '/admin/crm';
const dayMs = 86_400_000;
const linkClass = 'text-sm font-semibold underline text-[#a67c36]';
const inputClass = 'block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 mt-2';
const tabs = ['overview', 'contacts', 'pipeline', 'follow-ups', 'proposals'] as const;
type Tab = typeof tabs[number];
type Data = Record<string, unknown>;
type Query = Record<string, string | string[] | undefined>;
type Filters = Record<string, string>;
type Metric = { label: string; value: string; note?: string };
const tabLabels: Record<Tab, string> = {
  overview: 'Overview', contacts: 'Contacts', pipeline: 'Sales pipeline', 'follow-ups': 'Follow-ups', proposals: 'Proposals',
};
const workspaceRoutes: Record<Exclude<Tab,'overview'>, string> = {
  contacts: '/admin/crm/contacts',
  pipeline: '/admin/crm/pipeline',
  'follow-ups': '/admin/crm/activity',
  proposals: '/admin/crm/proposals',
};
const workspaceLabels: Record<Exclude<Tab,'overview'>, string> = {
  contacts: 'Contact management',
  pipeline: 'Sales pipeline',
  'follow-ups': 'Communications & follow-ups',
  proposals: 'Proposal management',
};
const workspaceTabs = ['contacts','pipeline','follow-ups','proposals'] as const;
const workspaceLinkClass = 'inline-flex items-center rounded-md border border-[#a67c36] px-4 py-2 text-sm font-semibold text-[#926a2c] hover:bg-amber-50';

const stages = ['new','contacted','qualified','proposal_preparation','proposal_sent','negotiation','nurture','on_hold','won','lost'];
const preferences = ['not_assessed','contact_requested','do_not_contact'];
const proposalStatuses = ['draft','sent_recorded','revision_requested','accepted_recorded','declined_recorded','withdrawn','superseded'];
const reminderFilters = ['all','pending','due','upcoming','suppressed','completed','cancelled'];

function object(value: unknown): Data {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Data : {};
}
function rows(value: unknown): Data[] { return Array.isArray(value) ? value.map(object) : []; }
function textValue(value: unknown, fallback = 'Unavailable'): string {
  return typeof value === 'string' && value.trim() ? value : fallback;
}
function label(value: unknown, fallback = 'Unavailable'): string {
  return textValue(value, fallback).replaceAll('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}
function uuid(value: unknown): string | null {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) ? value.toLowerCase() : null;
}
function int(value: unknown): number | null {
  if ((typeof value !== 'number' && typeof value !== 'string') || (typeof value === 'string' && !/^\d+$/.test(value))) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}
function count(value: unknown): string {
  const n = int(value);
  return n === null ? 'Unavailable' : n.toLocaleString('en-US');
}
function usd(value: unknown, currency: unknown): string {
  if (currency !== 'USD') return 'Currency unavailable';
  if (value === null) return 'Not estimated';
  const digits = typeof value === 'string' && /^\d+$/.test(value) ? value : int(value) === null ? null : String(value);
  if (digits === null) return 'Unavailable';
  const d = digits.replace(/^0+(?=\d)/, '').padStart(3, '0');
  return '$' + d.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + d.slice(-2);
}
function percentage(value: unknown, denominator: unknown): string {
  if (int(denominator) === 0 && value === null) return 'Not applicable';
  if (typeof value !== 'number' && typeof value !== 'string') return 'Unavailable';
  if (typeof value === 'string' && !/^\d+(\.\d+)?$/.test(value)) return 'Unavailable';
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n.toLocaleString('en-US', {maximumFractionDigits:2}) + '%' : 'Unavailable';
}
function date(value: unknown, time = false): string {
  if (value === null) return 'Not set';
  if (typeof value !== 'string') return 'Unavailable';
  const d = new Date(value);
  return Number.isFinite(d.getTime()) ? (time ? d.toLocaleString('en-GB', {timeZone:'UTC', dateStyle:'medium', timeStyle:'short'}) + ' UTC'
    : d.toLocaleDateString('en-GB', {timeZone:'UTC', dateStyle:'medium'})) : 'Unavailable';
}
function dateOnly(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '2000-01-01') return null;
  const d = new Date(value + 'T00:00:00Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10) === value ? value : null;
}
function choice(value: unknown, values: readonly string[], fallback: string): string {
  return typeof value === 'string' && values.includes(value) ? value : fallback;
}
function pageNumber(value: unknown): number {
  const n = int(value);
  return n !== null && n >= 1 && n <= 100000 ? n : 1;
}
function href(tab: Tab, filters: Filters = {}): string {
  const query = new URLSearchParams({tab});
  for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value);
  return route + '?' + query.toString();
}
function workspaceHref(tab: Exclude<Tab,'overview'>, filters: Filters = {}): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
  const search = params.toString();
  return workspaceRoutes[tab] + (search ? '?' + search : '');
}
function RecordLink({tab, id, children}: {tab: Tab; id: unknown; children: ReactNode}) {
  const key = uuid(id);
  return key ? <Link prefetch={false} className={linkClass} href={href(tab,{record:key})}>{children}</Link> : <span>{children}</span>;
}
function Notice({children, error = false}: {children: ReactNode; error?: boolean}) {
  return <div role={error ? 'alert' : 'status'} className={`panel mt-5 ${error ? 'text-red-700' : 'text-slate-600'}`}>{children}</div>;
}
function Metrics({items}: {items: Metric[]}) {
  return <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mt-5">
    {items.map(m => <div key={m.label} className="panel min-w-0"><dt className="text-sm text-slate-600">{m.label}</dt>
      <dd className="mt-3 text-2xl font-semibold tabular-nums break-words">{m.value}</dd>
      {m.note && <p className="mt-2 text-sm text-slate-500">{m.note}</p>}
    </div>)}
  </dl>;
}
function Table({headers, data, empty}: {headers: string[]; data: {key: string; cells: ReactNode[]}[]; empty: string}) {
  if (!data.length) return <p className="mt-4 text-sm text-slate-600">{empty}</p>;
  return <div className="overflow-x-auto mt-4"><table className="w-full text-sm text-left">
    <thead className="border-b border-slate-200"><tr>{headers.map(h => <th key={h} scope="col" className="p-3 font-semibold whitespace-nowrap">{h}</th>)}</tr></thead>
    <tbody>{data.map(row => <tr className="border-b border-slate-100 last:border-0" key={row.key}>
      {row.cells.map((cell,i) => i === 0 ? <th scope="row" className="p-3 font-medium min-w-[160px] align-top" key={i}>{cell}</th> :
        <td className="p-3 align-top min-w-[100px]" key={i}>{cell}</td>)}
    </tr>)}</tbody></table></div>;
}
function Pager({tab, filters, page, total, size, pageKey='page'}: {tab: Tab; filters: Filters; page: number; total: number; size: number; pageKey?: string}) {
  const last = Math.min(100000,Math.max(1,Math.ceil(total/size)));
  const go = (n: number) => href(tab,{...filters,[pageKey]:String(n)});
  return <nav aria-label="Results pagination" className="flex flex-wrap items-center gap-4 text-sm mt-5">
    <span className="text-slate-600">{total.toLocaleString('en-US')} records · Page {page} of {last}</span>
    {page>1 && <Link className={linkClass} href={go(Math.min(page-1,last))}>Previous</Link>}
    {page<last && <Link className={linkClass} href={go(page+1)}>Next</Link>}
    {page>last && <Link className={linkClass} href={go(1)}>First page</Link>}
  </nav>;
}
function Select({name, title, options, value}: {name:string;title:string;options:string[];value:string}) {
  return <label className="text-sm font-medium">{title}<select name={name} className={inputClass} defaultValue={value}>
    {options.map(v => <option key={v} value={v}>{label(v)}</option>)}
  </select></label>;
}
function Status({value}: {value:unknown}) {
  const negative = ['do_not_contact','contact_archived','outreach_suppressed','assignee_unavailable','lost','declined_recorded','cancelled','due'].includes(textValue(value,''));
  const positive = ['won','accepted_recorded','completed'].includes(textValue(value,''));
  return <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${negative ? 'bg-amber-50 text-amber-900' : positive ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>{label(value)}</span>;
}
function Properties({items}: {items: {label:string;value:ReactNode}[]}) {
  return <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 mt-5">{items.map(item => <div key={item.label} className="min-w-0">
    <dt className="text-xs font-medium text-slate-500">{item.label}</dt><dd className="mt-1 text-sm break-words whitespace-pre-wrap">{item.value}</dd>
  </div>)}</dl>;
}
function Events({report}: {report:Data}) {
  const history = rows(report.events);
  return <section className="panel mt-6"><h3 className="font-serif text-xl">Audit history</h3>
    {!Array.isArray(report.events) ? <p role="alert" className="mt-3 text-red-700">History unavailable.</p> : <>
    <p className="text-sm text-slate-600 mt-2">Showing {history.length} of {count(report.event_count)} recorded events.</p>
    <Table headers={['Event','Recorded by','Time','Reason']} empty="No audit events returned." data={history.map((e,i)=>({
      key:uuid(e.id) ?? String(i), cells:[label(e.event_type),textValue(e.actor_name,'Unavailable'),date(e.created_at,true),textValue(object(e.details).reason,'—')]
    }))}/></>}
  </section>;
}

async function Overview({db,query}: {db: Awaited<ReturnType<typeof currentUser>>['db']; query:Query}) {
  const now = new Date(), today = now.toISOString().slice(0,10);
  const defaultStart = new Date(now.getTime()-29*dayMs).toISOString().slice(0,10);
  const start = query.start === undefined ? defaultStart : dateOnly(query.start);
  const end = query.end === undefined ? today : dateOnly(query.end);
  const valid = start !== null && end !== null && start <= end && end <= today && (Date.parse(end)-Date.parse(start))/dayMs<=365;
  const result = valid ? await db.rpc('get_crm_performance_overview',{p_start_date:start,p_end_date:end}) : null;
  const report = object(result?.data), period = object(report.period), snapshot = object(report.current_snapshot);
  const available = valid && result !== null && !result.error && report.start_date === start && report.end_date === end
    && report.currency === 'USD' && report.timezone === 'UTC' && Array.isArray(period.contact_sources) && Array.isArray(snapshot.stage_counts);
  const stageCounts = rows(snapshot.stage_counts);
  const peak = Math.max(0,...stageCounts.map(s=>int(s.opportunity_count)??0));
  return <>
    <section className="panel mt-8">
      <h2 className="font-serif text-2xl">Reporting period</h2>
      <p className="text-sm text-slate-600 mt-2">Select up to 366 inclusive UTC calendar days, ending today or earlier.</p>
      <form method="get" action={route} className="grid gap-4 sm:grid-cols-3 sm:items-end mt-4">
        <input type="hidden" name="tab" value="overview"/>
        <label className="text-sm font-medium">Start date<input type="date" name="start" min="2000-01-01" max={today} defaultValue={start??''} required className={inputClass}/></label>
        <label className="text-sm font-medium">End date<input type="date" name="end" min="2000-01-01" max={today} defaultValue={end??''} required className={inputClass}/></label>
        <button type="submit" className="btn">Apply dates</button>
      </form>
    </section>
    {!valid ? <Notice error>Enter a valid UTC reporting period of no more than 366 days, ending today or earlier.</Notice> :
      !available ? <Notice error>CRM reporting is unavailable. Refresh or try another date range. No figures have been estimated.</Notice> : <>
      <section className="mt-10">
        <h2 className="heading text-3xl">Current CRM position</h2>
        <p className="text-sm text-slate-600 mt-2">Snapshot as of {date(report.snapshot_at,true)}. Independent of the selected period.</p>
        <Metrics items={[
          {label:'Active contacts',value:count(snapshot.active_contacts),note:count(snapshot.archived_contacts)+' archived'},
          {label:'Linked authors',value:count(snapshot.linked_authors)},
          {label:'Open opportunities',value:count(snapshot.open_opportunities)},
          {label:'Open pipeline estimate',value:usd(snapshot.open_estimated_value_cents,report.currency),note:count(snapshot.open_estimated_count)+' estimated; '+count(snapshot.open_unestimated_count)+' without estimates. Not revenue.'},
          {label:'Due follow-ups',value:count(snapshot.due_follow_ups)},
          {label:'Upcoming follow-ups',value:count(snapshot.upcoming_follow_ups)},
          {label:'Suppressed follow-ups',value:count(snapshot.suppressed_follow_ups)},
          {label:'Active opted-out contacts',value:count(snapshot.active_suppressed_contacts)},
        ]}/>
        <div className="grid lg:grid-cols-2 gap-5 mt-6">
          <section className="panel"><h3 className="font-serif text-xl">Pipeline stages</h3>
            <div className="mt-4 space-y-3">{stageCounts.map((s,i)=>{
              const n = int(s.opportunity_count), stage = textValue(s.stage,'');
              return <div key={stage||String(i)}><div className="flex justify-between gap-3 text-sm">
                {stages.includes(stage) ? <Link className={linkClass} href={href('pipeline',{stage})}>{label(stage)}</Link> : <span>{label(stage)}</span>}
                <span className="tabular-nums">{count(s.opportunity_count)}</span></div>
                {n!==null && <div className="h-2 mt-1 rounded-full bg-slate-100 overflow-hidden" aria-hidden="true"><div className="h-full rounded-full bg-[#a67c36]" style={{width:peak>0?`${100*n/peak}%`:'0%'}}/></div>}
              </div>;
            })}</div>
          </section>
          <section className="panel"><h3 className="font-serif text-xl">Work requiring attention</h3>
            <div className="mt-4 space-y-5">
              <div><p className="font-semibold">{count(snapshot.due_follow_ups)} due reminders</p><Link className={linkClass} href={href('follow-ups',{filter:'due'})}>Review due follow-ups</Link></div>
              <div><p className="font-semibold">{count(snapshot.suppressed_follow_ups)} suppressed reminders</p><Link className={linkClass} href={href('follow-ups',{filter:'suppressed'})}>Review suppression reasons</Link></div>
              <div><p className="font-semibold">{count(snapshot.unresolved_latest_proposals_on_closed_opportunities)} unresolved latest proposals on closed opportunities</p><p className="text-sm text-slate-600 mt-1">Review the recorded proposal history; closed opportunities remain read-only.</p><Link className={linkClass} href={href('proposals')}>View proposals</Link></div>
              <div><p className="font-semibold">{count(snapshot.active_suppressed_contacts)} opted-out active contacts</p><Link className={linkClass} href={href('contacts',{preference:'do_not_contact'})}>Review contact directory</Link></div>
            </div>
          </section>
        </div>
      </section>
      <section className="mt-10"><h2 className="heading text-3xl">Acquisition and conversion</h2>
        <p className="text-sm text-slate-600 mt-2">{date(report.start_date)} to {date(report.end_date)} (UTC). Contact conversion counts contacts created in the selected period with a won opportunity during that period.</p>
        <Metrics items={[
          {label:'New contacts',value:count(period.contacts_created)},
          {label:'Converted contacts in cohort',value:count(period.cohort_converted_contacts)},
          {label:'Contact conversion rate',value:percentage(period.cohort_conversion_percentage,period.contacts_created)},
          {label:'New opportunities',value:count(period.opportunities_created)},
          {label:'Won opportunities',value:count(period.opportunities_won)},
          {label:'Lost opportunities',value:count(period.opportunities_lost)},
          {label:'Closed opportunity win rate',value:percentage(period.closed_opportunity_win_percentage,int(period.opportunities_won)!==null && int(period.opportunities_lost)!==null ? Number(period.opportunities_won)+Number(period.opportunities_lost):null),note:'Wins divided by wins plus losses.'},
        ]}/>
        <div className="panel mt-6"><h3 className="font-serif text-xl">Contact acquisition sources</h3>
          <Table headers={['Source','Contacts created','Converted contacts']} empty="No source records returned." data={rows(period.contact_sources).map((s,i)=>({key:textValue(s.source_type,String(i)),cells:[label(s.source_type),count(s.contacts_created),count(s.converted_contacts)]}))}/>
        </div>
      </section>
      <section className="mt-10"><h2 className="heading text-3xl">Engagement and proposal activity</h2>
        <p className="text-sm text-slate-600 mt-2">Recorded activity for the selected UTC period. Proposal acceptance is not a signed commercial agreement, an invoice or verified payment.</p>
        <Metrics items={[
          {label:'Communication records logged',value:count(period.communications_logged)},
          {label:'Inbound communications occurred',value:count(period.inbound_communications_occurred)},
          {label:'Outbound communications occurred',value:count(period.outbound_communications_occurred)},
          {label:'Internal notes occurred',value:count(period.internal_notes_occurred)},
          {label:'Proposal versions created',value:count(period.proposal_versions_created)},
          {label:'Dispatches recorded',value:count(period.proposal_dispatches_recorded)},
          {label:'Acceptances recorded',value:count(period.proposal_acceptances_recorded)},
          {label:'Declines recorded',value:count(period.proposal_declines_recorded)},
          {label:'Revisions requested',value:count(period.proposal_revisions_requested)},
          {label:'Follow-ups completed',value:count(period.follow_ups_completed)},
          {label:'Follow-ups cancelled',value:count(period.follow_ups_cancelled)},
        ]}/>
      </section>
    </>}
  </>;
}

type Db = Awaited<ReturnType<typeof currentUser>>['db'];
async function Directory({db,tab,query,userId}: {db:Db;tab:Exclude<Tab,'overview'>;query:Query;userId:string}) {
  const page=pageNumber(query.page), search=textValue(query.q,'').trim().slice(0,150);
  const archive=choice(query.archive,['active','archived','all'],'active');
  const preference=choice(query.preference,['all',...preferences],'all');
  const stage=choice(query.stage,['all','open',...stages],'all');
  const reminder=choice(query.filter,reminderFilters,'pending');
  const status=choice(query.status,['all',...proposalStatuses],'all');
  const latest=choice(query.versions,['latest','all'],'latest');
  const assigned=choice(query.assigned,['all','mine'],'all');
  const contact=uuid(query.contact), opportunity=uuid(query.opportunity);
  if ((tab!=='contacts'&&query.contact!==undefined&&!contact)||(tab==='proposals'&&query.opportunity!==undefined&&!opportunity)) {
    return <Notice error>Invalid record filter. Reset the filters using the CRM navigation above.</Notice>;
  }
  const filters:Filters = tab==='contacts'?{q:search,archive,preference}:tab==='pipeline'?{q:search,stage,assigned,contact:contact??''}:
    tab==='follow-ups'?{filter:reminder,assigned,contact:contact??''}:{status,versions:latest,contact:contact??'',opportunity:opportunity??''};
  const result = tab==='contacts'?await db.rpc('get_crm_contact_directory',{p_search:search||null,p_page:page,p_archive_filter:archive,p_outreach_preference:preference==='all'?null:preference}):
    tab==='pipeline'?await db.rpc('get_crm_opportunity_directory',{p_search:search||null,p_page:page,p_stage:stage,p_assigned_to:assigned==='mine'?userId:null,p_contact_id:contact}):
    tab==='follow-ups'?await db.rpc('get_crm_follow_up_directory',{p_page:page,p_filter:reminder,p_assigned_to:assigned==='mine'?userId:null,p_contact_id:contact}):
    await db.rpc('get_crm_proposal_directory',{p_page:page,p_status:status,p_opportunity_id:opportunity,p_contact_id:contact,p_latest_only:latest==='latest'});
  const report=object(result.data);
  const arrayKey=tab==='contacts'?'contacts':tab==='pipeline'?'opportunities':tab==='follow-ups'?'follow_ups':'proposals';
  const total=int(report['total_'+arrayKey]), size=int(report.page_size);
  const available=!result.error && report.page===page && total!==null && size!==null && size>0 && Array.isArray(report[arrayKey])
    && (tab!=='pipeline'||report.currency==='USD') && (tab!=='proposals'||report.latest_only===(latest==='latest'));
  const list=rows(report[arrayKey]);
  let headers:string[]=[];
  let data:{key:string;cells:ReactNode[]}[]=[];
  const key=(row:Data,i:number)=>uuid(row.id)??String(i);
  if(tab==='contacts'){
    headers=['Contact','Source','Outreach preference','Assigned to','Open opportunities','Updated'];
    data=list.map((r,i)=>({key:key(r,i),cells:[
      <div><RecordLink tab="contacts" id={r.id}>{textValue(r.display_name,'Unnamed contact')}</RecordLink><p className="text-xs text-slate-500 mt-1 break-all">{textValue(r.email,'No email recorded')}</p>{r.archived_at!==null && <p className="text-xs text-amber-800 mt-1">Archived</p>}{uuid(r.author_id)&&<p className="text-xs text-slate-500 mt-1">Linked author</p>}</div>,
      label(r.source_type),<Status value={r.outreach_preference}/>,textValue(r.assignee_name,'Unassigned'),count(r.open_opportunity_count),date(r.updated_at,true)
    ]}));
  }else if(tab==='pipeline'){
    headers=['Opportunity','Contact','Stage','Estimate (USD)','Assigned to','Expected closure'];
    data=list.map((r,i)=>({key:key(r,i),cells:[
      <div><RecordLink tab="pipeline" id={r.id}>{textValue(r.title,'Untitled opportunity')}</RecordLink><p className="text-xs text-slate-500 mt-1">{label(r.opportunity_type)}</p></div>,
      <RecordLink tab="contacts" id={r.contact_id}>{textValue(r.contact_name,'Unknown contact')}</RecordLink>,<Status value={r.stage}/>,usd(r.estimated_value_cents,r.currency),textValue(r.assignee_name,'Unassigned'),
      <div>{date(r.expected_close_date)}{r.expected_close_overdue===true&&<p className="text-amber-800 text-xs mt-1">Overdue</p>}</div>
    ]}));
  }else if(tab==='follow-ups'){
    headers=['Follow-up','Contact','Kind','Reminder state','Due (UTC)','Assigned to'];
    data=list.map((r,i)=>({key:key(r,i),cells:[
      <RecordLink tab="follow-ups" id={r.id}>{textValue(r.title,'Untitled follow-up')}</RecordLink>,
      <RecordLink tab="contacts" id={r.contact_id}>{textValue(r.contact_name,'Unknown contact')}</RecordLink>,label(r.task_kind),<Status value={r.reminder_state}/>,date(r.due_at,true),textValue(r.assignee_name,'Unavailable')
    ]}));
  }else{
    headers=['Proposal','Contact','Opportunity','Status','Proposed value (USD)','Valid until'];
    data=list.map((r,i)=>({key:key(r,i),cells:[
      <div><RecordLink tab="proposals" id={r.id}>{textValue(r.title,'Untitled proposal')}</RecordLink><p className="text-xs text-slate-500 mt-1">Version {count(r.version_number)}{r.is_latest===true?' · Latest':''}</p></div>,
      <RecordLink tab="contacts" id={r.contact_id}>{textValue(r.contact_name,'Unknown contact')}</RecordLink>,
      <RecordLink tab="pipeline" id={r.opportunity_id}>{textValue(r.opportunity_title,'Unknown opportunity')}</RecordLink>,
      <Status value={r.status}/>,usd(r.proposed_value_cents,r.currency),date(r.valid_until)
    ]}));
  }
  return <section className="mt-8">
    <h2 className="heading text-3xl">{tabLabels[tab]}</h2>
    <div className="mt-4 flex flex-wrap gap-3">
      <Link prefetch={false} className={workspaceLinkClass} href={workspaceHref(tab, tab==='follow-ups' && contact ? {contact} : filters)}>
        Open {workspaceLabels[tab].toLowerCase()}
      </Link>
      {tab==='contacts' && <Link prefetch={false} className={workspaceLinkClass} href={workspaceHref('contacts',{mode:'new'})}>New contact</Link>}
      {tab==='pipeline' && <Link prefetch={false} className={workspaceLinkClass} href={workspaceHref('pipeline',{mode:'new',contact:contact??''})}>New opportunity</Link>}
      {tab==='proposals' && opportunity && <Link prefetch={false} className={workspaceLinkClass} href={workspaceHref('proposals',{mode:'new',opportunity})}>New proposal draft</Link>}
    </div>
    {tab==='pipeline'&&<p className="text-sm text-slate-600 mt-2">Pipeline estimates represent potential service value, not contracted revenue or money collected.</p>}
    {tab==='follow-ups'&&<p className="text-sm text-slate-600 mt-2">Reminders are classified by the database. Suppressed reminders must not be treated as permission to contact anyone.</p>}
    {tab==='proposals'&&<p className="text-sm text-slate-600 mt-2">Proposal status is a record of communication and does not send a proposal or create a contract.</p>}
    <div className="panel mt-5"><form method="get" action={route} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
      <input type="hidden" name="tab" value={tab}/>
      {contact&&tab!=='contacts'&&<input type="hidden" name="contact" value={contact}/>}
      {opportunity&&tab==='proposals'&&<input type="hidden" name="opportunity" value={opportunity}/>}
      {(tab==='contacts'||tab==='pipeline')&&<label className="text-sm font-medium">Search<input name="q" maxLength={150} defaultValue={search} placeholder={tab==='contacts'?'Name, email or author number':'Title, contact or email'} className={inputClass}/></label>}
      {tab==='contacts'&&<><Select name="archive" title="Contact state" options={['active','archived','all']} value={archive}/><Select name="preference" title="Outreach preference" options={['all',...preferences]} value={preference}/></>}
      {tab==='pipeline'&&<Select name="stage" title="Stage" options={['all','open',...stages]} value={stage}/>}
      {tab==='follow-ups'&&<Select name="filter" title="Reminder state" options={reminderFilters} value={reminder}/>}
      {(tab==='pipeline'||tab==='follow-ups')&&<Select name="assigned" title="Assignee" options={['all','mine']} value={assigned}/>}
      {tab==='proposals'&&<><Select name="status" title="Proposal status" options={['all',...proposalStatuses]} value={status}/><Select name="versions" title="Versions" options={['latest','all']} value={latest}/></>}
      <button className="btn" type="submit">Apply filters</button>
    </form>
    <div className="mt-4 flex flex-wrap gap-4">
      <Link className={linkClass} href={href(tab)}>Reset filters</Link>
      {tab!=='contacts'&&contact&&<RecordLink tab="contacts" id={contact}>View selected contact</RecordLink>}
      {tab==='proposals'&&opportunity&&<RecordLink tab="pipeline" id={opportunity}>View selected opportunity</RecordLink>}
    </div></div>
    {!available?<Notice error>The directory is unavailable. Refresh before relying on its records.</Notice>:<>
      {tab==='pipeline'&&<Metrics items={[
        {label:'Open opportunities',value:count(report.open_opportunities)},
        {label:'Open pipeline estimate',value:usd(report.open_estimated_value_cents,report.currency),note:count(report.open_estimate_count)+' estimated'},
        {label:'Unestimated open opportunities',value:count(report.open_unestimated_count)},
        {label:'Overdue expected closures',value:count(report.overdue_expected_close_count)},
      ]}/>}
      {tab==='follow-ups'&&<Metrics items={[
        {label:'Due reminders',value:count(report.due_count)},
        {label:'Upcoming',value:count(report.upcoming_count),note:count(report.due_next_7_days_count)+' within seven days'},
        {label:'Suppressed',value:count(report.suppressed_count)},
        {label:'Completed',value:count(report.completed_count)},
      ]}/>}
      {(tab==='pipeline'||tab==='follow-ups')&&<p className="text-xs text-slate-500 mt-3">Summary figures apply to the search, contact and assignee filters, independent of the selected stage or reminder-state filter.</p>}
      <div className="panel mt-6">
        <Table headers={headers} data={data} empty={total===0?'No matching records yet.':'No records on this page. Use the pagination below.'}/>
        <Pager tab={tab} filters={filters} page={page} total={total!} size={size!}/>
      </div>
    </>}
  </section>;
}

async function Detail({db,tab,record,query}: {db:Db;tab:Exclude<Tab,'overview'>;record:string;query:Query}) {
  const result=tab==='contacts'?await db.rpc('get_crm_contact_detail',{p_contact_id:record}):
    tab==='pipeline'?await db.rpc('get_crm_opportunity_detail',{p_opportunity_id:record}):
    tab==='follow-ups'?await db.rpc('get_crm_follow_up_detail',{p_follow_up_id:record}):
    await db.rpc('get_crm_proposal_detail',{p_proposal_id:record});
  const report=object(result.data);
  const r=object(report[tab==='contacts'?'contact':tab==='pipeline'?'opportunity':tab==='follow-ups'?'follow_up':'proposal']);
  const props:{label:string;value:ReactNode}[]=[];
  const add=(label:string,value:ReactNode)=>props.push({label,value});
  if(result.error||uuid(r.id)!==record) return <><Link className={linkClass} href={href(tab)}>Back to directory</Link><Notice error>This CRM record is unavailable.</Notice></>;
  if(tab==='contacts'){
    add('Email',textValue(r.email,'Not recorded')); add('Website',textValue(r.website_url,'Not recorded'));
    add('Country',textValue(r.country_code,'Not recorded')); add('Preferred language',textValue(r.preferred_language,'Not recorded'));
    add('Acquisition source',label(r.source_type)); add('Source reference',textValue(r.source_reference,'Not recorded'));
    add('Outreach preference',<Status value={r.outreach_preference}/>); add('Assigned to',textValue(r.assignee_name,'Unassigned'));
    add('Linked author',uuid(r.author_id)?textValue(r.linked_author_name,'Linked author unavailable'):'Not linked');
    add('Author number',r.author_number===null?'Not applicable':typeof r.author_number==='number'?String(r.author_number):textValue(r.author_number));
    add('Contact state',r.archived_at===null?'Active':r.archived_at?'Archived':'Unavailable');
    if(r.author_link_current===false) add('Author linkage','Review required');
  }else{
    add('Contact',<RecordLink tab="contacts" id={r.contact_id}>{textValue(r.contact_name,'Unknown contact')}</RecordLink>);
    add('Outreach preference',<Status value={r.outreach_preference}/>);
    add('Contact state',r.contact_archived_at===null?'Active':r.contact_archived_at?'Archived':'Unavailable');
    if(tab==='pipeline'){
      add('Opportunity type',label(r.opportunity_type)); add('Stage',<Status value={r.stage}/>);
      add('Service interest',textValue(r.service_interest,'Not recorded')); add('Qualification notes',textValue(r.qualification_notes,'Not recorded'));
      add('Estimated value',usd(r.estimated_value_cents,r.currency)); add('Assigned to',textValue(r.assignee_name,'Unassigned'));
      add('Expected close date',date(r.expected_close_date)); add('Linked project',uuid(r.project_id)?textValue(r.project_title,'Linked project'):'Not linked');
      add('Linked onboarding',uuid(r.onboarding_application_id)?'Linked':'Not linked');
      add('Closing notes',textValue(r.closing_notes,'Not recorded'));
    }else if(tab==='follow-ups'){
      add('Opportunity',uuid(r.opportunity_id)?<RecordLink tab="pipeline" id={r.opportunity_id}>{textValue(r.opportunity_title,'Opportunity')}</RecordLink>:'Not linked');
      add('Kind',label(r.task_kind)); add('Reminder state',<Status value={r.reminder_state}/>);
      add('Status',<Status value={r.status}/>); add('Due date',date(r.due_at,true)); add('Assigned to',textValue(r.assignee_name));
      add('Notes',textValue(r.notes,'Not recorded')); add('Resolution notes',textValue(r.resolution_notes,'Not recorded')); add('Resolved at',date(r.resolved_at,true));
    }else{
      add('Opportunity',<RecordLink tab="pipeline" id={r.opportunity_id}>{textValue(r.opportunity_title,'Opportunity')}</RecordLink>);
      add('Opportunity stage',<Status value={r.opportunity_stage}/>); add('Proposal version',count(r.version_number)+(r.is_latest===true?' · Latest':''));
      add('Status',<Status value={r.status}/>); add('Scope',textValue(r.scope_summary,'Not recorded'));
      add('Proposed value',usd(r.proposed_value_cents,r.currency)); add('Valid until',date(r.valid_until));
      add('Document reference',textValue(r.document_reference,'Not recorded')); add('Dispatch recorded at',date(r.sent_recorded_at,true));
      add('Response recorded at',date(r.response_recorded_at,true)); add('Status reason',textValue(r.status_reason,'Not recorded'));
    }
  }
  add('Record version',count(r.record_version));add('Updated',date(r.updated_at,true));
  const cid=uuid(tab==='contacts'?r.id:r.contact_id);
  const communicationPage=pageNumber(query.communication_page),followUpPage=pageNumber(query.follow_up_page);
  const activityResult=tab==='contacts'?await db.rpc('get_crm_contact_activity',{p_contact_id:record,p_communication_page:communicationPage,p_follow_up_page:followUpPage}):null;
  const activity=object(activityResult?.data);
  const communicationCount=int(activity.communication_count),followUpCount=int(activity.follow_up_count),size=int(activity.page_size);
  const activityValid=activityResult!==null&&!activityResult.error&&uuid(activity.contact_id)===record&&Array.isArray(activity.communications)&&Array.isArray(activity.follow_ups)&&communicationCount!==null&&followUpCount!==null&&size!==null&&size>0&&activity.communication_page===communicationPage&&activity.follow_up_page===followUpPage;
  return <section className="mt-8">
    <Link className={linkClass} href={href(tab)}>Back to {tabLabels[tab].toLowerCase()}</Link>
    <div className="panel mt-5"><h2 className="heading text-3xl break-words">{textValue(tab==='contacts'?r.display_name:r.title,'Record')}</h2>
      <Properties items={props}/>
      <div className="flex flex-wrap gap-3 mt-5">
        <Link prefetch={false} className={workspaceLinkClass} href={workspaceHref(tab,{id:record})}>Open {workspaceLabels[tab].toLowerCase()}</Link>
        {tab==='contacts' && cid && <>
          <Link prefetch={false} className={workspaceLinkClass} href={workspaceHref('follow-ups',{contact:cid})}>Manage contact activity</Link>
          {r.archived_at===null && <Link prefetch={false} className={workspaceLinkClass} href={workspaceHref('pipeline',{mode:'new',contact:cid})}>New opportunity</Link>}
        </>}
        {tab==='pipeline' && <>
          <Link prefetch={false} className={workspaceLinkClass} href={workspaceHref('proposals',{opportunity:record,versions:'all'})}>Manage proposal versions</Link>
          {r.contact_archived_at===null && typeof r.stage==='string' && stages.includes(r.stage) && r.stage!=='won' && r.stage!=='lost' &&
            <Link prefetch={false} className={workspaceLinkClass} href={workspaceHref('proposals',{mode:'new',opportunity:record})}>New proposal draft</Link>}
        </>}
      </div>
      <div className="flex flex-wrap gap-4 mt-5">
        {tab==='contacts'&&cid&&<><Link href={href('pipeline',{contact:cid})} className={linkClass}>Contact opportunities</Link><Link href={href('proposals',{contact:cid})} className={linkClass}>Contact proposals</Link><Link href={href('follow-ups',{contact:cid,filter:'all'})} className={linkClass}>Contact follow-ups</Link></>}
        {tab==='pipeline'&&<Link href={href('proposals',{opportunity:record,versions:'all'})} className={linkClass}>Proposal versions</Link>}
        {tab==='proposals'&&uuid(r.previous_proposal_id)&&<RecordLink tab="proposals" id={r.previous_proposal_id}>Previous proposal version</RecordLink>}
      </div>
    </div>
    {tab==='contacts'&&(activityValid?<><section className="panel mt-6"><h3 className="font-serif text-xl">Communication history</h3>
      <Table headers={['Subject and summary','Channel','Direction','Occurred','Recorded by']} empty="No communications on this page." data={rows(activity.communications).map((c,i)=>({key:uuid(c.id)??String(i),cells:[
        <div className="min-w-[230px]"><p className="font-medium">{textValue(c.subject)}</p><p className="text-slate-600 whitespace-pre-wrap break-words mt-1 font-normal">{textValue(c.summary)}</p></div>,
        label(c.channel),label(c.direction),date(c.occurred_at,true),textValue(c.recorder_name)
      ]}))}/>
      <Pager tab="contacts" filters={{record,follow_up_page:String(followUpPage)}} page={communicationPage} total={communicationCount!} size={size!} pageKey="communication_page"/>
    </section><section className="panel mt-6"><h3 className="font-serif text-xl">Follow-up history</h3>
      <Table headers={['Follow-up','Kind','Reminder state','Due','Assigned to']} empty="No follow-ups on this page." data={rows(activity.follow_ups).map((f,i)=>({key:uuid(f.id)??String(i),cells:[
        <RecordLink tab="follow-ups" id={f.id}>{textValue(f.title)}</RecordLink>,label(f.task_kind),<Status value={f.reminder_state}/>,date(f.due_at,true),textValue(f.assignee_name)
      ]}))}/>
      <Pager tab="contacts" filters={{record,communication_page:String(communicationPage)}} page={followUpPage} total={followUpCount!} size={size!} pageKey="follow_up_page"/>
    </section></>:<Notice error>Contact activity is temporarily unavailable.</Notice>)}
    <Events report={report}/>
  </section>;
}

export default async function CrmManagementPage({searchParams}: {searchParams:Promise<Query>}) {
  const {db,user}=await currentUser();
  if(!user) redirect('/login');
  const {data:profile,error}=await db.from('profiles').select('role').eq('id',user.id).single();
  if(error||!profile||!['admin','manager'].includes(profile.role)) redirect('/dashboard');
  const query=await searchParams;
  const tab=choice(query.tab,tabs,'overview') as Tab;
  const record=uuid(query.record);
  return <main className="max-w-7xl mx-auto px-5 py-16">
    <p className="eyebrow">LEGAVORA OPERATIONS</p>
    <h1 className="heading text-4xl mt-3">Customer Relationship Management</h1>
    <p className="text-slate-600 mt-3">Track author relationships, service opportunities, proposals, follow-ups and acquisition performance.</p>
    <div className="mt-4 flex flex-wrap gap-4"><Link className={linkClass} href="/admin">Back to Administration</Link><Link className={linkClass} href="/admin/finance">Financial Management</Link></div>
    <section className="panel mt-7" aria-labelledby="crm-management-workspaces">
      <h2 id="crm-management-workspaces" className="font-serif text-xl">Management workspaces</h2>
      <nav className="mt-4 flex flex-wrap gap-3" aria-label="CRM management workspaces">
        {workspaceTabs.map(t=><Link prefetch={false} key={t} href={workspaceHref(t)} className={workspaceLinkClass}>{workspaceLabels[t]}</Link>)}
      </nav>
    </section>
    <h2 className="mt-7 text-sm font-semibold text-slate-700">CRM reporting views</h2>
    <nav className="flex flex-wrap gap-2 mt-2 border-b border-slate-200 pb-3" aria-label="CRM reporting views">
      {tabs.map(t=><Link prefetch={false} key={t} href={href(t)} aria-current={t===tab?'page':undefined}
        className={`rounded-md px-4 py-2 text-sm font-semibold ${t===tab?'bg-[#a67c36] text-white':'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>{tabLabels[t]}</Link>)}
    </nav>
    {tab==='overview'?<Overview db={db} query={query}/>:query.record!==undefined&&!record?<Notice error>Invalid CRM record identifier. Return to the directory using the navigation above.</Notice>:
      record?<Detail db={db} tab={tab} record={record} query={query}/>:<Directory db={db} tab={tab} query={query} userId={user.id}/>}
  </main>;
}



