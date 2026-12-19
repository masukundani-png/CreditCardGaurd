import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CreditCard,
  FileBarChart2,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AppView,
  CardTransaction,
  ComplianceAlert,
  ComplianceRule,
  CorporateCard,
  DEPARTMENTS,
} from '../types';
import { formatCurrency, formatMonthLabel, roundMoney } from '../lib/complianceEngine';

interface Props {
  month: string;
  cards: CorporateCard[];
  rules: ComplianceRule[];
  transactions: CardTransaction[];
  alerts: ComplianceAlert[];
  onNavigate: (view: AppView) => void;
  onRunAudit: () => void;
  onGenerateReport: () => void;
  busy: boolean;
}

export const OverviewView: React.FC<Props> = ({
  month,
  cards,
  rules,
  transactions,
  alerts,
  onNavigate,
  onRunAudit,
  onGenerateReport,
  busy,
}) => {
  const monthTx = useMemo(
    () => transactions.filter((t) => t.month === month),
    [transactions, month]
  );
  const monthAlerts = useMemo(
    () => alerts.filter((a) => a.month === month),
    [alerts, month]
  );
  const activeRules = useMemo(
    () => rules.filter((r) => r.month === month && r.enabled),
    [rules, month]
  );

  const metrics = useMemo(() => {
    const totalSpend = roundMoney(monthTx.reduce((s, t) => s + t.amount, 0));
    const totalLimit = roundMoney(cards.reduce((s, c) => s + c.monthlyLimit, 0));
    const violatedTxIds = new Set(monthAlerts.map((a) => a.transactionId));
    const complianceRate =
      monthTx.length === 0
        ? 100
        : roundMoney(((monthTx.length - violatedTxIds.size) / monthTx.length) * 100);
    const activeDeductions = roundMoney(
      monthAlerts
        .filter((a) => a.status !== 'waived')
        .reduce((s, a) => s + a.deductionAmount, 0)
    );
    const pendingCount = monthAlerts.filter((a) => a.status === 'pending').length;
    const flaggedCards = cards.filter((c) => c.status === 'flagged').length;
    const frozenCards = cards.filter((c) => c.status === 'frozen').length;
    const missingReceipts = monthTx.filter((t) => !t.hasReceipt && t.amount >= 75).length;
    return {
      totalSpend,
      totalLimit,
      complianceRate,
      activeDeductions,
      pendingCount,
      flaggedCards,
      frozenCards,
      missingReceipts,
    };
  }, [cards, monthTx, monthAlerts]);

  const deptChartData = useMemo(() => {
    return DEPARTMENTS.map((dept) => {
      const spend = roundMoney(
        monthTx.filter((t) => t.department === dept).reduce((s, t) => s + t.amount, 0)
      );
      const deductions = roundMoney(
        monthAlerts
          .filter((a) => a.department === dept && a.status !== 'waived')
          .reduce((s, a) => s + a.deductionAmount, 0)
      );
      const deptCards = cards.filter((c) => c.department === dept).length;
      const alertCount = monthAlerts.filter((a) => a.department === dept).length;
      return {
        department: dept,
        shortName: dept.slice(0, 6),
        spend,
        deductions,
        deptCards,
        alertCount,
      };
    });
  }, [cards, monthTx, monthAlerts]);

  const topOffenders = useMemo(() => {
    const map = new Map<
      string,
      {
        cardId: string;
        name: string;
        dept: string;
        employeeId: string;
        salary: number;
        deduction: number;
        count: number;
      }
    >();
    const cardMap = new Map(cards.map((c) => [c.id, c]));
    for (const a of monthAlerts) {
      if (a.status === 'waived') continue;
      const card = cardMap.get(a.cardId);
      const prev = map.get(a.cardId) ?? {
        cardId: a.cardId,
        name: a.cardholderName,
        dept: a.department,
        employeeId: a.employeeId,
        salary: card?.monthlySalary ?? 0,
        deduction: 0,
        count: 0,
      };
      prev.deduction = roundMoney(prev.deduction + a.deductionAmount);
      prev.count += 1;
      map.set(a.cardId, prev);
    }
    return Array.from(map.values())
      .sort((a, b) => b.deduction - a.deduction)
      .slice(0, 6);
  }, [cards, monthAlerts]);

  const recentAlerts = useMemo(
    () => monthAlerts.slice(0, 5),
    [monthAlerts]
  );

  return (
    <div className="space-y-6">
      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Corporate Cards</span>
            <CreditCard className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-2.5 text-2xl font-semibold text-slate-900 tabular-nums font-mono">
            {cards.length}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 flex items-center gap-1.5">
            <span className={metrics.flaggedCards > 0 ? 'text-amber-700 font-medium' : ''}>
              {metrics.flaggedCards} flagged
            </span>
            <span aria-hidden="true">·</span>
            <span>{metrics.frozenCards} frozen</span>
            <span aria-hidden="true">·</span>
            <span>{activeRules.length} rules</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Monthly Spend</span>
            <Wallet className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-2.5 text-2xl font-semibold text-slate-900 tabular-nums font-mono">
            {formatCurrency(metrics.totalSpend)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 flex items-center gap-1.5">
            <span>{monthTx.length} transactions</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {metrics.totalLimit > 0
                ? `${Math.round((metrics.totalSpend / metrics.totalLimit) * 100)}% of cap`
                : 'No cap set'}
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Compliance Rate</span>
            <ShieldCheck className="w-4 h-4 text-slate-400" />
          </div>
          <div
            className={`mt-2.5 text-2xl font-semibold tabular-nums font-mono ${
              metrics.complianceRate >= 90
                ? 'text-emerald-700'
                : metrics.complianceRate >= 75
                  ? 'text-amber-700'
                  : 'text-red-700'
            }`}
          >
            {metrics.complianceRate.toFixed(1)}%
          </div>
          <div className="mt-1.5 text-xs text-slate-500 flex items-center gap-1.5">
            <span>{monthAlerts.length} alerts</span>
            <span aria-hidden="true">·</span>
            <span>{metrics.missingReceipts} missing receipts</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Salary Deductions</span>
            <AlertTriangle className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-2.5 text-2xl font-semibold text-red-700 tabular-nums font-mono">
            {formatCurrency(metrics.activeDeductions)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 flex items-center gap-1.5">
            <span>{metrics.pendingCount} pending review</span>
            <span aria-hidden="true">·</span>
            <span>{topOffenders.length} employees</span>
          </div>
        </div>
      </div>

      {/* Middle Section: Chart + Top Salary Deductions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Department Spend vs. Salary Deductions
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {formatMonthLabel(month)} · Automated breach totals across 6 departments
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span className="flex items-center gap-1.5">
                <span className="inline-block w-2.5 h-2.5 rounded-sm bg-slate-800" />
                Total Spend
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block w-2.5 h-2.5 rounded-sm bg-red-600" />
                Deductions
              </span>
            </div>
          </div>

          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={deptChartData}
                margin={{ top: 4, right: 8, left: 0, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="department"
                  tick={{ fill: '#475569', fontSize: 12 }}
                  axisLine={{ stroke: '#CBD5E1' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#64748B', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => {
                    const num = Number(v ?? 0);
                    return num >= 1000 ? `${(num / 1000).toFixed(1)}k` : String(num);
                  }}
                />
                <Tooltip
                  formatter={(value: unknown, name: unknown) => [
                    formatCurrency(Number(value ?? 0)),
                    name === 'spend' ? 'Total Spend' : 'Salary Deductions',
                  ]}
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #E2E8F0',
                    fontSize: '12px',
                    boxShadow: '0 4px 12px rgba(15,23,42,0.06)',
                  }}
                />
                <Bar dataKey="spend" fill="#1E293B" radius={[4, 4, 0, 0]} maxBarSize={36} />
                <Bar dataKey="deductions" fill="#DC2626" radius={[4, 4, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Payroll Deductions
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Highest deductions this cycle
              </p>
            </div>
            <button
              onClick={() => onNavigate('deductions')}
              className="text-xs font-medium text-slate-700 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              View all
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {topOffenders.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8">
              <ShieldCheck className="w-8 h-8 text-emerald-600 mb-2" />
              <p className="text-sm font-medium text-slate-800">Zero breaches flagged</p>
              <p className="text-xs text-slate-500 mt-1 max-w-[220px]">
                All monitored transactions for {formatMonthLabel(month)} meet policy rules.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 flex-1">
              {topOffenders.map((row) => {
                const pct = row.salary > 0 ? (row.deduction / row.salary) * 100 : 0;
                return (
                  <div key={row.cardId} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">
                        {row.name}
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {row.dept} · {row.count} {row.count === 1 ? 'breach' : 'breaches'}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-mono font-semibold text-red-700 tabular-nums">
                        -{formatCurrency(row.deduction)}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                        {pct.toFixed(1)}% of salary
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Bottom: Recent Compliance Alerts + Workflow Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Recent Compliance Alerts
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Latest automated rule violations detected in {formatMonthLabel(month)}
              </p>
            </div>
            <button
              onClick={() => onNavigate('deductions')}
              className="text-xs font-medium text-slate-700 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              Review queue
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {recentAlerts.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No compliance alerts recorded for this month yet. Click &ldquo;Run Compliance Audit&rdquo; after logging transactions or setting rules.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50/70 text-left text-xs font-medium text-slate-500 border-b border-slate-100">
                    <th className="py-2.5 px-6">Employee</th>
                    <th className="py-2.5 px-4">Rule Breached</th>
                    <th className="py-2.5 px-4">Merchant</th>
                    <th className="py-2.5 px-4 text-right">Deduction</th>
                    <th className="py-2.5 px-6 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentAlerts.map((alert) => (
                    <tr key={alert.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3 px-6">
                        <div className="font-medium text-slate-900">{alert.cardholderName}</div>
                        <div className="text-xs text-slate-500">{alert.department}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        <div>{alert.ruleName}</div>
                        <div className="text-xs text-slate-500 capitalize">{alert.severity} severity</div>
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        <div>{alert.merchant}</div>
                        <div className="text-xs font-mono text-slate-400 tabular-nums">{alert.txDate}</div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-medium text-red-700 tabular-nums">
                        {formatCurrency(alert.deductionAmount)}
                      </td>
                      <td className="py-3 px-6 text-right">
                        <span
                          className={`text-xs font-medium capitalize ${
                            alert.status === 'deducted'
                              ? 'text-emerald-700'
                              : alert.status === 'approved'
                                ? 'text-slate-900'
                                : alert.status === 'waived'
                                  ? 'text-slate-500 line-through'
                                  : 'text-amber-700'
                          }`}
                        >
                          {alert.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Monthly Close Checklist</h2>
            <p className="text-xs text-slate-500 mt-1">
              Standard workflow for enforcing card policies and syncing payroll deductions.
            </p>
            <div className="mt-5 space-y-3.5 text-sm">
              <button
                onClick={() => onNavigate('rules')}
                className="w-full text-left flex items-start gap-3 p-2.5 -mx-2.5 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <span className="font-mono text-xs text-slate-400 mt-0.5 tabular-nums">01.</span>
                <div>
                  <div className="font-medium text-slate-900">Set monthly rules</div>
                  <div className="text-xs text-slate-500">
                    {activeRules.length} active rules for {formatMonthLabel(month)}
                  </div>
                </div>
              </button>
              <button
                onClick={onRunAudit}
                disabled={busy}
                className="w-full text-left flex items-start gap-3 p-2.5 -mx-2.5 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50"
              >
                <span className="font-mono text-xs text-slate-400 mt-0.5 tabular-nums">02.</span>
                <div>
                  <div className="font-medium text-slate-900">Run compliance audit</div>
                  <div className="text-xs text-slate-500">
                    Auto-flag breaches across {cards.length} cards
                  </div>
                </div>
              </button>
              <button
                onClick={() => onNavigate('deductions')}
                className="w-full text-left flex items-start gap-3 p-2.5 -mx-2.5 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <span className="font-mono text-xs text-slate-400 mt-0.5 tabular-nums">03.</span>
                <div>
                  <div className="font-medium text-slate-900">Approve salary deductions</div>
                  <div className="text-xs text-slate-500">
                    {metrics.pendingCount} pending · Export payroll CSV
                  </div>
                </div>
              </button>
              <button
                onClick={onGenerateReport}
                disabled={busy}
                className="w-full text-left flex items-start gap-3 p-2.5 -mx-2.5 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50"
              >
                <span className="font-mono text-xs text-slate-400 mt-0.5 tabular-nums">04.</span>
                <div>
                  <div className="font-medium text-slate-900">Generate monthly report</div>
                  <div className="text-xs text-slate-500">
                    Lock department summary &amp; print PDF
                  </div>
                </div>
              </button>
            </div>
          </div>

          <button
            onClick={onGenerateReport}
            disabled={busy}
            className="mt-6 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
          >
            <FileBarChart2 className="w-4 h-4" />
            Generate Monthly Report
          </button>
        </div>
      </div>
    </div>
  );
};
