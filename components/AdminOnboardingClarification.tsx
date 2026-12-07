
'use client';

import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useRouter } from 'next/navigation';

const MAX_QUESTION_LENGTH = 10000;

type AdminOnboardingClarificationProps = {
  applicationId: string;
  applicationNumber: string;
  applicationStatus: string;
  expectedUpdatedAt: string;
  canRequestClarification: boolean;
  disabledReason?: string;
};

type ApiResponse = {
  ok?: boolean;
  code?: string;
  error?: string;
  message?: string;
  review_id?: string;
  application_status?: string;
};

export default function AdminOnboardingClarification({
  applicationId,
  applicationNumber,
  applicationStatus,
  expectedUpdatedAt,
  canRequestClarification,
  disabledReason,
}: AdminOnboardingClarificationProps) {
  const router = useRouter();

  const [questions, setQuestions] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [requiresRefresh, setRequiresRefresh] =
    useState(false);

  const [error, setError] = useState<string | null>(
    null
  );

  const [success, setSuccess] = useState<string | null>(
    null
  );

  const submissionLock = useRef(false);

  const trimmedQuestions = questions.trim();

  const questionLength = Array.from(questions).length;

  const validQuestions =
    trimmedQuestions.length > 0 &&
    questionLength <= MAX_QUESTION_LENGTH;

  const eligibleStatus =
    applicationStatus === 'under_review';

  const available =
    canRequestClarification && eligibleStatus;

  const canSubmit =
    available &&
    validQuestions &&
    confirmed &&
    !submitting &&
    !completed &&
    !requiresRefresh;

  // Reset confirmation when the application changes.
  // Preserve unsent questions so management does not
  // lose its work during a refresh.

  useEffect(() => {
    setConfirmed(false);
    setRequiresRefresh(false);
  }, [applicationId, expectedUpdatedAt]);

  function updateQuestions(value: string) {
    setQuestions(value);
    setConfirmed(false);

    if (!requiresRefresh) {
      setError(null);
    }
  }

  function refreshApplication() {
    router.refresh();
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    // ==============================================
    // 1. Prevent duplicate submissions
    // ==============================================

    if (submissionLock.current || !canSubmit) {
      return;
    }

    submissionLock.current = true;

    setSubmitting(true);
    setError(null);
    setSuccess(null);

    try {
      // ============================================
      // 2. Submit the secure clarification request
      // ============================================

      const response = await fetch(
        '/api/admin/onboarding/clarification',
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
              expectedUpdatedAt,

            questions: trimmedQuestions,
          }),
        }
      );

      const result: ApiResponse | null =
        await response.json().catch(() => null);

      // ============================================
      // 3. Handle unsuccessful responses
      // ============================================

      if (!response.ok || !result?.ok) {
        setConfirmed(false);

        if (
          response.status === 409 ||
          result?.code === 'UPDATE_CONFLICT'
        ) {
          setRequiresRefresh(true);

          setError(
            result?.error ||
              'The application has changed. Refresh the application before continuing.'
          );

          return;
        }

        if (response.status === 401) {
          setRequiresRefresh(true);

          setError(
            'Your session has expired. Sign in again before continuing.'
          );

          return;
        }

        if (response.status === 403) {
          setRequiresRefresh(true);

          setError(
            'You are not authorized to request clarification for this application.'
          );

          return;
        }

        if (
          response.status >= 500 ||
          !result
        ) {
          setRequiresRefresh(true);

          setError(
            'The request could not be confirmed. Refresh the application and check its clarification history before trying again.'
          );

          return;
        }

        setError(
          result?.error ||
            'Unable to release the clarification request.'
        );

        return;
      }

      // ============================================
      // 4. Confirm the successful API response
      // ============================================

      if (
        !result.review_id ||
        result.application_status !==
          'clarification_required'
      ) {
        setRequiresRefresh(true);
        setConfirmed(false);

        setError(
          'The clarification request could not be confirmed. Refresh the application and review its current status.'
        );

        return;
      }

      // ============================================
      // 5. Complete the operation
      // ============================================

      setCompleted(true);
      setQuestions('');
      setConfirmed(false);

      setSuccess(
        'Clarification request released successfully. The application is now awaiting the author’s response.'
      );

      router.refresh();
    } catch {
      setConfirmed(false);
      setRequiresRefresh(true);

      setError(
        'A connection error occurred. Refresh the application and check its clarification history before attempting another request.'
      );
    } finally {
      submissionLock.current = false;
      setSubmitting(false);
    }
  }

  // ==============================================
  // 6. Successful submission state
  // ==============================================

  if (completed) {
    return (
      <section
        className="rounded-xl border border-emerald-200 bg-emerald-50 p-6 mt-6"
        role="status"
      >
        <h3 className="font-semibold text-emerald-900">
          Clarification Request Released
        </h3>

        <p className="text-sm text-emerald-800 mt-3 leading-relaxed">
          {success}
        </p>

        <a
          href="#clarification-history"
          className="inline-block mt-5 text-sm font-semibold text-emerald-900 underline"
        >
          View Clarification History
        </a>
      </section>
    );
  }

  // ==============================================
  // 7. Unavailable management action
  // ==============================================

  if (!available) {
    return (
      <section className="rounded-xl border bg-slate-50 p-6 mt-6">
        <h3 className="font-semibold text-slate-800">
          Request Author Clarification
        </h3>

        <p className="text-sm text-slate-600 mt-3 leading-relaxed">
          {disabledReason ||
            (applicationStatus ===
            'clarification_required'
              ? 'An outstanding clarification request is awaiting the author’s response.'
              : 'Clarification is not available for the current application status or management permissions.')}
        </p>
      </section>
    );
  }

  // ==============================================
  // 8. Interactive clarification request form
  // ==============================================

  return (
    <section
      className="rounded-xl border border-slate-200 bg-white p-6 mt-6"
      aria-labelledby="clarification-form-heading"
    >
      <header>
        <p className="text-xs font-semibold tracking-wider text-[#a67c36]">
          MANAGEMENT ACTION
        </p>

        <h3
          id="clarification-form-heading"
          className="font-serif text-2xl mt-3"
        >
          Request Author Clarification
        </h3>

        <p className="text-sm text-slate-600 mt-3 leading-relaxed">
          Request additional information required to
          complete the publishing assessment for
          application {applicationNumber}.
        </p>
      </header>

      {/* Management guidance */}

      <div className="rounded-lg border border-blue-200 bg-blue-50 p-5 mt-6">
        <h4 className="font-semibold text-blue-900 text-sm">
          Preparing a Clarification Request
        </h4>

        <p className="text-sm text-blue-800 mt-2 leading-relaxed">
          Clearly identify the information required
          from the author. Use specific questions
          relating to the manuscript, publishing
          objectives, requested services, budget
          or other application requirements.
        </p>

        <p className="text-sm text-blue-800 mt-3 leading-relaxed">
          These questions will be visible to the
          author. Do not include confidential
          management notes or internal assessments.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="mt-7"
      >
        {/* Clarification questions */}

        <label
          htmlFor="onboarding-clarification-questions"
          className="block font-semibold text-slate-800"
        >
          Clarification Questions
        </label>

        <p
          id="clarification-question-help"
          className="text-xs text-slate-500 mt-2"
        >
          Provide clear and specific questions.
          Multiple questions may be included in
          one request.
        </p>

        <textarea
          id="onboarding-clarification-questions"
          name="questions"
          value={questions}
          onChange={(event) =>
            updateQuestions(event.target.value)
          }
          rows={9}
          maxLength={MAX_QUESTION_LENGTH}
          required
          disabled={submitting}
          aria-describedby="clarification-question-help clarification-character-count"
          placeholder={
            'Please provide additional information regarding the following publishing requirements...'
          }
          className="w-full rounded-lg border border-slate-300 px-4 py-4 mt-3 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#a67c36] disabled:bg-slate-100"
        />

        <div className="flex flex-wrap items-center justify-between gap-3 mt-2">
          <p className="text-xs text-slate-500">
            Questions will be released to the author.
          </p>

          <p
            id="clarification-character-count"
            className={`text-xs ${
              questionLength >= MAX_QUESTION_LENGTH
                ? 'text-amber-700'
                : 'text-slate-500'
            }`}
          >
            {questionLength.toLocaleString('en-GB')}
            {' / '}
            {MAX_QUESTION_LENGTH.toLocaleString(
              'en-GB'
            )}{' '}
            characters
          </p>
        </div>

        {/* Lifecycle transition notice */}

        <div className="rounded-lg border border-amber-200 bg-amber-50 p-5 mt-7">
          <h4 className="text-sm font-semibold text-amber-900">
            Application Status Change
          </h4>

          <div className="flex flex-wrap items-center gap-3 mt-4">
            <span className="rounded-full bg-indigo-100 text-indigo-800 px-3 py-2 text-xs font-semibold">
              Under Review
            </span>

            <span
              aria-hidden="true"
              className="text-amber-800"
            >
              →
            </span>

            <span className="rounded-full bg-amber-100 text-amber-900 px-3 py-2 text-xs font-semibold">
              Clarification Required
            </span>
          </div>

          <p className="text-sm text-amber-800 mt-4 leading-relaxed">
            Releasing this request will move the
            application into clarification status.
            Management review can resume after
            the author submits a valid response.
          </p>
        </div>

        {/* Explicit confirmation */}

        <label className="flex items-start gap-3 rounded-lg border p-5 mt-6 cursor-pointer">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(event) =>
              setConfirmed(event.target.checked)
            }
            disabled={
              submitting ||
              !validQuestions ||
              requiresRefresh
            }
            className="mt-1 h-4 w-4 accent-[#a67c36]"
          />

          <span className="text-sm text-slate-700 leading-relaxed">
            I have reviewed these clarification
            questions and confirm that they are
            ready to be released to the author.
          </span>
        </label>

        {/* Error feedback */}

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-5 mt-6"
          >
            <h4 className="font-semibold text-red-900 text-sm">
              Clarification Request Notice
            </h4>

            <p className="text-sm text-red-800 mt-2 leading-relaxed">
              {error}
            </p>

            {requiresRefresh && (
              <button
                type="button"
                onClick={refreshApplication}
                disabled={submitting}
                className="inline-block mt-4 text-sm font-semibold text-red-900 underline"
              >
                Refresh Application
              </button>
            )}
          </div>
        )}

        {/* Submission controls */}

        <div className="flex flex-wrap items-center gap-4 border-t pt-6 mt-7">
          <button
            type="submit"
            disabled={!canSubmit}
            aria-busy={submitting}
            className="rounded-lg bg-slate-900 text-white px-6 py-3 text-sm font-semibold hover:bg-slate-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting
              ? 'Releasing Clarification...'
              : 'Release Clarification Request'}
          </button>

          <button
            type="button"
            disabled={
              submitting ||
              questions.length === 0
            }
            onClick={() => {
              setQuestions('');
              setConfirmed(false);

              if (!requiresRefresh) {
                setError(null);
              }
            }}
            className="rounded-lg border px-5 py-3 text-sm font-medium text-slate-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Clear Questions
          </button>
        </div>

        <p className="text-xs text-slate-500 mt-5 leading-relaxed">
          Clarification requests are processed through
          Legavora’s authenticated management API.
          Authorization, application eligibility,
          concurrency protection and audit recording
          are enforced by the database.
        </p>
      </form>
    </section>
  );
}
