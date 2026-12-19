export type Department = string;

export const DEFAULT_DEPARTMENTS: Department[] = [
  'Engineering',
  'Sales',
  'Marketing',
  'Operations',
  'Executive',
  'Finance',
];

export const DEPARTMENTS: Department[] = DEFAULT_DEPARTMENTS;

export interface DepartmentRecord {
  id: string;
  ownerId: string;
  name: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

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
export type ReconciliationStatus = 'unreconciled' | 'partial' | 'reconciled';
export type InvoiceStatus = 'pending' | 'verified' | 'rejected';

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

export interface MonthOption {
  value: number;
  label: string;
  shortLabel: string;
}

export const MONTH_OPTIONS: MonthOption[] = [
  { value: 1, label: 'January', shortLabel: 'Jan' },
  { value: 2, label: 'February', shortLabel: 'Feb' },
  { value: 3, label: 'March', shortLabel: 'Mar' },
  { value: 4, label: 'April', shortLabel: 'Apr' },
  { value: 5, label: 'May', shortLabel: 'May' },
  { value: 6, label: 'June', shortLabel: 'Jun' },
  { value: 7, label: 'July', shortLabel: 'Jul' },
  { value: 8, label: 'August', shortLabel: 'Aug' },
  { value: 9, label: 'September', shortLabel: 'Sep' },
  { value: 10, label: 'October', shortLabel: 'Oct' },
  { value: 11, label: 'November', shortLabel: 'Nov' },
  { value: 12, label: 'December', shortLabel: 'Dec' },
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
  fiscalYearStartMonth: number;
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
  fiscalYearStartMonth: 1,
};

export interface UserProfile {
  email: string;
  displayName: string;
  companyName: string;
  role: 'admin' | 'member';
  photoURL?: string;
  seedInitialized?: boolean;
  departmentsInitialized?: boolean;
  currency?: string;
  currencyDecimals?: 0 | 2;
  receiptDeadlineDays?: number;
  maxSalaryDeductionPct?: number;
  payrollCutoffDay?: number;
  autoAuditOnImport?: boolean;
  preparedBy?: string;
  fiscalYearStartMonth?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CorporateCard {
  id: string;
  ownerId: string;
  cardholderName: string;
  cardholderEmail?: string;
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
  cardholderEmail?: string;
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
  isCashWithdrawal?: boolean;
  parentTransactionId?: string;
  cashReturnedAmount?: number;
  reconciledAmount?: number;
  reconciliationStatus?: ReconciliationStatus;
  invoiceCount?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type InvoiceMatchStatus = 'unmatched' | 'matched';

export interface InvoiceRecord {
  id: string;
  ownerId: string;
  transactionId: string;
  matchStatus?: InvoiceMatchStatus;
  cardId: string;
  cardholderName: string;
  cardholderEmail?: string;
  department: Department;
  month: string;
  vendor: string;
  invoiceNumber: string;
  invoiceDate: string;
  amount: number;
  fileName: string;
  mimeType: string;
  fileSize: number;
  hasFile: boolean;
  notes: string;
  status: InvoiceStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InvoiceFileRecord {
  id: string;
  ownerId: string;
  cardholderEmail?: string;
  invoiceId: string;
  fileName: string;
  mimeType: string;
  dataUrl: string;
  createdAt?: unknown;
}

export interface ComplianceAlert {
  id: string;
  ownerId: string;
  month: string;
  transactionId: string;
  cardId: string;
  cardholderName: string;
  cardholderEmail?: string;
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

export interface AnnualReportMonthRow {
  month: string;
  label: string;
  totalSpend: number;
  txCount: number;
  alertCount: number;
  totalDeductions: number;
  complianceRate: number;
}

export interface AnnualEmployeeReportRow {
  cardId: string;
  cardholderName: string;
  employeeId: string;
  department: Department;
  last4: string;
  monthlySalary: number;
  annualSalary: number;
  totalSpend: number;
  violationCount: number;
  totalDeduction: number;
  salaryImpactPct: number;
  pendingAmount: number;
  approvedAmount: number;
  deductedAmount: number;
  waivedAmount: number;
}

export interface AnnualReportData {
  startYear: number;
  startMonth: number;
  label: string;
  title: string;
  startMonthStr: string;
  endMonthStr: string;
  months: string[];
  totalCards: number;
  activeCards: number;
  totalSpend: number;
  totalTransactions: number;
  totalAlerts: number;
  uniqueEmployeesFlagged: number;
  totalDeductions: number;
  pendingDeductions: number;
  approvedDeductions: number;
  deductedAmount: number;
  waivedDeductions: number;
  complianceRate: number;
  monthlySummary: AnnualReportMonthRow[];
  departmentSummary: DepartmentReportRow[];
  employeeSummary: AnnualEmployeeReportRow[];
  generatedBy: string;
}

export type AppView =
  | 'overview'
  | 'individuals'
  | 'cards'
  | 'rules'
  | 'transactions'
  | 'invoices'
  | 'deductions'
  | 'reports'
  | 'settings'
  | 'my-tracker'
  | 'my-summary';
