import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

const route = '/admin/finance';
const dayMs = 86_400_000;
const linkClass = 'text-sm font-semibold underline text-[#a67c36]';
const inputClass = 'w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900';

type Data = Record<string, unknown>;
type Query = Record<string, string | string[] | undefined>;
type Metric = { label: string; value: string; note?: string };

function record(value: unknown): Data {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Data : {};
}
function records(value: unknown): Data[] {
  return Array.isArray(value) ? value.map(record) : [];
}
function integer(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !/^\d+$/.test(value)) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}
function count(value: unknown): string {
  const n = integer(value);
  return n === null ? 'Unavailable' : n.toLocaleString('en-US');
}
function money(value: unknown): string {
  const n = integer(value);
  if (n === null) return 'Unavailable';
  const digits = String(n).padStart(3, '0');
  return '$' + digits.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + digits.slice(-2);
}
function label(value: unknown, fallback = 'Not available'): string {
  return typeof value === 'string' && value.trim()
    ? value.replaceAll('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : fallback;
}
function name(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() ? value : fallback;
}
function id(value: unknown): string | null {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) ? value : null;
}
function dateOnly(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)
      || value < '1900-01-01' || value > '9999-12-30') return null;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null;
}
function showDate(value: unknown): string {
  if (typeof value !== 'string') return 'Unavailable';
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? date.toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' })
    : 'Unavailable';
}
function monthLabel(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}$/.test(value)) return 'Unavailable';
  const date = new Date(value + '-01T00:00:00Z');
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString('en-GB', { timeZone: 'UTC', month: 'short', year: 'numeric' }) : 'Unavailable';
}
function MetricGrid({ items }: { items: Metric[] }) {
  return <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mt-5">
    {items.map(({ label: title, value, note }) => <div className="panel min-w-0" key={title}>
      <dt className="text-sm text-slate-600">{title}</dt>
      <dd className="mt-3 text-2xl font-semibold tabular-nums break-words">{value}</dd>
      {note && <p className="mt-2 text-sm text-slate-500">{note}</p>}
    </div>)}
  </dl>;
}
function Unavailable({ children }: { children: string }) {
  return <div className="panel mt-5"><p role="alert" className="text-red-700">{children}</p></div>;
}
function Empty({ children }: { children: string }) {
  return <p className="panel mt-5 text-slate-600">{children}</p>;
}
function FinancialProjectLink({ projectId, children }: { projectId: unknown; children: string }) {
  const project = id(projectId);
  return project ? <Link prefetch={false} className={linkClass} href={`/admin/finance/projects/${project}`}>{children}</Link> : <span className="text-slate-500">Unavailable</span>;
}

export default async function FinancialOverviewPage({ searchParams }: { searchParams: Promise<Query> }) {
  const { db, user } = await currentUser();
  if (!user) redirect('/login');
  const { data: profile, error: profileError } = await db.from('profiles').select('role').eq('id', user.id).single();
  if (profileError || !profile || !['admin', 'manager'].includes(profile.role)) redirect('/dashboard');

  const query = await searchParams;
  const today = new Date();
  const defaultEnd = today.toISOString().slice(0, 10);
  const defaultStart = new Date(today.getTime() - 29 * dayMs).toISOString().slice(0, 10);
  const start = query.start === undefined ? defaultStart : dateOnly(query.start);
  const end = query.end === undefined ? defaultEnd : dateOnly(query.end);
  const rangeValid = start !== null && end !== null && start <= end
    && (Date.parse(end) - Date.parse(start)) / dayMs <= 365;
  const searchInput = typeof query.q === 'string' ? query.q : '';
  const search = searchInput.trim().slice(0, 100);
  const pageInput = typeof query.page === 'string' && /^\d+$/.test(query.page) ? Number(query.page) : 1;
  const page = Number.isSafeInteger(pageInput) && pageInput >= 1 && pageInput <= 100000 ? pageInput : 1;

  const [reportResult, directoryResult] = await Promise.all([
    rangeValid && start && end ? db.rpc('get_financial_overview', { p_start_date: start, p_end_date: end }) : Promise.resolve({ data: null, error: null }),
    db.rpc('get_financial_project_directory', { p_search: search || null, p_page: page }),
  ]);
  const report = record(reportResult.data);
  const period = record(report.period);
  const snapshot = record(report.current_invoice_snapshot);
  const portfolio = record(report.project_portfolio);
  const alerts = record(report.reconciliation_alerts);
  const reportAvailable = rangeValid && !reportResult.error && report.calculation_version === '1.0'
    && report.currency === 'USD' && report.period_start === start && report.period_end === end
    && report.period_timezone === 'UTC' && Array.isArray(report.monthly)
    && Object.keys(period).length > 0 && Object.keys(snapshot).length > 0
    && Object.keys(portfolio).length > 0 && Object.keys(alerts).length > 0;
  const monthly = records(report.monthly);
  const summaries = records(portfolio.project_summaries);
  const plans = integer(portfolio.payment_plan_count);
  const unavailableBalances = integer(portfolio.plans_with_unavailable_balance);
  const knownBalance = plans === 0 ? 'Not configured' : plans === null || unavailableBalances === null || unavailableBalances >= plans
    ? 'Unavailable' : money(portfolio.known_remaining_agreed_cents);

  const directory = record(directoryResult.data);
  const total = integer(directory.total_projects);
  const pageSize = integer(directory.page_size);
  const directoryAvailable = !directoryResult.error && directory.page === page && total !== null
    && pageSize !== null && pageSize > 0 && Array.isArray(directory.projects);
  const projectRows = records(directory.projects);
  const lastPage = directoryAvailable && total !== null && pageSize ? Math.min(100000, Math.max(1, Math.ceil(total / pageSize))) : 1;
  function directoryHref(nextPage: number) {
    return `${route}?${new URLSearchParams({ start: start ?? defaultStart, end: end ?? defaultEnd, q: search, page: String(nextPage) }).toString()}#project-directory`;
  }
  const peak = Math.max(0, ...monthly.map((m) => integer(m.verified_collections_cents) ?? 0));

  return <main className="max-w-7xl mx-auto px-5 py-16">
    <p className="eyebrow">LEGAVORA OPERATIONS</p>
    <h1 className="heading text-4xl mt-3">Financial Management</h1>
    <p className="text-slate-600 mt-3">Monitor verified collections, invoice obligations, project payment plans and reconciliation concerns in USD.</p>
    <nav className="flex flex-wrap gap-4 mt-6" aria-label="Financial navigation">
      <Link href="/admin" className={linkClass}>Back to Administration</Link>
      <Link href="#project-directory" className={linkClass}>Project directory</Link>
      <Link href={route} className={linkClass}>Reset filters</Link>
    </nav>
    <section className="panel mt-10">
      <h2 className="font-serif text-2xl">Reporting period</h2>
      <p className="text-sm text-slate-600 mt-2">Select an inclusive UTC date range of up to 366 days. Invoice and project snapshots reflect current records, not historical balances.</p>
      <form action={route} method="get" className="grid gap-4 sm:grid-cols-3 sm:items-end mt-5">
        <label className="text-sm font-medium">Start date<input className={`${inputClass} mt-2`} name="start" type="date" min="1900-01-01" max="9999-12-30" defaultValue={start ?? ''} required /></label>
        <label className="text-sm font-medium">End date<input className={`${inputClass} mt-2`} name="end" type="date" min="1900-01-01" max="9999-12-30" defaultValue={end ?? ''} required /></label>
        <input type="hidden" name="q" value={search} />
        <button type="submit" className="btn">Apply dates</button>
      </form>
    </section>

    {!rangeValid ? <Unavailable>Enter valid start and end dates in order, covering no more than 366 days.</Unavailable>
      : !reportAvailable ? <Unavailable>Financial reporting is unavailable. Refresh or try another reporting period. No balances have been estimated.</Unavailable>
      : <>
        <section className="mt-12" aria-labelledby="collections-heading">
          <h2 id="collections-heading" className="heading text-3xl">Collections and invoicing</h2>
          <p className="text-sm text-slate-600 mt-2">{showDate(report.period_start)} to {showDate(report.period_end)} (UTC). Collections include verified payment evidence only.</p>
          <MetricGrid items={[
            { label: 'Verified collections', value: money(period.verified_collections_cents), note: `${count(period.verified_paid_count)} verified paid invoices` },
            { label: 'Manual collections', value: money(period.manual_collections_cents) },
            { label: 'Online collections', value: money(period.online_collections_cents) },
            { label: 'Invoices issued', value: money(period.issued_invoice_cents), note: `${count(period.issued_invoice_count)} invoice records created` },
            { label: 'Project invoice collections', value: money(period.project_collections_cents) },
            { label: 'Standalone invoice collections', value: money(period.standalone_collections_cents) },
            { label: 'Recorded paid value', value: money(period.recorded_paid_cents), note: 'Includes records that may lack verified evidence.' },
            { label: 'Paid value requiring evidence review', value: money(period.paid_evidence_review_cents), note: 'Excluded from verified collections.' },
          ]} />
          <div className="panel mt-6">
            <h3 className="font-serif text-xl">Monthly activity</h3>
            <p className="text-sm text-slate-600 mt-2">Only the selected dates are included in the first and last months.</p>
            {monthly.length === 0 ? <p className="mt-4 text-slate-600">No monthly records returned.</p> : <div className="overflow-x-auto mt-4"><table className="w-full text-sm text-left">
              <thead className="border-b border-slate-200"><tr>{['Month', 'Invoices issued', 'Issued value', 'Verified collections', 'Manual', 'Online'].map((h) => <th key={h} scope="col" className="p-3 whitespace-nowrap font-semibold">{h}</th>)}</tr></thead>
              <tbody>{monthly.map((m, i) => {
                const cents = integer(m.verified_collections_cents);
                return <tr key={`${name(m.month, 'month')}-${i}`} className="border-b border-slate-100 last:border-0">
                  <th scope="row" className="p-3 font-medium whitespace-nowrap">{monthLabel(m.month)}</th>
                  <td className="p-3 tabular-nums">{count(m.issued_invoice_count)}</td><td className="p-3 tabular-nums">{money(m.issued_invoice_cents)}</td>
                  <td className="p-3 tabular-nums min-w-[150px]">{money(m.verified_collections_cents)}{peak > 0 && cents !== null && <div aria-hidden="true" className="h-1.5 bg-slate-100 rounded mt-2 overflow-hidden"><div className="h-full bg-[#a67c36] rounded" style={{ width: `${100 * cents / peak}%` }} /></div>}</td>
                  <td className="p-3 tabular-nums">{money(m.manual_collections_cents)}</td><td className="p-3 tabular-nums">{money(m.online_collections_cents)}</td>
                </tr>;
              })}</tbody>
            </table></div>}
          </div>
        </section>

        <section className="mt-12" aria-labelledby="snapshot-heading">
          <h2 id="snapshot-heading" className="heading text-3xl">Current invoice position</h2>
          <p className="text-sm text-slate-600 mt-2">Snapshot as of {showDate(report.current_snapshot_date)} (UTC), independent of the reporting period. Overdue invoices are part of pending invoices.</p>
          <MetricGrid items={[
            { label: 'Pending invoice value', value: money(snapshot.pending_invoice_cents), note: `${count(snapshot.pending_invoice_count)} pending invoices` },
            { label: 'Overdue pending value', value: money(snapshot.overdue_pending_cents), note: `${count(snapshot.overdue_pending_count)} overdue invoices` },
            { label: 'Verified paid invoice value', value: money(snapshot.verified_paid_cents), note: `${count(snapshot.verified_paid_count)} verified paid invoices` },
            { label: 'Paid evidence review', value: money(snapshot.paid_evidence_review_cents), note: `${count(snapshot.paid_evidence_review_count)} records requiring evidence review` },
            { label: 'Pending without due date', value: count(snapshot.pending_no_due_date_count) },
            { label: 'Paid without payment date', value: count(snapshot.paid_missing_date_count) },
            { label: 'Void invoice value', value: money(snapshot.void_invoice_cents), note: `${count(snapshot.void_invoice_count)} void invoices` },
            { label: 'Refunded invoice value', value: money(snapshot.refunded_invoice_cents), note: `${count(snapshot.refunded_invoice_count)} refunded invoices` },
          ]} />
        </section>

        <section className="mt-12" aria-labelledby="portfolio-heading">
          <h2 id="portfolio-heading" className="heading text-3xl">Project payment portfolio</h2>
          <p className="text-sm text-slate-600 mt-2">Agreement-based balances are calculated from configured project plans and verified allocated payments. They are not additional to pending invoice totals.</p>
          <MetricGrid items={[
            { label: 'Configured payment plans', value: count(portfolio.payment_plan_count), note: `${count(portfolio.projects_without_payment_plan)} projects without a plan` },
            { label: 'Recorded agreed investment', value: plans === 0 ? 'Not configured' : money(portfolio.recorded_plan_investment_cents) },
            { label: 'Verified allocated payments', value: plans === 0 ? 'Not configured' : money(portfolio.linked_verified_paid_cents) },
            { label: 'Known remaining agreed balance', value: knownBalance, note: `${count(portfolio.plans_with_unavailable_balance)} plans with unavailable balances; excluded from known total.` },
            { label: 'Pending allocated invoices', value: plans === 0 ? 'Not configured' : money(portfolio.linked_pending_invoice_cents) },
            { label: 'Unissued payment milestones', value: plans === 0 ? 'Not configured' : money(portfolio.unissued_milestone_cents) },
            { label: 'Overdue allocated invoices', value: plans === 0 ? 'Not configured' : money(portfolio.overdue_linked_pending_invoice_cents) },
            { label: 'Overdue unissued milestones', value: plans === 0 ? 'Not configured' : money(portfolio.overdue_unissued_milestone_cents) },
          ]} />
          <div className="panel mt-6">
            <h3 className="font-serif text-xl">Configured project summaries</h3>
            <p className="text-sm text-slate-600 mt-2">Showing {count(portfolio.project_summaries_returned)} of {count(portfolio.payment_plan_count)} configured plans, prioritising those requiring review. Use the project directory for other projects.</p>
            {!Array.isArray(portfolio.project_summaries) ? <p role="alert" className="mt-4 text-red-700">Project summaries are unavailable.</p> : summaries.length === 0 ? <p className="text-slate-600 mt-4">No project payment plans configured.</p> : <div className="overflow-x-auto mt-4"><table className="w-full text-sm text-left">
              <thead className="border-b border-slate-200"><tr>{['Project', 'Agreed', 'Verified paid', 'Remaining', 'Pending', 'Unissued', 'Review'].map((h) => <th key={h} scope="col" className="p-3 font-semibold whitespace-nowrap">{h}</th>)}</tr></thead>
              <tbody>{summaries.map((p, i) => <tr key={id(p.payment_plan_id) ?? `plan-${i}`} className="border-b border-slate-100 last:border-0">
                <th scope="row" className="p-3 font-medium min-w-[160px]"><FinancialProjectLink projectId={p.project_id}>{name(p.project_title, 'Unnamed project')}</FinancialProjectLink></th>
                <td className="p-3 tabular-nums">{money(p.agreed_investment_cents)}</td><td className="p-3 tabular-nums">{money(p.verified_paid_cents)}</td><td className="p-3 tabular-nums">{money(p.remaining_agreed_cents)}</td><td className="p-3 tabular-nums">{money(p.pending_invoiced_cents)}</td><td className="p-3 tabular-nums">{money(p.unissued_cents)}</td>
                <td className="p-3">{p.requires_financial_review === true || p.agreement_current === false ? <span className="text-amber-800 font-medium">Review required</span> : p.requires_financial_review === false && p.agreement_current === true ? 'No flagged concern' : 'Unavailable'}</td>
              </tr>)}</tbody>
            </table></div>}
          </div>
        </section>

        <section className="mt-12" aria-labelledby="reconciliation-heading">
          <h2 id="reconciliation-heading" className="heading text-3xl">Reconciliation alerts</h2>
          <p className="text-sm text-slate-600 mt-2">Indicators may overlap. Unallocated payments do not reduce the remaining agreed project balance.</p>
          <MetricGrid items={[
            { label: 'Invoices requiring review', value: count(alerts.invoices_requiring_review) },
            { label: 'Attribution mismatches', value: count(alerts.attribution_mismatch_count) },
            { label: 'Allocation mismatches', value: count(alerts.allocation_mismatch_count) },
            { label: 'Projects requiring financial review', value: count(portfolio.projects_requiring_financial_review) },
            { label: 'Unallocated active project invoices', value: count(alerts.unallocated_active_project_invoice_count), note: `${count(alerts.projects_with_unallocated_active_invoices)} configured plans with unallocated active invoices` },
            { label: 'Unallocated pending value', value: money(alerts.unallocated_pending_cents) },
            { label: 'Unallocated verified paid value', value: money(alerts.unallocated_verified_paid_cents) },
            { label: 'Agreement / schedule review', value: `${count(alerts.plans_with_agreement_review)} / ${count(alerts.plans_with_schedule_review)}` },
          ]} />
        </section>
      </>}

    <section id="project-directory" className="mt-12 scroll-mt-8" aria-labelledby="directory-heading">
      <h2 id="directory-heading" className="heading text-3xl">Financial project directory</h2>
      <p className="text-sm text-slate-600 mt-2">Search by project title, author name or project ID. Projects without a payment plan remain visible.</p>
      <form action={`${route}#project-directory`} method="get" className="grid sm:grid-cols-[1fr_auto] gap-3 mt-5 sm:items-end">
        <label className="text-sm font-medium">Search projects<input className={`${inputClass} mt-2`} name="q" type="search" defaultValue={search} maxLength={100} placeholder="Project title or author name" /></label>
        <input type="hidden" name="start" value={start ?? defaultStart} /><input type="hidden" name="end" value={end ?? defaultEnd} />
        <button type="submit" className="btn">Search</button>
      </form>
      {!directoryAvailable ? <Unavailable>Unable to load the project directory. Refresh to retry.</Unavailable>
        : projectRows.length === 0 ? <Empty>{total === 0 ? 'No matching projects found.' : 'There are no projects on this page. Return to the first page.'}</Empty>
        : <div className="panel mt-5 overflow-x-auto"><table className="w-full text-sm text-left">
          <thead className="border-b border-slate-200"><tr>{['Project', 'Author', 'Status', 'Stage', 'Payment plan', 'Finance'].map((h) => <th key={h} scope="col" className="p-3 whitespace-nowrap font-semibold">{h}</th>)}</tr></thead>
          <tbody>{projectRows.map((p, i) => <tr key={id(p.project_id) ?? `project-${i}`} className="border-b border-slate-100 last:border-0">
            <th scope="row" className="p-3 font-medium min-w-[160px]">{name(p.title, 'Unnamed project')}</th><td className="p-3">{name(p.author_name, 'Unnamed author')}</td><td className="p-3">{label(p.status)}</td><td className="p-3">{label(p.stage)}</td><td className="p-3">{p.payment_plan_configured === true ? 'Configured' : p.payment_plan_configured === false ? 'Not configured' : 'Unavailable'}</td><td className="p-3 whitespace-nowrap"><FinancialProjectLink projectId={p.project_id}>View finances</FinancialProjectLink></td>
          </tr>)}</tbody>
        </table></div>}
      {directoryAvailable && <div className="flex flex-wrap items-center justify-between gap-4 mt-5 text-sm">
        <p className="text-slate-600">{count(total)} matching projects · Page {page} of {lastPage}</p>
        <nav className="flex flex-wrap gap-4" aria-label="Directory pagination">
          {page > 1 && <Link href={directoryHref(1)} className={linkClass}>First page</Link>}
          {page > 1 && <Link href={directoryHref(page - 1)} className={linkClass}>Previous</Link>}
          {page < lastPage && <Link href={directoryHref(page + 1)} className={linkClass}>Next</Link>}
        </nav>
      </div>}
    </section>
    <p className="text-sm text-slate-500 mt-10">{reportAvailable ? `Report calculated ${showDate(report.calculated_at)} (UTC). ` : ''}This overview reports platform invoice and payment records, not bank statements, net profit or tax accounts.</p>
  </main>;
}
