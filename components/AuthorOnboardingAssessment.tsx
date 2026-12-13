'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

export type AuthorAssessment = {
  id: string;
  application_id: string;
  review_type: string;
  status: string;
  version_number: number;
  assessment_summary: string | null;
  recommended_services: string[];
  recommended_roadmap: string | null;
  estimated_duration_weeks: number | null;
  estimated_budget_min_cents: number | null;
  estimated_budget_max_cents: number | null;
  currency: string;
  released_at: string | null;
  updated_at: string;
  author_decision: string | null;
  author_response: string | null;
  author_responded_at: string | null;
};
type Decision = 'accepted' | 'declined';
type Props = {
  applicationId: string;
  applicationNumber: string;
  applicationStatus: string;
  expectedUpdatedAt: string;
  assessment: AuthorAssessment;
};
const readable = (value: string) => ({amazon_kdp_setup:'Amazon KDP Setup', ingramspark_setup:'IngramSpark Setup', isbn_guidance:'ISBN Guidance', ai_marketing_automation:'AI Marketing Automation'} as Record<string,string>)[value] ?? value.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
const money = (cents: number) => new Intl.NumberFormat('en-US', {style:'currency',currency:'USD'}).format(cents / 100);
const date = (value: string) => new Date(value).toLocaleDateString('en-GB', {day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});

export default function AuthorOnboardingAssessment({applicationId, applicationNumber, applicationStatus, expectedUpdatedAt, assessment}: Props) {
  const router = useRouter();
  const [decision, setDecision] = useState<Decision | ''>('');
  const [response, setResponse] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<{decision:Decision;response:string|null;message:string}|null>(null);
  const lock = useRef(false);
  const visible = assessment.application_id === applicationId && assessment.review_type === 'assessment' && ['released','superseded'].includes(assessment.status) && !!assessment.released_at;
  const complete = !!assessment.assessment_summary?.trim() && !!assessment.recommended_roadmap?.trim() && assessment.recommended_services.length > 0;
  const eligible = visible && complete && assessment.status === 'released' && applicationStatus === 'assessment_completed' && assessment.author_decision === null && !saved && !blocked;
  async function submit() {
    if (lock.current || !eligible || !decision || !confirmed || response.trim().length > 10000) return;
    lock.current = true; setBusy(true); setError('');
    try {
      const result = await fetch('/api/author/onboarding/assessment/respond', {
        method:'POST', credentials:'same-origin', cache:'no-store', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({application_id:applicationId,review_id:assessment.id,expected_application_updated_at:expectedUpdatedAt,expected_review_updated_at:assessment.updated_at,decision,response:response.trim() || null})
      });
      const data = await result.json();
      if (!result.ok || data.ok !== true) {
        setError(typeof data.error === 'string' ? data.error : 'Unable to confirm your decision.');
        if (![400,422].includes(result.status)) setBlocked(true);
        setConfirmed(false); return;
      }
      if (data.application_id !== applicationId || data.review_id !== assessment.id || data.author_decision !== decision || data.application_status !== (decision === 'accepted' ? 'author_accepted' : 'declined') || data.review_status !== 'released' || typeof data.application_updated_at !== 'string' || data.review_updated_at !== data.application_updated_at || data.author_responded_at !== data.application_updated_at || data.author_response !== (response.trim() || null) || data.project_id !== null || data.converted_at !== null) {
        throw new Error('Unconfirmed result');
      }
      setSaved({decision,response:data.author_response,message:typeof data.message === 'string' ? data.message : 'Your decision has been recorded.'});
      router.refresh();
    } catch {
      setBlocked(true); setConfirmed(false); setError('Your decision could not be confirmed. Reload the application to check whether it was recorded before trying again.');
    } finally { lock.current = false; setBusy(false); }
  }
  if (!visible) return null;
  const recorded = saved?.decision ?? assessment.author_decision;
  const feedback = saved ? saved.response : assessment.author_response;
  const min = assessment.estimated_budget_min_cents;
  const max = assessment.estimated_budget_max_cents;
  return <section className="panel mt-8 space-y-6">
    <header><p className="eyebrow">{applicationNumber} · Assessment {assessment.version_number}</p><h2 className="mt-3 font-serif text-3xl text-[#10243c]">Your Professional Publishing Assessment</h2><p className="mt-2 text-sm text-slate-600">Released {date(assessment.released_at!)}{assessment.status === 'superseded' ? ' · Historical assessment' : ''}</p></header>
    <div><h3 className="font-semibold text-[#10243c]">Assessment summary</h3><p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-700">{assessment.assessment_summary || 'Not provided'}</p></div>
    <div><h3 className="font-semibold text-[#10243c]">Recommended services</h3><ul className="mt-2 grid gap-2 sm:grid-cols-2">{assessment.recommended_services.map(service => <li key={service} className="rounded-lg border border-slate-200 p-3 text-sm">{readable(service)}</li>)}</ul></div>
    <div><h3 className="font-semibold text-[#10243c]">Recommended publishing roadmap</h3><p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-700">{assessment.recommended_roadmap || 'Not provided'}</p></div>
    <div className="grid gap-4 sm:grid-cols-2"><div className="rounded-lg bg-slate-50 p-4"><p className="text-sm text-slate-600">Estimated duration</p><p className="mt-2 font-semibold">{assessment.estimated_duration_weeks === null ? 'To be discussed' : `${assessment.estimated_duration_weeks} weeks`}</p></div><div className="rounded-lg bg-slate-50 p-4"><p className="text-sm text-slate-600">Estimated budget (USD)</p><p className="mt-2 font-semibold">{min !== null && max !== null && assessment.currency === 'USD' ? `${money(min)} – ${money(max)}` : 'To be discussed'}</p></div></div>
    <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm">Estimates are indicative. Accepting this assessment records your decision only. It does not initiate payment or automatically create a publishing project.</p>
    {recorded && <div className="rounded-lg border p-4" role="status"><h3 className="font-semibold">Decision recorded: {readable(recorded)}</h3>{assessment.author_responded_at && <p className="mt-2 text-sm">{date(assessment.author_responded_at)}</p>}{feedback && <p className="mt-2 whitespace-pre-wrap break-words text-sm">{feedback}</p>}{saved && <p className="mt-2 text-sm">{saved.message}</p>}</div>}
    {error && <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-800">{error}</p>}
    {blocked && <button type="button" className="rounded-lg border px-4 py-3 text-sm" onClick={()=>window.location.reload()}>Reload latest application</button>}
    {!recorded && !eligible && !blocked && <p className="text-sm text-slate-600">This assessment is not currently available for a decision.</p>}
    {eligible && <fieldset disabled={busy} className="space-y-4"><legend className="font-serif text-2xl text-[#10243c]">Your decision</legend>
      <div className="grid gap-3 sm:grid-cols-2">{(['accepted','declined'] as const).map(value => <label key={value} className="flex items-center gap-3 rounded-lg border p-4 text-sm"><input type="radio" name={`decision-${assessment.id}`} checked={decision===value} onChange={()=>{setDecision(value);setConfirmed(false);setError('');}}/>{value==='accepted'?'Accept assessment':'Decline assessment'}</label>)}</div>
      <label className="block text-sm font-medium">Additional comments (optional)<textarea rows={5} maxLength={10000} value={response} onChange={e=>{setResponse(e.target.value);setConfirmed(false);}} className="mt-2 w-full rounded-lg border border-slate-300 p-3"/><span className="block text-xs text-slate-500">{response.length}/10000</span></label>
      <label className="flex items-start gap-3 text-sm"><input type="checkbox" disabled={!decision} checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>I have reviewed the assessment and confirm my selected decision. I understand that this decision cannot be reversed through this interface.</label>
      <button type="button" disabled={busy||!decision||!confirmed} onClick={()=>void submit()} className="rounded-lg bg-[#10243c] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy?'Recording decision…':'Confirm assessment decision'}</button>
    </fieldset>}
  </section>;
}
