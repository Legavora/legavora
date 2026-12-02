import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft, Headset, ShieldCheck } from 'lucide-react';
import { currentUser } from '@/lib/supabase';
import { SUPPORT_CATEGORY_LABELS, SUPPORT_PRIORITY_LABELS, MANAGEMENT_SUPPORT_STATUS_LABELS, formatSupportDate, type SupportTicket } from '@/lib/support';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Management Support Centre | Legavora' };

export default async function ManagementSupportPage() {
  const { db, user } = await currentUser();
  if (!user) redirect('/login');
  const { data: profile, error: profileError } = await db.from('profiles').select('role').eq('id', user.id).single();
  if (profileError || !profile || !['admin', 'manager'].includes(profile.role)) redirect('/dashboard');

  const active = ['open', 'in_progress', 'awaiting_author'];
  const [ticketsResult, activeResult, unassignedResult, escalatedResult, awaitingResult] = await Promise.all([
    db.from('support_tickets').select('id,ticket_number,author_id,project_id,subject,description,category,priority,status,assigned_to,is_escalated,escalated_at,first_response_at,resolved_at,closed_at,created_at,updated_at,last_activity_at').order('last_activity_at', { ascending: false }).order('id').limit(100),
    db.from('support_tickets').select('id', { count: 'exact', head: true }).in('status', active),
    db.from('support_tickets').select('id', { count: 'exact', head: true }).in('status', active).is('assigned_to', null),
    db.from('support_tickets').select('id', { count: 'exact', head: true }).in('status', active).eq('is_escalated', true),
    db.from('support_tickets').select('id', { count: 'exact', head: true }).in('status', active).is('first_response_at', null),
  ]);
  const tickets = (ticketsResult.data ?? []) as SupportTicket[];
  const metrics = [
    { label: 'Active tickets', result: activeResult },
    { label: 'Unassigned active tickets', result: unassignedResult },
    { label: 'Escalated active tickets', result: escalatedResult },
    { label: 'Awaiting first response', result: awaitingResult },
  ];

  return (
    <main className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:py-14">
        <Link href="/admin" className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900"><ArrowLeft size={18} /> Back to administration</Link>
        <header className="mt-6 rounded-2xl bg-[#10243c] p-6 text-white sm:p-10">
          <div className="flex flex-wrap items-center gap-4">
            <div className="rounded-xl border border-white/20 bg-white/10 p-4 text-[#d4b477]"><Headset size={28} /></div>
            <div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-widest text-[#d4b477]">Legavora operations</p><h1 className="mt-2 text-2xl font-semibold sm:text-3xl">Management Support Centre</h1></div>
          </div>
          <p className="mt-5 max-w-2xl text-sm leading-relaxed text-slate-200">Monitor author enquiries, review support activity and coordinate assistance across publishing operations.</p>
          <p className="mt-5 flex items-center gap-2 text-xs text-slate-200"><ShieldCheck size={16} className="shrink-0 text-[#d4b477]" /> Restricted to authorized administrators and managers</p>
        </header>
        <section aria-label="Support statistics" className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {metrics.map(({label, result}) => <div key={label} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm text-slate-600">{label}</p><p className="mt-3 text-2xl font-semibold text-[#10243c]">{result.error ? 'Unavailable' : result.count ?? 0}</p></div>)}
        </section>
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <h2 className="text-xl font-semibold text-[#10243c]">Support ticket queue</h2>
          <p className="mt-2 text-sm text-slate-600">Recent author support requests, ordered by last activity.</p>
          {ticketsResult.error ? <p role="alert" className="mt-6 rounded-lg bg-red-50 p-4 text-sm text-red-700">Unable to load support tickets. Please refresh the page.</p> : tickets.length === 0 ? <p className="mt-6 rounded-lg bg-slate-50 p-6 text-sm text-slate-600">No support tickets found.</p> : <div className="mt-6 grid gap-4">
            {tickets.map(ticket => <article key={ticket.id} className="min-w-0 rounded-xl border border-slate-200 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><p className="text-xs font-semibold text-slate-500">{ticket.ticket_number}</p><h3 className="mt-2 break-words font-semibold text-[#10243c]">{ticket.subject}</h3></div><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">{MANAGEMENT_SUPPORT_STATUS_LABELS[ticket.status]}</span></div>
              <div className="mt-4 flex flex-wrap gap-2 text-xs"><span className="rounded-full bg-slate-100 px-3 py-1">{SUPPORT_CATEGORY_LABELS[ticket.category]}</span><span className="rounded-full bg-blue-50 px-3 py-1 text-blue-700">{SUPPORT_PRIORITY_LABELS[ticket.priority]} priority</span><span className="rounded-full bg-slate-100 px-3 py-1">{ticket.assigned_to ? 'Assigned' : 'Unassigned'}</span>{ticket.is_escalated && <span className="rounded-full bg-red-50 px-3 py-1 text-red-700">Escalated</span>}</div>
              <p className="mt-4 text-xs text-slate-500">Last activity: {formatSupportDate(ticket.last_activity_at)}</p>
            </article>)}
          </div>}
          <p className="mt-5 text-xs text-slate-500">Showing up to 100 recent tickets. Statistics cover all accessible tickets. Ticket actions and detailed conversations will be added in the next development stages.</p>
        </section>
        <p className="mt-8 text-center text-xs text-slate-500">Legavora Global Services Ltd · Management Support Centre</p>
      </div>
    </main>
  );
}
