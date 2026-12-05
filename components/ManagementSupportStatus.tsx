"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Workflow,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  RefreshCw,
  Save,
  LockKeyhole,
  Loader2,
} from "lucide-react";

import { browserDb } from "@/lib/supabase-browser";

import {
  type SupportStatus,
  MANAGEMENT_SUPPORT_STATUS_LABELS,
  SUPPORT_STATUS_STYLES,
  SUPPORT_STATUS_TRANSITIONS,
} from "@/lib/support";

interface ManagementSupportStatusProps {
  ticketId: string;
  status: SupportStatus;
  isEscalated: boolean;
}

const STATUS_DESCRIPTIONS: Record<SupportStatus, string> = {
  open:
    "The support request has been received and is awaiting management review.",
  in_progress:
    "The support team is actively reviewing or addressing this request.",
  awaiting_author:
    "Additional information or a response is required from the author.",
  resolved:
    "The support request has been addressed. It may be reopened if further assistance is required.",
  closed:
    "The support request has been permanently closed and cannot be reopened.",
};

export default function ManagementSupportStatus({
  ticketId,
  status,
  isEscalated,
}: ManagementSupportStatusProps) {
  const router = useRouter();

  const [selection, setSelection] = useState<{
    source: SupportStatus;
    target: SupportStatus;
  }>({
    source: status,
    target: status,
  });

  const [confirmation, setConfirmation] =
    useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [isPending, startTransition] = useTransition();

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [awaitingRefresh, setAwaitingRefresh] =
    useState<SupportStatus | null>(null);

  const submissionLock = useRef(false);

  const selectedStatus =
    selection.source === status
      ? selection.target
      : status;

  const allowedTransitions =
    SUPPORT_STATUS_TRANSITIONS[status];

  const hasChanges = selectedStatus !== status;

  const validTransition =
    allowedTransitions.includes(selectedStatus);

  const confirmationKey =
    `${status}:${selectedStatus}`;

  const confirmed =
    confirmation === confirmationKey;

  const refreshRequired =
    awaitingRefresh !== null &&
    awaitingRefresh !== status;

  const busy =
    submitting || isPending || refreshRequired;

  const isResolution =
    selectedStatus === "resolved" && hasChanges;

  const isClosure =
    selectedStatus === "closed" && hasChanges;

  const isReopening =
    status === "resolved" &&
    selectedStatus === "in_progress";

  const requiresConfirmation =
    isResolution || isClosure || isReopening;

  function changeSelection(value: SupportStatus) {
    setSelection({
      source: status,
      target: value,
    });

    setConfirmation(null);
    setError("");
    setSuccess("");
  }

  function refreshTicket() {
    startTransition(() => {
      router.refresh();
    });
  }

  async function saveStatus() {
    if (
      submissionLock.current ||
      busy ||
      !hasChanges ||
      !validTransition ||
      (requiresConfirmation && !confirmed)
    ) {
      return;
    }

    submissionLock.current = true;
    setSubmitting(true);
    setError("");
    setSuccess("");

    try {
      const supabase = browserDb();

      const { data, error: updateError } =
        await supabase.rpc(
          "update_support_ticket_status",
          {
            p_ticket_id: ticketId,
            p_status: selectedStatus,
          }
        );

      if (updateError) {
        const message = updateError.message;

        if (
          message ===
          "Invalid support ticket status transition"
        ) {
          setError(
            "This status transition is no longer available. Refresh the ticket and try again."
          );
        } else if (
          message === "Management access required" ||
          message === "Authentication required"
        ) {
          setError(
            "You are not authorized to perform this action."
          );
        } else if (
          message === "Support ticket unavailable"
        ) {
          setError(
            "This support ticket is no longer available."
          );
        } else {
          setError(
            "The ticket status could not be updated. Refresh the ticket before trying again."
          );
        }

        return;
      }

      if (data !== true) {
        setError(
          "No status change was recorded. Refresh the ticket to confirm its current status."
        );

        refreshTicket();
        return;
      }

      setAwaitingRefresh(selectedStatus);
      setConfirmation(null);

      if (isResolution) {
        setSuccess(
          "Support ticket resolved successfully."
        );
      } else if (isClosure) {
        setSuccess(
          "Support ticket closed successfully."
        );
      } else if (isReopening) {
        setSuccess(
          "Support ticket reopened successfully."
        );
      } else {
        setSuccess(
          "Ticket status updated successfully."
        );
      }

      refreshTicket();
    } catch {
      setError(
        "The request could not be confirmed. Refresh the ticket before attempting another status change."
      );
    } finally {
      submissionLock.current = false;
      setSubmitting(false);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex items-start gap-3">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[#10243c]">
          <Workflow className="h-6 w-6" />
        </div>

        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-[#10243c]">
            Ticket status management
          </h2>

          <p className="mt-1 text-sm leading-relaxed text-slate-500">
            Manage the operational lifecycle of this
            support request.
          </p>
        </div>
      </div>

      <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <p className="text-xs text-slate-500">
          Current ticket status
        </p>

        <div className="mt-2">
          <span
            className={`inline-flex rounded-full px-3 py-1 text-xs font-medium ${SUPPORT_STATUS_STYLES[status]}`}
          >
            {MANAGEMENT_SUPPORT_STATUS_LABELS[status]}
          </span>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-slate-600">
          {STATUS_DESCRIPTIONS[status]}
        </p>
      </div>

      {status === "closed" ? (
        <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div className="flex items-start gap-3">
            <LockKeyhole className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" />

            <div>
              <p className="text-sm font-semibold text-slate-700">
                Permanently closed
              </p>

              <p className="mt-2 text-sm leading-relaxed text-slate-500">
                This support ticket has reached the end
                of its lifecycle. Further status changes
                and replies are unavailable. The complete
                support record remains preserved.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-6 space-y-5">
          <div>
            <label
              htmlFor={`support-status-${ticketId}`}
              className="mb-2 block text-sm font-medium text-[#10243c]"
            >
              Update ticket status
            </label>

            <select
              id={`support-status-${ticketId}`}
              value={selectedStatus}
              disabled={busy}
              onChange={(event) =>
                changeSelection(
                  event.target.value as SupportStatus
                )
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm text-[#10243c] outline-none transition focus:border-[#b99a5d] focus:ring-2 focus:ring-[#d4b477]/20 disabled:cursor-not-allowed disabled:bg-slate-100"
            >
              <option value={status}>
                {MANAGEMENT_SUPPORT_STATUS_LABELS[status]}
                {" (Current)"}
              </option>

              {allowedTransitions.map((nextStatus) => (
                <option
                  key={nextStatus}
                  value={nextStatus}
                >
                  {MANAGEMENT_SUPPORT_STATUS_LABELS[
                    nextStatus
                  ]}
                </option>
              ))}
            </select>

            <p className="mt-2 text-xs leading-relaxed text-slate-500">
              {STATUS_DESCRIPTIONS[selectedStatus]}
            </p>
          </div>

          {isResolution && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />

                <div>
                  <p className="text-sm font-semibold text-emerald-800">
                    Resolve support request
                  </p>

                  <p className="mt-2 text-xs leading-relaxed text-emerald-800">
                    The author will receive a support
                    notification. Further replies will
                    be disabled unless the ticket is
                    reopened.
                  </p>

                  {isEscalated && (
                    <p className="mt-2 text-xs font-medium leading-relaxed text-emerald-800">
                      The active escalation will be
                      cleared automatically.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {isReopening && (
            <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
              <div className="flex items-start gap-2">
                <RefreshCw className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />

                <div>
                  <p className="text-sm font-semibold text-blue-800">
                    Reopen support request
                  </p>

                  <p className="mt-2 text-xs leading-relaxed text-blue-800">
                    This ticket will return to active
                    management. Communication will become
                    available again, and the author will
                    receive a support notification.
                  </p>
                </div>
              </div>
            </div>
          )}

          {isClosure && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />

                <div>
                  <p className="text-sm font-semibold text-red-800">
                    Permanent ticket closure
                  </p>

                  <p className="mt-2 text-xs leading-relaxed text-red-800">
                    This action cannot be reversed through
                    the support workspace. The ticket
                    cannot be reopened, and further
                    replies will be disabled. All existing
                    support records will be preserved.
                  </p>
                </div>
              </div>
            </div>
          )}

          {requiresConfirmation && (
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-4">
              <input
                type="checkbox"
                checked={confirmed}
                disabled={busy}
                onChange={(event) =>
                  setConfirmation(
                    event.target.checked
                      ? confirmationKey
                      : null
                  )
                }
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#10243c]"
              />

              <span className="text-xs leading-relaxed text-slate-600">
                {isClosure
                  ? "I understand that this ticket will be permanently closed and cannot be reopened."
                  : isResolution
                    ? "I confirm that this support request has been adequately addressed and may be marked as resolved."
                    : "I confirm that this support request requires further assistance and should be reopened."}
              </span>
            </label>
          )}

          <button
            type="button"
            onClick={saveStatus}
            disabled={
              busy ||
              !hasChanges ||
              !validTransition ||
              (requiresConfirmation && !confirmed)
            }
            className={`flex w-full items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-50 ${
              isClosure
                ? "bg-red-700 hover:bg-red-800"
                : isResolution
                  ? "bg-emerald-700 hover:bg-emerald-800"
                  : "bg-[#10243c] hover:bg-[#1c3653]"
            }`}
          >
            {submitting || isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : isClosure ? (
              <LockKeyhole className="h-4 w-4" />
            ) : isResolution ? (
              <CheckCircle2 className="h-4 w-4" />
            ) : isReopening ? (
              <RefreshCw className="h-4 w-4" />
            ) : (
              <Save className="h-4 w-4" />
            )}

            {submitting
              ? "Updating ticket..."
              : isPending
                ? "Refreshing ticket..."
                : refreshRequired
                  ? "Awaiting ticket refresh..."
                  : isClosure
                    ? "Close ticket permanently"
                    : isResolution
                      ? "Resolve ticket"
                      : isReopening
                        ? "Reopen ticket"
                        : "Save status"}
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-xs leading-relaxed text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div
          role="status"
          className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs leading-relaxed text-emerald-800"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {refreshRequired && !isPending && (
        <p className="mt-3 text-xs leading-relaxed text-amber-700">
          The status update was accepted. Refresh the
          ticket to confirm its latest state before
          making further changes.
        </p>
      )}

      <button
        type="button"
        onClick={refreshTicket}
        disabled={submitting || isPending}
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-medium text-[#10243c] transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <RefreshCw
          className={`h-4 w-4 ${
            isPending ? "animate-spin" : ""
          }`}
        />
        Refresh ticket
      </button>

      <div className="mt-6 border-t border-slate-200 pt-5">
        <div className="flex items-start gap-2">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#b99a5d]" />

          <p className="text-xs leading-relaxed text-slate-500">
            Status changes are restricted to authorized
            administrators and managers. All transitions
            are validated by the database and recorded
            in the confidential ticket activity history.
            Resolution, reopening and closure generate
            relevant author support notifications.
          </p>
        </div>
      </div>
    </section>
  );
}
