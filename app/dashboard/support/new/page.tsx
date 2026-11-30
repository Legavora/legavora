
import Link from "next/link";
import { redirect } from "next/navigation";

import {
  ArrowLeft,
  Headset,
  ShieldCheck,
  AlertCircle,
} from "lucide-react";

import { currentUser } from "@/lib/supabase";

import AuthorSupportTicketForm from
  "@/components/AuthorSupportTicketForm";

import type { SupportProject } from "@/lib/support";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Create Support Ticket | Legavora",
  description:
    "Submit a private support request to the Legavora author assistance team.",
};

export default async function NewSupportTicketPage() {
  const { db: supabase, user } =
    await currentUser();

  // Verify authentication

  if (!user) {
    redirect("/login");
  }

  // Verify account role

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
            Unable to verify your account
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

  // Restrict ticket creation to authors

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

  // Retrieve only the author's own projects

  const {
    data: projectData,
    error: projectError,
  } = await supabase
    .from("projects")
    .select("id, title")
    .eq("author_id", user.id)
    .order("created_at", {
      ascending: false,
    })
    .limit(100);

  const projects = (
    projectData ?? []
  ) as SupportProject[];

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

        {/* Corporate page header */}

        <section className="overflow-hidden rounded-2xl bg-[#10243c] p-6 text-white shadow-sm sm:p-10">

          <div className="flex flex-wrap items-center gap-4">

            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10">

              <Headset className="h-7 w-7 text-[#d4b477]" />

            </div>

            <div>

              <p className="text-xs font-semibold uppercase tracking-widest text-[#d4b477]">
                Legavora author assistance
              </p>

              <h1 className="mt-1 text-2xl font-semibold sm:text-3xl">
                Create a support ticket
              </h1>

            </div>

          </div>

          <p className="mt-5 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
            How can our team assist you today?
            Submit your enquiry below and follow
            its progress directly through your
            author support workspace.
          </p>

          <div className="mt-6 inline-flex items-center gap-2 text-xs text-slate-300">

            <ShieldCheck className="h-4 w-4 text-[#d4b477]" />

            Private and secure support communication

          </div>

        </section>

        {/* Project retrieval error handling */}

        {projectError ? (

          <section
            role="alert"
            className="rounded-2xl border border-red-200 bg-red-50 p-6"
          >

            <div className="flex items-start gap-3">

              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />

              <div>

                <h2 className="font-semibold text-red-900">
                  Unable to load your publishing projects
                </h2>

                <p className="mt-2 text-sm leading-relaxed text-red-700">
                  Your support form could not be
                  prepared correctly. Please refresh
                  this page or try again shortly.
                </p>

                <Link
                  href="/dashboard/support/new"
                  className="mt-4 inline-flex text-sm font-semibold text-red-800 underline"
                >
                  Try again
                </Link>

              </div>

            </div>

          </section>

        ) : (

          <AuthorSupportTicketForm
            projects={projects}
          />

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
