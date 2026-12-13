'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

type Service = {
  id: string;
  service_code: string;
  status: string;
};

type ProjectFile = {
  id: string;
  file_name: string;
  version_number: number;
};

type Approval = {
  id: string;
  label: string;
  file_id: string | null;
  status: string;
};

type DistributionRecord = {
  id: string;
  platform: string;
  book_format: string | null;
  status: string;
};

type Evidence = {
  id: string;
  service_scope_id: string;
  evidence_type: string;
  requirement_label: string;
  required_file_id: string | null;
  approval_id: string | null;
  required_platform: string | null;
  required_book_format: string | null;
  required_distribution_status: string | null;
  distribution_record_id: string | null;
};

type EvidenceStatus = {
  evidence_id: string;
  validation_result: string;
};

type Props = {
  projectId: string;
  projectUpdatedAt: string;
  projectClosed: boolean;
  services: Service[];
  files: ProjectFile[];
  approvals: Approval[];
  distributionRecords: DistributionRecord[];
  evidence: Evidence[];
  evidenceStatuses: EvidenceStatus[];
  saveEvidence: (formData: FormData) => Promise<{
    ok: boolean;
    message: string;
  }>;
};

const bookFormats = [
  'ebook',
  'paperback',
  'hardcover',
  'audiobook',
];

const distributionMilestones = [
  'submitted',
  'approved',
  'live',
];

function format(value: string) {
  return value
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export default function ServiceEvidenceManagement({
  projectId,
  projectUpdatedAt,
  projectClosed,
  services,
  files,
  approvals,
  distributionRecords,
  evidence,
  evidenceStatuses,
  saveEvidence,
}: Props) {
  const router = useRouter();

  const [serviceId, setServiceId] = useState(
    services[0]?.id || ''
  );

  const [editingId, setEditingId] = useState('');

  const [evidenceType, setEvidenceType] = useState(
    'author_approval'
  );

  const [requirementLabel, setRequirementLabel] =
    useState('');

  const [fileId, setFileId] = useState('');
  const [approvalId, setApprovalId] = useState('');
  const [platform, setPlatform] = useState('');
  const [bookFormat, setBookFormat] = useState('ebook');
  const [milestone, setMilestone] = useState('live');
  const [distributionId, setDistributionId] = useState('');

  const [saving, setSaving] = useState(false);
  const [refreshRequired, setRefreshRequired] =
    useState(false);

  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);

  const selectedService = services.find(
    (service) => service.id === serviceId
  );

  const selectedEvidence = evidence.filter(
    (item) => item.service_scope_id === serviceId
  );

  const matchingApprovals = approvals.filter(
    (approval) => approval.file_id === fileId
  );

  const matchingDistributionRecords =
    distributionRecords.filter(
      (record) =>
        record.platform.trim().toLowerCase() ===
          platform.trim().toLowerCase() &&
        record.book_format === bookFormat
    );

  const disabled =
    projectClosed ||
    saving ||
    refreshRequired ||
    !selectedService ||
    !projectUpdatedAt;

  function resetForm() {
    setEditingId('');
    setEvidenceType('author_approval');
    setRequirementLabel('');
    setFileId('');
    setApprovalId('');
    setPlatform('');
    setBookFormat('ebook');
    setMilestone('live');
    setDistributionId('');
  }

  function changeService(value: string) {
    setServiceId(value);
    resetForm();
    setMessage('');
    setFailed(false);
  }

  function editEvidence(item: Evidence) {
    setEditingId(item.id);
    setEvidenceType(item.evidence_type);
    setRequirementLabel(item.requirement_label);
    setFileId(item.required_file_id || '');
    setApprovalId(item.approval_id || '');
    setPlatform(item.required_platform || '');
    setBookFormat(item.required_book_format || 'ebook');
    setMilestone(item.required_distribution_status || 'live');
    setDistributionId(item.distribution_record_id || '');
    setMessage('');
    setFailed(false);
  }

  async function handleSubmit(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (disabled) return;

    const label = requirementLabel.trim();

    if (!label || label.length > 250) {
      setFailed(true);
      setMessage('Enter a valid requirement label.');
      return;
    }

    if (
      evidenceType === 'author_approval' &&
      !fileId
    ) {
      setFailed(true);
      setMessage('Select the required project file.');
      return;
    }

    if (
      evidenceType === 'distribution_verification' &&
      !platform.trim()
    ) {
      setFailed(true);
      setMessage('Enter the required distribution platform.');
      return;
    }

    const formData = new FormData();

    formData.set('project_id', projectId);
    formData.set('service_scope_id', serviceId);
    formData.set(
      'expected_project_updated_at',
      projectUpdatedAt
    );
    formData.set('evidence_id', editingId);
    formData.set('evidence_type', evidenceType);
    formData.set('requirement_label', label);

    formData.set(
      'required_file_id',
      evidenceType === 'author_approval'
        ? fileId
        : ''
    );

    formData.set(
      'approval_id',
      evidenceType === 'author_approval'
        ? approvalId
        : ''
    );

    formData.set(
      'required_platform',
      evidenceType === 'distribution_verification'
        ? platform.trim()
        : ''
    );

    formData.set(
      'required_book_format',
      evidenceType === 'distribution_verification'
        ? bookFormat
        : ''
    );

    formData.set(
      'required_distribution_status',
      evidenceType === 'distribution_verification'
        ? milestone
        : ''
    );

    formData.set(
      'distribution_record_id',
      evidenceType === 'distribution_verification'
        ? distributionId
        : ''
    );

    setSaving(true);
    setMessage('');
    setFailed(false);

    try {
      const result = await saveEvidence(formData);

      setFailed(!result.ok);
      setMessage(result.message);

      if (result.ok) {
        resetForm();
      }

      setRefreshRequired(true);
      router.refresh();
    } catch {
      setFailed(true);
      setRefreshRequired(true);
      setMessage(
        'The operation could not be confirmed. Reload the latest project records before retrying.'
      );
    } finally {
      setSaving(false);
    }
  }

  if (!services.length) {
    return (
      <section className="panel space-y-3">
        <h2>Service Evidence Management</h2>
        <p className="text-sm text-slate-600">
          No registered project services are available.
          Evidence management requires a registered
          service scope.
        </p>
      </section>
    );
  }

  return (
    <section
      id="service-evidence-management"
      className="panel space-y-6"
    >
      <div className="space-y-2">
        <p className="text-xs uppercase tracking-widest text-slate-500">
          Legavora Quality Assurance
        </p>

        <h2>Service Evidence Management</h2>

        <p className="text-sm text-slate-600">
          Register the author approvals and distribution
          requirements that support formal service
          verification.
        </p>
      </div>

      {projectClosed && (
        <p className="rounded-lg border bg-slate-50 p-4 text-sm">
          This project is completed. Evidence records
          are read-only.
        </p>
      )}

      <label className="block space-y-2">
        <span className="font-semibold">
          Select Publishing Service
        </span>

        <select
          value={serviceId}
          onChange={(event) =>
            changeService(event.target.value)
          }
          disabled={saving}
          className="w-full"
        >
          {services.map((service) => (
            <option
              key={service.id}
              value={service.id}
            >
              {format(service.service_code)}
              {' — '}
              {format(service.status)}
            </option>
          ))}
        </select>
      </label>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-lg border p-4">
          <p className="text-sm text-slate-600">
            Registered Requirements
          </p>

          <p className="text-2xl font-semibold">
            {selectedEvidence.length}
          </p>
        </div>

        <div className="rounded-lg border p-4">
          <p className="text-sm text-slate-600">
            Recorded Service Status
          </p>

          <p className="text-lg font-semibold">
            {selectedService
              ? format(selectedService.status)
              : 'Unavailable'}
          </p>
        </div>
      </div>

      <div className="space-y-3">
        <h3 className="font-semibold">
          Registered Evidence Requirements
        </h3>

        {!selectedEvidence.length && (
          <p className="text-sm text-slate-600">
            No supporting evidence requirements have
            been registered for this service.
          </p>
        )}

        {selectedEvidence.map((item) => {
          const validation = evidenceStatuses.find(
            (status) => status.evidence_id === item.id
          );

          const relatedFile = files.find(
            (file) => file.id === item.required_file_id
          );

          const relatedApproval = approvals.find(
            (approval) => approval.id === item.approval_id
          );

          const relatedDistribution =
            distributionRecords.find(
              (record) =>
                record.id === item.distribution_record_id
            );

          return (
            <article
              key={item.id}
              className="rounded-lg border p-5 space-y-3"
            >
              <div className="flex flex-wrap justify-between gap-2">
                <h4 className="font-semibold">
                  {item.requirement_label}
                </h4>

                <span className="text-xs font-semibold">
                  {format(item.evidence_type)}
                </span>
              </div>

              <p className="text-sm">
                <strong>Evidence assessment:</strong>{' '}
                {validation?.validation_result
                  ? format(validation.validation_result)
                  : 'Assessment unavailable'}
              </p>

              {item.evidence_type === 'author_approval' ? (
                <>
                  <p className="text-sm">
                    <strong>Required file:</strong>{' '}
                    {relatedFile?.file_name ||
                      'File unavailable'}
                  </p>

                  {relatedFile && (
                    <p className="text-sm">
                      Version: {relatedFile.version_number}
                    </p>
                  )}

                  <p className="text-sm">
                    <strong>Linked approval:</strong>{' '}
                    {relatedApproval
                      ? `${relatedApproval.label} (${format(
                          relatedApproval.status
                        )})`
                      : item.approval_id
                        ? 'Approval unavailable'
                        : 'Not linked'}
                  </p>
                </>
              ) : (
                <>
                  <p className="text-sm">
                    <strong>Platform:</strong>{' '}
                    {item.required_platform}
                  </p>

                  <p className="text-sm">
                    <strong>Book format:</strong>{' '}
                    {format(
                      item.required_book_format || 'unknown'
                    )}
                  </p>

                  <p className="text-sm">
                    <strong>Required milestone:</strong>{' '}
                    {format(
                      item.required_distribution_status ||
                        'unknown'
                    )}
                  </p>

                  <p className="text-sm">
                    <strong>Linked distribution status:</strong>{' '}
                    {relatedDistribution
                      ? format(relatedDistribution.status)
                      : item.distribution_record_id
                        ? 'Record unavailable'
                        : 'Not linked'}
                  </p>
                </>
              )}

              {!projectClosed && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => editEvidence(item)}
                  className="rounded-lg border px-4 py-2 text-sm font-semibold"
                >
                  Update Evidence
                </button>
              )}
            </article>
          );
        })}
      </div>

      {!projectClosed && (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border p-5 space-y-5"
        >
          <h3 className="font-semibold">
            {editingId
              ? 'Update Evidence Requirement'
              : 'Register Evidence Requirement'}
          </h3>

          <fieldset
            disabled={disabled}
            className="space-y-4"
          >
            <label className="block space-y-2">
              <span>Evidence Type</span>

              <select
                value={evidenceType}
                disabled={Boolean(editingId)}
                onChange={(event) => {
                  setEvidenceType(event.target.value);
                  setFileId('');
                  setApprovalId('');
                  setDistributionId('');
                }}
                className="w-full"
              >
                <option value="author_approval">
                  Author Approval
                </option>

                <option value="distribution_verification">
                  Distribution Verification
                </option>
              </select>
            </label>

            <label className="block space-y-2">
              <span>Requirement Label</span>

              <input
                type="text"
                required
                maxLength={250}
                value={requirementLabel}
                onChange={(event) =>
                  setRequirementLabel(event.target.value)
                }
                placeholder="Describe the required evidence"
                className="w-full"
              />
            </label>

            {evidenceType === 'author_approval' ? (
              <>
                <label className="block space-y-2">
                  <span>Required Project File</span>

                  <select
                    required
                    value={fileId}
                    onChange={(event) => {
                      setFileId(event.target.value);
                      setApprovalId('');
                    }}
                    className="w-full"
                  >
                    <option value="">
                      Select a project file
                    </option>

                    {files.map((file) => (
                      <option
                        key={file.id}
                        value={file.id}
                      >
                        {file.file_name}
                        {' — Version '}
                        {file.version_number}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-2">
                  <span>Link Author Approval</span>

                  <select
                    value={approvalId}
                    onChange={(event) =>
                      setApprovalId(event.target.value)
                    }
                    className="w-full"
                  >
                    <option value="">
                      Not linked yet
                    </option>

                    {matchingApprovals.map((approval) => (
                      <option
                        key={approval.id}
                        value={approval.id}
                      >
                        {approval.label}
                        {' — '}
                        {format(approval.status)}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            ) : (
              <>
                <label className="block space-y-2">
                  <span>Required Distribution Platform</span>

                  <input
                    type="text"
                    required
                    maxLength={150}
                    disabled={Boolean(editingId)}
                    value={platform}
                    onChange={(event) => {
                      setPlatform(event.target.value);
                      setDistributionId('');
                    }}
                    placeholder="Amazon KDP, IngramSpark..."
                    className="w-full"
                  />
                </label>

                <label className="block space-y-2">
                  <span>Required Book Format</span>

                  <select
                    value={bookFormat}
                    disabled={Boolean(editingId)}
                    onChange={(event) => {
                      setBookFormat(event.target.value);
                      setDistributionId('');
                    }}
                    className="w-full"
                  >
                    {bookFormats.map((item) => (
                      <option key={item} value={item}>
                        {format(item)}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-2">
                  <span>Required Distribution Milestone</span>

                  <select
                    value={milestone}
                    disabled={Boolean(editingId)}
                    onChange={(event) =>
                      setMilestone(event.target.value)
                    }
                    className="w-full"
                  >
                    {distributionMilestones.map((item) => (
                      <option key={item} value={item}>
                        {format(item)}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-2">
                  <span>Link Distribution Record</span>

                  <select
                    value={distributionId}
                    onChange={(event) =>
                      setDistributionId(event.target.value)
                    }
                    className="w-full"
                  >
                    <option value="">
                      Not linked yet
                    </option>

                    {matchingDistributionRecords.map(
                      (record) => (
                        <option
                          key={record.id}
                          value={record.id}
                        >
                          {record.platform}
                          {' — '}
                          {format(record.status)}
                        </option>
                      )
                    )}
                  </select>
                </label>
              </>
            )}

            <p className="rounded-lg border bg-slate-50 p-3 text-xs text-slate-600">
              Changing evidence associated with a completed
              service may invalidate its current verification.
              All requirements must be satisfied before
              formal service completion.
            </p>

            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                className="btn"
                disabled={disabled}
              >
                {saving
                  ? 'Saving Evidence...'
                  : editingId
                    ? 'Save Evidence Changes'
                    : 'Register Evidence'}
              </button>

              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="rounded-lg border px-4 py-2 text-sm"
                >
                  Cancel Editing
                </button>
              )}
            </div>
          </fieldset>
        </form>
      )}

      {message && (
        <p
          role={failed ? 'alert' : 'status'}
          className={
            failed
              ? 'rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700'
              : 'rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-700'
          }
        >
          {message}
        </p>
      )}

      {refreshRequired && (
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="rounded-lg border px-4 py-2 text-sm font-semibold"
        >
          Reload Latest Evidence Records
        </button>
      )}
    </section>
  );
}
