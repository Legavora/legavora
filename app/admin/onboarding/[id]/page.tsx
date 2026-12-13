import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { currentUser } from '@/lib/supabase';
import { z } from 'zod';
import AdminOnboardingClarification from '@/components/AdminOnboardingClarification';
import AdminOnboardingManagement from '@/components/AdminOnboardingManagement';
import AdminOnboardingAssessment from '@/components/AdminOnboardingAssessment';
import AdminOnboardingConversion from '@/components/AdminOnboardingConversion';

import AdminOnboardingInternalNote, { type OnboardingInternalNote } from '@/components/AdminOnboardingInternalNote';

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
    return 'Unavailable';
  }

  try {
    return new Intl.NumberFormat('en-GB', {
      style: 'currency',
      currency,
    }).format(amount / 100);
  } catch {
    return 'Unavailable';
  }
}

function InformationField({
  label,
  value,
}: {
  label: string;
  value?: string | number | null;
}) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium text-slate-500">
        {label}
      </p>

      <p className="font-medium text-slate-800 mt-2 whitespace-pre-wrap break-words">
        {value == null || value === ''
          ? 'Not provided'
          : value}
      </p>
    </div>
  );
}

function TextSection({
  title,
  value,
}: {
  title: string;
  value?: string | null;
}) {
  return (
    <div className="border-t pt-6 mt-6">
      <h3 className="font-semibold text-slate-900">
        {title}
      </h3>

      <p className="text-slate-700 mt-3 leading-relaxed whitespace-pre-wrap break-words">
        {value || 'Not provided'}
      </p>
    </div>
  );
}

function StatusBadge({
  status,
}: {
  status: string;
}) {
  return (
    <span
      className={`inline-flex rounded-full px-4 py-2 text-xs font-semibold ${
        statusStyles[status] ??
        'bg-slate-100 text-slate-700'
      }`}
    >
      {formatLabel(status)}
    </span>
  );
}

function ValueList({
  values,
}: {
  values: string[] | null;
}) {
  if (!values?.length) {
    return (
      <p className="text-slate-500 text-sm mt-3">
        None specified
      </p>
    );
  }

  return (
    <div className="flex flex-wrap gap-2 mt-3">
      {values.map((value, index) => (
        <span
          key={`${value}-${index}`}
          className="rounded-full border bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700"
        >
          {formatLabel(value)}
        </span>
      ))}
    </div>
  );
}

export default async function OnboardingApplicationPage({
  params,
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
  // 3. Validate the application identifier
  // ==============================================

  const { id } = await params;

  if (!z.string().uuid().safeParse(id).success) {
    notFound();
  }

  // ==============================================
  // 4. Retrieve the authorized application
  // ==============================================

  let applicationQuery = db
    .from('author_onboarding_applications')
    .select(`
      id,
      application_number,
      author_id,
      project_id,
      book_title,
      subtitle,
      genre,
      book_language,
      book_description,
      target_audience,
      manuscript_status,
      word_count,
      publication_status,
      publishing_objectives,
      marketing_objectives,
      preferred_formats,
      preferred_platforms,
      budget_range,
      target_publication_date,
      additional_information,
      status,
      assigned_to,
      submitted_at,
      assessment_completed_at,
      accepted_at,
      converted_at,
      created_at,
      updated_at
    `)
    .eq('id', id);

  // Managers must only access applications
  // assigned to their authenticated account.

  if (!isAdministrator) {
    applicationQuery = applicationQuery.eq(
      'assigned_to',
      user.id
    );
  }

  const {
    data: application,
    error: applicationError,
  } = await applicationQuery.maybeSingle();

  if (applicationError) {
    if (applicationError.code === '42501') {
      notFound();
    }

    console.error(
      'Onboarding application retrieval failed:',
      { code: applicationError.code }
    );

    throw new Error(
      'Unable to load the onboarding application.'
    );
  }

  if (!application) {
    notFound();
  }

  // ==============================================
  // 5. Retrieve related authorized information
  // ==============================================

  // All queries use the authenticated client.
  // Database row-level security remains authoritative.

  const [
    authorResult,
    servicesResult,
    reviewsResult,
    eventsResult,
  ] = await Promise.all([
    db
      .from('profiles')
      .select('id,full_name,author_number')
      .eq('id', application.author_id)
      .eq('role', 'author')
      .maybeSingle(),

    db
      .from('author_onboarding_services')
      .select(`
        id,
        service_code,
        priority,
        author_notes,
        created_at,
        updated_at
      `)
      .eq('application_id', application.id)
      .order('created_at', {
        ascending: true,
      }),

    db
      .from('author_onboarding_reviews')
      .select(`
        id,
        application_id,
        reviewer_id,
        version_number,
        review_type,
        assessment_summary,
        recommended_services,
        recommended_roadmap,
        estimated_duration_weeks,
        estimated_budget_min_cents,
        estimated_budget_max_cents,
        currency,
        clarification_questions,
        status,
        released_at,
        author_decision,
        author_response,
        author_responded_at,
        created_at,
        updated_at
      `)
      .eq('application_id', application.id)
      .order('version_number', {
        ascending: false,
      }),

    db
      .from('author_onboarding_events')
      .select(`
        id,
        actor_id,
        event_type,
        previous_value,
        new_value,
        created_at
      `)
      .eq('application_id', application.id)
      .order('created_at', {
        ascending: false,
      })
      .order('id', {
        ascending: false,
      })
      .limit(100),
  ]);

  // Confidential notes are retrieved separately from general activity.
  const notesResult = await db
    .from('author_onboarding_events')
    .select('id,actor_id,details,created_at')
    .eq('application_id', application.id)
    .eq('event_type', 'internal_note_added')
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(100);

  let historyAvailable = !notesResult.error;
  const internalNotes: OnboardingInternalNote[] = [];
  if (notesResult.error) {
    console.error('Internal note history lookup failed:', {
      code: notesResult.error.code,
    });
  } else {
    for (const record of notesResult.data ?? []) {
      const details = record.details;
      if (!details || typeof details !== 'object' || Array.isArray(details) ||
          details.visibility !== 'management_only' ||
          details.source !== 'management_portal' ||
          details.request_id !== record.id ||
          typeof details.note !== 'string' || !details.note.trim()) {
        historyAvailable = false;
        break;
      }
      internalNotes.push({
        id: record.id,
        actor_id: record.actor_id,
        actor_name: null,
        note: details.note,
        created_at: record.created_at,
      });
    }
  }
  if (!historyAvailable) internalNotes.length = 0;

  const noteActorIds = Array.from(new Set(internalNotes.flatMap(
    (note) => note.actor_id ? [note.actor_id] : []
  )));
  if (noteActorIds.length > 0) {
    const { data: actors, error: actorError } = await db
      .from('profiles')
      .select('id,full_name')
      .in('id', noteActorIds);
    if (!actorError) {
      const names = new Map((actors ?? []).map((actor) => [actor.id, actor.full_name]));
      for (const note of internalNotes) {
        note.actor_name = note.actor_id ? names.get(note.actor_id) ?? null : null;
      }
    }
  }

  const canAddNote = historyAvailable &&
    (isAdministrator || application.assigned_to === user.id) &&
    ['submitted', 'under_review', 'clarification_required',
      'assessment_completed', 'author_accepted'].includes(application.status);

  const author = authorResult.data;
  const services = servicesResult.data ?? [];
  const reviews = reviewsResult.data ?? [];
  const events = eventsResult.data ?? [];

  const clarifications = reviews.filter(
    (review) =>
      review.review_type === 'clarification_request'
  );

  const assessments = reviews.filter(
    (review) => review.review_type === 'assessment'
  );

  const outstandingClarification =
    clarifications.find(
      (review) =>
        review.status === 'released' &&
        !review.author_responded_at
    );

  // ==============================================
  // 6. Retrieve assigned management information
  // ==============================================

  let assignedManagerName: string | null = null;

  if (application.assigned_to === user.id) {
    assignedManagerName = 'Assigned to you';
  } else if (application.assigned_to) {
    const { data: assignee } = await db
      .from('profiles')
      .select('full_name')
      .eq('id', application.assigned_to)
      .maybeSingle();

    assignedManagerName =
      assignee?.full_name || 'Assigned';
  }

  // Only administrators need the management account directory.
  // Use the authenticated client and retain existing RLS restrictions.
  const managementAccounts: {
    id: string;
    full_name: string | null;
    role: 'admin' | 'manager';
  }[] = [];
  let managementAccountsUnavailable = false;

  if (isAdministrator) {
    const { data: accounts, error: accountsError } = await db
      .from('profiles')
      .select('id,full_name,role')
      .in('role', ['admin', 'manager'])
      .order('full_name', { ascending: true });

    if (accountsError) {
      managementAccountsUnavailable = true;
      console.error('Management account lookup failed:', {
        code: accountsError.code,
      });
    } else {
      for (const account of accounts ?? []) {
        if (account.role === 'admin' || account.role === 'manager') {
          managementAccounts.push({
            id: account.id,
            full_name: account.full_name,
            role: account.role === 'admin' ? 'admin' : 'manager',
          });
        }
      }
    }
  }

  // Conservative UI lifecycle gates; RPCs enforce final eligibility.
  const canAssign =
    isAdministrator &&
    !managementAccountsUnavailable &&
    ['submitted', 'under_review'].includes(application.status);

  const canStartReview =
    application.status === 'submitted' &&
    Boolean(application.assigned_to) &&
    (isAdministrator || application.assigned_to === user.id);

  // UI eligibility is advisory; the RPC enforces authorization
  // and all lifecycle rules using the current database state.
  let clarificationDisabledReason: string | undefined;

  if (reviewsResult.error) {
    clarificationDisabledReason =
      'Clarification history could not be loaded. Refresh before continuing.';
  } else if (outstandingClarification || application.status === 'clarification_required') {
    clarificationDisabledReason =
      'An outstanding clarification request is awaiting the author’s response.';
  } else if (application.status !== 'under_review') {
    clarificationDisabledReason =
      'The application must be under review before clarification can be requested.';
  } else if (!application.assigned_to) {
    clarificationDisabledReason =
      'Assign the application to management before requesting clarification.';
  } else if (!isAdministrator && application.assigned_to !== user.id) {
    clarificationDisabledReason =
      'Only authorized management can request clarification.';
  }

  // Assessment workspace: prefer the active draft, then the latest record.
  const currentAssessment = reviewsResult.error
    ? null
    : assessments.find((review) => review.status === 'draft') ??
      assessments[0] ?? null;

  const assessmentManagementEligible =
    Boolean(application.assigned_to) &&
    (isAdministrator || application.assigned_to === user.id);

  const unresolvedClarification = clarifications.some(
    (review) =>
      review.status === 'draft' ||
      (review.status === 'released' &&
        (review.author_decision !== 'clarification_provided' ||
          !review.author_responded_at ||
          !review.author_response?.trim()))
  );

  let assessmentDisabledReason: string | undefined;

  if (reviewsResult.error) {
    assessmentDisabledReason =
      'Assessment records could not be loaded. Refresh before continuing.';
  } else if (!assessmentManagementEligible) {
    assessmentDisabledReason =
      'An authorized management assignment is required.';
  } else if (application.status !== 'under_review') {
    assessmentDisabledReason =
      'Assessment operations require an application under review.';
  } else if (unresolvedClarification) {
    assessmentDisabledReason =
      'Resolve outstanding clarification before continuing assessment operations.';
  }

  const canCreateAssessment =
    !assessmentDisabledReason && !currentAssessment;

  const canUpdateAssessment =
    !assessmentDisabledReason && currentAssessment?.status === 'draft';

  const canReleaseAssessment = canUpdateAssessment;

  // Conversion eligibility is advisory; the RPC locks and validates current records.
  const acceptedAssessment = assessments.find(
    (review) => review.status === 'released' && review.author_decision === 'accepted'
  );
  let conversionDisabledReason: string | undefined;
  if (application.status !== 'converted_to_project') {
    if (reviewsResult.error) {
      conversionDisabledReason = 'Assessment records could not be loaded. Refresh before conversion.';
    } else if (application.status !== 'author_accepted') {
      conversionDisabledReason = 'The author must accept the released assessment before conversion.';
    } else if (!assessmentManagementEligible) {
      conversionDisabledReason = 'An authorized management assignment is required.';
    } else if (application.project_id || application.converted_at ||
      !application.submitted_at || !application.assessment_completed_at || !application.accepted_at ||
      !acceptedAssessment || acceptedAssessment.released_at !== application.assessment_completed_at ||
      acceptedAssessment.author_responded_at !== application.accepted_at ||
      !acceptedAssessment.assessment_summary?.trim() || !acceptedAssessment.recommended_roadmap?.trim() ||
      !acceptedAssessment.recommended_services?.length || !application.book_title?.trim() ||
      unresolvedClarification) {
      conversionDisabledReason = 'The accepted assessment or application lifecycle could not be verified. Refresh before continuing.';
    }
  }
  const canConvert = application.status === 'author_accepted' && !conversionDisabledReason;

  const authorNumber =
    author?.author_number != null
      ? `LG-${author.author_number}`
      : 'Unavailable';

  // ==============================================
  // 7. Render the application workspace
  // ==============================================

  return (
    <main className="max-w-7xl mx-auto px-5 py-16">
      <Link
        href="/admin/onboarding"
        className="text-sm underline"
      >
        Back to Author Onboarding
      </Link>

      {/* Application heading */}

      <header className="mt-10">
        <p className="eyebrow">
          LEGAVORA OPERATIONS
        </p>

        <div className="flex flex-wrap items-start justify-between gap-5 mt-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[#a67c36]">
              {application.application_number}
            </p>

            <h1 className="heading text-4xl mt-3 break-words">
              {application.book_title ||
                'Untitled Book Application'}
            </h1>

            {application.subtitle && (
              <p className="text-lg text-slate-600 mt-3">
                {application.subtitle}
              </p>
            )}

            <p className="text-slate-600 mt-4 max-w-3xl">
              Review publishing requirements,
              management assessments, clarification
              requests and the application lifecycle.
            </p>
          </div>

          <StatusBadge status={application.status} />
        </div>
      </header>

      {/* Application summary */}

      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mt-10">
        <div className="panel">
          <InformationField
            label="Application Number"
            value={application.application_number}
          />
        </div>

        <div className="panel">
          <InformationField
            label="Management Assignment"
            value={
              assignedManagerName || 'Unassigned'
            }
          />
        </div>

        <div className="panel">
          <InformationField
            label="Submission Date"
            value={formatDate(
              application.submitted_at
            )}
          />
        </div>

        <div className="panel">
          <InformationField
            label="Last Updated"
            value={formatDateTime(
              application.updated_at
            )}
          />
        </div>
      </section>

      {/* Outstanding clarification notice */}

      {application.status ===
        'clarification_required' && (
        <section className="rounded-xl border border-amber-200 bg-amber-50 p-6 mt-8">
          <h2 className="font-semibold text-amber-900">
            Awaiting Author Clarification
          </h2>

          <p className="text-sm text-amber-800 mt-3 leading-relaxed">
            This application requires additional
            information from the author before
            management can continue its review.
          </p>

          {outstandingClarification && (
            <p className="text-sm text-amber-800 mt-3">
              Request released:{' '}
              {formatDateTime(
                outstandingClarification.released_at
              )}
            </p>
          )}

          <a
            href="#clarification-history"
            className="inline-block mt-4 text-sm font-semibold text-amber-900 underline"
          >
            View clarification history
          </a>
        </section>
      )}

      {/* Author information */}

      <section className="panel mt-10">
        <h2 className="heading text-2xl">
          Author Information
        </h2>

        {authorResult.error ? (
          <p className="text-sm text-red-700 mt-5">
            Unable to retrieve author information.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6">
              <InformationField
                label="Author Name"
                value={
                  author?.full_name ||
                  'Name unavailable'
                }
              />

              <InformationField
                label="Legavora Author ID"
                value={authorNumber}
              />
            </div>

            {author && (
              <Link
                href={`/admin/authors/${author.id}`}
                className="inline-block mt-6 text-sm font-semibold text-[#a67c36] underline"
              >
                View Author Account
              </Link>
            )}
          </>
        )}
      </section>

      {/* Book information */}

      <section className="panel mt-8">
        <h2 className="heading text-2xl">
          Book and Manuscript Information
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mt-7">
          <InformationField
            label="Book Title"
            value={application.book_title}
          />

          <InformationField
            label="Subtitle"
            value={application.subtitle}
          />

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
            value={formatLabel(
              application.manuscript_status
            )}
          />

          <InformationField
            label="Word Count"
            value={
              application.word_count != null
                ? application.word_count.toLocaleString(
                    'en-GB'
                  )
                : null
            }
          />

          <InformationField
            label="Publication Status"
            value={formatLabel(
              application.publication_status
            )}
          />

          <InformationField
            label="Target Publication Date"
            value={formatDate(
              application.target_publication_date
            )}
          />

          <InformationField
            label="Budget Range"
            value={formatLabel(
              application.budget_range
            )}
          />
        </div>

        <TextSection
          title="Book Description"
          value={application.book_description}
        />

        <TextSection
          title="Target Audience"
          value={application.target_audience}
        />
      </section>

      {/* Publishing and marketing requirements */}

      <section className="panel mt-8">
        <h2 className="heading text-2xl">
          Publishing and Marketing Requirements
        </h2>

        <TextSection
          title="Publishing Objectives"
          value={application.publishing_objectives}
        />

        <TextSection
          title="Marketing Objectives"
          value={application.marketing_objectives}
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 border-t pt-6 mt-6">
          <div>
            <h3 className="font-semibold">
              Preferred Publishing Formats
            </h3>

            <ValueList
              values={application.preferred_formats}
            />
          </div>

          <div>
            <h3 className="font-semibold">
              Preferred Distribution Platforms
            </h3>

            <ValueList
              values={application.preferred_platforms}
            />
          </div>
        </div>

        <TextSection
          title="Additional Information"
          value={application.additional_information}
        />
      </section>

      {/* Requested services */}

      <section className="panel mt-8">
        <h2 className="heading text-2xl">
          Requested Services
        </h2>

        {servicesResult.error ? (
          <p className="text-red-700 text-sm mt-5">
            Unable to load requested services.
          </p>
        ) : services.length === 0 ? (
          <p className="text-slate-600 mt-5">
            No requested services have been recorded.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-6">
            {services.map((service) => (
              <article
                key={service.id}
                className="rounded-xl border p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="font-semibold">
                    {formatLabel(
                      service.service_code
                    )}
                  </h3>

                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium">
                    {formatLabel(service.priority)}
                  </span>
                </div>

                {service.author_notes && (
                  <p className="text-sm text-slate-600 mt-4 whitespace-pre-wrap break-words">
                    {service.author_notes}
                  </p>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Management workspace */}

      <section className="panel mt-8">
        <h2 className="heading text-2xl">
          Management Workspace
        </h2>

        <p className="text-slate-600 mt-3 leading-relaxed">
          Review application requirements and existing
          management records before determining the
          appropriate next action.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mt-6">
          <InformationField
            label="Current Application Status"
            value={formatLabel(application.status)}
          />

          <InformationField
            label="Management Access"
            value={
              isAdministrator
                ? 'Administrator'
                : 'Assigned Manager'
            }
          />

          <InformationField
            label="Assigned Management Account"
            value={
              assignedManagerName || 'Unassigned'
            }
          />

          <InformationField
            label="Assessment Records"
            value={
              reviewsResult.error
                ? 'Unavailable'
                : assessments.length
            }
          />
        </div>

        <AdminOnboardingClarification
          key={`${application.id}:${application.updated_at}`}
          applicationId={application.id}
          applicationNumber={application.application_number}
          applicationStatus={application.status}
          expectedUpdatedAt={application.updated_at}
          canRequestClarification={
            !clarificationDisabledReason
          }
          disabledReason={clarificationDisabledReason}
        />

        {managementAccountsUnavailable && (
          <p role="alert" className="text-sm text-red-700 mt-5">
            Unable to load management accounts. Refresh before assigning this application.
          </p>
        )}

        <AdminOnboardingManagement
          key={`${application.id}:${application.updated_at}`}
          applicationId={application.id}
          applicationNumber={application.application_number}
          applicationStatus={application.status}
          expectedUpdatedAt={application.updated_at}
          assignedTo={application.assigned_to}
          currentUserId={user.id}
          currentUserRole={isAdministrator ? 'admin' : 'manager'}
          managementAccounts={managementAccounts}
          canAssign={canAssign}
          canStartReview={canStartReview}
        />
      </section>

      <AdminOnboardingAssessment
        applicationId={application.id}
        applicationNumber={application.application_number}
        applicationStatus={application.status}
        expectedUpdatedAt={application.updated_at}
        assignedTo={application.assigned_to}
        currentUserId={user.id}
        currentUserRole={isAdministrator ? 'admin' : 'manager'}
        assessment={currentAssessment ? {
          id: currentAssessment.id,
          application_id: currentAssessment.application_id,
          reviewer_id: currentAssessment.reviewer_id,
          version_number: currentAssessment.version_number,
          review_type: currentAssessment.review_type,
          status: currentAssessment.status,
          assessment_summary: currentAssessment.assessment_summary,
          recommended_services: currentAssessment.recommended_services ?? [],
          recommended_roadmap: currentAssessment.recommended_roadmap,
          estimated_duration_weeks: currentAssessment.estimated_duration_weeks,
          estimated_budget_min_cents: currentAssessment.estimated_budget_min_cents == null
            ? null : Number(currentAssessment.estimated_budget_min_cents),
          estimated_budget_max_cents: currentAssessment.estimated_budget_max_cents == null
            ? null : Number(currentAssessment.estimated_budget_max_cents),
          currency: currentAssessment.currency,
          created_at: currentAssessment.created_at,
          updated_at: currentAssessment.updated_at,
          released_at: currentAssessment.released_at,
          author_decision: currentAssessment.author_decision,
        } : null}
        canCreateAssessment={canCreateAssessment}
        canUpdateAssessment={canUpdateAssessment}
        canReleaseAssessment={canReleaseAssessment}
        disabledReason={assessmentDisabledReason}
      />

      <div className="mt-8">
        <AdminOnboardingConversion
          key={`${application.id}:${application.updated_at}`}
          applicationId={application.id}
          applicationNumber={application.application_number}
          applicationStatus={application.status}
          expectedUpdatedAt={application.updated_at}
          assignedTo={application.assigned_to}
          currentUserId={user.id}
          currentUserRole={isAdministrator ? 'admin' : 'manager'}
          projectId={application.project_id}
          canConvert={canConvert}
          disabledReason={conversionDisabledReason}
        />
      </div>

      <AdminOnboardingInternalNote
        key={application.id}
        applicationId={application.id}
        applicationNumber={application.application_number}
        applicationStatus={application.status}
        expectedUpdatedAt={application.updated_at}
        assignedTo={application.assigned_to}
        currentUserId={user.id}
        currentUserRole={isAdministrator ? 'admin' : 'manager'}
        notes={internalNotes}
        canAddNote={canAddNote}
        historyAvailable={historyAvailable}
        disabledReason={!historyAvailable
          ? 'Confidential note history could not be verified. Refresh before continuing.'
          : undefined}
      />
      <p className="text-xs text-slate-500 mt-3">
        Confidential note history displays up to the latest 100 notes.
      </p>

      {/* Assessment history */}

      <section className="mt-12">
        <h2 className="heading text-3xl">
          Assessment History
        </h2>

        {reviewsResult.error ? (
          <div className="panel mt-6">
            <p className="text-red-700 text-sm">
              Unable to retrieve assessment records.
            </p>
          </div>
        ) : assessments.length === 0 ? (
          <div className="panel mt-6">
            <p className="text-slate-600">
              No assessment records are available.
            </p>
          </div>
        ) : (
          <div className="grid gap-5 mt-6">
            {assessments.map((assessment) => (
              <article
                key={assessment.id}
                className="panel"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h3 className="font-serif text-2xl">
                      Assessment Version{' '}
                      {assessment.version_number}
                    </h3>

                    <p className="text-sm text-slate-500 mt-2">
                      Created{' '}
                      {formatDateTime(
                        assessment.created_at
                      )}
                    </p>
                  </div>

                  <StatusBadge
                    status={assessment.status}
                  />
                </div>

                <TextSection
                  title="Assessment Summary"
                  value={
                    assessment.assessment_summary
                  }
                />

                <div className="border-t pt-6 mt-6">
                  <h4 className="font-semibold">
                    Recommended Services
                  </h4>

                  <ValueList
                    values={
                      assessment.recommended_services
                    }
                  />
                </div>

                <TextSection
                  title="Recommended Publishing Roadmap"
                  value={
                    assessment.recommended_roadmap
                  }
                />

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 border-t pt-6 mt-6">
                  <InformationField
                    label="Estimated Duration"
                    value={
                      assessment.estimated_duration_weeks !=
                      null
                        ? `${assessment.estimated_duration_weeks} weeks`
                        : null
                    }
                  />

                  <InformationField
                    label="Estimated Minimum Budget"
                    value={formatCurrency(
                      assessment.estimated_budget_min_cents,
                      assessment.currency
                    )}
                  />

                  <InformationField
                    label="Estimated Maximum Budget"
                    value={formatCurrency(
                      assessment.estimated_budget_max_cents,
                      assessment.currency
                    )}
                  />

                  <InformationField
                    label="Release Date"
                    value={formatDateTime(
                      assessment.released_at
                    )}
                  />

                  <InformationField
                    label="Author Decision"
                    value={formatLabel(
                      assessment.author_decision
                    )}
                  />

                  <InformationField
                    label="Author Response Date"
                    value={formatDateTime(
                      assessment.author_responded_at
                    )}
                  />
                </div>

                {assessment.author_response && (
                  <TextSection
                    title="Author Response"
                    value={
                      assessment.author_response
                    }
                  />
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Clarification history */}

      <section
        id="clarification-history"
        className="mt-12 scroll-mt-10"
      >
        <h2 className="heading text-3xl">
          Clarification History
        </h2>

        <p className="text-slate-600 mt-3">
          Previous clarification questions and
          responses remain available for authorized
          management review.
        </p>

        {reviewsResult.error ? (
          <div className="panel mt-6">
            <p className="text-red-700 text-sm">
              Unable to retrieve clarification records.
            </p>
          </div>
        ) : clarifications.length === 0 ? (
          <div className="panel mt-6">
            <p className="text-slate-600">
              No clarification requests have been
              recorded.
            </p>
          </div>
        ) : (
          <div className="grid gap-5 mt-6">
            {clarifications.map((clarification) => (
              <article
                key={clarification.id}
                className="panel"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h3 className="font-serif text-2xl">
                      Clarification Version{' '}
                      {clarification.version_number}
                    </h3>

                    <p className="text-sm text-slate-500 mt-2">
                      Created{' '}
                      {formatDateTime(
                        clarification.created_at
                      )}
                    </p>
                  </div>

                  <StatusBadge
                    status={clarification.status}
                  />
                </div>

                <div className="rounded-lg border border-amber-200 bg-amber-50 p-5 mt-6">
                  <h4 className="font-semibold text-amber-900">
                    Management Questions
                  </h4>

                  <p className="text-sm text-amber-900 leading-relaxed whitespace-pre-wrap break-words mt-3">
                    {clarification.clarification_questions ||
                      'No questions recorded.'}
                  </p>
                </div>

                {clarification.author_response ? (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-5 mt-5">
                    <h4 className="font-semibold text-emerald-900">
                      Author Response
                    </h4>

                    <p className="text-sm text-emerald-900 leading-relaxed whitespace-pre-wrap break-words mt-3">
                      {clarification.author_response}
                    </p>

                    <p className="text-xs text-emerald-800 mt-4">
                      Responded{' '}
                      {formatDateTime(
                        clarification.author_responded_at
                      )}
                    </p>
                  </div>
                ) : (
                  <div className="rounded-lg border bg-slate-50 p-5 mt-5">
                    <p className="text-sm text-slate-600">
                      No author response recorded.
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 border-t pt-6 mt-6">
                  <InformationField
                    label="Released At"
                    value={formatDateTime(
                      clarification.released_at
                    )}
                  />

                  <InformationField
                    label="Author Decision"
                    value={formatLabel(
                      clarification.author_decision
                    )}
                  />
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Application lifecycle */}

      <section className="panel mt-10">
        <h2 className="heading text-2xl">
          Application Lifecycle
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mt-7">
          <InformationField
            label="Application Created"
            value={formatDateTime(
              application.created_at
            )}
          />

          <InformationField
            label="Application Submitted"
            value={formatDateTime(
              application.submitted_at
            )}
          />

          <InformationField
            label="Assessment Completed"
            value={formatDateTime(
              application.assessment_completed_at
            )}
          />

          <InformationField
            label="Author Accepted"
            value={formatDateTime(
              application.accepted_at
            )}
          />

          <InformationField
            label="Converted to Project"
            value={formatDateTime(
              application.converted_at
            )}
          />

          <InformationField
            label="Last Updated"
            value={formatDateTime(
              application.updated_at
            )}
          />
        </div>

        {application.project_id && (
          <Link
            href={`/admin/projects/${application.project_id}`}
            className="inline-block rounded-lg bg-slate-900 text-white px-5 py-3 text-sm font-semibold mt-7"
          >
            View Publishing Project
          </Link>
        )}
      </section>

      {/* Audit history */}

      <section className="mt-12">
        <h2 className="heading text-3xl">
          Application Activity
        </h2>

        <p className="text-slate-600 mt-3">
          The latest 100 authorized application
          activity records.
        </p>

        {eventsResult.error ? (
          <div className="panel mt-6">
            <p className="text-red-700 text-sm">
              Unable to retrieve application activity.
            </p>
          </div>
        ) : events.length === 0 ? (
          <div className="panel mt-6">
            <p className="text-slate-600">
              No application activity is available.
            </p>
          </div>
        ) : (
          <div className="panel mt-6">
            <div className="divide-y">
              {events.map((event) => (
                <article
                  key={event.id}
                  className="py-5 first:pt-0 last:pb-0"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <h3 className="font-semibold text-sm">
                      {formatLabel(event.event_type)}
                    </h3>

                    <p className="text-xs text-slate-500">
                      {formatDateTime(
                        event.created_at
                      )}
                    </p>
                  </div>

                  {(event.previous_value ||
                    event.new_value) && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                      <InformationField
                        label="Previous Value"
                        value={event.previous_value}
                      />

                      <InformationField
                        label="New Value"
                        value={event.new_value}
                      />
                    </div>
                  )}
                </article>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Confidentiality notice */}

      <footer className="border-t mt-12 pt-6">
        <p className="text-xs text-slate-500 leading-relaxed">
          This workspace contains confidential author
          and management information. Access is
          restricted according to authenticated account
          permissions and application assignments.
        </p>
      </footer>
    </main>
  );
}
