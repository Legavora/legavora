"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ShieldCheck,
  ShieldAlert,
  CheckCircle2,
  Loader2,
  LockKeyhole,
  Clock,
} from "lucide-react";
import { browserDb } from "@/lib/supabase-browser";
import {
  formatSupportDate,
  isActiveSupportTicket,
  type SupportStatus,
} from "@/lib/support";

interface ManagementSupportEscalationProps {
  ticketId: string;
  status: SupportStatus;
  isEscalated: boolean;
  escalatedAt: string | null;
}

export default function ManagementSupportEscalation({
  ticketId,
  status,
  isEscalated,
  escalatedAt,
}: ManagementSupportEscalationProps) {
  const router = useRouter();

  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [awaitingRefresh, setAwaitingRefresh] =
    useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const operationLock = useRef(false);

  const active = isActiveSupportTicket(status);
  const reasonLength = Array.from(reason.trim()).length;
  const validReason =
    reasonLength >= 5 && reasonLength <= 2000;

  const disabled =
    !active ||
    busy ||
    awaitingRefresh ||
    !validReason ||
    !confirmed;

  async function updateEscalation() {
    if (disabled || operationLock.current) return;

    operationLock.current = true;
    setBusy(true);
    setError("");
    setSuccess("");

    const nextState = !isEscalated;

    try {
      const db = browserDb();

      const { data, error: rpcError } = await db.rpc(
        "set_support_ticket_escalation",
        {
          p_ticket_id: ticketId,
          p_is_escalated: nextState,
          p_reason: reason.trim(),
        }
      );

      if (rpcError) {
        const allowedErrors = [
          "Authentication required",
          "Management access required",
          "Escalation state must be provided",
          "Escalation reason must contain 5 to 2000 characters",
          "Support ticket unavailable",
          "Ticket must be active before changing escalation",
        ];

        setError(
          allowedErrors.includes(rpcError.message)
            ? rpcError.message
            : "Unable to update escalation. Refresh the ticket before trying again."
        );

        return;
      }

      if (data !== true && data !== false) {
        setError(
          "The operation could not be confirmed. Refresh the ticket before trying again."
        );
        return;
      }

      setReason("");
      setConfirmed(false);
      setAwaitingRefresh(true);

      if (data === false) {
        setSuccess(
          "The requested escalation state is already recorded."
        );
      } else {
        setSuccess(
          nextState
            ? "Support ticket escalated successfully."
            : "Ticket escalation removed successfully."
        );
      }

      router.refresh();
    } catch {
      setError(
        "Unable to confirm the operation. Refresh the ticket before trying again."
      );
    } finally {
      setBusy(false);
      operationLock.current = false;
    }
  }

  return (
    <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex items-start gap-3">
        <div
          className={`shrink-0 rounded-xl p-3 ${
            isEscalated
              ? "bg-red-50 text-red-700"
              : "bg-slate-100 text-[#10243c]"
          }`}
        >
          <ShieldAlert size={22} />
        </div>

        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-[#10243c]">
            Ticket escalation
          </h2>

          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            Manage support requests requiring exceptional
            management attention.
          </p>
        </div>
      </div>

      <div
        className={`mt-6 rounded-xl border p-4 ${
          isEscalated
            ? "border-red-200 bg-red-50"
            : "border-slate-200 bg-slate-50"
        }`}
      >
        <p className="text-xs text-slate-600">
          Current escalation status
        </p>

        <div className="mt-2 flex flex-wrap items-center gap-2">
          {isEscalated ? (
            <>
              <AlertTriangle
                size={17}
                className="text-red-700"
              />

              <span className="text-sm font-semibold text-red-800">
                Escalated
              </span>
            </>
          ) : (
            <>
              <ShieldCheck
                size={17}
                className="text-emerald-700"
              />

              <span className="text-sm font-semibold text-slate-800">
                Not escalated
              </span>
            </>
          )}
        </div>

        {isEscalated && escalatedAt && (
          <div className="mt-3 flex items-start gap-2 border-t border-red-200 pt-3 text-xs text-red-800">
            <Clock size={14} className="mt-0.5 shrink-0" />

            <div>
              <p>Escalated on</p>

              <p className="mt-1 font-medium">
                {formatSupportDate(escalatedAt)}
              </p>
            </div>
          </div>
        )}
      </div>

      {!active ? (
        <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <p className="text-sm font-medium text-slate-700">
            Escalation controls unavailable
          </p>

          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            Only active support tickets can be escalated
            or have their escalation removed manually.
          </p>
        </div>
      ) : (
        <>
          <div
            className={`mt-5 rounded-xl border p-4 ${
              isEscalated
                ? "border-blue-200 bg-blue-50 text-blue-800"
                : "border-amber-200 bg-amber-50 text-amber-900"
            }`}
          >
            <div className="flex items-start gap-2">
              {isEscalated ? (
                <ShieldCheck
                  size={17}
                  className="mt-0.5 shrink-0"
                />
              ) : (
                <AlertTriangle
                  size={17}
                  className="mt-0.5 shrink-0"
                />
              )}

              <div>
                <p className="text-sm font-semibold">
                  {isEscalated
                    ? "Remove escalation"
                    : "Escalate support request"}
                </p>

                <p className="mt-2 text-xs leading-relaxed">
                  {isEscalated
                    ? "Remove exceptional management attention while preserving the complete support record."
                    : "Flag this ticket for exceptional management attention. Eligible management personnel will receive a support notification."}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-5">
            <label
              htmlFor={`escalation-reason-${ticketId}`}
              className="block text-sm font-medium text-[#10243c]"
            >
              {isEscalated
                ? "Reason for removing escalation"
                : "Reason for escalation"}
            </label>

            <textarea
              id={`escalation-reason-${ticketId}`}
              value={reason}
              onChange={(event) => {
                setReason(event.target.value);
                setConfirmed(false);
                setError("");
                setSuccess("");
              }}
              disabled={busy || awaitingRefresh}
              rows={5}
              maxLength={2000}
              placeholder={
                isEscalated
                  ? "Explain why exceptional management attention is no longer required..."
                  : "Explain why this support request requires exceptional management attention..."
              }
              className="mt-2 w-full resize-y rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm leading-relaxed text-slate-800 outline-none placeholder:text-slate-400 focus:border-[#d4b477] focus:ring-2 focus:ring-[#d4b477]/20 disabled:bg-slate-50"
            />

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>Minimum 5 characters</span>

              <span>
                {reasonLength.toLocaleString()}/2,000
              </span>
            </div>
          </div>

          <div className="mt-4 flex items-start gap-2 rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">
            <LockKeyhole
              size={15}
              className="mt-0.5 shrink-0 text-[#a7803d]"
            />

            <p>
              The reason is confidential and recorded
              in the management activity history.
              Do not include passwords or sensitive
              payment credentials.
            </p>
          </div>

          <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3">
            <input
              type="checkbox"
              checked={confirmed}
              disabled={
                busy ||
                awaitingRefresh ||
                !validReason
              }
              onChange={(event) =>
                setConfirmed(event.target.checked)
              }
              className="mt-0.5 h-4 w-4 shrink-0 accent-[#10243c]"
            />

            <span className="text-xs leading-relaxed text-slate-700">
              I confirm that this escalation decision
              is appropriate and should be recorded
              in the confidential support history.
            </span>
          </label>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs leading-relaxed text-red-800"
            >
              {error}
            </div>
          )}

          {success && (
            <div
              role="status"
              className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs leading-relaxed text-emerald-800"
            >
              <CheckCircle2
                size={17}
                className="shrink-0"
              />

              <span>{success}</span>
            </div>
          )}

          <button
            type="button"
            disabled={disabled}
            onClick={updateEscalation}
            className={`mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
              isEscalated
                ? "bg-[#10243c] text-white hover:bg-slate-800"
                : "bg-red-700 text-white hover:bg-red-800"
            }`}
          >
            {busy ? (
              <>
                <Loader2
                  size={17}
                  className="animate-spin"
                />

                Updating escalation...
              </>
            ) : isEscalated ? (
              <>
                <ShieldCheck size={17} />
                Remove escalation
              </>
            ) : (
              <>
                <AlertTriangle size={17} />
                Escalate ticket
              </>
            )}
          </button>

          {(awaitingRefresh || error) && (
            <button
              type="button"
              disabled={busy}
              onClick={() => window.location.reload()}
              className="mt-3 w-full rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Refresh ticket
            </button>
          )}
        </>
      )}

      <div className="mt-6 border-t border-slate-200 pt-4">
        <div className="flex items-start gap-2">
          <ShieldCheck
            size={16}
            className="mt-0.5 shrink-0 text-[#a7803d]"
          />

          <p className="text-xs leading-relaxed text-slate-500">
            Escalation is restricted to authorized
            administrators and managers. It does not
            automatically change the ticket category,
            priority or workflow status. Escalation
            is cleared automatically when a ticket
            is resolved.
          </p>
        </div>
      </div>
    </section>
  );
}
