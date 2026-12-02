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

export function formatTerm(years) {
  if (!years) return '-';
  const num = Number(years);
  return `${num} ${num === 1 ? 'Year' : 'Years'}`;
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

export function installmentsPerYear(freq) {
  switch (freq) {
    case 'MONTHLY':
      return 12;
    case 'QUARTERLY':
      return 4;
    case 'HALF_YEARLY':
      return 2;
    case 'YEARLY':
      return 1;
    default:
      return 12;
  }
}

export function calculateMaturityDate(startDateStr, policyTermYears) {
  if (!startDateStr || !policyTermYears) return '';
  const [year, month, day] = startDateStr.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCFullYear(date.getUTCFullYear() + Number(policyTermYears));
  return date.toISOString().slice(0, 10);
}

export function calculateTotalPremium(premiumAmount, frequency, policyTermYears) {
  if (!premiumAmount || !frequency || !policyTermYears) return 0;
  const installments = Number(policyTermYears) * installmentsPerYear(frequency);
  return Number(premiumAmount) * installments;
}

export function getTodayLocalIso() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isFutureIsoDate(dateStr, referenceDateStr = getTodayLocalIso()) {
  if (!dateStr || !referenceDateStr) return false;
  const parts = dateStr.split('-').map(Number);
  const refParts = referenceDateStr.split('-').map(Number);
  if (
    parts.length !== 3 ||
    refParts.length !== 3 ||
    parts.some(Number.isNaN) ||
    refParts.some(Number.isNaN)
  ) {
    return false;
  }
  const [y, m, d] = parts;
  const [ry, rm, rd] = refParts;
  if (y !== ry) return y > ry;
  if (m !== rm) return m > rm;
  return d > rd;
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

export function buildInstallmentPreview(startDateStr, policyTermYears, frequency, installmentPremium, maxPreview = 8) {
  if (!startDateStr || !policyTermYears || !frequency || !installmentPremium) return [];
  const step = monthsPerInstallment(frequency);
  const totalCount = Number(policyTermYears) * installmentsPerYear(frequency);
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
