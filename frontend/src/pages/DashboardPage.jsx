import { useEffect, useMemo, useRef, useState } from 'react';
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
  PieChart,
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
import AnimatedCounter from '../components/ui/AnimatedCounter';
import AnimatedPage from '../components/ui/AnimatedPage';
import EmptyState from '../components/ui/EmptyState';
import SegmentedControl from '../components/ui/SegmentedControl';
import { SkeletonCardGrid, SkeletonTable } from '../components/ui/Skeleton';
import StatusBadge from '../components/StatusBadge';
import PolicyDetailModal from '../components/widgets/PolicyDetailModal';
import PortfolioMixChart from '../components/widgets/PortfolioMixChart';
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
  const [claimsSummary, setClaimsSummary] = useState({ total: 0, pending: 0, approved: 0 });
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
  const toastRef = useRef(toast);
  toastRef.current = toast;

  useEffect(() => {
    let active = true;
    async function loadDashboard() {
      setLoading(true);
      setError('');
      try {
        const [policiesRes, timelineRes, customersRes, claimsRes] = await Promise.allSettled([
          apiClient.get('/dashboard/policies'),
          apiClient.get('/dashboard/timeline'),
          apiClient.get('/customers'),
          apiClient.get('/claims', { params: { page: 0, size: 50 } }),
        ]);
        if (!active) return;

        if (policiesRes.status === 'rejected') throw policiesRes.reason;
        if (timelineRes.status === 'rejected') throw timelineRes.reason;

        setPolicies(policiesRes.value.data || []);
        setTimeline(timelineRes.value.data || null);

        const loadedCustomers =
          customersRes.status === 'fulfilled' && Array.isArray(customersRes.value?.data)
            ? customersRes.value.data
            : [];
        setCustomers(loadedCustomers);

        const defaultCust = loadedCustomers.find((c) => c.self) || loadedCustomers[0] || null;
        const defaultId = defaultCust ? String(defaultCust.customerId) : '';
        setSelectedCustomerId(defaultId);

        const productsRes = await apiClient.get('/products/available', {
          params: defaultId ? { customerId: defaultId } : undefined,
        });
        if (!active) return;
        setAvailableProducts(productsRes.data || []);

        if (claimsRes.status === 'fulfilled' && claimsRes.value.data) {
          const items = claimsRes.value.data.content || [];
          const total = claimsRes.value.data.totalElements ?? items.length;
          const pending = items.filter((c) =>
            ['PENDING_REVIEW', 'PENDING_DOCUMENTS'].includes(c.claimStatus)
          ).length;
          const approved = items.filter((c) => c.claimStatus === 'APPROVED').length;
          setClaimsSummary({ total, pending, approved });
        }
      } catch (err) {
        if (active) {
          const msg = extractErrorMessage(err, 'Unable to load dashboard data.');
          setError(msg);
          toastRef.current.error(msg, 'Dashboard Error');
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
      setAvailableProducts(res.data || []);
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

  const customerAge = useMemo(() => {
    const dob = selectedCustomer?.dateOfBirth || user?.dateOfBirth;
    return dob ? calculateAgeFromDob(dob) : null;
  }, [selectedCustomer?.dateOfBirth, user?.dateOfBirth]);

  const activePolicies = useMemo(
    () => policies.filter((p) => p.status !== 'CANCELLED'),
    [policies]
  );

  const totalCoverage = useMemo(
    () => activePolicies.reduce((sum, p) => sum + Number(p.sumInsured || 0), 0),
    [activePolicies]
  );

  const totalScheduledCommitment = useMemo(
    () => activePolicies.reduce((sum, p) => sum + Number(p.totalPremiumPayable || 0), 0),
    [activePolicies]
  );

  const nextMaturityPolicy = useMemo(() => {
    const dated = activePolicies.filter((p) => p.maturityDate).sort((a, b) => a.maturityDate.localeCompare(b.maturityDate));
    return dated[0] || null;
  }, [activePolicies]);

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
  const urgentAmount = Number(timeline?.totalUrgentOutstanding || 0);
  const urgentAlertCount = timeline
    ? timeline.pastGraceCount + timeline.inGraceCount + timeline.upcomingDueCount
    : 0;

  return (
    <AnimatedPage>
      <div className="page-header">
        <div>
          <h1>Welcome back, {user?.fullName}</h1>
          <p>
            Monitor active coverage, upcoming installment obligations, claim status, and eligible plans.
          </p>
        </div>
        <div className="actions-row" style={{ marginTop: 0 }}>
          {!isAdmin && (
            <Link to="/policy-holders" className="btn btn-secondary">
              <Users size={16} />
              <span>Policy Holders</span>
            </Link>
          )}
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
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          className="admin-banner"
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <ShieldCheck size={21} color="var(--brand-primary)" />
            <div>
              <strong style={{ fontSize: '0.92rem' }}>Operations Admin Workspace</strong>
              <div className="admin-banner-sub">
                Direct shortcuts for cross-customer policy search, installment processing, and claims adjudication.
              </div>
            </div>
          </div>
          <div className="actions-row" style={{ marginTop: 0 }}>
            <Link to="/search" className="btn btn-secondary btn-sm">
              <Search size={14} />
              <span>Policy Search</span>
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

      {/* Executive KPI Ribbon */}
      {loading ? (
        <SkeletonCardGrid count={4} />
      ) : (
        <div className="stats-grid">
          <motion.div
            className="stat-card"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, delay: 0 }}
          >
            <div className="stat-card-top">
              <span className="stat-label">Total Sum Insured</span>
              <span className="stat-icon success">
                <Wallet size={17} />
              </span>
            </div>
            <div className="stat-value">
              <AnimatedCounter value={totalCoverage} formatter={formatCurrency} />
            </div>
            <span className="stat-meta">
              Across {activePolicies.length} active {activePolicies.length === 1 ? 'policy' : 'policies'}
            </span>
          </motion.div>

          <motion.div
            className="stat-card"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, delay: 0.04 }}
          >
            <div className="stat-card-top">
              <span className="stat-label">Portfolio Commitment</span>
              <span className="stat-icon">
                <Shield size={17} />
              </span>
            </div>
            <div className="stat-value">
              <AnimatedCounter value={totalScheduledCommitment} formatter={formatCurrency} />
            </div>
            <span className="stat-meta">
              {nextMaturityPolicy
                ? `Next maturity: ${nextMaturityPolicy.maturityDate}`
                : `${policies.length} registered contract(s)`}
            </span>
          </motion.div>

          <motion.div
            className="stat-card"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, delay: 0.08 }}
          >
            <div className="stat-card-top">
              <span className="stat-label">
                {urgentAmount > 0 ? 'Urgent Due Balance' : 'Installment Status'}
              </span>
              <span className={`stat-icon ${urgentAmount > 0 ? 'warning' : 'success'}`}>
                <CalendarClock size={17} />
              </span>
            </div>
            <div className="stat-value" style={{ color: urgentAmount > 0 ? 'var(--warning)' : 'var(--success)' }}>
              {urgentAmount > 0 ? (
                <AnimatedCounter value={urgentAmount} formatter={formatCurrency} />
              ) : (
                'Up to Date'
              )}
            </div>
            <span className="stat-meta">
              {urgentAmount > 0
                ? `${urgentAlertCount} upcoming or overdue installment(s)`
                : 'No urgent overdue or grace-window payments'}
            </span>
          </motion.div>

          <motion.div
            className="stat-card"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, delay: 0.12 }}
          >
            <div className="stat-card-top">
              <span className="stat-label">Claims Overview</span>
              <span className="stat-icon ai">
                <FileCheck2 size={17} />
              </span>
            </div>
            <div className="stat-value">
              <AnimatedCounter value={claimsSummary.total} />
            </div>
            <span className="stat-meta">
              {claimsSummary.pending} pending · {claimsSummary.approved} approved{' '}
              <Link to="/claims" style={{ fontWeight: 600, marginLeft: '0.25rem' }}>
                Open
              </Link>
            </span>
          </motion.div>
        </div>
      )}

      {/* Portfolio Mix + Urgent Timeline Split */}
      {!loading && (
        <div className="dashboard-split-grid">
          <section className="card">
            <div className="card-header">
              <div>
                <h2>
                  <PieChart size={18} color="var(--brand-primary)" />
                  <span>Coverage Composition</span>
                </h2>
                <p className="section-subtitle">
                  Sum insured distribution across your active insurance categories.
                </p>
              </div>
              {activePolicies.length > 0 && (
                <span className="badge badge-neutral">{activePolicies.length} Active</span>
              )}
            </div>

            {activePolicies.length === 0 ? (
              <EmptyState
                compact
                icon={PieChart}
                title="No active coverage to chart"
                description="Register a policy to visualize your Term, Health, and Savings coverage mix."
                action={
                  <Link to="/register-policy" className="btn btn-primary btn-sm">
                    Register Policy
                  </Link>
                }
              />
            ) : (
              <div style={{ marginTop: '0.25rem' }}>
                <PortfolioMixChart policies={policies} />
              </div>
            )}
          </section>

          {timeline && (
            <section className="card">
              <div className="card-header">
                <div>
                  <h2>
                    <CalendarClock size={18} color="var(--brand-primary)" />
                    <span>Payment &amp; Maturity Timeline</span>
                  </h2>
                  <p className="section-subtitle">
                    As of {timeline.asOfDate} · 30-day lookahead &amp; grace-window notices
                  </p>
                </div>
              </div>

              <div className="filter-pill-row" style={{ marginBottom: '0.9rem' }}>
                {[
                  { id: 'ALL', label: `All (${timeline.items.length})` },
                  { id: 'PAST_GRACE', label: `Past Grace (${timeline.pastGraceCount})` },
                  { id: 'IN_GRACE', label: `In Grace (${timeline.inGraceCount})` },
                  { id: 'UPCOMING_DUE', label: `Upcoming (${timeline.upcomingDueCount})` },
                  { id: 'MATURITY_SOON', label: `Maturity (${timeline.maturitySoonCount})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    className={`filter-pill ${timelineFilter === tab.id ? 'active' : ''}`}
                    onClick={() => setTimelineFilter(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {filteredTimelineItems.length === 0 ? (
                <EmptyState
                  compact
                  icon={CalendarClock}
                  title={
                    timeline.items.length === 0
                      ? 'All caught up!'
                      : 'No alerts in this stage'
                  }
                  description={
                    timeline.items.length === 0
                      ? 'No urgent payment deadlines, grace-period warnings, or maturity notices right now.'
                      : 'Select another stage filter above to inspect other timeline items.'
                  }
                />
              ) : (
                <div className="timeline-list" style={{ maxHeight: '340px', overflowY: 'auto', paddingRight: '0.15rem' }}>
                  {filteredTimelineItems.map((item) => {
                    const variantClass =
                      item.severity === 'DANGER'
                        ? 'danger'
                        : item.severity === 'WARNING'
                          ? 'warning'
                          : 'info';
                    return (
                      <div key={item.id} className={`timeline-item ${variantClass}`}>
                        <div style={{ flex: 1, minWidth: '185px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: '0.9rem' }}>{item.title}</strong>
                            <StatusBadge value={item.stage} />
                            {typeof item.daysDelta === 'number' && (
                              <span className="badge badge-neutral tabular-nums">
                                {item.daysDelta < 0
                                  ? `${Math.abs(item.daysDelta)}d overdue`
                                  : item.daysDelta === 0
                                    ? 'Due today'
                                    : `In ${item.daysDelta}d`}
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: '0.84rem', marginTop: '0.2rem' }}>
                            <span className="id-code">{item.policyNumber}</span> · {item.policyName}
                          </div>
                          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.1rem' }}>
                            {item.detail}
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                          <div style={{ textAlign: 'right' }}>
                            <div className="tabular-nums" style={{ fontWeight: 700, fontSize: '0.96rem' }}>
                              {formatCurrency(item.amountDue)}
                            </div>
                            {Number(item.penaltyAmount) > 0 && (
                              <div style={{ fontSize: '0.74rem', color: 'var(--danger)', fontWeight: 600 }}>
                                +{formatCurrency(item.penaltyAmount)} fee
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            className={`btn btn-sm ${item.category === 'PAYMENT' ? 'btn-primary' : 'btn-secondary'}`}
                            onClick={() =>
                              navigate(`/payments?policyNumber=${encodeURIComponent(item.policyNumber)}`)
                            }
                          >
                            <span>{item.category === 'PAYMENT' ? 'Pay' : 'View'}</span>
                            <ArrowRight size={14} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* Registered Policies Section */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2>
              <ShieldCheck size={19} color="var(--brand-primary)" />
              <span>My Registered Insurance Policies</span>
            </h2>
            <p className="section-subtitle">
              Inspect contract details, settle installments, or file claims directly from any policy.
            </p>
          </div>
          {policies.length > 0 && (
            <SegmentedControl
              options={[
                { value: 'cards', label: 'Cards', icon: LayoutGrid },
                { value: 'table', label: 'Table', icon: List },
              ]}
              value={policyViewMode}
              onChange={setPolicyViewMode}
              layoutId="dashboard-policy-view"
              ariaLabel="Policies view mode"
            />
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
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.97 }}
                    whileHover={{ y: -2 }}
                    transition={{ duration: 0.16 }}
                    className={`policy-card type-${policy.policyType}`}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                        <span className="stat-icon" style={{ width: '36px', height: '36px' }}>
                          <TypeIcon size={17} />
                        </span>
                        <div>
                          <span className="id-code" style={{ color: 'var(--brand-primary-dark)' }}>
                            {policy.policyNumber}
                          </span>
                          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                            {policy.customerName}
                          </div>
                        </div>
                      </div>
                      <StatusBadge value={policy.status} />
                    </div>

                    <div style={{ fontWeight: 700, fontSize: '1.02rem', color: 'var(--text-primary)' }}>
                      {policy.policyName}
                    </div>

                    <div className="policy-card-meta-grid">
                      <div>
                        <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Sum Insured</span>
                        <strong className="tabular-nums">{formatCurrency(policy.sumInsured)}</strong>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Premium</span>
                        <strong className="tabular-nums">
                          {formatCurrency(policy.premiumAmount)} / {formatFrequency(policy.premiumFrequency)}
                        </strong>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Term</span>
                        <strong>{formatTerm(policy.termMonths)}</strong>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Maturity</span>
                        <strong className="tabular-nums">{policy.maturityDate}</strong>
                      </div>
                    </div>

                    <div className="actions-row" style={{ marginTop: 'auto', paddingTop: '0.2rem' }}>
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
                  <th>Policy Name</th>
                  <th>Type</th>
                  <th>Term &amp; Mode</th>
                  <th>Coverage Dates</th>
                  <th>Premium</th>
                  <th>Sum Insured</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {policies.map((policy) => (
                  <tr key={policy.policyId}>
                    <td>
                      <span className="id-code">{policy.policyNumber}</span>
                    </td>
                    <td><strong>{policy.policyName}</strong></td>
                    <td><StatusBadge value={policy.policyType} /></td>
                    <td>
                      <div>{formatTerm(policy.termMonths)}</div>
                      <small style={{ color: 'var(--text-muted)' }}>{formatFrequency(policy.premiumFrequency)}</small>
                    </td>
                    <td className="tabular-nums">
                      {policy.startDate} → {policy.maturityDate}
                    </td>
                    <td className="tabular-nums"><strong>{formatCurrency(policy.premiumAmount)}</strong></td>
                    <td className="tabular-nums"><strong>{formatCurrency(policy.sumInsured)}</strong></td>
                    <td><StatusBadge value={policy.status} /></td>
                    <td>
                      <div className="actions-row" style={{ marginTop: 0, gap: '0.35rem' }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setInspectedPolicy(policy)}
                        >
                          Details
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() =>
                            navigate(`/payments?policyNumber=${encodeURIComponent(policy.policyNumber)}`)
                          }
                        >
                          Payments
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() =>
                            navigate(`/claims?policyNumber=${encodeURIComponent(policy.policyNumber)}`)
                          }
                        >
                          Claim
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

      {/* Available Insurance Products Catalog */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2>
              <Sparkles size={19} color="var(--brand-primary)" />
              <span>Available Insurance Products</span>
            </h2>
            <p className="section-subtitle">
              {selectedCustomer
                ? `Active catalog plans not yet registered for ${selectedCustomer.fullName}, with live entry-age eligibility indicators.`
                : 'Active catalog plans you have not registered for, with live entry-age eligibility indicators.'}
            </p>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', alignItems: 'center' }}>
            {customers.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <label
                  htmlFor="dashboard-customer-select"
                  style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}
                >
                  Checking for:
                </label>
                <select
                  id="dashboard-customer-select"
                  className="control-compact"
                  value={selectedCustomerId}
                  onChange={(e) => handleSelectedCustomerChange(e.target.value)}
                >
                  {customers.map((c) => (
                    <option key={c.customerId} value={c.customerId}>
                      {c.fullName} {c.self ? '(Self)' : '(Dependent)'}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <SegmentedControl
              options={[
                { value: 'cards', label: 'Cards', icon: LayoutGrid },
                { value: 'table', label: 'Table', icon: List },
              ]}
              value={productViewMode}
              onChange={setProductViewMode}
              layoutId="dashboard-product-view"
              ariaLabel="Products view mode"
            />
          </div>
        </div>

        <div className="sub-panel" style={{ marginBottom: '1.1rem' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center', justifyContent: 'space-between' }}>
            <div className="filter-pill-row">
              <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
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

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem', alignItems: 'center' }}>
              <input
                id="dashboard-product-search"
                name="productSearch"
                type="text"
                className="control-compact"
                aria-label="Filter products by name or code"
                placeholder="Search plan or code..."
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                style={{ width: '175px' }}
              />
              <select
                id="dashboard-product-frequency"
                name="productFrequency"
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
                id="dashboard-max-premium"
                name="maxPremium"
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
            description="All currently available insurance products are already registered for your account."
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
                  customerAge === null ||
                  (customerAge >= product.minEntryAge && customerAge <= product.maxEntryAge);

                return (
                  <motion.article
                    key={product.productId}
                    layout
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.97 }}
                    whileHover={{ y: -2 }}
                    transition={{ duration: 0.16 }}
                    className={`policy-card type-${product.policyType}`}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                        <span className="stat-icon info" style={{ width: '36px', height: '36px' }}>
                          <TypeIcon size={17} />
                        </span>
                        <div>
                          <span className="id-code" style={{ color: 'var(--text-muted)' }}>
                            {product.productCode}
                          </span>
                          <div style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--text-primary)' }}>
                            {product.policyName}
                          </div>
                        </div>
                      </div>
                      <StatusBadge value={product.policyType} />
                    </div>

                    <div className="policy-card-meta-grid">
                      <div>
                        <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Sum Insured</span>
                        <strong className="tabular-nums">{formatCurrency(product.sumInsured)}</strong>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Base Premium</span>
                        <strong className="tabular-nums">
                          {formatCurrency(product.premiumAmount)} / {formatFrequency(product.premiumFrequency)}
                        </strong>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Term</span>
                        <strong>{formatTerm(product.termMonths)}</strong>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Entry Age</span>
                        <strong className="tabular-nums">{product.minEntryAge}–{product.maxEntryAge} yrs</strong>
                      </div>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', marginTop: 'auto' }}>
                      {customerAge !== null && (
                        <span className={`badge ${ageOk ? 'badge-success' : 'badge-warning'}`}>
                          {ageOk ? `Eligible (${customerAge} yrs)` : `Age ${customerAge} out of range`}
                        </span>
                      )}
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        style={{ marginLeft: 'auto' }}
                        onClick={() =>
                          navigate(
                            `/register-policy?productId=${product.productId}${
                              selectedCustomerId ? `&customerId=${selectedCustomerId}` : ''
                            }`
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
                  <th>Type</th>
                  <th>Term</th>
                  <th>Sum Insured</th>
                  <th>Premium</th>
                  <th>Entry Age</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredProducts.map((product) => (
                  <tr key={product.productId}>
                    <td><span className="id-code">{product.productCode}</span></td>
                    <td><strong>{product.policyName}</strong></td>
                    <td><StatusBadge value={product.policyType} /></td>
                    <td>{formatTerm(product.termMonths)}</td>
                    <td className="tabular-nums"><strong>{formatCurrency(product.sumInsured)}</strong></td>
                    <td className="tabular-nums">
                      {formatCurrency(product.premiumAmount)} / {formatFrequency(product.premiumFrequency)}
                    </td>
                    <td className="tabular-nums">{product.minEntryAge}–{product.maxEntryAge} yrs</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() =>
                          navigate(
                            `/register-policy?productId=${product.productId}${
                              selectedCustomerId ? `&customerId=${selectedCustomerId}` : ''
                            }`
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
