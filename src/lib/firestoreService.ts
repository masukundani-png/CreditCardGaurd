import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertStatus,
  CardStatus,
  CardTransaction,
  ComplianceAlert,
  ComplianceRule,
  CorporateCard,
  Department,
  DepartmentRecord,
  MonthlyReport,
  UserProfile,
  WorkspaceSettings,
} from '../types';
import {
  addDays,
  buildMonthlyReportSnapshot,
  evaluateCompliance,
  getDayOfWeek,
  roundMoney,
} from './complianceEngine';
import {
  db,
  handleFirestoreError,
  OperationType,
  sanitizeString,
} from './firebase';
import {
  buildDefaultRules,
  buildSeedTransactions,
  buildTxFirestoreDefaults,
  SEED_CARDS_27,
} from './seedData';

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export async function ensureUserProfile(
  uid: string,
  email: string,
  displayName: string,
  photoURL?: string | null
): Promise<UserProfile> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const profile: UserProfile = {
      email: sanitizeString(email, 254),
      displayName: sanitizeString(displayName || email.split('@')[0] || 'Finance Admin', 120),
      companyName: 'Corporate Finance',
      role: email === 'masukundani@gmail.com' ? 'admin' : 'member',
      ...(photoURL ? { photoURL: sanitizeString(photoURL, 500) } : {}),
      seedInitialized: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, profile);
    return { ...profile, seedInitialized: false };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateCompanyName(uid: string, companyName: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      companyName: sanitizeString(companyName || 'Corporate Finance', 120),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveWorkspaceSettings(
  uid: string,
  settings: WorkspaceSettings
): Promise<void> {
  const path = `users/${uid}`;
  const cleanCurrency = /^[A-Z]{3}$/.test(settings.currency) ? settings.currency : 'USD';
  const cleanDecimals: 0 | 2 = settings.currencyDecimals === 0 ? 0 : 2;
  const cleanReceiptDays = Math.min(60, Math.max(1, Math.round(Number(settings.receiptDeadlineDays) || 3)));
  const cleanMaxCap = Math.min(100, Math.max(1, Math.round(Number(settings.maxSalaryDeductionPct) || 100)));
  const cleanCutoff = Math.min(31, Math.max(1, Math.round(Number(settings.payrollCutoffDay) || 25)));
  const cleanFiscalStart = Math.min(12, Math.max(1, Math.round(Number(settings.fiscalYearStartMonth) || 1)));

  try {
    await updateDoc(doc(db, 'users', uid), {
      companyName: sanitizeString(settings.companyName || 'Corporate Finance', 120),
      preparedBy: sanitizeString(settings.preparedBy || '', 120),
      currency: cleanCurrency,
      currencyDecimals: cleanDecimals,
      receiptDeadlineDays: cleanReceiptDays,
      maxSalaryDeductionPct: cleanMaxCap,
      payrollCutoffDay: cleanCutoff,
      fiscalYearStartMonth: cleanFiscalStart,
      autoAuditOnImport: Boolean(settings.autoAuditOnImport),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export interface WorkspaceData {
  cards: CorporateCard[];
  rules: ComplianceRule[];
  transactions: CardTransaction[];
  alerts: ComplianceAlert[];
  reports: MonthlyReport[];
  departments: DepartmentRecord[];
}

export async function loadWorkspaceData(uid: string): Promise<WorkspaceData> {
  try {
    const [cardsSnap, rulesSnap, txSnap, alertsSnap, reportsSnap, deptsSnap] = await Promise.all([
      getDocs(query(collection(db, 'cards'), where('ownerId', '==', uid), limit(100))),
      getDocs(query(collection(db, 'rules'), where('ownerId', '==', uid), limit(150))),
      getDocs(query(collection(db, 'transactions'), where('ownerId', '==', uid), limit(1000))),
      getDocs(query(collection(db, 'alerts'), where('ownerId', '==', uid), limit(1000))),
      getDocs(query(collection(db, 'reports'), where('ownerId', '==', uid), limit(50))),
      getDocs(query(collection(db, 'departments'), where('ownerId', '==', uid), limit(100))),
    ]);

    const cards = cardsSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<CorporateCard, 'id'>) }))
      .sort((a, b) => a.employeeId.localeCompare(b.employeeId));

    const rules = rulesSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ComplianceRule, 'id'>) }))
      .sort((a, b) => a.name.localeCompare(b.name));

    const transactions = txSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<CardTransaction, 'id'>) }))
      .sort((a, b) => b.date.localeCompare(a.date));

    const alerts = alertsSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ComplianceAlert, 'id'>) }))
      .sort((a, b) => b.txDate.localeCompare(a.txDate));

    const getMillis = (val: unknown): number => {
      if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
        return (val as { toMillis: () => number }).toMillis();
      }
      return 0;
    };

    const reports = reportsSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<MonthlyReport, 'id'>) }))
      .sort((a, b) => {
        const monthCmp = b.month.localeCompare(a.month);
        if (monthCmp !== 0) return monthCmp;
        const timeCmp = getMillis(b.createdAt) - getMillis(a.createdAt);
        if (timeCmp !== 0) return timeCmp;
        return b.id.localeCompare(a.id);
      });

    const departments = deptsSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<DepartmentRecord, 'id'>) }))
      .sort((a, b) => a.name.localeCompare(b.name));

    return { cards, rules, transactions, alerts, reports, departments };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'workspace');
  }
}

function makeDeptId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  return `dept_${slug || 'unit'}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export async function createDepartment(
  uid: string,
  rawName: string,
  existingRecords: DepartmentRecord[],
  initialized: boolean,
  baselineNames: string[]
): Promise<void> {
  const cleanName = sanitizeString(rawName.trim(), 60);
  if (!cleanName || !/^[a-zA-Z0-9 &\-/]+$/.test(cleanName)) {
    throw new Error('Department name may only contain letters, numbers, spaces, &, -, and /.');
  }
  const currentNames = initialized
    ? existingRecords.map((r) => r.name)
    : baselineNames;
  if (currentNames.some((n) => n.toLowerCase() === cleanName.toLowerCase())) {
    throw new Error(`Department "${cleanName}" already exists.`);
  }

  try {
    if (!initialized) {
      const batch = writeBatch(db);
      for (const name of Array.from(new Set([...baselineNames, cleanName]))) {
        const id = makeDeptId(name);
        batch.set(doc(db, 'departments', id), {
          ownerId: uid,
          name: sanitizeString(name, 60),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      batch.update(doc(db, 'users', uid), {
        departmentsInitialized: true,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return;
    }

    const id = makeDeptId(cleanName);
    await setDoc(doc(db, 'departments', id), {
      ownerId: uid,
      name: cleanName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'departments');
  }
}

export async function deleteDepartment(
  uid: string,
  deptName: string,
  existingRecords: DepartmentRecord[],
  initialized: boolean,
  baselineNames: string[]
): Promise<void> {
  try {
    if (!initialized) {
      const remaining = baselineNames.filter(
        (n) => n.toLowerCase() !== deptName.toLowerCase()
      );
      const batch = writeBatch(db);
      for (const name of remaining) {
        const id = makeDeptId(name);
        batch.set(doc(db, 'departments', id), {
          ownerId: uid,
          name: sanitizeString(name, 60),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      batch.update(doc(db, 'users', uid), {
        departmentsInitialized: true,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return;
    }

    const target = existingRecords.find(
      (r) => r.name.toLowerCase() === deptName.toLowerCase()
    );
    if (!target) return;
    await deleteDoc(doc(db, 'departments', target.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `departments/${deptName}`);
  }
}

export async function seedCompanyWorkspace(
  uid: string,
  month: string,
  generatedBy: string
): Promise<void> {
  // Check sentinel to prevent repeated seeding
  const userRef = doc(db, 'users', uid);
  try {
    const userSnap = await getDoc(userRef);
    if (userSnap.exists() && userSnap.data()?.seedInitialized === true) {
      return;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }

  // 1. Commit the 27 corporate credit cards first so exists()/get() pass for transactions
  const cardByEmp = new Map<string, CorporateCard>();
  const cardBatch = writeBatch(db);
  for (let i = 0; i < SEED_CARDS_27.length; i++) {
    const seed = SEED_CARDS_27[i];
    const id = `card_${uid.slice(0, 8)}_${String(i + 1).padStart(2, '0')}`;
    const cardData = {
      ownerId: uid,
      cardholderName: sanitizeString(seed.cardholderName, 100),
      employeeId: sanitizeString(seed.employeeId, 40),
      department: seed.department,
      last4: seed.last4,
      network: seed.network,
      monthlyLimit: seed.monthlyLimit,
      monthlySalary: seed.monthlySalary,
      status: seed.status,
      active: seed.active,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    cardBatch.set(doc(db, 'cards', id), cardData);
    cardByEmp.set(seed.employeeId, { id, ...cardData });
  }

  try {
    await cardBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'cards');
  }

  // 2. Commit default compliance rules for the selected month
  const seedRules = buildDefaultRules(month);
  const createdRules: ComplianceRule[] = [];
  const ruleBatch = writeBatch(db);
  for (let i = 0; i < seedRules.length; i++) {
    const r = seedRules[i];
    const id = `rule_${uid.slice(0, 8)}_${month.replace('-', '')}_${String(i + 1).padStart(2, '0')}`;
    const ruleData = {
      ownerId: uid,
      month: r.month,
      name: sanitizeString(r.name, 120),
      department: r.department,
      type: r.type,
      threshold: r.threshold,
      restrictedCategories: r.restrictedCategories.slice(0, 20),
      penaltyMode: r.penaltyMode,
      penaltyValue: r.penaltyValue,
      severity: r.severity,
      description: sanitizeString(r.description, 400),
      enabled: r.enabled,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    ruleBatch.set(doc(db, 'rules', id), ruleData);
    createdRules.push({ id, ...ruleData });
  }

  try {
    await ruleBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'rules');
  }

  // 3. Commit representative transactions
  const seedTxs = buildSeedTransactions(month);
  const createdTxs: CardTransaction[] = [];
  const txBatch = writeBatch(db);
  for (let i = 0; i < seedTxs.length; i++) {
    const t = seedTxs[i];
    const card = cardByEmp.get(t.employeeId);
    if (!card) continue;
    const id = `tx_${uid.slice(0, 8)}_${month.replace('-', '')}_${String(i + 1).padStart(2, '0')}`;
    const defaults = buildTxFirestoreDefaults(t.date);
    const txData = {
      ownerId: uid,
      month: t.month,
      cardId: card.id,
      cardholderName: card.cardholderName,
      department: card.department,
      merchant: sanitizeString(t.merchant, 140),
      category: sanitizeString(t.category, 60),
      amount: roundMoney(t.amount),
      date: t.date,
      dayOfWeek: defaults.dayOfWeek,
      hasReceipt: t.hasReceipt,
      receiptDueDate: defaults.receiptDueDate,
      notes: sanitizeString(t.notes, 300),
      complianceStatus: defaults.complianceStatus,
      violationCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    txBatch.set(doc(db, 'transactions', id), txData);
    createdTxs.push({ id, ...txData });
  }

  try {
    await txBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'transactions');
  }

  // 4. Mark sentinel initialized
  try {
    await updateDoc(userRef, {
      seedInitialized: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }

  // 5. Run compliance evaluation and persist initial alerts + update tx/card statuses
  const cardsList = Array.from(cardByEmp.values());
  await runComplianceAudit(uid, month, cardsList, createdRules, createdTxs, []);

  // 6. Generate initial monthly report snapshot
  const alertsSnap = await getDocs(
    query(collection(db, 'alerts'), where('ownerId', '==', uid), where('month', '==', month), limit(250))
  );
  const seededAlerts = alertsSnap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<ComplianceAlert, 'id'>),
  }));
  await generateMonthlyReport(uid, month, generatedBy, cardsList, createdTxs, seededAlerts);
}

export async function saveCard(
  uid: string,
  input: {
    id?: string;
    cardholderName: string;
    employeeId: string;
    department: Department;
    last4: string;
    network: 'Visa' | 'Mastercard' | 'Amex';
    monthlyLimit: number;
    monthlySalary: number;
    status: CardStatus;
    active: boolean;
  }
): Promise<string> {
  const id = input.id || makeId('card');
  const path = `cards/${id}`;
  try {
    if (input.id) {
      await updateDoc(doc(db, 'cards', id), {
        cardholderName: sanitizeString(input.cardholderName, 100),
        employeeId: sanitizeString(input.employeeId.replace(/[^a-zA-Z0-9_-]/g, '-'), 40),
        department: input.department,
        last4: input.last4.replace(/\D/g, '').slice(-4).padStart(4, '0'),
        network: input.network,
        monthlyLimit: roundMoney(Math.max(0, input.monthlyLimit)),
        monthlySalary: roundMoney(Math.max(0, input.monthlySalary)),
        status: input.status,
        active: input.active,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'cards', id), {
        ownerId: uid,
        cardholderName: sanitizeString(input.cardholderName, 100),
        employeeId: sanitizeString(input.employeeId.replace(/[^a-zA-Z0-9_-]/g, '-'), 40),
        department: input.department,
        last4: input.last4.replace(/\D/g, '').slice(-4).padStart(4, '0'),
        network: input.network,
        monthlyLimit: roundMoney(Math.max(0, input.monthlyLimit)),
        monthlySalary: roundMoney(Math.max(0, input.monthlySalary)),
        status: input.status,
        active: input.active,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, input.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function updateCardStatus(
  cardId: string,
  status: CardStatus,
  active: boolean
): Promise<void> {
  try {
    await updateDoc(doc(db, 'cards', cardId), {
      status,
      active,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `cards/${cardId}`);
  }
}

export async function deleteCard(cardId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'cards', cardId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `cards/${cardId}`);
  }
}

export async function saveRule(
  uid: string,
  input: Omit<ComplianceRule, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<string> {
  const id = input.id || makeId('rule');
  const path = `rules/${id}`;
  try {
    const payload = {
      month: input.month,
      name: sanitizeString(input.name, 120),
      department: input.department,
      type: input.type,
      threshold: roundMoney(Math.max(0, input.threshold)),
      restrictedCategories: input.restrictedCategories.slice(0, 20).map((c) => sanitizeString(c, 60)),
      penaltyMode: input.penaltyMode,
      penaltyValue: roundMoney(Math.max(0, input.penaltyValue)),
      severity: input.severity,
      description: sanitizeString(input.description, 400),
      enabled: input.enabled,
      updatedAt: serverTimestamp(),
    };
    if (input.id) {
      await updateDoc(doc(db, 'rules', id), payload);
    } else {
      await setDoc(doc(db, 'rules', id), {
        ownerId: uid,
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, input.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function toggleRuleEnabled(ruleId: string, enabled: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'rules', ruleId), {
      enabled,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `rules/${ruleId}`);
  }
}

export async function deleteRule(ruleId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'rules', ruleId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `rules/${ruleId}`);
  }
}

export async function copyRulesFromMonth(
  uid: string,
  sourceRules: ComplianceRule[],
  targetMonth: string
): Promise<number> {
  if (sourceRules.length === 0) return 0;
  const batch = writeBatch(db);
  for (const r of sourceRules) {
    const id = makeId('rule');
    batch.set(doc(db, 'rules', id), {
      ownerId: uid,
      month: targetMonth,
      name: sanitizeString(r.name, 120),
      department: r.department,
      type: r.type,
      threshold: r.threshold,
      restrictedCategories: r.restrictedCategories.slice(0, 20),
      penaltyMode: r.penaltyMode,
      penaltyValue: r.penaltyValue,
      severity: r.severity,
      description: sanitizeString(r.description, 400),
      enabled: r.enabled,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
    return sourceRules.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'rules');
  }
}

export async function createDefaultRulesForMonth(uid: string, month: string): Promise<void> {
  const defaults = buildDefaultRules(month);
  const batch = writeBatch(db);
  for (const r of defaults) {
    const id = makeId('rule');
    batch.set(doc(db, 'rules', id), {
      ownerId: uid,
      ...r,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'rules');
  }
}

export async function logTransaction(
  uid: string,
  card: CorporateCard,
  input: {
    merchant: string;
    category: string;
    amount: number;
    date: string;
    hasReceipt: boolean;
    notes: string;
  },
  receiptDeadlineDays = 3
): Promise<CardTransaction> {
  const id = makeId('tx');
  const month = input.date.slice(0, 7);
  const dayOfWeek = getDayOfWeek(input.date);
  const receiptDueDate = addDays(input.date, Math.max(1, receiptDeadlineDays));
  const txDoc = {
    ownerId: uid,
    month,
    cardId: card.id,
    cardholderName: card.cardholderName,
    department: card.department,
    merchant: sanitizeString(input.merchant, 140),
    category: sanitizeString(input.category, 60),
    amount: roundMoney(Math.max(0, input.amount)),
    date: input.date,
    dayOfWeek,
    hasReceipt: input.hasReceipt,
    receiptDueDate,
    notes: sanitizeString(input.notes, 300),
    complianceStatus: 'pending' as const,
    violationCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'transactions', id), txDoc);
    return { id, ...txDoc };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `transactions/${id}`);
  }
}

export async function toggleTransactionReceipt(
  txId: string,
  hasReceipt: boolean
): Promise<void> {
  try {
    await updateDoc(doc(db, 'transactions', txId), {
      hasReceipt,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `transactions/${txId}`);
  }
}

export async function deleteTransaction(
  txId: string,
  relatedAlerts: ComplianceAlert[]
): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'transactions', txId));
  for (const a of relatedAlerts) {
    if (a.transactionId === txId) {
      batch.delete(doc(db, 'alerts', a.id));
    }
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `transactions/${txId}`);
  }
}

export interface AuditResult {
  newAlerts: number;
  resolvedAlerts: number;
  totalViolations: number;
  totalDeductions: number;
}

export async function runComplianceAudit(
  uid: string,
  month: string,
  cards: CorporateCard[],
  rules: ComplianceRule[],
  transactions: CardTransaction[],
  existingAlerts: ComplianceAlert[]
): Promise<AuditResult> {
  const violations = evaluateCompliance(month, cards, rules, transactions);
  const monthExisting = existingAlerts.filter((a) => a.month === month);

  const existingByKey = new Map<string, ComplianceAlert>();
  for (const a of monthExisting) {
    existingByKey.set(`${a.transactionId}|${a.ruleId}`, a);
  }

  const evaluatedKeys = new Set(violations.map((v) => v.key));
  const batch = writeBatch(db);
  let newAlerts = 0;
  let resolvedAlerts = 0;

  // Create alerts for new violations
  for (const v of violations) {
    const existing = existingByKey.get(v.key);
    if (!existing) {
      const alertId = makeId('alert');
      batch.set(doc(db, 'alerts', alertId), {
        ownerId: uid,
        month,
        transactionId: v.transaction.id,
        cardId: v.card.id,
        cardholderName: v.card.cardholderName,
        employeeId: v.card.employeeId,
        department: v.card.department,
        ruleId: v.rule.id,
        ruleName: sanitizeString(v.rule.name, 120),
        severity: v.rule.severity,
        merchant: sanitizeString(v.transaction.merchant, 140),
        txAmount: roundMoney(v.transaction.amount),
        txDate: v.transaction.date,
        reason: sanitizeString(v.reason, 400),
        deductionAmount: roundMoney(v.deductionAmount),
        status: 'pending',
        resolutionNote: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      newAlerts++;
    }
  }

  // Delete pending alerts that are no longer violated (e.g., receipt uploaded or rule disabled)
  for (const a of monthExisting) {
    const k = `${a.transactionId}|${a.ruleId}`;
    if (!evaluatedKeys.has(k) && a.status === 'pending') {
      batch.delete(doc(db, 'alerts', a.id));
      resolvedAlerts++;
    }
  }

  // Update complianceStatus and violationCount on month transactions
  const violationsPerTx = new Map<string, number>();
  for (const v of violations) {
    violationsPerTx.set(v.transaction.id, (violationsPerTx.get(v.transaction.id) ?? 0) + 1);
  }

  const monthTx = transactions.filter((t) => t.month === month);
  for (const tx of monthTx) {
    const count = violationsPerTx.get(tx.id) ?? 0;
    const status = count > 0 ? 'violation' : 'compliant';
    if (tx.complianceStatus !== status || tx.violationCount !== count) {
      batch.update(doc(db, 'transactions', tx.id), {
        complianceStatus: status,
        violationCount: count,
        updatedAt: serverTimestamp(),
      });
    }
  }

  // Sync card flagged/active status based on violations (never unfreeze frozen cards)
  const cardsWithViolations = new Set(violations.map((v) => v.card.id));
  for (const card of cards) {
    if (card.status === 'frozen') continue;
    const desired: CardStatus = cardsWithViolations.has(card.id) ? 'flagged' : 'active';
    if (card.status !== desired) {
      batch.update(doc(db, 'cards', card.id), {
        status: desired,
        updatedAt: serverTimestamp(),
      });
    }
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'compliance_audit');
  }

  return {
    newAlerts,
    resolvedAlerts,
    totalViolations: violations.length,
    totalDeductions: roundMoney(violations.reduce((s, v) => s + v.deductionAmount, 0)),
  };
}

export async function updateAlertStatus(
  alertId: string,
  status: AlertStatus,
  resolutionNote: string,
  deductionAmount?: number
): Promise<void> {
  try {
    const payload: Record<string, unknown> = {
      status,
      resolutionNote: sanitizeString(resolutionNote, 300),
      updatedAt: serverTimestamp(),
    };
    if (typeof deductionAmount === 'number') {
      payload.deductionAmount = roundMoney(Math.max(0, deductionAmount));
    }
    await updateDoc(doc(db, 'alerts', alertId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `alerts/${alertId}`);
  }
}

export async function bulkUpdateAlertStatus(
  alerts: ComplianceAlert[],
  targetStatus: AlertStatus,
  note: string
): Promise<number> {
  const eligible = alerts.filter((a) => a.status !== 'deducted' && a.status !== 'waived');
  if (eligible.length === 0) return 0;
  const batch = writeBatch(db);
  for (const a of eligible) {
    batch.update(doc(db, 'alerts', a.id), {
      status: targetStatus,
      resolutionNote: sanitizeString(note, 300),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
    return eligible.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'alerts');
  }
}

export async function generateMonthlyReport(
  uid: string,
  month: string,
  generatedBy: string,
  cards: CorporateCard[],
  transactions: CardTransaction[],
  alerts: ComplianceAlert[],
  departments?: string[]
): Promise<string> {
  const id = `report_${uid.slice(0, 8)}_${month.replace('-', '')}_${Date.now().toString(36)}`;
  const snapshot = buildMonthlyReportSnapshot(
    uid,
    month,
    generatedBy,
    cards,
    transactions,
    alerts,
    departments
  );
  try {
    await setDoc(doc(db, 'reports', id), {
      ...snapshot,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `reports/${id}`);
  }
}

export async function refreshDraftReport(
  reportId: string,
  uid: string,
  month: string,
  generatedBy: string,
  cards: CorporateCard[],
  transactions: CardTransaction[],
  alerts: ComplianceAlert[],
  departments?: string[]
): Promise<void> {
  const snapshot = buildMonthlyReportSnapshot(
    uid,
    month,
    generatedBy,
    cards,
    transactions,
    alerts,
    departments
  );
  try {
    await updateDoc(doc(db, 'reports', reportId), {
      title: snapshot.title,
      totalCards: snapshot.totalCards,
      activeCards: snapshot.activeCards,
      totalSpend: snapshot.totalSpend,
      totalTransactions: snapshot.totalTransactions,
      totalAlerts: snapshot.totalAlerts,
      uniqueEmployeesFlagged: snapshot.uniqueEmployeesFlagged,
      totalDeductions: snapshot.totalDeductions,
      approvedDeductions: snapshot.approvedDeductions,
      waivedDeductions: snapshot.waivedDeductions,
      complianceRate: snapshot.complianceRate,
      departmentSummary: snapshot.departmentSummary,
      employeeSummary: snapshot.employeeSummary,
      status: 'draft',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `reports/${reportId}`);
  }
}

export async function finalizeMonthlyReport(reportId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'reports', reportId), {
      status: 'finalized',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `reports/${reportId}`);
  }
}

export async function deleteMonthlyReport(reportId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'reports', reportId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `reports/${reportId}`);
  }
}
