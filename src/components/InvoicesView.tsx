import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Check,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  FileUp,
  Image as ImageIcon,
  Link2,
  Plus,
  Search,
  Sparkles,
  Split,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import {
  CardTransaction,
  CorporateCard,
  Department,
  InvoiceRecord,
  InvoiceStatus,
  MERCHANT_CATEGORIES,
} from '../types';
import {
  computeCashReconciliation,
  formatCurrency,
  formatMonthLabel,
  isCashWithdrawalTx,
  isUnmatchedInvoice,
  roundMoney,
  scoreInvoiceTransactionMatch,
} from '../lib/complianceEngine';
import { getInvoiceFile } from '../lib/firestoreService';

const MAX_DATA_URL_LENGTH = 440000;

interface PreparedFile {
  fileName: string;
  mimeType: string;
  fileSize: number;
  dataUrl: string;
}

async function prepareInvoiceFile(file: File): Promise<PreparedFile> {
  const mime = (file.type || '').toLowerCase();
  const isImage =
    mime.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(file.name);
  const isPdf = mime === 'application/pdf' || /\.pdf$/i.test(file.name);

  if (!isImage && !isPdf) {
    throw new Error('Please select an image (JPG, PNG, WebP) or a PDF invoice.');
  }

  if (isPdf) {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Could not read PDF file.'));
      reader.readAsDataURL(file);
    });
    if (dataUrl.length > MAX_DATA_URL_LENGTH) {
      throw new Error(
        'PDF is larger than 320 KB. Please compress the PDF or upload a photo/screenshot of the invoice (images are auto-compressed).'
      );
    }
    return {
      fileName: file.name.slice(0, 180),
      mimeType: 'application/pdf',
      fileSize: file.size,
      dataUrl,
    };
  }

  // Image: compress client-side via canvas to stay comfortably below Firestore doc limits
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode image file.'));
    el.src = rawUrl;
  });

  const attempts = [
    { maxDim: 1280, quality: 0.72 },
    { maxDim: 1080, quality: 0.62 },
    { maxDim: 900, quality: 0.5 },
    { maxDim: 760, quality: 0.42 },
  ];

  for (const { maxDim, quality } of attempts) {
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image compression is not available in this browser.');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    if (dataUrl.length <= MAX_DATA_URL_LENGTH) {
      const approxBytes = Math.round((dataUrl.length * 3) / 4);
      const jpegName = file.name.replace(/\.(png|webp|jpeg|jpg)$/i, '') + '.jpg';
      return {
        fileName: jpegName.slice(0, 180),
        mimeType: 'image/jpeg',
        fileSize: approxBytes,
        dataUrl,
      };
    }
  }

  throw new Error('Image is still too large after compression. Try cropping or uploading a smaller photo.');
}

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

interface Props {
  month: string;
  departments: string[];
  cards: CorporateCard[];
  transactions: CardTransaction[];
  invoices: InvoiceRecord[];
  initialTab?: 'invoices' | 'reconciliation';
  preselectedTransactionId?: string | null;
  onClearPreselected?: () => void;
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
  onLinkInvoice?: (invoice: InvoiceRecord, transaction: CardTransaction) => Promise<void>;
  onAutoMatchInvoices?: () => Promise<void>;
  onUpdateInvoiceStatus: (invoiceId: string, status: InvoiceStatus) => Promise<void>;
  onDeleteInvoice: (invoice: InvoiceRecord) => Promise<void>;
  onLogCashWithdrawal: (
    card: CorporateCard,
    input: { merchant: string; amount: number; date: string; notes: string }
  ) => Promise<void>;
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
  onDeleteTx: (tx: CardTransaction) => Promise<void>;
  busy: boolean;
}

export const InvoicesView: React.FC<Props> = ({
  month,
  departments,
  cards,
  transactions,
  invoices,
  initialTab = 'invoices',
  preselectedTransactionId,
  onClearPreselected,
  onUploadInvoice,
  onLinkInvoice,
  onAutoMatchInvoices,
  onUpdateInvoiceStatus,
  onDeleteInvoice,
  onLogCashWithdrawal,
  onAddCashSplit,
  onUpdateCashReturned,
  onDeleteTx,
  busy,
}) => {
  const [tab, setTab] = useState<'invoices' | 'reconciliation'>(initialTab);
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState<'All' | Department>('All');
  const [statusFilter, setStatusFilter] = useState<'all' | InvoiceStatus>('all');
  const [matchFilter, setMatchFilter] = useState<'all' | 'unmatched' | 'matched'>('all');

  // Manual link modal for pre-statement invoices
  const [linkingInv, setLinkingInv] = useState<InvoiceRecord | null>(null);

  // Upload invoice modal
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadMode, setUploadMode] = useState<'linked' | 'standalone'>('linked');
  const [uploadCardId, setUploadCardId] = useState('');
  const [uploadTxId, setUploadTxId] = useState('');
  const [uploadVendor, setUploadVendor] = useState('');
  const [uploadInvNo, setUploadInvNo] = useState('');
  const [uploadDate, setUploadDate] = useState(`${month}-15`);
  const [uploadAmount, setUploadAmount] = useState('');
  const [uploadNotes, setUploadNotes] = useState('');
  const [uploadFile, setUploadFile] = useState<PreparedFile | null>(null);
  const [uploadError, setUploadError] = useState('');
  const [uploadDragging, setUploadDragging] = useState(false);
  const [preparingFile, setPreparingFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Preview modal
  const [previewInv, setPreviewInv] = useState<InvoiceRecord | null>(null);
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');

  // Log cash withdrawal modal
  const [withdrawalOpen, setWithdrawalOpen] = useState(false);
  const [wdCardId, setWdCardId] = useState('');
  const [wdMerchant, setWdMerchant] = useState('ATM Cash Withdrawal');
  const [wdAmount, setWdAmount] = useState('');
  const [wdDate, setWdDate] = useState(`${month}-15`);
  const [wdNotes, setWdNotes] = useState('');
  const [wdError, setWdError] = useState('');

  // Add split expense modal
  const [splitParent, setSplitParent] = useState<CardTransaction | null>(null);
  const [splitMerchant, setSplitMerchant] = useState('');
  const [splitCategory, setSplitCategory] = useState<string>(MERCHANT_CATEGORIES[5] ?? 'Office Supplies');
  const [splitAmount, setSplitAmount] = useState('');
  const [splitDate, setSplitDate] = useState(`${month}-15`);
  const [splitInvNo, setSplitInvNo] = useState('');
  const [splitHasReceipt, setSplitHasReceipt] = useState(true);
  const [splitNotes, setSplitNotes] = useState('');
  const [splitFile, setSplitFile] = useState<PreparedFile | null>(null);
  const [splitError, setSplitError] = useState('');
  const [splitPreparing, setSplitPreparing] = useState(false);
  const splitFileInputRef = useRef<HTMLInputElement | null>(null);

  // Inline cash returned drafts keyed by parentTx.id
  const [returnedDrafts, setReturnedDrafts] = useState<Record<string, string>>({});
  const [confirmDeleteInvId, setConfirmDeleteInvId] = useState<string | null>(null);
  const [confirmDeleteSplitId, setConfirmDeleteSplitId] = useState<string | null>(null);

  const txById = useMemo(() => new Map(transactions.map((t) => [t.id, t])), [transactions]);
  const cardById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);

  const monthTransactions = useMemo(
    () => transactions.filter((t) => t.month === month),
    [transactions, month]
  );

  const monthInvoices = useMemo(
    () => invoices.filter((inv) => inv.month === month),
    [invoices, month]
  );

  const invoicesByTxId = useMemo(() => {
    const map = new Map<string, InvoiceRecord[]>();
    for (const inv of invoices) {
      const list = map.get(inv.transactionId) ?? [];
      list.push(inv);
      map.set(inv.transactionId, list);
    }
    return map;
  }, [invoices]);

  const cashWithdrawals = useMemo(() => {
    return monthTransactions
      .filter((t) => isCashWithdrawalTx(t))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [monthTransactions]);

  const withdrawalStats = useMemo(() => {
    let totalWithdrawn = 0;
    let totalAccounted = 0;
    let totalUnaccounted = 0;
    let reconciledCount = 0;
    for (const tx of cashWithdrawals) {
      const recon = computeCashReconciliation(tx, transactions);
      totalWithdrawn = roundMoney(totalWithdrawn + tx.amount);
      totalAccounted = roundMoney(totalAccounted + recon.accountedTotal);
      totalUnaccounted = roundMoney(totalUnaccounted + recon.unaccountedBalance);
      if (recon.status === 'reconciled') reconciledCount++;
    }
    return { totalWithdrawn, totalAccounted, totalUnaccounted, reconciledCount };
  }, [cashWithdrawals, transactions]);

  const invoiceStats = useMemo(() => {
    const total = monthInvoices.length;
    const verified = monthInvoices.filter((i) => i.status === 'verified').length;
    const pending = monthInvoices.filter((i) => i.status === 'pending').length;
    const unmatched = monthInvoices.filter((i) => isUnmatchedInvoice(i)).length;
    const totalAmount = roundMoney(monthInvoices.reduce((s, i) => s + i.amount, 0));
    return { total, verified, pending, unmatched, totalAmount };
  }, [monthInvoices]);

  const totalUnmatchedAllMonths = useMemo(
    () => invoices.filter((i) => isUnmatchedInvoice(i) && i.status !== 'rejected').length,
    [invoices]
  );

  const linkCandidates = useMemo(() => {
    if (!linkingInv) return [];
    return transactions
      .filter((t) => t.cardId === linkingInv.cardId && !t.parentTransactionId)
      .map((tx) => ({
        tx,
        ...scoreInvoiceTransactionMatch(linkingInv, tx),
      }))
      .sort((a, b) => b.score - a.score || b.tx.date.localeCompare(a.tx.date));
  }, [linkingInv, transactions]);

  const filteredInvoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return monthInvoices.filter((inv) => {
      if (deptFilter !== 'All' && inv.department !== deptFilter) return false;
      if (statusFilter !== 'all' && inv.status !== statusFilter) return false;
      if (matchFilter === 'unmatched' && !isUnmatchedInvoice(inv)) return false;
      if (matchFilter === 'matched' && isUnmatchedInvoice(inv)) return false;
      if (
        q &&
        !inv.vendor.toLowerCase().includes(q) &&
        !inv.cardholderName.toLowerCase().includes(q) &&
        !inv.invoiceNumber.toLowerCase().includes(q) &&
        !inv.fileName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [monthInvoices, deptFilter, statusFilter, matchFilter, search]);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!preselectedTransactionId) return;
    const tx = txById.get(preselectedTransactionId);
    if (!tx) return;
    if (initialTab === 'reconciliation' && isCashWithdrawalTx(tx)) {
      setTab('reconciliation');
    } else {
      setTab('invoices');
      openUploadModal(tx);
    }
    onClearPreselected?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preselectedTransactionId, txById, initialTab]);

  const openUploadModal = (tx?: CardTransaction) => {
    if (tx) {
      setUploadMode('linked');
      setUploadTxId(tx.id);
      setUploadCardId(tx.cardId);
      setUploadVendor(tx.merchant);
      setUploadDate(tx.date);
      setUploadAmount(String(tx.amount));
    } else if (monthTransactions.length > 0 || transactions.length > 0) {
      const target = monthTransactions[0] ?? transactions[0];
      setUploadMode('linked');
      setUploadTxId(target.id);
      setUploadCardId(target.cardId);
      setUploadVendor(target.merchant);
      setUploadDate(target.date);
      setUploadAmount(String(target.amount));
    } else {
      setUploadMode('standalone');
      setUploadTxId('');
      setUploadCardId(cards[0]?.id ?? '');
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

  const handleSelectUploadTx = (id: string) => {
    setUploadTxId(id);
    const tx = txById.get(id);
    if (tx) {
      setUploadVendor(tx.merchant);
      setUploadDate(tx.date);
      setUploadAmount(String(tx.amount));
    }
  };

  const handleInvoiceFilePicked = async (file: File | null | undefined, target: 'upload' | 'split') => {
    if (!file) return;
    if (target === 'upload') {
      setUploadError('');
      setPreparingFile(true);
      try {
        const prepared = await prepareInvoiceFile(file);
        setUploadFile(prepared);
      } catch (err) {
        setUploadError(err instanceof Error ? err.message : 'Could not process file.');
      } finally {
        setPreparingFile(false);
      }
    } else {
      setSplitError('');
      setSplitPreparing(true);
      try {
        const prepared = await prepareInvoiceFile(file);
        setSplitFile(prepared);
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
    const targetCard = uploadMode === 'standalone' ? cardById.get(uploadCardId) : undefined;
    if (uploadMode === 'linked' && !tx) {
      setUploadError('Select a transaction or switch to "Pre-statement (Unmatched)".');
      return;
    }
    if (uploadMode === 'standalone' && !targetCard) {
      setUploadError('Select the corporate card for this invoice.');
      return;
    }
    if (!uploadVendor.trim()) {
      setUploadError('Vendor / supplier name is required.');
      return;
    }
    const amt = Number(uploadAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setUploadError('Enter a valid invoice amount.');
      return;
    }
    if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(uploadDate)) {
      setUploadError('Enter a valid invoice date (YYYY-MM-DD).');
      return;
    }
    if (!uploadFile) {
      setUploadError('Please attach an invoice image or PDF file.');
      return;
    }

    await onUploadInvoice({
      transaction: tx ?? null,
      card: targetCard ?? (tx ? cardById.get(tx.cardId) ?? null : null),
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

  const handlePreviewInvoice = async (inv: InvoiceRecord) => {
    setPreviewInv(inv);
    setPreviewDataUrl(null);
    setPreviewError('');
    if (!inv.hasFile) {
      setPreviewError('No file payload is stored for this invoice record.');
      return;
    }
    setPreviewLoading(true);
    try {
      const fileRec = await getInvoiceFile(inv.id);
      if (!fileRec) {
        setPreviewError('Stored file was not found.');
      } else {
        setPreviewDataUrl(fileRec.dataUrl);
      }
    } catch {
      setPreviewError('Could not load invoice file from storage.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const triggerDownload = (dataUrl: string, fileName: string) => {
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDownloadInvoice = async (inv: InvoiceRecord) => {
    if (!inv.hasFile) return;
    try {
      const fileRec = await getInvoiceFile(inv.id);
      if (fileRec?.dataUrl) {
        triggerDownload(fileRec.dataUrl, fileRec.fileName || inv.fileName);
      }
    } catch {
      // fallback via preview modal
      handlePreviewInvoice(inv);
    }
  };

  const openLogWithdrawalModal = () => {
    setWdCardId(cards[0]?.id ?? '');
    setWdMerchant('ATM Cash Withdrawal');
    setWdAmount('2000');
    setWdDate(`${month}-15`);
    setWdNotes('Petty cash withdrawal to be split across itemized invoices');
    setWdError('');
    setWithdrawalOpen(true);
  };

  const handleWithdrawalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const card = cardById.get(wdCardId);
    if (!card) {
      setWdError('Select a corporate card.');
      return;
    }
    const amt = Number(wdAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setWdError('Enter a valid withdrawal amount.');
      return;
    }
    if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(wdDate)) {
      setWdError('Enter a valid date (YYYY-MM-DD).');
      return;
    }
    await onLogCashWithdrawal(card, {
      merchant: wdMerchant.trim() || 'ATM Cash Withdrawal',
      amount: amt,
      date: wdDate,
      notes: wdNotes.trim(),
    });
    setWithdrawalOpen(false);
    setTab('reconciliation');
  };

  const openSplitModal = (parentTx: CardTransaction) => {
    const recon = computeCashReconciliation(parentTx, transactions);
    setSplitParent(parentTx);
    setSplitMerchant('');
    setSplitCategory(MERCHANT_CATEGORIES[5] ?? 'Office Supplies');
    setSplitAmount(recon.unaccountedBalance > 0 ? String(recon.unaccountedBalance) : '');
    setSplitDate(parentTx.date);
    setSplitInvNo('');
    setSplitHasReceipt(true);
    setSplitNotes('');
    setSplitFile(null);
    setSplitError('');
  };

  const handleSplitSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!splitParent) return;
    const card = cardById.get(splitParent.cardId);
    if (!card) {
      setSplitError('Linked corporate card not found.');
      return;
    }
    if (!splitMerchant.trim()) {
      setSplitError('Enter the merchant or vendor paid in cash.');
      return;
    }
    const amt = Number(splitAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setSplitError('Enter a valid positive amount.');
      return;
    }
    if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(splitDate)) {
      setSplitError('Enter a valid date (YYYY-MM-DD).');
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

  const selectableTxList = useMemo(() => {
    const sorted = [...monthTransactions].sort((a, b) => b.date.localeCompare(a.date));
    if (sorted.length > 0) return sorted;
    return [...transactions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 100);
  }, [monthTransactions, transactions]);

  return (
    <div className="space-y-6">
      {/* Top KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="obsidian-panel rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400 font-medium">
            <span>Invoices Uploaded</span>
            <FileUp className="w-3.5 h-3.5 text-sky-400/80" />
          </div>
          <div className="mt-1.5 text-xl font-mono font-semibold text-slate-50 tabular-nums">
            {invoiceStats.total}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {invoiceStats.verified} verified · {invoiceStats.pending} pending
            {invoiceStats.unmatched > 0 ? ` · ${invoiceStats.unmatched} unmatched` : ''}
          </div>
        </div>

        <div className="obsidian-panel rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400 font-medium">
            <span>Documented Value</span>
            <FileText className="w-3.5 h-3.5 text-emerald-400/80" />
          </div>
          <div className="mt-1.5 text-xl font-mono font-semibold text-slate-50 tabular-nums">
            {formatCurrency(invoiceStats.totalAmount)}
          </div>
          <div className="mt-1 text-xs text-slate-500">{formatMonthLabel(month)}</div>
        </div>

        <div className="obsidian-panel rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400 font-medium">
            <span>Cash Withdrawals</span>
            <Banknote className="w-3.5 h-3.5 text-amber-400/80" />
          </div>
          <div className="mt-1.5 text-xl font-mono font-semibold text-slate-50 tabular-nums">
            {formatCurrency(withdrawalStats.totalWithdrawn)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {withdrawalStats.reconciledCount} of {cashWithdrawals.length} reconciled
          </div>
        </div>

        <div className="obsidian-panel rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400 font-medium">
            <span>Unaccounted Cash</span>
            <AlertTriangle
              className={`w-3.5 h-3.5 ${withdrawalStats.totalUnaccounted > 0 ? 'text-red-400/80' : 'text-emerald-400/80'}`}
            />
          </div>
          <div
            className={`mt-1.5 text-xl font-mono font-semibold tabular-nums ${
              withdrawalStats.totalUnaccounted > 0 ? 'text-red-400' : 'text-emerald-400'
            }`}
          >
            {formatCurrency(withdrawalStats.totalUnaccounted)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {withdrawalStats.totalUnaccounted > 0
              ? 'Deducted until receipts added'
              : 'All cash accounted for'}
          </div>
        </div>
      </div>

      {/* Mode Tabs & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-white/[0.04] border border-white/[0.07] rounded-lg">
          <button
            onClick={() => setTab('invoices')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md border cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
              tab === 'invoices'
                ? 'bg-sky-400/15 text-sky-300 border-sky-400/25'
                : 'text-slate-400 border-transparent hover:text-slate-200'
            }`}
          >
            <FileUp className="w-3.5 h-3.5" />
            Uploaded Invoices ({monthInvoices.length})
          </button>
          <button
            onClick={() => setTab('reconciliation')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md border cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
              tab === 'reconciliation'
                ? 'bg-sky-400/15 text-sky-300 border-sky-400/25'
                : 'text-slate-400 border-transparent hover:text-slate-200'
            }`}
          >
            <Split className="w-3.5 h-3.5" />
            Cash Reconciliation ({cashWithdrawals.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onAutoMatchInvoices && totalUnmatchedAllMonths > 0 && (
            <button
              onClick={onAutoMatchInvoices}
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-sky-300 border border-sky-400/25 bg-sky-400/10 hover:bg-sky-400/15 rounded-lg cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Auto-Match ({totalUnmatchedAllMonths})
            </button>
          )}
          <button
            onClick={openLogWithdrawalModal}
            disabled={busy || cards.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium obsidian-btn-ghost rounded-lg cursor-pointer disabled:opacity-50"
          >
            <Banknote className="w-3.5 h-3.5" />
            Log Cash Withdrawal
          </button>
          <button
            onClick={() => openUploadModal()}
            disabled={busy || cards.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm obsidian-btn-primary rounded-lg cursor-pointer disabled:opacity-50"
          >
            <Upload className="w-4 h-4" />
            Upload Invoice
          </button>
        </div>
      </div>

      {tab === 'invoices' ? (
        <div className="space-y-4">
          {/* Filters */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search vendor, invoice #, employee..."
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
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | InvoiceStatus)}
              className="px-3 py-2 text-sm obsidian-input rounded-lg"
            >
              <option value="all">All Statuses</option>
              <option value="pending">Pending Review</option>
              <option value="verified">Verified</option>
              <option value="rejected">Rejected</option>
            </select>
            <select
              value={matchFilter}
              onChange={(e) => setMatchFilter(e.target.value as 'all' | 'unmatched' | 'matched')}
              className="px-3 py-2 text-sm obsidian-input rounded-lg"
            >
              <option value="all">All Matching</option>
              <option value="unmatched">Waiting for Statement</option>
              <option value="matched">Linked to Transaction</option>
            </select>
          </div>

          <div className="obsidian-panel rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-white/[0.025] text-left text-xs font-medium text-slate-400 border-b border-white/[0.07]">
                    <th className="py-3 px-5">Invoice</th>
                    <th className="py-3 px-4">Cardholder / Tx</th>
                    <th className="py-3 px-4">File</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {filteredInvoices.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center">
                        <FileUp className="w-8 h-8 text-slate-500 mx-auto mb-2" />
                        <div className="text-sm font-medium text-slate-200">
                          No invoices uploaded for {formatMonthLabel(month)}
                        </div>
                        <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
                          Attach receipt photos (JPG, PNG, WebP — auto-compressed) or PDF invoices directly to card charges or cash withdrawal splits.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    filteredInvoices.map((inv) => {
                      const linkedTx = txById.get(inv.transactionId);
                      const isPdf = inv.mimeType === 'application/pdf';
                      return (
                        <tr key={inv.id} className="hover:bg-white/[0.03] transition-colors">
                          <td className="py-3 px-5">
                            <div className="font-medium text-slate-100">{inv.vendor}</div>
                            <div className="text-xs text-slate-400 font-mono tabular-nums">
                              {inv.invoiceDate}
                              {inv.invoiceNumber ? ` · #${inv.invoiceNumber}` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="text-slate-100 text-xs font-medium">{inv.cardholderName}</div>
                            <div className="text-xs text-slate-400 truncate max-w-[220px]">
                              {isUnmatchedInvoice(inv) ? (
                                <span className="inline-flex items-center gap-1 text-[10px] font-medium text-sky-300 bg-sky-400/10 border border-sky-400/20 px-1.5 py-0.5 rounded mt-0.5">
                                  Waiting for statement
                                </span>
                              ) : linkedTx ? (
                                <>
                                  {linkedTx.merchant}
                                  {linkedTx.parentTransactionId ? ' (Cash split)' : ''}
                                </>
                              ) : (
                                inv.department
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2 text-xs text-slate-300">
                              {isPdf ? (
                                <FileText className="w-3.5 h-3.5 text-red-400 shrink-0" />
                              ) : (
                                <ImageIcon className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                              )}
                              <span className="truncate max-w-[160px]" title={inv.fileName}>
                                {inv.fileName}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              {formatFileSize(inv.fileSize)}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-medium text-slate-100 tabular-nums whitespace-nowrap">
                            {formatCurrency(inv.amount)}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`text-xs font-medium capitalize ${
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
                          <td className="py-3 px-5">
                            <div className="flex items-center justify-end gap-1">
                              {inv.hasFile && (
                                <>
                                  <button
                                    onClick={() => handlePreviewInvoice(inv)}
                                    title="Preview invoice"
                                    className="p-1.5 text-slate-400 hover:text-sky-300 hover:bg-sky-400/10 rounded-md cursor-pointer transition-colors"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    onClick={() => handleDownloadInvoice(inv)}
                                    title="Download invoice"
                                    className="p-1.5 text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] rounded-md cursor-pointer transition-colors"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                              {isUnmatchedInvoice(inv) && onLinkInvoice && (
                                <button
                                  onClick={() => setLinkingInv(inv)}
                                  disabled={busy}
                                  title="Link to a statement transaction"
                                  className="p-1.5 text-sky-400 hover:text-sky-300 hover:bg-sky-400/10 rounded-md cursor-pointer transition-colors"
                                >
                                  <Link2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {inv.status !== 'verified' && (
                                <button
                                  onClick={() => onUpdateInvoiceStatus(inv.id, 'verified')}
                                  disabled={busy}
                                  title="Mark verified"
                                  className="p-1.5 text-slate-400 hover:text-emerald-400 hover:bg-emerald-500/10 rounded-md cursor-pointer transition-colors"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {inv.status !== 'rejected' && (
                                <button
                                  onClick={() => onUpdateInvoiceStatus(inv.id, 'rejected')}
                                  disabled={busy}
                                  title="Mark rejected"
                                  className="p-1.5 text-slate-400 hover:text-amber-400 hover:bg-amber-500/10 rounded-md cursor-pointer transition-colors"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {confirmDeleteInvId === inv.id ? (
                                <div className="flex items-center gap-1 ml-1">
                                  <button
                                    onClick={async () => {
                                      await onDeleteInvoice(inv);
                                      setConfirmDeleteInvId(null);
                                    }}
                                    disabled={busy}
                                    className="px-2 py-1 text-[11px] font-medium text-red-300 bg-red-500/15 border border-red-500/30 rounded cursor-pointer"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    onClick={() => setConfirmDeleteInvId(null)}
                                    className="px-1.5 py-1 text-[11px] text-slate-400 hover:text-slate-100 cursor-pointer"
                                  >
                                    No
                                  </button>
                                </div>
                              ) : (
                                <button
                                  onClick={() => setConfirmDeleteInvId(inv.id)}
                                  disabled={busy}
                                  title="Delete invoice"
                                  className="p-1.5 text-slate-500 hover:text-red-400 hover:bg-red-500/10 rounded-md cursor-pointer transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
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
        </div>
      ) : (
        <div className="space-y-5">
          {/* Explanatory Banner */}
          <div className="obsidian-panel rounded-xl p-5 border-l-2 border-l-sky-400">
            <h3 className="font-display text-sm font-semibold text-slate-100">
              How Cash Withdrawal Reconciliation Prevents Double-Counting
            </h3>
            <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
              When an employee withdraws cash (for example, <strong className="text-slate-200 font-mono">R2,000</strong> from an ATM) and pays 3 different suppliers, only the <strong className="text-slate-200">parent withdrawal</strong> counts toward card spend and monthly limits. Link each itemized expense and its invoice underneath the withdrawal (plus any unused cash returned). The system automatically shrinks any payroll deduction down to <strong className="text-slate-200">only the unaccounted balance</strong> — while still flagging prohibited categories (like Gambling or Alcohol) inside the cash split.
            </p>
          </div>

          {cashWithdrawals.length === 0 ? (
            <div className="obsidian-panel rounded-xl p-12 text-center">
              <Banknote className="w-9 h-9 text-slate-500 mx-auto mb-3" />
              <h3 className="font-display text-base font-semibold text-slate-100">
                No cash withdrawals logged for {formatMonthLabel(month)}
              </h3>
              <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
                Log an ATM withdrawal or mark any transaction as a cash withdrawal to split it across multiple invoices and track returned cash.
              </p>
              <button
                onClick={openLogWithdrawalModal}
                disabled={busy || cards.length === 0}
                className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-sm obsidian-btn-primary rounded-lg cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                Log Sample Cash Withdrawal
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {cashWithdrawals.map((parent) => {
                const card = cardById.get(parent.cardId);
                const recon = computeCashReconciliation(parent, transactions);
                const pct =
                  parent.amount > 0
                    ? Math.min(100, (recon.accountedTotal / parent.amount) * 100)
                    : 0;
                const draftValue =
                  returnedDrafts[parent.id] ?? String(recon.cashReturned);
                const parsedDraft = Number(draftValue);
                const draftDirty =
                  Number.isFinite(parsedDraft) &&
                  Math.abs(parsedDraft - recon.cashReturned) > 0.009;

                return (
                  <div key={parent.id} className="obsidian-panel rounded-xl overflow-hidden">
                    <div className="p-5 border-b border-white/[0.065]">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-display text-base font-semibold text-slate-100">
                              {parent.merchant}
                            </span>
                            <span
                              className={`text-[11px] font-medium px-2 py-0.5 rounded border capitalize ${
                                recon.status === 'reconciled'
                                  ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400'
                                  : recon.status === 'partial'
                                    ? 'bg-amber-500/10 border-amber-500/25 text-amber-400'
                                    : 'bg-red-500/10 border-red-500/25 text-red-400'
                              }`}
                            >
                              {recon.status === 'reconciled'
                                ? 'Fully reconciled'
                                : recon.status === 'partial'
                                  ? 'Partially reconciled'
                                  : 'Unreconciled'}
                            </span>
                          </div>
                          <div className="text-xs text-slate-400 mt-1">
                            {parent.cardholderName} ({parent.department}
                            {card ? ` · •••• ${card.last4}` : ''}) ·{' '}
                            <span className="font-mono tabular-nums">{parent.date}</span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-4">
                          <div className="text-right">
                            <div className="text-[11px] text-slate-400">Withdrawal</div>
                            <div className="text-lg font-mono font-semibold text-slate-50 tabular-nums">
                              {formatCurrency(parent.amount)}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-[11px] text-slate-400">Accounted</div>
                            <div className="text-lg font-mono font-semibold text-emerald-400 tabular-nums">
                              {formatCurrency(recon.accountedTotal)}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-[11px] text-slate-400">Unaccounted</div>
                            <div
                              className={`text-lg font-mono font-semibold tabular-nums ${
                                recon.unaccountedBalance > 0 ? 'text-red-400' : 'text-emerald-400'
                              }`}
                            >
                              {formatCurrency(recon.unaccountedBalance)}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Progress Bar */}
                      <div className="mt-4">
                        <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1.5 font-mono tabular-nums">
                          <span>
                            {pct.toFixed(0)}% reconciled ({formatCurrency(recon.verifiedSpend)} in receipted splits
                            {recon.unverifiedSpend > 0
                              ? ` · ${formatCurrency(recon.unverifiedSpend)} awaiting invoice`
                              : ''}
                            {recon.cashReturned > 0
                              ? ` · ${formatCurrency(recon.cashReturned)} returned`
                              : ''}
                            )
                          </span>
                          <span>
                            {recon.unaccountedBalance > 0
                              ? `Deduction: ${formatCurrency(recon.unaccountedBalance)}`
                              : 'Zero deduction'}
                          </span>
                        </div>
                        <div className="h-2 w-full bg-white/[0.07] rounded-full overflow-hidden">
                          <div
                            className={`h-full transition-all ${
                              recon.status === 'reconciled'
                                ? 'bg-emerald-400'
                                : recon.status === 'partial'
                                  ? 'bg-amber-400'
                                  : 'bg-red-500'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        {recon.overAllocated > 0 && (
                          <div className="mt-2 text-xs text-amber-300">
                            Note: Logged expenses + returned cash exceed the withdrawal by{' '}
                            <span className="font-mono">{formatCurrency(recon.overAllocated)}</span>.
                            Verify the amounts or claim the extra as an out-of-pocket reimbursement.
                          </div>
                        )}
                      </div>

                      {/* Cash Returned Inline Editor & Add Split Button */}
                      <div className="mt-4 pt-4 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="text-xs text-slate-400 font-medium">
                            Unused cash returned:
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={draftValue}
                            onChange={(e) =>
                              setReturnedDrafts((prev) => ({
                                ...prev,
                                [parent.id]: e.target.value,
                              }))
                            }
                            className="w-28 px-2.5 py-1.5 text-xs font-mono obsidian-input rounded-md"
                          />
                          <button
                            onClick={() => {
                              const val = Number(draftValue);
                              if (Number.isFinite(val) && val >= 0) {
                                onUpdateCashReturned(parent, val);
                              }
                            }}
                            disabled={busy || !draftDirty}
                            className="px-2.5 py-1.5 text-xs font-medium obsidian-btn-ghost rounded-md cursor-pointer disabled:opacity-40"
                          >
                            Save Returned
                          </button>
                        </div>

                        <button
                          onClick={() => openSplitModal(parent)}
                          disabled={busy}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs obsidian-btn-primary rounded-lg cursor-pointer disabled:opacity-50"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add Split Expense
                        </button>
                      </div>
                    </div>

                    {/* Child Split Expense Rows */}
                    <div className="overflow-x-auto">
                      {recon.childTransactions.length === 0 ? (
                        <div className="px-5 py-6 text-xs text-slate-400 text-center">
                          No itemized cash expenses linked yet. Click &ldquo;Add Split Expense&rdquo; to break down how this cash was spent.
                        </div>
                      ) : (
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="bg-white/[0.02] text-left text-slate-400 border-b border-white/[0.06]">
                              <th className="py-2.5 px-5">Date</th>
                              <th className="py-2.5 px-4">Merchant / Item</th>
                              <th className="py-2.5 px-4">Category</th>
                              <th className="py-2.5 px-4 text-right">Amount</th>
                              <th className="py-2.5 px-4">Invoice</th>
                              <th className="py-2.5 px-4">Policy Check</th>
                              <th className="py-2.5 px-5 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/[0.045]">
                            {recon.childTransactions.map((child) => {
                              const childInvoices = invoicesByTxId.get(child.id) ?? [];
                              return (
                                <tr key={child.id} className="hover:bg-white/[0.025]">
                                  <td className="py-2.5 px-5 font-mono text-slate-300 tabular-nums whitespace-nowrap">
                                    {child.date}
                                  </td>
                                  <td className="py-2.5 px-4">
                                    <div className="font-medium text-slate-100">{child.merchant}</div>
                                    {child.notes && (
                                      <div className="text-[11px] text-slate-500 truncate max-w-[200px]">
                                        {child.notes}
                                      </div>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-4 text-slate-400">{child.category}</td>
                                  <td className="py-2.5 px-4 text-right font-mono font-medium text-slate-100 tabular-nums">
                                    {formatCurrency(child.amount)}
                                  </td>
                                  <td className="py-2.5 px-4">
                                    {child.hasReceipt ? (
                                      <div className="flex items-center gap-1.5 text-emerald-400 font-medium">
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                        <span>
                                          {childInvoices.length > 0
                                            ? `${childInvoices.length} file${childInvoices.length === 1 ? '' : 's'}`
                                            : 'On file'}
                                        </span>
                                      </div>
                                    ) : (
                                      <span className="text-amber-400 font-medium">Missing invoice</span>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-4">
                                    {child.complianceStatus === 'violation' ? (
                                      <span className="text-red-400 font-medium">
                                        Policy violation ({child.violationCount})
                                      </span>
                                    ) : (
                                      <span className="text-emerald-400">Clear</span>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-5">
                                    <div className="flex items-center justify-end gap-1">
                                      <button
                                        onClick={() => openUploadModal(child)}
                                        title="Upload invoice for this split expense"
                                        className="p-1.5 text-slate-400 hover:text-sky-300 hover:bg-sky-400/10 rounded-md cursor-pointer transition-colors"
                                      >
                                        <Upload className="w-3.5 h-3.5" />
                                      </button>
                                      {childInvoices[0]?.hasFile && (
                                        <button
                                          onClick={() => handlePreviewInvoice(childInvoices[0])}
                                          title="Preview invoice"
                                          className="p-1.5 text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] rounded-md cursor-pointer transition-colors"
                                        >
                                          <Eye className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                      {confirmDeleteSplitId === child.id ? (
                                        <div className="flex items-center gap-1">
                                          <button
                                            onClick={async () => {
                                              await onDeleteTx(child);
                                              setConfirmDeleteSplitId(null);
                                            }}
                                            disabled={busy}
                                            className="px-2 py-0.5 text-[11px] font-medium text-red-300 bg-red-500/15 border border-red-500/30 rounded cursor-pointer"
                                          >
                                            Remove
                                          </button>
                                          <button
                                            onClick={() => setConfirmDeleteSplitId(null)}
                                            className="px-1.5 py-0.5 text-[11px] text-slate-400 hover:text-slate-100 cursor-pointer"
                                          >
                                            No
                                          </button>
                                        </div>
                                      ) : (
                                        <button
                                          onClick={() => setConfirmDeleteSplitId(child.id)}
                                          disabled={busy}
                                          title="Remove split expense"
                                          className="p-1.5 text-slate-500 hover:text-red-400 hover:bg-red-500/10 rounded-md cursor-pointer transition-colors"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Upload Invoice Modal */}
      {uploadOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="obsidian-modal rounded-2xl w-full max-w-lg my-8">
            <div className="px-6 py-4 border-b border-white/[0.07] flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-100">Upload Invoice / Receipt</h3>
              <button
                onClick={() => setUploadOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleUploadSubmit} className="p-6 space-y-4">
              {uploadError && (
                <div className="text-xs text-red-300 bg-red-500/10 border border-red-500/25 rounded-lg px-3 py-2">
                  {uploadError}
                </div>
              )}

              <div className="flex items-center gap-1 p-1 bg-white/[0.04] border border-white/[0.07] rounded-lg">
                <button
                  type="button"
                  disabled={selectableTxList.length === 0}
                  onClick={() => setUploadMode('linked')}
                  className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md border cursor-pointer transition-colors disabled:opacity-40 ${
                    uploadMode === 'linked'
                      ? 'bg-sky-400/15 text-sky-300 border-sky-400/25'
                      : 'text-slate-400 border-transparent hover:text-slate-200'
                  }`}
                >
                  Link to Transaction
                </button>
                <button
                  type="button"
                  onClick={() => setUploadMode('standalone')}
                  className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md border cursor-pointer transition-colors ${
                    uploadMode === 'standalone'
                      ? 'bg-sky-400/15 text-sky-300 border-sky-400/25'
                      : 'text-slate-400 border-transparent hover:text-slate-200'
                  }`}
                >
                  Pre-Statement (Unmatched)
                </button>
              </div>

              {uploadMode === 'linked' ? (
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Transaction
                  </label>
                  <select
                    value={uploadTxId}
                    onChange={(e) => handleSelectUploadTx(e.target.value)}
                    className="w-full px-3 py-2 text-sm obsidian-input rounded-lg"
                  >
                    {selectableTxList.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.date} · {t.cardholderName} · {t.merchant} ({formatCurrency(t.amount)})
                        {t.parentTransactionId ? ' [Cash split]' : isCashWithdrawalTx(t) ? ' [Cash withdrawal]' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Corporate Card (auto-matches when statement is imported)
                  </label>
                  <select
                    value={uploadCardId}
                    onChange={(e) => setUploadCardId(e.target.value)}
                    className="w-full px-3 py-2 text-sm obsidian-input rounded-lg"
                  >
                    {cards.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.cardholderName} · {c.department} (•••• {c.last4})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setUploadDragging(true);
                }}
                onDragLeave={() => setUploadDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setUploadDragging(false);
                  handleInvoiceFilePicked(e.dataTransfer.files?.[0], 'upload');
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`border border-dashed rounded-xl p-5 text-center transition-colors cursor-pointer ${
                  uploadDragging
                    ? 'border-sky-400 bg-sky-400/10'
                    : 'border-white/15 bg-white/[0.025] hover:border-sky-400/50 hover:bg-white/[0.04]'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  className="hidden"
                  onChange={(e) => handleInvoiceFilePicked(e.target.files?.[0], 'upload')}
                />
                {preparingFile ? (
                  <div className="text-xs text-sky-300 py-2">Optimizing file...</div>
                ) : uploadFile ? (
                  <div className="flex items-center justify-center gap-2 text-sm text-slate-100">
                    {uploadFile.mimeType === 'application/pdf' ? (
                      <FileText className="w-5 h-5 text-red-400" />
                    ) : (
                      <ImageIcon className="w-5 h-5 text-sky-400" />
                    )}
                    <div className="text-left">
                      <div className="font-medium truncate max-w-[300px]">{uploadFile.fileName}</div>
                      <div className="text-xs text-slate-400 font-mono">
                        {formatFileSize(uploadFile.fileSize)} ready · Click to replace
                      </div>
                    </div>
                  </div>
                ) : (
                  <>
                    <Upload className="w-6 h-6 text-sky-400/80 mx-auto mb-1.5" />
                    <div className="text-sm font-medium text-slate-100">
                      Drop invoice photo or PDF here
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      JPG, PNG, WebP (auto-compressed) or PDF up to 320 KB
                    </div>
                  </>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Vendor</label>
                  <input
                    type="text"
                    value={uploadVendor}
                    onChange={(e) => setUploadVendor(e.target.value)}
                    placeholder="Supplier name"
                    className="w-full px-3 py-2 text-sm obsidian-input rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Invoice # (optional)
                  </label>
                  <input
                    type="text"
                    value={uploadInvNo}
                    onChange={(e) => setUploadInvNo(e.target.value)}
                    placeholder="INV-2026-001"
                    className="w-full px-3 py-2 text-sm font-mono obsidian-input rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Invoice Date</label>
                  <input
                    type="date"
                    value={uploadDate}
                    onChange={(e) => setUploadDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono obsidian-input rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Invoice Amount</label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={uploadAmount}
                    onChange={(e) => setUploadAmount(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono obsidian-input rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Notes (optional)</label>
                <input
                  type="text"
                  maxLength={300}
                  value={uploadNotes}
                  onChange={(e) => setUploadNotes(e.target.value)}
                  placeholder="Business purpose or tax reference"
                  className="w-full px-3 py-2 text-sm obsidian-input rounded-lg"
                />
              </div>

              <p className="text-[11px] text-slate-500">
                Uploading marks the linked transaction as having a receipt on file and automatically re-runs compliance checks (updating any cash withdrawal reconciliation balance).
              </p>

              <div className="pt-1 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setUploadOpen(false)}
                  className="px-4 py-2 text-sm font-medium obsidian-btn-ghost rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy || preparingFile}
                  className="px-4 py-2 text-sm obsidian-btn-primary rounded-lg cursor-pointer disabled:opacity-50"
                >
                  Save Invoice &amp; Re-Check
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manual Link Modal for Pre-Statement Invoices */}
      {linkingInv && onLinkInvoice && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="obsidian-modal rounded-2xl w-full max-w-xl my-8 overflow-hidden">
            <div className="px-6 py-4 border-b border-white/[0.07] flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h3 className="font-display text-base font-semibold text-slate-100 truncate">
                  Link Invoice to Statement Transaction
                </h3>
                <p className="text-xs text-slate-400 font-mono mt-0.5 truncate">
                  {linkingInv.vendor} · {linkingInv.invoiceDate} · {formatCurrency(linkingInv.amount)} · {linkingInv.cardholderName}
                </p>
              </div>
              <button
                onClick={() => setLinkingInv(null)}
                className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 max-h-[60vh] overflow-y-auto space-y-2">
              {linkCandidates.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-400">
                  No statement transactions found for {linkingInv.cardholderName} yet. Upload the bank statement in Transactions to consolidate automatically.
                </div>
              ) : (
                linkCandidates.map(({ tx, score, reason }) => (
                  <div
                    key={tx.id}
                    className="p-3.5 rounded-xl border border-white/[0.08] bg-white/[0.02] hover:bg-white/[0.05] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-slate-100 truncate">
                          {tx.merchant}
                        </span>
                        {score >= 80 && (
                          <span className="text-[10px] font-medium text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 px-1.5 py-0.5 rounded">
                            Best match
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-400 font-mono mt-0.5">
                        {tx.date} · {formatCurrency(tx.amount)} · {reason}
                      </div>
                    </div>
                    <button
                      onClick={async () => {
                        await onLinkInvoice(linkingInv, tx);
                        setLinkingInv(null);
                      }}
                      disabled={busy}
                      className="px-3 py-1.5 text-xs obsidian-btn-primary rounded-lg shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      Link
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Invoice Preview Modal */}
      {previewInv && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="obsidian-modal rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-white/[0.07] flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h3 className="font-display text-base font-semibold text-slate-100 truncate">
                  {previewInv.vendor}
                  {previewInv.invoiceNumber ? ` · #${previewInv.invoiceNumber}` : ''}
                </h3>
                <div className="text-xs text-slate-400 font-mono">
                  {previewInv.invoiceDate} · {formatCurrency(previewInv.amount)} · {previewInv.fileName}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {previewDataUrl && (
                  <button
                    onClick={() => triggerDownload(previewDataUrl, previewInv.fileName)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium obsidian-btn-ghost rounded-lg cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download
                  </button>
                )}
                <button
                  onClick={() => setPreviewInv(null)}
                  className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="p-6 overflow-auto flex-1 flex items-center justify-center bg-black/20">
              {previewLoading ? (
                <div className="text-sm text-slate-400 font-mono">Loading invoice file...</div>
              ) : previewError ? (
                <div className="text-sm text-red-300">{previewError}</div>
              ) : previewDataUrl ? (
                previewInv.mimeType === 'application/pdf' ? (
                  <object
                    data={previewDataUrl}
                    type="application/pdf"
                    className="w-full h-[65vh] rounded-lg bg-white"
                  >
                    <div className="text-center p-6 text-slate-300 text-sm">
                      <p>PDF preview is not supported inline in this browser.</p>
                      <button
                        onClick={() => triggerDownload(previewDataUrl, previewInv.fileName)}
                        className="mt-3 px-4 py-2 obsidian-btn-primary rounded-lg text-xs cursor-pointer"
                      >
                        Download PDF
                      </button>
                    </div>
                  </object>
                ) : (
                  <img
                    src={previewDataUrl}
                    alt={previewInv.vendor}
                    className="max-h-[65vh] w-auto rounded-lg object-contain"
                  />
                )
              ) : null}
            </div>
          </div>
        </div>
      )}

      {/* Log Cash Withdrawal Modal */}
      {withdrawalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="obsidian-modal rounded-2xl w-full max-w-md">
            <div className="px-6 py-4 border-b border-white/[0.07] flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-100">Log Cash Withdrawal</h3>
              <button
                onClick={() => setWithdrawalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleWithdrawalSubmit} className="p-6 space-y-4">
              {wdError && (
                <div className="text-xs text-red-300 bg-red-500/10 border border-red-500/25 rounded-lg px-3 py-2">
                  {wdError}
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Corporate Card</label>
                <select
                  value={wdCardId}
                  onChange={(e) => setWdCardId(e.target.value)}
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
                    value={wdDate}
                    onChange={(e) => setWdDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono obsidian-input rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Amount</label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={wdAmount}
                    onChange={(e) => setWdAmount(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono obsidian-input rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">ATM / Location</label>
                <input
                  type="text"
                  value={wdMerchant}
                  onChange={(e) => setWdMerchant(e.target.value)}
                  className="w-full px-3 py-2 text-sm obsidian-input rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Notes</label>
                <input
                  type="text"
                  maxLength={300}
                  value={wdNotes}
                  onChange={(e) => setWdNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm obsidian-input rounded-lg"
                />
              </div>
              <div className="pt-1 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setWithdrawalOpen(false)}
                  className="px-4 py-2 text-sm font-medium obsidian-btn-ghost rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-sm obsidian-btn-primary rounded-lg cursor-pointer disabled:opacity-50"
                >
                  Save Withdrawal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Split Expense Modal */}
      {splitParent && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="obsidian-modal rounded-2xl w-full max-w-lg my-8">
            <div className="px-6 py-4 border-b border-white/[0.07] flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-100">Add Cash Split Expense</h3>
                <p className="text-xs text-slate-400">
                  Linked under {splitParent.merchant} ({formatCurrency(splitParent.amount)}) — excluded from card spend totals
                </p>
              </div>
              <button
                onClick={() => setSplitParent(null)}
                className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSplitSubmit} className="p-6 space-y-4">
              {splitError && (
                <div className="text-xs text-red-300 bg-red-500/10 border border-red-500/25 rounded-lg px-3 py-2">
                  {splitError}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Date</label>
                  <input
                    type="date"
                    value={splitDate}
                    onChange={(e) => setSplitDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono obsidian-input rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Amount Spent</label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={splitAmount}
                    onChange={(e) => setSplitAmount(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono obsidian-input rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Merchant / Vendor</label>
                  <input
                    type="text"
                    value={splitMerchant}
                    onChange={(e) => setSplitMerchant(e.target.value)}
                    placeholder="e.g. Fuel Station"
                    className="w-full px-3 py-2 text-sm obsidian-input rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Category</label>
                  <select
                    value={splitCategory}
                    onChange={(e) => setSplitCategory(e.target.value)}
                    className="w-full px-3 py-2 text-sm obsidian-input rounded-lg"
                  >
                    {MERCHANT_CATEGORIES.filter((c) => c !== 'Cash Advance').map((cat) => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Optional Direct Invoice Upload */}
              <div className="p-3.5 rounded-xl bg-white/[0.025] border border-white/[0.08] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-200">
                    Attach Invoice / Receipt (recommended)
                  </span>
                  <button
                    type="button"
                    onClick={() => splitFileInputRef.current?.click()}
                    className="text-xs font-medium text-sky-400 hover:text-sky-300 cursor-pointer"
                  >
                    {splitFile ? 'Replace file' : 'Choose file'}
                  </button>
                  <input
                    ref={splitFileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    className="hidden"
                    onChange={(e) => handleInvoiceFilePicked(e.target.files?.[0], 'split')}
                  />
                </div>
                {splitPreparing ? (
                  <div className="text-xs text-sky-300">Optimizing file...</div>
                ) : splitFile ? (
                  <div className="text-xs text-emerald-400 font-mono truncate">
                    Attached: {splitFile.fileName} ({formatFileSize(splitFile.fileSize)})
                  </div>
                ) : (
                  <label className="flex items-center gap-2 text-xs text-slate-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={splitHasReceipt}
                      onChange={(e) => setSplitHasReceipt(e.target.checked)}
                      className="rounded border-white/20 accent-sky-400"
                    />
                    Physical receipt verified (no file uploaded yet)
                  </label>
                )}
                {splitFile && (
                  <input
                    type="text"
                    value={splitInvNo}
                    onChange={(e) => setSplitInvNo(e.target.value)}
                    placeholder="Invoice # (optional)"
                    className="w-full px-2.5 py-1.5 text-xs font-mono obsidian-input rounded-md"
                  />
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Notes (optional)</label>
                <input
                  type="text"
                  maxLength={300}
                  value={splitNotes}
                  onChange={(e) => setSplitNotes(e.target.value)}
                  placeholder="Itemized business purpose"
                  className="w-full px-3 py-2 text-sm obsidian-input rounded-lg"
                />
              </div>

              <div className="pt-1 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSplitParent(null)}
                  className="px-4 py-2 text-sm font-medium obsidian-btn-ghost rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy || splitPreparing}
                  className="px-4 py-2 text-sm obsidian-btn-primary rounded-lg cursor-pointer disabled:opacity-50"
                >
                  Save Split &amp; Reconcile
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
