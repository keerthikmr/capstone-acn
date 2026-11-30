import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  CheckSquare,
  CreditCard,
  Landmark,
  Lock,
  Printer,
  Receipt,
  Search,
  Smartphone,
  Wallet,
} from 'lucide-react';
import apiClient, { extractErrorMessage } from '../api/client';
import { useToast } from '../context/ToastContext';
import AnimatedPage from '../components/ui/AnimatedPage';
import EmptyState from '../components/ui/EmptyState';
import Modal from '../components/ui/Modal';
import { SkeletonCardGrid, SkeletonTable } from '../components/ui/Skeleton';
import Tooltip from '../components/ui/Tooltip';
import StatusBadge from '../components/StatusBadge';
import PaymentProgressBar from '../components/widgets/PaymentProgressBar';
import { formatCurrency, formatTerm, getTodayLocalIso } from '../utils/formatters';

const PAYMENT_METHODS = [
  { value: 'UPI', label: 'UPI', desc: 'GPay, PhonePe, BHIM', icon: Smartphone },
  { value: 'CARD', label: 'Card', desc: 'Debit / Credit Card', icon: CreditCard },
  { value: 'NET_BANKING', label: 'Net Banking', desc: 'All major Indian banks', icon: Landmark },
  { value: 'BANK_TRANSFER', label: 'Bank Transfer', desc: 'NEFT / IMPS / RTGS', icon: Building2 },
];

function roundCurrency(value) {
  return Math.round(value * 100) / 100;
}

function getProjectedInstallmentAmounts(inst, paymentDate) {
  const existingPenalty = Number(inst.penaltyAmount || 0);
  const scheduled = Number(inst.premiumAmount || 0);
  const paid = Number(inst.amountPaid || 0);
  const baseOutstanding = Number(inst.outstandingAmount || 0);
  const effectiveRefDate = paymentDate || getTodayLocalIso();

  const isPastDue = Boolean(
    inst.eligibleForPayment &&
      effectiveRefDate &&
      inst.dueDate &&
      effectiveRefDate > inst.dueDate
  );

  const isPastGrace = Boolean(
    inst.eligibleForPayment &&
      effectiveRefDate &&
      inst.gracePeriodEndDate &&
      effectiveRefDate > inst.gracePeriodEndDate
  );

  const isInGracePeriod = isPastDue && !isPastGrace;
  const unpaidPrincipal = Math.max(0, roundCurrency(scheduled - paid));
  const potentialTenPercentPenalty = roundCurrency(unpaidPrincipal * 0.1);

  if (isPastGrace && existingPenalty === 0) {
    return {
      projectedPenalty: potentialTenPercentPenalty,
      effectivePenalty: roundCurrency(existingPenalty + potentialTenPercentPenalty),
      effectiveOutstanding: roundCurrency(baseOutstanding + potentialTenPercentPenalty),
      potentialTenPercentPenalty,
      isPastDue,
      isInGracePeriod,
      isPastGrace,
    };
  }

  return {
    projectedPenalty: 0,
    effectivePenalty: existingPenalty,
    effectiveOutstanding: baseOutstanding,
    potentialTenPercentPenalty,
    isPastDue,
    isInGracePeriod,
    isPastGrace: isPastGrace || existingPenalty > 0,
  };
}

function getInstallmentSelectionState(installments, selectedInstallments, paymentDate) {
  const stateById = {};
  let blockingInstallment = null;

  for (const inst of installments) {
    if (!inst.eligibleForPayment) {
      stateById[inst.installmentId] = { canSelect: false, blockedBy: null };
      continue;
    }

    const blockedBy = blockingInstallment;
    const canSelect = blockedBy === null;
    stateById[inst.installmentId] = { canSelect, blockedBy };

    const { effectiveOutstanding } = getProjectedInstallmentAmounts(inst, paymentDate);
    const rawAmount = selectedInstallments[inst.installmentId];
    if (rawAmount === undefined) {
      if (blockingInstallment === null) {
        blockingInstallment = inst.installmentNumber;
      }
    } else {
      const entered = Number(rawAmount);
      if (Number.isNaN(entered) || entered + 0.0001 < effectiveOutstanding) {
        if (blockingInstallment === null) {
          blockingInstallment = inst.installmentNumber;
        }
      }
    }
  }

  return stateById;
}

function pruneInvalidSelections(installments, nextSelected, paymentDate) {
  const pruned = { ...nextSelected };
  let allowSubsequent = true;

  for (const inst of installments) {
    if (!inst.eligibleForPayment) continue;

    if (!allowSubsequent) {
      delete pruned[inst.installmentId];
      continue;
    }

    const rawAmount = pruned[inst.installmentId];
    if (rawAmount === undefined) {
      allowSubsequent = false;
      continue;
    }

    const { effectiveOutstanding } = getProjectedInstallmentAmounts(inst, paymentDate);
    const entered = Number(rawAmount);
    if (Number.isNaN(entered) || entered + 0.0001 < effectiveOutstanding) {
      allowSubsequent = false;
    }
  }

  return pruned;
}

function allocateAmountSequentially(installments, totalAmount, paymentDate) {
  let remaining = roundCurrency(totalAmount);
  const selected = {};
  const breakdown = [];

  for (const inst of installments) {
    if (!inst.eligibleForPayment || remaining <= 0) continue;
    const { effectiveOutstanding, effectivePenalty } = getProjectedInstallmentAmounts(inst, paymentDate);
    if (effectiveOutstanding <= 0) continue;

    const applied = roundCurrency(Math.min(remaining, effectiveOutstanding));
    if (applied <= 0) continue;

    selected[inst.installmentId] = applied.toFixed(2);
    const residue = roundCurrency(effectiveOutstanding - applied);
    breakdown.push({
      installmentId: inst.installmentId,
      installmentNumber: inst.installmentNumber,
      billingPeriod: inst.billingPeriod,
      applied,
      penaltyIncluded: effectivePenalty,
      residue,
    });
    remaining = roundCurrency(remaining - applied);
  }

  return { selected, breakdown, unallocated: remaining };
}

export default function PremiumPaymentPage() {
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const initialPolicyNumber = searchParams.get('policyNumber') || '';

  const [ownedPolicies, setOwnedPolicies] = useState([]);
  const [policyNumberInput, setPolicyNumberInput] = useState(initialPolicyNumber);
  const [policyDetails, setPolicyDetails] = useState(null);
  const [selectedInstallments, setSelectedInstallments] = useState({});
  const [amountFirstInput, setAmountFirstInput] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [paymentDate, setPaymentDate] = useState(() => getTodayLocalIso());

  const [showMockGateway, setShowMockGateway] = useState(false);
  const [pendingItems, setPendingItems] = useState([]);
  const [receiptData, setReceiptData] = useState(null);

  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const fetchPolicyDetails = async (policyNumber) => {
    const trimmed = policyNumber.trim();
    if (!trimmed) {
      const msg = 'Please enter a Policy Identifier to look up its installment schedule.';
      setError(msg);
      toast.warning(msg);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get(`/payments/policies/${encodeURIComponent(trimmed)}`);
      setPolicyDetails(res.data);
      setPolicyNumberInput(res.data.policyNumber);
      setSelectedInstallments({});
      setAmountFirstInput('');
      setShowMockGateway(false);
    } catch (err) {
      setPolicyDetails(null);
      const msg = extractErrorMessage(err, 'Policy details could not be retrieved.');
      setError(msg);
      toast.error(msg, 'Lookup Failed');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    async function loadOwned() {
      try {
        const res = await apiClient.get('/dashboard/policies');
        if (active) {
          setOwnedPolicies(res.data || []);
        }
      } catch {
        // Non-blocking quick-pick
      }
    }
    loadOwned();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (initialPolicyNumber) {
      fetchPolicyDetails(initialPolicyNumber);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPolicyNumber]);

  const handleLookup = (e) => {
    e.preventDefault();
    fetchPolicyDetails(policyNumberInput);
  };

  const maxPayableForDate = useMemo(() => {
    if (!policyDetails) return 0;
    return roundCurrency(
      policyDetails.installments
        .filter((inst) => inst.eligibleForPayment)
        .reduce((sum, inst) => sum + getProjectedInstallmentAmounts(inst, paymentDate).effectiveOutstanding, 0)
    );
  }, [policyDetails, paymentDate]);

  const scheduleAlerts = useMemo(() => {
    if (!policyDetails) return { pastGraceCount: 0, inGraceCount: 0, projectedPenaltyTotal: 0 };
    let pastGraceCount = 0;
    let inGraceCount = 0;
    let projectedPenaltyTotal = 0;

    for (const inst of policyDetails.installments) {
      if (!inst.eligibleForPayment) continue;
      const info = getProjectedInstallmentAmounts(inst, paymentDate);
      if (info.isPastGrace) {
        pastGraceCount++;
        projectedPenaltyTotal = roundCurrency(projectedPenaltyTotal + info.effectivePenalty);
      } else if (info.isInGracePeriod) {
        inGraceCount++;
      }
    }
    return { pastGraceCount, inGraceCount, projectedPenaltyTotal };
  }, [policyDetails, paymentDate]);

  const amountFirstError = useMemo(() => {
    if (!amountFirstInput.trim()) return '';
    const num = Number(amountFirstInput);
    if (Number.isNaN(num) || num <= 0) {
      return 'Entered payment amount must be greater than zero.';
    }
    if (num > maxPayableForDate + 0.0001) {
      return `Entered amount (${formatCurrency(num)}) exceeds total remaining policy balance (${formatCurrency(maxPayableForDate)}).`;
    }
    return '';
  }, [amountFirstInput, maxPayableForDate]);

  const amountFirstAllocation = useMemo(() => {
    if (!policyDetails || !amountFirstInput.trim() || amountFirstError) return null;
    const num = Number(amountFirstInput);
    if (Number.isNaN(num) || num <= 0) return null;
    return allocateAmountSequentially(policyDetails.installments, num, paymentDate);
  }, [policyDetails, amountFirstInput, amountFirstError, paymentDate]);

  const selectionStateById = policyDetails
    ? getInstallmentSelectionState(policyDetails.installments, selectedInstallments, paymentDate)
    : {};

  const handleAmountFirstChange = (rawVal) => {
    setAmountFirstInput(rawVal);
    setError('');
    if (!policyDetails || !rawVal.trim()) {
      setSelectedInstallments({});
      return;
    }
    const num = Number(rawVal);
    if (Number.isNaN(num) || num <= 0 || num > maxPayableForDate + 0.0001) {
      setSelectedInstallments({});
      return;
    }
    const { selected } = allocateAmountSequentially(policyDetails.installments, num, paymentDate);
    setSelectedInstallments(selected);
  };

  const handleSelectAllEligible = () => {
    if (!policyDetails || maxPayableForDate <= 0) return;
    const allSelected = {};
    for (const inst of policyDetails.installments) {
      if (!inst.eligibleForPayment) continue;
      const { effectiveOutstanding } = getProjectedInstallmentAmounts(inst, paymentDate);
      if (effectiveOutstanding > 0) {
        allSelected[inst.installmentId] = effectiveOutstanding.toFixed(2);
      }
    }
    setAmountFirstInput(String(maxPayableForDate));
    setSelectedInstallments(allSelected);
    setError('');
  };

  const toggleInstallment = (inst) => {
    const state = selectionStateById[inst.installmentId];
    const isCurrentlySelected = selectedInstallments[inst.installmentId] !== undefined;
    if (!isCurrentlySelected && !state?.canSelect) {
      const msg = `Upcoming installment #${state?.blockedBy} must be paid in full before selecting installment #${inst.installmentNumber}.`;
      setError(msg);
      toast.warning(msg, 'Sequential Payment Order');
      return;
    }
    setError('');
    setAmountFirstInput('');
    const { effectiveOutstanding } = getProjectedInstallmentAmounts(inst, paymentDate);
    setSelectedInstallments((prev) => {
      const copy = { ...prev };
      if (copy[inst.installmentId] !== undefined) {
        delete copy[inst.installmentId];
      } else {
        copy[inst.installmentId] = String(effectiveOutstanding);
      }
      return pruneInvalidSelections(policyDetails.installments, copy, paymentDate);
    });
  };

  const handlePaymentDateChange = (nextDate) => {
    setPaymentDate(nextDate);
    if (!policyDetails) return;

    if (amountFirstInput.trim()) {
      const num = Number(amountFirstInput);
      const nextMax = roundCurrency(
        policyDetails.installments
          .filter((inst) => inst.eligibleForPayment)
          .reduce((sum, inst) => sum + getProjectedInstallmentAmounts(inst, nextDate).effectiveOutstanding, 0)
      );
      if (!Number.isNaN(num) && num > 0 && num <= nextMax + 0.0001) {
        const { selected } = allocateAmountSequentially(policyDetails.installments, num, nextDate);
        setSelectedInstallments(selected);
        return;
      }
      setSelectedInstallments({});
      return;
    }

    setSelectedInstallments((prev) => {
      const updated = { ...prev };
      for (const inst of policyDetails.installments) {
        if (updated[inst.installmentId] === undefined) continue;
        const oldEffective = String(getProjectedInstallmentAmounts(inst, paymentDate).effectiveOutstanding);
        const newEffective = String(getProjectedInstallmentAmounts(inst, nextDate).effectiveOutstanding);
        if (updated[inst.installmentId] === oldEffective) {
          updated[inst.installmentId] = newEffective;
        }
      }
      return pruneInvalidSelections(policyDetails.installments, updated, nextDate);
    });
  };

  const updateInstallmentAmount = (installmentId, value) => {
    setAmountFirstInput('');
    setSelectedInstallments((prev) => {
      const updated = {
        ...prev,
        [installmentId]: value,
      };
      return policyDetails
        ? pruneInvalidSelections(policyDetails.installments, updated, paymentDate)
        : updated;
    });
  };

  const selectedTotal = roundCurrency(
    Object.values(selectedInstallments).reduce(
      (sum, val) => sum + (Number(val) > 0 ? Number(val) : 0),
      0
    )
  );

  const handleOpenMockGateway = (e) => {
    e.preventDefault();
    setError('');

    if (policyDetails?.policyStatus === 'LAPSED') {
      const msg = 'Cannot process premium payments for a lapsed policy.';
      setError(msg);
      toast.error(msg);
      return;
    }

    if (amountFirstError) {
      setError(amountFirstError);
      toast.error(amountFirstError);
      return;
    }

    const entries = Object.entries(selectedInstallments);
    if (entries.length === 0) {
      const msg = 'Enter a payment amount or select at least one eligible installment to pay.';
      setError(msg);
      toast.warning(msg);
      return;
    }

    const items = [];
    for (const [idStr, amountStr] of entries) {
      const instId = Number(idStr);
      const amount = Number(amountStr);
      const inst = policyDetails.installments.find((i) => i.installmentId === instId);
      if (!inst || Number.isNaN(amount) || amount <= 0) {
        const msg = 'All entered payment amounts must be greater than zero.';
        setError(msg);
        toast.error(msg);
        return;
      }
      const { effectiveOutstanding, effectivePenalty } = getProjectedInstallmentAmounts(inst, paymentDate);
      if (amount > effectiveOutstanding + 0.0001) {
        const msg = `Entered amount (${formatCurrency(amount)}) exceeds outstanding balance (${formatCurrency(effectiveOutstanding)}) for installment #${inst.installmentNumber}.`;
        setError(msg);
        toast.error(msg);
        return;
      }
      items.push({
        installmentId: instId,
        installmentNumber: inst.installmentNumber,
        billingPeriod: inst.billingPeriod,
        amount: roundCurrency(amount),
        penaltyIncluded: effectivePenalty,
        remainingAfterPayment: roundCurrency(effectiveOutstanding - amount),
      });
    }

    if (selectedTotal > maxPayableForDate + 0.0001) {
      const msg = `Total payment (${formatCurrency(selectedTotal)}) cannot exceed total remaining policy balance (${formatCurrency(maxPayableForDate)}).`;
      setError(msg);
      toast.error(msg);
      return;
    }

    items.sort((a, b) => a.installmentNumber - b.installmentNumber);
    setPendingItems(items);
    setShowMockGateway(true);
  };

  const handleConfirmMockPayment = async () => {
    setError('');
    setSubmitting(true);
    try {
      const paidAmountSnapshot = selectedTotal;
      const res = await apiClient.post('/payments', {
        policyNumber: policyDetails.policyNumber,
        paymentMethod,
        paymentDate: paymentDate || null,
        installments: pendingItems.map((item) => ({
          installmentId: item.installmentId,
          amount: item.amount,
        })),
      });
      const txList = res.data.transactions || [];
      const txRefs = txList.map((t) => t.transactionReference).join(', ');
      setPolicyDetails(res.data.updatedPolicyDetails);
      setSelectedInstallments({});
      setAmountFirstInput('');
      setPendingItems([]);
      setShowMockGateway(false);
      setReceiptData({
        policyNumber: res.data.updatedPolicyDetails.policyNumber,
        policyName: res.data.updatedPolicyDetails.policyName,
        customerName: res.data.updatedPolicyDetails.customerName,
        paymentMethod,
        paymentDate,
        totalPaid: paidAmountSnapshot,
        transactions: txList,
        message: res.data.message,
      });
      toast.success(
        txRefs ? `${res.data.message} Ref: ${txRefs}` : res.data.message,
        'Payment Confirmed'
      );
    } catch (err) {
      setShowMockGateway(false);
      const msg = extractErrorMessage(err, 'Payment processing failed.');
      setError(msg);
      toast.error(msg, 'Payment Failed');
    } finally {
      setSubmitting(false);
    }
  };

  const isPolicyCancelled = policyDetails?.policyStatus === 'LAPSED';

  return (
    <AnimatedPage>
      <div className="page-header">
        <div>
          <h1>Premium Payment Management</h1>
          <p>
            Select an owned policy or look up a Policy Identifier to view due dates, grace periods, late-fee
            breakdowns, and settle installments sequentially.
          </p>
        </div>
      </div>

      <section className="card">
        <form onSubmit={handleLookup} className="form-grid" style={{ alignItems: 'end' }}>
          <div className="form-field">
            <label htmlFor="policy-lookup">Policy Identifier</label>
            <div className="input-wrap">
              <span className="input-icon-left">
                <Search size={16} />
              </span>
              <input
                id="policy-lookup"
                type="text"
                className="has-left-icon"
                placeholder="e.g., HDP-2026-0001"
                value={policyNumberInput}
                onChange={(e) => setPolicyNumberInput(e.target.value)}
              />
            </div>
          </div>
          <div>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              <Search size={16} />
              <span>{loading ? 'Loading...' : 'Load Policy Schedule'}</span>
            </button>
          </div>
        </form>

        {ownedPolicies.length > 0 && (
          <div style={{ marginTop: '1rem', paddingTop: '0.9rem', borderTop: '1px solid var(--border-subtle)' }}>
            <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.45rem' }}>
              Quick-pick from your policies
            </div>
            <div className="filter-pill-row">
              {ownedPolicies.map((p) => (
                <button
                  key={p.policyId}
                  type="button"
                  className={`filter-pill ${policyDetails?.policyNumber === p.policyNumber ? 'active' : ''}`}
                  onClick={() => fetchPolicyDetails(p.policyNumber)}
                >
                  <span className="id-code">{p.policyNumber}</span>
                  <span>· {p.policyName}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {error && (
        <div className="alert alert-error" role="alert">
          <AlertTriangle size={18} />
          <div className="alert-content">{error}</div>
        </div>
      )}

      {loading && (
        <div className="card">
          <SkeletonCardGrid count={4} />
          <SkeletonTable rows={4} columns={6} />
        </div>
      )}

      {!loading && !policyDetails && (
        <section className="card">
          <EmptyState
            icon={Wallet}
            title="Load a policy to manage installments"
            description="Choose one of your account policies above or enter any Policy Identifier to inspect due dates, grace periods, and process payments."
          />
        </section>
      )}

      {!loading && policyDetails && (
        <>
          <section className="card">
            <div className="card-header">
              <div>
                <h2>
                  Policy Overview · <span className="id-code">{policyDetails.policyNumber}</span>
                </h2>
                <p className="section-subtitle">
                  {policyDetails.customerName} · {policyDetails.policyName} · {formatTerm(policyDetails.policyTermYears)}
                </p>
              </div>
              <StatusBadge value={policyDetails.fullyPaid ? 'FULLY_PAID' : policyDetails.policyStatus} />
            </div>

            <div className="stats-grid" style={{ marginBottom: 0 }}>
              <div className="stat-card">
                <div className="stat-label">Coverage Term</div>
                <div style={{ fontSize: '0.9rem', marginTop: '0.15rem' }} className="tabular-nums">
                  <div><strong>Start:</strong> {policyDetails.policyStartDate}</div>
                  <div><strong>Maturity:</strong> {policyDetails.policyMaturityDate}</div>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-label">Total Premium Payable</div>
                <div className="stat-value">{formatCurrency(policyDetails.totalPremiumPayable)}</div>
                {Number(policyDetails.totalPenaltyAmount) > 0 && (
                  <small style={{ color: 'var(--danger)', fontWeight: 600 }}>
                    + {formatCurrency(policyDetails.totalPenaltyAmount)} late penalty
                  </small>
                )}
              </div>

              <div className="stat-card">
                <div className="stat-label">Total Premium Paid</div>
                <div className="stat-value" style={{ color: 'var(--success)' }}>
                  {formatCurrency(policyDetails.totalPremiumPaid)}
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-label">Remaining Balance</div>
                <div className="stat-value" style={{ color: 'var(--brand-primary-dark)' }}>
                  {formatCurrency(policyDetails.totalRemainingAmount)}
                </div>
                {maxPayableForDate > Number(policyDetails.totalRemainingAmount) && (
                  <small style={{ color: 'var(--danger)', fontWeight: 600 }} className="tabular-nums">
                    On {paymentDate}: {formatCurrency(maxPayableForDate)} (incl. 10% late fee)
                  </small>
                )}
              </div>
            </div>

            <PaymentProgressBar
              totalPayable={policyDetails.totalPremiumPayable}
              totalPaid={policyDetails.totalPremiumPaid}
              totalPenalty={policyDetails.totalPenaltyAmount}
            />
          </section>

          <section className="card">
            <div className="card-header">
              <div>
                <h2 style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                  <span>Installment Schedule &amp; Payment</span>
                  <Tooltip
                    label="Sequential payment rule"
                    content="Installments are settled sequentially. You may pay any partial amount from ₹0.01 up to the outstanding balance, or enter a lump sum to auto-allocate across cycles."
                  />
                </h2>
                <p className="section-subtitle">
                  As of payment date <strong className="tabular-nums">{paymentDate}</strong>
                </p>
              </div>
              {maxPayableForDate > 0 && !isPolicyCancelled && (
                <span className="badge badge-info tabular-nums">
                  Max Payable: {formatCurrency(maxPayableForDate)}
                </span>
              )}
            </div>

            {isPolicyCancelled && (
              <div className="alert alert-error">
                <AlertTriangle size={18} />
                <div className="alert-content">
                  This policy has been cancelled / de-registered. New premium payments are disabled.
                </div>
              </div>
            )}

            {!isPolicyCancelled && scheduleAlerts.pastGraceCount > 0 && (
              <div className="alert alert-error" role="status">
                <AlertTriangle size={18} />
                <div className="alert-content">
                  <strong>Past Grace Period Alert:</strong> {scheduleAlerts.pastGraceCount} installment(s) are past their
                  grace period for payment date <strong>{paymentDate}</strong> and incur a{' '}
                  <strong>10% late penalty</strong> (total penalty:{' '}
                  <strong className="tabular-nums">{formatCurrency(scheduleAlerts.projectedPenaltyTotal)}</strong>).
                </div>
              </div>
            )}

            {!isPolicyCancelled && scheduleAlerts.inGraceCount > 0 && (
              <div className="alert alert-warning" role="status">
                <AlertTriangle size={18} />
                <div className="alert-content">
                  <strong>Grace Period Notice:</strong> {scheduleAlerts.inGraceCount} installment(s) are past their due
                  date on <strong>{paymentDate}</strong> and inside the 1-month grace window. Pay before the grace end
                  date to avoid a <strong>10% penalty</strong>.
                </div>
              </div>
            )}

            <form onSubmit={handleOpenMockGateway} noValidate>
              {maxPayableForDate > 0 && !isPolicyCancelled && (
                <div className="amount-first-box">
                  <div className="form-grid" style={{ alignItems: 'end' }}>
                    <div className="form-field">
                      <label htmlFor="amount-first-input">
                        Amount-First Payment (Auto-Allocate Sequentially)
                      </label>
                      <input
                        id="amount-first-input"
                        name="amountFirst"
                        type="number"
                        step="0.01"
                        min="0.01"
                        max={maxPayableForDate}
                        placeholder={`Enter ₹0.01 up to ${formatCurrency(maxPayableForDate)}`}
                        value={amountFirstInput}
                        className={amountFirstError ? 'field-invalid' : ''}
                        onChange={(e) => handleAmountFirstChange(e.target.value)}
                      />
                    </div>
                    <div className="actions-row" style={{ marginTop: 0 }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={handleSelectAllEligible}
                      >
                        <CheckSquare size={14} />
                        <span>Select All Eligible ({formatCurrency(maxPayableForDate)})</span>
                      </button>
                      {amountFirstInput && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => handleAmountFirstChange('')}
                        >
                          Clear Amount
                        </button>
                      )}
                    </div>
                  </div>
                  {amountFirstError && (
                    <div className="field-error-text" style={{ marginTop: '0.45rem' }}>
                      {amountFirstError}
                    </div>
                  )}
                  {amountFirstAllocation && amountFirstAllocation.breakdown.length > 0 && (
                    <div className="filter-pill-row" style={{ marginTop: '0.65rem' }}>
                      <strong style={{ fontSize: '0.8rem', color: 'var(--brand-primary-dark)' }}>
                        Auto-Allocation:
                      </strong>
                      {amountFirstAllocation.breakdown.map((b) => (
                        <span key={b.installmentId} className="badge badge-info tabular-nums">
                          #{b.installmentNumber}: {formatCurrency(b.applied)}{' '}
                          {b.residue > 0 ? `(${formatCurrency(b.residue)} left)` : '(Settled)'}
                        </span>
                      ))}
                    </div>
                  )}
                  <small className="field-hint-text" style={{ display: 'block', marginTop: '0.45rem' }}>
                    Partial payments supported from ₹0.01 up to each installment&apos;s outstanding balance, or enter a
                    lump sum above.
                  </small>
                </div>
              )}

              {/* Desktop Installments Table */}
              <div className="table-wrap desktop-only-table">
                <table>
                  <thead>
                    <tr>
                      <th>Select</th>
                      <th>#</th>
                      <th>Period</th>
                      <th>Due &amp; Grace Dates</th>
                      <th>Scheduled</th>
                      <th>Late Fee (10%)</th>
                      <th>Paid</th>
                      <th>Outstanding</th>
                      <th>Status</th>
                      <th>Pay Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {policyDetails.installments.map((inst) => {
                      const isChecked = selectedInstallments[inst.installmentId] !== undefined;
                      const selectionState = selectionStateById[inst.installmentId] || {
                        canSelect: inst.eligibleForPayment,
                        blockedBy: null,
                      };
                      const isCheckboxDisabled =
                        isPolicyCancelled ||
                        !inst.eligibleForPayment ||
                        (!isChecked && !selectionState.canSelect);
                      const {
                        projectedPenalty,
                        effectivePenalty,
                        effectiveOutstanding,
                        potentialTenPercentPenalty,
                        isInGracePeriod,
                        isPastGrace,
                      } = getProjectedInstallmentAmounts(inst, paymentDate);

                      const rowClass = !inst.eligibleForPayment
                        ? ''
                        : isPastGrace
                          ? 'row-past-grace'
                          : isInGracePeriod
                            ? 'row-in-grace'
                            : '';

                      return (
                        <tr key={inst.installmentId} className={rowClass}>
                          <td>
                            <input
                              id={`select-inst-${inst.installmentId}`}
                              name={`selectInst_${inst.installmentId}`}
                              type="checkbox"
                              aria-label={`Select installment ${inst.installmentNumber}`}
                              title={
                                !isChecked && selectionState.blockedBy !== null
                                  ? `Pay installment #${selectionState.blockedBy} first`
                                  : undefined
                              }
                              disabled={isCheckboxDisabled}
                              checked={isChecked}
                              onChange={() => toggleInstallment(inst)}
                              style={{ width: '17px', height: '17px', accentColor: 'var(--brand-primary)' }}
                            />
                          </td>
                          <td className="tabular-nums"><strong>#{inst.installmentNumber}</strong></td>
                          <td className="tabular-nums" style={{ whiteSpace: 'nowrap' }}>{inst.billingPeriod}</td>
                          <td className="tabular-nums">
                            <div>Due: <strong>{inst.dueDate}</strong></div>
                            <div style={{ fontSize: '0.77rem', color: 'var(--text-muted)' }}>
                              Grace: {inst.gracePeriodEndDate}
                            </div>
                            {isInGracePeriod && (
                              <small style={{ color: 'var(--warning)', fontWeight: 600, display: 'block' }}>
                                Avoid {formatCurrency(potentialTenPercentPenalty)} fee
                              </small>
                            )}
                            {isPastGrace && inst.eligibleForPayment && (
                              <small style={{ color: 'var(--danger)', fontWeight: 600, display: 'block' }}>
                                Grace expired
                              </small>
                            )}
                          </td>
                          <td className="tabular-nums">{formatCurrency(inst.premiumAmount)}</td>
                          <td className="tabular-nums">
                            <span
                              style={{
                                color: effectivePenalty > 0 ? 'var(--danger)' : undefined,
                                fontWeight: effectivePenalty > 0 ? 700 : undefined,
                              }}
                            >
                              {formatCurrency(effectivePenalty)}
                            </span>
                            {projectedPenalty > 0 && (
                              <div style={{ fontSize: '0.73rem', color: 'var(--danger)' }}>
                                +10% on {paymentDate}
                              </div>
                            )}
                          </td>
                          <td className="tabular-nums">{formatCurrency(inst.amountPaid)}</td>
                          <td className="tabular-nums"><strong>{formatCurrency(effectiveOutstanding)}</strong></td>
                          <td>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', alignItems: 'flex-start' }}>
                              <StatusBadge
                                value={isPastGrace && inst.eligibleForPayment ? 'OVERDUE' : inst.paymentStatus}
                              />
                              {isInGracePeriod && <StatusBadge value="IN_GRACE" />}
                              {isPastGrace && inst.eligibleForPayment && <StatusBadge value="PAST_GRACE" />}
                            </div>
                          </td>
                          <td>
                            {inst.eligibleForPayment && !isPolicyCancelled ? (
                              selectionState.blockedBy !== null && !isChecked ? (
                                <span
                                  style={{
                                    color: 'var(--text-muted)',
                                    fontSize: '0.79rem',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '0.3rem',
                                  }}
                                >
                                  <Lock size={13} />
                                  <span>Pay #{selectionState.blockedBy} first</span>
                                </span>
                              ) : (
                                <input
                                  id={`pay-amount-${inst.installmentId}`}
                                  name={`payAmount_${inst.installmentId}`}
                                  type="number"
                                  step="0.01"
                                  min="0.01"
                                  max={effectiveOutstanding}
                                  disabled={!isChecked}
                                  value={isChecked ? selectedInstallments[inst.installmentId] : ''}
                                  placeholder={String(effectiveOutstanding)}
                                  onChange={(e) => updateInstallmentAmount(inst.installmentId, e.target.value)}
                                  className="tabular-nums"
                                  style={{
                                    width: '115px',
                                    padding: '0.38rem 0.55rem',
                                    borderRadius: '8px',
                                    border: '1px solid var(--border-strong)',
                                    background: isChecked ? 'var(--input-bg)' : 'var(--surface-subtle)',
                                    color: 'var(--text-primary)',
                                  }}
                                />
                              )
                            ) : (
                              <span style={{ color: 'var(--text-muted)', fontSize: '0.84rem' }}>
                                {isPolicyCancelled ? 'Lapsed' : 'Settled'}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Installment Cards */}
              <div className="mobile-only-cards">
                {policyDetails.installments.map((inst) => {
                  const isChecked = selectedInstallments[inst.installmentId] !== undefined;
                  const selectionState = selectionStateById[inst.installmentId] || {
                    canSelect: inst.eligibleForPayment,
                    blockedBy: null,
                  };
                  const isCheckboxDisabled =
                    isPolicyCancelled ||
                    !inst.eligibleForPayment ||
                    (!isChecked && !selectionState.canSelect);
                  const {
                    effectivePenalty,
                    effectiveOutstanding,
                    isInGracePeriod,
                    isPastGrace,
                  } = getProjectedInstallmentAmounts(inst, paymentDate);

                  const cardMod = !inst.eligibleForPayment
                    ? ''
                    : isPastGrace
                      ? 'past-grace'
                      : isInGracePeriod
                        ? 'in-grace'
                        : '';

                  return (
                    <div key={inst.installmentId} className={`mobile-data-card ${cardMod}`}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700, whiteSpace: 'nowrap', cursor: isCheckboxDisabled ? 'default' : 'pointer' }}>
                          <input
                            id={`mobile-select-inst-${inst.installmentId}`}
                            name={`mobileSelectInst_${inst.installmentId}`}
                            type="checkbox"
                            disabled={isCheckboxDisabled}
                            checked={isChecked}
                            onChange={() => toggleInstallment(inst)}
                            style={{ width: '17px', height: '17px', accentColor: 'var(--brand-primary)' }}
                          />
                          <span className="tabular-nums">#{inst.installmentNumber} · {inst.billingPeriod}</span>
                        </label>
                        <StatusBadge
                          value={isPastGrace && inst.eligibleForPayment ? 'OVERDUE' : inst.paymentStatus}
                        />
                      </div>

                      <div className="mobile-data-grid tabular-nums">
                        <div>
                          <span style={{ color: 'var(--text-muted)', display: 'block' }}>Due / Grace</span>
                          <strong>{inst.dueDate}</strong>
                          <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>Grace: {inst.gracePeriodEndDate}</div>
                        </div>
                        <div>
                          <span style={{ color: 'var(--text-muted)', display: 'block' }}>Outstanding</span>
                          <strong>{formatCurrency(effectiveOutstanding)}</strong>
                          {effectivePenalty > 0 && (
                            <div style={{ fontSize: '0.73rem', color: 'var(--danger)' }}>
                              Incl. {formatCurrency(effectivePenalty)} penalty
                            </div>
                          )}
                        </div>
                      </div>

                      {inst.eligibleForPayment && !isPolicyCancelled && (
                        <div>
                          {selectionState.blockedBy !== null && !isChecked ? (
                            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                              <Lock size={13} /> Pay #{selectionState.blockedBy} first
                            </span>
                          ) : (
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              max={effectiveOutstanding}
                              disabled={!isChecked}
                              value={isChecked ? selectedInstallments[inst.installmentId] : ''}
                              placeholder={`Pay up to ${formatCurrency(effectiveOutstanding)}`}
                              onChange={(e) => updateInstallmentAmount(inst.installmentId, e.target.value)}
                              className="control-compact tabular-nums"
                              style={{ width: '100%' }}
                            />
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <hr className="surface-divider" />

              {/* Payment Channel & Date Footer */}
              <div style={{ display: 'grid', gap: '1rem' }}>
                <div>
                  <label style={{ fontSize: 'var(--text-meta)', fontWeight: 600, display: 'block', marginBottom: '0.45rem' }}>
                    Payment Channel
                  </label>
                  <div className="channel-grid">
                    {PAYMENT_METHODS.map((m) => {
                      const Icon = m.icon;
                      return (
                        <button
                          key={m.value}
                          type="button"
                          disabled={isPolicyCancelled}
                          className={`option-card ${paymentMethod === m.value ? 'selected' : ''}`}
                          onClick={() => setPaymentMethod(m.value)}
                        >
                          <span className="option-card-title" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                            <Icon size={15} color="var(--brand-primary)" />
                            <span>{m.label}</span>
                          </span>
                          <span className="option-card-sub">{m.desc}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="form-grid" style={{ alignItems: 'end' }}>
                  <div className="form-field">
                    <label htmlFor="pay-date">Effective Payment Date</label>
                    <input
                      id="pay-date"
                      name="paymentDate"
                      type="date"
                      disabled={isPolicyCancelled}
                      value={paymentDate}
                      onChange={(e) => handlePaymentDateChange(e.target.value)}
                    />
                  </div>

                  <div>
                    <button
                      type="submit"
                      className="btn btn-primary btn-lg"
                      style={{ width: '100%' }}
                      disabled={
                        isPolicyCancelled ||
                        submitting ||
                        Boolean(amountFirstError) ||
                        Object.keys(selectedInstallments).length === 0
                      }
                    >
                      <CreditCard size={17} />
                      <span>{`Proceed to Pay (${formatCurrency(selectedTotal)})`}</span>
                    </button>
                  </div>
                </div>
              </div>
            </form>
          </section>

          <section className="card">
            <div className="card-header">
              <h2>
                <Receipt size={18} color="var(--brand-primary)" />
                <span>Premium Payment History</span>
              </h2>
            </div>
            {policyDetails.paymentHistory.length === 0 ? (
              <EmptyState
                compact
                icon={Receipt}
                title="No payment transactions yet"
                description="Completed installment payments and generated TXN references will appear here."
              />
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Receipt #</th>
                      <th>Transaction Reference</th>
                      <th>Installment</th>
                      <th>Payment Date</th>
                      <th>Premium Paid</th>
                      <th>Penalty Paid</th>
                      <th>Channel</th>
                    </tr>
                  </thead>
                  <tbody>
                    {policyDetails.paymentHistory.map((tx) => (
                      <tr key={tx.paymentId}>
                        <td><span className="id-code">{tx.receiptNumber}</span></td>
                        <td><span className="id-code">{tx.transactionReference}</span></td>
                        <td className="tabular-nums">#{tx.installmentNumber}</td>
                        <td className="tabular-nums">{tx.paymentDate}</td>
                        <td className="tabular-nums"><strong>{formatCurrency(tx.premiumPaid)}</strong></td>
                        <td className="tabular-nums">{formatCurrency(tx.penaltyPaid)}</td>
                        <td><span className="badge badge-neutral">{(tx.paymentMethod || 'ONLINE').replace(/_/g, ' ')}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {/* Mock Payment Gateway Checkout Modal */}
      <Modal
        open={Boolean(showMockGateway && policyDetails)}
        onClose={submitting ? undefined : () => setShowMockGateway(false)}
        closeOnBackdrop={!submitting}
        size="lg"
        title="HealthDekho Payment Checkout"
        subtitle="Verify payment method, installment breakdown, and confirm to post transaction."
        headerBadge={<span className="badge badge-info">Simulated Gateway</span>}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={submitting}
              onClick={() => setShowMockGateway(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={submitting}
              onClick={handleConfirmMockPayment}
            >
              <CheckCircle2 size={16} />
              <span>{submitting ? 'Confirming Payment...' : `Confirm Payment (${formatCurrency(selectedTotal)})`}</span>
            </button>
          </>
        }
      >
        {policyDetails && (
          <div style={{ display: 'grid', gap: '1rem' }}>
            <div className="sub-panel">
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.5rem', fontSize: '0.86rem' }}>
                <div><strong>Policy:</strong> <span className="id-code">{policyDetails.policyNumber}</span></div>
                <div><strong>Holder:</strong> {policyDetails.customerName}</div>
                <div><strong>Payment Date:</strong> <span className="tabular-nums">{paymentDate}</span></div>
                <div><strong>Selected Channel:</strong> {paymentMethod.replace(/_/g, ' ')}</div>
              </div>
            </div>

            <div>
              <div style={{ fontSize: '0.82rem', fontWeight: 700, marginBottom: '0.45rem' }}>
                Payment Channel
              </div>
              <div className="channel-grid">
                {PAYMENT_METHODS.map((m) => {
                  const Icon = m.icon;
                  return (
                    <button
                      key={m.value}
                      type="button"
                      className={`option-card ${paymentMethod === m.value ? 'selected' : ''}`}
                      onClick={() => setPaymentMethod(m.value)}
                    >
                      <span className="option-card-title" style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Icon size={15} color="var(--brand-primary)" />
                        <span>{m.label}</span>
                      </span>
                      <span className="option-card-sub">{m.desc}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Installment</th>
                    <th>Period</th>
                    <th>Paying Now</th>
                    <th>Unpaid Residue</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingItems.map((item) => (
                    <tr key={item.installmentId}>
                      <td className="tabular-nums">#{item.installmentNumber}</td>
                      <td>{item.billingPeriod}</td>
                      <td className="tabular-nums">
                        <strong>{formatCurrency(item.amount)}</strong>
                        {item.penaltyIncluded > 0 && (
                          <div style={{ fontSize: '0.74rem', color: 'var(--danger)' }}>
                            Includes {formatCurrency(item.penaltyIncluded)} 10% penalty
                          </div>
                        )}
                      </td>
                      <td className="tabular-nums">
                        {item.remainingAfterPayment > 0 ? (
                          <span style={{ color: 'var(--warning)', fontWeight: 600 }}>
                            {formatCurrency(item.remainingAfterPayment)} remaining
                          </span>
                        ) : (
                          <span style={{ color: 'var(--success)', fontWeight: 600 }}>Settled</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '0.9rem 1.1rem',
                background: 'var(--brand-primary-soft)',
                border: '1px solid var(--brand-primary-border)',
                borderRadius: '10px',
              }}
            >
              <span style={{ fontWeight: 700, color: 'var(--brand-primary-dark)' }}>Total Payable Now</span>
              <strong className="tabular-nums" style={{ fontSize: '1.3rem', color: 'var(--brand-primary-dark)' }}>
                {formatCurrency(selectedTotal)}
              </strong>
            </div>
          </div>
        )}
      </Modal>

      {/* Post-Payment Transaction Receipt Modal */}
      <Modal
        open={Boolean(receiptData)}
        onClose={() => setReceiptData(null)}
        size="md"
        title={
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
            <CheckCircle2 size={21} color="var(--success)" />
            <span>Payment Receipt</span>
          </span>
        }
        subtitle={receiptData?.message}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => window.print()}>
              <Printer size={15} />
              <span>Print / Save Receipt</span>
            </button>
            <button type="button" className="btn btn-primary" onClick={() => setReceiptData(null)}>
              Done
            </button>
          </>
        }
      >
        {receiptData && (
          <div style={{ display: 'grid', gap: '0.9rem' }}>
            <div className="policy-card-meta-grid">
              <div>
                <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Policy</span>
                <span className="id-code">{receiptData.policyNumber}</span>
              </div>
              <div>
                <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Policyholder</span>
                <strong>{receiptData.customerName}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Payment Date</span>
                <strong className="tabular-nums">{receiptData.paymentDate}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Total Paid</span>
                <strong className="tabular-nums" style={{ color: 'var(--success)', fontSize: '1.05rem' }}>
                  {formatCurrency(receiptData.totalPaid)}
                </strong>
              </div>
            </div>

            {receiptData.transactions?.length > 0 && (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Receipt #</th>
                      <th>Transaction Ref</th>
                      <th>Installment</th>
                      <th>Amount</th>
                      <th>Method</th>
                    </tr>
                  </thead>
                  <tbody>
                    {receiptData.transactions.map((tx) => (
                      <tr key={tx.paymentId || tx.transactionReference}>
                        <td><span className="id-code">{tx.receiptNumber}</span></td>
                        <td><span className="id-code">{tx.transactionReference}</span></td>
                        <td className="tabular-nums">#{tx.installmentNumber}</td>
                        <td className="tabular-nums">
                          {formatCurrency(Number(tx.premiumPaid || 0) + Number(tx.penaltyPaid || 0))}
                        </td>
                        <td>{tx.paymentMethod?.replace(/_/g, ' ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Modal>
    </AnimatedPage>
  );
}
