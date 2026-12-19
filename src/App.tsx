import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  AlertTriangle,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  FileBarChart2,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Receipt,
  RefreshCw,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react';
import {
  AlertStatus,
  AppView,
  CardNetwork,
  CardStatus,
  CardTransaction,
  ComplianceAlert,
  ComplianceRule,
  CorporateCard,
  DEFAULT_DEPARTMENTS,
  DEFAULT_WORKSPACE_SETTINGS,
  Department,
  DepartmentRecord,
  MonthlyReport,
  UserProfile,
  WorkspaceSettings,
} from './types';
import {
  auth,
  googleProvider,
  testConnection,
} from './lib/firebase';
import {
  configureCurrency,
  formatCurrency,
  formatMonthLabel,
  getNextMonth,
  getPreviousMonth,
} from './lib/complianceEngine';
import {
  bulkUpdateAlertStatus,
  copyRulesFromMonth,
  createDefaultRulesForMonth,
  createDepartment,
  deleteCard,
  deleteDepartment,
  deleteMonthlyReport,
  deleteRule,
  deleteTransaction,
  ensureUserProfile,
  finalizeMonthlyReport,
  generateMonthlyReport,
  loadWorkspaceData,
  logTransaction,
  refreshDraftReport,
  runComplianceAudit,
  saveCard,
  saveRule,
  saveWorkspaceSettings,
  seedCompanyWorkspace,
  toggleRuleEnabled,
  toggleTransactionReceipt,
  updateAlertStatus,
  updateCardStatus,
} from './lib/firestoreService';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OverviewView } from './components/OverviewView';
import { IndividualSpendView } from './components/IndividualSpendView';
import { CardsView } from './components/CardsView';
import { RulesView } from './components/RulesView';
import { TransactionsView } from './components/TransactionsView';
import { DeductionsView } from './components/DeductionsView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';

const DEFAULT_MONTH = '2026-12';

const NAV_ITEMS: { id: AppView; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'individuals', label: 'Individual Spend', icon: BarChart3 },
  { id: 'cards', label: 'Corporate Cards', icon: CreditCard },
  { id: 'rules', label: 'Monthly Rules', icon: SlidersHorizontal },
  { id: 'transactions', label: 'Transactions', icon: Receipt },
  { id: 'deductions', label: 'Payroll Deductions', icon: AlertTriangle },
  { id: 'reports', label: 'Reports', icon: FileBarChart2 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

interface ToastState {
  kind: 'success' | 'error' | 'info';
  message: string;
}

function DashboardApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState('');

  const [view, setView] = useState<AppView>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [month, setMonth] = useState(DEFAULT_MONTH);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      return window.localStorage.getItem('cardguard-theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      window.localStorage.setItem('cardguard-theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const toggleTheme = () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'));

  const [loadingData, setLoadingData] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [preselectedImportCardId, setPreselectedImportCardId] = useState<string | null>(null);
  const [selectedIndividualCardId, setSelectedIndividualCardId] = useState<string | null>(null);

  const [cards, setCards] = useState<CorporateCard[]>([]);
  const [rules, setRules] = useState<ComplianceRule[]>([]);
  const [transactions, setTransactions] = useState<CardTransaction[]>([]);
  const [alerts, setAlerts] = useState<ComplianceAlert[]>([]);
  const [reports, setReports] = useState<MonthlyReport[]>([]);
  const [departmentRecords, setDepartmentRecords] = useState<DepartmentRecord[]>([]);

  const isSuperUser = useMemo(
    () => profile?.role === 'admin' || user?.email === 'masukundani@gmail.com',
    [profile, user]
  );

  const departments = useMemo(() => {
    if (profile?.departmentsInitialized) {
      return departmentRecords.map((d) => d.name);
    }
    return Array.from(
      new Set([...DEFAULT_DEPARTMENTS, ...cards.map((c) => c.department)])
    ).sort((a, b) => a.localeCompare(b));
  }, [profile, departmentRecords, cards]);

  const settings: WorkspaceSettings = useMemo(() => {
    const code = profile?.currency && /^[A-Z]{3}$/.test(profile.currency)
      ? profile.currency
      : DEFAULT_WORKSPACE_SETTINGS.currency;
    const decimals: 0 | 2 = profile?.currencyDecimals === 0 ? 0 : 2;
    return {
      companyName: profile?.companyName || DEFAULT_WORKSPACE_SETTINGS.companyName,
      preparedBy: profile?.preparedBy || profile?.displayName || user?.displayName || user?.email || '',
      currency: code,
      currencyDecimals: decimals,
      receiptDeadlineDays: profile?.receiptDeadlineDays ?? DEFAULT_WORKSPACE_SETTINGS.receiptDeadlineDays,
      maxSalaryDeductionPct: profile?.maxSalaryDeductionPct ?? DEFAULT_WORKSPACE_SETTINGS.maxSalaryDeductionPct,
      payrollCutoffDay: profile?.payrollCutoffDay ?? DEFAULT_WORKSPACE_SETTINGS.payrollCutoffDay,
      autoAuditOnImport: profile?.autoAuditOnImport ?? DEFAULT_WORKSPACE_SETTINGS.autoAuditOnImport,
      fiscalYearStartMonth: profile?.fiscalYearStartMonth ?? DEFAULT_WORKSPACE_SETTINGS.fiscalYearStartMonth,
    };
  }, [profile, user]);

  // Keep global formatter synchronized synchronously during render so all child views update instantly
  configureCurrency(settings.currency, settings.currencyDecimals);

  const showToast = useCallback((kind: ToastState['kind'], message: string) => {
    setToast({ kind, message });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 5000);
  }, []);

  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser && nextUser.email) {
        try {
          const p = await ensureUserProfile(
            nextUser.uid,
            nextUser.email,
            nextUser.displayName || nextUser.email.split('@')[0],
            nextUser.photoURL
          );
          setProfile(p);
        } catch (err) {
          console.error(err);
        }
      } else {
        setProfile(null);
        setCards([]);
        setRules([]);
        setTransactions([]);
        setAlerts([]);
        setReports([]);
        setDepartmentRecords([]);
      }
    });
    return unsub;
  }, []);

  const refreshWorkspace = useCallback(async (uid: string) => {
    setLoadingData(true);
    try {
      const data = await loadWorkspaceData(uid);
      setCards(data.cards);
      setRules(data.rules);
      setTransactions(data.transactions);
      setAlerts(data.alerts);
      setReports(data.reports);
      setDepartmentRecords(data.departments);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load workspace data.';
      showToast('error', msg.includes('Missing or insufficient') ? 'Permission denied while reading workspace.' : 'Could not load workspace data.');
    } finally {
      setLoadingData(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (authReady && user) {
      refreshWorkspace(user.uid);
    }
  }, [authReady, user, refreshWorkspace]);

  const handleSignIn = async () => {
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Sign-in was cancelled or blocked.'
      );
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const handleSeed = async () => {
    if (!user) return;
    setBusy(true);
    try {
      await seedCompanyWorkspace(
        user.uid,
        month,
        profile?.displayName || user.email || 'Finance Admin'
      );
      setProfile((prev) => (prev ? { ...prev, seedInitialized: true } : prev));
      await refreshWorkspace(user.uid);
      showToast('success', 'Loaded 27 corporate cards, 8 monthly rules, transactions, and compliance alerts.');
    } catch (err) {
      console.error(err);
      showToast('error', 'Failed to initialize company cards.');
    } finally {
      setBusy(false);
    }
  };

  const handleRunAudit = async (customMonth?: string) => {
    if (!user) return;
    const targetMonth = customMonth || month;
    setBusy(true);
    try {
      const latest = await loadWorkspaceData(user.uid);
      const res = await runComplianceAudit(
        user.uid,
        targetMonth,
        latest.cards,
        latest.rules,
        latest.transactions,
        latest.alerts
      );
      await refreshWorkspace(user.uid);
      showToast(
        'success',
        `Audit complete: ${res.totalViolations} violations (${res.newAlerts} new) · ${formatCurrency(res.totalDeductions)} total deductions.`
      );
    } catch (err) {
      console.error(err);
      showToast('error', 'Compliance audit failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateReport = async () => {
    if (!user) return;
    setBusy(true);
    try {
      const latest = await loadWorkspaceData(user.uid);
      await generateMonthlyReport(
        user.uid,
        month,
        profile?.displayName || user.email || 'Finance Admin',
        latest.cards,
        latest.transactions,
        latest.alerts,
        profile?.departmentsInitialized ? latest.departments.map((d) => d.name) : departments
      );
      await refreshWorkspace(user.uid);
      setView('reports');
      showToast('success', `Saved ${formatMonthLabel(month)} compliance & salary deduction snapshot.`);
    } catch (err) {
      console.error(err);
      showToast('error', 'Could not save report snapshot.');
    } finally {
      setBusy(false);
    }
  };

  const handleRefreshDraftReport = async (report: MonthlyReport) => {
    if (!user) return;
    setBusy(true);
    try {
      const latest = await loadWorkspaceData(user.uid);
      await refreshDraftReport(
        report.id,
        user.uid,
        report.month,
        profile?.displayName || user.email || 'Finance Admin',
        latest.cards,
        latest.transactions,
        latest.alerts,
        profile?.departmentsInitialized ? latest.departments.map((d) => d.name) : departments
      );
      await refreshWorkspace(user.uid);
      showToast('success', `Updated ${formatMonthLabel(report.month)} draft snapshot with latest data.`);
    } catch (err) {
      console.error(err);
      showToast('error', 'Could not update report snapshot.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCard = async (input: {
    id?: string;
    cardholderName: string;
    employeeId: string;
    department: Department;
    last4: string;
    network: CardNetwork;
    monthlyLimit: number;
    monthlySalary: number;
    status: CardStatus;
    active: boolean;
  }) => {
    if (!user) return;
    setBusy(true);
    try {
      await saveCard(user.uid, input);
      await refreshWorkspace(user.uid);
      showToast('success', input.id ? 'Card updated.' : 'Corporate card added.');
    } catch (err) {
      console.error(err);
      showToast('error', 'Could not save corporate card.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleFreeze = async (card: CorporateCard) => {
    if (!user) return;
    setBusy(true);
    try {
      const nextStatus: CardStatus = card.status === 'frozen' ? 'active' : 'frozen';
      await updateCardStatus(card.id, nextStatus, nextStatus !== 'frozen');
      await refreshWorkspace(user.uid);
      showToast('info', `${card.cardholderName}'s card ${nextStatus === 'frozen' ? 'frozen' : 'unfrozen'}.`);
    } catch (err) {
      console.error(err);
      showToast('error', 'Could not update card status.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCard = async (cardId: string) => {
    if (!user) return;
    setBusy(true);
    try {
      await deleteCard(cardId);
      await refreshWorkspace(user.uid);
      showToast('info', 'Card removed.');
    } catch (err) {
      console.error(err);
      showToast('error', 'Could not delete card.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRule = async (
    input: Omit<ComplianceRule, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => {
    if (!user) return;
    setBusy(true);
    try {
      await saveRule(user.uid, input);
      await refreshWorkspace(user.uid);
      showToast('success', input.id ? 'Rule updated.' : 'Monthly rule added.');
    } catch (err) {
      console.error(err);
      showToast('error', 'Could not save rule.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleRule = async (rule: ComplianceRule) => {
    if (!user) return;
    setBusy(true);
    try {
      await toggleRuleEnabled(rule.id, !rule.enabled);
      await refreshWorkspace(user.uid);
    } catch (err) {
      console.error(err);
      showToast('error', 'Could not toggle rule.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRule = async (ruleId: string) => {
    if (!user) return;
    setBusy(true);
    try {
      await deleteRule(ruleId);
      await refreshWorkspace(user.uid);
      showToast('info', 'Rule deleted.');
    } catch (err) {
      console.error(err);
      showToast('error', 'Could not delete rule.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyRulesFromPrev = async () => {
    if (!user) return;
    const prev = getPreviousMonth(month);
    const prevRules = rules.filter((r) => r.month === prev);
    if (prevRules.length === 0) return;
    setBusy(true);
    try {
      const count = await copyRulesFromMonth(user.uid, prevRules, month);
      await refreshWorkspace(user.uid);
      showToast('success', `Copied ${count} rules from ${formatMonthLabel(prev)}.`);
    } catch (err) {
      console.error(err);
      showToast('error', 'Could not copy rules.');
    } finally {
      setBusy(false);
    }
  };

  const handleLoadDefaultRules = async () => {
    if (!user) return;
    setBusy(true);
    try {
      await createDefaultRulesForMonth(user.uid, month);
      await refreshWorkspace(user.uid);
      showToast('success', `Loaded 8 standard policy rules for ${formatMonthLabel(month)}.`);
    } catch (err) {
      console.error(err);
      showToast('error', 'Could not load default rules.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogTransaction = async (
    card: CorporateCard,
    input: {
      merchant: string;
      category: string;
      amount: number;
      date: string;
      hasReceipt: boolean;
      notes: string;
    }
  ) => {
    if (!user) return;
    setBusy(true);
    try {
      const created = await logTransaction(user.uid, card, input, settings.receiptDeadlineDays);
      const latest = await loadWorkspaceData(user.uid);
      const res = await runComplianceAudit(
        user.uid,
        created.month,
        latest.cards,
        latest.rules,
        latest.transactions,
        latest.alerts
      );
      await refreshWorkspace(user.uid);
      if (created.month !== month) {
        setMonth(created.month);
      }
      showToast(
        res.newAlerts > 0 ? 'error' : 'success',
        res.newAlerts > 0
          ? `Charge logged — ${res.newAlerts} rule breach${res.newAlerts === 1 ? '' : 'es'} detected & added to salary deductions.`
          : 'Charge logged and verified compliant.'
      );
    } catch (err) {
      console.error(err);
      showToast('error', 'Could not log transaction.');
    } finally {
      setBusy(false);
    }
  };

  const handleBulkImport = async (
    rows: {
      card: CorporateCard;
      merchant: string;
      category: string;
      amount: number;
      date: string;
      hasReceipt: boolean;
      notes: string;
    }[]
  ) => {
    if (!user) return;
    setBusy(true);
    try {
      const touchedMonths = new Set<string>();
      for (const r of rows) {
        const created = await logTransaction(user.uid, r.card, r, settings.receiptDeadlineDays);
        touchedMonths.add(created.month);
      }
      if (settings.autoAuditOnImport) {
        const latest = await loadWorkspaceData(user.uid);
        for (const m of touchedMonths) {
          await runComplianceAudit(
            user.uid,
            m,
            latest.cards,
            latest.rules,
            latest.transactions,
            latest.alerts
          );
        }
      }
      await refreshWorkspace(user.uid);
      showToast(
        'success',
        settings.autoAuditOnImport
          ? `Imported ${rows.length} transactions and ran automated compliance audit.`
          : `Imported ${rows.length} transactions. Click Run Audit to check policy rules.`
      );
    } catch (err) {
      console.error(err);
      showToast('error', 'Statement import failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSettings = async (next: WorkspaceSettings) => {
    if (!user) return;
    setBusy(true);
    try {
      await saveWorkspaceSettings(user.uid, next);
      configureCurrency(next.currency, next.currencyDecimals);
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              companyName: next.companyName,
              preparedBy: next.preparedBy,
              currency: next.currency,
              currencyDecimals: next.currencyDecimals,
              receiptDeadlineDays: next.receiptDeadlineDays,
              maxSalaryDeductionPct: next.maxSalaryDeductionPct,
              payrollCutoffDay: next.payrollCutoffDay,
              autoAuditOnImport: next.autoAuditOnImport,
              fiscalYearStartMonth: next.fiscalYearStartMonth,
            }
          : prev
      );
      showToast('success', `Settings saved · Currency set to ${next.currency}.`);
    } catch (err) {
      console.error(err);
      showToast('error', 'Could not save settings.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateDepartment = async (name: string) => {
    if (!user || !isSuperUser) return;
    setBusy(true);
    try {
      await createDepartment(
        user.uid,
        name,
        departmentRecords,
        Boolean(profile?.departmentsInitialized),
        departments
      );
      setProfile((prev) => (prev ? { ...prev, departmentsInitialized: true } : prev));
      await refreshWorkspace(user.uid);
      showToast('success', `Created department "${name}".`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not create department.';
      showToast('error', msg);
      throw err;
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteDepartment = async (name: string) => {
    if (!user || !isSuperUser) return;
    const assigned = cards.filter((c) => c.department === name).length;
    if (assigned > 0) {
      const msg = `Cannot delete "${name}" while ${assigned} card${assigned === 1 ? ' is' : 's are'} assigned to it.`;
      showToast('error', msg);
      throw new Error(msg);
    }
    setBusy(true);
    try {
      await deleteDepartment(
        user.uid,
        name,
        departmentRecords,
        Boolean(profile?.departmentsInitialized),
        departments
      );
      setProfile((prev) => (prev ? { ...prev, departmentsInitialized: true } : prev));
      await refreshWorkspace(user.uid);
      showToast('info', `Deleted department "${name}".`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not delete department.';
      showToast('error', msg);
      throw err;
    } finally {
      setBusy(false);
    }
  };

  const handleInspectCard = (cardId: string) => {
    setSelectedIndividualCardId(cardId);
    setView('individuals');
  };

  const handleToggleReceipt = async (tx: CardTransaction) => {
    if (!user) return;
    setBusy(true);
    try {
      await toggleTransactionReceipt(tx.id, !tx.hasReceipt);
      const latest = await loadWorkspaceData(user.uid);
      await runComplianceAudit(
        user.uid,
        tx.month,
        latest.cards,
        latest.rules,
        latest.transactions,
        latest.alerts
      );
      await refreshWorkspace(user.uid);
      showToast('info', !tx.hasReceipt ? 'Receipt attached and rules re-checked.' : 'Receipt marked missing and rules re-checked.');
    } catch (err) {
      console.error(err);
      showToast('error', 'Could not update receipt status.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteTx = async (tx: CardTransaction) => {
    if (!user) return;
    setBusy(true);
    try {
      await deleteTransaction(tx.id, alerts);
      await refreshWorkspace(user.uid);
      showToast('info', 'Transaction removed.');
    } catch (err) {
      console.error(err);
      showToast('error', 'Could not delete transaction.');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateAlert = async (
    alert: ComplianceAlert,
    status: AlertStatus,
    note: string,
    deductionAmount?: number
  ) => {
    if (!user) return;
    setBusy(true);
    try {
      await updateAlertStatus(alert.id, status, note, deductionAmount);
      await refreshWorkspace(user.uid);
      showToast('success', `Updated violation for ${alert.cardholderName} to ${status}.`);
    } catch (err) {
      console.error(err);
      showToast('error', 'Could not update alert status.');
    } finally {
      setBusy(false);
    }
  };

  const handleBulkUpdateAlerts = async (
    targetAlerts: ComplianceAlert[],
    status: AlertStatus,
    note: string
  ) => {
    if (!user) return;
    setBusy(true);
    try {
      const count = await bulkUpdateAlertStatus(targetAlerts, status, note);
      await refreshWorkspace(user.uid);
      showToast('success', `Updated ${count} salary deduction entries to ${status}.`);
    } catch (err) {
      console.error(err);
      showToast('error', 'Bulk update failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleFinalizeReport = async (reportId: string) => {
    if (!user) return;
    setBusy(true);
    try {
      await finalizeMonthlyReport(reportId);
      await refreshWorkspace(user.uid);
      showToast('success', 'Monthly report finalized and locked.');
    } catch (err) {
      console.error(err);
      showToast('error', 'Could not finalize report.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteReport = async (reportId: string) => {
    if (!user) return;
    setBusy(true);
    try {
      await deleteMonthlyReport(reportId);
      await refreshWorkspace(user.uid);
      showToast('info', 'Report deleted.');
    } catch (err) {
      console.error(err);
      showToast('error', 'Could not delete report.');
    } finally {
      setBusy(false);
    }
  };

  const monthRules = useMemo(
    () => rules.filter((r) => r.month === month),
    [rules, month]
  );

  const pendingAlertsCount = useMemo(
    () => alerts.filter((a) => a.month === month && a.status === 'pending').length,
    [alerts, month]
  );

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-sm text-slate-400 font-mono tracking-wide">Loading CardGuard Ledger...</div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col justify-center items-center px-6 py-12 relative">
        <button
          onClick={toggleTheme}
          title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          className="fixed top-5 right-5 inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium obsidian-btn-ghost rounded-lg transition-colors cursor-pointer"
        >
          {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
        </button>
        <div className="w-full max-w-md obsidian-panel rounded-2xl p-8">
          <div className="flex items-center gap-2.5 text-slate-100 mb-7">
            <div className="w-8 h-8 rounded-lg bg-sky-400/10 border border-sky-400/25 flex items-center justify-center text-sky-400">
              <ShieldCheck className="w-4.5 h-4.5" />
            </div>
            <span className="font-display text-lg font-semibold tracking-tight">CardGuard Ledger</span>
          </div>

          <h1 className="font-display text-2xl font-semibold text-slate-50 tracking-tight leading-snug">
            Corporate card compliance and payroll deductions.
          </h1>
          <p className="mt-3 text-sm text-slate-400 leading-relaxed">
            Monitor all 27 company credit cards across departments, configure monthly spending rules, catch violations automatically, and calculate exact employee salary deductions.
          </p>

          <div className="mt-6 pt-6 border-t border-white/[0.07] space-y-2.5 text-xs text-slate-400">
            <div className="flex items-center gap-2.5">
              <span className="font-mono text-sky-400/90 tabular-nums">01.</span>
              <span>Department-scoped monthly policy engine</span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="font-mono text-sky-400/90 tabular-nums">02.</span>
              <span>Automated alerts for caps, categories, receipts &amp; split charges</span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="font-mono text-sky-400/90 tabular-nums">03.</span>
              <span>One-click monthly compliance reports &amp; payroll CSV export</span>
            </div>
          </div>

          {authError && (
            <div className="mt-5 text-xs text-red-300 bg-red-500/10 border border-red-500/25 rounded-lg px-3 py-2">
              {authError}
            </div>
          )}

          <button
            onClick={handleSignIn}
            className="mt-7 w-full flex items-center justify-center gap-2.5 px-4 py-2.5 obsidian-btn-primary text-sm rounded-lg transition-colors cursor-pointer"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81z"
              />
            </svg>
            Sign in with Google
          </button>
          <p className="mt-4 text-center text-[11px] text-slate-500">
            Secure workspace storage powered by Google authentication.
          </p>
        </div>
      </div>
    );
  }

  const activeNavLabel = NAV_ITEMS.find((n) => n.id === view)?.label ?? 'Overview';

  return (
    <div className="min-h-screen flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 obsidian-sidebar no-print">
        <div className="h-16 px-6 border-b border-white/[0.065] flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-md bg-sky-400/10 border border-sky-400/25 flex items-center justify-center text-sky-400 shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <span className="font-display text-base font-semibold tracking-tight text-slate-100 whitespace-nowrap">
            CardGuard Ledger
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setView(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2 text-sm font-medium rounded-lg border transition-colors cursor-pointer ${
                  active
                    ? 'bg-sky-400/12 text-sky-300 border-sky-400/20'
                    : 'text-slate-400 border-transparent hover:bg-white/[0.04] hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-2.5 whitespace-nowrap">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-sky-400' : 'text-slate-500'}`} />
                  {item.label}
                </span>
                {item.id === 'cards' && cards.length > 0 && (
                  <span className={`text-xs font-mono tabular-nums ${active ? 'text-sky-300/80' : 'text-slate-500'}`}>
                    {cards.length}
                  </span>
                )}
                {item.id === 'deductions' && pendingAlertsCount > 0 && (
                  <span className={`text-xs font-mono tabular-nums font-semibold ${active ? 'text-amber-300' : 'text-red-400'}`}>
                    {pendingAlertsCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/[0.065]">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-200 truncate">
                {settings.companyName}
              </div>
              <div className="text-[11px] text-slate-500 truncate font-mono">
                {settings.currency} · {user.email}
              </div>
            </div>
            <button
              onClick={handleSignOut}
              title="Sign out"
              className="p-1.5 text-slate-500 hover:text-slate-100 hover:bg-white/[0.06] rounded-md cursor-pointer shrink-0 transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative w-64 max-w-[80vw] obsidian-sidebar h-full flex flex-col">
            <div className="h-16 px-5 border-b border-white/[0.065] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-sky-400" />
                <span className="font-display text-base font-semibold text-slate-100">CardGuard Ledger</span>
              </div>
              <button onClick={() => setMobileMenuOpen(false)} className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-0.5">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = view === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setView(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg border cursor-pointer ${
                      active
                        ? 'bg-sky-400/12 text-sky-300 border-sky-400/20'
                        : 'text-slate-400 border-transparent hover:bg-white/[0.04] hover:text-slate-100'
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${active ? 'text-sky-400' : 'text-slate-500'}`} />
                    {item.label}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-white/[0.065] flex items-center justify-between">
              <span className="text-xs text-slate-400 truncate">{user.email}</span>
              <button onClick={handleSignOut} className="text-xs font-medium text-slate-300 hover:text-slate-100 cursor-pointer">
                Sign out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-16 obsidian-header px-4 lg:px-8 flex items-center justify-between gap-4 shrink-0 no-print sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] rounded-md cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-500">Workspace</span>
              <span className="hidden sm:inline text-slate-700">/</span>
              <h1 className="font-display font-semibold text-slate-100 truncate whitespace-nowrap text-base">
                {activeNavLabel}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {/* Month Cycle Switcher */}
            <div className="flex items-center border border-white/[0.09] rounded-lg bg-white/[0.03]">
              <button
                onClick={() => setMonth((m) => getPreviousMonth(m))}
                className="p-1.5 text-slate-400 hover:text-slate-100 cursor-pointer transition-colors"
                title="Previous month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2.5 text-xs font-medium text-slate-100 whitespace-nowrap font-mono tabular-nums">
                {formatMonthLabel(month)}
              </span>
              <button
                onClick={() => setMonth((m) => getNextMonth(m))}
                className="p-1.5 text-slate-400 hover:text-slate-100 cursor-pointer transition-colors"
                title="Next month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <button
              onClick={toggleTheme}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium obsidian-btn-ghost rounded-lg transition-colors shrink-0 cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>

            <button
              onClick={() => handleRunAudit()}
              disabled={busy || cards.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs obsidian-btn-primary rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
              Run Audit
            </button>
          </div>
        </header>

        {/* Toast Banner */}
        {toast && (
          <div className="px-4 lg:px-8 pt-4 no-print">
            <div
              className={`px-4 py-2.5 rounded-lg border text-xs font-medium flex items-center justify-between gap-3 backdrop-blur-md ${
                toast.kind === 'error'
                  ? 'bg-red-500/10 border-red-500/25 text-red-300'
                  : toast.kind === 'success'
                    ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                    : 'bg-sky-400/10 border-sky-400/25 text-sky-200'
              }`}
            >
              <span>{toast.message}</span>
              <button onClick={() => setToast(null)} className="cursor-pointer opacity-70 hover:opacity-100">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Viewport Body */}
        <main className="flex-1 px-4 lg:px-8 py-6 max-w-[1400px] w-full mx-auto">
          {loadingData && cards.length === 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-28 obsidian-panel rounded-xl animate-pulse" />
              ))}
            </div>
          ) : cards.length === 0 && view === 'overview' ? (
            <div className="obsidian-panel rounded-2xl p-10 max-w-2xl mx-auto mt-6">
              <h2 className="font-display text-xl font-semibold text-slate-50">
                Set up your 27 corporate credit cards
              </h2>
              <p className="mt-2 text-sm text-slate-400 leading-relaxed">
                Load your company card roster across Engineering, Sales, Marketing, Operations, Executive, and Finance along with default monthly spending rules, sample transactions, and automated salary deduction tracking — or add cards one by one.
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                  onClick={handleSeed}
                  disabled={busy}
                  className="inline-flex items-center gap-2 px-5 py-2.5 obsidian-btn-primary text-sm rounded-lg cursor-pointer disabled:opacity-50 transition-colors"
                >
                  <CreditCard className="w-4 h-4" />
                  {busy ? 'Setting up workspace...' : 'Initialize 27 Company Cards & Rules'}
                </button>
                <button
                  onClick={() => setView('cards')}
                  className="px-4 py-2.5 text-sm font-medium obsidian-btn-ghost rounded-lg cursor-pointer transition-colors"
                >
                  Add Cards Manually
                </button>
              </div>
            </div>
          ) : (
            <>
              {view === 'overview' && (
                <OverviewView
                  month={month}
                  departments={departments}
                  cards={cards}
                  rules={rules}
                  transactions={transactions}
                  alerts={alerts}
                  onNavigate={setView}
                  onInspectCard={handleInspectCard}
                  onRunAudit={() => handleRunAudit()}
                  onGenerateReport={handleGenerateReport}
                  theme={theme}
                  busy={busy}
                />
              )}
              {view === 'individuals' && (
                <IndividualSpendView
                  month={month}
                  fiscalYearStartMonth={settings.fiscalYearStartMonth}
                  companyName={settings.companyName}
                  cards={cards}
                  transactions={transactions}
                  alerts={alerts}
                  selectedCardId={selectedIndividualCardId}
                  onSelectCardId={setSelectedIndividualCardId}
                  theme={theme}
                />
              )}
              {view === 'cards' && (
                <CardsView
                  month={month}
                  departments={departments}
                  cards={cards}
                  transactions={transactions}
                  alerts={alerts}
                  onSaveCard={handleSaveCard}
                  onToggleFreeze={handleToggleFreeze}
                  onDeleteCard={handleDeleteCard}
                  onUploadStatement={(cardId) => {
                    setPreselectedImportCardId(cardId);
                    setView('transactions');
                  }}
                  onViewSpendPatterns={handleInspectCard}
                  busy={busy}
                />
              )}
              {view === 'rules' && (
                <RulesView
                  month={month}
                  departments={departments}
                  rules={monthRules}
                  allRules={rules}
                  onSaveRule={handleSaveRule}
                  onToggleRule={handleToggleRule}
                  onDeleteRule={handleDeleteRule}
                  onCopyFromPrevMonth={handleCopyRulesFromPrev}
                  onLoadDefaults={handleLoadDefaultRules}
                  onRunAudit={() => handleRunAudit()}
                  busy={busy}
                />
              )}
              {view === 'transactions' && (
                <TransactionsView
                  month={month}
                  departments={departments}
                  cards={cards}
                  transactions={transactions}
                  onLogTransaction={handleLogTransaction}
                  onBulkImport={handleBulkImport}
                  onToggleReceipt={handleToggleReceipt}
                  onDeleteTx={handleDeleteTx}
                  preselectedImportCardId={preselectedImportCardId}
                  onClearPreselectedImportCard={() => setPreselectedImportCardId(null)}
                  busy={busy}
                />
              )}
              {view === 'deductions' && (
                <DeductionsView
                  month={month}
                  departments={departments}
                  cards={cards}
                  transactions={transactions}
                  alerts={alerts}
                  onUpdateAlert={handleUpdateAlert}
                  onBulkUpdateAlerts={handleBulkUpdateAlerts}
                  onRunAudit={() => handleRunAudit()}
                  maxSalaryDeductionPct={settings.maxSalaryDeductionPct}
                  payrollCutoffDay={settings.payrollCutoffDay}
                  busy={busy}
                />
              )}
              {view === 'reports' && (
                <ReportsView
                  month={month}
                  generatedBy={settings.preparedBy || profile?.displayName || user.email || 'Finance Admin'}
                  companyName={settings.companyName}
                  payrollCutoffDay={settings.payrollCutoffDay}
                  maxSalaryDeductionPct={settings.maxSalaryDeductionPct}
                  fiscalYearStartMonth={settings.fiscalYearStartMonth}
                  departments={departments}
                  cards={cards}
                  transactions={transactions}
                  alerts={alerts}
                  reports={reports}
                  onGenerateReport={handleGenerateReport}
                  onRefreshDraftReport={handleRefreshDraftReport}
                  onFinalizeReport={handleFinalizeReport}
                  onDeleteReport={handleDeleteReport}
                  onInspectCard={handleInspectCard}
                  busy={busy}
                />
              )}
              {view === 'settings' && (
                <SettingsView
                  settings={settings}
                  userEmail={user.email || ''}
                  onSaveSettings={handleSaveSettings}
                  departments={departments}
                  cards={cards}
                  isSuperUser={isSuperUser}
                  onCreateDepartment={handleCreateDepartment}
                  onDeleteDepartment={handleDeleteDepartment}
                  theme={theme}
                  onThemeChange={setTheme}
                  busy={busy}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <DashboardApp />
    </ErrorBoundary>
  );
}
