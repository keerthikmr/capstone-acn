import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Calendar,
  CreditCard,
  Edit3,
  FilePlus2,
  Mail,
  Phone,
  Shield,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import apiClient, { extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import AddCustomerForm from '../components/AddCustomerForm';
import AnimatedCounter from '../components/ui/AnimatedCounter';
import AnimatedPage from '../components/ui/AnimatedPage';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import EmptyState from '../components/ui/EmptyState';
import Modal from '../components/ui/Modal';
import { SkeletonCardGrid, SkeletonTable } from '../components/ui/Skeleton';
import StatusBadge from '../components/StatusBadge';
import {
  calculateAgeFromDob,
  formatCurrency,
  formatFrequency,
  formatTerm,
  getTodayLocalIso,
} from '../utils/formatters';

function getInitials(name) {
  if (!name) return 'PH';
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

export default function PolicyHoldersPage() {
  const { user, logout, updateSelfSession } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const isAdmin = user?.role === 'ADMIN';

  const [customers, setCustomers] = useState([]);
  const [policies, setPolicies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showAddModal, setShowAddModal] = useState(false);

  const [editingCustomer, setEditingCustomer] = useState(null);
  const [editForm, setEditForm] = useState({ fullName: '', dateOfBirth: '', phone: '', email: '' });
  const [editError, setEditError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [removeTarget, setRemoveTarget] = useState(null);
  const [removingId, setRemovingId] = useState(null);

  const [deregisterTarget, setDeregisterTarget] = useState(null);
  const [deregisteringPolicyNumber, setDeregisteringPolicyNumber] = useState(null);

  const todayIso = getTodayLocalIso();
  const toastRef = useRef(toast);
  toastRef.current = toast;

  useEffect(() => {
    let active = true;
    async function loadData() {
      setLoading(true);
      setError('');
      try {
        const [customersRes, policiesRes] = await Promise.all([
          apiClient.get('/customers'),
          apiClient.get('/dashboard/policies'),
        ]);
        if (!active) return;
        setCustomers(customersRes.data || []);
        setPolicies(policiesRes.data || []);
      } catch (err) {
        if (active) {
          const msg = extractErrorMessage(err, 'Unable to load policy holders and policies.');
          setError(msg);
          toastRef.current.error(msg);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }
    loadData();
    return () => {
      active = false;
    };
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
    () => policies.filter((p) => p.status !== 'CANCELLED').reduce((sum, p) => sum + Number(p.sumInsured || 0), 0),
    [policies]
  );

  const totalPayable = useMemo(
    () => policies.filter((p) => p.status !== 'CANCELLED').reduce((sum, p) => sum + Number(p.totalPremiumPayable || 0), 0),
    [policies]
  );

  const handleCustomerCreated = (created) => {
    setCustomers((prev) => [...prev, created]);
    setShowAddModal(false);
  };

  const openEditModal = (customer) => {
    setEditError('');
    setEditingCustomer(customer);
    setEditForm({
      fullName: customer.fullName || '',
      dateOfBirth: customer.dateOfBirth || '',
      phone: customer.phone || '',
      email: customer.email || '',
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingCustomer) return;
    setEditError('');

    if (!editForm.fullName.trim()) {
      setEditError('Customer full name is required.');
      return;
    }
    if (!editForm.dateOfBirth || editForm.dateOfBirth > todayIso) {
      setEditError('Please enter a valid date of birth that is not in the future.');
      return;
    }
    if (!editForm.phone.trim()) {
      setEditError('Phone number is required.');
      return;
    }
    if (editingCustomer.self && !editForm.email.trim()) {
      setEditError('Email address is required for the account holder.');
      return;
    }

    setSavingEdit(true);
    try {
      const res = await apiClient.put(`/customers/${editingCustomer.customerId}`, {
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

      toast.success(`Updated profile for "${updated.fullName}".`, 'Profile Saved');
      setEditingCustomer(null);
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to update policy holder details.');
      setEditError(msg);
      toast.error(msg);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleRemoveCustomer = async (customer) => {
    setRemovingId(customer.customerId);
    try {
      const res = await apiClient.delete(`/customers/${customer.customerId}`);
      if (res.data.accountRemoved) {
        toast.info('Your account has been removed and signed out.', 'Account Removed');
        logout();
        navigate('/login', { replace: true });
        return;
      }
      setCustomers((prev) => prev.filter((c) => c.customerId !== customer.customerId));
      setPolicies((prev) => prev.filter((p) => p.customerId !== customer.customerId));
      setRemoveTarget(null);
      toast.success(res.data.message || `Removed "${customer.fullName}".`, 'Policy Holder Removed');
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Unable to remove policy holder.'));
    } finally {
      setRemovingId(null);
    }
  };

  const handleDeregisterPolicy = async (policy) => {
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
      setDeregisterTarget(null);
      toast.success(res.data.message, 'Policy De-registered');
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Unable to de-register policy.'));
    } finally {
      setDeregisteringPolicyNumber(null);
    }
  };

  const removeCustomerPolicies = removeTarget ? policiesByCustomer[removeTarget.customerId] || [] : [];
  const removeBlockingPolicies = removeCustomerPolicies.filter((p) => p.status !== 'CANCELLED');
  const removeHasDependents = Boolean(removeTarget?.self && customers.some((c) => !c.self));

  return (
    <AnimatedPage>
      <div className="page-header">
        <div>
          <h1>Policy Holders &amp; Family</h1>
          <p>
            Manage your own profile and family/dependent policy holders, and inspect every policy held under each
            member.
          </p>
        </div>
        {!isAdmin && (
          <div className="actions-row" style={{ marginTop: 0 }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setShowAddModal(true)}
            >
              <UserPlus size={16} />
              <span>Add Policy Holder</span>
            </button>
          </div>
        )}
      </div>

      {isAdmin && (
        <div className="admin-banner">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <ShieldCheck size={20} color="var(--brand-primary)" />
            <div>
              <strong style={{ fontSize: '0.9rem' }}>Operations Admin Session</strong>
              <div className="admin-banner-sub">
                Customer family/dependent management is available for customer accounts. Use Policy Search to inspect
                customers across the platform.
              </div>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="alert alert-error" role="alert">
          <AlertTriangle size={18} />
          <div className="alert-content">{error}</div>
        </div>
      )}

      {loading ? (
        <SkeletonCardGrid count={4} />
      ) : (
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-card-top">
              <span className="stat-label">Total Policy Holders</span>
              <span className="stat-icon info">
                <Users size={18} />
              </span>
            </div>
            <div className="stat-value">
              <AnimatedCounter value={customers.length} />
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-card-top">
              <span className="stat-label">Total Policies</span>
              <span className="stat-icon">
                <Shield size={18} />
              </span>
            </div>
            <div className="stat-value">
              <AnimatedCounter value={policies.length} />
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-card-top">
              <span className="stat-label">Active Sum Insured</span>
              <span className="stat-icon success">
                <Wallet size={18} />
              </span>
            </div>
            <div className="stat-value">
              <AnimatedCounter value={totalSumInsured} formatter={formatCurrency} />
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-card-top">
              <span className="stat-label">Premium Commitment</span>
              <span className="stat-icon warning">
                <CreditCard size={18} />
              </span>
            </div>
            <div className="stat-value">
              <AnimatedCounter value={totalPayable} formatter={formatCurrency} />
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <div className="card">
          <SkeletonTable rows={3} columns={5} />
        </div>
      ) : customers.length === 0 ? (
        <section className="card">
          <EmptyState
            icon={Users}
            title={isAdmin ? 'Customer accounts manage family members here' : 'No policy holders found'}
            description={
              isAdmin
                ? 'Sign in with a customer account to add and manage dependent policy holders.'
                : 'Add a family member or dependent to register policies and track schedules together.'
            }
            action={
              !isAdmin && (
                <button type="button" className="btn btn-primary" onClick={() => setShowAddModal(true)}>
                  <UserPlus size={16} />
                  <span>Add Policy Holder</span>
                </button>
              )
            }
          />
        </section>
      ) : (
        customers.map((customer) => {
          const customerPolicies = policiesByCustomer[customer.customerId] || [];
          const activeCustomerPolicies = customerPolicies.filter((p) => p.status !== 'CANCELLED');
          const customerCoverage = activeCustomerPolicies.reduce((sum, p) => sum + Number(p.sumInsured || 0), 0);
          const age = calculateAgeFromDob(customer.dateOfBirth);

          return (
            <section className="card" key={customer.customerId}>
              <div className="card-header" style={{ alignItems: 'flex-start' }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.9rem', flexWrap: 'wrap' }}>
                  <div className="avatar-circle lg">{getInitials(customer.fullName)}</div>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
                      <h2 style={{ margin: 0 }}>{customer.fullName}</h2>
                      <span className={`badge ${customer.self ? 'badge-info' : 'badge-neutral'}`}>
                        {customer.self ? 'Account Holder (Self)' : 'Family / Dependent'}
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
                        fontSize: '0.85rem',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Calendar size={14} color="var(--brand-primary)" />
                        <span className="tabular-nums">{customer.dateOfBirth} ({age} yrs)</span>
                      </span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Phone size={14} color="var(--brand-primary)" />
                        <span>{customer.phone}</span>
                      </span>
                      {customer.email && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                          <Mail size={14} color="var(--brand-primary)" />
                          <span>{customer.email}</span>
                        </span>
                      )}
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Shield size={14} color="var(--success)" />
                        <strong className="tabular-nums">Coverage: {formatCurrency(customerCoverage)}</strong>
                      </span>
                    </div>
                  </div>
                </div>

                <div className="actions-row" style={{ marginTop: 0 }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => navigate(`/register-policy?customerId=${customer.customerId}`)}
                  >
                    <FilePlus2 size={14} />
                    <span>Register Policy</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => openEditModal(customer)}
                  >
                    <Edit3 size={14} />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger-outline btn-sm"
                    onClick={() => setRemoveTarget(customer)}
                  >
                    <Trash2 size={14} />
                    <span>Remove</span>
                  </button>
                </div>
              </div>

              {customerPolicies.length === 0 ? (
                <EmptyState
                  compact
                  icon={Shield}
                  title={`No policies registered for ${customer.fullName}`}
                  description="Start a new insurance policy tailored to this member's entry age."
                  action={
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => navigate(`/register-policy?customerId=${customer.customerId}`)}
                    >
                      <FilePlus2 size={14} />
                      <span>Register Policy for {customer.fullName}</span>
                    </button>
                  }
                />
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
                          <td>
                            <span className="id-code">{policy.policyNumber}</span>
                          </td>
                          <td>
                            <strong>{policy.policyName}</strong>
                          </td>
                          <td><StatusBadge value={policy.policyType} /></td>
                          <td>{formatTerm(policy.termMonths)}</td>
                          <td className="tabular-nums">{policy.startDate} → {policy.maturityDate}</td>
                          <td className="tabular-nums">
                            {formatCurrency(policy.premiumAmount)} / {formatFrequency(policy.premiumFrequency)}
                          </td>
                          <td className="tabular-nums">{formatCurrency(policy.sumInsured)}</td>
                          <td className="tabular-nums">{formatCurrency(policy.totalPremiumPayable)}</td>
                          <td><StatusBadge value={policy.status} /></td>
                          <td>
                            <div className="actions-row" style={{ marginTop: 0, gap: '0.4rem' }}>
                              {policy.status !== 'CANCELLED' && (
                                <>
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() =>
                                      navigate(`/payments?policyNumber=${encodeURIComponent(policy.policyNumber)}`)
                                    }
                                  >
                                    Manage Payments
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-danger-outline btn-sm"
                                    onClick={() => setDeregisterTarget(policy)}
                                  >
                                    De-register
                                  </button>
                                </>
                              )}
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

      {/* Add Policy Holder Modal */}
      <Modal
        open={showAddModal}
        onClose={() => setShowAddModal(false)}
        size="md"
        title={
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
            <UserPlus size={19} color="var(--brand-primary)" />
            <span>Add Policy Holder / Family Member</span>
          </span>
        }
        subtitle="Create a dependent or family member profile to check eligibility and register policies."
      >
        <AddCustomerForm
          embedded
          submitLabel="Add Policy Holder"
          onCreated={handleCustomerCreated}
          onCancel={() => setShowAddModal(false)}
        />
      </Modal>

      {/* Edit Policy Holder Modal */}
      <Modal
        open={Boolean(editingCustomer)}
        onClose={() => (savingEdit ? undefined : setEditingCustomer(null))}
        closeOnBackdrop={!savingEdit}
        size="md"
        title={
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
            <Edit3 size={19} color="var(--brand-primary)" />
            <span>Edit Profile — {editingCustomer?.fullName}</span>
          </span>
        }
        subtitle="Update contact details or date of birth. Changes sync automatically with active policies."
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={savingEdit}
              onClick={() => setEditingCustomer(null)}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="edit-customer-modal-form"
              className="btn btn-primary"
              disabled={savingEdit}
            >
              {savingEdit ? 'Saving...' : 'Save Changes'}
            </button>
          </>
        }
      >
        {editError && (
          <div className="alert alert-error" role="alert">
            <AlertTriangle size={17} />
            <div className="alert-content">{editError}</div>
          </div>
        )}
        <form id="edit-customer-modal-form" onSubmit={handleSaveEdit} noValidate>
          <div className="form-grid">
            <div className="form-field">
              <label htmlFor="modal-edit-name">Full Name *</label>
              <input
                id="modal-edit-name"
                type="text"
                value={editForm.fullName}
                onChange={(e) => setEditForm((prev) => ({ ...prev, fullName: e.target.value }))}
              />
            </div>
            <div className="form-field">
              <label htmlFor="modal-edit-dob">Date of Birth *</label>
              <input
                id="modal-edit-dob"
                type="date"
                max={todayIso}
                value={editForm.dateOfBirth}
                onChange={(e) => setEditForm((prev) => ({ ...prev, dateOfBirth: e.target.value }))}
              />
            </div>
            <div className="form-field">
              <label htmlFor="modal-edit-phone">Phone Number *</label>
              <input
                id="modal-edit-phone"
                type="text"
                value={editForm.phone}
                onChange={(e) => setEditForm((prev) => ({ ...prev, phone: e.target.value }))}
              />
            </div>
            <div className="form-field">
              <label htmlFor="modal-edit-email">
                Email {editingCustomer?.self ? '(Login Email *)' : '(Optional)'}
              </label>
              <input
                id="modal-edit-email"
                type="email"
                value={editForm.email}
                onChange={(e) => setEditForm((prev) => ({ ...prev, email: e.target.value }))}
              />
            </div>
          </div>
        </form>
      </Modal>

      {/* Remove Customer & Policy Cross-Check Modal */}
      <ConfirmDialog
        open={Boolean(removeTarget)}
        onClose={() => setRemoveTarget(null)}
        onConfirm={
          !removeHasDependents && removeBlockingPolicies.length === 0
            ? () => handleRemoveCustomer(removeTarget)
            : undefined
        }
        loading={removingId === removeTarget?.customerId}
        confirmLabel="Confirm Remove"
        title={
          removeTarget?.self
            ? `Remove account (${removeTarget?.fullName})?`
            : `Remove "${removeTarget?.fullName}"?`
        }
      >
        {removeHasDependents ? (
          <div className="alert alert-warning" style={{ marginBottom: 0 }}>
            <AlertTriangle size={18} />
            <div className="alert-content">
              <strong>Managed dependents exist.</strong> Please remove all managed family/dependent policy holders
              first before removing the primary account holder.
            </div>
          </div>
        ) : removeBlockingPolicies.length > 0 ? (
          <div>
            <div className="alert alert-error">
              <AlertTriangle size={18} />
              <div className="alert-content">
                <strong>Policy Cross-Check Alert:</strong> {removeTarget?.fullName} has{' '}
                {removeBlockingPolicies.length} active policy/policies. De-register them first:
              </div>
            </div>
            <div style={{ display: 'grid', gap: '0.55rem' }}>
              {removeBlockingPolicies.map((p) => (
                <div
                  key={p.policyId}
                  className="sub-panel"
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.6rem', padding: '0.7rem 0.85rem' }}
                >
                  <div>
                    <span className="id-code">{p.policyNumber}</span>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                      {p.policyName} ({p.status})
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-danger-outline btn-sm"
                    disabled={deregisteringPolicyNumber === p.policyNumber}
                    onClick={() => handleDeregisterPolicy(p)}
                  >
                    {deregisteringPolicyNumber === p.policyNumber ? 'De-registering...' : 'De-register'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
            {removeTarget?.self
              ? 'Removing your account will sign you out and disable future logins.'
              : removeCustomerPolicies.length > 0
                ? 'This will remove the policy holder from your active list while preserving cancelled policy/claim history.'
                : 'This will permanently remove this customer profile from your account.'}
          </p>
        )}
      </ConfirmDialog>

      {/* De-register Single Policy Modal */}
      <ConfirmDialog
        open={Boolean(deregisterTarget)}
        onClose={() => setDeregisterTarget(null)}
        onConfirm={() => handleDeregisterPolicy(deregisterTarget)}
        loading={deregisteringPolicyNumber === deregisterTarget?.policyNumber}
        confirmLabel="Confirm De-register"
        title={`De-register ${deregisterTarget?.policyNumber}?`}
        message={`Are you sure you want to de-register "${deregisterTarget?.policyName}" for ${deregisterTarget?.customerName}? Unpaid policies with no payments or claims are deleted; otherwise they are marked CANCELLED.`}
      />
    </AnimatedPage>
  );
}
