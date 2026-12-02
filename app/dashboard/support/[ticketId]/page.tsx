
import Link from "next/link";
import { redirect, notFound } from "next/navigation";

import {
  ArrowLeft,
  Headset,
  ShieldCheck,
  AlertCircle,
  AlertTriangle,
  CalendarDays,
  Clock,
  FolderOpen,
  Ticket,
  CheckCircle2,
  MessageCircle,
  LockKeyhole,
} from "lucide-react";

import { currentUser } from "@/lib/supabase";

import AuthorSupportConversation from
  "@/components/AuthorSupportConversation";

import {
  SUPPORT_CATEGORY_LABELS,
  SUPPORT_PRIORITY_LABELS,
  SUPPORT_PRIORITY_STYLES,
  SUPPORT_STATUS_LABELS,
  SUPPORT_STATUS_STYLES,
  formatSupportDate,
  type SupportTicket,
  type SupportTicketMessage,
} from "@/lib/support";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Support Ticket | Legavora",
  description:
    "View your private support conversation and track the progress of your request.",
};

interface SupportTicketPageProps {
  params: Promise<{
    ticketId: string;
  }>;
}

function SupportPageError({
  title,
  message,
}: {
  title: string;
  message: string;
}) {
  return (
    <main className="mx-auto max-w-4xl px-4 py-12">

      <section
        role="alert"
        className="rounded-2xl border border-red-200 bg-red-50 p-6"
      >

        <AlertCircle className="mb-3 h-6 w-6 text-red-600" />

        <h1 className="text-xl font-semibold text-red-900">
          {title}
        </h1>

        <p className="mt-2 text-sm leading-relaxed text-red-700">
          {message}
        </p>

        <Link
          href="/dashboard/support"
          className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-red-800 underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Return to support centre
        </Link>

      </section>

    </main>
  );
}

export default async function SupportTicketPage({
  params,
}: SupportTicketPageProps) {
  const { db: supabase, user } =
    await currentUser();

  // Verify authentication

  if (!user) {
    redirect("/login");
  }

  // Verify account permissions

  const {
    data: profile,
    error: profileError,
  } = await supabase
    .from("profiles")
    .select("id, role")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || !profile) {
    return (
      <SupportPageError
        title="Unable to verify your account"
        message="We could not verify your account permissions. Please return to the support centre and try again."
      />
    );
  }

  if (
    profile.role === "admin" ||
    profile.role === "manager"
  ) {
    redirect("/admin");
  }

  if (profile.role === "specialist") {
    redirect("/staff");
  }

  if (profile.role !== "author") {
    redirect("/dashboard");
  }

  // Validate ticket identifier

  const { ticketId } = await params;

  const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  if (!uuidPattern.test(ticketId)) {
    notFound();
  }

  // Retrieve only the author's own ticket

  const {
    data: ticketData,
    error: ticketError,
  } = await supabase
    .from("support_tickets")
    .select(
      `
      id,
      ticket_number,
      author_id,
      project_id,
      subject,
      description,
      category,
      priority,
      status,
      assigned_to,
      is_escalated,
      escalated_at,
      first_response_at,
      resolved_at,
      closed_at,
      created_at,
      updated_at,
      last_activity_at
      `
    )
    .eq("id", ticketId)
    .eq("author_id", user.id)
    .maybeSingle();

  if (ticketError) {
    return (
      <SupportPageError
        title="Unable to load support ticket"
        message="Your support request could not be loaded. Please try again shortly."
      />
    );
  }

  // Do not disclose whether another author's
  // support ticket exists.

  if (!ticketData) {
    notFound();
  }

  const ticket = ticketData as SupportTicket;

  // Retrieve public conversation messages only.
  // Internal management notes are never requested.

  const {
    data: messageData,
    error: messageError,
  } = await supabase
    .from("support_ticket_messages")
    .select(
      `
      id,
      ticket_id,
      sender_id,
      sender_role,
      message,
      visibility,
      created_at
      `
    )
    .eq("ticket_id", ticket.id)
    .eq("visibility", "public")
    .order("created_at", {
      ascending: false,
    })
    .order("id", {
      ascending: false,
    })
    .limit(201);

  if (messageError) {
    return (
      <SupportPageError
        title="Unable to load conversation"
        message="Your support conversation could not be retrieved. Please return to the support centre and try again."
      />
    );
  }

  const loadedMessages = (
    messageData ?? []
  ) as SupportTicketMessage[];

  const hasOlderMessages =
    loadedMessages.length > 200;

  const messages = loadedMessages
    .slice(0, 200)
    .reverse();

  // Retrieve the linked project only if it
  // belongs to the authenticated author.

  let projectTitle: string | null = null;

  if (ticket.project_id) {
    const {
      data: project,
      error: projectError,
    } = await supabase
      .from("projects")
      .select("id, title")
      .eq("id", ticket.project_id)
      .eq("author_id", user.id)
      .maybeSingle();

    if (!projectError && project) {
      projectTitle = project.title;
    }
  }

  const isResolved =
    ticket.status === "resolved";

  const isClosed =
    ticket.status === "closed";

  const statusInformation = {
    open:
      "Your support request has been received and is awaiting review.",

    in_progress:
      "Our support team is currently working on your request.",

    awaiting_author:
      "Our support team is awaiting additional information or a response from you.",

    resolved:
      "Our support team has marked your request as resolved.",

    closed:
      "This support request has been closed and remains available for your records.",
  };

  return (
    <main className="min-h-screen bg-slate-50">

      <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">

        {/* Navigation */}

        <Link
          href="/dashboard/support"
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 transition hover:text-slate-950"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to support centre
        </Link>

        {/* Ticket header */}

        <section className="overflow-hidden rounded-2xl bg-[#10243c] p-6 text-white shadow-sm sm:p-10">

          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-4 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 sm:row-span-2">
              <Headset className="h-7 w-7 text-[#d4b477]" />
            </div>

            <div className="min-w-0 self-center">
              <p className="text-xs font-semibold uppercase tracking-widest text-[#d4b477]">
                Support ticket
              </p>
              <p className="mt-1 break-words text-sm font-medium text-slate-300">
                {ticket.ticket_number}
              </p>
            </div>

            <h1 className="col-span-2 min-w-0 break-words text-2xl font-semibold leading-tight [overflow-wrap:anywhere] sm:col-span-1 sm:col-start-2 sm:row-start-2 sm:text-3xl">
              {ticket.subject}
            </h1>

            <span
              className={`col-span-2 w-fit max-w-full break-words rounded-full border px-4 py-2 text-xs font-semibold sm:col-span-1 sm:col-start-3 sm:row-start-1 ${SUPPORT_STATUS_STYLES[ticket.status]}`}
            >
              {SUPPORT_STATUS_LABELS[ticket.status]}
            </span>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">

            <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs text-slate-200">

              {SUPPORT_CATEGORY_LABELS[ticket.category]}

            </span>

            <span
              className={`rounded-full border px-3 py-1.5 text-xs font-medium ${SUPPORT_PRIORITY_STYLES[ticket.priority]}`}
            >

              {SUPPORT_PRIORITY_LABELS[ticket.priority]} priority

            </span>

            {ticket.is_escalated && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/30 bg-amber-300/10 px-3 py-1.5 text-xs font-medium text-amber-200">

                <AlertTriangle className="h-3.5 w-3.5" />

                Escalated

              </span>
            )}

          </div>

          <div className="mt-6 inline-flex items-center gap-2 text-xs text-slate-300">

            <ShieldCheck className="h-4 w-4 text-[#d4b477]" />

            Private and secure support workspace

          </div>

        </section>

        {/* Current ticket status */}

        <section
          className={`flex items-start gap-3 rounded-xl border p-5 ${
            isResolved
              ? "border-emerald-200 bg-emerald-50"
              : isClosed
                ? "border-slate-200 bg-white"
                : "border-blue-100 bg-blue-50"
          }`}
        >

          {isResolved ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
          ) : isClosed ? (
            <LockKeyhole className="mt-0.5 h-5 w-5 shrink-0 text-slate-600" />
          ) : (
            <MessageCircle className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" />
          )}

          <div>

            <h2 className="text-sm font-semibold text-slate-900">

              {SUPPORT_STATUS_LABELS[ticket.status]}

            </h2>

            <p className="mt-1 text-sm leading-relaxed text-slate-600">

              {statusInformation[ticket.status]}

            </p>

          </div>

        </section>

        {/* Escalation information */}

        {ticket.is_escalated && (

          <section className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-5">

            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />

            <div>

              <h2 className="text-sm font-semibold text-amber-900">
                Additional management attention
              </h2>

              <p className="mt-1 text-sm leading-relaxed text-amber-800">
                Your request has been escalated for
                additional review by our management
                team. Updates will appear in your
                support conversation.
              </p>

            </div>

          </section>

        )}

        {/* Conversation and ticket information */}

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">

          <div className="min-w-0 space-y-4">

            {hasOlderMessages && (

              <div
                role="status"
                className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-relaxed text-amber-800"
              >

                Showing the most recent 200 replies.
                Earlier replies are retained in your
                support record but are not currently
                displayed.

              </div>

            )}

            <AuthorSupportConversation
              key={ticket.id}
              ticket={ticket}
              messages={messages}
            />

          </div>

          {/* Ticket information sidebar */}

          <aside className="space-y-5">

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">

              <div className="flex items-center gap-2">

                <Ticket className="h-5 w-5 text-[#b89a60]" />

                <h2 className="font-semibold text-slate-900">
                  Ticket information
                </h2>

              </div>

              <dl className="mt-5 space-y-5">

                <div>

                  <dt className="text-xs font-medium text-slate-500">
                    Ticket reference
                  </dt>

                  <dd className="mt-1 break-words text-sm font-semibold text-slate-900">
                    {ticket.ticket_number}
                  </dd>

                </div>

                <div>

                  <dt className="text-xs font-medium text-slate-500">
                    Category
                  </dt>

                  <dd className="mt-1 text-sm text-slate-800">
                    {SUPPORT_CATEGORY_LABELS[ticket.category]}
                  </dd>

                </div>

                <div>

                  <dt className="text-xs font-medium text-slate-500">
                    Priority
                  </dt>

                  <dd className="mt-2">

                    <span
                      className={`rounded-full border px-3 py-1 text-xs font-medium ${SUPPORT_PRIORITY_STYLES[ticket.priority]}`}
                    >

                      {SUPPORT_PRIORITY_LABELS[ticket.priority]}

                    </span>

                  </dd>

                </div>

                <div>

                  <dt className="text-xs font-medium text-slate-500">
                    Current status
                  </dt>

                  <dd className="mt-2">

                    <span
                      className={`rounded-full border px-3 py-1 text-xs font-medium ${SUPPORT_STATUS_STYLES[ticket.status]}`}
                    >

                      {SUPPORT_STATUS_LABELS[ticket.status]}

                    </span>

                  </dd>

                </div>

                <div className="border-t border-slate-100 pt-4">

                  <dt className="flex items-center gap-2 text-xs font-medium text-slate-500">

                    <FolderOpen className="h-4 w-4" />

                    Related publishing project

                  </dt>

                  <dd className="mt-2 break-words text-sm font-medium text-slate-800">

                    {ticket.project_id
                      ? projectTitle ??
                        "Linked publishing project"
                      : "No specific project"}

                  </dd>

                </div>

              </dl>

            </section>

            {/* Ticket timeline */}

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">

              <div className="flex items-center gap-2">

                <Clock className="h-5 w-5 text-[#b89a60]" />

                <h2 className="font-semibold text-slate-900">
                  Ticket timeline
                </h2>

              </div>

              <div className="mt-6 space-y-6">

                <div className="flex items-start gap-3">

                  <div className="rounded-lg bg-blue-50 p-2">

                    <CalendarDays className="h-4 w-4 text-blue-700" />

                  </div>

                  <div>

                    <h3 className="text-sm font-medium text-slate-800">
                      Request submitted
                    </h3>

                    <p className="mt-1 text-xs text-slate-500">

                      {formatSupportDate(ticket.created_at)}

                    </p>

                  </div>

                </div>

                <div className="flex items-start gap-3">

                  <div className="rounded-lg bg-slate-100 p-2">

                    <MessageCircle className="h-4 w-4 text-slate-600" />

                  </div>

                  <div>

                    <h3 className="text-sm font-medium text-slate-800">
                      First support response
                    </h3>

                    <p className="mt-1 text-xs text-slate-500">

                      {ticket.first_response_at
                        ? formatSupportDate(
                            ticket.first_response_at
                          )
                        : "Awaiting first response"}

                    </p>

                  </div>

                </div>

                <div className="flex items-start gap-3">

                  <div className="rounded-lg bg-amber-50 p-2">

                    <Clock className="h-4 w-4 text-amber-700" />

                  </div>

                  <div>

                    <h3 className="text-sm font-medium text-slate-800">
                      Last activity
                    </h3>

                    <p className="mt-1 text-xs text-slate-500">

                      {formatSupportDate(
                        ticket.last_activity_at
                      )}

                    </p>

                  </div>

                </div>

                {ticket.resolved_at && (

                  <div className="flex items-start gap-3">

                    <div className="rounded-lg bg-emerald-50 p-2">

                      <CheckCircle2 className="h-4 w-4 text-emerald-700" />

                    </div>

                    <div>

                      <h3 className="text-sm font-medium text-slate-800">
                        Request resolved
                      </h3>

                      <p className="mt-1 text-xs text-slate-500">

                        {formatSupportDate(
                          ticket.resolved_at
                        )}

                      </p>

                    </div>

                  </div>

                )}

                {ticket.closed_at && (

                  <div className="flex items-start gap-3">

                    <div className="rounded-lg bg-slate-100 p-2">

                      <LockKeyhole className="h-4 w-4 text-slate-600" />

                    </div>

                    <div>

                      <h3 className="text-sm font-medium text-slate-800">
                        Ticket closed
                      </h3>

                      <p className="mt-1 text-xs text-slate-500">

                        {formatSupportDate(
                          ticket.closed_at
                        )}

                      </p>

                    </div>

                  </div>

                )}

              </div>

              <p className="mt-6 border-t border-slate-100 pt-4 text-xs leading-relaxed text-slate-400">
                All dates and times are displayed
                in Coordinated Universal Time (UTC).
              </p>

            </section>

            {/* Additional assistance */}

            <section className="rounded-2xl bg-[#10243c] p-6 text-white">

              <Headset className="mb-4 h-6 w-6 text-[#d4b477]" />

              <h2 className="font-semibold">
                Need additional assistance?
              </h2>

              <p className="mt-2 text-sm leading-relaxed text-slate-300">
                Keep related enquiries within this
                conversation. For a separate issue,
                please create a new support ticket.
              </p>

              <Link
                href="/dashboard/support/new"
                className="mt-5 inline-flex rounded-lg bg-[#d4b477] px-4 py-2.5 text-xs font-semibold text-[#10243c] transition hover:bg-[#e3c995]"
              >
                Create another ticket
              </Link>

              <a
                href="mailto:hello@legavora.com"
                className="mt-4 block break-all text-xs text-slate-300 hover:text-white hover:underline"
              >
                hello@legavora.com
              </a>

            </section>

          </aside>

        </div>

        {/* Corporate footer */}

        <footer className="py-4 text-center text-xs text-slate-500">

          Legavora Global Services Ltd

          <span className="mx-2">·</span>

          Author Support Centre

        </footer>

      </div>

    </main>
  );
}
