import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from '../context/ThemeContext';
import { ToastProvider, useToast } from '../context/ToastContext';
import ThemeToggle from '../components/ui/ThemeToggle';
import ToastContainer from '../components/ui/ToastContainer';
import Modal from '../components/ui/Modal';
import SegmentedControl from '../components/ui/SegmentedControl';
import Tooltip from '../components/ui/Tooltip';
import PortfolioMixChart from '../components/widgets/PortfolioMixChart';
import AgeEligibilityGauge from '../components/widgets/AgeEligibilityGauge';
import PolicyCalculatorReceipt from '../components/widgets/PolicyCalculatorReceipt';
import LoginPage from '../pages/LoginPage';
import DashboardPage from '../pages/DashboardPage';
import PolicyRegistrationPage from '../pages/PolicyRegistrationPage';
import RecommendationsPage from '../pages/RecommendationsPage';
import apiClient from '../api/client';

const mockLogin = vi.fn();

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    isAuthenticated: false,
    user: {
      customerId: 1,
      customerName: 'Rahul Sharma',
      dateOfBirth: '1990-05-15',
      phoneNumber: '9876543210',
      email: 'rahul@gmail.com',
      role: 'CUSTOMER',
    },
    login: mockLogin,
    logout: vi.fn(),
  }),
}));

vi.mock('../api/client', async () => {
  const actual = await vi.importActual('../api/client');
  return {
    ...actual,
    default: {
      get: vi.fn(),
      post: vi.fn(),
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
        customerName="Rahul Sharma"
        startDate="2026-11-26"
        age={36}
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
          policyName: 'Secure Life Plan',
          policyType: 'LIFE',
        }}
        customer={{ customerName: 'Rahul Sharma' }}
        startDate="2026-11-26"
        maturityDate="2036-11-26"
        effectiveTermYears={10}
        effectiveFrequency="YEARLY"
        effectivePremiumAmount={14500}
        effectiveSumInsured={10000000}
        totalPremiumPayable={145000}
        submitting={false}
        disabled={false}
        onOpenSchedulePreview={onPreview}
      />
    );

    expect(screen.getByText('10 payments')).toBeInTheDocument();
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

  it('hides signup/demo accounts and validates email + password on LoginPage', async () => {
    mockLogin.mockResolvedValueOnce({
      customerId: 1,
      customerName: 'Rahul Sharma',
      email: 'rahul@gmail.com',
    });

    render(
      <ThemeProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={['/login']}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/dashboard" element={<div>Dashboard View</div>} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </ThemeProvider>
    );

    const passwordInput = screen.getByLabelText('Password');
    expect(passwordInput).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(passwordInput).toHaveAttribute('type', 'text');

    expect(screen.queryByRole('button', { name: /Create New Account/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Demo Sandbox Accounts/i })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Email Address'), { target: { value: 'invalid-email' } });
    fireEvent.change(passwordInput, { target: { value: 'Secret123' } });
    fireEvent.click(screen.getByRole('button', { name: /Sign In/i }));

    expect(screen.getByRole('alert')).toHaveTextContent('Please enter a valid email address.');
    expect(mockLogin).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Email Address'), { target: { value: 'rahul@gmail.com' } });
    fireEvent.click(screen.getByRole('button', { name: /Sign In/i }));

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalledWith('rahul@gmail.com', 'Secret123');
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

  it('loads PolicyRegistrationPage with available products and age eligibility', async () => {
    apiClient.get.mockImplementation((url) => {
      if (url === '/products/available') {
        return Promise.resolve({
          data: [
            {
              productId: 10,
              productCode: 'LIFE001',
              policyName: 'Secure Life Plan',
              policyType: 'LIFE',
              policyTermYears: 10,
              premiumFrequency: 'MONTHLY',
              premiumAmount: 850,
              sumInsured: 1000000,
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

    expect(screen.getByText('Confirm Policy Registration')).toBeInTheDocument();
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
            { policyId: 1, policyType: 'LIFE', sumInsured: 5000000, policyStatus: 'ACTIVE' },
            { policyId: 2, policyType: 'HEALTH', sumInsured: 5000000, policyStatus: 'ACTIVE' },
            { policyId: 3, policyType: 'MOTOR', sumInsured: 1000000, policyStatus: 'LAPSED' },
          ]}
        />
      </div>
    );

    expect(screen.getByText('2 Plans')).toBeInTheDocument();
    expect(screen.getByText('Life Protection')).toBeInTheDocument();
    expect(screen.getByText('Health Cover')).toBeInTheDocument();
    expect(screen.queryByText('Motor Shield')).not.toBeInTheDocument();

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
              policyNumber: 'HDK-2026-1001',
              customerName: 'Rahul Sharma',
              policyName: 'Health Plus Plan',
              policyType: 'HEALTH',
              policyTermYears: 5,
              policyStartDate: '2026-01-01',
              policyMaturityDate: '2031-01-01',
              premiumFrequency: 'MONTHLY',
              premiumAmount: 1200,
              sumInsured: 500000,
              totalPremiumPayable: 72000,
              policyStatus: 'ACTIVE',
              fullyPaid: false,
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
            totalUrgentOutstanding: 1200,
            items: [
              {
                id: 'inst-1',
                category: 'PAYMENT',
                stage: 'UPCOMING_DUE',
                severity: 'INFO',
                policyNumber: 'HDK-2026-1001',
                policyName: 'Health Plus Plan',
                amountDue: 1200,
                penaltyAmount: 0,
                daysDelta: 5,
                title: 'Installment #3 Due',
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

    expect(screen.getByText('Installment #3 Due')).toBeInTheDocument();
    expect(screen.getByText('Health Plus Plan')).toBeInTheDocument();
  });

  it('RecommendationsPage uses edited DOB, rejects future dates, and displays ineligible-age error', async () => {
    apiClient.get.mockResolvedValue({ data: [] });
    apiClient.post
      .mockResolvedValueOnce({
        data: {
          recommendationId: 501,
          customerId: 1,
          customerName: 'Rahul Sharma',
          customerAge: 70,
          customerGoal: 'Comprehensive protection',
          aiModel: 'global.anthropic.claude-haiku-4-5-20251001-v1:0',
          recommendations: [
            {
              recommendationId: 501,
              productId: 3,
              productCode: 'MOTOR001',
              policyName: 'Motor Shield Plan',
              policyType: 'MOTOR',
              policyTermYears: 1,
              premiumFrequency: 'MONTHLY',
              premiumAmount: 1500,
              sumInsured: 500000,
              suitabilityDescription: 'HIGH',
              recommendationReason: 'Eligible up to age 80.',
              selectedForRegistration: false,
            },
          ],
        },
      })
      .mockRejectedValueOnce({
        response: {
          status: 400,
          data: {
            message: 'No eligible insurance policies are available for age 10 years.',
          },
        },
      });

    render(
      <ThemeProvider>
        <ToastProvider>
          <ToastContainer />
          <MemoryRouter>
            <RecommendationsPage />
          </MemoryRouter>
        </ToastProvider>
      </ThemeProvider>
    );

    const dobInput = await screen.findByLabelText('Date of Birth');
    const submitBtn = screen.getByRole('button', { name: /Generate AI Recommendations/i });

    // Future date is blocked in UI and cannot submit
    const futureDate = '2099-01-01';
    fireEvent.change(dobInput, { target: { value: futureDate } });
    expect(screen.getByText('Invalid DOB')).toBeInTheDocument();
    expect(screen.getByText('Date of birth cannot be in the future.')).toBeInTheDocument();
    expect(submitBtn).toBeDisabled();
    fireEvent.submit(dobInput.closest('form'));
    expect(apiClient.post).not.toHaveBeenCalled();

    // Valid edited DOB (age 70) submits that DOB and renders age-specific recommendation
    const now = new Date();
    const dob70 = `${now.getFullYear() - 70}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    fireEvent.change(dobInput, { target: { value: dob70 } });
    expect(submitBtn).not.toBeDisabled();
    expect(screen.getByText(/Previewing age/i)).toHaveTextContent('Previewing age 70 yrs.');

    fireEvent.click(submitBtn);
    await waitFor(() => {
      expect(apiClient.post).toHaveBeenCalledWith(
        '/recommendations',
        expect.objectContaining({ dateOfBirth: dob70 })
      );
    });
    expect(await screen.findByText('Motor Shield Plan')).toBeInTheDocument();
    expect(screen.getByText(/Age 70 yrs/)).toBeInTheDocument();

    // Ineligible age (e.g., age 10) displays backend error message
    const dob10 = `${now.getFullYear() - 10}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    fireEvent.change(dobInput, { target: { value: dob10 } });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      const alerts = screen.getAllByRole('alert');
      expect(
        alerts.some((el) =>
          el.textContent.includes('No eligible insurance policies are available for age 10 years.')
        )
      ).toBe(true);
    });
  });

  it('RecommendationsPage switches between history items without resetting back to the first item', async () => {
    const historyItems = [
      {
        recommendationId: 2,
        customerId: 1,
        customerName: 'Rahul Sharma',
        customerAge: 36,
        customerGoal: 'Family health protection',
        aiModel: 'global.anthropic.claude-haiku-4-5-20251001-v1:0',
        recommendations: [
          {
            recommendationId: 2,
            productId: 4,
            productCode: 'HEALTH002',
            policyName: 'Family Health Plan',
            policyType: 'HEALTH',
            policyTermYears: 5,
            premiumFrequency: 'MONTHLY',
            premiumAmount: 2000,
            sumInsured: 1000000,
            suitabilityDescription: 'HIGH',
            recommendationReason: 'Strong health match.',
            selectedForRegistration: false,
          },
        ],
      },
      {
        recommendationId: 1,
        customerId: 1,
        customerName: 'Rahul Sharma',
        customerAge: 36,
        customerGoal: 'Long term life security',
        aiModel: 'global.anthropic.claude-haiku-4-5-20251001-v1:0',
        recommendations: [
          {
            recommendationId: 1,
            productId: 1,
            productCode: 'LIFE001',
            policyName: 'Secure Life Plan',
            policyType: 'LIFE',
            policyTermYears: 10,
            premiumFrequency: 'MONTHLY',
            premiumAmount: 850,
            sumInsured: 1000000,
            suitabilityDescription: 'HIGH',
            recommendationReason: 'Strong life match.',
            selectedForRegistration: false,
          },
        ],
      },
    ];

    apiClient.get.mockResolvedValue({ data: historyItems });

    render(
      <ThemeProvider>
        <ToastProvider>
          <ToastContainer />
          <MemoryRouter>
            <RecommendationsPage />
          </MemoryRouter>
        </ToastProvider>
      </ThemeProvider>
    );

    expect(await screen.findByText('Family Health Plan')).toBeInTheDocument();
    expect(apiClient.get).toHaveBeenCalledTimes(1);

    // Click the second history item row
    fireEvent.click(screen.getAllByText('Long term life security')[0]);

    expect(await screen.findByText('Secure Life Plan')).toBeInTheDocument();
    expect(screen.queryByText('Family Health Plan')).not.toBeInTheDocument();
    expect(apiClient.get).toHaveBeenCalledTimes(1);
  });
});
