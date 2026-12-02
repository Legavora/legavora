'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Search, RefreshCw, Ticket, AlertTriangle, Clock, User, FolderOpen, ArrowRight } from 'lucide-react';
import { useRouter } from 'next/navigation';
import {
  SUPPORT_CATEGORIES, SUPPORT_PRIORITIES, SUPPORT_STATUSES,
  SUPPORT_CATEGORY_LABELS, SUPPORT_PRIORITY_LABELS,
  MANAGEMENT_SUPPORT_STATUS_LABELS, SUPPORT_STATUS_STYLES,
  SUPPORT_PRIORITY_STYLES, formatSupportDate, isActiveSupportTicket,
  type SupportTicket,
} from '@/lib/support';

type NamedRecord = { id: string; name: string };
type Props = {
  tickets: SupportTicket[];
  authors: NamedRecord[];
  projects: NamedRecord[];
  staff: NamedRecord[];
  currentUserId: string;
};
type View = 'all' | 'active' | 'unassigned' | 'escalated' | 'unanswered' | 'mine';
const views: { value: View; label: string }[] = [
  { value: 'all', label: 'All tickets' },
  { value: 'active', label: 'Active' },
  { value: 'unassigned', label: 'Unassigned' },
  { value: 'escalated', label: 'Escalated' },
  { value: 'unanswered', label: 'Awaiting first response' },
  { value: 'mine', label: 'Assigned to me' },
];
const field = 'mt-2 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#d4b477]';

export default function ManagementSupportQueue({ tickets, authors, projects, staff, currentUserId }: Props) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [view, setView] = useState<View>('all');
  const [status, setStatus] = useState('all');
  const [category, setCategory] = useState('all');
  const [priority, setPriority] = useState('all');
  const [assignment, setAssignment] = useState('all');
  const authorNames = useMemo(() => new Map(authors.map(x => [x.id, x.name])), [authors]);
  const projectNames = useMemo(() => new Map(projects.map(x => [x.id, x.name])), [projects]);
  const staffNames = useMemo(() => new Map(staff.map(x => [x.id, x.name])), [staff]);
  const filtered = useMemo(() => tickets.filter(t => {
    const active = isActiveSupportTicket(t.status);
    if (view === 'active' && !active) return false;
    if (view === 'unassigned' && (!active || t.assigned_to)) return false;
    if (view === 'escalated' && (!active || !t.is_escalated)) return false;
    if (view === 'unanswered' && (!active || t.first_response_at)) return false;
    if (view === 'mine' && (!active || t.assigned_to !== currentUserId)) return false;
    if (status !== 'all' && t.status !== status) return false;
    if (category !== 'all' && t.category !== category) return false;
    if (priority !== 'all' && t.priority !== priority) return false;
    if (assignment === 'unassigned' && t.assigned_to) return false;
    if (assignment === 'assigned' && !t.assigned_to) return false;
    if (assignment.startsWith('staff:') && t.assigned_to !== assignment.slice(6)) return false;
    const q = query.trim().toLowerCase();
    return !q || [t.ticket_number, t.subject, t.description, authorNames.get(t.author_id), projectNames.get(t.project_id ?? ''), staffNames.get(t.assigned_to ?? '')].some(x => x?.toLowerCase().includes(q));
  }), [tickets, view, status, category, priority, assignment, query, currentUserId, authorNames, projectNames, staffNames]);
  function reset() { setQuery(''); setView('all'); setStatus('all'); setCategory('all'); setPriority('all'); setAssignment('all'); }
  return (
    <section className="mt-6 min-w-0 rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-4 p-5 sm:p-7">
        <div><h2 className="text-xl font-semibold text-[#10243c]">Support ticket queue</h2><p className="mt-2 text-sm text-slate-600">Review and organize author support requests.</p></div>
        <button type="button" onClick={() => router.refresh()} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"><RefreshCw size={16}/> Refresh queue</button>
      </div>
      <div className="border-y border-slate-200 bg-slate-50 p-5 sm:p-7">
        <div className="flex flex-wrap gap-2" aria-label="Quick ticket views">
          {views.map(v => <button key={v.value} type="button" aria-pressed={view === v.value} onClick={() => { reset(); setView(v.value); }} className={`rounded-lg border px-3 py-2 text-sm font-medium ${view === v.value ? 'border-[#10243c] bg-[#10243c] text-white' : 'border-slate-300 bg-white text-slate-700'}`}>{v.label}</button>)}
        </div>
        <label className="mt-5 block text-sm font-medium text-slate-700">Search tickets<div className="relative"><Search size={18} className="absolute left-3 top-5 text-slate-400"/><input className={`${field} pl-10`} value={query} onChange={e => setQuery(e.target.value)} placeholder="Reference, subject, author or project"/></div></label>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm font-medium text-slate-700">Status<select className={field} value={status} onChange={e => setStatus(e.target.value)}><option value="all">All statuses</option>{SUPPORT_STATUSES.map(x => <option key={x} value={x}>{MANAGEMENT_SUPPORT_STATUS_LABELS[x]}</option>)}</select></label>
          <label className="text-sm font-medium text-slate-700">Category<select className={field} value={category} onChange={e => setCategory(e.target.value)}><option value="all">All categories</option>{SUPPORT_CATEGORIES.map(x => <option key={x} value={x}>{SUPPORT_CATEGORY_LABELS[x]}</option>)}</select></label>
          <label className="text-sm font-medium text-slate-700">Priority<select className={field} value={priority} onChange={e => setPriority(e.target.value)}><option value="all">All priorities</option>{SUPPORT_PRIORITIES.map(x => <option key={x} value={x}>{SUPPORT_PRIORITY_LABELS[x]}</option>)}</select></label>
          <label className="text-sm font-medium text-slate-700">Assignment<select className={field} value={assignment} onChange={e => setAssignment(e.target.value)}><option value="all">All assignments</option><option value="unassigned">Unassigned</option><option value="assigned">Assigned</option>{staff.map(x => <option key={x.id} value={`staff:${x.id}`}>{x.name}</option>)}</select></label>
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3"><p role="status" className="text-sm text-slate-600">Showing {filtered.length} of {tickets.length} loaded tickets</p><button type="button" onClick={reset} className="text-sm font-semibold text-[#10243c] underline">Clear filters</button></div>
      </div>
      <div className="grid gap-4 p-5 sm:p-7">
        {filtered.length === 0 ? <div className="rounded-xl bg-slate-50 p-8 text-center text-slate-600"><Ticket className="mx-auto mb-3" size={28}/><p>No matching support tickets.</p></div> : filtered.map(t => (
          <article key={t.id} className={`min-w-0 rounded-xl border p-5 ${t.is_escalated ? 'border-red-300' : 'border-slate-200'}`}>
            <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0 flex-1 basis-48"><p className="text-xs font-semibold text-slate-500">{t.ticket_number}</p><h3 className="mt-2 break-words text-lg font-semibold text-[#10243c]">{t.subject}</h3></div><span className={`rounded-full px-3 py-1 text-xs font-medium ${SUPPORT_STATUS_STYLES[t.status]}`}>{MANAGEMENT_SUPPORT_STATUS_LABELS[t.status]}</span></div>
            <div className="mt-3 flex flex-wrap gap-2 text-xs"><span className="rounded-full bg-slate-100 px-3 py-1 text-slate-700">{SUPPORT_CATEGORY_LABELS[t.category]}</span><span className={`rounded-full px-3 py-1 ${SUPPORT_PRIORITY_STYLES[t.priority]}`}>{SUPPORT_PRIORITY_LABELS[t.priority]} priority</span>{t.is_escalated && <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-3 py-1 text-red-700"><AlertTriangle size={13}/> Escalated</span>}{isActiveSupportTicket(t.status) && !t.first_response_at && <span className="rounded-full bg-amber-50 px-3 py-1 text-amber-800">Awaiting first response</span>}</div>
            <div className="mt-4 grid gap-3 text-sm text-slate-600 sm:grid-cols-2"><p className="flex min-w-0 items-start gap-2"><User size={16} className="mt-0.5 shrink-0"/><span className="break-words">Author: {authorNames.get(t.author_id) ?? 'Registered author'}</span></p><p className="flex min-w-0 items-start gap-2"><FolderOpen size={16} className="mt-0.5 shrink-0"/><span className="break-words">Project: {t.project_id ? projectNames.get(t.project_id) ?? 'Related project' : 'No specific project'}</span></p><p className="break-words">Assigned to: {t.assigned_to ? staffNames.get(t.assigned_to) ?? 'Management personnel' : 'Unassigned'}</p><p className="flex items-start gap-2"><Clock size={16} className="mt-0.5 shrink-0"/> Last activity: {formatSupportDate(t.last_activity_at)}</p></div>
            <p className="mt-4 line-clamp-2 whitespace-pre-wrap break-words text-sm text-slate-600">{t.description}</p>
            <div className="mt-5 border-t border-slate-200 pt-4">
              <Link href={`/admin/support/${t.id}`} aria-label={`Manage ticket ${t.ticket_number}`} className="inline-flex items-center gap-2 rounded-lg bg-[#10243c] px-4 py-3 text-sm font-semibold text-white hover:bg-[#1c3855] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b89a5e]">
                Manage ticket <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
          </article>
        ))}
      </div>
      <p className="border-t border-slate-200 p-5 text-xs text-slate-500 sm:px-7">Search and filters apply to the latest 100 loaded tickets. Open a ticket to review its conversation and activity history.</p>
    </section>
  );
}
