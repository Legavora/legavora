
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { currentUser } from '@/lib/supabase';
import { z } from 'zod';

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

const statusDescriptions: Record<string, string> = {
  draft:
    'Your application is saved as a draft and has not been submitted.',
  submitted:
    'Your application has been received and is awaiting management review.',
  under_review:
    'Our publishing team is reviewing your requirements.',
  clarification_required:
    'Our publishing team requires additional information.',
  assessment_completed:
    'Your professional publishing assessment is ready.',
  author_accepted:
    'You have accepted your professional publishing assessment.',
  converted_to_project:
    'Your application has become a publishing project.',
  withdrawn:
    'This application has been withdrawn.',
  declined:
    'This application is no longer proceeding.',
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

const budgetLabels: Record<string, string> = {
  under_500: 'Under $500',
  '500_to_1000': '$500 to $1,000',
  '1000_to_2500': '$1,000 to $2,500',
  '2500_to_5000': '$2,500 to $5,000',
  '5000_to_10000': '$5,000 to $10,000',
  over_10000: 'Over $10,000',
  prefer_to_discuss: 'Prefer to discuss',
  not_yet_determined: 'Not yet determined',
};

const serviceLabels: Record<string, string> = {
  manuscript_assessment: 'Manuscript Assessment',
  developmental_editing: 'Developmental Editing',
  copyediting: 'Copyediting',
  proofreading: 'Proofreading',
  interior_formatting: 'Interior Formatting',
  cover_design: 'Book Cover Design',
  ebook_conversion: 'eBook Conversion',
  audiobook_production: 'Audiobook Production',
  publishing_assistance: 'Publishing Assistance',
  isbn_guidance: 'ISBN Guidance',
  amazon_kdp_setup: 'Amazon KDP Setup',
  ingramspark_setup: 'IngramSpark Setup',
  wide_distribution: 'Wide Distribution',
  book_marketing: 'Book Marketing',
  community_outreach: 'Community Outreach',
  author_branding: 'Author Branding',
  author_website: 'Author Website',
  ai_marketing_automation: 'AI Marketing Automation',
  publishing_consultation: 'Publishing Consultation',
  other: 'Other Professional Services',
  unsure: 'Professional Guidance Required',
};

function readable(value: string | null | undefined) {
  if (!value) return 'Not specified';

  return (
    statusLabels[value] ??
    serviceLabels[value] ??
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

function formatList(values: string[] | null | undefined) {
  if (!values || values.length === 0) {
    return 'Not specified';
  }

  return values.map(readable).join(', ');
}

function Field({
  label,
  value,
}: {
  label: string;
  value: string | number | null | undefined;
}) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium text-slate-500">
        {label}
      </p>

      <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-800">
        {value === null ||
        value === undefined ||
        value === ''
          ? 'Not specified'
          : value}
      </p>
    </div>
  );
}

function Section({
  number,
  title,
  description,
  children,
}: {
  number: string;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="panel">
      <div className="flex items-start gap-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#10243c] text-sm font-semibold text-[#d4b477]">
          {number}
        </div>

        <div className="min-w-0">
          <h2 className="font-serif text-2xl text-[#10243c]">
            {title}
          </h2>

          {description && (
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              {description}
            </p>
          )}
        </div>
      </div>

      <div className="mt-6 border-t border-slate-200 pt-6">
        {children}
      </div>
    </section>
  );
}

export default async function AuthorApplicationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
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

  const { data: account, error: accountError } =
    await db
      .from('profiles')
      .select('id,role')
      .eq('id', user.id)
      .single();

  if (accountError || !account) {
    throw new Error('Unable to verify account access.');
  }

  if (account.role === 'admin') {
    redirect('/admin');
  }

  if (
    account.role === 'manager' ||
    account.role === 'specialist'
  ) {
    redirect('/staff');
  }

  if (account.role !== 'author') {
    redirect('/');
  }

  // ==============================================
  // 3. Validate the application identifier
  // ==============================================

  const { id } = await params;

  const parsedId = z.string().uuid().safeParse(id);

  if (
    !parsedId.success ||
    id === '00000000-0000-0000-0000-000000000000'
  ) {
    notFound();
  }

  // ==============================================
  // 4. Retrieve the author-owned application
  // ==============================================

  const {
    data: application,
    error: applicationError,
  } = await db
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
      submitted_at,
      assessment_completed_at,
      accepted_at,
      converted_at,
      created_at,
      updated_at
    `)
    .eq('id', parsedId.data)
    .eq('author_id', user.id)
    .maybeSingle();

  if (applicationError) {
    console.error(
      'Author application retrieval failed:',
      { code: applicationError.code }
    );

    throw new Error(
      'Unable to retrieve your publishing application.'
    );
  }

  if (!application || application.author_id !== user.id) {
    notFound();
  }

  // ==============================================
  // 5. Retrieve author-visible supporting records
  // ==============================================

  const [servicesResult, profileResult] =
    await Promise.all([
      db
        .from('author_onboarding_services')
        .select(`
          id,
          application_id,
          service_code,
          priority,
          author_notes
        `)
        .eq('application_id', application.id)
        .order('service_code', { ascending: true }),

      db
        .from('author_extended_profiles')
        .select(`
          author_id,
          country_code,
          preferred_language,
          publishing_experience,
          published_books_count,
          publishing_goals,
          completed_at
        `)
        .eq('author_id', user.id)
        .maybeSingle(),
    ]);

  const services = servicesResult.data ?? [];

  const professionalProfile = profileResult.data;

  const profileComplete = Boolean(
    !profileResult.error &&
      professionalProfile &&
      professionalProfile.completed_at &&
      professionalProfile.country_code &&
      professionalProfile.preferred_language &&
      professionalProfile.publishing_experience &&
      professionalProfile.published_books_count !== null &&
      professionalProfile.publishing_goals?.trim()
  );

  // ==============================================
  // 6. Calculate application preparation progress
  // ==============================================

  const requirements = [
    {
      label: 'Book title',
      complete: Boolean(application.book_title?.trim()),
    },
    {
      label: 'Genre',
      complete: Boolean(application.genre?.trim()),
    },
    {
      label: 'Book language',
      complete: Boolean(application.book_language?.trim()),
    },
    {
      label: 'Book description',
      complete: Boolean(application.book_description?.trim()),
    },
    {
      label: 'Target audience',
      complete: Boolean(application.target_audience?.trim()),
    },
    {
      label: 'Manuscript status',
      complete: Boolean(application.manuscript_status),
    },
    {
      label: 'Publication status',
      complete: Boolean(application.publication_status),
    },
    {
      label: 'Publishing objectives',
      complete: Boolean(application.publishing_objectives?.trim()),
    },
    {
      label: 'Preferred publishing formats',
      complete: Boolean(application.preferred_formats?.length),
    },
    {
      label: 'Preferred distribution platforms',
      complete: Boolean(application.preferred_platforms?.length),
    },
    {
      label: 'Budget range',
      complete: Boolean(application.budget_range),
    },
    {
      label: 'Requested professional services',
      complete: !servicesResult.error && services.length > 0,
    },
  ];

  const completedRequirements = requirements.filter(
    (requirement) => requirement.complete
  ).length;

  const progress = Math.round(
    (completedRequirements / requirements.length) * 100
  );

  const isDraft = application.status === 'draft';

  const progressAvailable = !servicesResult.error;

  // ==============================================
  // 7. Render the individual application workspace
  // ==============================================

  return (
    <main className="mx-auto max-w-7xl px-5 py-14">
      <Link
        href="/dashboard/onboarding"
        className="text-sm font-semibold text-slate-600 hover:text-slate-900"
      >
        &larr; Back to Publishing Applications
      </Link>

      <header className="mt-9">
        <p className="eyebrow">
          LEGAVORA AUTHOR PORTAL
        </p>

        <h1 className="heading mt-3 text-4xl sm:text-5xl">
          Publishing Application
        </h1>

        <p className="mt-4 max-w-3xl text-sm leading-relaxed text-slate-600">
          Review your book information, publishing
          requirements and application progress in
          your private publishing workspace.
        </p>
      </header>

      <section className="mt-9 rounded-2xl bg-[#10243c] p-7 text-white shadow-sm sm:p-9">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold tracking-widest text-[#d4b477]">
              {application.application_number}
            </p>

            <h2 className="mt-4 break-words font-serif text-3xl sm:text-4xl">
              {application.book_title ||
                'Untitled Book Application'}
            </h2>

            {application.subtitle && (
              <p className="mt-3 break-words text-slate-300">
                {application.subtitle}
              </p>
            )}

            <p className="mt-5 max-w-2xl text-sm leading-relaxed text-slate-300">
              {statusDescriptions[application.status] ??
                'Your application status is recorded above.'}
            </p>
          </div>

          <span
            className={`rounded-full px-4 py-2 text-xs font-semibold ${
              statusStyles[application.status] ??
              'bg-slate-100 text-slate-700'
            }`}
          >
            {readable(application.status)}
          </span>
        </div>

        <div className="mt-7 grid gap-5 border-t border-white/15 pt-6 sm:grid-cols-2">
          <div>
            <p className="text-xs text-slate-300">
              Application Created
            </p>

            <p className="mt-2 text-sm font-semibold">
              {formatDate(application.created_at)}
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-300">
              Last Updated
            </p>

            <p className="mt-2 text-sm font-semibold">
              {formatDate(application.updated_at)}
            </p>
          </div>
        </div>
      </section>

      {isDraft && (
        <section className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-6">
          <h2 className="font-semibold text-amber-900">
            Application Preparation
          </h2>

          <p className="mt-2 text-sm leading-relaxed text-amber-800">
            Your draft is safely recorded. This page
            currently provides a read-only overview.
            Online editing and submission will become
            available when the application editor is ready.
          </p>
        </section>
      )}

      <div className="mt-8 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-6">
          <Section
            number="01"
            title="Book Information"
            description="The identity and description of your book."
          >
            <div className="grid gap-6 sm:grid-cols-2">
              <Field
                label="Book Title"
                value={application.book_title}
              />

              <Field
                label="Subtitle"
                value={application.subtitle}
              />

              <Field
                label="Genre"
                value={application.genre}
              />

              <Field
                label="Book Language"
                value={application.book_language}
              />
            </div>

            <div className="mt-6">
              <Field
                label="Book Description"
                value={application.book_description}
              />
            </div>
          </Section>

          <Section
            number="02"
            title="Manuscript & Publication"
            description="Your manuscript's current development and publication history."
          >
            <div className="grid gap-6 sm:grid-cols-2">
              <Field
                label="Manuscript Status"
                value={readable(application.manuscript_status)}
              />

              <Field
                label="Word Count"
                value={
                  application.word_count == null
                    ? null
                    : application.word_count.toLocaleString('en-GB')
                }
              />

              <Field
                label="Publication Status"
                value={readable(application.publication_status)}
              />
            </div>
          </Section>

          <Section
            number="03"
            title="Publishing Requirements"
            description="Your publication goals, formats and distribution preferences."
          >
            <div className="space-y-6">
              <Field
                label="Publishing Objectives"
                value={application.publishing_objectives}
              />

              <Field
                label="Preferred Publishing Formats"
                value={formatList(application.preferred_formats)}
              />

              <Field
                label="Preferred Distribution Platforms"
                value={formatList(application.preferred_platforms)}
              />
            </div>
          </Section>

          <Section
            number="04"
            title="Marketing & Author Growth"
            description="Your intended readership and promotional objectives."
          >
            <div className="space-y-6">
              <Field
                label="Target Audience"
                value={application.target_audience}
              />

              <Field
                label="Marketing Objectives"
                value={application.marketing_objectives}
              />

              <Field
                label="Additional Information"
                value={application.additional_information}
              />
            </div>
          </Section>

          <Section
            number="05"
            title="Services, Budget & Timeline"
            description="Your requested professional support and publishing investment."
          >
            {servicesResult.error ? (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"
              >
                Requested services are temporarily
                unavailable. Please refresh this page.
              </div>
            ) : services.length === 0 ? (
              <div className="rounded-lg border bg-slate-50 p-5 text-sm text-slate-600">
                No professional services have been
                selected yet.
              </div>
            ) : (
              <div className="space-y-3">
                {services.map((service) => (
                  <article
                    key={service.id}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <h3 className="font-semibold text-[#10243c]">
                        {readable(service.service_code)}
                      </h3>

                      <span className="rounded-full border bg-white px-3 py-1 text-xs font-medium text-slate-600">
                        {readable(service.priority)} priority
                      </span>
                    </div>

                    {service.author_notes && (
                      <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-600">
                        {service.author_notes}
                      </p>
                    )}
                  </article>
                ))}
              </div>
            )}

            <div className="mt-6 grid gap-6 border-t pt-6 sm:grid-cols-2">
              <Field
                label="Indicative Budget (USD)"
                value={
                  application.budget_range
                    ? budgetLabels[application.budget_range] ??
                      readable(application.budget_range)
                    : null
                }
              />

              <Field
                label="Target Publication Date"
                value={
                  application.target_publication_date
                    ? formatDate(application.target_publication_date)
                    : null
                }
              />
            </div>
          </Section>

          <Section
            number="06"
            title="Application Review"
            description="Your application preparation checklist and recorded milestones."
          >
            {isDraft && (
              <div className="mb-7 space-y-3">
                {requirements.map((requirement) => (
                  <div
                    key={requirement.label}
                    className="flex items-center justify-between gap-4 rounded-lg border p-3"
                  >
                    <span className="text-sm text-slate-700">
                      {requirement.label}
                    </span>

                    <span
                      className={`text-xs font-semibold ${
                        requirement.complete
                          ? 'text-emerald-700'
                          : 'text-slate-500'
                      }`}
                    >
                      {requirement.complete
                        ? 'Complete'
                        : 'Pending'}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="grid gap-6 sm:grid-cols-2">
              <Field
                label="Submitted"
                value={formatDate(application.submitted_at)}
              />

              <Field
                label="Assessment Completed"
                value={formatDate(application.assessment_completed_at)}
              />

              <Field
                label="Assessment Accepted"
                value={formatDate(application.accepted_at)}
              />

              <Field
                label="Project Created"
                value={formatDate(application.converted_at)}
              />
            </div>

            {application.status === 'converted_to_project' &&
              application.project_id && (
                <Link
                  href={`/dashboard/projects/${application.project_id}`}
                  className="mt-6 inline-flex rounded-lg bg-[#10243c] px-5 py-3 text-sm font-semibold text-white"
                >
                  Open Publishing Project
                </Link>
              )}

            {(application.status === 'clarification_required' ||
              application.status === 'assessment_completed') && (
              <div className="mt-6 rounded-lg border bg-slate-50 p-5">
                <p className="text-sm leading-relaxed text-slate-600">
                  Online clarification and assessment
                  response tools are not yet available.
                  Please contact our support team for assistance.
                </p>

                <Link
                  href="/dashboard/support"
                  className="mt-3 inline-block text-sm font-semibold text-[#10243c] underline"
                >
                  Contact Support
                </Link>
              </div>
            )}
          </Section>
        </div>

        <aside className="space-y-6">
          {isDraft && (
            <section className="panel">
              <p className="eyebrow">
                APPLICATION PROGRESS
              </p>

              <h2 className="mt-3 font-serif text-2xl text-[#10243c]">
                Your Preparation
              </h2>

              {progressAvailable ? (
                <>
                  <p className="mt-5 font-serif text-4xl text-[#10243c]">
                    {progress}%
                  </p>

                  <div
                    role="progressbar"
                    aria-label="Application preparation progress"
                    aria-valuenow={progress}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="mt-4 h-2 overflow-hidden rounded-full bg-slate-200"
                  >
                    <div
                      className="h-full rounded-full bg-[#a67c36]"
                      style={{ width: `${progress}%` }}
                    />
                  </div>

                  <p className="mt-3 text-xs leading-relaxed text-slate-600">
                    {completedRequirements} of{' '}
                    {requirements.length} application
                    requirements recorded.
                  </p>
                </>
              ) : (
                <p className="mt-4 text-sm text-slate-600">
                  Progress is temporarily unavailable.
                </p>
              )}

              <p className="mt-4 text-xs leading-relaxed text-slate-500">
                Preparation progress does not constitute
                submission or management approval.
              </p>
            </section>
          )}

          <section className="panel">
            <p className="eyebrow">
              PROFESSIONAL PROFILE
            </p>

            <h2 className="mt-3 font-serif text-2xl text-[#10243c]">
              Author Readiness
            </h2>

            {profileResult.error ? (
              <p className="mt-4 text-sm text-slate-600">
                Profile status is temporarily unavailable.
              </p>
            ) : (
              <>
                <span
                  className={`mt-4 inline-flex rounded-full px-3 py-2 text-xs font-semibold ${
                    profileComplete
                      ? 'bg-emerald-50 text-emerald-800'
                      : 'bg-amber-50 text-amber-800'
                  }`}
                >
                  {profileComplete
                    ? 'Profile Complete'
                    : 'Profile Incomplete'}
                </span>

                <p className="mt-4 text-sm leading-relaxed text-slate-600">
                  Your professional author profile must
                  be complete before submitting a new
                  publishing application.
                </p>
              </>
            )}

            <Link
              href="/dashboard/profile"
              className="mt-5 inline-flex rounded-lg border px-4 py-3 text-sm font-semibold text-[#10243c] hover:bg-slate-50"
            >
              Manage Professional Profile
            </Link>
          </section>

          <section className="rounded-2xl bg-[#10243c] p-6 text-white">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#d4b477]">
              AUTHOR SUPPORT
            </p>

            <h2 className="mt-4 font-serif text-2xl">
              We Are Here to Help
            </h2>

            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              Contact our publishing team if you need
              guidance with your application or
              professional publishing requirements.
            </p>

            <Link
              href="/dashboard/support"
              className="mt-5 inline-flex rounded-lg bg-[#d4b477] px-4 py-3 text-sm font-semibold text-[#10243c]"
            >
              Open Support Centre
            </Link>
          </section>

          <section className="rounded-xl border bg-slate-50 p-5">
            <h2 className="text-sm font-semibold text-[#10243c]">
              Your Information Is Confidential
            </h2>

            <p className="mt-3 text-xs leading-relaxed text-slate-600">
              Your publishing application is available
              to your authenticated author account and
              authorized Legavora personnel.
            </p>
          </section>
        </aside>
      </div>

      <footer className="mt-10 border-t pt-6">
        <p className="text-xs leading-relaxed text-slate-500">
          Legavora Global Services Ltd.
          Professional publishing, marketing and
          author growth.
        </p>
      </footer>
    </main>
  );
}
