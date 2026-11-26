import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import apiClient, { extractErrorMessage } from '../api/client';
import AddCustomerForm from '../components/AddCustomerForm';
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
  const [searchParams] = useSearchParams();

  const initialProductId = searchParams.get('productId') || '';
  const initialCustomerId = searchParams.get('customerId') || '';
  const recommendationItemId = searchParams.get('recommendationItemId');

  const [customers, setCustomers] = useState([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState(initialCustomerId);
  const [showAddCustomer, setShowAddCustomer] = useState(false);

  const [availableProducts, setAvailableProducts] = useState([]);
  const [selectedProductId, setSelectedProductId] = useState(initialProductId);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [startDate, setStartDate] = useState(() => getTodayLocalIso());

  const [isCustomized, setIsCustomized] = useState(false);
  const [customization, setCustomization] = useState(() => createDefaultCustomization(null));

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
          setError(extractErrorMessage(err, 'Unable to load policy registration details.'));
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    init();
    return () => {
      active = false;
    };
  }, [initialCustomerId, initialProductId]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => String(c.customerId) === String(selectedCustomerId)) || null,
    [customers, selectedCustomerId]
  );

  const handleCustomerChange = async (value) => {
    setError('');
    setConfirmation(null);
    if (value === '__NEW__') {
      setShowAddCustomer(true);
      return;
    }
    setShowAddCustomer(false);
    setSelectedCustomerId(value);
    try {
      await loadProductsForCustomer(value, selectedProductId || initialProductId);
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to load available products for selected customer.'));
    }
  };

  const handleCustomerCreated = async (created) => {
    setCustomers((prev) => [...prev, created]);
    const newId = String(created.customerId);
    setSelectedCustomerId(newId);
    setShowAddCustomer(false);
    setError('');
    setConfirmation(null);
    try {
      await loadProductsForCustomer(newId, selectedProductId || initialProductId);
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to load available products for new customer.'));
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

  const effectiveTermMonths = isCustomized && customQuote
    ? customQuote.termMonths
    : selectedProduct?.termMonths || 0;

  const effectiveFrequency = isCustomized && customQuote
    ? customQuote.frequency
    : selectedProduct?.premiumFrequency || 'YEARLY';

  const effectivePremiumAmount = isCustomized && customQuote
    ? customQuote.installmentPremium
    : Number(selectedProduct?.premiumAmount || 0);

  const effectiveSumInsured = isCustomized && customQuote
    ? customQuote.sumInsured
    : Number(selectedProduct?.sumInsured || 0);

  const totalPremiumPayable = isCustomized && customQuote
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
      effectivePremiumAmount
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

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setConfirmation(null);

    if (showAddCustomer) {
      setError('Please save the new customer details first (or cancel adding a new customer).');
      return;
    }
    if (!selectedCustomer) {
      setError('Please select a customer to register the policy for.');
      return;
    }
    if (!selectedProduct) {
      setError('Please select an insurance product to register.');
      return;
    }
    if (!startDate) {
      setError('Please select a valid policy start date.');
      return;
    }
    if (!ageValidation.valid) {
      setError(ageValidation.message);
      return;
    }
    if (isCustomized && !customizationChanged) {
      setError('Please customize at least one option (coverage, term, frequency, variant, or rider) or choose Standard Preset mode.');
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
    } catch (err) {
      setError(extractErrorMessage(err, 'Policy registration failed.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Insurance Policy Registration</h1>
          <p>
            Take an existing HealthDekho product as-is, or use it as a preset to customize Indian coverage tiers,
            tenure, payment frequency, and riders with live schedule calculation.
          </p>
        </div>
        <Link to="/dashboard" className="btn btn-secondary">
          Back to Dashboard
        </Link>
      </div>

      {error && <div className="alert alert-error" role="alert">{error}</div>}

      {confirmation && (
        <div className="alert alert-success" role="status">
          <strong>Registration Confirmed!</strong> {confirmation.message} (Policyholder:{' '}
          <strong>{confirmation.customerName}</strong>)
          {confirmation.customizationSummary && (
            <div style={{ marginTop: '0.35rem', fontSize: '0.88rem' }}>
              Configuration: {confirmation.customizationSummary}
            </div>
          )}
          <div style={{ marginTop: '0.5rem' }}>
            Generated Policy Identifier: <strong>{confirmation.policyNumber}</strong> ·{' '}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() =>
                navigate(`/payments?policyNumber=${encodeURIComponent(confirmation.policyNumber)}`)
              }
            >
              View Payment Schedule
            </button>
          </div>
        </div>
      )}

      <section className="card">
        {loading ? (
          <p>Loading policy registration form...</p>
        ) : (
          <>
            <div className="card-header">
              <h2>1. Customer &amp; Base Preset Selection</h2>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setShowAddCustomer((prev) => !prev);
                  setError('');
                }}
              >
                {showAddCustomer ? 'Cancel New Customer' : '+ Add New Customer'}
              </button>
            </div>

            {showAddCustomer && (
              <AddCustomerForm
                submitLabel="Save & Select Customer"
                onCreated={handleCustomerCreated}
                onCancel={() => setShowAddCustomer(false)}
              />
            )}

            {!selectedProduct && availableProducts.length === 0 && !loadingProducts ? (
              <div className="empty-state">
                No unregistered insurance products are available for {selectedCustomer?.fullName || 'this customer'}.
                Select another customer or add a new customer above.
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate>
                <div className="form-grid">
                  <div className="form-field">
                    <label htmlFor="customer-select">Select Customer (Policyholder)</label>
                    <select
                      id="customer-select"
                      name="customerId"
                      className={!ageValidation.valid ? 'field-invalid' : ''}
                      value={showAddCustomer ? '__NEW__' : selectedCustomerId}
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
                    <label htmlFor="cust-name">Customer Name</label>
                    <input id="cust-name" type="text" value={selectedCustomer?.fullName || ''} readOnly />
                  </div>

                  <div className="form-field">
                    <label htmlFor="cust-dob">Date of Birth</label>
                    <input id="cust-dob" type="text" value={selectedCustomer?.dateOfBirth || ''} readOnly />
                  </div>

                  <div className="form-field">
                    <label htmlFor="cust-contact">Contact Information</label>
                    <input
                      id="cust-contact"
                      type="text"
                      value={
                        selectedCustomer
                          ? [selectedCustomer.phone, selectedCustomer.email].filter(Boolean).join(' · ')
                          : ''
                      }
                      readOnly
                    />
                  </div>

                  <div className="form-field">
                    <label htmlFor="product-select">Selected Insurance Product (or Preset)</label>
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
                            {selectedProduct.policyName} ({selectedProduct.productCode}) · Ages {selectedProduct.minEntryAge}–{selectedProduct.maxEntryAge}
                          </option>
                        )}
                    </select>
                    {selectedProduct && entryAgeOnStartDate !== null && (
                      <small
                        style={{
                          color: ageValidation.valid ? 'var(--success)' : 'var(--danger)',
                          fontWeight: 600,
                        }}
                      >
                        Eligible entry age: {selectedProduct.minEntryAge}–{selectedProduct.maxEntryAge} yrs ·{' '}
                        {selectedCustomer?.fullName}&apos;s age on {startDate}: {entryAgeOnStartDate} yrs{' '}
                        {ageValidation.valid ? '(Eligible)' : '(Ineligible)'}
                      </small>
                    )}
                  </div>

                  <div className="form-field">
                    <label>Registration Mode</label>
                    <div className="actions-row" style={{ marginTop: 0 }}>
                      <button
                        type="button"
                        className={`btn btn-sm ${!isCustomized ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => handleModeChange(false)}
                      >
                        Standard Preset (As-Is)
                      </button>
                      <button
                        type="button"
                        className={`btn btn-sm ${isCustomized ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => handleModeChange(true)}
                      >
                        Customize Plan
                      </button>
                    </div>
                  </div>
                </div>

                {selectedProduct && isCustomized && (
                  <div
                    style={{
                      marginTop: '1.25rem',
                      padding: '1.15rem',
                      borderRadius: '10px',
                      background: 'var(--surface-alt)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <div className="card-header" style={{ marginBottom: '0.85rem' }}>
                      <div>
                        <h3 style={{ margin: 0, fontSize: '1.05rem' }}>
                          2. Customize {selectedProduct.policyName} ({selectedProduct.policyType})
                        </h3>
                        <small style={{ color: 'var(--text-muted)' }}>
                          Tailor Indian plan parameters below. Premium recalculates live based on age, tenure,
                          coverage, options, riders, and billing mode.
                        </small>
                      </div>
                      {customQuote && (selectedProduct.policyType === 'TERM' || selectedProduct.policyType === 'SAVINGS') && (
                        <span className="badge badge-info">
                          Riders: +{customQuote.riderPercent}% (IRDAI 30% cap)
                        </span>
                      )}
                    </div>

                    <div className="form-grid">
                      <div className="form-field full-width">
                        <label htmlFor="custom-policy-name">Unique Policy Name (Optional)</label>
                        <input
                          id="custom-policy-name"
                          name="customPolicyName"
                          type="text"
                          placeholder="Leave blank to auto-generate a unique name (e.g., HealthDekho Secure Term (Custom ₹1 Cr · 30Y) [HDP-...])"
                          value={customization.customPolicyName}
                          onChange={(e) =>
                            setCustomization((prev) => ({ ...prev, customPolicyName: e.target.value }))
                          }
                        />
                      </div>

                      <div className="form-field">
                        <label htmlFor="custom-sum-insured">Sum Insured (Coverage Tier)</label>
                        <select
                          id="custom-sum-insured"
                          name="customSumInsured"
                          value={customization.sumInsured}
                          onChange={(e) =>
                            setCustomization((prev) => ({ ...prev, sumInsured: Number(e.target.value) }))
                          }
                        >
                          {sumInsuredChoices.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="form-field">
                        <label htmlFor="custom-term">Policy Term</label>
                        <select
                          id="custom-term"
                          name="customTermMonths"
                          value={customization.termMonths}
                          onChange={(e) =>
                            setCustomization((prev) => ({ ...prev, termMonths: Number(e.target.value) }))
                          }
                        >
                          {termChoices.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="form-field">
                        <label htmlFor="custom-frequency">Premium Payment Frequency</label>
                        <select
                          id="custom-frequency"
                          name="customPremiumFrequency"
                          value={customization.premiumFrequency}
                          onChange={(e) =>
                            setCustomization((prev) => ({ ...prev, premiumFrequency: e.target.value }))
                          }
                        >
                          {FREQUENCY_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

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

                    <div style={{ marginTop: '1rem' }}>
                      <div style={{ fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.5rem' }}>
                        Optional Add-On Riders
                      </div>
                      <div className="form-grid">
                        {(RIDER_CATALOG[selectedProduct.policyType] || []).map((rider) => {
                          const checked = customization.riders.includes(rider.code);
                          return (
                            <label
                              key={rider.code}
                              htmlFor={`rider-${rider.code}`}
                              style={{
                                display: 'flex',
                                alignItems: 'flex-start',
                                gap: '0.55rem',
                                padding: '0.65rem 0.75rem',
                                borderRadius: '8px',
                                border: `1px solid ${checked ? 'var(--primary)' : 'var(--border)'}`,
                                background: checked ? 'var(--primary-soft)' : '#fff',
                                cursor: 'pointer',
                              }}
                            >
                              <input
                                id={`rider-${rider.code}`}
                                name={`rider_${rider.code}`}
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleRider(rider.code)}
                                style={{ marginTop: '0.2rem' }}
                              />
                              <div>
                                <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>
                                  {rider.label} (+{Math.round(rider.pct * 100)}%)
                                </div>
                                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                  {rider.desc}
                                </div>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {selectedProduct && (
                  <>
                    <div className="card-header" style={{ marginTop: '1.25rem' }}>
                      <h2 style={{ fontSize: '1.05rem' }}>
                        {isCustomized ? '3. Computed Policy & Schedule Summary' : '2. Policy & Schedule Summary'}
                      </h2>
                    </div>

                    <div className="form-grid">
                      <div className="form-field">
                        <label htmlFor="policy-type">Policy Type</label>
                        <input id="policy-type" type="text" value={selectedProduct.policyType} readOnly />
                      </div>

                      <div className="form-field">
                        <label htmlFor="policy-name">Policy Name</label>
                        <input
                          id="policy-name"
                          type="text"
                          value={
                            isCustomized
                              ? customization.customPolicyName.trim() ||
                                `${selectedProduct.policyName} (Custom · Unique name auto-assigned)`
                              : selectedProduct.policyName
                          }
                          readOnly
                        />
                      </div>

                      <div className="form-field">
                        <label htmlFor="policy-term">Policy Term</label>
                        <input id="policy-term" type="text" value={formatTerm(effectiveTermMonths)} readOnly />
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
                        <label htmlFor="maturity-date">Policy Maturity Date (Auto-calculated)</label>
                        <input id="maturity-date" type="text" value={maturityDate} readOnly />
                      </div>

                      <div className="form-field">
                        <label htmlFor="frequency">Premium Payment Frequency</label>
                        <input
                          id="frequency"
                          type="text"
                          value={formatFrequency(effectiveFrequency)}
                          readOnly
                        />
                      </div>

                      <div className="form-field">
                        <label htmlFor="premium-amount">Premium Amount (Per Installment)</label>
                        <input
                          id="premium-amount"
                          type="text"
                          value={formatCurrency(effectivePremiumAmount)}
                          readOnly
                        />
                      </div>

                      <div className="form-field">
                        <label htmlFor="sum-insured">Sum Insured</label>
                        <input
                          id="sum-insured"
                          type="text"
                          value={formatCurrency(effectiveSumInsured)}
                          readOnly
                        />
                      </div>

                      <div className="form-field">
                        <label htmlFor="total-payable">Total Premium Payable (Calculated)</label>
                        <input
                          id="total-payable"
                          type="text"
                          value={formatCurrency(totalPremiumPayable)}
                          readOnly
                          style={{ fontWeight: 700, color: 'var(--primary-dark)' }}
                        />
                      </div>
                    </div>

                    {schedulePreview.length > 0 && (
                      <div style={{ marginTop: '1.15rem' }}>
                        <div style={{ fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.45rem' }}>
                          Installment Schedule Preview ({Math.ceil(effectiveTermMonths / (effectiveFrequency === 'MONTHLY' ? 1 : effectiveFrequency === 'QUARTERLY' ? 3 : effectiveFrequency === 'HALF_YEARLY' ? 6 : 12))} scheduled installments)
                        </div>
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
                                  <td><strong>{formatCurrency(row.amount)}</strong></td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </>
                )}

                {!ageValidation.valid && (
                  <div className="alert alert-error" role="alert" style={{ marginTop: '1rem' }}>
                    <strong>Age Eligibility Restriction:</strong> {ageValidation.message}
                    {ageValidation.eligibleAlternatives.length > 0 && (
                      <div style={{ marginTop: '0.5rem', display: 'flex', flexWrap: 'wrap', gap: '0.4rem', alignItems: 'center' }}>
                        <span style={{ fontSize: '0.85rem' }}>Eligible plans for age {entryAgeOnStartDate}:</span>
                        {ageValidation.eligibleAlternatives.map((alt) => (
                          <button
                            key={alt.productId}
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => handleProductChange(String(alt.productId))}
                          >
                            Switch to {alt.policyName} ({alt.minEntryAge}–{alt.maxEntryAge} yrs)
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="actions-row">
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={submitting || loadingProducts || !selectedProduct || showAddCustomer || !ageValidation.valid}
                  >
                    {submitting
                      ? 'Registering Policy...'
                      : isCustomized
                        ? 'Confirm Custom Policy Registration'
                        : 'Confirm Policy Registration'}
                  </button>
                </div>
              </form>
            )}
          </>
        )}
      </section>
    </div>
  );
}
