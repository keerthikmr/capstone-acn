import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CreditCard,
  Eye,
  FileCheck2,
  RotateCcw,
  Search,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import apiClient, { extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import AnimatedPage from '../components/ui/AnimatedPage';
import EmptyState from '../components/ui/EmptyState';
import { SkeletonTable } from '../components/ui/Skeleton';
import StatusBadge from '../components/StatusBadge';
import PolicyDetailModal from '../components/widgets/PolicyDetailModal';
import { formatCurrency, getTodayLocalIso } from '../utils/formatters';

export default function PolicySearchPage() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [customerName, setCustomerName] = useState('');
  const [policyNumber, setPolicyNumber] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');

  const [results, setResults] = useState(null);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [inspectedPolicy, setInspectedPolicy] = useState(null);

  const runSearch = async (targetPage = 0, targetSize = pageSize) => {
    setError('');
    if (!customerName.trim() && !policyNumber.trim() && !dateOfBirth) {
      const msg = 'Please enter a Policy Identifier, Customer Name, or Policy Identifier with Date of Birth.';
      setError(msg);
      toast.warning(msg, 'Search Criteria Required');
      return;
    }
    if (dateOfBirth && !policyNumber.trim() && !customerName.trim()) {
      const msg = 'Date of Birth search must be combined with a Policy Identifier or Customer Name.';
      setError(msg);
      toast.warning(msg);
      return;
    }

    setLoading(true);
    try {
      const params = { page: targetPage, size: targetSize };
      if (customerName.trim()) params.customerName = customerName.trim();
      if (policyNumber.trim()) params.policyNumber = policyNumber.trim();
      if (dateOfBirth) params.dateOfBirth = dateOfBirth;

      const res = await apiClient.get('/policies/search', { params });
      setResults(res.data);
      setPage(targetPage);
    } catch (err) {
      const msg = extractErrorMessage(err, 'Policy search failed.');
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    runSearch(0, pageSize);
  };

  const handleReset = () => {
    setCustomerName('');
    setPolicyNumber('');
    setDateOfBirth('');
    setResults(null);
    setError('');
  };

  const isAdmin = user?.role === 'ADMIN';

  return (
    <AnimatedPage>
      <div className="page-header">
        <div>
          <h1>Policy &amp; Account Search</h1>
          <p>
            Search policies by Policy Identifier, Customer Name, or combined Date of Birth with live payment balances
            and direct workflow actions.
          </p>
        </div>
        <span className={`role-chip ${isAdmin ? 'admin' : ''}`}>
          {isAdmin ? <ShieldCheck size={14} /> : <UserCheck size={14} />}
          <span>{isAdmin ? 'All Customer Policies' : 'Your Account Policies'}</span>
        </span>
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          <AlertTriangle size={18} />
          <div className="alert-content">{error}</div>
        </div>
      )}

      <section className="card">
        <form onSubmit={handleSubmit} noValidate>
          <div className="form-grid" style={{ alignItems: 'end' }}>
            <div className="form-field">
              <label htmlFor="search-name">Customer Name</label>
              <input
                id="search-name"
                name="customerName"
                type="text"
                placeholder="e.g., Aarav Sharma"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
              />
            </div>

            <div className="form-field">
              <label htmlFor="search-policy">Policy Identifier</label>
              <input
                id="search-policy"
                name="policyNumber"
                type="text"
                placeholder="e.g., HDP-2026-0001"
                value={policyNumber}
                onChange={(e) => setPolicyNumber(e.target.value)}
              />
            </div>

            <div className="form-field">
              <label htmlFor="search-dob">Date of Birth</label>
              <input
                id="search-dob"
                name="dateOfBirth"
                type="date"
                max={getTodayLocalIso()}
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
              />
            </div>

            <div className="actions-row" style={{ marginTop: 0 }}>
              <button type="submit" className="btn btn-primary" disabled={loading}>
                <Search size={16} />
                <span>{loading ? 'Searching...' : 'Search Policies'}</span>
              </button>
              <button type="button" className="btn btn-secondary" onClick={handleReset}>
                <RotateCcw size={15} />
                <span>Clear</span>
              </button>
            </div>
          </div>
        </form>
      </section>

      {loading && (
        <section className="card">
          <SkeletonTable rows={5} columns={6} />
        </section>
      )}

      {!loading && !results && (
        <section className="card">
          <EmptyState
            icon={Search}
            title="Enter search criteria to begin"
            description="Search by Policy Identifier (e.g., HDP-2026-0001) or Customer Name to inspect payment statuses, penalties, and open payment actions."
          />
        </section>
      )}

      {!loading && results && (
        <section className="card">
          <div className="card-header">
            <div>
              <h2>Search Results</h2>
              <p className="section-subtitle">
                <span className="tabular-nums">{results.totalElements}</span> matching record(s) found
              </p>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <label htmlFor="search-page-size" style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                Rows:
              </label>
              <select
                id="search-page-size"
                className="control-compact"
                value={pageSize}
                onChange={(e) => {
                  const nextSize = Number(e.target.value);
                  setPageSize(nextSize);
                  runSearch(0, nextSize);
                }}
              >
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
              </select>
            </div>
          </div>

          {results.content.length === 0 ? (
            <EmptyState
              compact
              icon={Search}
              title="No matching insurance policies found"
              description="Adjust your Policy Identifier, Customer Name, or Date of Birth criteria and search again."
            />
          ) : (
            <>
              <div className="table-wrap desktop-only-table">
                <table>
                  <thead>
                    <tr>
                      <th>Policy</th>
                      <th>Customer &amp; DOB</th>
                      <th>Coverage Period</th>
                      <th>Total Payable</th>
                      <th>Paid / Remaining</th>
                      <th>Payment Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {results.content.map((row) => {
                      const penaltyDiff =
                        Number(row.totalPremiumPaid || 0) +
                        Number(row.remainingPremium || 0) -
                        Number(row.totalPremiumPayable || 0);
                      const hasPenalty = penaltyDiff > 0.01;

                      return (
                        <tr key={row.policyId}>
                          <td>
                            <div className="id-code">{row.policyNumber}</div>
                            <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>{row.policyName}</div>
                            <div style={{ marginTop: '0.2rem' }}><StatusBadge value={row.policyType} /></div>
                          </td>
                          <td>
                            <strong>{row.customerName}</strong>
                            <div className="tabular-nums" style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                              DOB: {row.dateOfBirth}
                            </div>
                          </td>
                          <td className="tabular-nums" style={{ fontSize: '0.84rem' }}>
                            {row.policyStartDate} → {row.policyMaturityDate}
                          </td>
                          <td className="tabular-nums"><strong>{formatCurrency(row.totalPremiumPayable)}</strong></td>
                          <td className="tabular-nums">
                            <div style={{ color: 'var(--success)', fontSize: '0.82rem' }}>
                              Paid: {formatCurrency(row.totalPremiumPaid)}
                            </div>
                            <div>
                              <strong>Due: {formatCurrency(row.remainingPremium)}</strong>
                            </div>
                            {hasPenalty && (
                              <small style={{ display: 'block', color: 'var(--danger)', fontSize: '0.74rem' }}>
                                Incl. {formatCurrency(penaltyDiff)} late fee
                              </small>
                            )}
                          </td>
                          <td><StatusBadge value={row.premiumPaymentStatus} /></td>
                          <td>
                            <div className="actions-row" style={{ marginTop: 0, gap: '0.35rem' }}>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                title="View policy details"
                                onClick={() => setInspectedPolicy(row)}
                              >
                                <Eye size={13} />
                                <span>Details</span>
                              </button>
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() =>
                                  navigate(`/payments?policyNumber=${encodeURIComponent(row.policyNumber)}`)
                                }
                              >
                                <CreditCard size={13} />
                                <span>Payments</span>
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() =>
                                  navigate(`/claims?policyNumber=${encodeURIComponent(row.policyNumber)}`)
                                }
                              >
                                <FileCheck2 size={13} />
                                <span>Claim</span>
                                <ArrowRight size={12} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="mobile-only-cards">
                {results.content.map((row) => {
                  const penaltyDiff =
                    Number(row.totalPremiumPaid || 0) +
                    Number(row.remainingPremium || 0) -
                    Number(row.totalPremiumPayable || 0);
                  const hasPenalty = penaltyDiff > 0.01;

                  return (
                    <div key={row.policyId} className="mobile-data-card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                        <div>
                          <div className="id-code">{row.policyNumber}</div>
                          <strong>{row.policyName}</strong>
                        </div>
                        <StatusBadge value={row.premiumPaymentStatus} />
                      </div>
                      <div className="mobile-data-grid tabular-nums">
                        <div>
                          <span style={{ color: 'var(--text-muted)', display: 'block' }}>Customer</span>
                          <strong>{row.customerName}</strong>
                        </div>
                        <div>
                          <span style={{ color: 'var(--text-muted)', display: 'block' }}>Remaining</span>
                          <strong>{formatCurrency(row.remainingPremium)}</strong>
                          {hasPenalty && (
                            <div style={{ fontSize: '0.73rem', color: 'var(--danger)' }}>
                              +{formatCurrency(penaltyDiff)} fee
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="actions-row" style={{ marginTop: 0 }}>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setInspectedPolicy(row)}>
                          Details
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => navigate(`/payments?policyNumber=${encodeURIComponent(row.policyNumber)}`)}
                        >
                          Payments
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => navigate(`/claims?policyNumber=${encodeURIComponent(row.policyNumber)}`)}
                        >
                          Claim
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {results.totalElements > 0 && (
                <div className="pagination-bar">
                  <span className="tabular-nums">
                    Page {page + 1} of {Math.max(results.totalPages, 1)} · Showing {results.content.length} of{' '}
                    {results.totalElements}
                  </span>
                  <div className="actions-row" style={{ marginTop: 0 }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={page === 0 || loading}
                      onClick={() => runSearch(page - 1, pageSize)}
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={results.last || loading}
                      onClick={() => runSearch(page + 1, pageSize)}
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      )}

      <PolicyDetailModal
        open={Boolean(inspectedPolicy)}
        onClose={() => setInspectedPolicy(null)}
        policy={inspectedPolicy}
        onManagePayments={(policyNum) =>
          navigate(`/payments?policyNumber=${encodeURIComponent(policyNum)}`)
        }
        onFileClaim={(policyNum) =>
          navigate(`/claims?policyNumber=${encodeURIComponent(policyNum)}`)
        }
      />
    </AnimatedPage>
  );
}
