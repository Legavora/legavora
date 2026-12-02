import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft, Headset, ShieldCheck } from 'lucide-react';
import { currentUser } from '@/lib/supabase';
import { type SupportTicket } from '@/lib/support';
import ManagementSupportQueue from '@/components/ManagementSupportQueue';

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
  const authorIds = [...new Set(tickets.map(t => t.author_id))];
  const projectIds = [...new Set(tickets.flatMap(t => t.project_id ? [t.project_id] : []))];
  const [authorsResult, projectsResult, staffResult] = await Promise.all([
    authorIds.length ? db.from('profiles').select('id,full_name').in('id', authorIds) : Promise.resolve({ data: [], error: null }),
    projectIds.length ? db.from('projects').select('id,title').in('id', projectIds) : Promise.resolve({ data: [], error: null }),
    db.from('profiles').select('id,full_name').in('role', ['admin', 'manager']).order('full_name').limit(1000),
  ]);
  const authors = (authorsResult.data ?? []).map(a => ({ id: a.id, name: a.full_name?.trim() || 'Registered author' }));
  const projects = (projectsResult.data ?? []).map(p => ({ id: p.id, name: p.title?.trim() || 'Related project' }));
  const staff = (staffResult.data ?? []).map(s => ({ id: s.id, name: s.full_name?.trim() || 'Management personnel' }));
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
        {ticketsResult.error ? (
          <p role="alert" className="mt-6 rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">Unable to load support tickets. Please refresh the page.</p>
        ) : (
          <>
            {(authorsResult.error || projectsResult.error || staffResult.error) && <p role="alert" className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Some author, project or management names could not be loaded. Name searches and assignment filters may be incomplete. Please refresh the queue.</p>}
            <ManagementSupportQueue tickets={tickets} authors={authors} projects={projects} staff={staff} currentUserId={user.id} />
          </>
        )}
        <p className="mt-8 text-center text-xs text-slate-500">Legavora Global Services Ltd · Management Support Centre</p>
      </div>
    </main>
  );
}
