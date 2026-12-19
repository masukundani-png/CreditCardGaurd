export type Department =
  | 'Engineering'
  | 'Sales'
  | 'Marketing'
  | 'Operations'
  | 'Executive'
  | 'Finance';

export const DEPARTMENTS: Department[] = [
  'Engineering',
  'Sales',
  'Marketing',
  'Operations',
  'Executive',
  'Finance',
];

export type RuleDepartment = 'All' | Department;
export type CardNetwork = 'Visa' | 'Mastercard' | 'Amex';
export type CardStatus = 'active' | 'flagged' | 'frozen';

export type RuleType =
  | 'single_tx_limit'
  | 'monthly_limit'
  | 'restricted_category'
  | 'weekend_spend'
  | 'missing_receipt'
  | 'daily_velocity'
  | 'split_transaction';

export type PenaltyMode =
  | 'full_amount'
  | 'excess_over_limit'
  | 'percentage'
  | 'flat_fee';

export type Severity = 'high' | 'medium' | 'low';
export type ComplianceStatus = 'compliant' | 'violation' | 'warning' | 'pending';
export type AlertStatus = 'pending' | 'approved' | 'deducted' | 'waived';
export type ReportStatus = 'draft' | 'finalized';

export const MERCHANT_CATEGORIES: string[] = [
  'Software & SaaS',
  'Cloud Infrastructure',
  'Client Dining',
  'Airfare & Hotels',
  'Ground Transport',
  'Office Supplies',
  'Marketing & Ads',
  'Hardware & Equipment',
  'Professional Services',
  'Gambling',
  'Alcohol & Bars',
  'Personal Retail',
  'Luxury Goods',
  'Cash Advance',
  'Cryptocurrency',
];

export type DayOfWeek = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';

export interface CurrencyOption {
  code: string;
  label: string;
  symbol: string;
}

export const CURRENCY_OPTIONS: CurrencyOption[] = [
  { code: 'USD', label: 'US Dollar', symbol: '$' },
  { code: 'EUR', label: 'Euro', symbol: '€' },
  { code: 'GBP', label: 'British Pound', symbol: '£' },
  { code: 'ZAR', label: 'South African Rand', symbol: 'R' },
  { code: 'NGN', label: 'Nigerian Naira', symbol: '₦' },
  { code: 'KES', label: 'Kenyan Shilling', symbol: 'KSh' },
  { code: 'GHS', label: 'Ghanaian Cedi', symbol: '₵' },
  { code: 'ZMW', label: 'Zambian Kwacha', symbol: 'ZK' },
  { code: 'BWP', label: 'Botswana Pula', symbol: 'P' },
  { code: 'CAD', label: 'Canadian Dollar', symbol: 'CA$' },
  { code: 'AUD', label: 'Australian Dollar', symbol: 'A$' },
  { code: 'INR', label: 'Indian Rupee', symbol: '₹' },
  { code: 'AED', label: 'UAE Dirham', symbol: 'AED' },
  { code: 'CHF', label: 'Swiss Franc', symbol: 'CHF' },
  { code: 'JPY', label: 'Japanese Yen', symbol: '¥' },
];

export interface WorkspaceSettings {
  companyName: string;
  preparedBy: string;
  currency: string;
  currencyDecimals: 0 | 2;
  receiptDeadlineDays: number;
  maxSalaryDeductionPct: number;
  payrollCutoffDay: number;
  autoAuditOnImport: boolean;
}

export const DEFAULT_WORKSPACE_SETTINGS: WorkspaceSettings = {
  companyName: 'Corporate Finance',
  preparedBy: '',
  currency: 'USD',
  currencyDecimals: 2,
  receiptDeadlineDays: 3,
  maxSalaryDeductionPct: 100,
  payrollCutoffDay: 25,
  autoAuditOnImport: true,
};

export interface UserProfile {
  email: string;
  displayName: string;
  companyName: string;
  role: 'admin' | 'member';
  photoURL?: string;
  seedInitialized?: boolean;
  currency?: string;
  currencyDecimals?: 0 | 2;
  receiptDeadlineDays?: number;
  maxSalaryDeductionPct?: number;
  payrollCutoffDay?: number;
  autoAuditOnImport?: boolean;
  preparedBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CorporateCard {
  id: string;
  ownerId: string;
  cardholderName: string;
  employeeId: string;
  department: Department;
  last4: string;
  network: CardNetwork;
  monthlyLimit: number;
  monthlySalary: number;
  status: CardStatus;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ComplianceRule {
  id: string;
  ownerId: string;
  month: string;
  name: string;
  department: RuleDepartment;
  type: RuleType;
  threshold: number;
  restrictedCategories: string[];
  penaltyMode: PenaltyMode;
  penaltyValue: number;
  severity: Severity;
  description: string;
  enabled: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CardTransaction {
  id: string;
  ownerId: string;
  month: string;
  cardId: string;
  cardholderName: string;
  department: Department;
  merchant: string;
  category: string;
  amount: number;
  date: string;
  dayOfWeek: DayOfWeek;
  hasReceipt: boolean;
  receiptDueDate: string;
  notes: string;
  complianceStatus: ComplianceStatus;
  violationCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ComplianceAlert {
  id: string;
  ownerId: string;
  month: string;
  transactionId: string;
  cardId: string;
  cardholderName: string;
  employeeId: string;
  department: Department;
  ruleId: string;
  ruleName: string;
  severity: Severity;
  merchant: string;
  txAmount: number;
  txDate: string;
  reason: string;
  deductionAmount: number;
  status: AlertStatus;
  resolutionNote: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DepartmentReportRow {
  department: Department;
  cardCount: number;
  totalSpend: number;
  txCount: number;
  alertCount: number;
  totalDeduction: number;
  complianceRate: number;
}

export interface EmployeeReportRow {
  cardId: string;
  cardholderName: string;
  employeeId: string;
  department: Department;
  last4: string;
  monthlySalary: number;
  totalSpend: number;
  violationCount: number;
  totalDeduction: number;
  salaryImpactPct: number;
  pendingAmount: number;
  approvedAmount: number;
  deductedAmount: number;
  waivedAmount: number;
}

export interface MonthlyReport {
  id: string;
  ownerId: string;
  month: string;
  title: string;
  totalCards: number;
  activeCards: number;
  totalSpend: number;
  totalTransactions: number;
  totalAlerts: number;
  uniqueEmployeesFlagged: number;
  totalDeductions: number;
  approvedDeductions: number;
  waivedDeductions: number;
  complianceRate: number;
  departmentSummary: DepartmentReportRow[];
  employeeSummary: EmployeeReportRow[];
  generatedBy: string;
  status: ReportStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AppView =
  | 'overview'
  | 'cards'
  | 'rules'
  | 'transactions'
  | 'deductions'
  | 'reports'
  | 'settings';
