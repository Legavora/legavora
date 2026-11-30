
import Link from "next/link";
import { redirect } from "next/navigation";

import {
  ArrowLeft,
  Headset,
  ShieldCheck,
  AlertCircle,
  Info,
} from "lucide-react";

import { currentUser } from "@/lib/supabase";

import AuthorSupportDashboard from
  "@/components/AuthorSupportDashboard";

import type {
  SupportTicket,
  SupportProject,
} from "@/lib/support";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Author Support | Legavora",
  description:
    "Manage your support requests and communicate with the Legavora support team.",
};

export default async function AuthorSupportPage() {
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
      <main className="mx-auto max-w-4xl px-4 py-12">

        <section
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 p-6"
        >

          <AlertCircle className="mb-3 h-6 w-6 text-red-600" />

          <h1 className="text-xl font-semibold text-red-900">
            Support workspace unavailable
          </h1>

          <p className="mt-2 text-sm leading-relaxed text-red-700">
            We could not verify your account
            permissions. Please return to your
            dashboard and try again.
          </p>

          <Link
            href="/dashboard"
            className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-red-800 underline"
          >
            <ArrowLeft className="h-4 w-4" />
            Return to dashboard
          </Link>

        </section>

      </main>
    );
  }

  // Restrict the author support workspace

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

  // Retrieve only author-owned support tickets
  // and publishing projects.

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
          `,
          {
            count: "exact",
          }
        )
        .eq("author_id", user.id)
        .order("last_activity_at", {
          ascending: false,
        })
        .order("id", {
          ascending: false,
        })
        .limit(100),

      supabase
        .from("projects")
        .select(
          "id, title",
          {
            count: "exact",
          }
        )
        .eq("author_id", user.id)
        .order("created_at", {
          ascending: false,
        })
        .order("id", {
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

  const projects = (
    projectsResult.data ?? []
  ) as SupportProject[];

  const totalTickets =
    ticketsResult.count ?? tickets.length;

  const totalProjects =
    projectsResult.count ?? projects.length;

  const hasAdditionalTickets =
    totalTickets > tickets.length;

  const hasAdditionalProjects =
    totalProjects > projects.length;

  return (
    <main className="min-h-screen bg-slate-50">

      <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">

        {/* Dashboard navigation */}

        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 transition hover:text-slate-950"
        >
          <ArrowLeft className="h-4 w-4" />

          Back to author dashboard
        </Link>

        {/* Corporate support header */}

        <section className="overflow-hidden rounded-2xl bg-[#10243c] p-6 text-white shadow-sm sm:p-10">

          <div className="flex flex-wrap items-center gap-4">

            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10">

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

        {/* Controlled database error handling */}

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

                <p className="mt-2 text-sm leading-relaxed text-red-700">

                  Your support information could not
                  be retrieved. Please refresh this
                  page or try again shortly.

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

            {/* Ticket loading transparency */}

            {hasAdditionalTickets && (

              <section
                role="status"
                className="flex items-start gap-3 rounded-xl border border-blue-100 bg-blue-50 p-4"
              >

                <Info className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" />

                <div>

                  <h2 className="text-sm font-semibold text-blue-900">
                    Support ticket history
                  </h2>

                  <p className="mt-1 text-sm leading-relaxed text-blue-800">

                    Showing the most recent{" "}
                    {tickets.length} of{" "}
                    {totalTickets} support tickets.
                    Search, filters and dashboard
                    statistics currently apply to
                    these loaded tickets.

                  </p>

                </div>

              </section>

            )}

            {/* Project loading transparency */}

            {hasAdditionalProjects && (

              <section
                role="status"
                className="flex items-start gap-3 rounded-xl border border-blue-100 bg-blue-50 p-4"
              >

                <Info className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" />

                <p className="text-sm leading-relaxed text-blue-800">

                  Showing project information for
                  the most recent {projects.length} of{" "}
                  {totalProjects} publishing projects.
                  Older linked projects may appear
                  without their titles.

                </p>

              </section>

            )}

            {/* Interactive author support dashboard */}

            <AuthorSupportDashboard
              tickets={tickets}
              projects={projects}
            />

          </>

        )}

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
