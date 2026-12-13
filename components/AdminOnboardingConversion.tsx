'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

type Props = {
  applicationId: string;
  applicationNumber: string;
  applicationStatus: string;
  expectedUpdatedAt: string;
  assignedTo: string | null;
  currentUserId: string;
  currentUserRole: 'admin' | 'manager';
  projectId: string | null;
  canConvert: boolean;
  disabledReason?: string;
};

export default function AdminOnboardingConversion(props: Props) {
  const router = useRouter();
  const lock = useRef(false);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState('');
  const [convertedId, setConvertedId] = useState<string | null>(null);
  const projectId = props.projectId || convertedId;
  const authorized = props.currentUserRole === 'admin' ||
    (props.currentUserRole === 'manager' && props.assignedTo === props.currentUserId);
  const eligible = authorized && props.canConvert && !!props.assignedTo &&
    props.applicationStatus === 'author_accepted' && !projectId && !props.disabledReason;

  async function convert() {
    if (lock.current || !eligible || !confirmed || blocked) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/admin/onboarding/conversion', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ application_id: props.applicationId, expected_updated_at: props.expectedUpdatedAt }),
      });
      const data = await response.json();
      if (!response.ok || data.ok !== true) {
        setError(typeof data.message === 'string' ? data.message : 'Conversion could not be confirmed.');
        setBlocked(![400, 422].includes(response.status));
        return;
      }
      if (data.application_id !== props.applicationId || data.application_number !== props.applicationNumber ||
          data.application_status !== 'converted_to_project' ||
          typeof data.project_id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data.project_id) ||
          typeof data.application_updated_at !== 'string' || data.converted_at !== data.application_updated_at) {
        setError('Conversion could not be confirmed. Reload before continuing.');
        setBlocked(true);
        return;
      }
      setConvertedId(data.project_id);
      router.refresh();
    } catch {
      setError('The conversion outcome could not be confirmed. Reload and verify the application before trying again.');
      setBlocked(true);
    } finally {
      setConfirmed(false);
      setBusy(false);
      lock.current = false;
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6">
      <p className="text-xs font-semibold uppercase tracking-wider text-[#a67c36]">Project conversion</p>
      <h2 className="mt-2 font-serif text-2xl text-[#10243c]">Activate Publishing Project</h2>
      <p className="mt-2 text-sm text-slate-600">Application {props.applicationNumber}</p>
      {projectId ? (
        <div role="status" className="mt-5 rounded-lg bg-emerald-50 p-4 text-sm text-emerald-900">
          <p className="font-semibold">Application converted into a publishing project.</p>
          <p className="mt-2 break-all">Project ID: {projectId}</p>
        </div>
      ) : (
        <>
          <p className="mt-4 text-sm text-slate-700">Conversion creates a linked publishing project and preserves the original application and accepted assessment. The existing project notification workflow will be triggered. No payment is initiated by conversion.</p>
          {!eligible && <p className="mt-4 rounded-lg bg-slate-50 p-4 text-sm text-slate-700">{props.disabledReason || 'Conversion requires an accepted assessment, an eligible management assignment and authorized management access.'}</p>}
          {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-4 text-sm text-red-800">{error}</p>}
          {blocked && <button type="button" className="mt-4 rounded-lg border px-4 py-2 text-sm" onClick={() => window.location.reload()}>Reload latest application</button>}
          {eligible && !blocked && <fieldset disabled={busy} className="mt-5 space-y-4">
            <label className="flex items-start gap-3 text-sm text-slate-700">
              <input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />
              I confirm that the accepted assessment is ready for conversion into a publishing project.
            </label>
            <button type="button" disabled={!confirmed || busy} onClick={() => void convert()} className="rounded-lg bg-[#10243c] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">
              {busy ? 'Converting project…' : 'Convert to Publishing Project'}
            </button>
          </fieldset>}
        </>
      )}
    </section>
  );
}
