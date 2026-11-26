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
} from 'lucide-react';
import apiClient, { extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import AnimatedPage from '../components/ui/AnimatedPage';
import EmptyState from '../components/ui/EmptyState';
import Modal from '../components/ui/Modal';
import { SkeletonCardGrid, SkeletonTable } from '../components/ui/Skeleton';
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
  const recommendationItemId = searchParams.get('recommendationItemId');

  const [availableProducts, setAvailableProducts] = useState([]);
  const [selectedProductId, setSelectedProductId] = useState(initialProductId);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [startDate, setStartDate] = useState(() => getTodayLocalIso());

  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [loading, setLoading] = useState(true);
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

  useEffect(() => {
    let active = true;
    async function init() {
      setLoading(true);
      setError('');
      try {
        const res = await apiClient.get('/products/available');
        if (!active) return;
        setAvailableProducts(res.data);

        if (initialProductId) {
          const found = res.data.find((p) => String(p.productId) === String(initialProductId));
          if (found) {
            applySelectedProduct(found);
          } else {
            const singleRes = await apiClient.get(`/products/${initialProductId}`);
            if (active) applySelectedProduct(singleRes.data);
          }
        } else if (res.data.length > 0) {
          applySelectedProduct(res.data[0]);
        } else {
          applySelectedProduct(null);
        }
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
  }, [initialProductId]);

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
    if (!user?.dateOfBirth || !startDate) return null;
    return calculateAgeOnDate(user.dateOfBirth, startDate);
  }, [user?.dateOfBirth, startDate]);

  const ageValidation = useMemo(() => {
    if (!user?.dateOfBirth || !selectedProduct || !startDate) {
      return { valid: true, message: '', eligibleAlternatives: [] };
    }
    if (startDate < user.dateOfBirth) {
      return {
        valid: false,
        message: `Policy Start Date (${startDate}) cannot be earlier than your Date of Birth (${user.dateOfBirth}).`,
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
        message: `${user.fullName} will be ${entryAgeOnStartDate} years old on ${startDate}, which is ${reason} for ${policyName} (eligible entry age: ${minEntryAge}–${maxEntryAge} years).`,
        eligibleAlternatives: alternatives,
      };
    }
    return { valid: true, message: '', eligibleAlternatives: [] };
  }, [user, selectedProduct, startDate, entryAgeOnStartDate, availableProducts]);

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

  return (
    <AnimatedPage>
      <div className="page-header">
        <div>
          <h1>Insurance Policy Registration</h1>
          <p>
            Review your pre-populated profile and selected catalog plan terms, verify entry-age eligibility, and
            register your policy with an automated installment schedule.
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
            <div>
              <section className="card">
                <div className="card-header">
                  <h2>1. Customer &amp; Plan Details</h2>
                </div>

                {!selectedProduct && availableProducts.length === 0 ? (
                  <EmptyState
                    compact
                    icon={ShieldCheck}
                    title="All catalog products are registered"
                    description="You have already registered for every active insurance product currently in the catalog."
                    action={
                      <Link to="/dashboard" className="btn btn-primary btn-sm">
                        <span>View Dashboard</span>
                      </Link>
                    }
                  />
                ) : (
                  <>
                    <div className="sub-panel" style={{ marginBottom: '1rem' }}>
                      <div className="policy-card-meta-grid" style={{ background: 'var(--surface-card)' }}>
                        <div>
                          <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>
                            Customer Name
                          </span>
                          <strong>{user?.fullName || '—'}</strong>
                        </div>
                        <div>
                          <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>
                            Date of Birth
                          </span>
                          <strong>{user?.dateOfBirth || 'Not set (Customer profile required)'}</strong>
                        </div>
                        <div>
                          <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>
                            Contact Information
                          </span>
                          <strong>
                            {[user?.phone, user?.email].filter(Boolean).join(' · ') || '—'}
                          </strong>
                        </div>
                      </div>
                    </div>

                    <div className="form-grid">
                      <div className="form-field">
                        <label htmlFor="product-select">Selected Insurance Product</label>
                        <select
                          id="product-select"
                          name="productId"
                          className={!ageValidation.valid ? 'field-invalid' : ''}
                          value={selectedProductId}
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

                    {isAlreadyOwned && (
                      <div className="alert alert-warning" style={{ marginTop: '0.9rem', marginBottom: 0 }}>
                        <AlertTriangle size={17} />
                        <div className="alert-content" style={{ fontSize: '0.84rem' }}>
                          <strong>Already Registered:</strong> You already own a policy for{' '}
                          <strong>{selectedProduct?.policyName}</strong>. Please choose another available plan.
                        </div>
                      </div>
                    )}

                    {selectedProduct && (
                      <AgeEligibilityGauge
                        customerName={user?.fullName}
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
                    <h2>2. Product Coverage Terms</h2>
                  </div>
                  <div className="sub-panel">
                    <div className="policy-card-meta-grid" style={{ background: 'var(--surface-card)' }}>
                      <div>
                        <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>
                          Policy Type
                        </span>
                        <strong>{selectedProduct.policyType}</strong>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>
                          Policy Name
                        </span>
                        <strong>{selectedProduct.policyName}</strong>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>
                          Sum Insured
                        </span>
                        <strong className="tabular-nums">{formatCurrency(selectedProduct.sumInsured)}</strong>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>
                          Term &amp; Payment Frequency
                        </span>
                        <strong>
                          {formatTerm(selectedProduct.termMonths)} ·{' '}
                          {formatFrequency(selectedProduct.premiumFrequency)}
                        </strong>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>
                          Installment Premium
                        </span>
                        <strong className="tabular-nums">{formatCurrency(selectedProduct.premiumAmount)}</strong>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>
                          Total Premium Payable
                        </span>
                        <strong className="tabular-nums">{formatCurrency(totalPremiumPayable)}</strong>
                      </div>
                    </div>
                  </div>
                </section>
              )}
            </div>

            <PolicyCalculatorReceipt
              product={selectedProduct}
              customer={user}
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
          </div>
        )}
      </Modal>
    </AnimatedPage>
  );
}
