import React, { useMemo, useState } from 'react';
import {
  Copy,
  Edit2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  ComplianceRule,
  DEPARTMENTS,
  MERCHANT_CATEGORIES,
  PenaltyMode,
  RuleDepartment,
  RuleType,
  Severity,
} from '../types';
import {
  describeRuleCondition,
  describeRuleFormula,
  formatMonthLabel,
  getPreviousMonth,
} from '../lib/complianceEngine';

interface Props {
  month: string;
  rules: ComplianceRule[];
  allRules: ComplianceRule[];
  onSaveRule: (
    input: Omit<ComplianceRule, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Promise<void>;
  onToggleRule: (rule: ComplianceRule) => Promise<void>;
  onDeleteRule: (ruleId: string) => Promise<void>;
  onCopyFromPrevMonth: () => Promise<void>;
  onLoadDefaults: () => Promise<void>;
  onRunAudit: () => Promise<void>;
  busy: boolean;
}

const RULE_TYPE_LABELS: Record<RuleType, string> = {
  single_tx_limit: 'Single Transaction Cap',
  monthly_limit: 'Monthly Card Limit',
  restricted_category: 'Restricted Categories',
  weekend_spend: 'Weekend Spending',
  missing_receipt: 'Missing Receipt',
  daily_velocity: 'Daily Charge Velocity',
  split_transaction: 'Split Transaction Guard',
};

const PENALTY_LABELS: Record<PenaltyMode, string> = {
  full_amount: '100% of transaction',
  excess_over_limit: 'Excess over threshold',
  percentage: 'Custom percentage (%)',
  flat_fee: 'Flat fee ($)',
};

export const RulesView: React.FC<Props> = ({
  month,
  rules,
  allRules,
  onSaveRule,
  onToggleRule,
  onDeleteRule,
  onCopyFromPrevMonth,
  onLoadDefaults,
  onRunAudit,
  busy,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ComplianceRule | null>(null);
  const [deptFilter, setDeptFilter] = useState<'All' | RuleDepartment>('All');

  const [name, setName] = useState('');
  const [department, setDepartment] = useState<RuleDepartment>('All');
  const [type, setType] = useState<RuleType>('single_tx_limit');
  const [threshold, setThreshold] = useState('1000');
  const [restricted, setRestricted] = useState<string[]>(['Gambling', 'Personal Retail']);
  const [penaltyMode, setPenaltyMode] = useState<PenaltyMode>('excess_over_limit');
  const [penaltyValue, setPenaltyValue] = useState('100');
  const [severity, setSeverity] = useState<Severity>('high');
  const [description, setDescription] = useState('');
  const [formError, setFormError] = useState('');

  const prevMonth = getPreviousMonth(month);
  const prevMonthRulesCount = useMemo(
    () => allRules.filter((r) => r.month === prevMonth).length,
    [allRules, prevMonth]
  );

  const visibleRules = useMemo(() => {
    if (deptFilter === 'All') return rules;
    return rules.filter((r) => r.department === deptFilter || r.department === 'All');
  }, [rules, deptFilter]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setDepartment('All');
    setType('single_tx_limit');
    setThreshold('1000');
    setRestricted(['Gambling', 'Personal Retail', 'Luxury Goods']);
    setPenaltyMode('excess_over_limit');
    setPenaltyValue('100');
    setSeverity('high');
    setDescription('');
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (rule: ComplianceRule) => {
    setEditing(rule);
    setName(rule.name);
    setDepartment(rule.department);
    setType(rule.type);
    setThreshold(String(rule.threshold));
    setRestricted(rule.restrictedCategories);
    setPenaltyMode(rule.penaltyMode);
    setPenaltyValue(String(rule.penaltyValue));
    setSeverity(rule.severity);
    setDescription(rule.description);
    setFormError('');
    setModalOpen(true);
  };

  const toggleRestrictedCategory = (cat: string) => {
    setRestricted((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFormError('Rule name is required.');
      return;
    }
    if (type === 'restricted_category' && restricted.length === 0) {
      setFormError('Select at least one restricted merchant category.');
      return;
    }
    await onSaveRule({
      id: editing?.id,
      month,
      name: name.trim(),
      department,
      type,
      threshold: type === 'restricted_category' ? 0 : Math.max(0, Number(threshold) || 0),
      restrictedCategories: type === 'restricted_category' ? restricted.slice(0, 20) : [],
      penaltyMode,
      penaltyValue: Math.max(0, Number(penaltyValue) || 0),
      severity,
      description: description.trim(),
      enabled: editing?.enabled ?? true,
    });
    setModalOpen(false);
  };

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Compliance Rules for {formatMonthLabel(month)}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Set monthly spending limits, restricted categories, and automatic salary deduction formulas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {prevMonthRulesCount > 0 && (
            <button
              onClick={onCopyFromPrevMonth}
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" />
              Copy from {formatMonthLabel(prevMonth).split(' ')[0]} ({prevMonthRulesCount})
            </button>
          )}
          <button
            onClick={onRunAudit}
            disabled={busy || rules.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            Apply &amp; Audit Month
          </button>
          <button
            onClick={openCreate}
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            New Rule
          </button>
        </div>
      </div>

      {/* Department Filter */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit overflow-x-auto max-w-full">
        {(['All', ...DEPARTMENTS] as const).map((d) => (
          <button
            key={d}
            onClick={() => setDeptFilter(d)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              deptFilter === d
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {d === 'All' ? 'All Departments' : d}
          </button>
        ))}
      </div>

      {/* Rules List */}
      {rules.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <ShieldCheck className="w-9 h-9 text-slate-400 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-slate-900">
            No rules configured for {formatMonthLabel(month)}
          </h3>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            Create custom department rules, copy policies from the previous month, or load the standard corporate policy pack to start enforcing automatic salary deductions.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            {prevMonthRulesCount > 0 && (
              <button
                onClick={onCopyFromPrevMonth}
                disabled={busy}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Copy {formatMonthLabel(prevMonth)} Rules
              </button>
            )}
            <button
              onClick={onLoadDefaults}
              disabled={busy}
              className="px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer"
            >
              Load Standard Policy Pack (8 Rules)
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
          {visibleRules.map((rule) => (
            <div
              key={rule.id}
              className={`px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 transition-colors ${
                rule.enabled ? 'bg-white' : 'bg-slate-50/70 opacity-70'
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-sm font-semibold text-slate-900">{rule.name}</span>
                  <span className="text-xs text-slate-400">·</span>
                  <span className="text-xs text-slate-600">{rule.department === 'All' ? 'All departments' : rule.department}</span>
                  <span className="text-xs text-slate-400">·</span>
                  <span
                    className={`text-xs font-medium capitalize ${
                      rule.severity === 'high'
                        ? 'text-red-700'
                        : rule.severity === 'medium'
                          ? 'text-amber-700'
                          : 'text-slate-600'
                    }`}
                  >
                    {rule.severity} severity
                  </span>
                </div>
                <div className="mt-1 text-xs text-slate-600">
                  <span className="font-medium text-slate-800">{describeRuleCondition(rule)}</span>
                  <span className="mx-2 text-slate-300">|</span>
                  <span className="text-red-700 font-medium">{describeRuleFormula(rule)}</span>
                </div>
                {rule.description && (
                  <p className="mt-1 text-xs text-slate-500 max-w-2xl">{rule.description}</p>
                )}
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <button
                  onClick={() => onToggleRule(rule)}
                  disabled={busy}
                  className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer ${
                    rule.enabled ? 'bg-slate-900' : 'bg-slate-300'
                  }`}
                  title={rule.enabled ? 'Disable rule' : 'Enable rule'}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                      rule.enabled ? 'translate-x-4.5' : 'translate-x-1'
                    }`}
                  />
                </button>
                <button
                  onClick={() => openEdit(rule)}
                  className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                  title="Edit rule"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => onDeleteRule(rule.id)}
                  className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                  title="Delete rule"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Rule Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg shadow-xl my-8">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                {editing ? 'Edit Compliance Rule' : `New Rule for ${formatMonthLabel(month)}`}
              </h3>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {formError && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Rule Name</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Sales Client Dinner Limit"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
                  <select
                    value={department}
                    onChange={(e) => setDepartment(e.target.value as RuleDepartment)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none"
                  >
                    <option value="All">All Departments</option>
                    {DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Severity</label>
                  <select
                    value={severity}
                    onChange={(e) => setSeverity(e.target.value as Severity)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none"
                  >
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Condition Type</label>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value as RuleType)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none"
                  >
                    {Object.entries(RULE_TYPE_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>{label}</option>
                    ))}
                  </select>
                </div>
                {type !== 'restricted_category' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {type === 'daily_velocity'
                        ? 'Max Charges / Day'
                        : type === 'monthly_limit'
                          ? 'Fixed Cap ($ or 0 for card cap)'
                          : 'Threshold Amount ($)'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={threshold}
                      onChange={(e) => setThreshold(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {type === 'restricted_category' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Restricted Merchant Categories
                  </label>
                  <div className="grid grid-cols-2 gap-1.5 max-h-40 overflow-y-auto p-2 border border-slate-200 rounded-lg bg-slate-50/50">
                    {MERCHANT_CATEGORIES.map((cat) => (
                      <label key={cat} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer py-0.5">
                        <input
                          type="checkbox"
                          checked={restricted.includes(cat)}
                          onChange={() => toggleRestrictedCategory(cat)}
                          className="rounded border-slate-300 text-slate-900"
                        />
                        {cat}
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Salary Deduction Formula
                  </label>
                  <select
                    value={penaltyMode}
                    onChange={(e) => setPenaltyMode(e.target.value as PenaltyMode)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none"
                  >
                    {Object.entries(PENALTY_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>{label}</option>
                    ))}
                  </select>
                </div>
                {(penaltyMode === 'percentage' || penaltyMode === 'flat_fee') && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {penaltyMode === 'percentage' ? 'Percentage (%)' : 'Flat Deduction ($)'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={penaltyValue}
                      onChange={(e) => setPenaltyValue(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Policy Note (optional)
                </label>
                <textarea
                  rows={2}
                  maxLength={400}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe why this rule exists and how employees avoid deductions."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none resize-none"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                >
                  {editing ? 'Update Rule' : 'Save Rule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
