import { useState } from 'react';
import apiClient, { extractErrorMessage } from '../api/client';
import { getTodayLocalIso } from '../utils/formatters';

export default function AddCustomerForm({ onCreated, onCancel, submitLabel = 'Save Customer' }) {
  const [fullName, setFullName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const todayIso = getTodayLocalIso();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!fullName.trim()) {
      setError('Customer full name is required.');
      return;
    }
    if (!dateOfBirth) {
      setError('Date of birth is required.');
      return;
    }
    if (dateOfBirth > todayIso) {
      setError('Date of birth cannot be in the future.');
      return;
    }
    if (!phone.trim()) {
      setError('Phone number is required.');
      return;
    }

    setSaving(true);
    try {
      const res = await apiClient.post('/customers', {
        fullName: fullName.trim(),
        dateOfBirth,
        phone: phone.trim(),
        email: email.trim() || null,
      });
      setFullName('');
      setDateOfBirth('');
      setPhone('');
      setEmail('');
      onCreated?.(res.data);
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to add customer.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      style={{
        padding: '1rem',
        borderRadius: '8px',
        background: 'var(--surface-alt)',
        border: '1px solid var(--border)',
        marginBottom: '1rem',
      }}
    >
      <div className="card-header" style={{ marginBottom: '0.75rem' }}>
        <h3 style={{ margin: 0, fontSize: '1rem' }}>Add New Customer / Family Member</h3>
      </div>

      {error && <div className="alert alert-error" role="alert">{error}</div>}

      <form onSubmit={handleSubmit} noValidate>
        <div className="form-grid">
          <div className="form-field">
            <label htmlFor="new-cust-name">Full Name</label>
            <input
              id="new-cust-name"
              name="newCustomerFullName"
              type="text"
              placeholder="e.g., Vivaan Sharma"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </div>

          <div className="form-field">
            <label htmlFor="new-cust-dob">Date of Birth</label>
            <input
              id="new-cust-dob"
              name="newCustomerDateOfBirth"
              type="date"
              max={todayIso}
              value={dateOfBirth}
              onChange={(e) => setDateOfBirth(e.target.value)}
            />
          </div>

          <div className="form-field">
            <label htmlFor="new-cust-phone">Phone Number</label>
            <input
              id="new-cust-phone"
              name="newCustomerPhone"
              type="text"
              placeholder="e.g., 9876501099"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>

          <div className="form-field">
            <label htmlFor="new-cust-email">Email (Optional)</label>
            <input
              id="new-cust-email"
              name="newCustomerEmail"
              type="email"
              placeholder="Optional contact email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
        </div>

        <div className="actions-row">
          <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
            {saving ? 'Saving...' : submitLabel}
          </button>
          {onCancel && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onCancel} disabled={saving}>
              Cancel
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
