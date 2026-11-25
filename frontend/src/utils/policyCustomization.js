import { calculateAgeFromDob, monthsPerInstallment } from './formatters';

export const SUM_INSURED_OPTIONS = {
  TERM: [
    { value: 2500000, label: '₹25 Lakhs (₹25,00,000)' },
    { value: 5000000, label: '₹50 Lakhs (₹50,00,000)' },
    { value: 10000000, label: '₹1 Crore (₹1,00,00,000)' },
    { value: 20000000, label: '₹2 Crore (₹2,00,00,000)' },
  ],
  HEALTH: [
    { value: 500000, label: '₹5 Lakhs (₹5,00,000)' },
    { value: 1000000, label: '₹10 Lakhs (₹10,00,000)' },
    { value: 1500000, label: '₹15 Lakhs (₹15,00,000)' },
    { value: 2500000, label: '₹25 Lakhs (₹25,00,000)' },
    { value: 5000000, label: '₹50 Lakhs (₹50,00,000)' },
  ],
  SAVINGS: [
    { value: 500000, label: '₹5 Lakhs (₹5,00,000)' },
    { value: 1000000, label: '₹10 Lakhs (₹10,00,000)' },
    { value: 1500000, label: '₹15 Lakhs (₹15,00,000)' },
    { value: 2500000, label: '₹25 Lakhs (₹25,00,000)' },
    { value: 5000000, label: '₹50 Lakhs (₹50,00,000)' },
  ],
};

export const TERM_OPTIONS = {
  TERM: [
    { value: 120, label: '10 Years (120 mo) · -8% term adj.' },
    { value: 180, label: '15 Years (180 mo) · -4% term adj.' },
    { value: 240, label: '20 Years (240 mo) · Standard' },
    { value: 300, label: '25 Years (300 mo) · +6% term adj.' },
    { value: 360, label: '30 Years (360 mo) · +12% term adj.' },
  ],
  HEALTH: [
    { value: 12, label: '1 Year (12 mo) · Standard' },
    { value: 24, label: '2 Years (24 mo) · 5% multi-year discount' },
    { value: 36, label: '3 Years (36 mo) · 10% multi-year discount' },
  ],
  SAVINGS: [
    { value: 60, label: '5 Years (60 mo) · +10% short-term' },
    { value: 120, label: '10 Years (120 mo) · Standard' },
    { value: 180, label: '15 Years (180 mo) · 5% long-term discount' },
    { value: 240, label: '20 Years (240 mo) · 10% long-term discount' },
  ],
};

export const FREQUENCY_OPTIONS = [
  { value: 'YEARLY', label: 'Yearly (0% modal loading)' },
  { value: 'HALF_YEARLY', label: 'Half-Yearly (+2% modal loading)' },
  { value: 'QUARTERLY', label: 'Quarterly (+3.5% modal loading)' },
  { value: 'MONTHLY', label: 'Monthly (+5% modal loading)' },
];

export const PLAN_OPTIONS = {
  TERM: [
    { value: 'LUMP_SUM', label: 'Lump Sum Payout (Standard)', factor: 1.0 },
    { value: 'MONTHLY_INCOME', label: 'Monthly Income Replacement (+4%)', factor: 1.04 },
  ],
  HEALTH: [
    { value: 'SHARED_OR_CAPPED', label: 'Twin-Sharing / Capped Room (-8%)', factor: 0.92 },
    { value: 'SINGLE_PRIVATE_AC', label: 'Single Private AC Room (Standard)', factor: 1.0 },
    { value: 'NO_ROOM_CAP', label: 'No Room Rent Capping (+8%)', factor: 1.08 },
  ],
  SAVINGS: [
    { value: 'GUARANTEED_NON_PAR', label: 'Guaranteed Non-Participating (Standard)', factor: 1.0 },
    { value: 'PARTICIPATING_BONUS', label: 'Participating With-Profit Bonus (+6%)', factor: 1.06 },
  ],
};

export const HEALTH_DEDUCTIBLE_OPTIONS = [
  { value: 'NONE', label: '0% Co-Pay / No Deductible (Standard)', factor: 1.0 },
  { value: 'COPAY_10', label: '10% Co-Pay (-8% premium)', factor: 0.92 },
  { value: 'DEDUCTIBLE_25K', label: '₹25,000 Aggregate Deductible (-15% premium)', factor: 0.85 },
];

export const RIDER_CATALOG = {
  TERM: [
    { code: 'ADB', label: 'Accidental Death Benefit', pct: 0.08, desc: 'Extra lump-sum payout for accidental death' },
    { code: 'CI', label: 'Critical Illness Cover', pct: 0.14, desc: 'Lump-sum on first diagnosis of major illnesses' },
    { code: 'WOP', label: 'Waiver of Premium', pct: 0.06, desc: 'Waives future premiums upon disability or CI' },
  ],
  HEALTH: [
    { code: 'CONSUMABLES', label: 'Consumables Cover', pct: 0.07, desc: 'Covers PPE, gloves, syringes & non-medical items' },
    { code: 'RESTORATION', label: '100% Sum Insured Restoration', pct: 0.09, desc: 'Refills exhausted sum insured in the policy year' },
    { code: 'NCB_BOOSTER', label: 'Protected NCB Booster', pct: 0.08, desc: 'Protects & accelerates No-Claim Bonus' },
    { code: 'HOSPITAL_CASH', label: 'Hospital Daily Cash', pct: 0.05, desc: 'Daily cash allowance for incidental expenses' },
  ],
  SAVINGS: [
    { code: 'ADB', label: 'Accidental Death & Disability', pct: 0.06, desc: 'Additional accidental protection benefit' },
    { code: 'CI', label: 'Critical Illness Rider', pct: 0.1, desc: 'Upfront lump sum for specified critical illnesses' },
    { code: 'WOP', label: 'Waiver of Premium', pct: 0.05, desc: 'Keeps savings goal active if disabled/critically ill' },
  ],
};

export function createDefaultCustomization(product) {
  if (!product) {
    return {
      termMonths: 120,
      premiumFrequency: 'YEARLY',
      sumInsured: 1000000,
      planOption: 'LUMP_SUM',
      deductibleOption: 'NONE',
      riders: [],
      customPolicyName: '',
    };
  }
  const defaultPlan = PLAN_OPTIONS[product.policyType]?.[
    product.policyType === 'HEALTH' ? 1 : 0
  ]?.value || 'LUMP_SUM';

  return {
    termMonths: Number(product.termMonths),
    premiumFrequency: product.premiumFrequency,
    sumInsured: Number(product.sumInsured),
    planOption: defaultPlan,
    deductibleOption: 'NONE',
    riders: [],
    customPolicyName: '',
  };
}

export function isCustomizationChangedFromPreset(product, customization) {
  if (!product || !customization) return false;
  const defaults = createDefaultCustomization(product);
  return (
    Number(customization.termMonths) !== defaults.termMonths ||
    customization.premiumFrequency !== defaults.premiumFrequency ||
    Number(customization.sumInsured) !== defaults.sumInsured ||
    customization.planOption !== defaults.planOption ||
    customization.deductibleOption !== defaults.deductibleOption ||
    (customization.riders && customization.riders.length > 0)
  );
}

function getAgeFactor(policyType, age) {
  if (policyType === 'SAVINGS') {
    if (age <= 25) return 0.96;
    if (age <= 35) return 1.0;
    if (age <= 45) return 1.06;
    if (age <= 55) return 1.14;
    return 1.22;
  }
  if (age <= 25) return 0.9;
  if (age <= 35) return 1.0;
  if (age <= 45) return 1.18;
  if (age <= 55) return 1.42;
  return 1.7;
}

function getTermFactor(policyType, termMonths) {
  if (policyType === 'HEALTH') {
    if (termMonths === 24) return 0.95;
    if (termMonths === 36) return 0.9;
    return 1.0;
  }
  if (policyType === 'TERM') {
    if (termMonths <= 120) return 0.92;
    if (termMonths <= 180) return 0.96;
    if (termMonths <= 240) return 1.0;
    if (termMonths <= 300) return 1.06;
    return 1.12;
  }
  if (termMonths <= 60) return 1.1;
  if (termMonths <= 120) return 1.0;
  if (termMonths <= 180) return 0.95;
  return 0.9;
}

function getModalFactor(freq) {
  switch (freq) {
    case 'HALF_YEARLY':
      return 1.02;
    case 'QUARTERLY':
      return 1.035;
    case 'MONTHLY':
      return 1.05;
    default:
      return 1.0;
  }
}

export function calculateCustomQuote(product, customerDob, customization) {
  if (!product || !customization) return null;

  const type = product.policyType;
  const termMonths = Number(customization.termMonths || product.termMonths);
  const frequency = customization.premiumFrequency || product.premiumFrequency;
  const sumInsured = Number(customization.sumInsured || product.sumInsured);
  const interval = monthsPerInstallment(frequency);
  const installmentCount = Math.ceil(termMonths / interval);

  const presetInstallmentsPerYear = 12 / monthsPerInstallment(product.premiumFrequency);
  const presetAnnual = Number(product.premiumAmount) * presetInstallmentsPerYear;
  const coverageRatio = sumInsured / Number(product.sumInsured);
  const baseAnnual = presetAnnual * coverageRatio;

  const rawAge = customerDob ? calculateAgeFromDob(customerDob) : 30;
  const age = rawAge !== null && rawAge >= 0 ? rawAge : 30;
  const ageFactor = getAgeFactor(type, age);
  const termFactor = getTermFactor(type, termMonths);

  const planMatch = PLAN_OPTIONS[type]?.find((o) => o.value === customization.planOption);
  let optionFactor = planMatch ? planMatch.factor : 1.0;
  if (type === 'HEALTH') {
    const dedMatch = HEALTH_DEDUCTIBLE_OPTIONS.find((d) => d.value === customization.deductibleOption);
    optionFactor *= dedMatch ? dedMatch.factor : 1.0;
  }

  const riderCatalog = RIDER_CATALOG[type] || [];
  let riderSurcharge = (customization.riders || []).reduce((sum, code) => {
    const found = riderCatalog.find((r) => r.code === code);
    return sum + (found ? found.pct : 0);
  }, 0);
  if (type === 'TERM' || type === 'SAVINGS') {
    riderSurcharge = Math.min(riderSurcharge, 0.3);
  }

  const modalFactor = getModalFactor(frequency);
  const adjustedAnnual =
    baseAnnual * ageFactor * termFactor * optionFactor * (1 + riderSurcharge) * modalFactor;
  const customInstallmentsPerYear = 12 / interval;
  const installmentPremium = Math.max(
    100,
    Math.round((adjustedAnnual / customInstallmentsPerYear) * 100) / 100
  );
  const totalPremiumPayable = Math.round(installmentPremium * installmentCount * 100) / 100;

  return {
    termMonths,
    frequency,
    sumInsured,
    installmentPremium,
    installmentCount,
    totalPremiumPayable,
    riderPercent: Math.round(riderSurcharge * 100),
  };
}

export function buildInstallmentPreview(startDateStr, termMonths, frequency, installmentPremium, limit = 4) {
  if (!startDateStr || !termMonths || !frequency || !installmentPremium) return [];
  const interval = monthsPerInstallment(frequency);
  const count = Math.ceil(termMonths / interval);
  const [y, m, d] = startDateStr.split('-').map(Number);

  const addMonthsIso = (monthsToAdd) => {
    const date = new Date(Date.UTC(y, m - 1 + monthsToAdd, d));
    return date.toISOString().slice(0, 10);
  };

  const rows = [];
  for (let i = 1; i <= count; i++) {
    if (count > limit && i > limit - 1 && i < count) {
      continue;
    }
    const offset = (i - 1) * interval;
    rows.push({
      installmentNumber: i,
      dueDate: addMonthsIso(offset),
      graceEndDate: addMonthsIso(offset + 1),
      amount: installmentPremium,
      isFinalJump: count > limit && i === count,
    });
  }
  return rows;
}
