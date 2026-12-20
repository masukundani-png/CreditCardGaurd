import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileUp,
  Plus,
  Search,
  Split,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  CardTransaction,
  CorporateCard,
  Department,
  MERCHANT_CATEGORIES,
} from '../types';
import {
  computeCashReconciliation,
  downloadCsv,
  formatCurrency,
  formatMonthLabel,
  isCashWithdrawalTx,
} from '../lib/complianceEngine';

interface Props {
  month: string;
  departments: string[];
  cards: CorporateCard[];
  transactions: CardTransaction[];
  onLogTransaction: (
    card: CorporateCard,
    input: {
      merchant: string;
      category: string;
      amount: number;
      date: string;
      hasReceipt: boolean;
      notes: string;
      isCashWithdrawal?: boolean;
    }
  ) => Promise<void>;
  onBulkImport: (
    rows: {
      card: CorporateCard;
      merchant: string;
      category: string;
      amount: number;
      date: string;
      hasReceipt: boolean;
      notes: string;
    }[]
  ) => Promise<void>;
  onToggleReceipt: (tx: CardTransaction) => Promise<void>;
  onDeleteTx: (tx: CardTransaction) => Promise<void>;
  onUploadInvoice?: (tx: CardTransaction) => void;
  onReconcileCash?: (tx: CardTransaction) => void;
  preselectedImportCardId?: string | null;
  onClearPreselectedImportCard?: () => void;
  busy: boolean;
}

export const TransactionsView: React.FC<Props> = ({
  month,
  departments,
  cards,
  transactions,
  onLogTransaction,
  onBulkImport,
  onToggleReceipt,
  onDeleteTx,
  onUploadInvoice,
  onReconcileCash,
  preselectedImportCardId,
  onClearPreselectedImportCard,
  busy,
}) => {
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState<'All' | Department>('All');
  const [statusFilter, setStatusFilter] = useState<'all' | 'violation' | 'compliant'>('all');
  const [logOpen, setLogOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const [cardId, setCardId] = useState('');
  const [merchant, setMerchant] = useState('');
  const [category, setCategory] = useState<string>(MERCHANT_CATEGORIES[0]);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(`${month}-15`);
  const [hasReceipt, setHasReceipt] = useState(true);
  const [isCashWithdrawal, setIsCashWithdrawal] = useState(false);
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');

  const [csvText, setCsvText] = useState('');
  const [importError, setImportError] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [importMode, setImportMode] = useState<'single' | 'multi'>('single');
  const [importCardId, setImportCardId] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (preselectedImportCardId && cards.some((c) => c.id === preselectedImportCardId)) {
      setImportMode('single');
      setImportCardId(preselectedImportCardId);
      setImportError('');
      setUploadedFileName('');
      setCsvText('');
      setImportOpen(true);
      onClearPreselectedImportCard?.();
    }
  }, [preselectedImportCardId, cards, onClearPreselectedImportCard]);

  useEffect(() => {
    if (!importCardId && cards.length > 0) {
      setImportCardId(cards[0].id);
    }
  }, [cards, importCardId]);

  const monthTx = useMemo(
    () => transactions.filter((t) => t.month === month),
    [transactions, month]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return monthTx.filter((t) => {
      if (deptFilter !== 'All' && t.department !== deptFilter) return false;
      if (statusFilter === 'violation' && t.complianceStatus !== 'violation') return false;
      if (statusFilter === 'compliant' && t.complianceStatus !== 'compliant') return false;
      if (
        q &&
        !t.merchant.toLowerCase().includes(q) &&
        !t.cardholderName.toLowerCase().includes(q) &&
        !t.category.toLowerCase().includes(q) &&
        !t.department.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [monthTx, deptFilter, statusFilter, search]);

  const cardById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);

  const openLogModal = () => {
    setCardId(cards[0]?.id ?? '');
    setMerchant('');
    setCategory(MERCHANT_CATEGORIES[0]);
    setAmount('');
    setDate(`${month}-15`);
    setHasReceipt(true);
    setIsCashWithdrawal(false);
    setNotes('');
    setFormError('');
    setLogOpen(true);
  };

  const handleLogSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const card = cardById.get(cardId);
    if (!card) {
      setFormError('Select a corporate card.');
      return;
    }
    if (!merchant.trim()) {
      setFormError('Merchant name is required.');
      return;
    }
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setFormError('Enter a valid positive transaction amount.');
      return;
    }
    if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date)) {
      setFormError('Enter a valid date (YYYY-MM-DD).');
      return;
    }
    await onLogTransaction(card, {
      merchant: merchant.trim(),
      category,
      amount: amt,
      date,
      hasReceipt,
      notes: notes.trim(),
      isCashWithdrawal: isCashWithdrawal || category === 'Cash Advance',
    });
    setLogOpen(false);
  };

  const parseCsvLine = (line: string): string[] => {
    const cells: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  };

  const loadCsvFile = (file: File | null | undefined) => {
    if (!file) return;
    setImportError('');
    if (!file.name.toLowerCase().endsWith('.csv') && file.type && !file.type.includes('csv') && !file.type.includes('text')) {
      setImportError('Please upload a .csv bank statement file.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setCsvText(content);
      setUploadedFileName(file.name);
    };
    reader.onerror = () => {
      setImportError('Could not read the selected file.');
    };
    reader.readAsText(file);
  };

  const normalizeCsvDate = (raw: string): string | null => {
    const val = raw.trim();
    if (/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(val)) return val;
    const slashMatch = val.match(/^([0-9]{1,2})\/([0-9]{1,2})\/([0-9]{4})$/);
    if (slashMatch) {
      const mm = slashMatch[1].padStart(2, '0');
      const dd = slashMatch[2].padStart(2, '0');
      return `${slashMatch[3]}-${mm}-${dd}`;
    }
    return null;
  };

  const selectedImportCard = cardById.get(importCardId) ?? cards[0] ?? null;

  const handleDownloadTemplate = () => {
    if (importMode === 'single') {
      const holder = selectedImportCard?.last4 ?? 'card';
      downloadCsv(
        `single-card-statement-${holder}-${month}.csv`,
        ['date', 'merchant', 'category', 'amount', 'hasReceipt', 'notes'],
        [
          [`${month}-16`, 'AWS Cloud', 'Cloud Infrastructure', '680.00', 'true', 'Monthly hosting'],
          [`${month}-17`, 'City Bistro', 'Client Dining', '145.50', 'false', 'Client lunch'],
        ]
      );
      return;
    }
    const firstCard = cards[0];
    const secondCard = cards[1] ?? firstCard;
    downloadCsv(
      `statement-template-${month}.csv`,
      ['employeeIdOrLast4', 'date', 'merchant', 'category', 'amount', 'hasReceipt', 'notes'],
      [
        [firstCard?.employeeId ?? 'EMP-1001', `${month}-16`, 'AWS Cloud', 'Cloud Infrastructure', '680.00', 'true', 'Monthly hosting'],
        [secondCard?.last4 ?? '9125', `${month}-17`, 'City Lounge', 'Alcohol & Bars', '195.50', 'false', 'Team drinks'],
      ]
    );
  };

  const buildOverSpendSampleRows = (): (string | number)[][] => {
    if (importMode === 'single' && selectedImportCard) {
      const limit = selectedImportCard.monthlyLimit || 5000;
      const pushOver = Math.max(1800, Math.round(limit * 0.75));
      return [
        [`${month}-16`, 'Dell Enterprise', 'Hardware & Equipment', `${pushOver}.00`, 'true', 'Exceeds single transaction limit'],
        [`${month}-17`, 'Four Seasons Hotel', 'Airfare & Hotels', '2450.00', 'false', 'Pushes card over monthly cap + missing receipt'],
        [`${month}-18`, 'Prime Catering', 'Client Dining', '950.00', 'true', 'Split charge 1 of 2'],
        [`${month}-18`, 'Prime Catering', 'Client Dining', '950.00', 'true', 'Split charge 2 of 2'],
        [`${month}-19`, 'City Lounge & Bar', 'Alcohol & Bars', '480.00', 'false', 'Prohibited category + missing receipt'],
      ];
    }
    const findCard = (empId: string, fallbackIndex: number) =>
      cards.find((c) => c.employeeId === empId) ?? cards[fallbackIndex % Math.max(1, cards.length)];
    const c1 = findCard('EMP-1001', 0);
    const c2 = findCard('EMP-2001', 1);
    const c3 = findCard('EMP-2005', 2);
    const c4 = findCard('EMP-3001', 3);
    const c5 = findCard('EMP-4001', 4);
    const c6 = findCard('EMP-6001', 5);
    return [
      [c1?.employeeId ?? 'EMP-1001', `${month}-16`, 'Dell Enterprise', 'Hardware & Equipment', '4850.00', 'true', 'Over $1500 cap and $6000 monthly limit'],
      [c2?.employeeId ?? 'EMP-2001', `${month}-17`, 'Four Seasons Resort', 'Airfare & Hotels', '7650.00', 'false', 'Over $8000 monthly cap + missing receipt'],
      [c3?.employeeId ?? 'EMP-2005', `${month}-18`, 'Ritz Catering', 'Client Dining', '1100.00', 'true', 'Split charge 1 of 2'],
      [c3?.employeeId ?? 'EMP-2005', `${month}-18`, 'Ritz Catering', 'Client Dining', '1100.00', 'true', 'Split charge 2 of 2'],
      [c3?.employeeId ?? 'EMP-2005', `${month}-19`, 'Grand Casino', 'Gambling', '2600.00', 'false', 'Prohibited category + over monthly limit'],
      [c4?.employeeId ?? 'EMP-3001', `${month}-19`, 'Meta Ads', 'Marketing & Ads', '6950.00', 'true', 'Exceeds $9000 monthly card cap'],
      [c5?.employeeId ?? 'EMP-4001', `${month}-20`, 'Grainger Industrial', 'Office Supplies', '5950.00', 'false', 'Over $1000 single + $6000 monthly cap'],
      [c6?.employeeId ?? 'EMP-6001', `${month}-21`, 'Bloomingdales Luxury', 'Luxury Goods', '6120.00', 'false', 'Prohibited luxury + over $7500 monthly cap'],
    ];
  };

  const handleDownloadOverSpendSample = () => {
    const filename =
      importMode === 'single' && selectedImportCard
        ? `overspend-${selectedImportCard.employeeId}-${selectedImportCard.last4}-${month}.csv`
        : `overspend-bank-statement-${month}.csv`;
    const headers =
      importMode === 'single'
        ? ['date', 'merchant', 'category', 'amount', 'hasReceipt', 'notes']
        : ['employeeIdOrLast4', 'date', 'merchant', 'category', 'amount', 'hasReceipt', 'notes'];
    downloadCsv(filename, headers, buildOverSpendSampleRows());
  };

  const handleLoadOverSpendSample = () => {
    const header =
      importMode === 'single'
        ? 'date,merchant,category,amount,hasReceipt,notes'
        : 'employeeIdOrLast4,date,merchant,category,amount,hasReceipt,notes';
    const body = buildOverSpendSampleRows()
      .map((row) => row.join(','))
      .join('\n');
    setImportError('');
    setUploadedFileName(
      importMode === 'single' && selectedImportCard
        ? `overspend-${selectedImportCard.employeeId}-${month}.csv`
        : `overspend-bank-statement-${month}.csv`
    );
    setCsvText(`${header}\n${body}`);
  };

  const handleCsvSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setImportError('');
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      setImportError('Upload a .csv file or paste at least one transaction row.');
      return;
    }

    if (importMode === 'single' && !selectedImportCard) {
      setImportError('Select the corporate card this statement belongs to.');
      return;
    }

    const parsed: {
      card: CorporateCard;
      merchant: string;
      category: string;
      amount: number;
      date: string;
      hasReceipt: boolean;
      notes: string;
    }[] = [];

    for (let i = 0; i < lines.length; i++) {
      const parts = parseCsvLine(lines[i]);
      const firstLower = (parts[0] ?? '').toLowerCase();
      if (
        i === 0 &&
        (firstLower.includes('employee') ||
          firstLower.includes('card') ||
          firstLower.includes('date') ||
          firstLower.includes('posted'))
      ) {
        continue;
      }

      if (importMode === 'single') {
        // Support 3-column (date, merchant, amount) or 4-6 column (date, merchant, category, amount[, hasReceipt, notes])
        if (parts.length < 3) {
          setImportError(`Row ${i + 1} needs at least: date, merchant, amount (or date, merchant, category, amount)`);
          return;
        }
        let rowDateRaw = parts[0];
        let rowMerchant = parts[1];
        let rowCat = 'Office Supplies';
        let rowAmt = '';
        let rowReceipt = 'false';
        let rowNote = '';

        if (parts.length === 3) {
          rowAmt = parts[2];
        } else {
          rowCat = parts[2] || 'Office Supplies';
          rowAmt = parts[3];
          rowReceipt = (parts[4] ?? '').trim() || 'false';
          rowNote = parts[5] ?? '';
        }

        const normDate = normalizeCsvDate(rowDateRaw);
        if (!normDate) {
          setImportError(`Row ${i + 1}: date must be YYYY-MM-DD or MM/DD/YYYY (got "${rowDateRaw}").`);
          return;
        }
        const cleanedAmt = rowAmt.replace(/[$,\s]/g, '');
        const amt = Math.abs(Number(cleanedAmt));
        if (!Number.isFinite(amt) || amt <= 0) {
          setImportError(`Row ${i + 1}: invalid amount "${rowAmt}".`);
          return;
        }
        const receiptNorm = rowReceipt.trim().toLowerCase();
        parsed.push({
          card: selectedImportCard!,
          date: normDate,
          merchant: rowMerchant,
          category: rowCat,
          amount: amt,
          hasReceipt:
            receiptNorm === 'true' ||
            receiptNorm === '1' ||
            receiptNorm === 'yes' ||
            receiptNorm === 'y' ||
            receiptNorm === 'on file',
          notes: rowNote,
        });
      } else {
        if (parts.length < 5) {
          setImportError(`Row ${i + 1} needs: employeeIdOrLast4, date, merchant, category, amount[, hasReceipt]`);
          return;
        }
        const [ref, rowDateRaw, rowMerchant, rowCat, rowAmt, rawReceipt = '', rowNote = ''] = parts;
        const card = cards.find(
          (c) => c.employeeId.toLowerCase() === ref.toLowerCase() || c.last4 === ref
        );
        if (!card) {
          setImportError(`Row ${i + 1}: no corporate card matches "${ref}".`);
          return;
        }
        const normDate = normalizeCsvDate(rowDateRaw);
        if (!normDate) {
          setImportError(`Row ${i + 1}: date must be YYYY-MM-DD or MM/DD/YYYY (got "${rowDateRaw}").`);
          return;
        }
        const cleanedAmt = rowAmt.replace(/[$,\s]/g, '');
        const amt = Math.abs(Number(cleanedAmt));
        if (!Number.isFinite(amt) || amt <= 0) {
          setImportError(`Row ${i + 1}: invalid amount "${rowAmt}".`);
          return;
        }
        const receiptNorm = rawReceipt.trim().toLowerCase();
        parsed.push({
          card,
          date: normDate,
          merchant: rowMerchant,
          category: rowCat || 'Office Supplies',
          amount: amt,
          hasReceipt:
            receiptNorm === 'true' ||
            receiptNorm === '1' ||
            receiptNorm === 'yes' ||
            receiptNorm === 'y' ||
            receiptNorm === 'on file',
          notes: rowNote,
        });
      }
    }

    if (parsed.length === 0) {
      setImportError('No valid transaction rows found.');
      return;
    }

    await onBulkImport(parsed);
    setCsvText('');
    setUploadedFileName('');
    setImportOpen(false);
  };

  const handleExportCsv = () => {
    downloadCsv(
      `card-transactions-${month}.csv`,
      ['Date', 'Day', 'Cardholder', 'Department', 'Card Last4', 'Merchant', 'Category', 'Amount', 'Receipt', 'Status', 'Violations'],
      filtered.map((t) => {
        const card = cardById.get(t.cardId);
        return [
          t.date,
          t.dayOfWeek,
          t.cardholderName,
          t.department,
          card?.last4 ?? '',
          t.merchant,
          t.category,
          t.amount.toFixed(2),
          t.hasReceipt ? 'Yes' : 'Missing',
          t.complianceStatus,
          t.violationCount,
        ];
      })
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search merchant, employee, category..."
              className="pl-9 pr-3 py-2 text-sm obsidian-input rounded-lg w-64"
            />
          </div>
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value as 'All' | Department)}
            className="px-3 py-2 text-sm obsidian-input rounded-lg"
          >
            <option value="All">All Departments</option>
            {departments.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
          <div className="flex items-center gap-1 p-1 bg-white/[0.04] border border-white/[0.07] rounded-lg">
            {([
              ['all', 'All'],
              ['violation', 'Violations'],
              ['compliant', 'Compliant'],
            ] as const).map(([val, label]) => (
              <button
                key={val}
                onClick={() => setStatusFilter(val)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md border cursor-pointer transition-colors ${
                  statusFilter === val
                    ? 'bg-sky-400/15 text-sky-300 border-sky-400/25'
                    : 'text-slate-400 border-transparent hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium obsidian-btn-ghost rounded-lg cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            onClick={() => {
              setImportError('');
              setImportOpen(true);
            }}
            disabled={busy || cards.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium obsidian-btn-ghost rounded-lg cursor-pointer disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5" />
            Import Statement
          </button>
          <button
            onClick={openLogModal}
            disabled={busy || cards.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm obsidian-btn-primary rounded-lg cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            Log Charge
          </button>
        </div>
      </div>

      <div className="text-xs text-slate-400">
        {formatMonthLabel(month)} · <span className="font-mono text-slate-200 tabular-nums">{filtered.length}</span> transactions ·{' '}
        <span className="text-red-400 font-medium">
          {filtered.filter((t) => t.complianceStatus === 'violation').length} flagged
        </span>
      </div>

      <div className="obsidian-panel rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-white/[0.025] text-left text-xs font-medium text-slate-400 border-b border-white/[0.07]">
                <th className="py-3 px-5">Date</th>
                <th className="py-3 px-4">Cardholder</th>
                <th className="py-3 px-4">Merchant</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4 text-right">Amount</th>
                <th className="py-3 px-4">Receipt</th>
                <th className="py-3 px-4">Compliance</th>
                <th className="py-3 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-sm text-slate-400">
                    No transactions found for {formatMonthLabel(month)}. Log a charge or import a CSV statement.
                  </td>
                </tr>
              ) : (
                filtered.map((tx) => {
                  const card = cardById.get(tx.cardId);
                  const isWithdrawal = isCashWithdrawalTx(tx);
                  const isChildSplit = Boolean(tx.parentTransactionId);
                  const recon = isWithdrawal ? computeCashReconciliation(tx, transactions) : null;
                  return (
                    <tr key={tx.id} className="hover:bg-white/[0.03] transition-colors">
                      <td className="py-3 px-5 font-mono text-xs text-slate-300 tabular-nums whitespace-nowrap">
                        <div>{tx.date}</div>
                        <div className="text-slate-500">{tx.dayOfWeek}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-100">{tx.cardholderName}</div>
                        <div className="text-xs text-slate-400">
                          {tx.department} {card ? `· •••• ${card.last4}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap items-center gap-1.5 text-slate-100">
                          <span>{tx.merchant}</span>
                          {isWithdrawal && recon && (
                            <span
                              className={`text-[10px] font-medium px-1.5 py-0.5 rounded border ${
                                recon.status === 'reconciled'
                                  ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
                                  : 'text-amber-300 bg-amber-500/10 border-amber-500/20'
                              }`}
                            >
                              {recon.status === 'reconciled'
                                ? 'Cash reconciled'
                                : `Cash · ${formatCurrency(recon.unaccountedBalance)} open`}
                            </span>
                          )}
                          {isChildSplit && (
                            <span className="text-[10px] font-medium text-sky-300 bg-sky-400/10 border border-sky-400/20 px-1.5 py-0.5 rounded">
                              Cash split
                            </span>
                          )}
                        </div>
                        {tx.notes && <div className="text-xs text-slate-500 truncate max-w-[200px]">{tx.notes}</div>}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-400">{tx.category}</td>
                      <td className="py-3 px-4 text-right font-mono font-medium text-slate-100 tabular-nums whitespace-nowrap">
                        {formatCurrency(tx.amount)}
                      </td>
                      <td className="py-3 px-4">
                        <button
                          onClick={() => onToggleReceipt(tx)}
                          disabled={busy}
                          className={`text-xs font-medium cursor-pointer hover:underline ${
                            tx.hasReceipt ? 'text-emerald-400' : 'text-amber-400'
                          }`}
                          title="Click to toggle receipt status and re-evaluate"
                        >
                          {tx.hasReceipt
                            ? (tx.invoiceCount ?? 0) > 0
                              ? `On file (${tx.invoiceCount})`
                              : 'On file'
                            : 'Missing'}
                        </button>
                      </td>
                      <td className="py-3 px-4">
                        {tx.complianceStatus === 'violation' ? (
                          <span className="text-xs font-medium text-red-400">
                            Violation ({tx.violationCount})
                          </span>
                        ) : tx.complianceStatus === 'compliant' ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Compliant
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400 capitalize">
                            {tx.complianceStatus}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-5">
                        <div className="flex items-center justify-end gap-1">
                          {isWithdrawal && onReconcileCash && (
                            <button
                              onClick={() => onReconcileCash(tx)}
                              disabled={busy}
                              title="Reconcile cash withdrawal splits"
                              className="p-1.5 text-slate-400 hover:text-amber-300 hover:bg-amber-500/10 rounded-md cursor-pointer transition-colors"
                            >
                              <Split className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {onUploadInvoice && (
                            <button
                              onClick={() => onUploadInvoice(tx)}
                              disabled={busy}
                              title="Upload invoice / receipt"
                              className="p-1.5 text-slate-400 hover:text-sky-300 hover:bg-sky-400/10 rounded-md cursor-pointer transition-colors"
                            >
                              <FileUp className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            onClick={() => onDeleteTx(tx)}
                            disabled={busy}
                            title="Delete transaction"
                            className="p-1.5 text-slate-500 hover:text-red-400 hover:bg-red-500/10 rounded-md cursor-pointer transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Log Transaction Modal */}
      {logOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="obsidian-modal rounded-2xl w-full max-w-md">
            <div className="px-6 py-4 border-b border-white/[0.07] flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-100">Log Card Transaction</h3>
              <button onClick={() => setLogOpen(false)} className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleLogSubmit} className="p-6 space-y-4">
              {formError && (
                <div className="text-xs text-red-300 bg-red-500/10 border border-red-500/25 rounded-lg px-3 py-2">
                  {formError}
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Corporate Card</label>
                <select
                  value={cardId}
                  onChange={(e) => setCardId(e.target.value)}
                  className="w-full px-3 py-2 text-sm obsidian-input rounded-lg"
                >
                  {cards.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.cardholderName} ({c.department} · •••• {c.last4})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Date</label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono obsidian-input rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Amount</label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="250.00"
                    className="w-full px-3 py-2 text-sm font-mono obsidian-input rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Merchant</label>
                <input
                  type="text"
                  value={merchant}
                  onChange={(e) => setMerchant(e.target.value)}
                  placeholder="e.g. Delta Air Lines"
                  className="w-full px-3 py-2 text-sm obsidian-input rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Merchant Category</label>
                <select
                  value={category}
                  onChange={(e) => {
                    const next = e.target.value;
                    setCategory(next);
                    if (next === 'Cash Advance') setIsCashWithdrawal(true);
                  }}
                  className="w-full px-3 py-2 text-sm obsidian-input rounded-lg"
                >
                  {MERCHANT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <label className="flex items-center gap-2 text-sm text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hasReceipt}
                    onChange={(e) => setHasReceipt(e.target.checked)}
                    className="rounded border-white/20 accent-sky-400"
                  />
                  Itemized receipt attached
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isCashWithdrawal || category === 'Cash Advance'}
                    onChange={(e) => setIsCashWithdrawal(e.target.checked)}
                    className="rounded border-white/20 accent-amber-400"
                  />
                  Cash withdrawal (split across multiple invoices later)
                </label>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Notes (optional)</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Business purpose"
                  className="w-full px-3 py-2 text-sm obsidian-input rounded-lg"
                />
              </div>
              <p className="text-[11px] text-slate-500">
                Compliance rules run automatically upon saving. Any breach will generate a salary deduction alert.
              </p>
              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setLogOpen(false)}
                  className="px-4 py-2 text-sm font-medium obsidian-btn-ghost rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-sm obsidian-btn-primary rounded-lg cursor-pointer disabled:opacity-50"
                >
                  Save &amp; Check Rules
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk CSV Import Modal */}
      {importOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="obsidian-modal rounded-2xl w-full max-w-xl my-8">
            <div className="px-6 py-4 border-b border-white/[0.07] flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-100">Upload Bank Statement (CSV)</h3>
              <button
                onClick={() => {
                  setImportOpen(false);
                  setUploadedFileName('');
                }}
                className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCsvSubmit} className="p-6 space-y-4">
              {/* Statement Scope Switch */}
              <div className="flex items-center gap-1 p-1 bg-white/[0.04] border border-white/[0.07] rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setImportMode('single');
                    setImportError('');
                  }}
                  className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                    importMode === 'single'
                      ? 'bg-sky-400/15 text-sky-300 border-sky-400/25'
                      : 'text-slate-400 border-transparent hover:text-slate-200'
                  }`}
                >
                  Single Card / Holder Statement
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setImportMode('multi');
                    setImportError('');
                  }}
                  className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                    importMode === 'multi'
                      ? 'bg-sky-400/15 text-sky-300 border-sky-400/25'
                      : 'text-slate-400 border-transparent hover:text-slate-200'
                  }`}
                >
                  Multi-Card Statement
                </button>
              </div>

              {importMode === 'single' && (
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Assign statement to card / cardholder
                  </label>
                  <select
                    value={importCardId}
                    onChange={(e) => {
                      setImportCardId(e.target.value);
                      setImportError('');
                    }}
                    className="w-full px-3 py-2 text-sm obsidian-input rounded-lg"
                  >
                    {cards.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.cardholderName} ({c.department} · {c.network} •••• {c.last4} · {c.employeeId})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  loadCsvFile(e.dataTransfer.files?.[0]);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`border border-dashed rounded-xl p-6 text-center transition-colors cursor-pointer ${
                  isDragging
                    ? 'border-sky-400 bg-sky-400/10'
                    : 'border-white/15 bg-white/[0.025] hover:border-sky-400/50 hover:bg-white/[0.04]'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => loadCsvFile(e.target.files?.[0])}
                />
                <FileSpreadsheet className="w-7 h-7 text-sky-400/80 mx-auto mb-2" />
                {uploadedFileName ? (
                  <div className="text-sm font-medium text-slate-100">
                    Loaded <span className="font-mono text-sky-300">{uploadedFileName}</span>
                    <div className="text-xs text-slate-400 font-normal mt-0.5">
                      {csvText.split(/\r?\n/).filter((l) => l.trim()).length} lines ready · Click to replace file
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="text-sm font-medium text-slate-100">
                      {importMode === 'single' && selectedImportCard
                        ? `Upload statement CSV for ${selectedImportCard.cardholderName} (•••• ${selectedImportCard.last4})`
                        : 'Click to choose a CSV bank statement or drag it here'}
                    </div>
                    <div className="text-xs text-slate-400 mt-1">
                      {importMode === 'single'
                        ? 'No employee ID or card column needed — every row applies to this card'
                        : 'Matches cards automatically by Employee ID or last 4 digits'}
                    </div>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                <span>
                  Columns:{' '}
                  <code className="font-mono bg-white/[0.06] border border-white/[0.08] text-slate-200 px-1.5 py-0.5 rounded text-[11px]">
                    {importMode === 'single'
                      ? 'date, merchant, category, amount[, hasReceipt]'
                      : 'employeeIdOrLast4, date, merchant, category, amount[, hasReceipt]'}
                  </code>
                </span>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={handleLoadOverSpendSample}
                    className="inline-flex items-center gap-1 text-xs font-medium text-red-400 hover:text-red-300 underline underline-offset-2 cursor-pointer"
                  >
                    Load over-spend sample
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadOverSpendSample}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-300 hover:text-slate-100 underline underline-offset-2 cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                    Over-spend CSV
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadTemplate}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-300 hover:text-slate-100 underline underline-offset-2 cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                    Template
                  </button>
                </div>
              </div>

              {importError && (
                <div className="text-xs text-red-300 bg-red-500/10 border border-red-500/25 rounded-lg px-3 py-2">
                  {importError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Preview or paste CSV rows
                </label>
                <textarea
                  rows={5}
                  value={csvText}
                  onChange={(e) => {
                    setCsvText(e.target.value);
                    if (uploadedFileName) setUploadedFileName('');
                  }}
                  placeholder={
                    importMode === 'single'
                      ? `${month}-16, AWS Cloud, Cloud Infrastructure, 680.00, true\n${month}-17, City Lounge, Alcohol & Bars, 195.50, false`
                      : `EMP-1001, ${month}-16, AWS Cloud, Cloud Infrastructure, 680.00, true\n9125, ${month}-17, City Lounge, Alcohol & Bars, 195.50, false`
                  }
                  className="w-full px-3 py-2 text-xs font-mono obsidian-input rounded-lg"
                />
              </div>

              <div className="pt-1 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setImportOpen(false);
                    setUploadedFileName('');
                  }}
                  className="px-4 py-2 text-sm font-medium obsidian-btn-ghost rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-sm obsidian-btn-primary rounded-lg cursor-pointer disabled:opacity-50"
                >
                  Import &amp; Run Audit
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
