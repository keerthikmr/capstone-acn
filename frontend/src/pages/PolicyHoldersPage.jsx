import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import apiClient, { extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import AddCustomerForm from '../components/AddCustomerForm';
import StatusBadge from '../components/StatusBadge';
import {
  calculateAgeFromDob,
  formatCurrency,
  formatFrequency,
  formatTerm,
  getTodayLocalIso,
} from '../utils/formatters';

export default function PolicyHoldersPage() {
  const { logout, updateSelfSession } = useAuth();
  const navigate = useNavigate();

  const [customers, setCustomers] = useState([]);
  const [policies, setPolicies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [showAddCustomer, setShowAddCustomer] = useState(false);

  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({ fullName: '', dateOfBirth: '', phone: '', email: '' });
  const [savingEdit, setSavingEdit] = useState(false);

  const [confirmRemoveId, setConfirmRemoveId] = useState(null);
  const [removingId, setRemovingId] = useState(null);
  const [confirmDeregisterPolicyNumber, setConfirmDeregisterPolicyNumber] = useState(null);
  const [deregisteringPolicyNumber, setDeregisteringPolicyNumber] = useState(null);

  const todayIso = getTodayLocalIso();

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [customersRes, policiesRes] = await Promise.all([
        apiClient.get('/customers'),
        apiClient.get('/dashboard/policies'),
      ]);
      setCustomers(customersRes.data);
      setPolicies(policiesRes.data);
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to load policy holders and policies.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const policiesByCustomer = useMemo(() => {
    const grouped = {};
    for (const policy of policies) {
      if (!grouped[policy.customerId]) {
        grouped[policy.customerId] = [];
      }
      grouped[policy.customerId].push(policy);
    }
    return grouped;
  }, [policies]);

  const totalSumInsured = useMemo(
    () => policies.reduce((sum, p) => sum + Number(p.sumInsured || 0), 0),
    [policies]
  );

  const totalPayable = useMemo(
    () => policies.reduce((sum, p) => sum + Number(p.totalPremiumPayable || 0), 0),
    [policies]
  );

  const handleCustomerCreated = (created) => {
    setCustomers((prev) => [...prev, created]);
    setShowAddCustomer(false);
    setError('');
    setSuccessMsg(`Added policy holder "${created.fullName}" (DOB: ${created.dateOfBirth}).`);
  };

  const startEditing = (customer) => {
    setError('');
    setSuccessMsg('');
    setConfirmRemoveId(null);
    setEditingId(customer.customerId);
    setEditForm({
      fullName: customer.fullName || '',
      dateOfBirth: customer.dateOfBirth || '',
      phone: customer.phone || '',
      email: customer.email || '',
    });
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditForm({ fullName: '', dateOfBirth: '', phone: '', email: '' });
  };

  const handleSaveEdit = async (e, customer) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!editForm.fullName.trim()) {
      setError('Customer full name is required.');
      return;
    }
    if (!editForm.dateOfBirth || editForm.dateOfBirth > todayIso) {
      setError('Please enter a valid date of birth that is not in the future.');
      return;
    }
    if (!editForm.phone.trim()) {
      setError('Phone number is required.');
      return;
    }
    if (customer.self && !editForm.email.trim()) {
      setError('Email address is required for the account holder.');
      return;
    }

    setSavingEdit(true);
    try {
      const res = await apiClient.put(`/customers/${customer.customerId}`, {
        fullName: editForm.fullName.trim(),
        dateOfBirth: editForm.dateOfBirth,
        phone: editForm.phone.trim(),
        email: editForm.email.trim() || null,
      });

      const updated = res.data.customer;
      setCustomers((prev) => prev.map((c) => (c.customerId === updated.customerId ? updated : c)));
      setPolicies((prev) =>
        prev.map((p) => (p.customerId === updated.customerId ? { ...p, customerName: updated.fullName } : p))
      );

      if (updated.self) {
        updateSelfSession(updated, res.data.refreshedToken);
      }

      setEditingId(null);
      setSuccessMsg(`Updated details for "${updated.fullName}".`);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to update policy holder details.'));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleRemoveCustomer = async (customer) => {
    setError('');
    setSuccessMsg('');
    setRemovingId(customer.customerId);
    try {
      const res = await apiClient.delete(`/customers/${customer.customerId}`);
      if (res.data.accountRemoved) {
        logout();
        navigate('/login', { replace: true });
        return;
      }
      setCustomers((prev) => prev.filter((c) => c.customerId !== customer.customerId));
      setPolicies((prev) => prev.filter((p) => p.customerId !== customer.customerId));
      setConfirmRemoveId(null);
      setSuccessMsg(res.data.message || `Removed "${customer.fullName}".`);
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to remove policy holder.'));
    } finally {
      setRemovingId(null);
    }
  };

  const handleDeregisterPolicy = async (policy) => {
    setError('');
    setSuccessMsg('');
    setDeregisteringPolicyNumber(policy.policyNumber);
    try {
      const res = await apiClient.post(`/policies/${encodeURIComponent(policy.policyNumber)}/deregister`);
      if (res.data.action === 'DELETED') {
        setPolicies((prev) => prev.filter((p) => p.policyNumber !== policy.policyNumber));
      } else {
        setPolicies((prev) =>
          prev.map((p) =>
            p.policyNumber === policy.policyNumber ? { ...p, status: 'CANCELLED' } : p
          )
        );
      }
      setConfirmDeregisterPolicyNumber(null);
      setSuccessMsg(res.data.message);
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to de-register policy.'));
    } finally {
      setDeregisteringPolicyNumber(null);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Policy Holders</h1>
          <p>
            Manage your own profile and family/dependent policy holders, and view every policy held under each customer.
          </p>
        </div>
        <div className="actions-row" style={{ marginTop: 0 }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setShowAddCustomer((prev) => !prev);
              setError('');
              setSuccessMsg('');
            }}
          >
            {showAddCustomer ? 'Close Add Form' : '+ Add Policy Holder'}
          </button>
        </div>
      </div>

      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {successMsg && <div className="alert alert-success" role="status">{successMsg}</div>}

      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-label">Total Policy Holders</div>
          <div className="stat-value">{customers.length}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Total Policies</div>
          <div className="stat-value">{policies.length}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Total Sum Insured</div>
          <div className="stat-value">{formatCurrency(totalSumInsured)}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Total Premium Commitment</div>
          <div className="stat-value">{formatCurrency(totalPayable)}</div>
        </div>
      </div>

      {showAddCustomer && (
        <section className="card">
          <AddCustomerForm
            submitLabel="Add Policy Holder"
            onCreated={handleCustomerCreated}
            onCancel={() => setShowAddCustomer(false)}
          />
        </section>
      )}

      {loading ? (
        <section className="card">
          <p>Loading policy holders dashboard...</p>
        </section>
      ) : customers.length === 0 ? (
        <section className="card">
          <div className="empty-state">No policy holders found for this account.</div>
        </section>
      ) : (
        customers.map((customer) => {
          const customerPolicies = policiesByCustomer[customer.customerId] || [];
          const activeCustomerPolicies = customerPolicies.filter((p) => p.status !== 'CANCELLED');
          const customerCoverage = activeCustomerPolicies.reduce((sum, p) => sum + Number(p.sumInsured || 0), 0);
          const isEditing = editingId === customer.customerId;
          const isConfirmingRemove = confirmRemoveId === customer.customerId;
          const hasManagedDependents = customer.self && customers.some((c) => !c.self);
          const hasBlockingPolicies = activeCustomerPolicies.length > 0;

          return (
            <section className="card" key={customer.customerId}>
              <div className="card-header" style={{ alignItems: 'flex-start' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                    <h2 style={{ margin: 0 }}>{customer.fullName}</h2>
                    <span className={`badge ${customer.self ? 'badge-info' : 'badge-neutral'}`}>
                      {customer.self ? 'Account Holder (Self)' : 'Managed Customer'}
                    </span>
                    <span className="badge badge-success">
                      {customerPolicies.length} {customerPolicies.length === 1 ? 'Policy' : 'Policies'}
                    </span>
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '1rem',
                      marginTop: '0.45rem',
                      fontSize: '0.88rem',
                      color: 'var(--text-muted)',
                    }}
                  >
                    <span>
                      <strong>DOB:</strong> {customer.dateOfBirth} ({calculateAgeFromDob(customer.dateOfBirth)} yrs)
                    </span>
                    <span>
                      <strong>Phone:</strong> {customer.phone}
                    </span>
                    {customer.email && (
                      <span>
                        <strong>Email:</strong> {customer.email}
                      </span>
                    )}
                    <span>
                      <strong>Coverage:</strong> {formatCurrency(customerCoverage)}
                    </span>
                  </div>
                </div>

                <div className="actions-row" style={{ marginTop: 0 }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => navigate(`/register-policy?customerId=${customer.customerId}`)}
                  >
                    + Register Policy
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => (isEditing ? cancelEditing() : startEditing(customer))}
                  >
                    {isEditing ? 'Cancel Edit' : 'Edit'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ color: 'var(--danger)', borderColor: '#fecaca' }}
                    onClick={() => {
                      setEditingId(null);
                      setConfirmDeregisterPolicyNumber(null);
                      setError('');
                      setSuccessMsg('');
                      setConfirmRemoveId(isConfirmingRemove ? null : customer.customerId);
                    }}
                  >
                    Remove
                  </button>
                </div>
              </div>

              {isEditing && (
                <form
                  onSubmit={(e) => handleSaveEdit(e, customer)}
                  noValidate
                  style={{
                    padding: '1rem',
                    marginBottom: '1rem',
                    borderRadius: '8px',
                    background: 'var(--surface-alt)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <div className="form-grid">
                    <div className="form-field">
                      <label htmlFor={`edit-name-${customer.customerId}`}>Full Name</label>
                      <input
                        id={`edit-name-${customer.customerId}`}
                        name="fullName"
                        type="text"
                        value={editForm.fullName}
                        onChange={(e) => setEditForm((prev) => ({ ...prev, fullName: e.target.value }))}
                      />
                    </div>
                    <div className="form-field">
                      <label htmlFor={`edit-dob-${customer.customerId}`}>Date of Birth</label>
                      <input
                        id={`edit-dob-${customer.customerId}`}
                        name="dateOfBirth"
                        type="date"
                        max={todayIso}
                        value={editForm.dateOfBirth}
                        onChange={(e) => setEditForm((prev) => ({ ...prev, dateOfBirth: e.target.value }))}
                      />
                    </div>
                    <div className="form-field">
                      <label htmlFor={`edit-phone-${customer.customerId}`}>Phone Number</label>
                      <input
                        id={`edit-phone-${customer.customerId}`}
                        name="phone"
                        type="text"
                        value={editForm.phone}
                        onChange={(e) => setEditForm((prev) => ({ ...prev, phone: e.target.value }))}
                      />
                    </div>
                    <div className="form-field">
                      <label htmlFor={`edit-email-${customer.customerId}`}>
                        Email {customer.self ? '(Login Email)' : '(Optional)'}
                      </label>
                      <input
                        id={`edit-email-${customer.customerId}`}
                        name="email"
                        type="email"
                        value={editForm.email}
                        onChange={(e) => setEditForm((prev) => ({ ...prev, email: e.target.value }))}
                      />
                    </div>
                  </div>
                  <div className="actions-row">
                    <button type="submit" className="btn btn-primary btn-sm" disabled={savingEdit}>
                      {savingEdit ? 'Saving Changes...' : 'Save Changes'}
                    </button>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={cancelEditing}>
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              {isConfirmingRemove && (
                <div className="alert alert-error" role="alert">
                  {hasManagedDependents ? (
                    <>
                      <strong>Cannot remove account holder ({customer.fullName}) yet.</strong>{' '}
                      Please remove all managed policy holders first before removing your account.
                    </>
                  ) : hasBlockingPolicies ? (
                    <>
                      <strong>
                        Policy Cross-Check Alert: &ldquo;{customer.fullName}&rdquo; has {activeCustomerPolicies.length}{' '}
                        registered policy/policies!
                      </strong>
                      <div style={{ marginTop: '0.35rem', fontSize: '0.88rem' }}>
                        De-register from the following policy/policies first before removing this customer:
                      </div>
                      <ul style={{ margin: '0.5rem 0 0.75rem 1.15rem', padding: 0 }}>
                        {activeCustomerPolicies.map((p) => (
                          <li key={p.policyId} style={{ marginBottom: '0.35rem' }}>
                            <strong>{p.policyNumber}</strong> — {p.policyName} ({p.status}){' '}
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              style={{ marginLeft: '0.4rem', color: 'var(--danger)', borderColor: '#fecaca' }}
                              disabled={deregisteringPolicyNumber === p.policyNumber}
                              onClick={() => handleDeregisterPolicy(p)}
                            >
                              {deregisteringPolicyNumber === p.policyNumber ? 'De-registering...' : 'De-register Policy'}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : (
                    <>
                      <strong>
                        {customer.self
                          ? `Remove your account (${customer.fullName})?`
                          : `Remove managed policy holder "${customer.fullName}"?`}
                      </strong>{' '}
                      {customer.self
                        ? 'Removing your account will sign you out and disable future logins.'
                        : customerPolicies.length > 0
                          ? 'This will remove the policy holder from your active list while preserving cancelled policy/claim history.'
                          : 'This will permanently remove this customer profile from your account.'}
                    </>
                  )}
                  <div className="actions-row" style={{ marginTop: '0.65rem' }}>
                    {!hasManagedDependents && !hasBlockingPolicies && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        style={{ background: 'var(--danger)' }}
                        disabled={removingId === customer.customerId}
                        onClick={() => handleRemoveCustomer(customer)}
                      >
                        {removingId === customer.customerId ? 'Removing...' : 'Confirm Remove'}
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setConfirmRemoveId(null)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {customerPolicies.length === 0 ? (
                <div className="empty-state" style={{ padding: '1.25rem 1rem' }}>
                  No policies registered for <strong>{customer.fullName}</strong> yet.
                </div>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Policy Identifier</th>
                        <th>Policy Name</th>
                        <th>Type</th>
                        <th>Term</th>
                        <th>Start → Maturity</th>
                        <th>Premium</th>
                        <th>Sum Insured</th>
                        <th>Total Payable</th>
                        <th>Status</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {customerPolicies.map((policy) => (
                        <tr key={policy.policyId}>
                          <td><strong>{policy.policyNumber}</strong></td>
                          <td>
                            <div>{policy.policyName}</div>
                            {policy.customized && (
                              <small style={{ color: 'var(--primary-dark)', display: 'block' }}>
                                Custom: {policy.customizationSummary}
                              </small>
                            )}
                          </td>
                          <td><StatusBadge value={policy.policyType} /></td>
                          <td>{formatTerm(policy.termMonths)}</td>
                          <td>
                            {policy.startDate} → {policy.maturityDate}
                          </td>
                          <td>
                            {formatCurrency(policy.premiumAmount)} / {formatFrequency(policy.premiumFrequency)}
                          </td>
                          <td>{formatCurrency(policy.sumInsured)}</td>
                          <td>{formatCurrency(policy.totalPremiumPayable)}</td>
                          <td><StatusBadge value={policy.status} /></td>
                          <td>
                            <div className="actions-row" style={{ marginTop: 0, gap: '0.4rem' }}>
                              {policy.status !== 'CANCELLED' && (
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() =>
                                    navigate(`/payments?policyNumber=${encodeURIComponent(policy.policyNumber)}`)
                                  }
                                >
                                  Manage Payments
                                </button>
                              )}
                              {policy.status !== 'CANCELLED' &&
                                (confirmDeregisterPolicyNumber === policy.policyNumber ? (
                                  <>
                                    <button
                                      type="button"
                                      className="btn btn-primary btn-sm"
                                      style={{ background: 'var(--danger)' }}
                                      disabled={deregisteringPolicyNumber === policy.policyNumber}
                                      onClick={() => handleDeregisterPolicy(policy)}
                                    >
                                      {deregisteringPolicyNumber === policy.policyNumber ? 'De-registering...' : 'Confirm De-register'}
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-secondary btn-sm"
                                      onClick={() => setConfirmDeregisterPolicyNumber(null)}
                                    >
                                      Cancel
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    style={{ color: 'var(--danger)', borderColor: '#fecaca' }}
                                    onClick={() => {
                                      setError('');
                                      setSuccessMsg('');
                                      setConfirmDeregisterPolicyNumber(policy.policyNumber);
                                    }}
                                  >
                                    De-register
                                  </button>
                                ))}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          );
        })
      )}
    </div>
  );
}
