import type {
  Donation,
  FeePlan,
  Invoice,
  Payment,
  Pledge,
  Sponsor,
  Student,
} from './types.ts';

export const ETHIOPIAN_MONTHS: readonly string[] = [
  'Fulbaana',
  'Onkololeessa',
  'Sadaasa',
  'Muddee',
  'Amajjii',
  'Guraandhala',
  'Bitootessa',
  'Ebla',
  'Caamsaa',
  'Waxabajjii',
  'Adoolessa',
  'Hagayya',
];

export const ETHIOPIAN_ALL_MONTHS: readonly string[] = [
  ...ETHIOPIAN_MONTHS,
  'Qaammee',
];

export interface EthiopianDateInfo {
  year: number;
  monthIndex: number;
  month: string;
  billingMonth: string;
  day: number;
  isQaammee: boolean;
}

export interface OfficialBankAccount {
  id: string;
  bankShortName: string;
  bankFullName: string;
  accountNumber: string;
  accountName: string;
}

export const AL_FURQAAN_BANK_ACCOUNTS: readonly OfficialBankAccount[] = [
  {
    id: 'cbe',
    bankShortName: 'CBE',
    bankFullName: 'Commercial Bank of Ethiopia',
    accountNumber: '1000642788314',
    accountName: 'Markazul Furqan Ye Hifzcenter',
  },
  {
    id: 'hijra',
    bankShortName: 'Hijraa',
    bankFullName: 'Hijra Bank',
    accountNumber: '1007912350001',
    accountName: 'Hifzii Quran Al Fur',
  },
  {
    id: 'awash',
    bankShortName: 'Awash',
    bankFullName: 'Awash Bank',
    accountNumber: '014251493991800',
    accountName: 'Hifzii Quran Al',
  },
  {
    id: 'cbo',
    bankShortName: 'CBO',
    bankFullName: 'Commercial Bank of Oromia',
    accountNumber: '1000093683677',
    accountName: 'Wirt.Hif.Qur.Al Fur.',
  },
  {
    id: 'siinqee',
    bankShortName: 'Siinqee',
    bankFullName: 'Siinqee Bank',
    accountNumber: '1079490491918',
    accountName: 'Markazul Furqan Hifz Center',
  },
  {
    id: 'rammis',
    bankShortName: 'Rammis',
    bankFullName: 'Rammis Bank',
    accountNumber: '1010000319901',
    accountName: 'Markazul Furqaan Hifz Center',
  },
];

export function isGregorianLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function parseGregorianYMD(inputDate?: string | Date): {
  gYear: number;
  gMonth: number;
  gDay: number;
} | null {
  if (!inputDate) {
    const now = new Date();
    return {
      gYear: now.getFullYear(),
      gMonth: now.getMonth() + 1,
      gDay: now.getDate(),
    };
  }
  if (typeof inputDate === 'string') {
    const trimmed = inputDate.trim();
    const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) {
      return {
        gYear: Number(match[1]),
        gMonth: Number(match[2]),
        gDay: Number(match[3]),
      };
    }
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) return null;
    return {
      gYear: parsed.getFullYear(),
      gMonth: parsed.getMonth() + 1,
      gDay: parsed.getDate(),
    };
  }
  if (Number.isNaN(inputDate.getTime())) return null;
  return {
    gYear: inputDate.getFullYear(),
    gMonth: inputDate.getMonth() + 1,
    gDay: inputDate.getDate(),
  };
}

export function gregorianToEthiopian(inputDate?: string | Date): EthiopianDateInfo {
  const parts = parseGregorianYMD(inputDate);
  if (!parts) {
    return {
      year: 2019,
      monthIndex: 3,
      month: 'Muddee',
      billingMonth: 'Muddee',
      day: 1,
      isQaammee: false,
    };
  }

  const { gYear, gMonth, gDay } = parts;
  const targetUtc = Date.UTC(gYear, gMonth - 1, gDay);
  const newYearDay = isGregorianLeapYear(gYear + 1) ? 12 : 11;
  const ethNewYearUtc = Date.UTC(gYear, 8, newYearDay);

  let ethYear: number;
  let startOfEthYearUtc: number;
  if (targetUtc >= ethNewYearUtc) {
    ethYear = gYear - 7;
    startOfEthYearUtc = ethNewYearUtc;
  } else {
    ethYear = gYear - 8;
    const prevNewYearDay = isGregorianLeapYear(gYear) ? 12 : 11;
    startOfEthYearUtc = Date.UTC(gYear - 1, 8, prevNewYearDay);
  }

  const diffDays = Math.max(
    0,
    Math.floor((targetUtc - startOfEthYearUtc) / (1000 * 60 * 60 * 24))
  );
  const rawMonthIndex = Math.min(12, Math.floor(diffDays / 30));
  const day = (diffDays % 30) + 1;
  const isQaammee = rawMonthIndex === 12;
  const month = ETHIOPIAN_ALL_MONTHS[rawMonthIndex] || 'Muddee';
  const billingMonth = isQaammee ? 'Hagayya' : month;

  return {
    year: ethYear,
    monthIndex: rawMonthIndex,
    month,
    billingMonth,
    day,
    isQaammee,
  };
}

export function normalizeEthiopianBillingMonth(monthName?: string): string | null {
  if (!monthName) return null;
  const trimmed = monthName.trim();
  if (!trimmed) return null;
  if (trimmed.toLowerCase() === 'qaammee') return 'Hagayya';
  const match = ETHIOPIAN_MONTHS.find(
    (m) => m.toLowerCase() === trimmed.toLowerCase()
  );
  return match || null;
}

export function resolveEthiopianMonthYear(
  explicitMonth?: string,
  explicitYear?: number,
  fallbackDate?: string
): { ethiopianMonth: string; ethiopianYear: number } {
  const normalizedExplicit = normalizeEthiopianBillingMonth(explicitMonth);
  const derived = gregorianToEthiopian(fallbackDate);
  return {
    ethiopianMonth: normalizedExplicit || derived.billingMonth,
    ethiopianYear:
      explicitYear && Number.isFinite(explicitYear) && explicitYear > 1900
        ? explicitYear
        : derived.year,
  };
}

export interface BuusiiLedgerRow {
  sponsorId: string;
  memberCode: string;
  fullName: string;
  phone: string;
  memberTier: string;
  billingCycle: string;
  preferredBank: string;
  expectedETB: number;
  verifiedPaidETB: number;
  remainingETB: number;
  status: 'Paid' | 'Partial' | 'Unpaid';
  approvalStatus: 'Pending' | 'Approved';
  beneficiaryStudentName?: string;
}

export function buildBuusiiLedgerRows(params: {
  sponsors: Sponsor[];
  donations: Donation[];
  ethiopianMonth: string;
  ethiopianYear: number;
  searchQuery?: string;
}): BuusiiLedgerRow[] {
  const { sponsors, donations, ethiopianMonth, ethiopianYear, searchQuery = '' } = params;
  const q = searchQuery.trim().toLowerCase();
  const targetMonth = normalizeEthiopianBillingMonth(ethiopianMonth) || ethiopianMonth;

  const periodDonations = donations.filter((dn) => {
    const resolved = resolveEthiopianMonthYear(
      dn.ethiopianMonth,
      dn.ethiopianYear,
      dn.receivedAt
    );
    return resolved.ethiopianMonth === targetMonth && resolved.ethiopianYear === ethiopianYear;
  });

  return sponsors
    .filter((sp) => sp.status !== 'completed')
    .filter((sp) => {
      if (!q) return true;
      return (
        sp.fullName.toLowerCase().includes(q) ||
        (sp.memberCode || '').toLowerCase().includes(q) ||
        (sp.phone || '').toLowerCase().includes(q) ||
        (sp.beneficiaryStudentName || '').toLowerCase().includes(q)
      );
    })
    .map((sp, idx) => {
      const expectedETB =
        sp.frequency === 'annual'
          ? Math.round((Number(sp.commitmentETB) || 0) / 12)
          : sp.frequency === 'quarterly'
            ? Math.round((Number(sp.commitmentETB) || 0) / 3)
            : Math.max(0, Number(sp.commitmentETB) || 0);

      const spNameLower = sp.fullName.trim().toLowerCase();
      const verifiedPaidETB = periodDonations
        .filter(
          (dn) =>
            dn.sponsorId === sp.id ||
            (!dn.sponsorId && dn.donorName.trim().toLowerCase() === spNameLower)
        )
        .reduce((acc, dn) => acc + (Number(dn.amountETB) || 0), 0);

      const remainingETB = Math.max(0, expectedETB - verifiedPaidETB);
      const status: BuusiiLedgerRow['status'] =
        expectedETB > 0 && verifiedPaidETB >= expectedETB
          ? 'Paid'
          : verifiedPaidETB > 0
            ? 'Partial'
            : 'Unpaid';

      return {
        sponsorId: sp.id,
        memberCode: sp.memberCode || `BM-${String(idx + 1).padStart(3, '0')}`,
        fullName: sp.anonymousReporting ? 'Anonymous Sponsor' : sp.fullName,
        phone: sp.phone || '—',
        memberTier: sp.memberTier || 'Monthly Sponsorship',
        billingCycle: sp.billingCycle || sp.frequency || 'monthly',
        preferredBank: sp.preferredBank || 'CBE',
        expectedETB,
        verifiedPaidETB,
        remainingETB,
        status,
        approvalStatus: sp.approvalStatus || 'Approved',
        beneficiaryStudentName: sp.beneficiaryStudentName,
      };
    });
}

export interface StudentFeeLedgerRow {
  studentId: string;
  studentCode: string;
  fullName: string;
  halaqahGroup: string;
  track: string;
  branchDisplay: string;
  expectedFeeETB: number;
  verifiedPaidETB: number;
  remainingETB: number;
  status: 'Paid' | 'Partial' | 'Unpaid' | 'Waived';
}

export function buildStudentFeeLedgerRows(params: {
  students: Student[];
  invoices: Invoice[];
  payments: Payment[];
  feePlans?: FeePlan[];
  ethiopianMonth: string;
  ethiopianYear: number;
  searchQuery?: string;
  halaqahFilter?: string;
}): StudentFeeLedgerRow[] {
  const {
    students,
    invoices,
    payments,
    feePlans = [],
    ethiopianMonth,
    ethiopianYear,
    searchQuery = '',
    halaqahFilter = 'all',
  } = params;

  const q = searchQuery.trim().toLowerCase();
  const targetMonth = normalizeEthiopianBillingMonth(ethiopianMonth) || ethiopianMonth;

  const periodInvoices = invoices.filter((inv) => {
    const resolved = resolveEthiopianMonthYear(
      inv.ethiopianMonth,
      inv.ethiopianYear,
      inv.dueDate || inv.createdAt
    );
    return resolved.ethiopianMonth === targetMonth && resolved.ethiopianYear === ethiopianYear;
  });

  const periodPayments = payments.filter((p) => {
    if (p.reversalStatus === 'reversed') return false;
    const resolved = resolveEthiopianMonthYear(
      p.ethiopianMonth,
      p.ethiopianYear,
      p.transactionDate || p.createdAt
    );
    return resolved.ethiopianMonth === targetMonth && resolved.ethiopianYear === ethiopianYear;
  });

  return students
    .filter((s) => s.status === 'active' || s.status === 'pending')
    .filter((s) => halaqahFilter === 'all' || s.halaqahId === halaqahFilter)
    .filter((s) => {
      if (!q) return true;
      return (
        s.fullName.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        (s.halaqahGroup || '').toLowerCase().includes(q)
      );
    })
    .map((s) => {
      const stuInvoices = periodInvoices.filter((inv) => inv.studentId === s.id);
      const stuPaymentsSum = periodPayments
        .filter((p) => p.studentId === s.id)
        .reduce((acc, p) => acc + (Number(p.amountETB) || 0), 0);

      const allWaived =
        stuInvoices.length > 0 && stuInvoices.every((inv) => inv.status === 'waived');

      const matchingFeePlan = feePlans.find(
        (fp) => fp.active && fp.track === s.track && fp.frequency === 'monthly'
      );
      const baseFee =
        Number(s.monthlyFeeETB) > 0
          ? Number(s.monthlyFeeETB)
          : Number(matchingFeePlan?.amountETB) || 500;

      const expectedFeeETB =
        stuInvoices.length > 0
          ? stuInvoices.reduce((acc, inv) => acc + (Number(inv.amountDue) || 0), 0)
          : s.sponsorshipEligible
            ? 0
            : baseFee;

      const invoicePaidSum = stuInvoices.reduce(
        (acc, inv) => acc + (Number(inv.amountPaid) || 0),
        0
      );
      const verifiedPaidETB = Math.max(invoicePaidSum, stuPaymentsSum);
      const remainingETB = allWaived ? 0 : Math.max(0, expectedFeeETB - verifiedPaidETB);

      const status: StudentFeeLedgerRow['status'] = allWaived
        ? 'Waived'
        : expectedFeeETB === 0 || verifiedPaidETB >= expectedFeeETB
          ? 'Paid'
          : verifiedPaidETB > 0
            ? 'Partial'
            : 'Unpaid';

      return {
        studentId: s.id,
        studentCode: s.code,
        fullName: s.fullName,
        halaqahGroup: s.halaqahGroup || 'Unassigned',
        track: s.track,
        branchDisplay:
          s.branchCodes && s.branchCodes.length > 0
            ? s.branchCodes.join(', ')
            : s.branchCode || 'D01',
        expectedFeeETB,
        verifiedPaidETB,
        remainingETB,
        status,
      };
    });
}

export interface SeparatedFinanceMetrics {
  ethiopianMonth: string;
  ethiopianYear: number;
  buusiiMembersCount: number;
  buusiiPendingPledgesCount: number;
  buusiiExpectedETB: number;
  buusiiCollectedETB: number;
  buusiiOutstandingETB: number;
  buusiiCollectionRate: number;
  studentCount: number;
  studentExpectedETB: number;
  studentCollectedETB: number;
  studentOutstandingETB: number;
  studentCollectionRate: number;
}

export function computeSeparatedFinanceMetrics(params: {
  sponsors: Sponsor[];
  donations: Donation[];
  pledges: Pledge[];
  students: Student[];
  invoices: Invoice[];
  payments: Payment[];
  feePlans?: FeePlan[];
  ethiopianMonth: string;
  ethiopianYear: number;
}): SeparatedFinanceMetrics {
  const {
    sponsors,
    donations,
    pledges,
    students,
    invoices,
    payments,
    feePlans = [],
    ethiopianMonth,
    ethiopianYear,
  } = params;

  const targetMonth = normalizeEthiopianBillingMonth(ethiopianMonth) || ethiopianMonth;

  const buusiiRows = buildBuusiiLedgerRows({
    sponsors,
    donations,
    ethiopianMonth: targetMonth,
    ethiopianYear,
  });

  const periodDonationsTotal = donations
    .filter((dn) => {
      const resolved = resolveEthiopianMonthYear(
        dn.ethiopianMonth,
        dn.ethiopianYear,
        dn.receivedAt
      );
      return resolved.ethiopianMonth === targetMonth && resolved.ethiopianYear === ethiopianYear;
    })
    .reduce((acc, dn) => acc + (Number(dn.amountETB) || 0), 0);

  const buusiiExpectedETB = buusiiRows.reduce((acc, r) => acc + r.expectedETB, 0);
  const buusiiMatchedCollected = buusiiRows.reduce((acc, r) => acc + r.verifiedPaidETB, 0);
  const buusiiCollectedETB = Math.max(buusiiMatchedCollected, periodDonationsTotal);
  const buusiiOutstandingETB = buusiiRows.reduce((acc, r) => acc + r.remainingETB, 0);
  const buusiiCollectionRate =
    buusiiExpectedETB > 0
      ? Math.min(100, Math.round((buusiiCollectedETB / buusiiExpectedETB) * 100))
      : buusiiCollectedETB > 0
        ? 100
        : 0;

  const buusiiPendingPledgesCount = pledges.filter(
    (p) => p.status === 'pledged' || p.status === 'partial'
  ).length;

  const studentRows = buildStudentFeeLedgerRows({
    students,
    invoices,
    payments,
    feePlans,
    ethiopianMonth: targetMonth,
    ethiopianYear,
  });

  const studentExpectedETB = studentRows.reduce((acc, r) => acc + r.expectedFeeETB, 0);
  const studentCollectedETB = studentRows.reduce((acc, r) => acc + r.verifiedPaidETB, 0);
  const studentOutstandingETB = studentRows.reduce((acc, r) => acc + r.remainingETB, 0);
  const studentCollectionRate =
    studentExpectedETB > 0
      ? Math.min(100, Math.round((studentCollectedETB / studentExpectedETB) * 100))
      : studentCollectedETB > 0
        ? 100
        : 0;

  return {
    ethiopianMonth: targetMonth,
    ethiopianYear,
    buusiiMembersCount: buusiiRows.length,
    buusiiPendingPledgesCount,
    buusiiExpectedETB,
    buusiiCollectedETB,
    buusiiOutstandingETB,
    buusiiCollectionRate,
    studentCount: studentRows.length,
    studentExpectedETB,
    studentCollectedETB,
    studentOutstandingETB,
    studentCollectionRate,
  };
}
