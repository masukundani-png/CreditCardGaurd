import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Download,
  Printer,
  Receipt,
  Search,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CardTransaction,
  ComplianceAlert,
  CorporateCard,
  DayOfWeek,
} from '../types';
import {
  downloadCsv,
  formatCurrency,
  formatFiscalYearLabel,
  formatFiscalYearSpan,
  formatMonthLabel,
  getFiscalYearMonths,
  getFiscalYearStartForMonth,
  roundMoney,
} from '../lib/complianceEngine';

interface Props {
  month: string;
  fiscalYearStartMonth: number;
  companyName: string;
  cards: CorporateCard[];
  transactions: CardTransaction[];
  alerts: ComplianceAlert[];
  selectedCardId?: string | null;
  onSelectCardId?: (cardId: string) => void;
  theme?: 'dark' | 'light';
}

const WEEK_DAYS: DayOfWeek[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const IndividualSpendView: React.FC<Props> = ({
  month,
  fiscalYearStartMonth,
  companyName,
  cards,
  transactions,
  alerts,
  selectedCardId,
  onSelectCardId,
  theme = 'dark',
}) => {
  const isLight = theme === 'light';
  const [timeframe, setTimeframe] = useState<'month' | 'fy'>('fy');
  const [search, setSearch] = useState('');
  const [internalCardId, setInternalCardId] = useState<string>(cards[0]?.id ?? '');

  useEffect(() => {
    if (selectedCardId && cards.some((c) => c.id === selectedCardId)) {
      setInternalCardId(selectedCardId);
    } else if (!cards.some((c) => c.id === internalCardId) && cards.length > 0) {
      setInternalCardId(cards[0].id);
    }
  }, [selectedCardId, cards, internalCardId]);

  const activeCard = useMemo(
    () => cards.find((c) => c.id === internalCardId) ?? cards[0] ?? null,
    [cards, internalCardId]
  );

  const handleChooseCard = (id: string) => {
    setInternalCardId(id);
    onSelectCardId?.(id);
  };

  const safeStartMonth = Math.min(12, Math.max(1, Math.round(fiscalYearStartMonth || 1)));
  const fiscalStartYear = useMemo(
    () => getFiscalYearStartForMonth(month, safeStartMonth),
    [month, safeStartMonth]
  );
  const fiscalMonths = useMemo(
    () => getFiscalYearMonths(fiscalStartYear, safeStartMonth),
    [fiscalStartYear, safeStartMonth]
  );
  const fiscalMonthSet = useMemo(() => new Set(fiscalMonths), [fiscalMonths]);
  const fyLabel = formatFiscalYearLabel(fiscalStartYear, safeStartMonth);
  const fySpan = formatFiscalYearSpan(fiscalStartYear, safeStartMonth);

  const periodLabel =
    timeframe === 'month' ? formatMonthLabel(month) : `${fyLabel} (${fySpan})`;

  const cardPeriodStats = useMemo(() => {
    const map = new Map<string, { spend: number; txCount: number; deductions: number }>();
    for (const c of cards) {
      map.set(c.id, { spend: 0, txCount: 0, deductions: 0 });
    }
    for (const tx of transactions) {
      if (tx.parentTransactionId) continue;
      const inPeriod = timeframe === 'month' ? tx.month === month : fiscalMonthSet.has(tx.month);
      if (!inPeriod) continue;
      const entry = map.get(tx.cardId);
      if (entry) {
        entry.spend = roundMoney(entry.spend + tx.amount);
        entry.txCount += 1;
      }
    }
    for (const a of alerts) {
      if (a.status === 'waived') continue;
      const inPeriod = timeframe === 'month' ? a.month === month : fiscalMonthSet.has(a.month);
      if (!inPeriod) continue;
      const entry = map.get(a.cardId);
      if (entry) {
        entry.deductions = roundMoney(entry.deductions + a.deductionAmount);
      }
    }
    return map;
  }, [cards, transactions, alerts, timeframe, month, fiscalMonthSet]);

  const filteredCards = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cards
      .filter((c) => {
        if (!q) return true;
        return (
          c.cardholderName.toLowerCase().includes(q) ||
          c.employeeId.toLowerCase().includes(q) ||
          c.department.toLowerCase().includes(q) ||
          c.last4.includes(q)
        );
      })
      .sort((a, b) => {
        const sa = cardPeriodStats.get(a.id)?.spend ?? 0;
        const sb = cardPeriodStats.get(b.id)?.spend ?? 0;
        return sb - sa || a.cardholderName.localeCompare(b.cardholderName);
      });
  }, [cards, search, cardPeriodStats]);

  const individualTx = useMemo(() => {
    if (!activeCard) return [];
    return transactions
      .filter((t) => {
        if (t.cardId !== activeCard.id) return false;
        return timeframe === 'month' ? t.month === month : fiscalMonthSet.has(t.month);
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [activeCard, transactions, timeframe, month, fiscalMonthSet]);

  // Exclude child cash-split expenses from spend KPIs/charts to avoid double-counting
  const individualSpendTx = useMemo(
    () => individualTx.filter((t) => !t.parentTransactionId),
    [individualTx]
  );

  const individualAlerts = useMemo(() => {
    if (!activeCard) return [];
    return alerts.filter((a) => {
      if (a.cardId !== activeCard.id) return false;
      return timeframe === 'month' ? a.month === month : fiscalMonthSet.has(a.month);
    });
  }, [activeCard, alerts, timeframe, month, fiscalMonthSet]);

  const alertByTxId = useMemo(() => {
    const map = new Map<string, { count: number; deduction: number }>();
    for (const a of individualAlerts) {
      if (a.status === 'waived') continue;
      const prev = map.get(a.transactionId) ?? { count: 0, deduction: 0 };
      map.set(a.transactionId, {
        count: prev.count + 1,
        deduction: roundMoney(prev.deduction + a.deductionAmount),
      });
    }
    return map;
  }, [individualAlerts]);

  const kpis = useMemo(() => {
    const totalSpend = roundMoney(individualSpendTx.reduce((s, t) => s + t.amount, 0));
    const txCount = individualSpendTx.length;
    const avgTx = txCount > 0 ? roundMoney(totalSpend / txCount) : 0;
    const maxTx = txCount > 0 ? roundMoney(Math.max(...individualSpendTx.map((t) => t.amount))) : 0;
    const activeAlerts = individualAlerts.filter((a) => a.status !== 'waived');
    const totalDeductions = roundMoney(activeAlerts.reduce((s, a) => s + a.deductionAmount, 0));
    const receiptsOnFile = individualSpendTx.filter((t) => t.hasReceipt).length;
    const receiptRate = txCount > 0 ? roundMoney((receiptsOnFile / txCount) * 100) : 100;
    const periodLimit = activeCard
      ? roundMoney(activeCard.monthlyLimit * (timeframe === 'fy' ? 12 : 1))
      : 0;
    const periodSalary = activeCard
      ? roundMoney(activeCard.monthlySalary * (timeframe === 'fy' ? 12 : 1))
      : 0;
    const utilizationPct = periodLimit > 0 ? roundMoney((totalSpend / periodLimit) * 100) : 0;
    const salaryImpactPct = periodSalary > 0 ? roundMoney((totalDeductions / periodSalary) * 100) : 0;

    return {
      totalSpend,
      txCount,
      avgTx,
      maxTx,
      breachCount: activeAlerts.length,
      totalDeductions,
      receiptsOnFile,
      receiptRate,
      periodLimit,
      utilizationPct,
      salaryImpactPct,
    };
  }, [individualSpendTx, individualAlerts, activeCard, timeframe]);

  const trendData = useMemo(() => {
    if (!activeCard) return [];
    if (timeframe === 'fy') {
      return fiscalMonths.map((m) => {
        const mTx = individualSpendTx.filter((t) => t.month === m);
        const mAlerts = individualAlerts.filter((a) => a.month === m && a.status !== 'waived');
        const [y, mo] = m.split('-').map(Number);
        const shortLabel = new Intl.DateTimeFormat('en-US', { month: 'short' }).format(
          new Date(y, mo - 1, 1)
        );
        return {
          label: `${shortLabel} '${String(y).slice(-2)}`,
          fullLabel: formatMonthLabel(m),
          spend: roundMoney(mTx.reduce((s, t) => s + t.amount, 0)),
          deductions: roundMoney(mAlerts.reduce((s, a) => s + a.deductionAmount, 0)),
          txCount: mTx.length,
        };
      });
    }

    // Monthly daily breakdown
    const [y, mo] = month.split('-').map(Number);
    const daysInMonth = new Date(y, mo, 0).getDate();
    const byDay = new Map<string, { spend: number; deductions: number; txCount: number }>();
    for (const tx of individualSpendTx) {
      const prev = byDay.get(tx.date) ?? { spend: 0, deductions: 0, txCount: 0 };
      byDay.set(tx.date, {
        spend: roundMoney(prev.spend + tx.amount),
        deductions: prev.deductions,
        txCount: prev.txCount + 1,
      });
    }
    for (const a of individualAlerts) {
      if (a.status === 'waived') continue;
      const prev = byDay.get(a.txDate) ?? { spend: 0, deductions: 0, txCount: 0 };
      byDay.set(a.txDate, {
        spend: prev.spend,
        deductions: roundMoney(prev.deductions + a.deductionAmount),
        txCount: prev.txCount,
      });
    }
    const rows = [];
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${month}-${String(d).padStart(2, '0')}`;
      const agg = byDay.get(dateStr) ?? { spend: 0, deductions: 0, txCount: 0 };
      rows.push({
        label: String(d),
        fullLabel: dateStr,
        spend: agg.spend,
        deductions: agg.deductions,
        txCount: agg.txCount,
      });
    }
    return rows;
  }, [activeCard, timeframe, fiscalMonths, individualSpendTx, individualAlerts, month]);

  const categoryData = useMemo(() => {
    const map = new Map<string, { category: string; spend: number; count: number }>();
    for (const tx of individualSpendTx) {
      const prev = map.get(tx.category) ?? { category: tx.category, spend: 0, count: 0 };
      map.set(tx.category, {
        category: tx.category,
        spend: roundMoney(prev.spend + tx.amount),
        count: prev.count + 1,
      });
    }
    return Array.from(map.values())
      .sort((a, b) => b.spend - a.spend)
      .slice(0, 8);
  }, [individualSpendTx]);

  const dayOfWeekData = useMemo(() => {
    const map = new Map<DayOfWeek, { day: DayOfWeek; spend: number; count: number; isWeekend: boolean }>();
    for (const d of WEEK_DAYS) {
      map.set(d, { day: d, spend: 0, count: 0, isWeekend: d === 'Sat' || d === 'Sun' });
    }
    for (const tx of individualSpendTx) {
      const entry = map.get(tx.dayOfWeek);
      if (entry) {
        entry.spend = roundMoney(entry.spend + tx.amount);
        entry.count += 1;
      }
    }
    return WEEK_DAYS.map((d) => map.get(d)!);
  }, [individualSpendTx]);

  const handleDownloadTransactionsCsv = () => {
    if (!activeCard) return;
    const slug = `${activeCard.employeeId}-${activeCard.last4}-${timeframe === 'fy' ? fyLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-') : month}`;
    downloadCsv(
      `individual-spend-${slug}.csv`,
      [
        'Employee Name',
        'Employee ID',
        'Department',
        'Card Last4',
        'Period',
        'Date',
        'Day',
        'Merchant',
        'Category',
        'Amount',
        'Receipt On File',
        'Compliance Status',
        'Violation Count',
        'Salary Deduction',
        'Notes',
      ],
      individualTx.map((tx) => {
        const alertInfo = alertByTxId.get(tx.id);
        return [
          activeCard.cardholderName,
          activeCard.employeeId,
          activeCard.department,
          activeCard.last4,
          periodLabel,
          tx.date,
          tx.dayOfWeek,
          tx.merchant,
          tx.category,
          tx.amount.toFixed(2),
          tx.hasReceipt ? 'Yes' : 'Missing',
          tx.complianceStatus,
          alertInfo?.count ?? 0,
          (alertInfo?.deduction ?? 0).toFixed(2),
          tx.notes,
        ];
      })
    );
  };

  const handleDownloadPatternCsv = () => {
    if (!activeCard) return;
    const slug = `${activeCard.employeeId}-${activeCard.last4}-${timeframe === 'fy' ? fyLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-') : month}`;
    const rows: (string | number)[][] = [];
    for (const r of trendData) {
      rows.push([
        timeframe === 'fy' ? 'Monthly Trend' : 'Daily Trend',
        r.fullLabel,
        r.spend.toFixed(2),
        r.txCount,
        r.deductions.toFixed(2),
      ]);
    }
    for (const c of categoryData) {
      rows.push(['Category Breakdown', c.category, c.spend.toFixed(2), c.count, '0.00']);
    }
    for (const d of dayOfWeekData) {
      rows.push(['Day of Week', d.day, d.spend.toFixed(2), d.count, '0.00']);
    }
    downloadCsv(
      `individual-pattern-summary-${slug}.csv`,
      ['Section', 'Label', 'Spend', 'Transactions', 'Deductions'],
      rows
    );
  };

  const tooltipStyle = {
    backgroundColor: isLight ? 'rgba(255, 255, 255, 0.96)' : 'rgba(11, 16, 27, 0.95)',
    borderRadius: '10px',
    border: isLight ? '1px solid rgba(15, 23, 42, 0.12)' : '1px solid rgba(255, 255, 255, 0.1)',
    fontSize: '12px',
    color: isLight ? '#0F172A' : '#F1F5F9',
    boxShadow: isLight ? '0 10px 25px rgba(15, 23, 42, 0.12)' : '0 14px 30px rgba(0, 0, 0, 0.6)',
  };

  if (cards.length === 0 || !activeCard) {
    return (
      <div className="obsidian-panel rounded-xl p-12 text-center">
        <BarChart3 className="w-9 h-9 text-slate-500 mx-auto mb-3" />
        <h2 className="font-display text-base font-semibold text-slate-100">
          No corporate cards available
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          Add or initialize corporate cards to inspect and download individual spend patterns.
        </p>
      </div>
    );
  }

  const spendColor = isLight ? '#0284C7' : '#38BDF8';
  const deductionColor = isLight ? '#DC2626' : '#EF4444';
  const weekendColor = isLight ? '#D97706' : '#F59E0B';
  const gridStroke = isLight ? 'rgba(15,23,42,0.08)' : 'rgba(148,163,184,0.1)';
  const axisTickColor = isLight ? '#475569' : '#94A3B8';

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-100">
            Individual Spend Patterns
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Drill down into any cardholder&rsquo;s spending trends, categories, weekend activity, and compliance ledger.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 bg-white/[0.04] border border-white/[0.07] rounded-lg">
            <button
              type="button"
              onClick={() => setTimeframe('month')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                timeframe === 'month'
                  ? 'bg-sky-400/15 text-sky-300 border-sky-400/25'
                  : 'text-slate-400 border-transparent hover:text-slate-200'
              }`}
            >
              {formatMonthLabel(month).split(' ')[0]}
            </button>
            <button
              type="button"
              onClick={() => setTimeframe('fy')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                timeframe === 'fy'
                  ? 'bg-sky-400/15 text-sky-300 border-sky-400/25'
                  : 'text-slate-400 border-transparent hover:text-slate-200'
              }`}
            >
              {fyLabel}
            </button>
          </div>

          <button
            onClick={handleDownloadPatternCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium obsidian-btn-ghost rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Summary CSV
          </button>
          <button
            onClick={handleDownloadTransactionsCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs obsidian-btn-primary rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Transactions CSV
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium obsidian-btn-ghost rounded-lg cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print / PDF
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Cardholder Picker Rail */}
        <div className="lg:col-span-1 space-y-3 no-print">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search employee or last 4..."
              className="w-full pl-8 pr-3 py-2 text-xs obsidian-input rounded-lg"
            />
          </div>

          <div className="lg:hidden">
            <select
              value={activeCard.id}
              onChange={(e) => handleChooseCard(e.target.value)}
              className="w-full px-3 py-2 text-sm obsidian-input rounded-lg"
            >
              {filteredCards.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.cardholderName} ({c.department} · •••• {c.last4})
                </option>
              ))}
            </select>
          </div>

          <div className="hidden lg:flex lg:flex-col gap-1.5 max-h-[680px] overflow-y-auto pr-1">
            {filteredCards.map((c) => {
              const stat = cardPeriodStats.get(c.id) ?? { spend: 0, txCount: 0, deductions: 0 };
              const active = c.id === activeCard.id;
              return (
                <button
                  key={c.id}
                  onClick={() => handleChooseCard(c.id)}
                  className={`w-full text-left p-3 rounded-xl obsidian-panel transition-colors cursor-pointer ${
                    active ? '!border-sky-400/50 !bg-sky-400/[0.06]' : 'hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-100 truncate">
                      {c.cardholderName}
                    </span>
                    <span className="text-[11px] font-mono text-slate-500 shrink-0">
                      {c.last4}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 truncate mt-0.5">
                    {c.department} · {c.employeeId}
                  </div>
                  <div className="flex items-center justify-between mt-1.5 text-[11px] font-mono tabular-nums">
                    <span className="text-slate-200">{formatCurrency(stat.spend)}</span>
                    {stat.deductions > 0 ? (
                      <span className="text-red-400">-{formatCurrency(stat.deductions)}</span>
                    ) : (
                      <span className="text-slate-500">{stat.txCount} tx</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Printable Individual Analytics Body */}
        <div className="lg:col-span-3 space-y-6 print-container">
          {/* Cardholder Header */}
          <div className="obsidian-panel rounded-xl p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-white/[0.07]">
              <div>
                <div className="text-xs text-slate-400 font-medium">
                  {companyName} · Individual Card Spend Profile · {periodLabel}
                </div>
                <h3 className="font-display text-xl font-semibold text-slate-50 mt-1">
                  {activeCard.cardholderName}
                  <span className="text-sm font-mono font-normal text-slate-400 ml-2.5">
                    {activeCard.network} •••• {activeCard.last4}
                  </span>
                </h3>
                <div className="text-xs text-slate-400 mt-1">
                  {activeCard.department} · {activeCard.employeeId} · Monthly limit{' '}
                  <span className="font-mono text-slate-200">
                    {formatCurrency(activeCard.monthlyLimit)}
                  </span>{' '}
                  · Base salary{' '}
                  <span className="font-mono text-slate-200">
                    {formatCurrency(activeCard.monthlySalary)}/mo
                  </span>
                </div>
              </div>
              <span
                className={`text-xs font-medium capitalize px-2.5 py-1 rounded-md border ${
                  activeCard.status === 'active'
                    ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400'
                    : activeCard.status === 'flagged'
                      ? 'bg-amber-500/10 border-amber-500/25 text-amber-400'
                      : 'bg-red-500/10 border-red-500/25 text-red-400'
                }`}
              >
                {activeCard.status}
              </span>
            </div>

            {/* KPIs */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-5">
              <div>
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>{timeframe === 'fy' ? 'Annual Spend' : 'Monthly Spend'}</span>
                  <Wallet className="w-3.5 h-3.5 text-sky-400/80" />
                </div>
                <div className="mt-1 text-lg font-mono font-semibold text-slate-50 tabular-nums">
                  {formatCurrency(kpis.totalSpend)}
                </div>
                <div className="mt-1.5 h-1.5 w-full bg-white/[0.08] rounded-full overflow-hidden">
                  <div
                    className={`h-full ${
                      kpis.utilizationPct > 100
                        ? 'bg-red-500'
                        : kpis.utilizationPct >= 80
                          ? 'bg-amber-400'
                          : 'bg-sky-400'
                    }`}
                    style={{ width: `${Math.min(100, kpis.utilizationPct)}%` }}
                  />
                </div>
                <div className="mt-1 text-[11px] font-mono text-slate-500 tabular-nums">
                  {kpis.utilizationPct.toFixed(1)}% of {formatCurrency(kpis.periodLimit)}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Average Charge</span>
                  <BarChart3 className="w-3.5 h-3.5 text-sky-400/80" />
                </div>
                <div className="mt-1 text-lg font-mono font-semibold text-slate-50 tabular-nums">
                  {formatCurrency(kpis.avgTx)}
                </div>
                <div className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
                  {kpis.txCount} tx · max {formatCurrency(kpis.maxTx)}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Deductions</span>
                  <AlertTriangle className="w-3.5 h-3.5 text-red-400/80" />
                </div>
                <div className="mt-1 text-lg font-mono font-semibold text-red-400 tabular-nums">
                  {formatCurrency(kpis.totalDeductions)}
                </div>
                <div className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
                  {kpis.breachCount} {kpis.breachCount === 1 ? 'breach' : 'breaches'} ·{' '}
                  {kpis.salaryImpactPct.toFixed(1)}% pay
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Receipts On File</span>
                  <Receipt className="w-3.5 h-3.5 text-emerald-400/80" />
                </div>
                <div className="mt-1 text-lg font-mono font-semibold text-emerald-400 tabular-nums">
                  {kpis.receiptRate.toFixed(0)}%
                </div>
                <div className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
                  {kpis.receiptsOnFile} of {kpis.txCount} charges
                </div>
              </div>
            </div>
          </div>

          {/* Trend Chart */}
          <div className="obsidian-panel rounded-xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h4 className="font-display text-sm font-semibold text-slate-100">
                  {timeframe === 'fy' ? 'Monthly Spend Trend' : 'Daily Spend Trend'}
                </h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  {timeframe === 'fy'
                    ? `${fyLabel} spend vs. monthly card limit (${formatCurrency(activeCard.monthlyLimit)})`
                    : `Daily spending pattern across ${formatMonthLabel(month)}`}
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs text-slate-400">
                <span className="flex items-center gap-1.5">
                  <span className="inline-block w-2.5 h-2.5 rounded-sm bg-sky-400" />
                  Spend
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block w-2.5 h-2.5 rounded-sm bg-red-500" />
                  Deductions
                </span>
              </div>
            </div>

            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trendData} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: axisTickColor, fontSize: 11 }}
                    axisLine={{ stroke: gridStroke }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: '#64748B', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => {
                      const n = Number(v ?? 0);
                      return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
                    }}
                  />
                  <Tooltip
                    cursor={{ fill: isLight ? 'rgba(15,23,42,0.04)' : 'rgba(148,163,184,0.06)' }}
                    labelFormatter={(_, payload) => payload?.[0]?.payload?.fullLabel ?? ''}
                    formatter={(value: unknown, name: unknown) => [
                      formatCurrency(Number(value ?? 0)),
                      name === 'spend' ? 'Spend' : 'Deductions',
                    ]}
                    contentStyle={tooltipStyle}
                    labelStyle={{ color: isLight ? '#334155' : '#CBD5E1', marginBottom: '4px', fontWeight: 600 }}
                    itemStyle={{ color: isLight ? '#0F172A' : '#F1F5F9' }}
                  />
                  {timeframe === 'fy' && activeCard.monthlyLimit > 0 && (
                    <ReferenceLine
                      y={activeCard.monthlyLimit}
                      stroke={weekendColor}
                      strokeDasharray="4 4"
                      label={{
                        value: 'Monthly Cap',
                        position: 'insideTopRight',
                        fill: weekendColor,
                        fontSize: 10,
                      }}
                    />
                  )}
                  <Bar dataKey="spend" fill={spendColor} radius={[3, 3, 0, 0]} maxBarSize={28} />
                  <Bar dataKey="deductions" fill={deductionColor} radius={[3, 3, 0, 0]} maxBarSize={28} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Category + Day-of-Week Charts */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="obsidian-panel rounded-xl p-6">
              <h4 className="font-display text-sm font-semibold text-slate-100">
                Spend by Category
              </h4>
              <p className="text-xs text-slate-400 mt-0.5 mb-4">
                Top merchant categories for {activeCard.cardholderName}
              </p>
              {categoryData.length === 0 ? (
                <div className="h-[220px] flex items-center justify-center text-xs text-slate-500">
                  No spending recorded in this period.
                </div>
              ) : (
                <div className="h-[220px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={categoryData}
                      layout="vertical"
                      margin={{ top: 0, right: 12, left: 0, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} horizontal={false} />
                      <XAxis
                        type="number"
                        tick={{ fill: '#64748B', fontSize: 10 }}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(v) => {
                          const n = Number(v ?? 0);
                          return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
                        }}
                      />
                      <YAxis
                        type="category"
                        dataKey="category"
                        width={118}
                        tick={{ fill: axisTickColor, fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        cursor={{ fill: isLight ? 'rgba(15,23,42,0.04)' : 'rgba(148,163,184,0.06)' }}
                        formatter={(value: unknown) => [formatCurrency(Number(value ?? 0)), 'Spend']}
                        contentStyle={tooltipStyle}
                        labelStyle={{ color: isLight ? '#334155' : '#CBD5E1', marginBottom: '4px', fontWeight: 600 }}
                        itemStyle={{ color: isLight ? '#0F172A' : '#F1F5F9' }}
                      />
                      <Bar dataKey="spend" fill={spendColor} radius={[0, 4, 4, 0]} maxBarSize={20} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="obsidian-panel rounded-xl p-6">
              <h4 className="font-display text-sm font-semibold text-slate-100">
                Spend by Day of Week
              </h4>
              <p className="text-xs text-slate-400 mt-0.5 mb-4">
                Weekend spend (Sat/Sun) highlighted for policy review
              </p>
              <div className="h-[220px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dayOfWeekData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                    <XAxis
                      dataKey="day"
                      tick={{ fill: axisTickColor, fontSize: 11 }}
                      axisLine={{ stroke: gridStroke }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fill: '#64748B', fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => {
                        const n = Number(v ?? 0);
                        return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
                      }}
                    />
                    <Tooltip
                      cursor={{ fill: isLight ? 'rgba(15,23,42,0.04)' : 'rgba(148,163,184,0.06)' }}
                      formatter={(value: unknown) => [formatCurrency(Number(value ?? 0)), 'Spend']}
                      contentStyle={tooltipStyle}
                      labelStyle={{ color: isLight ? '#334155' : '#CBD5E1', marginBottom: '4px', fontWeight: 600 }}
                      itemStyle={{ color: isLight ? '#0F172A' : '#F1F5F9' }}
                    />
                    <Bar dataKey="spend" radius={[4, 4, 0, 0]} maxBarSize={28}>
                      {dayOfWeekData.map((entry) => (
                        <Cell
                          key={entry.day}
                          fill={entry.isWeekend ? weekendColor : spendColor}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Individual Transactions Table */}
          <div className="obsidian-panel rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-white/[0.065] flex items-center justify-between">
              <div>
                <h4 className="font-display text-sm font-semibold text-slate-100">
                  Cardholder Transaction &amp; Compliance Ledger
                </h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  {individualTx.length} transactions in {periodLabel}
                </p>
              </div>
            </div>

            {individualTx.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                No transactions recorded for {activeCard.cardholderName} during {periodLabel}.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-white/[0.025] text-left text-slate-400 border-b border-white/[0.07]">
                      <th className="py-2.5 px-5">Date</th>
                      <th className="py-2.5 px-3">Merchant</th>
                      <th className="py-2.5 px-3">Category</th>
                      <th className="py-2.5 px-3 text-right">Amount</th>
                      <th className="py-2.5 px-3">Receipt</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-5 text-right">Deduction</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05] text-slate-300">
                    {individualTx.map((tx) => {
                      const alertInfo = alertByTxId.get(tx.id);
                      return (
                        <tr key={tx.id} className="hover:bg-white/[0.025]">
                          <td className="py-2.5 px-5 font-mono tabular-nums whitespace-nowrap">
                            <div>{tx.date}</div>
                            <div className="text-[11px] text-slate-500">{tx.dayOfWeek}</div>
                          </td>
                          <td className="py-2.5 px-3 text-slate-100">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span>{tx.merchant}</span>
                              {tx.parentTransactionId && (
                                <span className="text-[10px] font-medium text-sky-300 bg-sky-400/10 border border-sky-400/20 px-1.5 py-0.5 rounded">
                                  Cash split
                                </span>
                              )}
                            </div>
                            {tx.notes && (
                              <div className="text-[11px] text-slate-500 truncate max-w-[200px]">
                                {tx.notes}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-slate-400">{tx.category}</td>
                          <td className="py-2.5 px-3 text-right font-mono font-medium text-slate-100 tabular-nums">
                            {formatCurrency(tx.amount)}
                          </td>
                          <td className="py-2.5 px-3">
                            <span className={tx.hasReceipt ? 'text-emerald-400' : 'text-amber-400'}>
                              {tx.hasReceipt ? 'On file' : 'Missing'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3">
                            {tx.complianceStatus === 'violation' ? (
                              <span className="text-red-400 font-medium">
                                Violation ({tx.violationCount})
                              </span>
                            ) : tx.complianceStatus === 'compliant' ? (
                              <span className="inline-flex items-center gap-1 text-emerald-400">
                                <CheckCircle2 className="w-3 h-3" />
                                Compliant
                              </span>
                            ) : (
                              <span className="text-slate-400 capitalize">{tx.complianceStatus}</span>
                            )}
                          </td>
                          <td
                            className={`py-2.5 px-5 text-right font-mono tabular-nums ${
                              alertInfo && alertInfo.deduction > 0
                                ? 'font-semibold text-red-400'
                                : 'text-slate-600'
                            }`}
                          >
                            {alertInfo && alertInfo.deduction > 0
                              ? `-${formatCurrency(alertInfo.deduction)}`
                              : '—'}
                          </td>
                        </tr>
                      );
                    })}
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
