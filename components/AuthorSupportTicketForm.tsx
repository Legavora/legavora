
"use client";

import {
  useRef,
  useState,
  type FormEvent,
} from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import {
  Send,
  Loader2,
  AlertCircle,
  ShieldCheck,
  Info,
  FolderOpen,
  FileText,
  ArrowLeft,
  CheckCircle2,
} from "lucide-react";

import { browserDb } from "@/lib/supabase-browser";

import {
  SUPPORT_CATEGORIES,
  SUPPORT_PRIORITIES,
  SUPPORT_CATEGORY_LABELS,
  SUPPORT_CATEGORY_DESCRIPTIONS,
  SUPPORT_PRIORITY_LABELS,
  SUPPORT_PRIORITY_DESCRIPTIONS,
  SUPPORT_LIMITS,
  validateSupportTicketInput,
  type SupportCategory,
  type SupportPriority,
  type SupportProject,
} from "@/lib/support";

interface AuthorSupportTicketFormProps {
  projects: SupportProject[];
}

export default function AuthorSupportTicketForm({
  projects,
}: AuthorSupportTicketFormProps) {
  const router = useRouter();

  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");

  const [category, setCategory] =
    useState<SupportCategory>("general");

  const [priority, setPriority] =
    useState<SupportPriority>("normal");

  const [projectId, setProjectId] = useState("");

  const [submitting, setSubmitting] =
    useState(false);

  const [success, setSuccess] =
    useState(false);

  const [error, setError] =
    useState<string | null>(null);

  const submissionLock = useRef(false);

  const fieldStyle =
    "w-full rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-800 outline-none transition focus:border-[#b89a60] focus:ring-2 focus:ring-[#b89a60]/20 disabled:cursor-not-allowed disabled:bg-slate-100";

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (submissionLock.current || success) {
      return;
    }

    setError(null);

    const input = {
      subject: subject.trim(),
      description: description.trim(),
      category,
      priority,
      project_id: projectId || null,
    };

    const validationError =
      validateSupportTicketInput(input);

    if (validationError) {
      setError(validationError);
      return;
    }

    if (
      projectId &&
      !projects.some(
        (project) => project.id === projectId
      )
    ) {
      setError(
        "Please select a valid publishing project."
      );
      return;
    }

    submissionLock.current = true;
    setSubmitting(true);

    try {
      const supabase = browserDb();

      const { data, error: rpcError } =
        await supabase.rpc(
          "create_support_ticket",
          {
            p_subject: input.subject,
            p_description: input.description,
            p_category: input.category,
            p_priority: input.priority,
            p_project_id: input.project_id,
          }
        );

      if (rpcError) {
        if (rpcError.code === "42501") {
          setError(
            "You are not authorized to submit this request. Please verify your account and try again."
          );
        } else {
          setError(
            "We could not confirm your support request. Check your support dashboard before attempting to submit it again."
          );
        }

        return;
      }

      if (
        typeof data !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data)
      ) {
        setError(
          "We could not confirm your ticket reference. Please check your support dashboard before submitting again."
        );
        return;
      }

      setSuccess(true);

      router.replace(
        `/dashboard/support/${data}`
      );

      router.refresh();

    } catch {
      setError(
        "An unexpected connection error occurred. Please check your support dashboard before submitting again."
      );
    } finally {
      submissionLock.current = false;
      setSubmitting(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">

      {/* Main ticket submission form */}

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">

        <div className="border-b border-slate-100 p-6 sm:p-8">

          <div className="mb-4 inline-flex rounded-xl bg-slate-100 p-3">
            <FileText className="h-6 w-6 text-[#10243c]" />
          </div>

          <h2 className="text-xl font-semibold text-slate-900">
            Tell us how we can help
          </h2>

          <p className="mt-2 text-sm leading-relaxed text-slate-500">
            Provide the relevant details below so
            our support team can understand your
            request and assist you effectively.
          </p>

        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-6 p-6 sm:p-8"
        >

          {error && (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4"
            >
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />

              <p className="text-sm leading-relaxed text-red-800">
                {error}
              </p>
            </div>
          )}

          {success && (
            <div
              role="status"
              className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4"
            >
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />

              <div>
                <p className="text-sm font-semibold text-emerald-900">
                  Support ticket created successfully
                </p>

                <p className="mt-1 text-sm text-emerald-700">
                  Opening your support conversation...
                </p>

                <Link
                  href="/dashboard/support"
                  className="mt-2 inline-block text-sm font-medium text-emerald-800 underline"
                >
                  Return to support dashboard
                </Link>
              </div>
            </div>
          )}

          <fieldset
            disabled={submitting || success}
            className="space-y-6"
          >

            {/* Subject */}

            <div>

              <label
                htmlFor="ticket-subject"
                className="mb-2 block text-sm font-semibold text-slate-800"
              >
                Subject
                <span className="ml-1 text-red-600">
                  *
                </span>
              </label>

              <input
                id="ticket-subject"
                type="text"
                required
                value={subject}
                minLength={SUPPORT_LIMITS.subjectMin}
                maxLength={SUPPORT_LIMITS.subjectMax}
                onChange={(event) =>
                  setSubject(event.target.value)
                }
                placeholder="Briefly describe your request"
                className={fieldStyle}
              />

              <div className="mt-2 flex justify-between gap-3 text-xs text-slate-500">
                <span>
                  Use a clear and descriptive subject.
                </span>

                <span>
                  {subject.length}/200
                </span>
              </div>

            </div>

            {/* Category and priority */}

            <div className="grid gap-5 sm:grid-cols-2">

              <div>

                <label
                  htmlFor="ticket-category"
                  className="mb-2 block text-sm font-semibold text-slate-800"
                >
                  Support category
                  <span className="ml-1 text-red-600">
                    *
                  </span>
                </label>

                <select
                  id="ticket-category"
                  required
                  value={category}
                  onChange={(event) =>
                    setCategory(
                      event.target.value as SupportCategory
                    )
                  }
                  className={fieldStyle}
                >
                  {SUPPORT_CATEGORIES.map((value) => (
                    <option
                      key={value}
                      value={value}
                    >
                      {SUPPORT_CATEGORY_LABELS[value]}
                    </option>
                  ))}
                </select>

                <p className="mt-2 text-xs leading-relaxed text-slate-500">
                  {SUPPORT_CATEGORY_DESCRIPTIONS[category]}
                </p>

              </div>

              <div>

                <label
                  htmlFor="ticket-priority"
                  className="mb-2 block text-sm font-semibold text-slate-800"
                >
                  Priority
                  <span className="ml-1 text-red-600">
                    *
                  </span>
                </label>

                <select
                  id="ticket-priority"
                  required
                  value={priority}
                  onChange={(event) =>
                    setPriority(
                      event.target.value as SupportPriority
                    )
                  }
                  className={fieldStyle}
                >
                  {SUPPORT_PRIORITIES.map((value) => (
                    <option
                      key={value}
                      value={value}
                    >
                      {SUPPORT_PRIORITY_LABELS[value]}
                    </option>
                  ))}
                </select>

                <p className="mt-2 text-xs leading-relaxed text-slate-500">
                  {SUPPORT_PRIORITY_DESCRIPTIONS[priority]}
                </p>

              </div>

            </div>

            {/* Linked publishing project */}

            <div>

              <label
                htmlFor="ticket-project"
                className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-800"
              >
                <FolderOpen className="h-4 w-4 text-slate-500" />
                Related publishing project

                <span className="text-xs font-normal text-slate-400">
                  Optional
                </span>
              </label>

              <select
                id="ticket-project"
                value={projectId}
                onChange={(event) =>
                  setProjectId(event.target.value)
                }
                className={fieldStyle}
              >
                <option value="">
                  No specific project
                </option>

                {projects.map((project) => (
                  <option
                    key={project.id}
                    value={project.id}
                  >
                    {project.title}
                  </option>
                ))}
              </select>

              <p className="mt-2 text-xs text-slate-500">
                Select a project if your request relates
                to a particular book or publishing service.
              </p>

            </div>

            {/* Description */}

            <div>

              <label
                htmlFor="ticket-description"
                className="mb-2 block text-sm font-semibold text-slate-800"
              >
                Describe your request
                <span className="ml-1 text-red-600">
                  *
                </span>
              </label>

              <textarea
                id="ticket-description"
                required
                rows={9}
                minLength={
                  SUPPORT_LIMITS.descriptionMin
                }
                maxLength={
                  SUPPORT_LIMITS.descriptionMax
                }
                value={description}
                onChange={(event) =>
                  setDescription(event.target.value)
                }
                placeholder="Explain your question, issue or request in as much relevant detail as possible..."
                className={`${fieldStyle} min-h-[220px] resize-y leading-relaxed`}
              />

              <div className="mt-2 flex justify-between gap-3 text-xs text-slate-500">

                <span>
                  Minimum 10 characters.
                </span>

                <span>
                  {description.length}/10,000
                </span>

              </div>

            </div>

            {/* Security notice */}

            <div className="flex items-start gap-3 rounded-xl border border-blue-100 bg-blue-50 p-4">

              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" />

              <p className="text-xs leading-relaxed text-blue-800">
                Your request will be accessible to
                authorized Legavora support personnel.
                Never include passwords, authentication
                codes or full payment card details.
              </p>

            </div>

            {/* Submission controls */}

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-6">

              <Link
                href="/dashboard/support"
                className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900"
              >
                <ArrowLeft className="h-4 w-4" />
                Cancel
              </Link>

              <button
                type="submit"
                disabled={submitting || success}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#10243c] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#203a55] disabled:cursor-not-allowed disabled:opacity-60"
              >

                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Submitting request...
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" />
                    Submit support ticket
                  </>
                )}

              </button>

            </div>

          </fieldset>

        </form>

      </section>

      {/* Support information sidebar */}

      <aside className="space-y-5">

        <section className="rounded-2xl bg-[#10243c] p-6 text-white">

          <Info className="mb-4 h-6 w-6 text-[#d4b477]" />

          <h2 className="text-lg font-semibold">
            What happens next?
          </h2>

          <div className="mt-6 space-y-5">

            {[
              {
                number: "01",
                title: "Request received",
                description:
                  "Your ticket receives a unique reference number.",
              },
              {
                number: "02",
                title: "Management review",
                description:
                  "Our support team reviews your request and determines the appropriate next action.",
              },
              {
                number: "03",
                title: "Ongoing communication",
                description:
                  "Follow responses and progress directly from your support workspace.",
              },
              {
                number: "04",
                title: "Resolution",
                description:
                  "Your ticket status is updated as your request is addressed.",
              },
            ].map((step) => (
              <div
                key={step.number}
                className="flex items-start gap-3"
              >

                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#d4b477]/30 bg-white/10 text-xs font-semibold text-[#d4b477]">
                  {step.number}
                </div>

                <div>
                  <h3 className="text-sm font-semibold">
                    {step.title}
                  </h3>

                  <p className="mt-1 text-xs leading-relaxed text-slate-300">
                    {step.description}
                  </p>
                </div>

              </div>
            ))}

          </div>

        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6">

          <h2 className="font-semibold text-slate-900">
            Helpful information
          </h2>

          <ul className="mt-4 space-y-3 text-sm leading-relaxed text-slate-600">

            <li>
              • Include relevant book titles or
              project references.
            </li>

            <li>
              • Describe any error messages you
              have encountered.
            </li>

            <li>
              • Keep related enquiries within
              the same support ticket.
            </li>

            <li>
              • Reserve urgent priority for
              genuinely critical issues.
            </li>

          </ul>

        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6">

          <h2 className="font-semibold text-slate-900">
            Legavora Support
          </h2>

          <p className="mt-2 text-sm leading-relaxed text-slate-500">
            For general assistance, you may also
            contact our team by email.
          </p>

          <a
            href="mailto:hello@legavora.com"
            className="mt-3 inline-block break-all text-sm font-semibold text-[#10243c] hover:underline"
          >
            hello@legavora.com
          </a>

        </section>

      </aside>

    </div>
  );
}
