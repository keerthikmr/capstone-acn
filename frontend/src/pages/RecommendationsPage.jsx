import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Calendar,
  CheckCircle2,
  Cpu,
  History,
  Info,
  Sparkles,
  User,
} from 'lucide-react';
import apiClient, { extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import AnimatedPage from '../components/ui/AnimatedPage';
import EmptyState from '../components/ui/EmptyState';
import { SkeletonTable } from '../components/ui/Skeleton';
import StatusBadge from '../components/StatusBadge';
import {
  calculateAgeFromDob,
  formatCurrency,
  formatFrequency,
  formatTerm,
  getTodayLocalIso,
} from '../utils/formatters';

const CATEGORY_CARDS = [
  { value: '', label: 'Any Eligible Category', desc: 'Let AI evaluate all active plans' },
  { value: 'TERM', label: 'Term Life', desc: 'Income & family protection' },
  { value: 'HEALTH', label: 'Health Cover', desc: 'Hospital & critical care' },
  { value: 'SAVINGS', label: 'Savings & Wealth', desc: 'Long-term goal corpus' },
];

const QUICK_TERMS = ['12 months', '3 years', '10 years', '20 years', '30 years'];
const QUICK_GOALS = [
  'Family income protection & long-term security',
  'Hospitalization & critical illness cover',
  'Tax-saving guaranteed wealth & maturity corpus',
];

function isMockFallbackModel(result) {
  if (!result) return false;
  const sig = `${result.modelName || ''} ${result.modelVersion || ''}`.toLowerCase();
  return sig.includes('mock') || sig.includes('deterministic') || sig.includes('fallback');
}

export default function RecommendationsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [customers, setCustomers] = useState([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState(user?.dateOfBirth || '');
  const [insuranceGoals, setInsuranceGoals] = useState('');
  const [preferredTerm, setPreferredTerm] = useState('');
  const [preferredPolicyType, setPreferredPolicyType] = useState('');

  const [latestResult, setLatestResult] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [error, setError] = useState('');

  const todayIso = getTodayLocalIso();
  const isFutureDob = Boolean(dateOfBirth && dateOfBirth > todayIso);
  const calculatedAge = isFutureDob ? null : calculateAgeFromDob(dateOfBirth);

  const selectedCustomer = customers.find((c) => String(c.customerId) === String(selectedCustomerId));
  const isDobOverridden = Boolean(
    selectedCustomer?.dateOfBirth && dateOfBirth && selectedCustomer.dateOfBirth !== dateOfBirth
  );

  useEffect(() => {
    let active = true;
    async function loadInitial() {
      try {
        const [historyRes, customersRes] = await Promise.all([
          apiClient.get('/recommendations'),
          apiClient.get('/customers'),
        ]);
        if (!active) return;

        setHistory(historyRes.data);
        if (historyRes.data.length > 0) {
          setLatestResult(historyRes.data[0]);
        }

        setCustomers(customersRes.data);
        const selfCustomer = customersRes.data.find((c) => c.self) || customersRes.data[0];
        if (selfCustomer) {
          setSelectedCustomerId(String(selfCustomer.customerId));
          setDateOfBirth(selfCustomer.dateOfBirth);
        }
      } catch (err) {
        if (active) {
          const msg = extractErrorMessage(err, 'Unable to load recommendation history.');
          setError(msg);
          toast.error(msg);
        }
      } finally {
        if (active) {
          setLoadingHistory(false);
        }
      }
    }
    loadInitial();
    return () => {
      active = false;
    };
  }, [toast]);

  const handleCustomerChange = (nextId) => {
    setSelectedCustomerId(nextId);
    const match = customers.find((c) => String(c.customerId) === String(nextId));
    if (match?.dateOfBirth) {
      setDateOfBirth(match.dateOfBirth);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (dateOfBirth && dateOfBirth > todayIso) {
      const msg = 'Date of birth cannot be in the future.';
      setError(msg);
      toast.error(msg, 'Invalid Date of Birth');
      return;
    }

    setLoading(true);
    try {
      const payload = {
        dateOfBirth: dateOfBirth || null,
        insuranceGoals: insuranceGoals.trim() || null,
        preferredTerm: preferredTerm.trim() || null,
        preferredPolicyType: preferredPolicyType || null,
        customerId: selectedCustomerId ? Number(selectedCustomerId) : null,
      };
      const res = await apiClient.post('/recommendations', payload);
      setLatestResult(res.data);
      setHistory((prev) => [res.data, ...prev]);
      toast.success(
        `Evaluated ${res.data.recommendations.length} eligible plan(s) for ${res.data.customerName}.`,
        'Recommendations Ready'
      );
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to generate AI recommendations.');
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const fallbackUsed = isMockFallbackModel(latestResult);

  return (
    <AnimatedPage>
      <div className="page-header">
        <div>
          <h1>AI Insurance Policy Advisor</h1>
          <p>
            Generate personalized policy recommendations powered by Spring AI, strictly grounded in eligible catalog
            plans the selected policyholder has not already registered for.
          </p>
        </div>
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          <AlertTriangle size={18} />
          <div className="alert-content">{error}</div>
        </div>
      )}

      <section className="card">
        <div className="card-header">
          <div>
            <h2>
              <Sparkles size={19} color="var(--ai-accent)" />
              <span>Your Insurance Preferences</span>
            </h2>
            <small style={{ color: 'var(--text-muted)' }}>
              Select a policyholder, set optional preferences, and let the advisor rank eligible unregistered plans.
            </small>
          </div>
          {isFutureDob ? (
            <span className="badge badge-danger">Date of birth cannot be in the future</span>
          ) : (
            calculatedAge !== null && (
              <span className="badge badge-info">Calculated Age: {calculatedAge} years</span>
            )
          )}
        </div>

        <form onSubmit={handleSubmit} noValidate>
          <div className="form-grid" style={{ marginBottom: '1rem' }}>
            {customers.length > 0 && (
              <div className="form-field">
                <label htmlFor="rec-customer">Recommend For Customer</label>
                <div className="input-wrap">
                  <span className="input-icon-left">
                    <User size={16} />
                  </span>
                  <select
                    id="rec-customer"
                    name="customerId"
                    style={{ paddingLeft: '2.35rem' }}
                    value={selectedCustomerId}
                    onChange={(e) => handleCustomerChange(e.target.value)}
                  >
                    {customers.map((c) => (
                      <option key={c.customerId} value={c.customerId}>
                        {c.fullName}{c.self ? ' (Self)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div className="form-field">
              <label htmlFor="rec-dob">Date of Birth</label>
              <div className="input-wrap">
                <span className="input-icon-left">
                  <Calendar size={16} />
                </span>
                <input
                  id="rec-dob"
                  name="dateOfBirth"
                  type="date"
                  className={`has-left-icon ${isFutureDob ? 'field-invalid' : ''}`}
                  value={dateOfBirth}
                  max={todayIso}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                />
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="rec-type">Preferred Insurance Type</label>
              <select
                id="rec-type"
                name="preferredPolicyType"
                value={preferredPolicyType}
                onChange={(e) => setPreferredPolicyType(e.target.value)}
              >
                <option value="">Any Eligible Category</option>
                <option value="TERM">TERM (Life / Income Protection)</option>
                <option value="HEALTH">HEALTH (Medical / Critical Care)</option>
                <option value="SAVINGS">SAVINGS (Wealth &amp; Protection)</option>
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="rec-term">Preferred Policy Term</label>
              <input
                id="rec-term"
                name="preferredTerm"
                type="text"
                placeholder="e.g., 10 years, 20 years, 12 months"
                value={preferredTerm}
                onChange={(e) => setPreferredTerm(e.target.value)}
              />
            </div>
          </div>

          {isDobOverridden && (
            <div className="alert alert-info" style={{ marginBottom: '1rem' }}>
              <Info size={17} />
              <div className="alert-content" style={{ fontSize: '0.84rem' }}>
                <strong>Exploring hypothetical age ({calculatedAge} yrs):</strong> Overriding DOB previews
                recommendations for that age, while actual policy registration validates the customer&apos;s persisted
                profile DOB ({selectedCustomer?.dateOfBirth}).
              </div>
            </div>
          )}

          <div style={{ marginBottom: '1rem' }}>
            <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '0.45rem' }}>
              Quick Category Select
            </div>
            <div className="option-grid">
              {CATEGORY_CARDS.map((cat) => (
                <button
                  key={cat.value || 'ANY'}
                  type="button"
                  className={`option-card ${preferredPolicyType === cat.value ? 'selected' : ''}`}
                  onClick={() => setPreferredPolicyType(cat.value)}
                >
                  <span className="option-card-title">{cat.label}</span>
                  <span className="option-card-sub">{cat.desc}</span>
                </button>
              ))}
            </div>
          </div>

          <div style={{ marginBottom: '1rem' }}>
            <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '0.4rem' }}>
              Quick Term Presets
            </div>
            <div className="filter-pill-row">
              {QUICK_TERMS.map((term) => (
                <button
                  key={term}
                  type="button"
                  className={`filter-pill ${preferredTerm === term ? 'active' : ''}`}
                  onClick={() => setPreferredTerm(preferredTerm === term ? '' : term)}
                >
                  {term}
                </button>
              ))}
            </div>
          </div>

          <div className="form-field full-width">
            <label htmlFor="rec-goals">Insurance Goals &amp; Priorities</label>
            <div className="filter-pill-row" style={{ marginBottom: '0.45rem' }}>
              {QUICK_GOALS.map((goal) => (
                <button
                  key={goal}
                  type="button"
                  className={`filter-pill ${insuranceGoals === goal ? 'active' : ''}`}
                  onClick={() => setInsuranceGoals(goal)}
                >
                  + {goal}
                </button>
              ))}
            </div>
            <textarea
              id="rec-goals"
              name="insuranceGoals"
              rows="3"
              placeholder="e.g., Family income protection, hospital & critical illness cover, or long-term savings"
              value={insuranceGoals}
              onChange={(e) => setInsuranceGoals(e.target.value)}
            />
          </div>

          <div className="actions-row">
            <button type="submit" className="btn btn-primary btn-lg" disabled={loading || isFutureDob}>
              <Sparkles size={17} />
              <span>{loading ? 'Consulting AI Advisor...' : 'Generate AI Recommendations'}</span>
            </button>
          </div>
        </form>
      </section>

      {loading && (
        <section className="card">
          <div className="card-header">
            <h2>Evaluating Eligible Plans with Spring AI...</h2>
          </div>
          <SkeletonTable rows={3} columns={5} />
        </section>
      )}

      {!loading && latestResult && (
        <section className="card">
          <div className="card-header">
            <div>
              <h2>
                <Bot size={20} color="var(--brand-primary)" />
                <span>Recommended Insurance Products</span>
              </h2>
              <small style={{ color: 'var(--text-muted)' }}>
                Request #{latestResult.recommendationRequestId} · Customer: <strong>{latestResult.customerName}</strong>{' '}
                · Age evaluated: <strong>{latestResult.calculatedAge} yrs</strong> · Model:{' '}
                <code>{latestResult.modelName}</code> ({latestResult.modelVersion})
              </small>
            </div>
            <span className={`badge ${fallbackUsed ? 'badge-warning' : 'badge-ai'}`}>
              <Cpu size={12} />
              <span>{fallbackUsed ? 'Deterministic Fallback (mock-ai)' : 'Live Spring AI'}</span>
            </span>
          </div>

          {latestResult.recommendations.length === 0 ? (
            <EmptyState
              compact
              icon={Sparkles}
              title="No matching eligible unregistered products"
              description="No eligible unregistered insurance products match this customer's entry age right now."
            />
          ) : (
            <div className="cards-grid">
              {latestResult.recommendations.map((item) => (
                <article key={item.recommendationItemId} className="policy-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                    <div>
                      <code>{item.productCode}</code>
                      <div style={{ fontWeight: 700, fontSize: '1.04rem', marginTop: '0.15rem' }}>
                        {item.policyName}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      <StatusBadge value={item.policyType} />
                      <StatusBadge value={item.suitability} />
                    </div>
                  </div>

                  <div className="policy-card-meta-grid">
                    <div>
                      <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.73rem' }}>Sum Insured</span>
                      <strong className="tabular-nums">{formatCurrency(item.sumInsured)}</strong>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.73rem' }}>Premium</span>
                      <strong className="tabular-nums">
                        {formatCurrency(item.premiumAmount)} / {formatFrequency(item.premiumFrequency)}
                      </strong>
                    </div>
                    <div style={{ gridColumn: '1 / -1' }}>
                      <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.73rem' }}>Policy Term</span>
                      <strong>{formatTerm(item.termMonths)}</strong>
                    </div>
                  </div>

                  <div className="sub-panel" style={{ padding: '0.75rem 0.85rem', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                    <strong style={{ color: 'var(--text-primary)', display: 'block', marginBottom: '0.2rem', fontSize: '0.78rem' }}>
                      Advisor Rationale
                    </strong>
                    {item.recommendationReason}
                  </div>

                  <div style={{ marginTop: 'auto', display: 'flex', justifyContent: 'flex-end' }}>
                    {item.selectedForRegistration ? (
                      <span className="badge badge-success">
                        <CheckCircle2 size={13} />
                        <span>Registered</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() =>
                          navigate(
                            `/register-policy?productId=${item.productId}&recommendationItemId=${item.recommendationItemId}${
                              latestResult.customerId ? `&customerId=${latestResult.customerId}` : ''
                            }`
                          )
                        }
                      >
                        <span>Customize &amp; Register</span>
                        <ArrowRight size={14} />
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {!loadingHistory && history.length > 1 && (
        <section className="card">
          <div className="card-header">
            <div>
              <h2>
                <History size={18} color="var(--brand-primary)" />
                <span>Recent Recommendation Requests</span>
              </h2>
              <small style={{ color: 'var(--text-muted)' }}>
                Click any past request to inspect its ranked recommendations above.
              </small>
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Request ID</th>
                  <th>Customer</th>
                  <th>Age</th>
                  <th>Preferred Type</th>
                  <th>Preferred Term</th>
                  <th>Goals</th>
                  <th>Items Returned</th>
                </tr>
              </thead>
              <tbody>
                {history.map((req) => {
                  const isActive = latestResult?.recommendationRequestId === req.recommendationRequestId;
                  return (
                    <tr
                      key={req.recommendationRequestId}
                      className={isActive ? 'row-active-highlight' : ''}
                      style={{ cursor: 'pointer' }}
                      onClick={() => {
                        setLatestResult(req);
                        toast.info(`Loaded recommendation request #${req.recommendationRequestId}.`, 'History Loaded');
                      }}
                    >
                      <td><code>#{req.recommendationRequestId}</code></td>
                      <td><strong>{req.customerName}</strong></td>
                      <td>{req.calculatedAge} yrs</td>
                      <td>{req.preferredPolicyType || 'ANY'}</td>
                      <td>{req.preferredTerm || '-'}</td>
                      <td style={{ maxWidth: '280px' }}>{req.insuranceGoals || '-'}</td>
                      <td>
                        <span className="badge badge-neutral">{req.recommendations.length} plans</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </AnimatedPage>
  );
}
