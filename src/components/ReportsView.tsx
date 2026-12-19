import React, { useMemo, useState } from 'react';
import {
  Download,
  FileBarChart2,
  Lock,
  Printer,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  CardTransaction,
  ComplianceAlert,
  CorporateCard,
  MonthlyReport,
} from '../types';
import {
  buildMonthlyReportSnapshot,
  downloadCsv,
  formatCurrency,
  formatMonthLabel,
} from '../lib/complianceEngine';

interface Props {
  month: string;
  generatedBy: string;
  companyName?: string;
  payrollCutoffDay?: number;
  maxSalaryDeductionPct?: number;
  cards: CorporateCard[];
  transactions: CardTransaction[];
  alerts: ComplianceAlert[];
  reports: MonthlyReport[];
  onGenerateReport: () => Promise<void>;
  onRefreshDraftReport: (report: MonthlyReport) => Promise<void>;
  onFinalizeReport: (reportId: string) => Promise<void>;
  onDeleteReport: (reportId: string) => Promise<void>;
  busy: boolean;
}

export const ReportsView: React.FC<Props> = ({
  month,
  generatedBy,
  companyName = 'CardGuard Ledger',
  payrollCutoffDay = 25,
  maxSalaryDeductionPct = 100,
  cards,
  transactions,
  alerts,
  reports,
  onGenerateReport,
  onRefreshDraftReport,
  onFinalizeReport,
  onDeleteReport,
  busy,
}) => {
  const [selectedId, setSelectedId] = useState<string>('live');

  const liveReport: MonthlyReport = useMemo(() => {
    const snap = buildMonthlyReportSnapshot(
      'live',
      month,
      generatedBy,
      cards,
      transactions,
      alerts
    );
    return {
      ...snap,
      id: 'live',
      title: `${formatMonthLabel(month)} Compliance & Salary Deduction Report`,
    };
  }, [month, generatedBy, cards, transactions, alerts]);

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

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Monthly Compliance Reports
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Live report updates automatically as statements, audits, and salary deductions change. Save a snapshot to archive or finalize a month.
          </p>
        </div>

        <button
          onClick={onGenerateReport}
          disabled={busy}
          className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 cursor-pointer disabled:opacity-50"
        >
          <FileBarChart2 className="w-4 h-4" />
          Save {formatMonthLabel(month)} Snapshot
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Sidebar: Live Report + Archived Snapshots */}
        <div className="lg:col-span-1 space-y-4 no-print">
          <div>
            <div className="text-xs font-medium text-slate-500 px-1 mb-2">
              Current Cycle
            </div>
            <button
              onClick={() => setSelectedId('live')}
              className={`w-full text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                isLive
                  ? 'bg-white border-slate-900'
                  : 'bg-white border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-900">
                  {formatMonthLabel(month)}
                </span>
                <span className="text-[11px] font-medium text-emerald-700">
                  Live
                </span>
              </div>
              <div className="mt-1.5 text-xs font-mono text-slate-600 tabular-nums">
                {formatCurrency(liveReport.totalDeductions)} deductions
              </div>
              <div className="mt-0.5 text-[11px] text-slate-400">
                {liveReport.totalAlerts} alerts · {liveReport.complianceRate.toFixed(1)}% compliant
              </div>
            </button>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-500 px-1 mb-2">
              Archived Snapshots ({reports.length})
            </div>
            {reports.length === 0 ? (
              <div className="text-xs text-slate-400 px-1">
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
                      className={`w-full text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                        active
                          ? 'bg-white border-slate-900'
                          : 'bg-white border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          {formatMonthLabel(r.month)}
                        </span>
                        <span
                          className={`text-[11px] font-medium capitalize ${
                            r.status === 'finalized' ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {r.status}
                        </span>
                      </div>
                      <div className="mt-1.5 text-xs font-mono text-slate-600 tabular-nums">
                        {formatCurrency(r.totalDeductions)} deductions
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-400">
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
        <div className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-8 print-container">
          {viewingArchived && archivedIsStale && selected.status === 'draft' && (
            <div className="mb-5 px-4 py-2.5 bg-amber-50 border border-amber-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 no-print">
              <span>
                This saved draft snapshot is older than your latest {formatMonthLabel(month)} changes.
              </span>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setSelectedId('live')}
                  className="font-medium underline underline-offset-2 cursor-pointer"
                >
                  View live
                </button>
                <button
                  onClick={() => onRefreshDraftReport(selected)}
                  disabled={busy}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-900 text-white font-medium rounded-md hover:bg-amber-800 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${busy ? 'animate-spin' : ''}`} />
                  Update snapshot
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-start justify-between gap-4 pb-6 border-b border-slate-200">
            <div>
              <div className="text-xs text-slate-500 font-medium">
                {companyName} · Monthly Compliance &amp; Payroll Statement · Cutoff Day {payrollCutoffDay}
                {maxSalaryDeductionPct < 100 ? ` · Deduction Cap ${maxSalaryDeductionPct}%` : ''}
              </div>
              <h3 className="text-xl font-semibold text-slate-900 mt-1">
                {selected.title}
              </h3>
              <div className="text-xs text-slate-500 mt-1">
                {viewingArchived ? (
                  <>
                    Saved by {selected.generatedBy} · Status:{' '}
                    <span
                      className={`font-medium capitalize ${
                        selected.status === 'finalized' ? 'text-emerald-700' : 'text-amber-700'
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
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </button>
              <button
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print / PDF
              </button>
              {viewingArchived && selected.status === 'draft' && (
                <>
                  <button
                    onClick={() => onRefreshDraftReport(selected)}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                    Sync
                  </button>
                  <button
                    onClick={() => onFinalizeReport(selected.id)}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer disabled:opacity-50"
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
                  className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Executive Summary */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 py-6 border-b border-slate-100">
            <div>
              <div className="text-xs text-slate-500">Total Spend</div>
              <div className="text-lg font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                {formatCurrency(selected.totalSpend)}
              </div>
              <div className="text-[11px] text-slate-500">{selected.totalTransactions} transactions</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Compliance Rate</div>
              <div className="text-lg font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                {selected.complianceRate.toFixed(1)}%
              </div>
              <div className="text-[11px] text-slate-500">{selected.totalCards} cards monitored</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Total Breaches</div>
              <div className="text-lg font-mono font-semibold text-amber-700 tabular-nums mt-0.5">
                {selected.totalAlerts}
              </div>
              <div className="text-[11px] text-slate-500">{selected.uniqueEmployeesFlagged} employees flagged</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Payroll Deductions</div>
              <div className="text-lg font-mono font-semibold text-red-700 tabular-nums mt-0.5">
                {formatCurrency(selected.totalDeductions)}
              </div>
              <div className="text-[11px] text-slate-500">
                {formatCurrency(selected.waivedDeductions)} waived
              </div>
            </div>
          </div>

          {/* Department Breakdown */}
          <div className="pt-6">
            <h4 className="text-sm font-semibold text-slate-900 mb-3">
              1. Department Breakdown
            </h4>
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 text-left text-slate-500 border-b border-slate-200">
                    <th className="py-2.5 px-4">Department</th>
                    <th className="py-2.5 px-3 text-right">Cards</th>
                    <th className="py-2.5 px-3 text-right">Spend</th>
                    <th className="py-2.5 px-3 text-right">Tx</th>
                    <th className="py-2.5 px-3 text-right">Alerts</th>
                    <th className="py-2.5 px-3 text-right">Compliance</th>
                    <th className="py-2.5 px-4 text-right">Deductions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selected.departmentSummary.map((d) => (
                    <tr key={d.department}>
                      <td className="py-2.5 px-4 font-medium text-slate-900">{d.department}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{d.cardCount}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatCurrency(d.totalSpend)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{d.txCount}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{d.alertCount}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{d.complianceRate.toFixed(1)}%</td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold text-red-700 tabular-nums">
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
            <h4 className="text-sm font-semibold text-slate-900 mb-3">
              2. Employee Salary Deduction Schedule
            </h4>
            {selected.employeeSummary.length === 0 ? (
              <div className="text-xs text-slate-500 border border-slate-200 rounded-lg p-6 text-center">
                No card spending or violations recorded for {formatMonthLabel(selected.month)} yet.
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 text-left text-slate-500 border-b border-slate-200">
                      <th className="py-2.5 px-4">Employee</th>
                      <th className="py-2.5 px-3">Dept</th>
                      <th className="py-2.5 px-3 text-right">Spend</th>
                      <th className="py-2.5 px-3 text-right">Violations</th>
                      <th className="py-2.5 px-3 text-right">Salary</th>
                      <th className="py-2.5 px-3 text-right">Deduction</th>
                      <th className="py-2.5 px-4 text-right">% of Pay</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selected.employeeSummary.map((emp) => (
                      <tr key={emp.cardId}>
                        <td className="py-2.5 px-4">
                          <span className="font-medium text-slate-900">{emp.cardholderName}</span>
                          <span className="text-slate-400 font-mono ml-1.5">•••• {emp.last4}</span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">{emp.department}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatCurrency(emp.totalSpend)}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{emp.violationCount}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatCurrency(emp.monthlySalary)}</td>
                        <td className={`py-2.5 px-3 text-right font-mono tabular-nums ${emp.totalDeduction > 0 ? 'font-semibold text-red-700' : 'text-slate-400'}`}>
                          {emp.totalDeduction > 0 ? `-${formatCurrency(emp.totalDeduction)}` : '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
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
    </div>
  );
};
