import Link from 'next/link';
import { redirect, notFound } from 'next/navigation';
import {
  ArrowLeft,
  Headset,
  ShieldCheck,
  MessageCircle,
  UserRound,
  Clock,
  LockKeyhole,
  FolderOpen,
  Ticket,
  History,
} from 'lucide-react';
import { currentUser } from '@/lib/supabase';
import ManagementSupportReply from '@/components/ManagementSupportReply';
import ManagementSupportAssignment from '@/components/ManagementSupportAssignment';
import {
  SUPPORT_CATEGORY_LABELS,
  SUPPORT_PRIORITY_LABELS,
  MANAGEMENT_SUPPORT_STATUS_LABELS,
  SUPPORT_STATUS_STYLES,
  SUPPORT_PRIORITY_STYLES,
  formatSupportDate,
  type SupportTicket,
  type SupportTicketMessage,
} from '@/lib/support';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Manage Support Ticket | Legavora',
};

type PageProps = {
  params: Promise<{ ticketId: string }>;
};

export default async function ManagementSupportTicketPage({
  params,
}: PageProps) {
  const { ticketId } = await params;
  const { db, user } = await currentUser();

  if (!user) redirect('/login');

  const { data: profile, error: profileError } = await db
    .from('profiles')
    .select('id,role,full_name')
    .eq('id', user.id)
    .single();

  if (
    profileError ||
    !profile ||
    !['admin', 'manager'].includes(profile.role)
  ) {
    redirect('/dashboard');
  }

  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      ticketId
    )
  ) {
    notFound();
  }

  const ticketResult = await db
    .from('support_tickets')
    .select(
      'id,ticket_number,author_id,project_id,subject,description,category,priority,status,assigned_to,is_escalated,escalated_at,first_response_at,resolved_at,closed_at,created_at,updated_at,last_activity_at'
    )
    .eq('id', ticketId)
    .maybeSingle();

  if (ticketResult.error) {
    return (
      <main className="mx-auto max-w-7xl px-4 py-12">
        <Link
          href="/admin/support"
          className="text-sm font-medium text-slate-600"
        >
          Back to support centre
        </Link>
        <div
          role="alert"
          className="mt-6 rounded-xl border border-red-200 bg-red-50 p-6 text-red-700"
        >
          Unable to load this support ticket. Please refresh the page.
        </div>
      </main>
    );
  }

  if (!ticketResult.data) notFound();
