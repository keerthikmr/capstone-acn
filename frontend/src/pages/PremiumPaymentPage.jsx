import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import apiClient, { extractErrorMessage } from '../api/client';
import StatusBadge from '../components/StatusBadge';
import { formatCurrency, formatTerm, getTodayLocalIso } from '../utils/formatters';

function getProjectedInstallmentAmounts(inst, paymentDate) {
  const existingPenalty = Number(inst.penaltyAmount || 0);
  const scheduled = Number(inst.scheduledAmount || 0);
  const paid = Number(inst.paidAmount || 0);
  const baseOutstanding = Number(inst.outstandingAmount || 0);

  if (
    inst.eligibleForPayment &&
    paymentDate &&
    inst.gracePeriodEndDate &&
    paymentDate > inst.gracePeriodEndDate &&
    existingPenalty === 0
  ) {
    const unpaidPrincipal = Math.max(0, scheduled - paid);
    const projectedPenalty = Math.round(unpaidPrincipal * 0.1 * 100) / 100;
    return {
      projectedPenalty,
      effectivePenalty: existingPenalty + projectedPenalty,
      effectiveOutstanding: Math.round((baseOutstanding + projectedPenalty) * 100) / 100,
    };
  }

  return {
    projectedPenalty: 0,
    effectivePenalty: existingPenalty,
    effectiveOutstanding: baseOutstanding,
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

export default function PremiumPaymentPage() {
  const [searchParams] = useSearchParams();
  const initialPolicyNumber = searchParams.get('policyNumber') || '';

  const [policyNumberInput, setPolicyNumberInput] = useState(initialPolicyNumber);
  const [policyDetails, setPolicyDetails] = useState(null);
  const [selectedInstallments, setSelectedInstallments] = useState({});
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [paymentDate, setPaymentDate] = useState(() => getTodayLocalIso());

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

  const selectionStateById = policyDetails
    ? getInstallmentSelectionState(policyDetails.installments, selectedInstallments, paymentDate)
    : {};

  const toggleInstallment = (inst) => {
    const state = selectionStateById[inst.installmentId];
    const isCurrentlySelected = selectedInstallments[inst.installmentId] !== undefined;
    if (!isCurrentlySelected && !state?.canSelect) {
      setError(`Upcoming installment #${state?.blockedBy} must be paid in full before selecting installment #${inst.installmentNumber}.`);
      return;
    }
    setError('');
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

  const handlePaySelected = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    const entries = Object.entries(selectedInstallments);
    if (entries.length === 0) {
      setError('Select at least one eligible pending or overdue installment to pay.');
      return;
    }

    const items = [];
    for (const [idStr, amountStr] of entries) {
      const amount = Number(amountStr);
      if (Number.isNaN(amount) || amount <= 0) {
        setError('All entered payment amounts must be greater than zero.');
        return;
      }
      items.push({ installmentId: Number(idStr), amount });
    }

    setSubmitting(true);
    try {
      const res = await apiClient.post('/payments', {
        policyNumber: policyDetails.policyNumber,
        paymentMethod,
        paymentDate: paymentDate || null,
        installments: items,
      });
      setPolicyDetails(res.data.updatedPolicyDetails);
      setSelectedInstallments({});
      setSuccessMsg(res.data.message);
    } catch (err) {
      setError(extractErrorMessage(err, 'Payment processing failed.'));
    } finally {
      setSubmitting(false);
    }
  };

  const selectedTotal = Object.values(selectedInstallments).reduce(
    (sum, val) => sum + (Number(val) > 0 ? Number(val) : 0),
    0
  );

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Premium Payment Management</h1>
          <p>
            Search by Policy Identifier to view the installment schedule, apply partial or full payments,
            and track payment history. Payments made after the 1-month grace period automatically incur a 10% penalty.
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
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <h2>Premium Payment Schedule</h2>
            </div>

            <form onSubmit={handlePaySelected} noValidate>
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
                      const isCheckboxDisabled = !inst.eligibleForPayment || (!isChecked && !selectionState.canSelect);
                      const { projectedPenalty, effectivePenalty, effectiveOutstanding } =
                        getProjectedInstallmentAmounts(inst, paymentDate);
                      return (
                        <tr key={inst.installmentId}>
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
                          <td>{inst.dueDate}</td>
                          <td>{inst.gracePeriodEndDate}</td>
                          <td>{formatCurrency(inst.scheduledAmount)}</td>
                          <td>
                            {formatCurrency(effectivePenalty)}
                            {projectedPenalty > 0 && (
                              <div style={{ fontSize: '0.75rem', color: 'var(--danger)' }}>
                                (10% late fee for {paymentDate})
                              </div>
                            )}
                          </td>
                          <td>{formatCurrency(inst.paidAmount)}</td>
                          <td><strong>{formatCurrency(effectiveOutstanding)}</strong></td>
                          <td><StatusBadge value={projectedPenalty > 0 ? 'OVERDUE' : inst.paymentStatus} /></td>
                          <td>
                            {inst.eligibleForPayment ? (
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
                              <span style={{ color: 'var(--text-muted)' }}>Settled</span>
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
                    value={paymentDate}
                    onChange={(e) => handlePaymentDateChange(e.target.value)}
                  />
                </div>

                <div>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={submitting || Object.keys(selectedInstallments).length === 0}
                  >
                    {submitting
                      ? 'Processing Payment...'
                      : `Submit Payment (${formatCurrency(selectedTotal)})`}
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
    </div>
  );
}
