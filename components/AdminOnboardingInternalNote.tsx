
'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

export type OnboardingInternalNote = {
  id: string;
  actor_id: string | null;
  actor_name: string | null;
  note: string;
  created_at: string;
};

type AdminOnboardingInternalNoteProps = {
  applicationId: string;
  applicationNumber: string;
  applicationStatus: string;
  expectedUpdatedAt: string;
  assignedTo: string | null;
  currentUserId: string;
  currentUserRole: 'admin' | 'manager';
  notes: OnboardingInternalNote[];
  canAddNote: boolean;
  historyAvailable: boolean;
  disabledReason?: string | null;
};

type ApiResponse = {
  ok?: boolean;
  code?: string;
  error?: string;
  message?: string;
  application_id?: string;
  note_id?: string;
  request_id?: string;
  event_type?: string;
  visibility?: string;
  created_at?: string;
};

type PendingNote = {
  requestId: string;
  note: string;
  expectedUpdatedAt: string;
};

const MAX_NOTE_LENGTH = 10000;

const eligibleStatuses = new Set([
  'submitted',
  'under_review',
  'clarification_required',
  'assessment_completed',
  'author_accepted',
]);

function formatDate(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return 'Date unavailable';
  }

  return new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  }).format(date) + ' UTC';
}

export default function AdminOnboardingInternalNote({
  applicationId,
  applicationNumber,
  applicationStatus,
  expectedUpdatedAt,
  assignedTo,
  currentUserId,
  currentUserRole,
  notes,
  canAddNote,
  historyAvailable,
  disabledReason,
}: AdminOnboardingInternalNoteProps) {
  const router = useRouter();

  const [note, setNote] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [error, setError] =
    useState<string | null>(null);

  const [success, setSuccess] =
    useState<string | null>(null);

  const [requiresRefresh, setRequiresRefresh] =
    useState(false);

  const [uncertainRequestId, setUncertainRequestId] =
    useState<string | null>(null);

  const [savedNoteId, setSavedNoteId] =
    useState<string | null>(null);

  const submissionLock = useRef(false);

  const pendingRequest =
    useRef<PendingNote | null>(null);

  // ==============================================
  // 1. Management permissions
  // ==============================================

  const isAdministrator =
    currentUserRole === 'admin';

  const isAssignedManager =
    currentUserRole === 'manager' &&
    assignedTo === currentUserId;

  const hasManagementAccess =
    isAdministrator || isAssignedManager;

  const eligibleStatus =
    eligibleStatuses.has(applicationStatus);

  const noteAvailable =
    hasManagementAccess &&
    eligibleStatus &&
    canAddNote &&
    historyAvailable &&
    !disabledReason;

  const normalizedNote = note.trim();

  const validNote =
    normalizedNote.length > 0 &&
    normalizedNote.length <= MAX_NOTE_LENGTH;

  const savedNoteVisible =
    savedNoteId === null ||
    notes.some((item) => item.id === savedNoteId);

  const awaitingHistory =
    !savedNoteVisible;

  const recoveredNoteVisible =
    uncertainRequestId !== null &&
    notes.some(
      (item) => item.id === uncertainRequestId
    );

  const canSubmit =
    noteAvailable &&
    validNote &&
    confirmed &&
    !isSubmitting &&
    !requiresRefresh &&
    !awaitingHistory;

  // ==============================================
  // 2. Note editing and request protection
  // ==============================================

  function updateNote(value: string) {
    if (
      isSubmitting ||
      requiresRefresh ||
      awaitingHistory
    ) {
      return;
    }

    setNote(value);
    setConfirmed(false);
    setError(null);
    setSuccess(null);

    pendingRequest.current = null;
  }

  function requireApplicationRefresh(
    message: string,
    uncertainId?: string
  ) {
    setRequiresRefresh(true);
    setConfirmed(false);
    setError(message);

    if (uncertainId) {
      setUncertainRequestId(uncertainId);
    }
  }

  function refreshHistory() {
    if (!isSubmitting) {
      router.refresh();
    }
  }

  function acknowledgeRecoveredNote() {
    if (!recoveredNoteVisible) {
      return;
    }

    setNote('');
    setConfirmed(false);
    setError(null);
    setRequiresRefresh(false);
    setUncertainRequestId(null);

    pendingRequest.current = null;

    setSuccess(
      'The previous note was located in the confidential history. No duplicate note was created.'
    );
  }

  function retryUncertainRequest() {
    const pending = pendingRequest.current;

    if (
      !pending ||
      recoveredNoteVisible ||
      !noteAvailable ||
      isSubmitting ||
      pending.expectedUpdatedAt !== expectedUpdatedAt
    ) {
      return;
    }

    // Retain the original request identifier,
    // timestamp and note content.
    // Never generate a new identifier for this retry.

    setRequiresRefresh(false);
    setConfirmed(false);
    setError(null);
    setUncertainRequestId(null);
  }

  // ==============================================
  // 3. Submit the confidential internal note
  // ==============================================

  async function submitNote() {
    if (
      submissionLock.current ||
      !canSubmit
    ) {
      return;
    }

    submissionLock.current = true;

    setIsSubmitting(true);
    setError(null);
    setSuccess(null);

    try {
      let pending = pendingRequest.current;

      if (!pending) {
        pending = {
          requestId: crypto.randomUUID(),
          note: normalizedNote,
          expectedUpdatedAt,
        };

        pendingRequest.current = pending;
      }

      if (
        pending.note !== normalizedNote ||
        pending.expectedUpdatedAt !==
          expectedUpdatedAt
      ) {
        requireApplicationRefresh(
          'The note request or application version has changed. Verify the confidential history before continuing.',
          pending.requestId
        );

        return;
      }

      // Preserve the original PostgreSQL timestamp.
      // Do not convert it through JavaScript Date.

      const response = await fetch(
        '/api/admin/onboarding/internal-note',
        {
          method: 'POST',

          credentials: 'same-origin',

          cache: 'no-store',

          headers: {
            'Content-Type': 'application/json',
          },

          body: JSON.stringify({
            application_id: applicationId,

            expected_updated_at:
              pending.expectedUpdatedAt,

            request_id: pending.requestId,

            note: pending.note,
          }),
        }
      );

      const result: ApiResponse | null =
        await response.json().catch(() => null);

      // ============================================
      // 4. Handle unsuccessful API responses
      // ============================================

      if (!response.ok || !result?.ok) {
        setConfirmed(false);

        if (response.status === 401) {
          requireApplicationRefresh(
            'Your session has expired. Sign in again and verify the note history before continuing.',
            pending.requestId
          );

          return;
        }

        if (response.status === 403) {
          requireApplicationRefresh(
            'You are not authorized to add an internal note to this application.'
          );

          return;
        }

        if (
          response.status === 409 ||
          result?.code === 'UPDATE_CONFLICT'
        ) {
          requireApplicationRefresh(
            result?.error ||
              'The application or note request has changed. Refresh and verify the confidential history.',
            pending.requestId
          );

          return;
        }

        if (
          response.status >= 500 ||
          !result
        ) {
          requireApplicationRefresh(
            'The note submission could not be confirmed. Refresh the confidential history before attempting recovery.',
            pending.requestId
          );

          return;
        }

        if (
          response.status === 400 ||
          response.status === 422
        ) {
          pendingRequest.current = null;

          setError(
            result.error ||
              'The internal note does not meet the validation requirements.'
          );

          return;
        }

        requireApplicationRefresh(
          'The note submission could not be verified. Check the confidential history before continuing.',
          pending.requestId
        );

        return;
      }

      // ============================================
      // 5. Verify successful note creation
      // ============================================

      if (
        result.application_id !== applicationId ||
        result.request_id !== pending.requestId ||
        result.note_id !== pending.requestId ||
        result.event_type !== 'internal_note_added' ||
        result.visibility !== 'management_only' ||
        typeof result.created_at !== 'string'
      ) {
        requireApplicationRefresh(
          'The saved note could not be verified. Refresh the confidential history before continuing.',
          pending.requestId
        );

        return;
      }

      // ============================================
      // 6. Complete the operation
      // ============================================

      setSavedNoteId(result.note_id);

      setNote('');
      setConfirmed(false);
      setRequiresRefresh(false);
      setUncertainRequestId(null);

      pendingRequest.current = null;

      setSuccess(
        'Your confidential internal note has been saved successfully.'
      );

      // Internal notes do not modify the application
      // timestamp. Wait for the saved note to appear
      // in the refreshed history instead.

      router.refresh();
    } catch {
      requireApplicationRefresh(
        'A connection error occurred. Verify the confidential history before attempting to recover this note.',
        pendingRequest.current?.requestId
      );
    } finally {
      submissionLock.current = false;
      setIsSubmitting(false);
    }
  }

  // ==============================================
  // 7. Prevent unauthorized interface rendering
  // ==============================================

  if (!hasManagementAccess) {
    return null;
  }

  // ==============================================
  // 8. Render the confidential workspace
  // ==============================================

  return (
    <section
      className="rounded-xl border border-slate-200 bg-white p-6 mt-6"
      aria-labelledby="onboarding-internal-notes-heading"
    >
      <header>
        <p className="text-xs font-semibold tracking-wider text-[#a67c36]">
          CONFIDENTIAL MANAGEMENT WORKSPACE
        </p>

        <div className="flex flex-wrap items-center justify-between gap-3 mt-3">
          <h3
            id="onboarding-internal-notes-heading"
            className="font-serif text-2xl text-slate-900"
          >
            Internal Notes
          </h3>

          <span className="rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
            Management Only
          </span>
        </div>

        <p className="text-sm text-slate-600 mt-3 leading-relaxed">
          Record confidential observations,
          assessment considerations and management
          decisions for application
          {' '}{applicationNumber}.
        </p>
      </header>

      {/* Confidentiality notice */}

      <div className="rounded-lg border border-slate-200 bg-slate-50 p-5 mt-6">
        <h4 className="text-sm font-semibold text-slate-900">
          Confidential Management Records
        </h4>

        <p className="text-sm text-slate-600 mt-2 leading-relaxed">
          Internal notes are intended exclusively
          for authorized management personnel.
          They are separate from author-facing
          assessments and clarification requests.
        </p>

        <p className="text-xs text-slate-500 mt-3 leading-relaxed">
          Saved notes are retained as historical
          records. Do not include passwords,
          payment credentials or unnecessary
          sensitive personal information.
        </p>
      </div>

      {/* Note submission */}

      <div className="border-t pt-7 mt-7">
        <h4 className="font-semibold text-lg text-slate-900">
          Add Internal Note
        </h4>

        {!noteAvailable ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-5 mt-5">
            <p className="text-sm text-amber-900 leading-relaxed">
              {disabledReason ||
                (!historyAvailable
                  ? 'The confidential note history is currently unavailable. Note submission has been disabled until the history can be verified.'
                  : 'Adding internal notes is not available for the current application status or management permissions.')}
            </p>
          </div>
        ) : (
          <form
            className="mt-5"
            onSubmit={(event) => {
              event.preventDefault();
              void submitNote();
            }}
          >
            <label
              htmlFor="onboarding-internal-note"
              className="block text-sm font-semibold text-slate-800"
            >
              Confidential Note
            </label>

            <textarea
              id="onboarding-internal-note"
              value={note}
              onChange={(event) =>
                updateNote(event.target.value)
              }
              maxLength={MAX_NOTE_LENGTH}
              rows={8}
              required
              disabled={
                isSubmitting ||
                requiresRefresh ||
                awaitingHistory
              }
              placeholder="Enter your confidential management observations here..."
              className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 mt-3 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#a67c36] disabled:bg-slate-100"
            />

            <div className="flex flex-wrap items-center justify-between gap-3 mt-2">
              <p className="text-xs text-slate-500">
                Plain text only.
              </p>

              <p className="text-xs text-slate-500">
                {note.length.toLocaleString()}
                {' / '}
                {MAX_NOTE_LENGTH.toLocaleString()}
                {' characters'}
              </p>
            </div>

            <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-5 mt-5">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(event) =>
                  setConfirmed(
                    event.target.checked
                  )
                }
                disabled={
                  !validNote ||
                  isSubmitting ||
                  requiresRefresh ||
                  awaitingHistory
                }
                className="mt-1 h-4 w-4 accent-[#a67c36]"
              />

              <span className="text-sm text-slate-700 leading-relaxed">
                I confirm that this note is
                intended for confidential
                management use and should be
                retained in the application’s
                internal history.
              </span>
            </label>

            <button
              type="submit"
              disabled={!canSubmit}
              aria-busy={isSubmitting}
              className="rounded-lg bg-slate-900 text-white px-6 py-3 mt-5 text-sm font-semibold hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting
                ? 'Saving Internal Note...'
                : 'Save Internal Note'}
            </button>
          </form>
        )}
      </div>

      {/* Error feedback */}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-5 mt-6"
        >
          <h4 className="text-sm font-semibold text-red-900">
            Internal Note Notice
          </h4>

          <p className="text-sm text-red-800 mt-2 leading-relaxed">
            {error}
          </p>
        </div>
      )}

      {/* Success feedback */}

      {success && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 p-5 mt-6"
        >
          <h4 className="text-sm font-semibold text-emerald-900">
            Internal Note Saved
          </h4>

          <p className="text-sm text-emerald-800 mt-2 leading-relaxed">
            {success}
          </p>
        </div>
      )}

      {/* Conflict and recovery protection */}

      {(requiresRefresh || awaitingHistory) && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-5 mt-6">
          <h4 className="text-sm font-semibold text-amber-900">
            History Verification Required
          </h4>

          <p className="text-sm text-amber-900 mt-2 leading-relaxed">
            Refresh the confidential history
            and verify whether the note has
            already been recorded before
            submitting another request.
          </p>

          {uncertainRequestId && (
            <p className="text-xs text-amber-900 mt-3 break-all">
              Request reference:
              {' '}{uncertainRequestId}
            </p>
          )}

          <button
            type="button"
            onClick={refreshHistory}
            disabled={isSubmitting}
            className="rounded-lg border border-amber-300 bg-white px-4 py-2 mt-4 text-sm font-semibold text-amber-900"
          >
            Refresh Confidential History
          </button>

          {recoveredNoteVisible && (
            <div className="mt-4">
              <p className="text-sm font-semibold text-emerald-800">
                The previous note has been
                located in the history.
              </p>

              <button
                type="button"
                onClick={acknowledgeRecoveredNote}
                className="rounded-lg bg-slate-900 text-white px-4 py-2 mt-3 text-sm font-semibold"
              >
                Confirm Recovered Note
              </button>
            </div>
          )}

          {requiresRefresh &&
            uncertainRequestId &&
            !recoveredNoteVisible &&
            noteAvailable &&
            pendingRequest.current
              ?.expectedUpdatedAt ===
                expectedUpdatedAt && (
              <div className="border-t border-amber-200 pt-4 mt-4">
                <p className="text-xs text-amber-900 leading-relaxed">
                  If the original note cannot
                  be located, you may prepare
                  the same request for another
                  attempt using its original
                  request identifier.
                </p>

                <button
                  type="button"
                  onClick={retryUncertainRequest}
                  disabled={isSubmitting}
                  className="text-sm font-semibold text-amber-900 underline mt-3"
                >
                  Prepare Same Request Again
                </button>
              </div>
            )}

          {requiresRefresh && (
            <div className="border-t border-amber-200 pt-4 mt-4">
              <p className="text-xs text-amber-900 leading-relaxed">
                A full page reload will discard
                unsaved note text and the
                current recovery reference.
                Verify the history first.
              </p>

              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  if (
                    window.confirm(
                      'Reload this application? Unsaved note text and recovery information will be discarded.'
                    )
                  ) {
                    window.location.reload();
                  }
                }}
                className="text-sm font-semibold text-amber-900 underline mt-3"
              >
                Reload Application
              </button>
            </div>
          )}
        </div>
      )}

      {/* Confidential note history */}

      <div className="border-t pt-7 mt-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h4 className="font-semibold text-lg text-slate-900">
            Confidential Note History
          </h4>

          {historyAvailable && (
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
              {notes.length} loaded
            </span>
          )}
        </div>

        <p className="text-sm text-slate-600 mt-3 leading-relaxed">
          Review previously recorded management
          observations. Historical notes are
          displayed as read-only records.
        </p>

        {!historyAvailable ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-5 mt-5">
            <p className="text-sm text-amber-900">
              Confidential note history could
              not be loaded.
            </p>

            <button
              type="button"
              onClick={refreshHistory}
              className="text-sm font-semibold text-amber-900 underline mt-3"
            >
              Refresh History
            </button>
          </div>
        ) : notes.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-8 mt-5 text-center">
            <h5 className="text-sm font-semibold text-slate-800">
              No internal notes recorded
            </h5>

            <p className="text-sm text-slate-500 mt-2">
              Saved management notes will
              appear here.
            </p>
          </div>
        ) : (
          <div className="space-y-4 mt-5">
            {notes.map((item) => (
              <article
                key={item.id}
                className="rounded-lg border border-slate-200 bg-white p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {item.actor_name?.trim() ||
                        'Management account'}
                    </p>

                    <p className="text-xs text-slate-500 mt-1">
                      {formatDate(
                        item.created_at
                      )}
                    </p>
                  </div>

                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                    Internal Record
                  </span>
                </div>

                <p className="whitespace-pre-wrap break-words text-sm text-slate-700 leading-relaxed border-t pt-4 mt-4">
                  {item.note}
                </p>

                <p className="text-xs text-slate-400 break-all mt-4">
                  Reference: {item.id}
                </p>
              </article>
            ))}
          </div>
        )}
      </div>

      {/* Security footer */}

      <footer className="border-t pt-5 mt-7">
        <p className="text-xs text-slate-500 leading-relaxed">
          Internal notes are processed through
          Legavora’s authenticated management
          API. Final authorization, lifecycle
          validation, request duplication
          protection and confidential record
          storage are enforced by the database.
        </p>
      </footer>
    </section>
  );
}
