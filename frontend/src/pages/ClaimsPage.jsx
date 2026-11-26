import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Cpu,
  Eye,
  FileCheck2,
  FilePlus2,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import apiClient, { extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import AnimatedPage from '../components/ui/AnimatedPage';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import EmptyState from '../components/ui/EmptyState';
import Modal from '../components/ui/Modal';
import { SkeletonTable } from '../components/ui/Skeleton';
import SlideOverDrawer from '../components/ui/SlideOverDrawer';
import StatusBadge from '../components/StatusBadge';
import ClaimLifecycleStepper from '../components/widgets/ClaimLifecycleStepper';
import { formatCurrency, getTodayLocalIso } from '../utils/formatters';

export default function ClaimsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const isAdmin = user?.role === 'ADMIN';

  const [ownedPolicies, setOwnedPolicies] = useState([]);
  const [showFileModal, setShowFileModal] = useState(Boolean(searchParams.get('policyNumber')));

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
  const [confirmDecisionOpen, setConfirmDecisionOpen] = useState(false);

  const [loadingList, setLoadingList] = useState(true);
  const [submittingClaim, setSubmittingClaim] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [processingAction, setProcessingAction] = useState(false);
  const [error, setError] = useState('');
  const [modalError, setModalError] = useState('');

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
      const msg = extractErrorMessage(err, 'Unable to load claims.');
      setError(msg);
      toast.error(msg);
    } finally {
      setLoadingList(false);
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

  const loadClaimDetail = async (claimNumber) => {
    setLoadingDetail(true);
    try {
      const res = await apiClient.get(`/claims/${encodeURIComponent(claimNumber)}`);
      syncSelectedClaim(res.data);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Unable to load claim details.'));
    } finally {
      setLoadingDetail(false);
    }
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
          const msg = extractErrorMessage(err, 'Unable to initialize claims workspace.');
          setError(msg);
          toast.error(msg);
        }
      }
    }
    init();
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
    setModalError('');

    if (!policyNumber.trim()) {
      setModalError('Policy Identifier is required.');
      return;
    }
    if (!claimDate) {
      setModalError('Claim Date is required.');
      return;
    }
    if (!claimAmount || Number(claimAmount) <= 0) {
      setModalError('Claim Amount must be greater than zero.');
      return;
    }
    if (!claimDescription.trim()) {
      setModalError('Claim Description is required.');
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
      toast.success(
        `Claim ${res.data.claimNumber} submitted (${res.data.claimStatus.replace(/_/g, ' ')}).`,
        'Claim Registered'
      );
      setClaimAmount('');
      setClaimDescription('');
      setShowFileModal(false);
      syncSelectedClaim(res.data);
      await loadClaims(0);
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to submit insurance claim.');
      setModalError(msg);
      toast.error(msg, 'Submission Failed');
    } finally {
      setSubmittingClaim(false);
    }
  };

  const handleReassess = async () => {
    if (!selectedClaim) return;
    setProcessingAction(true);
    try {
      const res = await apiClient.post(
        `/claims/${encodeURIComponent(selectedClaim.claimNumber)}/assess`
      );
      syncSelectedClaim(res.data);
      toast.success(`Re-ran compliance and AI assessment for ${res.data.claimNumber}.`, 'Assessment Updated');
      await loadClaims(page);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Unable to re-assess claim.'));
    } finally {
      setProcessingAction(false);
    }
  };

  const handleUpdateDocuments = async (e) => {
    e.preventDefault();
    if (!selectedClaim) return;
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
      toast.success(`Updated document verification for ${res.data.claimNumber}.`, 'Documents Updated');
      await loadClaims(page);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Unable to update supporting document verification.'));
    } finally {
      setProcessingAction(false);
    }
  };

  const executeRecordDecision = async () => {
    if (!selectedClaim) return;
    setProcessingAction(true);
    try {
      const res = await apiClient.post(
        `/claims/${encodeURIComponent(selectedClaim.claimNumber)}/decision`,
        {
          finalStatus: decisionStatus,
          decisionReasons: decisionReasons.trim(),
        }
      );
      setConfirmDecisionOpen(false);
      syncSelectedClaim(res.data);
      toast.success(
        `Recorded decision ${res.data.claimStatus.replace(/_/g, ' ')} for ${res.data.claimNumber}.`,
        'Decision Recorded'
      );
      await loadClaims(page);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Unable to record claim decision.'));
    } finally {
      setProcessingAction(false);
    }
  };

  const handleDecisionFormSubmit = (e) => {
    e.preventDefault();
    if (!selectedClaim) return;
    if (decisionStatus === 'APPROVED' || decisionStatus === 'REJECTED') {
      setConfirmDecisionOpen(true);
    } else {
      executeRecordDecision();
    }
  };

  const latestAssessment = selectedClaim?.latestAssessment;
  const isApproved = selectedClaim?.claimStatus === 'APPROVED';
  const approvalAllowed = Boolean(latestAssessment?.deterministicEligible);

  const claimSumRatio =
    selectedClaim && Number(selectedClaim.sumInsured) > 0
      ? Math.min(100, Math.round((Number(selectedClaim.claimAmount) / Number(selectedClaim.sumInsured)) * 100))
      : 0;

  return (
    <AnimatedPage>
      <div className="page-header">
        <div>
          <h1>Claims &amp; Compliance Adjudication</h1>
          <p>
            Submit claims, review authoritative compliance gates alongside Spring AI advisory assessments, and manage
            controlled approvals.
          </p>
        </div>
        <div className="actions-row" style={{ marginTop: 0 }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!isAdmin && ownedPolicies.length === 0}
            onClick={() => {
              setModalError('');
              setShowFileModal(true);
            }}
          >
            <FilePlus2 size={16} />
            <span>File New Claim</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          <AlertTriangle size={18} />
          <div className="alert-content">{error}</div>
        </div>
      )}

      {!isAdmin && ownedPolicies.length === 0 && (
        <div className="alert alert-info">
          <div className="alert-content">
            Register an active insurance policy first before submitting a claim.
          </div>
        </div>
      )}

      <section className="card">
        <div className="card-header">
          <div>
            <h2>
              <FileCheck2 size={19} color="var(--brand-primary)" />
              <span>Claims Registry</span>
            </h2>
            <p className="section-subtitle">
              {claimsPage ? `${claimsPage.totalElements} claim(s) matching filter` : 'Loading registry...'}
            </p>
          </div>

          <div className="filter-pill-row">
            {[
              { value: '', label: 'All' },
              { value: 'PENDING_REVIEW', label: 'Pending Review' },
              { value: 'PENDING_DOCUMENTS', label: 'Pending Docs' },
              { value: 'APPROVED', label: 'Approved' },
              { value: 'REJECTED', label: 'Rejected' },
            ].map((tab) => (
              <button
                key={tab.value || 'ALL'}
                type="button"
                className={`filter-pill ${statusFilter === tab.value ? 'active' : ''}`}
                onClick={() => {
                  setStatusFilter(tab.value);
                  loadClaims(0, { status: tab.value });
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadClaims(0);
          }}
          style={{ marginBottom: '1.1rem' }}
        >
          <div className="form-grid" style={{ alignItems: 'end' }}>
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
            <div className="actions-row" style={{ marginTop: 0 }}>
              <button type="submit" className="btn btn-secondary btn-sm" disabled={loadingList}>
                <Search size={14} />
                <span>Filter Claims</span>
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setStatusFilter('');
                  setPolicyFilter('');
                  setClaimFilter('');
                  loadClaims(0, { status: '', policy: '', claim: '' });
                }}
              >
                <RotateCcw size={14} />
                <span>Reset</span>
              </button>
            </div>
          </div>
        </form>

        {loadingList ? (
          <SkeletonTable rows={4} columns={7} />
        ) : !claimsPage || claimsPage.content.length === 0 ? (
          <EmptyState
            compact
            icon={FileCheck2}
            title="No claims match the current filter"
            description="Submit a new insurance claim or clear the status/identifier filters above."
            action={
              (isAdmin || ownedPolicies.length > 0) && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => setShowFileModal(true)}
                >
                  <FilePlus2 size={14} />
                  <span>File New Claim</span>
                </button>
              )
            }
          />
        ) : (
          <>
            <div className="table-wrap desktop-only-table">
              <table>
                <thead>
                  <tr>
                    <th>Claim</th>
                    <th>Policy</th>
                    <th>Customer</th>
                    <th>Claim Date</th>
                    <th>Amount</th>
                    <th>Documents</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {claimsPage.content.map((row) => (
                    <tr
                      key={row.claimId}
                      className={selectedClaim?.claimNumber === row.claimNumber ? 'row-active-highlight' : ''}
                    >
                      <td><span className="id-code">{row.claimNumber}</span></td>
                      <td>
                        <span className="id-code">{row.policyNumber}</span>
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{row.policyName}</div>
                      </td>
                      <td>
                        <div><strong>{row.customerName}</strong></div>
                        <small className="tabular-nums" style={{ color: 'var(--text-muted)' }}>ID: {row.customerId}</small>
                      </td>
                      <td className="tabular-nums">{row.claimDate}</td>
                      <td className="tabular-nums"><strong>{formatCurrency(row.claimAmount)}</strong></td>
                      <td>
                        <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                          <StatusBadge value={row.documentStatus} />
                          <StatusBadge value={row.documentVerified ? 'VERIFIED' : 'UNVERIFIED'} />
                        </div>
                      </td>
                      <td><StatusBadge value={row.claimStatus} /></td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => loadClaimDetail(row.claimNumber)}
                        >
                          <Eye size={14} />
                          <span>Inspect</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mobile-only-cards">
              {claimsPage.content.map((row) => (
                <div key={row.claimId} className="mobile-data-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                    <div>
                      <span className="id-code">{row.claimNumber}</span>
                      <div style={{ fontWeight: 700 }}>{row.policyName}</div>
                    </div>
                    <StatusBadge value={row.claimStatus} />
                  </div>
                  <div className="mobile-data-grid tabular-nums">
                    <div>
                      <span style={{ color: 'var(--text-muted)', display: 'block' }}>Amount</span>
                      <strong>{formatCurrency(row.claimAmount)}</strong>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted)', display: 'block' }}>Date</span>
                      <strong>{row.claimDate}</strong>
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                    <StatusBadge value={row.documentVerified ? 'VERIFIED' : 'UNVERIFIED'} />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => loadClaimDetail(row.claimNumber)}
                    >
                      <Eye size={14} />
                      <span>Inspect</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {claimsPage.totalElements > 0 && (
              <div className="pagination-bar">
                <span className="tabular-nums">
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

      {/* File New Claim Modal */}
      <Modal
        open={showFileModal}
        onClose={submittingClaim ? undefined : () => setShowFileModal(false)}
        closeOnBackdrop={!submittingClaim}
        size="lg"
        title={
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
            <FilePlus2 size={19} color="var(--brand-primary)" />
            <span>Register New Insurance Claim</span>
          </span>
        }
        subtitle="Claim Identifier (CLM-YYYY-XXXX) is auto-generated and immediately evaluated against policy compliance rules."
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={submittingClaim}
              onClick={() => setShowFileModal(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="file-claim-modal-form"
              className="btn btn-primary"
              disabled={submittingClaim || (!isAdmin && ownedPolicies.length === 0)}
            >
              {submittingClaim ? 'Submitting & Assessing...' : 'Submit Claim'}
            </button>
          </>
        }
      >
        {modalError && (
          <div className="alert alert-error" role="alert">
            <AlertTriangle size={17} />
            <div className="alert-content">{modalError}</div>
          </div>
        )}
        <form id="file-claim-modal-form" onSubmit={handleSubmitClaim} noValidate>
          <div className="form-grid">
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
                <div style={{ display: 'flex', gap: '0.45rem' }}>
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
              <label htmlFor="claim-customer-id">Policyholder</label>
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
                className={amountExceedsSumInsured ? 'field-invalid' : ''}
                value={claimAmount}
                onChange={(e) => setClaimAmount(e.target.value)}
              />
              {selectedOwnedPolicy && (
                <small className="field-hint-text tabular-nums">
                  Sum Insured: {formatCurrency(selectedOwnedPolicy.sumInsured)} ({selectedOwnedPolicy.startDate} to{' '}
                  {selectedOwnedPolicy.maturityDate})
                </small>
              )}
              {amountExceedsSumInsured && (
                <small className="field-error-text">
                  Exceeds sum insured — deterministic approval gates will block approval.
                </small>
              )}
            </div>

            <div className="form-field full-width">
              <label htmlFor="claim-description">Claim Description *</label>
              <textarea
                id="claim-description"
                rows={3}
                maxLength={2000}
                placeholder="Describe the claim event, hospitalization, or covered incident..."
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
              <small className="field-hint-text">
                Document availability and operations verification status are tracked for adjudication.
              </small>
            </div>
          </div>
        </form>
      </Modal>

      {/* Slide-Over Claim Assessment & Adjudication Drawer */}
      <SlideOverDrawer
        open={Boolean(selectedClaim || loadingDetail)}
        onClose={() => setSelectedClaim(null)}
        title={selectedClaim ? `Claim ${selectedClaim.claimNumber}` : 'Loading Claim...'}
        subtitle={
          selectedClaim
            ? `Policy ${selectedClaim.policyNumber} (${selectedClaim.policyName}) · Holder: ${selectedClaim.customerName}`
            : ''
        }
        headerBadge={selectedClaim && <StatusBadge value={selectedClaim.claimStatus} />}
        footer={
          selectedClaim && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleReassess}
                disabled={processingAction}
              >
                <RefreshCw size={15} />
                <span>Re-run Assessment</span>
              </button>
              <button type="button" className="btn btn-primary" onClick={() => setSelectedClaim(null)}>
                Close
              </button>
            </>
          )
        }
      >
        {loadingDetail ? (
          <SkeletonTable rows={5} columns={3} />
        ) : (
          selectedClaim && (
            <div style={{ display: 'grid', gap: '1.1rem' }}>
              <ClaimLifecycleStepper claim={selectedClaim} />

              <div className="policy-card-meta-grid">
                <div>
                  <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Claim Date</span>
                  <strong className="tabular-nums">{selectedClaim.claimDate}</strong>
                  <div className="tabular-nums" style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    Coverage: {selectedClaim.policyStartDate} → {selectedClaim.policyMaturityDate}
                  </div>
                </div>
                <div>
                  <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Claim Amount</span>
                  <strong className="tabular-nums" style={{ fontSize: '1.05rem' }}>
                    {formatCurrency(selectedClaim.claimAmount)}
                  </strong>
                  <div className="tabular-nums" style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    Sum Insured: {formatCurrency(selectedClaim.sumInsured)} ({claimSumRatio}%)
                  </div>
                </div>
                <div>
                  <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Policy Status</span>
                  <div style={{ marginTop: '0.2rem' }}>
                    <StatusBadge value={selectedClaim.policyStatus} />
                  </div>
                </div>
                <div>
                  <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Documents</span>
                  <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap', marginTop: '0.2rem' }}>
                    <StatusBadge value={selectedClaim.documentStatus} />
                    <StatusBadge value={selectedClaim.documentVerified ? 'VERIFIED' : 'UNVERIFIED'} />
                  </div>
                </div>
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', marginBottom: '0.3rem' }}>
                  <span style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>Sum Insured Utilization</span>
                  <span className="tabular-nums" style={{ fontWeight: 700 }}>{claimSumRatio}%</span>
                </div>
                <div className="progress-track" style={{ height: '8px' }}>
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${claimSumRatio}%` }}
                    transition={{ type: 'spring', stiffness: 240, damping: 26 }}
                    style={{
                      background:
                        Number(selectedClaim.claimAmount) > Number(selectedClaim.sumInsured)
                          ? 'var(--danger)'
                          : 'var(--brand-primary)',
                    }}
                  />
                </div>
              </div>

              <div className="sub-panel">
                <h3>Claim Description</h3>
                <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                  {selectedClaim.claimDescription}
                </p>
              </div>

              {/* Authoritative Deterministic Business Rules */}
              <div className="panel-deterministic">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.7rem', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.96rem' }}>
                    <ShieldCheck size={17} color="var(--brand-primary)" />
                    <span>Deterministic Business Validations</span>
                  </h3>
                  <span className="badge badge-neutral">Authoritative Gate</span>
                </div>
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
                    <p style={{ marginTop: '0.75rem', marginBottom: 0, fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                      <strong>Rule Summary:</strong> {latestAssessment.validationReasons}
                    </p>
                  </>
                ) : (
                  <p style={{ margin: 0, color: 'var(--text-muted)' }}>No assessment recorded yet.</p>
                )}
              </div>

              {/* Spring AI Advisory Summary */}
              <div className="panel-ai-advisory">
                <div className="card-header" style={{ marginBottom: '0.55rem' }}>
                  <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.96rem' }}>
                    <Bot size={17} color="var(--ai-accent)" />
                    <span>Spring AI Advisory Summary</span>
                  </h3>
                  {latestAssessment && (
                    <span className={`badge ${latestAssessment.aiFallbackUsed ? 'badge-warning' : 'badge-ai'}`}>
                      <Cpu size={12} />
                      <span>{latestAssessment.aiFallbackUsed ? 'Deterministic Fallback' : 'Live AI Tool-Calling'}</span>
                    </span>
                  )}
                </div>
                {latestAssessment ? (
                  <>
                    <p style={{ marginTop: 0, fontSize: '0.88rem', color: 'var(--text-primary)' }}>
                      {latestAssessment.aiSummary}
                    </p>
                    <small style={{ color: 'var(--text-secondary)', display: 'block' }}>
                      Model: <span className="id-code">{latestAssessment.modelName}</span> ({latestAssessment.modelVersion} /{' '}
                      {latestAssessment.promptVersion})
                    </small>
                    <div style={{ marginTop: '0.6rem', fontSize: '0.8rem', color: 'var(--ai-accent)', fontWeight: 600 }}>
                      Advisory only: AI summaries never override deterministic business-rule approval gates.
                    </div>
                  </>
                ) : (
                  <p style={{ margin: 0, color: 'var(--text-muted)' }}>No AI assessment summary recorded yet.</p>
                )}
              </div>

              {isAdmin && (
                <>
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

                  <form className="sub-panel" onSubmit={handleDecisionFormSubmit}>
                    <h3>Operations: Final Claim Decision</h3>
                    {!approvalAllowed && (
                      <div className="alert alert-error" style={{ fontSize: '0.82rem' }}>
                        <ShieldAlert size={16} />
                        <div className="alert-content">
                          Approval is locked because one or more mandatory deterministic checks failed.
                        </div>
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
                        <CheckCircle2 size={14} />
                        <span>Record Decision</span>
                      </button>
                    </div>
                  </form>
                </>
              )}

              {selectedClaim.decisions && selectedClaim.decisions.length > 0 && (
                <div className="sub-panel">
                  <h3>Claim Decision Audit Log</h3>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Final Status</th>
                          <th>Reasons</th>
                          <th>User ID</th>
                          <th>Timestamp</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedClaim.decisions.map((d) => (
                          <tr key={d.decisionId}>
                            <td><StatusBadge value={d.finalStatus} /></td>
                            <td>{d.decisionReasons}</td>
                            <td><span className="id-code">{d.processingUserId}</span></td>
                            <td className="tabular-nums">{new Date(d.decisionTimestamp).toLocaleString()}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )
        )}
      </SlideOverDrawer>

      {/* Confirmation Dialog for Final Claim Decisions */}
      <ConfirmDialog
        open={confirmDecisionOpen}
        onClose={() => setConfirmDecisionOpen(false)}
        onConfirm={executeRecordDecision}
        title={`Confirm Claim ${decisionStatus === 'APPROVED' ? 'Approval' : 'Rejection'}`}
        message={`Record ${decisionStatus} decision for claim ${selectedClaim?.claimNumber || ''} (${formatCurrency(selectedClaim?.claimAmount || 0)})? This action updates the claim audit log.`}
        confirmLabel={`Confirm ${decisionStatus === 'APPROVED' ? 'Approval' : 'Rejection'}`}
        variant={decisionStatus === 'REJECTED' ? 'danger' : 'warning'}
        loading={processingAction}
      />
    </AnimatedPage>
  );
}
