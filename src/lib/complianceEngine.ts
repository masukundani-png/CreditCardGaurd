import {
  AnnualEmployeeReportRow,
  AnnualReportData,
  AnnualReportMonthRow,
  CardTransaction,
  ComplianceAlert,
  ComplianceRule,
  CorporateCard,
  DayOfWeek,
  DEPARTMENTS,
  DepartmentReportRow,
  EmployeeReportRow,
  MonthlyReport,
  ReconciliationStatus,
} from '../types';

export interface CashReconciliationSummary {
  childTransactions: CardTransaction[];
  loggedSpend: number;
  verifiedSpend: number;
  unverifiedSpend: number;
  cashReturned: number;
  accountedTotal: number;
  unaccountedBalance: number;
  overAllocated: number;
  status: ReconciliationStatus;
}

export function isCashWithdrawalTx(tx: CardTransaction): boolean {
  if (tx.parentTransactionId) return false;
  if (tx.isCashWithdrawal) return true;
  if (tx.category.toLowerCase().trim() === 'cash advance') return true;
  return /\b(atm|cash withdrawal|cash advance)\b/i.test(tx.merchant);
}

export function computeCashReconciliation(
  parentTx: CardTransaction,
  allTransactions: CardTransaction[]
): CashReconciliationSummary {
  const childTransactions = allTransactions
    .filter((t) => t.parentTransactionId === parentTx.id)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));

  const loggedSpend = roundMoney(childTransactions.reduce((sum, t) => sum + t.amount, 0));
  const verifiedSpend = roundMoney(
    childTransactions.filter((t) => t.hasReceipt).reduce((sum, t) => sum + t.amount, 0)
  );
  const unverifiedSpend = roundMoney(Math.max(0, loggedSpend - verifiedSpend));
  const cashReturned = roundMoney(Math.max(0, Number(parentTx.cashReturnedAmount) || 0));
  const accountedTotal = roundMoney(verifiedSpend + cashReturned);
  const rawUnaccounted = roundMoney(parentTx.amount - accountedTotal);
  const unaccountedBalance = rawUnaccounted <= 0.009 ? 0 : rawUnaccounted;
  const overAllocated = roundMoney(Math.max(0, loggedSpend + cashReturned - parentTx.amount));

  let status: ReconciliationStatus = 'unreconciled';
  if (unaccountedBalance === 0) {
    status = 'reconciled';
  } else if (accountedTotal > 0 || loggedSpend > 0) {
    status = 'partial';
  }

  return {
    childTransactions,
    loggedSpend,
    verifiedSpend,
    unverifiedSpend,
    cashReturned,
    accountedTotal,
    unaccountedBalance,
    overAllocated,
    status,
  };
}

export interface EvaluatedViolation {
  key: string;
  transaction: CardTransaction;
  card: CorporateCard;
  rule: ComplianceRule;
  reason: string;
  deductionAmount: number;
}

let activeCurrencyCode = 'USD';
let activeCurrencyDecimals: 0 | 2 = 2;

export function configureCurrency(code: string, decimals: 0 | 2 = 2): void {
  activeCurrencyCode = /^[A-Z]{3}$/.test(code) ? code : 'USD';
  activeCurrencyDecimals = decimals === 0 ? 0 : 2;
}

export function getCurrencyCode(): string {
  return activeCurrencyCode;
}

export function roundMoney(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

export function formatCurrency(amount: number, overrideCode?: string, overrideDecimals?: 0 | 2): string {
  const code = overrideCode ?? activeCurrencyCode;
  const decimals = overrideDecimals ?? activeCurrencyDecimals;
  const safeVal = Number.isFinite(amount) ? amount : 0;
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: code,
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(safeVal);
  } catch {
    return `${code} ${safeVal.toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })}`;
  }
}

export function formatMonthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  if (!y || !m) return month;
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    year: 'numeric',
  }).format(new Date(y, m - 1, 1));
}

export function getPreviousMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function getNextMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function getDayOfWeek(dateStr: string): DayOfWeek {
  const [y, m, d] = dateStr.split('-').map(Number);
  const idx = new Date(y, m - 1, d).getDay();
  const names: DayOfWeek[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return names[idx] ?? 'Mon';
}

export function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const next = new Date(y, m - 1, d + days);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`;
}

export function calculateDeduction(
  rule: ComplianceRule,
  txAmount: number,
  excessAmount: number
): number {
  switch (rule.penaltyMode) {
    case 'full_amount':
      return roundMoney(Math.max(0, txAmount));
    case 'excess_over_limit':
      return roundMoney(Math.max(0, excessAmount));
    case 'percentage':
      return roundMoney(Math.max(0, txAmount * (rule.penaltyValue / 100)));
    case 'flat_fee':
      return roundMoney(Math.max(0, rule.penaltyValue));
    default:
      return roundMoney(Math.max(0, txAmount));
  }
}

export function describeRuleFormula(rule: ComplianceRule): string {
  switch (rule.penaltyMode) {
    case 'full_amount':
      return 'Deduct 100% of transaction';
    case 'excess_over_limit':
      return 'Deduct excess over threshold';
    case 'percentage':
      return `Deduct ${rule.penaltyValue}% of transaction`;
    case 'flat_fee':
      return `Flat deduction ${formatCurrency(rule.penaltyValue)}`;
    default:
      return 'Deduct violation amount';
  }
}

export function describeRuleCondition(rule: ComplianceRule): string {
  switch (rule.type) {
    case 'single_tx_limit':
      return `Single charge > ${formatCurrency(rule.threshold)}`;
    case 'monthly_limit':
      return `Monthly spend > ${rule.threshold > 0 ? formatCurrency(rule.threshold) : 'card limit'}`;
    case 'restricted_category':
      return `Categories: ${rule.restrictedCategories.length > 0 ? rule.restrictedCategories.join(', ') : 'None'}`;
    case 'weekend_spend':
      return `Weekend charge (Sat/Sun)${rule.threshold > 0 ? ` > ${formatCurrency(rule.threshold)}` : ''}`;
    case 'missing_receipt':
      return `No receipt for charge >= ${formatCurrency(rule.threshold)}`;
    case 'daily_velocity':
      return `More than ${rule.threshold} charges in 1 day`;
    case 'split_transaction':
      return `2+ same-merchant charges on same day totaling > ${formatCurrency(rule.threshold)}`;
    default:
      return 'Policy check';
  }
}

export function evaluateCompliance(
  month: string,
  cards: CorporateCard[],
  rules: ComplianceRule[],
  transactions: CardTransaction[]
): EvaluatedViolation[] {
  const activeRules = rules.filter((r) => r.month === month && r.enabled);
  const monthTx = transactions
    .filter((t) => t.month === month)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));

  const cardMap = new Map<string, CorporateCard>(cards.map((c) => [c.id, c]));
  const violations: EvaluatedViolation[] = [];

  // Track cumulative monthly spend per card for monthly_limit rule
  const cardRunningSpend = new Map<string, number>();

  // Precompute daily count per card+date for daily_velocity
  const dailyCounts = new Map<string, number>();
  // Precompute same merchant same day sums for split_transaction
  const merchantDayTotals = new Map<string, { count: number; total: number }>();

  for (const tx of monthTx) {
    // Child expenses paid out of a cash withdrawal are not separate card swipes
    if (tx.parentTransactionId) continue;

    const dayKey = `${tx.cardId}|${tx.date}`;
    dailyCounts.set(dayKey, (dailyCounts.get(dayKey) ?? 0) + 1);

    const merchKey = `${tx.cardId}|${tx.date}|${tx.merchant.toLowerCase().trim()}`;
    const existing = merchantDayTotals.get(merchKey) ?? { count: 0, total: 0 };
    merchantDayTotals.set(merchKey, {
      count: existing.count + 1,
      total: existing.total + tx.amount,
    });
  }

  for (const tx of monthTx) {
    const card = cardMap.get(tx.cardId);
    if (!card) continue;

    const isChildSplit = Boolean(tx.parentTransactionId);
    const isWithdrawal = isCashWithdrawalTx(tx);
    const recon = isWithdrawal ? computeCashReconciliation(tx, transactions) : null;

    // Exclude child cash-spend items from cumulative card spend to avoid double-counting
    const prevSpend = cardRunningSpend.get(tx.cardId) ?? 0;
    const nextSpend = isChildSplit ? prevSpend : prevSpend + tx.amount;
    if (!isChildSplit) {
      cardRunningSpend.set(tx.cardId, nextSpend);
    }

    for (const rule of activeRules) {
      if (rule.department !== 'All' && rule.department !== card.department) {
        continue;
      }

      const key = `${tx.id}|${rule.id}`;

      if (rule.type === 'single_tx_limit') {
        if (tx.amount > rule.threshold) {
          const excess = tx.amount - rule.threshold;
          violations.push({
            key,
            transaction: tx,
            card,
            rule,
            reason: `Single charge of ${formatCurrency(tx.amount)} exceeded the ${formatCurrency(rule.threshold)} cap for ${rule.department === 'All' ? 'all departments' : rule.department}.`,
            deductionAmount: calculateDeduction(rule, tx.amount, excess),
          });
        }
      } else if (rule.type === 'monthly_limit') {
        if (isChildSplit) continue;
        const cap = rule.threshold > 0 ? rule.threshold : card.monthlyLimit;
        if (nextSpend > cap) {
          const excessThisTx = prevSpend >= cap ? tx.amount : nextSpend - cap;
          violations.push({
            key,
            transaction: tx,
            card,
            rule,
            reason: `Cumulative monthly spend reached ${formatCurrency(nextSpend)}, exceeding the ${formatCurrency(cap)} monthly limit.`,
            deductionAmount: calculateDeduction(rule, tx.amount, excessThisTx),
          });
        }
      } else if (rule.type === 'restricted_category') {
        const normalizedCat = tx.category.toLowerCase().trim();
        const isRestricted = rule.restrictedCategories.some(
          (rc) => rc.toLowerCase().trim() === normalizedCat
        );
        if (isRestricted) {
          if (isWithdrawal && normalizedCat === 'cash advance' && recon) {
            // Fully accounted cash withdrawals with receipts/returned cash clear the Cash Advance deduction
            if (recon.unaccountedBalance <= 0) continue;
            const breakdown = `${formatCurrency(recon.verifiedSpend)} verified across ${recon.childTransactions.filter((c) => c.hasReceipt).length} receipt${recon.childTransactions.filter((c) => c.hasReceipt).length === 1 ? '' : 's'}${recon.cashReturned > 0 ? ` + ${formatCurrency(recon.cashReturned)} cash returned` : ''}`;
            violations.push({
              key,
              transaction: tx,
              card,
              rule,
              reason:
                recon.accountedTotal > 0 || recon.loggedSpend > 0
                  ? `Cash withdrawal of ${formatCurrency(tx.amount)} is partially reconciled (${breakdown}). Only the unaccounted ${formatCurrency(recon.unaccountedBalance)} is deducted.`
                  : `Unreconciled cash withdrawal of ${formatCurrency(tx.amount)} at ${tx.merchant}. Link split expense receipts or log returned cash to reduce this deduction.`,
              deductionAmount: calculateDeduction(rule, recon.unaccountedBalance, recon.unaccountedBalance),
            });
          } else {
            violations.push({
              key,
              transaction: tx,
              card,
              rule,
              reason: isChildSplit
                ? `Restricted category "${tx.category}" inside cash withdrawal split at ${tx.merchant}.`
                : `Restricted merchant category "${tx.category}" charged at ${tx.merchant}.`,
              deductionAmount: calculateDeduction(rule, tx.amount, tx.amount),
            });
          }
        }
      } else if (rule.type === 'weekend_spend') {
        const isWeekend = tx.dayOfWeek === 'Sat' || tx.dayOfWeek === 'Sun';
        if (isWeekend && tx.amount > rule.threshold) {
          violations.push({
            key,
            transaction: tx,
            card,
            rule,
            reason: `Weekend spending (${tx.dayOfWeek}, ${tx.date}) of ${formatCurrency(tx.amount)} triggered policy review.`,
            deductionAmount: calculateDeduction(
              rule,
              tx.amount,
              tx.amount - rule.threshold
            ),
          });
        }
      } else if (rule.type === 'missing_receipt') {
        // Child missing-receipt amounts are already counted in parent cash withdrawal unaccounted balance
        if (isChildSplit) continue;
        if (isWithdrawal && recon) {
          if (recon.unaccountedBalance <= 0) continue;
          if (tx.amount >= rule.threshold) {
            const breakdown = `${formatCurrency(recon.verifiedSpend)} verified${recon.cashReturned > 0 ? ` + ${formatCurrency(recon.cashReturned)} returned` : ''}`;
            violations.push({
              key,
              transaction: tx,
              card,
              rule,
              reason:
                recon.accountedTotal > 0 || recon.loggedSpend > 0
                  ? `Cash withdrawal (${formatCurrency(tx.amount)}) still has ${formatCurrency(recon.unaccountedBalance)} unaccounted (${breakdown}). Upload remaining invoices or log cash returned.`
                  : `Missing itemized receipts for cash withdrawal of ${formatCurrency(tx.amount)} (required for >= ${formatCurrency(rule.threshold)}).`,
              deductionAmount: calculateDeduction(
                rule,
                recon.unaccountedBalance,
                Math.max(0, recon.unaccountedBalance - rule.threshold)
              ),
            });
          }
        } else if (!tx.hasReceipt && tx.amount >= rule.threshold) {
          violations.push({
            key,
            transaction: tx,
            card,
            rule,
            reason: `Missing itemized receipt for ${formatCurrency(tx.amount)} charge (required for >= ${formatCurrency(rule.threshold)}).`,
            deductionAmount: calculateDeduction(
              rule,
              tx.amount,
              tx.amount - rule.threshold
            ),
          });
        }
      } else if (rule.type === 'daily_velocity') {
        if (isChildSplit) continue;
        const dayKey = `${tx.cardId}|${tx.date}`;
        const count = dailyCounts.get(dayKey) ?? 0;
        if (count > rule.threshold) {
          violations.push({
            key,
            transaction: tx,
            card,
            rule,
            reason: `${count} charges logged on ${tx.date}, exceeding the ${rule.threshold} daily velocity threshold.`,
            deductionAmount: calculateDeduction(rule, tx.amount, tx.amount),
          });
        }
      } else if (rule.type === 'split_transaction') {
        if (isChildSplit) continue;
        const merchKey = `${tx.cardId}|${tx.date}|${tx.merchant.toLowerCase().trim()}`;
        const agg = merchantDayTotals.get(merchKey);
        if (agg && agg.count >= 2 && agg.total > rule.threshold) {
          violations.push({
            key,
            transaction: tx,
            card,
            rule,
            reason: `${agg.count} split charges at ${tx.merchant} on ${tx.date} totaled ${formatCurrency(agg.total)} (above ${formatCurrency(rule.threshold)}).`,
            deductionAmount: calculateDeduction(
              rule,
              tx.amount,
              (agg.total - rule.threshold) / agg.count
            ),
          });
        }
      }
    }
  }

  return violations;
}

export function buildMonthlyReportSnapshot(
  ownerId: string,
  month: string,
  generatedBy: string,
  cards: CorporateCard[],
  transactions: CardTransaction[],
  alerts: ComplianceAlert[],
  departments: string[] = DEPARTMENTS
): Omit<MonthlyReport, 'id' | 'createdAt' | 'updatedAt'> {
  // Exclude child cash-spend items from spend totals to prevent double-counting
  const monthTx = transactions.filter((t) => t.month === month && !t.parentTransactionId);
  const monthAlerts = alerts.filter((a) => a.month === month);

  const totalSpend = roundMoney(monthTx.reduce((sum, t) => sum + t.amount, 0));
  const violatedTxIds = new Set(monthAlerts.map((a) => a.transactionId));
  const complianceRate =
    monthTx.length === 0
      ? 100
      : roundMoney(((monthTx.length - violatedTxIds.size) / monthTx.length) * 100);

  const totalDeductions = roundMoney(
    monthAlerts
      .filter((a) => a.status !== 'waived')
      .reduce((sum, a) => sum + a.deductionAmount, 0)
  );
  const approvedDeductions = roundMoney(
    monthAlerts
      .filter((a) => a.status === 'approved' || a.status === 'deducted')
      .reduce((sum, a) => sum + a.deductionAmount, 0)
  );
  const waivedDeductions = roundMoney(
    monthAlerts
      .filter((a) => a.status === 'waived')
      .reduce((sum, a) => sum + a.deductionAmount, 0)
  );

  const uniqueEmployeesFlagged = new Set(
    monthAlerts.filter((a) => a.status !== 'waived').map((a) => a.cardId)
  ).size;

  const departmentNames = Array.from(
    new Set([...departments, ...cards.map((c) => c.department), ...monthTx.map((t) => t.department)])
  );
  const departmentSummary: DepartmentReportRow[] = departmentNames.map((dept) => {
    const deptCards = cards.filter((c) => c.department === dept);
    const deptTx = monthTx.filter((t) => t.department === dept);
    const deptAlerts = monthAlerts.filter((a) => a.department === dept);
    const deptViolatedTx = new Set(deptAlerts.map((a) => a.transactionId));
    return {
      department: dept,
      cardCount: deptCards.length,
      totalSpend: roundMoney(deptTx.reduce((s, t) => s + t.amount, 0)),
      txCount: deptTx.length,
      alertCount: deptAlerts.length,
      totalDeduction: roundMoney(
        deptAlerts
          .filter((a) => a.status !== 'waived')
          .reduce((s, a) => s + a.deductionAmount, 0)
      ),
      complianceRate:
        deptTx.length === 0
          ? 100
          : roundMoney(((deptTx.length - deptViolatedTx.size) / deptTx.length) * 100),
    };
  });

  const employeeSummary: EmployeeReportRow[] = cards
    .map((card) => {
      const cardTx = monthTx.filter((t) => t.cardId === card.id);
      const cardAlerts = monthAlerts.filter((a) => a.cardId === card.id);
      const pendingAmount = roundMoney(
        cardAlerts.filter((a) => a.status === 'pending').reduce((s, a) => s + a.deductionAmount, 0)
      );
      const approvedAmount = roundMoney(
        cardAlerts.filter((a) => a.status === 'approved').reduce((s, a) => s + a.deductionAmount, 0)
      );
      const deductedAmount = roundMoney(
        cardAlerts.filter((a) => a.status === 'deducted').reduce((s, a) => s + a.deductionAmount, 0)
      );
      const waivedAmount = roundMoney(
        cardAlerts.filter((a) => a.status === 'waived').reduce((s, a) => s + a.deductionAmount, 0)
      );
      const totalDeduction = roundMoney(pendingAmount + approvedAmount + deductedAmount);
      const salaryImpactPct =
        card.monthlySalary > 0
          ? roundMoney((totalDeduction / card.monthlySalary) * 100)
          : 0;

      return {
        cardId: card.id,
        cardholderName: card.cardholderName,
        employeeId: card.employeeId,
        department: card.department,
        last4: card.last4,
        monthlySalary: card.monthlySalary,
        totalSpend: roundMoney(cardTx.reduce((s, t) => s + t.amount, 0)),
        violationCount: cardAlerts.filter((a) => a.status !== 'waived').length,
        totalDeduction,
        salaryImpactPct,
        pendingAmount,
        approvedAmount,
        deductedAmount,
        waivedAmount,
      };
    })
    .filter((row) => row.totalSpend > 0 || row.violationCount > 0 || row.waivedAmount > 0)
    .sort((a, b) => b.totalDeduction - a.totalDeduction);

  return {
    ownerId,
    month,
    title: `${formatMonthLabel(month)} Compliance & Salary Deduction Report`,
    totalCards: cards.length,
    activeCards: cards.filter((c) => c.active && c.status !== 'frozen').length,
    totalSpend,
    totalTransactions: monthTx.length,
    totalAlerts: monthAlerts.length,
    uniqueEmployeesFlagged,
    totalDeductions,
    approvedDeductions,
    waivedDeductions,
    complianceRate,
    departmentSummary,
    employeeSummary,
    generatedBy: generatedBy.slice(0, 120),
    status: 'draft',
  };
}

export function getFiscalYearStartForMonth(monthStr: string, startMonth: number): number {
  const [y, m] = monthStr.split('-').map(Number);
  const safeStart = Math.min(12, Math.max(1, Math.round(startMonth || 1)));
  if (!y || !m) return new Date().getFullYear();
  return m >= safeStart ? y : y - 1;
}

export function getFiscalYearMonths(startYear: number, startMonth: number): string[] {
  const safeStart = Math.min(12, Math.max(1, Math.round(startMonth || 1)));
  const months: string[] = [];
  for (let i = 0; i < 12; i++) {
    const d = new Date(startYear, safeStart - 1 + i, 1);
    months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  return months;
}

export function formatFiscalYearSpan(startYear: number, startMonth: number): string {
  const months = getFiscalYearMonths(startYear, startMonth);
  const fmt = (monthStr: string) => {
    const [y, m] = monthStr.split('-').map(Number);
    return new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' }).format(
      new Date(y, m - 1, 1)
    );
  };
  return `${fmt(months[0])} – ${fmt(months[11])}`;
}

export function formatFiscalYearLabel(startYear: number, startMonth: number): string {
  const safeStart = Math.min(12, Math.max(1, Math.round(startMonth || 1)));
  if (safeStart === 1) {
    return `FY ${startYear}`;
  }
  const endYearShort = String(startYear + 1).slice(-2);
  return `FY ${startYear}/${endYearShort}`;
}

export function buildAnnualReportSnapshot(
  startYear: number,
  startMonth: number,
  generatedBy: string,
  cards: CorporateCard[],
  transactions: CardTransaction[],
  alerts: ComplianceAlert[],
  departments: string[] = DEPARTMENTS
): AnnualReportData {
  const safeStart = Math.min(12, Math.max(1, Math.round(startMonth || 1)));
  const months = getFiscalYearMonths(startYear, safeStart);
  const monthSet = new Set(months);

  // Exclude child cash-spend items from spend totals to prevent double-counting
  const yearTx = transactions.filter((t) => monthSet.has(t.month) && !t.parentTransactionId);
  const yearAlerts = alerts.filter((a) => monthSet.has(a.month));

  const totalSpend = roundMoney(yearTx.reduce((sum, t) => sum + t.amount, 0));
  const violatedTxIds = new Set(yearAlerts.map((a) => a.transactionId));
  const complianceRate =
    yearTx.length === 0
      ? 100
      : roundMoney(((yearTx.length - violatedTxIds.size) / yearTx.length) * 100);

  const pendingDeductions = roundMoney(
    yearAlerts.filter((a) => a.status === 'pending').reduce((sum, a) => sum + a.deductionAmount, 0)
  );
  const approvedDeductions = roundMoney(
    yearAlerts.filter((a) => a.status === 'approved').reduce((sum, a) => sum + a.deductionAmount, 0)
  );
  const deductedAmount = roundMoney(
    yearAlerts.filter((a) => a.status === 'deducted').reduce((sum, a) => sum + a.deductionAmount, 0)
  );
  const waivedDeductions = roundMoney(
    yearAlerts.filter((a) => a.status === 'waived').reduce((sum, a) => sum + a.deductionAmount, 0)
  );
  const totalDeductions = roundMoney(pendingDeductions + approvedDeductions + deductedAmount);

  const uniqueEmployeesFlagged = new Set(
    yearAlerts.filter((a) => a.status !== 'waived').map((a) => a.cardId)
  ).size;

  const monthlySummary: AnnualReportMonthRow[] = months.map((m) => {
    const mTx = yearTx.filter((t) => t.month === m);
    const mAlerts = yearAlerts.filter((a) => a.month === m);
    const mViolated = new Set(mAlerts.map((a) => a.transactionId));
    return {
      month: m,
      label: formatMonthLabel(m),
      totalSpend: roundMoney(mTx.reduce((s, t) => s + t.amount, 0)),
      txCount: mTx.length,
      alertCount: mAlerts.length,
      totalDeductions: roundMoney(
        mAlerts.filter((a) => a.status !== 'waived').reduce((s, a) => s + a.deductionAmount, 0)
      ),
      complianceRate:
        mTx.length === 0 ? 100 : roundMoney(((mTx.length - mViolated.size) / mTx.length) * 100),
    };
  });

  const annualDeptNames = Array.from(
    new Set([...departments, ...cards.map((c) => c.department), ...yearTx.map((t) => t.department)])
  );
  const departmentSummary: DepartmentReportRow[] = annualDeptNames.map((dept) => {
    const deptCards = cards.filter((c) => c.department === dept);
    const deptTx = yearTx.filter((t) => t.department === dept);
    const deptAlerts = yearAlerts.filter((a) => a.department === dept);
    const deptViolatedTx = new Set(deptAlerts.map((a) => a.transactionId));
    return {
      department: dept,
      cardCount: deptCards.length,
      totalSpend: roundMoney(deptTx.reduce((s, t) => s + t.amount, 0)),
      txCount: deptTx.length,
      alertCount: deptAlerts.length,
      totalDeduction: roundMoney(
        deptAlerts.filter((a) => a.status !== 'waived').reduce((s, a) => s + a.deductionAmount, 0)
      ),
      complianceRate:
        deptTx.length === 0
          ? 100
          : roundMoney(((deptTx.length - deptViolatedTx.size) / deptTx.length) * 100),
    };
  });

  const employeeSummary: AnnualEmployeeReportRow[] = cards
    .map((card) => {
      const cardTx = yearTx.filter((t) => t.cardId === card.id);
      const cardAlerts = yearAlerts.filter((a) => a.cardId === card.id);
      const empPending = roundMoney(
        cardAlerts.filter((a) => a.status === 'pending').reduce((s, a) => s + a.deductionAmount, 0)
      );
      const empApproved = roundMoney(
        cardAlerts.filter((a) => a.status === 'approved').reduce((s, a) => s + a.deductionAmount, 0)
      );
      const empDeducted = roundMoney(
        cardAlerts.filter((a) => a.status === 'deducted').reduce((s, a) => s + a.deductionAmount, 0)
      );
      const empWaived = roundMoney(
        cardAlerts.filter((a) => a.status === 'waived').reduce((s, a) => s + a.deductionAmount, 0)
      );
      const empTotalDeduction = roundMoney(empPending + empApproved + empDeducted);
      const annualSalary = roundMoney(card.monthlySalary * 12);
      const salaryImpactPct =
        annualSalary > 0 ? roundMoney((empTotalDeduction / annualSalary) * 100) : 0;

      return {
        cardId: card.id,
        cardholderName: card.cardholderName,
        employeeId: card.employeeId,
        department: card.department,
        last4: card.last4,
        monthlySalary: card.monthlySalary,
        annualSalary,
        totalSpend: roundMoney(cardTx.reduce((s, t) => s + t.amount, 0)),
        violationCount: cardAlerts.filter((a) => a.status !== 'waived').length,
        totalDeduction: empTotalDeduction,
        salaryImpactPct,
        pendingAmount: empPending,
        approvedAmount: empApproved,
        deductedAmount: empDeducted,
        waivedAmount: empWaived,
      };
    })
    .filter((row) => row.totalSpend > 0 || row.violationCount > 0 || row.waivedAmount > 0)
    .sort((a, b) => b.totalDeduction - a.totalDeduction);

  const label = formatFiscalYearLabel(startYear, safeStart);
  const span = formatFiscalYearSpan(startYear, safeStart);

  return {
    startYear,
    startMonth: safeStart,
    label,
    title: `${label} Annual Compliance & Salary Deduction Report`,
    startMonthStr: months[0],
    endMonthStr: months[11],
    months,
    totalCards: cards.length,
    activeCards: cards.filter((c) => c.active && c.status !== 'frozen').length,
    totalSpend,
    totalTransactions: yearTx.length,
    totalAlerts: yearAlerts.length,
    uniqueEmployeesFlagged,
    totalDeductions,
    pendingDeductions,
    approvedDeductions,
    deductedAmount,
    waivedDeductions,
    complianceRate,
    monthlySummary,
    departmentSummary,
    employeeSummary,
    generatedBy: `${generatedBy.slice(0, 120)} · ${span}`,
  };
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escapeCell = (val: string | number): string => {
    const str = String(val ?? '');
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function isUnmatchedInvoice(inv: { transactionId?: string; matchStatus?: string }): boolean {
  return inv.matchStatus === 'unmatched' || !inv.transactionId;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'inc', 'ltd', 'llc', 'pty', 'corp', 'co', 'sa', 'pos', 'card',
  'payment', 'purchase', 'online', 'store', 'shop', 'services', 'service', 'group',
]);

function normalizeMerchantTokens(raw: string): string[] {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
}

function dayDiff(dateA: string, dateB: string): number {
  const a = new Date(`${dateA}T00:00:00Z`).getTime();
  const b = new Date(`${dateB}T00:00:00Z`).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 999;
  return Math.abs(Math.round((a - b) / (1000 * 60 * 60 * 24)));
}

export interface InvoiceTxMatchScore {
  score: number;
  amountDiff: number;
  daysApart: number;
  reason: string;
}

export function scoreInvoiceTransactionMatch(
  inv: { cardId: string; amount: number; invoiceDate: string; vendor: string },
  tx: { cardId: string; amount: number; date: string; merchant: string; parentTransactionId?: string }
): InvoiceTxMatchScore {
  if (inv.cardId !== tx.cardId) {
    return { score: 0, amountDiff: 999999, daysApart: 999, reason: 'Different card' };
  }
  const amountDiff = Math.abs(roundMoney(inv.amount - tx.amount));
  const daysApart = dayDiff(inv.invoiceDate, tx.date);
  const tolerance = Math.max(1, roundMoney(tx.amount * 0.02));

  let score = 0;
  const reasons: string[] = [];

  if (amountDiff <= 0.01) {
    score += 60;
    reasons.push('Exact amount');
  } else if (amountDiff <= tolerance) {
    score += 35;
    reasons.push('Close amount');
  }

  if (daysApart === 0) {
    score += 30;
    reasons.push('Same date');
  } else if (daysApart <= 3) {
    score += 24;
    reasons.push(`${daysApart}d apart`);
  } else if (daysApart <= 7) {
    score += 15;
    reasons.push(`${daysApart}d apart`);
  } else if (daysApart <= 14) {
    score += 6;
    reasons.push(`${daysApart}d apart`);
  }

  const invNorm = inv.vendor.toLowerCase().replace(/[^a-z0-9]/g, '');
  const txNorm = tx.merchant.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (invNorm.length >= 3 && txNorm.length >= 3) {
    if (invNorm === txNorm || invNorm.includes(txNorm) || txNorm.includes(invNorm)) {
      score += 35;
      reasons.push('Vendor match');
    } else {
      const invTokens = new Set(normalizeMerchantTokens(inv.vendor));
      const txTokens = normalizeMerchantTokens(tx.merchant);
      if (txTokens.some((tok) => invTokens.has(tok))) {
        score += 25;
        reasons.push('Similar vendor');
      }
    }
  }

  return {
    score,
    amountDiff,
    daysApart,
    reason: reasons.join(' · ') || 'Manual candidate',
  };
}

export interface AutoMatchedInvoicePair {
  invoice: { id: string; cardId: string; transactionId: string; vendor: string; amount: number; invoiceDate: string; status: string };
  transaction: CardTransaction;
  score: number;
  reason: string;
}

export function matchUnmatchedInvoicesToTransactions<
  TInv extends { id: string; cardId: string; transactionId: string; matchStatus?: string; vendor: string; amount: number; invoiceDate: string; status: string }
>(
  invoices: TInv[],
  candidateTransactions: CardTransaction[]
): { invoice: TInv; transaction: CardTransaction; score: number; reason: string }[] {
  const unmatched = invoices.filter((i) => isUnmatchedInvoice(i) && i.status !== 'rejected');
  if (unmatched.length === 0 || candidateTransactions.length === 0) return [];

  const primaryTx = candidateTransactions.filter((t) => !t.parentTransactionId);
  const candidates: { invoice: TInv; transaction: CardTransaction; score: number; reason: string }[] = [];

  for (const inv of unmatched) {
    for (const tx of primaryTx) {
      if (inv.cardId !== tx.cardId) continue;
      const result = scoreInvoiceTransactionMatch(inv, tx);
      const tolerance = Math.max(1, roundMoney(tx.amount * 0.02));
      // Strict guard: auto-match only high-confidence pairs within amount tolerance & 14 days
      if (result.amountDiff <= tolerance && result.daysApart <= 14 && result.score >= 80) {
        candidates.push({
          invoice: inv,
          transaction: tx,
          score: result.score,
          reason: result.reason,
        });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score || a.transaction.date.localeCompare(b.transaction.date));

  const usedInvoiceIds = new Set<string>();
  const usedTxIds = new Set<string>();
  const matched: { invoice: TInv; transaction: CardTransaction; score: number; reason: string }[] = [];

  for (const c of candidates) {
    if (usedInvoiceIds.has(c.invoice.id) || usedTxIds.has(c.transaction.id)) continue;
    usedInvoiceIds.add(c.invoice.id);
    usedTxIds.add(c.transaction.id);
    matched.push(c);
  }

  return matched;
}

