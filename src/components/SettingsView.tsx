import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { CURRENCY_OPTIONS, WorkspaceSettings } from '../types';
import { formatCurrency } from '../lib/complianceEngine';

interface Props {
  settings: WorkspaceSettings;
  userEmail: string;
  onSaveSettings: (next: WorkspaceSettings) => Promise<void>;
  busy: boolean;
}

export const SettingsView: React.FC<Props> = ({
  settings,
  userEmail,
  onSaveSettings,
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
  const [formError, setFormError] = useState('');

  useEffect(() => {
    setCompanyName(settings.companyName);
    setPreparedBy(settings.preparedBy);
    setCurrency(settings.currency);
    setCurrencyDecimals(settings.currencyDecimals);
    setReceiptDeadlineDays(String(settings.receiptDeadlineDays));
    setMaxSalaryDeductionPct(String(settings.maxSalaryDeductionPct));
    setPayrollCutoffDay(String(settings.payrollCutoffDay));
    setAutoAuditOnImport(settings.autoAuditOnImport);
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
    });
  };

  const previewAmount = 12450.75;

  return (
    <form onSubmit={handleSubmit} className="max-w-3xl space-y-6">
      <div>
        <h2 className="text-base font-semibold text-slate-900">Workspace Settings</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Configure organization details, display currency, receipt timelines, and monthly payroll deduction defaults.
        </p>
      </div>

      {formError && (
        <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5">
          {formError}
        </div>
      )}

      {/* Organization */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Organization Profile</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Printed on monthly compliance reports and payroll deduction statements.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Company Name
            </label>
            <input
              type="text"
              maxLength={120}
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="Acme Holdings Ltd"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Default Report Preparer
            </label>
            <input
              type="text"
              maxLength={120}
              value={preparedBy}
              onChange={(e) => setPreparedBy(e.target.value)}
              placeholder="Finance Controller"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />
          </div>
        </div>
        <div className="text-xs text-slate-500">
          Workspace owner: <span className="font-mono text-slate-700">{userEmail}</span>
        </div>
      </section>

      {/* Currency & Formatting */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Currency &amp; Formatting</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Updates every card limit, transaction, compliance alert, chart, and report across the workspace.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Workspace Currency
            </label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            >
              {CURRENCY_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.code} — {opt.label} ({opt.symbol})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Decimal Precision
            </label>
            <select
              value={currencyDecimals}
              onChange={(e) => setCurrencyDecimals(Number(e.target.value) === 0 ? 0 : 2)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            >
              <option value={2}>2 decimals (e.g. 12,450.75)</option>
              <option value={0}>Whole units (e.g. 12,451)</option>
            </select>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
          <span className="text-slate-500">Live format preview</span>
          <span className="font-mono text-base font-semibold text-slate-900 tabular-nums">
            {formatCurrency(previewAmount, currency, currencyDecimals)}
          </span>
        </div>
      </section>

      {/* Payroll & Compliance Defaults */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Payroll &amp; Compliance Defaults</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Set standard timelines and deduction guardrails applied across monthly cycles.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Receipt Deadline (Days)
            </label>
            <input
              type="number"
              min="1"
              max="60"
              value={receiptDeadlineDays}
              onChange={(e) => setReceiptDeadlineDays(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Due window after each charge
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Max Salary Deduction Cap (%)
            </label>
            <input
              type="number"
              min="1"
              max="100"
              value={maxSalaryDeductionPct}
              onChange={(e) => setMaxSalaryDeductionPct(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              100% = deduct full breach total
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Payroll Cutoff Day
            </label>
            <input
              type="number"
              min="1"
              max="31"
              value={payrollCutoffDay}
              onChange={(e) => setPayrollCutoffDay(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Day of month payroll closes
            </p>
          </div>
        </div>

        <label className="flex items-start gap-3 pt-2 cursor-pointer">
          <input
            type="checkbox"
            checked={autoAuditOnImport}
            onChange={(e) => setAutoAuditOnImport(e.target.checked)}
            className="mt-0.5 rounded border-slate-300"
          />
          <div>
            <div className="text-sm font-medium text-slate-900">
              Automatically run compliance audit after uploading statements
            </div>
            <div className="text-xs text-slate-500">
              When disabled, imported charges remain pending until you click &ldquo;Run Audit&rdquo;.
            </div>
          </div>
        </label>
      </section>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={busy}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          {busy ? 'Saving...' : 'Save Settings'}
        </button>
      </div>
    </form>
  );
};
