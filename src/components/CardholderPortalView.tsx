import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  BarChart3,
  CheckCircle2,
  CreditCard,
  Download,
  Eye,
  FileText,
  FileUp,
  Image as ImageIcon,
  Plus,
  Printer,
  Receipt,
  Trash2,
  Upload,
  Wallet,
  X,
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
  InvoiceRecord,
  MERCHANT_CATEGORIES,
} from '../types';
import {
  computeCashReconciliation,
  downloadCsv,
  formatCurrency,
  formatFiscalYearLabel,
  formatFiscalYearSpan,
  formatMonthLabel,
  getFiscalYearMonths,
  getFiscalYearStartForMonth,
  isCashWithdrawalTx,
  isUnmatchedInvoice,
  roundMoney,
} from '../lib/complianceEngine';
import { getInvoiceFile } from '../lib/firestoreService';
import {
  formatInvoiceFileSize,
  PreparedInvoiceFile,
  prepareInvoiceFile,
} from '../lib/invoiceFileUtils';

const WEEK_DAYS: DayOfWeek[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

interface Props {
  mode: 'tracker' | 'summary';
  month: string;
  fiscalYearStartMonth: number;
  companyName: string;
  card: CorporateCard;
  transactions: CardTransaction[];
  invoices: InvoiceRecord[];
  alerts: ComplianceAlert[];
  isAdminPreview?: boolean;
  onLogExpense: (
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
  onUploadInvoice: (payload: {
    transaction?: CardTransaction | null;
    card?: CorporateCard | null;
    vendor: string;
    invoiceNumber: string;
    invoiceDate: string;
    amount: number;
    fileName: string;
    mimeType: string;
    fileSize: number;
    dataUrl?: string;
    notes: string;
  }) => Promise<void>;
  onDeleteInvoice: (invoice: InvoiceRecord) => Promise<void>;
  onAddCashSplit: (
    parentTx: CardTransaction,
    card: CorporateCard,
    input: {
      merchant: string;
      category: string;
      amount: number;
      date: string;
      hasReceipt: boolean;
      notes: string;
    },
    invoiceFile?: {
      vendor?: string;
      invoiceNumber?: string;
      fileName: string;
      mimeType: string;
      fileSize: number;
      dataUrl: string;
    }
  ) => Promise<void>;
  onUpdateCashReturned: (parentTx: CardTransaction, amount: number) => Promise<void>;
  onDeleteSplit: (tx: CardTransaction) => Promise<void>;
  theme?: 'dark' | 'light';
  busy: boolean;
}

export const CardholderPortalView: React.FC<Props> = ({
  mode,
  month,
  fiscalYearStartMonth,
  companyName,
  card,
  transactions,
  invoices,
  alerts,
  isAdminPreview = false,
  onLogExpense,
  onUploadInvoice,
  onDeleteInvoice,
  onAddCashSplit,
  onUpdateCashReturned,
  onDeleteSplit,
  theme = 'dark',
  busy,
}) => {
  const isLight = theme === 'light';
  const [timeframe, setTimeframe] = useState<'month' | 'fy'>('month');

  // Log Expense Modal
  const [logOpen, setLogOpen] = useState(false);
  const [expMerchant, setExpMerchant] = useState('');
  const [expCategory, setExpCategory] = useState<string>(MERCHANT_CATEGORIES[0]);
  const [expAmount, setExpAmount] = useState('');
  const [expDate, setExpDate] = useState(`${month}-15`);
  const [expHasReceipt, setExpHasReceipt] = useState(false);
  const [expIsCash, setExpIsCash] = useState(false);
  const [expNotes, setExpNotes] = useState('');
  const [expError, setExpError] = useState('');

  // Upload Invoice Modal
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadMode, setUploadMode] = useState<'linked' | 'standalone'>('standalone');
  const [uploadTxId, setUploadTxId] = useState('');
  const [uploadVendor, setUploadVendor] = useState('');
  const [uploadInvNo, setUploadInvNo] = useState('');
  const [uploadDate, setUploadDate] = useState(`${month}-15`);
  const [uploadAmount, setUploadAmount] = useState('');
  const [uploadNotes, setUploadNotes] = useState('');
  const [uploadFile, setUploadFile] = useState<PreparedInvoiceFile | null>(null);
  const [uploadError, setUploadError] = useState('');
  const [uploadDragging, setUploadDragging] = useState(false);
  const [preparingFile, setPreparingFile] = useState(false);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  // Add Cash Split Modal
  const [splitParent, setSplitParent] = useState<CardTransaction | null>(null);
  const [splitMerchant, setSplitMerchant] = useState('');
  const [splitCategory, setSplitCategory] = useState<string>(MERCHANT_CATEGORIES[5] ?? 'Office Supplies');
  const [splitAmount, setSplitAmount] = useState('');
  const [splitDate, setSplitDate] = useState(`${month}-15`);
  const [splitInvNo, setSplitInvNo] = useState('');
  const [splitNotes, setSplitNotes] = useState('');
  const [splitFile, setSplitFile] = useState<PreparedInvoiceFile | null>(null);
  const [splitHasReceipt, setSplitHasReceipt] = useState(true);
  const [splitError, setSplitError] = useState('');
  const [splitPreparing, setSplitPreparing] = useState(false);
  const splitInputRef = useRef<HTMLInputElement | null>(null);

  // Preview Modal
  const [previewInv, setPreviewInv] = useState<InvoiceRecord | null>(null);
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');

  // Cash returned drafts & inline confirms
  const [returnedDrafts, setReturnedDrafts] = useState<Record<string, string>>({});
  const [confirmDeleteInvId, setConfirmDeleteInvId] = useState<string | null>(null);
  const [confirmDeleteSplitId, setConfirmDeleteSplitId] = useState<string | null>(null);

  // Restrict strictly to this card's records
  const myTx = useMemo(
    () => transactions.filter((t) => t.cardId === card.id).sort((a, b) => b.date.localeCompare(a.date)),
    [transactions, card.id]
  );
  const myInvoices = useMemo(
    () => invoices.filter((i) => i.cardId === card.id).sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate)),
    [invoices, card.id]
  );
  const myAlerts = useMemo(
    () => alerts.filter((a) => a.cardId === card.id),
    [alerts, card.id]
  );

  const txById = useMemo(() => new Map(myTx.map((t) => [t.id, t])), [myTx]);
  const invoicesByTxId = useMemo(() => {
    const map = new Map<string, InvoiceRecord[]>();
    for (const inv of myInvoices) {
      const list = map.get(inv.transactionId) ?? [];
      list.push(inv);
      map.set(inv.transactionId, list);
    }
    return map;
  }, [myInvoices]);

  const monthTx = useMemo(() => myTx.filter((t) => t.month === month), [myTx, month]);
  const monthSpendTx = useMemo(() => monthTx.filter((t) => !t.parentTransactionId), [monthTx]);
  const monthInvoices = useMemo(() => myInvoices.filter((i) => i.month === month), [myInvoices, month]);
  const monthWithdrawals = useMemo(
    () => monthTx.filter((t) => isCashWithdrawalTx(t)),
    [monthTx]
  );

  const monthStats = useMemo(() => {
    const totalSpend = roundMoney(monthSpendTx.reduce((s, t) => s + t.amount, 0));
    const missingReceipts = monthSpendTx.filter((t) => !t.hasReceipt && !isCashWithdrawalTx(t)).length;
    const unaccountedCash = roundMoney(
      monthWithdrawals.reduce((s, w) => s + computeCashReconciliation(w, myTx).unaccountedBalance, 0)
    );
    const receiptedCount = monthSpendTx.filter((t) => t.hasReceipt).length;
    const receiptRate = monthSpendTx.length > 0 ? roundMoney((receiptedCount / monthSpendTx.length) * 100) : 100;
    const unmatchedUploads = monthInvoices.filter((i) => isUnmatchedInvoice(i)).length;
    const utilPct = card.monthlyLimit > 0 ? Math.min(100, (totalSpend / card.monthlyLimit) * 100) : 0;
    return {
      totalSpend,
      missingReceipts,
      unaccountedCash,
      receiptedCount,
      receiptRate,
      unmatchedUploads,
      utilPct,
    };
  }, [monthSpendTx, monthWithdrawals, monthInvoices, myTx, card.monthlyLimit]);

  // Summary / FY calculations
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
  const periodLabel = timeframe === 'month' ? formatMonthLabel(month) : `${fyLabel} (${fySpan})`;

  const periodTx = useMemo(
    () => myTx.filter((t) => (timeframe === 'month' ? t.month === month : fiscalMonthSet.has(t.month))),
    [myTx, timeframe, month, fiscalMonthSet]
  );
  const periodSpendTx = useMemo(() => periodTx.filter((t) => !t.parentTransactionId), [periodTx]);
  const periodAlerts = useMemo(
    () => myAlerts.filter((a) => (timeframe === 'month' ? a.month === month : fiscalMonthSet.has(a.month))),
    [myAlerts, timeframe, month, fiscalMonthSet]
  );
  const alertByTxId = useMemo(() => {
    const map = new Map<string, { count: number; deduction: number }>();
    for (const a of periodAlerts) {
      if (a.status === 'waived') continue;
      const prev = map.get(a.transactionId) ?? { count: 0, deduction: 0 };
      map.set(a.transactionId, {
        count: prev.count + 1,
        deduction: roundMoney(prev.deduction + a.deductionAmount),
      });
    }
    return map;
  }, [periodAlerts]);

  const summaryKpis = useMemo(() => {
    const totalSpend = roundMoney(periodSpendTx.reduce((s, t) => s + t.amount, 0));
    const txCount = periodSpendTx.length;
    const avgTx = txCount > 0 ? roundMoney(totalSpend / txCount) : 0;
    const maxTx = txCount > 0 ? roundMoney(Math.max(...periodSpendTx.map((t) => t.amount))) : 0;
    const receiptsOnFile = periodSpendTx.filter((t) => t.hasReceipt).length;
    const receiptRate = txCount > 0 ? roundMoney((receiptsOnFile / txCount) * 100) : 100;
    const periodLimit = roundMoney(card.monthlyLimit * (timeframe === 'fy' ? 12 : 1));
    const utilizationPct = periodLimit > 0 ? roundMoney((totalSpend / periodLimit) * 100) : 0;
    const activeAlerts = periodAlerts.filter((a) => a.status !== 'waived');
    const totalDeductions = roundMoney(activeAlerts.reduce((s, a) => s + a.deductionAmount, 0));
    return {
      totalSpend,
      txCount,
      avgTx,
      maxTx,
      receiptsOnFile,
      receiptRate,
      periodLimit,
      utilizationPct,
      totalDeductions,
      breachCount: activeAlerts.length,
    };
  }, [periodSpendTx, periodAlerts, card.monthlyLimit, timeframe]);

  const trendData = useMemo(() => {
    if (timeframe === 'fy') {
      return fiscalMonths.map((m) => {
        const mTx = periodSpendTx.filter((t) => t.month === m);
        const mAlerts = periodAlerts.filter((a) => a.month === m && a.status !== 'waived');
        const [y, mo] = m.split('-').map(Number);
        const shortLabel = new Intl.DateTimeFormat('en-US', { month: 'short' }).format(new Date(y, mo - 1, 1));
        return {
          label: `${shortLabel} '${String(y).slice(-2)}`,
          fullLabel: formatMonthLabel(m),
          spend: roundMoney(mTx.reduce((s, t) => s + t.amount, 0)),
          deductions: roundMoney(mAlerts.reduce((s, a) => s + a.deductionAmount, 0)),
          txCount: mTx.length,
        };
      });
    }
    const [y, mo] = month.split('-').map(Number);
    const daysInMonth = new Date(y, mo, 0).getDate();
    const byDay = new Map<string, { spend: number; deductions: number; txCount: number }>();
    for (const tx of periodSpendTx) {
      const prev = byDay.get(tx.date) ?? { spend: 0, deductions: 0, txCount: 0 };
      byDay.set(tx.date, {
        spend: roundMoney(prev.spend + tx.amount),
        deductions: prev.deductions,
        txCount: prev.txCount + 1,
      });
    }
    for (const a of periodAlerts) {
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
  }, [timeframe, fiscalMonths, periodSpendTx, periodAlerts, month]);

  const categoryData = useMemo(() => {
    const map = new Map<string, { category: string; spend: number; count: number }>();
    for (const tx of periodSpendTx) {
      const prev = map.get(tx.category) ?? { category: tx.category, spend: 0, count: 0 };
      map.set(tx.category, {
        category: tx.category,
        spend: roundMoney(prev.spend + tx.amount),
        count: prev.count + 1,
      });
    }
    return Array.from(map.values()).sort((a, b) => b.spend - a.spend).slice(0, 8);
  }, [periodSpendTx]);

  const dayOfWeekData = useMemo(() => {
    const map = new Map<DayOfWeek, { day: DayOfWeek; spend: number; count: number; isWeekend: boolean }>();
    for (const d of WEEK_DAYS) {
      map.set(d, { day: d, spend: 0, count: 0, isWeekend: d === 'Sat' || d === 'Sun' });
    }
    for (const tx of periodSpendTx) {
      const entry = map.get(tx.dayOfWeek);
      if (entry) {
        entry.spend = roundMoney(entry.spend + tx.amount);
        entry.count += 1;
      }
    }
    return WEEK_DAYS.map((d) => map.get(d)!);
  }, [periodSpendTx]);

  const openLogModal = () => {
    setExpMerchant('');
    setExpCategory(MERCHANT_CATEGORIES[0]);
    setExpAmount('');
    setExpDate(`${month}-15`);
    setExpHasReceipt(false);
    setExpIsCash(false);
    setExpNotes('');
    setExpError('');
    setLogOpen(true);
  };

  const handleLogSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expMerchant.trim()) {
      setExpError('Enter the merchant or vendor name.');
      return;
    }
    const amt = Number(expAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setExpError('Enter a valid positive amount.');
      return;
    }
    if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(expDate)) {
      setExpError('Enter a valid date (YYYY-MM-DD).');
      return;
    }
    await onLogExpense(card, {
      merchant: expMerchant.trim(),
      category: expIsCash ? 'Cash Advance' : expCategory,
      amount: amt,
      date: expDate,
      hasReceipt: expHasReceipt,
      notes: expNotes.trim(),
      isCashWithdrawal: expIsCash || expCategory === 'Cash Advance',
    });
    setLogOpen(false);
  };

  const openUploadModal = (tx?: CardTransaction) => {
    if (tx) {
      setUploadMode('linked');
      setUploadTxId(tx.id);
      setUploadVendor(tx.merchant);
      setUploadDate(tx.date);
      setUploadAmount(String(tx.amount));
    } else {
      setUploadMode('standalone');
      setUploadTxId(monthTx[0]?.id ?? myTx[0]?.id ?? '');
      setUploadVendor('');
      setUploadDate(`${month}-15`);
      setUploadAmount('');
    }
    setUploadInvNo('');
    setUploadNotes('');
    setUploadFile(null);
    setUploadError('');
    setUploadOpen(true);
  };

  const handleFilePick = async (file: File | null | undefined, target: 'upload' | 'split') => {
    if (!file) return;
    if (target === 'upload') {
      setUploadError('');
      setPreparingFile(true);
      try {
        setUploadFile(await prepareInvoiceFile(file));
      } catch (err) {
        setUploadError(err instanceof Error ? err.message : 'Could not process file.');
      } finally {
        setPreparingFile(false);
      }
    } else {
      setSplitError('');
      setSplitPreparing(true);
      try {
        setSplitFile(await prepareInvoiceFile(file));
        setSplitHasReceipt(true);
      } catch (err) {
        setSplitError(err instanceof Error ? err.message : 'Could not process file.');
      } finally {
        setSplitPreparing(false);
      }
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const tx = uploadMode === 'linked' ? txById.get(uploadTxId) : undefined;
    if (uploadMode === 'linked' && !tx) {
      setUploadError('Select an expense or switch to "Save before statement".');
      return;
    }
    if (!uploadVendor.trim()) {
      setUploadError('Vendor name is required.');
      return;
    }
    const amt = Number(uploadAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setUploadError('Enter a valid amount.');
      return;
    }
    if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(uploadDate)) {
      setUploadError('Enter a valid date (YYYY-MM-DD).');
      return;
    }
    if (!uploadFile) {
      setUploadError('Please attach an invoice image or PDF.');
      return;
    }
    await onUploadInvoice({
      transaction: tx ?? null,
      card,
      vendor: uploadVendor.trim(),
      invoiceNumber: uploadInvNo.trim(),
      invoiceDate: uploadDate,
      amount: amt,
      fileName: uploadFile.fileName,
      mimeType: uploadFile.mimeType,
      fileSize: uploadFile.fileSize,
      dataUrl: uploadFile.dataUrl,
      notes: uploadNotes.trim(),
    });
    setUploadOpen(false);
    setUploadFile(null);
  };

  const openSplitModal = (parent: CardTransaction) => {
    const recon = computeCashReconciliation(parent, myTx);
    setSplitParent(parent);
    setSplitMerchant('');
    setSplitCategory(MERCHANT_CATEGORIES[5] ?? 'Office Supplies');
    setSplitAmount(recon.unaccountedBalance > 0 ? String(recon.unaccountedBalance) : '');
    setSplitDate(parent.date);
    setSplitInvNo('');
    setSplitNotes('');
    setSplitFile(null);
    setSplitHasReceipt(true);
    setSplitError('');
  };

  const handleSplitSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!splitParent) return;
    if (!splitMerchant.trim()) {
      setSplitError('Enter the merchant or supplier paid in cash.');
      return;
    }
    const amt = Number(splitAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setSplitError('Enter a valid positive amount.');
      return;
    }
    await onAddCashSplit(
      splitParent,
      card,
      {
        merchant: splitMerchant.trim(),
        category: splitCategory,
        amount: amt,
        date: splitDate,
        hasReceipt: splitHasReceipt || Boolean(splitFile),
        notes: splitNotes.trim(),
      },
      splitFile
        ? {
            vendor: splitMerchant.trim(),
            invoiceNumber: splitInvNo.trim(),
            fileName: splitFile.fileName,
            mimeType: splitFile.mimeType,
            fileSize: splitFile.fileSize,
            dataUrl: splitFile.dataUrl,
          }
        : undefined
    );
    setSplitParent(null);
    setSplitFile(null);
  };

  const triggerDownload = (dataUrl: string, fileName: string) => {
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePreviewInvoice = async (inv: InvoiceRecord) => {
    setPreviewInv(inv);
    setPreviewDataUrl(null);
    setPreviewError('');
    if (!inv.hasFile) {
      setPreviewError('No file is stored for this upload.');
      return;
    }
    setPreviewLoading(true);
    try {
      const fileRec = await getInvoiceFile(inv.id);
      if (!fileRec) setPreviewError('Stored file not found.');
      else setPreviewDataUrl(fileRec.dataUrl);
    } catch {
      setPreviewError('Could not load invoice file.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleDownloadInvoice = async (inv: InvoiceRecord) => {
    if (!inv.hasFile) return;
    try {
      const fileRec = await getInvoiceFile(inv.id);
      if (fileRec?.dataUrl) triggerDownload(fileRec.dataUrl, fileRec.fileName || inv.fileName);
    } catch {
      handlePreviewInvoice(inv);
    }
  };

  const handleDownloadSummaryCsv = () => {
    const slug = `${card.employeeId}-${card.last4}-${timeframe === 'fy' ? fyLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-') : month}`;
    const rows: (string | number)[][] = [];
    rows.push(['Overview', 'Cardholder', card.cardholderName, '', '']);
    rows.push(['Overview', 'Period', periodLabel, '', '']);
    rows.push(['Overview', 'Total Spend', summaryKpis.totalSpend.toFixed(2), summaryKpis.txCount, summaryKpis.totalDeductions.toFixed(2)]);
    rows.push(['Overview', 'Receipts On File %', `${summaryKpis.receiptRate.toFixed(1)}%`, summaryKpis.receiptsOnFile, '0.00']);
    for (const r of trendData) {
      rows.push([timeframe === 'fy' ? 'Monthly Trend' : 'Daily Trend', r.fullLabel, r.spend.toFixed(2), r.txCount, r.deductions.toFixed(2)]);
    }
    for (const c of categoryData) {
      rows.push(['Category', c.category, c.spend.toFixed(2), c.count, '0.00']);
    }
    for (const d of dayOfWeekData) {
      rows.push(['Day of Week', d.day, d.spend.toFixed(2), d.count, '0.00']);
    }
    downloadCsv(`my-expense-summary-${slug}.csv`, ['Section', 'Label', 'Spend', 'Count', 'Deductions'], rows);
  };

  const handleDownloadTransactionsCsv = () => {
    const slug = `${card.employeeId}-${card.last4}-${timeframe === 'fy' ? fyLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-') : month}`;
    downloadCsv(
      `my-card-transactions-${slug}.csv`,
      ['Date', 'Day', 'Type', 'Merchant', 'Category', 'Amount', 'Receipt', 'Status', 'Deduction', 'Notes'],
      periodTx.map((tx) => {
        const alertInfo = alertByTxId.get(tx.id);
        return [
          tx.date,
          tx.dayOfWeek,
          tx.parentTransactionId ? 'Cash split' : isCashWithdrawalTx(tx) ? 'Cash withdrawal' : 'Card charge',
          tx.merchant,
          tx.category,
          tx.amount.toFixed(2),
          tx.hasReceipt ? 'On file' : 'Missing',
          tx.complianceStatus,
          (alertInfo?.deduction ?? 0).toFixed(2),
          tx.notes,
        ];
      })
    );
  };

  const spendColor = isLight ? '#0284C7' : '#38BDF8';
  const deductionColor = isLight ? '#DC2626' : '#EF4444';
  const weekendColor = isLight ? '#D97706' : '#F59E0B';
  const gridStroke = isLight ? 'rgba(15,23,42,0.08)' : 'rgba(148,163,184,0.1)';
  const axisTickColor = isLight ? '#475569' : '#94A3B8';
  const tooltipStyle = {
    backgroundColor: isLight ? 'rgba(255, 255, 255, 0.96)' : 'rgba(11, 16, 27, 0.95)',
    borderRadius: '10px',
    border: isLight ? '1px solid rgba(15, 23, 42, 0.12)' : '1px solid rgba(255, 255, 255, 0.1)',
    fontSize: '12px',
    color: isLight ? '#0F172A' : '#F1F5F9',
    boxShadow: isLight ? '0 10px 25px rgba(15, 23, 42, 0.12)' : '0 14px 30px rgba(0, 0, 0, 0.6)',
  };

  return (
    <div className="space-y-6">
      {isAdminPreview && (
        <div className="px-4 py-2.5 rounded-xl bg-sky-400/10 border border-sky-400/25 text-xs text-sky-200 flex items-center justify-between gap-3 no-print">
          <span>
            Previewing the restricted <strong>Cardholder Portal</strong> as{' '}
            <strong>{card.cardholderName}</strong> ({card.cardholderEmail || 'no email linked yet'}). Cardholders can only view and upload for their own card.
          </span>
        </div>
      )}

      {mode === 'tracker' ? (
        <div className="space-y-6">
          {/* Card Identity & Action Header */}
          <div className="obsidian-panel rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-sky-400/10 border border-sky-400/25 flex items-center justify-center text-sky-400 shrink-0">
                <CreditCard className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="font-display text-base font-semibold text-slate-100 truncate">
                  {card.cardholderName}
                  <span className="ml-2 text-xs font-mono font-normal text-slate-400">
                    {card.network} •••• {card.last4}
                  </span>
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  {card.department} · {formatMonthLabel(month)} · Limit{' '}
                  <span className="font-mono text-slate-200">{formatCurrency(card.monthlyLimit)}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={openLogModal}
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium obsidian-btn-ghost rounded-lg cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Log Expense
              </button>
              <button
                onClick={() => openUploadModal()}
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs obsidian-btn-primary rounded-lg cursor-pointer disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload Invoice
              </button>
            </div>
          </div>

          {/* 4 Personal Tracker KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="obsidian-panel rounded-xl p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Month Spend</span>
                <Wallet className="w-3.5 h-3.5 text-sky-400/80" />
              </div>
              <div className="mt-1.5 text-xl font-mono font-semibold text-slate-50 tabular-nums">
                {formatCurrency(monthStats.totalSpend)}
              </div>
              <div className="mt-2 h-1.5 bg-white/[0.08] rounded-full overflow-hidden">
                <div
                  className={`h-full ${
                    monthStats.totalSpend > card.monthlyLimit
                      ? 'bg-red-500'
                      : monthStats.utilPct >= 80
                        ? 'bg-amber-400'
                        : 'bg-sky-400'
                  }`}
                  style={{ width: `${monthStats.utilPct}%` }}
                />
              </div>
            </div>

            <div className="obsidian-panel rounded-xl p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Uploads This Month</span>
                <FileUp className="w-3.5 h-3.5 text-emerald-400/80" />
              </div>
              <div className="mt-1.5 text-xl font-mono font-semibold text-slate-50 tabular-nums">
                {monthInvoices.length}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {monthStats.unmatchedUploads > 0
                  ? `${monthStats.unmatchedUploads} waiting for statement`
                  : `${monthStats.receiptRate.toFixed(0)}% of charges receipted`}
              </div>
            </div>

            <div className="obsidian-panel rounded-xl p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Receipts Needed</span>
                <Receipt className={`w-3.5 h-3.5 ${monthStats.missingReceipts > 0 ? 'text-amber-400/80' : 'text-emerald-400/80'}`} />
              </div>
              <div className={`mt-1.5 text-xl font-mono font-semibold tabular-nums ${monthStats.missingReceipts > 0 ? 'text-amber-400' : 'text-emerald-400'}`}>
                {monthStats.missingReceipts}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {monthStats.missingReceipts > 0 ? 'Upload photos or PDFs' : 'All up to date'}
              </div>
            </div>

            <div className="obsidian-panel rounded-xl p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Unaccounted Cash</span>
                <Banknote className={`w-3.5 h-3.5 ${monthStats.unaccountedCash > 0 ? 'text-red-400/80' : 'text-emerald-400/80'}`} />
              </div>
              <div className={`mt-1.5 text-xl font-mono font-semibold tabular-nums ${monthStats.unaccountedCash > 0 ? 'text-red-400' : 'text-emerald-400'}`}>
                {formatCurrency(monthStats.unaccountedCash)}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {monthWithdrawals.length} cash withdrawal{monthWithdrawals.length === 1 ? '' : 's'}
              </div>
            </div>
          </div>

          {/* Cash Withdrawals Breakdown */}
          {monthWithdrawals.length > 0 && (
            <div className="space-y-3">
              <h3 className="font-display text-sm font-semibold text-slate-100">
                Cash Withdrawals to Reconcile
              </h3>
              {monthWithdrawals.map((parent) => {
                const recon = computeCashReconciliation(parent, myTx);
                const pct = parent.amount > 0 ? Math.min(100, (recon.accountedTotal / parent.amount) * 100) : 0;
                const draftVal = returnedDrafts[parent.id] ?? String(recon.cashReturned);
                const dirty = Number.isFinite(Number(draftVal)) && Math.abs(Number(draftVal) - recon.cashReturned) > 0.009;
                return (
                  <div key={parent.id} className="obsidian-panel rounded-xl overflow-hidden">
                    <div className="p-4 border-b border-white/[0.065]">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="text-sm font-semibold text-slate-100">
                            {parent.merchant}{' '}
                            <span className="text-xs font-mono font-normal text-slate-400 ml-1">
                              · {parent.date}
                            </span>
                          </div>
                          <div className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
                            Withdrawn {formatCurrency(parent.amount)} · Accounted {formatCurrency(recon.accountedTotal)} ·{' '}
                            <span className={recon.unaccountedBalance > 0 ? 'text-red-400' : 'text-emerald-400'}>
                              {recon.unaccountedBalance > 0
                                ? `${formatCurrency(recon.unaccountedBalance)} unaccounted`
                                : 'Fully reconciled'}
                            </span>
                          </div>
                        </div>
                        <button
                          onClick={() => openSplitModal(parent)}
                          disabled={busy}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs obsidian-btn-primary rounded-lg cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add Cash Expense
                        </button>
                      </div>
                      <div className="mt-3 h-1.5 bg-white/[0.07] rounded-full overflow-hidden">
                        <div
                          className={`h-full ${
                            recon.status === 'reconciled'
                              ? 'bg-emerald-400'
                              : recon.status === 'partial'
                                ? 'bg-amber-400'
                                : 'bg-red-500'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                        <span className="text-slate-400">Cash returned:</span>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={draftVal}
                          onChange={(e) => setReturnedDrafts((p) => ({ ...p, [parent.id]: e.target.value }))}
                          className="w-24 px-2 py-1 font-mono obsidian-input rounded-md text-xs"
                        />
                        <button
                          onClick={() => {
                            const val = Number(draftVal);
                            if (Number.isFinite(val) && val >= 0) onUpdateCashReturned(parent, val);
                          }}
                          disabled={busy || !dirty}
                          className="px-2.5 py-1 obsidian-btn-ghost rounded-md text-xs cursor-pointer disabled:opacity-40"
                        >
                          Save
                        </button>
                      </div>
                    </div>

                    {recon.childTransactions.length > 0 && (
                      <div className="divide-y divide-white/[0.045]">
                        {recon.childTransactions.map((child) => {
                          const cInvs = invoicesByTxId.get(child.id) ?? [];
                          return (
                            <div key={child.id} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                              <div>
                                <span className="font-medium text-slate-100">{child.merchant}</span>
                                <span className="text-slate-400 ml-2">{child.category} · {child.date}</span>
                              </div>
                              <div className="flex items-center gap-3">
                                <span className="font-mono text-slate-100 tabular-nums">{formatCurrency(child.amount)}</span>
                                <span className={child.hasReceipt ? 'text-emerald-400' : 'text-amber-400'}>
                                  {child.hasReceipt ? `${cInvs.length || 1} receipt` : 'Missing'}
                                </span>
                                <button
                                  onClick={() => openUploadModal(child)}
                                  className="p-1 text-slate-400 hover:text-sky-300 cursor-pointer"
                                  title="Upload receipt"
                                >
                                  <Upload className="w-3.5 h-3.5" />
                                </button>
                                {confirmDeleteSplitId === child.id ? (
                                  <button
                                    onClick={async () => {
                                      await onDeleteSplit(child);
                                      setConfirmDeleteSplitId(null);
                                    }}
                                    className="px-1.5 py-0.5 text-[11px] text-red-300 bg-red-500/15 border border-red-500/30 rounded cursor-pointer"
                                  >
                                    Remove
                                  </button>
                                ) : (
                                  <button
                                    onClick={() => setConfirmDeleteSplitId(child.id)}
                                    className="p-1 text-slate-500 hover:text-red-400 cursor-pointer"
                                    title="Remove split item"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* My Expenses & Receipt Tracker */}
          <div className="obsidian-panel rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-white/[0.065] flex items-center justify-between">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-100">
                  My Expense Tracker
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {monthTx.length} entries in {formatMonthLabel(month)}
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-white/[0.025] text-left text-slate-400 border-b border-white/[0.07]">
                    <th className="py-2.5 px-5">Date</th>
                    <th className="py-2.5 px-4">Merchant</th>
                    <th className="py-2.5 px-4">Category</th>
                    <th className="py-2.5 px-4 text-right">Amount</th>
                    <th className="py-2.5 px-4">Receipt</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-5 text-right">Upload</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {monthTx.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-400">
                        No expenses logged for {formatMonthLabel(month)}. Click &ldquo;Log Expense&rdquo; to track a purchase or withdrawal.
                      </td>
                    </tr>
                  ) : (
                    monthTx.map((tx) => {
                      const txInvs = invoicesByTxId.get(tx.id) ?? [];
                      return (
                        <tr key={tx.id} className="hover:bg-white/[0.025]">
                          <td className="py-2.5 px-5 font-mono text-slate-300 tabular-nums whitespace-nowrap">
                            {tx.date}
                          </td>
                          <td className="py-2.5 px-4 text-slate-100">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span>{tx.merchant}</span>
                              {tx.parentTransactionId && (
                                <span className="text-[10px] text-sky-300 bg-sky-400/10 border border-sky-400/20 px-1.5 py-0.5 rounded">
                                  Cash split
                                </span>
                              )}
                              {isCashWithdrawalTx(tx) && (
                                <span className="text-[10px] text-amber-300 bg-amber-500/10 border border-amber-500/20 px-1.5 py-0.5 rounded">
                                  Cash withdrawal
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-4 text-slate-400">{tx.category}</td>
                          <td className="py-2.5 px-4 text-right font-mono font-medium text-slate-100 tabular-nums">
                            {formatCurrency(tx.amount)}
                          </td>
                          <td className="py-2.5 px-4">
                            {txInvs.length > 0 ? (
                              <button
                                onClick={() => handlePreviewInvoice(txInvs[0])}
                                className="text-emerald-400 hover:underline font-medium cursor-pointer"
                              >
                                {txInvs.length} file{txInvs.length === 1 ? '' : 's'}
                              </button>
                            ) : tx.hasReceipt ? (
                              <span className="text-emerald-400">On file</span>
                            ) : (
                              <span className="text-amber-400">Missing</span>
                            )}
                          </td>
                          <td className="py-2.5 px-4">
                            {tx.complianceStatus === 'violation' ? (
                              <span className="text-red-400 font-medium">Review needed</span>
                            ) : tx.complianceStatus === 'compliant' ? (
                              <span className="inline-flex items-center gap-1 text-emerald-400">
                                <CheckCircle2 className="w-3 h-3" />
                                Clear
                              </span>
                            ) : (
                              <span className="text-slate-400 capitalize">{tx.complianceStatus}</span>
                            )}
                          </td>
                          <td className="py-2.5 px-5 text-right">
                            <button
                              onClick={() => openUploadModal(tx)}
                              disabled={busy}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium obsidian-btn-ghost rounded-md cursor-pointer"
                            >
                              <Upload className="w-3 h-3" />
                              Upload
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* My Uploaded Invoices Table */}
          <div className="obsidian-panel rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-white/[0.065]">
              <h3 className="font-display text-sm font-semibold text-slate-100">
                My Uploaded Invoices &amp; Receipts
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-white/[0.025] text-left text-slate-400 border-b border-white/[0.07]">
                    <th className="py-2.5 px-5">Vendor</th>
                    <th className="py-2.5 px-4">File</th>
                    <th className="py-2.5 px-4 text-right">Amount</th>
                    <th className="py-2.5 px-4">Review</th>
                    <th className="py-2.5 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {monthInvoices.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-400">
                        No invoice files uploaded for {formatMonthLabel(month)} yet.
                      </td>
                    </tr>
                  ) : (
                    monthInvoices.map((inv) => (
                      <tr key={inv.id} className="hover:bg-white/[0.025]">
                        <td className="py-2.5 px-5">
                          <div className="font-medium text-slate-100">{inv.vendor}</div>
                          <div className="text-[11px] font-mono text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                            <span>{inv.invoiceDate}{inv.invoiceNumber ? ` · #${inv.invoiceNumber}` : ''}</span>
                            {isUnmatchedInvoice(inv) && (
                              <span className="font-sans text-[10px] font-medium text-sky-300 bg-sky-400/10 border border-sky-400/20 px-1.5 py-0.5 rounded">
                                Waiting for statement
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-4">
                          <div className="flex items-center gap-1.5 text-slate-300">
                            {inv.mimeType === 'application/pdf' ? (
                              <FileText className="w-3.5 h-3.5 text-red-400" />
                            ) : (
                              <ImageIcon className="w-3.5 h-3.5 text-sky-400" />
                            )}
                            <span className="truncate max-w-[160px]">{inv.fileName}</span>
                          </div>
                          <div className="text-[11px] font-mono text-slate-500">{formatInvoiceFileSize(inv.fileSize)}</div>
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-slate-100 tabular-nums">
                          {formatCurrency(inv.amount)}
                        </td>
                        <td className="py-2.5 px-4">
                          <span
                            className={`capitalize font-medium ${
                              inv.status === 'verified'
                                ? 'text-emerald-400'
                                : inv.status === 'rejected'
                                  ? 'text-red-400'
                                  : 'text-amber-400'
                            }`}
                          >
                            {inv.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-5">
                          <div className="flex items-center justify-end gap-1">
                            {inv.hasFile && (
                              <>
                                <button
                                  onClick={() => handlePreviewInvoice(inv)}
                                  className="p-1.5 text-slate-400 hover:text-sky-300 cursor-pointer"
                                  title="Preview"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => handleDownloadInvoice(inv)}
                                  className="p-1.5 text-slate-400 hover:text-slate-100 cursor-pointer"
                                  title="Download"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                            {inv.status === 'pending' && (
                              confirmDeleteInvId === inv.id ? (
                                <button
                                  onClick={async () => {
                                    await onDeleteInvoice(inv);
                                    setConfirmDeleteInvId(null);
                                  }}
                                  className="px-2 py-0.5 text-[11px] text-red-300 bg-red-500/15 border border-red-500/30 rounded cursor-pointer"
                                >
                                  Confirm
                                </button>
                              ) : (
                                <button
                                  onClick={() => setConfirmDeleteInvId(inv.id)}
                                  className="p-1.5 text-slate-500 hover:text-red-400 cursor-pointer"
                                  title="Delete pending upload"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        /* PERSONAL SUMMARY & DOWNLOADS MODE */
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 no-print">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-100">
                My Personal Expense Summary
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                View and download your own spending records for personal tracking.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-1 bg-white/[0.04] border border-white/[0.07] rounded-lg">
                <button
                  onClick={() => setTimeframe('month')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border cursor-pointer ${
                    timeframe === 'month'
                      ? 'bg-sky-400/15 text-sky-300 border-sky-400/25'
                      : 'text-slate-400 border-transparent hover:text-slate-200'
                  }`}
                >
                  {formatMonthLabel(month).split(' ')[0]}
                </button>
                <button
                  onClick={() => setTimeframe('fy')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border cursor-pointer ${
                    timeframe === 'fy'
                      ? 'bg-sky-400/15 text-sky-300 border-sky-400/25'
                      : 'text-slate-400 border-transparent hover:text-slate-200'
                  }`}
                >
                  {fyLabel}
                </button>
              </div>
              <button
                onClick={handleDownloadSummaryCsv}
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

          <div className="space-y-6 print-container">
            <div className="obsidian-panel rounded-xl p-6">
              <div className="pb-5 border-b border-white/[0.07]">
                <div className="text-xs text-slate-400">
                  {companyName} · Personal Cardholder Record · {periodLabel}
                </div>
                <h3 className="font-display text-xl font-semibold text-slate-50 mt-1">
                  {card.cardholderName}
                  <span className="text-sm font-mono font-normal text-slate-400 ml-2">
                    {card.network} •••• {card.last4}
                  </span>
                </h3>
                <div className="text-xs text-slate-400 mt-1">
                  {card.department} · {card.employeeId}
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-5">
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>{timeframe === 'fy' ? 'Annual Spend' : 'Month Spend'}</span>
                    <Wallet className="w-3.5 h-3.5 text-sky-400/80" />
                  </div>
                  <div className="mt-1 text-lg font-mono font-semibold text-slate-50 tabular-nums">
                    {formatCurrency(summaryKpis.totalSpend)}
                  </div>
                  <div className="mt-1 text-[11px] font-mono text-slate-500">
                    {summaryKpis.utilizationPct.toFixed(1)}% of {formatCurrency(summaryKpis.periodLimit)}
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>Transactions</span>
                    <BarChart3 className="w-3.5 h-3.5 text-sky-400/80" />
                  </div>
                  <div className="mt-1 text-lg font-mono font-semibold text-slate-50 tabular-nums">
                    {summaryKpis.txCount}
                  </div>
                  <div className="mt-1 text-[11px] font-mono text-slate-500">
                    Avg {formatCurrency(summaryKpis.avgTx)}
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>Receipts On File</span>
                    <Receipt className="w-3.5 h-3.5 text-emerald-400/80" />
                  </div>
                  <div className="mt-1 text-lg font-mono font-semibold text-emerald-400 tabular-nums">
                    {summaryKpis.receiptRate.toFixed(0)}%
                  </div>
                  <div className="mt-1 text-[11px] font-mono text-slate-500">
                    {summaryKpis.receiptsOnFile} of {summaryKpis.txCount}
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>Flagged Deductions</span>
                    <AlertTriangle className="w-3.5 h-3.5 text-red-400/80" />
                  </div>
                  <div className="mt-1 text-lg font-mono font-semibold text-red-400 tabular-nums">
                    {formatCurrency(summaryKpis.totalDeductions)}
                  </div>
                  <div className="mt-1 text-[11px] font-mono text-slate-500">
                    {summaryKpis.breachCount} item{summaryKpis.breachCount === 1 ? '' : 's'}
                  </div>
                </div>
              </div>
            </div>

            <div className="obsidian-panel rounded-xl p-6">
              <h4 className="font-display text-sm font-semibold text-slate-100 mb-3">
                {timeframe === 'fy' ? 'Monthly Spend Trend' : 'Daily Spend Trend'}
              </h4>
              <div className="h-[220px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={trendData} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                    <XAxis dataKey="label" tick={{ fill: axisTickColor, fontSize: 11 }} axisLine={{ stroke: gridStroke }} tickLine={false} />
                    <YAxis tick={{ fill: '#64748B', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={tooltipStyle} formatter={(v: unknown, n: unknown) => [formatCurrency(Number(v ?? 0)), n === 'spend' ? 'Spend' : 'Deductions']} />
                    {timeframe === 'fy' && card.monthlyLimit > 0 && (
                      <ReferenceLine y={card.monthlyLimit} stroke={weekendColor} strokeDasharray="4 4" />
                    )}
                    <Bar dataKey="spend" fill={spendColor} radius={[3, 3, 0, 0]} maxBarSize={28} />
                    <Bar dataKey="deductions" fill={deductionColor} radius={[3, 3, 0, 0]} maxBarSize={28} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="obsidian-panel rounded-xl p-6">
                <h4 className="font-display text-sm font-semibold text-slate-100 mb-3">Spend by Category</h4>
                {categoryData.length === 0 ? (
                  <div className="h-[200px] flex items-center justify-center text-xs text-slate-500">No spend recorded.</div>
                ) : (
                  <div className="h-[200px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={categoryData} layout="vertical" margin={{ top: 0, right: 12, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} horizontal={false} />
                        <XAxis type="number" tick={{ fill: '#64748B', fontSize: 10 }} axisLine={false} tickLine={false} />
                        <YAxis type="category" dataKey="category" width={118} tick={{ fill: axisTickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                        <Tooltip contentStyle={tooltipStyle} formatter={(v: unknown) => [formatCurrency(Number(v ?? 0)), 'Spend']} />
                        <Bar dataKey="spend" fill={spendColor} radius={[0, 4, 4, 0]} maxBarSize={20} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              <div className="obsidian-panel rounded-xl p-6">
                <h4 className="font-display text-sm font-semibold text-slate-100 mb-3">Spend by Day of Week</h4>
                <div className="h-[200px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={dayOfWeekData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                      <XAxis dataKey="day" tick={{ fill: axisTickColor, fontSize: 11 }} axisLine={{ stroke: gridStroke }} tickLine={false} />
                      <YAxis tick={{ fill: '#64748B', fontSize: 10 }} axisLine={false} tickLine={false} />
                      <Tooltip contentStyle={tooltipStyle} formatter={(v: unknown) => [formatCurrency(Number(v ?? 0)), 'Spend']} />
                      <Bar dataKey="spend" radius={[4, 4, 0, 0]} maxBarSize={28}>
                        {dayOfWeekData.map((d) => (
                          <Cell key={d.day} fill={d.isWeekend ? weekendColor : spendColor} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            <div className="obsidian-panel rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-white/[0.065]">
                <h4 className="font-display text-sm font-semibold text-slate-100">
                  Itemized Ledger ({periodTx.length})
                </h4>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-white/[0.025] text-left text-slate-400 border-b border-white/[0.07]">
                      <th className="py-2.5 px-5">Date</th>
                      <th className="py-2.5 px-4">Merchant</th>
                      <th className="py-2.5 px-4">Category</th>
                      <th className="py-2.5 px-4 text-right">Amount</th>
                      <th className="py-2.5 px-4">Receipt</th>
                      <th className="py-2.5 px-5 text-right">Deduction</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {periodTx.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-400">
                          No transactions recorded in {periodLabel}.
                        </td>
                      </tr>
                    ) : (
                      periodTx.map((tx) => {
                        const alertInfo = alertByTxId.get(tx.id);
                        return (
                          <tr key={tx.id}>
                            <td className="py-2.5 px-5 font-mono text-slate-300 tabular-nums whitespace-nowrap">{tx.date}</td>
                            <td className="py-2.5 px-4 text-slate-100">
                              {tx.merchant}
                              {tx.parentTransactionId && (
                                <span className="ml-1.5 text-[10px] text-sky-300 bg-sky-400/10 border border-sky-400/20 px-1.5 py-0.5 rounded">
                                  Cash split
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-4 text-slate-400">{tx.category}</td>
                            <td className="py-2.5 px-4 text-right font-mono text-slate-100 tabular-nums">{formatCurrency(tx.amount)}</td>
                            <td className="py-2.5 px-4">
                              <span className={tx.hasReceipt ? 'text-emerald-400' : 'text-amber-400'}>
                                {tx.hasReceipt ? 'On file' : 'Missing'}
                              </span>
                            </td>
                            <td className={`py-2.5 px-5 text-right font-mono tabular-nums ${alertInfo?.deduction ? 'text-red-400 font-semibold' : 'text-slate-600'}`}>
                              {alertInfo?.deduction ? `-${formatCurrency(alertInfo.deduction)}` : '—'}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Log Expense Modal */}
      {logOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="obsidian-modal rounded-2xl w-full max-w-md">
            <div className="px-6 py-4 border-b border-white/[0.07] flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-100">Log Personal Card Expense</h3>
              <button onClick={() => setLogOpen(false)} className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleLogSubmit} className="p-6 space-y-4">
              {expError && (
                <div className="text-xs text-red-300 bg-red-500/10 border border-red-500/25 rounded-lg px-3 py-2">{expError}</div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Date</label>
                  <input type="date" value={expDate} onChange={(e) => setExpDate(e.target.value)} className="w-full px-3 py-2 text-sm font-mono obsidian-input rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Amount</label>
                  <input type="number" min="0.01" step="0.01" value={expAmount} onChange={(e) => setExpAmount(e.target.value)} className="w-full px-3 py-2 text-sm font-mono obsidian-input rounded-lg" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Merchant / Description</label>
                <input type="text" value={expMerchant} onChange={(e) => setExpMerchant(e.target.value)} placeholder="e.g. Fuel Station or ATM Withdrawal" className="w-full px-3 py-2 text-sm obsidian-input rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Category</label>
                <select
                  value={expIsCash ? 'Cash Advance' : expCategory}
                  onChange={(e) => {
                    setExpCategory(e.target.value);
                    if (e.target.value === 'Cash Advance') setExpIsCash(true);
                  }}
                  className="w-full px-3 py-2 text-sm obsidian-input rounded-lg"
                >
                  {MERCHANT_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div className="space-y-2 text-xs text-slate-300">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={expHasReceipt} onChange={(e) => setExpHasReceipt(e.target.checked)} className="accent-sky-400" />
                  I have a physical receipt for this expense
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={expIsCash} onChange={(e) => setExpIsCash(e.target.checked)} className="accent-amber-400" />
                  This is a cash withdrawal (split into multiple receipts later)
                </label>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Notes (optional)</label>
                <input type="text" maxLength={300} value={expNotes} onChange={(e) => setExpNotes(e.target.value)} className="w-full px-3 py-2 text-sm obsidian-input rounded-lg" />
              </div>
              <div className="pt-1 flex justify-end gap-2">
                <button type="button" onClick={() => setLogOpen(false)} className="px-4 py-2 text-sm obsidian-btn-ghost rounded-lg cursor-pointer">Cancel</button>
                <button type="submit" disabled={busy} className="px-4 py-2 text-sm obsidian-btn-primary rounded-lg cursor-pointer disabled:opacity-50">Save Expense</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Upload Invoice Modal */}
      {uploadOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="obsidian-modal rounded-2xl w-full max-w-lg my-8">
            <div className="px-6 py-4 border-b border-white/[0.07] flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-100">Upload Receipt / Invoice</h3>
              <button onClick={() => setUploadOpen(false)} className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleUploadSubmit} className="p-6 space-y-4">
              {uploadError && (
                <div className="text-xs text-red-300 bg-red-500/10 border border-red-500/25 rounded-lg px-3 py-2">{uploadError}</div>
              )}
              <div className="flex items-center gap-1 p-1 bg-white/[0.04] border border-white/[0.07] rounded-lg">
                <button
                  type="button"
                  onClick={() => setUploadMode('standalone')}
                  className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md border cursor-pointer transition-colors ${
                    uploadMode === 'standalone'
                      ? 'bg-sky-400/15 text-sky-300 border-sky-400/25'
                      : 'text-slate-400 border-transparent hover:text-slate-200'
                  }`}
                >
                  Save before statement arrives
                </button>
                <button
                  type="button"
                  disabled={myTx.length === 0}
                  onClick={() => {
                    setUploadMode('linked');
                    const t = txById.get(uploadTxId) ?? monthTx[0] ?? myTx[0];
                    if (t) {
                      setUploadTxId(t.id);
                      if (!uploadVendor) setUploadVendor(t.merchant);
                      setUploadDate(t.date);
                      if (!uploadAmount) setUploadAmount(String(t.amount));
                    }
                  }}
                  className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md border cursor-pointer transition-colors disabled:opacity-40 ${
                    uploadMode === 'linked'
                      ? 'bg-sky-400/15 text-sky-300 border-sky-400/25'
                      : 'text-slate-400 border-transparent hover:text-slate-200'
                  }`}
                >
                  Attach to expense
                </button>
              </div>
              {uploadMode === 'standalone' ? (
                <div className="text-xs text-slate-400 bg-sky-400/[0.06] border border-sky-400/20 rounded-lg px-3 py-2">
                  Upload this receipt now so you don&apos;t forget. It will automatically match and attach when Finance imports your bank statement.
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Link to Expense</label>
                  <select
                    value={uploadTxId}
                    onChange={(e) => {
                      setUploadTxId(e.target.value);
                      const t = txById.get(e.target.value);
                      if (t) {
                        setUploadVendor(t.merchant);
                        setUploadDate(t.date);
                        setUploadAmount(String(t.amount));
                      }
                    }}
                    className="w-full px-3 py-2 text-sm obsidian-input rounded-lg"
                  >
                    {myTx.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.date} · {t.merchant} ({formatCurrency(t.amount)})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div
                onDragOver={(e) => { e.preventDefault(); setUploadDragging(true); }}
                onDragLeave={() => setUploadDragging(false)}
                onDrop={(e) => { e.preventDefault(); setUploadDragging(false); handleFilePick(e.dataTransfer.files?.[0], 'upload'); }}
                onClick={() => uploadInputRef.current?.click()}
                className={`border border-dashed rounded-xl p-5 text-center cursor-pointer transition-colors ${
                  uploadDragging ? 'border-sky-400 bg-sky-400/10' : 'border-white/15 bg-white/[0.025] hover:border-sky-400/50'
                }`}
              >
                <input ref={uploadInputRef} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden" onChange={(e) => handleFilePick(e.target.files?.[0], 'upload')} />
                {preparingFile ? (
                  <div className="text-xs text-sky-300 py-2">Optimizing file...</div>
                ) : uploadFile ? (
                  <div className="text-xs text-emerald-400 font-mono">
                    {uploadFile.fileName} ({formatInvoiceFileSize(uploadFile.fileSize)}) · Click to replace
                  </div>
                ) : (
                  <>
                    <Upload className="w-6 h-6 text-sky-400/80 mx-auto mb-1" />
                    <div className="text-sm font-medium text-slate-100">Drop photo or PDF receipt here</div>
                    <div className="text-xs text-slate-400 mt-0.5">JPG, PNG, WebP (auto-compressed) or PDF up to 320 KB</div>
                  </>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Vendor</label>
                  <input type="text" value={uploadVendor} onChange={(e) => setUploadVendor(e.target.value)} className="w-full px-3 py-2 text-sm obsidian-input rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Invoice #</label>
                  <input type="text" value={uploadInvNo} onChange={(e) => setUploadInvNo(e.target.value)} className="w-full px-3 py-2 text-sm font-mono obsidian-input rounded-lg" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Date</label>
                  <input type="date" value={uploadDate} onChange={(e) => setUploadDate(e.target.value)} className="w-full px-3 py-2 text-sm font-mono obsidian-input rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Amount</label>
                  <input type="number" min="0.01" step="0.01" value={uploadAmount} onChange={(e) => setUploadAmount(e.target.value)} className="w-full px-3 py-2 text-sm font-mono obsidian-input rounded-lg" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Notes (optional)</label>
                <input type="text" maxLength={300} value={uploadNotes} onChange={(e) => setUploadNotes(e.target.value)} className="w-full px-3 py-2 text-sm obsidian-input rounded-lg" />
              </div>
              <div className="pt-1 flex justify-end gap-2">
                <button type="button" onClick={() => setUploadOpen(false)} className="px-4 py-2 text-sm obsidian-btn-ghost rounded-lg cursor-pointer">Cancel</button>
                <button type="submit" disabled={busy || preparingFile} className="px-4 py-2 text-sm obsidian-btn-primary rounded-lg cursor-pointer disabled:opacity-50">Submit Upload</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Cash Split Modal */}
      {splitParent && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="obsidian-modal rounded-2xl w-full max-w-md my-8">
            <div className="px-6 py-4 border-b border-white/[0.07] flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-100">Add Cash Expense</h3>
                <p className="text-xs text-slate-400">Under {splitParent.merchant} ({formatCurrency(splitParent.amount)})</p>
              </div>
              <button onClick={() => setSplitParent(null)} className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSplitSubmit} className="p-6 space-y-4">
              {splitError && (
                <div className="text-xs text-red-300 bg-red-500/10 border border-red-500/25 rounded-lg px-3 py-2">{splitError}</div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Date</label>
                  <input type="date" value={splitDate} onChange={(e) => setSplitDate(e.target.value)} className="w-full px-3 py-2 text-sm font-mono obsidian-input rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Amount</label>
                  <input type="number" min="0.01" step="0.01" value={splitAmount} onChange={(e) => setSplitAmount(e.target.value)} className="w-full px-3 py-2 text-sm font-mono obsidian-input rounded-lg" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Merchant</label>
                  <input type="text" value={splitMerchant} onChange={(e) => setSplitMerchant(e.target.value)} className="w-full px-3 py-2 text-sm obsidian-input rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Category</label>
                  <select value={splitCategory} onChange={(e) => setSplitCategory(e.target.value)} className="w-full px-3 py-2 text-sm obsidian-input rounded-lg">
                    {MERCHANT_CATEGORIES.filter((c) => c !== 'Cash Advance').map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
              </div>
              <div className="p-3 rounded-xl bg-white/[0.025] border border-white/[0.08] space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-200 font-medium">Attach receipt file</span>
                  <button type="button" onClick={() => splitInputRef.current?.click()} className="text-sky-400 hover:underline cursor-pointer">
                    {splitFile ? 'Replace' : 'Choose file'}
                  </button>
                  <input ref={splitInputRef} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden" onChange={(e) => handleFilePick(e.target.files?.[0], 'split')} />
                </div>
                {splitPreparing ? (
                  <div className="text-xs text-sky-300">Optimizing...</div>
                ) : splitFile ? (
                  <div className="text-xs text-emerald-400 font-mono truncate">{splitFile.fileName}</div>
                ) : (
                  <label className="flex items-center gap-2 text-xs text-slate-400 cursor-pointer">
                    <input type="checkbox" checked={splitHasReceipt} onChange={(e) => setSplitHasReceipt(e.target.checked)} className="accent-sky-400" />
                    I have a physical receipt
                  </label>
                )}
                {splitFile && (
                  <input type="text" placeholder="Invoice # (optional)" value={splitInvNo} onChange={(e) => setSplitInvNo(e.target.value)} className="w-full px-2.5 py-1.5 text-xs font-mono obsidian-input rounded-md" />
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Notes</label>
                <input type="text" maxLength={300} value={splitNotes} onChange={(e) => setSplitNotes(e.target.value)} className="w-full px-3 py-2 text-sm obsidian-input rounded-lg" />
              </div>
              <div className="pt-1 flex justify-end gap-2">
                <button type="button" onClick={() => setSplitParent(null)} className="px-4 py-2 text-sm obsidian-btn-ghost rounded-lg cursor-pointer">Cancel</button>
                <button type="submit" disabled={busy || splitPreparing} className="px-4 py-2 text-sm obsidian-btn-primary rounded-lg cursor-pointer disabled:opacity-50">Save Item</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Preview Modal */}
      {previewInv && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="obsidian-modal rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-white/[0.07] flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h3 className="font-display text-base font-semibold text-slate-100 truncate">{previewInv.vendor}</h3>
                <div className="text-xs text-slate-400 font-mono">
                  {previewInv.invoiceDate} · {formatCurrency(previewInv.amount)} · {previewInv.fileName}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {previewDataUrl && (
                  <button
                    onClick={() => triggerDownload(previewDataUrl, previewInv.fileName)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs obsidian-btn-ghost rounded-lg cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download
                  </button>
                )}
                <button onClick={() => setPreviewInv(null)} className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="p-6 overflow-auto flex-1 flex items-center justify-center bg-black/20">
              {previewLoading ? (
                <div className="text-sm text-slate-400 font-mono">Loading file...</div>
              ) : previewError ? (
                <div className="text-sm text-red-300">{previewError}</div>
              ) : previewDataUrl ? (
                previewInv.mimeType === 'application/pdf' ? (
                  <object data={previewDataUrl} type="application/pdf" className="w-full h-[65vh] rounded-lg bg-white">
                    <button onClick={() => triggerDownload(previewDataUrl, previewInv.fileName)} className="px-4 py-2 obsidian-btn-primary rounded-lg text-xs cursor-pointer">
                      Download PDF
                    </button>
                  </object>
                ) : (
                  <img src={previewDataUrl} alt={previewInv.vendor} className="max-h-[65vh] w-auto rounded-lg object-contain" />
                )
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
