import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import apiClient, { extractErrorMessage } from '../api/client';
import StatusBadge from '../components/StatusBadge';
import { formatCurrency, formatTerm, getTodayLocalIso } from '../utils/formatters';

function roundCurrency(value) {
  return Math.round(value * 100) / 100;
}

function getProjectedInstallmentAmounts(inst, paymentDate) {
  const existingPenalty = Number(inst.penaltyAmount || 0);
  const scheduled = Number(inst.scheduledAmount || 0);
  const paid = Number(inst.paidAmount || 0);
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
  const [searchParams] = useSearchParams();
  const initialPolicyNumber = searchParams.get('policyNumber') || '';

  const [policyNumberInput, setPolicyNumberInput] = useState(initialPolicyNumber);
  const [policyDetails, setPolicyDetails] = useState(null);
  const [selectedInstallments, setSelectedInstallments] = useState({});
  const [amountFirstInput, setAmountFirstInput] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [paymentDate, setPaymentDate] = useState(() => getTodayLocalIso());

  const [showMockGateway, setShowMockGateway] = useState(false);
  const [pendingItems, setPendingItems] = useState([]);

  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const fetchPolicyDetails = async (policyNumber) => {
    const trimmed = policyNumber.trim();
    if (!trimmed) {
      setError('Please enter a Policy Identifier to look up its installment schedule.');
      return;
    }
    setLoading(true);
    setError('');
    setSuccessMsg('');
    try {
      const res = await apiClient.get(`/payments/policies/${encodeURIComponent(trimmed)}`);
      setPolicyDetails(res.data);
      setSelectedInstallments({});
      setAmountFirstInput('');
      setShowMockGateway(false);
    } catch (err) {
      setPolicyDetails(null);
      setError(extractErrorMessage(err, 'Policy details could not be retrieved.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialPolicyNumber) {
      fetchPolicyDetails(initialPolicyNumber);
    }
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

  const toggleInstallment = (inst) => {
    const state = selectionStateById[inst.installmentId];
    const isCurrentlySelected = selectedInstallments[inst.installmentId] !== undefined;
    if (!isCurrentlySelected && !state?.canSelect) {
      setError(`Upcoming installment #${state?.blockedBy} must be paid in full before selecting installment #${inst.installmentNumber}.`);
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
    setSuccessMsg('');

    if (policyDetails?.policyStatus === 'CANCELLED') {
      setError('Cannot process premium payments for a cancelled policy.');
      return;
    }

    if (amountFirstError) {
      setError(amountFirstError);
      return;
    }

    const entries = Object.entries(selectedInstallments);
    if (entries.length === 0) {
      setError('Enter a payment amount or select at least one eligible installment to pay.');
      return;
    }

    const items = [];
    for (const [idStr, amountStr] of entries) {
      const instId = Number(idStr);
      const amount = Number(amountStr);
      const inst = policyDetails.installments.find((i) => i.installmentId === instId);
      if (!inst || Number.isNaN(amount) || amount <= 0) {
        setError('All entered payment amounts must be greater than zero.');
        return;
      }
      const { effectiveOutstanding, effectivePenalty } = getProjectedInstallmentAmounts(inst, paymentDate);
      if (amount > effectiveOutstanding + 0.0001) {
        setError(
          `Entered amount (${formatCurrency(amount)}) exceeds outstanding balance (${formatCurrency(effectiveOutstanding)}) for installment #${inst.installmentNumber}.`
        );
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
      setError(
        `Total payment (${formatCurrency(selectedTotal)}) cannot exceed total remaining policy balance (${formatCurrency(maxPayableForDate)}).`
      );
      return;
    }

    items.sort((a, b) => a.installmentNumber - b.installmentNumber);
    setPendingItems(items);
    setShowMockGateway(true);
  };

  const handleConfirmMockPayment = async () => {
    setError('');
    setSuccessMsg('');
    setSubmitting(true);
    try {
      const res = await apiClient.post('/payments', {
        policyNumber: policyDetails.policyNumber,
        paymentMethod,
        paymentDate: paymentDate || null,
        installments: pendingItems.map((item) => ({
          installmentId: item.installmentId,
          amount: item.amount,
        })),
      });
      const txRefs = (res.data.transactions || []).map((t) => t.transactionReference).join(', ');
      setPolicyDetails(res.data.updatedPolicyDetails);
      setSelectedInstallments({});
      setAmountFirstInput('');
      setPendingItems([]);
      setShowMockGateway(false);
      setSuccessMsg(
        txRefs ? `${res.data.message} Reference(s): ${txRefs}` : res.data.message
      );
    } catch (err) {
      setShowMockGateway(false);
      setError(extractErrorMessage(err, 'Payment processing failed.'));
    } finally {
      setSubmitting(false);
    }
  };

  const isPolicyCancelled = policyDetails?.policyStatus === 'CANCELLED';

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Premium Payment Management</h1>
          <p>
            Search by Policy Identifier to view the installment schedule, pay by total amount or per installment
            (partial or full), and track payment history. Payments made after the 1-month grace period automatically
            incur a 10% late penalty.
          </p>
        </div>
      </div>

      <section className="card">
        <form onSubmit={handleLookup} className="form-grid" style={{ alignItems: 'end' }}>
          <div className="form-field">
            <label htmlFor="policy-lookup">Policy Identifier</label>
            <input
              id="policy-lookup"
              type="text"
              placeholder="e.g., HDP-2026-0001"
              value={policyNumberInput}
              onChange={(e) => setPolicyNumberInput(e.target.value)}
            />
          </div>
          <div>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? 'Searching...' : 'Load Policy Schedule'}
            </button>
          </div>
        </form>
      </section>

      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {successMsg && <div className="alert alert-success" role="status">{successMsg}</div>}

      {policyDetails && (
        <>
          <section className="card">
            <div className="card-header">
              <h2>Policy Overview — {policyDetails.policyNumber}</h2>
              <StatusBadge value={policyDetails.policyStatus} />
            </div>

            <div className="stats-grid" style={{ marginBottom: 0 }}>
              <div className="stat-card">
                <div className="stat-label">Customer / Plan</div>
                <div style={{ fontWeight: 700, marginTop: '0.25rem' }}>{policyDetails.customerName}</div>
                <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                  {policyDetails.policyName} · {formatTerm(policyDetails.termMonths)}
                </div>
                {policyDetails.customized && (
                  <div style={{ fontSize: '0.78rem', color: 'var(--primary-dark)', marginTop: '0.2rem' }}>
                    Custom: {policyDetails.customizationSummary}
                  </div>
                )}
              </div>

              <div className="stat-card">
                <div className="stat-label">Policy Dates</div>
                <div style={{ fontSize: '0.9rem', marginTop: '0.25rem' }}>
                  <div><strong>Start Date:</strong> {policyDetails.startDate}</div>
                  <div><strong>Maturity Date:</strong> {policyDetails.maturityDate}</div>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-label">Total Premium Payable</div>
                <div className="stat-value">{formatCurrency(policyDetails.totalPremiumPayable)}</div>
                {Number(policyDetails.totalPenaltyAmount) > 0 && (
                  <small style={{ color: 'var(--danger)' }}>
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
                <div className="stat-label">Total Remaining Amount</div>
                <div className="stat-value" style={{ color: 'var(--primary-dark)' }}>
                  {formatCurrency(policyDetails.totalRemainingAmount)}
                </div>
                {maxPayableForDate > Number(policyDetails.totalRemainingAmount) && (
                  <small style={{ color: 'var(--danger)' }}>
                    Payable on {paymentDate}: {formatCurrency(maxPayableForDate)} (incl. 10% late fee)
                  </small>
                )}
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <h2>Premium Payment Schedule</h2>
              {maxPayableForDate > 0 && !isPolicyCancelled && (
                <span className="badge badge-info">
                  Max Payable ({paymentDate}): {formatCurrency(maxPayableForDate)}
                </span>
              )}
            </div>

            {isPolicyCancelled && (
              <div className="alert alert-error">
                This policy has been cancelled / de-registered. New premium payments are disabled.
              </div>
            )}

            {!isPolicyCancelled && scheduleAlerts.pastGraceCount > 0 && (
              <div className="alert alert-error" role="status">
                <strong>Past Grace Period Alert:</strong> {scheduleAlerts.pastGraceCount} installment(s) are past their
                grace period for payment date <strong>{paymentDate}</strong> and incur a{' '}
                <strong>10% late penalty</strong> (total penalty:{' '}
                <strong>{formatCurrency(scheduleAlerts.projectedPenaltyTotal)}</strong>).
              </div>
            )}

            {!isPolicyCancelled && scheduleAlerts.inGraceCount > 0 && (
              <div
                className="alert"
                role="status"
                style={{
                  background: 'var(--warning-soft)',
                  color: '#92400e',
                  borderColor: '#fde68a',
                }}
              >
                <strong>Grace Period Notice:</strong> {scheduleAlerts.inGraceCount} installment(s) are past their due
                date on <strong>{paymentDate}</strong> and currently inside the 1-month grace window. Pay before the
                grace end date to avoid a <strong>10% penalty</strong>.
              </div>
            )}

            <form onSubmit={handleOpenMockGateway} noValidate>
              {maxPayableForDate > 0 && !isPolicyCancelled && (
                <div className="amount-first-box">
                  <div className="form-grid" style={{ alignItems: 'end' }}>
                    <div className="form-field">
                      <label htmlFor="amount-first-input">
                        Amount-First Payment (Auto-Allocate Across Installments)
                      </label>
                      <input
                        id="amount-first-input"
                        name="amountFirst"
                        type="number"
                        step="0.01"
                        min="0.01"
                        max={maxPayableForDate}
                        placeholder={`Enter total amount (up to ${formatCurrency(maxPayableForDate)})`}
                        value={amountFirstInput}
                        className={amountFirstError ? 'field-invalid' : ''}
                        onChange={(e) => handleAmountFirstChange(e.target.value)}
                      />
                    </div>
                    <div className="actions-row" style={{ marginTop: 0 }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleAmountFirstChange(String(maxPayableForDate))}
                      >
                        Pay Full Remaining ({formatCurrency(maxPayableForDate)})
                      </button>
                      {amountFirstInput && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleAmountFirstChange('')}
                        >
                          Clear Amount
                        </button>
                      )}
                    </div>
                  </div>
                  {amountFirstError && (
                    <div style={{ color: 'var(--danger)', fontSize: '0.85rem', marginTop: '0.5rem', fontWeight: 600 }}>
                      {amountFirstError}
                    </div>
                  )}
                  {amountFirstAllocation && amountFirstAllocation.breakdown.length > 0 && (
                    <div style={{ marginTop: '0.6rem', fontSize: '0.86rem', color: 'var(--primary-dark)' }}>
                      <strong>Auto-Allocation Preview:</strong>{' '}
                      {amountFirstAllocation.breakdown
                        .map((b) =>
                          b.residue > 0
                            ? `${formatCurrency(b.applied)} → #${b.installmentNumber} (${formatCurrency(b.residue)} residue unpaid)`
                            : `${formatCurrency(b.applied)} → #${b.installmentNumber} (Settled)`
                        )
                        .join(' · ')}
                    </div>
                  )}
                  <small style={{ color: 'var(--text-muted)', display: 'block', marginTop: '0.35rem' }}>
                    Or manually select sequential checkboxes below and enter any partial amount (e.g., ₹300.00 out of ₹750.00).
                  </small>
                </div>
              )}

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Select</th>
                      <th>Installment #</th>
                      <th>Period</th>
                      <th>Due Date</th>
                      <th>Grace End Date</th>
                      <th>Scheduled Amount</th>
                      <th>Penalty (10% Late)</th>
                      <th>Paid Amount</th>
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
                            />
                          </td>
                          <td>#{inst.installmentNumber}</td>
                          <td>{inst.billingPeriod}</td>
                          <td>
                            <div>{inst.dueDate}</div>
                            {isInGracePeriod && (
                              <small style={{ color: 'var(--warning)', fontWeight: 600 }}>Past due</small>
                            )}
                          </td>
                          <td>
                            <div>{inst.gracePeriodEndDate}</div>
                            {isInGracePeriod && (
                              <small style={{ color: '#92400e', display: 'block' }}>
                                Avoid 10% fee ({formatCurrency(potentialTenPercentPenalty)})
                              </small>
                            )}
                            {isPastGrace && inst.eligibleForPayment && (
                              <small style={{ color: 'var(--danger)', fontWeight: 600, display: 'block' }}>
                                Grace expired
                              </small>
                            )}
                          </td>
                          <td>{formatCurrency(inst.scheduledAmount)}</td>
                          <td>
                            <span style={{ color: effectivePenalty > 0 ? 'var(--danger)' : undefined, fontWeight: effectivePenalty > 0 ? 700 : undefined }}>
                              {formatCurrency(effectivePenalty)}
                            </span>
                            {projectedPenalty > 0 && (
                              <div style={{ fontSize: '0.75rem', color: 'var(--danger)' }}>
                                +10% late fee ({paymentDate})
                              </div>
                            )}
                          </td>
                          <td>{formatCurrency(inst.paidAmount)}</td>
                          <td><strong>{formatCurrency(effectiveOutstanding)}</strong></td>
                          <td>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', alignItems: 'flex-start' }}>
                              <StatusBadge value={isPastGrace && inst.eligibleForPayment ? 'OVERDUE' : inst.paymentStatus} />
                              {isInGracePeriod && <StatusBadge value="IN_GRACE" />}
                              {isPastGrace && inst.eligibleForPayment && <StatusBadge value="PAST_GRACE" />}
                            </div>
                          </td>
                          <td>
                            {inst.eligibleForPayment && !isPolicyCancelled ? (
                              selectionState.blockedBy !== null && !isChecked ? (
                                <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                                  Pay #{selectionState.blockedBy} first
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
                                  style={{
                                    width: '120px',
                                    padding: '0.35rem 0.5rem',
                                    borderRadius: '6px',
                                    border: '1px solid var(--border)',
                                  }}
                                />
                              )
                            ) : (
                              <span style={{ color: 'var(--text-muted)' }}>
                                {isPolicyCancelled ? 'Cancelled' : 'Settled'}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="form-grid" style={{ marginTop: '1.25rem', alignItems: 'end' }}>
                <div className="form-field">
                  <label htmlFor="pay-method">Payment Method</label>
                  <select
                    id="pay-method"
                    name="paymentMethod"
                    disabled={isPolicyCancelled}
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                  >
                    <option value="UPI">UPI</option>
                    <option value="CARD">Card</option>
                    <option value="NET_BANKING">Net Banking</option>
                    <option value="BANK_TRANSFER">Bank Transfer</option>
                  </select>
                </div>

                <div className="form-field">
                  <label htmlFor="pay-date">Payment Date</label>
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
                    className="btn btn-primary"
                    disabled={
                      isPolicyCancelled ||
                      submitting ||
                      Boolean(amountFirstError) ||
                      Object.keys(selectedInstallments).length === 0
                    }
                  >
                    {`Proceed to Pay (${formatCurrency(selectedTotal)})`}
                  </button>
                </div>
              </div>
            </form>
          </section>

          <section className="card">
            <div className="card-header">
              <h2>Premium Payment History</h2>
            </div>
            {policyDetails.paymentHistory.length === 0 ? (
              <div className="empty-state">No payment transactions recorded for this policy yet.</div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Transaction Reference</th>
                      <th>Installment #</th>
                      <th>Payment Date</th>
                      <th>Amount Paid</th>
                      <th>Penalty Assessed</th>
                      <th>Method</th>
                    </tr>
                  </thead>
                  <tbody>
                    {policyDetails.paymentHistory.map((tx) => (
                      <tr key={tx.paymentId}>
                        <td><code>{tx.transactionReference}</code></td>
                        <td>#{tx.installmentNumber}</td>
                        <td>{tx.paymentDate}</td>
                        <td><strong>{formatCurrency(tx.amountPaid)}</strong></td>
                        <td>{formatCurrency(tx.penaltyAmount)}</td>
                        <td>{tx.paymentMethod}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {showMockGateway && policyDetails && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="mock-gateway-title">
          <div className="modal-card">
            <div className="card-header" style={{ marginBottom: '0.75rem' }}>
              <div>
                <h2 id="mock-gateway-title" style={{ margin: 0 }}>
                  HealthDekho Mock Payment Gateway
                </h2>
                <small style={{ color: 'var(--text-muted)' }}>
                  Simulated payment confirmation window — verify details and confirm to post payment.
                </small>
              </div>
              <span className="badge badge-info">MOCK CHECKOUT</span>
            </div>

            <div className="sub-panel" style={{ marginBottom: '1rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', fontSize: '0.88rem' }}>
                <div>
                  <strong>Policy:</strong> {policyDetails.policyNumber}
                </div>
                <div>
                  <strong>Holder:</strong> {policyDetails.customerName}
                </div>
                <div>
                  <strong>Method:</strong> {paymentMethod.replace(/_/g, ' ')}
                </div>
                <div>
                  <strong>Payment Date:</strong> {paymentDate}
                </div>
              </div>
            </div>

            <div className="table-wrap" style={{ marginBottom: '1rem' }}>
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
                      <td>#{item.installmentNumber}</td>
                      <td>{item.billingPeriod}</td>
                      <td>
                        <strong>{formatCurrency(item.amount)}</strong>
                        {item.penaltyIncluded > 0 && (
                          <div style={{ fontSize: '0.75rem', color: 'var(--danger)' }}>
                            Includes {formatCurrency(item.penaltyIncluded)} 10% penalty
                          </div>
                        )}
                      </td>
                      <td>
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
                padding: '0.85rem 1rem',
                background: 'var(--primary-soft)',
                borderRadius: '8px',
                marginBottom: '1rem',
              }}
            >
              <span style={{ fontWeight: 600, color: 'var(--primary-dark)' }}>Total Payable Now</span>
              <strong style={{ fontSize: '1.25rem', color: 'var(--primary-dark)' }}>
                {formatCurrency(selectedTotal)}
              </strong>
            </div>

            <div className="actions-row" style={{ justifyContent: 'flex-end', marginTop: 0 }}>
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
                {submitting ? 'Confirming Payment...' : `Confirm Payment (${formatCurrency(selectedTotal)})`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
