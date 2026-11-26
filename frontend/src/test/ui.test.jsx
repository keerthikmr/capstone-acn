import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '../context/ThemeContext';
import { ToastProvider, useToast } from '../context/ToastContext';
import ThemeToggle from '../components/ui/ThemeToggle';
import ToastContainer from '../components/ui/ToastContainer';
import Modal from '../components/ui/Modal';
import AgeEligibilityGauge from '../components/widgets/AgeEligibilityGauge';
import PolicyCalculatorReceipt from '../components/widgets/PolicyCalculatorReceipt';
import LoginPage from '../pages/LoginPage';
import PolicyRegistrationPage from '../pages/PolicyRegistrationPage';
import apiClient from '../api/client';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    isAuthenticated: false,
    user: { customerId: 1, fullName: 'Aarav Sharma', role: 'CUSTOMER' },
    login: vi.fn(),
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

  it('renders PolicyCalculatorReceipt with live totals and IRDAI rider cap', () => {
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
        isCustomized={true}
        customQuote={{ riderPercent: 14 }}
        effectiveTermMonths={240}
        effectiveFrequency="YEARLY"
        effectivePremiumAmount={14500}
        effectiveSumInsured={10000000}
        totalPremiumPayable={290000}
        selectedRidersCount={1}
        submitting={false}
        disabled={false}
        onOpenSchedulePreview={onPreview}
      />
    );

    expect(screen.getByText('IRDAI Rider Cap Utilization')).toBeInTheDocument();
    expect(screen.getByText('14% / 30% max')).toBeInTheDocument();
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

  it('loads PolicyRegistrationPage and recalculates live custom quote', async () => {
    apiClient.get.mockImplementation((url) => {
      if (url === '/customers') {
        return Promise.resolve({
          data: [
            {
              customerId: 1,
              fullName: 'Aarav Sharma',
              dateOfBirth: '1994-05-12',
              phone: '9876543210',
              email: 'aarav.sharma@example.com',
              self: true,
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

    fireEvent.click(screen.getByRole('button', { name: 'Customize Plan' }));
    expect(screen.getByText('IRDAI Rider Cap Utilization')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /₹1,00,00,000/i }));
    expect(screen.getByText(/Confirm Custom Policy Registration/i)).toBeInTheDocument();
  });
});
