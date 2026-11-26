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

export function getTodayLocalIso() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function calculateAgeFromDob(dobStr) {
  return calculateAgeOnDate(dobStr, getTodayLocalIso());
}

export function calculateAgeOnDate(dobStr, referenceDateStr) {
  if (!dobStr || !referenceDateStr) return null;
  const dobParts = dobStr.split('-').map(Number);
  const refParts = referenceDateStr.split('-').map(Number);
  if (
    dobParts.length !== 3 ||
    refParts.length !== 3 ||
    dobParts.some(Number.isNaN) ||
    refParts.some(Number.isNaN)
  ) {
    return null;
  }
  const [birthYear, birthMonth, birthDay] = dobParts;
  const [refYear, refMonth, refDay] = refParts;
  let age = refYear - birthYear;
  const monthDiff = refMonth - birthMonth;
  if (monthDiff < 0 || (monthDiff === 0 && refDay < birthDay)) {
    age--;
  }
  return age;
}

export function buildInstallmentPreview(startDateStr, termMonths, frequency, installmentPremium, maxPreview = 8) {
  if (!startDateStr || !termMonths || !frequency || !installmentPremium) return [];
  const step = monthsPerInstallment(frequency);
  const totalCount = Math.ceil(Number(termMonths) / step);
  const rows = [];
  const [year, month, day] = startDateStr.split('-').map(Number);

  for (let i = 1; i <= totalCount; i++) {
    if (i > maxPreview && i < totalCount) continue;
    const due = new Date(Date.UTC(year, month - 1 + (i - 1) * step, day));
    const grace = new Date(Date.UTC(due.getUTCFullYear(), due.getUTCMonth() + 1, due.getUTCDate()));
    rows.push({
      installmentNumber: i,
      dueDate: due.toISOString().slice(0, 10),
      graceEndDate: grace.toISOString().slice(0, 10),
      amount: Number(installmentPremium),
      isFinalJump: i === totalCount && totalCount > maxPreview,
    });
  }
  return rows;
}

