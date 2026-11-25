import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import apiClient, { extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import { formatCurrency, formatFrequency, formatTerm } from '../utils/formatters';

export default function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [policies, setPolicies] = useState([]);
  const [availableProducts, setAvailableProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function loadDashboard() {
      setLoading(true);
      setError('');
      try {
        const [policiesRes, productsRes] = await Promise.all([
          apiClient.get('/dashboard/policies'),
          apiClient.get('/products/available'),
        ]);
        if (active) {
          setPolicies(policiesRes.data);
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

  const totalCoverage = policies.reduce((sum, p) => sum + Number(p.sumInsured || 0), 0);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Welcome, {user?.fullName}</h1>
          <p>Review your registered insurance policies and discover eligible HealthDekho plans.</p>
        </div>
        <div className="actions-row" style={{ marginTop: 0 }}>
          <Link to="/recommendations" className="btn btn-primary">
            Get AI Policy Recommendations
          </Link>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-label">Registered Policies</div>
          <div className="stat-value">{policies.length}</div>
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
                    <td>{policy.policyName}</td>
                    <td><StatusBadge value={policy.policyType} /></td>
                    <td>{formatTerm(policy.termMonths)}</td>
                    <td>{policy.startDate}</td>
                    <td>{policy.maturityDate}</td>
                    <td>{formatFrequency(policy.premiumFrequency)}</td>
                    <td>{formatCurrency(policy.premiumAmount)}</td>
                    <td>{formatCurrency(policy.sumInsured)}</td>
                    <td><StatusBadge value={policy.status} /></td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => navigate(`/payments?policyNumber=${encodeURIComponent(policy.policyNumber)}`)}
                      >
                        Manage Payments
                      </button>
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
        </div>

        {loading ? (
          <p>Loading available insurance products...</p>
        ) : availableProducts.length === 0 ? (
          <div className="empty-state">
            You have already registered for all currently available insurance products.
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
                        onClick={() => navigate(`/register-policy?productId=${product.productId}`)}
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
