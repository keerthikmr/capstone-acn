import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import apiClient, { extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import { calculateAgeFromDob, formatCurrency, formatFrequency, formatTerm, getTodayLocalIso } from '../utils/formatters';

export default function RecommendationsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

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

  useEffect(() => {
    let active = true;
    async function loadHistory() {
      try {
        const res = await apiClient.get('/recommendations');
        if (active) {
          setHistory(res.data);
          if (res.data.length > 0) {
            setLatestResult(res.data[0]);
          }
        }
      } catch (err) {
        if (active) {
          setError(extractErrorMessage(err, 'Unable to load recommendation history.'));
        }
      } finally {
        if (active) {
          setLoadingHistory(false);
        }
      }
    }
    loadHistory();
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (dateOfBirth && dateOfBirth > todayIso) {
      setError('Date of birth cannot be in the future.');
      return;
    }

    setLoading(true);
    try {
      const payload = {
        dateOfBirth: dateOfBirth || null,
        insuranceGoals: insuranceGoals.trim() || null,
        preferredTerm: preferredTerm.trim() || null,
        preferredPolicyType: preferredPolicyType || null,
      };
      const res = await apiClient.post('/recommendations', payload);
      setLatestResult(res.data);
      setHistory((prev) => [res.data, ...prev]);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to generate AI recommendations.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>AI Insurance Policy Advisor</h1>
          <p>
            Generate personalized policy recommendations powered by Spring AI, restricted exclusively to
            eligible plans you have not already registered for.
          </p>
        </div>
      </div>

      {error && <div className="alert alert-error" role="alert">{error}</div>}

      <section className="card">
        <div className="card-header">
          <h2>Your Insurance Preferences</h2>
          {isFutureDob ? (
            <span className="badge badge-danger">Date of birth cannot be in the future</span>
          ) : (
            calculatedAge !== null && (
              <span className="badge badge-info">Calculated Age: {calculatedAge} years</span>
            )
          )}
        </div>

        <form onSubmit={handleSubmit} noValidate>
          <div className="form-grid">
            <div className="form-field">
              <label htmlFor="rec-dob">Date of Birth</label>
              <input
                id="rec-dob"
                name="dateOfBirth"
                type="date"
                value={dateOfBirth}
                max={todayIso}
                onChange={(e) => setDateOfBirth(e.target.value)}
              />
            </div>

            <div className="form-field">
              <label htmlFor="rec-type">Preferred Insurance Type</label>
              <select
                id="rec-type"
                value={preferredPolicyType}
                onChange={(e) => setPreferredPolicyType(e.target.value)}
              >
                <option value="">Any Eligible Category</option>
                <option value="TERM">TERM (Life / Income Protection)</option>
                <option value="HEALTH">HEALTH (Medical / Critical Care)</option>
                <option value="SAVINGS">SAVINGS (Wealth & Protection)</option>
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="rec-term">Preferred Policy Term</label>
              <input
                id="rec-term"
                type="text"
                placeholder="e.g., 10 years, 20 years, 12 months"
                value={preferredTerm}
                onChange={(e) => setPreferredTerm(e.target.value)}
              />
            </div>

            <div className="form-field full-width">
              <label htmlFor="rec-goals">Insurance Goals & Priorities</label>
              <textarea
                id="rec-goals"
                rows="3"
                placeholder="e.g., Family income protection, hospital & critical illness cover, or long-term savings"
                value={insuranceGoals}
                onChange={(e) => setInsuranceGoals(e.target.value)}
              />
            </div>
          </div>

          <div className="actions-row">
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? 'Generating Recommendations...' : 'Generate AI Recommendations'}
            </button>
          </div>
        </form>
      </section>

      {latestResult && (
        <section className="card">
          <div className="card-header">
            <div>
              <h2>Recommended Insurance Products</h2>
              <small style={{ color: 'var(--text-muted)' }}>
                Age evaluated: {latestResult.calculatedAge} yrs · Model: {latestResult.modelName} ({latestResult.modelVersion})
              </small>
            </div>
          </div>

          {latestResult.recommendations.length === 0 ? (
            <div className="empty-state">
              No eligible unregistered insurance products match your entry age right now.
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
                    <th>Recommendation Reason</th>
                    <th>Suitability</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {latestResult.recommendations.map((item) => (
                    <tr key={item.recommendationItemId}>
                      <td><code>{item.productCode}</code></td>
                      <td><strong>{item.policyName}</strong></td>
                      <td><StatusBadge value={item.policyType} /></td>
                      <td>{formatTerm(item.termMonths)}</td>
                      <td>{formatCurrency(item.sumInsured)}</td>
                      <td>{formatFrequency(item.premiumFrequency)}</td>
                      <td>{formatCurrency(item.premiumAmount)}</td>
                      <td style={{ minWidth: '240px' }}>{item.recommendationReason}</td>
                      <td><StatusBadge value={item.suitability} /></td>
                      <td>
                        {item.selectedForRegistration ? (
                          <span className="badge badge-success">Registered</span>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() =>
                              navigate(
                                `/register-policy?productId=${item.productId}&recommendationItemId=${item.recommendationItemId}`
                              )
                            }
                          >
                            Register
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {!loadingHistory && history.length > 1 && (
        <section className="card">
          <div className="card-header">
            <h2>Recent Recommendation Requests</h2>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Request ID</th>
                  <th>Age</th>
                  <th>Preferred Type</th>
                  <th>Preferred Term</th>
                  <th>Goals</th>
                  <th>Items Returned</th>
                </tr>
              </thead>
              <tbody>
                {history.map((req) => (
                  <tr
                    key={req.recommendationRequestId}
                    style={{ cursor: 'pointer' }}
                    onClick={() => setLatestResult(req)}
                  >
                    <td>#{req.recommendationRequestId}</td>
                    <td>{req.calculatedAge}</td>
                    <td>{req.preferredPolicyType || 'ANY'}</td>
                    <td>{req.preferredTerm || '-'}</td>
                    <td>{req.insuranceGoals || '-'}</td>
                    <td>{req.recommendations.length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
