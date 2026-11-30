
export const SUPPORT_CATEGORIES = [
  "general",
  "publishing",
  "editorial",
  "distribution",
  "billing",
  "marketing",
  "technical",
  "account",
] as const;

export const SUPPORT_PRIORITIES = [
  "low",
  "normal",
  "high",
  "urgent",
] as const;

export const SUPPORT_STATUSES = [
  "open",
  "in_progress",
  "awaiting_author",
  "resolved",
  "closed",
] as const;

export type SupportCategory =
  (typeof SUPPORT_CATEGORIES)[number];

export type SupportPriority =
  (typeof SUPPORT_PRIORITIES)[number];

export type SupportStatus =
  (typeof SUPPORT_STATUSES)[number];

export type SupportSenderRole =
  | "author"
  | "manager"
  | "admin";

export type SupportMessageVisibility =
  | "public"
  | "internal";

export interface SupportTicket {
  id: string;
  ticket_number: string;
  author_id: string;
  project_id: string | null;
  subject: string;
  description: string;
  category: SupportCategory;
  priority: SupportPriority;
  status: SupportStatus;
  assigned_to: string | null;
  is_escalated: boolean;
  escalated_at: string | null;
  first_response_at: string | null;
  resolved_at: string | null;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
  last_activity_at: string;
}

export interface SupportTicketMessage {
  id: string;
  ticket_id: string;
  sender_id: string;
  sender_role: SupportSenderRole;
  message: string;
  visibility: SupportMessageVisibility;
  created_at: string;
}

export interface SupportProject {
  id: string;
  title: string;
}

export interface SupportTicketInput {
  subject: string;
  description: string;
  category: SupportCategory;
  priority: SupportPriority;
  project_id: string | null;
}

export interface SupportTicketSummary {
  total: number;
  open: number;
  in_progress: number;
  awaiting_author: number;
  resolved: number;
  closed: number;
  active: number;
  escalated: number;
}

export const SUPPORT_CATEGORY_LABELS: Record<
  SupportCategory,
  string
> = {
  general: "General enquiry",
  publishing: "Publishing",
  editorial: "Editing and editorial",
  distribution: "Book distribution",
  billing: "Billing and payments",
  marketing: "Book marketing",
  technical: "Technical support",
  account: "Account assistance",
};

export const SUPPORT_CATEGORY_DESCRIPTIONS: Record<
  SupportCategory,
  string
> = {
  general:
    "General questions about Legavora and our services.",
  publishing:
    "Publishing services, book production and project assistance.",
  editorial:
    "Manuscript reviews, editing and proofreading.",
  distribution:
    "Retailer listings, distribution and publication updates.",
  billing:
    "Invoices, payments and billing enquiries.",
  marketing:
    "Book promotion, campaigns and author growth.",
  technical:
    "Website, dashboard, uploads and technical issues.",
  account:
    "Account access, profile and account settings.",
};

export const SUPPORT_PRIORITY_LABELS: Record<
  SupportPriority,
  string
> = {
  low: "Low",
  normal: "Normal",
  high: "High",
  urgent: "Urgent",
};

export const SUPPORT_PRIORITY_DESCRIPTIONS: Record<
  SupportPriority,
  string
> = {
  low: "A non-urgent question or general request.",
  normal: "A standard support request.",
  high: "An issue affecting your project or workflow.",
  urgent: "A critical issue requiring prompt attention.",
};

export const SUPPORT_STATUS_LABELS: Record<
  SupportStatus,
  string
> = {
  open: "Open",
  in_progress: "In progress",
  awaiting_author: "Awaiting your response",
  resolved: "Resolved",
  closed: "Closed",
};

export const MANAGEMENT_SUPPORT_STATUS_LABELS: Record<
  SupportStatus,
  string
> = {
  open: "Open",
  in_progress: "In progress",
  awaiting_author: "Awaiting author",
  resolved: "Resolved",
  closed: "Closed",
};

export const SUPPORT_STATUS_STYLES: Record<
  SupportStatus,
  string
> = {
  open:
    "border-blue-200 bg-blue-50 text-blue-700",
  in_progress:
    "border-amber-200 bg-amber-50 text-amber-800",
  awaiting_author:
    "border-violet-200 bg-violet-50 text-violet-700",
  resolved:
    "border-emerald-200 bg-emerald-50 text-emerald-700",
  closed:
    "border-slate-200 bg-slate-100 text-slate-600",
};

export const SUPPORT_PRIORITY_STYLES: Record<
  SupportPriority,
  string
> = {
  low:
    "border-slate-200 bg-slate-50 text-slate-600",
  normal:
    "border-blue-200 bg-blue-50 text-blue-700",
  high:
    "border-orange-200 bg-orange-50 text-orange-700",
  urgent:
    "border-red-200 bg-red-50 text-red-700",
};

export const SUPPORT_STATUS_TRANSITIONS: Record<
  SupportStatus,
  readonly SupportStatus[]
> = {
  open: [
    "in_progress",
    "awaiting_author",
    "resolved",
  ],
  in_progress: [
    "awaiting_author",
    "resolved",
  ],
  awaiting_author: [
    "in_progress",
    "resolved",
  ],
  resolved: [
    "in_progress",
    "closed",
  ],
  closed: [],
};

export const SUPPORT_LIMITS = {
  subjectMin: 5,
  subjectMax: 200,
  descriptionMin: 10,
  descriptionMax: 10000,
  messageMin: 1,
  messageMax: 10000,
  escalationReasonMin: 5,
  escalationReasonMax: 2000,
} as const;

export function isActiveSupportTicket(
  status: SupportStatus
): boolean {
  return (
    status === "open" ||
    status === "in_progress" ||
    status === "awaiting_author"
  );
}

export function canReplyToSupportTicket(
  status: SupportStatus
): boolean {
  return isActiveSupportTicket(status);
}

export function getSupportTicketSummary(
  tickets: readonly SupportTicket[]
): SupportTicketSummary {
  const summary: SupportTicketSummary = {
    total: tickets.length,
    open: 0,
    in_progress: 0,
    awaiting_author: 0,
    resolved: 0,
    closed: 0,
    active: 0,
    escalated: 0,
  };

  for (const ticket of tickets) {
    summary[ticket.status] += 1;

    if (isActiveSupportTicket(ticket.status)) {
      summary.active += 1;

      if (ticket.is_escalated) {
        summary.escalated += 1;
      }
    }
  }

  return summary;
}

export function formatSupportDate(
  value: string | null | undefined
): string {
  if (!value) return "Not available";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Not available";
  }

  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
    timeZoneName: "short",
  }).format(date);
}

export function validateSupportTicketInput(
  input: SupportTicketInput
): string | null {
  const subject = input.subject.trim();
  const description = input.description.trim();

  const subjectLength = Array.from(subject).length;
  const descriptionLength =
    Array.from(description).length;

  if (
    subjectLength < SUPPORT_LIMITS.subjectMin ||
    subjectLength > SUPPORT_LIMITS.subjectMax
  ) {
    return "Subject must contain between 5 and 200 characters.";
  }

  if (
    descriptionLength <
      SUPPORT_LIMITS.descriptionMin ||
    descriptionLength >
      SUPPORT_LIMITS.descriptionMax
  ) {
    return "Description must contain between 10 and 10,000 characters.";
  }

  if (!SUPPORT_CATEGORIES.includes(input.category)) {
    return "Please select a valid support category.";
  }

  if (!SUPPORT_PRIORITIES.includes(input.priority)) {
    return "Please select a valid priority.";
  }

  return null;
}

export function validateSupportMessage(
  message: string
): string | null {
  const length = Array.from(message.trim()).length;

  if (
    length < SUPPORT_LIMITS.messageMin ||
    length > SUPPORT_LIMITS.messageMax
  ) {
    return "Your message must contain between 1 and 10,000 characters.";
  }

  return null;
}
