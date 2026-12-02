
'use client';

import { useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  MessageCircle,
  LockKeyhole,
  Send,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  Loader2,
  RefreshCw,
} from 'lucide-react';

import { browserDb } from '@/lib/supabase-browser';

import {
  SUPPORT_LIMITS,
  canReplyToSupportTicket,
  validateSupportMessage,
  type SupportStatus,
  type SupportMessageVisibility,
} from '@/lib/support';

type ManagementSupportReplyProps = {
  ticketId: string;
  status: SupportStatus;
};

export default function ManagementSupportReply({
  ticketId,
  status,
}: ManagementSupportReplyProps) {
  const router = useRouter();

  const submissionLock = useRef(false);

  const [visibility, setVisibility] =
    useState<SupportMessageVisibility>('public');

  const [publicDraft, setPublicDraft] = useState('');
  const [internalDraft, setInternalDraft] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const internal = visibility === 'internal';

  const message = internal ? internalDraft : publicDraft;

  const characterCount = Array.from(message).length;

  const allowed = canReplyToSupportTicket(status);

  function changeVisibility(
    nextVisibility: SupportMessageVisibility
  ) {
    if (submissionLock.current) return;

    setVisibility(nextVisibility);
    setError('');
    setSuccess('');
  }

  function updateMessage(value: string) {
    if (internal) {
      setInternalDraft(value);
    } else {
      setPublicDraft(value);
    }

    setError('');
    setSuccess('');
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submissionLock.current || !allowed) return;

    setError('');
    setSuccess('');

    const cleanMessage = message.trim();

    const validationError =
      validateSupportMessage(cleanMessage);

    if (validationError) {
      setError(validationError);
      return;
    }

    if (visibility !== 'public' && visibility !== 'internal') {
      setError('Please select a valid communication type.');
      return;
    }

    const selectedVisibility = visibility;

    submissionLock.current = true;
    setSubmitting(true);

    try {
      const db = browserDb();

      const { data, error: replyError } = await db.rpc(
        'reply_to_support_ticket',
        {
          p_ticket_id: ticketId,
          p_message: cleanMessage,
          p_visibility: selectedVisibility,
        }
      );

      if (replyError) {
        setError(
          'Unable to submit your message. Refresh the conversation and confirm the ticket is still active before trying again.'
        );
        return;
      }

      if (!data || typeof data !== 'string') {
        setError(
          'The submission could not be confirmed. Refresh the conversation before attempting to send again.'
        );
        return;
      }

      if (selectedVisibility === 'internal') {
        setInternalDraft('');

        setSuccess(
          'Confidential internal note added successfully.'
        );
      } else {
        setPublicDraft('');

        setSuccess(
          'Official support response sent successfully.'
        );
      }

      router.refresh();
    } catch {
      setError(
        'The submission could not be confirmed. Refresh the conversation before attempting to send again.'
      );
    } finally {
      submissionLock.current = false;
      setSubmitting(false);
    }
  }

  if (!allowed) {
    return (
      <section className="border-t border-slate-200 bg-slate-50 p-5 sm:p-7">
        <div className="flex items-start gap-3">
          <LockKeyhole
            size={21}
            className="mt-0.5 shrink-0 text-slate-500"
          />

          <div className="min-w-0">
            <h3 className="font-semibold text-[#10243c]">
              Communication unavailable
            </h3>

            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              {status === 'closed'
                ? 'This support ticket is closed. Further communication is not permitted.'
                : 'This support ticket has been resolved. It must be reopened before further communication can be added.'}
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="min-w-0 border-t border-slate-200 bg-slate-50 p-5 sm:p-7">

      <div className="flex flex-wrap items-start justify-between gap-4">

        <div className="min-w-0">
          <h3 className="text-lg font-semibold text-[#10243c]">
            Management communication
          </h3>

          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Respond to the author or record confidential
            information for internal management use.
          </p>
        </div>

        <button
          type="button"
          disabled={submitting}
          onClick={() => router.refresh()}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 disabled:opacity-50"
        >
          <RefreshCw size={15} />
          Refresh conversation
        </button>

      </div>

      <div
        role="group"
        aria-label="Communication type"
        className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2"
      >

        <button
          type="button"
          disabled={submitting}
          aria-pressed={!internal}
          onClick={() => changeVisibility('public')}
          className={`min-w-0 rounded-xl border p-4 text-left transition ${
            !internal
              ? 'border-blue-300 bg-blue-50 ring-1 ring-blue-200'
              : 'border-slate-200 bg-white hover:bg-slate-50'
          }`}
        >

          <div className="flex items-center gap-2">
            <MessageCircle
              size={19}
              className="shrink-0 text-blue-700"
            />

            <span className="text-sm font-semibold text-[#10243c]">
              Official response
            </span>
          </div>

          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            Visible to the author and authorized management.
          </p>

        </button>

        <button
          type="button"
          disabled={submitting}
          aria-pressed={internal}
          onClick={() => changeVisibility('internal')}
          className={`min-w-0 rounded-xl border p-4 text-left transition ${
            internal
              ? 'border-amber-300 bg-amber-50 ring-1 ring-amber-200'
              : 'border-slate-200 bg-white hover:bg-slate-50'
          }`}
        >

          <div className="flex items-center gap-2">
            <LockKeyhole
              size={19}
              className="shrink-0 text-amber-700"
            />

            <span className="text-sm font-semibold text-[#10243c]">
              Internal note
            </span>
          </div>

          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            Confidential and visible only to authorized management.
          </p>

        </button>

      </div>

      <div
        className={`mt-5 flex items-start gap-3 rounded-xl border p-4 text-sm leading-relaxed ${
          internal
            ? 'border-amber-200 bg-amber-50 text-amber-900'
            : 'border-blue-200 bg-blue-50 text-blue-800'
        }`}
      >

        {internal ? (
          <LockKeyhole
            size={20}
            className="mt-0.5 shrink-0"
          />
        ) : (
          <ShieldCheck
            size={20}
            className="mt-0.5 shrink-0"
          />
        )}

        <div className="min-w-0">
          <p className="font-semibold">
            {internal
              ? 'Confidential management communication'
              : 'Author-visible communication'}
          </p>

          <p className="mt-1">
            {internal
              ? 'This note will not appear in the author workspace and will not generate an author notification.'
              : 'This response will appear in the author support workspace and generate a support notification.'}
          </p>
        </div>

      </div>

      <form
        onSubmit={handleSubmit}
        className="mt-6"
      >

        <label
          htmlFor="management-support-message"
          className="block text-sm font-semibold text-[#10243c]"
        >
          {internal
            ? 'Write a confidential internal note'
            : 'Write an official support response'}
        </label>

        <textarea
          id="management-support-message"
          value={message}
          onChange={(event) => updateMessage(event.target.value)}
          disabled={submitting}
          required
          maxLength={SUPPORT_LIMITS.messageMax}
          rows={7}
          placeholder={
            internal
              ? 'Record relevant internal observations, decisions or management instructions...'
              : 'Write a professional and helpful response to the author...'
          }
          className={`mt-3 block w-full min-w-0 resize-y rounded-xl border bg-white p-4 text-sm leading-relaxed text-slate-800 outline-none transition placeholder:text-slate-400 disabled:opacity-60 ${
            internal
              ? 'border-amber-300 focus:border-amber-500 focus:ring-2 focus:ring-amber-100'
              : 'border-slate-300 focus:border-blue-400 focus:ring-2 focus:ring-blue-100'
          }`}
        />

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">

          <span>
            Never include passwords or confidential payment credentials.
          </span>

          <span className="tabular-nums">
            {characterCount.toLocaleString('en-GB')}/
            {SUPPORT_LIMITS.messageMax.toLocaleString('en-GB')}
          </span>

        </div>

        {error && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-relaxed text-red-700"
          >
            <AlertCircle
              size={19}
              className="mt-0.5 shrink-0"
            />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div
            role="status"
            className="mt-5 flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-relaxed text-emerald-800"
          >
            <CheckCircle2
              size={19}
              className="mt-0.5 shrink-0"
            />
            <span>{success}</span>
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-3">

          <button
            type="submit"
            disabled={
              submitting ||
              !message.trim() ||
              characterCount > SUPPORT_LIMITS.messageMax
            }
            className={`inline-flex items-center justify-center gap-2 rounded-lg px-5 py-3 text-sm font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-50 ${
              internal
                ? 'bg-amber-700 hover:bg-amber-800'
                : 'bg-[#10243c] hover:bg-[#1d3855]'
            }`}
          >

            {submitting ? (
              <Loader2
                size={18}
                className="animate-spin"
              />
            ) : internal ? (
              <LockKeyhole size={18} />
            ) : (
              <Send size={18} />
            )}

            {submitting
              ? 'Submitting...'
              : internal
                ? 'Add confidential note'
                : 'Send official response'}

          </button>

          <button
            type="button"
            disabled={submitting || !message}
            onClick={() => {
              updateMessage('');
            }}
            className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-600 transition hover:bg-slate-100 disabled:opacity-50"
          >
            Clear draft
          </button>

        </div>

      </form>

      <p className="mt-6 border-t border-slate-200 pt-4 text-xs leading-relaxed text-slate-500">
        All submitted communications form part of the support
        record. Sending a response does not automatically change
        the ticket status.
      </p>

    </section>
  );
}
