
'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

const SERVICE_OPTIONS = [
  ['manuscript_assessment', 'Manuscript Assessment'],
  ['developmental_editing', 'Developmental Editing'],
  ['copyediting', 'Copyediting'],
  ['proofreading', 'Proofreading'],
  ['interior_formatting', 'Interior Formatting'],
  ['cover_design', 'Cover Design'],
  ['ebook_conversion', 'eBook Conversion'],
  ['audiobook_production', 'Audiobook Production'],
  ['publishing_assistance', 'Publishing Assistance'],
  ['isbn_guidance', 'ISBN Guidance'],
  ['amazon_kdp_setup', 'Amazon KDP Setup'],
  ['ingramspark_setup', 'IngramSpark Setup'],
  ['wide_distribution', 'Wide Distribution'],
  ['book_marketing', 'Book Marketing'],
  ['community_outreach', 'Community Outreach'],
  ['author_branding', 'Author Branding'],
  ['author_website', 'Author Website'],
  ['ai_marketing_automation', 'AI Marketing Automation'],
  ['publishing_consultation', 'Publishing Consultation'],
  ['other', 'Other Services'],
] as const;

export type OnboardingAssessment = {
  id: string;
  application_id: string;
  reviewer_id: string;
  version_number: number;
  review_type: string;
  status: string;
  assessment_summary: string | null;
  recommended_services: string[];
  recommended_roadmap: string | null;
  estimated_duration_weeks: number | null;
  estimated_budget_min_cents: number | null;
  estimated_budget_max_cents: number | null;
  currency: string;
  created_at: string;
  updated_at: string;
  released_at: string | null;
  author_decision: string | null;
};

type AdminOnboardingAssessmentProps = {
  applicationId: string;
  applicationNumber: string;
  applicationStatus: string;
  expectedUpdatedAt: string;
  assignedTo: string | null;
  currentUserId: string;
  currentUserRole: 'admin' | 'manager';
  assessment: OnboardingAssessment | null;
  canCreateAssessment: boolean;
  canUpdateAssessment: boolean;
  canReleaseAssessment: boolean;
  disabledReason?: string | null;
};

type AssessmentAction =
  | 'create'
  | 'update'
  | 'release';

type AssessmentForm = {
  summary: string;
  services: string[];
  roadmap: string;
  duration: string;
  minimumBudget: string;
  maximumBudget: string;
};

type ApiResponse = {
  ok?: boolean;
  code?: string;
  error?: string;
  message?: string;
  application_id?: string;
  application_status?: string;
  application_updated_at?: string;
  review_id?: string;
  review_status?: string;
  review_updated_at?: string;
  assessment_summary?: string | null;
  recommended_services?: string[];
  recommended_roadmap?: string | null;
  estimated_duration_weeks?: number | null;
  estimated_budget_min_cents?: number | null;
  estimated_budget_max_cents?: number | null;
};

function centsToInput(
  value: number | null | undefined
) {
  return value == null
    ? ''
    : (value / 100).toFixed(2);
}

function initialForm(
  assessment: OnboardingAssessment | null
): AssessmentForm {
  return {
    summary:
      assessment?.assessment_summary ?? '',

    services:
      [...(assessment?.recommended_services ?? [])],

    roadmap:
      assessment?.recommended_roadmap ?? '',

    duration:
      assessment?.estimated_duration_weeks == null
        ? ''
        : String(
            assessment.estimated_duration_weeks
          ),

    minimumBudget:
      centsToInput(
        assessment?.estimated_budget_min_cents
      ),

    maximumBudget:
      centsToInput(
        assessment?.estimated_budget_max_cents
      ),
  };
}

function parseBudget(value: string): number | null {
  const normalized = value.trim();

  if (!normalized) {
    return null;
  }

  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
    throw new Error(
      'Enter valid USD amounts with no more than two decimal places.'
    );
  }

  const [whole, fraction = ''] =
    normalized.split('.');

  const cents =
    Number(whole) * 100 +
    Number(fraction.padEnd(2, '0'));

  if (
    !Number.isSafeInteger(cents) ||
    cents < 0 ||
    cents > 1000000000
  ) {
    throw new Error(
      'The estimated investment exceeds the supported range.'
    );
  }

  return cents;
}

function parseDuration(
  value: string
): number | null {
  const normalized = value.trim();

  if (!normalized) {
    return null;
  }

  if (!/^\d+$/.test(normalized)) {
    throw new Error(
      'Enter the project duration as a whole number of weeks.'
    );
  }

  const duration = Number(normalized);

  if (
    !Number.isInteger(duration) ||
    duration < 1 ||
    duration > 260
  ) {
    throw new Error(
      'Project duration must be between 1 and 260 weeks.'
    );
  }

  return duration;
}

function buildChanges(form: AssessmentForm) {
  const summary = form.summary.trim();
  const roadmap = form.roadmap.trim();

  if (summary.length > 10000) {
    throw new Error(
      'The assessment summary must not exceed 10,000 characters.'
    );
  }

  if (roadmap.length > 20000) {
    throw new Error(
      'The recommended roadmap must not exceed 20,000 characters.'
    );
  }

  const allowedServices = new Set<string>(
    SERVICE_OPTIONS.map(([code]) => code)
  );

  if (
    form.services.length > 20 ||
    new Set(form.services).size !==
      form.services.length ||
    form.services.some(
      (service) => !allowedServices.has(service)
    )
  ) {
    throw new Error(
      'The recommended services contain invalid or duplicate selections.'
    );
  }

  const minimum = parseBudget(
    form.minimumBudget
  );

  const maximum = parseBudget(
    form.maximumBudget
  );

  if (
    (minimum === null && maximum !== null) ||
    (minimum !== null && maximum === null)
  ) {
    throw new Error(
      'Provide both investment estimates or leave both empty.'
    );
  }

  if (
    minimum !== null &&
    maximum !== null &&
    maximum < minimum
  ) {
    throw new Error(
      'The maximum investment cannot be lower than the minimum.'
    );
  }

  return {
    assessment_summary: summary || null,

    recommended_services: form.services,

    recommended_roadmap: roadmap || null,

    estimated_duration_weeks:
      parseDuration(form.duration),

    estimated_budget_min_cents: minimum,

    estimated_budget_max_cents: maximum,
  };
}

function formatStatus(value: string) {
  return value
    .replaceAll('_', ' ')
    .replace(/\b\w/g, (letter) =>
      letter.toUpperCase()
    );
}

const fieldClass =
  'w-full rounded-lg border border-slate-300 bg-white px-4 py-3 mt-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#a67c36] disabled:bg-slate-100';

const buttonClass =
  'rounded-lg bg-slate-900 text-white px-6 py-3 text-sm font-semibold hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed';

export default function AdminOnboardingAssessment(
  props: AdminOnboardingAssessmentProps
) {
  // Remount the editor whenever the authoritative
  // application or assessment version changes.

  const version = [
    props.applicationId,
    props.expectedUpdatedAt,
    props.assessment?.id ?? 'none',
    props.assessment?.updated_at ?? 'none',
  ].join(':');

  return (
    <AssessmentEditor
      key={version}
      {...props}
    />
  );
}

function AssessmentEditor({
  applicationId,
  applicationNumber,
  applicationStatus,
  expectedUpdatedAt,
  assignedTo,
  currentUserId,
  currentUserRole,
  assessment,
  canCreateAssessment,
  canUpdateAssessment,
  canReleaseAssessment,
  disabledReason,
}: AdminOnboardingAssessmentProps) {
  const router = useRouter();

  const [form, setForm] = useState(
    () => initialForm(assessment)
  );

  const [baseline] = useState(
    () => initialForm(assessment)
  );

  const [pendingAction, setPendingAction] =
    useState<AssessmentAction | null>(null);

  const [error, setError] =
    useState<string | null>(null);

  const [success, setSuccess] =
    useState<string | null>(null);

  const [requiresRefresh, setRequiresRefresh] =
    useState(false);

  const [releaseConfirmed, setReleaseConfirmed] =
    useState(false);

  const [createConfirmed, setCreateConfirmed] =
    useState(false);

  const [saved, setSaved] = useState(false);

  const submissionLock = useRef(false);

  const isSubmitting =
    pendingAction !== null;

  const isAuthorizedManagement =
    Boolean(assignedTo) &&
    (
      currentUserRole === 'admin' ||
      (
        currentUserRole === 'manager' &&
        assignedTo === currentUserId
      )
    );

  const isUnderReview =
    applicationStatus === 'under_review';

  const isDraft =
    assessment?.status === 'draft';

  const dirty =
    !saved &&
    JSON.stringify(form) !==
      JSON.stringify(baseline);

  const operationBlocked =
    isSubmitting ||
    requiresRefresh ||
    Boolean(disabledReason);

  const createAvailable =
    isAuthorizedManagement &&
    isUnderReview &&
    canCreateAssessment &&
    !assessment;

  const updateAvailable =
    isAuthorizedManagement &&
    isUnderReview &&
    canUpdateAssessment &&
    isDraft;

  const releaseAvailable =
    isAuthorizedManagement &&
    isUnderReview &&
    canReleaseAssessment &&
    isDraft;

  const releaseComplete =
    Boolean(form.summary.trim()) &&
    Boolean(form.roadmap.trim()) &&
    form.services.length > 0;

  const fieldsDisabled =
    !updateAvailable ||
    operationBlocked;

  // ==============================================
  // 1. Unsaved change protection
  // ==============================================

  useEffect(() => {
    if (!dirty) {
      return;
    }

    function handleBeforeUnload(
      event: BeforeUnloadEvent
    ) {
      event.preventDefault();
      event.returnValue = '';
    }

    window.addEventListener(
      'beforeunload',
      handleBeforeUnload
    );

    return () => {
      window.removeEventListener(
        'beforeunload',
        handleBeforeUnload
      );
    };
  }, [dirty]);

  function updateField<
    K extends keyof AssessmentForm
  >(
    field: K,
    value: AssessmentForm[K]
  ) {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));

    setSaved(false);
    setReleaseConfirmed(false);
    setSuccess(null);

    if (!requiresRefresh) {
      setError(null);
    }
  }

  function toggleService(code: string) {
    setForm((previous) => ({
      ...previous,

      services:
        previous.services.includes(code)
          ? previous.services.filter(
              (service) => service !== code
            )
          : [...previous.services, code],
    }));

    setSaved(false);
    setReleaseConfirmed(false);
    setSuccess(null);

    if (!requiresRefresh) {
      setError(null);
    }
  }

  function discardChanges() {
    if (
      dirty &&
      !window.confirm(
        'Discard your unsaved assessment changes?'
      )
    ) {
      return;
    }

    setForm({
      ...baseline,
      services: [...baseline.services],
    });

    setSaved(false);
    setReleaseConfirmed(false);
    setError(null);
    setSuccess(null);
  }

  function refreshApplication() {
    if (
      dirty &&
      !window.confirm(
        'Refreshing will discard unsaved changes. Continue?'
      )
    ) {
      return;
    }

    window.location.reload();
  }

  function requireRefresh(message: string) {
    setRequiresRefresh(true);
    setReleaseConfirmed(false);
    setCreateConfirmed(false);
    setError(message);
  }

  // ==============================================
  // 2. Execute secure assessment operations
  // ==============================================

  async function executeAction(
    action: AssessmentAction
  ) {
    if (
      submissionLock.current ||
      operationBlocked
    ) {
      return;
    }

    if (
      action === 'create' &&
      (!createAvailable || !createConfirmed)
    ) {
      return;
    }

    if (
      action === 'update' &&
      (!updateAvailable || !assessment || !dirty)
    ) {
      return;
    }

    if (
      action === 'release' &&
      (
        !releaseAvailable ||
        !assessment ||
        dirty ||
        !releaseComplete ||
        !releaseConfirmed
      )
    ) {
      return;
    }

    let payload: Record<string, unknown>;

    try {
      if (action === 'create') {
        payload = {
          application_id: applicationId,

          expected_updated_at:
            expectedUpdatedAt,
        };
      } else if (action === 'update') {
        if (!assessment) {
          return;
        }

        payload = {
          application_id: applicationId,

          review_id: assessment.id,

          expected_updated_at:
            assessment.updated_at,

          changes: buildChanges(form),
        };
      } else {
        if (!assessment) {
          return;
        }

        // Validate the saved content before release.

        buildChanges(form);

        payload = {
          application_id: applicationId,

          review_id: assessment.id,

          expected_application_updated_at:
            expectedUpdatedAt,

          expected_review_updated_at:
            assessment.updated_at,
        };
      }
    } catch (validationError) {
      setError(
        validationError instanceof Error
          ? validationError.message
          : 'Invalid assessment information.'
      );

      setReleaseConfirmed(false);
      return;
    }

    submissionLock.current = true;

    setPendingAction(action);
    setError(null);
    setSuccess(null);

    try {
      const response = await fetch(
        `/api/admin/onboarding/assessment/${action}`,
        {
          method: 'POST',

          credentials: 'same-origin',

          cache: 'no-store',

          headers: {
            'Content-Type': 'application/json',
          },

          body: JSON.stringify(payload),
        }
      );

      const result: ApiResponse | null =
        await response.json().catch(() => null);

      // ============================================
      // 3. Handle unsuccessful API responses
      // ============================================

      if (!response.ok || !result?.ok) {
        setReleaseConfirmed(false);
        setCreateConfirmed(false);

        if (response.status === 401) {
          requireRefresh(
            'Your session has expired. Sign in again before continuing.'
          );

          return;
        }

        if (response.status === 403) {
          requireRefresh(
            'You are not authorized to perform this assessment operation.'
          );

          return;
        }

        if (
          response.status === 409 ||
          result?.code === 'UPDATE_CONFLICT'
        ) {
          requireRefresh(
            result?.error ||
              'The application or assessment has changed. Refresh before continuing.'
          );

          return;
        }

        if (
          response.status >= 500 ||
          !result
        ) {
          requireRefresh(
            'The operation could not be confirmed. Refresh and verify the current assessment before trying again.'
          );

          return;
        }

        setError(
          result.error ||
            'Unable to complete the assessment operation.'
        );

        return;
      }

      // ============================================
      // 4. Verify successful API responses
      // ============================================

      const expectedReviewStatus =
        action === 'release'
          ? 'released'
          : 'draft';

      const expectedApplicationStatus =
        action === 'release'
          ? 'assessment_completed'
          : 'under_review';

      if (
        result.application_id !== applicationId ||
        typeof result.review_id !== 'string' ||
        result.review_status !==
          expectedReviewStatus ||
        result.application_status !==
          expectedApplicationStatus ||
        typeof result.application_updated_at !==
          'string' ||
        typeof result.review_updated_at !==
          'string' ||
        (
          action !== 'create' &&
          result.review_id !== assessment?.id
        )
      ) {
        requireRefresh(
          'The assessment operation could not be verified. Refresh before continuing.'
        );

        return;
      }

      // ============================================
      // 5. Complete operation and refresh
      // ============================================

      setSaved(true);
      setReleaseConfirmed(false);
      setCreateConfirmed(false);

      setRequiresRefresh(true);

      setSuccess(
        result.message ||
          (
            action === 'create'
              ? 'Assessment draft created successfully.'
              : action === 'update'
                ? 'Assessment draft saved successfully.'
                : 'Assessment released to the author successfully.'
          )
      );

      // No subsequent operation may reuse the
      // previous application or review timestamps.

      router.refresh();
    } catch {
      requireRefresh(
        'A connection error occurred. Refresh and verify whether the assessment operation was completed before trying again.'
      );
    } finally {
      submissionLock.current = false;
      setPendingAction(null);
    }
  }

  // ==============================================
  // 6. Render assessment workspace
  // ==============================================

  return (
    <section
      className="rounded-xl border border-slate-200 bg-white p-6 mt-6"
      aria-labelledby="onboarding-assessment-heading"
    >
      <header>
        <p className="text-xs font-semibold tracking-wider text-[#a67c36]">
          PROFESSIONAL ASSESSMENT
        </p>

        <h3
          id="onboarding-assessment-heading"
          className="font-serif text-2xl mt-3"
        >
          Author Assessment Workspace
        </h3>

        <p className="text-sm text-slate-600 mt-3 leading-relaxed">
          Prepare a professional publishing and
          growth assessment for application{' '}
          {applicationNumber}.
        </p>
      </header>

      {/* Current assessment information */}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 rounded-lg border bg-slate-50 p-5 mt-6">
        <div>
          <p className="text-xs text-slate-500">
            Application Status
          </p>

          <p className="font-semibold text-slate-800 mt-2">
            {formatStatus(applicationStatus)}
          </p>
        </div>

        <div>
          <p className="text-xs text-slate-500">
            Assessment Status
          </p>

          <p className="font-semibold text-slate-800 mt-2">
            {assessment
              ? formatStatus(assessment.status)
              : 'Not Created'}
          </p>
        </div>

        <div>
          <p className="text-xs text-slate-500">
            Assessment Version
          </p>

          <p className="font-semibold text-slate-800 mt-2">
            {assessment
              ? `Version ${assessment.version_number}`
              : 'Not Available'}
          </p>
        </div>
      </div>

      {disabledReason && (
        <div
          role="status"
          className="rounded-lg border border-amber-200 bg-amber-50 p-5 mt-6"
        >
          <p className="text-sm text-amber-900 leading-relaxed">
            {disabledReason}
          </p>
        </div>
      )}

      {/* Create assessment draft */}

      {!assessment && (
        <div className="border-t pt-7 mt-7">
          <h4 className="font-semibold text-lg text-slate-900">
            Create Assessment Draft
          </h4>

          <p className="text-sm text-slate-600 mt-3 leading-relaxed">
            Create a private assessment draft.
            The author will not see the assessment
            until it has been formally released.
          </p>

          {!createAvailable ? (
            <div className="rounded-lg border bg-slate-50 p-5 mt-5">
              <p className="text-sm text-slate-600">
                Assessment creation is unavailable
                for the current application status
                or management permissions.
              </p>
            </div>
          ) : (
            <>
              <label className="flex items-start gap-3 rounded-lg border p-5 mt-5">
                <input
                  type="checkbox"
                  checked={createConfirmed}
                  disabled={operationBlocked}
                  onChange={(event) =>
                    setCreateConfirmed(
                      event.target.checked
                    )
                  }
                  className="mt-1 h-4 w-4 accent-[#a67c36]"
                />

                <span className="text-sm text-slate-700 leading-relaxed">
                  I confirm that this application
                  is ready for professional
                  assessment preparation.
                </span>
              </label>

              <button
                type="button"
                disabled={
                  operationBlocked ||
                  !createConfirmed
                }
                aria-busy={
                  pendingAction === 'create'
                }
                onClick={() =>
                  void executeAction('create')
                }
                className={`${buttonClass} mt-5`}
              >
                {pendingAction === 'create'
                  ? 'Creating Assessment...'
                  : 'Create Assessment Draft'}
              </button>
            </>
          )}
        </div>
      )}

      {/* Assessment editor */}

      {assessment && (
        <div className="border-t pt-7 mt-7">
          {!isDraft && (
            <div className="rounded-lg border bg-slate-50 p-5 mb-7">
              <p className="font-semibold text-sm text-slate-800">
                Read-Only Assessment
              </p>

              <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                This assessment is no longer
                an editable draft. Its recorded
                content and history are preserved.
              </p>

              {assessment.author_decision && (
                <p className="text-sm font-semibold text-slate-800 mt-3">
                  Author decision:{' '}
                  {formatStatus(
                    assessment.author_decision
                  )}
                </p>
              )}
            </div>
          )}

          {isDraft && !updateAvailable && (
            <div className="rounded-lg border bg-slate-50 p-5 mb-7">
              <p className="text-sm text-slate-600">
                Editing is temporarily unavailable
                for the current application status
                or management permissions.
              </p>
            </div>
          )}

          {dirty && (
            <div
              role="status"
              className="rounded-lg border border-amber-200 bg-amber-50 p-4 mb-6"
            >
              <p className="text-sm text-amber-900">
                You have unsaved assessment changes.
                Save the draft before releasing it.
              </p>
            </div>
          )}

          {/* Assessment summary */}

          <div>
            <label
              htmlFor="assessment-summary"
              className="block text-sm font-semibold text-slate-800"
            >
              Professional Assessment Summary
            </label>

            <p className="text-xs text-slate-500 mt-2">
              Evaluate the manuscript, publishing
              readiness, author objectives and
              opportunities for growth.
            </p>

            <textarea
              id="assessment-summary"
              value={form.summary}
              maxLength={10000}
              rows={8}
              disabled={fieldsDisabled}
              onChange={(event) =>
                updateField(
                  'summary',
                  event.target.value
                )
              }
              placeholder="Enter your professional assessment..."
              className={fieldClass}
            />

            <p className="text-xs text-slate-500 text-right mt-2">
              {form.summary.length.toLocaleString()}
              {' / 10,000 characters'}
            </p>
          </div>

          {/* Recommended services */}

          <fieldset
            disabled={fieldsDisabled}
            className="border-t pt-7 mt-7"
          >
            <legend className="text-sm font-semibold text-slate-800">
              Recommended Services
            </legend>

            <p className="text-sm text-slate-600 mt-3">
              Select the services that address
              this author's specific requirements.
            </p>

            <p className="text-xs text-slate-500 mt-2">
              {form.services.length} of 20 services
              selected
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-5">
              {SERVICE_OPTIONS.map(
                ([code, label]) => (
                  <label
                    key={code}
                    className={
                      'flex items-center gap-3 rounded-lg border p-4 ' +
                      (
                        form.services.includes(code)
                          ? 'border-[#a67c36] bg-amber-50'
                          : 'border-slate-200 bg-white'
                      )
                    }
                  >
                    <input
                      type="checkbox"
                      checked={
                        form.services.includes(code)
                      }
                      onChange={() =>
                        toggleService(code)
                      }
                      className="h-4 w-4 accent-[#a67c36]"
                    />

                    <span className="text-sm text-slate-700">
                      {label}
                    </span>
                  </label>
                )
              )}
            </div>
          </fieldset>

          {/* Recommended roadmap */}

          <div className="border-t pt-7 mt-7">
            <label
              htmlFor="assessment-roadmap"
              className="block text-sm font-semibold text-slate-800"
            >
              Recommended Project Roadmap
            </label>

            <p className="text-xs text-slate-500 mt-2">
              Outline the proposed phases,
              deliverables and implementation
              strategy.
            </p>

            <textarea
              id="assessment-roadmap"
              value={form.roadmap}
              maxLength={20000}
              rows={10}
              disabled={fieldsDisabled}
              onChange={(event) =>
                updateField(
                  'roadmap',
                  event.target.value
                )
              }
              placeholder="Describe the recommended project roadmap..."
              className={fieldClass}
            />

            <p className="text-xs text-slate-500 text-right mt-2">
              {form.roadmap.length.toLocaleString()}
              {' / 20,000 characters'}
            </p>
          </div>

          {/* Estimated project duration */}

          <div className="border-t pt-7 mt-7">
            <label
              htmlFor="assessment-duration"
              className="block text-sm font-semibold text-slate-800"
            >
              Estimated Project Duration
            </label>

            <p className="text-xs text-slate-500 mt-2">
              Optional. Enter the estimated
              duration in weeks.
            </p>

            <input
              id="assessment-duration"
              type="number"
              min={1}
              max={260}
              step={1}
              value={form.duration}
              disabled={fieldsDisabled}
              onChange={(event) =>
                updateField(
                  'duration',
                  event.target.value
                )
              }
              placeholder="Number of weeks"
              className={fieldClass}
            />
          </div>

          {/* Estimated investment */}

          <div className="border-t pt-7 mt-7">
            <h4 className="font-semibold text-lg text-slate-900">
              Estimated Investment
            </h4>

            <p className="text-sm text-slate-600 mt-3 leading-relaxed">
              Provide an indicative investment
              range in US dollars. These estimates
              do not initiate a payment or create
              an invoice.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mt-5">
              <div>
                <label
                  htmlFor="assessment-minimum-budget"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Minimum Investment (USD)
                </label>

                <input
                  id="assessment-minimum-budget"
                  type="text"
                  inputMode="decimal"
                  maxLength={12}
                  value={form.minimumBudget}
                  disabled={fieldsDisabled}
                  onChange={(event) =>
                    updateField(
                      'minimumBudget',
                      event.target.value
                    )
                  }
                  placeholder="0.00"
                  className={fieldClass}
                />
              </div>

              <div>
                <label
                  htmlFor="assessment-maximum-budget"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Maximum Investment (USD)
                </label>

                <input
                  id="assessment-maximum-budget"
                  type="text"
                  inputMode="decimal"
                  maxLength={12}
                  value={form.maximumBudget}
                  disabled={fieldsDisabled}
                  onChange={(event) =>
                    updateField(
                      'maximumBudget',
                      event.target.value
                    )
                  }
                  placeholder="0.00"
                  className={fieldClass}
                />
              </div>
            </div>

            <p className="text-xs text-slate-500 mt-4">
              Both estimates are optional, but
              must be supplied together.
              Currency: USD.
            </p>
          </div>

          {/* Draft save controls */}

          {isDraft && (
            <div className="flex flex-wrap items-center gap-3 border-t pt-7 mt-7">
              <button
                type="button"
                disabled={
                  !updateAvailable ||
                  operationBlocked ||
                  !dirty
                }
                aria-busy={
                  pendingAction === 'update'
                }
                onClick={() =>
                  void executeAction('update')
                }
                className={buttonClass}
              >
                {pendingAction === 'update'
                  ? 'Saving Assessment...'
                  : 'Save Assessment Draft'}
              </button>

              <button
                type="button"
                disabled={
                  operationBlocked ||
                  !dirty
                }
                onClick={discardChanges}
                className="rounded-lg border border-slate-300 px-6 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Discard Changes
              </button>

              {!dirty && (
                <span className="text-xs text-slate-500">
                  No unsaved changes
                </span>
              )}
            </div>
          )}

          {/* Release assessment controls */}

          {isDraft && (
            <div className="border-t pt-7 mt-7">
              <h4 className="font-semibold text-lg text-slate-900">
                Release Assessment to Author
              </h4>

              <p className="text-sm text-slate-600 mt-3 leading-relaxed">
                Release the completed assessment
                so the author can review the
                recommended services, roadmap
                and estimated investment.
              </p>

              <div className="rounded-lg border bg-slate-50 p-5 mt-5">
                <p className="text-sm font-semibold text-slate-800">
                  Release Readiness
                </p>

                <div className="space-y-3 mt-4">
                  {[
                    [
                      'Professional assessment summary',
                      Boolean(form.summary.trim()),
                    ],
                    [
                      'At least one recommended service',
                      form.services.length > 0,
                    ],
                    [
                      'Recommended project roadmap',
                      Boolean(form.roadmap.trim()),
                    ],
                    [
                      'All draft changes saved',
                      !dirty,
                    ],
                    [
                      'Management release eligibility',
                      releaseAvailable &&
                        !disabledReason,
                    ],
                  ].map(([label, complete]) => (
                    <div
                      key={String(label)}
                      className="flex items-center justify-between gap-4"
                    >
                      <span className="text-sm text-slate-700">
                        {label}
                      </span>

                      <span
                        className={
                          complete
                            ? 'text-xs font-semibold text-emerald-700'
                            : 'text-xs font-semibold text-amber-700'
                        }
                      >
                        {complete
                          ? 'Ready'
                          : 'Pending'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-amber-200 bg-amber-50 p-5 mt-5">
                <p className="text-sm font-semibold text-amber-900">
                  Important Release Information
                </p>

                <p className="text-sm text-amber-900 mt-3 leading-relaxed">
                  Releasing this assessment makes
                  its content visible to the author
                  and prevents further draft
                  editing. The application will
                  move to Assessment Completed.
                  Release does not create a project
                  or initiate payment.
                </p>
              </div>

              <label className="flex items-start gap-3 rounded-lg border p-5 mt-5">
                <input
                  type="checkbox"
                  checked={releaseConfirmed}
                  disabled={
                    operationBlocked ||
                    !releaseAvailable ||
                    !releaseComplete ||
                    dirty
                  }
                  onChange={(event) =>
                    setReleaseConfirmed(
                      event.target.checked
                    )
                  }
                  className="mt-1 h-4 w-4 accent-[#a67c36]"
                />

                <span className="text-sm text-slate-700 leading-relaxed">
                  I confirm that the assessment
                  has been reviewed, its information
                  is accurate, and it is ready to
                  be released to the author.
                </span>
              </label>

              <button
                type="button"
                disabled={
                  operationBlocked ||
                  !releaseAvailable ||
                  !releaseComplete ||
                  !releaseConfirmed ||
                  dirty
                }
                aria-busy={
                  pendingAction === 'release'
                }
                onClick={() =>
                  void executeAction('release')
                }
                className={`${buttonClass} mt-5`}
              >
                {pendingAction === 'release'
                  ? 'Releasing Assessment...'
                  : 'Release Assessment to Author'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Operation feedback */}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-5 mt-7"
        >
          <h4 className="font-semibold text-red-900 text-sm">
            Assessment Operation Notice
          </h4>

          <p className="text-sm text-red-800 mt-3 leading-relaxed">
            {error}
          </p>
        </div>
      )}

      {success && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 p-5 mt-7"
        >
          <h4 className="font-semibold text-emerald-900 text-sm">
            Assessment Operation Completed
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
            Obtain the latest application and
            assessment versions before performing
            another operation.
          </p>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={refreshApplication}
            className="inline-block mt-4 text-sm font-semibold text-amber-900 underline"
          >
            Refresh Application
          </button>
        </div>
      )}

      {/* Security notice */}

      <footer className="border-t pt-5 mt-7">
        <p className="text-xs text-slate-500 leading-relaxed">
          Assessment operations are processed
          through Legavora's authenticated APIs.
          Final authorization, assignment
          eligibility, lifecycle validation,
          assessment completeness, concurrency
          protection and audit recording are
          enforced by the database functions.
        </p>
      </footer>
    </section>
  );
}
