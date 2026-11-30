
"use client";

import {
  useRef,
  useState,
  type FormEvent,
} from "react";

import { useRouter } from "next/navigation";

import {
  MessageCircle,
  Send,
  Loader2,
  AlertCircle,
  ShieldCheck,
  UserRound,
  Headset,
  LockKeyhole,
  RefreshCw,
  CheckCircle2,
} from "lucide-react";

import { browserDb } from "@/lib/supabase-browser";

import {
  SUPPORT_LIMITS,
  formatSupportDate,
  canReplyToSupportTicket,
  validateSupportMessage,
  type SupportTicket,
  type SupportTicketMessage,
} from "@/lib/support";

interface AuthorSupportConversationProps {
  ticket: SupportTicket;
  messages: SupportTicketMessage[];
}

export default function AuthorSupportConversation({
  ticket,
  messages,
}: AuthorSupportConversationProps) {
  const router = useRouter();

  const [message, setMessage] = useState("");

  const [submitting, setSubmitting] =
    useState(false);

  const [refreshing, setRefreshing] =
    useState(false);

  const [error, setError] =
    useState<string | null>(null);

  const [success, setSuccess] =
    useState<string | null>(null);

  const submissionLock = useRef(false);

  const canReply =
    canReplyToSupportTicket(ticket.status);

  // Additional client-side confidentiality safeguard.
  // The server query and database RLS must also
  // restrict authors to public messages.

  const publicMessages = messages
    .filter(
      (item) =>
        item.visibility === "public" &&
        item.ticket_id === ticket.id
    )
    .sort(
      (a, b) =>
        new Date(a.created_at).getTime() -
        new Date(b.created_at).getTime()
    );

  async function refreshConversation() {
    if (refreshing || submitting) return;

    setRefreshing(true);

    try {
      router.refresh();
    } finally {
      setRefreshing(false);
    }
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (
      submissionLock.current ||
      !canReply
    ) {
      return;
    }

    setError(null);
    setSuccess(null);

    const cleanMessage = message.trim();

    const validationError =
      validateSupportMessage(cleanMessage);

    if (validationError) {
      setError(validationError);
      return;
    }

    submissionLock.current = true;
    setSubmitting(true);

    try {
      const supabase = browserDb();

      const { data, error: rpcError } =
        await supabase.rpc(
          "reply_to_support_ticket",
          {
            p_ticket_id: ticket.id,
            p_message: cleanMessage,
            p_visibility: "public",
          }
        );

      if (rpcError) {
        if (rpcError.code === "42501") {
          setError(
            "You are not authorized to reply to this support ticket."
          );
        } else {
          setError(
            "We could not confirm your message. Refresh the conversation before attempting to send it again."
          );
        }

        router.refresh();
        return;
      }

      if (
        typeof data !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data)
      ) {
        setError(
          "Your message could not be confirmed. Refresh the conversation before sending it again."
        );

        router.refresh();
        return;
      }

      setMessage("");

      setSuccess(
        "Your message has been sent successfully."
      );

      router.refresh();

    } catch {
      setError(
        "A connection error occurred. Refresh the conversation to check whether your message was received before trying again."
      );
    } finally {
      submissionLock.current = false;
      setSubmitting(false);
    }
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">

      {/* Conversation header */}

      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 p-5 sm:p-7">

        <div className="flex items-start gap-3">

          <div className="rounded-xl bg-slate-100 p-3">

            <MessageCircle className="h-6 w-6 text-[#10243c]" />

          </div>

          <div>

            <h2 className="text-lg font-semibold text-slate-900 sm:text-xl">
              Support conversation
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              Communicate directly with our
              support team.
            </p>

          </div>

        </div>

        <button
          type="button"
          onClick={refreshConversation}
          disabled={refreshing || submitting}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
        >

          <RefreshCw
            className={`h-4 w-4 ${
              refreshing ? "animate-spin" : ""
            }`}
          />

          Refresh conversation

        </button>

      </div>

      {/* Confidentiality information */}

      <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-5 py-3 sm:px-7">

        <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700" />

        <p className="text-xs leading-relaxed text-slate-600">
          Private communication between you
          and authorized Legavora support
          personnel.
        </p>

      </div>

      {/* Conversation history */}

      <div className="space-y-6 p-5 sm:p-7">

        <div className="flex items-center gap-3">

          <div className="h-px flex-1 bg-slate-200" />

          <span className="text-xs font-medium text-slate-400">
            Conversation started
          </span>

          <div className="h-px flex-1 bg-slate-200" />

        </div>

        {/* Original support request */}

        <article className="flex items-start gap-3">

          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#10243c] text-white">

            <UserRound className="h-5 w-5" />

          </div>

          <div className="min-w-0 flex-1">

            <div className="flex flex-wrap items-center gap-2">

              <h3 className="text-sm font-semibold text-slate-900">
                You
              </h3>

              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                Original request
              </span>

            </div>

            <p className="mt-1 text-xs text-slate-400">
              {formatSupportDate(ticket.created_at)}
            </p>

            <div className="mt-3 rounded-xl rounded-tl-sm border border-slate-200 bg-slate-50 p-4">

              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-700 [overflow-wrap:anywhere]">
                {ticket.description}
              </p>

            </div>

          </div>

        </article>

        {/* Public conversation messages */}

        {publicMessages.map((item) => {
          const isAuthor =
            item.sender_role === "author";

          return (
            <article
              key={item.id}
              className="flex items-start gap-3"
            >

              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                  isAuthor
                    ? "bg-[#10243c] text-white"
                    : "border border-[#d4b477]/40 bg-[#f8f3e9] text-[#96743e]"
                }`}
              >

                {isAuthor ? (
                  <UserRound className="h-5 w-5" />
                ) : (
                  <Headset className="h-5 w-5" />
                )}

              </div>

              <div className="min-w-0 flex-1">

                <div className="flex flex-wrap items-center gap-2">

                  <h3 className="text-sm font-semibold text-slate-900">

                    {isAuthor
                      ? "You"
                      : "Legavora Support"}

                  </h3>

                  {!isAuthor && (
                    <span className="rounded-full border border-[#d4b477]/40 bg-[#f8f3e9] px-2 py-0.5 text-[10px] font-medium text-[#96743e]">
                      Support team
                    </span>
                  )}

                </div>

                <p className="mt-1 text-xs text-slate-400">
                  {formatSupportDate(item.created_at)}
                </p>

                <div
                  className={`mt-3 rounded-xl rounded-tl-sm border p-4 ${
                    isAuthor
                      ? "border-slate-200 bg-slate-50"
                      : "border-[#d4b477]/30 bg-[#fcfaf6]"
                  }`}
                >

                  <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-700 [overflow-wrap:anywhere]">
                    {item.message}
                  </p>

                </div>

              </div>

            </article>
          );
        })}

        {publicMessages.length === 0 &&
          canReply && (

          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-5 text-center">

            <Headset className="mx-auto h-7 w-7 text-slate-400" />

            <p className="mt-3 text-sm font-medium text-slate-700">
              No additional messages yet
            </p>

            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Responses from our support team
              will appear here. You may also
              provide additional information below.
            </p>

          </div>

        )}

      </div>

      {/* Reply composer */}

      {canReply ? (

        <form
          onSubmit={handleSubmit}
          className="space-y-4 border-t border-slate-200 bg-slate-50/50 p-5 sm:p-7"
        >

          <div>

            <h3 className="font-semibold text-slate-900">
              Send a reply
            </h3>

            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Add information or respond to
              our support team.
            </p>

          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4"
            >

              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />

              <p className="text-sm leading-relaxed text-red-800">
                {error}
              </p>

            </div>
          )}

          {success && (
            <div
              role="status"
              className="flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4"
            >

              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />

              <p className="text-sm text-emerald-800">
                {success}
              </p>

            </div>
          )}

          <label
            htmlFor="support-reply"
            className="sr-only"
          >
            Your support message
          </label>

          <textarea
            id="support-reply"
            required
            rows={5}
            maxLength={SUPPORT_LIMITS.messageMax}
            value={message}
            disabled={submitting}
            onChange={(event) => {
              setMessage(event.target.value);
              setSuccess(null);
            }}
            placeholder="Write your message to Legavora Support..."
            className="min-h-[140px] w-full resize-y rounded-xl border border-slate-200 bg-white p-4 text-sm leading-relaxed text-slate-800 outline-none transition focus:border-[#b89a60] focus:ring-2 focus:ring-[#b89a60]/20 disabled:bg-slate-100"
          />

          <div className="flex flex-wrap items-center justify-between gap-4">

            <div className="space-y-1">

              <p className="text-xs text-slate-500">
                {message.length.toLocaleString("en-GB")}
                /10,000 characters
              </p>

              <p className="text-xs text-slate-400">
                Do not include passwords or
                confidential payment credentials.
              </p>

            </div>

            <button
              type="submit"
              disabled={
                submitting ||
                message.trim().length === 0
              }
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#10243c] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#203a55] disabled:cursor-not-allowed disabled:opacity-50"
            >

              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Sending message...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  Send reply
                </>
              )}

            </button>

          </div>

        </form>

      ) : (

        <div className="border-t border-slate-200 bg-slate-50 p-5 sm:p-7">

          <div className="flex items-start gap-3">

            <div className="rounded-lg border border-slate-200 bg-white p-3">

              <LockKeyhole className="h-5 w-5 text-slate-500" />

            </div>

            <div>

              <h3 className="text-sm font-semibold text-slate-800">

                {ticket.status === "resolved"
                  ? "This support ticket has been resolved"
                  : "This support ticket is closed"}

              </h3>

              <p className="mt-2 text-sm leading-relaxed text-slate-500">

                {ticket.status === "resolved"
                  ? "Additional replies are unavailable unless our support team reopens this ticket. If you require further assistance, contact Legavora Support."
                  : "This conversation is available for your records. If you need further assistance, please create a new support ticket."}

              </p>

              <a
                href="mailto:hello@legavora.com"
                className="mt-3 inline-block text-sm font-semibold text-[#10243c] hover:underline"
              >
                hello@legavora.com
              </a>

            </div>

          </div>

        </div>

      )}

    </section>
  );
}
