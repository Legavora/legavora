
'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

type ManagementAccount = {
  id: string;
  full_name: string | null;
  role: 'admin' | 'manager';
};

type ManagementAction = 'assignment' | 'start-review';

type AdminOnboardingManagementProps = {
  applicationId: string;
  applicationNumber: string;
  applicationStatus: string;
  expectedUpdatedAt: string;
  assignedTo: string | null;
  currentUserId: string;
  currentUserRole: 'admin' | 'manager';
  managementAccounts: ManagementAccount[];
  canAssign: boolean;
  canStartReview: boolean;
};

type ApiResponse = {
  ok?: boolean;
  code?: string;
  error?: string;
  message?: string;
  application_id?: string;
  application_status?: string;
  application_updated_at?: string;
  assigned_to?: string | null;
};

export default function AdminOnboardingManagement({
  applicationId,
  applicationNumber,
  applicationStatus,
  expectedUpdatedAt,
  assignedTo,
  currentUserId,
  currentUserRole,
  managementAccounts,
  canAssign,
  canStartReview,
}: AdminOnboardingManagementProps) {
  const router = useRouter();

  const [selectedAccount, setSelectedAccount] =
    useState(assignedTo ?? '');

  const [confirmedAction, setConfirmedAction] =
    useState<ManagementAction | null>(null);

  const [pendingAction, setPendingAction] =
    useState<ManagementAction | null>(null);

  const [error, setError] =
    useState<string | null>(null);

  const [success, setSuccess] =
    useState<string | null>(null);

  const [blockedVersion, setBlockedVersion] =
    useState<string | null>(null);

  const submissionLock = useRef(false);

  const currentVersion =
    `${applicationId}:${expectedUpdatedAt}`;

  const requiresRefresh =
    blockedVersion === currentVersion;

  const isAdministrator =
    currentUserRole === 'admin';

  const isAssignedManager =
    currentUserRole === 'manager' &&
    assignedTo === currentUserId;

  const isSubmitting = pendingAction !== null;

  const eligibleAccounts =
    managementAccounts.filter(
      (account) =>
        account.role === 'admin' ||
        account.role === 'manager'
    );

  const selectedManagementAccount =
    eligibleAccounts.find(
      (account) => account.id === selectedAccount
    );

  const assignedManagementAccount =
    eligibleAccounts.find(
      (account) => account.id === assignedTo
    );

  const assignmentAvailable =
    isAdministrator && canAssign;

  const reviewAvailable =
    canStartReview &&
    applicationStatus === 'submitted' &&
    Boolean(assignedTo) &&
    (isAdministrator || isAssignedManager);

  const validAssignment =
    assignmentAvailable &&
    Boolean(selectedManagementAccount) &&
    selectedAccount !== assignedTo;

  const canSubmitAssignment =
    validAssignment &&
    confirmedAction === 'assignment' &&
    !isSubmitting &&
    !requiresRefresh;

  const canSubmitReview =
    reviewAvailable &&
    confirmedAction === 'start-review' &&
    !isSubmitting &&
    !requiresRefresh;

  function formatStatus(status: string) {
    return status
      .replaceAll('_', ' ')
      .replace(/\b\w/g, (letter) =>
        letter.toUpperCase()
      );
  }

  function accountLabel(
    account: ManagementAccount
  ) {
    const name =
      account.full_name?.trim() ||
      'Unnamed management account';

    const role =
      account.role === 'admin'
        ? 'Administrator'
        : 'Manager';

    return `${name} (${role})`;
  }

  function updateSelectedAccount(value: string) {
    setSelectedAccount(value);
    setConfirmedAction(null);
    setSuccess(null);

    if (!requiresRefresh) {
      setError(null);
    }
  }

  function confirmAction(
    action: ManagementAction,
    checked: boolean
  ) {
    setConfirmedAction(
      checked ? action : null
    );

    if (!requiresRefresh) {
      setError(null);
    }
  }

  function requireApplicationRefresh(
    message: string
  ) {
    setBlockedVersion(currentVersion);
    setConfirmedAction(null);
    setError(message);
  }

  // ==============================================
  // 1. Execute authenticated management operations
  // ==============================================

  async function executeAction(
    action: ManagementAction
  ) {
    if (submissionLock.current) {
      return;
    }

    if (
      action === 'assignment' &&
      !canSubmitAssignment
    ) {
      return;
    }

    if (
      action === 'start-review' &&
      !canSubmitReview
    ) {
      return;
    }

    submissionLock.current = true;

    setPendingAction(action);
    setError(null);
    setSuccess(null);

    try {
      const endpoint =
        action === 'assignment'
          ? '/api/admin/onboarding/assignment'
          : '/api/admin/onboarding/start-review';

      // Preserve the original PostgreSQL timestamp.
      // Do not convert through JavaScript Date.

      const payload =
        action === 'assignment'
          ? {
              application_id: applicationId,
              expected_updated_at:
                expectedUpdatedAt,
              assigned_to: selectedAccount,
            }
          : {
              application_id: applicationId,
              expected_updated_at:
                expectedUpdatedAt,
            };

      const response = await fetch(endpoint, {
        method: 'POST',

        credentials: 'same-origin',

        cache: 'no-store',

        headers: {
          'Content-Type': 'application/json',
        },

        body: JSON.stringify(payload),
      });

      const result: ApiResponse | null =
        await response.json().catch(() => null);

      // ============================================
      // 2. Handle unsuccessful API responses
      // ============================================

      if (!response.ok || !result?.ok) {
        setConfirmedAction(null);

        if (response.status === 401) {
          requireApplicationRefresh(
            'Your session has expired. Sign in again before continuing.'
          );

          return;
        }

        if (response.status === 403) {
          requireApplicationRefresh(
            'You are not authorized to perform this management operation.'
          );

          return;
        }

        if (
          response.status === 409 ||
          result?.code === 'UPDATE_CONFLICT'
        ) {
          requireApplicationRefresh(
            result?.error ||
              'The application has changed. Refresh the application before continuing.'
          );

          return;
        }

        if (
          response.status >= 500 ||
          !result
        ) {
          requireApplicationRefresh(
            'The operation could not be confirmed. Refresh the application and verify its current status before trying again.'
          );

          return;
        }

        setError(
          result.error ||
            'Unable to complete the management operation.'
        );

        return;
      }

      // ============================================
      // 3. Verify the successful operation
      // ============================================

      if (
        result.application_id !== applicationId ||
        typeof result.application_updated_at !==
          'string'
      ) {
        requireApplicationRefresh(
          'The operation could not be verified. Refresh the application before continuing.'
        );

        return;
      }

      if (
        action === 'assignment' &&
        result.assigned_to !== selectedAccount
      ) {
        requireApplicationRefresh(
          'The application assignment could not be confirmed. Refresh the application and verify its assignment.'
        );

        return;
      }

      if (
        action === 'start-review' &&
        result.application_status !==
          'under_review'
      ) {
        requireApplicationRefresh(
          'The review status could not be confirmed. Refresh the application before continuing.'
        );

        return;
      }

      // ============================================
      // 4. Complete the operation and refresh
      // ============================================

      setConfirmedAction(null);

      // Prevent further operations using the old
      // application timestamp while refreshing.

      setBlockedVersion(currentVersion);

      setSuccess(
        action === 'assignment'
          ? 'The onboarding application has been assigned successfully.'
          : 'The onboarding application review has started successfully.'
      );

      router.refresh();
    } catch {
      requireApplicationRefresh(
        'A connection error occurred. Refresh the application and verify whether the operation was completed before trying again.'
      );
    } finally {
      submissionLock.current = false;
      setPendingAction(null);
    }
  }

  // ==============================================
  // 5. Render management controls
  // ==============================================

  return (
    <section
      className="rounded-xl border border-slate-200 bg-white p-6 mt-6"
      aria-labelledby="onboarding-management-heading"
    >
      <header>
        <p className="text-xs font-semibold tracking-wider text-[#a67c36]">
          MANAGEMENT OPERATIONS
        </p>

        <h3
          id="onboarding-management-heading"
          className="font-serif text-2xl mt-3"
        >
          Application Assignment and Review
        </h3>

        <p className="text-sm text-slate-600 mt-3 leading-relaxed">
          Manage responsibility and initiate the
          publishing assessment process for
          application {applicationNumber}.
        </p>
      </header>

      {/* Current management information */}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 rounded-lg border bg-slate-50 p-5 mt-6">
        <div>
          <p className="text-xs text-slate-500">
            Current Application Status
          </p>

          <p className="font-semibold text-slate-800 mt-2">
            {formatStatus(applicationStatus)}
          </p>
        </div>

        <div>
          <p className="text-xs text-slate-500">
            Current Management Assignment
          </p>

          <p className="font-semibold text-slate-800 mt-2">
            {!assignedTo
              ? 'Unassigned'
              : assignedTo === currentUserId
                ? 'Assigned to you'
                : assignedManagementAccount
                  ? accountLabel(
                      assignedManagementAccount
                    )
                  : 'Assigned management account'}
          </p>
        </div>
      </div>

      {/* Administrator assignment controls */}

      {isAdministrator && (
        <div className="border-t pt-7 mt-7">
          <h4 className="font-semibold text-lg text-slate-900">
            {assignedTo
              ? 'Reassign Application'
              : 'Assign Application'}
          </h4>

          <p className="text-sm text-slate-600 mt-3 leading-relaxed">
            Select an eligible management account
            responsible for reviewing this author
            onboarding application.
          </p>

          {!assignmentAvailable ? (
            <div className="rounded-lg border bg-slate-50 p-5 mt-5">
              <p className="text-sm text-slate-600">
                Assignment is not available for
                the current application status.
              </p>
            </div>
          ) : eligibleAccounts.length === 0 ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-5 mt-5">
              <p className="text-sm text-amber-900">
                No eligible management accounts
                are currently available.
              </p>
            </div>
          ) : (
            <form
              className="mt-6"
              onSubmit={(event) => {
                event.preventDefault();
                void executeAction('assignment');
              }}
            >
              <label
                htmlFor="onboarding-management-account"
                className="block text-sm font-semibold text-slate-800"
              >
                Management Account
              </label>

              <select
                id="onboarding-management-account"
                value={selectedAccount}
                onChange={(event) =>
                  updateSelectedAccount(
                    event.target.value
                  )
                }
                disabled={
                  isSubmitting ||
                  requiresRefresh
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 mt-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#a67c36] disabled:bg-slate-100"
              >
                <option value="">
                  Select a management account
                </option>

                {assignedTo &&
                  !assignedManagementAccount && (
                    <option
                      value={assignedTo}
                      disabled
                    >
                      Current assigned account
                    </option>
                  )}

                {eligibleAccounts.map(
                  (account) => (
                    <option
                      key={account.id}
                      value={account.id}
                    >
                      {accountLabel(account)}
                    </option>
                  )
                )}
              </select>

              {selectedAccount === assignedTo &&
                Boolean(assignedTo) && (
                  <p className="text-xs text-slate-500 mt-3">
                    This account is already
                    assigned to the application.
                  </p>
                )}

              {validAssignment && (
                <div className="rounded-lg border border-blue-200 bg-blue-50 p-5 mt-5">
                  <p className="text-sm text-blue-900 leading-relaxed">
                    {assignedTo
                      ? 'Application responsibility will be transferred to '
                      : 'Application responsibility will be assigned to '}

                    <strong>
                      {selectedManagementAccount
                        ? accountLabel(
                            selectedManagementAccount
                          )
                        : ''}
                    </strong>
                    .
                  </p>
                </div>
              )}

              <label className="flex items-start gap-3 rounded-lg border p-5 mt-5">
                <input
                  type="checkbox"
                  checked={
                    confirmedAction ===
                    'assignment'
                  }
                  onChange={(event) =>
                    confirmAction(
                      'assignment',
                      event.target.checked
                    )
                  }
                  disabled={
                    !validAssignment ||
                    isSubmitting ||
                    requiresRefresh
                  }
                  className="mt-1 h-4 w-4 accent-[#a67c36]"
                />

                <span className="text-sm text-slate-700 leading-relaxed">
                  I confirm that the selected
                  management account should be
                  responsible for this application.
                </span>
              </label>

              <button
                type="submit"
                disabled={!canSubmitAssignment}
                aria-busy={
                  pendingAction === 'assignment'
                }
                className="rounded-lg bg-slate-900 text-white px-6 py-3 mt-5 text-sm font-semibold hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {pendingAction === 'assignment'
                  ? 'Saving Assignment...'
                  : assignedTo
                    ? 'Confirm Reassignment'
                    : 'Confirm Assignment'}
              </button>
            </form>
          )}
        </div>
      )}

      {/* Assigned manager information */}

      {!isAdministrator && (
        <div className="rounded-lg border bg-slate-50 p-5 mt-6">
          <h4 className="text-sm font-semibold text-slate-800">
            Management Assignment Permissions
          </h4>

          <p className="text-sm text-slate-600 mt-3 leading-relaxed">
            Application assignments and
            reassignments are restricted to
            administrators. Managers may review
            applications assigned to their own
            account.
          </p>
        </div>
      )}

      {/* Start application review controls */}

      <div className="border-t pt-7 mt-7">
        <h4 className="font-semibold text-lg text-slate-900">
          Start Application Review
        </h4>

        <p className="text-sm text-slate-600 mt-3 leading-relaxed">
          Formally begin reviewing the author’s
          publishing requirements and prepare
          the application for management
          assessment.
        </p>

        {applicationStatus === 'under_review' ? (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-5 mt-5">
            <p className="text-sm font-semibold text-emerald-900">
              Application Review in Progress
            </p>

            <p className="text-sm text-emerald-800 mt-2">
              Management review has already
              started for this application.
            </p>
          </div>
        ) : !assignedTo ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-5 mt-5">
            <p className="text-sm text-amber-900">
              Assign this application to an
              eligible management account before
              starting its review.
            </p>
          </div>
        ) : !reviewAvailable ? (
          <div className="rounded-lg border bg-slate-50 p-5 mt-5">
            <p className="text-sm text-slate-600">
              Starting a review is not available
              for the current application status
              or management permissions.
            </p>
          </div>
        ) : (
          <form
            className="mt-6"
            onSubmit={(event) => {
              event.preventDefault();
              void executeAction('start-review');
            }}
          >
            <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-5">
              <p className="text-sm font-semibold text-indigo-900">
                Application Status Transition
              </p>

              <div className="flex flex-wrap items-center gap-3 mt-4">
                <span className="rounded-full bg-blue-100 text-blue-800 px-3 py-2 text-xs font-semibold">
                  Submitted
                </span>

                <span
                  aria-hidden="true"
                  className="text-indigo-800"
                >
                  →
                </span>

                <span className="rounded-full bg-indigo-100 text-indigo-800 px-3 py-2 text-xs font-semibold">
                  Under Review
                </span>
              </div>

              <p className="text-sm text-indigo-800 mt-4 leading-relaxed">
                Starting the review will move
                this application into the
                management review stage.
              </p>
            </div>

            <label className="flex items-start gap-3 rounded-lg border p-5 mt-5">
              <input
                type="checkbox"
                checked={
                  confirmedAction ===
                  'start-review'
                }
                onChange={(event) =>
                  confirmAction(
                    'start-review',
                    event.target.checked
                  )
                }
                disabled={
                  isSubmitting ||
                  requiresRefresh
                }
                className="mt-1 h-4 w-4 accent-[#a67c36]"
              />

              <span className="text-sm text-slate-700 leading-relaxed">
                I confirm that this application
                is ready to enter the formal
                management review process.
              </span>
            </label>

            <button
              type="submit"
              disabled={!canSubmitReview}
              aria-busy={
                pendingAction === 'start-review'
              }
              className="rounded-lg bg-slate-900 text-white px-6 py-3 mt-5 text-sm font-semibold hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {pendingAction === 'start-review'
                ? 'Starting Review...'
                : 'Start Application Review'}
            </button>
          </form>
        )}
      </div>

      {/* Error feedback */}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-5 mt-7"
        >
          <h4 className="font-semibold text-red-900 text-sm">
            Management Operation Notice
          </h4>

          <p className="text-sm text-red-800 mt-3 leading-relaxed">
            {error}
          </p>
        </div>
      )}

      {/* Successful operation feedback */}

      {success && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 p-5 mt-7"
        >
          <h4 className="font-semibold text-emerald-900 text-sm">
            Management Operation Completed
          </h4>

          <p className="text-sm text-emerald-800 mt-3 leading-relaxed">
            {success}
          </p>
        </div>
      )}

      {/* Refresh protection */}

      {requiresRefresh && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-5 mt-5">
          <p className="text-sm text-amber-900 leading-relaxed">
            Refresh this application to obtain
            its latest management assignment,
            status and update timestamp before
            performing another operation.
          </p>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => window.location.reload()}
            className="inline-block mt-4 text-sm font-semibold text-amber-900 underline"
          >
            Refresh Application
          </button>
        </div>
      )}

      {/* Security notice */}

      <footer className="border-t pt-5 mt-7">
        <p className="text-xs text-slate-500 leading-relaxed">
          Management operations are processed
          through Legavora’s authenticated APIs.
          Final authorization, assignment
          eligibility, lifecycle validation,
          concurrency protection and audit
          recording are enforced by the
          database functions.
        </p>
      </footer>
    </section>
  );
}
