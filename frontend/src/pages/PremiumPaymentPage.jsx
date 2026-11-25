import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import apiClient, { extractErrorMessage } from '../api/client';
import StatusBadge from '../components/StatusBadge';
import { formatCurrency, formatTerm } from '../utils/formatters';

export default function PremiumPaymentPage() {
  const [searchParams] = useSearchParams();
  const initialPolicyNumber = searchParams.get('policyNumber') || '';

  const [policyNumberInput, setPolicyNumberInput] = useState(initialPolicyNumber);
  const [policyDetails, setPolicyDetails] = useState(null);
  const [selectedInstallments, setSelectedInstallments] = useState({});
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));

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

  const toggleInstallment = (inst) => {
    setSelectedInstallments((prev) => {
      const copy = { ...prev };
      if (copy[inst.installmentId] !== undefined) {
        delete copy[inst.installmentId];
      } else {
        copy[inst.installmentId] = String(inst.outstandingAmount);
      }
      return copy;
    });
  };

  const updateInstallmentAmount = (installmentId, value) => {
    setSelectedInstallments((prev) => ({
      ...prev,
      [installmentId]: value,
    }));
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

      {error && <div className="alert alert-error">{error}</div>}
      {successMsg && <div className="alert alert-success">{successMsg}</div>}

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
              </div>

              <div className="stat-card">
                <div className="stat-label">Coverage Period</div>
                <div style={{ fontWeight: 600, marginTop: '0.25rem' }}>
                  {policyDetails.startDate} to {policyDetails.maturityDate}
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

            <form onSubmit={handlePaySelected}>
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
                      return (
                        <tr key={inst.installmentId}>
                          <td>
                            <input
                              type="checkbox"
                              aria-label={`Select installment ${inst.installmentNumber}`}
                              disabled={!inst.eligibleForPayment}
                              checked={isChecked}
                              onChange={() => toggleInstallment(inst)}
                            />
                          </td>
                          <td>#{inst.installmentNumber}</td>
                          <td>{inst.billingPeriod}</td>
                          <td>{inst.dueDate}</td>
                          <td>{inst.gracePeriodEndDate}</td>
                          <td>{formatCurrency(inst.scheduledAmount)}</td>
                          <td>{formatCurrency(inst.penaltyAmount)}</td>
                          <td>{formatCurrency(inst.paidAmount)}</td>
                          <td><strong>{formatCurrency(inst.outstandingAmount)}</strong></td>
                          <td><StatusBadge value={inst.paymentStatus} /></td>
                          <td>
                            {inst.eligibleForPayment ? (
                              <input
                                type="number"
                                step="0.01"
                                min="0.01"
                                max={inst.outstandingAmount}
                                disabled={!isChecked}
                                value={isChecked ? selectedInstallments[inst.installmentId] : ''}
                                placeholder={String(inst.outstandingAmount)}
                                onChange={(e) => updateInstallmentAmount(inst.installmentId, e.target.value)}
                                style={{
                                  width: '120px',
                                  padding: '0.35rem 0.5rem',
                                  borderRadius: '6px',
                                  border: '1px solid var(--border)',
                                }}
                              />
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
                    type="date"
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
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
