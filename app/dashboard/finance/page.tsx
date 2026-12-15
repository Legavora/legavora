import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

const route = '/dashboard/finance';
const linkClass = 'text-sm font-semibold underline text-[#a67c36]';
type Data = Record<string, unknown>;
type Query = Record<string, string | string[] | undefined>;
type Metric = { label: string; value: string; note?: string };

function record(value: unknown): Data {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Data : {};
}
function records(value: unknown): Data[] { return Array.isArray(value) ? value.map(record) : []; }
function uuid(value: unknown): string | null {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) ? value.toLowerCase() : null;
}
function name(value: unknown, fallback = 'Unavailable'): string {
  return typeof value === 'string' && value.trim() ? value : fallback;
}
function label(value: unknown): string {
  return name(value).replaceAll('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}
function integer(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !/^\d+$/.test(value)) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}
function count(value: unknown): string { const n = integer(value); return n === null ? 'Unavailable' : n.toLocaleString('en-US'); }
function money(value: unknown, currency: unknown = 'USD'): string {
  const n = integer(value);
  if (n === null || typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) return 'Unavailable';
  const digits = String(n).padStart(3, '0');
  return (currency === 'USD' ? '$' : `${currency} `) + digits.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + digits.slice(-2);
}
function percentage(value: unknown): number | null {
  if ((typeof value !== 'number' && typeof value !== 'string') || (typeof value === 'string' && !/^\d+(\.\d{1,2})?$/.test(value))) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
}
function date(value: unknown, fallback = 'Not scheduled'): string {
  if (typeof value !== 'string') return fallback;
  const d = new Date(value);
  return Number.isFinite(d.getTime()) ? d.toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }) : 'Unavailable';
}
function paymentState(value: unknown) {
  switch (value) {
    case 'paid_verified': return 'Payment verified';
    case 'paid_review': case 'under_review': case 'allocation_mismatch': return 'Under review';
    case 'unissued': return 'Invoice not issued';
    case 'pending': return 'Awaiting payment';
    case 'void': return 'Invoice voided';
    case 'refunded': return 'Refunded';
    default: return 'Status unavailable';
  }
}
function invoiceState(invoice: Data): string {
  if (invoice.status === 'paid') return invoice.verified_paid === true ? 'Payment verified' : 'Payment under review';
  if (invoice.status === 'pending') return 'Awaiting payment';
  if (invoice.status === 'void') return 'Voided';
  if (invoice.status === 'refunded') return 'Refunded';
  return 'Status unavailable';
}
function MetricGrid({ items }: { items: Metric[] }) {
  return <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mt-5">{items.map((m) => <div className="panel min-w-0" key={m.label}><dt className="text-sm text-slate-600">{m.label}</dt><dd className="text-2xl font-semibold mt-3 tabular-nums break-words">{m.value}{m.note && <span className="block text-sm font-normal text-slate-500 mt-2">{m.note}</span>}</dd></div>)}</dl>;
}
function Notice({ children, error = false }: { children: string; error?: boolean }) {
  return <p className={`panel mt-5 ${error ? 'text-red-700' : 'text-slate-600'}`} role={error ? 'alert' : 'status'}>{children}</p>;
}
function InvoiceList({ invoices, paymentsEnabled, projectInvoices }: { invoices: Data[]; paymentsEnabled: boolean; projectInvoices: boolean }) {
  if (invoices.length === 0) return <Notice>No invoices have been issued in this section.</Notice>;
  return <div className="grid gap-4 mt-5">{invoices.map((invoice, i) => {
    const invoiceId = uuid(invoice.invoice_id);
    const amount = integer(invoice.amount_cents);
    const currencyAvailable = typeof invoice.currency === 'string' && /^[A-Z]{3}$/.test(invoice.currency);
    const verifiedReceipt = invoice.status === 'paid' && invoice.verified_paid === true && typeof invoice.paid_at === 'string' && Number.isFinite(new Date(invoice.paid_at).getTime());
    const mayPay = invoice.status === 'pending' && invoice.verified_paid === false && invoice.review_required === false && invoice.currency === 'USD' && amount !== null && amount > 0;
    return <article className="panel" key={invoiceId ?? `invoice-${i}`} id={invoiceId ? `invoice-${invoiceId}` : undefined}>
      <div className="flex flex-wrap justify-between gap-4"><div className="min-w-0"><h3 className="font-serif text-xl break-words">{name(invoice.invoice_number, 'Invoice')}</h3><p className="text-sm text-slate-600 mt-2 break-words">{name(invoice.description, 'Publishing service invoice')}</p></div><div><p className="text-2xl font-semibold tabular-nums">{currencyAvailable ? money(invoice.amount_cents, invoice.currency) : 'Amount unavailable'}</p><p className={`text-sm font-semibold mt-2 ${verifiedReceipt ? 'text-green-700' : invoice.review_required === true || (invoice.status === 'paid' && invoice.verified_paid !== true) ? 'text-amber-800' : 'text-slate-700'}`}>{invoiceState(invoice)}</p></div></div>
      <dl className="grid gap-4 sm:grid-cols-3 mt-5 text-sm"><div><dt className="text-slate-500">Payment due date</dt><dd className="mt-1">{date(invoice.due_date)}</dd></div><div><dt className="text-slate-500">Payment date</dt><dd className="mt-1">{verifiedReceipt ? date(invoice.paid_at, 'Unavailable') : 'Not verified'}</dd></div>{projectInvoices && <div><dt className="text-slate-500">Payment plan</dt><dd className="mt-1">{invoice.included_in_payment_plan === true ? 'Included' : invoice.included_in_payment_plan === false ? 'Not included' : 'Unavailable'}</dd></div>}</dl>
      {(invoice.review_required === true || (invoice.status === 'paid' && !verifiedReceipt)) && <p className="text-sm text-amber-800 mt-4">This invoice requires review. Contact the Legavora team if you need assistance.</p>}
      {invoiceId && <div className="flex flex-wrap gap-3 items-center border-t border-slate-200 pt-4 mt-5"><a href={`/api/invoices/download?id=${encodeURIComponent(invoiceId)}&type=invoice`} className="rounded-lg border px-4 py-3 text-sm font-semibold hover:bg-slate-50">Download invoice (PDF)</a>{verifiedReceipt && <a href={`/api/invoices/download?id=${encodeURIComponent(invoiceId)}&type=receipt`} className="rounded-lg border px-4 py-3 text-sm font-semibold hover:bg-slate-50">Download receipt (PDF)</a>}{mayPay && paymentsEnabled && <form method="POST" action="/api/paystack/initialize"><input type="hidden" name="invoice_id" value={invoiceId} /><button type="submit" className="btn">Pay invoice</button></form>}</div>}
      {invoice.status === 'pending' && (!paymentsEnabled || !mayPay) && <p className="text-sm text-slate-600 mt-4">Online payment is not available for this invoice. <Link href="/dashboard/support" className={linkClass}>Contact support</Link> for assistance.</p>}
    </article>;
  })}</div>;
}

export default async function AuthorFinancialDashboardPage({ searchParams }: { searchParams: Promise<Query> }) {
  const { db, user } = await currentUser();
  if (!user) redirect('/login');
  const { data: profile, error: profileError } = await db.from('profiles').select('role').eq('id', user.id).single();
  if (profileError || profile?.role !== 'author') redirect('/dashboard');
  const query = await searchParams;
  const projectSelected = query.project !== undefined;
  const selectedId = uuid(query.project);
  const paymentsEnabled = process.env.PAYMENTS_ENABLED === 'true' && Boolean(user.email);
  // Project ownership is enforced inside the author-scoped RPC, including direct URL access.
  const [overviewResult, selectedResult] = await Promise.all([
    db.rpc('get_my_financial_overview'),
    selectedId ? db.rpc('get_my_project_financial_summary', { p_project_id: selectedId }) : Promise.resolve({ data: null, error: null }),
  ]);
  const overview = record(overviewResult.data);
  const standalone = record(overview.standalone_invoices);
  const projects = records(overview.projects);
  const standaloneInvoices = records(standalone.invoices);
  const overviewAvailable = !overviewResult.error && overview.currency === 'USD' && Array.isArray(overview.projects) && Array.isArray(standalone.invoices) && integer(overview.project_count) !== null;
  const detail = record(selectedResult.data);
  const plan = record(detail.payment_plan);
  const selectedAvailable = selectedId !== null && !selectedResult.error && detail.project_id === selectedId && detail.currency === 'USD'
    && typeof detail.payment_plan_configured === 'boolean' && Array.isArray(detail.invoices)
    && (detail.payment_plan_configured === false || (plan.currency === 'USD' && Array.isArray(plan.milestones)));
  const selectedInvoices = records(detail.invoices);
  const milestones = records(plan.milestones);
  const planConfigured = selectedAvailable && detail.payment_plan_configured === true;
  const planCurrent = planConfigured && plan.agreement_current === true && plan.schedule_total_matches === true;
  const paidPercentage = planCurrent ? percentage(plan.verified_payment_percentage) : null;
  // Do not represent mixed currencies as an aggregate dollar amount.
  const standaloneUSD = standaloneInvoices.every((invoice) => invoice.currency === 'USD');
  const projectUSD = selectedInvoices.every((invoice) => invoice.currency === 'USD');
  const selectedInvoiceIds = new Set(selectedInvoices.map((invoice) => uuid(invoice.invoice_id)).filter((value): value is string => value !== null));

  return <main className="max-w-7xl mx-auto px-5 py-16">
    <p className="eyebrow">LEGAVORA AUTHOR PORTAL</p>
    <h1 className="heading text-4xl mt-3">My Finances</h1>
    <p className="text-slate-600 mt-3">View your agreed publishing investment, payment schedule, invoices and verified payment receipts.</p>
    <nav className="flex flex-wrap gap-4 mt-6" aria-label="Author finance navigation"><Link href="/dashboard" className={linkClass}>Back to Author Dashboard</Link><Link href={route} className={linkClass}>All project finances</Link><Link href="/dashboard/support" className={linkClass}>Payment assistance</Link></nav>

    {projectSelected && <section className="mt-10" aria-labelledby="project-finances-heading">
      {!selectedAvailable ? <><h2 id="project-finances-heading" className="heading text-3xl">Project finances</h2><Notice error>These project financial records are unavailable. Select one of your projects below or contact support.</Notice></> : <>
        <div className="flex flex-wrap items-center justify-between gap-4"><div><h2 id="project-finances-heading" className="heading text-3xl">{name(detail.project_title, 'Project finances')}</h2><p className="text-slate-600 mt-2">Project payment summary · USD</p></div><Link href={`/dashboard/projects/${selectedId}`} className={linkClass}>Open my project</Link></div>
        {!planConfigured ? <Notice>No agreed payment plan is available for this project yet. Your issued project invoices are shown below. No overall project balance has been assumed.</Notice> : <>
          {!planCurrent && <Notice error>Your payment plan is under review. The remaining agreed balance and payment percentage are temporarily unavailable.</Notice>}
          <MetricGrid items={[
            { label: 'Agreed investment', value: money(plan.agreed_investment_cents) },
            { label: 'Verified payments in plan', value: money(plan.verified_paid_cents), note: 'Verified payments allocated to this agreement' },
            { label: 'Remaining agreed balance', value: planCurrent ? money(plan.remaining_agreed_cents) : 'Under review' },
            { label: 'Payment progress', value: paidPercentage === null ? 'Unavailable' : `${paidPercentage.toLocaleString('en-US', { maximumFractionDigits: 2 })}%` },
            { label: 'Pending milestone invoices', value: money(plan.pending_invoiced_cents) },
            { label: 'Payment phases not yet invoiced', value: money(plan.unissued_cents) },
            { label: 'Overdue milestone invoices', value: money(plan.overdue_pending_invoice_cents) },
          ]} />
          {paidPercentage !== null && <div className="mt-5"><div className="flex justify-between text-sm text-slate-600"><span>Verified payment progress</span><span className="tabular-nums">{paidPercentage}%</span></div><div role="progressbar" aria-label="Verified payment progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={paidPercentage} className="mt-2 h-2 rounded-full overflow-hidden bg-slate-200"><div className="h-full bg-[#a67c36]" style={{ width: `${paidPercentage}%` }} /></div></div>}
          <p className="text-sm text-slate-600 mt-4">The remaining agreed balance includes both unpaid invoiced phases and future phases. These figures must not be added together.</p>
          <div className="panel mt-6"><h3 className="font-serif text-2xl">Your payment schedule</h3>{milestones.length === 0 ? <p className="text-slate-600 mt-4">No payment phases are available.</p> : <div className="overflow-x-auto mt-4"><table className="w-full text-left text-sm"><thead className="border-b border-slate-200"><tr>{['Phase', 'Agreed amount', 'Planned due', 'Invoice due', 'Payment status', 'Invoice'].map((h) => <th key={h} scope="col" className="p-3 whitespace-nowrap">{h}</th>)}</tr></thead><tbody>{milestones.map((m, i) => {
            const invoice = uuid(m.invoice_id);
            return <tr className="border-b border-slate-100 last:border-0" key={uuid(m.milestone_id) ?? `phase-${i}`}><th scope="row" className="p-3 font-medium min-w-[150px]">{count(m.phase_number)}. {name(m.phase_name, 'Payment phase')}</th><td className="p-3 tabular-nums whitespace-nowrap">{money(m.amount_cents)}</td><td className="p-3 whitespace-nowrap">{date(m.planned_due_date)}</td><td className="p-3 whitespace-nowrap">{date(m.invoice_due_date)}</td><td className="p-3">{paymentState(m.financial_state)}{m.review_required === true && <span className="block text-amber-800 text-xs">Review required</span>}</td><td className="p-3">{invoice && selectedInvoiceIds.has(invoice) ? <Link href={`#invoice-${invoice}`} className={linkClass}>{name(m.invoice_number, 'View invoice')}</Link> : '—'}</td></tr>;
          })}</tbody></table></div>}</div>
        </>}
        {detail.requires_financial_review === true && <div className="panel mt-5 text-sm text-amber-800" role="status">Some financial records require review. <Link href="/dashboard/support" className={linkClass}>Contact the Legavora team</Link> if you have questions.</div>}
        <section className="mt-10" aria-labelledby="project-invoices-heading"><h3 id="project-invoices-heading" className="heading text-2xl">Project invoices</h3><p className="text-sm text-slate-600 mt-2">All issued invoices for this project. Only payments included in the agreement reduce its remaining balance.</p>
          {!projectUSD && <Notice error>Invoice currencies require review. A combined USD total is not available.</Notice>}
          <MetricGrid items={[
            { label: 'Total pending project invoices', value: projectUSD ? money(detail.pending_project_invoice_cents) : 'Unavailable' },
            { label: 'Total verified project invoice payments', value: projectUSD ? money(detail.verified_project_invoice_cents) : 'Unavailable' },
          ]} />
          <InvoiceList invoices={selectedInvoices} paymentsEnabled={paymentsEnabled} projectInvoices={true} />
        </section>
      </>}
    </section>}

    <section className="mt-12" aria-labelledby="projects-heading"><h2 id="projects-heading" className="heading text-3xl">My publishing projects</h2><p className="text-slate-600 mt-2">Select a project to review its own payment schedule and invoices.</p>
      {!overviewAvailable ? <Notice error>Unable to load your project financial overview. Refresh or contact support.</Notice> : projects.length === 0 ? <Notice>No publishing projects are currently available.</Notice> : <>
        <p className="text-sm text-slate-500 mt-3">Showing {projects.length} of {count(overview.project_count)} projects.{(integer(overview.project_count) ?? 0) > projects.length ? ' Other projects can be opened from your author dashboard when financial navigation is available there.' : ''}</p>
        <div className="grid gap-4 sm:grid-cols-2 mt-5">{projects.map((project, i) => {
          const projectId = uuid(project.project_id);
          const active = projectId !== null && projectId === selectedId;
          return <article key={projectId ?? `project-${i}`} className="panel"><h3 className="font-serif text-xl break-words">{name(project.title, 'Unnamed project')}</h3><p className="text-sm text-slate-600 mt-2">{label(project.status)} · {label(project.stage)}</p><p className="text-sm font-medium mt-3">{project.payment_plan_configured === true ? 'Payment plan available' : project.payment_plan_configured === false ? 'Payment plan not configured' : 'Payment plan unavailable'}</p>{projectId && <Link href={`${route}?project=${encodeURIComponent(projectId)}`} className="btn inline-block mt-5" aria-current={active ? 'page' : undefined}>{active ? 'View selected project' : 'View project finances'}</Link>}</article>;
        })}</div>
      </>}
    </section>

    <section className="mt-12" aria-labelledby="standalone-heading"><h2 id="standalone-heading" className="heading text-3xl">Other invoices and payments</h2><p className="text-slate-600 mt-2">Invoices not linked to a publishing project are listed separately. They do not reduce a project payment plan balance.</p>
      {!overviewAvailable ? <Notice error>Standalone invoice records are unavailable. No payment totals have been estimated.</Notice> : <>
        {!standaloneUSD && <Notice error>These invoices contain different currencies. A combined USD total is not available.</Notice>}
        <MetricGrid items={[
          { label: 'Pending standalone invoices', value: standaloneUSD ? money(standalone.pending_cents) : 'Unavailable' },
          { label: 'Verified standalone payments', value: standaloneUSD ? money(standalone.verified_paid_cents) : 'Unavailable' },
        ]} />
        <InvoiceList invoices={standaloneInvoices} paymentsEnabled={paymentsEnabled} projectInvoices={false} />
      </>}
    </section>
    <section className="panel mt-12"><h2 className="font-serif text-2xl">Questions about a payment?</h2><p className="text-slate-600 mt-3">For help with your agreement, invoice, payment confirmation or missing receipt, contact the Legavora team.</p><Link href="/dashboard/support" className="btn inline-block mt-5">Contact support</Link></section>
  </main>;
}
