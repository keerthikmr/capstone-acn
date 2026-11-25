export function formatCurrency(value) {
  if (value === null || value === undefined || value === '') return '₹0.00';
  const num = Number(value);
  if (Number.isNaN(num)) return String(value);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatTerm(months) {
  if (!months) return '-';
  if (months % 12 === 0) {
    const years = months / 12;
    return `${years} ${years === 1 ? 'Year' : 'Years'} (${months} mo)`;
  }
  return `${months} Months`;
}

export function formatFrequency(freq) {
  switch (freq) {
    case 'HALF_YEARLY':
      return 'Half-Yearly';
    case 'QUARTERLY':
      return 'Quarterly';
    case 'MONTHLY':
      return 'Monthly';
    case 'YEARLY':
      return 'Yearly';
    default:
      return freq || '-';
  }
}

export function monthsPerInstallment(freq) {
  switch (freq) {
    case 'MONTHLY':
      return 1;
    case 'QUARTERLY':
      return 3;
    case 'HALF_YEARLY':
      return 6;
    case 'YEARLY':
      return 12;
    default:
      return 1;
  }
}

export function calculateMaturityDate(startDateStr, termMonths) {
  if (!startDateStr || !termMonths) return '';
  const [year, month, day] = startDateStr.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCMonth(date.getUTCMonth() + Number(termMonths));
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

export function calculateTotalPremium(premiumAmount, frequency, termMonths) {
  if (!premiumAmount || !frequency || !termMonths) return 0;
  const interval = monthsPerInstallment(frequency);
  const installments = Math.ceil(Number(termMonths) / interval);
  return Number(premiumAmount) * installments;
}

export function calculateAgeFromDob(dobStr) {
  if (!dobStr) return null;
  const dob = new Date(dobStr);
  if (Number.isNaN(dob.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const monthDiff = today.getMonth() - dob.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < dob.getDate())) {
    age--;
  }
  return age;
}
