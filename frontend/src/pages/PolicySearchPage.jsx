import { useState } from 'react';
import apiClient, { extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import { formatCurrency, getTodayLocalIso } from '../utils/formatters';

export default function PolicySearchPage() {
  const { user } = useAuth();

  const [customerName, setCustomerName] = useState('');
  const [policyNumber, setPolicyNumber] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');

  const [results, setResults] = useState(null);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const runSearch = async (targetPage = 0) => {
    setError('');
    if (!customerName.trim() && !policyNumber.trim() && !dateOfBirth) {
      setError('Please enter a Policy Identifier, Customer Name, or Policy Identifier with Date of Birth.');
      return;
    }
    if (dateOfBirth && !policyNumber.trim() && !customerName.trim()) {
      setError('Date of Birth search must be combined with a Policy Identifier or Customer Name.');
      return;
    }

    setLoading(true);
    try {
      const params = { page: targetPage, size: 10 };
      if (customerName.trim()) params.customerName = customerName.trim();
      if (policyNumber.trim()) params.policyNumber = policyNumber.trim();
      if (dateOfBirth) params.dateOfBirth = dateOfBirth;

      const res = await apiClient.get('/policies/search', { params });
      setResults(res.data);
      setPage(targetPage);
    } catch (err) {
      setError(extractErrorMessage(err, 'Policy search failed.'));
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    runSearch(0);
  };

  const handleReset = () => {
    setCustomerName('');
    setPolicyNumber('');
    setDateOfBirth('');
    setResults(null);
    setError('');
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Customer Insurance Policy Search</h1>
          <p>
            Search policies by Policy Identifier, Customer Name, or Policy Identifier + Date of Birth.
            {user?.role !== 'ADMIN' && ' (Customer logins see policies belonging to their account; Admin logins search all customers.)'}
          </p>
        </div>
      </div>

      {error && <div className="alert alert-error" role="alert">{error}</div>}

      <section className="card">
        <form onSubmit={handleSubmit} noValidate>
          <div className="form-grid">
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
          </div>

          <div className="actions-row">
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? 'Searching...' : 'Search Policies'}
            </button>
            <button type="button" className="btn btn-secondary" onClick={handleReset}>
              Clear
            </button>
          </div>
        </form>
      </section>

      {results && (
        <section className="card">
          <div className="card-header">
            <h2>Search Results</h2>
            <span style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
              {results.totalElements} matching record(s)
            </span>
          </div>

          {results.content.length === 0 ? (
            <div className="empty-state">
              No matching insurance policies were found for the specified search criteria.
            </div>
          ) : (
            <>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Policy Identifier</th>
                      <th>Customer Name</th>
                      <th>Date of Birth</th>
                      <th>Policy Name</th>
                      <th>Policy Type</th>
                      <th>Start Date</th>
                      <th>Maturity Date</th>
                      <th>Total Premium Payable</th>
                      <th>Payment Status</th>
                      <th>Total Premium Paid</th>
                      <th>Remaining Premium</th>
                    </tr>
                  </thead>
                  <tbody>
                    {results.content.map((row) => (
                      <tr key={row.policyId}>
                        <td><strong>{row.policyNumber}</strong></td>
                        <td>{row.customerName}</td>
                        <td>{row.dateOfBirth}</td>
                        <td>
                          <div>{row.policyName}</div>
                          {row.customized && (
                            <small style={{ color: 'var(--primary-dark)', display: 'block' }}>
                              Custom: {row.customizationSummary}
                            </small>
                          )}
                        </td>
                        <td><StatusBadge value={row.policyType} /></td>
                        <td>{row.startDate}</td>
                        <td>{row.maturityDate}</td>
                        <td>{formatCurrency(row.totalPremiumPayable)}</td>
                        <td><StatusBadge value={row.premiumPaymentStatus} /></td>
                        <td>{formatCurrency(row.totalPremiumPaid)}</td>
                        <td><strong>{formatCurrency(row.remainingPremium)}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {results.totalElements > 0 && (
                <div className="pagination-bar">
                  <span>
                    Page {page + 1} of {Math.max(results.totalPages, 1)}
                  </span>
                  <div className="actions-row" style={{ marginTop: 0 }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={page === 0 || loading}
                      onClick={() => runSearch(page - 1)}
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={results.last || loading}
                      onClick={() => runSearch(page + 1)}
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
    </div>
  );
}
