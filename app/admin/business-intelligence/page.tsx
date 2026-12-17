// LEGAVORA | 5.7.4A | app/admin/business-intelligence/page.tsx
// Management-only server-rendered, read-only intelligence workspace.
// Uses the existing authenticated Supabase session and verified aggregate RPCs.
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/supabase';
import type { ReactNode } from 'react';

export const dynamic = 'force-dynamic';

type Data = Record<string, unknown>;
type Query = Record<string, string | string[] | undefined>;
type View = 'commercial' | 'operations';
type Kind = 'count' | 'money' | 'estimate' | 'rate' | 'hours';
type Metric = readonly [key: string, label: string, kind?: Kind, note?: string];
type Group = { key: string; title: string; metrics: readonly Metric[]; note?: string; href?: string; link?: string };

const route = '/admin/business-intelligence';
const dayMs = 86_400_000;
const inputClass = 'block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900';
const linkClass = 'text-sm font-semibold underline text-[#926a2c]';
const tabClass = 'inline-flex items-center rounded-md px-4 py-2 text-sm font-semibold';

function isObject(value: unknown): value is Data {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function object(value: unknown): Data { return isObject(value) ? value : {}; }
function rows(value: unknown): Data[] {
  return Array.isArray(value) ? value.filter(isObject) : [];
}
function hasKeys(value: unknown, keys: readonly string[]): value is Data {
  return isObject(value) && keys.every(key => Object.prototype.hasOwnProperty.call(value, key));
}
function integer(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !/^\d+$/.test(value)) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}
function digitString(value: unknown): string | null {
  if (typeof value === 'string' && /^\d+$/.test(value)) return value.replace(/^0+(?=\d)/, '');
  const n = integer(value);
  return n === null ? null : String(n);
}
function count(value: unknown): string {
  const digits = digitString(value);
  return digits === null ? 'Unavailable' : digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}
function usd(value: unknown): string {
  const raw = digitString(value);
  if (raw === null) return 'Unavailable';
  const digits = raw.padStart(3,'0');
  return '$' + digits.slice(0,-2).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + digits.slice(-2);
}
function number(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !/^\d+(\.\d+)?$/.test(value)) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
function format(value: unknown, kind: Kind = 'count'): string {
  if (kind === 'money') return usd(value);
  if (kind === 'estimate') return value === null ? 'Not estimated' : usd(value);
  if (kind === 'rate' || kind === 'hours') {
    if (value === null) return kind === 'rate' ? 'Not applicable' : 'Not measured';
    const n = number(value);
    if (n === null || (kind === 'rate' && n > 100)) return 'Unavailable';
    return n.toLocaleString('en-US',{maximumFractionDigits:2}) + (kind === 'rate' ? '%' : ' h');
  }
  return count(value);
}
function dateOnly(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '2000-01-01') return null;
  const date = new Date(value+'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === value ? value : null;
}
function timestamp(value: unknown): number | null {
  if (typeof value !== 'string' || !value) return null;
  const n = Date.parse(value);
  return Number.isFinite(n) ? n : null;
}
function showDate(value: unknown, time = false): string {
  const n = timestamp(value);
  if (n === null) return 'Unavailable';
  const date = new Date(n);
  return time ? date.toLocaleString('en-GB',{timeZone:'UTC',dateStyle:'medium',timeStyle:'short'})+' UTC'
    : date.toLocaleDateString('en-GB',{timeZone:'UTC',dateStyle:'medium'});
}
function monthKey(value: unknown): string | null {
  const n = timestamp(value);
  return n === null ? null : new Date(n).toISOString().slice(0,7);
}
function monthLabel(value: unknown): string {
  const month = typeof value === 'string' && /^\d{4}-\d{2}$/.test(value) ? value : monthKey(value);
  if (month === null || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return 'Unavailable';
  return new Date(month+'-01T00:00:00Z').toLocaleDateString('en-GB',{timeZone:'UTC',month:'short',year:'numeric'});
}
function expectedMonths(start: string, end: string): string[] {
  const result: string[] = [];
  const date = new Date(start.slice(0,7)+'-01T00:00:00Z');
  while (date.toISOString().slice(0,7) <= end.slice(0,7) && result.length < 14) {
    result.push(date.toISOString().slice(0,7));
    date.setUTCMonth(date.getUTCMonth()+1);
  }
  return result;
}
function viewHref(view: View, start: string, end: string): string {
  return route+'?'+new URLSearchParams({view,start,end}).toString();
}

const commercialPeriod: Group[] = [
  {key:'financial_period',title:'Collections and invoicing',href:'/admin/finance',link:'Financial management',note:'Verified collections are payment evidence, not accounting revenue or profit. Invoiced value is not collected cash.',metrics:[
    ['verified_collections_cents','Verified collections','money'],['issued_invoice_cents','Invoice value issued','money'],
    ['verified_paid_count','Verified paid invoices'],['issued_invoice_count','Invoices issued'],
    ['recorded_paid_count','Recorded paid invoices'],['recorded_paid_cents','Recorded paid value','money'],
    ['manual_collections_cents','Manual verified collections','money'],['online_collections_cents','Online verified collections','money'],
    ['project_collections_cents','Project collections','money'],['standalone_collections_cents','Standalone collections','money'],
    ['paid_evidence_review_cents','Paid value requiring evidence review','money']
  ]},
  {key:'crm_period',title:'Acquisition and sales conversion',href:'/admin/crm',link:'CRM reporting',note:'Contact conversion is a creation-cohort measure. Opportunity win rate uses won and lost opportunities. Proposal acceptance is a recorded event, not a signed agreement or payment.',metrics:[
    ['contacts_created','New contacts'],['cohort_converted_contacts','Converted contacts in cohort'],
    ['cohort_conversion_percentage','Contact conversion rate','rate'],['opportunities_created','New opportunities'],
    ['opportunities_won','Won opportunities'],['opportunities_lost','Lost opportunities'],
    ['closed_opportunity_win_percentage','Closed opportunity win rate','rate'],['communications_logged','Communications logged'],
    ['inbound_communications_occurred','Inbound communications occurred'],['outbound_communications_occurred','Outbound communications occurred'],
    ['internal_notes_occurred','Internal notes occurred'],['proposal_versions_created','Proposal versions created'],
    ['proposal_dispatches_recorded','Proposal dispatches recorded'],['proposal_acceptances_recorded','Proposal acceptances recorded'],
    ['proposal_declines_recorded','Proposal declines recorded'],['proposal_revisions_requested','Proposal revisions requested'],
    ['follow_ups_completed','Follow-ups completed'],['follow_ups_cancelled','Follow-ups cancelled']
  ]},
  {key:'onboarding_period',title:'Author onboarding',href:'/admin/onboarding',link:'Onboarding management',note:'These are retained application milestones. Onboarding conversion is separate from CRM wins and verified collections.',metrics:[
    ['registered_author_accounts_created','New registered author accounts'],['applications_created','Applications created'],
    ['applications_submitted','Applications submitted'],['assessments_completed','Assessments completed'],
    ['acceptances_recorded','Acceptances recorded'],['applications_converted','Applications converted'],
    ['submission_cohort_converted','Converted submission cohort'],['submission_cohort_conversion_percentage','Submission cohort conversion rate','rate']
  ]}
];
const commercialSnapshot: Group[] = [
  {key:'financial_snapshot',title:'Invoice position',href:'/admin/finance',link:'Review invoices and balances',metrics:[
    ['pending_invoice_cents','Pending invoice value','money'],['overdue_pending_cents','Overdue pending value','money'],
    ['pending_invoice_count','Pending invoices'],['overdue_pending_count','Overdue pending invoices'],
    ['invoice_count','All invoices'],['pending_no_due_date_count','Pending without due date'],
    ['recorded_paid_count','Recorded paid invoices'],['recorded_paid_cents','Recorded paid value','money'],
    ['verified_paid_count','Verified paid invoices'],['verified_paid_cents','Verified paid value','money'],
    ['paid_evidence_review_count','Paid invoices needing evidence review'],['paid_evidence_review_cents','Value needing evidence review','money'],
    ['paid_missing_date_count','Paid invoices missing paid date'],['void_invoice_count','Void invoices'],['void_invoice_cents','Void invoice value','money'],
    ['refunded_invoice_count','Refunded invoices'],['refunded_invoice_cents','Refunded invoice value','money']
  ]},
  {key:'payment_plan_snapshot',title:'Project payment plans',href:'/admin/finance',link:'Project financial management',note:'Known remaining agreement value excludes unavailable balances. Unissued milestones and pending invoices are separate from verified payments.',metrics:[
    ['known_remaining_agreed_cents','Known remaining agreed value','money'],['linked_verified_paid_cents','Linked verified payments','money'],
    ['recorded_plan_investment_cents','Recorded plan investment','money'],['calculable_plan_investment_cents','Calculable plan investment','money'],
    ['project_count','Projects'],['payment_plan_count','Payment plans'],['projects_without_payment_plan','Projects without a plan'],
    ['plans_with_unavailable_balance','Plans with unavailable balance'],['linked_pending_invoice_cents','Linked pending invoices','money'],
    ['unissued_milestone_cents','Unissued milestone value','money'],['overdue_linked_pending_invoice_cents','Overdue linked pending value','money'],
    ['overdue_unissued_milestone_cents','Overdue unissued milestones','money'],['projects_requiring_financial_review','Projects requiring financial review']
  ]},
  {key:'reconciliation_alerts',title:'Financial reconciliation alerts',href:'/admin/finance',link:'Review reconciliation',note:'Indicators can overlap. Unallocated invoices require reconciliation, not automatic credit toward project balances.',metrics:[
    ['invoices_requiring_review','Invoices requiring review'],['attribution_mismatch_count','Attribution mismatches'],
    ['allocation_mismatch_count','Allocation mismatches'],['unallocated_active_project_invoice_count','Unallocated active project invoices'],
    ['unallocated_pending_cents','Unallocated pending value','money'],['unallocated_verified_paid_cents','Unallocated verified paid value','money'],
    ['projects_with_unallocated_active_invoices','Affected projects'],['plans_with_agreement_review','Plans needing agreement review'],['plans_with_schedule_review','Plans needing schedule review']
  ]},
  {key:'crm_snapshot',title:'Pipeline and follow-up position',href:'/admin/crm',link:'CRM workspace',note:'Open estimates are not confirmed investment, revenue or cash.',metrics:[
    ['open_opportunities','Open opportunities'],['open_estimated_value_cents','Open pipeline estimate','estimate'],
    ['active_contacts','Active contacts'],['due_follow_ups','Due follow-ups'],
    ['archived_contacts','Archived contacts'],['linked_authors','Linked authors'],['active_suppressed_contacts','Active opted-out contacts'],
    ['open_estimated_count','Open opportunities with estimates'],['open_unestimated_count','Open opportunities without estimates'],
    ['upcoming_follow_ups','Upcoming follow-ups'],['suppressed_follow_ups','Suppressed follow-ups'],
    ['unresolved_latest_proposals_on_closed_opportunities','Unresolved proposals on closed opportunities']
  ]},
  {key:'onboarding_snapshot',title:'Onboarding position',href:'/admin/onboarding',link:'Onboarding workspace',metrics:[
    ['registered_author_accounts','Registered author accounts'],['applications_total','Applications'],
    ['submitted','Submitted'],['under_review','Under review'],['draft','Draft'],['clarification_required','Clarification required'],
    ['assessment_completed','Assessment completed'],['author_accepted','Author accepted'],['converted_to_project','Converted to project'],
    ['withdrawn','Withdrawn'],['declined','Declined']
  ]}
];

const operationsSnapshot: Group[] = [
  {key:'workforce_snapshot',title:'Workforce workload',href:'/admin/workforce/management',link:'Workforce management',metrics:[
    ['total_specialists','Specialists'],['overloaded_specialists','Overloaded specialists'],
    ['unconfigured_specialists','Specialists requiring configuration'],['assigned_outstanding_tasks','Assigned outstanding tasks']
  ]},
  {key:'risk_snapshot',title:'Operational risk indicators',href:'/admin/workforce',link:'Inspect workforce risks',note:'Risk indicators can overlap and are not necessarily distinct projects or staff.',metrics:[
    ['total_risks','Total risk indicators'],['critical_risks','Critical'],['high_risks','High'],['medium_risks','Medium']
  ]},
  {key:'deadline_snapshot',title:'Task deadlines',href:'/admin/workforce',link:'Deadline monitoring',metrics:[
    ['overdue_tasks','Overdue tasks'],['tasks_due_today','Due today'],['tasks_due_within_3_days','Due in 1–3 days'],['unscheduled_tasks','Unscheduled tasks']
  ]},
  {key:'project_snapshot',title:'Publishing project position',metrics:[
    ['total_projects','Total projects'],['not_completed','Not completed'],['completed','Completed'],
    ['in_progress','In progress'],['submitted','Submitted'],['in_review','In review'],['awaiting_author','Awaiting author'],['on_hold','On hold']
  ]},
  {key:'service_snapshot',title:'Service delivery position',metrics:[
    ['total_services','Service scopes'],['completed','Completed'],['in_progress','In progress'],['awaiting_review','Awaiting review'],
    ['planned','Planned'],['revision_required','Revision required'],['awaiting_author','Awaiting author'],['on_hold','On hold']
  ]},
  {key:'support_snapshot',title:'Customer support position',href:'/admin/support',link:'Support management',note:'Urgency and escalation are current-state indicators, not contractual SLA measurements.',metrics:[
    ['unresolved','Unresolved tickets'],['unresolved_high_or_urgent','Unresolved high or urgent'],['unresolved_escalated','Unresolved escalated'],
    ['unresolved_without_first_response','Unresolved without first response'],['total_tickets','All tickets'],
    ['open','Open'],['in_progress','In progress'],['awaiting_author','Awaiting author'],['resolved','Resolved'],['closed','Closed']
  ]}
];
const operationsPeriod: Group[] = [
  {key:'production_period',title:'Recorded production activity',href:'/admin/workforce/productivity',link:'Productivity reporting',note:'Counts can include repeated task completions. On-time rate uses recorded deadline context; cycle duration includes waiting and is not working time.',metrics:[
    ['recorded_completion_events','Recorded completion events'],['distinct_completed_tasks','Distinct completed tasks'],
    ['on_time_completion_percentage','On-time completion rate','rate'],['average_observed_cycle_hours','Average observed cycle duration','hours'],
    ['on_time_completions','On-time completions'],['late_completions','Late completions'],
    ['unattributed_completion_events','Unattributed completion events'],['completions_without_deadline','Completions without deadline'],
    ['completions_with_context_changes','Completions with context changes'],['measured_completion_cycles','Measured completion cycles']
  ]},
  {key:'quality_period',title:'Deliverable quality',href:'/admin/workforce/productivity',link:'Quality reporting',note:'Submission cohort as of the observed period end. Approval and revision rates use reviewed submissions; pending or unverified submissions are excluded. Review outcomes do not establish individual fault.',metrics:[
    ['total_submissions','Submissions'],['approved_submissions','Approved'],['reviewed_submissions','Reviewed'],['pending_or_unverified_submissions','Pending or unverified'],
    ['revision_requested_submissions','Revision requested'],['rejected_submissions','Rejected'],['formally_resolved_submissions','Formally resolved'],
    ['approval_percentage','Approval rate','rate'],['revision_percentage','Revision rate','rate'],['rejection_percentage','Rejection rate','rate'],
    ['resolution_percentage','Resolution rate','rate']
  ]},
  {key:'quality_review_period',title:'Management reviews',metrics:[
    ['reviews_performed','Reviews performed'],['reviewing_accounts','Reviewing accounts'],['average_review_turnaround_hours','Average elapsed review turnaround','hours'],
    ['approval_decisions','Approval decisions'],['revision_decisions','Revision decisions'],['rejection_decisions','Rejection decisions']
  ]},
  {key:'project_period',title:'New publishing projects',note:'Project completion dates are not available from the project records. Current completion status is reported separately.',metrics:[
    ['projects_created','Projects created']
  ]},
  {key:'service_period',title:'Service delivery evidence',note:'Starts and completions use currently retained timestamps. Verification counts are recorded evidence; repeated verifications can concern the same service.',metrics:[
    ['service_scopes_created','Service scopes created'],['services_with_retained_start_in_period','Retained service starts'],
    ['services_with_retained_completion_in_period','Retained service completions'],['service_verification_events','Service verification events'],
    ['distinct_verified_services','Distinct verified services'],['milestone_verification_records','Milestone verification records']
  ]},
  {key:'support_period',title:'Support activity',href:'/admin/support',link:'Support workspace',note:'First responses, resolutions and closures count retained dates, not every historical transition or contractual SLA.',metrics:[
    ['tickets_created','Tickets created'],['tickets_with_retained_first_response_in_period','Retained first responses'],
    ['tickets_with_retained_resolution_in_period','Retained resolutions'],['tickets_with_retained_closure_in_period','Retained closures']
  ]}
];

const financialMonthlyKeys = ['month','issued_invoice_count','issued_invoice_cents','verified_paid_count','verified_collections_cents','manual_collections_cents','online_collections_cents'] as const;
const onboardingMonthlyKeys = ['month','applications_submitted','acceptances_recorded','applications_converted'] as const;
const operationsMonthlyKeys = ['period_start','task_tracking_coverage','completion_events','submissions','reviews_performed','service_verification_events'] as const;

function groupsValid(report: Data, groups: Group[], productionUnavailable = false): boolean {
  return groups.every(g => g.key === 'production_period' && productionUnavailable
    ? report[g.key] === null
    : hasKeys(report[g.key],g.metrics.map(m => m[0])));
}
function monthsValid(value: unknown, keys: readonly string[], months: string[], field: 'month' | 'period_start'): boolean {
  if (!Array.isArray(value) || value.length !== months.length) return false;
  return value.every((row,i) => hasKeys(row,keys) && (field === 'month' ? row.month : monthKey(row.period_start)) === months[i]);
}
function validate(report: Data, view: View, start: string, end: string): boolean {
  const endExclusive = Date.parse(end+'T00:00:00Z')+dayMs;
  const snapshot = timestamp(report.snapshot_at);
  if (report.report_version !== '1.0' || report.timezone !== 'UTC' || report.period_start !== start
      || report.period_end !== end || timestamp(report.period_end_exclusive) !== endExclusive || snapshot === null) return false;
  const months = expectedMonths(start,end);
  if (view === 'commercial') {
    return report.currency === 'USD' && dateOnly(report.current_snapshot_date) !== null
      && groupsValid(report,commercialPeriod) && groupsValid(report,commercialSnapshot)
      && monthsValid(report.monthly_financial,financialMonthlyKeys,months,'month')
      && monthsValid(report.monthly_onboarding,onboardingMonthlyKeys,months,'month');
  }
  const coverage = object(report.production_coverage);
  const observed = timestamp(report.observed_period_end);
  return observed !== null && observed === Math.min(snapshot,endExclusive)
    && hasKeys(coverage,['tracking_started_at','effective_period_start','effective_period_end','observation_window_available','historical_coverage_complete'])
    && typeof coverage.observation_window_available === 'boolean' && typeof coverage.historical_coverage_complete === 'boolean'
    && timestamp(coverage.effective_period_end) === observed
    && groupsValid(report,operationsSnapshot)
    && groupsValid(report,operationsPeriod,coverage.observation_window_available === false)
    && monthsValid(report.monthly_operational_trends,operationsMonthlyKeys,months,'period_start')
    && rows(report.monthly_operational_trends).every(r => ['observed','partial','unavailable'].includes(String(r.task_tracking_coverage))
      && (r.task_tracking_coverage !== 'unavailable' || r.completion_events === null));
}

function Notice({children,error=false}: {children: ReactNode; error?: boolean}) {
  return <div role={error?'alert':'status'} className={'panel mt-5 '+(error?'text-red-700':'text-slate-600')}>{children}</div>;
}
function MetricValue({metric,data}: {metric: Metric; data: Data}) {
  const [key,label,kind,note] = metric;
  return <div className="min-w-0 rounded-lg border border-slate-200 bg-white p-4">
    <dt className="text-sm text-slate-600">{label}</dt>
    <dd className="mt-2 text-xl font-semibold tabular-nums break-words">{format(data[key],kind)}</dd>
    {note && <p className="mt-1 text-xs text-slate-500">{note}</p>}
  </div>;
}
function Panel({group,report}: {group: Group; report: Data}) {
  const data = object(report[group.key]);
  const unavailable = group.key === 'production_period' && report[group.key] === null;
  return <article className="panel min-w-0">
    <div className="flex flex-wrap gap-2 items-baseline justify-between">
      <h3 className="font-serif text-xl">{group.title}</h3>
      {group.href && group.link && <Link prefetch={false} className={linkClass} href={group.href}>{group.link}</Link>}
    </div>
    {group.note && <p className="mt-2 text-sm text-slate-500">{group.note}</p>}
    {unavailable ? <p className="mt-4 rounded-md bg-amber-50 p-3 text-sm text-amber-900">Production history is unavailable in this period. No completion count or rate can be reported.</p> :
      <>
        <dl className="grid gap-3 grid-cols-1 sm:grid-cols-2 mt-4">
          {group.metrics.slice(0,4).map(m=><MetricValue key={m[0]} metric={m} data={data}/>)}
        </dl>
        {group.metrics.length>4 && <details className="mt-4 rounded-md border border-slate-200 px-3 py-2">
          <summary className="cursor-pointer text-sm font-semibold text-[#926a2c]">Additional metrics ({group.metrics.length-4})</summary>
          <dl className="mt-2 divide-y divide-slate-100">
            {group.metrics.slice(4).map(([key,label,kind,note])=><div key={key} className="flex gap-3 justify-between items-start py-2">
              <dt className="text-sm text-slate-600">{label}{note && <span className="block text-xs text-slate-500">{note}</span>}</dt>
              <dd className="text-sm font-semibold tabular-nums text-right break-words">{format(data[key],kind)}</dd>
            </div>)}
          </dl>
        </details>}
      </>}
  </article>;
}
function GroupSection({title,description,groups,report}: {title: string; description: string; groups: Group[]; report: Data}) {
  return <section className="mt-12">
    <h2 className="heading text-3xl">{title}</h2>
    <p className="mt-2 text-sm text-slate-600">{description}</p>
    <div className="grid gap-4 lg:grid-cols-2 mt-5 items-start">
      {groups.map(g=><Panel key={g.key} group={g} report={report}/>)}
    </div>
  </section>;
}
function Table({headers,items,render,caption}: {headers:string[];items:Data[];render:(row:Data)=>ReactNode[];caption:string}) {
  return <div className="overflow-x-auto mt-4">
    <table className="w-full text-sm text-left">
      <caption className="sr-only">{caption}</caption>
      <thead className="border-b border-slate-200"><tr>{headers.map(h=><th scope="col" key={h} className="p-3 font-semibold whitespace-nowrap">{h}</th>)}</tr></thead>
      <tbody>{items.map((item,i)=><tr key={String(item.month??item.period_start??i)} className="border-b border-slate-100 last:border-0">
        {render(item).map((cell,j)=>j===0
          ? <th key={j} scope="row" className="font-medium p-3 whitespace-nowrap">{cell}</th>
          : <td key={j} className="p-3 tabular-nums whitespace-nowrap">{cell}</td>)}
      </tr>)}</tbody>
    </table>
  </div>;
}
function CollectionBars({items}: {items:Data[]}) {
  // Relative bar lengths only; all displayed currency is exact cent text.
  const values = items.map(r=>number(r.verified_collections_cents));
  if (values.some(v=>v===null)) return null;
  const max = Math.max(0,...values.map(v=>v??0));
  if (max===0) return <p className="mt-4 text-sm text-slate-600">No verified collections in the selected reporting months.</p>;
  return <div className="mt-4 space-y-3" aria-label="Monthly verified collections">
    {items.map((r,i)=><div key={String(r.month)} className="grid grid-cols-[6rem_1fr] gap-2 items-center">
      <span className="text-sm text-slate-600">{monthLabel(r.month)}</span>
      <div className="min-w-0">
        <div className="flex justify-end text-xs font-semibold tabular-nums mb-1">{usd(r.verified_collections_cents)}</div>
        <div className="h-2 rounded-full bg-slate-100" aria-hidden="true">
          <div className="h-2 rounded-full bg-[#a67c36]" style={{width:((values[i]??0)/max*100)+'%'}}/>
        </div>
      </div>
    </div>)}
  </div>;
}
function Commercial({report,start,end}: {report:Data;start:string;end:string}) {
  const financial = rows(report.monthly_financial);
  const onboarding = rows(report.monthly_onboarding);
  return <>
    <GroupSection title="Commercial performance" description={showDate(start)+' to '+showDate(end)+' (inclusive UTC). Recorded period activity.'} groups={commercialPeriod} report={report}/>
    <GroupSection title="Current commercial position" description={'Snapshot as of '+showDate(report.snapshot_at,true)+'. Independent of reporting dates.'} groups={commercialSnapshot} report={report}/>
    <section className="mt-12">
      <h2 className="heading text-3xl">Monthly commercial trends</h2>
      <p className="mt-2 text-sm text-slate-600">The first and last months include only the selected calendar dates. All monetary values are USD.</p>
      <article className="panel mt-5">
        <h3 className="font-serif text-xl">Verified collections and invoice activity</h3>
        <CollectionBars items={financial}/>
        <Table caption="Monthly financial metrics" headers={['Month','Invoices issued','Issued invoice value','Verified paid invoices','Verified collections','Manual collections','Online collections']}
          items={financial} render={r=>[monthLabel(r.month),count(r.issued_invoice_count),usd(r.issued_invoice_cents),count(r.verified_paid_count),usd(r.verified_collections_cents),usd(r.manual_collections_cents),usd(r.online_collections_cents)]}/>
      </article>
      <article className="panel mt-4">
        <h3 className="font-serif text-xl">Onboarding activity</h3>
        <Table caption="Monthly retained onboarding milestones" headers={['Month','Submitted','Accepted','Converted']} items={onboarding}
          render={r=>[monthLabel(r.month),count(r.applications_submitted),count(r.acceptances_recorded),count(r.applications_converted)]}/>
      </article>
    </section>
  </>;
}
function coverageLabel(value: unknown): string {
  if (value==='observed') return 'Observed';
  if (value==='partial') return 'Partial';
  return 'Unavailable';
}
function Operations({report,start,end}: {report:Data;start:string;end:string}) {
  const coverage = object(report.production_coverage);
  const observed = coverage.observation_window_available===true;
  const complete = coverage.historical_coverage_complete===true;
  return <>
    <GroupSection title="Current operational position" description={'Snapshot as of '+showDate(report.snapshot_at,true)+'. Independent of reporting dates.'} groups={operationsSnapshot} report={report}/>
    <section className="panel mt-12">
      <h2 className="heading text-2xl">Production history coverage</h2>
      <dl className="grid gap-3 sm:grid-cols-3 mt-4 text-sm">
        <div><dt className="text-slate-600">Tracking began</dt><dd className="mt-1 font-semibold">{showDate(coverage.tracking_started_at,true)}</dd></div>
        <div><dt className="text-slate-600">Observation begins</dt><dd className="mt-1 font-semibold">{observed?showDate(coverage.effective_period_start,true):'Unavailable'}</dd></div>
        <div><dt className="text-slate-600">Observation ends (exclusive)</dt><dd className="mt-1 font-semibold">{observed?showDate(coverage.effective_period_end,true):'Unavailable'}</dd></div>
      </dl>
      <p role="status" className={'mt-4 rounded-md p-3 text-sm '+(observed&&complete?'bg-emerald-50 text-emerald-900':'bg-amber-50 text-amber-900')}>
        {!observed?'No recorded production observation window overlaps these dates. Production metrics are unavailable.'
          : complete?'Recorded production tracking covers the full selected period.'
          :'Partial production coverage. Counts reflect observed records only; earlier untracked history or the unfinished current day is not represented as zero.'}
      </p>
    </section>
    <GroupSection title="Operational activity" description={showDate(start)+' to '+showDate(end)+' (inclusive UTC), observed through '+showDate(report.observed_period_end,true)+' (exclusive).'} groups={operationsPeriod} report={report}/>
    <section className="mt-12">
      <h2 className="heading text-3xl">Monthly operational trends</h2>
      <p className="mt-2 text-sm text-slate-600">Observed completion and verification events can repeat for the same task or service. Historical records may be incomplete.</p>
      <article className="panel mt-5">
        <Table caption="Monthly aggregated operations" headers={['Month','Production tracking','Completion events','Submissions','Reviews','Service verifications']} items={rows(report.monthly_operational_trends)}
          render={r=>[monthLabel(r.period_start),coverageLabel(r.task_tracking_coverage),r.task_tracking_coverage==='unavailable'?'Unavailable':count(r.completion_events),count(r.submissions),count(r.reviews_performed),count(r.service_verification_events)]}/>
      </article>
    </section>
  </>;
}

export default async function BusinessIntelligencePage({searchParams}: {searchParams:Promise<Query>}) {
  const {db,user}=await currentUser();
  if (!user) redirect('/login');
  const {data:profile,error:profileError}=await db.from('profiles').select('role').eq('id',user.id).single();
  if (profileError || !profile || !['admin','manager'].includes(profile.role)) redirect('/dashboard');

  const q=await searchParams;
  const now=new Date();
  const today=now.toISOString().slice(0,10);
  const defaultStart=new Date(now.getTime()-29*dayMs).toISOString().slice(0,10);
  const view:View=q.view==='operations'?'operations':'commercial';
  const start=q.start===undefined?defaultStart:dateOnly(q.start);
  const end=q.end===undefined?today:dateOnly(q.end);
  const rangeOK=start!==null && end!==null && start<=end && end<=today && Date.parse(end)-Date.parse(start)<=365*dayMs;
  let report:Data={};
  let available=false;
  if (rangeOK && start!==null && end!==null) {
    try {
      const args={p_start_date:start,p_end_date:end};
      // Load only the selected aggregate report. No direct business-table
      // access, privileged credentials, or cross-user caching.
      const result=view==='commercial'
        ? await db.rpc('get_business_intelligence_commercial_overview',args)
        : await db.rpc('get_business_intelligence_operations_overview',args);
      report=object(result.data);
      available=!result.error && validate(report,view,start,end);
    } catch {
      available=false;
    }
  }
  const tabStart=rangeOK&&start?start:defaultStart;
  const tabEnd=rangeOK&&end?end:today;

  return <main className="max-w-7xl mx-auto px-5 py-16">
    <h1 className="heading text-4xl">Business Intelligence</h1>
    <p className="mt-3 text-slate-600">Management reporting for commercial performance, publishing delivery, workforce activity and customer support.</p>
    <nav className="flex flex-wrap gap-x-4 gap-y-2 mt-5" aria-label="Management workspaces">
      <Link href="/admin" className={linkClass} prefetch={false}>Back to Administration</Link>
      <Link href="/admin/finance" className={linkClass} prefetch={false}>Financial Management</Link>
      <Link href="/admin/crm" className={linkClass} prefetch={false}>CRM</Link>
      <Link href="/admin/workforce/management" className={linkClass} prefetch={false}>Workforce</Link>
      <Link href="/admin/support" className={linkClass} prefetch={false}>Support</Link>
    </nav>
    <nav className="flex flex-wrap gap-2 mt-8" aria-label="Intelligence reporting views">
      {(['commercial','operations'] as const).map(v=><Link key={v} prefetch={false} href={viewHref(v,tabStart,tabEnd)}
        aria-current={view===v?'page':undefined}
        className={tabClass+' '+(view===v?'bg-[#926a2c] text-white':'border border-slate-200 bg-white text-slate-700 hover:bg-amber-50')}>
        {v==='commercial'?'Commercial intelligence':'Operations intelligence'}
      </Link>)}
    </nav>
    <form method="get" action={route} className="panel mt-6">
      <h2 className="heading text-2xl">Reporting period</h2>
      <p className="mt-1 text-sm text-slate-600">Choose up to 366 inclusive UTC calendar days, ending today or earlier.</p>
      <input type="hidden" name="view" value={view}/>
      <div className="grid gap-4 sm:grid-cols-3 items-end mt-4">
        <label className="text-sm">Start date<input className={inputClass+' mt-2'} type="date" name="start" required min="2000-01-01" max={today} defaultValue={start??defaultStart}/></label>
        <label className="text-sm">End date<input className={inputClass+' mt-2'} type="date" name="end" required min="2000-01-01" max={today} defaultValue={end??today}/></label>
        <button className="btn" type="submit">Apply dates</button>
      </div>
      <Link href={viewHref(view,defaultStart,today)} prefetch={false} className={linkClass+' inline-block mt-3'}>Reset to last 30 days</Link>
    </form>
    {!rangeOK ? <Notice error>Choose valid dates between 1 January 2000 and today, in order, spanning at most 366 days. The report was not requested.</Notice>
      : !available || start===null || end===null ? <Notice error>The selected intelligence report is currently unavailable. Try again or review its source workspace. No missing values have been treated as zero.</Notice>
        : view==='commercial'?<Commercial report={report} start={start} end={end}/>:<Operations report={report} start={start} end={end}/>}
  </main>;
}



