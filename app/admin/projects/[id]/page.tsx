import Link from 'next/link';
import { revalidatePath } from 'next/cache';
import { notFound, redirect } from 'next/navigation';
import { currentUser } from '@/lib/supabase';
import AdminRevisionUpload from '@/components/AdminRevisionUpload';
import AdminProofUpload from '@/components/AdminProofUpload';
import ProjectMessages from '@/components/ProjectMessages';
import ProjectStaffAssignments from '@/components/ProjectStaffAssignments';
import ManagementDeliverableReview from '@/components/ManagementDeliverableReview';
import DistributionManagement from '@/components/DistributionManagement';
import AdminInvoiceCreate from '@/components/AdminInvoiceCreate';
import AdminPaymentConfirmation from '@/components/AdminPaymentConfirmation';
import AdminContractUpload from '@/components/AdminContractUpload';
import AdminContractIssue from '@/components/AdminContractIssue';

export const dynamic = 'force-dynamic';

type Props = {
  params: Promise<{ id: string }>;
};

type ReviewRecord = {
  id: string;
  file_id: string;
  reviewer_id: string;
  decision: string;
  review_notes: string;
  visibility: string;
  created_at: string;
};

function format(value: string) {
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

const PRODUCTION_STAGES = [
  { key: 'interior_formatting', label: 'Interior Formatting and Layout' },
  { key: 'cover_design', label: 'Cover Design' },
  { key: 'proofreading', label: 'Proofreading' },
  { key: 'quality_control', label: 'Quality Control' },
  { key: 'author_proof_approval', label: 'Author Proof Approval' },
  { key: 'final_production_approval', label: 'Final Production Approval' },
  { key: 'distribution_preparation', label: 'Distribution Preparation' },
] as const;

const PRODUCTION_STATUSES = [
  'not_started',
  'in_progress',
  'awaiting_review',
  'revision_required',
  'completed',
  'on_hold',
] as const;

async function saveProductionTask(formData: FormData) {
  'use server';

  const projectId = String(formData.get('project_id') || '');
  const taskType = String(formData.get('task_type') || '');
  const status = String(formData.get('status') || '');
  const dueDate = String(formData.get('due_date') || '').trim();
  const notes = String(formData.get('notes') || '').trim();

  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(projectId) ||
    !PRODUCTION_STAGES.some((stage) => stage.key === taskType) ||
    !PRODUCTION_STATUSES.some((allowed) => allowed === status) ||
    (dueDate !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) ||
    notes.length > 5000
  ) {
    throw new Error('Invalid production task details');
  }

  const { db, user } = await currentUser();

  if (!user) {
    redirect('/login');
  }

  const { data: profile, error: profileError } = await db
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  if (
    profileError ||
    !profile ||
    !['admin', 'manager'].includes(profile.role)
  ) {
    throw new Error('Administrator access required');
  }

  const { data: project, error: projectError } = await db
    .from('projects')
    .select('id')
    .eq('id', projectId)
    .single();

  if (projectError || !project) {
    throw new Error('Publishing project not found');
  }

  const { error } = await db
    .from('production_tasks')
    .upsert(
      {
        project_id: projectId,
        task_type: taskType,
        status,
        due_date: dueDate || null,
        notes: notes || null,
        updated_at: new Date().toISOString(),
      },
      {
        onConflict: 'project_id,task_type',
      }
    );

  if (error) {
    throw new Error(
      `Unable to save production task: ${error.message}`
    );
  }

  revalidatePath(`/admin/projects/${projectId}`);
}

export default async function AdminProjectDetails({
  params,
}: Props) {
  const { id } = await params;
  const { db, user } = await currentUser();

  if (!user) {
    redirect('/login');
  }

  const { data: profile, error: profileError } = await db
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  if (profileError || !profile) {
    throw new Error(
      'Unable to verify administrator access'
    );
  }

  if (!['admin', 'manager'].includes(profile.role)) {
    redirect('/dashboard');
  }

  const { data: project, error: projectError } = await db
    .from('projects')
    .select(
      'id,title,status,stage,author_id,created_at'
    )
    .eq('id', id)
    .single();

  if (projectError || !project) {
    notFound();
  }

  const { data: serviceScope, error: serviceScopeError } = await db
    .from('project_service_scope')
    .select('id,service_code,source_type,source_review_id,status,started_at,completed_at')
    .eq('project_id', id)
    .order('service_code', { ascending: true });

  const scopedServices = serviceScope ?? [];
  const completedServices = scopedServices.filter(
    (service) => service.status === 'completed'
  ).length;
  const serviceProgress = scopedServices.length
    ? Math.round((completedServices / scopedServices.length) * 100)
    : 0;

  const { data: author } = await db
    .from('profiles')
    .select('full_name,author_number')
    .eq('id', project.author_id)
    .single();

  const { data: files, error: filesError } = await db
    .from('project_files')
    .select('*')
    .eq('project_id', id)
    .order('created_at', {
      ascending: false,
    });

  const { data: invoices, error: invoicesError } = await db
    .from('invoices')
    .select(
      'id,description,amount_cents,currency,status,invoice_number,due_date,paid_at'
    )
    .eq('project_id', id)
    .order('created_at', {
      ascending: false,
    });

  const { data: reviews, error: reviewsError } = await db
    .from('manuscript_reviews')
    .select(
      'id,file_id,reviewer_id,decision,review_notes,visibility,created_at'
    )
    .eq('project_id', id)
    .order('created_at', {
      ascending: false,
    });

  const { data: proofApprovals, error: approvalsError } = await db
    .from('approvals')
    .select('id,label,status,file_id,author_feedback,created_at,responded_at,approved_at')
    .eq('project_id', id)
    .order('created_at', { ascending: false });

  if (filesError || invoicesError || reviewsError || approvalsError) {
    throw new Error(
      'Unable to load project records'
    );
  }

  const {
    data: productionTasks,
    error: productionError,
  } = await db
    .from('production_tasks')
    .select(
      'id,task_type,status,assigned_to,due_date,notes,updated_at'
    )
    .eq('project_id', id);

  if (productionError) {
    throw new Error(
      `Unable to load production tasks: ${productionError.message}`
    );
  }

  const { data: deliverables, error: deliverablesError } = await db
    .from('staff_deliverables')
    .select('id,assignment_id,submitted_by,file_name,storage_path,size_bytes,submission_notes,status,management_feedback,created_at,reviewed_at')
    .eq('project_id', id)
    .order('created_at', { ascending: false });

  if (deliverablesError) {
    throw new Error('Unable to load staff deliverables');
  }

  const submissions = deliverables || [];
  const specialistIds = Array.from(new Set(submissions.map((item) => item.submitted_by)));
  const assignmentIds = Array.from(new Set(submissions.map((item) => item.assignment_id)));
  const specialistNames = new Map<string, string>();
  const assignmentRoles = new Map<string, string>();

  if (specialistIds.length) {
    const { data: specialists, error } = await db
      .from('profiles')
      .select('id,full_name')
      .in('id', specialistIds);
    if (error) throw new Error('Unable to load deliverable specialists');
    for (const specialist of specialists || []) {
      specialistNames.set(specialist.id, specialist.full_name || 'Legavora Specialist');
    }
  }

  if (assignmentIds.length) {
    const { data: assignments, error } = await db
      .from('project_assignments')
      .select('id,assignment_role')
      .eq('project_id', id)
      .in('id', assignmentIds);
    if (error) throw new Error('Unable to load deliverable assignments');
    for (const assignment of assignments || []) {
      assignmentRoles.set(assignment.id, assignment.assignment_role);
    }
  }

  const managementDeliverables = submissions.map((item) => ({
    id: item.id,
    file_name: item.file_name,
    storage_path: item.storage_path,
    size_bytes: Number(item.size_bytes),
    submission_notes: item.submission_notes,
    status: item.status,
    management_feedback: item.management_feedback,
    created_at: item.created_at,
    reviewed_at: item.reviewed_at,
    specialist_name: specialistNames.get(item.submitted_by) || 'Legavora Specialist',
    assignment_role: assignmentRoles.get(item.assignment_id) || 'specialist',
  }));

  const { data: distributionRecords, error: distributionError } = await db
    .from('distribution_records')
    .select('id,platform,book_format,status,isbn,external_identifier,retailer_url,submitted_at,published_at,updated_at')
    .eq('project_id', id)
    .order('updated_at', { ascending: false });

  if (distributionError) {
    throw new Error('Unable to load distribution records');
  }

  const { data: contracts, error: contractsError } = await db
    .from('contracts')
    .select('id,title,contract_type')
    .eq('project_id', id);

  const contractIds = (contracts || []).map((contract) => contract.id);
  type ContractVersion = {
    id: string;
    contract_id: string;
    version_number: number;
    file_name: string;
    storage_path: string;
    status: string;
    issued_at: string | null;
  };
  let contractVersions: ContractVersion[] = [];
  let contractLoadError = Boolean(contractsError);

  if (!contractLoadError && contractIds.length) {
    const { data, error } = await db
      .from('contract_versions')
      .select('id,contract_id,version_number,file_name,storage_path,status,issued_at')
      .in('contract_id', contractIds)
      .order('version_number', { ascending: false });
    contractLoadError = Boolean(error);
    contractVersions = data || [];
  }

  async function downloadContract(formData: FormData) {
    'use server';
    const versionId = String(formData.get('version_id') || '');
    const { db, user } = await currentUser();
    if (!user) redirect('/login');
    const { data: profile } = await db.from('profiles')
      .select('role').eq('id', user.id).single();
    if (!profile || !['admin', 'manager'].includes(profile.role)) {
      throw new Error('Management authorization required');
    }
    const { data: version, error } = await db.from('contract_versions')
      .select('contract_id,storage_path').eq('id', versionId).single();
    if (error || !version) throw new Error('Contract version not found');
    const { data: contract } = await db.from('contracts').select('id')
      .eq('id', version.contract_id).eq('project_id', id).single();
    if (!contract) throw new Error('Contract not found in this project');
    const { data: signed, error: signingError } = await db.storage
      .from('contracts').createSignedUrl(version.storage_path, 60, { download: true });
    if (signingError || !signed?.signedUrl) throw new Error('Unable to download contract');
    redirect(signed.signedUrl);
  }

  const tasksByType = new Map(
    (productionTasks || []).map((task) => [
      task.task_type,
      task,
    ])
  );

  const reviewHistory: ReviewRecord[] = reviews || [];

  const fileNames = new Map(
    (files || []).map((file) => [
      file.id,
      file.file_name || 'Project file',
    ])
  );

  return (
    <main className="container py-12 space-y-8">
      <Link
        href="/admin"
        className="text-sm underline"
      >
        Back to Administrator Dashboard
      </Link>

      <header className="space-y-3">
        <p className="uppercase tracking-widest text-sm">
          Legavora Publishing Operations
        </p>

        <h1>{project.title}</h1>

        <p>Administrator Project Management</p>
      </header>

      {/* PROJECT OVERVIEW */}
      <section className="panel space-y-4">
        <h2>Project Overview</h2>

        <p>
          <strong>Author:</strong>{' '}
          {author?.full_name || 'Registered Author'}
        </p>

        <p>
          <strong>Author Number:</strong>{' '}
          {author?.author_number
            ? `#${author.author_number}`
            : 'Not assigned'}
        </p>

        <p>
          <strong>Status:</strong>{' '}
          {format(project.status)}
        </p>

        <p>
          <strong>Publishing Stage:</strong>{' '}
          {format(project.stage)}
        </p>

        <p>
          <strong>Created:</strong>{' '}
          {formatDate(project.created_at)}
        </p>
      </section>

      {/* PROJECT SERVICE SCOPE */}
      <section className="panel space-y-5">
        <h2>Project Service Scope</h2>
        <p className="text-sm text-slate-600">
          Track registered services and their delivery status. Each service
          counts equally toward the service completion percentage.
        </p>
        {serviceScopeError ? (
          <p role="alert" className="text-sm text-red-700">
            Unable to load project services. Completion is unavailable.
          </p>
        ) : scopedServices.length === 0 ? (
          <p className="text-sm text-slate-600">
            No service scope has been registered for this project.
            Service completion is not yet available.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-lg border p-4">
                <p className="text-sm">Registered Services</p>
                <p className="text-2xl font-semibold">{scopedServices.length}</p>
              </div>
              <div className="rounded-lg border p-4">
                <p className="text-sm">Completed Services</p>
                <p className="text-2xl font-semibold">{completedServices}</p>
              </div>
              <div className="rounded-lg border p-4">
                <p className="text-sm">Outstanding Services</p>
                <p className="text-2xl font-semibold">{scopedServices.length - completedServices}</p>
              </div>
            </div>
            <div className="space-y-2">
              <p className="font-semibold">Service completion: {serviceProgress}%</p>
              <progress className="w-full" max={100} value={serviceProgress}
                aria-label="Registered service completion" />
              <p className="text-xs text-slate-500">
                This measures completed service records, not effort, task progress or financial completion.
              </p>
            </div>
            <div className="grid gap-3">
              {scopedServices.map((service) => (
                <article key={service.id} className="rounded-lg border p-4 space-y-2">
                  <div className="flex flex-wrap justify-between gap-2">
                    <h3 className="font-semibold">{format(service.service_code)}</h3>
                    <span className="text-sm font-semibold">{format(service.status)}</span>
                  </div>
                  <p className="text-sm text-slate-600">
                    Source: {service.source_type === 'accepted_assessment'
                      ? 'Author-accepted assessment' : 'Management-defined service'}
                  </p>
                  {service.source_review_id && (
                    <p className="text-xs text-slate-500 break-all">
                      Assessment reference: {service.source_review_id}
                    </p>
                  )}
                  <p className="text-sm">Started: {service.started_at ? formatDate(service.started_at) : 'Not started'}</p>
                  <p className="text-sm">Completed: {service.completed_at ? formatDate(service.completed_at) : 'Not completed'}</p>
                </article>
              ))}
            </div>
          </>
        )}
      </section>

      {/* PROJECT STAFF ASSIGNMENTS */}
      <ProjectStaffAssignments projectId={id} />

      {/* STAFF PRODUCTION DELIVERABLES */}
      <ManagementDeliverableReview deliverables={managementDeliverables} />

      {/* PUBLISHING PRODUCTION MANAGEMENT */}
      <section className="panel space-y-6">
        <div className="space-y-2">
          <h2>Publishing Production Management</h2>

          <p className="text-sm text-slate-600">
            Track each production stage separately.
            Only authorized Legavora staff can save
            changes. Authors can view their project's
            progress.
          </p>
        </div>

        <div className="grid gap-5">
          {PRODUCTION_STAGES.map((stage, index) => {
            const task = tasksByType.get(stage.key);
            const currentStatus =
              task?.status || 'not_started';

            return (
              <form
                key={stage.key}
                action={saveProductionTask}
                className="rounded-lg border p-5 space-y-4"
              >
                <input
                  type="hidden"
                  name="project_id"
                  value={id}
                />

                <input
                  type="hidden"
                  name="task_type"
                  value={stage.key}
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold">
                    {index + 1}. {stage.label}
                  </h3>

                  <span className="text-sm font-semibold">
                    {format(currentStatus)}
                  </span>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <label className="block space-y-2 text-sm font-medium">
                    <span>Production Status</span>

                    <select
                      key={`${stage.key}-${currentStatus}`}
                      name="status"
                      defaultValue={currentStatus}
                      className="w-full rounded-md border bg-white p-3 text-slate-900"
                    >
                      {PRODUCTION_STATUSES.map(
                        (status) => (
                          <option
                            key={status}
                            value={status}
                          >
                            {format(status)}
                          </option>
                        )
                      )}
                    </select>
                  </label>

                  <label className="block space-y-2 text-sm font-medium">
                    <span>Due Date</span>

                    <input
                      key={`${stage.key}-${task?.due_date || ''}`}
                      type="date"
                      name="due_date"
                      defaultValue={task?.due_date || ''}
                      className="w-full rounded-md border bg-white p-3 text-slate-900"
                    />
                  </label>
                </div>

                <label className="block space-y-2 text-sm font-medium">
                  <span>Production Notes</span>

                  <textarea
                    key={`${stage.key}-${task?.updated_at || 'new'}`}
                    name="notes"
                    defaultValue={task?.notes || ''}
                    rows={3}
                    maxLength={5000}
                    placeholder="Record progress, deliverables, or outstanding work."
                    className="w-full rounded-md border bg-white p-3 text-slate-900"
                  />
                </label>

                <p className="text-xs text-slate-600">
                  Assigned staff:{' '}
                  {task?.assigned_to
                    ? 'Assigned'
                    : 'Not assigned'}

                  {task?.updated_at
                    ? ` · Last updated: ${formatDate(task.updated_at)}`
                    : ' · Not yet saved'}
                </p>

                <button
                  type="submit"
                  className="rounded-md bg-slate-900 px-5 py-3 text-sm font-semibold text-white"
                >
                  Save Production Stage
                </button>
              </form>
            );
          })}
        </div>
      </section>

      {/* PROJECT FILES */}
      <section className="panel space-y-4">
        <h2>Project Files</h2>

        <p className="text-sm text-slate-600">
          Review and download files submitted for this
          publishing project. Access is restricted to
          authorized Legavora staff.
        </p>

        {files?.length ? (
          <div className="space-y-4">
            {files.map((file) => {
              const fileName =
                file.file_name ||
                file.filename ||
                'Project file';

              const downloadUrl =
                `/api/files/download?id=${encodeURIComponent(
                  file.id
                )}`;

              const fileReviews = reviewHistory.filter(
                (review) => review.file_id === file.id
              );

              const latestReview = fileReviews.find((review) => review.visibility === 'author_visible');
              const internalReviews = fileReviews.filter((review) => review.visibility === 'internal');

              return (
                <div
                  key={file.id}
                  className="border-b py-4 space-y-3"
                >
                  <p className="font-semibold">
                    {fileName}
                  </p>

                  <p className="text-sm text-slate-600">
                    Uploaded:{' '}
                    {formatDate(file.created_at)}
                  </p>

                  {file.version_number != null && (
                    <p className="text-sm">
                      <strong>Version:</strong>{' '}
                      {file.version_number}
                    </p>
                  )}

                  {file.file_category && (
                    <p className="text-sm">
                      <strong>Category:</strong>{' '}
                      {format(file.file_category)}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-4">
                    <a
                      href={downloadUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm font-semibold underline"
                    >
                      View File
                    </a>

                    <a
                      href={downloadUrl}
                      className="text-sm font-semibold underline"
                    >
                      Download File
                    </a>
                  </div>

                  <div className="rounded-lg border p-4 space-y-2">
                    <h3 className="font-semibold">
                      Editorial Review
                    </h3>

                    {latestReview ? (
                      <>
                        <p className="text-sm">
                          <strong>
                            Latest Author-Visible Decision:
                          </strong>{' '}
                          {format(latestReview.decision)}
                        </p>

                        <p className="text-sm">
                          <strong>Reviewed:</strong>{' '}
                          {formatDate(
                            latestReview.created_at
                          )}
                        </p>

                        <p className="text-sm whitespace-pre-wrap">
                          {latestReview.review_notes}
                        </p>
                      </>
                    ) : (
                      <p className="text-sm text-slate-600">
                        No author-visible editorial decision has been recorded.
                      </p>
                    )}

                    {internalReviews.length > 0 && (
                      <div className="rounded-md border bg-slate-50 p-4 space-y-3">
                        <h4 className="font-semibold">Internal Specialist Recommendations</h4>
                        {internalReviews.map((review) => (
                          <article key={review.id} className="border-b pb-3 space-y-2">
                            <p className="text-sm font-semibold">{format(review.decision)} · {formatDate(review.created_at)}</p>
                            <p className="text-sm whitespace-pre-wrap break-words">{review.review_notes}</p>
                          </article>
                        ))}
                        <p className="text-xs text-slate-600">Internal notes are not author feedback. Use the manuscript review workspace to prepare a separate official decision.</p>
                      </div>
                    )}

                    {file.file_category === 'manuscript' && (
                    <Link
                      href={`/admin/projects/${encodeURIComponent(
                        id
                      )}/reviews/${encodeURIComponent(
                        file.id
                      )}`}
                      className="inline-block text-sm font-semibold underline"
                    >
                      Open Official Editorial Review
                    </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p>
            No project files have been uploaded yet.
          </p>
        )}
      </section>

      {/* ADMINISTRATOR FILE REVISION UPLOAD */}
      <section className="panel space-y-4">
        <h2>File Revisions</h2>
        <p className="text-sm text-slate-600">
          Upload a corrected version of an existing project file.
          Earlier versions remain available in the project history.
        </p>

        {files?.length ? (
          <AdminRevisionUpload
            projectId={id}
            existingFiles={files.map((file) => ({
              id: file.id,
              file_name: file.file_name || 'Project file',
              version_number: file.version_number ?? 1,
            }))}
          />
        ) : (
          <p className="text-sm text-slate-600">
            Upload an initial project file before adding a revision.
          </p>
        )}
      </section>

      {/* EDITORIAL REVIEW HISTORY */}
      <section className="panel space-y-4">
        <h2>Editorial Review History</h2>

        <p className="text-sm text-slate-600">
          Internal recommendations and author-visible editorial decisions are recorded separately below.
        </p>

        {reviewHistory.length ? (
          <div className="space-y-4">
            {reviewHistory.map((review) => (
              <div
                key={review.id}
                className="border-b py-4 space-y-2"
              >
                <p className="font-semibold">
                  {fileNames.get(review.file_id) ||
                    'Project file'}
                </p>

                <p className="text-sm">
                  <strong>Visibility:</strong> {format(review.visibility)}
                </p>
                <p className="text-sm">
                  <strong>Decision:</strong>{' '}
                  {format(review.decision)}
                </p>

                <p className="text-sm">
                  <strong>Date:</strong>{' '}
                  {formatDate(review.created_at)}
                </p>

                <p className="text-sm whitespace-pre-wrap">
                  {review.review_notes}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <p>
            No editorial reviews have been recorded yet.
          </p>
        )}
      </section>

      {/* ADMINISTRATOR PROOF SUBMISSION */}
      <section className="panel space-y-4">
        <h2>Proof Submission</h2>
        <AdminProofUpload projectId={id} />
      </section>

      {/* AUTHOR PROOF DECISIONS — ADMINISTRATOR ONLY */}
      <section className="panel space-y-4">
        <div className="space-y-2">
          <h2>Author Proof Decisions</h2>
          <p className="text-sm text-slate-600">
            Review author approvals and correction requests. Correction feedback
            is recorded here for Legavora's publishing team. This section does
            not change an author's decision or publish revised files.
          </p>
        </div>

        {proofApprovals?.length ? (
          <div className="space-y-4">
            {proofApprovals.map((approval) => (
              <article
                key={approval.id}
                className="rounded-lg border p-5 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <h3 className="font-semibold">{approval.label}</h3>
                  <span className="text-sm font-semibold">
                    {format(approval.status)}
                  </span>
                </div>

                <p className="text-sm text-slate-600">
                  Requested: {formatDate(approval.created_at)}
                </p>

                {approval.responded_at && (
                  <p className="text-sm text-slate-600">
                    Author responded: {formatDate(approval.responded_at)}
                  </p>
                )}

                {approval.approved_at && (
                  <p className="text-sm text-slate-600">
                    Approved: {formatDate(approval.approved_at)}
                  </p>
                )}

                {approval.file_id && (
                  <p className="text-sm">
                    <strong>Related file:</strong>{' '}
                    {fileNames.get(approval.file_id) || 'Project file'}
                  </p>
                )}

                {approval.author_feedback ? (
                  <div className="rounded-md border bg-slate-50 p-4 space-y-2">
                    <p className="text-sm font-semibold">Author Feedback</p>
                    <p className="text-sm whitespace-pre-wrap break-words">
                      {approval.author_feedback}
                    </p>
                  </div>
                ) : (
                  <p className="text-sm text-slate-600">
                    No written feedback submitted.
                  </p>
                )}

                {['corrections_requested', 'changes_requested'].includes(
                  approval.status
                ) && (
                  <p className="text-sm font-semibold">
                    Action required: Review the author's feedback and prepare a
                    revised proof before requesting approval again.
                  </p>
                )}
              </article>
            ))}
          </div>
        ) : (
          <p>No proof approval requests have been recorded for this project.</p>
        )}
      </section>

      {/* DISTRIBUTION MANAGEMENT */}
      <DistributionManagement projectId={id} records={distributionRecords || []} />

      {/* CONTRACT MANAGEMENT */}
      <section id="contract-management" className="panel space-y-6">
        <div className="space-y-2">
          <h2>Contract Management Centre</h2>
          <p className="text-sm text-slate-600">
            Manage confidential agreements and their document versions.
            New agreements remain drafts until officially issued.
          </p>
        </div>
        {contractLoadError ? (
          <p role="alert" className="text-sm text-red-700">
            Unable to load contract records. Refresh or contact management.
          </p>
        ) : (
          <>
            <AdminContractUpload projectId={id} />
            <h3 className="font-semibold">Agreement History</h3>
            {contracts?.length ? contracts.map((contract) => (
              <article key={contract.id} className="rounded-lg border p-5 space-y-4">
                <h4 className="font-semibold">{contract.title}</h4>
                <p className="text-sm text-slate-600">{format(contract.contract_type)}</p>
                {contractVersions.filter((version) => version.contract_id === contract.id).length ? (
                  contractVersions.filter((version) => version.contract_id === contract.id).map((version) => (
                    <div key={version.id} className="rounded-lg border p-4 space-y-2">
                      <p className="font-semibold">Version {version.version_number} · {format(version.status)}</p>
                      <p className="text-sm break-all">{version.file_name}</p>
                      <p className="text-sm text-slate-600">
                        {version.issued_at ? `Issued: ${formatDate(version.issued_at)}` : 'Not yet issued'}
                      </p>
                      <form action={downloadContract}>
                        <input type="hidden" name="version_id" value={version.id} />
                        <button type="submit" className="rounded-lg border px-4 py-2 text-sm font-semibold">
                          Download Agreement (PDF)
                        </button>
                      </form>
                      {version.status === 'accepted' && (
                        <div className="pt-2 space-y-2">
                          <a
                            href={`/api/contracts/${encodeURIComponent(version.id)}/certificate`}
                            className="inline-flex items-center justify-center rounded-lg border border-[#cba45b] bg-white px-4 py-3 text-sm font-semibold text-[#876329] hover:bg-amber-50"
                          >
                            Download Acceptance Certificate (PDF)
                          </a>
                          <p className="text-xs text-slate-600">
                            Retain this certificate together with the corresponding agreement document.
                          </p>
                        </div>
                      )}
                      {version.status === 'draft' && !version.issued_at && (
                        <AdminContractIssue
                          contractVersionId={version.id}
                          status={version.status}
                        />
                      )}
                    </div>
                  ))
                ) : <p className="text-sm">No document versions registered.</p>}
              </article>
            )) : <p className="text-sm text-slate-600">No agreements registered for this project.</p>}
          </>
        )}
      </section>

      {/* PROJECT CONVERSATION */}
      <ProjectMessages projectId={id} />

      <AdminInvoiceCreate projectId={id} authorId={project.author_id} />

      {/* PROJECT INVOICES */}
      <section className="panel space-y-4">
        <h2>Project Invoices</h2>

        {invoices?.length ? (
          <div className="space-y-3">
            {invoices.map((invoice) => (
              <div
                key={invoice.id}
                className="border-b py-3"
              >
                <p className="font-semibold">
                  {invoice.description ||
                    'Publishing Service'}
                </p>

                <p>
                  {invoice.currency}{' '}
                  {(
                    invoice.amount_cents / 100
                  ).toFixed(2)}
                </p>

                <p className="text-sm">
                  Status: {format(invoice.status)}
                </p>
                <p className="text-sm">Invoice: {invoice.invoice_number}</p>
                {invoice.due_date && (
                  <p className="text-sm">Due: {formatDate(invoice.due_date)}</p>
                )}
                {invoice.paid_at && (
                  <p className="text-sm">Paid: {formatDate(invoice.paid_at)}</p>
                )}
                <div className="mt-3 flex flex-wrap gap-3">
                  <a
                    href={`/api/invoices/download?id=${encodeURIComponent(invoice.id)}&type=invoice`}
                    className="rounded-lg border px-4 py-2 text-sm font-semibold"
                  >
                    Download Invoice (PDF)
                  </a>
                  {invoice.status === 'paid' && invoice.paid_at && (
                    <a
                      href={`/api/invoices/download?id=${encodeURIComponent(invoice.id)}&type=receipt`}
                      className="rounded-lg border px-4 py-2 text-sm font-semibold"
                    >
                      Download Receipt (PDF)
                    </a>
                  )}
                </div>
                {profile.role === 'admin' && invoice.status === 'pending' && (
                  <div className="mt-3">
                    <AdminPaymentConfirmation
                      invoiceId={invoice.id}
                      invoiceNumber={invoice.invoice_number}
                      amountCents={Number(invoice.amount_cents)}
                      status={invoice.status}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p>
            No invoices are associated with this project.
          </p>
        )}
      </section>
    </main>
  );
}
