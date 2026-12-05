import Link from 'next/link';
import { redirect, notFound } from 'next/navigation';
import {
  ArrowLeft,
  Headset,
  ShieldCheck,
  MessageCircle,
  UserRound,
  Clock,
  LockKeyhole,
  FolderOpen,
  Ticket,
  History,
} from 'lucide-react';
import { currentUser } from '@/lib/supabase';
import ManagementSupportReply from '@/components/ManagementSupportReply';
import ManagementSupportAssignment from '@/components/ManagementSupportAssignment';
import ManagementSupportClassification from '@/components/ManagementSupportClassification';
import ManagementSupportEscalation from '@/components/ManagementSupportEscalation';
import ManagementSupportStatus from '@/components/ManagementSupportStatus';
import {
  SUPPORT_CATEGORY_LABELS,
  SUPPORT_PRIORITY_LABELS,
  MANAGEMENT_SUPPORT_STATUS_LABELS,
  SUPPORT_STATUS_STYLES,
  SUPPORT_PRIORITY_STYLES,
  formatSupportDate,
  type SupportTicket,
  type SupportTicketMessage,
} from '@/lib/support';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Manage Support Ticket | Legavora',
};

type PageProps = {
  params: Promise<{ ticketId: string }>;
};

export default async function ManagementSupportTicketPage({
  params,
}: PageProps) {
  const { ticketId } = await params;
  const { db, user } = await currentUser();

  if (!user) redirect('/login');

  const { data: profile, error: profileError } = await db
    .from('profiles')
    .select('id,role,full_name')
    .eq('id', user.id)
    .single();

  if (
    profileError ||
    !profile ||
    !['admin', 'manager'].includes(profile.role)
  ) {
    redirect('/dashboard');
  }

  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      ticketId
    )
  ) {
    notFound();
  }

  const ticketResult = await db
    .from('support_tickets')
    .select(
      'id,ticket_number,author_id,project_id,subject,description,category,priority,status,assigned_to,is_escalated,escalated_at,first_response_at,resolved_at,closed_at,created_at,updated_at,last_activity_at'
    )
    .eq('id', ticketId)
    .maybeSingle();

  if (ticketResult.error) {
    return (
      <main className="mx-auto max-w-7xl px-4 py-12">
        <Link
          href="/admin/support"
          className="text-sm font-medium text-slate-600"
        >
          Back to support centre
        </Link>
        <div
          role="alert"
          className="mt-6 rounded-xl border border-red-200 bg-red-50 p-6 text-red-700"
        >
          Unable to load this support ticket. Please refresh the page.
        </div>
      </main>
    );
  }

  if (!ticketResult.data) notFound();

  const ticket = ticketResult.data as SupportTicket;

  const [
    messagesResult,
    authorResult,
    projectResult,
    assigneeResult,
    eventsResult,
    managementResult,
  ] = await Promise.all([
    db
      .from('support_ticket_messages')
      .select(
        'id,ticket_id,sender_id,sender_role,message,visibility,created_at'
      )
      .eq('ticket_id', ticket.id)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(200),

    db
      .from('profiles')
      .select('id,full_name')
      .eq('id', ticket.author_id)
      .maybeSingle(),

    ticket.project_id
      ? db
          .from('projects')
          .select('id,title')
          .eq('id', ticket.project_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),

    ticket.assigned_to
      ? db
          .from('profiles')
          .select('id,full_name,role')
          .eq('id', ticket.assigned_to)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),

    db
      .from('support_ticket_events')
      .select(
        'id,event_type,previous_value,new_value,created_at'
      )
      .eq('ticket_id', ticket.id)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(100),

    db.from('profiles').select('id,full_name,role').in('role', ['admin', 'manager']).order('full_name').order('id'),
  ]);

  const messages = (
    (messagesResult.data ?? []) as SupportTicketMessage[]
  ).slice().reverse();

  const events = eventsResult.data ?? [];
  const managementMembers = (managementResult.data ?? []).filter(
    (member): member is { id: string; full_name: string | null; role: 'admin' | 'manager' } =>
      member.role === 'admin' || member.role === 'manager'
  );

  const authorName = authorResult.error
    ? 'Author information unavailable'
    : authorResult.data?.full_name || 'Registered author';

  const projectName = projectResult.error
    ? 'Project information unavailable'
    : projectResult.data?.title ||
      (ticket.project_id
        ? 'Project unavailable'
        : 'No specific project');

  const assigneeName = assigneeResult.error
    ? 'Assignment information unavailable'
    : assigneeResult.data?.full_name ||
      (ticket.assigned_to
        ? 'Assigned management personnel'
        : 'Unassigned');

  const eventLabels: Record<string, string> = {
    ticket_created: 'Support ticket created',
    author_replied: 'Author replied',
    management_replied: 'Management responded',
    internal_note_added: 'Internal note added',
    assigned: 'Ticket assigned',
    reassigned: 'Ticket reassigned',
    unassigned: 'Ticket unassigned',
    status_changed: 'Status updated',
    priority_changed: 'Priority updated',
    category_changed: 'Category updated',
    escalated: 'Ticket escalated',
    de_escalated: 'Escalation cleared',
    ticket_resolved: 'Ticket resolved',
    ticket_reopened: 'Ticket reopened',
    ticket_closed: 'Ticket closed',
  };

  return (
    <main className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:py-14">

        <Link
          href="/admin/support"
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft size={18} />
          Back to management support centre
        </Link>

        <header className="mt-6 rounded-2xl bg-[#10243c] p-6 text-white shadow-sm sm:p-10">

          <div className="flex flex-wrap items-center gap-4">
            <div className="rounded-xl border border-white/20 bg-white/10 p-4 text-[#d4b477]">
              <Headset size={28} />
            </div>

            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-widest text-[#d4b477]">
                Management support workspace
              </p>

              <p className="mt-2 text-sm text-slate-300">
                {ticket.ticket_number}
              </p>
            </div>
          </div>

          <h1 className="mt-6 break-words text-2xl font-semibold sm:text-3xl">
            {ticket.subject}
          </h1>

          <div className="mt-5 flex flex-wrap gap-2">

            <span className={`rounded-full px-3 py-1.5 text-xs font-medium ${SUPPORT_STATUS_STYLES[ticket.status]}`}>
              {MANAGEMENT_SUPPORT_STATUS_LABELS[ticket.status]}
            </span>

            <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs text-slate-200">
              {SUPPORT_CATEGORY_LABELS[ticket.category]}
            </span>

            <span className={`rounded-full px-3 py-1.5 text-xs font-medium ${SUPPORT_PRIORITY_STYLES[ticket.priority]}`}>
              {SUPPORT_PRIORITY_LABELS[ticket.priority]} priority
            </span>

            {ticket.is_escalated && (
              <span className="rounded-full bg-red-100 px-3 py-1.5 text-xs font-semibold text-red-700">
                Escalated
              </span>
            )}

          </div>

          <p className="mt-6 flex items-start gap-2 text-xs text-slate-200">
            <ShieldCheck
              size={17}
              className="shrink-0 text-[#d4b477]"
            />
            Restricted to authorized administrators and managers.
          </p>

        </header>

        <div className="mt-6 grid min-w-0 gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">

          <div className="min-w-0 space-y-6">

            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">

              <div className="border-b border-slate-200 p-5 sm:p-7">
                <div className="flex items-start gap-4">

                  <div className="rounded-xl bg-slate-100 p-3 text-[#10243c]">
                    <MessageCircle size={24} />
                  </div>

                  <div className="min-w-0">
                    <h2 className="text-xl font-semibold text-[#10243c]">
                      Support conversation
                    </h2>

                    <p className="mt-2 text-sm leading-relaxed text-slate-600">
                      Review the original author request and subsequent communication.
                    </p>
                  </div>

                </div>
              </div>

              <div className="flex items-start gap-3 border-b border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
                <LockKeyhole size={18} className="shrink-0" />
                Internal notes are confidential and must remain separate from author-visible communication.
              </div>

              <div className="space-y-7 p-5 sm:p-7">

                <article className="min-w-0">

                  <div className="flex items-start gap-3">
                    <div className="shrink-0 rounded-full bg-[#10243c] p-3 text-white">
                      <UserRound size={20} />
                    </div>

                    <div className="min-w-0">
                      <p className="break-words font-semibold text-[#10243c]">
                        {authorName}
                      </p>

                      <p className="mt-1 text-xs text-slate-500">
                        Original request · {formatSupportDate(ticket.created_at)}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 whitespace-pre-wrap break-words rounded-xl border border-slate-200 bg-slate-50 p-5 text-sm leading-relaxed text-slate-700 [overflow-wrap:anywhere]">
                    {ticket.description}
                  </div>

                </article>

                {messagesResult.error ? (
                  <p
                    role="alert"
                    className="rounded-xl bg-red-50 p-4 text-sm text-red-700"
                  >
                    Unable to load conversation messages. Please refresh the page.
                  </p>
                ) : (
                  <>
                    {messages.length === 0 && (
                      <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
                        No follow-up messages have been added.
                      </p>
                    )}

                    {messages.map((message) => {
                      const internal =
                        message.visibility === 'internal';

                      const sender =
                        message.sender_role === 'author'
                          ? authorName
                          : message.sender_id === user.id
                            ? 'You'
                            : 'Legavora Management';

                      return (
                        <article
                          key={message.id}
                          className="min-w-0"
                        >

                          <div className="flex items-start gap-3">

                            <div className={`shrink-0 rounded-full p-3 ${
                              internal
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-[#10243c] text-white'
                            }`}>
                              {internal ? (
                                <LockKeyhole size={20} />
                              ) : (
                                <UserRound size={20} />
                              )}
                            </div>

                            <div className="min-w-0">
                              <p className="break-words font-semibold text-[#10243c]">
                                {sender}
                              </p>

                              <p className="mt-1 text-xs text-slate-500">
                                {formatSupportDate(message.created_at)}
                              </p>

                              <span className={`mt-2 inline-block rounded-full px-3 py-1 text-xs ${
                                internal
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-blue-50 text-blue-700'
                              }`}>
                                {internal
                                  ? 'Confidential internal note'
                                  : 'Author-visible message'}
                              </span>
                            </div>

                          </div>

                          <div className={`mt-4 whitespace-pre-wrap break-words rounded-xl border p-5 text-sm leading-relaxed [overflow-wrap:anywhere] ${
                            internal
                              ? 'border-amber-200 bg-amber-50 text-amber-950'
                              : 'border-slate-200 bg-slate-50 text-slate-700'
                          }`}>
                            {message.message}
                          </div>

                        </article>
                      );
                    })}

                    {messages.length === 200 && (
                      <p className="text-xs text-slate-500">
                        Showing up to the 200 most recent conversation messages.
                      </p>
                    )}
                  </>
                )}

              </div>

              <ManagementSupportReply
                ticketId={ticket.id}
                status={ticket.status}
              />

            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">

              <div className="flex items-center gap-3">
                <History size={23} className="text-[#b89a5e]" />

                <h2 className="text-xl font-semibold text-[#10243c]">
                  Ticket activity history
                </h2>
              </div>

              <p className="mt-2 text-sm text-slate-600">
                Confidential operational record of support activity.
              </p>

              {eventsResult.error ? (
                <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">
                  Unable to load ticket activity history.
                </p>
              ) : events.length === 0 ? (
                <p className="mt-5 text-sm text-slate-500">
                  No activity records available.
                </p>
              ) : (
                <div className="mt-6 space-y-4">
                  {events.map((event) => (
                    <div
                      key={event.id}
                      className="rounded-xl border border-slate-200 p-4"
                    >
                      <p className="text-sm font-semibold text-[#10243c]">
                        {eventLabels[event.event_type] ||
                          'Support activity recorded'}
                      </p>

                      <p className="mt-2 text-xs text-slate-500">
                        {formatSupportDate(event.created_at)}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              <p className="mt-5 text-xs text-slate-500">
                Showing up to 100 recent activity records.
              </p>

            </section>

          </div>

          <aside className="min-w-0 space-y-6">
            {managementResult.error ? (
              <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
                Unable to load management personnel. Refresh the page before changing assignments.
              </p>
            ) : (
              <ManagementSupportAssignment
                key={`${ticket.id}:${ticket.assigned_to ?? 'unassigned'}:${ticket.status}`}
                ticketId={ticket.id}
                status={ticket.status}
                assignedTo={ticket.assigned_to}
                currentUserId={user.id}
                members={managementMembers}
              />
            )}

            <ManagementSupportClassification
              key={`${ticket.id}:${ticket.status}:${ticket.category}:${ticket.priority}`}
              ticketId={ticket.id}
              status={ticket.status}
              category={ticket.category}
              priority={ticket.priority}
            />

            <ManagementSupportEscalation
              key={`${ticket.id}:${ticket.status}:${ticket.is_escalated}:${ticket.escalated_at ?? 'none'}`}
              ticketId={ticket.id}
              status={ticket.status}
              isEscalated={ticket.is_escalated}
              escalatedAt={ticket.escalated_at}
            />

            <ManagementSupportStatus
              key={`${ticket.id}:${ticket.status}:${ticket.is_escalated}`}
              ticketId={ticket.id}
              status={ticket.status}
              isEscalated={ticket.is_escalated}
            />

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">

              <div className="flex items-center gap-3">
                <Ticket size={22} className="text-[#b89a5e]" />

                <h2 className="text-lg font-semibold text-[#10243c]">
                  Ticket information
                </h2>
              </div>

              <dl className="mt-6 space-y-5 text-sm">

                <div>
                  <dt className="text-slate-500">Ticket reference</dt>
                  <dd className="mt-1 break-words font-semibold text-[#10243c]">
                    {ticket.ticket_number}
                  </dd>
                </div>

                <div>
                  <dt className="text-slate-500">Author</dt>
                  <dd className="mt-1 break-words font-medium text-slate-800">
                    {authorName}
                  </dd>
                </div>

                <div>
                  <dt className="text-slate-500">Current status</dt>
                  <dd className="mt-2">
                    <span className={`inline-block rounded-full px-3 py-1 text-xs font-medium ${SUPPORT_STATUS_STYLES[ticket.status]}`}>
                      {MANAGEMENT_SUPPORT_STATUS_LABELS[ticket.status]}
                    </span>
                  </dd>
                </div>

                <div>
                  <dt className="text-slate-500">Category</dt>
                  <dd className="mt-1 text-slate-800">
                    {SUPPORT_CATEGORY_LABELS[ticket.category]}
                  </dd>
                </div>

                <div>
                  <dt className="text-slate-500">Priority</dt>
                  <dd className="mt-2">
                    <span className={`inline-block rounded-full px-3 py-1 text-xs font-medium ${SUPPORT_PRIORITY_STYLES[ticket.priority]}`}>
                      {SUPPORT_PRIORITY_LABELS[ticket.priority]}
                    </span>
                  </dd>
                </div>

                <div>
                  <dt className="text-slate-500">Assigned to</dt>
                  <dd className="mt-1 break-words font-medium text-slate-800">
                    {assigneeName}
                  </dd>
                </div>

                <div className="border-t border-slate-200 pt-5">
                  <dt className="flex items-center gap-2 text-slate-500">
                    <FolderOpen size={17} />
                    Related publishing project
                  </dt>

                  <dd className="mt-2 break-words text-slate-800">
                    {projectName}
                  </dd>
                </div>

              </dl>

            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">

              <div className="flex items-center gap-3">
                <Clock size={22} className="text-[#b89a5e]" />

                <h2 className="text-lg font-semibold text-[#10243c]">
                  Ticket timeline
                </h2>
              </div>

              <dl className="mt-6 space-y-5 text-sm">

                <div>
                  <dt className="font-medium text-slate-800">
                    Request submitted
                  </dt>
                  <dd className="mt-1 text-slate-500">
                    {formatSupportDate(ticket.created_at)}
                  </dd>
                </div>

                <div>
                  <dt className="font-medium text-slate-800">
                    First support response
                  </dt>
                  <dd className="mt-1 text-slate-500">
                    {ticket.first_response_at
                      ? formatSupportDate(ticket.first_response_at)
                      : 'Awaiting first response'}
                  </dd>
                </div>

                <div>
                  <dt className="font-medium text-slate-800">
                    Last activity
                  </dt>
                  <dd className="mt-1 text-slate-500">
                    {formatSupportDate(ticket.last_activity_at)}
                  </dd>
                </div>

                {ticket.escalated_at && (
                  <div>
                    <dt className="font-medium text-red-700">
                      Escalated
                    </dt>
                    <dd className="mt-1 text-slate-500">
                      {formatSupportDate(ticket.escalated_at)}
                    </dd>
                  </div>
                )}

                {ticket.resolved_at && (
                  <div>
                    <dt className="font-medium text-emerald-700">
                      Resolved
                    </dt>
                    <dd className="mt-1 text-slate-500">
                      {formatSupportDate(ticket.resolved_at)}
                    </dd>
                  </div>
                )}

                {ticket.closed_at && (
                  <div>
                    <dt className="font-medium text-slate-800">
                      Closed
                    </dt>
                    <dd className="mt-1 text-slate-500">
                      {formatSupportDate(ticket.closed_at)}
                    </dd>
                  </div>
                )}

              </dl>

              <p className="mt-6 border-t border-slate-200 pt-4 text-xs leading-relaxed text-slate-500">
                All dates and times are displayed in Coordinated Universal Time (UTC).
              </p>

            </section>

            <section className="rounded-2xl bg-[#10243c] p-6 text-white">

              <ShieldCheck size={26} className="text-[#d4b477]" />

              <h2 className="mt-4 text-lg font-semibold">
                Management responsibility
              </h2>

              <p className="mt-3 text-sm leading-relaxed text-slate-300">
                Handle author enquiries professionally, protect confidential information and maintain an accurate support record.
              </p>

              <p className="mt-4 text-xs leading-relaxed text-[#d4b477]">
                Legavora Global Services Ltd
              </p>

            </section>

          </aside>

        </div>

        <p className="mt-10 text-center text-xs text-slate-500">
          Legavora Global Services Ltd · Management Support Centre
        </p>

      </div>
    </main>
  );
}
