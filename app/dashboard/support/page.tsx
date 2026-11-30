
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowLeft,
  Headset,
  ShieldCheck,
  AlertCircle,
  LifeBuoy,
} from "lucide-react";

import {
  currentUser,
  serverDb,
} from "@/lib/supabase";

import {
  getSupportTicketSummary,
  type SupportTicket,
} from "@/lib/support";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Author Support | Legavora",
  description:
    "Manage your support requests and receive assistance from Legavora.",
};

export default async function AuthorSupportPage() {
  const user = await currentUser();

  if (!user) {
    redirect("/login");
  }

  const supabase = await serverDb();

  const {
    data: profile,
    error: profileError,
  } = await supabase
    .from("profiles")
    .select("id, full_name, role")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || !profile) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-12">
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 p-6"
        >
          <AlertCircle className="mb-3 h-6 w-6 text-red-600" />

          <h1 className="text-xl font-semibold text-red-900">
            Support workspace unavailable
          </h1>

          <p className="mt-2 text-sm text-red-700">
            We could not verify your account.
            Please return to your dashboard and try again.
          </p>

          <Link
            href="/dashboard"
            className="mt-5 inline-flex text-sm font-semibold text-red-800 underline"
          >
            Return to dashboard
          </Link>
        </div>
      </main>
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

  const [ticketsResult, projectsResult] =
    await Promise.all([
      supabase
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
        .eq("author_id", user.id)
        .order("last_activity_at", {
          ascending: false,
        })
        .limit(100),

      supabase
        .from("projects")
        .select("id, title")
        .eq("author_id", user.id)
        .order("created_at", {
          ascending: false,
        })
        .limit(100),
    ]);

  const hasError = Boolean(
    ticketsResult.error ||
      projectsResult.error
  );

  const tickets = (
    ticketsResult.data ?? []
  ) as SupportTicket[];

  const projects = projectsResult.data ?? [];

  const summary =
    getSupportTicketSummary(tickets);

  const statistics = [
    {
      label: "Active tickets",
      value: summary.active,
      style: "text-blue-700",
    },
    {
      label: "In progress",
      value: summary.in_progress,
      style: "text-amber-700",
    },
    {
      label: "Awaiting your response",
      value: summary.awaiting_author,
      style: "text-violet-700",
    },
    {
      label: "Resolved",
      value: summary.resolved,
      style: "text-emerald-700",
    },
  ];

  return (
    <main className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">

        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 transition hover:text-slate-950"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to author dashboard
        </Link>

        <section className="overflow-hidden rounded-2xl bg-[#10243c] p-6 text-white shadow-sm sm:p-10">

          <div className="flex flex-wrap items-center gap-4">

            <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-white/15 bg-white/10">
              <Headset className="h-7 w-7 text-[#d4b477]" />
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-[#d4b477]">
                Author assistance
              </p>

              <h1 className="mt-1 text-2xl font-semibold sm:text-3xl">
                Legavora Support
              </h1>
            </div>

          </div>

          <p className="mt-5 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
            Professional assistance throughout your
            publishing journey. Manage your support
            requests, communicate with our team and
            track the progress of your enquiries.
          </p>

          <div className="mt-6 inline-flex items-center gap-2 text-xs text-slate-300">
            <ShieldCheck className="h-4 w-4 text-[#d4b477]" />
            Private and secure author workspace
          </div>

        </section>

        {hasError ? (
          <section
            role="alert"
            className="rounded-2xl border border-red-200 bg-red-50 p-6"
          >
            <div className="flex items-start gap-3">

              <AlertCircle className="mt-1 h-5 w-5 shrink-0 text-red-600" />

              <div>
                <h2 className="font-semibold text-red-900">
                  Unable to load your support workspace
                </h2>

                <p className="mt-2 text-sm text-red-700">
                  Please refresh this page or try again
                  shortly.
                </p>

                <Link
                  href="/dashboard/support"
                  className="mt-4 inline-flex text-sm font-semibold text-red-800 underline"
                >
                  Try again
                </Link>
              </div>

            </div>
          </section>
        ) : (
          <>

            <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">

              {statistics.map((item) => (
                <div
                  key={item.label}
                  className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
                >
                  <p className="text-sm font-medium text-slate-500">
                    {item.label}
                  </p>

                  <p
                    className={`mt-3 text-3xl font-semibold ${item.style}`}
                  >
                    {item.value}
                  </p>
                </div>
              ))}

            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">

              <div className="flex flex-wrap items-center justify-between gap-4">

                <div>
                  <h2 className="text-xl font-semibold text-slate-900">
                    Your support tickets
                  </h2>

                  <p className="mt-1 text-sm text-slate-500">
                    View and manage your support requests.
                  </p>
                </div>

                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
                  {summary.total} loaded tickets
                </span>

              </div>

              <div className="mt-6 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-6 py-12 text-center">

                <LifeBuoy className="mx-auto h-10 w-10 text-slate-400" />

                <h3 className="mt-4 font-semibold text-slate-900">
                  Support workspace under preparation
                </h3>

                <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-500">
                  The ticket submission and conversation
                  interface is being prepared.
                </p>

                <p className="mt-4 text-xs text-slate-500">
                  {projects.length} linked publishing
                  {projects.length === 1
                    ? " project"
                    : " projects"} loaded.
                </p>

              </div>

            </section>

          </>
        )}

        <footer className="py-4 text-center text-xs text-slate-500">
          Legavora Global Services Ltd
          <span className="mx-2">·</span>
          Author Support Centre
        </footer>

      </div>
    </main>
  );
}
