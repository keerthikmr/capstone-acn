import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import apiClient, { extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import { formatCurrency, formatFrequency, formatTerm } from '../utils/formatters';

export default function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [customers, setCustomers] = useState([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [policies, setPolicies] = useState([]);
  const [availableProducts, setAvailableProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function loadDashboard() {
      setLoading(true);
      setError('');
      try {
        const [policiesRes, customersRes] = await Promise.all([
          apiClient.get('/dashboard/policies'),
          apiClient.get('/customers'),
        ]);
        if (!active) return;

        setPolicies(policiesRes.data);
        setCustomers(customersRes.data);

        const defaultCust = customersRes.data.find((c) => c.self) || customersRes.data[0];
        const defaultId = defaultCust ? String(defaultCust.customerId) : '';
        setSelectedCustomerId(defaultId);

        const productsRes = await apiClient.get('/products/available', {
          params: defaultId ? { customerId: defaultId } : undefined,
        });
        if (active) {
          setAvailableProducts(productsRes.data);
        }
      } catch (err) {
        if (active) {
          setError(extractErrorMessage(err, 'Unable to load dashboard data.'));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }
    loadDashboard();
    return () => {
      active = false;
    };
  }, []);

  const handleSelectedCustomerChange = async (nextId) => {
    setSelectedCustomerId(nextId);
    setLoadingProducts(true);
    setError('');
    try {
      const res = await apiClient.get('/products/available', {
        params: nextId ? { customerId: nextId } : undefined,
      });
      setAvailableProducts(res.data);
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to load available products for selected customer.'));
    } finally {
      setLoadingProducts(false);
    }
  };

  const totalCoverage = policies.reduce((sum, p) => sum + Number(p.sumInsured || 0), 0);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Welcome, {user?.fullName}</h1>
          <p>Review registered insurance policies across your account and discover eligible HealthDekho plans.</p>
        </div>
        <div className="actions-row" style={{ marginTop: 0 }}>
          <Link to="/policy-holders" className="btn btn-secondary">
            Manage Policy Holders
          </Link>
          <Link to="/recommendations" className="btn btn-primary">
            Get AI Policy Recommendations
          </Link>
        </div>
      </div>

      {error && <div className="alert alert-error" role="alert">{error}</div>}

      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-label">Registered Policies</div>
          <div className="stat-value">{policies.length}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Policy Holders</div>
          <div className="stat-value">{customers.length}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Total Sum Insured</div>
          <div className="stat-value">{formatCurrency(totalCoverage)}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Available Plans</div>
          <div className="stat-value">{availableProducts.length}</div>
        </div>
      </div>

      <section className="card">
        <div className="card-header">
          <h2>My Registered Insurance Policies</h2>
        </div>

        {loading ? (
          <p>Loading your policies...</p>
        ) : policies.length === 0 ? (
          <div className="empty-state">
            You have not registered any insurance policies yet. Choose a plan below or consult the AI Policy Advisor.
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Policy Identifier</th>
                  <th>Customer</th>
                  <th>Policy Name</th>
                  <th>Policy Type</th>
                  <th>Policy Term</th>
                  <th>Start Date</th>
                  <th>Maturity Date</th>
                  <th>Premium Frequency</th>
                  <th>Premium Amount</th>
                  <th>Sum Insured</th>
                  <th>Policy Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {policies.map((policy) => (
                  <tr key={policy.policyId}>
                    <td><strong>{policy.policyNumber}</strong></td>
                    <td>{policy.customerName}</td>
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
                    <td>{policy.startDate}</td>
                    <td>{policy.maturityDate}</td>
                    <td>{formatFrequency(policy.premiumFrequency)}</td>
                    <td>{formatCurrency(policy.premiumAmount)}</td>
                    <td>{formatCurrency(policy.sumInsured)}</td>
                    <td><StatusBadge value={policy.status} /></td>
                    <td>
                      <div className="actions-row" style={{ marginTop: 0, gap: '0.45rem' }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => navigate(`/payments?policyNumber=${encodeURIComponent(policy.policyNumber)}`)}
                        >
                          Manage Payments
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => navigate(`/claims?policyNumber=${encodeURIComponent(policy.policyNumber)}`)}
                        >
                          File Claim
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-header">
          <h2>Available Insurance Products</h2>
          {customers.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <label htmlFor="dashboard-product-customer" style={{ fontSize: '0.85rem', fontWeight: 600 }}>
                Checking availability for:
              </label>
              <select
                id="dashboard-product-customer"
                name="dashboardProductCustomer"
                value={selectedCustomerId}
                onChange={(e) => handleSelectedCustomerChange(e.target.value)}
                style={{
                  padding: '0.35rem 0.6rem',
                  borderRadius: '6px',
                  border: '1px solid var(--border)',
                  background: '#fff',
                }}
              >
                {customers.map((c) => (
                  <option key={c.customerId} value={c.customerId}>
                    {c.fullName}{c.self ? ' (Self)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {loading || loadingProducts ? (
          <p>Loading available insurance products...</p>
        ) : availableProducts.length === 0 ? (
          <div className="empty-state">
            All currently available insurance products are already registered for the selected customer.
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Product Code</th>
                  <th>Policy Name</th>
                  <th>Policy Type</th>
                  <th>Policy Term</th>
                  <th>Sum Insured</th>
                  <th>Premium Frequency</th>
                  <th>Premium Amount</th>
                  <th>Entry Age</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {availableProducts.map((product) => (
                  <tr key={product.productId}>
                    <td><code>{product.productCode}</code></td>
                    <td><strong>{product.policyName}</strong></td>
                    <td><StatusBadge value={product.policyType} /></td>
                    <td>{formatTerm(product.termMonths)}</td>
                    <td>{formatCurrency(product.sumInsured)}</td>
                    <td>{formatFrequency(product.premiumFrequency)}</td>
                    <td>{formatCurrency(product.premiumAmount)}</td>
                    <td>{product.minEntryAge}–{product.maxEntryAge} yrs</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() =>
                          navigate(
                            `/register-policy?productId=${product.productId}${selectedCustomerId ? `&customerId=${selectedCustomerId}` : ''}`
                          )
                        }
                      >
                        Register
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
