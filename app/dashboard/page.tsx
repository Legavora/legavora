import { currentUser } from '@/lib/supabase';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import Logout from '@/components/Logout';
import NotificationBell from '@/components/NotificationBell';
import { Headset, ArrowRight, Plus, Ticket, MessageCircle } from 'lucide-react';

export const dynamic = 'force-dynamic';

type EditorialReview = {
  id: string;
  project_id: string;
  file_id: string;
  decision: string;
  review_notes: string;
  created_at: string;
};

function readable(value: string) {
  return value
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export default async function Dashboard() {
  const paymentsEnabled = process.env.PAYMENTS_ENABLED === 'true';
  const { db, user } = await currentUser();

  if (!user) redirect('/login');

  const { data: profile, error: profileError } = await db
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  if (profileError || !profile) {
    throw new Error('Unable to verify account role.');
  }

  if (profile.role === 'admin') {
    redirect('/admin');
  }

  if (
    profile.role === 'manager' ||
    profile.role === 'specialist'
  ) {
    redirect('/staff');
  }

  if (profile.role !== 'author') {
    redirect('/');
  }

  const [
    { data: projects, error: projectsError },
    { data: invoices, error: invoicesError },
  ] = await Promise.all([
    db
      .from('projects')
      .select('id,title,status,stage,created_at')
      .eq('author_id', user.id)
      .order('created_at', { ascending: false }),

    db
      .from('invoices')
      .select(
        'id,amount_cents,currency,status,description,invoice_number,due_date,paid_at,created_at,project_id'
      )
      .eq('author_id', user.id)
      .order('created_at', { ascending: false }),
  ]);

  if (projectsError || invoicesError) {
    throw new Error(
      'Unable to load your publishing workspace.'
    );
  }

  // Support counts are scoped to the authenticated author.
  // A support query failure must not disable the publishing workspace.
  const [activeSupport, awaitingSupport] = await Promise.all([
    db.from('support_tickets')
      .select('id', { count: 'exact', head: true })
      .eq('author_id', user.id)
      .in('status', ['open', 'in_progress', 'awaiting_author']),
    db.from('support_tickets')
      .select('id', { count: 'exact', head: true })
      .eq('author_id', user.id)
      .eq('status', 'awaiting_author'),
  ]);

  const projectIds = (projects || []).map(
    (project) => project.id
  );

  let editorialReviews: EditorialReview[] = [];

  if (projectIds.length > 0) {
    const { data: reviews, error: reviewsError } =
      await db
        .from('manuscript_reviews')
        .select(
          'id,project_id,file_id,decision,review_notes,created_at'
        )
        .in('project_id', projectIds)
        .eq('decision', 'revision_requested')
        .eq('visibility', 'author_visible')
        .order('created_at', { ascending: false });

    if (reviewsError) {
      throw new Error(
        'Unable to load editorial revision requests.'
      );
    }

    editorialReviews = reviews || [];
  }

  const projectNames = new Map(
    (projects || []).map((project) => [
      project.id,
      project.title,
    ])
  );

  return (
    <div className="max-w-7xl mx-auto px-5 py-14">
      <div className="flex justify-between flex-wrap gap-4 items-center">
        <div className="flex flex-wrap items-center gap-5 sm:gap-7">
          <Link href="/" aria-label="Legavora homepage" className="shrink-0">
            <img
              src="/legavora-logo.png"
              alt="Legavora Global Services Ltd"
              className="h-20 w-auto max-w-[140px] object-contain sm:h-24 sm:max-w-[170px]"
            />
          </Link>
          <div className="min-w-0">
          <p className="eyebrow">AUTHOR PORTAL</p>

          <h1 className="heading text-4xl mt-2">
            My Publishing Workspace
          </h1>

          <p className="text-slate-600 mt-2">
            {user.email}
          </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <NotificationBell />
          <Logout />
        </div>
      </div>

      <div className="grid md:grid-cols-3 gap-5 mt-10">
        <div className="panel">
          <p className="text-slate-500">
            My projects
          </p>

          <p className="text-4xl font-serif mt-2">
            {projects?.length || 0}
          </p>
        </div>

        <div className="panel">
          <p className="text-slate-500">
            Awaiting payment
          </p>

          <p className="text-4xl font-serif mt-2">
            {invoices?.filter(
              (invoice) =>
                invoice.status === 'pending'
            ).length || 0}
          </p>
        </div>

        <div className="panel">
          <p className="text-slate-500">
            Your royalties
          </p>

          <p className="text-sm mt-4">
            Paid directly by your distributors,
            not Legavora.
          </p>
        </div>
      </div>

      {/* AUTHOR SUPPORT CENTRE */}
      <section aria-labelledby="author-support-heading" className="mt-8 rounded-2xl bg-[#10243c] p-6 text-white shadow-sm sm:p-8">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10">
            <Headset aria-hidden="true" className="h-7 w-7 text-[#d4b477]" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#d4b477]">Dedicated author assistance</p>
            <h2 id="author-support-heading" className="mt-1 text-2xl font-semibold">Legavora Support Centre</h2>
          </div>
        </div>
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-slate-300">
          Get professional assistance, manage your support requests and communicate directly with our team.
        </p>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-white/10 bg-white/5 p-4">
            <div className="flex items-center gap-2 text-sm text-slate-300">
              <Ticket aria-hidden="true" className="h-4 w-4 text-[#d4b477]" /> Active support tickets
            </div>
            <p className="mt-2 text-2xl font-semibold">{activeSupport.error || activeSupport.count === null ? 'Unavailable' : activeSupport.count}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 p-4">
            <div className="flex items-center gap-2 text-sm text-slate-300">
              <MessageCircle aria-hidden="true" className="h-4 w-4 text-[#d4b477]" /> Awaiting your response
            </div>
            <p className="mt-2 text-2xl font-semibold">{awaitingSupport.error || awaitingSupport.count === null ? 'Unavailable' : awaitingSupport.count}</p>
          </div>
        </div>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/dashboard/support" className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#d4b477] px-5 py-3 text-sm font-semibold text-[#10243c] hover:bg-[#e4c88e]">
            Open Support Centre <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </Link>
          <Link href="/dashboard/support/new" className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-500 px-5 py-3 text-sm font-semibold text-white hover:bg-white/10">
            <Plus aria-hidden="true" className="h-4 w-4" /> Create support ticket
          </Link>
        </div>
      </section>

      <div className="flex justify-between items-center mt-12">
        <h2 className="heading text-3xl">
          Publishing projects
        </h2>

        <Link
          href="/dashboard/new"
          className="btn"
        >
          New Project
        </Link>
      </div>

      <div className="grid md:grid-cols-2 gap-5 mt-5">
        {projects?.length ? (
          projects.map((project) => (
            <Link
              href={`/dashboard/projects/${project.id}`}
              className="panel hover:border-gold"
              key={project.id}
            >
              <h3 className="font-serif text-2xl">
                {project.title}
              </h3>

              <p className="mt-3 text-slate-600">
                Status: {readable(project.status)}
              </p>

              <p className="text-slate-600">
                Stage: {readable(project.stage)}
              </p>
            </Link>
          ))
        ) : (
          <div className="panel">
            You have no projects yet. Start by
            submitting your manuscript.
          </div>
        )}
      </div>

      <section className="mt-12">
        <div className="space-y-2">
          <h2 className="heading text-3xl">
            Editorial Revision Requests
          </h2>

          <p className="text-slate-600">
            Review editorial feedback from the
            Legavora publishing team.
          </p>
        </div>

        <div className="grid gap-4 mt-5">
          {editorialReviews.length ? (
            editorialReviews.map((review) => (
              <div
                key={review.id}
                className="panel space-y-4"
              >
                <div className="flex flex-wrap justify-between gap-3">
                  <div>
                    <h3 className="font-serif text-xl">
                      {projectNames.get(
                        review.project_id
                      ) || 'Publishing Project'}
                    </h3>

                    <p className="text-sm text-slate-600 mt-1">
                      Requested:{' '}
                      {formatDate(review.created_at)}
                    </p>
                  </div>

                  <span className="text-sm font-semibold">
                    Revision Requested
                  </span>
                </div>

                <div className="border-t pt-4">
                  <p className="font-semibold">
                    Editorial Feedback
                  </p>

                  <p className="mt-2 text-slate-700 whitespace-pre-wrap">
                    {review.review_notes}
                  </p>
                </div>

                <div className="border-t pt-4">
                  <Link
                    href={`/dashboard/projects/${review.project_id}`}
                    className="text-sm font-semibold underline"
                  >
                    Open Publishing Project
                  </Link>
                </div>
              </div>
            ))
          ) : (
            <div className="panel">
              No editorial revision requests
              have been recorded for your
              publishing projects.
            </div>
          )}
        </div>
      </section>

      {/* AUTHOR FINANCIAL DOCUMENTS */}

      <section className="mt-12 space-y-5">
        <div className="space-y-2">
          <h2 className="heading text-3xl">
            Invoices and Payment Receipts
          </h2>

          <p className="text-slate-600">
            View your publishing invoices, track
            payment status and download your
            financial documents.
          </p>
        </div>

        <div className="grid gap-4">
          {invoices?.length ? (
            invoices.map((invoice) => (
              <article
                key={invoice.id}
                className="panel space-y-5"
              >
                <div className="flex flex-wrap justify-between items-start gap-4">
                  <div className="space-y-2">
                    <p className="text-xs uppercase tracking-widest text-slate-500">
                      {invoice.invoice_number ||
                        'Service Invoice'}
                    </p>

                    <h3 className="font-serif text-xl break-words">
                      {invoice.description ||
                        'Publishing services'}
                    </h3>

                    {invoice.project_id && (
                      <p className="text-sm text-slate-600">
                        Project:{' '}
                        {projectNames.get(
                          invoice.project_id
                        ) || 'Publishing Project'}
                      </p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <p className="text-2xl font-semibold">
                      {invoice.currency}{' '}
                      {(
                        invoice.amount_cents / 100
                      ).toFixed(2)}
                    </p>

                    <span
                      className={`inline-block rounded-full px-3 py-1 text-xs font-semibold ${
                        invoice.status === 'paid'
                          ? 'bg-green-100 text-green-800'
                          : invoice.status === 'pending'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {readable(invoice.status)}
                    </span>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-3 rounded-lg border bg-slate-50 p-4">
                  <div>
                    <p className="text-xs text-slate-500">
                      Invoice Issue Date
                    </p>

                    <p className="text-sm font-semibold mt-1">
                      {formatDate(invoice.created_at)}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-slate-500">
                      Payment Due Date
                    </p>

                    <p className="text-sm font-semibold mt-1">
                      {invoice.due_date
                        ? formatDate(invoice.due_date)
                        : 'Not specified'}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-slate-500">
                      Payment Confirmation
                    </p>

                    <p className="text-sm font-semibold mt-1">
                      {invoice.status === 'paid' &&
                      invoice.paid_at
                        ? formatDate(invoice.paid_at)
                        : 'Not applicable'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 border-t pt-4">
                  <a
                    href={`/api/invoices/download?id=${encodeURIComponent(
                      invoice.id
                    )}&type=invoice`}
                    className="rounded-lg border px-4 py-3 text-sm font-semibold hover:bg-slate-50"
                  >
                    Download Invoice (PDF)
                  </a>

                  {invoice.status === 'paid' &&
                    invoice.paid_at && (
                      <a
                        href={`/api/invoices/download?id=${encodeURIComponent(
                          invoice.id
                        )}&type=receipt`}
                        className="rounded-lg bg-slate-900 px-4 py-3 text-sm font-semibold text-white hover:bg-slate-700"
                      >
                        Download Receipt (PDF)
                      </a>
                    )}

                  {invoice.status === 'pending' && paymentsEnabled && (
                    <form
                      action="/api/paystack/initialize"
                      method="POST"
                    >
                      <input
                        type="hidden"
                        name="invoice_id"
                        value={invoice.id}
                      />

                      <button
                        type="submit"
                        className="btn"
                      >
                        Pay Invoice
                      </button>
                    </form>
                  )}
                </div>

                {invoice.status === 'pending' && !paymentsEnabled && (
                  <p className="text-sm text-slate-600">
                    Online payments are currently unavailable. Please contact{' '}
                    <a href="mailto:hello@legavora.com" className="font-semibold underline">
                      hello@legavora.com
                    </a>{' '}
                    for payment arrangements.
                  </p>
                )}

                {invoice.status === 'paid' &&
                  invoice.paid_at && (
                    <p className="text-sm text-green-700">
                      Your payment has been recorded.
                      Your payment receipt is available
                      for download.
                    </p>
                  )}
              </article>
            ))
          ) : (
            <div className="panel">
              No invoices have been issued to your
              account yet.
            </div>
          )}
        </div>

        <div className="rounded-lg border p-5 space-y-2">
          <h3 className="font-semibold">
            Financial Support
          </h3>

          <p className="text-sm text-slate-600">
            For questions about invoices, payment
            arrangements or financial documents,
            please contact our support team.
          </p>

          <Link href="/dashboard/support/new" className="block text-sm font-semibold underline">
            Create a financial support request
          </Link>

          <a
            href="mailto:hello@legavora.com"
            className="text-sm font-semibold underline"
          >
            hello@legavora.com
          </a>
        </div>
      </section>
    </div>
  );
}
