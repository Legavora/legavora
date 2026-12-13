
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/supabase';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ClipboardList,
  Clock,
  FileText,
  MessageCircle,
  CheckCircle2,
  AlertCircle,
  Plus,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

const statusLabels: Record<string, string> = {
  draft: 'Draft',
  submitted: 'Submitted',
  under_review: 'Under Review',
  clarification_required: 'Clarification Required',
  assessment_completed: 'Assessment Ready',
  author_accepted: 'Assessment Accepted',
  converted_to_project: 'Publishing Project Created',
  withdrawn: 'Withdrawn',
  declined: 'Declined',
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
};

const statusDescriptions: Record<string, string> = {
  draft:
    'Your application has not yet been submitted for review.',
  submitted:
    'Your application has been received and is awaiting management review.',
  under_review:
    'Our publishing team is reviewing your book and publishing requirements.',
  clarification_required:
    'Our team requires additional information before continuing your assessment.',
  assessment_completed:
    'Your professional publishing assessment is ready for your consideration.',
  author_accepted:
    'You have accepted the assessment. Project commencement arrangements will follow.',
  converted_to_project:
    'Your application has been converted into a publishing project.',
  withdrawn:
    'This publishing application has been withdrawn.',
  declined:
    'This publishing application is no longer proceeding.',
};

function readable(value: string | null | undefined) {
  if (!value) return 'Not specified';

  return (
    statusLabels[value] ??
    value
      .replace(/_/g, ' ')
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

function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex rounded-full px-3 py-2 text-xs font-semibold ${
        statusStyles[status] ??
        'bg-slate-100 text-slate-700'
      }`}
    >
      {readable(status)}
    </span>
  );
}

const lifecycleStages = [
  'Preparation', 'Submitted', 'Review', 'Assessment', 'Accepted', 'Project',
];

const lifecyclePosition: Record<string, number> = {
  draft: 0, submitted: 1, under_review: 2, clarification_required: 2,
  assessment_completed: 3, author_accepted: 4, converted_to_project: 5,
};

function ApplicationLifecycle({ status }: { status: string }) {
  const position = lifecyclePosition[status];
  if (typeof position !== 'number') return null;
  return (
    <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4">
      <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">Application lifecycle</p>
      <ol className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {lifecycleStages.map((stage, index) => (
          <li key={stage} aria-current={index === position ? 'step' : undefined} className="min-w-0">
            <div className={`h-1.5 rounded-full ${index <= position ? 'bg-[#a67c36]' : 'bg-slate-200'}`} />
            <p className={`mt-2 text-xs ${index === position ? 'font-bold text-[#10243c]' : 'text-slate-600'}`}>
              {stage}{index === position ? ' (current)' : ''}
            </p>
          </li>
        ))}
      </ol>
      {status === 'clarification_required' && <p className="mt-3 text-xs text-amber-800">Review is awaiting additional information.</p>}
    </div>
  );
}

function InformationField({
  label,
  value,
}: {
  label: string;
  value: string | null | undefined;
}) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium text-slate-500">
        {label}
      </p>

      <p className="mt-2 break-words text-sm font-medium text-slate-800">
        {value || 'Not specified'}
      </p>
    </div>
  );
}

export default async function AuthorOnboardingPage() {
  // ==============================================
  // 1. Authenticate the current user
  // ==============================================

  const { db, user } = await currentUser();

  if (!user) {
    redirect('/login');
  }

  // ==============================================
  // 2. Verify author authorization
  // ==============================================

  const { data: profile, error: profileError } =
    await db
      .from('profiles')
      .select('id,role')
      .eq('id', user.id)
      .single();

  if (profileError || !profile) {
    throw new Error('Unable to verify account access.');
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

  // ==============================================
  // 3. Retrieve author-owned applications
  // ==============================================

  // The authenticated database client and row-level
  // security remain authoritative for access control.

  const [
    applicationsResult,
    totalResult,
    draftResult,
    reviewResult,
    clarificationResult,
    decisionResult,
  ] = await Promise.all([
    db
      .from('author_onboarding_applications')
      .select(`
        id,
        application_number,
        book_title,
        subtitle,
        genre,
        book_language,
        manuscript_status,
        status,
        project_id,
        submitted_at,
        assessment_completed_at,
        accepted_at,
        converted_at,
        created_at,
        updated_at
      `)
      .eq('author_id', user.id)
      .order('updated_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(50),

    db
      .from('author_onboarding_applications')
      .select('id', { count: 'exact', head: true })
      .eq('author_id', user.id),

    db
      .from('author_onboarding_applications')
      .select('id', { count: 'exact', head: true })
      .eq('author_id', user.id)
      .eq('status', 'draft'),

    db
      .from('author_onboarding_applications')
      .select('id', { count: 'exact', head: true })
      .eq('author_id', user.id)
      .in('status', ['submitted', 'under_review']),

    db
      .from('author_onboarding_applications')
      .select('id', { count: 'exact', head: true })
      .eq('author_id', user.id)
      .eq('status', 'clarification_required'),

    db
      .from('author_onboarding_applications')
      .select('id', { count: 'exact', head: true })
      .eq('author_id', user.id)
      .eq('status', 'assessment_completed'),
  ]);

  const applications = applicationsResult.data ?? [];

  const totalApplications =
    totalResult.error || totalResult.count == null
      ? 'Unavailable'
      : totalResult.count;

  const draftApplications =
    draftResult.error || draftResult.count == null
      ? 'Unavailable'
      : draftResult.count;

  const underReview =
    reviewResult.error || reviewResult.count == null
      ? 'Unavailable'
      : reviewResult.count;

  const clarificationRequired =
    clarificationResult.error ||
    clarificationResult.count == null
      ? 'Unavailable'
      : clarificationResult.count;

  const awaitingDecision =
    decisionResult.error ||
    decisionResult.count == null
      ? 'Unavailable'
      : decisionResult.count;

  if (applicationsResult.error) {
    console.error(
      'Author onboarding applications retrieval failed:',
      { code: applicationsResult.error.code }
    );
  }

  const statistics = [
    {
      label: 'Total Applications',
      value: totalApplications,
      icon: ClipboardList,
    },
    {
      label: 'Draft Applications',
      value: draftApplications,
      icon: FileText,
    },
    {
      label: 'Submitted or Under Review',
      value: underReview,
      icon: Clock,
    },
    {
      label: 'Clarification Required',
      value: clarificationRequired,
      icon: MessageCircle,
    },
    {
      label: 'Awaiting Your Decision',
      value: awaitingDecision,
      icon: CheckCircle2,
    },
  ];

  // ==============================================
  // 4. Render the author onboarding workspace
  // ==============================================

  return (
    <main className="mx-auto max-w-7xl px-5 py-14">

      <Link
        href="/dashboard"
        className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft
          aria-hidden="true"
          className="h-4 w-4"
        />
        Back to Publishing Workspace
      </Link>

      {/* Workspace heading */}

      <header className="mt-9">
        <p className="eyebrow">
          LEGAVORA AUTHOR PORTAL
        </p>

        <h1 className="heading mt-3 text-4xl sm:text-5xl">
          My Publishing Applications
        </h1>

        <p className="mt-4 max-w-3xl leading-relaxed text-slate-600">
          Follow your publishing applications from
          preparation and professional assessment
          through to the commencement of your
          publishing project.
        </p>
      </header>

      {/* Publishing journey introduction */}

      <section
        aria-labelledby="publishing-journey-heading"
        className="mt-9 rounded-2xl bg-[#10243c] p-7 text-white shadow-sm sm:p-9"
      >
        <div className="flex flex-wrap items-start gap-5">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10">
            <BookOpen
              aria-hidden="true"
              className="h-8 w-8 text-[#d4b477]"
            />
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#d4b477]">
              Your next chapter begins here
            </p>

            <h2
              id="publishing-journey-heading"
              className="mt-3 font-serif text-3xl"
            >
              Start Your Publishing Journey
            </h2>

            <p className="mt-4 max-w-3xl text-sm leading-relaxed text-slate-300">
              Tell us about your book, your publishing
              objectives and the professional support
              you need. Our team will assess your
              requirements and recommend a suitable
              publishing roadmap.
            </p>

            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/dashboard/onboarding/new" className="inline-flex items-center gap-2 rounded-lg bg-[#d4b477] px-5 py-3 text-sm font-semibold text-[#10243c] hover:bg-amber-200">
                <Plus aria-hidden="true" className="h-4 w-4" />
                New Publishing Application
              </Link>
              <Link href="/dashboard/profile" className="rounded-lg border border-white/30 px-5 py-3 text-sm font-semibold text-white hover:bg-white/10">
                Manage Professional Profile
              </Link>
            </div>
            <p className="mt-4 text-xs leading-relaxed text-slate-300">
              Draft creation is available now. Editing and online submission will become available when the application workspace is ready.
            </p>
          </div>
        </div>
      </section>

      {/* Application statistics */}

      <section
        aria-label="Application statistics"
        className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5"
      >
        {statistics.map((statistic) => {
          const Icon = statistic.icon;

          return (
            <article
              key={statistic.label}
              className="panel"
            >
              <Icon
                aria-hidden="true"
                className="h-5 w-5 text-[#a67c36]"
              />

              <p className="mt-4 text-xs font-medium text-slate-500">
                {statistic.label}
              </p>

              <p
                className={`mt-3 font-serif ${
                  typeof statistic.value === 'number'
                    ? 'text-4xl'
                    : 'text-base'
                }`}
              >
                {statistic.value}
              </p>
            </article>
          );
        })}
      </section>

      {/* Author action notices */}

      {typeof draftApplications === 'number' && draftApplications > 0 && (
        <section className="mt-8 rounded-xl border border-slate-200 bg-slate-50 p-6">
          <h2 className="font-semibold text-slate-900">Draft Applications</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            You have {draftApplications} {draftApplications === 1 ? 'draft application' : 'draft applications'}. Your drafts are saved and have not been submitted. The application editor is not yet available.
          </p>
          <a href="#my-applications" className="mt-3 inline-block text-sm font-semibold text-[#10243c] underline">View saved drafts and applications</a>
        </section>
      )}

      {typeof clarificationRequired === 'number' &&
        clarificationRequired > 0 && (
          <section className="mt-8 rounded-xl border border-amber-200 bg-amber-50 p-6">
            <div className="flex items-start gap-3">
              <AlertCircle
                aria-hidden="true"
                className="mt-1 h-5 w-5 shrink-0 text-amber-800"
              />

              <div>
                <h2 className="font-semibold text-amber-900">
                  Additional Information Required
                </h2>

                <p className="mt-2 text-sm leading-relaxed text-amber-800">
                  One or more of your publishing
                  applications require clarification
                  before our team can continue its
                  assessment.
                </p>

                <a
                  href="#my-applications"
                  className="mt-3 inline-block text-sm font-semibold text-amber-900 underline"
                >
                  View your application statuses
                </a>
              </div>
            </div>
          </section>
        )}

      {typeof awaitingDecision === 'number' &&
        awaitingDecision > 0 && (
          <section className="mt-5 rounded-xl border border-purple-200 bg-purple-50 p-6">
            <div className="flex items-start gap-3">
              <CheckCircle2
                aria-hidden="true"
                className="mt-1 h-5 w-5 shrink-0 text-purple-800"
              />

              <div>
                <h2 className="font-semibold text-purple-900">
                  Your Publishing Assessment Is Ready
                </h2>

                <p className="mt-2 text-sm leading-relaxed text-purple-800">
                  Our team has completed one or more
                  professional publishing assessments
                  awaiting your consideration.
                </p>

                <a
                  href="#my-applications"
                  className="mt-3 inline-block text-sm font-semibold text-purple-900 underline"
                >
                  View your application statuses
                </a>
              </div>
            </div>
          </section>
        )}

      {/* Application records */}

      <section
        id="my-applications"
        aria-labelledby="my-applications-heading"
        className="mt-12 scroll-mt-10"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2
              id="my-applications-heading"
              className="heading text-3xl"
            >
              My Applications
            </h2>

            <p className="mt-3 text-sm text-slate-600">
              Track the current status of your
              publishing applications.
            </p>
          </div>

          <Link
            href="/dashboard/onboarding"
            className="rounded-lg border px-4 py-3 text-sm font-semibold hover:bg-slate-50"
          >
            Refresh Applications
          </Link>
        </div>

        {applicationsResult.error ? (
          <div
            role="alert"
            className="mt-6 rounded-xl border border-red-200 bg-red-50 p-6"
          >
            <h3 className="font-semibold text-red-900">
              Applications Temporarily Unavailable
            </h3>

            <p className="mt-3 text-sm text-red-800">
              We could not retrieve your publishing
              applications. Please refresh the page
              or contact our support team.
            </p>
          </div>
        ) : applications.length === 0 ? (
          <div className="panel mt-6 py-12 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-slate-100">
              <ClipboardList
                aria-hidden="true"
                className="h-8 w-8 text-[#a67c36]"
              />
            </div>

            <h3 className="mt-5 font-serif text-2xl">
              No Publishing Applications Yet
            </h3>

            <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-slate-600">
              Start by creating a draft for your book. Creating a draft does not require payment or submit it for assessment.
            </p>
            <Link href="/dashboard/onboarding/new" className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#10243c] px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800">
              <Plus aria-hidden="true" className="h-4 w-4" />
              Create Your First Application
            </Link>
          </div>
        ) : (
          <>
            <div className="mt-6 grid gap-5">
              {applications.map((application) => (
                <article
                  key={application.id}
                  className="panel"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold tracking-wider text-[#a67c36]">
                        {application.application_number}
                      </p>

                      <h3 className="mt-3 break-words font-serif text-2xl">
                        {application.book_title ||
                          'Untitled Book Application'}
                      </h3>

                      {application.subtitle && (
                        <p className="mt-2 break-words text-sm text-slate-600">
                          {application.subtitle}
                        </p>
                      )}
                    </div>

                    <StatusBadge
                      status={application.status}
                    />
                  </div>

                  <p className="mt-5 text-sm leading-relaxed text-slate-600">
                    {statusDescriptions[
                      application.status
                    ] ??
                      'Your application status is recorded above.'}
                  </p>

                  <ApplicationLifecycle status={application.status} />
                  {application.status === 'draft' && (
                    <p className="mt-4 text-xs text-slate-600">Draft saved. Editing and submission are not yet available.</p>
                  )}
                  <div className="mt-5">
                    <Link
                      href={`/dashboard/onboarding/${application.id}`}
                      className="inline-flex items-center gap-2 rounded-lg bg-[#10243c] px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800"
                    >
                      View Publishing Application
                      <ArrowRight aria-hidden="true" className="h-4 w-4" />
                    </Link>
                  </div>
                  {(application.status === 'clarification_required' || application.status === 'assessment_completed') && (
                    <p className="mt-4 text-sm text-slate-600">Online response tools are not yet available. <Link href="/dashboard/support" className="font-semibold underline">Contact support</Link> for assistance.</p>
                  )}
                  <div className="mt-6 grid grid-cols-1 gap-5 border-t pt-6 sm:grid-cols-2 lg:grid-cols-4">
                    <InformationField
                      label="Genre"
                      value={application.genre}
                    />

                    <InformationField
                      label="Book Language"
                      value={application.book_language}
                    />

                    <InformationField
                      label="Manuscript Status"
                      value={readable(
                        application.manuscript_status
                      )}
                    />

                    <InformationField
                      label="Application Created"
                      value={formatDate(
                        application.created_at
                      )}
                    />

                    <InformationField
                      label="Submitted"
                      value={formatDate(
                        application.submitted_at
                      )}
                    />

                    <InformationField
                      label="Assessment Completed"
                      value={formatDate(
                        application.assessment_completed_at
                      )}
                    />

                    <InformationField
                      label="Assessment Accepted"
                      value={formatDate(
                        application.accepted_at
                      )}
                    />

                    <InformationField
                      label="Last Updated"
                      value={formatDate(
                        application.updated_at
                      )}
                    />
                  </div>

                  {application.status ===
                    'converted_to_project' &&
                    application.project_id && (
                      <div className="mt-6 border-t pt-5">
                        <Link
                          href={`/dashboard/projects/${application.project_id}`}
                          className="inline-flex items-center gap-2 rounded-lg bg-[#10243c] px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800"
                        >
                          Open Publishing Project
                          <ArrowRight
                            aria-hidden="true"
                            className="h-4 w-4"
                          />
                        </Link>
                      </div>
                    )}
                </article>
              ))}
            </div>

            <p className="mt-5 text-xs text-slate-500">
              Showing up to 50 of your most recently
              updated publishing applications.
            </p>
          </>
        )}
      </section>

      {/* Publishing journey explanation */}

      <section className="panel mt-12">
        <p className="eyebrow">
          HOW IT WORKS
        </p>

        <h2 className="heading mt-3 text-3xl">
          Your Path to Publication
        </h2>

        <p className="mt-3 text-sm leading-relaxed text-slate-600">
          Every publishing application follows a
          structured review process designed to
          establish the right approach for your book.
        </p>

        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[
            {
              title: 'Application Preparation',
              description:
                'Provide information about your book, manuscript and publishing objectives.',
            },
            {
              title: 'Application Submission',
              description:
                'Submit your completed application to the Legavora publishing team.',
            },
            {
              title: 'Management Review',
              description:
                'Our team reviews your requirements and requests clarification where necessary.',
            },
            {
              title: 'Professional Assessment',
              description:
                'Receive recommendations covering services, publishing roadmap and estimated investment.',
            },
            {
              title: 'Author Decision',
              description:
                'Consider the recommendations and decide whether to proceed.',
            },
            {
              title: 'Project Commencement',
              description:
                'Following the necessary arrangements, your application can become an active publishing project.',
            },
          ].map((stage, index) => (
            <article
              key={stage.title}
              className="rounded-xl border bg-slate-50 p-5"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#10243c] text-sm font-semibold text-[#d4b477]">
                {index + 1}
              </div>

              <h3 className="mt-4 font-semibold text-slate-900">
                {stage.title}
              </h3>

              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                {stage.description}
              </p>
            </article>
          ))}
        </div>
      </section>

      {/* Author support */}

      <section className="mt-10 rounded-xl border p-6 sm:p-8">
        <h2 className="font-serif text-2xl">
          Need Help With Your Application?
        </h2>

        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-600">
          Our support team is available to assist
          with questions about your publishing
          requirements, application status and
          the assessment process.
        </p>

        <div className="mt-5 flex flex-wrap gap-3">
          <Link
            href="/dashboard/support"
            className="inline-flex items-center gap-2 rounded-lg bg-[#10243c] px-5 py-3 text-sm font-semibold text-white"
          >
            Open Support Centre
            <ArrowRight
              aria-hidden="true"
              className="h-4 w-4"
            />
          </Link>

          <Link
            href="/dashboard/support/new"
            className="rounded-lg border px-5 py-3 text-sm font-semibold hover:bg-slate-50"
          >
            Create Support Request
          </Link>
        </div>
      </section>

      <footer className="mt-10 border-t pt-6">
        <p className="text-xs leading-relaxed text-slate-500">
          Your publishing application information
          is confidential. Access is restricted to
          your authenticated author account and
          authorized Legavora personnel.
        </p>
      </footer>
    </main>
  );
}
