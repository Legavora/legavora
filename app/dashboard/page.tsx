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

  // Professional profile lookup is scoped to the authenticated author.
  const { data: professionalProfile, error: professionalProfileError } = await db
    .from('author_extended_profiles')
    .select('country_code,preferred_language,publishing_experience,published_books_count,publishing_goals,completed_at')
    .eq('author_id', user.id)
    .maybeSingle();

  const profileRequirements = [
    { label: 'Country', value: professionalProfile?.country_code },
    { label: 'Preferred language', value: professionalProfile?.preferred_language },
    { label: 'Publishing experience', value: professionalProfile?.publishing_experience },
    { label: 'Number of published books', value: professionalProfile?.published_books_count },
    { label: 'Publishing goals', value: professionalProfile?.publishing_goals },
  ];
  const missingProfileRequirements = profileRequirements.filter(({ value }) =>
    value === null || value === undefined ||
    (typeof value === 'string' && value.trim().length === 0)
  );
  const profilePercentage = (5 - missingProfileRequirements.length) * 20;
  const professionalProfileComplete = !professionalProfileError &&
    Boolean(professionalProfile?.completed_at) && missingProfileRequirements.length === 0;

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

  // Onboarding is scoped to the authenticated author. A failed query
  // must not interrupt access to existing projects or financial records.
  const onboardingStatuses = [
    'draft', 'submitted', 'under_review',
    'clarification_required', 'assessment_completed',
  ];
  const [recentApplications, applicationCounts] = await Promise.all([
    db.from('author_onboarding_applications')
      .select('id,application_number,book_title,status,updated_at')
      .eq('author_id', user.id)
      .order('updated_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(5),
    Promise.all(onboardingStatuses.map((status) =>
      db.from('author_onboarding_applications')
        .select('id', { count: 'exact', head: true })
        .eq('author_id', user.id)
        .eq('status', status)
    )),
  ]);

  const onboardingCountsAvailable = applicationCounts.every(
    (result) => !result.error && result.count !== null
  );
  const onboardingCount = (index: number) =>
    onboardingCountsAvailable ? applicationCounts[index].count ?? 0 : 'Unavailable';
  const reviewCount = onboardingCountsAvailable
    ? (applicationCounts[1].count ?? 0) + (applicationCounts[2].count ?? 0)
    : 'Unavailable';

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
          <Link href="/dashboard/finance" className="btn">
            My Finances
          </Link>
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

      {/* PROFESSIONAL AUTHOR PROFILE */}
      <section aria-labelledby="professional-profile-heading" className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-widest text-[#a67c36]">Your professional identity</p>
        <h2 id="professional-profile-heading" className="heading mt-2 text-3xl">Professional Author Profile</h2>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-600">
          Share your publishing experience and ambitions so our team can recommend services aligned with your goals.
        </p>
        {professionalProfileError ? (
          <p role="status" className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            Profile completion information is temporarily unavailable. Open your professional profile to try again.
          </p>
        ) : (
          <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm text-slate-600">Saved profile completion</p>
                <p className="mt-2 font-serif text-3xl text-[#10243c]">{profilePercentage}%</p>
              </div>
              <span className={`rounded-full px-3 py-2 text-xs font-semibold ${professionalProfileComplete ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-900'}`}>
                {professionalProfileComplete ? 'Complete' : 'Incomplete'}
              </span>
            </div>
            <div role="progressbar" aria-label="Saved professional profile completion" aria-valuemin={0} aria-valuemax={100} aria-valuenow={profilePercentage} className="mt-4 h-2.5 overflow-hidden rounded-full bg-slate-200">
              <div className={`h-full rounded-full ${professionalProfileComplete ? 'bg-green-600' : 'bg-[#a67c36]'}`} style={{ width: `${profilePercentage}%` }} />
            </div>
            {missingProfileRequirements.length > 0 && (
              <div className="mt-5">
                <h3 className="text-sm font-semibold text-[#10243c]">Outstanding requirements</h3>
                <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                  {missingProfileRequirements.map(({ label }) => (
                    <li key={label} className="flex items-center gap-2 text-sm text-slate-600">
                      <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full border border-[#a67c36]" />{label}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <p className="mt-5 text-sm leading-6 text-slate-600">
              {professionalProfileComplete
                ? 'Your professional profile requirement for publishing application submission is satisfied. Individual applications must still meet their own submission requirements.'
                : 'Complete and save your mandatory profile information before submitting a publishing application.'}
            </p>
          </div>
        )}
        <Link href="/dashboard/profile" className="mt-6 inline-flex items-center justify-center gap-2 rounded-lg bg-[#10243c] px-5 py-3 text-sm font-semibold text-white hover:bg-slate-700">
          {professionalProfileError || professionalProfileComplete ? 'Manage professional profile' : 'Complete your professional profile'}
          <ArrowRight aria-hidden="true" className="h-4 w-4" />
        </Link>
      </section>

      {/* AUTHOR PUBLISHING APPLICATIONS */}
      <section aria-labelledby="author-onboarding-heading" className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-widest text-[#a67c36]">Your publishing journey</p>
        <h2 id="author-onboarding-heading" className="heading text-3xl mt-2">Publishing Applications</h2>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-600">
          Follow your publishing applications from preparation through management review and professional assessment.
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 mt-6">
          {[
            { label: 'Draft applications', count: onboardingCount(0) },
            { label: 'Submitted or under review', count: reviewCount },
            { label: 'Clarification required', count: onboardingCount(3) },
            { label: 'Awaiting your decision', count: onboardingCount(4) },
          ].map((item) => (
            <div key={item.label} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-sm text-slate-600">{item.label}</p>
              <p className="mt-2 text-2xl font-serif text-[#10243c]">{item.count}</p>
            </div>
          ))}
        </div>
        {!onboardingCountsAvailable && (
          <p role="status" className="mt-4 text-sm text-amber-800">Application counts are temporarily unavailable.</p>
        )}
        <h3 className="mt-7 font-semibold text-[#10243c]">Recent applications</h3>
        {recentApplications.error ? (
          <p role="status" className="mt-3 text-sm text-amber-800">Unable to load your applications. Refresh this page to try again.</p>
        ) : recentApplications.data?.length ? (
          <div className="mt-4 divide-y rounded-xl border border-slate-200">
            {recentApplications.data.map((application) => (
              <article key={application.id} className="flex flex-wrap items-start justify-between gap-4 p-4">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#a67c36]">{application.application_number}</p>
                  <h4 className="mt-1 font-serif text-xl break-words">{application.book_title || 'Untitled application'}</h4>
                  <p className="mt-2 text-xs text-slate-500">Updated: {formatDate(application.updated_at)}</p>
                </div>
                <span className={`rounded-full px-3 py-2 text-xs font-semibold ${
                  ['clarification_required', 'assessment_completed'].includes(application.status)
                    ? 'bg-amber-100 text-amber-900'
                    : 'bg-slate-100 text-slate-700'
                }`}>{readable(application.status)}</span>
              </article>
            ))}
          </div>
        ) : (
          <p className="mt-4 rounded-xl border border-slate-200 p-5 text-sm text-slate-600">No publishing applications have been recorded for your account.</p>
        )}
        <p className="mt-5 text-xs text-slate-500">Showing up to five recently updated applications.</p>
      </section>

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
            <article className="panel hover:border-gold" key={project.id}>
              <h3 className="font-serif text-2xl">
                <Link href={`/dashboard/projects/${project.id}`} className="hover:underline">
                  {project.title}
                </Link>
              </h3>

              <p className="mt-3 text-slate-600">
                Status: {readable(project.status)}
              </p>

              <p className="text-slate-600">
                Stage: {readable(project.stage)}
              </p>

              <div className="mt-5 flex flex-wrap gap-4">
                <Link href={`/dashboard/projects/${project.id}`} className="text-sm font-semibold underline text-[#a67c36]">
                  View project
                </Link>
                <Link href={`/dashboard/finance?project=${encodeURIComponent(project.id)}`} className="text-sm font-semibold underline text-[#a67c36]">
                  View project finances
                </Link>
              </div>
            </article>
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
          <Link href="/dashboard/finance" className="inline-block text-sm font-semibold underline text-[#a67c36]">
            View payment plans, verified payments and outstanding balances
          </Link>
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
