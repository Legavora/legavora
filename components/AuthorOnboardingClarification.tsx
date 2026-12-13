'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

export type AuthorClarificationRequest = {
  id: string;
  clarification_questions: string | null;
  released_at: string | null;
  updated_at: string;
  author_decision: string | null;
  status: string;
};

type Props = {
  applicationId: string;
  applicationNumber: string;
  applicationStatus: string;
  expectedUpdatedAt: string;
  clarification: AuthorClarificationRequest | null;
  profileComplete: boolean;
  applicationComplete: boolean;
  dataAvailable: boolean;
  hasUnsavedChanges?: boolean;
};

const labels: Record<string, string> = {
  author_profile: 'Professional author profile',
  author_profile_completion: 'Professional author profile completion',
  book_title: 'Book title', genre: 'Genre', book_language: 'Book language',
  book_description: 'Book description', target_audience: 'Target audience',
  manuscript_status: 'Manuscript status', publication_status: 'Publication status',
  publishing_objectives: 'Publishing objectives', preferred_formats: 'Publishing formats',
  preferred_platforms: 'Distribution platforms', budget_range: 'Budget range',
  requested_services: 'Requested services',
};

export default function AuthorOnboardingClarification(props: Props) {
  const router = useRouter();
  const [response, setResponse] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');
  const [missing, setMissing] = useState<string[]>([]);
  const lock = useRef(false);
  const review = props.clarification;
  const available = props.dataAvailable && !!review && review.status === 'released' &&
    !!review.released_at && !!review.clarification_questions?.trim() &&
    review.author_decision === null && !!review.updated_at && !!props.expectedUpdatedAt;
  const ready = available && props.profileComplete && props.applicationComplete && !props.hasUnsavedChanges;
  const canSubmit = ready && !busy && !blocked && !success && confirmed &&
    response.trim().length > 0 && response.trim().length <= 10000;

  async function submit() {
    if (lock.current || !canSubmit || !review || props.applicationStatus !== 'clarification_required') return;
    lock.current = true;
    setBusy(true); setError(''); setMissing([]);
    try {
      const result = await fetch('/api/author/onboarding/clarification', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          application_id: props.applicationId,
          review_id: review.id,
          expected_application_updated_at: props.expectedUpdatedAt,
          expected_review_updated_at: review.updated_at,
          response: response.trim(),
        }),
      });
      const data = await result.json();
      if (!result.ok || data.ok !== true) {
        setError(typeof data.error === 'string' ? data.error : 'Unable to confirm your response.');
        if (Array.isArray(data.missing_fields)) {
          setMissing(Array.from(new Set<string>(data.missing_fields.filter((x: unknown): x is string => typeof x === 'string' && Object.prototype.hasOwnProperty.call(labels, x)))));
        }
        if (![400, 422].includes(result.status)) setBlocked(true);
        setConfirmed(false);
        return;
      }
      if (data.application_id !== props.applicationId || data.review_id !== review.id ||
          data.application_status !== 'under_review' || data.author_decision !== 'clarification_provided' ||
          typeof data.application_updated_at !== 'string' || !data.application_updated_at) {
        setBlocked(true); setError('The response could not be confirmed. Reload the application before trying again.');
        return;
      }
      setSuccess(true); setResponse(''); setConfirmed(false); router.refresh();
    } catch {
      setBlocked(true); setError('The response could not be confirmed. It may have been saved. Reload the application before trying again.');
    } finally { lock.current = false; setBusy(false); }
  }

  if (success) return <section className="panel mt-8" role="status"><h2 className="font-serif text-2xl text-[#10243c]">Clarification submitted</h2><p className="mt-3 text-sm text-emerald-800">Your application has returned to management review.</p><Link href="/dashboard/onboarding" className="mt-4 inline-block underline">Back to publishing applications</Link></section>;
  if (props.applicationStatus !== 'clarification_required') return null;

  return (
    <section className="panel mt-8 space-y-5">
      <header><p className="eyebrow">{props.applicationNumber}</p><h2 className="mt-2 font-serif text-3xl text-[#10243c]">Management Clarification</h2><p className="mt-3 text-sm text-slate-600">Review the questions, save any required application changes and submit your response for further review.</p></header>
      {!available ? <p role="alert" className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900">The active clarification request could not be verified. Reload the workspace before responding.</p> : <>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-5"><h3 className="font-semibold text-[#10243c]">Questions from management</h3><p className="mt-2 text-xs text-slate-600">Requested: {review?.released_at?.slice(0, 10)}</p><p className="mt-4 whitespace-pre-wrap break-words text-sm text-slate-800">{review?.clarification_questions}</p></div>
        {!props.profileComplete && <p className="rounded-lg bg-amber-50 p-4 text-sm">Complete your <Link href="/dashboard/profile" className="font-semibold underline" onClick={e => { if (busy || (response.trim() && !window.confirm('Leave without submitting your response?'))) e.preventDefault(); }}>professional author profile</Link> before responding.</p>}
        {!props.applicationComplete && <p className="rounded-lg bg-amber-50 p-4 text-sm">Complete and save the required application information and requested services before responding.</p>}
        {props.hasUnsavedChanges && <p className="text-sm text-amber-900">Save your outstanding application changes first.</p>}
        <label className="block text-sm font-semibold text-[#10243c]">Your response<textarea rows={8} maxLength={10000} disabled={busy || blocked} value={response} onChange={e => {setResponse(e.target.value);setConfirmed(false);}} className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-4 text-sm font-normal focus:border-[#a67c36] focus:outline-none" placeholder="Respond to each question from the management team."/><span className="mt-1 block text-xs font-normal text-slate-500">{response.length}/10000 characters</span></label>
        <label className="flex items-start gap-3 text-sm"><input type="checkbox" checked={confirmed} disabled={!ready || busy || blocked || !response.trim()} onChange={e => setConfirmed(e.target.checked)}/>I confirm that my saved application information and clarification response are accurate and ready for management review.</label>
        <p className="text-xs text-slate-500">Resubmission does not initiate payment or create a publishing project.</p>
        <button type="button" disabled={!canSubmit} onClick={() => void submit()} className="rounded-lg bg-[#10243c] px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">{busy ? 'Submitting response…' : 'Submit Clarification Response'}</button>
      </>}
      {error && <div role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-800">{error}{missing.length > 0 && <ul className="mt-2 list-disc pl-5">{missing.map(field => <li key={field}>{labels[field]}</li>)}</ul>}</div>}
      {(blocked || !available) && <button type="button" disabled={busy} onClick={() => {if (!response.trim() || window.confirm('Reload and discard your local response?')) window.location.reload();}} className="rounded-lg border border-slate-300 px-5 py-3 text-sm font-semibold text-[#10243c]">Reload latest application</button>}
    </section>
  );
}
