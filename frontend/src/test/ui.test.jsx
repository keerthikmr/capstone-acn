import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from '../context/ThemeContext';
import { ToastProvider, useToast } from '../context/ToastContext';
import ThemeToggle from '../components/ui/ThemeToggle';
import ToastContainer from '../components/ui/ToastContainer';
import Modal from '../components/ui/Modal';
import AnimatedCounter from '../components/ui/AnimatedCounter';
import SegmentedControl from '../components/ui/SegmentedControl';
import Tooltip from '../components/ui/Tooltip';
import PortfolioMixChart from '../components/widgets/PortfolioMixChart';
import AgeEligibilityGauge from '../components/widgets/AgeEligibilityGauge';
import PolicyCalculatorReceipt from '../components/widgets/PolicyCalculatorReceipt';
import LoginPage from '../pages/LoginPage';
import SignupPage from '../pages/SignupPage';
import DashboardPage from '../pages/DashboardPage';
import PolicyHoldersPage from '../pages/PolicyHoldersPage';
import PolicyRegistrationPage from '../pages/PolicyRegistrationPage';
import apiClient from '../api/client';

const mockLogin = vi.fn();
const mockSignup = vi.fn();

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    isAuthenticated: false,
    user: {
      customerId: 1,
      fullName: 'Aarav Sharma',
      dateOfBirth: '1994-05-12',
      phone: '9876501001',
      email: 'aarav.sharma@example.com',
      role: 'CUSTOMER',
    },
    login: mockLogin,
    signup: mockSignup,
    logout: vi.fn(),
    updateSelfSession: vi.fn(),
  }),
}));

vi.mock('../api/client', async () => {
  const actual = await vi.importActual('../api/client');
  return {
    ...actual,
    default: {
      get: vi.fn(),
      post: vi.fn(),
      put: vi.fn(),
      delete: vi.fn(),
    },
  };
});

describe('HealthDekho UI Overhaul Component & Flow Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders AgeEligibilityGauge for eligible and ineligible ages with alternative plan switching', () => {
    const onSwitch = vi.fn();
    const { rerender } = render(
      <AgeEligibilityGauge
        customerName="Aarav Sharma"
        startDate="2026-11-26"
        age={31}
        minEntryAge={18}
        maxEntryAge={65}
        valid={true}
      />
    );
    expect(screen.getByText('Entry Age Eligible')).toBeInTheDocument();
    expect(screen.getByText(/Eligible Band: 18–65 yrs/)).toBeInTheDocument();

    rerender(
      <AgeEligibilityGauge
        customerName="Senior Member"
        startDate="2026-11-26"
        age={70}
        minEntryAge={18}
        maxEntryAge={65}
        valid={false}
        message="Age 70 exceeds maximum entry age 65."
        eligibleAlternatives={[
          { productId: 9, policyName: 'Senior Shield', minEntryAge: 60, maxEntryAge: 80 },
        ]}
        onSelectAlternative={onSwitch}
      />
    );

    expect(screen.getByText('Outside Eligible Entry Age')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Switch to Senior Shield/i }));
    expect(onSwitch).toHaveBeenCalledWith('9');
  });

  it('renders PolicyCalculatorReceipt with live totals and schedule preview trigger', () => {
    const onPreview = vi.fn();
    render(
      <PolicyCalculatorReceipt
        product={{
          productId: 1,
          policyName: 'HealthDekho Secure Term',
          policyType: 'TERM',
        }}
        customer={{ fullName: 'Aarav Sharma' }}
        startDate="2026-11-26"
        maturityDate="2046-11-25"
        effectiveTermMonths={240}
        effectiveFrequency="YEARLY"
        effectivePremiumAmount={14500}
        effectiveSumInsured={10000000}
        totalPremiumPayable={290000}
        submitting={false}
        disabled={false}
        onOpenSchedulePreview={onPreview}
      />
    );

    expect(screen.getByText('20 payments')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Preview Installment Schedule/i }));
    expect(onPreview).toHaveBeenCalledTimes(1);
  });

  it('triggers dynamic toast notifications and allows dismissal', () => {
    function Trigger() {
      const toast = useToast();
      return (
        <button type="button" onClick={() => toast.success('Policy saved cleanly.', 'Saved')}>
          Show Toast
        </button>
      );
    }

    render(
      <ToastProvider>
        <ToastContainer />
        <Trigger />
      </ToastProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Show Toast' }));
    expect(screen.getByText('Saved')).toBeInTheDocument();
    expect(screen.getByText('Policy saved cleanly.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }));
    return waitFor(() => {
      expect(screen.queryByText('Policy saved cleanly.')).not.toBeInTheDocument();
    });
  });

  it('closes Modal on Escape key', () => {
    const onClose = vi.fn();
    render(
      <Modal open={true} onClose={onClose} title="Test Popup">
        <p>Modal content</p>
      </Modal>
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('supports password visibility toggle and collapsible demo accounts on LoginPage', () => {
    render(
      <ThemeProvider>
        <ToastProvider>
          <MemoryRouter>
            <LoginPage />
          </MemoryRouter>
        </ToastProvider>
      </ThemeProvider>
    );

    const passwordInput = screen.getByLabelText('Password');
    expect(passwordInput).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(passwordInput).toHaveAttribute('type', 'text');

    expect(screen.queryByText('Aarav Sharma')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Demo Sandbox Accounts/i }));
    expect(screen.getByText('Aarav Sharma')).toBeInTheDocument();
  });

  it('navigates from LoginPage to SignupPage via the Create New Account button and submits signup', async () => {
    mockSignup.mockResolvedValueOnce({
      customerId: 1010,
      fullName: 'Priya Nair',
      email: 'priya.nair@example.com',
    });

    render(
      <ThemeProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={['/login']}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/signup" element={<SignupPage />} />
              <Route path="/dashboard" element={<div>Dashboard View</div>} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </ThemeProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: /Create New Account/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Create your account/i })).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText('Full Name'), { target: { value: 'Priya Nair' } });
    fireEvent.change(screen.getByLabelText('Email Address'), { target: { value: 'priya.nair@example.com' } });
    fireEvent.change(screen.getByLabelText('Phone Number'), { target: { value: '9876543210' } });
    fireEvent.change(screen.getByLabelText('Date of Birth'), { target: { value: '1995-03-18' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'StrongPass@123' } });
    fireEvent.change(screen.getByLabelText('Confirm Password'), { target: { value: 'Mismatch@123' } });

    fireEvent.click(screen.getByRole('button', { name: /Create Account/i }));
    expect(screen.getByRole('alert')).toHaveTextContent('Passwords do not match.');
    expect(mockSignup).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Confirm Password'), { target: { value: 'StrongPass@123' } });
    fireEvent.click(screen.getByRole('button', { name: /Create Account/i }));

    await waitFor(() => {
      expect(mockSignup).toHaveBeenCalledWith({
        fullName: 'Priya Nair',
        email: 'priya.nair@example.com',
        phone: '9876543210',
        dateOfBirth: '1995-03-18',
        password: 'StrongPass@123',
      });
    });

    await waitFor(() => {
      expect(screen.getByText('Dashboard View')).toBeInTheDocument();
    });
  });

  it('switches background and foreground themes via ThemeToggle and persists to localStorage', () => {
    localStorage.removeItem('hd_theme');
    render(
      <ThemeProvider>
        <ThemeToggle />
      </ThemeProvider>
    );

    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    fireEvent.click(screen.getByRole('button', { name: /Dark/i }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem('hd_theme')).toBe('dark');

    fireEvent.click(screen.getByRole('button', { name: /Light/i }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(localStorage.getItem('hd_theme')).toBe('light');
  });

  it('loads PolicyRegistrationPage with managed customers, available products, and age eligibility', async () => {
    apiClient.get.mockImplementation((url) => {
      if (url === '/customers') {
        return Promise.resolve({
          data: [
            {
              customerId: 1,
              fullName: 'Aarav Sharma',
              dateOfBirth: '1994-05-12',
              phone: '9876501001',
              email: 'aarav.sharma@example.com',
              self: true,
              status: 'ACTIVE',
            },
          ],
        });
      }
      if (url === '/products/available') {
        return Promise.resolve({
          data: [
            {
              productId: 10,
              productCode: 'HD-TERM-10',
              policyName: 'Secure Life Term',
              policyType: 'TERM',
              termMonths: 240,
              premiumFrequency: 'YEARLY',
              premiumAmount: 12000,
              sumInsured: 5000000,
              minEntryAge: 18,
              maxEntryAge: 60,
            },
          ],
        });
      }
      return Promise.resolve({ data: {} });
    });

    render(
      <ToastProvider>
        <MemoryRouter>
          <PolicyRegistrationPage />
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Entry Age Eligible')).toBeInTheDocument();
    });

    expect(screen.getByLabelText('Registering Policy For')).toBeInTheDocument();
    expect(screen.getByText('Confirm Policy Registration')).toBeInTheDocument();
  });

  it('loads PolicyHoldersPage and creates a managed dependent profile', async () => {
    apiClient.get.mockImplementation((url) => {
      if (url === '/customers') {
        return Promise.resolve({
          data: [
            {
              customerId: 1,
              fullName: 'Aarav Sharma',
              dateOfBirth: '1990-04-15',
              phone: '9876501001',
              email: 'aarav.sharma@example.com',
              self: true,
              status: 'ACTIVE',
            },
          ],
        });
      }
      if (url === '/dashboard/policies') {
        return Promise.resolve({ data: [] });
      }
      return Promise.resolve({ data: {} });
    });

    apiClient.post.mockResolvedValueOnce({
      data: {
        customerId: 2,
        fullName: 'Vivaan Sharma',
        dateOfBirth: '2006-05-10',
        phone: '9876501099',
        email: null,
        self: false,
        status: 'ACTIVE',
      },
    });

    render(
      <ToastProvider>
        <MemoryRouter>
          <PolicyHoldersPage />
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Aarav Sharma')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Add Policy Holder/i }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Full Name *'), { target: { value: 'Vivaan Sharma' } });
    fireEvent.change(within(dialog).getByLabelText('Date of Birth *'), { target: { value: '2006-05-10' } });
    fireEvent.change(within(dialog).getByLabelText('Phone Number *'), { target: { value: '9876501099' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add Policy Holder' }));

    await waitFor(() => {
      expect(apiClient.post).toHaveBeenCalledWith('/customers', {
        fullName: 'Vivaan Sharma',
        dateOfBirth: '2006-05-10',
        phone: '9876501099',
        email: null,
      });
    });

    await waitFor(() => {
      expect(screen.getByText('Vivaan Sharma')).toBeInTheDocument();
    });
  });

  it('renders PortfolioMixChart breakdown and SegmentedControl interactions', () => {
    const onTabChange = vi.fn();
    render(
      <div>
        <SegmentedControl
          ariaLabel="View toggle"
          value="cards"
          onChange={onTabChange}
          options={[
            { value: 'cards', label: 'Cards' },
            { value: 'table', label: 'Table' },
          ]}
        />
        <Tooltip content="10% fee after grace period" label="Grace rule" />
        <PortfolioMixChart
          policies={[
            { policyId: 1, policyType: 'TERM', sumInsured: 5000000, status: 'ACTIVE' },
            { policyId: 2, policyType: 'HEALTH', sumInsured: 5000000, status: 'ACTIVE' },
            { policyId: 3, policyType: 'SAVINGS', sumInsured: 1000000, status: 'CANCELLED' },
          ]}
        />
      </div>
    );

    expect(screen.getByText('2 Plans')).toBeInTheDocument();
    expect(screen.getByText('Term Life')).toBeInTheDocument();
    expect(screen.getByText('Health Cover')).toBeInTheDocument();
    expect(screen.queryByText('Savings & Wealth')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Table' }));
    expect(onTabChange).toHaveBeenCalledWith('table');

    fireEvent.click(screen.getByRole('button', { name: 'Grace rule' }));
    expect(screen.getByRole('tooltip')).toHaveTextContent('10% fee after grace period');
  });

  it('loads DashboardPage KPIs, coverage chart, timeline, and policies from API', async () => {
    apiClient.get.mockImplementation((url) => {
      if (url === '/dashboard/policies') {
        return Promise.resolve({
          data: [
            {
              policyId: 1,
              policyNumber: 'HDP-2026-0001',
              customerName: 'Aarav Sharma',
              policyName: 'Secure Life Term',
              policyType: 'TERM',
              termMonths: 240,
              startDate: '2026-01-01',
              maturityDate: '2045-12-31',
              premiumFrequency: 'YEARLY',
              premiumAmount: 12000,
              sumInsured: 5000000,
              totalPremiumPayable: 240000,
              status: 'ACTIVE',
            },
          ],
        });
      }
      if (url === '/dashboard/timeline') {
        return Promise.resolve({
          data: {
            asOfDate: '2026-11-26',
            pastGraceCount: 0,
            inGraceCount: 0,
            upcomingDueCount: 1,
            maturitySoonCount: 0,
            totalUrgentOutstanding: 12000,
            items: [
              {
                id: 'inst-1',
                category: 'PAYMENT',
                stage: 'UPCOMING_DUE',
                severity: 'INFO',
                policyNumber: 'HDP-2026-0001',
                policyName: 'Secure Life Term',
                amountDue: 12000,
                penaltyAmount: 0,
                daysDelta: 5,
                title: 'Installment #2 Due',
                detail: 'Due on 2026-12-01',
              },
            ],
          },
        });
      }
      if (url === '/products/available') {
        return Promise.resolve({ data: [] });
      }
      if (url === '/claims') {
        return Promise.resolve({ data: { content: [], totalElements: 0 } });
      }
      return Promise.resolve({ data: {} });
    });

    render(
      <ThemeProvider>
        <ToastProvider>
          <MemoryRouter>
            <DashboardPage />
          </MemoryRouter>
        </ToastProvider>
      </ThemeProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Coverage Composition')).toBeInTheDocument();
    });

    expect(screen.getByText('Installment #2 Due')).toBeInTheDocument();
    expect(screen.getByText('Secure Life Term')).toBeInTheDocument();
  });
});
