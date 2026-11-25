import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import apiClient, { extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import { formatCurrency, getTodayLocalIso } from '../utils/formatters';

export default function ClaimsPage() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const isAdmin = user?.role === 'ADMIN';

  const [ownedPolicies, setOwnedPolicies] = useState([]);
  const [policyNumber, setPolicyNumber] = useState(searchParams.get('policyNumber') || '');
  const [lookedUpPolicy, setLookedUpPolicy] = useState(null);
  const [claimDate, setClaimDate] = useState(getTodayLocalIso());
  const [claimAmount, setClaimAmount] = useState('');
  const [claimDescription, setClaimDescription] = useState('');
  const [supportingDocumentsAvailable, setSupportingDocumentsAvailable] = useState(true);

  const [claimsPage, setClaimsPage] = useState(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [policyFilter, setPolicyFilter] = useState('');
  const [claimFilter, setClaimFilter] = useState('');
  const [page, setPage] = useState(0);

  const [selectedClaim, setSelectedClaim] = useState(null);
  const [docStatusInput, setDocStatusInput] = useState('AVAILABLE');
  const [docVerifiedInput, setDocVerifiedInput] = useState(false);
  const [decisionStatus, setDecisionStatus] = useState('APPROVED');
  const [decisionReasons, setDecisionReasons] = useState('');

  const [loadingList, setLoadingList] = useState(true);
  const [submittingClaim, setSubmittingClaim] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [processingAction, setProcessingAction] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadClaims = async (targetPage = 0, overrides = {}) => {
    setLoadingList(true);
    try {
      const effectiveStatus = overrides.status !== undefined ? overrides.status : statusFilter;
      const effectivePolicy = overrides.policy !== undefined ? overrides.policy : policyFilter;
      const effectiveClaim = overrides.claim !== undefined ? overrides.claim : claimFilter;

      const params = { page: targetPage, size: 10 };
      if (effectiveStatus) params.claimStatus = effectiveStatus;
      if (effectivePolicy.trim()) params.policyNumber = effectivePolicy.trim();
      if (effectiveClaim.trim()) params.claimNumber = effectiveClaim.trim();

      const res = await apiClient.get('/claims', { params });
      setClaimsPage(res.data);
      setPage(targetPage);
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to load claims.'));
    } finally {
      setLoadingList(false);
    }
  };

  const loadClaimDetail = async (claimNumber) => {
    setLoadingDetail(true);
    try {
      const res = await apiClient.get(`/claims/${encodeURIComponent(claimNumber)}`);
      syncSelectedClaim(res.data);
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to load claim details.'));
    } finally {
      setLoadingDetail(false);
    }
  };

  const syncSelectedClaim = (detail) => {
    setSelectedClaim(detail);
    setDocStatusInput(detail.documentStatus || 'AVAILABLE');
    setDocVerifiedInput(Boolean(detail.documentVerified));
    const eligible = Boolean(detail.latestAssessment?.deterministicEligible);
    setDecisionStatus(eligible ? 'APPROVED' : 'REJECTED');
    setDecisionReasons('');
  };

  const lookupPolicyDetails = async (targetPolicyNumber) => {
    const trimmed = (targetPolicyNumber || '').trim();
    if (!trimmed) {
      setLookedUpPolicy(null);
      return;
    }
    try {
      const res = await apiClient.get(`/payments/policies/${encodeURIComponent(trimmed)}`);
      setLookedUpPolicy({
        policyNumber: res.data.policyNumber,
        policyName: res.data.policyName,
        customerId: res.data.customerId,
        customerName: res.data.customerName,
        startDate: res.data.startDate,
        maturityDate: res.data.maturityDate,
      });
    } catch {
      setLookedUpPolicy(null);
    }
  };

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const [policiesRes] = await Promise.all([
          apiClient.get('/dashboard/policies'),
          loadClaims(0),
        ]);
        if (!active) return;

        setOwnedPolicies(policiesRes.data);
        const queryPolicy = searchParams.get('policyNumber');
        if (queryPolicy) {
          setPolicyNumber(queryPolicy);
          await lookupPolicyDetails(queryPolicy);
        } else if (policiesRes.data.length > 0) {
          setPolicyNumber(policiesRes.data[0].policyNumber);
        }
      } catch (err) {
        if (active) {
          setError(extractErrorMessage(err, 'Unable to initialize claims workspace.'));
        }
      }
    }
    init();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedOwnedPolicy = ownedPolicies.find(
    (p) => p.policyNumber.toUpperCase() === policyNumber.trim().toUpperCase()
  );

  const activePolicyMeta = selectedOwnedPolicy || lookedUpPolicy;
  const amountExceedsSumInsured =
    selectedOwnedPolicy &&
    claimAmount &&
    Number(claimAmount) > Number(selectedOwnedPolicy.sumInsured);

  const handleSubmitClaim = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!policyNumber.trim()) {
      setError('Policy Identifier is required.');
      return;
    }
    if (!claimDate) {
      setError('Claim Date is required.');
      return;
    }
    if (!claimAmount || Number(claimAmount) <= 0) {
      setError('Claim Amount must be greater than zero.');
      return;
    }
    if (!claimDescription.trim()) {
      setError('Claim Description is required.');
      return;
    }

    setSubmittingClaim(true);
    try {
      const res = await apiClient.post('/claims', {
        policyNumber: policyNumber.trim(),
        claimDate,
        claimAmount: Number(claimAmount),
        claimDescription: claimDescription.trim(),
        supportingDocumentsAvailable,
      });
      setSuccess(
        `Claim ${res.data.claimNumber} submitted with status ${res.data.claimStatus.replace(/_/g, ' ')}.`
      );
      setClaimAmount('');
      setClaimDescription('');
      syncSelectedClaim(res.data);
      await loadClaims(0);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to submit insurance claim.'));
    } finally {
      setSubmittingClaim(false);
    }
  };

  const handleReassess = async () => {
    if (!selectedClaim) return;
    setError('');
    setSuccess('');
    setProcessingAction(true);
    try {
      const res = await apiClient.post(
        `/claims/${encodeURIComponent(selectedClaim.claimNumber)}/assess`
      );
      syncSelectedClaim(res.data);
      setSuccess(`Re-ran compliance and AI assessment for ${res.data.claimNumber}.`);
      await loadClaims(page);
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to re-assess claim.'));
    } finally {
      setProcessingAction(false);
    }
  };

  const handleUpdateDocuments = async (e) => {
    e.preventDefault();
    if (!selectedClaim) return;
    setError('');
    setSuccess('');
    setProcessingAction(true);
    try {
      const res = await apiClient.patch(
        `/claims/${encodeURIComponent(selectedClaim.claimNumber)}/documents`,
        {
          documentStatus: docStatusInput,
          documentVerified: docStatusInput === 'AVAILABLE' ? docVerifiedInput : false,
        }
      );
      syncSelectedClaim(res.data);
      setSuccess(`Updated document verification for ${res.data.claimNumber} and refreshed assessment.`);
      await loadClaims(page);
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to update supporting document verification.'));
    } finally {
      setProcessingAction(false);
    }
  };

  const handleRecordDecision = async (e) => {
    e.preventDefault();
    if (!selectedClaim) return;
    setError('');
    setSuccess('');
    setProcessingAction(true);
    try {
      const res = await apiClient.post(
        `/claims/${encodeURIComponent(selectedClaim.claimNumber)}/decision`,
        {
          finalStatus: decisionStatus,
          decisionReasons: decisionReasons.trim(),
        }
      );
      syncSelectedClaim(res.data);
      setSuccess(`Recorded decision ${res.data.claimStatus.replace(/_/g, ' ')} for ${res.data.claimNumber}.`);
      await loadClaims(page);
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to record claim decision.'));
    } finally {
      setProcessingAction(false);
    }
  };

  const latestAssessment = selectedClaim?.latestAssessment;
  const isApproved = selectedClaim?.claimStatus === 'APPROVED';
  const approvalAllowed = Boolean(latestAssessment?.deterministicEligible);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>AI-Assisted Claim Assessment &amp; Approval</h1>
          <p>
            Submit insurance claims, inspect deterministic compliance checks alongside Spring AI tool-calling summaries,
            and manage controlled claim approvals.
          </p>
        </div>
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}
      {success && (
        <div className="alert alert-success" role="status">
          {success}
        </div>
      )}

      <section className="card">
        <div className="card-header">
          <h2>Register New Insurance Claim</h2>
          <span className="badge badge-neutral">Claim ID auto-generated on submit</span>
        </div>

        <form onSubmit={handleSubmitClaim} noValidate>
          <div className="form-grid">
            <div className="form-field">
              <label htmlFor="claim-number-preview">Claim Identifier</label>
              <input
                id="claim-number-preview"
                type="text"
                readOnly
                value="Auto-generated (CLM-YYYY-XXXX)"
              />
            </div>

            <div className="form-field">
              <label htmlFor="claim-policy-number">Policy Identifier *</label>
              {!isAdmin && ownedPolicies.length > 0 ? (
                <select
                  id="claim-policy-number"
                  value={policyNumber}
                  onChange={(e) => setPolicyNumber(e.target.value)}
                >
                  {ownedPolicies.map((p) => (
                    <option key={p.policyId} value={p.policyNumber}>
                      {p.policyNumber} — {p.policyName} ({p.customerName})
                    </option>
                  ))}
                </select>
              ) : (
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <input
                    id="claim-policy-number"
                    type="text"
                    placeholder="e.g., HDP-2026-0002"
                    value={policyNumber}
                    onChange={(e) => setPolicyNumber(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => lookupPolicyDetails(policyNumber)}
                  >
                    Lookup
                  </button>
                </div>
              )}
            </div>

            <div className="form-field">
              <label htmlFor="claim-customer-id">Customer Identifier</label>
              <input
                id="claim-customer-id"
                type="text"
                readOnly
                value={
                  activePolicyMeta
                    ? `#${activePolicyMeta.customerId} — ${activePolicyMeta.customerName}`
                    : 'Select or lookup a policy'
                }
              />
            </div>

            <div className="form-field">
              <label htmlFor="claim-date">Claim Date *</label>
              <input
                id="claim-date"
                type="date"
                value={claimDate}
                onChange={(e) => setClaimDate(e.target.value)}
              />
            </div>

            <div className="form-field">
              <label htmlFor="claim-amount">Claim Amount (INR) *</label>
              <input
                id="claim-amount"
                type="number"
                min="0.01"
                step="0.01"
                placeholder="e.g., 85000.00"
                value={claimAmount}
                onChange={(e) => setClaimAmount(e.target.value)}
              />
              {selectedOwnedPolicy && (
                <small style={{ color: 'var(--text-muted)' }}>
                  Policy Sum Insured: {formatCurrency(selectedOwnedPolicy.sumInsured)} ({selectedOwnedPolicy.startDate} to{' '}
                  {selectedOwnedPolicy.maturityDate})
                </small>
              )}
              {amountExceedsSumInsured && (
                <small style={{ color: 'var(--danger)' }}>
                  Warning: Requested amount exceeds policy sum insured and will fail deterministic approval gates.
                </small>
              )}
            </div>

            <div className="form-field full-width">
              <label htmlFor="claim-description">Claim Description *</label>
              <textarea
                id="claim-description"
                rows={3}
                maxLength={2000}
                placeholder="Describe the claim event, treatment, or covered incident..."
                value={claimDescription}
                onChange={(e) => setClaimDescription(e.target.value)}
              />
            </div>

            <div className="form-field full-width">
              <label className="checkbox-field" htmlFor="claim-docs-available">
                <input
                  id="claim-docs-available"
                  type="checkbox"
                  checked={supportingDocumentsAvailable}
                  onChange={(e) => setSupportingDocumentsAvailable(e.target.checked)}
                />
                <span>Supporting Documents Available</span>
              </label>
              <small style={{ color: 'var(--text-muted)' }}>
                File upload is not required; document availability and operations verification status are tracked for claim adjudication.
              </small>
            </div>
          </div>

          <div className="actions-row">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submittingClaim || (!isAdmin && ownedPolicies.length === 0)}
            >
              {submittingClaim ? 'Submitting & Assessing...' : 'Submit Claim'}
            </button>
            {!isAdmin && ownedPolicies.length === 0 && (
              <span style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                Register an insurance policy first before submitting a claim.
              </span>
            )}
          </div>
        </form>
      </section>

      <section className="card">
        <div className="card-header">
          <h2>Claims Registry</h2>
          <span style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
            {claimsPage ? `${claimsPage.totalElements} claim(s)` : ''}
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadClaims(0);
          }}
          style={{ marginBottom: '1rem' }}
        >
          <div className="form-grid">
            <div className="form-field">
              <label htmlFor="filter-claim-status">Claim Status</label>
              <select
                id="filter-claim-status"
                value={statusFilter}
                onChange={(e) => {
                  const val = e.target.value;
                  setStatusFilter(val);
                  loadClaims(0, { status: val });
                }}
              >
                <option value="">All Statuses</option>
                <option value="PENDING_REVIEW">PENDING REVIEW</option>
                <option value="PENDING_DOCUMENTS">PENDING DOCUMENTS</option>
                <option value="APPROVED">APPROVED</option>
                <option value="REJECTED">REJECTED</option>
              </select>
            </div>
            <div className="form-field">
              <label htmlFor="filter-claim-policy">Policy Identifier</label>
              <input
                id="filter-claim-policy"
                type="text"
                placeholder="Filter by policy number"
                value={policyFilter}
                onChange={(e) => setPolicyFilter(e.target.value)}
              />
            </div>
            <div className="form-field">
              <label htmlFor="filter-claim-number">Claim Identifier</label>
              <input
                id="filter-claim-number"
                type="text"
                placeholder="Filter by claim number"
                value={claimFilter}
                onChange={(e) => setClaimFilter(e.target.value)}
              />
            </div>
          </div>
          <div className="actions-row">
            <button type="submit" className="btn btn-secondary btn-sm" disabled={loadingList}>
              Filter Claims
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setStatusFilter('');
                setPolicyFilter('');
                setClaimFilter('');
                loadClaims(0, { status: '', policy: '', claim: '' });
              }}
            >
              Reset
            </button>
          </div>
        </form>

        {loadingList ? (
          <p>Loading claims...</p>
        ) : !claimsPage || claimsPage.content.length === 0 ? (
          <div className="empty-state">No insurance claims match the current filter.</div>
        ) : (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Claim Identifier</th>
                    <th>Policy Identifier</th>
                    <th>Customer</th>
                    <th>Claim Date</th>
                    <th>Claim Amount</th>
                    <th>Documents</th>
                    <th>Claim Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {claimsPage.content.map((row) => (
                    <tr key={row.claimId}>
                      <td>
                        <strong>{row.claimNumber}</strong>
                      </td>
                      <td>
                        <div>{row.policyNumber}</div>
                        <small style={{ color: 'var(--text-muted)' }}>{row.policyName}</small>
                      </td>
                      <td>
                        <div>{row.customerName}</div>
                        <small style={{ color: 'var(--text-muted)' }}>ID: {row.customerId}</small>
                      </td>
                      <td>{row.claimDate}</td>
                      <td>{formatCurrency(row.claimAmount)}</td>
                      <td>
                        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                          <StatusBadge value={row.documentStatus} />
                          <StatusBadge value={row.documentVerified ? 'VERIFIED' : 'UNVERIFIED'} />
                        </div>
                      </td>
                      <td>
                        <StatusBadge value={row.claimStatus} />
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => loadClaimDetail(row.claimNumber)}
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {claimsPage.totalElements > 0 && (
              <div className="pagination-bar">
                <span>
                  Page {page + 1} of {Math.max(claimsPage.totalPages, 1)}
                </span>
                <div className="actions-row" style={{ marginTop: 0 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={page === 0 || loadingList}
                    onClick={() => loadClaims(page - 1)}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={claimsPage.last || loadingList}
                    onClick={() => loadClaims(page + 1)}
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {loadingDetail && (
        <section className="card">
          <p>Loading claim assessment details...</p>
        </section>
      )}

      {selectedClaim && !loadingDetail && (
        <section className="card" aria-label="Claim Assessment and Decision Details">
          <div className="card-header">
            <div>
              <h2>
                Claim {selectedClaim.claimNumber} — Assessment &amp; Adjudication
              </h2>
              <small style={{ color: 'var(--text-muted)' }}>
                Policy {selectedClaim.policyNumber} ({selectedClaim.policyName}) | Holder #{selectedClaim.customerId}{' '}
                {selectedClaim.customerName} | Submitted {new Date(selectedClaim.submittedAt).toLocaleString()}
              </small>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <StatusBadge value={selectedClaim.claimStatus} />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleReassess}
                disabled={processingAction}
              >
                Re-run Assessment
              </button>
            </div>
          </div>

          <div className="stats-grid" style={{ marginBottom: '1rem' }}>
            <div className="stat-card">
              <div className="stat-label">Claim Date</div>
              <div className="stat-value" style={{ fontSize: '1.1rem' }}>
                {selectedClaim.claimDate}
              </div>
              <small style={{ color: 'var(--text-muted)' }}>
                Coverage: {selectedClaim.policyStartDate} to {selectedClaim.policyMaturityDate}
              </small>
            </div>
            <div className="stat-card">
              <div className="stat-label">Claim Amount</div>
              <div className="stat-value" style={{ fontSize: '1.1rem' }}>
                {formatCurrency(selectedClaim.claimAmount)}
              </div>
              <small style={{ color: 'var(--text-muted)' }}>
                Sum Insured: {formatCurrency(selectedClaim.sumInsured)}
              </small>
            </div>
            <div className="stat-card">
              <div className="stat-label">Policy Status</div>
              <div className="stat-value" style={{ fontSize: '1.1rem' }}>
                <StatusBadge value={selectedClaim.policyStatus} />
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Supporting Documents</div>
              <div className="stat-value" style={{ fontSize: '1.05rem', display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                <StatusBadge value={selectedClaim.documentStatus} />
                <StatusBadge value={selectedClaim.documentVerified ? 'VERIFIED' : 'UNVERIFIED'} />
              </div>
            </div>
          </div>

          <div className="sub-panel" style={{ marginBottom: '1rem' }}>
            <h3>Claim Description</h3>
            <p style={{ margin: 0 }}>{selectedClaim.claimDescription}</p>
          </div>

          <div className="claims-split-grid">
            <div className="sub-panel">
              <h3>Deterministic Business Validations (Authoritative)</h3>
              {latestAssessment ? (
                <>
                  <div className="compliance-list">
                    <div className="compliance-row">
                      <span>Policy Validity on Claim Date</span>
                      <StatusBadge value={latestAssessment.policyValidity} />
                    </div>
                    <div className="compliance-row">
                      <span>Premium Compliance (Due &le; Claim Date)</span>
                      <StatusBadge value={latestAssessment.premiumCompliance} />
                    </div>
                    <div className="compliance-row">
                      <span>Payment Default Check</span>
                      <StatusBadge value={latestAssessment.paymentDefault ? 'DEFAULT_DETECTED' : 'COMPLIANT'} />
                    </div>
                    <div className="compliance-row">
                      <span>Document Verification Gate</span>
                      <StatusBadge value={latestAssessment.documentVerified ? 'VERIFIED' : 'UNVERIFIED'} />
                    </div>
                    <div className="compliance-row">
                      <span>Eligible for Approval</span>
                      <StatusBadge value={latestAssessment.deterministicEligible ? 'APPROVED' : 'REJECTED'} />
                    </div>
                  </div>
                  <p style={{ marginTop: '0.85rem', marginBottom: 0, fontSize: '0.88rem', color: 'var(--text-muted)' }}>
                    <strong>Rule Summary:</strong> {latestAssessment.validationReasons}
                  </p>
                </>
              ) : (
                <p style={{ margin: 0, color: 'var(--text-muted)' }}>No assessment recorded yet.</p>
              )}
            </div>

            <div className="sub-panel">
              <div className="card-header" style={{ marginBottom: '0.6rem' }}>
                <h3 style={{ margin: 0 }}>Spring AI Advisory Summary</h3>
                {latestAssessment && (
                  <span className={`badge ${latestAssessment.aiFallbackUsed ? 'badge-warning' : 'badge-info'}`}>
                    {latestAssessment.aiFallbackUsed ? 'Deterministic Fallback' : 'Live AI Tool-Calling'}
                  </span>
                )}
              </div>
              {latestAssessment ? (
                <>
                  <p style={{ marginTop: 0 }}>{latestAssessment.aiSummary}</p>
                  <small style={{ color: 'var(--text-muted)', display: 'block' }}>
                    Model: <code>{latestAssessment.modelName}</code> ({latestAssessment.modelVersion} /{' '}
                    {latestAssessment.promptVersion})
                  </small>
                  <small style={{ color: 'var(--text-muted)', display: 'block', marginTop: '0.2rem' }}>
                    Assessed At: {new Date(latestAssessment.assessedAt).toLocaleString()}
                  </small>
                  <div className="alert alert-info" style={{ marginTop: '0.75rem', marginBottom: 0, fontSize: '0.84rem' }}>
                    AI summaries are strictly advisory and never override deterministic approval rules or auto-approve claims.
                  </div>
                </>
              ) : (
                <p style={{ margin: 0, color: 'var(--text-muted)' }}>No AI assessment summary recorded yet.</p>
              )}
            </div>
          </div>

          {isAdmin && (
            <div className="claims-split-grid">
              <form className="sub-panel" onSubmit={handleUpdateDocuments}>
                <h3>Operations: Document Verification</h3>
                <div className="form-grid">
                  <div className="form-field">
                    <label htmlFor="doc-status-select">Document Availability</label>
                    <select
                      id="doc-status-select"
                      value={docStatusInput}
                      disabled={isApproved || processingAction}
                      onChange={(e) => {
                        const next = e.target.value;
                        setDocStatusInput(next);
                        if (next !== 'AVAILABLE') {
                          setDocVerifiedInput(false);
                        }
                      }}
                    >
                      <option value="AVAILABLE">AVAILABLE</option>
                      <option value="NOT_AVAILABLE">NOT AVAILABLE</option>
                    </select>
                  </div>
                  <div className="form-field" style={{ justifyContent: 'center' }}>
                    <label className="checkbox-field" htmlFor="doc-verified-checkbox">
                      <input
                        id="doc-verified-checkbox"
                        type="checkbox"
                        checked={docVerifiedInput}
                        disabled={isApproved || docStatusInput !== 'AVAILABLE' || processingAction}
                        onChange={(e) => setDocVerifiedInput(e.target.checked)}
                      />
                      <span>Supporting Documents Verified</span>
                    </label>
                  </div>
                </div>
                <div className="actions-row">
                  <button
                    type="submit"
                    className="btn btn-secondary btn-sm"
                    disabled={isApproved || processingAction}
                  >
                    Save Document Status &amp; Re-assess
                  </button>
                </div>
              </form>

              <form className="sub-panel" onSubmit={handleRecordDecision}>
                <h3>Operations: Final Claim Decision</h3>
                {!approvalAllowed && (
                  <div className="alert alert-error" style={{ fontSize: '0.84rem' }}>
                    Approval is blocked because one or more mandatory deterministic checks failed.
                  </div>
                )}
                <div className="form-grid">
                  <div className="form-field">
                    <label htmlFor="decision-status-select">Final Claim Status</label>
                    <select
                      id="decision-status-select"
                      value={decisionStatus}
                      disabled={processingAction}
                      onChange={(e) => setDecisionStatus(e.target.value)}
                    >
                      <option value="APPROVED" disabled={!approvalAllowed}>
                        APPROVED {!approvalAllowed ? '(Blocked by mandatory rules)' : ''}
                      </option>
                      <option value="REJECTED">REJECTED</option>
                      <option value="PENDING_DOCUMENTS">PENDING DOCUMENTS</option>
                      <option value="PENDING_REVIEW">PENDING REVIEW</option>
                    </select>
                  </div>
                  <div className="form-field full-width">
                    <label htmlFor="decision-reasons-input">Approval / Rejection Reasons</label>
                    <textarea
                      id="decision-reasons-input"
                      rows={2}
                      maxLength={2000}
                      placeholder="Enter formal assessment decision rationale..."
                      value={decisionReasons}
                      onChange={(e) => setDecisionReasons(e.target.value)}
                    />
                  </div>
                </div>
                <div className="actions-row">
                  <button
                    type="submit"
                    className="btn btn-primary btn-sm"
                    disabled={processingAction || (decisionStatus === 'APPROVED' && !approvalAllowed)}
                  >
                    Record Decision
                  </button>
                </div>
              </form>
            </div>
          )}

          {selectedClaim.decisions && selectedClaim.decisions.length > 0 && (
            <div className="sub-panel" style={{ marginTop: '1rem' }}>
              <h3>Claim Decision Audit Log</h3>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Final Status</th>
                      <th>Decision Reasons</th>
                      <th>Processing User ID</th>
                      <th>Decision Timestamp</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedClaim.decisions.map((d) => (
                      <tr key={d.decisionId}>
                        <td>
                          <StatusBadge value={d.finalStatus} />
                        </td>
                        <td>{d.decisionReasons}</td>
                        <td>
                          <code>{d.processingUserId}</code>
                        </td>
                        <td>{new Date(d.decisionTimestamp).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
