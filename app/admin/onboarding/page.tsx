
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 25;

type PageProps = {
  searchParams: Promise<{
    page?: string;
    status?: string;
  }>;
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

function formatDate(value: string | null) {
  if (!value) return 'Not submitted';

  return new Date(value).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function formatStatus(value: string) {
  return statusLabels[value] ?? value.replaceAll('_', ' ');
}

function pageUrl(page: number, status: string) {
  const params = new URLSearchParams();

  if (page > 1) {
    params.set('page', String(page));
  }

  if (status !== 'all') {
    params.set('status', status);
  }

  const query = params.toString();

  return `/admin/onboarding${query ? `?${query}` : ''}`;
}

export default async function ManagementOnboardingPage({
  searchParams,
}: PageProps) {
  // ==============================================
  // 1. Authenticate the current user
  // ==============================================

  const { db, user } = await currentUser();

  if (!user) {
    redirect('/login');
  }

  // ==============================================
  // 2. Verify management authorization
  // ==============================================

  const { data: profile, error: profileError } =
    await db
      .from('profiles')
      .select('id,role')
      .eq('id', user.id)
      .single();

  if (
    profileError ||
    !profile ||
    !['admin', 'manager'].includes(profile.role)
  ) {
    redirect('/dashboard');
  }

  const isAdministrator = profile.role === 'admin';

  // ==============================================
  // 3. Validate filters and pagination
  // ==============================================

  const params = await searchParams;

  const requestedStatus =
    typeof params.status === 'string'
      ? params.status
      : 'all';

  const selectedStatus =
    Object.prototype.hasOwnProperty.call(
      statusLabels,
      requestedStatus
    )
      ? requestedStatus
      : 'all';

  const requestedPage =
    typeof params.page === 'string'
      ? Number(params.page)
      : 1;

  const page =
    Number.isSafeInteger(requestedPage) &&
    requestedPage > 0 &&
    requestedPage <= 100000
      ? requestedPage
      : 1;

  // ==============================================
  // 4. Prepare application statistics
  // ==============================================

  // All reads use the authenticated Supabase client.
  // Database row-level security remains authoritative.

  async function countApplications(status?: string) {
    let query = db
      .from('author_onboarding_applications')
      .select('id', {
        count: 'exact',
        head: true,
      });

    if (!isAdministrator) {
      query = query.eq('assigned_to', user!.id);
    }

    if (status) {
      query = query.eq('status', status);
    }

    const { count, error } = await query;

    if (error) {
      throw new Error(
        'Unable to load onboarding statistics.'
      );
    }

    return count ?? 0;
  }

  const [
    totalApplications,
    submittedApplications,
    underReviewApplications,
    clarificationApplications,
    completedApplications,
    acceptedApplications,
    convertedApplications,
  ] = await Promise.all([
    countApplications(),
    countApplications('submitted'),
    countApplications('under_review'),
    countApplications('clarification_required'),
    countApplications('assessment_completed'),
    countApplications('author_accepted'),
    countApplications('converted_to_project'),
  ]);

  // ==============================================
  // 5. Retrieve authorized applications
  // ==============================================

  let applicationQuery = db
    .from('author_onboarding_applications')
    .select(
      `
        id,
        application_number,
        author_id,
        book_title,
        genre,
        book_language,
        status,
        assigned_to,
        submitted_at,
        created_at,
        updated_at
      `,
      { count: 'exact' }
    );

  // Managers only receive applications assigned
  // to their own authenticated account.

  if (!isAdministrator) {
    applicationQuery = applicationQuery.eq(
      'assigned_to',
      user.id
    );
  }

  if (selectedStatus !== 'all') {
    applicationQuery = applicationQuery.eq(
      'status',
      selectedStatus
    );
  }

  const from = (page - 1) * PAGE_SIZE;
  const to = from + PAGE_SIZE - 1;

  const {
    data: applications,
    count: filteredCount,
    error: applicationError,
  } = await applicationQuery
    .order('updated_at', { ascending: false })
    .order('id', { ascending: false })
    .range(from, to);

  if (applicationError) {
    console.error(
      'Management onboarding listing failed:',
      { code: applicationError.code }
    );

    throw new Error(
      'Unable to load onboarding applications.'
    );
  }

  const applicationList = applications ?? [];

  const totalFiltered = filteredCount ?? 0;

  const totalPages = Math.max(
    1,
    Math.ceil(totalFiltered / PAGE_SIZE)
  );

  if (page > totalPages) {
    redirect(pageUrl(totalPages, selectedStatus));
  }

  // ==============================================
  // 6. Prepare dashboard statistics
  // ==============================================

  const statistics = [
    {
      label: 'Total Applications',
      value: totalApplications,
      status: 'all',
    },
    {
      label: 'New Submissions',
      value: submittedApplications,
      status: 'submitted',
    },
    {
      label: 'Under Review',
      value: underReviewApplications,
      status: 'under_review',
    },
    {
      label: 'Awaiting Clarification',
      value: clarificationApplications,
      status: 'clarification_required',
    },
    {
      label: 'Assessments Completed',
      value: completedApplications,
      status: 'assessment_completed',
    },
    {
      label: 'Author Accepted',
      value: acceptedApplications,
      status: 'author_accepted',
    },
    {
      label: 'Converted to Projects',
      value: convertedApplications,
      status: 'converted_to_project',
    },
  ];

  // ==============================================
  // 7. Render the management dashboard
  // ==============================================

  return (
    <main className="max-w-7xl mx-auto px-5 py-16">
      <Link
        href="/admin"
        className="text-sm underline"
      >
        Back to Management Dashboard
      </Link>

      {/* Dashboard heading */}

      <header className="mt-10">
        <p className="eyebrow">
          LEGAVORA OPERATIONS
        </p>

        <h1 className="heading text-4xl mt-3">
          Author Onboarding
        </h1>

        <p className="text-slate-600 mt-4 max-w-3xl leading-relaxed">
          Manage author applications, monitor publishing
          requirements, review clarification responses and
          guide prospective authors through the Legavora
          publishing process.
        </p>

        <div className="mt-5">
          <span className="inline-flex rounded-full border px-4 py-2 text-sm font-medium">
            {isAdministrator
              ? 'Administrator Access'
              : 'Assigned Manager Access'}
          </span>
        </div>
      </header>

      {/* Application statistics */}

      <section
        aria-label="Onboarding statistics"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mt-10"
      >
        {statistics.map((statistic) => (
          <Link
            key={statistic.status}
            href={pageUrl(1, statistic.status)}
            className="panel block hover:border-[#a67c36] transition-colors"
          >
            <p className="text-sm text-slate-600">
              {statistic.label}
            </p>

            <p
              className={`text-3xl font-semibold mt-3 ${
                statistic.status ===
                'clarification_required'
                  ? 'text-amber-700'
                  : 'text-slate-900'
              }`}
            >
              {statistic.value}
            </p>

            <p className="text-xs text-[#a67c36] mt-3 font-medium">
              View applications
            </p>
          </Link>
        ))}
      </section>

      {/* Clarification notice */}

      {clarificationApplications > 0 && (
        <section className="rounded-xl border border-amber-200 bg-amber-50 p-6 mt-10">
          <h2 className="font-semibold text-amber-900">
            Clarification Responses Pending
          </h2>

          <p className="text-sm text-amber-800 mt-2 leading-relaxed">
            {clarificationApplications}{' '}
            {clarificationApplications === 1
              ? 'application is'
              : 'applications are'}{' '}
            currently awaiting additional information
            from authors.
          </p>

          <Link
            href={pageUrl(
              1,
              'clarification_required'
            )}
            className="inline-block mt-4 text-sm font-semibold text-amber-900 underline"
          >
            View pending clarification requests
          </Link>
        </section>
      )}

      {/* Application filters */}

      <section className="mt-12">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="heading text-3xl">
              Onboarding Applications
            </h2>

            <p className="text-slate-600 mt-2">
              {isAdministrator
                ? 'Applications available to administration.'
                : 'Applications assigned to your account.'}
            </p>
          </div>

          <span className="rounded-full border px-4 py-2 text-sm">
            {totalFiltered}{' '}
            {totalFiltered === 1
              ? 'application'
              : 'applications'}
          </span>
        </div>

        <div className="flex flex-wrap gap-2 mt-6">
          {[
            ['all', 'All Applications'],
            ...Object.entries(statusLabels),
          ].map(([value, label]) => (
            <Link
              key={value}
              href={pageUrl(1, value)}
              aria-current={
                selectedStatus === value
                  ? 'page'
                  : undefined
              }
              className={`rounded-full px-4 py-2 text-sm border transition-colors ${
                selectedStatus === value
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 hover:border-[#a67c36]'
              }`}
            >
              {label}
            </Link>
          ))}
        </div>

        {/* Application listing */}

        {applicationList.length === 0 ? (
          <div className="panel mt-8 text-center py-12">
            <h3 className="font-semibold text-xl">
              No Applications Found
            </h3>

            <p className="text-slate-600 mt-3">
              There are currently no onboarding
              applications matching this view.
            </p>

            {selectedStatus !== 'all' && (
              <Link
                href="/admin/onboarding"
                className="inline-block mt-5 text-sm font-semibold text-[#a67c36] underline"
              >
                View all applications
              </Link>
            )}
          </div>
        ) : (
          <div className="grid gap-5 mt-8">
            {applicationList.map((application) => (
              <article
                key={application.id}
                className="panel"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold tracking-wider text-[#a67c36]">
                      {application.application_number}
                    </p>

                    <h3 className="font-serif text-2xl mt-2 break-words">
                      {application.book_title ||
                        'Untitled Book Application'}
                    </h3>

                    <p className="text-sm text-slate-500 mt-2">
                      Created{' '}
                      {formatDate(
                        application.created_at
                      )}
                    </p>
                  </div>

                  <span
                    className={`rounded-full px-4 py-2 text-xs font-semibold ${
                      statusStyles[
                        application.status
                      ] ??
                      'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {formatStatus(application.status)}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mt-7">
                  <div>
                    <p className="text-xs text-slate-500">
                      Genre
                    </p>

                    <p className="font-medium mt-1">
                      {application.genre ||
                        'Not specified'}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-slate-500">
                      Book Language
                    </p>

                    <p className="font-medium mt-1">
                      {application.book_language ||
                        'Not specified'}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-slate-500">
                      Submission Date
                    </p>

                    <p className="font-medium mt-1">
                      {formatDate(
                        application.submitted_at
                      )}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-slate-500">
                      Management Assignment
                    </p>

                    <p className="font-medium mt-1">
                      {!application.assigned_to
                        ? 'Unassigned'
                        : application.assigned_to ===
                            user.id
                          ? 'Assigned to you'
                          : 'Assigned'}
                    </p>
                  </div>
                </div>

                {application.status ===
                  'clarification_required' && (
                  <div className="rounded-lg bg-amber-50 border border-amber-200 p-4 mt-6">
                    <p className="text-sm text-amber-800">
                      Awaiting an author response to
                      the outstanding clarification
                      request.
                    </p>
                  </div>
                )}

                <div className="border-t mt-7 pt-5 flex flex-wrap items-center justify-between gap-4">
                  <p className="text-xs text-slate-500">
                    Last updated{' '}
                    {formatDate(
                      application.updated_at
                    )}
                  </p>

                  <Link
                    href={`/admin/onboarding/${application.id}`}
                    className="inline-flex rounded-lg bg-slate-900 text-white px-5 py-3 text-sm font-semibold hover:bg-slate-700 transition-colors"
                  >
                    View Application
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}

        {/* Pagination */}

        {totalPages > 1 && (
          <nav
            aria-label="Application pagination"
            className="flex flex-wrap items-center justify-between gap-4 mt-10"
          >
            {page > 1 ? (
              <Link
                href={pageUrl(
                  page - 1,
                  selectedStatus
                )}
                className="rounded-lg border px-5 py-3 text-sm font-medium"
              >
                Previous Page
              </Link>
            ) : (
              <span className="rounded-lg border px-5 py-3 text-sm text-slate-400">
                Previous Page
              </span>
            )}

            <p className="text-sm text-slate-600">
              Page {page} of {totalPages}
            </p>

            {page < totalPages ? (
              <Link
                href={pageUrl(
                  page + 1,
                  selectedStatus
                )}
                className="rounded-lg border px-5 py-3 text-sm font-medium"
              >
                Next Page
              </Link>
            ) : (
              <span className="rounded-lg border px-5 py-3 text-sm text-slate-400">
                Next Page
              </span>
            )}
          </nav>
        )}
      </section>

      {/* Management security notice */}

      <footer className="mt-12 border-t pt-6">
        <p className="text-xs text-slate-500 leading-relaxed">
          Author onboarding information is confidential.
          Access is restricted according to account
          permissions and application assignments.
        </p>
      </footer>
    </main>
  );
}
