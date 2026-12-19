import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarRange,
  Download,
  FileBarChart2,
  Lock,
  Printer,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  AnnualReportData,
  CardTransaction,
  ComplianceAlert,
  CorporateCard,
  MONTH_OPTIONS,
  MonthlyReport,
} from '../types';
import {
  buildAnnualReportSnapshot,
  buildMonthlyReportSnapshot,
  downloadCsv,
  formatCurrency,
  formatFiscalYearLabel,
  formatFiscalYearSpan,
  formatMonthLabel,
  getFiscalYearStartForMonth,
} from '../lib/complianceEngine';

interface Props {
  month: string;
  generatedBy: string;
  companyName?: string;
  payrollCutoffDay?: number;
  maxSalaryDeductionPct?: number;
  fiscalYearStartMonth?: number;
  departments: string[];
  cards: CorporateCard[];
  transactions: CardTransaction[];
  alerts: ComplianceAlert[];
  reports: MonthlyReport[];
  onGenerateReport: () => Promise<void>;
  onRefreshDraftReport: (report: MonthlyReport) => Promise<void>;
  onFinalizeReport: (reportId: string) => Promise<void>;
  onDeleteReport: (reportId: string) => Promise<void>;
  onInspectCard?: (cardId: string) => void;
  busy: boolean;
}

export const ReportsView: React.FC<Props> = ({
  month,
  generatedBy,
  companyName = 'CardGuard Ledger',
  payrollCutoffDay = 25,
  maxSalaryDeductionPct = 100,
  fiscalYearStartMonth = 1,
  departments,
  cards,
  transactions,
  alerts,
  reports,
  onGenerateReport,
  onRefreshDraftReport,
  onFinalizeReport,
  onDeleteReport,
  onInspectCard,
  busy,
}) => {
  const [reportMode, setReportMode] = useState<'monthly' | 'annual'>('monthly');
  const [selectedId, setSelectedId] = useState<string>('live');

  const safeStartMonth = Math.min(12, Math.max(1, Math.round(fiscalYearStartMonth || 1)));
  const startMonthLabel =
    MONTH_OPTIONS.find((m) => m.value === safeStartMonth)?.label ?? 'January';

  const currentFiscalStartYear = useMemo(
    () => getFiscalYearStartForMonth(month, safeStartMonth),
    [month, safeStartMonth]
  );

  const [selectedFiscalYear, setSelectedFiscalYear] = useState<number>(currentFiscalStartYear);

  useEffect(() => {
    setSelectedFiscalYear(currentFiscalStartYear);
  }, [currentFiscalStartYear]);

  const availableFiscalYears = useMemo(() => {
    const yearSet = new Set<number>([
      currentFiscalStartYear,
      currentFiscalStartYear - 1,
    ]);
    for (const tx of transactions) {
      if (tx.month) yearSet.add(getFiscalYearStartForMonth(tx.month, safeStartMonth));
    }
    for (const a of alerts) {
      if (a.month) yearSet.add(getFiscalYearStartForMonth(a.month, safeStartMonth));
    }
    for (const r of reports) {
      if (r.month) yearSet.add(getFiscalYearStartForMonth(r.month, safeStartMonth));
    }
    return Array.from(yearSet).sort((a, b) => b - a);
  }, [currentFiscalStartYear, transactions, alerts, reports, safeStartMonth]);

  const liveReport: MonthlyReport = useMemo(() => {
    const snap = buildMonthlyReportSnapshot(
      'live',
      month,
      generatedBy,
      cards,
      transactions,
      alerts,
      departments
    );
    return {
      ...snap,
      id: 'live',
      title: `${formatMonthLabel(month)} Compliance & Salary Deduction Report`,
    };
  }, [month, generatedBy, cards, transactions, alerts, departments]);

  const annualReport: AnnualReportData = useMemo(
    () =>
      buildAnnualReportSnapshot(
        selectedFiscalYear,
        safeStartMonth,
        generatedBy,
        cards,
        transactions,
        alerts,
        departments
      ),
    [selectedFiscalYear, safeStartMonth, generatedBy, cards, transactions, alerts, departments]
  );

  const isLive = selectedId === 'live';

  const selected: MonthlyReport = useMemo(() => {
    if (selectedId === 'live') return liveReport;
    return reports.find((r) => r.id === selectedId) ?? liveReport;
  }, [selectedId, liveReport, reports]);

  const viewingArchived = selected.id !== 'live';

  const archivedIsStale = useMemo(() => {
    if (!viewingArchived || selected.month !== month) return false;
    return (
      selected.totalSpend !== liveReport.totalSpend ||
      selected.totalTransactions !== liveReport.totalTransactions ||
      selected.totalAlerts !== liveReport.totalAlerts ||
      selected.totalDeductions !== liveReport.totalDeductions ||
      selected.waivedDeductions !== liveReport.waivedDeductions
    );
  }, [viewingArchived, selected, month, liveReport]);

  const handleExportReportCsv = (report: MonthlyReport) => {
    downloadCsv(
      `compliance-report-${report.month}.csv`,
      [
        'Month',
        'Employee ID',
        'Employee Name',
        'Department',
        'Card Last4',
        'Monthly Spend',
        'Violations',
        'Monthly Salary',
        'Total Salary Deduction',
        'Salary Impact %',
        'Pending',
        'Approved',
        'Deducted',
        'Waived',
      ],
      report.employeeSummary.map((e) => [
        report.month,
        e.employeeId,
        e.cardholderName,
        e.department,
        e.last4,
        e.totalSpend.toFixed(2),
        e.violationCount,
        e.monthlySalary.toFixed(2),
        e.totalDeduction.toFixed(2),
        e.salaryImpactPct.toFixed(2),
        e.pendingAmount.toFixed(2),
        e.approvedAmount.toFixed(2),
        e.deductedAmount.toFixed(2),
        e.waivedAmount.toFixed(2),
      ])
    );
  };

  const handleExportAnnualPayrollCsv = (report: AnnualReportData) => {
    const fileSlug = report.label.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadCsv(
      `annual-compliance-report-${fileSlug}.csv`,
      [
        'Financial Year',
        'Period Start',
        'Period End',
        'Employee ID',
        'Employee Name',
        'Department',
        'Card Last4',
        'Annual Spend',
        'Violations',
        'Annual Base Salary',
        'Total Salary Deduction',
        '% of Annual Pay',
        'Pending',
        'Approved',
        'Deducted',
        'Waived',
      ],
      report.employeeSummary.map((e) => [
        report.label,
        report.startMonthStr,
        report.endMonthStr,
        e.employeeId,
        e.cardholderName,
        e.department,
        e.last4,
        e.totalSpend.toFixed(2),
        e.violationCount,
        e.annualSalary.toFixed(2),
        e.totalDeduction.toFixed(2),
        e.salaryImpactPct.toFixed(2),
        e.pendingAmount.toFixed(2),
        e.approvedAmount.toFixed(2),
        e.deductedAmount.toFixed(2),
        e.waivedAmount.toFixed(2),
      ])
    );
  };

  const handleExportAnnualMonthlyCsv = (report: AnnualReportData) => {
    const fileSlug = report.label.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadCsv(
      `annual-monthly-breakdown-${fileSlug}.csv`,
      [
        'Financial Year',
        'Month',
        'Month Label',
        'Total Spend',
        'Transactions',
        'Alerts',
        'Compliance Rate %',
        'Salary Deductions',
      ],
      report.monthlySummary.map((m) => [
        report.label,
        m.month,
        m.label,
        m.totalSpend.toFixed(2),
        m.txCount,
        m.alertCount,
        m.complianceRate.toFixed(2),
        m.totalDeductions.toFixed(2),
      ])
    );
  };

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-100">
            {reportMode === 'annual' ? 'Annual Compliance Reports' : 'Monthly Compliance Reports'}
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            {reportMode === 'annual'
              ? `Full 12-month roll-up aligned to your financial year starting in ${startMonthLabel} (change in Settings).`
              : 'Live report updates automatically as statements, audits, and salary deductions change. Save a snapshot to archive or finalize a month.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-white/[0.04] border border-white/[0.07] rounded-lg">
            <button
              type="button"
              onClick={() => setReportMode('monthly')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                reportMode === 'monthly'
                  ? 'bg-sky-400/15 text-sky-300 border-sky-400/25'
                  : 'text-slate-400 border-transparent hover:text-slate-200'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setReportMode('annual')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                reportMode === 'annual'
                  ? 'bg-sky-400/15 text-sky-300 border-sky-400/25'
                  : 'text-slate-400 border-transparent hover:text-slate-200'
              }`}
            >
              <CalendarRange className="w-3.5 h-3.5" />
              Annual
            </button>
          </div>

          {reportMode === 'monthly' && (
            <button
              onClick={onGenerateReport}
              disabled={busy}
              className="inline-flex items-center gap-2 px-4 py-2 obsidian-btn-primary text-sm rounded-lg cursor-pointer disabled:opacity-50"
            >
              <FileBarChart2 className="w-4 h-4" />
              Save {formatMonthLabel(month)} Snapshot
            </button>
          )}
        </div>
      </div>

      {reportMode === 'annual' ? (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          {/* Sidebar: Financial Years */}
          <div className="lg:col-span-1 space-y-3 no-print">
            <div className="text-xs font-medium text-slate-400 px-1">
              Financial Years ({startMonthLabel} Start)
            </div>
            <div className="space-y-2">
              {availableFiscalYears.map((fyYear) => {
                const active = fyYear === selectedFiscalYear;
                const fyLabel = formatFiscalYearLabel(fyYear, safeStartMonth);
                const fySpan = formatFiscalYearSpan(fyYear, safeStartMonth);
                const fyData = buildAnnualReportSnapshot(
                  fyYear,
                  safeStartMonth,
                  generatedBy,
                  cards,
                  transactions,
                  alerts
                );
                return (
                  <button
                    key={fyYear}
                    onClick={() => setSelectedFiscalYear(fyYear)}
                    className={`w-full text-left p-3.5 rounded-xl obsidian-panel transition-colors cursor-pointer ${
                      active ? '!border-sky-400/50 !bg-sky-400/[0.06]' : 'hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-100">{fyLabel}</span>
                      {fyYear === currentFiscalStartYear && (
                        <span className="text-[11px] font-medium text-emerald-400">Current</span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-400 font-mono tabular-nums">
                      {fySpan}
                    </div>
                    <div className="mt-1.5 text-xs font-mono text-slate-300 tabular-nums">
                      {formatCurrency(fyData.totalDeductions)} deductions
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      {fyData.totalTransactions} tx · {fyData.complianceRate.toFixed(1)}% compliant
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Annual Report Document */}
          <div className="lg:col-span-3 obsidian-panel rounded-xl p-8 print-container">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-6 border-b border-white/[0.08]">
              <div>
                <div className="text-xs text-slate-400 font-medium">
                  {companyName} · Annual Financial Year Statement ·{' '}
                  {formatFiscalYearSpan(annualReport.startYear, annualReport.startMonth)}
                </div>
                <h3 className="font-display text-xl font-semibold text-slate-50 mt-1">
                  {annualReport.title}
                </h3>
                <div className="text-xs text-slate-400 mt-1">
                  Prepared for {annualReport.generatedBy} · Cutoff Day {payrollCutoffDay}
                  {maxSalaryDeductionPct < 100 ? ` · Deduction Cap ${maxSalaryDeductionPct}%` : ''}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 no-print">
                <button
                  onClick={() => handleExportAnnualMonthlyCsv(annualReport)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium obsidian-btn-ghost rounded-lg cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  12-Month CSV
                </button>
                <button
                  onClick={() => handleExportAnnualPayrollCsv(annualReport)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs obsidian-btn-primary rounded-lg cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Annual Payroll CSV
                </button>
                <button
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium obsidian-btn-ghost rounded-lg cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print / PDF
                </button>
              </div>
            </div>

            {/* Annual Executive Summary */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 py-6 border-b border-white/[0.06]">
              <div>
                <div className="text-xs text-slate-400">Annual Spend</div>
                <div className="text-lg font-mono font-semibold text-slate-50 tabular-nums mt-0.5">
                  {formatCurrency(annualReport.totalSpend)}
                </div>
                <div className="text-[11px] text-slate-500">
                  {annualReport.totalTransactions} transactions
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Compliance Rate</div>
                <div className="text-lg font-mono font-semibold text-sky-300 tabular-nums mt-0.5">
                  {annualReport.complianceRate.toFixed(1)}%
                </div>
                <div className="text-[11px] text-slate-500">
                  {annualReport.totalCards} cards monitored
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Annual Breaches</div>
                <div className="text-lg font-mono font-semibold text-amber-400 tabular-nums mt-0.5">
                  {annualReport.totalAlerts}
                </div>
                <div className="text-[11px] text-slate-500">
                  {annualReport.uniqueEmployeesFlagged} employees flagged
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Annual Deductions</div>
                <div className="text-lg font-mono font-semibold text-red-400 tabular-nums mt-0.5">
                  {formatCurrency(annualReport.totalDeductions)}
                </div>
                <div className="text-[11px] text-slate-500">
                  {formatCurrency(annualReport.deductedAmount)} deducted ·{' '}
                  {formatCurrency(annualReport.waivedDeductions)} waived
                </div>
              </div>
            </div>

            {/* 1. 12-Month Breakdown */}
            <div className="pt-6">
              <h4 className="font-display text-sm font-semibold text-slate-100 mb-3">
                1. 12-Month Financial Year Breakdown
              </h4>
              <div className="overflow-x-auto border border-white/[0.07] rounded-lg">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-white/[0.025] text-left text-slate-400 border-b border-white/[0.07]">
                      <th className="py-2.5 px-4">Month</th>
                      <th className="py-2.5 px-3 text-right">Spend</th>
                      <th className="py-2.5 px-3 text-right">Tx</th>
                      <th className="py-2.5 px-3 text-right">Alerts</th>
                      <th className="py-2.5 px-3 text-right">Compliance</th>
                      <th className="py-2.5 px-4 text-right">Deductions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05] text-slate-300">
                    {annualReport.monthlySummary.map((row) => (
                      <tr key={row.month} className="hover:bg-white/[0.025]">
                        <td className="py-2.5 px-4 font-medium text-slate-100">{row.label}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {row.totalSpend > 0 ? formatCurrency(row.totalSpend) : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {row.txCount > 0 ? row.txCount : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {row.alertCount > 0 ? row.alertCount : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {row.txCount > 0 ? `${row.complianceRate.toFixed(1)}%` : '—'}
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right font-mono tabular-nums ${
                            row.totalDeductions > 0
                              ? 'font-semibold text-red-400'
                              : 'text-slate-600'
                          }`}
                        >
                          {row.totalDeductions > 0 ? formatCurrency(row.totalDeductions) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-white/[0.03] border-t border-white/[0.08] font-semibold text-slate-100">
                      <td className="py-2.5 px-4">Total ({annualReport.label})</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {formatCurrency(annualReport.totalSpend)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {annualReport.totalTransactions}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {annualReport.totalAlerts}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-sky-300">
                        {annualReport.complianceRate.toFixed(1)}%
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-red-400">
                        {formatCurrency(annualReport.totalDeductions)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* 2. Department Breakdown */}
            <div className="pt-8">
              <h4 className="font-display text-sm font-semibold text-slate-100 mb-3">
                2. Annual Department Breakdown
              </h4>
              <div className="overflow-x-auto border border-white/[0.07] rounded-lg">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-white/[0.025] text-left text-slate-400 border-b border-white/[0.07]">
                      <th className="py-2.5 px-4">Department</th>
                      <th className="py-2.5 px-3 text-right">Cards</th>
                      <th className="py-2.5 px-3 text-right">Spend</th>
                      <th className="py-2.5 px-3 text-right">Tx</th>
                      <th className="py-2.5 px-3 text-right">Alerts</th>
                      <th className="py-2.5 px-3 text-right">Compliance</th>
                      <th className="py-2.5 px-4 text-right">Deductions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05] text-slate-300">
                    {annualReport.departmentSummary.map((d) => (
                      <tr key={d.department} className="hover:bg-white/[0.025]">
                        <td className="py-2.5 px-4 font-medium text-slate-100">{d.department}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{d.cardCount}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {formatCurrency(d.totalSpend)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{d.txCount}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{d.alertCount}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {d.complianceRate.toFixed(1)}%
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-semibold text-red-400 tabular-nums">
                          {formatCurrency(d.totalDeduction)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* 3. Annual Employee Deduction Schedule */}
            <div className="pt-8">
              <h4 className="font-display text-sm font-semibold text-slate-100 mb-3">
                3. Annual Employee Salary Deduction Schedule
              </h4>
              {annualReport.employeeSummary.length === 0 ? (
                <div className="text-xs text-slate-400 border border-white/[0.07] rounded-lg p-6 text-center">
                  No card spending or violations recorded for {annualReport.label} yet.
                </div>
              ) : (
                <div className="overflow-x-auto border border-white/[0.07] rounded-lg">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-white/[0.025] text-left text-slate-400 border-b border-white/[0.07]">
                        <th className="py-2.5 px-4">Employee</th>
                        <th className="py-2.5 px-3">Dept</th>
                        <th className="py-2.5 px-3 text-right">Annual Spend</th>
                        <th className="py-2.5 px-3 text-right">Violations</th>
                        <th className="py-2.5 px-3 text-right">Annual Salary</th>
                        <th className="py-2.5 px-3 text-right">Pending</th>
                        <th className="py-2.5 px-3 text-right">Approved</th>
                        <th className="py-2.5 px-3 text-right">Deducted</th>
                        <th className="py-2.5 px-3 text-right">Total Deduction</th>
                        <th className="py-2.5 px-4 text-right">% of Pay</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05] text-slate-300">
                      {annualReport.employeeSummary.map((emp) => (
                        <tr key={emp.cardId} className="hover:bg-white/[0.025]">
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            {onInspectCard ? (
                              <button
                                type="button"
                                onClick={() => onInspectCard(emp.cardId)}
                                className="font-medium text-slate-100 hover:text-sky-300 transition-colors cursor-pointer"
                              >
                                {emp.cardholderName}
                              </button>
                            ) : (
                              <span className="font-medium text-slate-100">{emp.cardholderName}</span>
                            )}
                            <span className="text-slate-500 font-mono ml-1.5">
                              •••• {emp.last4}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-slate-400">{emp.department}</td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            {formatCurrency(emp.totalSpend)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            {emp.violationCount}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            {formatCurrency(emp.annualSalary)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-400">
                            {emp.pendingAmount > 0 ? formatCurrency(emp.pendingAmount) : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-sky-300">
                            {emp.approvedAmount > 0 ? formatCurrency(emp.approvedAmount) : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-400">
                            {emp.deductedAmount > 0 ? formatCurrency(emp.deductedAmount) : '—'}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                              emp.totalDeduction > 0
                                ? 'font-semibold text-red-400'
                                : 'text-slate-600'
                            }`}
                          >
                            {emp.totalDeduction > 0
                              ? `-${formatCurrency(emp.totalDeduction)}`
                              : '—'}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-400">
                            {emp.salaryImpactPct > 0
                              ? `${emp.salaryImpactPct.toFixed(2)}%`
                              : '0.00%'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          {/* Sidebar: Live Report + Archived Snapshots */}
          <div className="lg:col-span-1 space-y-4 no-print">
            <div>
              <div className="text-xs font-medium text-slate-400 px-1 mb-2">
                Current Cycle
              </div>
              <button
                onClick={() => setSelectedId('live')}
                className={`w-full text-left p-3.5 rounded-xl obsidian-panel transition-colors cursor-pointer ${
                  isLive ? '!border-sky-400/50 !bg-sky-400/[0.06]' : 'hover:border-white/20'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-100">
                    {formatMonthLabel(month)}
                  </span>
                  <span className="text-[11px] font-medium text-emerald-400">
                    Live
                  </span>
                </div>
                <div className="mt-1.5 text-xs font-mono text-slate-300 tabular-nums">
                  {formatCurrency(liveReport.totalDeductions)} deductions
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500">
                  {liveReport.totalAlerts} alerts · {liveReport.complianceRate.toFixed(1)}% compliant
                </div>
              </button>
            </div>

            <div>
              <div className="text-xs font-medium text-slate-400 px-1 mb-2">
                Archived Snapshots ({reports.length})
              </div>
              {reports.length === 0 ? (
                <div className="text-xs text-slate-500 px-1">
                  No snapshots saved yet.
                </div>
              ) : (
                <div className="space-y-2">
                  {reports.map((r) => {
                    const active = selected.id === r.id;
                    return (
                      <button
                        key={r.id}
                        onClick={() => setSelectedId(r.id)}
                        className={`w-full text-left p-3.5 rounded-xl obsidian-panel transition-colors cursor-pointer ${
                          active ? '!border-sky-400/50 !bg-sky-400/[0.06]' : 'hover:border-white/20'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-slate-100">
                            {formatMonthLabel(r.month)}
                          </span>
                          <span
                            className={`text-[11px] font-medium capitalize ${
                              r.status === 'finalized' ? 'text-emerald-400' : 'text-amber-400'
                            }`}
                          >
                            {r.status}
                          </span>
                        </div>
                        <div className="mt-1.5 text-xs font-mono text-slate-300 tabular-nums">
                          {formatCurrency(r.totalDeductions)} deductions
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          {r.totalAlerts} alerts · {r.complianceRate.toFixed(1)}% compliant
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Report Document Preview */}
          <div className="lg:col-span-3 obsidian-panel rounded-xl p-8 print-container">
            {viewingArchived && archivedIsStale && selected.status === 'draft' && (
              <div className="mb-5 px-4 py-2.5 bg-amber-500/10 border border-amber-500/25 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200 no-print">
                <span>
                  This saved draft snapshot is older than your latest {formatMonthLabel(month)} changes.
                </span>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setSelectedId('live')}
                    className="font-medium underline underline-offset-2 cursor-pointer hover:text-amber-100"
                  >
                    View live
                  </button>
                  <button
                    onClick={() => onRefreshDraftReport(selected)}
                    disabled={busy}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-400 text-[#0B101B] font-semibold rounded-md hover:bg-amber-300 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3 h-3 ${busy ? 'animate-spin' : ''}`} />
                    Update snapshot
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-start justify-between gap-4 pb-6 border-b border-white/[0.08]">
              <div>
                <div className="text-xs text-slate-400 font-medium">
                  {companyName} · Monthly Compliance &amp; Payroll Statement · Cutoff Day {payrollCutoffDay}
                  {maxSalaryDeductionPct < 100 ? ` · Deduction Cap ${maxSalaryDeductionPct}%` : ''}
                </div>
                <h3 className="font-display text-xl font-semibold text-slate-50 mt-1">
                  {selected.title}
                </h3>
                <div className="text-xs text-slate-400 mt-1">
                  {viewingArchived ? (
                    <>
                      Saved by {selected.generatedBy} · Status:{' '}
                      <span
                        className={`font-medium capitalize ${
                          selected.status === 'finalized' ? 'text-emerald-400' : 'text-amber-400'
                        }`}
                      >
                        {selected.status}
                      </span>
                    </>
                  ) : (
                    <>
                      Live report · Automatically reflects latest statements, rule audits, and salary deductions
                    </>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 no-print">
                <button
                  onClick={() => handleExportReportCsv(selected)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium obsidian-btn-ghost rounded-lg cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  CSV
                </button>
                <button
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium obsidian-btn-ghost rounded-lg cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print / PDF
                </button>
                {viewingArchived && selected.status === 'draft' && (
                  <>
                    <button
                      onClick={() => onRefreshDraftReport(selected)}
                      disabled={busy}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium obsidian-btn-ghost rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                      Sync
                    </button>
                    <button
                      onClick={() => onFinalizeReport(selected.id)}
                      disabled={busy}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs obsidian-btn-primary rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      Finalize
                    </button>
                  </>
                )}
                {viewingArchived && (
                  <button
                    onClick={async () => {
                      await onDeleteReport(selected.id);
                      setSelectedId('live');
                    }}
                    disabled={busy}
                    title="Delete report"
                    className="p-1.5 text-slate-500 hover:text-red-400 hover:bg-red-500/10 rounded-md cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Executive Summary */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 py-6 border-b border-white/[0.06]">
              <div>
                <div className="text-xs text-slate-400">Total Spend</div>
                <div className="text-lg font-mono font-semibold text-slate-50 tabular-nums mt-0.5">
                  {formatCurrency(selected.totalSpend)}
                </div>
                <div className="text-[11px] text-slate-500">{selected.totalTransactions} transactions</div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Compliance Rate</div>
                <div className="text-lg font-mono font-semibold text-sky-300 tabular-nums mt-0.5">
                  {selected.complianceRate.toFixed(1)}%
                </div>
                <div className="text-[11px] text-slate-500">{selected.totalCards} cards monitored</div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Total Breaches</div>
                <div className="text-lg font-mono font-semibold text-amber-400 tabular-nums mt-0.5">
                  {selected.totalAlerts}
                </div>
                <div className="text-[11px] text-slate-500">{selected.uniqueEmployeesFlagged} employees flagged</div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Payroll Deductions</div>
                <div className="text-lg font-mono font-semibold text-red-400 tabular-nums mt-0.5">
                  {formatCurrency(selected.totalDeductions)}
                </div>
                <div className="text-[11px] text-slate-500">
                  {formatCurrency(selected.waivedDeductions)} waived
                </div>
              </div>
            </div>

            {/* Department Breakdown */}
            <div className="pt-6">
              <h4 className="font-display text-sm font-semibold text-slate-100 mb-3">
                1. Department Breakdown
              </h4>
              <div className="overflow-x-auto border border-white/[0.07] rounded-lg">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-white/[0.025] text-left text-slate-400 border-b border-white/[0.07]">
                      <th className="py-2.5 px-4">Department</th>
                      <th className="py-2.5 px-3 text-right">Cards</th>
                      <th className="py-2.5 px-3 text-right">Spend</th>
                      <th className="py-2.5 px-3 text-right">Tx</th>
                      <th className="py-2.5 px-3 text-right">Alerts</th>
                      <th className="py-2.5 px-3 text-right">Compliance</th>
                      <th className="py-2.5 px-4 text-right">Deductions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05] text-slate-300">
                    {selected.departmentSummary.map((d) => (
                      <tr key={d.department} className="hover:bg-white/[0.025]">
                        <td className="py-2.5 px-4 font-medium text-slate-100">{d.department}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{d.cardCount}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatCurrency(d.totalSpend)}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{d.txCount}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{d.alertCount}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{d.complianceRate.toFixed(1)}%</td>
                        <td className="py-2.5 px-4 text-right font-mono font-semibold text-red-400 tabular-nums">
                          {formatCurrency(d.totalDeduction)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Employee Payroll Deduction Schedule */}
            <div className="pt-8">
              <h4 className="font-display text-sm font-semibold text-slate-100 mb-3">
                2. Employee Salary Deduction Schedule
              </h4>
              {selected.employeeSummary.length === 0 ? (
                <div className="text-xs text-slate-400 border border-white/[0.07] rounded-lg p-6 text-center">
                  No card spending or violations recorded for {formatMonthLabel(selected.month)} yet.
                </div>
              ) : (
                <div className="overflow-x-auto border border-white/[0.07] rounded-lg">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-white/[0.025] text-left text-slate-400 border-b border-white/[0.07]">
                        <th className="py-2.5 px-4">Employee</th>
                        <th className="py-2.5 px-3">Dept</th>
                        <th className="py-2.5 px-3 text-right">Spend</th>
                        <th className="py-2.5 px-3 text-right">Violations</th>
                        <th className="py-2.5 px-3 text-right">Salary</th>
                        <th className="py-2.5 px-3 text-right">Deduction</th>
                        <th className="py-2.5 px-4 text-right">% of Pay</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05] text-slate-300">
                      {selected.employeeSummary.map((emp) => (
                        <tr key={emp.cardId} className="hover:bg-white/[0.025]">
                          <td className="py-2.5 px-4">
                            {onInspectCard ? (
                              <button
                                type="button"
                                onClick={() => onInspectCard(emp.cardId)}
                                className="font-medium text-slate-100 hover:text-sky-300 transition-colors cursor-pointer"
                              >
                                {emp.cardholderName}
                              </button>
                            ) : (
                              <span className="font-medium text-slate-100">{emp.cardholderName}</span>
                            )}
                            <span className="text-slate-500 font-mono ml-1.5">•••• {emp.last4}</span>
                          </td>
                          <td className="py-2.5 px-3 text-slate-400">{emp.department}</td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatCurrency(emp.totalSpend)}</td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">{emp.violationCount}</td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatCurrency(emp.monthlySalary)}</td>
                          <td className={`py-2.5 px-3 text-right font-mono tabular-nums ${emp.totalDeduction > 0 ? 'font-semibold text-red-400' : 'text-slate-600'}`}>
                            {emp.totalDeduction > 0 ? `-${formatCurrency(emp.totalDeduction)}` : '—'}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-400">
                            {emp.salaryImpactPct > 0 ? `${emp.salaryImpactPct.toFixed(1)}%` : '0.0%'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
