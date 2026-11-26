import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CreditCard,
  Eye,
  FileCheck2,
  FilePlus2,
  Filter,
  HeartPulse,
  Landmark,
  LayoutGrid,
  List,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react';
import apiClient, { extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import AnimatedPage from '../components/ui/AnimatedPage';
import EmptyState from '../components/ui/EmptyState';
import { SkeletonCardGrid, SkeletonTable } from '../components/ui/Skeleton';
import StatusBadge from '../components/StatusBadge';
import PolicyDetailModal from '../components/widgets/PolicyDetailModal';
import {
  calculateAgeFromDob,
  formatCurrency,
  formatFrequency,
  formatTerm,
} from '../utils/formatters';

function getPolicyTypeIcon(type) {
  switch (type) {
    case 'HEALTH':
      return HeartPulse;
    case 'SAVINGS':
      return Landmark;
    default:
      return Shield;
  }
}

export default function DashboardPage() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [customers, setCustomers] = useState([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [policies, setPolicies] = useState([]);
  const [timeline, setTimeline] = useState(null);
  const [timelineFilter, setTimelineFilter] = useState('ALL');
  const [availableProducts, setAvailableProducts] = useState([]);

  const [policyViewMode, setPolicyViewMode] = useState('cards');
  const [productViewMode, setProductViewMode] = useState('cards');
  const [productTypeFilter, setProductTypeFilter] = useState('ALL');
  const [productFreqFilter, setProductFreqFilter] = useState('ALL');
  const [productSearch, setProductSearch] = useState('');
  const [maxPremiumFilter, setMaxPremiumFilter] = useState('');

  const [inspectedPolicy, setInspectedPolicy] = useState(null);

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
          const msg = extractErrorMessage(err, 'Unable to load dashboard data.');
          setError(msg);
          toast.error(msg, 'Dashboard Error');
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
  }, [toast]);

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
      const msg = extractErrorMessage(err, 'Unable to load available products for selected customer.');
      setError(msg);
      toast.error(msg);
    } finally {
      setLoadingProducts(false);
    }
  };

  const selectedCustomer = useMemo(
    () => customers.find((c) => String(c.customerId) === String(selectedCustomerId)) || null,
    [customers, selectedCustomerId]
  );

  const selectedCustomerAge = useMemo(
    () => (selectedCustomer?.dateOfBirth ? calculateAgeFromDob(selectedCustomer.dateOfBirth) : null),
    [selectedCustomer]
  );

  const totalCoverage = useMemo(
    () =>
      policies
        .filter((p) => p.status !== 'CANCELLED')
        .reduce((sum, p) => sum + Number(p.sumInsured || 0), 0),
    [policies]
  );

  const filteredTimelineItems = useMemo(
    () =>
      (timeline?.items || []).filter((item) => {
        if (timelineFilter === 'ALL') return true;
        return item.stage === timelineFilter;
      }),
    [timeline, timelineFilter]
  );

  const filteredProducts = useMemo(() => {
    return availableProducts.filter((product) => {
      if (productTypeFilter !== 'ALL' && product.policyType !== productTypeFilter) return false;
      if (productFreqFilter !== 'ALL' && product.premiumFrequency !== productFreqFilter) return false;
      if (maxPremiumFilter && Number(product.premiumAmount) > Number(maxPremiumFilter)) return false;
      if (productSearch.trim()) {
        const q = productSearch.trim().toLowerCase();
        const hay = `${product.policyName} ${product.productCode} ${product.policyType}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [availableProducts, productTypeFilter, productFreqFilter, maxPremiumFilter, productSearch]);

  const isAdmin = user?.role === 'ADMIN';

  return (
    <AnimatedPage>
      <div className="page-header">
        <div>
          <h1>Welcome back, {user?.fullName}</h1>
          <p>
            Review active policies across your household, monitor payment timelines, and discover eligible HealthDekho
            coverage plans.
          </p>
        </div>
        <div className="actions-row" style={{ marginTop: 0 }}>
          <Link to="/policy-holders" className="btn btn-secondary">
            <Users size={16} />
            <span>Policy Holders</span>
          </Link>
          <Link to="/recommendations" className="btn btn-secondary">
            <Sparkles size={16} color="var(--ai-accent)" />
            <span>AI Policy Advisor</span>
          </Link>
          <Link to="/register-policy" className="btn btn-primary">
            <FilePlus2 size={16} />
            <span>Register Policy</span>
          </Link>
        </div>
      </div>

      {isAdmin && (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          className="admin-banner"
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <ShieldCheck size={22} color="var(--ai-accent)" />
            <div>
              <strong>Operations Admin Workspace Active</strong>
              <div className="admin-banner-sub">
                Cross-customer search, installment payment processing, and claim adjudication shortcuts:
              </div>
            </div>
          </div>
          <div className="actions-row" style={{ marginTop: 0 }}>
            <Link to="/search" className="btn btn-secondary btn-sm">
              <Search size={14} />
              <span>All Policy Search</span>
            </Link>
            <Link to="/payments" className="btn btn-secondary btn-sm">
              <CreditCard size={14} />
              <span>Process Payments</span>
            </Link>
            <Link to="/claims" className="btn btn-primary btn-sm">
              <FileCheck2 size={14} />
              <span>Claim Adjudication</span>
            </Link>
          </div>
        </motion.div>
      )}

      {error && (
        <div className="alert alert-error" role="alert">
          <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: '0.1rem' }} />
          <div className="alert-content">{error}</div>
        </div>
      )}

      {loading ? (
        <SkeletonCardGrid count={4} />
      ) : (
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-card-top">
              <span className="stat-label">Registered Policies</span>
              <span className="stat-icon">
                <Shield size={18} />
              </span>
            </div>
            <div className="stat-value tabular-nums">{policies.length}</div>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              {policies.filter((p) => p.status === 'ACTIVE').length} active contracts
            </span>
          </div>

          <div className="stat-card">
            <div className="stat-card-top">
              <span className="stat-label">Policy Holders</span>
              <span className="stat-icon info">
                <Users size={18} />
              </span>
            </div>
            <div className="stat-value tabular-nums">{customers.length}</div>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              Self &amp; managed family members
            </span>
          </div>

          <div className="stat-card">
            <div className="stat-card-top">
              <span className="stat-label">Total Sum Insured</span>
              <span className="stat-icon success">
                <Wallet size={18} />
              </span>
            </div>
            <div className="stat-value tabular-nums">{formatCurrency(totalCoverage)}</div>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              Across non-cancelled policies
            </span>
          </div>

          <div className="stat-card">
            <div className="stat-card-top">
              <span className="stat-label">
                {timeline && Number(timeline.totalUrgentOutstanding) > 0
                  ? 'Urgent Due Balance'
                  : 'Available Plans'}
              </span>
              <span className={`stat-icon ${timeline && Number(timeline.totalUrgentOutstanding) > 0 ? 'warning' : 'ai'}`}>
                {timeline && Number(timeline.totalUrgentOutstanding) > 0 ? (
                  <CalendarClock size={18} />
                ) : (
                  <Sparkles size={18} />
                )}
              </span>
            </div>
            <div className="stat-value tabular-nums">
              {timeline && Number(timeline.totalUrgentOutstanding) > 0
                ? formatCurrency(timeline.totalUrgentOutstanding)
                : availableProducts.length}
            </div>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              {timeline && Number(timeline.totalUrgentOutstanding) > 0
                ? `${timeline.pastGraceCount + timeline.inGraceCount + timeline.upcomingDueCount} upcoming/overdue item(s)`
                : 'Eligible unregistered products'}
            </span>
          </div>
        </div>
      )}

      {!loading && timeline && (
        <section className="card">
          <div className="card-header">
            <div>
              <h2>
                <CalendarClock size={19} color="var(--brand-primary)" />
                <span>Policy &amp; Payment Alerts &amp; Timeline</span>
              </h2>
              <small style={{ color: 'var(--text-muted)' }}>
                Upcoming dues (next 30 days), active grace-period deadlines, maturity notices, and past-grace 10%
                late-penalty alerts as of {timeline.asOfDate}.
              </small>
            </div>
            <div className="filter-pill-row">
              <button
                type="button"
                className={`filter-pill ${timelineFilter === 'ALL' ? 'active' : ''}`}
                onClick={() => setTimelineFilter('ALL')}
              >
                All ({timeline.items.length})
              </button>
              <button
                type="button"
                className={`filter-pill ${timelineFilter === 'PAST_GRACE' ? 'active' : ''}`}
                onClick={() => setTimelineFilter('PAST_GRACE')}
              >
                Past Grace / 10% Penalty ({timeline.pastGraceCount})
              </button>
              <button
                type="button"
                className={`filter-pill ${timelineFilter === 'IN_GRACE' ? 'active' : ''}`}
                onClick={() => setTimelineFilter('IN_GRACE')}
              >
                In Grace Period ({timeline.inGraceCount})
              </button>
              <button
                type="button"
                className={`filter-pill ${timelineFilter === 'UPCOMING_DUE' ? 'active' : ''}`}
                onClick={() => setTimelineFilter('UPCOMING_DUE')}
              >
                Upcoming Due ({timeline.upcomingDueCount})
              </button>
              <button
                type="button"
                className={`filter-pill ${timelineFilter === 'MATURITY_SOON' ? 'active' : ''}`}
                onClick={() => setTimelineFilter('MATURITY_SOON')}
              >
                Maturity Soon ({timeline.maturitySoonCount})
              </button>
            </div>
          </div>

          {filteredTimelineItems.length === 0 ? (
            <EmptyState
              compact
              icon={CalendarClock}
              title={
                timeline.items.length === 0
                  ? 'All caught up!'
                  : 'No timeline alerts match this filter'
              }
              description={
                timeline.items.length === 0
                  ? 'No urgent payment deadlines, grace-period warnings, or policy maturity alerts right now.'
                  : 'Select another timeline filter above to view other alerts.'
              }
            />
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
                    <div style={{ flex: 1, minWidth: '220px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <strong>{item.title}</strong>
                        <StatusBadge value={item.stage} />
                        {typeof item.daysDelta === 'number' && (
                          <span className="badge badge-neutral">
                            {item.daysDelta < 0
                              ? `${Math.abs(item.daysDelta)}d overdue`
                              : item.daysDelta === 0
                                ? 'Due today'
                                : `In ${item.daysDelta}d`}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: '0.88rem', marginTop: '0.25rem' }}>
                        <code style={{ fontWeight: 700 }}>{item.policyNumber}</code> ({item.policyName}) · Holder:{' '}
                        <strong>{item.customerName}</strong>
                      </div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>
                        {item.detail}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
                      <div style={{ textAlign: 'right' }}>
                        <div className="tabular-nums" style={{ fontWeight: 800, fontSize: '1.02rem' }}>
                          {formatCurrency(item.amountDue)}
                        </div>
                        {Number(item.penaltyAmount) > 0 && (
                          <small style={{ color: 'var(--danger)', fontWeight: 600 }}>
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
                          <span>Pay Now</span>
                          <ArrowRight size={14} />
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() =>
                            navigate(`/claims?policyNumber=${encodeURIComponent(item.policyNumber)}`)
                          }
                        >
                          <span>View Policy</span>
                          <ArrowRight size={14} />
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
          <div>
            <h2>
              <ShieldCheck size={19} color="var(--brand-primary)" />
              <span>My Registered Insurance Policies</span>
            </h2>
          </div>
          {policies.length > 0 && (
            <div className="segmented-control" role="group" aria-label="Policies view mode">
              <button
                type="button"
                className={`segmented-btn ${policyViewMode === 'cards' ? 'active' : ''}`}
                onClick={() => setPolicyViewMode('cards')}
              >
                {policyViewMode === 'cards' && (
                  <motion.span
                    layoutId="dashboard-policy-view"
                    className="segmented-active-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  />
                )}
                <LayoutGrid size={14} />
                <span>Cards</span>
              </button>
              <button
                type="button"
                className={`segmented-btn ${policyViewMode === 'table' ? 'active' : ''}`}
                onClick={() => setPolicyViewMode('table')}
              >
                {policyViewMode === 'table' && (
                  <motion.span
                    layoutId="dashboard-policy-view"
                    className="segmented-active-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  />
                )}
                <List size={14} />
                <span>Table</span>
              </button>
            </div>
          )}
        </div>

        {loading ? (
          <SkeletonTable rows={3} columns={6} />
        ) : policies.length === 0 ? (
          <EmptyState
            icon={Shield}
            title="No registered insurance policies yet"
            description="Explore available plans below or consult the AI Policy Advisor to find the best coverage for your age and goals."
            action={
              <div className="actions-row" style={{ marginTop: 0 }}>
                <Link to="/recommendations" className="btn btn-primary btn-sm">
                  <Sparkles size={15} />
                  <span>Ask AI Advisor</span>
                </Link>
                <Link to="/register-policy" className="btn btn-secondary btn-sm">
                  <FilePlus2 size={15} />
                  <span>Browse &amp; Register</span>
                </Link>
              </div>
            }
          />
        ) : policyViewMode === 'cards' ? (
          <motion.div layout className="cards-grid">
            <AnimatePresence>
              {policies.map((policy) => {
                const TypeIcon = getPolicyTypeIcon(policy.policyType);
                return (
                  <motion.article
                    key={policy.policyId}
                    layout
                    initial={{ opacity: 0, scale: 0.97 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    whileHover={{ y: -2 }}
                    transition={{ duration: 0.18 }}
                    className="policy-card"
                  >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                      <span className="stat-icon" style={{ width: '38px', height: '38px' }}>
                        <TypeIcon size={18} />
                      </span>
                      <div>
                        <code style={{ fontWeight: 700, color: 'var(--brand-primary-dark)' }}>
                          {policy.policyNumber}
                        </code>
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                          Holder: {policy.customerName}
                        </div>
                      </div>
                    </div>
                    <StatusBadge value={policy.status} />
                  </div>

                  <div>
                    <div style={{ fontWeight: 700, fontSize: '1.02rem', color: 'var(--text-primary)' }}>
                      {policy.policyName}
                    </div>
                    {policy.customized && (
                      <div style={{ fontSize: '0.77rem', color: 'var(--brand-primary-dark)', marginTop: '0.25rem' }}>
                        Custom: {policy.customizationSummary}
                      </div>
                    )}
                  </div>

                  <div className="policy-card-meta-grid">
                    <div>
                      <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.73rem' }}>Sum Insured</span>
                      <strong className="tabular-nums">{formatCurrency(policy.sumInsured)}</strong>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.73rem' }}>Premium</span>
                      <strong className="tabular-nums">
                        {formatCurrency(policy.premiumAmount)} / {formatFrequency(policy.premiumFrequency)}
                      </strong>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.73rem' }}>Term</span>
                      <strong>{formatTerm(policy.termMonths)}</strong>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.73rem' }}>Maturity</span>
                      <strong>{policy.maturityDate}</strong>
                    </div>
                  </div>

                  <div className="actions-row" style={{ marginTop: 'auto', paddingTop: '0.25rem' }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setInspectedPolicy(policy)}
                    >
                      <Eye size={14} />
                      <span>Details</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() =>
                        navigate(`/payments?policyNumber=${encodeURIComponent(policy.policyNumber)}`)
                      }
                    >
                      <CreditCard size={14} />
                      <span>Payments</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() =>
                        navigate(`/claims?policyNumber=${encodeURIComponent(policy.policyNumber)}`)
                      }
                    >
                      <FileCheck2 size={14} />
                      <span>Claim</span>
                    </button>
                  </div>
                  </motion.article>
                );
              })}
            </AnimatePresence>
          </motion.div>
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
                    <td>
                      <code><strong>{policy.policyNumber}</strong></code>
                    </td>
                    <td>{policy.customerName}</td>
                    <td>
                      <div>{policy.policyName}</div>
                      {policy.customized && (
                        <small style={{ color: 'var(--brand-primary-dark)', display: 'block' }}>
                          Custom: {policy.customizationSummary}
                        </small>
                      )}
                    </td>
                    <td><StatusBadge value={policy.policyType} /></td>
                    <td>{formatTerm(policy.termMonths)}</td>
                    <td>{policy.startDate}</td>
                    <td>{policy.maturityDate}</td>
                    <td>{formatFrequency(policy.premiumFrequency)}</td>
                    <td className="tabular-nums">{formatCurrency(policy.premiumAmount)}</td>
                    <td className="tabular-nums">{formatCurrency(policy.sumInsured)}</td>
                    <td><StatusBadge value={policy.status} /></td>
                    <td>
                      <div className="actions-row" style={{ marginTop: 0, gap: '0.4rem' }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setInspectedPolicy(policy)}
                        >
                          Details
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() =>
                            navigate(`/payments?policyNumber=${encodeURIComponent(policy.policyNumber)}`)
                          }
                        >
                          Manage Payments
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() =>
                            navigate(`/claims?policyNumber=${encodeURIComponent(policy.policyNumber)}`)
                          }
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
          <div>
            <h2>
              <Sparkles size={19} color="var(--brand-primary)" />
              <span>Available Insurance Products</span>
            </h2>
            <small style={{ color: 'var(--text-muted)' }}>
              Active plans unregistered for the selected policyholder, with live entry-age eligibility indicators.
            </small>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
            {customers.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <label htmlFor="dashboard-product-customer" style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                  Checking for:
                </label>
                <select
                  id="dashboard-product-customer"
                  name="dashboardProductCustomer"
                  value={selectedCustomerId}
                  onChange={(e) => handleSelectedCustomerChange(e.target.value)}
                  style={{
                    padding: '0.42rem 0.7rem',
                    borderRadius: '8px',
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--surface-card)',
                    fontSize: '0.85rem',
                    fontWeight: 600,
                  }}
                >
                  {customers.map((c) => (
                    <option key={c.customerId} value={c.customerId}>
                      {c.fullName}{c.self ? ' (Self)' : ''} · {calculateAgeFromDob(c.dateOfBirth)} yrs
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="segmented-control" role="group" aria-label="Products view mode">
              <button
                type="button"
                className={`segmented-btn ${productViewMode === 'cards' ? 'active' : ''}`}
                onClick={() => setProductViewMode('cards')}
              >
                {productViewMode === 'cards' && (
                  <motion.span
                    layoutId="dashboard-product-view"
                    className="segmented-active-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  />
                )}
                <LayoutGrid size={14} />
              </button>
              <button
                type="button"
                className={`segmented-btn ${productViewMode === 'table' ? 'active' : ''}`}
                onClick={() => setProductViewMode('table')}
              >
                {productViewMode === 'table' && (
                  <motion.span
                    layoutId="dashboard-product-view"
                    className="segmented-active-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  />
                )}
                <List size={14} />
              </button>
            </div>
          </div>
        </div>

        <div className="sub-panel" style={{ marginBottom: '1.1rem' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center', justifyContent: 'space-between' }}>
            <div className="filter-pill-row">
              <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                <Filter size={13} /> Category:
              </span>
              {['ALL', 'TERM', 'HEALTH', 'SAVINGS'].map((type) => (
                <button
                  key={type}
                  type="button"
                  className={`filter-pill ${productTypeFilter === type ? 'active' : ''}`}
                  onClick={() => setProductTypeFilter(type)}
                >
                  {type === 'ALL' ? 'All Plans' : type}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center' }}>
              <input
                type="text"
                className="control-compact"
                aria-label="Filter products by name or code"
                placeholder="Search plan or code..."
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                style={{ width: '175px' }}
              />
              <select
                className="control-compact"
                aria-label="Filter by premium frequency"
                value={productFreqFilter}
                onChange={(e) => setProductFreqFilter(e.target.value)}
              >
                <option value="ALL">All Frequencies</option>
                <option value="YEARLY">Yearly</option>
                <option value="HALF_YEARLY">Half-Yearly</option>
                <option value="QUARTERLY">Quarterly</option>
                <option value="MONTHLY">Monthly</option>
              </select>
              <input
                type="number"
                className="control-compact"
                aria-label="Maximum premium amount"
                placeholder="Max premium ₹"
                min="0"
                value={maxPremiumFilter}
                onChange={(e) => setMaxPremiumFilter(e.target.value)}
                style={{ width: '135px' }}
              />
            </div>
          </div>
        </div>

        {loading || loadingProducts ? (
          <SkeletonTable rows={3} columns={5} />
        ) : availableProducts.length === 0 ? (
          <EmptyState
            compact
            icon={ShieldCheck}
            title="All catalog products are registered"
            description="All currently available insurance products are already registered for the selected customer."
          />
        ) : filteredProducts.length === 0 ? (
          <EmptyState
            compact
            icon={Filter}
            title="No plans match your filters"
            description="Try clearing the category, frequency, or maximum premium filter to see more plans."
            action={
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setProductTypeFilter('ALL');
                  setProductFreqFilter('ALL');
                  setProductSearch('');
                  setMaxPremiumFilter('');
                }}
              >
                Reset Filters
              </button>
            }
          />
        ) : productViewMode === 'cards' ? (
          <motion.div layout className="cards-grid">
            <AnimatePresence>
              {filteredProducts.map((product) => {
                const TypeIcon = getPolicyTypeIcon(product.policyType);
                const ageOk =
                  selectedCustomerAge === null ||
                  (selectedCustomerAge >= product.minEntryAge && selectedCustomerAge <= product.maxEntryAge);

                return (
                  <motion.article
                    key={product.productId}
                    layout
                    initial={{ opacity: 0, scale: 0.97 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    whileHover={{ y: -2 }}
                    transition={{ duration: 0.18 }}
                    className="policy-card"
                  >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                      <span className="stat-icon info" style={{ width: '36px', height: '36px' }}>
                        <TypeIcon size={18} />
                      </span>
                      <div>
                        <code>{product.productCode}</code>
                        <div style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--text-primary)' }}>
                          {product.policyName}
                        </div>
                      </div>
                    </div>
                    <StatusBadge value={product.policyType} />
                  </div>

                  <div className="policy-card-meta-grid">
                    <div>
                      <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.73rem' }}>Sum Insured</span>
                      <strong className="tabular-nums">{formatCurrency(product.sumInsured)}</strong>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.73rem' }}>Base Premium</span>
                      <strong className="tabular-nums">
                        {formatCurrency(product.premiumAmount)} / {formatFrequency(product.premiumFrequency)}
                      </strong>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.73rem' }}>Term</span>
                      <strong>{formatTerm(product.termMonths)}</strong>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.73rem' }}>Entry Age</span>
                      <strong>{product.minEntryAge}–{product.maxEntryAge} yrs</strong>
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', marginTop: 'auto' }}>
                    {selectedCustomerAge !== null && (
                      <span className={`badge ${ageOk ? 'badge-success' : 'badge-warning'}`}>
                        {ageOk ? `Eligible (${selectedCustomerAge} yrs)` : `Age ${selectedCustomerAge} out of range`}
                      </span>
                    )}
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      style={{ marginLeft: 'auto' }}
                      onClick={() =>
                        navigate(
                          `/register-policy?productId=${product.productId}${selectedCustomerId ? `&customerId=${selectedCustomerId}` : ''}`
                        )
                      }
                    >
                      <span>Register</span>
                      <ArrowRight size={14} />
                    </button>
                  </div>
                  </motion.article>
                );
              })}
            </AnimatePresence>
          </motion.div>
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
                {filteredProducts.map((product) => (
                  <tr key={product.productId}>
                    <td><code>{product.productCode}</code></td>
                    <td><strong>{product.policyName}</strong></td>
                    <td><StatusBadge value={product.policyType} /></td>
                    <td>{formatTerm(product.termMonths)}</td>
                    <td className="tabular-nums">{formatCurrency(product.sumInsured)}</td>
                    <td>{formatFrequency(product.premiumFrequency)}</td>
                    <td className="tabular-nums">{formatCurrency(product.premiumAmount)}</td>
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

      <PolicyDetailModal
        open={Boolean(inspectedPolicy)}
        onClose={() => setInspectedPolicy(null)}
        policy={inspectedPolicy}
        onManagePayments={(policyNumber) =>
          navigate(`/payments?policyNumber=${encodeURIComponent(policyNumber)}`)
        }
        onFileClaim={(policyNumber) =>
          navigate(`/claims?policyNumber=${encodeURIComponent(policyNumber)}`)
        }
      />
    </AnimatedPage>
  );
}
