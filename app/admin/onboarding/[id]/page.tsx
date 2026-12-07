import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { currentUser } from '@/lib/supabase';
import { z } from 'zod';
import AdminOnboardingClarification from '@/components/AdminOnboardingClarification';

export const dynamic = 'force-dynamic';

type PageProps = {
  params: Promise<{ id: string }>;
};

const statusLabels: Record<string, string> = {
  draft: 'Draft',
  submitted: 'Submitted',
  under_review: 'Under Review',
  clarification_required: 'Clarification Required',
  assessment_completed: 'Assessment Completed',
  author_accepted: 'Author Accepted',
  converted_to_project: 'Converted to Project',
  withdrawn: 'Withdrawn',
  declined: 'Declined',
  released: 'Released',
};

const statusStyles: Record<string, string> = {
  draft: 'bg-slate-100 text-slate-700',
  submitted: 'bg-blue-50 text-blue-800',
  under_review: 'bg-indigo-50 text-indigo-800',
  clarification_required: 'bg-amber-50 text-amber-800',
  assessment_completed: 'bg-purple-50 text-purple-800',
  author_accepted: 'bg-emerald-50 text-emerald-800',
  converted_to_project: 'bg-green-50 text-green-800',
  withdrawn: 'bg-slate-100 text-slate-600',
  declined: 'bg-red-50 text-red-800',
  released: 'bg-blue-50 text-blue-800',
};

function formatLabel(value: string | null | undefined) {
  if (!value) return 'Not provided';

  return (
    statusLabels[value] ??
    value
      .replaceAll('_', ' ')
      .replace(/\b\w/g, (letter) => letter.toUpperCase())
  );
}

function formatDate(value: string | null | undefined) {
  if (!value) return 'Not recorded';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return 'Not recorded';
  }

  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function formatDateTime(
  value: string | null | undefined
) {
  if (!value) return 'Not recorded';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return 'Not recorded';
  }

  return date.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
  }) + ' UTC';
}

function formatCurrency(
  cents: number | string | null,
  currency: string
) {
  if (cents == null) return 'Not specified';

  const amount = Number(cents);

  if (!Number.isSafeInteger(amount)) {
