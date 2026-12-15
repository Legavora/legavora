import Link from 'next/link';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { currentUser } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

const base = '/admin/finance';
const linkClass = 'text-sm font-semibold underline text-[#a67c36]';
const inputClass = 'block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 mt-2';
type Data = Record<string, unknown>;
type Query = Record<string, string | string[] | undefined>;
type Metric = { label: string; value: string; note?: string };

function record(value: unknown): Data {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Data : {};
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
function percent(value: unknown): string {
  if ((typeof value !== 'number' && typeof value !== 'string') || (typeof value === 'string' && !/^\d+(\.\d{1,2})?$/.test(value))) return 'Unavailable';
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? `${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}%` : 'Unavailable';
}
function showDate(value: unknown, fallback = 'Not scheduled'): string {
  if (typeof value !== 'string') return fallback;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }) : 'Unavailable';
}
function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '0001-01-01') return false;
  const d = new Date(value + 'T00:00:00Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value;
}
function field(data: FormData, key: string): string {
  const value = data.get(key);
  return typeof value === 'string' ? value.trim() : '';
}
// Convert explicit dollar input into integer cents without floating-point multiplication.
function parseCents(input: string): number | null {
  if (!/^\d{1,14}(\.\d{1,2})?$/.test(input)) return null;
  const [whole, fraction = ''] = input.split('.');
  const cents = Number(whole + fraction.padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}
function phaseCount(value: unknown): number | null {
  return typeof value === 'string' && /^\d{1,2}$/.test(value) && Number(value) >= 1 && Number(value) <= 50 ? Number(value) : null;
}
function metricGrid(items: Metric[]) {
  return <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mt-5">{items.map((m) => <div className="panel min-w-0" key={m.label}><dt className="text-sm text-slate-600">{m.label}</dt><dd className="text-2xl font-semibold mt-3 tabular-nums break-words">{m.value}{m.note && <span className="block text-sm font-normal text-slate-500 mt-2">{m.note}</span>}</dd></div>)}</dl>;
}
function notice(message: string, error = false) {
  return <div className={`panel mt-5 ${error ? 'text-red-700' : 'text-slate-600'}`} role={error ? 'alert' : 'status'}>{message}</div>;
}
function pathFor(projectId: string) { return `${base}/projects/${projectId}`; }
function finish(projectId: string, result: string, phases?: number): never {
  const q = new URLSearchParams({ result });
  if (phases) q.set('phases', String(phases));
  redirect(`${pathFor(projectId)}?${q.toString()}`);
}
function rpcFailure(error: { code?: string } | null): string {
  switch (error?.code) {
    case '42501': return 'denied';
    case '23505': case '40001': case '40P01': return 'conflict';
    case '22023': case '22007': case '22008': case '23514': return 'rejected';
    default: return 'unavailable';
  }
}
async function actionContext(projectId: string) {
  const { db, user } = await currentUser();
  if (!user) redirect('/login');
  const { data: profile, error } = await db.from('profiles').select('role').eq('id', user.id).single();
  if (error || profile?.role !== 'admin') redirect('/dashboard');
  const { data, error: optionsError } = await db.rpc('get_financial_project_options', { p_project_id: projectId });
  const options = record(data);
  if (optionsError || options.project_id !== projectId || options.can_manage_financial_records !== true) finish(projectId, 'denied');
  return { db, options };
}
function reconciliationValid(report: Data, projectId: string): boolean {
  return report.calculation_version === '1.0' && report.project_id === projectId && report.currency === 'USD'
    && typeof report.payment_plan_configured === 'boolean' && Array.isArray(record(report.project_invoices).invoices)
    && typeof record(report.unallocated_project_invoices).active_count === 'number'
    && (report.payment_plan_configured === false || (uuid(report.payment_plan_id) !== null && Array.isArray(record(report.payment_plan).milestones)));
}
async function milestoneContext(projectId: string, milestoneId: string) {
  const { db, options } = await actionContext(projectId);
  const { data, error } = await db.rpc('get_project_financial_reconciliation', { p_project_id: projectId });
  const report = record(data);
  if (error || !reconciliationValid(report, projectId) || report.payment_plan_configured !== true
      || options.payment_plan_id !== report.payment_plan_id || report.agreement_current !== true || report.schedule_total_matches !== true) finish(projectId, 'rejected');
  const milestone = records(record(report.payment_plan).milestones).find((row) => uuid(row.milestone_id) === milestoneId);
  if (!milestone || milestone.financial_state !== 'unissued' || milestone.invoice_id !== null) finish(projectId, 'conflict');
  return { db, options, report, milestone };
}
function refresh(projectId: string) {
  revalidatePath(base);
  revalidatePath(pathFor(projectId));
  revalidatePath('/dashboard/finance');
  revalidatePath(`/dashboard/projects/${projectId}`);
}
const messages: Record<string, { text: string; error: boolean }> = {
  'plan-created': { text: 'Payment plan creation completed. Review the recorded agreement and payment phases below.', error: false },
  'invoice-issued': { text: 'Milestone invoice issuance completed. Confirm the invoice number and pending status below.', error: false },
  'invoice-allocated': { text: 'Existing invoice allocation completed. Review the linked milestone and payment evidence below.', error: false },
  invalid: { text: 'Check the required fields, confirmation, dates and amounts. Milestone amounts must add up exactly to the agreed investment. Re-enter the details before submitting.', error: true },
  denied: { text: 'The financial operation is unavailable or not authorized for this account.', error: true },
  rejected: { text: 'The database rejected the operation. Review the current accepted agreement, schedule and invoice reconciliation before trying again.', error: true },
  conflict: { text: 'The records may have changed or already been allocated. Review the current project records before making another request.', error: true },
  unavailable: { text: 'The operation could not be confirmed. Refresh and inspect the current financial records before retrying.', error: true },
};

export default async function ProjectFinancialManagementPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Query> }) {
  const { db, user } = await currentUser();
  if (!user) redirect('/login');
  const { data: profile, error: profileError } = await db.from('profiles').select('role').eq('id', user.id).single();
  if (profileError || !profile || !['admin', 'manager'].includes(profile.role)) redirect('/dashboard');
  const projectId = uuid((await params).id);
  if (!projectId) redirect(base);
  const query = await searchParams;
  const phases = phaseCount(query.phases) ?? 1;
  const resultCode = typeof query.result === 'string' && Object.prototype.hasOwnProperty.call(messages, query.result) ? query.result : '';
  const [optionsResult, reportResult] = await Promise.all([
    db.rpc('get_financial_project_options', { p_project_id: projectId }),
    db.rpc('get_project_financial_reconciliation', { p_project_id: projectId }),
  ]);
  const options = record(optionsResult.data);
  const report = record(reportResult.data);
  const optionsAvailable = !optionsResult.error && options.project_id === projectId && Array.isArray(options.accepted_agreements) && Array.isArray(options.unallocated_eligible_invoices);
  const reportAvailable = !reportResult.error && reconciliationValid(report, projectId);
  const consistentPlan = optionsAvailable && reportAvailable && options.payment_plan_id === report.payment_plan_id;
  const canManage = consistentPlan && profile.role === 'admin' && options.can_manage_financial_records === true;
  const agreements = records(options.accepted_agreements);
  const eligibleInvoices = records(options.unallocated_eligible_invoices);
  const plan = record(report.payment_plan);
  const invoices = record(report.project_invoices);
  const unallocated = record(report.unallocated_project_invoices);
  const invoiceRows = records(invoices.invoices);
  const milestoneRows = records(plan.milestones);
  const allUsd = invoiceRows.every((row) => row.currency === 'USD');
  const invoiceMoney = (value: unknown) => allUsd ? money(value) : 'Review currencies';
  const hasPlan = reportAvailable && report.payment_plan_configured === true;
  const allowMilestoneActions = canManage && hasPlan && report.agreement_current === true && report.schedule_total_matches === true;
  const unallocatedCount = integer(unallocated.active_count);

  async function createPlan(form: FormData) {
    'use server';
    // Every submission rechecks authentication, administrator role and current eligibility.
    const { db: actionDb, options: current } = await actionContext(projectId!);
    const n = phaseCount(field(form, 'phase_count'));
    const contractId = uuid(field(form, 'contract_version_id'));
    const total = parseCents(field(form, 'total_usd'));
    if (n === null || !contractId || total === null || field(form, 'confirm') !== 'yes') finish(projectId!, 'invalid', n ?? undefined);
    if (current.can_create_payment_plan !== true || current.payment_plan_id !== null || !records(current.accepted_agreements).some((a) => uuid(a.contract_version_id) === contractId)) finish(projectId!, 'rejected', n);
    const milestones: { phase_name: string; amount_cents: number; due_date: string | null }[] = [];
    let sum = 0;
    for (let i = 1; i <= n; i++) {
      const phase = field(form, `phase_${i}_name`);
      const amount = parseCents(field(form, `phase_${i}_amount`));
      const due = field(form, `phase_${i}_due`);
      if (!phase || Array.from(phase).length > 250 || amount === null || (due && !validDate(due)) || amount > total - sum) finish(projectId!, 'invalid', n);
      sum += amount;
      milestones.push({ phase_name: phase, amount_cents: amount, due_date: due || null });
    }
    if (sum !== total) finish(projectId!, 'invalid', n);
    const { data, error } = await actionDb.rpc('create_project_payment_plan', { p_project_id: projectId, p_contract_version_id: contractId, p_total_amount_cents: total, p_milestones: milestones, p_terms_confirmed: true });
    if (error) finish(projectId!, rpcFailure(error), n);
    if (record(data).project_id !== projectId || !uuid(record(data).payment_plan_id)) finish(projectId!, 'unavailable', n);
    refresh(projectId!);
    finish(projectId!, 'plan-created');
  }
  async function allocateInvoice(form: FormData) {
    'use server';
    const milestoneId = uuid(field(form, 'milestone_id'));
    const invoiceId = uuid(field(form, 'invoice_id'));
    if (!milestoneId || !invoiceId || field(form, 'confirm') !== 'yes') finish(projectId!, 'invalid');
    const { db: actionDb, options: current, milestone } = await milestoneContext(projectId!, milestoneId);
    const amount = integer(milestone.amount_cents);
    if (amount === null || !records(current.unallocated_eligible_invoices).some((i) => uuid(i.invoice_id) === invoiceId && i.currency === 'USD' && integer(i.amount_cents) === amount)) finish(projectId!, 'rejected');
    const { data, error } = await actionDb.rpc('allocate_existing_payment_milestone_invoice', { p_milestone_id: milestoneId, p_invoice_id: invoiceId, p_allocation_confirmed: true });
    if (error) finish(projectId!, rpcFailure(error));
    if (uuid(record(data).invoice_id) !== invoiceId || uuid(record(data).milestone_id) !== milestoneId) finish(projectId!, 'unavailable');
    refresh(projectId!);
    finish(projectId!, 'invoice-allocated');
  }
  async function issueInvoice(form: FormData) {
    'use server';
    const milestoneId = uuid(field(form, 'milestone_id'));
    if (!milestoneId || field(form, 'confirm') !== 'yes') finish(projectId!, 'invalid');
    const { db: actionDb, report: current } = await milestoneContext(projectId!, milestoneId);
    if (integer(record(current.unallocated_project_invoices).active_count) !== 0) finish(projectId!, 'rejected');
    const { data, error } = await actionDb.rpc('issue_payment_milestone_invoice', { p_milestone_id: milestoneId, p_issue_confirmed: true });
    if (error) finish(projectId!, rpcFailure(error));
    if (!uuid(record(data).invoice_id) || uuid(record(data).milestone_id) !== milestoneId) finish(projectId!, 'unavailable');
    refresh(projectId!);
    finish(projectId!, 'invoice-issued');
  }

  return <main className="max-w-7xl mx-auto px-5 py-16">
    <p className="eyebrow">LEGAVORA OPERATIONS</p><h1 className="heading text-4xl mt-3">Project Financial Management</h1>
    {optionsAvailable && <><h2 className="font-serif text-2xl mt-4">{name(options.project_title, 'Unnamed project')}</h2><p className="text-sm text-slate-600 mt-2">{label(options.project_status)} · {label(options.project_stage)} · USD</p></>}
    <nav className="flex flex-wrap gap-4 mt-6" aria-label="Project finance navigation"><Link href={base} className={linkClass}>Financial Management</Link><Link href={`/admin/projects/${projectId}`} className={linkClass}>Open operational project</Link><Link href={pathFor(projectId)} className={linkClass}>Refresh financial records</Link></nav>
    {profile.role === 'manager' && <p className="mt-5 text-sm text-slate-600">Manager access is read-only. An administrator must create payment plans, allocate invoices or issue new invoices.</p>}
    {resultCode && notice(messages[resultCode].text, messages[resultCode].error)}
    {!optionsAvailable && notice('Project details are unavailable. Financial changes are disabled.', true)}
    {!reportAvailable ? notice('Unable to load financial reconciliation. No balances have been estimated and changes are disabled.', true) : <>
      {!consistentPlan && notice('Project records could not be matched to the current payment plan. Refresh before making any financial changes.', true)}
      <section className="mt-10" aria-labelledby="agreement-heading">
        <h2 className="heading text-3xl" id="agreement-heading">Project investment</h2>
        <p className="text-sm text-slate-600 mt-2">As of {showDate(report.as_of_date, 'Unavailable')} (UTC). Only verified allocated payments reduce the agreed balance.</p>
        {!hasPlan ? notice('No payment plan has been configured. The agreed investment and remaining balance are not available; existing invoices are shown separately.') : <>
          {report.agreement_current !== true && notice('The recorded agreement requires management review. The balance and invoice actions are unavailable until the agreement is reconciled.', true)}
          {report.schedule_total_matches !== true && notice('The recorded schedule does not match the agreed investment. Invoice actions are disabled.', true)}
          {metricGrid([
            { label: 'Agreed investment', value: money(plan.agreed_investment_cents) },
            { label: 'Verified allocated payments', value: money(plan.verified_paid_cents) },
            { label: 'Remaining agreed balance', value: money(plan.remaining_agreed_cents) },
            { label: 'Verified payment percentage', value: percent(plan.verified_payment_percentage) },
            { label: 'Pending allocated invoices', value: money(plan.pending_invoiced_cents) },
            { label: 'Unissued payment milestones', value: money(plan.unissued_cents) },
            { label: 'Overdue pending invoices', value: money(plan.overdue_pending_invoice_cents) },
            { label: 'Overdue unissued milestones', value: money(plan.overdue_unissued_milestone_cents) },
          ])}
          {percent(plan.verified_payment_percentage) !== 'Unavailable' && <div className="mt-5 h-2 rounded-full bg-slate-200 overflow-hidden" role="progressbar" aria-label="Verified payment percentage" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Number(plan.verified_payment_percentage)}><div className="h-full bg-[#a67c36]" style={{ width: `${Number(plan.verified_payment_percentage)}%` }} /></div>}
          <p className="text-sm text-slate-600 mt-4">Agreement: {name(report.contract_version_id)}. Payment plan: {name(report.payment_plan_id)}.</p>
          {report.requires_financial_review === true && notice('Financial review is required. Inspect the payment phases and invoice evidence below.', true)}
        </>}
      </section>
      {!hasPlan && canManage && <section className="panel mt-10" aria-labelledby="create-heading">
        <h2 className="font-serif text-2xl" id="create-heading">Create a payment plan</h2>
        {options.can_create_payment_plan !== true ? <p className="mt-3 text-slate-600">A matching, current accepted commercial agreement and an eligible open project are required. Do not create a plan until the agreement is confirmed.</p> : <>
          <p className="mt-3 text-sm text-slate-600">Enter the exact terms of the accepted agreement. Creating a plan records the schedule; it does not issue an invoice or collect payment. The approved schedule cannot be edited from this screen.</p>
          <form action={pathFor(projectId)} method="get" className="flex flex-wrap gap-3 items-end mt-5"><label className="text-sm font-medium">Number of payment phases<input className={inputClass} type="number" name="phases" min={1} max={50} step={1} defaultValue={phases} required /></label><button className="btn" type="submit">Set phase count</button></form>
          <p className="text-xs text-slate-500 mt-2">Set the number of phases before entering agreement details. Changing the count reloads this form.</p>
          <form action={createPlan} className="mt-6 space-y-5">
            <input type="hidden" name="phase_count" value={phases} />
            <label className="block text-sm font-medium">Accepted agreement<select className={inputClass} name="contract_version_id" required defaultValue=""><option value="" disabled>Select the accepted agreement</option>{agreements.filter((a) => uuid(a.contract_version_id)).map((a) => <option key={String(a.contract_version_id)} value={String(a.contract_version_id)}>{name(a.title, 'Commercial agreement')} · {label(a.contract_type)} · v{count(a.version_number)} · accepted {showDate(a.accepted_at, 'Unavailable')}</option>)}</select></label>
            <label className="block text-sm font-medium">Agreed total investment (USD)<input className={inputClass} type="text" inputMode="decimal" name="total_usd" placeholder="0.00" maxLength={17} pattern="[0-9]{1,14}([.][0-9]{1,2})?" required /></label>
            <div className="space-y-4">{Array.from({ length: phases }, (_, index) => index + 1).map((i) => <fieldset key={i} className="rounded-lg border border-slate-200 p-4"><legend className="font-semibold text-sm px-2">Payment phase {i}</legend><div className="grid gap-4 md:grid-cols-3"><label className="text-sm font-medium">Phase name<input className={inputClass} name={`phase_${i}_name`} maxLength={250} required placeholder="e.g. Initial investment" /></label><label className="text-sm font-medium">Amount (USD)<input className={inputClass} type="text" inputMode="decimal" name={`phase_${i}_amount`} placeholder="0.00" maxLength={17} pattern="[0-9]{1,14}([.][0-9]{1,2})?" required /></label><label className="text-sm font-medium">Due date (optional)<input className={inputClass} type="date" name={`phase_${i}_due`} /></label></div></fieldset>)}</div>
            <label className="flex items-start gap-3 text-sm"><input type="checkbox" name="confirm" value="yes" required className="mt-1" /><span>I confirm the selected agreement, exact total investment, phase amounts, and due dates match the accepted commercial terms.</span></label>
            <button className="btn" type="submit">Create confirmed payment plan</button>
          </form>
        </>}
      </section>}
      {hasPlan && <section className="mt-12" aria-labelledby="milestones-heading">
        <h2 id="milestones-heading" className="heading text-3xl">Payment milestones</h2>
        <p className="text-sm text-slate-600 mt-2">Invoice issuance creates a real pending invoice and may send the normal author notification. Allocation links a matching existing invoice without changing its payment status.</p>
        {unallocatedCount !== null && unallocatedCount > 0 && notice('Existing active project invoices must be reconciled before a new milestone invoice can be issued.', true)}
        {milestoneRows.length === 0 ? notice('No payment milestones returned.', true) : <div className="grid gap-4 mt-5">{milestoneRows.map((m, i) => {
          const milestoneId = uuid(m.milestone_id);
          const amount = integer(m.amount_cents);
          const matches = amount === null ? [] : eligibleInvoices.filter((invoice) => uuid(invoice.invoice_id) && invoice.currency === 'USD' && integer(invoice.amount_cents) === amount);
          const unissued = m.financial_state === 'unissued' && m.invoice_id === null;
          return <article className="panel" key={milestoneId ?? `milestone-${i}`}>
            <div className="flex flex-wrap justify-between gap-4"><div><h3 className="font-serif text-xl">Phase {count(m.phase_number)}: {name(m.phase_name, 'Unnamed payment phase')}</h3><p className="text-2xl font-semibold mt-3 tabular-nums">{money(m.amount_cents)}</p></div><div><p className="text-sm font-semibold">{label(m.financial_state)}</p><p className="text-sm text-slate-600 mt-2">Planned due: {showDate(m.planned_due_date)}</p>{uuid(m.invoice_id) && <p className="text-sm text-slate-600 mt-1">Invoice: {name(m.invoice_number)}</p>}</div></div>
            <dl className="grid gap-4 sm:grid-cols-3 text-sm mt-5"><div><dt className="text-slate-500">Invoice due date</dt><dd>{showDate(m.invoice_due_date)}</dd></div><div><dt className="text-slate-500">Payment date</dt><dd>{showDate(m.paid_at, 'Not recorded')}</dd></div><div><dt className="text-slate-500">Payment source</dt><dd>{label(m.payment_source)}</dd></div></dl>
            {(m.review_required === true || m.due_date_differs === true || m.overdue_invoice === true || m.overdue_unissued_phase === true) && <ul className="mt-4 list-disc pl-5 text-sm text-amber-800">{m.review_required === true && <li>Payment or allocation requires review.</li>}{m.due_date_differs === true && <li>Invoice due date differs from the agreed milestone date.</li>}{m.overdue_invoice === true && <li>Pending invoice is overdue.</li>}{m.overdue_unissued_phase === true && <li>Unissued payment milestone is overdue.</li>}</ul>}
            {allowMilestoneActions && milestoneId && unissued && <div className="border-t border-slate-200 mt-6 pt-5 grid gap-5 md:grid-cols-2">
              <div><h4 className="font-semibold">Allocate an existing invoice</h4>{matches.length === 0 ? <p className="text-sm text-slate-600 mt-2">No eligible unallocated invoice with the exact milestone amount is available.</p> : <form action={allocateInvoice} className="space-y-4 mt-3"><input type="hidden" name="milestone_id" value={milestoneId} /><label className="block text-sm">Matching invoice<select className={inputClass} name="invoice_id" required defaultValue=""><option value="" disabled>Select an invoice</option>{matches.map((invoice) => <option key={String(invoice.invoice_id)} value={String(invoice.invoice_id)}>{name(invoice.invoice_number)} · {money(invoice.amount_cents)} · {label(invoice.status)} · due {showDate(invoice.due_date)}</option>)}</select></label><label className="flex items-start gap-3 text-sm"><input type="checkbox" name="confirm" value="yes" required className="mt-1" /><span>I confirm this existing invoice belongs to this exact agreed payment phase.</span></label><button className="btn" type="submit">Allocate invoice</button></form>}</div>
              <div><h4 className="font-semibold">Issue a new invoice</h4>{unallocatedCount !== 0 ? <p className="text-sm text-slate-600 mt-2">Resolve any active unallocated project invoices before issuing another invoice.</p> : <form action={issueInvoice} className="space-y-4 mt-3"><input type="hidden" name="milestone_id" value={milestoneId} /><p className="text-sm">New pending invoice: <strong>{money(m.amount_cents)}</strong>. Due: {showDate(m.planned_due_date)}.</p><label className="flex items-start gap-3 text-sm"><input type="checkbox" name="confirm" value="yes" required className="mt-1" /><span>I authorize issuing this actual invoice for the agreed payment milestone.</span></label><button className="btn" type="submit">Issue milestone invoice</button></form>}</div>
            </div>}
          </article>;
        })}</div>}
      </section>}
      <section className="mt-12" aria-labelledby="invoice-heading">
        <h2 id="invoice-heading" className="heading text-3xl">Project invoices and reconciliation</h2>
        <p className="text-sm text-slate-600 mt-2">These figures cover project invoices, including any not yet allocated to a payment plan. They are not added to the remaining agreed balance.</p>
        {!allUsd && notice('Invoices with inconsistent currencies require review. Mixed-currency amounts are not displayed as USD totals.', true)}
        {metricGrid([
          { label: 'Current pending invoices', value: invoiceMoney(invoices.pending_invoice_cents), note: `${count(invoices.pending_count)} pending` },
          { label: 'Verified paid invoices', value: money(invoices.verified_paid_cents), note: `${count(invoices.verified_paid_count)} verified` },
          { label: 'Recorded paid invoices', value: invoiceMoney(invoices.recorded_paid_cents), note: 'Not necessarily verified' },
          { label: 'Paid evidence review', value: invoiceMoney(invoices.paid_evidence_review_cents) },
          { label: 'Active unallocated invoices', value: count(unallocated.active_count), note: 'Not credited to the payment plan' },
          { label: 'Unallocated verified paid', value: money(unallocated.verified_paid_cents) },
          { label: 'Unallocated pending', value: invoiceMoney(unallocated.pending_cents) },
          { label: 'Invoices requiring review', value: count(invoices.review_invoice_count) },
        ])}
        {invoiceRows.length === 0 ? notice('No project invoice records found.') : <div className="panel overflow-x-auto mt-5"><table className="w-full text-sm text-left"><thead className="border-b border-slate-200"><tr>{['Invoice', 'Amount', 'Status', 'Due', 'Allocation', 'Evidence'].map((h) => <th scope="col" key={h} className="p-3 whitespace-nowrap">{h}</th>)}</tr></thead><tbody>{invoiceRows.map((invoice, i) => <tr key={uuid(invoice.invoice_id) ?? `invoice-${i}`} className="border-b border-slate-100 last:border-0"><th scope="row" className="p-3 font-medium">{name(invoice.invoice_number)}</th><td className="p-3 tabular-nums whitespace-nowrap">{typeof invoice.currency === 'string' ? money(invoice.amount_cents, invoice.currency) : 'Unavailable'}</td><td className="p-3">{label(invoice.status)}{invoice.overdue === true && <span className="block text-amber-800 text-xs">Overdue</span>}</td><td className="p-3 whitespace-nowrap">{showDate(invoice.due_date)}</td><td className="p-3">{uuid(invoice.milestone_id) ? 'Allocated' : invoice.milestone_id === null ? 'Unallocated' : 'Unavailable'}</td><td className="p-3">{invoice.verified_paid === true ? 'Verified paid' : invoice.status === 'paid' ? 'Not verified' : 'Not marked paid'}{invoice.review_required === true && <span className="block text-amber-800 text-xs">Review required</span>}</td></tr>)}</tbody></table></div>}
        <p className="mt-5 text-sm text-slate-600">Payment confirmation and provider settlement continue through the existing invoice workflow. This page does not mark an invoice as paid, replace void/refunded invoices or alter accepted agreements.</p>
      </section>
    </>}
  </main>;
}
