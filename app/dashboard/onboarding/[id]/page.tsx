import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { z } from 'zod';
import { currentUser } from '@/lib/supabase';
import AuthorOnboardingApplicationEditor, { type ApplicationFields, type RequestedService } from '@/components/AuthorOnboardingApplicationEditor';

import AuthorOnboardingClarification from '@/components/AuthorOnboardingClarification';
import AuthorOnboardingAssessment, { type AuthorAssessment } from '@/components/AuthorOnboardingAssessment';

export const dynamic = 'force-dynamic';

const labels: Record<string, string> = {
  draft: 'Draft', submitted: 'Submitted', under_review: 'Under review',
  clarification_required: 'Clarification required', assessment_completed: 'Assessment completed',
  author_accepted: 'Assessment accepted', converted_to_project: 'Converted to project',
  withdrawn: 'Withdrawn', declined: 'Declined', ebook: 'eBook', amazon_kdp: 'Amazon KDP',
  ingramspark: 'IngramSpark', unsure: 'Professional guidance required',
  under_500: 'Under $500', '500_to_1000': '$500–$1,000', '1000_to_2500': '$1,000–$2,500',
  '2500_to_5000': '$2,500–$5,000', '5000_to_10000': '$5,000–$10,000', over_10000: 'Over $10,000',
};
function label(value: string) { return labels[value] ?? value.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()); }
function display(value: unknown): string {
  if (Array.isArray(value)) return value.map(v => label(String(v))).join(', ') || 'Not specified';
  if (value === null || value === undefined || value === '') return 'Not specified';
  return String(value);
}
function date(value: string | null) { return value ? new Date(value).toLocaleString('en-GB', { timeZone: 'UTC' }) + ' UTC' : 'Not yet'; }

export default async function AuthorApplicationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ mode?: string | string[] }> }) {
  const { db, user } = await currentUser();
  if (!user) redirect('/login');
  const { data: account, error: accountError } = await db.from('profiles').select('id,role').eq('id', user.id).single();
  if (accountError || !account) throw new Error('Unable to verify your account.');
  if (account.role !== 'author') redirect('/dashboard');
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success || id === '00000000-0000-0000-0000-000000000000') notFound();
  const { data: app, error: appError } = await db.from('author_onboarding_applications')
    .select('id,author_id,application_number,status,project_id,book_title,subtitle,genre,book_language,book_description,target_audience,manuscript_status,word_count,publication_status,publishing_objectives,marketing_objectives,preferred_formats,preferred_platforms,budget_range,target_publication_date,additional_information,created_at,updated_at,submitted_at,assessment_completed_at,accepted_at,converted_at')
    .eq('id', id).eq('author_id', user.id).maybeSingle();
  if (appError) throw new Error('Unable to retrieve your publishing application.');
  if (!app) notFound();
  const { mode } = await searchParams;
  const correcting = app.status === 'clarification_required' && mode === 'correct';
  const [serviceResult, profileResult, clarificationResult, assessmentResult] = await Promise.all([
    db.from('author_onboarding_services').select('service_code,priority,author_notes').eq('application_id', app.id).order('service_code'),
    db.from('author_extended_profiles').select('completed_at,country_code,preferred_language,publishing_experience,published_books_count,publishing_goals').eq('author_id', user.id).maybeSingle(),
    db.from('author_onboarding_reviews').select('id,clarification_questions,released_at,updated_at,author_decision,status').eq('application_id', app.id).eq('review_type','clarification').eq('status','released').is('author_decision',null).maybeSingle(),
    db.from('author_onboarding_reviews').select('id,application_id,review_type,status,version_number,assessment_summary,recommended_services,recommended_roadmap,estimated_duration_weeks,estimated_budget_min_cents,estimated_budget_max_cents,currency,released_at,updated_at,author_decision,author_response,author_responded_at').eq('application_id', app.id).eq('review_type','assessment').in('status',['released','superseded']).not('released_at','is',null).order('version_number',{ascending:false}),
  ]);
  const assessments: AuthorAssessment[] = assessmentResult.error ? [] : (assessmentResult.data ?? []);
  const profile = profileResult.data;
  const profileAvailable = !profileResult.error;
  const profileComplete = profileAvailable && !!profile?.completed_at && !!profile.country_code?.trim() && !!profile.preferred_language?.trim() && !!profile.publishing_experience?.trim() && Number.isInteger(profile.published_books_count) && profile.published_books_count >= 0 && !!profile.publishing_goals?.trim();
  const servicesAvailable = !serviceResult.error && Array.isArray(serviceResult.data);
  const services: RequestedService[] = servicesAvailable ? (serviceResult.data ?? []) : [];
  const fields: ApplicationFields = {
    book_title: app.book_title, subtitle: app.subtitle, genre: app.genre, book_language: app.book_language,
    book_description: app.book_description, target_audience: app.target_audience, manuscript_status: app.manuscript_status,
    word_count: app.word_count, publication_status: app.publication_status, publishing_objectives: app.publishing_objectives,
    marketing_objectives: app.marketing_objectives, preferred_formats: app.preferred_formats ?? [], preferred_platforms: app.preferred_platforms ?? [],
    budget_range: app.budget_range, target_publication_date: app.target_publication_date, additional_information: app.additional_information,
  };
  const applicationComplete = servicesAvailable && services.length > 0 &&
    [fields.book_title, fields.genre, fields.book_language, fields.book_description,
      fields.target_audience, fields.manuscript_status, fields.publication_status,
      fields.publishing_objectives, fields.budget_range].every(value => !!value?.trim()) &&
    fields.preferred_formats.length > 0 && fields.preferred_platforms.length > 0;
  const workspaceUrl = `/dashboard/onboarding/${app.id}`;
  const sections: { title: string; keys: (keyof ApplicationFields)[] }[] = [
    { title: 'Book information', keys: ['book_title','subtitle','genre','book_language','book_description'] },
    { title: 'Manuscript & publication', keys: ['manuscript_status','word_count','publication_status'] },
    { title: 'Publishing requirements', keys: ['publishing_objectives','preferred_formats','preferred_platforms'] },
    { title: 'Marketing & author growth', keys: ['target_audience','marketing_objectives','additional_information'] },
    { title: 'Budget & timeline', keys: ['budget_range','target_publication_date'] },
  ];
  return <main className="min-h-screen bg-slate-50 text-slate-900"><div className="mx-auto max-w-6xl px-4 py-8 sm:px-8">
    <Link href="/dashboard/onboarding" className="text-sm font-semibold text-[#10243c] underline">Back to publishing applications</Link>
    <header className="mt-6 rounded-2xl bg-[#10243c] p-6 text-white sm:p-9">
      <p className="text-xs font-semibold tracking-widest text-[#d4b477]">LEGAVORA · PUBLISHING WORKSPACE</p>
      <h1 className="mt-3 break-words font-serif text-3xl sm:text-4xl">{app.book_title}</h1>
      <p className="mt-3 text-sm">{app.application_number}</p><p className="mt-3 inline-block rounded-full bg-white/10 px-4 py-2 text-sm">{label(app.status)}</p>
    </header>
    <div className="mt-6 rounded-xl border bg-white p-5"><h2 className="font-semibold text-[#10243c]">Professional author profile</h2>
      <p className="mt-2 text-sm">{!profileAvailable ? 'Profile readiness could not be verified. Reload before submission.' : profileComplete ? 'Your professional profile is complete.' : 'Complete your professional profile before submitting your application.'}</p>
      {app.status !== 'draft' && <Link href="/dashboard/profile" className="mt-3 inline-block text-sm underline">Manage professional profile</Link>}
    </div>
    {app.status === 'clarification_required' && <section className="mt-6 rounded-xl border bg-white p-5">
      <h2 className="font-semibold text-[#10243c]">Clarification workspace</h2>
      {correcting ? <><p className="mt-2 text-sm">Save all corrections before returning to the response workspace. Returning without saving discards local edits.</p><a href={workspaceUrl} className="mt-3 inline-block underline text-sm">Return to clarification response (reload saved information)</a></> : <><p className="mt-2 text-sm">Review the questions below. If corrections are needed, open the editor and save your changes before responding.</p><a href={`${workspaceUrl}?mode=correct`} className="mt-3 inline-block underline text-sm">Edit application information and services</a></>}
    </section>}
    {app.status === 'clarification_required' && !correcting && <AuthorOnboardingClarification key={`${app.id}:${app.updated_at}:${clarificationResult.data?.updated_at ?? ''}`} applicationId={app.id} applicationNumber={app.application_number} applicationStatus={app.status} expectedUpdatedAt={app.updated_at} clarification={clarificationResult.error ? null : clarificationResult.data} profileComplete={profileComplete} applicationComplete={applicationComplete} dataAvailable={!clarificationResult.error && servicesAvailable && profileAvailable} />}
    {correcting && !clarificationResult.error && clarificationResult.data && <section className="mt-6 rounded-xl border bg-amber-50 p-5"><h2 className="font-semibold">Questions from management</h2><p className="mt-3 whitespace-pre-wrap break-words text-sm">{clarificationResult.data.clarification_questions}</p></section>}
    {!correcting && assessmentResult.error && <p role="alert" className="mt-6 rounded-lg bg-red-50 p-4 text-sm text-red-800">Assessment information could not be retrieved. Reload the application before making a decision.</p>}
    {!correcting && !assessmentResult.error && app.status === 'assessment_completed' && !assessments.some(a => a.status === 'released' && a.author_decision === null) && <p role="alert" className="mt-6 rounded-lg bg-amber-50 p-4 text-sm">No assessment awaiting a decision could be verified. Please reload or contact support.</p>}
    {!correcting && assessments.map(assessment => <AuthorOnboardingAssessment key={`${assessment.id}:${assessment.updated_at}:${app.updated_at}`} applicationId={app.id} applicationNumber={app.application_number} applicationStatus={app.status} expectedUpdatedAt={app.updated_at} assessment={assessment} />)}
    {app.status === 'draft' || correcting ? <AuthorOnboardingApplicationEditor key={`${app.id}:${app.updated_at}`} applicationId={app.id} applicationNumber={app.application_number} applicationStatus={app.status} expectedUpdatedAt={app.updated_at} initialFields={fields} initialServices={services} profileComplete={profileComplete} profileAvailable={profileAvailable} servicesAvailable={servicesAvailable} /> : <div className="mt-6 space-y-5">
      <section className="rounded-xl border bg-white p-5"><h2 className="font-semibold">Application status</h2><p className="mt-2 text-sm">{app.status === 'clarification_required' ? 'Additional information has been requested. Use the clarification workspace above to respond.' : app.status === 'assessment_completed' ? 'Your assessment is complete. Review the assessment above before recording your decision.' : 'This application is currently read-only.'}</p></section>
      {sections.map(section => <section key={section.title} className="rounded-xl border bg-white p-5"><h2 className="font-serif text-xl text-[#10243c]">{section.title}</h2><dl className="mt-4 space-y-4">{section.keys.map(key => <div key={key}><dt className="text-sm font-semibold text-slate-600">{label(key)}</dt><dd className="mt-1 whitespace-pre-wrap break-words text-sm">{['manuscript_status','publication_status','budget_range'].includes(key) && typeof fields[key] === 'string' ? label(String(fields[key])) : display(fields[key])}</dd></div>)}</dl></section>)}
      <section className="rounded-xl border bg-white p-5"><h2 className="font-serif text-xl">Requested services</h2>{!servicesAvailable ? <p role="alert">Service information is temporarily unavailable.</p> : services.length === 0 ? <p className="mt-3 text-sm">No services recorded.</p> : services.map(service => <div key={service.service_code} className="mt-3 rounded-lg border p-3 text-sm"><strong>{label(service.service_code)}</strong><p>Priority: {label(service.priority)}</p>{service.author_notes && <p className="whitespace-pre-wrap break-words">{service.author_notes}</p>}</div>)}</section>
    </div>}
    <section className="mt-6 rounded-xl border bg-white p-5"><h2 className="font-semibold">Application timeline</h2><dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">{[['Created',app.created_at],['Submitted',app.submitted_at],['Assessment completed',app.assessment_completed_at],['Accepted',app.accepted_at],['Converted',app.converted_at]].map(([name,value])=><div key={name}><dt className="font-medium">{name}</dt><dd>{date(value)}</dd></div>)}</dl></section>
    <footer className="mt-8 text-sm text-slate-600">Need assistance? <Link href="/dashboard/support" className="underline">Contact the support centre</Link>.</footer>
  </div></main>;
}
