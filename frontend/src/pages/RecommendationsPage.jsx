import { useEffect, useRef, useState } from 'react';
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
  { value: '', label: 'Any Category', desc: 'Evaluate all eligible plans' },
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
  const toastRef = useRef(toast);
  toastRef.current = toast;

  const todayIso = getTodayLocalIso();
  const isFutureDob = Boolean(dateOfBirth && dateOfBirth > todayIso);
  const calculatedAge = isFutureDob ? null : calculateAgeFromDob(dateOfBirth);

  const selectedCustomer = customers.find((c) => String(c.customerId) === String(selectedCustomerId));
  const referenceDob = selectedCustomer?.dateOfBirth || user?.dateOfBirth;
  const isDobOverridden = Boolean(
    referenceDob && dateOfBirth && referenceDob !== dateOfBirth
  );

  useEffect(() => {
    if (user?.dateOfBirth && !dateOfBirth && customers.length === 0) {
      setDateOfBirth(user.dateOfBirth);
    }
  }, [user?.dateOfBirth, dateOfBirth, customers.length]);

  useEffect(() => {
    let active = true;
    async function loadInitial() {
      try {
        const [historyRes, customersRes] = await Promise.allSettled([
          apiClient.get('/recommendations'),
          apiClient.get('/customers'),
        ]);
        if (!active) return;

        if (historyRes.status === 'rejected') throw historyRes.reason;

        const historyData = historyRes.value.data || [];
        setHistory(historyData);
        if (historyData.length > 0) {
          setLatestResult(historyData[0]);
        }

        const loadedCustomers =
          customersRes.status === 'fulfilled' && Array.isArray(customersRes.value?.data)
            ? customersRes.value.data
            : [];
        setCustomers(loadedCustomers);
        const selfCustomer = loadedCustomers.find((c) => c.self) || loadedCustomers[0];
        if (selfCustomer) {
          setSelectedCustomerId(String(selfCustomer.customerId));
          setDateOfBirth(selfCustomer.dateOfBirth);
        }
      } catch (err) {
        if (active) {
          const msg = extractErrorMessage(err, 'Unable to load recommendation history.');
          setError(msg);
          toastRef.current.error(msg);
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
  }, []);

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
            Configure your coverage preferences to get Spring AI recommendations grounded in eligible catalog
            plans you have not yet registered.
          </p>
        </div>
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          <AlertTriangle size={18} />
          <div className="alert-content">{error}</div>
        </div>
      )}

      <div className="advisor-split-grid">
        {/* Left Workbench: Preferences */}
        <section className="card sticky-summary" style={{ marginBottom: 0 }}>
          <div className="card-header">
            <div>
              <h2>
                <Sparkles size={18} color="var(--ai-accent)" />
                <span>Coverage Preferences</span>
              </h2>
              <p className="section-subtitle">
                Customize criteria and run an eligibility-filtered evaluation.
              </p>
            </div>
            {isFutureDob ? (
              <span className="badge badge-danger">Invalid DOB</span>
            ) : (
              calculatedAge !== null && (
                <span className="badge badge-info tabular-nums">Age {calculatedAge} yrs</span>
              )
            )}
          </div>

          <form onSubmit={handleSubmit} noValidate style={{ display: 'grid', gap: '1rem' }}>
            {customers.length > 0 && (
              <div className="form-field">
                <label htmlFor="rec-customer">Recommend For Policyholder</label>
                <div className="input-wrap">
                  <span className="input-icon-left">
                    <User size={16} />
                  </span>
                  <select
                    id="rec-customer"
                    name="customerId"
                    className="has-left-icon"
                    value={selectedCustomerId}
                    onChange={(e) => handleCustomerChange(e.target.value)}
                  >
                    {customers.map((c) => (
                      <option key={c.customerId} value={c.customerId}>
                        {c.fullName} {c.self ? '(Self)' : '(Dependent)'}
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
              {isFutureDob && (
                <span className="field-error-text">Date of birth cannot be in the future.</span>
              )}
            </div>

            {isDobOverridden && !isFutureDob && (
              <div className="alert alert-info" style={{ marginBottom: 0 }}>
                <Info size={16} style={{ flexShrink: 0, marginTop: '0.1rem' }} />
                <div className="alert-content" style={{ fontSize: '0.82rem' }}>
                  Previewing age <strong>{calculatedAge} yrs</strong>. Policy registration uses{' '}
                  {selectedCustomer ? `${selectedCustomer.fullName}'s` : 'your'} profile DOB ({referenceDob}).
                </div>
              </div>
            )}

            <div className="form-field">
              <label>Preferred Category</label>
              <div className="option-grid" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
                {CATEGORY_CARDS.map((cat) => (
                  <button
                    key={cat.value || 'ANY'}
                    type="button"
                    className={`option-card ${preferredPolicyType === cat.value ? 'selected' : ''}`}
                    style={{ padding: '0.65rem 0.75rem' }}
                    onClick={() => setPreferredPolicyType(cat.value)}
                  >
                    <span className="option-card-title" style={{ fontSize: '0.84rem' }}>{cat.label}</span>
                    <span className="option-card-sub" style={{ fontSize: '0.74rem' }}>{cat.desc}</span>
                  </button>
                ))}
              </div>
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
              <div className="filter-pill-row" style={{ marginTop: '0.25rem' }}>
                {QUICK_TERMS.map((term) => (
                  <button
                    key={term}
                    type="button"
                    className={`filter-pill ${preferredTerm === term ? 'active' : ''}`}
                    style={{ padding: '0.28rem 0.62rem', fontSize: '0.75rem' }}
                    onClick={() => setPreferredTerm(preferredTerm === term ? '' : term)}
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="rec-goals">Insurance Goals &amp; Priorities</label>
              <div className="filter-pill-row" style={{ marginBottom: '0.25rem' }}>
                {QUICK_GOALS.map((goal) => (
                  <button
                    key={goal}
                    type="button"
                    className={`filter-pill ${insuranceGoals === goal ? 'active' : ''}`}
                    style={{ padding: '0.28rem 0.62rem', fontSize: '0.75rem', textAlign: 'left' }}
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
                placeholder="Describe your protection, medical, or savings objectives..."
                value={insuranceGoals}
                onChange={(e) => setInsuranceGoals(e.target.value)}
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-lg"
              style={{ width: '100%' }}
              disabled={loading || isFutureDob}
            >
              <Sparkles size={17} />
              <span>{loading ? 'Consulting AI Advisor...' : 'Generate AI Recommendations'}</span>
            </button>
          </form>
        </section>

        {/* Right Canvas: Ranked Results */}
        <div>
          {loading ? (
            <section className="card">
              <div className="card-header">
                <h2>Evaluating Eligible Plans with Spring AI...</h2>
              </div>
              <SkeletonTable rows={4} columns={4} />
            </section>
          ) : !latestResult ? (
            <section className="card">
              <EmptyState
                icon={Bot}
                title="Ready to analyze your insurance fit"
                description="Select your preferred category, term, and protection goals on the left to receive ranked, age-eligible recommendations."
              />
            </section>
          ) : (
            <section className="card">
              <div className="card-header">
                <div>
                  <h2>
                    <Bot size={20} color="var(--brand-primary)" />
                    <span>Recommended Plans</span>
                  </h2>
                  <p className="section-subtitle">
                    Request #{latestResult.recommendationRequestId} · {latestResult.customerName} (Age{' '}
                    <span className="tabular-nums">{latestResult.calculatedAge}</span> yrs) ·{' '}
                    <span className="id-code">{latestResult.modelName}</span> ({latestResult.modelVersion})
                  </p>
                </div>
                <span className={`badge ${fallbackUsed ? 'badge-warning' : 'badge-ai'}`}>
                  <Cpu size={12} />
                  <span>{fallbackUsed ? 'Deterministic Fallback' : 'Live Spring AI'}</span>
                </span>
              </div>

              {latestResult.recommendations.length === 0 ? (
                <EmptyState
                  compact
                  icon={Sparkles}
                  title="No matching eligible unregistered products"
                  description="No eligible unregistered insurance products match your entry age or filters right now."
                />
              ) : (
                <div style={{ display: 'grid', gap: '1rem' }}>
                  {latestResult.recommendations.map((item) => (
                    <article key={item.recommendationItemId} className={`policy-card type-${item.policyType}`}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem', flexWrap: 'wrap' }}>
                        <div>
                          <span className="id-code" style={{ color: 'var(--text-muted)' }}>
                            {item.productCode}
                          </span>
                          <div style={{ fontWeight: 700, fontSize: '1.08rem', marginTop: '0.1rem' }}>
                            {item.policyName}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                          <StatusBadge value={item.policyType} />
                          <StatusBadge value={item.suitability} />
                        </div>
                      </div>

                      <div
                        className="policy-card-meta-grid"
                        style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))' }}
                      >
                        <div>
                          <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Sum Insured</span>
                          <strong className="tabular-nums">{formatCurrency(item.sumInsured)}</strong>
                        </div>
                        <div>
                          <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Premium</span>
                          <strong className="tabular-nums">
                            {formatCurrency(item.premiumAmount)} / {formatFrequency(item.premiumFrequency)}
                          </strong>
                        </div>
                        <div>
                          <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Policy Term</span>
                          <strong>{formatTerm(item.termMonths)}</strong>
                        </div>
                      </div>

                      <div className="panel-ai-advisory">
                        <div style={{ fontWeight: 700, fontSize: '0.8rem', color: 'var(--ai-accent)', marginBottom: '0.2rem' }}>
                          Advisor Rationale
                        </div>
                        <div style={{ fontSize: '0.87rem', color: 'var(--text-primary)' }}>
                          {item.recommendationReason}
                        </div>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center' }}>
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
                            <span>Register This Plan</span>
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
        </div>
      </div>

      {/* Recommendation Request History */}
      {!loadingHistory && history.length > 1 && (
        <section className="card" style={{ marginTop: '1.35rem' }}>
          <div className="card-header">
            <div>
              <h2>
                <History size={18} color="var(--brand-primary)" />
                <span>Previous Recommendation Requests</span>
              </h2>
              <p className="section-subtitle">
                Select any past evaluation to reload its ranked plan recommendations above.
              </p>
            </div>
          </div>

          <div className="table-wrap desktop-only-table">
            <table>
              <thead>
                <tr>
                  <th>Request</th>
                  <th>Customer</th>
                  <th>Age</th>
                  <th>Category</th>
                  <th>Term</th>
                  <th>Goals</th>
                  <th>Plans</th>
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
                      <td><span className="id-code">#{req.recommendationRequestId}</span></td>
                      <td><strong>{req.customerName}</strong></td>
                      <td className="tabular-nums">{req.calculatedAge} yrs</td>
                      <td>{req.preferredPolicyType || 'ANY'}</td>
                      <td>{req.preferredTerm || '—'}</td>
                      <td style={{ maxWidth: '280px' }}>{req.insuranceGoals || '—'}</td>
                      <td>
                        <span className="badge badge-neutral">{req.recommendations.length} plans</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mobile-only-cards">
            {history.map((req) => {
              const isActive = latestResult?.recommendationRequestId === req.recommendationRequestId;
              return (
                <button
                  key={req.recommendationRequestId}
                  type="button"
                  className={`option-card ${isActive ? 'selected' : ''}`}
                  style={{ width: '100%' }}
                  onClick={() => {
                    setLatestResult(req);
                    toast.info(`Loaded recommendation request #${req.recommendationRequestId}.`, 'History Loaded');
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center' }}>
                    <span className="id-code">#{req.recommendationRequestId} · {req.preferredPolicyType || 'ANY'}</span>
                    <span className="badge badge-neutral">{req.recommendations.length} plans</span>
                  </div>
                  <div style={{ fontSize: '0.84rem', color: 'var(--text-primary)', fontWeight: 600 }}>
                    {req.customerName} ({req.calculatedAge} yrs)
                  </div>
                  {req.insuranceGoals && (
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      {req.insuranceGoals}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      )}
    </AnimatedPage>
  );
}
