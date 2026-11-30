
"use client";

import { useMemo, useState } from "react";
import Link from "next/link";

import {
  Plus,
  Search,
  Ticket,
  Clock,
  MessageCircle,
  CheckCircle2,
  LifeBuoy,
  ArrowRight,
  AlertTriangle,
  FolderOpen,
  RefreshCw,
  X,
} from "lucide-react";

import {
  SUPPORT_STATUSES,
  SUPPORT_CATEGORIES,
  SUPPORT_PRIORITIES,
  SUPPORT_STATUS_LABELS,
  SUPPORT_STATUS_STYLES,
  SUPPORT_CATEGORY_LABELS,
  SUPPORT_PRIORITY_LABELS,
  SUPPORT_PRIORITY_STYLES,
  getSupportTicketSummary,
  formatSupportDate,
  isActiveSupportTicket,
  type SupportTicket,
  type SupportProject,
  type SupportStatus,
  type SupportCategory,
  type SupportPriority,
} from "@/lib/support";

interface AuthorSupportDashboardProps {
  tickets: SupportTicket[];
  projects: SupportProject[];
}

export default function AuthorSupportDashboard({
  tickets,
  projects,
}: AuthorSupportDashboardProps) {
  const [search, setSearch] = useState("");

  const [status, setStatus] = useState<
    SupportStatus | "all" | "active"
  >("all");

  const [category, setCategory] = useState<
    SupportCategory | "all"
  >("all");

  const [priority, setPriority] = useState<
    SupportPriority | "all"
  >("all");

  const summary = useMemo(
    () => getSupportTicketSummary(tickets),
    [tickets]
  );

  const projectNames = useMemo(
    () =>
      new Map(
        projects.map((project) => [
          project.id,
          project.title,
        ])
      ),
    [projects]
  );

  const filteredTickets = useMemo(() => {
    const query = search.trim().toLowerCase();

    return tickets.filter((ticket) => {
      const projectTitle = ticket.project_id
        ? projectNames.get(ticket.project_id) ?? ""
        : "";

      const matchesSearch =
        !query ||
        [
          ticket.ticket_number,
          ticket.subject,
          ticket.description,
          projectTitle,
        ].some((value) =>
          value.toLowerCase().includes(query)
        );

      const matchesStatus =
        status === "all" ||
        (status === "active"
          ? isActiveSupportTicket(ticket.status)
          : ticket.status === status);

      const matchesCategory =
        category === "all" ||
        ticket.category === category;

      const matchesPriority =
        priority === "all" ||
        ticket.priority === priority;

      return (
        matchesSearch &&
        matchesStatus &&
        matchesCategory &&
        matchesPriority
      );
    });
  }, [
    tickets,
    search,
    status,
    category,
    priority,
    projectNames,
  ]);

  const hasFilters =
    search.trim() !== "" ||
    status !== "all" ||
    category !== "all" ||
    priority !== "all";

  function clearFilters() {
    setSearch("");
    setStatus("all");
    setCategory("all");
    setPriority("all");
  }

  const statistics = [
    {
      label: "Active tickets",
      value: summary.active,
      icon: Ticket,
      color: "text-blue-700",
      background: "bg-blue-50",
      filter: "active",
    },
    {
      label: "In progress",
      value: summary.in_progress,
      icon: Clock,
      color: "text-amber-700",
      background: "bg-amber-50",
      filter: "in_progress",
    },
    {
      label: "Awaiting your response",
      value: summary.awaiting_author,
      icon: MessageCircle,
      color: "text-violet-700",
      background: "bg-violet-50",
      filter: "awaiting_author",
    },
    {
      label: "Resolved",
      value: summary.resolved,
      icon: CheckCircle2,
      color: "text-emerald-700",
      background: "bg-emerald-50",
      filter: "resolved",
    },
  ] as const;

  const selectStyle =
    "w-full rounded-lg border border-slate-200 bg-white px-3 py-3 text-sm text-slate-700 outline-none focus:border-[#b89a60] focus:ring-2 focus:ring-[#b89a60]/20";

  return (
    <div className="space-y-6">

      {/* Support statistics */}

      <section
        aria-label="Support ticket statistics"
        className="grid grid-cols-2 gap-4 lg:grid-cols-4"
      >
        {statistics.map((item) => {
          const Icon = item.icon;
          const selected = status === item.filter;

          return (
            <button
              key={item.label}
              type="button"
              aria-pressed={selected}
              onClick={() =>
                setStatus(
                  selected ? "all" : item.filter
                )
              }
              className={`rounded-xl border bg-white p-5 text-left shadow-sm transition hover:border-[#b89a60] ${
                selected
                  ? "border-[#b89a60] ring-2 ring-[#b89a60]/20"
                  : "border-slate-200"
              }`}
            >
              <div
                className={`mb-4 inline-flex rounded-lg p-2.5 ${item.background}`}
              >
                <Icon
                  className={`h-5 w-5 ${item.color}`}
                />
              </div>

              <p className="text-sm font-medium text-slate-500">
                {item.label}
              </p>

              <p
                className={`mt-2 text-3xl font-semibold ${item.color}`}
              >
                {item.value}
              </p>
            </button>
          );
        })}
      </section>

      {/* Escalation information */}

      {summary.escalated > 0 && (
        <section className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">

          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />

          <div>
            <h2 className="text-sm font-semibold text-amber-900">
              Escalated support requests
            </h2>

            <p className="mt-1 text-sm text-amber-800">
              {summary.escalated} of your loaded support
              {summary.escalated === 1
                ? " requests has"
                : " requests have"}{" "}
              been escalated for additional management
              attention.
            </p>
          </div>

        </section>
      )}

      {/* Ticket workspace */}

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">

        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 p-5 sm:p-7">

          <div>
            <h2 className="text-xl font-semibold text-slate-900">
              Your support tickets
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              Manage your requests and communicate
              with our support team.
            </p>
          </div>

          <Link
            href="/dashboard/support/new"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#10243c] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#203a55]"
          >
            <Plus className="h-4 w-4" />
            Create support ticket
          </Link>

        </div>

        {/* Search and filters */}

        <div className="space-y-4 border-b border-slate-100 p-5 sm:p-7">

          <div className="relative">

            <Search className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />

            <input
              type="search"
              aria-label="Search support tickets"
              value={search}
              onChange={(event) =>
                setSearch(event.target.value)
              }
              placeholder="Search by ticket number, subject or project..."
              className="w-full rounded-lg border border-slate-200 py-3 pl-11 pr-4 text-sm outline-none focus:border-[#b89a60] focus:ring-2 focus:ring-[#b89a60]/20"
            />

          </div>

          <div className="grid gap-3 sm:grid-cols-3">

            <div>
              <label
                htmlFor="support-status"
                className="mb-1.5 block text-xs font-medium text-slate-600"
              >
                Status
              </label>

              <select
                id="support-status"
                value={status}
                onChange={(event) =>
                  setStatus(
                    event.target.value as
                      | SupportStatus
                      | "all"
                      | "active"
                  )
                }
                className={selectStyle}
              >
                <option value="all">
                  All statuses
                </option>

                <option value="active">
                  All active tickets
                </option>

                {SUPPORT_STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {SUPPORT_STATUS_LABELS[value]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="support-category"
                className="mb-1.5 block text-xs font-medium text-slate-600"
              >
                Category
              </label>

              <select
                id="support-category"
                value={category}
                onChange={(event) =>
                  setCategory(
                    event.target.value as
                      | SupportCategory
                      | "all"
                  )
                }
                className={selectStyle}
              >
                <option value="all">
                  All categories
                </option>

                {SUPPORT_CATEGORIES.map((value) => (
                  <option key={value} value={value}>
                    {SUPPORT_CATEGORY_LABELS[value]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="support-priority"
                className="mb-1.5 block text-xs font-medium text-slate-600"
              >
                Priority
              </label>

              <select
                id="support-priority"
                value={priority}
                onChange={(event) =>
                  setPriority(
                    event.target.value as
                      | SupportPriority
                      | "all"
                  )
                }
                className={selectStyle}
              >
                <option value="all">
                  All priorities
                </option>

                {SUPPORT_PRIORITIES.map((value) => (
                  <option key={value} value={value}>
                    {SUPPORT_PRIORITY_LABELS[value]}
                  </option>
                ))}
              </select>
            </div>

          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">

            <p
              aria-live="polite"
              className="text-xs text-slate-500"
            >
              Showing {filteredTickets.length} of{" "}
              {tickets.length} loaded tickets
            </p>

            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-950"
              >
                <X className="h-3.5 w-3.5" />
                Clear filters
              </button>
            )}

          </div>

        </div>

        {/* Ticket list */}

        <div className="p-5 sm:p-7">

          {filteredTickets.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-5 py-14 text-center">

              <LifeBuoy className="mx-auto h-11 w-11 text-slate-400" />

              <h3 className="mt-4 text-lg font-semibold text-slate-900">
                {tickets.length === 0
                  ? "No support tickets yet"
                  : "No matching tickets"}
              </h3>

              <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-500">
                {tickets.length === 0
                  ? "Our team is here to assist you throughout your publishing journey. Create a support ticket whenever you need help."
                  : "Try adjusting your search or clearing the selected filters."}
              </p>

              {tickets.length === 0 ? (
                <Link
                  href="/dashboard/support/new"
                  className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#10243c] px-5 py-3 text-sm font-semibold text-white hover:bg-[#203a55]"
                >
                  <Plus className="h-4 w-4" />
                  Create your first ticket
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="mt-6 inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-5 py-3 text-sm font-medium text-slate-700 hover:bg-slate-100"
                >
                  <RefreshCw className="h-4 w-4" />
                  Reset filters
                </button>
              )}

            </div>
          ) : (
            <div className="space-y-4">

              {filteredTickets.map((ticket) => (
                <article
                  key={ticket.id}
                  className="rounded-xl border border-slate-200 p-5 transition hover:border-[#b89a60] hover:shadow-sm"
                >

                  <div className="flex flex-wrap items-start justify-between gap-3">

                    <div className="min-w-0 flex-1">

                      <p className="text-xs font-semibold tracking-wide text-slate-500">
                        {ticket.ticket_number}
                      </p>

                      <h3 className="mt-2 break-words text-base font-semibold text-slate-900">
                        {ticket.subject}
                      </h3>

                    </div>

                    <span
                      className={`rounded-full border px-3 py-1 text-xs font-medium ${SUPPORT_STATUS_STYLES[ticket.status]}`}
                    >
                      {SUPPORT_STATUS_LABELS[ticket.status]}
                    </span>

                  </div>

                  <p className="mt-3 line-clamp-2 break-words text-sm leading-relaxed text-slate-600">
                    {ticket.description}
                  </p>

                  <div className="mt-4 flex flex-wrap items-center gap-2">

                    <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs text-slate-600">
                      {SUPPORT_CATEGORY_LABELS[ticket.category]}
                    </span>

                    <span
                      className={`rounded-full border px-3 py-1 text-xs font-medium ${SUPPORT_PRIORITY_STYLES[ticket.priority]}`}
                    >
                      {SUPPORT_PRIORITY_LABELS[ticket.priority]}{" "}
                      priority
                    </span>

                    {ticket.is_escalated && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800">
                        <AlertTriangle className="h-3 w-3" />
                        Escalated
                      </span>
                    )}

                  </div>

                  {ticket.project_id && (
                    <div className="mt-4 flex items-center gap-2 text-xs text-slate-500">

                      <FolderOpen className="h-4 w-4 shrink-0" />

                      <span className="break-words">
                        {projectNames.get(
                          ticket.project_id
                        ) ?? "Linked publishing project"}
                      </span>

                    </div>
                  )}

                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">

                    <div className="space-y-1 text-xs text-slate-500">

                      <p>
                        Created:{" "}
                        {formatSupportDate(
                          ticket.created_at
                        )}
                      </p>

                      <p>
                        Last activity:{" "}
                        {formatSupportDate(
                          ticket.last_activity_at
                        )}
                      </p>

                    </div>

                    <Link
                      href={`/dashboard/support/${ticket.id}`}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-[#10243c] hover:border-[#b89a60] hover:bg-slate-50"
                    >
                      View ticket
                      <ArrowRight className="h-4 w-4" />
                    </Link>

                  </div>

                </article>
              ))}

            </div>
          )}

        </div>

      </section>

      {/* Support guidance */}

      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">

        <div className="flex items-start gap-3">

          <MessageCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#b89a60]" />

          <div>

            <h2 className="text-sm font-semibold text-slate-900">
              Getting the most from Legavora Support
            </h2>

            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Include relevant project details and a clear
              description of your request. Keep related
              conversations within the same ticket so our
              team can assist you efficiently.
            </p>

            <p className="mt-3 text-xs leading-relaxed text-slate-500">
              Never include passwords, authentication
              codes or full payment card details in
              your support messages.
            </p>

          </div>

        </div>

      </section>

    </div>
  );
}
