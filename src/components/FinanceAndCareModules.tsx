import React, { useEffect, useMemo, useState } from 'react';
import { MarkazCrest, PrintSchoolFooter, PrintSchoolHeader } from './PwaControls.tsx';
import { addDoc, collection, deleteDoc, doc, increment, updateDoc } from 'firebase/firestore';
import {
  AlertTriangle,
  Ban,
  Calendar,
  CheckCircle2,
  Coins,
  CreditCard,
  Download,
  FileText,
  HandHeart,
  Link2,
  MessageCircle,
  Printer,
  Receipt,
  Search,
  Send,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  Webhook,
  Zap,
} from 'lucide-react';
import { BulkImportModal } from './BulkImportModal.tsx';
import { db, firebaseAuth, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import { downloadCsvClient, getNextSequentialCode, logAuditEvent } from '../lib/markazDb.ts';
import {
  exportBuusiiStatementPdf,
  exportInvoicePdf,
  exportReceiptPdf,
  exportStudentMonthlyFeeStatementPdf,
  exportStudentStatementPdf,
} from '../lib/pdfReports.ts';
import {
  DEFAULT_SAAS_TENANTS,
  formatTenantCurrency,
  formatTenantReceiptId,
  type TenantConfig,
} from '../lib/tenantScoping.ts';
import {
  AL_FURQAAN_BANK_ACCOUNTS,
  buildBuusiiLedgerRows,
  buildStudentFeeLedgerRows,
  computeSeparatedFinanceMetrics,
  ETHIOPIAN_MONTHS,
  gregorianToEthiopian,
} from '../shared/ethiopianCalendar.ts';
import { t } from '../shared/i18n.ts';
import type { NavFocusState } from '../shared/navigationSchema.ts';
import {
  buildStudentFinancialStatement,
  formatETB,
  hasDuplicateInvoice,
  recalculateInvoiceTotals,
  roundETB,
  todayISOEthiopia,
} from '../shared/quranData.ts';
import {
  AdmissionApplication,
  Campaign,
  Donation,
  Donor,
  FeeCategoryType,
  FeePlan,
  Halaqah,
  Invoice,
  MarkazLanguage,
  Payment,
  PaymentMethod,
  Pledge,
  Sponsor,
  Student,
  StudyTrack,
  UserProfile,
  WebhookEndpointConfig,
  WebhookEventType,
} from '../shared/types.ts';

/* ============================================================================
 * 1. FINANCE & TUITION MODULE (Fee Plans, Invoices, Receipts, Void/Reversal)
 * ========================================================================== */
export const FinanceModule: React.FC<{
  lang: MarkazLanguage;
  user: UserProfile;
  students: Student[];
  feePlans: FeePlan[];
  invoices: Invoice[];
  payments: Payment[];
  tenant?: TenantConfig;
  navFocus?: NavFocusState | null;
}> = ({ lang, user, students, feePlans, invoices, payments, tenant, navFocus }) => {
  const activeTenant = tenant || DEFAULT_SAAS_TENANTS[0];
  const formatMoney = (amount: number) =>
    activeTenant.currency === 'ETB'
      ? formatETB(amount, lang)
      : formatTenantCurrency(amount, activeTenant.currency);

  const todayStr = todayISOEthiopia();
  const ethNow = useMemo(() => gregorianToEthiopian(todayStr), [todayStr]);

  const [tab, setTab] = useState<'payments' | 'student_fees_ledger' | 'invoices' | 'plans'>('payments');
  const [ethMonth, setEthMonth] = useState<string>(ethNow.billingMonth);
  const [ethYear, setEthYear] = useState<number>(ethNow.year);
  const [ledgerSearch, setLedgerSearch] = useState('');

  const [studentId, setStudentId] = useState(students[0]?.id || '');
  const [invoiceId, setInvoiceId] = useState('');
  const [payerName, setPayerName] = useState('');
  const [amountETB, setAmountETB] = useState('750');
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [bankChannel, setBankChannel] = useState<string>(AL_FURQAAN_BANK_ACCOUNTS[0].bankShortName);
  const [transactionRef, setTransactionRef] = useState('');
  const [printPayment, setPrintPayment] = useState<Payment | null>(null);
  const [reversingId, setReversingId] = useState<string | null>(null);
  const [reversalReason, setReversalReason] = useState('');
  const [selectedGateway, setSelectedGateway] = useState<'chapa' | 'telebirr' | 'stripe' | 'paypal'>(
    (activeTenant.paymentGateways.find((g) =>
      ['chapa', 'telebirr', 'stripe', 'paypal'].includes(g)
    ) as 'chapa' | 'telebirr' | 'stripe' | 'paypal') || 'chapa'
  );
  const [gatewayLoadingId, setGatewayLoadingId] = useState<string | null>(null);
  const [gatewayNotice, setGatewayNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  // Invoice form & filters
  const [invStudentId, setInvStudentId] = useState(students[0]?.id || '');
  const [invPeriod, setInvPeriod] = useState(todayStr.slice(0, 7));
  const [invAmount, setInvAmount] = useState('750');
  const [invFeeType, setInvFeeType] = useState<FeeCategoryType>('tuition');
  const [invWaiverAmount, setInvWaiverAmount] = useState('0');
  const [invWaiverReason, setInvWaiverReason] = useState('');
  const [invDueDate, setInvDueDate] = useState(todayStr);
  const [invError, setInvError] = useState<string | null>(null);
  const [showOverdueOnly, setShowOverdueOnly] = useState(false);
  const [statementStudentId, setStatementStudentId] = useState(students[0]?.id || '');

  // Fee Plan form
  const [planName, setPlanName] = useState('');
  const [planTrack, setPlanTrack] = useState<StudyTrack>('full_hifz');
  const [planAmount, setPlanAmount] = useState('750');
  const [planFreq, setPlanFreq] = useState<'monthly' | 'term' | 'annual' | 'one_time'>('monthly');

  const canWriteFinance = ['super_admin', 'director', 'accountant'].includes(user.role);

  const reconciliation = useMemo(() => {
    const active = payments.filter((p) => p.reversalStatus === 'active');
    const total = roundETB(active.reduce((a, b) => a + b.amountETB, 0));
    const cash = roundETB(active.filter((p) => p.method === 'cash').reduce((a, b) => a + b.amountETB, 0));
    const bank = roundETB(active.filter((p) => p.method === 'bank').reduce((a, b) => a + b.amountETB, 0));
    const mobile = roundETB(active.filter((p) => p.method === 'mobile').reduce((a, b) => a + b.amountETB, 0));
    const reversedCount = payments.filter((p) => p.reversalStatus === 'reversed').length;
    const outstanding = roundETB(invoices.reduce((a, b) => a + (b.balance || 0), 0));
    return { total, cash, bank, mobile, reversedCount, outstanding };
  }, [payments, invoices]);

  const studentFeeRows = useMemo(
    () =>
      buildStudentFeeLedgerRows({
        students,
        invoices,
        payments,
        feePlans,
        ethiopianMonth: ethMonth,
        ethiopianYear: ethYear,
      }),
    [students, invoices, payments, feePlans, ethMonth, ethYear]
  );

  const filteredStudentFeeRows = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    if (!q) return studentFeeRows;
    return studentFeeRows.filter(
      (r) =>
        r.fullName.toLowerCase().includes(q) ||
        r.studentCode.toLowerCase().includes(q) ||
        r.halaqahGroup.toLowerCase().includes(q) ||
        r.track.toLowerCase().includes(q) ||
        r.branchDisplay.toLowerCase().includes(q)
    );
  }, [studentFeeRows, ledgerSearch]);

  const paidStudentsCount = useMemo(
    () => studentFeeRows.filter((r) => r.status === 'Paid' || r.status === 'Waived').length,
    [studentFeeRows]
  );

  const feeTrackMetrics = useMemo(
    () =>
      computeSeparatedFinanceMetrics({
        sponsors: [],
        donations: [],
        pledges: [],
        students,
        invoices,
        payments,
        feePlans,
        ethiopianMonth: ethMonth,
        ethiopianYear: ethYear,
      }),
    [students, invoices, payments, feePlans, ethMonth, ethYear]
  );

  const displayedInvoices = useMemo(() => {
    if (!showOverdueOnly) return invoices;
    return invoices.filter((inv) => inv.balance > 0 && inv.dueDate < todayStr);
  }, [invoices, showOverdueOnly, todayStr]);

  useEffect(() => {
    if (
      !navFocus ||
      (navFocus.subItemId !== 'fin_student_fees_ledger' &&
        navFocus.subItemId !== 'fin_payments' &&
        navFocus.menuId !== 'menu_finance')
    )
      return;
    if (navFocus.subMode === 'student_fees_ledger') {
      setTab('student_fees_ledger');
      setShowOverdueOnly(false);
    } else if (navFocus.subMode === 'plans') {
      setTab('plans');
    } else if (navFocus.subMode === 'invoices') {
      setTab('invoices');
      setShowOverdueOnly(false);
    } else if (navFocus.subMode === 'overdue') {
      setTab('invoices');
      setShowOverdueOnly(true);
    } else {
      setTab('payments');
      setShowOverdueOnly(false);
    }
  }, [navFocus]);

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const st = students.find((s) => s.id === studentId);
    if (!st) return;
    const amt = roundETB(Math.max(1, Number(amountETB) || 0));
    try {
      const receiptNo =
        activeTenant.idPrefix.toUpperCase() === 'AFQ'
          ? await getNextSequentialCode('receipts', 'AFQ-RCP')
          : formatTenantReceiptId(activeTenant.idPrefix, payments.length + 1);
      const now = new Date().toISOString();
      const ref = await addDoc(collection(db, 'payments'), {
        receiptNo,
        invoiceId: invoiceId || '',
        studentId: st.id,
        studentName: st.fullName,
        payerName: payerName.trim() || st.guardianName,
        amountETB: amt,
        method,
        ...(method === 'bank' && bankChannel ? { bankChannel } : {}),
        ...(transactionRef.trim() ? { transactionRef: transactionRef.trim() } : {}),
        ethiopianMonth: ethMonth,
        ethiopianYear: ethYear,
        transactionDate: todayStr,
        recordedBy: user.uid,
        reversalStatus: 'active',
        createdAt: now,
      });

      if (invoiceId) {
        const inv = invoices.find((i) => i.id === invoiceId);
        if (inv) {
          const newPaid = roundETB((inv.amountPaid || 0) + amt);
          const newBal = roundETB(Math.max(0, (inv.amountDue || 0) - newPaid));
          await updateDoc(doc(db, 'invoices', inv.id), {
            amountPaid: newPaid,
            balance: newBal,
            status: newBal === 0 ? 'paid' : 'partial',
            updatedAt: now,
          });
        }
      }

      await logAuditEvent({
        actorRole: user.role,
        action: 'CREATE_RECEIPT',
        entity: 'payments',
        entityId: ref.id,
        summary: `Issued receipt ${receiptNo} (${amt} ${activeTenant.currency}, ${method}, ${ethMonth} ${ethYear}) for ${st.code}`,
      });
      setPayerName('');
      setTransactionRef('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'payments');
    }
  };

  const handleGatewaySettle = async (
    inv: Invoice,
    gateway: 'chapa' | 'telebirr' | 'stripe' | 'paypal'
  ) => {
    const st = students.find((s) => s.id === inv.studentId);
    if (!st || inv.balance <= 0) return;
    setGatewayLoadingId(inv.id);
    setGatewayNotice(null);
    try {
      const idToken = await firebaseAuth.currentUser?.getIdToken();
      const txRef = `${activeTenant.idPrefix}-${gateway.toUpperCase()}-${Date.now()}`;
      const res = await fetch('/api/v1/payments/verify-webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          tenantId: activeTenant.tenantId,
          tenantPrefix: activeTenant.idPrefix,
          invoiceId: inv.id,
          gateway,
          txRef,
          amount: inv.balance,
          currency: activeTenant.currency,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        receiptCode?: string;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.receiptCode) {
        setGatewayNotice({
          type: 'err',
          text: `${gateway.toUpperCase()} (${res.status}): ${json.error || 'Gateway verification unavailable. Configure gateway secret on server or record via Cash/Bank.'}`,
        });
        return;
      }

      const now = new Date().toISOString();
      const payRef = await addDoc(collection(db, 'payments'), {
        receiptNo: json.receiptCode,
        invoiceId: inv.id,
        studentId: st.id,
        studentName: st.fullName,
        payerName: st.guardianName,
        amountETB: inv.balance,
        method: gateway,
        transactionRef: txRef,
        ethiopianMonth: ethMonth,
        ethiopianYear: ethYear,
        transactionDate: todayStr,
        recordedBy: user.uid,
        reversalStatus: 'active',
        createdAt: now,
      });

      const newPaid = roundETB((inv.amountPaid || 0) + inv.balance);
      await updateDoc(doc(db, 'invoices', inv.id), {
        amountPaid: newPaid,
        balance: 0,
        status: 'paid',
        updatedAt: now,
      });

      await logAuditEvent({
        actorRole: user.role,
        action: 'GATEWAY_SETTLE_INVOICE',
        entity: 'payments',
        entityId: payRef.id,
        summary: `Settled ${inv.invoiceNo} via ${gateway.toUpperCase()} -> ${json.receiptCode} (${inv.balance} ${activeTenant.currency})`,
      });
      setGatewayNotice({
        type: 'ok',
        text: `Verified ${gateway.toUpperCase()} settlement for ${inv.invoiceNo}: issued ${json.receiptCode}.`,
      });
    } catch (err) {
      setGatewayNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gateway verification error.',
      });
    } finally {
      setGatewayLoadingId(null);
    }
  };

  const handleReversePayment = async (payment: Payment) => {
    if (reversalReason.trim().length < 4) return;
    const now = new Date().toISOString();
    try {
      await updateDoc(doc(db, 'payments', payment.id), {
        reversalStatus: 'reversed',
        reversalReason: reversalReason.trim(),
        reversedBy: user.uid,
        reversedAt: now,
      });

      // Automatically recalculate linked invoice balances when a linked receipt is voided
      if (payment.invoiceId) {
        const linkedInvoice = invoices.find((i) => i.id === payment.invoiceId);
        if (linkedInvoice) {
          const updatedPayments = payments.map((p) =>
            p.id === payment.id ? { ...p, reversalStatus: 'reversed' as const } : p
          );
          const recalculated = recalculateInvoiceTotals(linkedInvoice, updatedPayments);
          await updateDoc(doc(db, 'invoices', linkedInvoice.id), {
            amountPaid: recalculated.amountPaid,
            balance: recalculated.balance,
            status: recalculated.status,
            updatedAt: now,
          });
        }
      }

      await logAuditEvent({
        actorRole: user.role,
        action: 'REVERSE_PAYMENT',
        entity: 'payments',
        entityId: payment.id,
        summary: `Reversed receipt ${payment.receiptNo} (${payment.amountETB} ETB)${payment.invoiceId ? ' and recalculated invoice balance' : ''}`,
        reason: reversalReason.trim(),
      });
      setReversingId(null);
      setReversalReason('');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `payments/${payment.id}`);
    }
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setInvError(null);
    const st = students.find((s) => s.id === invStudentId);
    if (!st) return;

    if (hasDuplicateInvoice(invoices, st.id, invPeriod, invFeeType)) {
      setInvError(
        `Duplicate invoice blocked: ${st.code} already has an active ${invFeeType} invoice for ${invPeriod}.`
      );
      return;
    }

    const orig = roundETB(Math.max(0, Number(invAmount) || 0));
    const waiver = roundETB(Math.min(orig, Math.max(0, Number(invWaiverAmount) || 0)));
    const netDue = roundETB(Math.max(0, orig - waiver));
    const status = netDue === 0 ? 'waived' : 'unpaid';

    try {
      const invoiceNo = `INV-${todayStr.replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`;
      const ref = await addDoc(collection(db, 'invoices'), {
        invoiceNo,
        studentId: st.id,
        studentName: st.fullName,
        studentCode: st.code,
        feeType: invFeeType,
        period: invPeriod,
        originalAmount: orig,
        waiverAmount: waiver,
        waiverReason: invWaiverReason.trim(),
        ...(waiver > 0 ? { waivedBy: user.uid } : {}),
        amountDue: netDue,
        amountPaid: 0,
        balance: netDue,
        status,
        dueDate: invDueDate || todayStr,
        createdAt: new Date().toISOString(),
      });
      await logAuditEvent({
        actorRole: user.role,
        action: 'CREATE_INVOICE',
        entity: 'invoices',
        entityId: ref.id,
        summary: `Generated ${invFeeType} invoice ${invoiceNo} (${netDue} ETB net${waiver > 0 ? `, waived ${waiver} ETB` : ''}) for ${st.code}`,
      });
      setInvWaiverAmount('0');
      setInvWaiverReason('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'invoices');
    }
  };

  const handleExportStudentStatement = async () => {
    const st = students.find((s) => s.id === statementStudentId);
    if (!st) return;
    const stmt = buildStudentFinancialStatement(st.id, invoices, payments, todayStr);
    const stInvoices = invoices.filter((i) => i.studentId === st.id);
    const stPayments = payments.filter((p) => p.studentId === st.id);
    await exportStudentStatementPdf({
      student: st,
      statement: stmt,
      invoices: stInvoices,
      payments: stPayments,
      lang,
      studentPhotoDataUrl: st.photoUrl || null,
    });
  };

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await addDoc(collection(db, 'feePlans'), {
        name: planName.trim(),
        track: planTrack,
        amountETB: roundETB(Math.max(0, Number(planAmount) || 0)),
        frequency: planFreq,
        effectiveFrom: todayStr,
        active: true,
      });
      setPlanName('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'feePlans');
    }
  };

  return (
    <div className="space-y-6">
      {/* Daily Reconciliation Summary */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold text-slate-500">
            Net Tuition Collected ({activeTenant.currency})
          </p>
          <p className="mt-1.5 font-mono-tabular text-xl font-bold text-emerald-700">
            {formatMoney(reconciliation.total)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold text-slate-500">
            Channels (Cash / Bank / Mobile+Gateway)
          </p>
          <p className="mt-1.5 font-mono-tabular text-xs font-bold text-[#0B192C]">
            {reconciliation.cash} / {reconciliation.bank} / {reconciliation.mobile}{' '}
            {activeTenant.currency}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold text-slate-500">Outstanding Invoice Balance</p>
          <p className="mt-1.5 font-mono-tabular text-xl font-bold text-amber-700">
            {formatMoney(reconciliation.outstanding)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold text-slate-500">Audited Reversals · Prefix</p>
          <p className="mt-1.5 font-mono-tabular text-xl font-bold text-[#0B192C]">
            {reconciliation.reversedCount} · {activeTenant.idPrefix}-RCP-*
          </p>
        </div>
      </div>

      {(navFocus?.subItemId === 'fin_student_fees_ledger' ||
        navFocus?.subItemId === 'fin_payments' ||
        navFocus?.menuId === 'menu_finance') &&
        ['cash_bank', 'income', 'expense', 'budget', 'audit', 'receipts'].includes(
          navFocus.subMode || ''
        ) && (
          <div className="rounded-xl border border-amber-300 bg-amber-50/70 px-4 py-3 text-xs text-[#0B192C] flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-bold uppercase tracking-wide text-amber-800">
                {navFocus.subMode === 'cash_bank'
                  ? 'Cash & Bank Channels'
                  : navFocus.subMode === 'income'
                    ? 'Income & Tuition Ledger'
                    : navFocus.subMode === 'expense'
                      ? 'Expense & Disbursements Watch'
                      : navFocus.subMode === 'budget'
                        ? 'Budget vs Collected Standing'
                        : navFocus.subMode === 'audit'
                          ? 'Financial Audit & Reversals'
                          : 'Receipts Registry'}
              </span>
              <p className="mt-0.5 text-slate-600">
                Cash: {formatETB(reconciliation.cash, lang)} · Bank:{' '}
                {formatETB(reconciliation.bank, lang)} · Mobile:{' '}
                {formatETB(reconciliation.mobile, lang)} · Outstanding:{' '}
                {formatETB(reconciliation.outstanding, lang)} · Reversed Receipts:{' '}
                {reconciliation.reversedCount}
              </p>
            </div>
          </div>
        )}

      {/* Sub-tabs */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'payments', label: 'Receipts & Payments' },
              { id: 'student_fees_ledger', label: t(lang, 'studentFeeLedgerTitle') },
              { id: 'invoices', label: 'Invoices' },
              { id: 'plans', label: 'Fee Plans' },
            ] as const
          ).map((tk) => (
            <button
              key={tk.id}
              type="button"
              onClick={() => setTab(tk.id)}
              className={`rounded-lg px-4 py-2 text-xs font-bold transition ${
                tab === tk.id
                  ? 'bg-[#0B192C] text-amber-300 shadow-xs'
                  : 'border border-slate-200 bg-white text-slate-700 hover:border-[#0B192C]'
              }`}
            >
              {tk.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="export-fee-payments-csv-btn"
            onClick={() => {
              const columns = [
                'Receipt No',
                'Transaction Date',
                'Ethiopian Month',
                'Ethiopian Year',
                'Student Code',
                'Student Name',
                'Payer Name',
                'Payment Method',
                'Reference',
                'Amount',
                'Currency',
                'Reversal Status',
              ];
              const rows = payments.map((p) => {
                const st = students.find((s) => s.id === p.studentId);
                return [
                  p.receiptNo,
                  p.transactionDate,
                  p.ethiopianMonth || '-',
                  p.ethiopianYear || '-',
                  st?.code || p.studentId,
                  p.studentName,
                  p.payerName,
                  p.method,
                  p.transactionRef || '-',
                  p.amountETB,
                  activeTenant.currency,
                  p.reversalStatus,
                ];
              });
              downloadCsvClient(`alfurqaan-fee-payments-${todayStr}.csv`, columns, rows);
            }}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0B192C] px-3.5 py-1.5 text-xs font-bold text-amber-300 hover:bg-[#122642] whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Fee Payments (CSV)</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-bold text-[#0B192C] hover:border-[#0B192C]"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>{t(lang, 'printReport')}</span>
          </button>
        </div>
      </div>

      {tab === 'student_fees_ledger' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                Track 1B • Academic Tuition
              </span>
              <h3 className="mt-1 font-display text-base font-bold text-[#0B192C]">
                {t(lang, 'studentFeeLedgerTitle')} — {ethMonth} {ethYear}
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  value={ledgerSearch}
                  onChange={(e) => setLedgerSearch(e.target.value)}
                  placeholder={t(lang, 'search')}
                  className="w-44 rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 py-1.5 text-xs outline-none focus:border-[#0B192C]"
                />
              </div>
              <select
                value={ethMonth}
                onChange={(e) => setEthMonth(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0B192C]"
              >
                {ETHIOPIAN_MONTHS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <select
                value={ethYear}
                onChange={(e) => setEthYear(Number(e.target.value))}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono-tabular text-xs font-semibold text-[#0B192C]"
              >
                {[ethNow.year - 1, ethNow.year, ethNow.year + 1].map((yr) => (
                  <option key={yr} value={yr}>
                    {yr} E.C.
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() =>
                  void exportStudentMonthlyFeeStatementPdf({
                    lang,
                    students,
                    invoices,
                    payments,
                    feePlans,
                    ethiopianMonth: ethMonth,
                    ethiopianYear: ethYear,
                    preparedBy: user.displayName,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B192C] px-3.5 py-2 text-xs font-bold text-amber-300 hover:bg-[#122642]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{t(lang, 'studentFeePdfBtn')}</span>
              </button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <p className="text-[11px] font-semibold text-slate-500">Expected Tuition</p>
              <p className="mt-1 font-mono-tabular text-lg font-bold text-[#0B192C]">
                {formatETB(feeTrackMetrics.studentExpectedETB, lang)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <p className="text-[11px] font-semibold text-slate-500">Verified Paid ({ethMonth})</p>
              <p className="mt-1 font-mono-tabular text-lg font-bold text-emerald-700">
                {formatETB(feeTrackMetrics.studentCollectedETB, lang)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <p className="text-[11px] font-semibold text-slate-500">Remaining Balance</p>
              <p className="mt-1 font-mono-tabular text-lg font-bold text-amber-700">
                {formatETB(feeTrackMetrics.studentOutstandingETB, lang)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <p className="text-[11px] font-semibold text-slate-500">Paid Students</p>
              <p className="mt-1 font-mono-tabular text-lg font-bold text-[#0B192C]">
                {paidStudentsCount} / {feeTrackMetrics.studentCount}
              </p>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-[#0B192C] text-white">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Student ID</th>
                    <th className="px-4 py-3 font-semibold">{t(lang, 'fullName')}</th>
                    <th className="px-4 py-3 font-semibold">Halaqah / Damee</th>
                    <th className="px-4 py-3 text-right font-semibold">Expected ETB</th>
                    <th className="px-4 py-3 text-right font-semibold">Paid ETB</th>
                    <th className="px-4 py-3 text-right font-semibold">Balance ETB</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStudentFeeRows.map((row) => (
                    <tr key={row.studentId} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono-tabular font-bold text-[#0B192C]">
                        {row.studentCode}
                      </td>
                      <td className="px-4 py-3 font-semibold text-[#0F172A]">{row.fullName}</td>
                      <td className="px-4 py-3 text-slate-600">
                        {row.halaqahGroup} · <span className="font-mono-tabular text-[11px]">{row.branchDisplay}</span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono-tabular">
                        {row.expectedFeeETB.toLocaleString()} ETB
                      </td>
                      <td className="px-4 py-3 text-right font-mono-tabular font-bold text-emerald-700">
                        {row.verifiedPaidETB.toLocaleString()} ETB
                      </td>
                      <td className="px-4 py-3 text-right font-mono-tabular font-bold text-amber-700">
                        {row.remainingETB.toLocaleString()} ETB
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                            row.status === 'Paid' || row.status === 'Waived'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : row.status === 'Partial'
                                ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                : 'bg-red-50 text-red-700 border border-red-200'
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {canWriteFinance && row.status !== 'Paid' && row.status !== 'Waived' && (
                          <button
                            type="button"
                            onClick={() => {
                              setStudentId(row.studentId);
                              setAmountETB(String(row.remainingETB || row.expectedFeeETB || 750));
                              setTab('payments');
                            }}
                            className="rounded-lg bg-[#0B192C] px-2.5 py-1 text-[11px] font-bold text-amber-300 hover:bg-[#122642] whitespace-nowrap"
                          >
                            Record Fee
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {filteredStudentFeeRows.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-4 py-6 text-center text-slate-500">
                        {t(lang, 'noRecords')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'payments' && (
        <div className="space-y-6">
          {canWriteFinance && (
            <form
              onSubmit={handleRecordPayment}
              className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Receipt className="h-4 w-4 text-emerald-700" />
                  <h3 className="font-display text-sm font-bold text-[#0B192C]">
                    {t(lang, 'recordPayment')}
                  </h3>
                </div>
                <span className="font-mono-tabular text-[11px] font-semibold text-slate-500">
                  Billing: {ethMonth} {ethYear} E.C.
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
                <select
                  required
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value)}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs lg:col-span-2"
                >
                  <option value="">Select Student...</option>
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.fullName}
                    </option>
                  ))}
                </select>
                <select
                  value={invoiceId}
                  onChange={(e) => setInvoiceId(e.target.value)}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs"
                >
                  <option value="">Direct Tuition ({ethMonth})</option>
                  {invoices
                    .filter((i) => i.studentId === studentId && i.status !== 'paid')
                    .map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.invoiceNo} ({i.balance} ETB due)
                      </option>
                    ))}
                </select>
                <input
                  placeholder="Payer Name (optional)"
                  value={payerName}
                  onChange={(e) => setPayerName(e.target.value)}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs"
                />
                <input
                  type="number"
                  min={1}
                  required
                  value={amountETB}
                  onChange={(e) => setAmountETB(e.target.value)}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs tabular-nums"
                />
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs"
                >
                  <option value="cash">{t(lang, 'method_cash')}</option>
                  <option value="bank">{t(lang, 'method_bank')}</option>
                  <option value="mobile">{t(lang, 'method_mobile')}</option>
                  <option value="chapa">Chapa (Ethiopia)</option>
                  <option value="telebirr">Telebirr (Ethio Telecom)</option>
                  <option value="stripe">Stripe (Global Card)</option>
                  <option value="paypal">PayPal (International)</option>
                </select>
                {method === 'bank' && (
                  <select
                    value={bankChannel}
                    onChange={(e) => setBankChannel(e.target.value)}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-xs lg:col-span-2"
                  >
                    {AL_FURQAAN_BANK_ACCOUNTS.map((b) => (
                      <option key={b.id} value={b.bankShortName}>
                        {b.bankShortName} — {b.bankFullName} ({b.accountNumber})
                      </option>
                    ))}
                  </select>
                )}
                <input
                  placeholder="Bank / Telebirr Ref # (optional)"
                  value={transactionRef}
                  onChange={(e) => setTransactionRef(e.target.value)}
                  className="rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular text-xs lg:col-span-2"
                />
                <select
                  value={ethMonth}
                  onChange={(e) => setEthMonth(e.target.value)}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs"
                >
                  {ETHIOPIAN_MONTHS.map((m) => (
                    <option key={m} value={m}>
                      {m} {ethYear}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                disabled={!studentId}
                className="rounded-lg bg-[#0B192C] px-5 py-2 text-xs font-bold text-amber-300 hover:bg-[#122642]"
              >
                Issue Sequential Receipt
              </button>
            </form>
          )}

          {/* Printable Receipt Preview */}
          {printPayment && (
            <div className="print-container rounded-xl border-2 border-amber-400 bg-white p-6">
              <div className="flex items-start justify-between border-b border-slate-200 pb-3">
                <div className="flex items-center gap-3">
                  <MarkazCrest size={50} />
                  <div>
                    <p className="font-arabic text-xs font-bold text-emerald-700" dir="rtl">
                      {t(lang, 'brandArabic')}
                    </p>
                    <h4 className="font-display text-base font-bold text-[#0B192C]">
                      {t(lang, 'brandMain')} — OFFICIAL RECEIPT
                    </h4>
                    <p className="font-mono-tabular text-xs font-bold text-[#0B192C]">
                      {printPayment.receiptNo}
                    </p>
                  </div>
                </div>
                <div className="no-print flex gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#0B192C] px-3 py-1.5 text-xs font-bold text-amber-300"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    {t(lang, 'print')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrintPayment(null)}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                  >
                    Close
                  </button>
                </div>
              </div>
              <dl className="mt-4 grid gap-3 text-xs sm:grid-cols-3">
                <div>
                  <dt className="text-slate-500">Student</dt>
                  <dd className="font-bold">{printPayment.studentName}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Payer</dt>
                  <dd className="font-semibold">{printPayment.payerName}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Amount</dt>
                  <dd className="font-mono-tabular text-sm font-bold text-emerald-700">
                    {formatETB(printPayment.amountETB, lang)} ({printPayment.method})
                  </dd>
                </div>
              </dl>
            </div>
          )}

          {/* Receipts Ledger */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50">
                  <tr>
                    <th className="px-4 py-3 font-semibold">{t(lang, 'receiptNo')}</th>
                    <th className="px-4 py-3 font-semibold">Date / Eth. Month</th>
                    <th className="px-4 py-3 font-semibold">Student</th>
                    <th className="px-4 py-3 font-semibold">{t(lang, 'paymentMethod')}</th>
                    <th className="px-4 py-3 text-right font-semibold">{t(lang, 'amountETB')}</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payments.map((p) => (
                    <React.Fragment key={p.id}>
                      <tr>
                        <td className="px-4 py-3 font-mono-tabular font-bold text-[#0B192C]">
                          {p.receiptNo}
                        </td>
                        <td className="px-4 py-3 font-mono-tabular">
                          {p.transactionDate}
                          {p.ethiopianMonth && (
                            <span className="ml-1.5 text-[10px] text-slate-500">
                              ({p.ethiopianMonth})
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-medium">{p.studentName}</td>
                        <td className="px-4 py-3 uppercase">{p.method}</td>
                        <td className="px-4 py-3 text-right font-mono-tabular font-bold">
                          {p.amountETB.toLocaleString()} ETB
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                              p.reversalStatus === 'active'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-red-100 text-red-800'
                            }`}
                          >
                            {p.reversalStatus}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right space-x-2">
                          <button
                            type="button"
                            onClick={() => setPrintPayment(p)}
                            className="rounded border border-slate-200 px-2 py-1 text-[11px] font-semibold"
                          >
                            Receipt
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const st = students.find((s) => s.id === p.studentId);
                              const inv = p.invoiceId
                                ? invoices.find((i) => i.id === p.invoiceId)
                                : undefined;
                              void exportReceiptPdf({ lang, payment: p, student: st, invoice: inv });
                            }}
                            className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-bold text-[#0B192C]"
                          >
                            PDF
                          </button>
                          {canWriteFinance && p.reversalStatus === 'active' && (
                            <button
                              type="button"
                              onClick={() => setReversingId(p.id)}
                              className="rounded border border-red-200 px-2 py-1 text-[11px] font-semibold text-red-700"
                            >
                              {t(lang, 'voidReceipt')}
                            </button>
                          )}
                        </td>
                      </tr>
                      {reversingId === p.id && (
                        <tr className="bg-red-50/70">
                          <td colSpan={7} className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                placeholder={t(lang, 'reversalReason')}
                                value={reversalReason}
                                onChange={(e) => setReversalReason(e.target.value)}
                                className="min-w-[260px] flex-1 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs"
                              />
                              <button
                                type="button"
                                onClick={() => handleReversePayment(p)}
                                className="rounded-lg bg-red-700 px-3 py-1.5 text-xs font-bold text-white"
                              >
                                Confirm Audited Reversal
                              </button>
                              <button
                                type="button"
                                onClick={() => setReversingId(null)}
                                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
                              >
                                Cancel
                              </button>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'invoices' && (
        <div className="space-y-4">
          {canWriteFinance && (
            <form
              onSubmit={handleCreateInvoice}
              className="rounded-xl border border-[#D6E3DA] bg-white p-4 space-y-3"
            >
              {invError && (
                <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{invError}</span>
                </div>
              )}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
                <div className="lg:col-span-2">
                  <label className="mb-1 block text-xs font-semibold">Student</label>
                  <select
                    required
                    value={invStudentId}
                    onChange={(e) => setInvStudentId(e.target.value)}
                    className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
                  >
                    {students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code} — {s.fullName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">{t(lang, 'feeCategoryLabel')}</label>
                  <select
                    value={invFeeType}
                    onChange={(e) => setInvFeeType(e.target.value as FeeCategoryType)}
                    className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
                  >
                    <option value="tuition">Tuition</option>
                    <option value="registration">Registration</option>
                    <option value="examination">Examination</option>
                    <option value="books">Books / Mushaf</option>
                    <option value="uniform">Uniform</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Period (YYYY-MM)</label>
                  <input
                    value={invPeriod}
                    onChange={(e) => setInvPeriod(e.target.value)}
                    className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Due Date</label>
                  <input
                    type="date"
                    value={invDueDate}
                    onChange={(e) => setInvDueDate(e.target.value)}
                    className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Amount (ETB)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={invAmount}
                    onChange={(e) => setInvAmount(e.target.value)}
                    className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">{t(lang, 'waiverDiscountLabel')}</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={invWaiverAmount}
                    onChange={(e) => setInvWaiverAmount(e.target.value)}
                    className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs tabular-nums"
                  />
                </div>
                <div className="lg:col-span-4">
                  <label className="mb-1 block text-xs font-semibold">Waiver / Discount Reason (if applicable)</label>
                  <input
                    placeholder="e.g., Orphan scholarship, Sibling discount..."
                    value={invWaiverReason}
                    onChange={(e) => setInvWaiverReason(e.target.value)}
                    className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="submit"
                    className="w-full min-h-[36px] rounded-lg bg-[#145A32] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E]"
                  >
                    {t(lang, 'createInvoice')}
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Student Statement Exporter & Overdue Filter Bar */}
          <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C49A45]/50 bg-white p-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-bold text-[#0B3D2E]">{t(lang, 'studentStatementTitle')}:</span>
              <select
                value={statementStudentId}
                onChange={(e) => setStatementStudentId(e.target.value)}
                className="rounded-lg border border-[#D6E3DA] px-3 py-1.5 text-xs"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {s.fullName}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!statementStudentId}
                onClick={() => void handleExportStudentStatement()}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#145A32] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0B3D2E] disabled:opacity-50"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>Statement PDF</span>
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {canWriteFinance && (
                <div className="flex items-center gap-1.5 text-xs">
                  <CreditCard className="h-3.5 w-3.5 text-[#0B192C]" />
                  <span className="font-bold text-[#0B192C]">Gateway:</span>
                  <select
                    aria-label="Payment Gateway"
                    value={selectedGateway}
                    onChange={(e) =>
                      setSelectedGateway(e.target.value as 'chapa' | 'telebirr' | 'stripe' | 'paypal')
                    }
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-[#0B192C]"
                  >
                    <option value="chapa">Chapa</option>
                    <option value="telebirr">Telebirr</option>
                    <option value="stripe">Stripe</option>
                    <option value="paypal">PayPal</option>
                  </select>
                </div>
              )}
              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#0B3D2E]">
                <input
                  type="checkbox"
                  checked={showOverdueOnly}
                  onChange={(e) => setShowOverdueOnly(e.target.checked)}
                  className="h-4 w-4 accent-[#145A32]"
                />
                <span>
                  Show Overdue Invoices Only (
                  {invoices.filter((i) => i.balance > 0 && i.dueDate < todayStr).length})
                </span>
              </label>
            </div>
          </div>

          {gatewayNotice && (
            <div
              className={`rounded-xl border px-4 py-2.5 text-xs font-semibold ${
                gatewayNotice.type === 'ok'
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                  : 'border-amber-300 bg-amber-50 text-amber-900'
              }`}
            >
              {gatewayNotice.text}
            </div>
          )}

          <div className="print-container overflow-hidden rounded-xl border border-[#D6E3DA] bg-white">
            <div className="p-4 pb-0">
              <PrintSchoolHeader
                lang={lang}
                documentTitle="Student Tuition Invoices Ledger"
                subtitle={`Total Invoices: ${displayedInvoices.length} · Outstanding: ${formatETB(reconciliation.outstanding, lang)}`}
              />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#D6E3DA] bg-[#F3F7F4]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Invoice #</th>
                    <th className="px-4 py-3 font-semibold">Student</th>
                    <th className="px-4 py-3 font-semibold">Category / Period</th>
                    <th className="px-4 py-3 text-right font-semibold">Due</th>
                    <th className="px-4 py-3 text-right font-semibold">Balance</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="no-print px-4 py-3 text-right font-semibold">Export</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAF3ED]">
                  {displayedInvoices.map((inv) => {
                    const st = students.find((s) => s.id === inv.studentId);
                    const isOverdue = inv.balance > 0 && inv.dueDate < todayStr;
                    return (
                      <tr key={inv.id} className={isOverdue ? 'bg-red-50/40' : ''}>
                        <td className="px-4 py-3 font-mono-tabular font-semibold">{inv.invoiceNo}</td>
                        <td className="px-4 py-3">{inv.studentName}</td>
                        <td className="px-4 py-3 font-mono-tabular">
                          {(inv.feeType || 'tuition').toUpperCase()} · {inv.period}
                          {(inv.waiverAmount || 0) > 0 && (
                            <span className="ml-1.5 text-[10px] font-semibold text-[#7A5915]">
                              (-{inv.waiverAmount} waiver)
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono-tabular">{inv.amountDue} ETB</td>
                        <td className="px-4 py-3 text-right font-mono-tabular font-bold">
                          {inv.balance} ETB
                        </td>
                        <td className="px-4 py-3 uppercase">
                          {inv.status}
                          {isOverdue && (
                            <span className="ml-1.5 text-[10px] font-bold text-red-700">OVERDUE</span>
                          )}
                        </td>
                        <td className="no-print px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                          {canWriteFinance && inv.balance > 0 && inv.status !== 'waived' && (
                            <button
                              type="button"
                              disabled={gatewayLoadingId === inv.id}
                              onClick={() => void handleGatewaySettle(inv, selectedGateway)}
                              className="inline-flex items-center gap-1 rounded bg-[#0B192C] px-2.5 py-1 text-[11px] font-bold text-amber-300 hover:bg-[#122642] disabled:opacity-50"
                            >
                              <Zap className="h-3 w-3" />
                              <span>
                                {gatewayLoadingId === inv.id
                                  ? 'Verifying...'
                                  : `Settle (${selectedGateway.toUpperCase()})`}
                              </span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void exportInvoicePdf({ lang, invoice: inv, student: st })}
                            className="inline-flex items-center gap-1 rounded border border-[#145A32]/40 bg-[#EAF3ED] px-2.5 py-1 text-[11px] font-bold text-[#145A32] hover:bg-[#DCEBE1]"
                          >
                            <FileText className="h-3 w-3" />
                            <span>{t(lang, 'exportInvoicePdf')}</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="px-4 pb-4">
              <PrintSchoolFooter lang={lang} />
            </div>
          </div>
        </div>
      )}

      {tab === 'plans' && (
        <div className="space-y-4">
          {canWriteFinance && (
            <form
              onSubmit={handleCreatePlan}
              className="flex flex-wrap items-end gap-3 rounded-xl border border-[#D6E3DA] bg-white p-4"
            >
              <input
                required
                placeholder="Fee Plan Title"
                value={planName}
                onChange={(e) => setPlanName(e.target.value)}
                className="min-w-[200px] flex-1 rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
              />
              <select
                value={planTrack}
                onChange={(e) => setPlanTrack(e.target.value as StudyTrack)}
                className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
              >
                <option value="full_hifz">{t(lang, 'track_full_hifz')}</option>
                <option value="nazirah_tajweed">{t(lang, 'track_nazirah_tajweed')}</option>
              </select>
              <input
                type="number"
                value={planAmount}
                onChange={(e) => setPlanAmount(e.target.value)}
                className="w-28 rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs tabular-nums"
              />
              <select
                value={planFreq}
                onChange={(e) =>
                  setPlanFreq(e.target.value as 'monthly' | 'term' | 'annual' | 'one_time')
                }
                className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
              >
                <option value="monthly">Monthly</option>
                <option value="term">Term</option>
                <option value="annual">Annual</option>
              </select>
              <button
                type="submit"
                className="rounded-lg bg-[#145A32] px-4 py-2 text-xs font-bold text-white"
              >
                {t(lang, 'createFeePlan')}
              </button>
            </form>
          )}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {feePlans.map((fp) => (
              <div key={fp.id} className="rounded-xl border border-[#D6E3DA] bg-white p-4 text-xs">
                <p className="font-bold text-[#0B3D2E]">{fp.name}</p>
                <p className="mt-1 font-mono-tabular text-base font-bold text-[#145A32]">
                  {formatETB(fp.amountETB, lang)} / {fp.frequency}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
 * 2. SPONSORSHIP & CARE MODULE (No Double Allocation)
 * ========================================================================== */
export const SponsorshipModule: React.FC<{
  lang: MarkazLanguage;
  user: UserProfile;
  students: Student[];
  sponsors: Sponsor[];
  donations?: Donation[];
  pledges?: Pledge[];
  campaigns?: Campaign[];
  navFocus?: NavFocusState | null;
}> = ({
  lang,
  user,
  students,
  sponsors,
  donations = [],
  pledges = [],
  campaigns = [],
  navFocus,
}) => {
  const todayStr = todayISOEthiopia();
  const ethNow = useMemo(() => gregorianToEthiopian(todayStr), [todayStr]);

  const [subView, setSubView] = useState<'buusii_ledger' | 'sponsors_pool'>('buusii_ledger');
  const [ethMonth, setEthMonth] = useState<string>(ethNow.billingMonth);
  const [ethYear, setEthYear] = useState<number>(ethNow.year);
  const [searchQuery, setSearchQuery] = useState('');

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('Chiro');
  const [commitmentETB, setCommitmentETB] = useState('1500');
  const [frequency, setFrequency] = useState<'monthly' | 'quarterly' | 'annual'>('monthly');
  const [preferredBank, setPreferredBank] = useState<string>(AL_FURQAAN_BANK_ACCOUNTS[0].bankShortName);
  const [beneficiaryId, setBeneficiaryId] = useState('');
  const [anonymousReporting, setAnonymousReporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [freqFilter, setFreqFilter] = useState<'all' | 'monthly' | 'annual' | 'sponsored'>('all');

  // Quick 1A Buusii cash/bank receipt state (permitted roles only)
  const [buusiiSponsorId, setBuusiiSponsorId] = useState('');
  const [buusiiAmount, setBuusiiAmount] = useState('500');
  const [buusiiMethod, setBuusiiMethod] = useState<PaymentMethod>('bank');
  const [buusiiBankChannel, setBuusiiBankChannel] = useState<string>(AL_FURQAAN_BANK_ACCOUNTS[0].bankShortName);
  const [buusiiTxRef, setBuusiiTxRef] = useState('');

  useEffect(() => {
    if (
      !navFocus ||
      (navFocus.subItemId !== 'spn_buusii_ledger' &&
        navFocus.subItemId !== 'spn_dashboard' &&
        navFocus.menuId !== 'menu_sponsorship')
    )
      return;
    if (navFocus.subMode === 'buusii_ledger') {
      setSubView('buusii_ledger');
      setFreqFilter('all');
    } else if (navFocus.subMode === 'monthly') {
      setSubView('sponsors_pool');
      setFrequency('monthly');
      setFreqFilter('monthly');
    } else if (navFocus.subMode === 'annual') {
      setSubView('sponsors_pool');
      setFrequency('annual');
      setFreqFilter('annual');
    } else if (navFocus.subMode === 'sponsored') {
      setSubView('sponsors_pool');
      setFreqFilter('sponsored');
    } else {
      setFreqFilter('all');
    }
  }, [navFocus]);

  const canManageSponsors = ['super_admin', 'director', 'sponsorship_officer', 'accountant'].includes(user.role);
  const canRecordFinancials = ['super_admin', 'director', 'accountant'].includes(user.role);

  const activeBeneficiaryIds = useMemo(
    () =>
      new Set(
        sponsors.filter((s) => s.status === 'active' && s.beneficiaryStudentId).map((s) => s.beneficiaryStudentId!)
      ),
    [sponsors]
  );

  const buusiiRows = useMemo(
    () =>
      buildBuusiiLedgerRows({
        sponsors,
        donations,
        ethiopianMonth: ethMonth,
        ethiopianYear: ethYear,
      }),
    [sponsors, donations, ethMonth, ethYear]
  );

  const filteredBuusiiRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return buusiiRows;
    return buusiiRows.filter(
      (r) =>
        r.fullName.toLowerCase().includes(q) ||
        r.memberCode.toLowerCase().includes(q) ||
        r.preferredBank.toLowerCase().includes(q) ||
        r.phone.toLowerCase().includes(q)
    );
  }, [buusiiRows, searchQuery]);

  const paidBuusiiCount = useMemo(
    () => buusiiRows.filter((r) => r.status === 'Paid').length,
    [buusiiRows]
  );

  const pendingPublicPledges = useMemo(
    () => pledges.filter((p) => p.status === 'pledged' && (p.sourceTrack === 'buusii_public' || p.billingCycle || p.tier)),
    [pledges]
  );

  const buusiiMetrics = useMemo(
    () =>
      computeSeparatedFinanceMetrics({
        sponsors,
        donations,
        pledges,
        students,
        invoices: [],
        payments: [],
        ethiopianMonth: ethMonth,
        ethiopianYear: ethYear,
      }),
    [sponsors, donations, pledges, students, ethMonth, ethYear]
  );

  const handleAddSponsor = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusBanner(null);
    if (beneficiaryId && activeBeneficiaryIds.has(beneficiaryId)) {
      setErrorMsg(t(lang, 'doubleSponsorBlocked'));
      return;
    }
    const beneficiary = students.find((s) => s.id === beneficiaryId);
    const nextCode = `BM-${String(sponsors.length + 1).padStart(3, '0')}`;
    try {
      const ref = await addDoc(collection(db, 'sponsors'), {
        memberCode: nextCode,
        fullName: fullName.trim(),
        phone: phone.trim(),
        city: city.trim() || 'Chiro',
        commitmentETB: Math.max(100, Number(commitmentETB) || 500),
        frequency,
        billingCycle: frequency === 'monthly' ? 'Ji\'aan (Monthly)' : frequency === 'quarterly' ? 'Ji\'a 3n (Quarterly)' : 'Waggaatti (Annual)',
        preferredBank,
        beneficiaryStudentId: beneficiary?.id || '',
        beneficiaryStudentName: beneficiary?.fullName || '',
        startDate: todayStr,
        monthsPaid: 0,
        status: 'active',
        approvalStatus: 'approved',
        anonymousReporting,
        createdAt: new Date().toISOString(),
      });
      if (beneficiary) {
        await updateDoc(doc(db, 'students', beneficiary.id), {
          sponsorId: ref.id,
          sponsorshipEligible: true,
          updatedAt: new Date().toISOString(),
          updatedBy: user.uid,
        });
      }
      await logAuditEvent({
        actorRole: user.role,
        action: 'ADD_SPONSORSHIP_DONOR',
        entity: 'sponsors',
        entityId: ref.id,
        summary: `Added Sponsorship donor ${nextCode} ${fullName.trim()} (${commitmentETB} ETB)`,
      });
      setFullName('');
      setPhone('');
      setBeneficiaryId('');
      setStatusBanner(`Registered active Sponsorship member ${nextCode}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'sponsors');
    }
  };

  const handleApprovePublicPledge = async (pl: Pledge) => {
    if (!canManageSponsors) return;
    setErrorMsg(null);
    const nextCode = `BM-${String(sponsors.length + 1).padStart(3, '0')}`;
    const cycleLower = (pl.billingCycle || '').toLowerCase();
    const mappedFreq: 'monthly' | 'quarterly' | 'annual' = cycleLower.includes('wagga') || cycleLower.includes('annual')
      ? 'annual'
      : cycleLower.includes('3') || cycleLower.includes('quarter')
        ? 'quarterly'
        : 'monthly';
    try {
      const sponsorRef = await addDoc(collection(db, 'sponsors'), {
        memberCode: nextCode,
        fullName: pl.donorName.trim(),
        phone: pl.donorPhone || '',
        city: pl.city || 'Chiro',
        subCityOrKebele: pl.subCityOrKebele || '',
        memberTier: pl.memberTier || pl.tier || 'Buusii Sponsorship',
        billingCycle: pl.billingCycle || 'Ji\'aan',
        preferredBank: pl.preferredBank || '',
        commitmentETB: Math.max(100, Number(pl.amountETB) || 500),
        frequency: mappedFreq,
        beneficiaryStudentId: '',
        beneficiaryStudentName: '',
        startDate: todayStr,
        monthsPaid: 0,
        status: 'active',
        approvalStatus: 'approved',
        anonymousReporting: false,
        createdAt: new Date().toISOString(),
      });
      if (canRecordFinancials) {
        await updateDoc(doc(db, 'pledges', pl.id), {
          status: 'fulfilled',
        });
      }
      await logAuditEvent({
        actorRole: user.role,
        action: 'APPROVE_BUUSII_PLEDGE',
        entity: 'sponsors',
        entityId: sponsorRef.id,
        summary: `Approved public Buusii Sponsorship application ${pl.donorName} as ${nextCode} (${pl.amountETB} ETB)`,
      });
      setStatusBanner(`Approved ${pl.donorName} as active Sponsor ${nextCode}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'sponsors');
    }
  };

  const handleRecordBuusiiReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canRecordFinancials) return;
    const sp = sponsors.find((s) => s.id === buusiiSponsorId);
    if (!sp) return;
    const amt = Math.max(1, Number(buusiiAmount) || 0);
    const camp = campaigns[0];
    try {
      const receiptNo = `BM-RCP-${todayStr.replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;
      const ref = await addDoc(collection(db, 'donations'), {
        sponsorId: sp.id,
        donorName: sp.anonymousReporting ? 'Anonymous Sponsor' : sp.fullName,
        isAnonymous: Boolean(sp.anonymousReporting),
        campaignId: camp?.id || 'camp-buusii-miseensaa',
        campaignTitle: camp?.title || 'Buusii Miseensaa (Community Sponsorship)',
        amountETB: amt,
        method: buusiiMethod,
        ...(buusiiMethod === 'bank' && buusiiBankChannel ? { bankChannel: buusiiBankChannel } : {}),
        ...(buusiiTxRef.trim() ? { transactionRef: buusiiTxRef.trim() } : {}),
        ethiopianMonth: ethMonth,
        ethiopianYear: ethYear,
        receiptNo,
        receivedAt: todayStr,
        recordedBy: user.uid,
      });
      await updateDoc(doc(db, 'sponsors', sp.id), {
        monthsPaid: increment(1),
      });
      if (camp) {
        await updateDoc(doc(db, 'campaigns', camp.id), {
          raisedETB: increment(amt),
        });
      }
      await logAuditEvent({
        actorRole: user.role,
        action: 'RECORD_BUUSII_DONATION',
        entity: 'donations',
        entityId: ref.id,
        summary: `Recorded Buusii Sponsorship receipt ${receiptNo} (${amt} ETB, ${ethMonth} ${ethYear}) for ${sp.fullName}`,
      });
      setBuusiiTxRef('');
      setStatusBanner(`Recorded ${amt} ETB Buusii contribution (${receiptNo}) for ${sp.fullName}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'donations');
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-view Bar + Ethiopian Month Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubView('buusii_ledger')}
            className={`rounded-lg px-4 py-2 text-xs font-bold transition ${
              subView === 'buusii_ledger'
                ? 'bg-[#0B192C] text-amber-300 shadow-xs'
                : 'border border-slate-200 bg-white text-slate-700 hover:border-[#0B192C]'
            }`}
          >
            {t(lang, 'buusiiLedgerTitle')}
          </button>
          <button
            type="button"
            onClick={() => setSubView('sponsors_pool')}
            className={`rounded-lg px-4 py-2 text-xs font-bold transition ${
              subView === 'sponsors_pool'
                ? 'bg-[#0B192C] text-amber-300 shadow-xs'
                : 'border border-slate-200 bg-white text-slate-700 hover:border-[#0B192C]'
            }`}
          >
            Beneficiary &amp; Sponsor Pool ({sponsors.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t(lang, 'search')}
              className="w-44 rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 py-1.5 text-xs outline-none focus:border-[#0B192C]"
            />
          </div>
          <select
            value={ethMonth}
            onChange={(e) => setEthMonth(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0B192C]"
          >
            {ETHIOPIAN_MONTHS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <select
            value={ethYear}
            onChange={(e) => setEthYear(Number(e.target.value))}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono-tabular text-xs font-semibold text-[#0B192C]"
          >
            {[ethNow.year - 1, ethNow.year, ethNow.year + 1].map((yr) => (
              <option key={yr} value={yr}>
                {yr} E.C.
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() =>
              void exportBuusiiStatementPdf({
                lang,
                sponsors,
                donations,
                pledges,
                ethiopianMonth: ethMonth,
                ethiopianYear: ethYear,
                preparedBy: user.displayName,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B192C] px-3.5 py-2 text-xs font-bold text-amber-300 hover:bg-[#122642]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{t(lang, 'buusiiPdfBtn')}</span>
          </button>
        </div>
      </div>

      {/* 1A Metrics Strip */}
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <p className="text-[11px] font-semibold text-slate-500">Active Sponsors (Buusii)</p>
          <p className="mt-1 font-mono-tabular text-lg font-bold text-[#0B192C]">
            {buusiiMetrics.buusiiMembersCount} ({paidBuusiiCount} Paid)
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <p className="text-[11px] font-semibold text-slate-500">Expected ({ethMonth})</p>
          <p className="mt-1 font-mono-tabular text-lg font-bold text-[#0B192C]">
            {formatETB(buusiiMetrics.buusiiExpectedETB, lang)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <p className="text-[11px] font-semibold text-slate-500">Collected ({ethMonth})</p>
          <p className="mt-1 font-mono-tabular text-lg font-bold text-emerald-700">
            {formatETB(buusiiMetrics.buusiiCollectedETB, lang)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <p className="text-[11px] font-semibold text-slate-500">Pending Public Requests</p>
          <p className="mt-1 font-mono-tabular text-lg font-bold text-amber-700">
            {pendingPublicPledges.length}
          </p>
        </div>
      </div>

      {statusBanner && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
          <span>{statusBanner}</span>
          <button type="button" onClick={() => setStatusBanner(null)} className="text-[11px] underline">
            Dismiss
          </button>
        </div>
      )}

      {subView === 'buusii_ledger' && (
        <div className="space-y-6">
          {/* Quick 1A Buusii Receipt Recording */}
          {canRecordFinancials && (
            <form
              onSubmit={handleRecordBuusiiReceipt}
              className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 shadow-xs"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-[#0B192C]">
                  Record Buusii Sponsorship Contribution ({ethMonth} {ethYear} E.C.)
                </h3>
                <span className="text-[11px] font-semibold text-amber-700">Track 1A • Community Sponsorship</span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <select
                  required
                  value={buusiiSponsorId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setBuusiiSponsorId(id);
                    const found = sponsors.find((s) => s.id === id);
                    if (found) setBuusiiAmount(String(found.commitmentETB));
                  }}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs lg:col-span-2"
                >
                  <option value="">Select Registered Sponsor...</option>
                  {sponsors
                    .filter((s) => s.status === 'active')
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.memberCode || s.id.slice(0, 6)} — {s.fullName} ({s.commitmentETB} ETB)
                      </option>
                    ))}
                </select>
                <input
                  type="number"
                  required
                  min={1}
                  value={buusiiAmount}
                  onChange={(e) => setBuusiiAmount(e.target.value)}
                  className="rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular text-xs"
                />
                <select
                  value={buusiiMethod}
                  onChange={(e) => setBuusiiMethod(e.target.value as PaymentMethod)}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs"
                >
                  <option value="bank">{t(lang, 'method_bank')}</option>
                  <option value="cash">{t(lang, 'method_cash')}</option>
                  <option value="mobile">{t(lang, 'method_mobile')}</option>
                </select>
                <select
                  value={buusiiBankChannel}
                  onChange={(e) => setBuusiiBankChannel(e.target.value)}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs"
                >
                  {AL_FURQAAN_BANK_ACCOUNTS.map((b) => (
                    <option key={b.id} value={b.bankShortName}>
                      {b.bankShortName} ({b.accountNumber})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <input
                  placeholder="Bank / Telebirr Reference (optional)"
                  value={buusiiTxRef}
                  onChange={(e) => setBuusiiTxRef(e.target.value)}
                  className="min-w-[240px] flex-1 rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular text-xs"
                />
                <button
                  type="submit"
                  disabled={!buusiiSponsorId}
                  className="rounded-lg bg-emerald-700 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  Record Buusii Receipt
                </button>
              </div>
            </form>
          )}

          {/* Public Pledge Intake Approvals */}
          {pendingPublicPledges.length > 0 && canManageSponsors && (
            <div className="rounded-xl border border-amber-300 bg-amber-50/60 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-display text-sm font-bold text-[#0B192C]">
                  Public Buusii / Sponsorship Submissions Queue ({pendingPublicPledges.length})
                </h4>
                <span className="text-[11px] font-semibold text-amber-800">
                  Approve to activate BM member ID
                </span>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {pendingPublicPledges.map((pl) => (
                  <div
                    key={pl.id}
                    className="rounded-xl border border-amber-200 bg-white p-3.5 text-xs space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-[#0B192C]">{pl.donorName}</p>
                        <p className="text-slate-500">
                          {pl.city || 'Chiro'} · <span className="font-mono-tabular">{pl.donorPhone}</span>
                        </p>
                      </div>
                      <span className="font-mono-tabular font-bold text-emerald-700">
                        {formatETB(pl.amountETB, lang)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600">
                      {pl.memberTier || pl.tier} · {pl.billingCycle || 'Monthly'}
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleApprovePublicPledge(pl)}
                      className="w-full rounded-lg bg-[#0B192C] px-3 py-1.5 text-[11px] font-bold text-amber-300 hover:bg-[#122642]"
                    >
                      Approve → Active Sponsor
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 1A Buusii Ledger Table */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-[#0B192C] text-white">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Member ID</th>
                    <th className="px-4 py-3 font-semibold">Sponsor / Supporter</th>
                    <th className="px-4 py-3 font-semibold">Bank &amp; Cycle</th>
                    <th className="px-4 py-3 text-right font-semibold">Commitment</th>
                    <th className="px-4 py-3 text-right font-semibold">Paid ({ethMonth})</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredBuusiiRows.map((row) => (
                    <tr key={row.sponsorId} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono-tabular font-bold text-[#0B192C]">
                        {row.memberCode}
                      </td>
                      <td className="px-4 py-3 font-semibold text-[#0F172A]">
                        {row.fullName}
                        <p className="font-mono-tabular text-[11px] font-normal text-slate-500">
                          {row.phone || '—'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {row.preferredBank} · <span className="capitalize">{row.billingCycle}</span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono-tabular font-semibold">
                        {row.expectedETB.toLocaleString()} ETB
                      </td>
                      <td className="px-4 py-3 text-right font-mono-tabular font-bold text-emerald-700">
                        {row.verifiedPaidETB.toLocaleString()} ETB
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                            row.status === 'Paid'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : row.status === 'Partial'
                                ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                : 'bg-red-50 text-red-700 border border-red-200'
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {canRecordFinancials && (
                          <button
                            type="button"
                            onClick={() => {
                              setBuusiiSponsorId(row.sponsorId);
                              setBuusiiAmount(String(row.expectedETB));
                            }}
                            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-[#0B192C] hover:bg-amber-50 whitespace-nowrap"
                          >
                            Select to Pay
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {filteredBuusiiRows.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                        {t(lang, 'noRecords')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {canManageSponsors && (
        <form
          onSubmit={handleAddSponsor}
          className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs"
        >
          <div className="flex items-center gap-2">
            <HandHeart className="h-4 w-4 text-amber-500" />
            <h3 className="font-display text-sm font-bold text-[#0B192C]">
              {t(lang, 'addSponsor')}
            </h3>
          </div>
          {errorMsg && (
            <div className="rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-800">
              {errorMsg}
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <input
              required
              placeholder="Sponsor Name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
            <input
              placeholder="Phone"
              dir="ltr"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs tabular-nums"
            />
            <input
              placeholder="City / Location"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
            <input
              type="number"
              required
              min={100}
              value={commitmentETB}
              onChange={(e) => setCommitmentETB(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs tabular-nums"
            />
            <select
              value={frequency}
              onChange={(e) => setFrequency(e.target.value as 'monthly' | 'quarterly' | 'annual')}
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs"
            >
              <option value="monthly">Monthly</option>
              <option value="quarterly">Quarterly</option>
              <option value="annual">Annual</option>
            </select>
            <select
              value={preferredBank}
              onChange={(e) => setPreferredBank(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs"
            >
              {AL_FURQAAN_BANK_ACCOUNTS.map((b) => (
                <option key={b.id} value={b.bankShortName}>
                  {b.bankShortName} ({b.accountNumber})
                </option>
              ))}
            </select>
            <select
              value={beneficiaryId}
              onChange={(e) => setBeneficiaryId(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs sm:col-span-2"
            >
              <option value="">Unallocated (General Sponsorship Pool)</option>
              {students
                .filter((s) => s.status === 'active')
                .map((s) => {
                  const alreadySponsored = activeBeneficiaryIds.has(s.id);
                  return (
                    <option key={s.id} value={s.id} disabled={alreadySponsored}>
                      {s.code} — {s.fullName} {alreadySponsored ? '[Already Sponsored]' : ''}
                    </option>
                  );
                })}
            </select>
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={anonymousReporting}
                onChange={(e) => setAnonymousReporting(e.target.checked)}
                className="accent-[#0B192C]"
              />
              <span>Anonymous public reporting</span>
            </label>
          </div>
          <button
            type="submit"
            className="rounded-lg bg-[#0B192C] px-5 py-2 text-xs font-bold text-amber-300 hover:bg-[#122642]"
          >
            {t(lang, 'save')}
          </button>
        </form>
      )}

      {subView === 'sponsors_pool' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs">
            <span className="font-bold text-[#0B192C]">
              {freqFilter === 'sponsored'
                ? 'Sponsored Students & Active Allocations'
                : freqFilter === 'monthly'
                  ? 'Monthly Pledges'
                  : freqFilter === 'annual'
                    ? 'Annual Pledges'
                    : `All Sponsors (${sponsors.length})`}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {(['all', 'sponsored', 'monthly', 'annual'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFreqFilter(f)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-bold capitalize ${
                    freqFilter === f
                      ? 'bg-[#0B192C] text-amber-300'
                      : 'border border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50">
              <tr>
                <th className="px-4 py-3 font-semibold">Sponsor</th>
                <th className="px-4 py-3 font-semibold">Beneficiary Student</th>
                <th className="px-4 py-3 text-right font-semibold">Commitment</th>
                <th className="px-4 py-3 font-semibold">Frequency</th>
                <th className="px-4 py-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sponsors
                .filter((sp) => {
                  if (freqFilter === 'monthly') return sp.frequency === 'monthly';
                  if (freqFilter === 'annual') return sp.frequency === 'annual';
                  if (freqFilter === 'sponsored') return Boolean(sp.beneficiaryStudentId);
                  return true;
                })
                .map((sp) => (
                  <tr key={sp.id}>
                    <td className="px-4 py-3 font-semibold">
                      {sp.memberCode ? `${sp.memberCode} — ` : ''}
                      {sp.anonymousReporting ? 'Anonymous Sponsor' : sp.fullName}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {sp.beneficiaryStudentName || 'Unallocated Pool'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular font-bold text-emerald-700">
                      {formatETB(sp.commitmentETB, lang)}
                    </td>
                    <td className="px-4 py-3 capitalize">{sp.frequency}</td>
                    <td className="px-4 py-3 uppercase">{sp.status}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
 * 3. DONATIONS & FUNDRAISING MODULE (Separate Pledge vs Received Cash)
 * ========================================================================== */
export const DonationsModule: React.FC<{
  lang: MarkazLanguage;
  user: UserProfile;
  campaigns: Campaign[];
  pledges: Pledge[];
  donations: Donation[];
  navFocus?: NavFocusState | null;
}> = ({ lang, user, campaigns, pledges, donations, navFocus }) => {
  const [donorName, setDonorName] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [campaignId, setCampaignId] = useState(campaigns[0]?.id || 'camp-ramadan-sponsorship');
  const [amountETB, setAmountETB] = useState('5000');
  const [method, setMethod] = useState<PaymentMethod>('bank');

  const canManage = ['super_admin', 'director', 'accountant', 'sponsorship_officer'].includes(user.role);

  const handleRecordDonation = async (e: React.FormEvent) => {
    e.preventDefault();
    const camp = campaigns.find((c) => c.id === campaignId);
    const amt = Math.max(1, Number(amountETB) || 0);
    try {
      const receiptNo = `DON-${todayISOEthiopia().replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;
      const ref = await addDoc(collection(db, 'donations'), {
        donorName: isAnonymous ? 'Anonymous Donor' : donorName.trim(),
        isAnonymous,
        campaignId: camp?.id || campaignId,
        campaignTitle: camp?.title || 'General Endowment',
        amountETB: amt,
        method,
        receiptNo,
        receivedAt: todayISOEthiopia(),
        recordedBy: user.uid,
      });
      if (camp) {
        await updateDoc(doc(db, 'campaigns', camp.id), {
          raisedETB: increment(amt),
        });
      }
      await logAuditEvent({
        actorRole: user.role,
        action: 'RECORD_DONATION',
        entity: 'donations',
        entityId: ref.id,
        summary: `Recorded received donation ${receiptNo} (${amt} ETB)`,
      });
      setDonorName('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'donations');
    }
  };

  return (
    <div className="print-container space-y-6">
      <PrintSchoolHeader
        lang={lang}
        documentTitle={t(lang, 'nav_donations')}
        subtitle={`Campaigns: ${campaigns.length} · Donations: ${donations.length} · Pledges: ${pledges.length}`}
      />
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C49A45]/50 bg-[#FBF8EE] p-4 text-xs text-[#7A5915]">
        <span>{t(lang, 'pledgeNotice')}</span>
        <button
          type="button"
          onClick={() => window.print()}
          className="no-print inline-flex items-center gap-1.5 rounded-lg border border-[#145A32]/40 bg-white px-3 py-1.5 text-xs font-bold text-[#145A32] hover:bg-[#EAF3ED]"
        >
          <Printer className="h-3.5 w-3.5" />
          <span>{t(lang, 'printReport')}</span>
        </button>
      </div>

      {/* Campaigns Progress */}
      <div
        id="sponsorship-campaigns"
        className={`grid gap-4 sm:grid-cols-2 rounded-xl ${
          navFocus?.subMode === 'campaigns' ? 'ring-2 ring-[#C49A45] p-1' : ''
        }`}
      >
        {campaigns.map((c) => {
          const pct = c.targetETB > 0 ? Math.min(100, Math.round((c.raisedETB / c.targetETB) * 100)) : 0;
          return (
            <div key={c.id} className="rounded-xl border border-[#D6E3DA] bg-white p-5">
              <h4 className="font-display text-sm font-bold text-[#0B3D2E]">{c.title}</h4>
              <p className="mt-1 text-xs text-[#4A6355]">{c.description}</p>
              <div className="mt-3 flex justify-between text-xs font-mono-tabular">
                <span className="font-bold text-[#145A32]">
                  Raised: {formatETB(c.raisedETB, lang)}
                </span>
                <span className="text-[#4A6355]">Target: {formatETB(c.targetETB, lang)}</span>
              </div>
              <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#EAF3ED]">
                <div className="h-full bg-[#145A32]" style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        })}
      </div>

      {canManage && (
        <form
          onSubmit={handleRecordDonation}
          className="rounded-xl border border-[#D6E3DA] bg-white p-5 space-y-4"
        >
          <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
            {t(lang, 'recordDonation')}
          </h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <input
              required={!isAnonymous}
              disabled={isAnonymous}
              placeholder="Donor Full Name"
              value={donorName}
              onChange={(e) => setDonorName(e.target.value)}
              className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
            />
            <select
              value={campaignId}
              onChange={(e) => setCampaignId(e.target.value)}
              className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
            >
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              required
              value={amountETB}
              onChange={(e) => setAmountETB(e.target.value)}
              className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs tabular-nums"
            />
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value as PaymentMethod)}
              className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
            >
              <option value="cash">{t(lang, 'method_cash')}</option>
              <option value="bank">{t(lang, 'method_bank')}</option>
              <option value="mobile">{t(lang, 'method_mobile')}</option>
            </select>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={isAnonymous}
                onChange={(e) => setIsAnonymous(e.target.checked)}
                className="accent-[#145A32]"
              />
              <span>Anonymous Donor</span>
            </label>
            <button
              type="submit"
              className="rounded-lg bg-[#145A32] px-5 py-2 text-xs font-bold text-white"
            >
              {t(lang, 'recordDonation')}
            </button>
          </div>
        </form>
      )}

      {/* Separate Pledges vs Received Tables */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-[#D6E3DA] bg-white p-4">
          <h4 className="mb-3 font-display text-sm font-bold text-[#0B3D2E]">
            Unfulfilled Pledges ({pledges.length})
          </h4>
          <div className="divide-y divide-[#EAF3ED] text-xs">
            {pledges.map((pl) => (
              <div key={pl.id} className="flex items-center justify-between py-2.5">
                <div>
                  <p className="font-semibold">{pl.donorName}</p>
                  <p className="text-[#4A6355]">{pl.tier}</p>
                </div>
                <div className="text-right font-mono-tabular">
                  <p className="font-bold text-[#7A5915]">{formatETB(pl.amountETB, lang)}</p>
                  <p className="text-[10px] uppercase">{pl.status}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-[#D6E3DA] bg-white p-4">
          <h4 className="mb-3 font-display text-sm font-bold text-[#0B3D2E]">
            Actual Received Donations ({donations.length})
          </h4>
          <div className="divide-y divide-[#EAF3ED] text-xs">
            {donations.map((dn) => (
              <div key={dn.id} className="flex items-center justify-between py-2.5">
                <div>
                  <p className="font-semibold">{dn.donorName}</p>
                  <p className="font-mono-tabular text-[11px] text-[#4A6355]">
                    {dn.receiptNo} • {dn.receivedAt}
                  </p>
                </div>
                <p className="font-mono-tabular font-bold text-[#145A32]">
                  {formatETB(dn.amountETB, lang)}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 4. ADMISSIONS QUEUE MODULE (Review & Convert to Student)
 * ========================================================================== */
export const AdmissionsModule: React.FC<{
  lang: MarkazLanguage;
  user: UserProfile;
  admissions: AdmissionApplication[];
  halaqahs: Halaqah[];
}> = ({ lang, user, admissions, halaqahs }) => {
  const canReview = ['super_admin', 'director', 'registrar'].includes(user.role);

  const updateStatus = async (
    adm: AdmissionApplication,
    status: AdmissionApplication['status']
  ) => {
    try {
      await updateDoc(doc(db, 'admissions', adm.id), {
        status,
        reviewedBy: user.uid,
        updatedAt: new Date().toISOString(),
      });
      await logAuditEvent({
        actorRole: user.role,
        action: 'REVIEW_ADMISSION',
        entity: 'admissions',
        entityId: adm.id,
        summary: `Updated admission ${adm.referenceNo} to ${status}`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `admissions/${adm.id}`);
    }
  };

  const convertToStudent = async (adm: AdmissionApplication) => {
    try {
      const code = await getNextSequentialCode('students', 'AFQ');
      const now = new Date().toISOString();
      const firstHalaqah = halaqahs[0];
      const studentRef = await addDoc(collection(db, 'students'), {
        code,
        fullName: adm.fullName,
        dob: adm.dob || '',
        age: adm.age,
        gender: adm.gender,
        guardianIds: [],
        guardianName: adm.guardianName,
        guardianPhone: adm.guardianPhone,
        address: adm.address || '',
        track: adm.track,
        currentSurah: adm.sagantaaBarnootaa?.join(', ').slice(0, 80) || 'HIFZII QURAANAA',
        ...(adm.sagantaaBarnootaa?.length
          ? {
              sagantaaBarnootaa: adm.sagantaaBarnootaa,
              program: adm.sagantaaBarnootaa.join(', '),
            }
          : {}),
        ...(adm.branchCodes?.length
          ? {
              branchCodes: adm.branchCodes,
              branchNames: adm.branchNames || adm.branchCodes,
              branchCode: adm.koodiiDamee || adm.branchCodes.join('-'),
            }
          : {}),
        ...(adm.photoUrl ? { photoUrl: adm.photoUrl } : {}),
        juzLevel: adm.priorHifzJuz || 0,
        halaqahId: firstHalaqah?.id || '',
        halaqahGroup: firstHalaqah?.name || '',
        status: 'active',
        sponsorshipEligible: false,
        enrollmentDate: todayISOEthiopia(),
        admissionSource: adm.referenceNo,
        institutionId: user.institutionId,
        createdBy: user.uid,
        createdAt: now,
        updatedAt: now,
      });
      await updateDoc(doc(db, 'admissions', adm.id), {
        status: 'enrolled',
        linkedStudentId: studentRef.id,
        reviewedBy: user.uid,
        updatedAt: now,
      });
      await logAuditEvent({
        actorRole: user.role,
        action: 'ENROLL_ADMISSION',
        entity: 'admissions',
        entityId: adm.id,
        summary: `Converted admission ${adm.referenceNo} to student ${code}`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `admissions/${adm.id}`);
    }
  };

  return (
    <div className="overflow-hidden rounded-xl border border-[#D6E3DA] bg-white">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#D6E3DA] bg-[#F3F7F4]">
            <tr>
              <th className="px-4 py-3 font-semibold">Reference</th>
              <th className="px-4 py-3 font-semibold">{t(lang, 'fullName')}</th>
              <th className="px-4 py-3 font-semibold">{t(lang, 'guardianName')}</th>
              <th className="px-4 py-3 font-semibold">{t(lang, 'track')}</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EAF3ED]">
            {admissions.map((adm) => (
              <tr key={adm.id}>
                <td className="px-4 py-3 font-mono-tabular font-bold text-[#145A32]">
                  {adm.referenceNo}
                </td>
                <td className="px-4 py-3 font-semibold">
                  {adm.fullName} ({adm.age}y)
                </td>
                <td className="px-4 py-3">
                  {adm.guardianName} •{' '}
                  <span className="font-mono-tabular" dir="ltr">
                    {adm.guardianPhone}
                  </span>
                </td>
                <td className="px-4 py-3">{t(lang, `track_${adm.track}`)}</td>
                <td className="px-4 py-3 uppercase font-semibold">{adm.status}</td>
                <td className="px-4 py-3 text-right space-x-1.5">
                  {canReview && adm.status !== 'enrolled' && (
                    <>
                      <button
                        type="button"
                        onClick={() => updateStatus(adm, 'accepted')}
                        className="rounded border border-[#145A32]/40 bg-[#EAF3ED] px-2 py-1 text-[11px] font-semibold text-[#145A32]"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => updateStatus(adm, 'waitlisted')}
                        className="rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800"
                      >
                        Waitlist
                      </button>
                      <button
                        type="button"
                        onClick={() => convertToStudent(adm)}
                        className="rounded bg-[#C49A45] px-2.5 py-1 text-[11px] font-bold text-[#0B3D2E]"
                      >
                        {t(lang, 'convertToStudent')}
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/* ============================================================================
 * 5. SAAS INTEGRATIONS HUB (WhatsApp API, REST Webhooks, Bulk CSV/JSON Import)
 * ========================================================================== */
export const IntegrationsHubModule: React.FC<{
  lang: MarkazLanguage;
  user: UserProfile;
  activeTenant?: TenantConfig;
  students: Student[];
  halaqahs?: Halaqah[];
  webhookConfigs?: WebhookEndpointConfig[];
}> = ({
  lang,
  user,
  activeTenant = DEFAULT_SAAS_TENANTS[0],
  students,
  halaqahs = [],
  webhookConfigs = [],
}) => {
  const [waStudentId, setWaStudentId] = useState(students[0]?.id || '');
  const [waPhoneOverride, setWaPhoneOverride] = useState('');
  const [waTemplate, setWaTemplate] = useState<
    'hifz_milestone_alert' | 'absence_notice' | 'fee_receipt'
  >('hifz_milestone_alert');
  const [waChannel, setWaChannel] = useState<'whatsapp' | 'sms' | 'email'>('whatsapp');
  const [waDetail, setWaDetail] = useState('Completed Sabaq Juz revision with Mumtaz rating.');
  const [waSending, setWaSending] = useState(false);
  const [waResult, setWaResult] = useState<{ text: string; waMeUrl?: string } | null>(null);

  const [whLabel, setWhLabel] = useState('');
  const [whUrl, setWhUrl] = useState('');
  const [whEvent, setWhEvent] = useState<WebhookEventType>('student.enrolled');
  const [whTestingId, setWhTestingId] = useState<string | null>(null);
  const [whStatus, setWhStatus] = useState<string | null>(null);

  const [importOpen, setImportOpen] = useState(false);

  const canManageWebhooks = ['super_admin', 'director', 'accountant', 'registrar'].includes(user.role);
  const tenantWebhooks = useMemo(
    () => webhookConfigs.filter((w) => !w.tenantId || w.tenantId === activeTenant.tenantId),
    [webhookConfigs, activeTenant.tenantId]
  );

  const handleDispatchMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const st = students.find((s) => s.id === waStudentId);
    const phone = waPhoneOverride.trim() || st?.guardianPhone || '';
    const studentName = st?.fullName || 'Student';
    setWaSending(true);
    setWaResult(null);
    try {
      let waMeUrl: string | undefined;
      let providerLabel = waChannel.toUpperCase();
      if (waChannel === 'whatsapp') {
        const idToken = await firebaseAuth.currentUser?.getIdToken();
        const res = await fetch('/api/v1/messaging/whatsapp-dispatch', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
          },
          body: JSON.stringify({
            guardianPhone: phone,
            templateName: waTemplate,
            studentName,
            detailText: waDetail.trim(),
          }),
        });
        const json = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          provider?: string;
          deliveryStatus?: string;
          waMeUrl?: string;
          error?: string;
        };
        if (!res.ok) {
          setWaResult({ text: json.error || 'WhatsApp dispatch rejected.' });
          return;
        }
        waMeUrl = json.waMeUrl;
        providerLabel = `${json.provider || 'whatsapp'} (${json.deliveryStatus || 'queued'})`;
      }

      await addDoc(collection(db, 'notifications'), {
        title: `[${waTemplate}] ${studentName}`,
        message: waDetail.trim(),
        channel: waChannel,
        recipientRole: 'guardian',
        studentId: st?.id || '',
        status: 'sent',
        createdBy: user.uid,
        createdAt: new Date().toISOString(),
      });

      setWaResult({
        text: `Dispatched via ${providerLabel} for ${studentName}.`,
        waMeUrl,
      });
    } catch (err) {
      setWaResult({ text: err instanceof Error ? err.message : 'Messaging dispatch failed.' });
    } finally {
      setWaSending(false);
    }
  };

  const handleSaveWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    setWhStatus(null);
    const trimmedUrl = whUrl.trim();
    if (!trimmedUrl.startsWith('https://')) {
      setWhStatus('Webhook URL must start with https://');
      return;
    }
    try {
      const ref = await addDoc(collection(db, 'webhookConfigs'), {
        tenantId: activeTenant.tenantId,
        label: whLabel.trim() || `${whEvent} endpoint`,
        url: trimmedUrl,
        event: whEvent,
        events: [whEvent],
        active: true,
        createdBy: user.uid,
        createdAt: new Date().toISOString(),
      });
      await logAuditEvent({
        actorRole: user.role,
        action: 'CREATE_WEBHOOK_CONFIG',
        entity: 'webhookConfigs',
        entityId: ref.id,
        summary: `Registered ${whEvent} webhook for ${activeTenant.slug}`,
      });
      setWhLabel('');
      setWhUrl('');
      setWhStatus(`Registered HTTPS webhook for ${whEvent}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'webhookConfigs');
    }
  };

  const handleTestWebhook = async (hook: WebhookEndpointConfig) => {
    const eventName: WebhookEventType =
      (hook.events && hook.events[0]) ||
      ((hook as WebhookEndpointConfig & { event?: WebhookEventType }).event ?? 'student.enrolled');
    setWhTestingId(hook.id);
    setWhStatus(null);
    try {
      const idToken = await firebaseAuth.currentUser?.getIdToken();
      const res = await fetch('/api/v1/webhooks/dispatch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          tenantId: activeTenant.tenantId,
          event: eventName,
          url: hook.url,
          dryRun: true,
          payload: {
            sample: true,
            tenantSlug: activeTenant.slug,
            idPrefix: activeTenant.idPrefix,
          },
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        signature?: string;
        status?: number;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setWhStatus(json.error || `Webhook dispatch failed (${res.status}).`);
        return;
      }
      await updateDoc(doc(db, 'webhookConfigs', hook.id), {
        lastTriggeredAt: new Date().toISOString(),
        lastStatusCode: json.status || 200,
      });
      setWhStatus(
        `Signed HMAC-SHA256 test verified for ${eventName} (${json.signature?.slice(0, 20)}...).`
      );
    } catch (err) {
      setWhStatus(err instanceof Error ? err.message : 'Webhook test failed.');
    } finally {
      setWhTestingId(null);
    }
  };

  return (
    <div id="integrations-hub" className="space-y-6">
      {/* 1. Omnichannel Messaging (WhatsApp Business API / SMS / Email) */}
      <div
        id="integrations-messaging"
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <MessageCircle className="h-4 w-4 text-emerald-700" />
            <h3 className="font-display text-sm font-bold text-[#0B192C]">
              WhatsApp Business, SMS &amp; Email Guardian Dispatcher
            </h3>
          </div>
          <span className="font-mono-tabular text-[11px] font-semibold text-slate-500">
            Tenant: {activeTenant.name} ({activeTenant.slug}.ilmcore.cloud)
          </span>
        </div>

        <form onSubmit={handleDispatchMessage} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <select
            value={waStudentId}
            onChange={(e) => setWaStudentId(e.target.value)}
            className="rounded-lg border border-slate-200 px-3 py-2 text-xs"
          >
            <option value="">Manual Phone / Custom Recipient</option>
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} — {s.fullName} ({s.guardianPhone})
              </option>
            ))}
          </select>
          <input
            placeholder="Guardian Phone (+2519...)"
            value={waPhoneOverride}
            onChange={(e) => setWaPhoneOverride(e.target.value)}
            className="rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular text-xs"
          />
          <select
            value={waTemplate}
            onChange={(e) =>
              setWaTemplate(
                e.target.value as 'hifz_milestone_alert' | 'absence_notice' | 'fee_receipt'
              )
            }
            className="rounded-lg border border-slate-200 px-3 py-2 text-xs"
          >
            <option value="hifz_milestone_alert">hifz_milestone_alert</option>
            <option value="absence_notice">absence_notice</option>
            <option value="fee_receipt">fee_receipt</option>
          </select>
          <select
            value={waChannel}
            onChange={(e) => setWaChannel(e.target.value as 'whatsapp' | 'sms' | 'email')}
            className="rounded-lg border border-slate-200 px-3 py-2 text-xs"
          >
            <option value="whatsapp">WhatsApp Business API</option>
            <option value="sms">SMS Gateway</option>
            <option value="email">Guardian Email</option>
          </select>
          <input
            required
            value={waDetail}
            onChange={(e) => setWaDetail(e.target.value)}
            placeholder="Template message body..."
            className="sm:col-span-2 lg:col-span-3 rounded-lg border border-slate-200 px-3 py-2 text-xs"
          />
          <button
            type="submit"
            disabled={waSending}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0B192C] px-4 py-2 text-xs font-bold text-amber-300 hover:bg-[#122642] disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{waSending ? 'Dispatching...' : 'Dispatch Alert'}</span>
          </button>
        </form>

        {waResult && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
            <span>{waResult.text}</span>
            {waResult.waMeUrl && (
              <a
                href={waResult.waMeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-bold underline"
              >
                <Link2 className="h-3.5 w-3.5" />
                Open WhatsApp Preview
              </a>
            )}
          </div>
        )}
      </div>

      {/* 2. REST Event Webhooks */}
      <div
        id="integrations-webhooks"
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Webhook className="h-4 w-4 text-[#0B192C]" />
            <h3 className="font-display text-sm font-bold text-[#0B192C]">
              REST Event Webhooks (HMAC-SHA256 · SSRF-Guarded)
            </h3>
          </div>
          <span className="font-mono-tabular text-[11px] text-slate-500">
            Events: student.enrolled · payment.completed · exam.released
          </span>
        </div>

        {canManageWebhooks && (
          <form onSubmit={handleSaveWebhook} className="grid gap-3 sm:grid-cols-4">
            <input
              required
              placeholder="Endpoint Label (e.g. ERP Sync)"
              value={whLabel}
              onChange={(e) => setWhLabel(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
            <input
              required
              type="url"
              placeholder="https://hooks.example.org/ilmcore"
              value={whUrl}
              onChange={(e) => setWhUrl(e.target.value)}
              className="sm:col-span-2 rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular text-xs"
            />
            <div className="flex gap-2">
              <select
                value={whEvent}
                onChange={(e) => setWhEvent(e.target.value as WebhookEventType)}
                className="flex-1 rounded-lg border border-slate-200 px-2.5 py-2 text-xs"
              >
                <option value="student.enrolled">student.enrolled</option>
                <option value="payment.completed">payment.completed</option>
                <option value="exam.released">exam.released</option>
              </select>
              <button
                type="submit"
                className="rounded-lg bg-[#0B192C] px-4 py-2 text-xs font-bold text-amber-300 hover:bg-[#122642]"
              >
                Add
              </button>
            </div>
          </form>
        )}

        {whStatus && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-[#0B192C]">
            {whStatus}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50">
              <tr>
                <th className="px-3 py-2.5 font-semibold">Label</th>
                <th className="px-3 py-2.5 font-semibold">HTTPS Endpoint</th>
                <th className="px-3 py-2.5 font-semibold">Event</th>
                <th className="px-3 py-2.5 font-semibold">Status</th>
                <th className="px-3 py-2.5 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tenantWebhooks.map((hook) => {
                const evt =
                  (hook.events && hook.events[0]) ||
                  ((hook as WebhookEndpointConfig & { event?: WebhookEventType }).event ??
                    'student.enrolled');
                return (
                  <tr key={hook.id}>
                    <td className="px-3 py-2.5 font-bold text-[#0B192C]">{hook.label || evt}</td>
                    <td className="px-3 py-2.5 font-mono-tabular text-slate-600">{hook.url}</td>
                    <td className="px-3 py-2.5 font-mono-tabular font-semibold">{evt}</td>
                    <td className="px-3 py-2.5 font-mono-tabular">
                      {hook.active ? 'ACTIVE' : 'PAUSED'}
                      {hook.lastStatusCode ? ` (${hook.lastStatusCode})` : ''}
                    </td>
                    <td className="px-3 py-2.5 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        disabled={whTestingId === hook.id}
                        onClick={() => void handleTestWebhook(hook)}
                        className="rounded border border-[#0B192C] px-2.5 py-1 text-[11px] font-bold text-[#0B192C]"
                      >
                        {whTestingId === hook.id ? 'Testing...' : 'Test Fire'}
                      </button>
                      {canManageWebhooks && (
                        <button
                          type="button"
                          onClick={() =>
                            void updateDoc(doc(db, 'webhookConfigs', hook.id), {
                              active: !hook.active,
                            })
                          }
                          className="rounded border border-slate-300 px-2.5 py-1 text-[11px] font-semibold"
                        >
                          {hook.active ? 'Pause' : 'Enable'}
                        </button>
                      )}
                      {['super_admin', 'director'].includes(user.role) && (
                        <button
                          type="button"
                          onClick={() => void deleteDoc(doc(db, 'webhookConfigs', hook.id))}
                          className="inline-flex items-center rounded border border-red-200 px-2 py-1 text-[11px] text-red-700"
                          aria-label={`Delete ${hook.label}`}
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {tenantWebhooks.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-3 py-5 text-center text-slate-500">
                    No REST webhook endpoints registered for {activeTenant.name} yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. Bulk CSV / Excel / JSON Import Wizard */}
      <div
        id="integrations-import"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
      >
        <div>
          <h3 className="font-display text-sm font-bold text-[#0B192C]">
            Bulk CSV, Excel &amp; JSON Onboarding Wizard
          </h3>
          <p className="mt-1 text-xs text-slate-600">
            Import students, staff, attendance logs, or exam question banks with pre-flight validation.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setImportOpen(true)}
          className="inline-flex items-center gap-2 rounded-lg bg-[#0B192C] px-4 py-2 text-xs font-bold text-amber-300 hover:bg-[#122642]"
        >
          <Upload className="h-3.5 w-3.5" />
          <span>Open Import Wizard</span>
        </button>
      </div>

      {importOpen && (
        <BulkImportModal
          lang={lang}
          user={user}
          defaultEntity="students"
          students={students}
          halaqahs={halaqahs}
          allowEntitySwitch
          onClose={() => setImportOpen(false)}
        />
      )}
    </div>
  );
};
