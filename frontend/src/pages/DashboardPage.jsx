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
  const [timeline, setTimeline] = useState(null);
  const [timelineFilter, setTimelineFilter] = useState('ALL');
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
        const [policiesRes, customersRes, timelineRes] = await Promise.all([
          apiClient.get('/dashboard/policies'),
          apiClient.get('/customers'),
          apiClient.get('/dashboard/timeline'),
        ]);
        if (!active) return;

        setPolicies(policiesRes.data);
        setCustomers(customersRes.data);
        setTimeline(timelineRes.data);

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

  const totalCoverage = policies
    .filter((p) => p.status !== 'CANCELLED')
    .reduce((sum, p) => sum + Number(p.sumInsured || 0), 0);

  const filteredTimelineItems = (timeline?.items || []).filter((item) => {
    if (timelineFilter === 'ALL') return true;
    return item.stage === timelineFilter;
  });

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

      {!loading && timeline && (
        <section className="card">
          <div className="card-header">
            <div>
              <h2>Policy &amp; Payment Alerts &amp; Timeline</h2>
              <small style={{ color: 'var(--text-muted)' }}>
                Upcoming dues (next 30 days), active grace-period deadlines, and past-grace 10% late-penalty alerts as of{' '}
                {timeline.asOfDate}.
              </small>
            </div>
            <div className="actions-row" style={{ marginTop: 0, gap: '0.4rem' }}>
              <button
                type="button"
                className={`btn btn-sm ${timelineFilter === 'ALL' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setTimelineFilter('ALL')}
              >
                All ({timeline.items.length})
              </button>
              <button
                type="button"
                className={`btn btn-sm ${timelineFilter === 'PAST_GRACE' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setTimelineFilter('PAST_GRACE')}
              >
                Past Grace / 10% Penalty ({timeline.pastGraceCount})
              </button>
              <button
                type="button"
                className={`btn btn-sm ${timelineFilter === 'IN_GRACE' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setTimelineFilter('IN_GRACE')}
              >
                In Grace Period ({timeline.inGraceCount})
              </button>
              <button
                type="button"
                className={`btn btn-sm ${timelineFilter === 'UPCOMING_DUE' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setTimelineFilter('UPCOMING_DUE')}
              >
                Upcoming Due ({timeline.upcomingDueCount})
              </button>
            </div>
          </div>

          {filteredTimelineItems.length === 0 ? (
            <div className="empty-state" style={{ padding: '1.25rem 1rem' }}>
              {timeline.items.length === 0
                ? 'No urgent payment deadlines, grace-period warnings, or policy maturity alerts right now.'
                : 'No timeline alerts match the selected filter.'}
            </div>
          ) : (
            <div className="timeline-list">
              {filteredTimelineItems.map((item) => {
                const variantClass =
                  item.severity === 'DANGER'
                    ? 'danger'
                    : item.severity === 'WARNING'
                      ? 'warning'
                      : 'info';
                return (
                  <div key={item.id} className={`timeline-item ${variantClass}`}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <strong>{item.title}</strong>
                        <StatusBadge value={item.stage} />
                      </div>
                      <div style={{ fontSize: '0.88rem', marginTop: '0.2rem' }}>
                        <strong>{item.policyNumber}</strong> ({item.policyName}) · Holder: {item.customerName}
                      </div>
                      <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                        {item.detail}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontWeight: 700 }}>{formatCurrency(item.amountDue)}</div>
                        {Number(item.penaltyAmount) > 0 && (
                          <small style={{ color: 'var(--danger)' }}>
                            Incl. {formatCurrency(item.penaltyAmount)} (10% fee)
                          </small>
                        )}
                      </div>
                      {item.category === 'PAYMENT' ? (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() =>
                            navigate(`/payments?policyNumber=${encodeURIComponent(item.policyNumber)}`)
                          }
                        >
                          Pay Now
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() =>
                            navigate(`/claims?policyNumber=${encodeURIComponent(item.policyNumber)}`)
                          }
                        >
                          View Policy
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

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
