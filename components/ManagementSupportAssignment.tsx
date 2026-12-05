
'use client';

import {
  useRef,
  useState,
  useTransition,
  type FormEvent,
} from 'react';

import { useRouter } from 'next/navigation';

import {
  UserRoundCog,
  UserRoundCheck,
  UserRoundMinus,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  Loader2,
  LockKeyhole,
} from 'lucide-react';

import { browserDb } from '@/lib/supabase-browser';

import {
  isActiveSupportTicket,
  type SupportStatus,
} from '@/lib/support';

type ManagementMember = {
  id: string;
  full_name: string | null;
  role: 'admin' | 'manager';
};

type ManagementSupportAssignmentProps = {
  ticketId: string;
  status: SupportStatus;
  assignedTo: string | null;
  currentUserId: string;
  members: ManagementMember[];
};

export default function ManagementSupportAssignment({
  ticketId,
  status,
  assignedTo,
  currentUserId,
  members,
}: ManagementSupportAssignmentProps) {
  const router = useRouter();

  const submissionLock = useRef(false);

  const [selection, setSelection] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);

  const [refreshing, startTransition] = useTransition();

  const [error, setError] = useState('');

  const [success, setSuccess] = useState('');

  const allowed = isActiveSupportTicket(status);

  const busy = submitting || refreshing;

  const eligibleMembers = members.filter(
    (member) =>
      member.role === 'admin' ||
      member.role === 'manager'
  );

  const currentMember = eligibleMembers.find(
    (member) => member.id === assignedTo
  );

  const selfMember = eligibleMembers.find(
    (member) => member.id === currentUserId
  );

  const selectedMemberId =
    selection ?? assignedTo ?? '';

  const currentAssigneeName = assignedTo
    ? currentMember?.full_name ||
      'Assigned management personnel'
    : 'Unassigned';

  const selectionValid =
    selectedMemberId === '' ||
    eligibleMembers.some(
      (member) => member.id === selectedMemberId
    );

  const hasChanges =
    selectedMemberId !== (assignedTo ?? '');

  function selectMember(value: string) {
    if (submissionLock.current || busy) return;

    setSelection(value);
    setError('');
    setSuccess('');
  }

  async function updateAssignment(
    nextAssignee: string | null
  ) {
    if (
      submissionLock.current ||
      busy ||
      !allowed
    ) {
      return;
    }

    setError('');
    setSuccess('');

    if (
      nextAssignee !== null &&
      !eligibleMembers.some(
        (member) => member.id === nextAssignee
      )
    ) {
      setError(
        'Please select an authorized administrator or manager.'
      );

      return;
    }

    if (nextAssignee === assignedTo) {
      setSuccess(
        'This ticket already has the selected assignment.'
      );

      return;
    }

    submissionLock.current = true;
    setSubmitting(true);

    try {
      const db = browserDb();

      const { data, error: assignmentError } =
        await db.rpc('assign_support_ticket', {
          p_ticket_id: ticketId,
          p_assigned_to: nextAssignee,
        });

      if (assignmentError) {
        setError(
          'Unable to update the assignment. Refresh the page and confirm the ticket is still active before trying again.'
        );

        return;
      }

      if (typeof data !== 'boolean') {
        setError(
          'The assignment update could not be confirmed. Refresh the page before trying again.'
        );

        return;
      }

      setSelection(null);

      if (data === false) {
        setSuccess(
          'No assignment change was required.'
        );
      } else if (nextAssignee === null) {
        setSuccess(
          'Ticket assignment removed successfully.'
        );
      } else if (nextAssignee === currentUserId) {
        setSuccess(
          'Ticket assigned to you successfully.'
        );
      } else if (assignedTo) {
        setSuccess(
          'Ticket reassigned successfully.'
        );
      } else {
        setSuccess(
          'Ticket assigned successfully.'
        );
      }

      startTransition(() => {
        router.refresh();
      });
    } catch {
      setError(
        'The assignment update could not be confirmed. Refresh the page before attempting another update.'
      );
    } finally {
      submissionLock.current = false;
      setSubmitting(false);
    }
  }

  function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (!selectionValid || !hasChanges) return;

    void updateAssignment(
      selectedMemberId || null
    );
  }

  return (
    <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">

      <div className="flex items-start gap-3">

        <div className="shrink-0 rounded-xl bg-slate-100 p-3 text-[#10243c]">
          <UserRoundCog size={23} />
        </div>

        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-[#10243c]">
            Ticket assignment
          </h2>

          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            Manage responsibility for this support request.
          </p>
        </div>

      </div>

      <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4">

        <p className="text-xs font-medium text-slate-500">
          Currently assigned to
        </p>

        <p className="mt-2 break-words text-sm font-semibold text-[#10243c]">
          {currentAssigneeName}
        </p>

        {assignedTo === currentUserId && (
          <span className="mt-2 inline-block rounded-full bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700">
            Assigned to you
          </span>
        )}

        {!assignedTo && (
          <span className="mt-2 inline-block rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-800">
            Requires assignment
          </span>
        )}

      </div>

      {!allowed ? (

        <div className="mt-5 flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-600">

          <LockKeyhole
            size={18}
            className="shrink-0"
          />

          <p>
            Assignment changes are unavailable for resolved
            or closed support tickets.
          </p>

        </div>

      ) : (

        <>

          <button
            type="button"
            disabled={
              busy ||
              !selfMember ||
              assignedTo === currentUserId
            }
            onClick={() =>
              void updateAssignment(currentUserId)
            }
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#10243c] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#1d3855] disabled:cursor-not-allowed disabled:opacity-50"
          >

            {busy ? (
              <Loader2
                size={18}
                className="animate-spin"
              />
            ) : (
              <UserRoundCheck size={18} />
            )}

            {assignedTo === currentUserId
              ? 'Assigned to me'
              : 'Assign to myself'}

          </button>

          <form
            onSubmit={handleSubmit}
            className="mt-6 border-t border-slate-200 pt-5"
          >

            <label
              htmlFor="support-ticket-assignee"
              className="block text-sm font-semibold text-[#10243c]"
            >
              Select responsible personnel
            </label>

            <select
              id="support-ticket-assignee"
              value={selectedMemberId}
              disabled={busy}
              onChange={(event) =>
                selectMember(event.target.value)
              }
              className="mt-3 block w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm text-slate-800 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100 disabled:opacity-60"
            >

              <option value="">
                Unassigned
              </option>

              {assignedTo &&
                !currentMember && (
                  <option
                    value={assignedTo}
                    disabled
                  >
                    Current assignee unavailable
                  </option>
                )}

              {eligibleMembers.map((member) => (

                <option
                  key={member.id}
                  value={member.id}
                >

                  {member.full_name ||
                    'Management personnel'}

                  {' — '}

                  {member.role === 'admin'
                    ? 'Administrator'
                    : 'Manager'}

                  {member.id === currentUserId
                    ? ' (You)'
                    : ''}

                </option>

              ))}

            </select>

            {eligibleMembers.length === 0 && (
              <p className="mt-3 text-xs leading-relaxed text-amber-700">
                No eligible management personnel are currently available.
              </p>
            )}

            <button
              type="submit"
              disabled={
                busy ||
                !hasChanges ||
                !selectionValid
              }
              className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#d4b477] px-4 py-3 text-sm font-semibold text-[#10243c] transition hover:bg-[#c5a363] disabled:cursor-not-allowed disabled:opacity-50"
            >

              {busy ? (
                <Loader2
                  size={17}
                  className="animate-spin"
                />
              ) : (
                <UserRoundCog size={17} />
              )}

              {busy
                ? 'Updating assignment...'
                : 'Save assignment'}

            </button>

          </form>

          {assignedTo && (

            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void updateAssignment(null)
              }
              className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-600 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-50"
            >

              <UserRoundMinus size={17} />

              Remove assignment

            </button>

          )}

        </>

      )}

      {error && (

        <div
          role="alert"
          className="mt-5 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs leading-relaxed text-red-700"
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
          className="mt-5 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs leading-relaxed text-emerald-800"
        >

          <CheckCircle2
            size={17}
            className="shrink-0"
          />

          <span>{success}</span>

        </div>

      )}

      <div className="mt-6 flex items-start gap-2 border-t border-slate-200 pt-4">

        <ShieldCheck
          size={17}
          className="shrink-0 text-[#b89a5e]"
        />

        <p className="text-xs leading-relaxed text-slate-500">
          Only authorized administrators and managers can
          receive support ticket assignments. Assignment
          changes are recorded in the confidential ticket
          activity history.
        </p>

      </div>

    </section>
  );
}
