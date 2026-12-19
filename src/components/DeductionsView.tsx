import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCheck,
  Download,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  AlertStatus,
  CardTransaction,
  ComplianceAlert,
  CorporateCard,
  Department,
} from '../types';
import { downloadCsv, formatCurrency, formatMonthLabel, roundMoney } from '../lib/complianceEngine';

interface Props {
  month: string;
  departments: string[];
  cards: CorporateCard[];
  transactions: CardTransaction[];
  alerts: ComplianceAlert[];
  onUpdateAlert: (
    alert: ComplianceAlert,
    status: AlertStatus,
    note: string,
    deductionAmount?: number
  ) => Promise<void>;
  onBulkUpdateAlerts: (alerts: ComplianceAlert[], status: AlertStatus, note: string) => Promise<void>;
  onRunAudit: () => Promise<void>;
  maxSalaryDeductionPct?: number;
  payrollCutoffDay?: number;
  busy: boolean;
}

export const DeductionsView: React.FC<Props> = ({
  month,
  departments,
  cards,
  transactions,
  alerts,
  onUpdateAlert,
  onBulkUpdateAlerts,
  onRunAudit,
  maxSalaryDeductionPct = 100,
  payrollCutoffDay = 25,
  busy,
}) => {
  const [tab, setTab] = useState<'payroll' | 'alerts'>('payroll');
  const [deptFilter, setDeptFilter] = useState<'All' | Department>('All');
  const [statusFilter, setStatusFilter] = useState<'all' | AlertStatus>('all');
  const [activeAlert, setActiveAlert] = useState<ComplianceAlert | null>(null);
  const [modalStatus, setModalStatus] = useState<AlertStatus>('approved');
  const [modalNote, setModalNote] = useState('');
  const [modalAmount, setModalAmount] = useState('');

  const monthAlerts = useMemo(
    () => alerts.filter((a) => a.month === month),
    [alerts, month]
  );

  const filteredAlerts = useMemo(() => {
    return monthAlerts.filter((a) => {
      if (deptFilter !== 'All' && a.department !== deptFilter) return false;
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      return true;
    });
  }, [monthAlerts, deptFilter, statusFilter]);

  const payrollRows = useMemo(() => {
    const cardMap = new Map(cards.map((c) => [c.id, c]));
    const spendByCard = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.month !== month || tx.parentTransactionId) continue;
      spendByCard.set(tx.cardId, roundMoney((spendByCard.get(tx.cardId) ?? 0) + tx.amount));
    }

    const grouped = new Map<
      string,
      {
        card: CorporateCard;
        totalSpend: number;
        violationCount: number;
        pending: number;
        approved: number;
        deducted: number;
        waived: number;
        totalDeduction: number;
        alerts: ComplianceAlert[];
      }
    >();

    for (const a of monthAlerts) {
      if (deptFilter !== 'All' && a.department !== deptFilter) continue;
      const card = cardMap.get(a.cardId);
      if (!card) continue;
      const entry = grouped.get(a.cardId) ?? {
        card,
        totalSpend: spendByCard.get(a.cardId) ?? 0,
        violationCount: 0,
        pending: 0,
        approved: 0,
        deducted: 0,
        waived: 0,
        totalDeduction: 0,
        alerts: [],
      };
      entry.alerts.push(a);
      if (a.status === 'pending') {
        entry.pending = roundMoney(entry.pending + a.deductionAmount);
        entry.violationCount += 1;
      } else if (a.status === 'approved') {
        entry.approved = roundMoney(entry.approved + a.deductionAmount);
        entry.violationCount += 1;
      } else if (a.status === 'deducted') {
        entry.deducted = roundMoney(entry.deducted + a.deductionAmount);
        entry.violationCount += 1;
      } else {
        entry.waived = roundMoney(entry.waived + a.deductionAmount);
      }
      entry.totalDeduction = roundMoney(entry.pending + entry.approved + entry.deducted);
      grouped.set(a.cardId, entry);
    }

    return Array.from(grouped.values()).sort((a, b) => b.totalDeduction - a.totalDeduction);
  }, [cards, transactions, monthAlerts, month, deptFilter]);

  const totals = useMemo(() => {
    const pending = roundMoney(
      monthAlerts.filter((a) => a.status === 'pending').reduce((s, a) => s + a.deductionAmount, 0)
    );
    const approved = roundMoney(
      monthAlerts.filter((a) => a.status === 'approved').reduce((s, a) => s + a.deductionAmount, 0)
    );
    const deducted = roundMoney(
      monthAlerts.filter((a) => a.status === 'deducted').reduce((s, a) => s + a.deductionAmount, 0)
    );
    const waived = roundMoney(
      monthAlerts.filter((a) => a.status === 'waived').reduce((s, a) => s + a.deductionAmount, 0)
    );
    return { pending, approved, deducted, waived, net: roundMoney(pending + approved + deducted) };
  }, [monthAlerts]);

  const openActionModal = (alert: ComplianceAlert, target: AlertStatus) => {
    setActiveAlert(alert);
    setModalStatus(target);
    setModalNote(alert.resolutionNote || '');
    setModalAmount(String(alert.deductionAmount));
  };

  const handleConfirmModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAlert) return;
    await onUpdateAlert(
      activeAlert,
      modalStatus,
      modalNote.trim(),
      Number(modalAmount)
    );
    setActiveAlert(null);
  };

  const getEffectiveDeduction = (salary: number, rawDeduction: number) => {
    if (maxSalaryDeductionPct >= 100 || salary <= 0) {
      return { effective: rawDeduction, carryover: 0, isCapped: false };
    }
    const maxAllowed = roundMoney(salary * (maxSalaryDeductionPct / 100));
    if (rawDeduction <= maxAllowed) {
      return { effective: rawDeduction, carryover: 0, isCapped: false };
    }
    return {
      effective: maxAllowed,
      carryover: roundMoney(rawDeduction - maxAllowed),
      isCapped: true,
    };
  };

  const handleExportPayroll = () => {
    downloadCsv(
      `payroll-deductions-${month}.csv`,
      [
        'Payroll Month',
        'Cutoff Day',
        'Employee ID',
        'Employee Name',
        'Department',
        'Card Last4',
        'Monthly Salary',
        'Violations',
        'Pending Deduction',
        'Approved Deduction',
        'Already Deducted',
        'Waived',
        'Raw Violation Total',
        `Payroll Deduction (Cap ${maxSalaryDeductionPct}%)`,
        'Carryover Next Month',
        'Net Salary After Deduction',
        'Salary Impact %',
      ],
      payrollRows.map((row) => {
        const capInfo = getEffectiveDeduction(row.card.monthlySalary, row.totalDeduction);
        const netSalary = Math.max(0, roundMoney(row.card.monthlySalary - capInfo.effective));
        const pct =
          row.card.monthlySalary > 0
            ? ((capInfo.effective / row.card.monthlySalary) * 100).toFixed(2)
            : '0.00';
        return [
          month,
          payrollCutoffDay,
          row.card.employeeId,
          row.card.cardholderName,
          row.card.department,
          row.card.last4,
          row.card.monthlySalary.toFixed(2),
          row.violationCount,
          row.pending.toFixed(2),
          row.approved.toFixed(2),
          row.deducted.toFixed(2),
          row.waived.toFixed(2),
          row.totalDeduction.toFixed(2),
          capInfo.effective.toFixed(2),
          capInfo.carryover.toFixed(2),
          netSalary.toFixed(2),
          pct,
        ];
      })
    );
  };

  const pendingAlerts = monthAlerts.filter((a) => a.status === 'pending');
  const approvedAlerts = monthAlerts.filter((a) => a.status === 'approved');

  return (
    <div className="space-y-5">
      {/* Totals Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="obsidian-panel rounded-xl p-4">
          <div className="text-xs text-slate-400 font-medium">Pending Review</div>
          <div className="mt-1.5 text-xl font-mono font-semibold text-amber-400 tabular-nums">
            {formatCurrency(totals.pending)}
          </div>
          <div className="mt-1 text-xs text-slate-500">{pendingAlerts.length} alerts</div>
        </div>
        <div className="obsidian-panel rounded-xl p-4">
          <div className="text-xs text-slate-400 font-medium">Approved for Payroll</div>
          <div className="mt-1.5 text-xl font-mono font-semibold text-sky-300 tabular-nums">
            {formatCurrency(totals.approved)}
          </div>
          <div className="mt-1 text-xs text-slate-500">{approvedAlerts.length} ready to deduct</div>
        </div>
        <div className="obsidian-panel rounded-xl p-4">
          <div className="text-xs text-slate-400 font-medium">Deducted from Salaries</div>
          <div className="mt-1.5 text-xl font-mono font-semibold text-emerald-400 tabular-nums">
            {formatCurrency(totals.deducted)}
          </div>
          <div className="mt-1 text-xs text-slate-500">Locked for {formatMonthLabel(month)}</div>
        </div>
        <div className="obsidian-panel rounded-xl p-4">
          <div className="text-xs text-slate-400 font-medium">Waived Violations</div>
          <div className="mt-1.5 text-xl font-mono font-semibold text-slate-400 tabular-nums">
            {formatCurrency(totals.waived)}
          </div>
          <div className="mt-1 text-xs text-slate-500">Net deduction: {formatCurrency(totals.net)}</div>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-white/[0.04] border border-white/[0.07] rounded-lg">
            <button
              onClick={() => setTab('payroll')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border cursor-pointer transition-colors ${
                tab === 'payroll'
                  ? 'bg-sky-400/15 text-sky-300 border-sky-400/25'
                  : 'text-slate-400 border-transparent hover:text-slate-200'
              }`}
            >
              Employee Payroll Summary ({payrollRows.length})
            </button>
            <button
              onClick={() => setTab('alerts')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border cursor-pointer transition-colors ${
                tab === 'alerts'
                  ? 'bg-sky-400/15 text-sky-300 border-sky-400/25'
                  : 'text-slate-400 border-transparent hover:text-slate-200'
              }`}
            >
              All Alerts ({filteredAlerts.length})
            </button>
          </div>

          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value as 'All' | Department)}
            className="px-3 py-2 text-xs font-medium obsidian-input rounded-lg"
          >
            <option value="All">All Departments</option>
            {departments.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>

          {tab === 'alerts' && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | AlertStatus)}
              className="px-3 py-2 text-xs font-medium obsidian-input rounded-lg"
            >
              <option value="all">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="deducted">Deducted</option>
              <option value="waived">Waived</option>
            </select>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={onRunAudit}
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium obsidian-btn-ghost rounded-lg cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            Re-run Audit
          </button>
          {pendingAlerts.length > 0 && (
            <button
              onClick={() =>
                onBulkUpdateAlerts(pendingAlerts, 'approved', `Batch approved for ${month} payroll`)
              }
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium obsidian-btn-ghost rounded-lg cursor-pointer disabled:opacity-50"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              Approve All Pending
            </button>
          )}
          {approvedAlerts.length > 0 && (
            <button
              onClick={() =>
                onBulkUpdateAlerts(approvedAlerts, 'deducted', `Deducted in ${month} payroll run`)
              }
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs obsidian-btn-primary rounded-lg cursor-pointer disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              Mark Approved as Deducted
            </button>
          )}
          <button
            onClick={handleExportPayroll}
            disabled={payrollRows.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium obsidian-btn-ghost rounded-lg cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export Payroll CSV
          </button>
        </div>
      </div>

      {/* Table Content */}
      {monthAlerts.length === 0 ? (
        <div className="obsidian-panel rounded-xl p-12 text-center">
          <ShieldCheck className="w-9 h-9 text-emerald-400 mx-auto mb-3" />
          <h3 className="font-display text-base font-semibold text-slate-100">
            No salary deductions for {formatMonthLabel(month)}
          </h3>
          <p className="text-sm text-slate-400 mt-1 max-w-md mx-auto">
            Click &ldquo;Re-run Audit&rdquo; to evaluate every logged card transaction against your active department policy rules.
          </p>
        </div>
      ) : tab === 'payroll' ? (
        <div className="obsidian-panel rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-white/[0.025] text-left text-xs font-medium text-slate-400 border-b border-white/[0.07]">
                  <th className="py-3 px-5">Employee</th>
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4 text-right">Monthly Salary</th>
                  <th className="py-3 px-4 text-right">Breaches</th>
                  <th className="py-3 px-4 text-right">Pending</th>
                  <th className="py-3 px-4 text-right">Approved</th>
                  <th className="py-3 px-4 text-right">Deducted</th>
                  <th className="py-3 px-4 text-right">Total Deduction</th>
                  <th className="py-3 px-5 text-right">Net Salary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {payrollRows.map((row) => {
                  const capInfo = getEffectiveDeduction(row.card.monthlySalary, row.totalDeduction);
                  const pct =
                    row.card.monthlySalary > 0
                      ? (capInfo.effective / row.card.monthlySalary) * 100
                      : 0;
                  const netSalary = Math.max(0, roundMoney(row.card.monthlySalary - capInfo.effective));
                  return (
                    <tr key={row.card.id} className="hover:bg-white/[0.03] transition-colors">
                      <td className="py-3 px-5">
                        <div className="font-medium text-slate-100">{row.card.cardholderName}</div>
                        <div className="text-xs font-mono text-slate-500">
                          {row.card.employeeId} · •••• {row.card.last4}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-300">{row.card.department}</td>
                      <td className="py-3 px-4 text-right font-mono text-slate-300 tabular-nums">
                        {formatCurrency(row.card.monthlySalary)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-slate-100 tabular-nums">
                        {row.violationCount}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-amber-400 tabular-nums">
                        {row.pending > 0 ? formatCurrency(row.pending) : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-sky-300 tabular-nums">
                        {row.approved > 0 ? formatCurrency(row.approved) : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-emerald-400 tabular-nums">
                        {row.deducted > 0 ? formatCurrency(row.deducted) : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        <div className="font-semibold text-red-400">-{formatCurrency(capInfo.effective)}</div>
                        <div className="text-[11px] text-slate-500">
                          {capInfo.isCapped
                            ? `Cap ${maxSalaryDeductionPct}% · +${formatCurrency(capInfo.carryover)} next mo`
                            : `${pct.toFixed(1)}% of pay`}
                        </div>
                      </td>
                      <td className="py-3 px-5 text-right font-mono font-semibold text-slate-100 tabular-nums">
                        {formatCurrency(netSalary)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="obsidian-panel rounded-xl divide-y divide-white/[0.06] overflow-hidden">
          {filteredAlerts.map((alert) => (
            <div
              key={alert.id}
              className="px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-white/[0.025] transition-colors"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                  <span className="font-semibold text-slate-100">{alert.cardholderName}</span>
                  <span className="text-slate-600">·</span>
                  <span className="text-xs text-slate-400">{alert.department}</span>
                  <span className="text-slate-600">·</span>
                  <span className="text-xs font-mono text-slate-500">{alert.txDate}</span>
                  <span className="text-slate-600">·</span>
                  <span
                    className={`text-xs font-medium capitalize ${
                      alert.severity === 'high' ? 'text-red-400' : 'text-amber-400'
                    }`}
                  >
                    {alert.severity}
                  </span>
                </div>
                <div className="mt-1 text-xs font-medium text-slate-200">
                  {alert.ruleName} — {alert.merchant} ({formatCurrency(alert.txAmount)})
                </div>
                <p className="mt-0.5 text-xs text-slate-400">{alert.reason}</p>
                {alert.resolutionNote && (
                  <p className="mt-1 text-xs text-slate-500 italic">Note: {alert.resolutionNote}</p>
                )}
              </div>

              <div className="flex items-center gap-4 shrink-0">
                <div className="text-right">
                  <div className="text-sm font-mono font-semibold text-red-400 tabular-nums">
                    -{formatCurrency(alert.deductionAmount)}
                  </div>
                  <div
                    className={`text-xs font-medium capitalize ${
                      alert.status === 'deducted'
                        ? 'text-emerald-400'
                        : alert.status === 'approved'
                          ? 'text-sky-300'
                          : alert.status === 'waived'
                            ? 'text-slate-500 line-through'
                            : 'text-amber-400'
                    }`}
                  >
                    {alert.status}
                  </div>
                </div>

                {alert.status !== 'deducted' && (
                  <div className="flex items-center gap-1.5">
                    {alert.status !== 'approved' && (
                      <button
                        onClick={() => openActionModal(alert, 'approved')}
                        disabled={busy}
                        className="px-2.5 py-1.5 text-xs font-medium obsidian-btn-ghost rounded-md cursor-pointer"
                      >
                        Approve
                      </button>
                    )}
                    <button
                      onClick={() => openActionModal(alert, 'deducted')}
                      disabled={busy}
                      className="px-2.5 py-1.5 text-xs obsidian-btn-primary rounded-md cursor-pointer"
                    >
                      Deduct
                    </button>
                    {alert.status !== 'waived' && (
                      <button
                        onClick={() => openActionModal(alert, 'waived')}
                        disabled={busy}
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-400 border border-white/[0.08] hover:text-slate-200 hover:bg-white/[0.04] rounded-md cursor-pointer"
                      >
                        Waive
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Action Modal */}
      {activeAlert && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="obsidian-modal rounded-2xl w-full max-w-md">
            <div className="px-6 py-4 border-b border-white/[0.07] flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-100 capitalize">
                {modalStatus === 'waived'
                  ? 'Waive Compliance Violation'
                  : modalStatus === 'deducted'
                    ? 'Confirm Salary Deduction'
                    : 'Approve Deduction for Payroll'}
              </h3>
              <button onClick={() => setActiveAlert(null)} className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmModal} className="p-6 space-y-4">
              <div className="text-xs text-slate-300 space-y-1 bg-white/[0.03] border border-white/[0.07] rounded-lg p-3">
                <div className="font-semibold text-slate-100">{activeAlert.cardholderName} ({activeAlert.employeeId})</div>
                <div>{activeAlert.ruleName} · {activeAlert.merchant}</div>
                <div className="text-slate-400">{activeAlert.reason}</div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Salary Deduction Amount
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={modalAmount}
                  onChange={(e) => setModalAmount(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono obsidian-input rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  HR / Finance Note
                </label>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={modalNote}
                  onChange={(e) => setModalNote(e.target.value)}
                  placeholder="Optional justification or payroll reference..."
                  className="w-full px-3 py-2 text-sm obsidian-input rounded-lg resize-none"
                />
              </div>
              {modalStatus === 'deducted' && (
                <p className="text-[11px] text-amber-200 bg-amber-500/10 border border-amber-500/25 rounded-lg px-3 py-2">
                  Marking as deducted locks this payroll entry for the month so it cannot be accidentally modified.
                </p>
              )}
              <div className="pt-1 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setActiveAlert(null)}
                  className="px-4 py-2 text-sm font-medium obsidian-btn-ghost rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-sm obsidian-btn-primary rounded-lg cursor-pointer disabled:opacity-50"
                >
                  Confirm {modalStatus}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
