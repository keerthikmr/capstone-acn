import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CalendarRange,
  CheckCircle2,
  Printer,
  ShieldCheck,
  Sliders,
  UserPlus,
} from 'lucide-react';
import apiClient, { extractErrorMessage } from '../api/client';
import { useToast } from '../context/ToastContext';
import AddCustomerForm from '../components/AddCustomerForm';
import AnimatedPage from '../components/ui/AnimatedPage';
import EmptyState from '../components/ui/EmptyState';
import Modal from '../components/ui/Modal';
import { SkeletonCardGrid, SkeletonTable } from '../components/ui/Skeleton';
import AgeEligibilityGauge from '../components/widgets/AgeEligibilityGauge';
import PolicyCalculatorReceipt from '../components/widgets/PolicyCalculatorReceipt';
import {
  calculateAgeOnDate,
  calculateMaturityDate,
  calculateTotalPremium,
  formatCurrency,
  formatFrequency,
  formatTerm,
  getTodayLocalIso,
} from '../utils/formatters';
import {
  FREQUENCY_OPTIONS,
  HEALTH_DEDUCTIBLE_OPTIONS,
  PLAN_OPTIONS,
  RIDER_CATALOG,
  SUM_INSURED_OPTIONS,
  TERM_OPTIONS,
  buildInstallmentPreview,
  calculateCustomQuote,
  createDefaultCustomization,
  isCustomizationChangedFromPreset,
} from '../utils/policyCustomization';

export default function PolicyRegistrationPage() {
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

  const [isCustomized, setIsCustomized] = useState(false);
  const [customization, setCustomization] = useState(() => createDefaultCustomization(null));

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
    setCustomization(createDefaultCustomization(product));
  };

  const loadProductsForCustomer = async (customerId, preferredProductId) => {
    setLoadingProducts(true);
    try {
      const res = await apiClient.get('/products/available', {
        params: customerId ? { customerId } : undefined,
      });
      setAvailableProducts(res.data);

      const targetProdId = preferredProductId || '';
      if (targetProdId) {
        const found = res.data.find((p) => String(p.productId) === String(targetProdId));
        if (found) {
          applySelectedProduct(found);
        } else {
          const singleRes = await apiClient.get(`/products/${targetProdId}`);
          applySelectedProduct(singleRes.data);
        }
      } else if (res.data.length > 0) {
        applySelectedProduct(res.data[0]);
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
        const customersRes = await apiClient.get('/customers');
        if (!active) return;
        setCustomers(customersRes.data);

        const matchedCustomer =
          customersRes.data.find((c) => String(c.customerId) === String(initialCustomerId)) ||
          customersRes.data.find((c) => c.self) ||
          customersRes.data[0];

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

  const selectedCustomer = useMemo(
    () => customers.find((c) => String(c.customerId) === String(selectedCustomerId)) || null,
    [customers, selectedCustomerId]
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
    const newId = String(created.customerId);
    setSelectedCustomerId(newId);
    setShowAddCustomerModal(false);
    setError('');
    setConfirmation(null);
    try {
      await loadProductsForCustomer(newId, selectedProductId || initialProductId);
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

  const handleModeChange = (customMode) => {
    setIsCustomized(customMode);
    if (selectedProduct) {
      setCustomization(createDefaultCustomization(selectedProduct));
    }
    setError('');
    setConfirmation(null);
  };

  const toggleRider = (code) => {
    setCustomization((prev) => {
      const exists = prev.riders.includes(code);
      return {
        ...prev,
        riders: exists ? prev.riders.filter((c) => c !== code) : [...prev.riders, code],
      };
    });
  };

  const customQuote = useMemo(() => {
    if (!isCustomized || !selectedProduct) return null;
    return calculateCustomQuote(selectedProduct, selectedCustomer?.dateOfBirth, customization);
  }, [isCustomized, selectedProduct, selectedCustomer, customization]);

  const effectiveTermMonths =
    isCustomized && customQuote ? customQuote.termMonths : selectedProduct?.termMonths || 0;

  const effectiveFrequency =
    isCustomized && customQuote
      ? customQuote.frequency
      : selectedProduct?.premiumFrequency || 'YEARLY';

  const effectivePremiumAmount =
    isCustomized && customQuote
      ? customQuote.installmentPremium
      : Number(selectedProduct?.premiumAmount || 0);

  const effectiveSumInsured =
    isCustomized && customQuote
      ? customQuote.sumInsured
      : Number(selectedProduct?.sumInsured || 0);

  const totalPremiumPayable =
    isCustomized && customQuote
      ? customQuote.totalPremiumPayable
      : selectedProduct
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

  const sumInsuredChoices = useMemo(() => {
    if (!selectedProduct) return [];
    const baseList = SUM_INSURED_OPTIONS[selectedProduct.policyType] || [];
    const presetVal = Number(selectedProduct.sumInsured);
    if (baseList.some((opt) => opt.value === presetVal)) {
      return baseList;
    }
    return [{ value: presetVal, label: `${formatCurrency(presetVal)} (Preset)` }, ...baseList].sort(
      (a, b) => a.value - b.value
    );
  }, [selectedProduct]);

  const termChoices = useMemo(() => {
    if (!selectedProduct) return [];
    const baseList = TERM_OPTIONS[selectedProduct.policyType] || [];
    const presetTerm = Number(selectedProduct.termMonths);
    if (baseList.some((opt) => opt.value === presetTerm)) {
      return baseList;
    }
    return [{ value: presetTerm, label: `${formatTerm(presetTerm)} (Preset)` }, ...baseList].sort(
      (a, b) => a.value - b.value
    );
  }, [selectedProduct]);

  const customizationChanged = isCustomized
    ? isCustomizationChangedFromPreset(selectedProduct, customization)
    : false;

  const entryAgeOnStartDate = useMemo(() => {
    if (!selectedCustomer?.dateOfBirth || !startDate) return null;
    return calculateAgeOnDate(selectedCustomer.dateOfBirth, startDate);
  }, [selectedCustomer, startDate]);

  const ageValidation = useMemo(() => {
    if (!selectedCustomer || !selectedProduct || !startDate) {
      return { valid: true, message: '', eligibleAlternatives: [] };
    }
    if (startDate < selectedCustomer.dateOfBirth) {
      return {
        valid: false,
        message: `Policy Start Date (${startDate}) cannot be earlier than ${selectedCustomer.fullName}'s Date of Birth (${selectedCustomer.dateOfBirth}).`,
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
        message: `${selectedCustomer.fullName} will be ${entryAgeOnStartDate} years old on ${startDate}, which is ${reason} for ${policyName} (eligible entry age: ${minEntryAge}–${maxEntryAge} years).`,
        eligibleAlternatives: alternatives,
      };
    }
    return { valid: true, message: '', eligibleAlternatives: [] };
  }, [selectedCustomer, selectedProduct, startDate, entryAgeOnStartDate, availableProducts]);

  const isAlreadyOwned = Boolean(
    selectedProduct &&
      !availableProducts.some((p) => p.productId === selectedProduct.productId)
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!selectedCustomer) {
      const msg = 'Please select a customer to register the policy for.';
      setError(msg);
      toast.error(msg);
      return;
    }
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
    if (isCustomized && !customizationChanged) {
      const msg =
        'Please customize at least one option (coverage, term, frequency, variant, or rider) or choose Standard Preset mode.';
      setError(msg);
      toast.warning(msg, 'No Custom Changes');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        productId: Number(selectedProduct.productId),
        startDate,
        recommendationItemId: recommendationItemId ? Number(recommendationItemId) : null,
        customerId: Number(selectedCustomer.customerId),
        customized: isCustomized,
        customization: isCustomized
          ? {
              termMonths: Number(customization.termMonths),
              premiumFrequency: customization.premiumFrequency,
              sumInsured: Number(customization.sumInsured),
              planOption: customization.planOption,
              deductibleOption:
                selectedProduct.policyType === 'HEALTH' ? customization.deductibleOption : 'NONE',
              riders: customization.riders,
              customPolicyName: customization.customPolicyName.trim() || null,
            }
          : null,
      };
      const res = await apiClient.post('/policies', payload);
      setConfirmation(res.data);
      setAvailableProducts((prev) => prev.filter((p) => p.productId !== selectedProduct.productId));
      setIsCustomized(false);
      toast.success(`Policy ${res.data.policyNumber} registered!`, 'Registration Confirmed');
    } catch (err) {
      const msg = extractErrorMessage(err, 'Policy registration failed.');
      setError(msg);
      toast.error(msg, 'Registration Failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatedPage>
      <div className="page-header">
        <div>
          <h1>Insurance Policy Registration</h1>
          <p>
            Select a catalog preset as-is or configure Indian coverage tiers, tenure, billing frequency, and add-on
            riders with live quote and schedule calculations.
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
            {/* Left Column: Guided Configurator */}
            <div>
              <section className="card">
                <div className="card-header">
                  <h2>1. Policyholder &amp; Base Preset</h2>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setShowAddCustomerModal(true)}
                  >
                    <UserPlus size={15} />
                    <span>Add New Customer</span>
                  </button>
                </div>

                {!selectedProduct && availableProducts.length === 0 && !loadingProducts ? (
                  <EmptyState
                    compact
                    icon={ShieldCheck}
                    title="No unregistered plans remaining"
                    description={`All active insurance products are already registered for ${selectedCustomer?.fullName || 'this customer'}. Select another family member or add a new customer.`}
                    action={
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => setShowAddCustomerModal(true)}
                      >
                        <UserPlus size={14} />
                        <span>Add Policy Holder</span>
                      </button>
                    }
                  />
                ) : (
                  <>
                    <div className="form-grid">
                      <div className="form-field">
                        <label htmlFor="customer-select">Select Policyholder</label>
                        <select
                          id="customer-select"
                          name="customerId"
                          className={!ageValidation.valid ? 'field-invalid' : ''}
                          value={selectedCustomerId}
                          onChange={(e) => handleCustomerChange(e.target.value)}
                        >
                          {customers.map((c) => (
                            <option key={c.customerId} value={c.customerId}>
                              {c.fullName} {c.self ? '(Self)' : ''} — DOB {c.dateOfBirth}
                            </option>
                          ))}
                          <option value="__NEW__">+ Add New Customer</option>
                        </select>
                      </div>

                      <div className="form-field">
                        <label htmlFor="product-select">Selected Product / Preset</label>
                        <select
                          id="product-select"
                          name="productId"
                          className={!ageValidation.valid ? 'field-invalid' : ''}
                          value={selectedProductId}
                          disabled={loadingProducts}
                          onChange={(e) => handleProductChange(e.target.value)}
                        >
                          {availableProducts.map((p) => (
                            <option key={p.productId} value={p.productId}>
                              {p.policyName} ({p.productCode}) · Ages {p.minEntryAge}–{p.maxEntryAge}
                            </option>
                          ))}
                          {selectedProduct &&
                            !availableProducts.some((p) => p.productId === selectedProduct.productId) && (
                              <option value={selectedProduct.productId}>
                                {selectedProduct.policyName} ({selectedProduct.productCode}) · Ages{' '}
                                {selectedProduct.minEntryAge}–{selectedProduct.maxEntryAge}
                              </option>
                            )}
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
                        <input id="maturity-date" type="text" value={maturityDate} readOnly />
                      </div>
                    </div>

                    {isAlreadyOwned && !isCustomized && (
                      <div className="alert alert-warning" style={{ marginTop: '0.9rem', marginBottom: 0 }}>
                        <AlertTriangle size={17} />
                        <div className="alert-content" style={{ fontSize: '0.84rem' }}>
                          <strong>Already Owned Preset:</strong> {selectedCustomer?.fullName} already holds{' '}
                          <strong>{selectedProduct?.policyName}</strong>. Switch to <strong>Customize Plan</strong> to
                          register a distinct custom variant or pick another plan.
                        </div>
                      </div>
                    )}

                    {selectedProduct && (
                      <AgeEligibilityGauge
                        customerName={selectedCustomer?.fullName}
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

              {selectedProduct && (
                <section className="card">
                  <div className="card-header">
                    <div>
                      <h2>
                        <Sliders size={18} color="var(--brand-primary)" />
                        <span>2. Configuration Mode</span>
                      </h2>
                      <small style={{ color: 'var(--text-muted)' }}>
                        Register with catalog preset terms or tailor sum insured, tenure, billing mode, and riders.
                      </small>
                    </div>

                    <div className="segmented-control" role="group" aria-label="Registration Mode">
                      <button
                        type="button"
                        className={`segmented-btn ${!isCustomized ? 'active' : ''}`}
                        onClick={() => handleModeChange(false)}
                      >
                        {!isCustomized && (
                          <motion.span
                            layoutId="reg-mode-pill"
                            className="segmented-active-pill"
                            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          />
                        )}
                        <span>Standard Preset (As-Is)</span>
                      </button>
                      <button
                        type="button"
                        className={`segmented-btn ${isCustomized ? 'active' : ''}`}
                        onClick={() => handleModeChange(true)}
                      >
                        {isCustomized && (
                          <motion.span
                            layoutId="reg-mode-pill"
                            className="segmented-active-pill"
                            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          />
                        )}
                        <span>Customize Plan</span>
                      </button>
                    </div>
                  </div>

                  {!isCustomized ? (
                    <div className="sub-panel">
                      <div className="policy-card-meta-grid" style={{ background: 'var(--surface-card)' }}>
                        <div>
                          <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>
                            Customer Contact
                          </span>
                          <strong>
                            {selectedCustomer
                              ? [selectedCustomer.phone, selectedCustomer.email].filter(Boolean).join(' · ')
                              : '—'}
                          </strong>
                        </div>
                        <div>
                          <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>
                            Preset Plan Name
                          </span>
                          <strong>{selectedProduct.policyName}</strong>
                        </div>
                        <div>
                          <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>
                            Preset Sum Insured
                          </span>
                          <strong className="tabular-nums">{formatCurrency(selectedProduct.sumInsured)}</strong>
                        </div>
                        <div>
                          <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>
                            Preset Term &amp; Frequency
                          </span>
                          <strong>
                            {formatTerm(selectedProduct.termMonths)} ·{' '}
                            {formatFrequency(selectedProduct.premiumFrequency)}
                          </strong>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gap: '1.25rem' }}>
                      <div className="form-field">
                        <label htmlFor="custom-policy-name">Unique Custom Policy Name (Optional)</label>
                        <input
                          id="custom-policy-name"
                          name="customPolicyName"
                          type="text"
                          placeholder="Leave blank to auto-assign a unique policy name"
                          value={customization.customPolicyName}
                          onChange={(e) =>
                            setCustomization((prev) => ({ ...prev, customPolicyName: e.target.value }))
                          }
                        />
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 700, marginBottom: '0.5rem' }}>
                          Sum Insured (Coverage Tier)
                        </label>
                        <div className="option-grid">
                          {sumInsuredChoices.map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              className={`option-card ${Number(customization.sumInsured) === opt.value ? 'selected' : ''}`}
                              onClick={() =>
                                setCustomization((prev) => ({ ...prev, sumInsured: opt.value }))
                              }
                            >
                              <span className="option-card-title tabular-nums">
                                {formatCurrency(opt.value)}
                              </span>
                              <span className="option-card-sub">{opt.label}</span>
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 700, marginBottom: '0.5rem' }}>
                          Policy Term
                        </label>
                        <div className="option-grid">
                          {termChoices.map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              className={`option-card ${Number(customization.termMonths) === opt.value ? 'selected' : ''}`}
                              onClick={() =>
                                setCustomization((prev) => ({ ...prev, termMonths: opt.value }))
                              }
                            >
                              <span className="option-card-title">{formatTerm(opt.value)}</span>
                              <span className="option-card-sub">{opt.label}</span>
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 700, marginBottom: '0.5rem' }}>
                          Premium Payment Frequency
                        </label>
                        <div className="option-grid">
                          {FREQUENCY_OPTIONS.map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              className={`option-card ${customization.premiumFrequency === opt.value ? 'selected' : ''}`}
                              onClick={() =>
                                setCustomization((prev) => ({ ...prev, premiumFrequency: opt.value }))
                              }
                            >
                              <span className="option-card-title">{formatFrequency(opt.value)}</span>
                              <span className="option-card-sub">{opt.label}</span>
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="form-grid">
                        <div className="form-field">
                          <label htmlFor="custom-plan-option">
                            {selectedProduct.policyType === 'HEALTH'
                              ? 'Room Rent Category'
                              : selectedProduct.policyType === 'SAVINGS'
                                ? 'Savings Plan Variant'
                                : 'Claim Payout Structure'}
                          </label>
                          <select
                            id="custom-plan-option"
                            name="planOption"
                            value={customization.planOption}
                            onChange={(e) =>
                              setCustomization((prev) => ({ ...prev, planOption: e.target.value }))
                            }
                          >
                            {(PLAN_OPTIONS[selectedProduct.policyType] || []).map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        {selectedProduct.policyType === 'HEALTH' && (
                          <div className="form-field">
                            <label htmlFor="custom-deductible">Co-Pay / Deductible Option</label>
                            <select
                              id="custom-deductible"
                              name="deductibleOption"
                              value={customization.deductibleOption}
                              onChange={(e) =>
                                setCustomization((prev) => ({ ...prev, deductibleOption: e.target.value }))
                              }
                            >
                              {HEALTH_DEDUCTIBLE_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 700, marginBottom: '0.5rem' }}>
                          Optional Add-On Riders
                        </label>
                        <div className="form-grid">
                          {(RIDER_CATALOG[selectedProduct.policyType] || []).map((rider) => {
                            const checked = customization.riders.includes(rider.code);
                            return (
                              <label
                                key={rider.code}
                                htmlFor={`rider-${rider.code}`}
                                className={`option-card ${checked ? 'selected' : ''}`}
                                style={{ flexDirection: 'row', alignItems: 'flex-start', gap: '0.6rem' }}
                              >
                                <input
                                  id={`rider-${rider.code}`}
                                  name={`rider_${rider.code}`}
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleRider(rider.code)}
                                  style={{ width: '17px', height: '17px', marginTop: '0.15rem', accentColor: 'var(--brand-primary)' }}
                                />
                                <div>
                                  <div className="option-card-title">
                                    {rider.label} (+{Math.round(rider.pct * 100)}%)
                                  </div>
                                  <div className="option-card-sub">{rider.desc}</div>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </section>
              )}
            </div>

            {/* Right Column: Sticky Live Quote Receipt */}
            <PolicyCalculatorReceipt
              product={selectedProduct}
              customer={selectedCustomer}
              startDate={startDate}
              maturityDate={maturityDate}
              isCustomized={isCustomized}
              customQuote={customQuote}
              effectiveTermMonths={effectiveTermMonths}
              effectiveFrequency={effectiveFrequency}
              effectivePremiumAmount={effectivePremiumAmount}
              effectiveSumInsured={effectiveSumInsured}
              totalPremiumPayable={totalPremiumPayable}
              selectedRidersCount={customization.riders.length}
              submitting={submitting}
              disabled={submitting || loadingProducts || !selectedProduct || !ageValidation.valid}
              onOpenSchedulePreview={schedulePreview.length > 0 ? () => setShowScheduleModal(true) : undefined}
            />
          </div>
        </form>
      )}

      {/* Add New Customer Modal */}
      <Modal
        open={showAddCustomerModal}
        onClose={() => setShowAddCustomerModal(false)}
        size="md"
        title="Add New Customer / Family Member"
        subtitle="The new policyholder will be selected automatically for policy registration."
      >
        <AddCustomerForm
          embedded
          submitLabel="Save & Select Customer"
          onCreated={handleCustomerCreated}
          onCancel={() => setShowAddCustomerModal(false)}
        />
      </Modal>

      {/* Installment Schedule Preview Modal */}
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
                  <td>
                    {row.isFinalJump ? `... #${row.installmentNumber} (Final)` : `#${row.installmentNumber}`}
                  </td>
                  <td>{row.dueDate}</td>
                  <td>{row.graceEndDate}</td>
                  <td className="tabular-nums"><strong>{formatCurrency(row.amount)}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Modal>

      {/* Registration Confirmed Celebration & Print Modal */}
      <Modal
        open={Boolean(confirmation)}
        onClose={() => setConfirmation(null)}
        size="md"
        title={
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
            <CheckCircle2 size={21} color="var(--success)" />
            <span>Policy Registration Confirmed!</span>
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
                <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--brand-primary-dark)', textTransform: 'uppercase' }}>
                  Generated Policy Identifier
                </div>
                <code style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--brand-primary-dark)' }}>
                  {confirmation.policyNumber}
                </code>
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
                <strong>{confirmation.startDate}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Maturity Date</span>
                <strong>{confirmation.maturityDate}</strong>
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

            {confirmation.customizationSummary && (
              <div className="sub-panel" style={{ fontSize: '0.84rem' }}>
                <strong>Custom Configuration:</strong> {confirmation.customizationSummary}
              </div>
            )}
          </div>
        )}
      </Modal>
    </AnimatedPage>
  );
}
