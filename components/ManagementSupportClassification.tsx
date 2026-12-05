
"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Tags,
  Save,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  Loader2,
  LockKeyhole,
} from "lucide-react";

import { browserDb } from "@/lib/supabase-browser";

import {
  SUPPORT_CATEGORIES,
  SUPPORT_PRIORITIES,
  SUPPORT_CATEGORY_LABELS,
  SUPPORT_PRIORITY_LABELS,
  SUPPORT_PRIORITY_DESCRIPTIONS,
  SUPPORT_PRIORITY_STYLES,
  type SupportCategory,
  type SupportPriority,
  type SupportStatus,
} from "@/lib/support";

interface ManagementSupportClassificationProps {
  ticketId: string;
  status: SupportStatus;
  category: SupportCategory;
  priority: SupportPriority;
}

export default function ManagementSupportClassification({
  ticketId,
  status,
  category,
  priority,
}: ManagementSupportClassificationProps) {
  const router = useRouter();

  const [currentCategory, setCurrentCategory] =
    useState<SupportCategory>(category);

  const [currentPriority, setCurrentPriority] =
    useState<SupportPriority>(priority);

  const [selectedCategory, setSelectedCategory] =
    useState<SupportCategory>(category);

  const [selectedPriority, setSelectedPriority] =
    useState<SupportPriority>(priority);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const operationLock = useRef(false);

  const isLocked =
    status === "resolved" || status === "closed";

  const hasChanges =
    selectedCategory !== currentCategory ||
    selectedPriority !== currentPriority;

  function clearFeedback() {
    setError("");
    setSuccess("");
  }

  function resetChanges() {
    setSelectedCategory(currentCategory);
    setSelectedPriority(currentPriority);
    clearFeedback();
  }

  async function saveClassification() {
    if (
      operationLock.current ||
      saving ||
      isLocked ||
      !hasChanges
    ) {
      return;
    }

    clearFeedback();

    if (
      !SUPPORT_CATEGORIES.includes(selectedCategory) ||
      !SUPPORT_PRIORITIES.includes(selectedPriority)
    ) {
      setError("Please select a valid category and priority.");
      return;
    }

    operationLock.current = true;
    setSaving(true);

    try {
      const db = browserDb();

      const { data, error: rpcError } = await db.rpc(
        "update_support_ticket_classification",
        {
          p_ticket_id: ticketId,
          p_category:
            selectedCategory !== currentCategory
              ? selectedCategory
              : null,
          p_priority:
            selectedPriority !== currentPriority
              ? selectedPriority
              : null,
        }
      );

      if (rpcError) {
        setError(
          "Unable to update ticket classification. Refresh the page and try again."
        );
        return;
      }

      if (data !== true) {
        setSuccess(
          "No additional classification changes were required."
        );
        router.refresh();
        return;
      }

      setCurrentCategory(selectedCategory);
      setCurrentPriority(selectedPriority);

      setSuccess(
        "Ticket classification updated successfully."
      );

      router.refresh();
    } catch {
      setError(
        "The update could not be confirmed. Refresh the page before trying again."
      );
    } finally {
      operationLock.current = false;
      setSaving(false);
    }
  }

  return (
    <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex items-start gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[#10243c]">
          <Tags size={22} />
        </div>

        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-[#10243c]">
            Ticket classification
          </h2>

          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            Manage the category and operational priority
            of this support request.
          </p>
        </div>
      </div>

      <div className="mt-6 space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Current category
          </p>

          <p className="mt-2 text-sm font-semibold text-[#10243c]">
            {SUPPORT_CATEGORY_LABELS[currentCategory]}
          </p>
        </div>

        <div className="border-t border-slate-200 pt-4">
          <p className="text-xs font-medium text-slate-500">
            Current priority
          </p>

          <span
            className={`mt-2 inline-flex rounded-full px-3 py-1 text-xs font-medium ${SUPPORT_PRIORITY_STYLES[currentPriority]}`}
          >
            {SUPPORT_PRIORITY_LABELS[currentPriority]}
          </span>
        </div>
      </div>

      {isLocked ? (
        <div className="mt-5 flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <LockKeyhole
            size={18}
            className="mt-0.5 shrink-0 text-slate-500"
          />

          <div>
            <p className="text-sm font-semibold text-slate-700">
              Classification locked
            </p>

            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Classification cannot be changed while
              this ticket is resolved or closed.
            </p>
          </div>
        </div>
      ) : (
        <div className="mt-6 space-y-5">
          <div>
            <label
              htmlFor="management-support-category"
              className="mb-2 block text-sm font-medium text-[#10243c]"
            >
              Support category
            </label>

            <select
              id="management-support-category"
              value={selectedCategory}
              disabled={saving}
              onChange={(event) => {
                setSelectedCategory(
                  event.target.value as SupportCategory
                );
                clearFeedback();
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm text-[#10243c] outline-none transition focus:border-[#b38b45] focus:ring-2 focus:ring-[#d4b477]/30 disabled:opacity-60"
            >
              {SUPPORT_CATEGORIES.map((item) => (
                <option key={item} value={item}>
                  {SUPPORT_CATEGORY_LABELS[item]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="management-support-priority"
              className="mb-2 block text-sm font-medium text-[#10243c]"
            >
              Priority level
            </label>

            <select
              id="management-support-priority"
              value={selectedPriority}
              disabled={saving}
              onChange={(event) => {
                setSelectedPriority(
                  event.target.value as SupportPriority
                );
                clearFeedback();
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm text-[#10243c] outline-none transition focus:border-[#b38b45] focus:ring-2 focus:ring-[#d4b477]/30 disabled:opacity-60"
            >
              {SUPPORT_PRIORITIES.map((item) => (
                <option key={item} value={item}>
                  {SUPPORT_PRIORITY_LABELS[item]}
                </option>
              ))}
            </select>

            <p className="mt-2 text-xs leading-relaxed text-slate-500">
              {SUPPORT_PRIORITY_DESCRIPTIONS[selectedPriority]}
            </p>
          </div>

          {selectedPriority === "urgent" && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3">
              <AlertCircle
                size={17}
                className="mt-0.5 shrink-0 text-red-600"
              />

              <div>
                <p className="text-xs font-semibold text-red-800">
                  Urgent priority selected
                </p>

                <p className="mt-1 text-xs leading-relaxed text-red-700">
                  Reserve urgent priority for support
                  requests requiring immediate operational
                  attention. Urgent priority does not
                  automatically escalate the ticket.
                </p>
              </div>
            </div>
          )}

          {hasChanges && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
              <p className="text-xs font-semibold text-amber-900">
                Pending classification changes
              </p>

              {selectedCategory !== currentCategory && (
                <p className="mt-2 break-words text-xs leading-relaxed text-amber-800">
                  Category:{" "}
                  {SUPPORT_CATEGORY_LABELS[currentCategory]}
                  {" → "}
                  {SUPPORT_CATEGORY_LABELS[selectedCategory]}
                </p>
              )}

              {selectedPriority !== currentPriority && (
                <p className="mt-2 break-words text-xs leading-relaxed text-amber-800">
                  Priority:{" "}
                  {SUPPORT_PRIORITY_LABELS[currentPriority]}
                  {" → "}
                  {SUPPORT_PRIORITY_LABELS[selectedPriority]}
                </p>
              )}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs leading-relaxed text-red-700"
            >
              <AlertCircle
                size={17}
                className="shrink-0"
              />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs leading-relaxed text-emerald-700"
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
            disabled={saving || !hasChanges}
            onClick={saveClassification}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#d4b477] px-4 py-3 text-sm font-semibold text-[#10243c] transition hover:bg-[#c6a15f] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? (
              <Loader2
                size={17}
                className="animate-spin"
              />
            ) : (
              <Save size={17} />
            )}

            {saving
              ? "Saving classification..."
              : "Save classification"}
          </button>

          {hasChanges && (
            <button
              type="button"
              disabled={saving}
              onClick={resetChanges}
              className="w-full rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
            >
              Discard changes
            </button>
          )}
        </div>
      )}

      <div className="mt-6 flex items-start gap-2 border-t border-slate-200 pt-5">
        <ShieldCheck
          size={17}
          className="mt-0.5 shrink-0 text-[#b38b45]"
        />

        <p className="text-xs leading-relaxed text-slate-500">
          Classification changes are restricted to
          authorized administrators and managers and
          recorded in the confidential ticket activity
          history.
        </p>
      </div>
    </section>
  );
}
