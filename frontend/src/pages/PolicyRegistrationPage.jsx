import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import apiClient, { extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import {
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
  const [searchParams] = useSearchParams();

  const initialProductId = searchParams.get('productId') || '';
  const recommendationItemId = searchParams.get('recommendationItemId');

  const [availableProducts, setAvailableProducts] = useState([]);
  const [selectedProductId, setSelectedProductId] = useState(initialProductId);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [startDate, setStartDate] = useState(() => getTodayLocalIso());

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmation, setConfirmation] = useState(null);

  useEffect(() => {
    let active = true;
    async function loadProducts() {
      setLoading(true);
      try {
        const res = await apiClient.get('/products/available');
        if (!active) return;
        setAvailableProducts(res.data);

        if (initialProductId) {
          const found = res.data.find((p) => String(p.productId) === String(initialProductId));
          if (found) {
            setSelectedProduct(found);
          } else {
            const singleRes = await apiClient.get(`/products/${initialProductId}`);
            if (active) setSelectedProduct(singleRes.data);
          }
        } else if (res.data.length > 0) {
          setSelectedProductId(String(res.data[0].productId));
          setSelectedProduct(res.data[0]);
        }
      } catch (err) {
        if (active) {
          setError(extractErrorMessage(err, 'Unable to load product details.'));
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    loadProducts();
    return () => {
      active = false;
    };
  }, [initialProductId]);

  const handleProductChange = (newId) => {
    setSelectedProductId(newId);
    const match = availableProducts.find((p) => String(p.productId) === String(newId));
    setSelectedProduct(match || null);
    setError('');
    setConfirmation(null);
  };

  const maturityDate = useMemo(() => {
    if (!selectedProduct || !startDate) return '';
    return calculateMaturityDate(startDate, selectedProduct.termMonths);
  }, [selectedProduct, startDate]);

  const totalPremiumPayable = useMemo(() => {
    if (!selectedProduct) return 0;
    return calculateTotalPremium(
      selectedProduct.premiumAmount,
      selectedProduct.premiumFrequency,
      selectedProduct.termMonths
    );
  }, [selectedProduct]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setConfirmation(null);

    if (!selectedProduct) {
      setError('Please select an insurance product to register.');
      return;
    }
    if (!startDate) {
      setError('Please select a valid policy start date.');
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
      setAvailableProducts((prev) => prev.filter((p) => p.productId !== selectedProduct.productId));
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
          <p>Review customer eligibility, computed policy dates, and total premium before confirming registration.</p>
        </div>
        <Link to="/dashboard" className="btn btn-secondary">
          Back to Dashboard
        </Link>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {confirmation && (
        <div className="alert alert-success">
          <strong>Registration Confirmed!</strong> {confirmation.message}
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
        ) : !selectedProduct && availableProducts.length === 0 ? (
          <div className="empty-state">
            No unregistered insurance products are available for your account.
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="card-header">
              <h2>Customer &amp; Policy Details</h2>
            </div>

            <div className="form-grid">
              <div className="form-field">
                <label htmlFor="cust-name">Customer Name</label>
                <input id="cust-name" type="text" value={user?.fullName || ''} readOnly />
              </div>

              <div className="form-field">
                <label htmlFor="cust-dob">Date of Birth</label>
                <input id="cust-dob" type="text" value={user?.dateOfBirth || ''} readOnly />
              </div>

              <div className="form-field">
                <label htmlFor="cust-contact">Contact Information</label>
                <input
                  id="cust-contact"
                  type="text"
                  value={`${user?.phone || ''} · ${user?.email || ''}`}
                  readOnly
                />
              </div>

              <div className="form-field">
                <label htmlFor="product-select">Selected Insurance Product</label>
                <select
                  id="product-select"
                  value={selectedProductId}
                  onChange={(e) => handleProductChange(e.target.value)}
                >
                  {availableProducts.map((p) => (
                    <option key={p.productId} value={p.productId}>
                      {p.policyName} ({p.productCode})
                    </option>
                  ))}
                  {selectedProduct &&
                    !availableProducts.some((p) => p.productId === selectedProduct.productId) && (
                      <option value={selectedProduct.productId}>
                        {selectedProduct.policyName} ({selectedProduct.productCode})
                      </option>
                    )}
                </select>
              </div>

              {selectedProduct && (
                <>
                  <div className="form-field">
                    <label htmlFor="policy-type">Policy Type</label>
                    <input id="policy-type" type="text" value={selectedProduct.policyType} readOnly />
                  </div>

                  <div className="form-field">
                    <label htmlFor="policy-name">Policy Name</label>
                    <input id="policy-name" type="text" value={selectedProduct.policyName} readOnly />
                  </div>

                  <div className="form-field">
                    <label htmlFor="policy-term">Policy Term</label>
                    <input id="policy-term" type="text" value={formatTerm(selectedProduct.termMonths)} readOnly />
                  </div>

                  <div className="form-field">
                    <label htmlFor="start-date">Policy Start Date</label>
                    <input
                      id="start-date"
                      type="date"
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
                      value={formatFrequency(selectedProduct.premiumFrequency)}
                      readOnly
                    />
                  </div>

                  <div className="form-field">
                    <label htmlFor="premium-amount">Premium Amount (Per Installment)</label>
                    <input
                      id="premium-amount"
                      type="text"
                      value={formatCurrency(selectedProduct.premiumAmount)}
                      readOnly
                    />
                  </div>

                  <div className="form-field">
                    <label htmlFor="sum-insured">Sum Insured</label>
                    <input
                      id="sum-insured"
                      type="text"
                      value={formatCurrency(selectedProduct.sumInsured)}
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
                </>
              )}
            </div>

            <div className="actions-row">
              <button type="submit" className="btn btn-primary" disabled={submitting || !selectedProduct}>
                {submitting ? 'Registering Policy...' : 'Confirm Policy Registration'}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
