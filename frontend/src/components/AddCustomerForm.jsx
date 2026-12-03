import { useState } from 'react';
import { AlertCircle, Calendar, Mail, Phone, User, UserPlus } from 'lucide-react';
import apiClient, { extractErrorMessage } from '../api/client';
import { useToast } from '../context/ToastContext';
import { getTodayLocalIso } from '../utils/formatters';

export default function AddCustomerForm({
  onCreated,
  onCancel,
  submitLabel = 'Save Customer',
  embedded = false,
}) {
  const toast = useToast();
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
      toast.success(`Added policy holder "${res.data.fullName}".`, 'Profile Created');
      onCreated?.(res.data);
    } catch (err) {
      const msg = extractErrorMessage(err, 'Unable to add customer.');
      setError(msg);
      toast.error(msg, 'Could Not Save Customer');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={embedded ? '' : 'sub-panel'}>
      {!embedded && (
        <div className="card-header" style={{ marginBottom: '0.85rem' }}>
          <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <UserPlus size={18} color="var(--brand-primary)" />
            <span>Add New Customer / Family Member</span>
          </h3>
        </div>
      )}

      {error && (
        <div className="alert alert-error" role="alert">
          <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '0.1rem' }} />
          <div className="alert-content">{error}</div>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate>
        <div className="form-grid">
          <div className="form-field">
            <label htmlFor="new-cust-name">Full Name *</label>
            <div className="input-wrap">
              <span className="input-icon-left">
                <User size={16} />
              </span>
              <input
                id="new-cust-name"
                name="newCustomerFullName"
                type="text"
                className="has-left-icon"
                placeholder="e.g., Vivaan Sharma"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="new-cust-dob">Date of Birth *</label>
            <div className="input-wrap">
              <span className="input-icon-left">
                <Calendar size={16} />
              </span>
              <input
                id="new-cust-dob"
                name="newCustomerDateOfBirth"
                type="date"
                className="has-left-icon"
                max={todayIso}
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
              />
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="new-cust-phone">Phone Number *</label>
            <div className="input-wrap">
              <span className="input-icon-left">
                <Phone size={16} />
              </span>
              <input
                id="new-cust-phone"
                name="newCustomerPhone"
                type="text"
                className="has-left-icon"
                placeholder="e.g., 9876501099"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="new-cust-email">Email (Optional)</label>
            <div className="input-wrap">
              <span className="input-icon-left">
                <Mail size={16} />
              </span>
              <input
                id="new-cust-email"
                name="newCustomerEmail"
                type="email"
                className="has-left-icon"
                placeholder="Optional contact email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="actions-row" style={{ justifyContent: 'flex-end' }}>
          {onCancel && (
            <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={saving}>
              Cancel
            </button>
          )}
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving...' : submitLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
