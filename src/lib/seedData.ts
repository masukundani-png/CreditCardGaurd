import {
  CardNetwork,
  CardTransaction,
  ComplianceRule,
  CorporateCard,
  Department,
} from '../types';
import { addDays, getDayOfWeek } from './complianceEngine';

export type SeedCard = Omit<CorporateCard, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;
export type SeedRule = Omit<ComplianceRule, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;
export type SeedTx = Omit<
  CardTransaction,
  'id' | 'ownerId' | 'cardId' | 'cardholderName' | 'department' | 'dayOfWeek' | 'receiptDueDate' | 'complianceStatus' | 'violationCount' | 'createdAt' | 'updatedAt'
> & {
  employeeId: string;
};

// Exactly 27 corporate credit cards across 6 departments
export const SEED_CARDS_27: SeedCard[] = [
  // Engineering (6 cards)
  { cardholderName: 'Daniel Okafor', employeeId: 'EMP-1001', department: 'Engineering', last4: '4821', network: 'Visa', monthlyLimit: 6000, monthlySalary: 11800, status: 'active', active: true },
  { cardholderName: 'Priya Nair', employeeId: 'EMP-1002', department: 'Engineering', last4: '7394', network: 'Visa', monthlyLimit: 5500, monthlySalary: 10900, status: 'active', active: true },
  { cardholderName: 'Lucas Meyer', employeeId: 'EMP-1003', department: 'Engineering', last4: '2156', network: 'Mastercard', monthlyLimit: 4500, monthlySalary: 9400, status: 'active', active: true },
  { cardholderName: 'Hannah Chen', employeeId: 'EMP-1004', department: 'Engineering', last4: '8840', network: 'Visa', monthlyLimit: 4500, monthlySalary: 9800, status: 'active', active: true },
  { cardholderName: 'Tomas Novak', employeeId: 'EMP-1005', department: 'Engineering', last4: '3319', network: 'Mastercard', monthlyLimit: 4000, monthlySalary: 8600, status: 'active', active: true },
  { cardholderName: 'Amina Hassan', employeeId: 'EMP-1006', department: 'Engineering', last4: '6072', network: 'Visa', monthlyLimit: 5000, monthlySalary: 10200, status: 'active', active: true },

  // Sales (6 cards)
  { cardholderName: 'Marcus Reid', employeeId: 'EMP-2001', department: 'Sales', last4: '9125', network: 'Amex', monthlyLimit: 8000, monthlySalary: 9500, status: 'active', active: true },
  { cardholderName: 'Sofia Alvarez', employeeId: 'EMP-2002', department: 'Sales', last4: '5483', network: 'Amex', monthlyLimit: 7000, monthlySalary: 8900, status: 'active', active: true },
  { cardholderName: 'Ethan Brooks', employeeId: 'EMP-2003', department: 'Sales', last4: '1768', network: 'Visa', monthlyLimit: 5500, monthlySalary: 7600, status: 'active', active: true },
  { cardholderName: 'Chloe Bennett', employeeId: 'EMP-2004', department: 'Sales', last4: '4029', network: 'Mastercard', monthlyLimit: 5500, monthlySalary: 7900, status: 'active', active: true },
  { cardholderName: 'David Park', employeeId: 'EMP-2005', department: 'Sales', last4: '6641', network: 'Amex', monthlyLimit: 6000, monthlySalary: 8200, status: 'active', active: true },
  { cardholderName: 'Rachel Kim', employeeId: 'EMP-2006', department: 'Sales', last4: '2987', network: 'Visa', monthlyLimit: 5000, monthlySalary: 7400, status: 'active', active: true },

  // Marketing (4 cards)
  { cardholderName: 'Nadia Patel', employeeId: 'EMP-3001', department: 'Marketing', last4: '8314', network: 'Mastercard', monthlyLimit: 9000, monthlySalary: 9200, status: 'active', active: true },
  { cardholderName: 'Owen Gallagher', employeeId: 'EMP-3002', department: 'Marketing', last4: '5190', network: 'Visa', monthlyLimit: 5000, monthlySalary: 7100, status: 'active', active: true },
  { cardholderName: 'Mei Lin Zhou', employeeId: 'EMP-3003', department: 'Marketing', last4: '7452', network: 'Mastercard', monthlyLimit: 6500, monthlySalary: 8000, status: 'active', active: true },
  { cardholderName: 'Samuel Boateng', employeeId: 'EMP-3004', department: 'Marketing', last4: '3608', network: 'Visa', monthlyLimit: 4500, monthlySalary: 6800, status: 'active', active: true },

  // Operations (5 cards)
  { cardholderName: 'Grace Morales', employeeId: 'EMP-4001', department: 'Operations', last4: '9542', network: 'Mastercard', monthlyLimit: 6000, monthlySalary: 8100, status: 'active', active: true },
  { cardholderName: 'Victor Mensah', employeeId: 'EMP-4002', department: 'Operations', last4: '1238', network: 'Visa', monthlyLimit: 4500, monthlySalary: 6500, status: 'active', active: true },
  { cardholderName: 'Lauren Foster', employeeId: 'EMP-4003', department: 'Operations', last4: '6895', network: 'Mastercard', monthlyLimit: 4000, monthlySalary: 6200, status: 'active', active: true },
  { cardholderName: 'Isaac Turner', employeeId: 'EMP-4004', department: 'Operations', last4: '4470', network: 'Visa', monthlyLimit: 4500, monthlySalary: 6400, status: 'active', active: true },
  { cardholderName: 'Beatrice Rossi', employeeId: 'EMP-4005', department: 'Operations', last4: '8016', network: 'Mastercard', monthlyLimit: 5000, monthlySalary: 7200, status: 'active', active: true },

  // Executive (3 cards)
  { cardholderName: 'Karen Lindqvist', employeeId: 'EMP-5001', department: 'Executive', last4: '0019', network: 'Amex', monthlyLimit: 18000, monthlySalary: 22000, status: 'active', active: true },
  { cardholderName: 'Jonathan Blake', employeeId: 'EMP-5002', department: 'Executive', last4: '0042', network: 'Amex', monthlyLimit: 15000, monthlySalary: 19500, status: 'active', active: true },
  { cardholderName: 'Dr. Farah Al-Mansoor', employeeId: 'EMP-5003', department: 'Executive', last4: '0088', network: 'Amex', monthlyLimit: 15000, monthlySalary: 18800, status: 'active', active: true },

  // Finance (3 cards)
  { cardholderName: 'Peter Kowalski', employeeId: 'EMP-6001', department: 'Finance', last4: '3107', network: 'Visa', monthlyLimit: 7500, monthlySalary: 11200, status: 'active', active: true },
  { cardholderName: 'Tessa Osei', employeeId: 'EMP-6002', department: 'Finance', last4: '5724', network: 'Mastercard', monthlyLimit: 5000, monthlySalary: 8400, status: 'active', active: true },
  { cardholderName: 'Noah Greenberg', employeeId: 'EMP-6003', department: 'Finance', last4: '9963', network: 'Visa', monthlyLimit: 4500, monthlySalary: 7700, status: 'active', active: true },
].map((card) => ({
  ...card,
  status: 'active' as const,
  network: card.network as CardNetwork,
  department: card.department as Department,
}));

export function buildDefaultRules(month: string): SeedRule[] {
  return [
    {
      month,
      name: 'Prohibited Merchant Categories',
      department: 'All',
      type: 'restricted_category',
      threshold: 0,
      restrictedCategories: ['Gambling', 'Personal Retail', 'Luxury Goods', 'Cash Advance', 'Cryptocurrency', 'Alcohol & Bars'],
      penaltyMode: 'full_amount',
      penaltyValue: 100,
      severity: 'high',
      description: 'Personal retail, gambling, alcohol, luxury, crypto, and cash advances are strictly prohibited on company cards. 100% deducted from salary.',
      enabled: true,
    },
    {
      month,
      name: 'Single Transaction Cap (General)',
      department: 'Operations',
      type: 'single_tx_limit',
      threshold: 1000,
      restrictedCategories: [],
      penaltyMode: 'excess_over_limit',
      penaltyValue: 0,
      severity: 'high',
      description: 'Operations charges over $1,000 require pre-approval. Unapproved excess is deducted from monthly salary.',
      enabled: true,
    },
    {
      month,
      name: 'Engineering Single Charge Limit',
      department: 'Engineering',
      type: 'single_tx_limit',
      threshold: 1500,
      restrictedCategories: [],
      penaltyMode: 'excess_over_limit',
      penaltyValue: 0,
      severity: 'medium',
      description: 'Single software or hardware charges above $1,500 without procurement override deduct the excess.',
      enabled: true,
    },
    {
      month,
      name: 'Sales Single Dining & Travel Cap',
      department: 'Sales',
      type: 'single_tx_limit',
      threshold: 1200,
      restrictedCategories: [],
      penaltyMode: 'excess_over_limit',
      penaltyValue: 0,
      severity: 'medium',
      description: 'Sales team single transactions above $1,200 trigger excess salary deduction.',
      enabled: true,
    },
    {
      month,
      name: 'Monthly Card Spend Limit',
      department: 'All',
      type: 'monthly_limit',
      threshold: 0,
      restrictedCategories: [],
      penaltyMode: 'excess_over_limit',
      penaltyValue: 0,
      severity: 'high',
      description: 'Spending beyond the assigned card monthly limit is deducted directly from the cardholder salary.',
      enabled: true,
    },
    {
      month,
      name: 'Itemized Receipt Requirement',
      department: 'All',
      type: 'missing_receipt',
      threshold: 75,
      restrictedCategories: [],
      penaltyMode: 'flat_fee',
      penaltyValue: 75,
      severity: 'medium',
      description: 'Transactions of $75 or more without a receipt incur a $75 compliance deduction on monthly payroll.',
      enabled: true,
    },
    {
      month,
      name: 'Weekend Spending Policy',
      department: 'Operations',
      type: 'weekend_spend',
      threshold: 150,
      restrictedCategories: [],
      penaltyMode: 'full_amount',
      penaltyValue: 100,
      severity: 'medium',
      description: 'Weekend transactions above $150 in Operations require executive waiver or face full deduction.',
      enabled: true,
    },
    {
      month,
      name: 'Split Transaction Guard',
      department: 'Sales',
      type: 'split_transaction',
      threshold: 1200,
      restrictedCategories: [],
      penaltyMode: 'percentage',
      penaltyValue: 50,
      severity: 'high',
      description: 'Splitting same-day charges at the same merchant totaling above $1,200 deducts 50% of each flagged transaction.',
      enabled: true,
    },
  ];
}

export function buildSeedTransactions(month: string): SeedTx[] {
  const mkDate = (day: number): string => {
    const safeDay = String(Math.min(Math.max(day, 1), 28)).padStart(2, '0');
    return `${month}-${safeDay}`;
  };

  // Find a Saturday/Sunday in this month
  const findWeekendDay = (): number => {
    for (let d = 1; d <= 14; d++) {
      const dow = getDayOfWeek(mkDate(d));
      if (dow === 'Sat' || dow === 'Sun') return d;
    }
    return 6;
  };
  const weekendDay = findWeekendDay();

  return [
    // Compliant routine spend
    { employeeId: 'EMP-1001', month, merchant: 'Amazon Web Services', category: 'Cloud Infrastructure', amount: 1420.0, date: mkDate(2), hasReceipt: true, notes: 'Production cluster invoice' },
    { employeeId: 'EMP-1002', month, merchant: 'GitHub Enterprise', category: 'Software & SaaS', amount: 460.0, date: mkDate(3), hasReceipt: true, notes: 'Monthly developer seats' },
    { employeeId: 'EMP-1003', month, merchant: 'Figma Organization', category: 'Software & SaaS', amount: 315.0, date: mkDate(4), hasReceipt: true, notes: 'Design team license' },
    { employeeId: 'EMP-1004', month, merchant: 'JetBrains', category: 'Software & SaaS', amount: 199.0, date: mkDate(5), hasReceipt: true, notes: 'IDE license renewal' },
    { employeeId: 'EMP-1006', month, merchant: 'Datadog', category: 'Cloud Infrastructure', amount: 890.0, date: mkDate(7), hasReceipt: true, notes: 'APM monitoring' },
    { employeeId: 'EMP-2001', month, merchant: 'Delta Air Lines', category: 'Airfare & Hotels', amount: 745.0, date: mkDate(4), hasReceipt: true, notes: 'Chicago enterprise pitch' },
    { employeeId: 'EMP-2002', month, merchant: 'Marriott Marquis', category: 'Airfare & Hotels', amount: 612.0, date: mkDate(6), hasReceipt: true, notes: '2-night client summit' },
    { employeeId: 'EMP-2004', month, merchant: 'Uber Business', category: 'Ground Transport', amount: 64.5, date: mkDate(8), hasReceipt: false, notes: 'Airport transfer (under $75)' },
    { employeeId: 'EMP-2006', month, merchant: 'Salesforce', category: 'Software & SaaS', amount: 540.0, date: mkDate(9), hasReceipt: true, notes: 'CRM add-on seats' },
    { employeeId: 'EMP-3001', month, merchant: 'LinkedIn Ads', category: 'Marketing & Ads', amount: 2850.0, date: mkDate(5), hasReceipt: true, notes: 'Q4 demand generation campaign' },
    { employeeId: 'EMP-3002', month, merchant: 'Google Ads', category: 'Marketing & Ads', amount: 1920.0, date: mkDate(8), hasReceipt: true, notes: 'Brand search keywords' },
    { employeeId: 'EMP-3003', month, merchant: 'Webflow', category: 'Software & SaaS', amount: 240.0, date: mkDate(10), hasReceipt: true, notes: 'Landing page hosting' },
    { employeeId: 'EMP-4001', month, merchant: 'Staples Business', category: 'Office Supplies', amount: 340.0, date: mkDate(4), hasReceipt: true, notes: 'Printer toner and stationery' },
    { employeeId: 'EMP-4003', month, merchant: 'DHL Express', category: 'Ground Transport', amount: 215.0, date: mkDate(6), hasReceipt: true, notes: 'Vendor samples courier' },
    { employeeId: 'EMP-5001', month, merchant: 'McKinsey Insights', category: 'Professional Services', amount: 3200.0, date: mkDate(3), hasReceipt: true, notes: 'Board strategy briefing' },
    { employeeId: 'EMP-5002', month, merchant: 'British Airways', category: 'Airfare & Hotels', amount: 2450.0, date: mkDate(9), hasReceipt: true, notes: 'London investor roadshow' },
    { employeeId: 'EMP-6001', month, merchant: 'Deloitte Tax', category: 'Professional Services', amount: 1850.0, date: mkDate(5), hasReceipt: true, notes: 'Quarterly audit advisory' },
    { employeeId: 'EMP-6002', month, merchant: 'Xero Accounting', category: 'Software & SaaS', amount: 320.0, date: mkDate(7), hasReceipt: true, notes: 'Ledger automation' },

    // Intentional realistic violations across departments
    // 1. Engineering: single_tx_limit ($1,500) breach
    { employeeId: 'EMP-1005', month, merchant: 'Apple Store Online', category: 'Hardware & Equipment', amount: 2499.0, date: mkDate(11), hasReceipt: true, notes: 'MacBook Pro upgrade without PO' },
    // 2. Engineering: restricted category (Personal Retail)
    { employeeId: 'EMP-1003', month, merchant: 'Best Buy Retail', category: 'Personal Retail', amount: 329.0, date: mkDate(12), hasReceipt: true, notes: 'Unapproved home headphones' },
    // 3. Sales: restricted category (Alcohol & Bars) + missing receipt
    { employeeId: 'EMP-2003', month, merchant: 'Skyline Lounge & Bar', category: 'Alcohol & Bars', amount: 285.0, date: mkDate(10), hasReceipt: false, notes: 'Post-event drinks' },
    // 4. Sales: split transaction at same merchant same day totaling $1,700 (> $1,200)
    { employeeId: 'EMP-2005', month, merchant: 'Prime Steakhouse', category: 'Client Dining', amount: 880.0, date: mkDate(13), hasReceipt: true, notes: 'Table A client dinner' },
    { employeeId: 'EMP-2005', month, merchant: 'Prime Steakhouse', category: 'Client Dining', amount: 820.0, date: mkDate(13), hasReceipt: true, notes: 'Table B client dinner' },
    // 5. Marketing: missing receipt >= $75
    { employeeId: 'EMP-3004', month, merchant: 'PrintHouse Expo', category: 'Marketing & Ads', amount: 480.0, date: mkDate(11), hasReceipt: false, notes: 'Event booth flyers' },
    // 6. Operations: weekend spend > $150 + single_tx_limit > $1,000
    { employeeId: 'EMP-4002', month, merchant: 'Home Depot Supply', category: 'Office Supplies', amount: 1280.0, date: mkDate(weekendDay), hasReceipt: true, notes: 'Weekend warehouse shelving' },
    // 7. Operations: missing receipt
    { employeeId: 'EMP-4004', month, merchant: 'FedEx Freight', category: 'Ground Transport', amount: 390.0, date: mkDate(12), hasReceipt: false, notes: 'Urgent equipment shipment' },
    // 8. Operations: restricted category (Luxury Goods)
    { employeeId: 'EMP-4005', month, merchant: 'Nordstrom Luxury', category: 'Luxury Goods', amount: 640.0, date: mkDate(14), hasReceipt: true, notes: 'Unapproved executive gift' },
    // 9. Finance: missing receipt
    { employeeId: 'EMP-6003', month, merchant: 'Capital Grill', category: 'Client Dining', amount: 265.0, date: mkDate(13), hasReceipt: false, notes: 'Auditor lunch' },
  ];
}

export function buildTxFirestoreDefaults(date: string) {
  return {
    dayOfWeek: getDayOfWeek(date),
    receiptDueDate: addDays(date, 3),
    complianceStatus: 'pending' as const,
    violationCount: 0,
  };
}
