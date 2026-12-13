'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

type AdminToolsProps = {
  projectId: string;
  currentStage: string;
  currentStatus: string;
  expectedUpdatedAt?: string;
};

const stages = [
  ['assessment', 'Manuscript Assessment'],
  ['agreement', 'Publishing Agreement'],
  ['editing', 'Editing & Proofreading'],
  ['cover_design', 'Cover Design'],
  ['formatting', 'Book Formatting'],
  ['proof_approval', 'Proof Approval'],
  ['distribution', 'Publishing & Distribution'],
  ['published', 'Published'],
  ['completed', 'Project Completed'],
];

const statuses = [
  ['submitted', 'Submitted'],
  ['in_review', 'Under Review'],
  ['in_progress', 'In Progress'],
  ['awaiting_author', 'Awaiting Author'],
  ['completed', 'Completed'],
  ['on_hold', 'On Hold'],
];

const transitions: Record<string, string[]> = {
  submitted: ['in_review', 'on_hold'],
  in_review: ['in_progress', 'awaiting_author', 'on_hold'],
  in_progress: ['in_review', 'awaiting_author', 'on_hold', 'completed'],
  awaiting_author: ['in_review', 'in_progress', 'on_hold'],
  on_hold: ['in_review', 'in_progress', 'awaiting_author'],
  completed: [],
};

export default function AdminTools({ projectId, currentStage, currentStatus, expectedUpdatedAt }: AdminToolsProps) {
  const router = useRouter();
  const [stage, setStage] = useState(currentStage);
  const [status, setStatus] = useState(currentStatus);
  const [saving, setSaving] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [message, setMessage] = useState<{ text: string; kind: 'success' | 'error' } | null>(null);
  const lock = useRef(false);

  useEffect(() => {
    setStage(currentStage);
    setStatus(currentStatus);
    setBlocked(false);
  }, [projectId, currentStage, currentStatus, expectedUpdatedAt]);

  const closed = currentStage === 'completed' || currentStatus === 'completed';
  const known = stages.some(([value]) => value === currentStage) && statuses.some(([value]) => value === currentStatus);
  const disabled = saving || blocked || closed || !expectedUpdatedAt || !known;
  const allowed = [currentStatus, ...(transitions[currentStatus] ?? [])];
  const changed = stage !== currentStage || status !== currentStatus;
  const valid = allowed.includes(status) && stages.some(([value]) => value === stage) &&
    ((stage === 'completed') === (status === 'completed')) &&
    (status !== 'submitted' || stage === 'assessment');

  async function updateProject() {
    if (lock.current || disabled || !changed || !valid || !expectedUpdatedAt) return;
    if (status === 'completed' && !window.confirm('Confirm that all agreed services have been delivered and outstanding work has been resolved. Complete this project?')) return;
    lock.current = true;
    setSaving(true);
    setMessage(null);
    try {
      const response = await fetch('/api/admin/project', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project_id: projectId, stage, status, expected_updated_at: expectedUpdatedAt }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        if (response.status >= 500 || !result || ['PROJECT_CONFLICT', 'PROJECT_REFRESH_REQUIRED'].includes(result.code)) setBlocked(true);
        setMessage({ kind: 'error', text: result?.error || 'Unable to confirm the update. Reload before retrying.' });
        return;
      }
      if (result?.ok !== true || result.project?.id !== projectId || result.project.stage !== stage || result.project.status !== status || typeof result.project.updated_at !== 'string') {
        setBlocked(true);
        setMessage({ kind: 'error', text: 'Update could not be confirmed. Reload before retrying.' });
        return;
      }
      setBlocked(true);
      setMessage({ kind: 'success', text: 'Project updated successfully.' });
      router.refresh();
    } catch {
      setBlocked(true);
      setMessage({ kind: 'error', text: 'Connection interrupted. Reload to verify the saved project state before retrying.' });
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }

  return (
    <div className="mt-5 space-y-5">
      <div className="rounded-xl border p-5">
        <h5 className="font-semibold">Current Publishing Stage</h5>
        <p className="mt-2 text-lg font-semibold">{stages.find(([value]) => value === currentStage)?.[1] ?? currentStage}</p>
        <p className="mt-1 text-sm text-slate-600">{statuses.find(([value]) => value === currentStatus)?.[1] ?? currentStatus}</p>
        <p className="mt-3 text-xs text-slate-500">Workflow stage reflects the saved project position, not the percentage of work completed.</p>
      </div>
      {!expectedUpdatedAt && <p className="text-sm text-amber-800">Lifecycle updates are unavailable until the dashboard supplies the project version.</p>}
      {closed && <p className="text-sm text-slate-600">Completed projects are locked against lifecycle changes.</p>}
      {!known && <p className="text-sm text-red-700">Unrecognized project lifecycle values. Management review is required.</p>}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <div>
          <label htmlFor={`status-${projectId}`} className="mb-2 block text-sm font-semibold">Project Status</label>
          <select id={`status-${projectId}`} className="w-full" value={status} disabled={disabled} onChange={(event) => {
            const next = event.target.value;
            setStatus(next);
            if (next === 'completed') setStage('completed');
            else if (next === 'submitted') setStage('assessment');
            else if (stage === 'completed') setStage(currentStage);
            setMessage(null);
          }}>
            {statuses.filter(([value]) => allowed.includes(value)).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={`stage-${projectId}`} className="mb-2 block text-sm font-semibold">Publishing Stage</label>
          <select id={`stage-${projectId}`} className="w-full" value={stage} disabled={disabled || status === 'completed' || status === 'submitted'} onChange={(event) => { setStage(event.target.value); setMessage(null); }}>
            {stages.filter(([value]) => status === 'completed' ? value === 'completed' : value !== 'completed').map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
      </div>
      {changed && <p className="text-sm text-amber-800">Unsaved lifecycle changes.</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn" disabled={disabled || !changed || !valid} onClick={updateProject}>{saving ? 'Saving Changes...' : 'Save Project Changes'}</button>
        {changed && <button type="button" className="rounded-lg border px-5 py-3 text-sm font-semibold" disabled={disabled} onClick={() => { setStage(currentStage); setStatus(currentStatus); setMessage(null); }}>Cancel Changes</button>}
        {blocked && <button type="button" className="rounded-lg border px-5 py-3 text-sm font-semibold" disabled={saving} onClick={() => window.location.reload()}>Reload Project</button>}
      </div>
      {message && <p role="status" className={`text-sm font-medium ${message.kind === 'error' ? 'text-red-700' : 'text-green-700'}`}>{message.text}</p>}
    </div>
  );
}
