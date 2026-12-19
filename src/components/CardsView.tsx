import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Edit2,
  Lock,
  Plus,
  Search,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import {
  CardNetwork,
  CardStatus,
  CardTransaction,
  ComplianceAlert,
  CorporateCard,
  Department,
} from '../types';
import { formatCurrency, roundMoney } from '../lib/complianceEngine';

interface Props {
  month: string;
  departments: string[];
  cards: CorporateCard[];
  transactions: CardTransaction[];
  alerts: ComplianceAlert[];
  onSaveCard: (input: {
    id?: string;
    cardholderName: string;
    cardholderEmail?: string;
    employeeId: string;
    department: Department;
    last4: string;
    network: CardNetwork;
    monthlyLimit: number;
    monthlySalary: number;
    status: CardStatus;
    active: boolean;
  }) => Promise<void>;
  onToggleFreeze: (card: CorporateCard) => Promise<void>;
  onDeleteCard: (cardId: string) => Promise<void>;
  onUploadStatement: (cardId: string) => void;
  onViewSpendPatterns: (cardId: string) => void;
  busy: boolean;
}

export const CardsView: React.FC<Props> = ({
  month,
  departments,
  cards,
  transactions,
  alerts,
  onSaveCard,
  onToggleFreeze,
  onDeleteCard,
  onUploadStatement,
  onViewSpendPatterns,
  busy,
}) => {
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState<'All' | Department>('All');
  const [statusFilter, setStatusFilter] = useState<'all' | CardStatus>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CorporateCard | null>(null);

  const [formName, setFormName] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formEmpId, setFormEmpId] = useState('');
  const [formDept, setFormDept] = useState<Department>(departments[0] ?? 'Engineering');
  const [formLast4, setFormLast4] = useState('');
  const [formNetwork, setFormNetwork] = useState<CardNetwork>('Visa');
  const [formLimit, setFormLimit] = useState('5000');
  const [formSalary, setFormSalary] = useState('8000');
  const [formError, setFormError] = useState('');

  const monthSpendByCard = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.month !== month || tx.parentTransactionId) continue;
      map.set(tx.cardId, roundMoney((map.get(tx.cardId) ?? 0) + tx.amount));
    }
    return map;
  }, [transactions, month]);

  const monthDeductionByCard = useMemo(() => {
    const map = new Map<string, { amount: number; count: number }>();
    for (const a of alerts) {
      if (a.month !== month || a.status === 'waived') continue;
      const prev = map.get(a.cardId) ?? { amount: 0, count: 0 };
      map.set(a.cardId, {
        amount: roundMoney(prev.amount + a.deductionAmount),
        count: prev.count + 1,
      });
    }
    return map;
  }, [alerts, month]);

  const filteredCards = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cards.filter((c) => {
      if (deptFilter !== 'All' && c.department !== deptFilter) return false;
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (
        q &&
        !c.cardholderName.toLowerCase().includes(q) &&
        !c.employeeId.toLowerCase().includes(q) &&
        !c.last4.includes(q) &&
        !c.department.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [cards, deptFilter, statusFilter, search]);

  const openCreate = () => {
    setEditing(null);
    setFormName('');
    setFormEmail('');
    setFormEmpId(`EMP-${7000 + cards.length + 1}`);
    setFormDept(departments[0] ?? 'Engineering');
    setFormLast4('');
    setFormNetwork('Visa');
    setFormLimit('5000');
    setFormSalary('8500');
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (card: CorporateCard) => {
    setEditing(card);
    setFormName(card.cardholderName);
    setFormEmail(card.cardholderEmail ?? '');
    setFormEmpId(card.employeeId);
    setFormDept(card.department);
    setFormLast4(card.last4);
    setFormNetwork(card.network);
    setFormLimit(String(card.monthlyLimit));
    setFormSalary(String(card.monthlySalary));
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanLast4 = formLast4.replace(/\D/g, '');
    const cleanEmail = formEmail.trim().toLowerCase();
    if (!formName.trim()) {
      setFormError('Cardholder name is required.');
      return;
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setFormError('Enter a valid email address for cardholder portal access.');
      return;
    }
    if (!formEmpId.trim()) {
      setFormError('Employee ID is required.');
      return;
    }
    if (cleanLast4.length !== 4) {
      setFormError('Enter exactly the last 4 digits of the card.');
      return;
    }
    await onSaveCard({
      id: editing?.id,
      cardholderName: formName.trim(),
      cardholderEmail: cleanEmail,
      employeeId: formEmpId.trim(),
      department: formDept,
      last4: cleanLast4,
      network: formNetwork,
      monthlyLimit: Number(formLimit) || 0,
      monthlySalary: Number(formSalary) || 0,
      status: editing?.status ?? 'active',
      active: editing?.active ?? true,
    });
    setModalOpen(false);
  };

  const statusCounts = useMemo(
    () => ({
      active: cards.filter((c) => c.status === 'active').length,
      flagged: cards.filter((c) => c.status === 'flagged').length,
      frozen: cards.filter((c) => c.status === 'frozen').length,
    }),
    [cards]
  );

  return (
    <div className="space-y-5">
      {/* Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, ID, or last 4..."
              className="pl-9 pr-3 py-2 text-sm obsidian-input rounded-lg w-64"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-white/[0.04] border border-white/[0.07] rounded-lg overflow-x-auto max-w-full">
            {(['All', ...departments] as const).map((dept) => (
              <button
                key={dept}
                onClick={() => setDeptFilter(dept)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  deptFilter === dept
                    ? 'bg-sky-400/15 text-sky-300 border-sky-400/25'
                    : 'text-slate-400 border-transparent hover:text-slate-200'
                }`}
              >
                {dept}
              </button>
            ))}
          </div>
        </div>

        <button
          onClick={openCreate}
          disabled={busy}
          className="inline-flex items-center gap-2 px-4 py-2 obsidian-btn-primary text-sm rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
        >
          <Plus className="w-4 h-4" />
          Add Card
        </button>
      </div>

      {/* Sub-filter & Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
        <div className="flex items-center gap-2">
          <span>
            Showing <strong className="text-slate-100 font-mono tabular-nums">{filteredCards.length}</strong> of{' '}
            <strong className="text-slate-100 font-mono tabular-nums">{cards.length}</strong> cards
          </span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span>{statusCounts.active} active</span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className={statusCounts.flagged > 0 ? 'text-amber-400 font-medium' : ''}>{statusCounts.flagged} flagged</span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span>{statusCounts.frozen} frozen</span>
        </div>

        <div className="flex items-center gap-1">
          {(['all', 'active', 'flagged', 'frozen'] as const).map((s) => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize border transition-colors cursor-pointer ${
                statusFilter === s
                  ? 'bg-sky-400/15 text-sky-300 border-sky-400/25'
                  : 'text-slate-400 border-transparent hover:bg-white/[0.05] hover:text-slate-200'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {/* Cards Table */}
      <div className="obsidian-panel rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-white/[0.025] text-left text-xs font-medium text-slate-400 border-b border-white/[0.07]">
                <th className="py-3 px-5">Cardholder</th>
                <th className="py-3 px-4">Department</th>
                <th className="py-3 px-4">Card</th>
                <th className="py-3 px-4">Monthly Utilization</th>
                <th className="py-3 px-4 text-right">Base Salary</th>
                <th className="py-3 px-4 text-right">Month Deduction</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {filteredCards.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-sm text-slate-400">
                    No cards match the selected filters.
                  </td>
                </tr>
              ) : (
                filteredCards.map((card) => {
                  const spend = monthSpendByCard.get(card.id) ?? 0;
                  const utilPct = card.monthlyLimit > 0 ? Math.min(100, (spend / card.monthlyLimit) * 100) : 0;
                  const isOver = card.monthlyLimit > 0 && spend > card.monthlyLimit;
                  const ded = monthDeductionByCard.get(card.id);
                  return (
                    <tr key={card.id} className="hover:bg-white/[0.03] transition-colors">
                      <td className="py-3 px-5">
                        <div className="font-medium text-slate-100">{card.cardholderName}</div>
                        <div className="text-xs font-mono text-slate-500">
                          {card.employeeId}
                          {card.cardholderEmail && (
                            <span className="font-sans text-sky-400/80 ml-1.5">· {card.cardholderEmail}</span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-300">{card.department}</td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-300 tabular-nums whitespace-nowrap">
                        {card.network} ·••• {card.last4}
                      </td>
                      <td className="py-3 px-4 min-w-[190px]">
                        <div className="flex items-center justify-between text-xs font-mono tabular-nums mb-1.5">
                          <span className={isOver ? 'text-red-400 font-semibold' : 'text-slate-100'}>
                            {formatCurrency(spend)}
                          </span>
                          <span className="text-slate-500">/ {formatCurrency(card.monthlyLimit)}</span>
                        </div>
                        <div className="h-1.5 w-full bg-white/[0.08] rounded-full overflow-hidden">
                          <div
                            className={`h-full transition-all ${
                              isOver
                                ? 'bg-red-500'
                                : utilPct >= 80
                                  ? 'bg-amber-400'
                                  : 'bg-sky-400'
                            }`}
                            style={{ width: `${utilPct}%` }}
                          />
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-slate-300 tabular-nums">
                        {formatCurrency(card.monthlySalary)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {ded && ded.amount > 0 ? (
                          <div>
                            <div className="text-red-400 font-semibold">-{formatCurrency(ded.amount)}</div>
                            <div className="text-[11px] text-slate-500">{ded.count} {ded.count === 1 ? 'alert' : 'alerts'}</div>
                          </div>
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`text-xs font-medium capitalize ${
                            card.status === 'active'
                              ? 'text-emerald-400'
                              : card.status === 'flagged'
                                ? 'text-amber-400'
                                : 'text-red-400'
                          }`}
                        >
                          {card.status}
                        </span>
                      </td>
                      <td className="py-3 px-5">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => onViewSpendPatterns(card.id)}
                            title={`View spend patterns for ${card.cardholderName}`}
                            className="p-1.5 text-slate-400 hover:text-sky-300 hover:bg-sky-400/10 rounded-md transition-colors cursor-pointer"
                          >
                            <BarChart3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => onUploadStatement(card.id)}
                            title={`Upload statement for ${card.cardholderName}`}
                            className="p-1.5 text-slate-400 hover:text-sky-300 hover:bg-sky-400/10 rounded-md transition-colors cursor-pointer"
                          >
                            <Upload className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => openEdit(card)}
                            title="Edit card"
                            className="p-1.5 text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] rounded-md transition-colors cursor-pointer"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => onToggleFreeze(card)}
                            title={card.status === 'frozen' ? 'Unfreeze card' : 'Freeze card'}
                            className="p-1.5 text-slate-400 hover:text-amber-300 hover:bg-amber-500/10 rounded-md transition-colors cursor-pointer"
                          >
                            {card.status === 'frozen' ? (
                              <Unlock className="w-3.5 h-3.5" />
                            ) : (
                              <Lock className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            onClick={() => onDeleteCard(card.id)}
                            title="Remove card"
                            className="p-1.5 text-slate-500 hover:text-red-400 hover:bg-red-500/10 rounded-md transition-colors cursor-pointer"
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

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="obsidian-modal rounded-2xl w-full max-w-md">
            <div className="px-6 py-4 border-b border-white/[0.07] flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-100">
                {editing ? 'Edit Corporate Card' : 'Add Corporate Card'}
              </h3>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-100 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {formError && (
                <div className="text-xs text-red-300 bg-red-500/10 border border-red-500/25 rounded-lg px-3 py-2">
                  {formError}
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Cardholder Name
                </label>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Jane Doe"
                  className="w-full px-3 py-2 text-sm obsidian-input rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Cardholder Email <span className="text-slate-500 font-normal">(for self-service uploads &amp; summary)</span>
                </label>
                <input
                  type="email"
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                  placeholder="employee@company.com"
                  className="w-full px-3 py-2 text-sm obsidian-input rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Employee ID
                  </label>
                  <input
                    type="text"
                    value={formEmpId}
                    onChange={(e) => setFormEmpId(e.target.value)}
                    placeholder="EMP-1028"
                    className="w-full px-3 py-2 text-sm font-mono obsidian-input rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Department
                  </label>
                  <select
                    value={formDept}
                    onChange={(e) => setFormDept(e.target.value as Department)}
                    className="w-full px-3 py-2 text-sm obsidian-input rounded-lg"
                  >
                    {departments.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Card Network
                  </label>
                  <select
                    value={formNetwork}
                    onChange={(e) => setFormNetwork(e.target.value as CardNetwork)}
                    className="w-full px-3 py-2 text-sm obsidian-input rounded-lg"
                  >
                    <option value="Visa">Visa</option>
                    <option value="Mastercard">Mastercard</option>
                    <option value="Amex">Amex</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Last 4 Digits
                  </label>
                  <input
                    type="text"
                    maxLength={4}
                    value={formLast4}
                    onChange={(e) => setFormLast4(e.target.value.replace(/\D/g, ''))}
                    placeholder="4821"
                    className="w-full px-3 py-2 text-sm font-mono obsidian-input rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Monthly Spend Limit
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="50"
                    value={formLimit}
                    onChange={(e) => setFormLimit(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono obsidian-input rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Monthly Salary
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="100"
                    value={formSalary}
                    onChange={(e) => setFormSalary(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono obsidian-input rounded-lg"
                  />
                </div>
              </div>
              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium obsidian-btn-ghost rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-sm obsidian-btn-primary rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {editing ? 'Save Changes' : 'Create Card'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
