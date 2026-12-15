import Link from 'next/link';
import { revalidatePath } from 'next/cache';
import { notFound, redirect } from 'next/navigation';
import { currentUser } from '@/lib/supabase';
import ServiceEvidenceManagement from '@/components/ServiceEvidenceManagement';
import AdminRevisionUpload from '@/components/AdminRevisionUpload';
import AdminProofUpload from '@/components/AdminProofUpload';
import ProjectMessages from '@/components/ProjectMessages';
import ManagementDeliverableReview from '@/components/ManagementDeliverableReview';
import DistributionManagement from '@/components/DistributionManagement';
import AdminInvoiceCreate from '@/components/AdminInvoiceCreate';
import AdminPaymentConfirmation from '@/components/AdminPaymentConfirmation';
import AdminContractUpload from '@/components/AdminContractUpload';
import AdminContractIssue from '@/components/AdminContractIssue';

export const dynamic = 'force-dynamic';

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ production?: string; verification?: string; reopening?: string; resolution?: string; completion?: string; assignment?: string; recommend?: string }>;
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

const transitions: Record<string, string[]> = {
  not_started: ['in_progress', 'on_hold'],
  in_progress: ['awaiting_review', 'on_hold'],
  awaiting_review: ['completed', 'revision_required', 'on_hold'],
  revision_required: ['in_progress', 'on_hold'],
  on_hold: ['not_started', 'in_progress', 'awaiting_review', 'revision_required'],
  completed: ['revision_required'],
};

const staffRoles = ['project_manager', 'editor', 'proofreader', 'formatter', 'cover_designer', 'publishing_specialist'];

async function saveAssignment(formData: FormData) {
  'use server';
  const field = (name: string) => String(formData.get(name) || '').trim();
  const projectId = field('project_id');
  const staffId = field('staff_id');
  const assignmentId = field('assignment_id');
  const role = field('assignment_role');
  const status = field('status');
  const version = field('expected_project_updated_at');
  const notes = field('notes');
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuid.test(projectId)) throw new Error('Invalid project identifier');
  const destination = `/admin/projects/${projectId}`;
  if (!uuid.test(staffId) || (assignmentId && !uuid.test(assignmentId)) || !staffRoles.includes(role) || !['active','completed','removed'].includes(status) || !Number.isFinite(Date.parse(version)) || notes.length > 5000 || field('confirm_assignment') !== 'yes') redirect(`${destination}?assignment=invalid#staff-allocation`);
  const { db, user } = await currentUser();
  if (!user) redirect('/login');
  const { data: profile, error: profileError } = await db.from('profiles').select('role').eq('id', user.id).single();
  if (profileError || !profile || !['admin','manager'].includes(profile.role)) throw new Error('Management authorization required');
  const { data, error } = await db.rpc('save_project_staff_assignment', {
    p_project_id: projectId, p_staff_id: staffId, p_assignment_role: role,
    p_expected_project_updated_at: version, p_assignment_id: assignmentId || null,
    p_status: status, p_notes: notes || null,
  });
  const result = readRecord(data);
  const outcome = error ? (['PT409','40001','40P01'].includes(error.code) ? 'conflict' : 'rejected') : result.project_id === projectId && result.staff_id === staffId && result.status === status && result.assignment_role === role ? 'saved' : 'unconfirmed';
  revalidatePath(destination);
  revalidatePath('/admin');
  redirect(`${destination}?assignment=${outcome}#staff-allocation`);
}

async function saveProductionTask(formData: FormData) {
  'use server';
  const projectId = String(formData.get('project_id') || '');
  const taskId = String(formData.get('task_id') || '');
  const version = String(formData.get('expected_updated_at') || '');
  const status = String(formData.get('status') || '');
  const assignedTo = String(formData.get('assigned_to') || '');
  const dueDate = String(formData.get('due_date') || '');
  const notes = String(formData.get('notes') || '').trim();
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuid.test(projectId) || !uuid.test(taskId) ||
      (assignedTo && !uuid.test(assignedTo)) ||
      !Object.keys(transitions).includes(status) ||
      !Number.isFinite(Date.parse(version)) ||
      (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) || notes.length > 5000) {
    throw new Error('Invalid production task details');
  }
  const { db, user } = await currentUser();
  if (!user) redirect('/login');
  const { error } = await db.rpc('update_project_production_task', {
    p_project_id: projectId,
    p_task_id: taskId,
    p_expected_updated_at: version,
    p_status: status,
    p_assigned_to: assignedTo || null,
    p_due_date: dueDate || null,
    p_notes: notes || null,
  });
  revalidatePath(`/admin/projects/${projectId}`);
  revalidatePath('/admin');
  const outcome = !error ? 'saved' : error.code === 'PT409' || error.code === '40001' ? 'conflict' : 'rejected';
  redirect(`/admin/projects/${projectId}?production=${outcome}#production-management`);
}

async function saveEvidence(formData: FormData): Promise<{ ok: boolean; message: string }> {
  'use server';
  const field = (name: string) => String(formData.get(name) ?? '').trim();
  const projectId = field('project_id');
  const scopeId = field('service_scope_id');
  const version = field('expected_project_updated_at');
  const type = field('evidence_type');
  const label = field('requirement_label');
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const optionalIds = ['evidence_id', 'required_file_id', 'approval_id', 'distribution_record_id'];
  if (!uuid.test(projectId) || !uuid.test(scopeId) || !Number.isFinite(Date.parse(version)) ||
      optionalIds.some((name) => field(name) && !uuid.test(field(name))) ||
      !['author_approval', 'distribution_verification'].includes(type) || !label || label.length > 250) {
    return { ok: false, message: 'Invalid evidence details.' };
  }
  const authorApproval = type === 'author_approval';
  if (authorApproval ? !field('required_file_id') :
      (!field('required_platform') || field('required_platform').length > 150 ||
       !['ebook', 'paperback', 'hardcover', 'audiobook'].includes(field('required_book_format')) ||
       !['submitted', 'approved', 'live'].includes(field('required_distribution_status')))) {
    return { ok: false, message: 'Complete the required evidence fields.' };
  }
  const { db, user } = await currentUser();
  if (!user) return { ok: false, message: 'Sign in again before saving.' };
  const { data: profile, error: profileError } = await db.from('profiles').select('role').eq('id', user.id).single();
  if (profileError || !profile || !['admin', 'manager'].includes(profile.role)) {
    return { ok: false, message: 'Management authorization required.' };
  }
  const { error } = await db.rpc('save_project_service_evidence', {
    p_project_id: projectId,
    p_service_scope_id: scopeId,
    p_expected_project_updated_at: version,
    p_evidence_id: field('evidence_id') || null,
    p_evidence_type: type,
    p_requirement_label: label,
    p_required_file_id: authorApproval ? field('required_file_id') : null,
    p_approval_id: authorApproval ? field('approval_id') || null : null,
    p_required_platform: authorApproval ? null : field('required_platform'),
    p_required_book_format: authorApproval ? null : field('required_book_format'),
    p_required_distribution_status: authorApproval ? null : field('required_distribution_status'),
    p_distribution_record_id: authorApproval ? null : field('distribution_record_id') || null,
  });
  if (error) return { ok: false, message: error.code === 'PT409' || error.code === '40001'
    ? 'Project changed or evidence conflicts with current records. Reload before retrying.'
    : 'Evidence update rejected or could not be confirmed. Review the current requirements.' };
  revalidatePath(`/admin/projects/${projectId}`);
  revalidatePath('/admin');
  return { ok: true, message: 'Evidence saved. Reload the latest project records before making further changes.' };
}

async function verifyService(formData: FormData) {
  'use server';
  const projectId = String(formData.get('project_id') || '');
  const scopeId = String(formData.get('service_scope_id') || '');
  const version = String(formData.get('expected_updated_at') || '');
  const notes = String(formData.get('verification_notes') || '').trim();
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuid.test(projectId)) throw new Error('Invalid project identifier');
  const destination = `/admin/projects/${projectId}`;
  if (!uuid.test(scopeId) || !Number.isFinite(Date.parse(version)) || !notes || notes.length > 5000 || formData.get('confirm_verification') !== 'yes') {
    redirect(`${destination}?verification=invalid#service-verification`);
  }
  const { db, user } = await currentUser();
  if (!user) redirect('/login');
  const { data: profile, error: profileError } = await db.from('profiles').select('role').eq('id', user.id).single();
  if (profileError || !profile || !['admin', 'manager'].includes(profile.role)) throw new Error('Management authorization required');
  const { data, error } = await db.rpc('verify_project_service_completion', {
    p_project_id: projectId,
    p_service_scope_id: scopeId,
    p_expected_updated_at: version,
    p_verification_notes: notes,
  });
  const result = readRecord(data);
  const outcome = error ? (error.code === 'PT409' || error.code === '40001' ? 'conflict' : 'rejected') :
    result.id === scopeId && result.project_id === projectId && result.status === 'completed' ? 'saved' : 'unconfirmed';
  revalidatePath(destination);
  revalidatePath('/admin');
  redirect(`${destination}?verification=${outcome}#service-verification`);
}

async function reopenService(formData: FormData) {
  'use server';
  const projectId = String(formData.get('project_id') || '');
  const scopeId = String(formData.get('service_scope_id') || '');
  const version = String(formData.get('expected_updated_at') || '');
  const notes = String(formData.get('reopening_reason') || '').trim();
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuid.test(projectId)) throw new Error('Invalid project identifier');
  const destination = `/admin/projects/${projectId}`;
  if (!uuid.test(scopeId) || !Number.isFinite(Date.parse(version)) || !notes || notes.length > 5000 || formData.get('confirm_reopening') !== 'yes') {
    redirect(`${destination}?reopening=invalid#service-reopening`);
  }
  const { db, user } = await currentUser();
  if (!user) redirect('/login');
  const { data: profile, error: profileError } = await db.from('profiles').select('role').eq('id', user.id).single();
  if (profileError || !profile || !['admin', 'manager'].includes(profile.role)) throw new Error('Management authorization required');
  const { data, error } = await db.rpc('reopen_project_service', {
    p_project_id: projectId,
    p_service_scope_id: scopeId,
    p_expected_project_updated_at: version,
    p_reopening_reason: notes,
  });
  const outcome = error ? (error.code === 'PT409' || error.code === '40001' ? 'conflict' : 'rejected') :
    typeof data === 'string' && uuid.test(data) ? 'saved' : 'unconfirmed';
  revalidatePath(destination);
  revalidatePath('/admin');
  redirect(`${destination}?reopening=${outcome}#service-reopening`);
}

async function resolveDeliverable(formData: FormData) {
  'use server';
  const projectId = String(formData.get('project_id') || '');
  const originalId = String(formData.get('original_id') || '');
  const replacementId = String(formData.get('replacement_id') || '');
  const version = String(formData.get('expected_updated_at') || '');
  const notes = String(formData.get('resolution_notes') || '').trim();
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuid.test(projectId)) throw new Error('Invalid project identifier');
  const destination = `/admin/projects/${projectId}`;
  if (!uuid.test(originalId) || !uuid.test(replacementId) || originalId === replacementId || !Number.isFinite(Date.parse(version)) || !notes || notes.length > 5000 || formData.get('confirm_resolution') !== 'yes') redirect(`${destination}?resolution=invalid#deliverable-resolution`);
  const { db, user } = await currentUser();
  if (!user) redirect('/login');
  const { data: profile, error: profileError } = await db.from('profiles').select('role').eq('id', user.id).single();
  if (profileError || !profile || !['admin', 'manager'].includes(profile.role)) throw new Error('Management authorization required');
  const { data: records, error: recordsError } = await db.from('staff_deliverables').select('id').eq('project_id', projectId).in('id', [originalId, replacementId]);
  if (recordsError || records?.length !== 2) redirect(`${destination}?resolution=rejected#deliverable-resolution`);
  const { data, error } = await db.rpc('resolve_staff_deliverable', {
    p_original_deliverable_id: originalId,
    p_replacement_deliverable_id: replacementId,
    p_expected_project_updated_at: version,
    p_resolution_notes: notes,
  });
  const outcome = error ? (error.code === 'PT409' || error.code === '40001' ? 'conflict' : 'rejected') : typeof data === 'string' && uuid.test(data) ? 'saved' : 'unconfirmed';
  revalidatePath(destination);
  revalidatePath('/admin');
  redirect(`${destination}?resolution=${outcome}#deliverable-resolution`);
}

function readRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
}

function readArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function countLabel(value: unknown): string {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
    ? String(value) : 'Unavailable';
}

function blockerLabel(value: unknown): string {
  if (typeof value === 'string') return value;
  const item = readRecord(value);
  if (typeof item.message === 'string') return item.message;
  if (typeof item.reason === 'string') return item.reason;
  if (typeof item.code === 'string') return format(item.code);
  return 'An additional completion requirement needs review.';
}

async function completeProject(formData: FormData) {
  'use server';
  const projectId = String(formData.get('project_id') || '');
  const version = String(formData.get('expected_updated_at') || '');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(projectId)) throw new Error('Invalid project identifier');
  const destination = `/admin/projects/${projectId}`;
  if (!Number.isFinite(Date.parse(version)) || formData.get('confirm_completion') !== 'yes') {
    redirect(`${destination}?completion=invalid#final-project-completion`);
  }
  const { db, user } = await currentUser();
  if (!user) redirect('/login');
  const { data: profile, error: profileError } = await db.from('profiles').select('role').eq('id', user.id).single();
  if (profileError || !profile || !['admin', 'manager'].includes(profile.role)) throw new Error('Management authorization required');
  const { data: fresh, error: assessmentError } = await db.rpc('get_project_completion_status', { p_project_id: projectId });
  const assessment = readRecord(fresh);
  if (assessmentError || !completionReady(assessment, projectId, version)) {
    redirect(`${destination}?completion=blocked#final-project-completion`);
  }
  const { data, error } = await db.rpc('update_project_lifecycle', {
    p_project_id: projectId,
    p_expected_updated_at: version,
    p_stage: 'completed',
    p_status: 'completed',
  });
  const result = readRecord(data);
  const outcome = error ? (error.code === 'PT409' || error.code === '40001' ? 'conflict' : 'rejected') :
    result.id === projectId && result.status === 'completed' && result.stage === 'completed' ? 'saved' : 'unconfirmed';
  revalidatePath(destination);
  revalidatePath('/admin');
  redirect(`${destination}?completion=${outcome}#final-project-completion`);
}

function milestoneGateAvailable(assessment: Record<string, unknown>) {
  return assessment.milestone_gate_version === '1.0' &&
    typeof assessment.unverified_milestones === 'number' &&
    Number.isSafeInteger(assessment.unverified_milestones) && assessment.unverified_milestones >= 0 &&
    typeof assessment.milestone_integrity_satisfied === 'boolean';
}

function completionReady(assessment: Record<string, unknown>, projectId: string, version: string) {
  return assessment.project_id === projectId && assessment.project_updated_at === version &&
    assessment.validation_version === '1.1' && milestoneGateAvailable(assessment) &&
    assessment.unverified_milestones === 0 && assessment.milestone_integrity_satisfied === true && assessment.project_status === 'in_progress' &&
    assessment.project_stage !== 'completed' && assessment.completion_requirements_satisfied === true &&
    assessment.eligible_for_completion === true && assessment.additional_integrity_requirements_satisfied === true &&
    Array.isArray(assessment.blockers) && assessment.blockers.length === 0 &&
    Array.isArray(assessment.additional_completion_blockers) && assessment.additional_completion_blockers.length === 0;
}

export default async function AdminProjectDetails({
  params,
  searchParams,
}: Props) {
  const { id } = await params;
  const { production, verification, reopening, resolution, completion, assignment, recommend } = await searchParams;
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
      'id,title,status,stage,author_id,created_at,updated_at'
    )
    .eq('id', id)
    .single();

  if (projectError || !project) {
    notFound();
  }

  const [progressResult, completionResult] = await Promise.all([
    db.rpc('get_project_progress', { p_project_id: id }),
    db.rpc('get_project_completion_status', { p_project_id: id }),
  ]);
  const progress = readRecord(progressResult.data);
  const assessment = readRecord(completionResult.data);
  const assessmentAvailable = !completionResult.error &&
    assessment.project_id === id && assessment.project_updated_at === project.updated_at &&
    assessment.validation_version === '1.1' && milestoneGateAvailable(assessment) &&
    Array.isArray(assessment.blockers) && Array.isArray(assessment.additional_completion_blockers) &&
    typeof assessment.completion_requirements_satisfied === 'boolean' &&
    typeof assessment.eligible_for_completion === 'boolean';
  const progressAvailable = !progressResult.error && progress.project_id === id;
  const percentage = progressAvailable && typeof progress.production_progress_percentage === 'number' &&
    Number.isFinite(progress.production_progress_percentage) &&
    progress.production_progress_percentage >= 0 && progress.production_progress_percentage <= 100
    ? progress.production_progress_percentage : null;
  const approvalSummary = readRecord(progress.author_approvals);
  const distributionSummary = readRecord(progress.distribution);
  const taskSummary = readRecord(progress.production_tasks);
  const blockers = [...readArray(assessment.blockers), ...readArray(assessment.additional_completion_blockers)];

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
    .select('id,assignment_id,submitted_by,file_name,storage_path,size_bytes,submission_notes,status,management_feedback,created_at,reviewed_at,reviewed_by')
    .eq('project_id', id)
    .order('created_at', { ascending: false });

  if (deliverablesError) {
    throw new Error('Unable to load staff deliverables');
  }

  const submissions = deliverables || [];
  const submissionIds = submissions.map((item) => item.id);
  const resolutionHistory = submissionIds.length
    ? await db.from('staff_deliverable_resolutions').select('id,original_deliverable_id,replacement_deliverable_id,resolved_by,resolution_notes,resolved_at').in('original_deliverable_id', submissionIds).order('resolved_at', { ascending: false })
    : { data: [], error: null };
  const resolutionRows = resolutionHistory.data || [];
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

  const [assignmentResult, staffResult] = await Promise.all([
    db.from('project_assignments').select('id,staff_id,assignment_role,status,notes,assigned_at,completed_at').eq('project_id', id).order('assigned_at', { ascending: false }),
    db.from('profiles').select('id,full_name,role').in('role', ['manager','specialist']).order('full_name'),
  ]);
  const staffRows = staffResult.data || [];
  const assignmentRows = assignmentResult.data || [];
  const assignmentHistoryResult = await db.from('project_assignment_events')
    .select('id,assignment_id,staff_id,actor_id,event_type,previous_value,new_value,created_at')
    .eq('project_id', id).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(101);
  const assignmentEvents = (assignmentHistoryResult.data || []).slice(0, 100);
  const historyActorIds = Array.from(new Set(assignmentEvents.flatMap((event) => [event.actor_id, event.staff_id])));
  const historyNamesResult = historyActorIds.length
    ? await db.from('profiles').select('id,full_name').in('id', historyActorIds)
    : { data: [], error: null };
  const historyNames = new Map<string, string>((historyNamesResult.data || []).map((person) => [person.id, person.full_name || person.id]));

  const assignmentUnavailable = Boolean(assignmentResult.error || staffResult.error);
  const projectClosed = project.status === 'completed' || project.stage === 'completed';
  const canComplete = !projectClosed && assessmentAvailable && typeof project.updated_at === 'string' && completionReady(assessment, id, project.updated_at);
  const registeredTasks = [...(productionTasks || [])].sort((a, b) => a.task_type.localeCompare(b.task_type));
  const selectedTask = registeredTasks.find((task) => task.id === recommend && task.status !== 'completed');
  const recommendationResult = selectedTask && !projectClosed ? await db.rpc('get_task_specialist_recommendations', { p_task_id: selectedTask.id, p_limit: 100, p_include_ineligible: true }) : null;
  const recommendation = readRecord(recommendationResult?.data);
  const recommendationAvailable = Boolean(selectedTask && recommendationResult && !recommendationResult.error && recommendation.recommendation_version === '1.1' && recommendation.project_id === id && recommendation.task_id === selectedTask.id && recommendation.task_updated_at === selectedTask.updated_at && recommendation.project_updated_at === project.updated_at && Array.isArray(recommendation.recommendations));
  const ranked = recommendationAvailable ? readArray(recommendation.recommendations).map(readRecord) : [];
  const directCandidates = ranked.filter((row) => typeof row.specialist_id === 'string' && readRecord(row.eligibility_assessment).eligible_for_direct_task_allocation === true);

  const evidenceResult = scopedServices.length && !serviceScopeError
    ? await db.from('project_service_evidence')
        .select('id,service_scope_id,evidence_type,requirement_label,required_file_id,approval_id,required_platform,required_book_format,required_distribution_status,distribution_record_id')
        .in('service_scope_id', scopedServices.map((service) => service.id))
        .order('created_at', { ascending: true })
    : { data: [], error: null };
  const evidenceAssessments = await Promise.all(scopedServices.map(async (service) => {
    const result = await db.rpc('get_project_service_evidence_status', {
      p_project_id: id, p_service_scope_id: service.id,
    });
    const value = readRecord(result.data);
    return { satisfied: value.evidence_requirements_satisfied === true, available: !result.error && value.project_id === id && value.service_scope_id === service.id && Array.isArray(value.evidence_details), details: readArray(value.evidence_details) };
  }));
  const evidenceStatuses = evidenceAssessments.flatMap((result) => result.available ? result.details : []).flatMap((detail) => {
    const record = readRecord(detail);
    return typeof record.evidence_id === 'string' && typeof record.validation_result === 'string'
      ? [{ evidence_id: record.evidence_id, validation_result: record.validation_result }] : [];
  });
  const evidenceUnavailable = Boolean(serviceScopeError || evidenceResult.error);

  const scopeIds = scopedServices.map((service) => service.id);
  const [verificationHistory, reopeningHistory] = scopeIds.length && !serviceScopeError
    ? await Promise.all([
        db.from('project_service_verifications').select('id,service_scope_id,verified_by,verification_notes,verified_at').in('service_scope_id', scopeIds).order('verified_at', { ascending: false }),
        db.from('project_service_reopenings').select('id,service_scope_id,previous_verification_id,reopened_by,reopening_reason,previous_completed_at,reopened_at').in('service_scope_id', scopeIds).order('reopened_at', { ascending: false }),
      ])
    : [{ data: [], error: null }, { data: [], error: null }];
  const historyUnavailable = Boolean(serviceScopeError || verificationHistory.error || reopeningHistory.error);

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
        <div className="flex flex-wrap gap-3">
          <Link href="#quality-assurance" className="btn">Quality Assurance Centre</Link>
          <Link href={`/admin/projects/${id}/milestones`} className="btn">
            Milestone Management Centre
          </Link>
        </div>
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

      {/* SECURE PROJECT PROGRESS AND COMPLETION ASSESSMENT */}
      <section id="project-progress" className="panel space-y-5">
        <h2>Project Progress and Completion Assessment</h2>
        <p className="text-sm text-slate-600">Production progress and formal completion are separate measures. Figures below are calculated by the database.</p>
        {!progressAvailable ? (
          <p role="alert" className="text-red-700">Production progress is unavailable. Refresh to try again.</p>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                ['Production progress', percentage === null ? 'Unavailable' : `${percentage}%`],
                ['Completed production tasks', `${countLabel(taskSummary.completed_tasks)} / ${countLabel(taskSummary.total_tasks)}`],
                ['Author approvals recorded', `${countLabel(approvalSummary.approved)} / ${countLabel(approvalSummary.total_approvals)}`],
                ['Live distribution records', `${countLabel(distributionSummary.live_records)} / ${countLabel(distributionSummary.total_records)}`],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg border p-4">
                  <p className="text-sm text-slate-600">{label}</p>
                  <p className="text-2xl font-semibold">{value}</p>
                </div>
              ))}
            </div>
            {percentage !== null && <progress className="w-full" max={100} value={percentage} aria-label="Production task progress" />}
            {progress.planning_mode === 'legacy' && <p className="text-sm text-amber-800">Legacy project: a formal service scope is required before completion.</p>}
            <p className="text-xs text-slate-500">Approval and distribution counts describe recorded activity, not satisfaction of contractual evidence requirements.</p>
          </>
        )}
        <div className="rounded-lg border p-4 space-y-4">
          <h3 className="font-semibold">Formal Completion Assessment</h3>
          {!assessmentAvailable ? (
            <p role="alert" className="text-red-700">Completion assessment unavailable. Eligibility cannot be confirmed.</p>
          ) : (
            <>
              <p className="font-semibold" role="status">
                {projectClosed ? 'Project recorded as completed' : assessment.eligible_for_completion === true ? 'Eligible for formal completion' : 'Not yet eligible for formal completion'}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                {[
                  ['Currently verified services', `${countLabel(assessment.verified_services)} / ${countLabel(assessment.total_services)}`],
                  ['Incomplete production tasks', countLabel(assessment.incomplete_production_tasks)],
                  ['Pending deliverable reviews', countLabel(assessment.pending_deliverables)],
                  ['Unresolved deliverables', countLabel(assessment.unresolved_deliverables)],
                  ['Unreverified services', countLabel(assessment.unreverified_services)],
                  ['Invalid approved deliverables', countLabel(assessment.invalid_approved_deliverables)],
                  ['Unverified applicable milestones', countLabel(assessment.unverified_milestones)],
                  ['Milestone integrity', assessment.milestone_integrity_satisfied === true ? 'Satisfied' : 'Requires review'],
                ].map(([label, value]) => <p key={label}><strong>{label}:</strong> {value}</p>)}
              </div>
              {blockers.length > 0 && (
                <div className="space-y-2">
                  <h4 className="font-semibold">Completion blockers</h4>
                  <ul className="list-disc pl-5 space-y-1 text-sm text-amber-900">
                    {blockers.map((blocker, index) => <li key={index}>{blockerLabel(blocker)}</li>)}
                  </ul>
                </div>
              )}
              {assessment.eligible_for_completion !== true && blockers.length === 0 && !projectClosed && <p className="text-sm">Review the current lifecycle status and completion requirements.</p>}
              <div className="space-y-2">
                <h4 className="font-semibold">Service verification status</h4>
                {readArray(assessment.services).length === 0 ? <p className="text-sm">No service assessment records available.</p> : readArray(assessment.services).map((value, index) => {
                  const service = readRecord(value);
                  const label = typeof service.service_code === 'string' ? format(service.service_code) : 'Registered service';
                  return <article key={index} className="rounded-md border p-3 space-y-1">
                    <p className="font-semibold">{label}</p>
                    <p className="text-sm">{service.verification_current === true ? 'Verification current' : 'Current verification not confirmed'}</p>
                    {readArray(service.blockers).map((blocker, i) => <p key={i} className="text-sm text-amber-900">{blockerLabel(blocker)}</p>)}
                  </article>;
                })}
              </div>
              <p className="text-xs text-slate-500">Assessment is read-only and may change as project records are updated. Formal completion is subject to a fresh database check.</p>
            </>
          )}
        </div>
      </section>

      {/* CENTRALIZED QUALITY ASSURANCE */}
      <section id="quality-assurance" className="panel space-y-5">
        <h2>Project Quality Assurance Centre</h2>
        <p className="text-sm text-slate-600">Review database-assessed completion requirements and navigate to the existing corrective workflows. This centre does not automatically approve work or close projects.</p>
        {!assessmentAvailable ? <p role="alert" className="text-red-700">A current quality assessment with milestone enforcement could not be confirmed. Reload the project before attempting formal closure.</p> : <>
          <div className="rounded-lg border p-4 space-y-2">
            <p className="font-semibold">{projectClosed ? 'Recorded closed lifecycle — historical assessment only' : canComplete ? 'Current assessment permits formal completion' : 'Formal completion requirements remain outstanding'}</p>
            <p className="text-sm">Milestone mapping and dependency integrity: {assessment.milestone_integrity_satisfied === true ? 'Satisfied' : 'Requires investigation'}</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {[
              ['Incomplete production tasks', assessment.incomplete_production_tasks, '#production-management'],
              ['Pending deliverable reviews', assessment.pending_deliverables, '#deliverable-review'],
              ['Unresolved deliverables', assessment.unresolved_deliverables, '#deliverable-resolution'],
              ['Invalid approved deliverables', assessment.invalid_approved_deliverables, '#deliverable-review'],
              ['Services requiring reverification', assessment.unreverified_services, '#service-reopening'],
              ['Applicable milestones requiring verification', assessment.unverified_milestones, `/admin/projects/${id}/milestones`],
            ].map(([label, value, href]) => <article key={String(label)} className="rounded-lg border p-4 space-y-2">
              <h3 className="font-semibold text-sm">{String(label)}</h3>
              <p className="text-2xl font-semibold">{countLabel(value)}</p>
              <Link href={String(href)} className="underline text-sm">Review records</Link>
            </article>)}
          </div>
          {blockers.length > 0 && <div className="rounded-lg border p-4 space-y-2"><h3 className="font-semibold">Database-reported completion blockers</h3><ul className="list-disc pl-5 space-y-1 text-sm">{blockers.map((blocker, index) => <li key={index}>{blockerLabel(blocker)}</li>)}</ul></div>}
          {!projectClosed && !canComplete && blockers.length === 0 && <p className="text-sm">Review lifecycle status and refresh the assessment. Absence of listed blockers alone does not establish eligibility.</p>}
        </>}
        <div className="rounded-lg border p-4 space-y-3">
          <h3 className="font-semibold">Review and evidence workflows</h3>
          <p className="text-sm">Author proof correction decisions in loaded records: {proofApprovals?.filter((row) => ['corrections_requested', 'changes_requested'].includes(row.status)).length ?? 0}. Historical decisions may have been superseded; this count is not a completion gate.</p>
          <div className="flex flex-wrap gap-3 text-sm">
            <Link href="#editorial-review" className="underline">Editorial review history</Link>
            <Link href="#author-proof-decisions" className="underline">Author proof decisions</Link>
            <Link href="#distribution-evidence" className="underline">Distribution records</Link>
            <Link href="#service-verification" className="underline">Service evidence and verification</Link>
            <Link href={`/admin/projects/${id}/milestones`} className="underline">Milestone verification</Link>
            <Link href="#final-project-completion" className="underline">Final completion</Link>
          </div>
        </div>
        <Link href={`/admin/projects/${id}#quality-assurance`} className="underline text-sm">Reload quality assessment</Link>
      </section>

      {/* FINAL PROJECT COMPLETION */}
      <section id="final-project-completion" className="panel space-y-4">
        <h2>Final Project Completion</h2>
        <p className="text-sm text-slate-600">Formal closure is permanent under the current lifecycle rules. Production progress alone does not establish completion. Financial settlement is assessed separately.</p>
        {completion === 'saved' && project.status === 'completed' && project.stage === 'completed' && <p role="status" className="text-green-700">Project recorded as completed.</p>}
        {completion && completion !== 'saved' && <p role="alert" className="text-red-700">{completion === 'invalid' ? 'Explicit confirmation is required.' : completion === 'blocked' || completion === 'conflict' ? 'Completion requirements or project version changed, or the assessment is unavailable. Review the latest records.' : 'Completion was rejected or could not be confirmed. Review the current project status before retrying.'}</p>}
        {projectClosed ? <p className="font-semibold">{project.status === 'completed' && project.stage === 'completed' ? 'Project closed. No further completion action is available.' : 'Inconsistent closed lifecycle state. Management investigation required.'}</p> : !canComplete ? (
          <div className="rounded-lg border p-4 space-y-2">
            <p className="font-semibold">Final completion unavailable</p>
            <p className="text-sm">A current version 1.1 completion assessment with milestone gate 1.0, an in-progress project and satisfied completion requirements are required.</p>
            {blockers.length > 0 && <ul className="list-disc pl-5 text-sm">{blockers.map((blocker, index) => <li key={index}>{blockerLabel(blocker)}</li>)}</ul>}
            <Link href={`/admin/projects/${id}#final-project-completion`} className="underline text-sm">Reload project assessment</Link>
          </div>
        ) : (
          <form action={completeProject} key={project.updated_at} className="rounded-lg border p-5 space-y-4">
            <input type="hidden" name="project_id" value={id} />
            <input type="hidden" name="expected_updated_at" value={project.updated_at} />
            <p className="font-semibold text-green-700">Current assessment permits formal completion.</p>
            <label className="flex items-start gap-3 text-sm"><input type="checkbox" name="confirm_completion" value="yes" required /><span>I confirm that I have reviewed the project and authorize permanent formal closure.</span></label>
            <button type="submit" className="btn">Complete Publishing Project</button>
            <p className="text-xs text-slate-600">The server will reassess eligibility and the database will enforce the final lifecycle transition.</p>
          </form>
        )}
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
                <p className="text-sm">Recorded Completed Services</p>
                <p className="text-2xl font-semibold">{completedServices}</p>
              </div>
              <div className="rounded-lg border p-4">
                <p className="text-sm">Outstanding Services</p>
                <p className="text-2xl font-semibold">{scopedServices.length - completedServices}</p>
              </div>
            </div>
            <div className="space-y-2">
              <p className="font-semibold">Recorded service completion: {serviceProgress}%</p>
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

      {/* SERVICE EVIDENCE MANAGEMENT */}
      {evidenceUnavailable ? (
        <section className="panel space-y-3">
          <h2>Service Evidence Management</h2>
          <p role="alert" className="text-red-700 text-sm">Evidence records could not be loaded. Updates are unavailable until the records can be retrieved.</p>
        </section>
      ) : (
        <>
          {evidenceAssessments.some((result) => !result.available) && (
            <p role="alert" className="text-sm text-red-700">Some evidence assessments are unavailable. Missing assessments do not indicate satisfied requirements.</p>
          )}
          <ServiceEvidenceManagement
            projectId={id}
            projectUpdatedAt={project.updated_at || ''}
            projectClosed={projectClosed}
            services={scopedServices}
            files={(files || []).map((file) => ({ id: file.id, file_name: file.file_name || 'Project file', version_number: file.version_number ?? 1 }))}
            approvals={proofApprovals || []}
            distributionRecords={distributionRecords || []}
            evidence={evidenceResult.data || []}
            evidenceStatuses={evidenceStatuses}
            saveEvidence={saveEvidence}
          />
        </>
      )}

      {/* FORMAL SERVICE VERIFICATION */}
      <section id="service-verification" className="panel space-y-5">
        <h2>Formal Service Verification</h2>
        <p className="text-sm text-slate-600">Review production task counts and supporting evidence before recording a formal management decision. The database rechecks eligibility when you submit.</p>
        {verification === 'saved' && <p role="status" className="text-green-700">Service verification recorded successfully.</p>}
        {verification === 'conflict' && <p role="alert" className="text-red-700">Verification conflicts with current records. Review the refreshed project and requirements before retrying.</p>}
        {verification === 'invalid' && <p role="alert" className="text-red-700">Complete the verification notes and confirmation.</p>}
        {verification === 'rejected' && <p role="alert" className="text-red-700">Verification was rejected. Review service status, required tasks and evidence.</p>}
        {verification === 'unconfirmed' && <p role="alert" className="text-red-700">The operation could not be confirmed. Check the current service record before retrying.</p>}
        {projectClosed && <p>Completed project: verification is read-only.</p>}
        {(!assessmentAvailable || evidenceUnavailable) && <p role="alert" className="text-red-700">Required assessment data is unavailable. Verification is disabled.</p>}
        {!scopedServices.length && <p>No registered services available for verification.</p>}
        {scopedServices.map((service, index) => {
          const assessmentRow = readArray(assessment.services).map(readRecord).find((row) => row.service_scope_id === service.id);
          const evidenceCheck = evidenceAssessments[index];
          const required = assessmentRow?.required_tasks;
          const completed = assessmentRow?.completed_tasks;
          const tasksReady = typeof required === 'number' && required > 0 && completed === required;
          const evidenceReady = Boolean(evidenceCheck?.available && evidenceCheck.satisfied);
          const ready = !projectClosed && assessmentAvailable && !evidenceUnavailable && Boolean(project.updated_at) && service.status === 'awaiting_review' && tasksReady && evidenceReady;
          return <article key={service.id} className="rounded-lg border p-5 space-y-3">
            <h3 className="font-semibold">{format(service.service_code)}</h3>
            <p className="text-sm">Recorded status: {format(service.status)}</p>
            <p className="text-sm">Required tasks completed: {countLabel(completed)} / {countLabel(required)}</p>
            <p className="text-sm">Supporting evidence: {!evidenceCheck?.available ? 'Assessment unavailable' : evidenceReady ? 'Requirements satisfied' : 'Requirements outstanding'}</p>
            {assessmentRow?.verification_current === true ? <p className="text-sm text-green-700">Current verification confirmed.</p> : service.status === 'completed' ? <p className="text-sm text-amber-800">Recorded completion is not currently verified. Controlled reopening may be required.</p> : null}
            {ready ? <form action={verifyService} className="space-y-3" key={`${service.id}-${project.updated_at}`}>
              <input type="hidden" name="project_id" value={id} />
              <input type="hidden" name="service_scope_id" value={service.id} />
              <input type="hidden" name="expected_updated_at" value={project.updated_at} />
              <label className="block">Management verification notes
                <textarea name="verification_notes" required maxLength={5000} rows={4} className="w-full" placeholder="Document the work and evidence reviewed." />
              </label>
              <label className="flex items-start gap-2"><input type="checkbox" name="confirm_verification" value="yes" required /> <span>I have reviewed the required work and supporting evidence and confirm this service is ready for formal verification.</span></label>
              <button type="submit" className="btn">Verify Service Completion</button>
            </form> : <p className="text-sm text-slate-600">{service.status === 'completed' ? 'Already recorded as completed.' : 'Verification requires an open project, awaiting-review status, completed required tasks and satisfied evidence.'}</p>}
          </article>;
        })}
      </section>

      <section id="service-reopening" className="panel space-y-5">
        <h2>Service Reopening and Verification History</h2>
        <p className="text-sm text-slate-600">Reopen a completed service for corrective work while retaining its original verification. Reopening requires a new formal verification before project completion.</p>
        {reopening === 'saved' && <p role="status" className="text-green-700">Service reopening recorded.</p>}
        {reopening === 'conflict' && <p role="alert">Project records changed or reopening conflicts with current records. Review before retrying.</p>}
        {reopening === 'invalid' && <p role="alert">Provide a reopening reason and confirmation.</p>}
        {reopening === 'rejected' && <p role="alert">Reopening rejected. Review the current service and verification history.</p>}
        {reopening === 'unconfirmed' && <p role="alert">Reopening could not be confirmed. Review current records before retrying.</p>}
        {historyUnavailable ? <p role="alert">History unavailable. Reopening is disabled.</p> : !scopedServices.length ? <p>No registered services.</p> : scopedServices.map((service) => {
          const history = (verificationHistory.data || []).filter((row) => row.service_scope_id === service.id);
          const reopenings = (reopeningHistory.data || []).filter((row) => row.service_scope_id === service.id);
          const latest = history[0];
          const canReopen = !projectClosed && Boolean(project.updated_at) && service.status === 'completed' && Boolean(latest && latest.verified_at === service.completed_at && !reopenings.some((row) => row.previous_verification_id === latest.id));
          return <article key={service.id} className="rounded-lg border p-5 space-y-4">
            <h3 className="font-semibold">{format(service.service_code)}</h3>
            <p className="text-sm">Recorded status: {format(service.status)}</p>
            <h4 className="font-semibold">Verification history</h4>
            {!history.length && <p className="text-sm">No verification recorded.</p>}
            {history.map((row) => <div key={row.id} className="border rounded-lg p-3 space-y-2 text-sm">
              <p>Verified: {row.verified_at}</p><p className="break-all">Reviewer ID: {row.verified_by}</p><p className="break-all">Verification ID: {row.id}</p>
              <p className="whitespace-pre-wrap break-words">{row.verification_notes}</p>
              {reopenings.some((item) => item.previous_verification_id === row.id) && <p>Subsequently reopened.</p>}
            </div>)}
            <h4 className="font-semibold">Reopening history</h4>
            {!reopenings.length && <p className="text-sm">No reopening recorded.</p>}
            {reopenings.map((row) => <div key={row.id} className="border rounded-lg p-3 space-y-2 text-sm">
              <p>Reopened: {row.reopened_at}</p><p>Previous completion: {row.previous_completed_at}</p><p className="break-all">Management ID: {row.reopened_by}</p><p className="break-all">Previous verification: {row.previous_verification_id}</p><p className="whitespace-pre-wrap break-words">{row.reopening_reason}</p>
            </div>)}
            {canReopen ? <form action={reopenService} className="space-y-3" key={`${service.id}-${project.updated_at}`}>
              <input type="hidden" name="project_id" value={id} /><input type="hidden" name="service_scope_id" value={service.id} /><input type="hidden" name="expected_updated_at" value={project.updated_at} />
              <label className="block">Reopening reason<textarea name="reopening_reason" required maxLength={5000} rows={4} className="w-full" /></label>
              <label className="flex items-start gap-2"><input type="checkbox" name="confirm_reopening" value="yes" required /><span>I confirm this service requires reopening and a new verification. Existing production tasks are not automatically reset.</span></label>
              <button type="submit" className="btn">Reopen Service</button>
            </form> : <p className="text-sm text-slate-600">{projectClosed ? 'Completed project: history is read-only.' : 'Reopening requires a completed service with a matching verification that has not already been reopened.'}</p>}
          </article>;
        })}
      </section>

      {/* PROJECT STAFF ASSIGNMENTS */}
      <section id="staff-allocation" className="panel space-y-5">
        <h2>Secure Project Staff Allocation</h2>
        <p className="text-sm">Management controls assignments. The database validates capacity and protects outstanding work. Reload after each change.</p>
        {assignment && <p role="status" className={assignment === 'saved' ? 'text-green-700' : 'text-red-700'}>{assignment === 'saved' ? 'Assignment saved.' : assignment === 'conflict' ? 'Assignment conflicts with current records or workload. Review before retrying.' : 'Assignment rejected or not confirmed. Review current records.'}</p>}
        {assignmentUnavailable ? <p role="alert">Staff records unavailable.</p> : <>
          {!assignmentRows.length && <p>No project assignments recorded.</p>}
          {assignmentRows.map((row) => <article key={row.id} className="border rounded-lg p-4 space-y-3">
            <h3>{staffRows.find((staff) => staff.id === row.staff_id)?.full_name || row.staff_id} · {format(row.assignment_role)}</h3>
            <p>{format(row.status)} · Assigned {formatDate(row.assigned_at)}</p>
            {row.completed_at && <p>Completed {formatDate(row.completed_at)}</p>}
            {projectClosed ? <p>{row.notes}</p> : <form action={saveAssignment} className="space-y-3" key={`${row.id}-${project.updated_at}`}>
              <input type="hidden" name="project_id" value={id}/><input type="hidden" name="staff_id" value={row.staff_id}/><input type="hidden" name="assignment_id" value={row.id}/><input type="hidden" name="assignment_role" value={row.assignment_role}/><input type="hidden" name="expected_project_updated_at" value={project.updated_at}/>
              <label className="block">Status<select name="status" defaultValue={row.status}>{(row.status === 'active' ? ['active','completed','removed'] : [row.status,'active']).map((status) => <option key={status} value={status}>{format(status)}</option>)}</select></label>
              <label className="block">Assignment notes<textarea name="notes" defaultValue={row.notes || ''} maxLength={5000} className="w-full"/></label>
              <label className="flex gap-2"><input type="checkbox" name="confirm_assignment" value="yes" required/> Confirm assignment change</label>
              <button className="btn" type="submit">Save Assignment</button>
            </form>}
          </article>)}
          {!projectClosed && <form action={saveAssignment} className="border rounded-lg p-4 space-y-3">
            <h3>Create Project Assignment</h3>
            <input type="hidden" name="project_id" value={id}/><input type="hidden" name="expected_project_updated_at" value={project.updated_at}/><input type="hidden" name="status" value="active"/>
            <label className="block">Staff member<select name="staff_id" required defaultValue=""><option value="">Select staff</option>{staffRows.map((staff) => <option key={staff.id} value={staff.id}>{staff.full_name || staff.id} · {format(staff.role)}</option>)}</select></label>
            <label className="block">Responsibility<select name="assignment_role" required defaultValue=""><option value="">Select role</option>{staffRoles.map((role) => <option key={role} value={role}>{format(role)}</option>)}</select></label>
            <p className="text-xs">Managers may only receive the project manager role. Specialists require configured availability and capacity.</p>
            <label className="block">Notes<textarea name="notes" maxLength={5000} className="w-full"/></label>
            <label className="flex gap-2"><input type="checkbox" name="confirm_assignment" value="yes" required/> Confirm new assignment</label>
            <button className="btn" type="submit">Create Assignment</button>
          </form>}
        </>}
      </section>
      <section id="assignment-audit-history" className="panel space-y-4">
        <h2>Project Assignment Audit History</h2>
        <p className="text-sm text-slate-600">Read-only history of recorded assignment changes. Earlier assignments may predate the audit system.</p>
        {assignmentHistoryResult.error ? <p role="alert" className="text-red-700">Assignment history unavailable. Reload to retry.</p> : <>
          {historyNamesResult.error && <p role="alert" className="text-sm">Names unavailable; account identifiers are shown instead.</p>}
          {!assignmentEvents.length && <p>No assignment events recorded.</p>}
          {(assignmentHistoryResult.data || []).length > 100 && <p className="text-sm">Showing the latest 100 events. Older records remain in the database.</p>}
          {assignmentEvents.map((event) => {
            const before = readRecord(event.previous_value);
            const after = readRecord(event.new_value);
            return <article key={event.id} className="rounded-lg border p-4 space-y-2 text-sm">
              <h3 className="font-semibold">{format(event.event_type)} · {historyNames.get(event.staff_id) || event.staff_id}</h3>
              <p>Recorded: {event.created_at}</p>
              <p>Changed by: {historyNames.get(event.actor_id) || event.actor_id}</p>
              <p>Responsibility: {typeof after.assignment_role === 'string' ? format(after.assignment_role) : 'Unavailable'}</p>
              <p>Status: {typeof before.status === 'string' ? format(before.status) : 'No previous status'} → {typeof after.status === 'string' ? format(after.status) : 'Unavailable'}</p>
              <details className="space-y-2"><summary>Recorded before and after values</summary>
                <p className="break-all">Assignment ID: {event.assignment_id}</p>
                <p className="break-all">Actor ID: {event.actor_id}</p>
                <p className="break-all">Staff ID: {event.staff_id}</p>
                <h4 className="font-semibold">Before</h4><pre className="whitespace-pre-wrap break-all">{event.previous_value === null ? 'New assignment' : JSON.stringify(event.previous_value, null, 2)}</pre>
                <h4 className="font-semibold">After</h4><pre className="whitespace-pre-wrap break-all">{JSON.stringify(event.new_value, null, 2)}</pre>
              </details>
            </article>;
          })}
        </>}
      </section>
      <section id="specialist-recommendations" className="panel space-y-4">
        <h2>Intelligent Specialist Recommendations</h2>
        <p className="text-sm">Choose an outstanding task to assess specialists. Scores are rule-based, not a guarantee of performance. No automatic allocation is performed.</p>
        {!projectClosed && registeredTasks.filter((task) => task.status !== 'completed').map((task) => <Link key={task.id} className="block underline" href={`/admin/projects/${id}?recommend=${task.id}#specialist-recommendations`}>{format(task.task_type)}</Link>)}
        {selectedTask && !recommendationAvailable && <p role="alert">Assessment unavailable or stale. Reload the selected task.</p>}
        {recommendationAvailable && <>
          <h3>{format(selectedTask!.task_type)}</h3>
          <p>Qualified: {countLabel(recommendation.eligible_specialists)} · Excluded: {countLabel(recommendation.ineligible_specialists)}</p>
          {ranked.map((row, index) => {
            const assessment = readRecord(row.eligibility_assessment);
            const capacity = readRecord(assessment.capacity_assessment);
            const compatibility = readRecord(assessment.assignment_compatibility);
            return <article key={index} className="border rounded-lg p-4 space-y-2">
              <h4 className="font-semibold">{String(row.specialist_name || row.specialist_id)} · {String(row.recommendation_score)} / 100</h4>
              <p>{assessment.eligible_for_direct_task_allocation === true ? 'Eligible for direct allocation' : 'Compatible project assignment required'}</p>
              <p>Availability: {format(String(capacity.availability_status || 'unknown'))} · Remaining projects: {countLabel(capacity.remaining_project_capacity)} · Remaining tasks: {countLabel(capacity.remaining_task_capacity)}</p>
              <p>Compatible roles: {readArray(compatibility.compatible_assignment_roles).map(String).map(format).join(', ') || 'Unavailable'}</p>
              <details><summary>Professional expertise</summary>{readArray(assessment.skill_details).map((value, i) => { const skill = readRecord(value); return <p key={i}>{format(String(skill.skill_code))}: {String(skill.specialist_proficiency || 'Not verified')} (minimum {String(skill.minimum_proficiency)})</p>; })}</details>
            </article>;
          })}
          <details><summary>Excluded specialists (returned results)</summary>{readArray(recommendation.excluded_specialists).map((value, index) => { const row = readRecord(value); return <article key={index} className="border p-3"><h4>{String(row.specialist_name || row.specialist_id)}</h4>{readArray(row.blockers).map((blocker, i) => <p key={i}>{blockerLabel(blocker)}</p>)}</article>; })}</details>
          <p className="text-xs">Up to 100 results per group. Create a compatible assignment above if required, then reassess the task. Use the production task form below to allocate.</p>
        </>}
      </section>

      {/* STAFF PRODUCTION DELIVERABLES */}
      <div id="deliverable-review"><ManagementDeliverableReview deliverables={managementDeliverables} /></div>

      <section id="deliverable-resolution" className="panel space-y-5">
        <h2>Specialist Deliverable Resolution</h2>
        <p className="text-sm text-slate-600">Link an approved replacement to an unsuccessful submission. Original decisions and files remain in the history. The database validates the replacement and its storage record before accepting resolution.</p>
        {resolution === 'saved' && <p role="status" className="text-green-700">Deliverable resolution recorded.</p>}
        {resolution === 'conflict' && <p role="alert">Project records changed or the resolution conflicts with existing records. Review before retrying.</p>}
        {resolution === 'invalid' && <p role="alert">Select a replacement and provide resolution notes and confirmation.</p>}
        {resolution === 'rejected' && <p role="alert">Resolution rejected. Review the submissions and their approval records.</p>}
        {resolution === 'unconfirmed' && <p role="alert">Resolution could not be confirmed. Review current records before retrying.</p>}
        {resolutionHistory.error ? <p role="alert">Resolution history unavailable. Resolution actions are disabled.</p> : <>
          {!submissions.some((item) => ['revision_requested', 'rejected'].includes(item.status)) && <p>No unsuccessful submissions recorded.</p>}
          {submissions.filter((item) => ['revision_requested', 'rejected'].includes(item.status)).map((original) => {
            const recorded = resolutionRows.find((row) => row.original_deliverable_id === original.id);
            const replacement = submissions.find((item) => item.id === recorded?.replacement_deliverable_id);
            const candidates = submissions.filter((item) => item.id !== original.id && item.status === 'approved' && item.assignment_id === original.assignment_id && item.submitted_by === original.submitted_by && Boolean(item.reviewed_by && item.reviewed_at && original.reviewed_by && original.reviewed_at) && Date.parse(item.created_at) > Date.parse(original.reviewed_at || '') && Date.parse(item.reviewed_at || '') >= Date.parse(item.created_at) && !resolutionRows.some((row) => row.replacement_deliverable_id === item.id));
            return <article key={original.id} className="rounded-lg border p-5 space-y-3">
              <h3 className="font-semibold">{original.file_name}</h3>
              <p className="text-sm">Original decision: {format(original.status)}</p>
              <p className="text-sm">Specialist: {specialistNames.get(original.submitted_by) || original.submitted_by}</p>
              {original.management_feedback && <p className="text-sm whitespace-pre-wrap break-words">{original.management_feedback}</p>}
              {recorded ? <div className="space-y-2 text-sm">
                <p className="font-semibold">Resolution recorded (current validity assessed by the completion engine)</p>
                <p>Replacement: {replacement?.file_name || recorded.replacement_deliverable_id}</p>
                <p>Replacement status: {replacement ? format(replacement.status) : 'Unavailable'}</p>
                <p>Resolved at: {recorded.resolved_at}</p>
                <p className="break-all">Management ID: {recorded.resolved_by}</p>
                <p className="whitespace-pre-wrap break-words">{recorded.resolution_notes}</p>
              </div> : !projectClosed && project.updated_at && candidates.length ? <form action={resolveDeliverable} className="space-y-3" key={`${original.id}-${project.updated_at}`}>
                <input type="hidden" name="project_id" value={id} />
                <input type="hidden" name="original_id" value={original.id} />
                <input type="hidden" name="expected_updated_at" value={project.updated_at} />
                <label className="block">Approved replacement<select name="replacement_id" required defaultValue="" className="w-full"><option value="">Select replacement</option>{candidates.map((item) => <option key={item.id} value={item.id}>{item.file_name} · {item.created_at}</option>)}</select></label>
                <label className="block">Resolution notes<textarea name="resolution_notes" required maxLength={5000} rows={4} className="w-full" /></label>
                <label className="flex items-start gap-2"><input type="checkbox" name="confirm_resolution" value="yes" required /><span>I confirm the approved replacement addresses the original submission issues.</span></label>
                <button type="submit" className="btn">Record Deliverable Resolution</button>
              </form> : <p className="text-sm text-slate-600">{projectClosed ? 'Completed project: history is read-only.' : 'No eligible unused approved replacement is available, or the project version is unavailable.'}</p>}
            </article>;
          })}
        </>}
      </section>

      {/* PUBLISHING PRODUCTION MANAGEMENT */}
      <section id="production-management" className="panel space-y-6">
        <h2>Publishing Production Management</h2>
        <p className="text-sm text-slate-600">Registered production tasks. Notes are visible to the author.</p>
        {production === 'saved' && <p role="status" className="text-green-700">Task saved.</p>}
        {production === 'conflict' && <p role="alert" className="text-red-700">Task changed. Review the latest values before saving again.</p>}
        {production === 'rejected' && <p role="alert" className="text-red-700">Task update rejected or could not be confirmed. Review the current values and assignment before retrying.</p>}
        {assignmentUnavailable && <p role="alert">Specialist eligibility could not be loaded. Updates are disabled.</p>}
        {projectClosed && <p>Completed project: production tasks are read-only.</p>}
        {!registeredTasks.length && <p>No production tasks registered. Legacy plan creation requires a separate controlled operation.</p>}
        {registeredTasks.map((task) => {
          const allowed = [task.status, ...(transitions[task.status] || [])];
          const eligibleSpecialists = selectedTask?.id === task.id ? directCandidates : [];
          const disabled = projectClosed || assignmentUnavailable || !task.updated_at || !transitions[task.status];
          return (
            <form key={`${task.id}-${task.updated_at}`} action={saveProductionTask} className="rounded-lg border p-5 space-y-4">
              <input type="hidden" name="project_id" value={id} />
              <input type="hidden" name="task_id" value={task.id} />
              <input type="hidden" name="expected_updated_at" value={task.updated_at || ''} />
              <h3 className="font-semibold">{format(task.task_type)}</h3>
              <p className="text-sm">Current status: {format(task.status)}</p>
              <fieldset disabled={disabled} className="space-y-4">
                <label className="block">Production Status
                  <select name="status" defaultValue={task.status} className="w-full">
                    {allowed.map((status) => <option key={status} value={status}>{format(status)}</option>)}
                  </select>
                </label>
                <p className="text-xs">{selectedTask?.id === task.id && recommendationAvailable ? "Current eligible recommendations loaded." : "Select this task in Specialist Recommendations before choosing a new specialist."}</p>
                 <label className="block">Assigned Specialist
                  <select name="assigned_to" defaultValue={task.assigned_to || ''} className="w-full">
                    <option value="">Not assigned</option>
                    {task.assigned_to && !eligibleSpecialists.some((item) => item.specialist_id === task.assigned_to) && <option value={task.assigned_to}>Current assignment (retained)</option>}
                    {eligibleSpecialists.map((item) => <option key={String(item.specialist_id)} value={String(item.specialist_id)}>{String(item.specialist_name || item.specialist_id)}</option>)}
                  </select>
                </label>
                <label className="block">Due Date
                  <input type="date" name="due_date" defaultValue={task.due_date || ''} className="w-full" />
                </label>
                <label className="block">Production Notes (author-visible)
                  <textarea name="notes" defaultValue={task.notes || ''} maxLength={5000} rows={3} className="w-full" />
                </label>
                <button type="submit" className="btn">Save Production Task</button>
              </fieldset>
            </form>
          );
        })}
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
      <section id="editorial-review" className="panel space-y-4">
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
      <section id="author-proof-decisions" className="panel space-y-4">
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
      <div id="distribution-evidence"><DistributionManagement projectId={id} records={distributionRecords || []} /></div>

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
