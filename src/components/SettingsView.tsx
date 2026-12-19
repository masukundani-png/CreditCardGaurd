import React, { useEffect, useState } from 'react';
import { Building2, Moon, Plus, Save, Shield, Sun, Trash2 } from 'lucide-react';
import { CorporateCard, CURRENCY_OPTIONS, MONTH_OPTIONS, WorkspaceSettings } from '../types';
import {
  formatCurrency,
  formatFiscalYearLabel,
  formatFiscalYearSpan,
} from '../lib/complianceEngine';

interface Props {
  settings: WorkspaceSettings;
  userEmail: string;
  onSaveSettings: (next: WorkspaceSettings) => Promise<void>;
  departments: string[];
  cards: CorporateCard[];
  isSuperUser: boolean;
  onCreateDepartment: (name: string) => Promise<void>;
  onDeleteDepartment: (name: string) => Promise<void>;
  theme?: 'dark' | 'light';
  onThemeChange?: (next: 'dark' | 'light') => void;
  busy: boolean;
}

export const SettingsView: React.FC<Props> = ({
  settings,
  userEmail,
  onSaveSettings,
  departments,
  cards,
  isSuperUser,
  onCreateDepartment,
  onDeleteDepartment,
  theme = 'dark',
  onThemeChange,
  busy,
}) => {
  const [companyName, setCompanyName] = useState(settings.companyName);
  const [preparedBy, setPreparedBy] = useState(settings.preparedBy);
  const [currency, setCurrency] = useState(settings.currency);
  const [currencyDecimals, setCurrencyDecimals] = useState<0 | 2>(settings.currencyDecimals);
  const [receiptDeadlineDays, setReceiptDeadlineDays] = useState(String(settings.receiptDeadlineDays));
  const [maxSalaryDeductionPct, setMaxSalaryDeductionPct] = useState(String(settings.maxSalaryDeductionPct));
  const [payrollCutoffDay, setPayrollCutoffDay] = useState(String(settings.payrollCutoffDay));
  const [autoAuditOnImport, setAutoAuditOnImport] = useState(settings.autoAuditOnImport);
  const [fiscalYearStartMonth, setFiscalYearStartMonth] = useState<number>(
    settings.fiscalYearStartMonth || 1
  );
  const [formError, setFormError] = useState('');
  const [newDeptName, setNewDeptName] = useState('');
  const [deptError, setDeptError] = useState('');
  const [confirmDeleteDept, setConfirmDeleteDept] = useState<string | null>(null);

  const handleAddDepartment = async () => {
    setDeptError('');
    const trimmed = newDeptName.trim();
    if (!trimmed) {
      setDeptError('Enter a department name.');
      return;
    }
    if (!/^[a-zA-Z0-9 &\-/]{1,60}$/.test(trimmed)) {
      setDeptError('Use letters, numbers, spaces, &, -, or / (max 60 characters).');
      return;
    }
    if (departments.some((d) => d.toLowerCase() === trimmed.toLowerCase())) {
      setDeptError(`"${trimmed}" already exists.`);
      return;
    }
    try {
      await onCreateDepartment(trimmed);
      setNewDeptName('');
    } catch (err) {
      setDeptError(err instanceof Error ? err.message : 'Could not create department.');
    }
  };

  const handleConfirmDeleteDepartment = async (name: string) => {
    setDeptError('');
    try {
      await onDeleteDepartment(name);
      setConfirmDeleteDept(null);
    } catch (err) {
      setDeptError(err instanceof Error ? err.message : 'Could not delete department.');
    }
  };

  useEffect(() => {
    setCompanyName(settings.companyName);
    setPreparedBy(settings.preparedBy);
    setCurrency(settings.currency);
    setCurrencyDecimals(settings.currencyDecimals);
    setReceiptDeadlineDays(String(settings.receiptDeadlineDays));
    setMaxSalaryDeductionPct(String(settings.maxSalaryDeductionPct));
    setPayrollCutoffDay(String(settings.payrollCutoffDay));
    setAutoAuditOnImport(settings.autoAuditOnImport);
    setFiscalYearStartMonth(settings.fiscalYearStartMonth || 1);
  }, [settings]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!companyName.trim()) {
      setFormError('Company name is required.');
      return;
    }
    const deadline = Math.round(Number(receiptDeadlineDays));
    if (!Number.isFinite(deadline) || deadline < 1 || deadline > 60) {
      setFormError('Receipt deadline must be between 1 and 60 days.');
      return;
    }
    const cap = Math.round(Number(maxSalaryDeductionPct));
    if (!Number.isFinite(cap) || cap < 1 || cap > 100) {
      setFormError('Max salary deduction cap must be between 1% and 100%.');
      return;
    }
    const cutoff = Math.round(Number(payrollCutoffDay));
    if (!Number.isFinite(cutoff) || cutoff < 1 || cutoff > 31) {
      setFormError('Payroll cutoff day must be between 1 and 31.');
      return;
    }

    await onSaveSettings({
      companyName: companyName.trim(),
      preparedBy: preparedBy.trim(),
      currency,
      currencyDecimals,
      receiptDeadlineDays: deadline,
      maxSalaryDeductionPct: cap,
      payrollCutoffDay: cutoff,
      autoAuditOnImport,
      fiscalYearStartMonth,
    });
  };

  const previewAmount = 12450.75;

  return (
    <div className="max-w-3xl space-y-6">
    <form onSubmit={handleSubmit} className="space-y-6">
      <div>
        <h2 className="font-display text-base font-semibold text-slate-100">Workspace Settings</h2>
        <p className="text-xs text-slate-400 mt-0.5">
          Configure organization details, display currency, receipt timelines, and monthly payroll deduction defaults.
        </p>
      </div>

      {formError && (
        <div className="text-xs text-red-300 bg-red-500/10 border border-red-500/25 rounded-lg px-4 py-2.5">
          {formError}
        </div>
      )}

      {/* Appearance */}
      {onThemeChange && (
        <section className="obsidian-panel rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-100">Appearance</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Switch between Obsidian Dark and Crisp Light workspace themes.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-white/[0.04] border border-white/[0.07] rounded-lg">
            <button
              type="button"
              onClick={() => onThemeChange('dark')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                theme === 'dark'
                  ? 'bg-sky-400/15 text-sky-300 border-sky-400/25'
                  : 'text-slate-400 border-transparent hover:text-slate-200'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              Dark
            </button>
            <button
              type="button"
              onClick={() => onThemeChange('light')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                theme === 'light'
                  ? 'bg-sky-400/15 text-sky-300 border-sky-400/25'
                  : 'text-slate-400 border-transparent hover:text-slate-200'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              Light
            </button>
          </div>
        </section>
      )}

      {/* Organization */}
      <section className="obsidian-panel rounded-xl p-6 space-y-4">
        <div>
          <h3 className="font-display text-sm font-semibold text-slate-100">Organization Profile</h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Printed on monthly compliance reports and payroll deduction statements.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Company Name
            </label>
            <input
              type="text"
              maxLength={120}
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="Acme Holdings Ltd"
              className="w-full px-3 py-2 text-sm obsidian-input rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Default Report Preparer
            </label>
            <input
              type="text"
              maxLength={120}
              value={preparedBy}
              onChange={(e) => setPreparedBy(e.target.value)}
              placeholder="Finance Controller"
              className="w-full px-3 py-2 text-sm obsidian-input rounded-lg"
            />
          </div>
        </div>
        <div className="text-xs text-slate-500">
          Workspace owner: <span className="font-mono text-slate-300">{userEmail}</span>
        </div>
      </section>

      {/* Currency & Formatting */}
      <section className="obsidian-panel rounded-xl p-6 space-y-4">
        <div>
          <h3 className="font-display text-sm font-semibold text-slate-100">Currency &amp; Formatting</h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Updates every card limit, transaction, compliance alert, chart, and report across the workspace.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Workspace Currency
            </label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="w-full px-3 py-2 text-sm obsidian-input rounded-lg"
            >
              {CURRENCY_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.code} — {opt.label} ({opt.symbol})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Decimal Precision
            </label>
            <select
              value={currencyDecimals}
              onChange={(e) => setCurrencyDecimals(Number(e.target.value) === 0 ? 0 : 2)}
              className="w-full px-3 py-2 text-sm obsidian-input rounded-lg"
            >
              <option value={2}>2 decimals (e.g. 12,450.75)</option>
              <option value={0}>Whole units (e.g. 12,451)</option>
            </select>
          </div>
        </div>

        <div className="pt-3 border-t border-white/[0.07] flex items-center justify-between text-xs">
          <span className="text-slate-400">Live format preview</span>
          <span className="font-mono text-base font-semibold text-sky-300 tabular-nums">
            {formatCurrency(previewAmount, currency, currencyDecimals)}
          </span>
        </div>
      </section>

      {/* Payroll & Compliance Defaults */}
      <section className="obsidian-panel rounded-xl p-6 space-y-4">
        <div>
          <h3 className="font-display text-sm font-semibold text-slate-100">Payroll &amp; Compliance Defaults</h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Set standard timelines and deduction guardrails applied across monthly cycles.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Receipt Deadline (Days)
            </label>
            <input
              type="number"
              min="1"
              max="60"
              value={receiptDeadlineDays}
              onChange={(e) => setReceiptDeadlineDays(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono obsidian-input rounded-lg"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Due window after each charge
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Max Salary Deduction Cap (%)
            </label>
            <input
              type="number"
              min="1"
              max="100"
              value={maxSalaryDeductionPct}
              onChange={(e) => setMaxSalaryDeductionPct(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono obsidian-input rounded-lg"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              100% = deduct full breach total
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Payroll Cutoff Day
            </label>
            <input
              type="number"
              min="1"
              max="31"
              value={payrollCutoffDay}
              onChange={(e) => setPayrollCutoffDay(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono obsidian-input rounded-lg"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Day of month payroll closes
            </p>
          </div>
        </div>

        <div className="pt-4 border-t border-white/[0.07] grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Financial Year Start Month
            </label>
            <select
              value={fiscalYearStartMonth}
              onChange={(e) => setFiscalYearStartMonth(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm obsidian-input rounded-lg"
            >
              {MONTH_OPTIONS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-500 mt-1">
              Defines the 12-month window used in Annual Reports
            </p>
          </div>
          <div className="px-3.5 py-2.5 rounded-lg bg-white/[0.03] border border-white/[0.07] flex items-center justify-between text-xs">
            <span className="text-slate-400">Example cycle</span>
            <span className="font-mono text-sky-300 font-medium tabular-nums">
              {formatFiscalYearLabel(2026, fiscalYearStartMonth)} ·{' '}
              {formatFiscalYearSpan(2026, fiscalYearStartMonth)}
            </span>
          </div>
        </div>

        <label className="flex items-start gap-3 pt-2 cursor-pointer">
          <input
            type="checkbox"
            checked={autoAuditOnImport}
            onChange={(e) => setAutoAuditOnImport(e.target.checked)}
            className="mt-0.5 rounded border-white/20 accent-sky-400"
          />
          <div>
            <div className="text-sm font-medium text-slate-100">
              Automatically run compliance audit after uploading statements
            </div>
            <div className="text-xs text-slate-400">
              When disabled, imported charges remain pending until you click &ldquo;Run Audit&rdquo;.
            </div>
          </div>
        </label>
      </section>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={busy}
          className="inline-flex items-center gap-2 px-5 py-2.5 obsidian-btn-primary text-sm rounded-lg transition-colors cursor-pointer disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          {busy ? 'Saving...' : 'Save Settings'}
        </button>
      </div>
    </form>

      {/* Department Management (Super User only for create/delete) */}
      <section className="obsidian-panel rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-100 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-sky-400" />
              Departments
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {isSuperUser
                ? 'Super user access: create new departments or delete unused departments across cards, rules, and reports.'
                : 'View active organization departments. Only super users can create or delete departments.'}
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md border ${
              isSuperUser
                ? 'bg-sky-400/10 border-sky-400/25 text-sky-300'
                : 'bg-white/[0.04] border-white/[0.08] text-slate-400'
            }`}
          >
            <Shield className="w-3 h-3" />
            {isSuperUser ? 'Super User' : 'Read Only'}
          </span>
        </div>

        {deptError && (
          <div className="text-xs text-red-300 bg-red-500/10 border border-red-500/25 rounded-lg px-3 py-2">
            {deptError}
          </div>
        )}

        {isSuperUser && (
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <input
              type="text"
              maxLength={60}
              value={newDeptName}
              onChange={(e) => {
                setNewDeptName(e.target.value);
                if (deptError) setDeptError('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddDepartment();
                }
              }}
              placeholder="New department name (e.g. Legal, Field Ops, R&D)"
              className="flex-1 min-w-[200px] px-3 py-2 text-sm obsidian-input rounded-lg"
            />
            <button
              type="button"
              onClick={handleAddDepartment}
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm obsidian-btn-primary rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Add Department
            </button>
          </div>
        )}

        <div className="border border-white/[0.07] rounded-lg divide-y divide-white/[0.05] overflow-hidden">
          {departments.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-slate-400">
              No departments configured yet.
            </div>
          ) : (
            departments.map((dept) => {
              const cardCount = cards.filter((c) => c.department === dept).length;
              const isConfirming = confirmDeleteDept === dept;
              return (
                <div
                  key={dept}
                  className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 hover:bg-white/[0.025]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-sm font-medium text-slate-100 truncate">{dept}</span>
                    <span className="text-xs font-mono text-slate-500 tabular-nums">
                      {cardCount} {cardCount === 1 ? 'card' : 'cards'}
                    </span>
                  </div>

                  {isSuperUser && (
                    <div className="flex items-center gap-2">
                      {cardCount > 0 ? (
                        <span className="text-[11px] text-slate-500">
                          Reassign {cardCount} {cardCount === 1 ? 'card' : 'cards'} to delete
                        </span>
                      ) : isConfirming ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleConfirmDeleteDepartment(dept)}
                            disabled={busy}
                            className="px-2.5 py-1 text-xs font-semibold bg-red-500/20 text-red-300 border border-red-500/35 hover:bg-red-500/30 rounded-md cursor-pointer disabled:opacity-50"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteDept(null)}
                            className="px-2.5 py-1 text-xs text-slate-400 hover:text-slate-100 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteDept(dept)}
                          disabled={busy || departments.length <= 1}
                          title={
                            departments.length <= 1
                              ? 'At least one department is required'
                              : `Delete ${dept}`
                          }
                          className="p-1.5 text-slate-500 hover:text-red-400 hover:bg-red-500/10 rounded-md transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
};
