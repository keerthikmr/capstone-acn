import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CalendarRange,
  CheckCircle2,
  Printer,
  ShieldCheck,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import apiClient, { extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import AddCustomerForm from '../components/AddCustomerForm';
import AnimatedPage from '../components/ui/AnimatedPage';
import EmptyState from '../components/ui/EmptyState';
import Modal from '../components/ui/Modal';
import { SkeletonCardGrid, SkeletonTable } from '../components/ui/Skeleton';
import StatusBadge from '../components/StatusBadge';
import AgeEligibilityGauge from '../components/widgets/AgeEligibilityGauge';
import PolicyCalculatorReceipt from '../components/widgets/PolicyCalculatorReceipt';
import {
  buildInstallmentPreview,
  calculateAgeOnDate,
  calculateMaturityDate,
  calculateTotalPremium,
  formatCurrency,
  formatFrequency,
  formatTerm,
  getTodayLocalIso,
} from '../utils/formatters';

export default function PolicyRegistrationPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [searchParams] = useSearchParams();

  const initialProductId = searchParams.get('productId') || '';
  const initialCustomerId = searchParams.get('customerId') || '';
  const recommendationItemId = searchParams.get('recommendationItemId');

  const [customers, setCustomers] = useState([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState(initialCustomerId);
  const [showAddCustomerModal, setShowAddCustomerModal] = useState(false);

  const [availableProducts, setAvailableProducts] = useState([]);
  const [selectedProductId, setSelectedProductId] = useState(initialProductId);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [startDate, setStartDate] = useState(() => getTodayLocalIso());

  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmation, setConfirmation] = useState(null);

  const applySelectedProduct = (product) => {
    if (!product) {
      setSelectedProductId('');
      setSelectedProduct(null);
      return;
    }
    setSelectedProductId(String(product.productId));
    setSelectedProduct(product);
  };

  const loadProductsForCustomer = async (customerId, preferredProductId) => {
    setLoadingProducts(true);
    try {
      const res = await apiClient.get('/products/available', {
        params: customerId ? { customerId } : undefined,
      });
      const products = res.data || [];
      setAvailableProducts(products);

      const targetProdId = preferredProductId || '';
      if (targetProdId) {
        const found = products.find((p) => String(p.productId) === String(targetProdId));
        if (found) {
          applySelectedProduct(found);
        } else {
          const singleRes = await apiClient.get(`/products/${targetProdId}`);
          applySelectedProduct(singleRes.data);
        }
      } else if (products.length > 0) {
        applySelectedProduct(products[0]);
      } else {
        applySelectedProduct(null);
      }
    } finally {
      setLoadingProducts(false);
    }
  };

  useEffect(() => {
    let active = true;
    async function init() {
      setLoading(true);
      setError('');
      try {
        let loadedCustomers = [];
        try {
          const customersRes = await apiClient.get('/customers');
          if (Array.isArray(customersRes?.data)) {
            loadedCustomers = customersRes.data;
          }
        } catch {
          // Non-blocking fallback when no customer profiles endpoint data applies
        }
        if (!active) return;

        setCustomers(loadedCustomers);
        const matchedCustomer =
          loadedCustomers.find((c) => String(c.customerId) === String(initialCustomerId)) ||
          loadedCustomers.find((c) => c.self) ||
          loadedCustomers[0] ||
          null;

        const resolvedCustomerId = matchedCustomer ? String(matchedCustomer.customerId) : '';
        setSelectedCustomerId(resolvedCustomerId);
        await loadProductsForCustomer(resolvedCustomerId, initialProductId);
      } catch (err) {
        if (active) {
          const msg = extractErrorMessage(err, 'Unable to load policy registration details.');
          setError(msg);
          toast.error(msg);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    init();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCustomerId, initialProductId]);

  const activeCustomer = useMemo(
    () => customers.find((c) => String(c.customerId) === String(selectedCustomerId)) || user || null,
    [customers, selectedCustomerId, user]
  );

  const handleCustomerChange = async (value) => {
    setError('');
    setConfirmation(null);
    if (value === '__NEW__') {
      setShowAddCustomerModal(true);
      return;
    }
    setSelectedCustomerId(value);
    try {
      await loadProductsForCustomer(value, selectedProductId || initialProductId);
    } catch (err) {
      const msg = extractErrorMessage(err, 'Unable to load available products for selected customer.');
      setError(msg);
      toast.error(msg);
    }
  };

  const handleCustomerCreated = async (created) => {
    setCustomers((prev) => [...prev, created]);
    const nextId = String(created.customerId);
    setSelectedCustomerId(nextId);
    setShowAddCustomerModal(false);
    setError('');
    setConfirmation(null);
    try {
      await loadProductsForCustomer(nextId, selectedProductId || initialProductId);
    } catch (err) {
      const msg = extractErrorMessage(err, 'Unable to load available products for new customer.');
      setError(msg);
      toast.error(msg);
    }
  };

  const handleProductChange = (newId) => {
    const match = availableProducts.find((p) => String(p.productId) === String(newId));
    applySelectedProduct(match || null);
    setError('');
    setConfirmation(null);
  };

  const effectiveTermMonths = selectedProduct?.termMonths || 0;
  const effectiveFrequency = selectedProduct?.premiumFrequency || 'YEARLY';
  const effectivePremiumAmount = Number(selectedProduct?.premiumAmount || 0);
  const effectiveSumInsured = Number(selectedProduct?.sumInsured || 0);
  const totalPremiumPayable = selectedProduct
    ? calculateTotalPremium(
        selectedProduct.premiumAmount,
        selectedProduct.premiumFrequency,
        selectedProduct.termMonths
      )
    : 0;

  const maturityDate = useMemo(() => {
    if (!selectedProduct || !startDate || !effectiveTermMonths) return '';
    return calculateMaturityDate(startDate, effectiveTermMonths);
  }, [selectedProduct, startDate, effectiveTermMonths]);

  const schedulePreview = useMemo(() => {
    if (!selectedProduct || !startDate) return [];
    return buildInstallmentPreview(
      startDate,
      effectiveTermMonths,
      effectiveFrequency,
      effectivePremiumAmount,
      8
    );
  }, [selectedProduct, startDate, effectiveTermMonths, effectiveFrequency, effectivePremiumAmount]);

  const entryAgeOnStartDate = useMemo(() => {
    if (!activeCustomer?.dateOfBirth || !startDate) return null;
    return calculateAgeOnDate(activeCustomer.dateOfBirth, startDate);
  }, [activeCustomer?.dateOfBirth, startDate]);

  const ageValidation = useMemo(() => {
    if (!activeCustomer?.dateOfBirth || !selectedProduct || !startDate) {
      return { valid: true, message: '', eligibleAlternatives: [] };
    }
    if (startDate < activeCustomer.dateOfBirth) {
      return {
        valid: false,
        message: `Policy Start Date (${startDate}) cannot be earlier than ${activeCustomer.fullName}'s Date of Birth (${activeCustomer.dateOfBirth}).`,
        eligibleAlternatives: [],
      };
    }
    if (entryAgeOnStartDate === null) {
      return { valid: true, message: '', eligibleAlternatives: [] };
    }
    const { minEntryAge, maxEntryAge, policyName } = selectedProduct;
    if (entryAgeOnStartDate < minEntryAge || entryAgeOnStartDate > maxEntryAge) {
      const alternatives = availableProducts.filter(
        (p) =>
          p.productId !== selectedProduct.productId &&
          entryAgeOnStartDate >= p.minEntryAge &&
          entryAgeOnStartDate <= p.maxEntryAge
      );
      const reason =
        entryAgeOnStartDate < minEntryAge
          ? `below the minimum entry age of ${minEntryAge} years`
          : `above the maximum entry age of ${maxEntryAge} years`;
      return {
        valid: false,
        message: `${activeCustomer.fullName} will be ${entryAgeOnStartDate} years old on ${startDate}, which is ${reason} for ${policyName} (eligible entry age: ${minEntryAge}–${maxEntryAge} years).`,
        eligibleAlternatives: alternatives,
      };
    }
    return { valid: true, message: '', eligibleAlternatives: [] };
  }, [activeCustomer, selectedProduct, startDate, entryAgeOnStartDate, availableProducts]);

  const isAlreadyOwned = Boolean(
    selectedProduct &&
      !availableProducts.some((p) => p.productId === selectedProduct.productId)
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!selectedProduct) {
      const msg = 'Please select an insurance product to register.';
      setError(msg);
      toast.error(msg);
      return;
    }
    if (!startDate) {
      const msg = 'Please select a valid policy start date.';
      setError(msg);
      toast.error(msg);
      return;
    }
    if (!ageValidation.valid) {
      setError(ageValidation.message);
      toast.error(ageValidation.message, 'Age Eligibility Restriction');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        productId: Number(selectedProduct.productId),
        startDate,
        recommendationItemId: recommendationItemId ? Number(recommendationItemId) : null,
        customerId: selectedCustomerId ? Number(selectedCustomerId) : null,
      };
      const res = await apiClient.post('/policies', payload);
      setConfirmation(res.data);
      const remaining = availableProducts.filter((p) => p.productId !== selectedProduct.productId);
      setAvailableProducts(remaining);
      toast.success(`Policy ${res.data.policyNumber} registered!`, 'Registration Confirmed');
    } catch (err) {
      const msg = extractErrorMessage(err, 'Policy registration failed.');
      setError(msg);
      toast.error(msg, 'Registration Failed');
    } finally {
      setSubmitting(false);
    }
  };

  const productOptionsList = useMemo(() => {
    if (
      selectedProduct &&
      !availableProducts.some((p) => p.productId === selectedProduct.productId)
    ) {
      return [selectedProduct, ...availableProducts];
    }
    return availableProducts;
  }, [availableProducts, selectedProduct]);

  return (
    <AnimatedPage>
      <div className="page-header">
        <div>
          <h1>Insurance Policy Registration</h1>
          <p>
            Choose an eligible catalog plan, confirm your policy start date, and review your live installment quote.
          </p>
        </div>
        <Link to="/dashboard" className="btn btn-secondary">
          <ArrowLeft size={16} />
          <span>Back to Dashboard</span>
        </Link>
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          <AlertTriangle size={18} />
          <div className="alert-content">{error}</div>
        </div>
      )}

      {loading ? (
        <div className="card">
          <SkeletonCardGrid count={3} />
          <SkeletonTable rows={3} columns={4} />
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate>
          <div className="configurator-grid">
            <div style={{ display: 'grid', gap: '1.25rem' }}>
              {/* Policyholder Strip */}
              <section className="card" style={{ marginBottom: 0 }}>
                <div className="card-header" style={{ marginBottom: '0.85rem' }}>
                  <h2>
                    <UserCheck size={18} color="var(--brand-primary)" />
                    <span>Policyholder Profile</span>
                  </h2>
                  {customers.length > 0 ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setShowAddCustomerModal(true)}
                    >
                      <UserPlus size={14} />
                      <span>Add Member</span>
                    </button>
                  ) : (
                    <span className="badge badge-neutral">Verified Account</span>
                  )}
                </div>

                {customers.length > 0 && (
                  <div className="form-field" style={{ marginBottom: '0.9rem' }}>
                    <label htmlFor="customer-select">Registering Policy For</label>
                    <select
                      id="customer-select"
                      name="customerId"
                      value={selectedCustomerId}
                      onChange={(e) => handleCustomerChange(e.target.value)}
                    >
                      {customers.map((c) => (
                        <option key={c.customerId} value={c.customerId}>
                          {c.fullName} {c.self ? '(Self)' : '(Family / Dependent)'} — DOB: {c.dateOfBirth}
                        </option>
                      ))}
                      <option value="__NEW__">+ Add New Customer / Family Member...</option>
                    </select>
                  </div>
                )}

                <div className="policy-card-meta-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
                  <div>
                    <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>
                      Full Name
                    </span>
                    <strong>{activeCustomer?.fullName || '—'}</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>
                      Date of Birth
                    </span>
                    <strong className="tabular-nums">{activeCustomer?.dateOfBirth || 'Not set'}</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>
                      Contact
                    </span>
                    <strong>{[activeCustomer?.phone, activeCustomer?.email].filter(Boolean).join(' · ') || '—'}</strong>
                  </div>
                </div>
              </section>

              {/* Plan Selection & Dates */}
              <section className="card" style={{ marginBottom: 0 }}>
                <div className="card-header">
                  <div>
                    <h2>
                      <ShieldCheck size={18} color="var(--brand-primary)" />
                      <span>Plan &amp; Schedule Configuration</span>
                    </h2>
                    <p className="section-subtitle">
                      Select an insurance plan and choose your coverage start date.
                    </p>
                  </div>
                </div>

                {loadingProducts ? (
                  <SkeletonTable rows={3} columns={4} />
                ) : !selectedProduct && availableProducts.length === 0 ? (
                  <EmptyState
                    compact
                    icon={ShieldCheck}
                    title="All catalog products are registered"
                    description={`${activeCustomer?.fullName || 'This policyholder'} has already registered for every active insurance product currently in the catalog.`}
                    action={
                      <Link to="/dashboard" className="btn btn-primary btn-sm">
                        <span>View Dashboard</span>
                      </Link>
                    }
                  />
                ) : (
                  <>
                    <div className="form-grid" style={{ marginBottom: '1rem' }}>
                      <div className="form-field">
                        <label htmlFor="product-select">Selected Insurance Product</label>
                        <select
                          id="product-select"
                          name="productId"
                          className={!ageValidation.valid ? 'field-invalid' : ''}
                          value={selectedProductId}
                          onChange={(e) => handleProductChange(e.target.value)}
                        >
                          {productOptionsList.map((p) => (
                            <option key={p.productId} value={p.productId}>
                              {p.policyName} ({p.productCode}) · Ages {p.minEntryAge}–{p.maxEntryAge}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="form-field">
                        <label htmlFor="start-date">Policy Start Date</label>
                        <input
                          id="start-date"
                          name="startDate"
                          type="date"
                          className={!ageValidation.valid ? 'field-invalid' : ''}
                          value={startDate}
                          onChange={(e) => setStartDate(e.target.value)}
                          required
                        />
                      </div>

                      <div className="form-field">
                        <label htmlFor="maturity-date">Calculated Maturity Date</label>
                        <input
                          id="maturity-date"
                          type="text"
                          className="tabular-nums"
                          value={maturityDate}
                          readOnly
                        />
                      </div>
                    </div>

                    {productOptionsList.length > 1 && (
                      <div style={{ marginBottom: '0.5rem' }}>
                        <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.45rem' }}>
                          Quick Plan Comparison
                        </div>
                        <div className="option-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
                          {productOptionsList.map((p) => {
                            const isSelected = String(p.productId) === String(selectedProductId);
                            return (
                              <button
                                key={p.productId}
                                type="button"
                                className={`option-card ${isSelected ? 'selected' : ''}`}
                                onClick={() => handleProductChange(String(p.productId))}
                              >
                                <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center', gap: '0.4rem' }}>
                                  <span className="option-card-title" style={{ fontSize: '0.86rem' }}>{p.policyName}</span>
                                  <StatusBadge value={p.policyType} />
                                </div>
                                <span className="option-card-sub tabular-nums">
                                  Cover {formatCurrency(p.sumInsured)} · {formatCurrency(p.premiumAmount)} / {formatFrequency(p.premiumFrequency)}
                                </span>
                                <span className="option-card-sub tabular-nums">
                                  {formatTerm(p.termMonths)} · Ages {p.minEntryAge}–{p.maxEntryAge}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {isAlreadyOwned && (
                      <div className="alert alert-warning" style={{ marginTop: '0.9rem', marginBottom: 0 }}>
                        <AlertTriangle size={17} />
                        <div className="alert-content" style={{ fontSize: '0.84rem' }}>
                          <strong>Already Registered:</strong> {activeCustomer?.fullName || 'This policyholder'} already owns a policy for{' '}
                          <strong>{selectedProduct?.policyName}</strong>. Please choose another available plan.
                        </div>
                      </div>
                    )}

                    {selectedProduct && (
                      <AgeEligibilityGauge
                        customerName={activeCustomer?.fullName}
                        startDate={startDate}
                        age={entryAgeOnStartDate}
                        minEntryAge={selectedProduct.minEntryAge}
                        maxEntryAge={selectedProduct.maxEntryAge}
                        valid={ageValidation.valid}
                        message={ageValidation.message}
                        eligibleAlternatives={ageValidation.eligibleAlternatives}
                        onSelectAlternative={(altId) => handleProductChange(altId)}
                      />
                    )}
                  </>
                )}
              </section>
            </div>

            <PolicyCalculatorReceipt
              product={selectedProduct}
              customer={activeCustomer}
              startDate={startDate}
              maturityDate={maturityDate}
              effectiveTermMonths={effectiveTermMonths}
              effectiveFrequency={effectiveFrequency}
              effectivePremiumAmount={effectivePremiumAmount}
              effectiveSumInsured={effectiveSumInsured}
              totalPremiumPayable={totalPremiumPayable}
              submitting={submitting}
              disabled={submitting || !selectedProduct || !ageValidation.valid || isAlreadyOwned}
              onOpenSchedulePreview={schedulePreview.length > 0 ? () => setShowScheduleModal(true) : undefined}
            />
          </div>
        </form>
      )}

      <Modal
        open={showScheduleModal}
        onClose={() => setShowScheduleModal(false)}
        size="lg"
        title={
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
            <CalendarRange size={19} color="var(--brand-primary)" />
            <span>Projected Installment Schedule</span>
          </span>
        }
        subtitle={`Previewing ${selectedProduct?.policyName || ''} starting ${startDate} with 1-month grace periods.`}
        footer={
          <button type="button" className="btn btn-primary" onClick={() => setShowScheduleModal(false)}>
            Done
          </button>
        }
      >
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Installment #</th>
                <th>Due Date</th>
                <th>Grace Period End</th>
                <th>Scheduled Amount</th>
              </tr>
            </thead>
            <tbody>
              {schedulePreview.map((row) => (
                <tr key={row.installmentNumber}>
                  <td className="tabular-nums">
                    {row.isFinalJump ? `... #${row.installmentNumber} (Final)` : `#${row.installmentNumber}`}
                  </td>
                  <td className="tabular-nums">{row.dueDate}</td>
                  <td className="tabular-nums">{row.graceEndDate}</td>
                  <td className="tabular-nums"><strong>{formatCurrency(row.amount)}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Modal>

      <Modal
        open={Boolean(confirmation)}
        onClose={() => setConfirmation(null)}
        size="md"
        title={
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
            <CheckCircle2 size={21} color="var(--success)" />
            <span>Policy Registration Confirmed</span>
          </span>
        }
        subtitle={confirmation?.message}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => window.print()}>
              <Printer size={15} />
              <span>Print / Save Summary</span>
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setConfirmation(null)}>
              Register Another
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() =>
                navigate(`/payments?policyNumber=${encodeURIComponent(confirmation.policyNumber)}`)
              }
            >
              <span>View Payment Schedule</span>
              <ArrowRight size={15} />
            </button>
          </>
        }
      >
        {confirmation && (
          <div style={{ display: 'grid', gap: '0.9rem' }}>
            <div className="quote-highlight-box" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: 0 }}>
              <div>
                <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--brand-primary-dark)' }}>
                  Generated Policy Identifier
                </div>
                <span className="id-code" style={{ fontSize: '1.22rem', fontWeight: 800, color: 'var(--brand-primary-dark)' }}>
                  {confirmation.policyNumber}
                </span>
              </div>
              <span className="badge badge-success">ACTIVE</span>
            </div>

            <div className="policy-card-meta-grid">
              <div>
                <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Policyholder</span>
                <strong>{confirmation.customerName}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Policy Name</span>
                <strong>{confirmation.policyName}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Start Date</span>
                <strong className="tabular-nums">{confirmation.startDate}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Maturity Date</span>
                <strong className="tabular-nums">{confirmation.maturityDate}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Installment Premium</span>
                <strong className="tabular-nums">{formatCurrency(confirmation.premiumAmount)}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Total Payable</span>
                <strong className="tabular-nums">{formatCurrency(confirmation.totalPremiumPayable)}</strong>
              </div>
            </div>
          </div>
        )}
      </Modal>
      <Modal
        open={showAddCustomerModal}
        onClose={() => setShowAddCustomerModal(false)}
        size="md"
        title={
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
            <UserPlus size={19} color="var(--brand-primary)" />
            <span>Add New Customer / Family Member</span>
          </span>
        }
        subtitle="Create a dependent or family member profile to check eligibility and register policies."
      >
        <AddCustomerForm
          embedded
          submitLabel="Save & Select Policyholder"
          onCreated={handleCustomerCreated}
          onCancel={() => setShowAddCustomerModal(false)}
        />
      </Modal>
    </AnimatedPage>
  );
}
