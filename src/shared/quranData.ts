import type { MarkazLanguage } from './types.ts';

export interface SurahInfo {
  number: number;
  arabic: string;
  latin: string;
  juz: number;
}

export const QURAN_SURAHS: SurahInfo[] = [
  { number: 1, arabic: 'الفاتحة', latin: 'Al-Fatihah', juz: 1 },
  { number: 2, arabic: 'البقرة', latin: 'Al-Baqarah', juz: 1 },
  { number: 3, arabic: 'آل عمران', latin: 'Aal-Imran', juz: 3 },
  { number: 4, arabic: 'النساء', latin: 'An-Nisa', juz: 4 },
  { number: 5, arabic: 'المائدة', latin: 'Al-Maidah', juz: 6 },
  { number: 6, arabic: 'الأنعام', latin: 'Al-Anam', juz: 7 },
  { number: 7, arabic: 'الأعراف', latin: 'Al-Araf', juz: 8 },
  { number: 8, arabic: 'الأنفال', latin: 'Al-Anfal', juz: 9 },
  { number: 9, arabic: 'التوبة', latin: 'At-Tawbah', juz: 10 },
  { number: 10, arabic: 'يونس', latin: 'Yunus', juz: 11 },
  { number: 11, arabic: 'هود', latin: 'Hud', juz: 11 },
  { number: 12, arabic: 'يوسف', latin: 'Yusuf', juz: 12 },
  { number: 13, arabic: 'الرعد', latin: 'Ar-Rad', juz: 13 },
  { number: 14, arabic: 'إبراهيم', latin: 'Ibrahim', juz: 13 },
  { number: 15, arabic: 'الحجر', latin: 'Al-Hijr', juz: 14 },
  { number: 16, arabic: 'النحل', latin: 'An-Nahl', juz: 14 },
  { number: 17, arabic: 'الإسراء', latin: 'Al-Isra', juz: 15 },
  { number: 18, arabic: 'الكهف', latin: 'Al-Kahf', juz: 15 },
  { number: 19, arabic: 'مريم', latin: 'Maryam', juz: 16 },
  { number: 20, arabic: 'طه', latin: 'Ta-Ha', juz: 16 },
  { number: 21, arabic: 'الأنبياء', latin: 'Al-Anbiya', juz: 17 },
  { number: 22, arabic: 'الحج', latin: 'Al-Hajj', juz: 17 },
  { number: 23, arabic: 'المؤمنون', latin: 'Al-Muminun', juz: 18 },
  { number: 24, arabic: 'النور', latin: 'An-Nur', juz: 18 },
  { number: 25, arabic: 'الفرقان', latin: 'Al-Furqan', juz: 18 },
  { number: 26, arabic: 'الشعراء', latin: 'Ash-Shuara', juz: 19 },
  { number: 27, arabic: 'النمل', latin: 'An-Naml', juz: 19 },
  { number: 28, arabic: 'القصص', latin: 'Al-Qasas', juz: 20 },
  { number: 29, arabic: 'العنكبوت', latin: 'Al-Ankabut', juz: 20 },
  { number: 30, arabic: 'الروم', latin: 'Ar-Rum', juz: 21 },
  { number: 31, arabic: 'لقمان', latin: 'Luqman', juz: 21 },
  { number: 32, arabic: 'السجدة', latin: 'As-Sajdah', juz: 21 },
  { number: 33, arabic: 'الأحزاب', latin: 'Al-Ahzab', juz: 21 },
  { number: 34, arabic: 'سبأ', latin: 'Saba', juz: 22 },
  { number: 35, arabic: 'فاطر', latin: 'Fatir', juz: 22 },
  { number: 36, arabic: 'يس', latin: 'Ya-Sin', juz: 22 },
  { number: 37, arabic: 'الصافات', latin: 'As-Saffat', juz: 23 },
  { number: 38, arabic: 'ص', latin: 'Sad', juz: 23 },
  { number: 39, arabic: 'الزمر', latin: 'Az-Zumar', juz: 23 },
  { number: 40, arabic: 'غافر', latin: 'Ghafir', juz: 24 },
  { number: 41, arabic: 'فصلت', latin: 'Fussilat', juz: 24 },
  { number: 42, arabic: 'الشورى', latin: 'Ash-Shura', juz: 25 },
  { number: 43, arabic: 'الزخرف', latin: 'Az-Zukhruf', juz: 25 },
  { number: 44, arabic: 'الدخان', latin: 'Ad-Dukhan', juz: 25 },
  { number: 45, arabic: 'الجاثية', latin: 'Al-Jathiyah', juz: 25 },
  { number: 46, arabic: 'الأحقاف', latin: 'Al-Ahqaf', juz: 26 },
  { number: 47, arabic: 'محمد', latin: 'Muhammad', juz: 26 },
  { number: 48, arabic: 'الفتح', latin: 'Al-Fath', juz: 26 },
  { number: 49, arabic: 'الحجرات', latin: 'Al-Hujurat', juz: 26 },
  { number: 50, arabic: 'ق', latin: 'Qaf', juz: 26 },
  { number: 51, arabic: 'الذاريات', latin: 'Adh-Dhariyat', juz: 26 },
  { number: 52, arabic: 'الطور', latin: 'At-Tur', juz: 27 },
  { number: 53, arabic: 'النجم', latin: 'An-Najm', juz: 27 },
  { number: 54, arabic: 'القمر', latin: 'Al-Qamar', juz: 27 },
  { number: 55, arabic: 'الرحمن', latin: 'Ar-Rahman', juz: 27 },
  { number: 56, arabic: 'الواقعة', latin: 'Al-Waqiah', juz: 27 },
  { number: 57, arabic: 'الحديد', latin: 'Al-Hadid', juz: 27 },
  { number: 58, arabic: 'المجادلة', latin: 'Al-Mujadila', juz: 28 },
  { number: 59, arabic: 'الحشر', latin: 'Al-Hashr', juz: 28 },
  { number: 60, arabic: 'الممتحنة', latin: 'Al-Mumtahanah', juz: 28 },
  { number: 61, arabic: 'الصف', latin: 'As-Saff', juz: 28 },
  { number: 62, arabic: 'الجمعة', latin: 'Al-Jumuah', juz: 28 },
  { number: 63, arabic: 'المنافقون', latin: 'Al-Munafiqun', juz: 28 },
  { number: 64, arabic: 'التغابن', latin: 'At-Taghabun', juz: 28 },
  { number: 65, arabic: 'الطلاق', latin: 'At-Talaq', juz: 28 },
  { number: 66, arabic: 'التحريم', latin: 'At-Tahrim', juz: 28 },
  { number: 67, arabic: 'الملك', latin: 'Al-Mulk', juz: 29 },
  { number: 68, arabic: 'القلم', latin: 'Al-Qalam', juz: 29 },
  { number: 69, arabic: 'الحاقة', latin: 'Al-Haqqah', juz: 29 },
  { number: 70, arabic: 'المعارج', latin: 'Al-Maarij', juz: 29 },
  { number: 71, arabic: 'نوح', latin: 'Nuh', juz: 29 },
  { number: 72, arabic: 'الجن', latin: 'Al-Jinn', juz: 29 },
  { number: 73, arabic: 'المزمل', latin: 'Al-Muzzammil', juz: 29 },
  { number: 74, arabic: 'المدثر', latin: 'Al-Muddaththir', juz: 29 },
  { number: 75, arabic: 'القيامة', latin: 'Al-Qiyamah', juz: 29 },
  { number: 76, arabic: 'الإنسان', latin: 'Al-Insan', juz: 29 },
  { number: 77, arabic: 'المرسلات', latin: 'Al-Mursalat', juz: 29 },
  { number: 78, arabic: 'النبأ', latin: 'An-Naba', juz: 30 },
  { number: 79, arabic: 'النازعات', latin: 'An-Naziat', juz: 30 },
  { number: 80, arabic: 'عبس', latin: 'Abasa', juz: 30 },
  { number: 81, arabic: 'التكوير', latin: 'At-Takwir', juz: 30 },
  { number: 82, arabic: 'الانفطار', latin: 'Al-Infitar', juz: 30 },
  { number: 83, arabic: 'المطففين', latin: 'Al-Mutaffifin', juz: 30 },
  { number: 84, arabic: 'الانشقاق', latin: 'Al-Inshiqaq', juz: 30 },
  { number: 85, arabic: 'البروج', latin: 'Al-Buruj', juz: 30 },
  { number: 86, arabic: 'الطارق', latin: 'At-Tariq', juz: 30 },
  { number: 87, arabic: 'الأعلى', latin: 'Al-Ala', juz: 30 },
  { number: 88, arabic: 'الغاشية', latin: 'Al-Ghashiyah', juz: 30 },
  { number: 89, arabic: 'الفجر', latin: 'Al-Fajr', juz: 30 },
  { number: 90, arabic: 'البلد', latin: 'Al-Balad', juz: 30 },
  { number: 91, arabic: 'الشمس', latin: 'Ash-Shams', juz: 30 },
  { number: 92, arabic: 'الليل', latin: 'Al-Layl', juz: 30 },
  { number: 93, arabic: 'الضحى', latin: 'Ad-Duha', juz: 30 },
  { number: 94, arabic: 'الشرح', latin: 'Ash-Sharh', juz: 30 },
  { number: 95, arabic: 'التين', latin: 'At-Tin', juz: 30 },
  { number: 96, arabic: 'العلق', latin: 'Al-Alaq', juz: 30 },
  { number: 97, arabic: 'القدر', latin: 'Al-Qadr', juz: 30 },
  { number: 98, arabic: 'البينة', latin: 'Al-Bayyinah', juz: 30 },
  { number: 99, arabic: 'الزلزلة', latin: 'Az-Zalzalah', juz: 30 },
  { number: 100, arabic: 'العاديات', latin: 'Al-Adiyat', juz: 30 },
  { number: 101, arabic: 'القارعة', latin: 'Al-Qariah', juz: 30 },
  { number: 102, arabic: 'التكاثر', latin: 'At-Takathur', juz: 30 },
  { number: 103, arabic: 'العصر', latin: 'Al-Asr', juz: 30 },
  { number: 104, arabic: 'الهمزة', latin: 'Al-Humazah', juz: 30 },
  { number: 105, arabic: 'الفيل', latin: 'Al-Fil', juz: 30 },
  { number: 106, arabic: 'قريش', latin: 'Quraysh', juz: 30 },
  { number: 107, arabic: 'الماعون', latin: 'Al-Maun', juz: 30 },
  { number: 108, arabic: 'الكوثر', latin: 'Al-Kawthar', juz: 30 },
  { number: 109, arabic: 'الكافرون', latin: 'Al-Kafirun', juz: 30 },
  { number: 110, arabic: 'النصر', latin: 'An-Nasr', juz: 30 },
  { number: 111, arabic: 'المسد', latin: 'Al-Masad', juz: 30 },
  { number: 112, arabic: 'الإخلاص', latin: 'Al-Ikhlas', juz: 30 },
  { number: 113, arabic: 'الفلق', latin: 'Al-Falaq', juz: 30 },
  { number: 114, arabic: 'الناس', latin: 'An-Nas', juz: 30 },
];

export const JUZ_LIST = Array.from({ length: 30 }, (_, i) => i + 1);

export function formatETB(amount: number, lang: MarkazLanguage = 'om'): string {
  const num = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat(lang === 'ar' ? 'ar-SA' : 'en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(num);
  return lang === 'ar' ? `${formatted} بر إثيوبي` : `${formatted} ETB`;
}

export function todayISOEthiopia(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Addis_Ababa',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
    const m = parts.find((p) => p.type === 'month')?.value ?? '01';
    const d = parts.find((p) => p.type === 'day')?.value ?? '01';
    return `${y}-${m}-${d}`;
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function formatHijriSupplemental(dateStr?: string, lang: MarkazLanguage = 'om'): string {
  try {
    const dt = dateStr ? new Date(dateStr) : new Date();
    const locale = lang === 'ar' ? 'ar-SA-u-ca-islamic-umalqura' : 'en-US-u-ca-islamic-umalqura';
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(dt);
  } catch {
    return '';
  }
}

export function computeExamGrade(
  score: number,
  scale = { mumtazMin: 90, jayyidJiddanMin: 80, jayyidMin: 70, maqbulMin: 60 }
): string {
  if (score >= scale.mumtazMin) return 'Mumtaz';
  if (score >= scale.jayyidJiddanMin) return 'Jayyid Jiddan';
  if (score >= scale.jayyidMin) return 'Jayyid';
  if (score >= scale.maqbulMin) return 'Maqbul';
  return 'Needs Revision';
}

export function formatSequentialCode(
  prefix: 'AFQ' | 'AFQ-RCP' | 'AFQ-ADM' | 'AFQ-CERT' | 'AFQ-AST' | 'STF' | 'AFQ-EVL',
  seq: number,
  batchOrYear?: string
): string {
  const year = batchOrYear ?? String(new Date().getFullYear());
  const padded = String(Math.max(1, Math.floor(seq))).padStart(6, '0');
  return `${prefix}-${year}-${padded}`;
}

export function detectDuplicateStudent(
  candidate: { fullName: string; guardianPhone: string; dob: string; code?: string },
  existing: Array<{ id: string; code: string; fullName: string; guardianPhone: string; dob: string }>
): { id: string; code: string; fullName: string } | null {
  const normName = candidate.fullName.trim().toLowerCase().replace(/\s+/g, ' ');
  const normPhone = candidate.guardianPhone.replace(/\D/g, '').slice(-9);
  const normCode = (candidate.code || '').trim().toUpperCase();
  for (const s of existing) {
    if (normCode && s.code.trim().toUpperCase() === normCode) {
      return { id: s.id, code: s.code, fullName: s.fullName };
    }
    const sName = s.fullName.trim().toLowerCase().replace(/\s+/g, ' ');
    const sPhone = s.guardianPhone.replace(/\D/g, '').slice(-9);
    const sameName = sName === normName;
    const samePhone = normPhone.length >= 6 && sPhone === normPhone;
    const sameDob = candidate.dob && s.dob && candidate.dob === s.dob;
    if ((sameName && samePhone) || (sameName && sameDob)) {
      return { id: s.id, code: s.code, fullName: s.fullName };
    }
  }
  return null;
}

export function getInitials(fullName: string): string {
  return fullName
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => `${part[0].toUpperCase()}.`)
    .join(' ');
}

export function filterAttendanceByMonth<
  T extends { date: string; recordType: 'student' | 'staff' }
>(records: T[], monthYYYYMM: string, recordType?: 'student' | 'staff'): T[] {
  const prefix = monthYYYYMM.trim().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(prefix)) return [];
  return records
    .filter((r) => r.date.startsWith(prefix) && (!recordType || r.recordType === recordType))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export interface DailyHifzGoalProgress {
  currentAyahs: number;
  targetAyahs: number;
  currentPages: number;
  targetPages: number;
  percent: number;
  logsTodayCount: number;
}

function parseAyahCountFromRange(rangeStr: string): number {
  const cleaned = (rangeStr || '').trim();
  const rangeMatch = /(\d+)\s*(?:[-–—]|to)\s*(\d+)/i.exec(cleaned);
  if (rangeMatch) {
    const start = Number(rangeMatch[1]);
    const end = Number(rangeMatch[2]);
    if (Number.isFinite(start) && Number.isFinite(end) && end >= start) {
      return end - start + 1;
    }
  }
  const singleMatch = /(\d+)/.exec(cleaned);
  if (singleMatch) {
    const val = Number(singleMatch[1]);
    if (Number.isFinite(val) && val > 0) return 1;
  }
  return 0;
}

export function computeDailyHifzGoalProgress(
  goal: {
    studentId: string;
    date: string;
    targetSurah: string;
    targetAyahFrom: number;
    targetAyahTo: number;
    targetPages?: number;
    status: 'active' | 'achieved';
  },
  hifzLogs: Array<{
    studentId: string;
    date: string;
    currentSurah?: string;
    sabaqRange?: string;
    sabaqPages?: number;
  }>
): DailyHifzGoalProgress {
  const targetAyahs = Math.max(1, (goal.targetAyahTo || 1) - (goal.targetAyahFrom || 1) + 1);
  const targetPages = Math.max(1, Number(goal.targetPages) || 1);

  const matchingLogs = hifzLogs.filter(
    (l) => l.studentId === goal.studentId && l.date === goal.date
  );

  const currentPages = Number(
    matchingLogs.reduce((sum, l) => sum + (Number(l.sabaqPages) || 0), 0).toFixed(1)
  );

  if (goal.status === 'achieved') {
    return {
      currentAyahs: targetAyahs,
      targetAyahs,
      currentPages: Math.max(currentPages, targetPages),
      targetPages,
      percent: 100,
      logsTodayCount: matchingLogs.length,
    };
  }

  let parsedAyahs = 0;
  for (const log of matchingLogs) {
    if (!log.currentSurah || log.currentSurah === goal.targetSurah) {
      parsedAyahs += parseAyahCountFromRange(log.sabaqRange || '');
    }
  }

  // If logs didn't specify a numeric range for this surah, estimate proportionally from sabaqPages
  if (parsedAyahs === 0 && currentPages > 0) {
    parsedAyahs = Math.round((currentPages / targetPages) * targetAyahs);
  }

  const boundedAyahs = Math.min(targetAyahs, Math.max(0, parsedAyahs));
  const percent = Math.min(100, Math.max(0, Math.round((boundedAyahs / targetAyahs) * 100)));

  return {
    currentAyahs: boundedAyahs,
    targetAyahs,
    currentPages,
    targetPages,
    percent,
    logsTodayCount: matchingLogs.length,
  };
}

export interface WeeklyTrendPoint {
  date: string;
  label: string;
  present: number;
  absent: number;
  excused: number;
  attendanceTotal: number;
  attendanceRate: number;
  hifzLogs: number;
  sabaqPages: number;
}

export interface WeeklyTrendsSummary {
  series: WeeklyTrendPoint[];
  weeklyAttendanceAvg: number;
  totalWeeklyAttendance: number;
  totalWeeklyHifzLogs: number;
  totalWeeklyPages: number;
}

export function buildWeeklyTrends(
  attendance: Array<{ date: string; recordType: 'student' | 'staff'; status: string; isCancelledDay?: boolean }>,
  hifzLogs: Array<{ date: string; sabaqPages?: number }>,
  endDateISO: string,
  days = 7,
  cancelledDates: string[] = []
): WeeklyTrendsSummary {
  const safeDays = Math.max(1, Math.min(30, days));
  const cancelledSet = new Set(cancelledDates);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((endDateISO || '').trim());
  const anchorUtc = match
    ? Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : Date.now();

  const dateKeys: string[] = [];
  for (let offset = safeDays - 1; offset >= 0; offset--) {
    const dt = new Date(anchorUtc - offset * 86_400_000);
    dateKeys.push(dt.toISOString().slice(0, 10));
  }

  const attByDate = new Map<string, { present: number; absent: number; excused: number }>();
  for (const rec of attendance) {
    if (rec.recordType !== 'student') continue;
    if (rec.isCancelledDay || cancelledSet.has(rec.date)) continue;
    const bucket = attByDate.get(rec.date) || { present: 0, absent: 0, excused: 0 };
    if (rec.status === 'Present' || rec.status === 'Late' || rec.status === 'Left Early') {
      bucket.present += 1;
    } else if (rec.status === 'Absent') {
      bucket.absent += 1;
    } else if (rec.status === 'Excused') {
      bucket.excused += 1;
    }
    attByDate.set(rec.date, bucket);
  }

  const hifzByDate = new Map<string, { count: number; pages: number }>();
  for (const log of hifzLogs) {
    const bucket = hifzByDate.get(log.date) || { count: 0, pages: 0 };
    bucket.count += 1;
    bucket.pages += Number(log.sabaqPages) || 0;
    hifzByDate.set(log.date, bucket);
  }

  let totalPresent = 0;
  let totalAtt = 0;
  let totalHifz = 0;
  let totalPages = 0;

  const series: WeeklyTrendPoint[] = dateKeys.map((dateStr) => {
    const a = attByDate.get(dateStr) || { present: 0, absent: 0, excused: 0 };
    const h = hifzByDate.get(dateStr) || { count: 0, pages: 0 };
    const dayAttTotal = a.present + a.absent + a.excused;
    const dayRate = dayAttTotal > 0 ? Math.round((a.present / dayAttTotal) * 100) : 0;

    totalPresent += a.present;
    totalAtt += dayAttTotal;
    totalHifz += h.count;
    totalPages += h.pages;

    return {
      date: dateStr,
      label: dateStr.slice(5),
      present: a.present,
      absent: a.absent,
      excused: a.excused,
      attendanceTotal: dayAttTotal,
      attendanceRate: dayRate,
      hifzLogs: h.count,
      sabaqPages: Number(h.pages.toFixed(1)),
    };
  });

  return {
    series,
    weeklyAttendanceAvg: totalAtt > 0 ? Math.round((totalPresent / totalAtt) * 100) : 0,
    totalWeeklyAttendance: totalAtt,
    totalWeeklyHifzLogs: totalHifz,
    totalWeeklyPages: Number(totalPages.toFixed(1)),
  };
}

export interface ClassAttendancePattern {
  halaqahId: string;
  className: string;
  muallimName: string;
  totalRecords: number;
  presentCount: number;
  absentCount: number;
  lateCount: number;
  excusedCount: number;
  absenceRate: number;
  uniqueAbsentStudents: number;
  peakAbsenceSession: string;
  peakAbsenceWeekday: string;
  severity: 'high' | 'moderate' | 'low';
  communicationStrategy: string;
}

export interface MonthlyAttendancePatternsReport {
  month: string;
  totalRecords: number;
  totalAbsences: number;
  overallAbsenceRate: number;
  highlightedClassesCount: number;
  classPatterns: ClassAttendancePattern[];
  proactiveStrategies: string[];
  draftNarrative: string;
}

export function analyzeMonthlyAttendancePatterns(
  attendance: Array<{
    recordType: 'student' | 'staff';
    targetId: string;
    targetName: string;
    halaqahId: string;
    date: string;
    session: string;
    status: string;
    isCancelledDay?: boolean;
  }>,
  students: Array<{ id: string; halaqahId?: string; halaqahGroup?: string }>,
  halaqahs: Array<{ id: string; name: string; muallimName?: string }>,
  monthYYYYMM: string,
  cancelledDates: string[] = []
): MonthlyAttendancePatternsReport {
  const month = (monthYYYYMM || '').trim().slice(0, 7);
  const cancelledSet = new Set(cancelledDates);
  const monthly = attendance.filter(
    (r) =>
      r.recordType === 'student' &&
      /^\d{4}-\d{2}$/.test(month) &&
      r.date.startsWith(month) &&
      !r.isCancelledDay &&
      !cancelledSet.has(r.date)
  );

  const studentMap = new Map(students.map((s) => [s.id, s]));
  const halaqahMap = new Map(halaqahs.map((h) => [h.id, h]));

  interface ClassBucket {
    halaqahId: string;
    className: string;
    muallimName: string;
    totalRecords: number;
    presentCount: number;
    absentCount: number;
    lateCount: number;
    excusedCount: number;
    absentStudents: Set<string>;
    sessionAbsences: Map<string, number>;
    weekdayAbsences: Map<string, number>;
  }

  const buckets = new Map<string, ClassBucket>();
  const weekdayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  for (const rec of monthly) {
    const stu = studentMap.get(rec.targetId);
    const resolvedId = rec.halaqahId || stu?.halaqahId || 'unassigned';
    const hlq = halaqahMap.get(resolvedId);
    const className = hlq?.name || stu?.halaqahGroup || 'General Halaqah';
    const muallimName = hlq?.muallimName || 'Assigned Mu’allim';

    let bucket = buckets.get(resolvedId);
    if (!bucket) {
      bucket = {
        halaqahId: resolvedId,
        className,
        muallimName,
        totalRecords: 0,
        presentCount: 0,
        absentCount: 0,
        lateCount: 0,
        excusedCount: 0,
        absentStudents: new Set(),
        sessionAbsences: new Map(),
        weekdayAbsences: new Map(),
      };
      buckets.set(resolvedId, bucket);
    }

    bucket.totalRecords += 1;
    if (rec.status === 'Present' || rec.status === 'Left Early') {
      bucket.presentCount += 1;
    } else if (rec.status === 'Late') {
      bucket.presentCount += 1;
      bucket.lateCount += 1;
    } else if (rec.status === 'Excused') {
      bucket.excusedCount += 1;
    } else if (rec.status === 'Absent') {
      bucket.absentCount += 1;
      bucket.absentStudents.add(rec.targetId);
      const sess = rec.session || 'morning';
      bucket.sessionAbsences.set(sess, (bucket.sessionAbsences.get(sess) || 0) + 1);
      const dt = new Date(`${rec.date}T00:00:00Z`);
      if (!Number.isNaN(dt.getTime())) {
        const dayName = weekdayNames[dt.getUTCDay()];
        bucket.weekdayAbsences.set(dayName, (bucket.weekdayAbsences.get(dayName) || 0) + 1);
      }
    }
  }

  const pickTopKey = (m: Map<string, number>, fallback: string): string => {
    let bestKey = fallback;
    let bestVal = -1;
    for (const [k, v] of m.entries()) {
      if (v > bestVal) {
        bestVal = v;
        bestKey = k;
      }
    }
    return bestKey;
  };

  const classPatterns: ClassAttendancePattern[] = Array.from(buckets.values())
    .map((b) => {
      const absenceRate = b.totalRecords > 0 ? Math.round((b.absentCount / b.totalRecords) * 100) : 0;
      const severity: 'high' | 'moderate' | 'low' =
        absenceRate >= 20 || b.absentCount >= 6
          ? 'high'
          : absenceRate >= 10 || b.absentCount >= 3
            ? 'moderate'
            : 'low';
      const peakSession = pickTopKey(b.sessionAbsences, '—');
      const peakWeekday = pickTopKey(b.weekdayAbsences, '—');

      let communicationStrategy =
        'Maintain positive weekly guardian summaries and recognize consistent attendance.';
      if (severity === 'high') {
        communicationStrategy = `Immediate ${b.muallimName} + Registrar guardian phone/WhatsApp outreach for ${b.absentStudents.size} student(s), focusing on ${peakSession} (${peakWeekday}) check-ins.`;
      } else if (severity === 'moderate') {
        communicationStrategy = `Send proactive mid-week guardian SMS/WhatsApp reminders before ${peakWeekday} ${peakSession} sessions and verify transport/schedule barriers.`;
      }

      return {
        halaqahId: b.halaqahId,
        className: b.className,
        muallimName: b.muallimName,
        totalRecords: b.totalRecords,
        presentCount: b.presentCount,
        absentCount: b.absentCount,
        lateCount: b.lateCount,
        excusedCount: b.excusedCount,
        absenceRate,
        uniqueAbsentStudents: b.absentStudents.size,
        peakAbsenceSession: peakSession,
        peakAbsenceWeekday: peakWeekday,
        severity,
        communicationStrategy,
      };
    })
    .sort((a, b) => b.absenceRate - a.absenceRate || b.absentCount - a.absentCount);

  const totalAbsences = classPatterns.reduce((sum, c) => sum + c.absentCount, 0);
  const overallAbsenceRate =
    monthly.length > 0 ? Math.round((totalAbsences / monthly.length) * 100) : 0;
  const highlightedClasses = classPatterns.filter((c) => c.severity !== 'low');

  const proactiveStrategies: string[] = [];
  if (highlightedClasses.length > 0) {
    const topClass = highlightedClasses[0];
    proactiveStrategies.push(
      `Priority Class Outreach: Schedule a joint Mu’allim–Guardian check-in for ${topClass.className} (${topClass.absenceRate}% absence rate, peak on ${topClass.peakAbsenceWeekday} / ${topClass.peakAbsenceSession}).`
    );
    proactiveStrategies.push(
      '48-Hour Early Guardian Nudge: Dispatch automated WhatsApp/SMS reminders after 2 consecutive absences before triggering the 3-day escalation protocol.'
    );
    proactiveStrategies.push(
      'Session Timing & Transport Review: Verify morning/Fajr commute barriers with families in high-absence Halaqahs and share monthly attendance summaries in Afaan Oromoo/Arabic.'
    );
  } else if (monthly.length > 0) {
    proactiveStrategies.push(
      'All monitored Halaqahs remain within healthy attendance thresholds (<10% absence). Continue monthly appreciation messages to guardians.'
    );
  } else {
    proactiveStrategies.push(
      'Record student attendance entries for this month to surface class-level absence patterns and communication actions.'
    );
  }

  const narrativeLines = [
    `Monthly Attendance Patterns Report (${month || 'N/A'})`,
    `Institution: Giddu-Gala Hifzii Qur’aanaa Al-Furqaan`,
    '',
    `Summary: Analyzed ${monthly.length} student attendance entries with ${totalAbsences} total absences (${overallAbsenceRate}% overall absence rate). ${highlightedClasses.length} class(es) flagged for frequent absences.`,
    '',
    'Highlighted Classes:',
    ...(highlightedClasses.length > 0
      ? highlightedClasses.map(
          (c) =>
            `- ${c.className} (${c.muallimName}): ${c.absentCount}/${c.totalRecords} absent (${c.absenceRate}%), peak ${c.peakAbsenceWeekday} ${c.peakAbsenceSession} -> ${c.communicationStrategy}`
        )
      : ['- No classes currently exceed the frequent absence threshold.']),
    '',
    'Recommended Proactive Communication Strategies:',
    ...proactiveStrategies.map((s) => `- ${s}`),
  ];

  return {
    month,
    totalRecords: monthly.length,
    totalAbsences,
    overallAbsenceRate,
    highlightedClassesCount: highlightedClasses.length,
    classPatterns,
    proactiveStrategies,
    draftNarrative: narrativeLines.join('\n'),
  };
}

export interface HifzTimelineMilestone {
  id: string;
  date: string;
  kind: 'start' | 'surah_log' | 'goal_achieved' | 'exam' | 'current' | 'expected_target';
  title: string;
  subtitle: string;
  progressPct: number;
  juzEquivalent: number;
}

export interface HifzTimelineChartPoint {
  date: string;
  label: string;
  actualPct: number | null;
  expectedPct: number;
  milestoneNote?: string;
}

export interface HifzProgressTimelineResult {
  startDate: string;
  expectedCompletionDate: string;
  completionPercent: number;
  expectedPercentToday: number;
  paceStatus: 'ahead' | 'on_track' | 'behind';
  totalSabaqPages: number;
  milestones: HifzTimelineMilestone[];
  chartPoints: HifzTimelineChartPoint[];
}

function addMonthsToISO(dateISO: string, months: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateISO || '').trim());
  const base = match
    ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
    : new Date();
  base.setUTCMonth(base.getUTCMonth() + months);
  return base.toISOString().slice(0, 10);
}

export function buildHifzProgressTimeline(
  student: {
    id: string;
    fullName: string;
    track: string;
    juzLevel: number;
    currentSurah: string;
    enrollmentDate: string;
    expectedCompletionDate?: string;
  },
  hifzLogs: Array<{
    id: string;
    studentId: string;
    date: string;
    currentSurah: string;
    sabaqRange: string;
    sabaqPages: number;
    grade: string;
  }>,
  hifzGoals: Array<{
    id: string;
    studentId: string;
    date: string;
    targetSurah: string;
    targetAyahFrom: number;
    targetAyahTo: number;
    status: string;
  }>,
  exams: Array<{
    id: string;
    studentId: string;
    examDate: string;
    juzTested: string;
    totalScore: number;
    grade: string;
  }>,
  todayISO: string,
  customExpectedDate?: string
): HifzProgressTimelineResult {
  const stuLogs = hifzLogs
    .filter((l) => l.studentId === student.id)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));
  const stuGoals = hifzGoals
    .filter((g) => g.studentId === student.id && g.status === 'achieved')
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));
  const stuExams = exams
    .filter((ex) => ex.studentId === student.id)
    .slice()
    .sort((a, b) => a.examDate.localeCompare(b.examDate));

  const earliestLogDate = stuLogs[0]?.date;
  const startDate =
    student.enrollmentDate && /^\d{4}-\d{2}-\d{2}$/.test(student.enrollmentDate)
      ? student.enrollmentDate
      : earliestLogDate || todayISO;

  const defaultMonthsByTrack: Record<string, number> = {
    full_hifz: 36,
    part_time_hifz: 60,
    nazirah_tajweed: 12,
    islamic_studies: 24,
  };
  const expectedCompletionDate =
    (customExpectedDate && /^\d{4}-\d{2}-\d{2}$/.test(customExpectedDate) && customExpectedDate) ||
    (student.expectedCompletionDate &&
      /^\d{4}-\d{2}-\d{2}$/.test(student.expectedCompletionDate) &&
      student.expectedCompletionDate) ||
    addMonthsToISO(startDate, defaultMonthsByTrack[student.track] || 36);

  const surahMap = new Map(QURAN_SURAHS.map((s) => [s.latin, s]));
  const totalSabaqPages = Number(
    stuLogs.reduce((acc, l) => acc + (Number(l.sabaqPages) || 0), 0).toFixed(1)
  );

  // Compute current completion percentage from student's Juz level (or Surah/pages fallback)
  const juzPct = Math.min(100, Math.max(0, Math.round((Math.max(0, student.juzLevel || 0) / 30) * 100)));
  const surahInfo = surahMap.get(student.currentSurah);
  const fallbackSurahPct = surahInfo ? Math.round((surahInfo.juz / 30) * 100) : 0;
  const completionPercent = Math.max(juzPct, stuLogs.length > 0 ? Math.max(fallbackSurahPct, 3) : 0);

  const startMs = Date.parse(`${startDate}T00:00:00Z`);
  const endMs = Math.max(startMs + 86_400_000, Date.parse(`${expectedCompletionDate}T00:00:00Z`));
  const todayMs = Date.parse(`${todayISO}T00:00:00Z`);

  const expectedAtDate = (dISO: string): number => {
    const ms = Date.parse(`${dISO}T00:00:00Z`);
    if (Number.isNaN(ms) || endMs <= startMs) return 0;
    const ratio = (ms - startMs) / (endMs - startMs);
    return Math.min(100, Math.max(0, Math.round(ratio * 100)));
  };

  const expectedPercentToday = expectedAtDate(todayISO);
  const diff = completionPercent - expectedPercentToday;
  const paceStatus: 'ahead' | 'on_track' | 'behind' =
    diff >= 5 ? 'ahead' : diff <= -5 ? 'behind' : 'on_track';

  const milestones: HifzTimelineMilestone[] = [
    {
      id: 'ms-start',
      date: startDate,
      kind: 'start',
      title: 'Enrollment & Baseline',
      subtitle: `${student.fullName} began track`,
      progressPct: 0,
      juzEquivalent: 0,
    },
  ];

  // Track Surah / Juz milestones from Hifz logs
  const seenSurah = new Set<string>();
  const totalLogCount = Math.max(1, stuLogs.length);
  stuLogs.forEach((log, idx) => {
    const isSurahTransition = !seenSurah.has(log.currentSurah);
    seenSurah.add(log.currentSurah);
    if (isSurahTransition || idx === stuLogs.length - 1) {
      const sInfo = surahMap.get(log.currentSurah);
      const interpolatedPct = Math.min(
        completionPercent,
        Math.max(
          sInfo ? Math.round((sInfo.juz / 30) * 100) : 0,
          Math.round(((idx + 1) / totalLogCount) * completionPercent)
        )
      );
      milestones.push({
        id: `log-${log.id}`,
        date: log.date,
        kind: 'surah_log',
        title: `${log.currentSurah} · ${log.sabaqRange}`,
        subtitle: `${log.sabaqPages} pages · ${log.grade}`,
        progressPct: interpolatedPct,
        juzEquivalent: sInfo?.juz || student.juzLevel || 1,
      });
    }
  });

  for (const goal of stuGoals) {
    const sInfo = surahMap.get(goal.targetSurah);
    milestones.push({
      id: `goal-${goal.id}`,
      date: goal.date,
      kind: 'goal_achieved',
      title: `Goal Achieved: ${goal.targetSurah}`,
      subtitle: `Ayah ${goal.targetAyahFrom}–${goal.targetAyahTo}`,
      progressPct: completionPercent,
      juzEquivalent: sInfo?.juz || student.juzLevel || 1,
    });
  }

  for (const ex of stuExams) {
    const juzNum = Number(/\d+/.exec(ex.juzTested)?.[0] || student.juzLevel || 1);
    milestones.push({
      id: `exam-${ex.id}`,
      date: ex.examDate,
      kind: 'exam',
      title: `Juz Assessment: ${ex.juzTested}`,
      subtitle: `${ex.totalScore}/100 (${ex.grade})`,
      progressPct: Math.min(100, Math.round((juzNum / 30) * 100)),
      juzEquivalent: juzNum,
    });
  }

  milestones.push({
    id: 'ms-current',
    date: todayISO,
    kind: 'current',
    title: `Current Standing: Juz ${student.juzLevel}`,
    subtitle: `${student.currentSurah} · ${completionPercent}% complete`,
    progressPct: completionPercent,
    juzEquivalent: student.juzLevel,
  });

  milestones.push({
    id: 'ms-target',
    date: expectedCompletionDate,
    kind: 'expected_target',
    title: 'Expected Completion Target',
    subtitle: '30 Juz / 100% Hifz Target',
    progressPct: 100,
    juzEquivalent: 30,
  });

  milestones.sort((a, b) => a.date.localeCompare(b.date));

  // Build deduplicated chronological chart series comparing actualPct vs expectedPct
  const datePointMap = new Map<string, HifzTimelineChartPoint>();
  for (const ms of milestones) {
    const isFutureTarget = ms.kind === 'expected_target' && Date.parse(`${ms.date}T00:00:00Z`) > todayMs;
    const existing = datePointMap.get(ms.date);
    datePointMap.set(ms.date, {
      date: ms.date,
      label: ms.date.slice(0, 7),
      actualPct: isFutureTarget ? existing?.actualPct ?? null : ms.progressPct,
      expectedPct: expectedAtDate(ms.date),
      milestoneNote: existing?.milestoneNote ? `${existing.milestoneNote} · ${ms.title}` : ms.title,
    });
  }

  const chartPoints = Array.from(datePointMap.values()).sort((a, b) =>
    a.date.localeCompare(b.date)
  );

  return {
    startDate,
    expectedCompletionDate,
    completionPercent,
    expectedPercentToday,
    paceStatus,
    totalSabaqPages,
    milestones,
    chartPoints,
  };
}

export type AttendanceSessionSlot = 'fajr' | 'morning' | 'afternoon' | 'maghrib' | 'full_day';

export interface ParsedSessionQrToken {
  token: string;
  date: string;
  session: AttendanceSessionSlot;
  recordType: 'student' | 'staff';
  halaqahId: string;
  nonce: string;
}

const VALID_SESSIONS = new Set<string>(['fajr', 'morning', 'afternoon', 'maghrib', 'full_day']);

export function buildSessionQrToken(params: {
  date: string;
  session: AttendanceSessionSlot;
  recordType: 'student' | 'staff';
  halaqahId?: string;
  nonce?: string;
}): string {
  const safeHalaqah =
    params.halaqahId && params.halaqahId !== 'all'
      ? params.halaqahId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'ALL'
      : 'ALL';
  const rawNonce =
    params.nonce ||
    Math.random().toString(36).slice(2, 10).toUpperCase().padEnd(8, 'X').slice(0, 8);
  const cleanNonce = rawNonce.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 12) || 'SESSION1';
  return `AFQ-ATT:${params.date}:${params.session}:${params.recordType}:${safeHalaqah}:${cleanNonce}`;
}

export function parseSessionQrToken(raw: string): ParsedSessionQrToken | null {
  const cleaned = (raw || '').trim();
  if (!cleaned) return null;
  const parts = cleaned.split(':');
  // Support 6-part AFQ-ATT:date:session:recordType:halaqahId:nonce and legacy 4-part AFQ-ATT:date:session:nonce
  if (parts.length === 6 && parts[0] === 'AFQ-ATT') {
    const [, date, session, recordType, halaqahId, nonce] = parts;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
    if (!VALID_SESSIONS.has(session)) return null;
    if (recordType !== 'student' && recordType !== 'staff') return null;
    if (!/^[a-zA-Z0-9_-]{1,40}$/.test(halaqahId)) return null;
    if (!/^[a-zA-Z0-9]{4,20}$/.test(nonce)) return null;
    return {
      token: cleaned,
      date,
      session: session as AttendanceSessionSlot,
      recordType,
      halaqahId: halaqahId === 'ALL' ? '' : halaqahId,
      nonce,
    };
  }
  if (parts.length === 4 && parts[0] === 'AFQ-ATT') {
    const [, date, session, nonce] = parts;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
    if (!VALID_SESSIONS.has(session)) return null;
    if (!/^[a-zA-Z0-9]{4,20}$/.test(nonce)) return null;
    return {
      token: cleaned,
      date,
      session: session as AttendanceSessionSlot,
      recordType: 'student',
      halaqahId: '',
      nonce,
    };
  }
  return null;
}

export function normalizeWhatsAppPhone(raw: string): {
  e164: string;
  digits: string;
  valid: boolean;
} {
  const stripped = (raw || '').trim().replace(/[\s()-]+/g, '');
  if (!stripped) return { e164: '', digits: '', valid: false };
  let digits = stripped.replace(/^\+/, '');
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  // Normalize Ethiopian domestic mobile/landline (09xxxxxxxx / 07xxxxxxxx / 9xxxxxxxx)
  if (/^0[79]\d{8}$/.test(digits)) {
    digits = `251${digits.slice(1)}`;
  } else if (/^[79]\d{8}$/.test(digits)) {
    digits = `251${digits}`;
  }
  if (!/^\d{9,15}$/.test(digits)) {
    return { e164: '', digits: '', valid: false };
  }
  return {
    e164: `+${digits}`,
    digits,
    valid: true,
  };
}

export function maskPhoneForDisplay(phone: string): string {
  const clean = (phone || '').trim();
  if (clean.length <= 6) return '***';
  return `${clean.slice(0, 5)}***${clean.slice(-4)}`;
}

export interface StudentAbsenceSummary {
  presentDays: number;
  absentDays: number;
  lateDays: number;
  excusedDays: number;
  totalRecorded: number;
  attendanceRate: number;
}

export function computeStudentAbsenceSummary(
  studentId: string,
  attendance: Array<{
    recordType: 'student' | 'staff';
    targetId: string;
    date: string;
    status: string;
    isCancelledDay?: boolean;
  }>,
  monthPrefix?: string,
  includeCurrentAbsence = true
): StudentAbsenceSummary {
  let presentDays = 0;
  let absentDays = 0;
  let lateDays = 0;
  let excusedDays = 0;

  for (const rec of attendance) {
    if (rec.recordType !== 'student' || rec.targetId !== studentId) continue;
    if (rec.isCancelledDay) continue;
    if (monthPrefix && !rec.date.startsWith(monthPrefix)) continue;
    if (rec.status === 'Present' || rec.status === 'Left Early') presentDays += 1;
    else if (rec.status === 'Absent') absentDays += 1;
    else if (rec.status === 'Late') lateDays += 1;
    else if (rec.status === 'Excused') excusedDays += 1;
  }

  if (includeCurrentAbsence) {
    absentDays += 1;
  }

  const totalRecorded = presentDays + absentDays + lateDays + excusedDays;
  const attendanceRate =
    totalRecorded > 0 ? Math.round(((presentDays + lateDays) / totalRecorded) * 100) : 0;

  return {
    presentDays,
    absentDays,
    lateDays,
    excusedDays,
    totalRecorded,
    attendanceRate,
  };
}

export function buildParentAbsenceWhatsAppMessage(params: {
  language: 'om' | 'ar' | 'en';
  studentName: string;
  studentCode?: string;
  guardianName?: string;
  halaqahName?: string;
  date: string;
  session: string;
  reason?: string;
  summary: StudentAbsenceSummary;
}): string {
  const studentLabel = params.studentCode
    ? `${params.studentName} (${params.studentCode})`
    : params.studentName;
  const halaqahLine = params.halaqahName || 'Al-Furqaan Halaqah';
  const noteText = params.reason?.trim() ? params.reason.trim() : '—';

  if (params.language === 'ar') {
    return [
      `السلام عليكم ورحمة الله وبركاته ${params.guardianName || 'ولي الأمر الكريم'}،`,
      `مركز الفرقان لتحفيظ القرآن الكريم — شيرو`,
      ``,
      `تقرير الغياب اليومي:`,
      `• الطالب/ة: ${studentLabel}`,
      `• الحلقة: ${halaqahLine}`,
      `• التاريخ والحصة: ${params.date} (${params.session})`,
      `• الملاحظة: ${noteText}`,
      ``,
      `ملخص الحضور الشهري:`,
      `• حضور: ${params.summary.presentDays} | غياب: ${params.summary.absentDays} | تأخير: ${params.summary.lateDays} | نسبة الانضباط: ${params.summary.attendanceRate}%`,
      ``,
      `يرجى التواصل مع إدارة المركز أو المعلم للمتابعة. جزاكم الله خيراً.`,
    ].join('\n');
  }

  if (params.language === 'en') {
    return [
      `Assalamu Alaikum ${params.guardianName || 'Dear Parent/Guardian'},`,
      `Al-Furqaan Qur'an Memorization Centre — Chiro`,
      ``,
      `Student Absence Summary Report:`,
      `• Student: ${studentLabel}`,
      `• Halaqah: ${halaqahLine}`,
      `• Date & Session: ${params.date} (${params.session})`,
      `• Note: ${noteText}`,
      ``,
      `Monthly Attendance Summary:`,
      `• Present: ${params.summary.presentDays} | Absent: ${params.summary.absentDays} | Late: ${params.summary.lateDays} | Attendance Rate: ${params.summary.attendanceRate}%`,
      ``,
      `Please contact the Markaz office or Mu'allim if this absence was planned. JazakumAllahu Khayran.`,
    ].join('\n');
  }

  return [
    `Assalaamu Alaykum Warahmatullaahi Wabarakaatuh ${params.guardianName || 'Maatii Kabajamoo'},`,
    `Giddu-Gala Hifzii Qur'aanaa Al-Furqaan — Chiro`,
    ``,
    `Gabaasa Hafuu Guyyaa (Absence Summary):`,
    `• Barataa: ${studentLabel}`,
    `• Halaqah: ${halaqahLine}`,
    `• Guyyaa fi Yeroo: ${params.date} (${params.session})`,
    `• Sababa / Yaadannoo: ${noteText}`,
    ``,
    `Cuunfaa Attendance Ji'aa:`,
    `• Argaman: ${params.summary.presentDays} | Hafan: ${params.summary.absentDays} | Turani: ${params.summary.lateDays} | Sadarkaa Attendance: ${params.summary.attendanceRate}%`,
    ``,
    `Maaloo sababa hafuu kanaaf bulchiinsa Markazaa ykn Mu'allima quunnamaa. Jazaakumullaahu Khayran.`,
  ].join('\n');
}

export interface DonationDistributionSlice {
  name: string;
  value: number;
  count: number;
  percent: number;
}

export interface DonationDistributionSummary {
  totalReceivedETB: number;
  totalPledgedETB: number;
  byMethod: DonationDistributionSlice[];
  byCampaign: Array<{
    name: string;
    receivedETB: number;
    pledgedETB: number;
    targetETB: number;
  }>;
}

export function aggregateDonationDistribution(
  donations: Array<{ campaignId?: string; campaignTitle?: string; amountETB: number; method: string }>,
  campaigns: Array<{ id: string; title: string; targetETB: number; raisedETB: number }>,
  pledges: Array<{ campaignId?: string; campaignTitle?: string; amountETB: number; status: string }>
): DonationDistributionSummary {
  const totalReceivedETB = donations.reduce((sum, d) => sum + (Number(d.amountETB) || 0), 0);
  const totalPledgedETB = pledges
    .filter((p) => p.status !== 'cancelled')
    .reduce((sum, p) => sum + (Number(p.amountETB) || 0), 0);

  const methodTotals = new Map<string, { value: number; count: number }>([
    ['cash', { value: 0, count: 0 }],
    ['bank', { value: 0, count: 0 }],
    ['mobile', { value: 0, count: 0 }],
  ]);

  for (const d of donations) {
    const key = d.method === 'cash' || d.method === 'bank' || d.method === 'mobile' ? d.method : 'cash';
    const cur = methodTotals.get(key) || { value: 0, count: 0 };
    cur.value += Number(d.amountETB) || 0;
    cur.count += 1;
    methodTotals.set(key, cur);
  }

  const byMethod: DonationDistributionSlice[] = Array.from(methodTotals.entries())
    .map(([key, item]) => ({
      name: key === 'cash' ? 'Cash' : key === 'bank' ? 'Bank Transfer' : 'Mobile Money',
      value: Number(item.value.toFixed(2)),
      count: item.count,
      percent: totalReceivedETB > 0 ? Math.round((item.value / totalReceivedETB) * 100) : 0,
    }))
    .filter((s) => s.value > 0);

  const campaignMap = new Map<
    string,
    { name: string; receivedETB: number; pledgedETB: number; targetETB: number }
  >();

  for (const c of campaigns) {
    campaignMap.set(c.id, {
      name: c.title.slice(0, 24),
      receivedETB: 0,
      pledgedETB: 0,
      targetETB: Number(c.targetETB) || 0,
    });
  }

  for (const d of donations) {
    const cid = d.campaignId || d.campaignTitle || 'general';
    const cur = campaignMap.get(cid) || {
      name: (d.campaignTitle || 'General Endowment').slice(0, 24),
      receivedETB: 0,
      pledgedETB: 0,
      targetETB: 0,
    };
    cur.receivedETB += Number(d.amountETB) || 0;
    campaignMap.set(cid, cur);
  }

  for (const p of pledges) {
    if (p.status === 'cancelled') continue;
    const cid = p.campaignId || p.campaignTitle || 'general';
    const cur = campaignMap.get(cid) || {
      name: (p.campaignTitle || 'General Endowment').slice(0, 24),
      receivedETB: 0,
      pledgedETB: 0,
      targetETB: 0,
    };
    cur.pledgedETB += Number(p.amountETB) || 0;
    campaignMap.set(cid, cur);
  }

  // Fallback to campaign.raisedETB when donations list hasn't captured historical campaign seeds
  for (const c of campaigns) {
    const cur = campaignMap.get(c.id);
    if (cur && cur.receivedETB === 0 && (Number(c.raisedETB) || 0) > 0) {
      cur.receivedETB = Number(c.raisedETB) || 0;
    }
  }

  return {
    totalReceivedETB: Number(totalReceivedETB.toFixed(2)),
    totalPledgedETB: Number(totalPledgedETB.toFixed(2)),
    byMethod,
    byCampaign: Array.from(campaignMap.values()),
  };
}

export interface AssetInventorySummary {
  totalRecords: number;
  totalUnits: number;
  totalValuationETB: number;
  maintenanceCount: number;
  damagedCount: number;
}

export function summarizeAssetInventory(
  assets: Array<{ quantity: number; unitValueETB: number; totalValueETB?: number; condition: string; status: string }>
): AssetInventorySummary {
  let totalUnits = 0;
  let totalValuationETB = 0;
  let maintenanceCount = 0;
  let damagedCount = 0;

  for (const a of assets) {
    const qty = Math.max(0, Number(a.quantity) || 0);
    const unitVal = Math.max(0, Number(a.unitValueETB) || 0);
    const totalVal =
      typeof a.totalValueETB === 'number' && Number.isFinite(a.totalValueETB)
        ? a.totalValueETB
        : qty * unitVal;
    totalUnits += qty;
    totalValuationETB += totalVal;
    if (a.status === 'maintenance') maintenanceCount += 1;
    if (a.condition === 'damaged' || a.condition === 'needs_repair') damagedCount += 1;
  }

  return {
    totalRecords: assets.length,
    totalUnits,
    totalValuationETB: Number(totalValuationETB.toFixed(2)),
    maintenanceCount,
    damagedCount,
  };
}

export interface StudentTranscriptSummary {
  juzCompleted: number;
  juzCompletionPct: number;
  totalHifzSessions: number;
  totalSabaqPages: number;
  mumtazCount: number;
  examCount: number;
  averageExamScore: number;
  overallGrade: string;
  presentDays: number;
  absentDays: number;
  lateDays: number;
  excusedDays: number;
  attendanceRate: number;
  examRows: Array<{
    date: string;
    examType: string;
    juzTested: string;
    score: number;
    maxScore: number;
    grade: string;
    status: string;
  }>;
  recentHifzRows: Array<{
    date: string;
    surah: string;
    sabaqRange: string;
    pages: number;
    sabqiJuz: string;
    manzilJuz: string;
    grade: string;
  }>;
}

export function buildStudentTranscriptSummary(
  student: { id: string; juzLevel: number },
  hifzLogs: Array<{
    studentId: string;
    date: string;
    currentSurah: string;
    sabaqRange: string;
    sabaqPages: number;
    sabqiJuz: string;
    manzilJuz: string;
    grade: string;
  }>,
  exams: Array<{
    studentId: string;
    examDate: string;
    examType: string;
    juzTested: string;
    totalScore: number;
    maximumScore: number;
    grade: string;
    approvalStatus: string;
    attendanceState?: string;
  }>,
  attendance: Array<{
    recordType: 'student' | 'staff';
    targetId: string;
    date?: string;
    status: string;
    isCancelledDay?: boolean;
  }>,
  cancelledDates: string[] = []
): StudentTranscriptSummary {
  const cancelledSet = new Set(cancelledDates);
  const stuLogs = hifzLogs
    .filter((l) => l.studentId === student.id)
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date));
  const stuExams = exams
    .filter((e) => e.studentId === student.id)
    .slice()
    .sort((a, b) => b.examDate.localeCompare(a.examDate));
  const stuAtt = attendance.filter(
    (a) =>
      a.recordType === 'student' &&
      a.targetId === student.id &&
      !a.isCancelledDay &&
      !(a.date && cancelledSet.has(a.date))
  );

  let presentDays = 0;
  let absentDays = 0;
  let lateDays = 0;
  let excusedDays = 0;
  for (const a of stuAtt) {
    if (a.status === 'Present' || a.status === 'Left Early') presentDays += 1;
    else if (a.status === 'Absent') absentDays += 1;
    else if (a.status === 'Late') lateDays += 1;
    else if (a.status === 'Excused') excusedDays += 1;
  }
  const attTotal = presentDays + absentDays + lateDays + excusedDays;
  const attendanceRate = attTotal > 0 ? Math.round(((presentDays + lateDays) / attTotal) * 100) : 100;

  const scoredExams = stuExams.filter(
    (e) => e.attendanceState !== 'absent' && e.attendanceState !== 'exempt'
  );
  const averageExamScore =
    scoredExams.length > 0
      ? Math.round(
          scoredExams.reduce((sum, e) => sum + (Number(e.totalScore) || 0), 0) / scoredExams.length
        )
      : 0;
  const overallGrade = scoredExams.length > 0 ? computeExamGrade(averageExamScore) : 'In Progress';
  const totalSabaqPages = Number(
    stuLogs.reduce((sum, l) => sum + (Number(l.sabaqPages) || 0), 0).toFixed(1)
  );
  const juzCompleted = Math.min(30, Math.max(0, Number(student.juzLevel) || 0));

  return {
    juzCompleted,
    juzCompletionPct: Math.round((juzCompleted / 30) * 100),
    totalHifzSessions: stuLogs.length,
    totalSabaqPages,
    mumtazCount: stuLogs.filter((l) => l.grade === 'Mumtaz').length,
    examCount: stuExams.length,
    averageExamScore,
    overallGrade,
    presentDays,
    absentDays,
    lateDays,
    excusedDays,
    attendanceRate,
    examRows: stuExams.map((e) => ({
      date: e.examDate,
      examType: e.examType,
      juzTested: e.juzTested,
      score: e.totalScore,
      maxScore: e.maximumScore || 100,
      grade: e.grade,
      status: e.approvalStatus,
    })),
    recentHifzRows: stuLogs.slice(0, 20).map((l) => ({
      date: l.date,
      surah: l.currentSurah,
      sabaqRange: l.sabaqRange,
      pages: l.sabaqPages,
      sabqiJuz: l.sabqiJuz,
      manzilJuz: l.manzilJuz,
      grade: l.grade,
    })),
  };
}

export function roundETB(value: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

export function hasDuplicateInvoice(
  invoices: Array<{ studentId: string; period: string; feeType?: string; status?: string }>,
  studentId: string,
  period: string,
  feeType = 'tuition'
): boolean {
  const normPeriod = period.trim().toLowerCase();
  const normType = (feeType || 'tuition').trim().toLowerCase();
  return invoices.some(
    (inv) =>
      inv.studentId === studentId &&
      inv.period.trim().toLowerCase() === normPeriod &&
      (inv.feeType || 'tuition').trim().toLowerCase() === normType
  );
}

export function recalculateInvoiceTotals(
  invoice: {
    id: string;
    amountDue: number;
    status: 'unpaid' | 'partial' | 'paid' | 'waived';
  },
  payments: Array<{
    invoiceId?: string;
    amountETB: number;
    reversalStatus: 'active' | 'reversed';
  }>
): {
  amountPaid: number;
  balance: number;
  status: 'unpaid' | 'partial' | 'paid' | 'waived';
} {
  const amountDue = Math.max(0, roundETB(invoice.amountDue));
  const totalActivePaid = roundETB(
    payments
      .filter((p) => p.invoiceId === invoice.id && p.reversalStatus === 'active')
      .reduce((sum, p) => sum + (Number(p.amountETB) || 0), 0)
  );
  if (invoice.status === 'waived' || amountDue === 0) {
    return {
      amountPaid: totalActivePaid,
      balance: 0,
      status: invoice.status === 'waived' ? 'waived' : 'paid',
    };
  }
  const balance = Math.max(0, roundETB(amountDue - totalActivePaid));
  const status: 'unpaid' | 'partial' | 'paid' =
    balance === 0 ? 'paid' : totalActivePaid > 0 ? 'partial' : 'unpaid';
  return {
    amountPaid: totalActivePaid,
    balance,
    status,
  };
}

function timeToMinutes(hhmm: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec((hhmm || '').trim());
  if (!m) return -1;
  return Number(m[1]) * 60 + Number(m[2]);
}

export interface TimetableConflict {
  conflictingHalaqahId: string;
  conflictingHalaqahName: string;
  conflictReason: 'teacher_double_booked' | 'classroom_double_booked';
  dayOfWeek: string;
  timeRange: string;
}

export function detectTimetableConflict(
  candidate: {
    halaqahId: string;
    muallimName: string;
    classroom: string;
    dayOfWeek: string;
    startTime: string;
    endTime: string;
  },
  allHalaqahs: Array<{
    id: string;
    name: string;
    muallimName: string;
    classroom: string;
    timetableSlots?: Array<{
      id: string;
      dayOfWeek: string;
      startTime: string;
      endTime: string;
      classroom?: string;
    }>;
  }>
): TimetableConflict | null {
  const cStart = timeToMinutes(candidate.startTime);
  const cEnd = timeToMinutes(candidate.endTime);
  if (cStart < 0 || cEnd <= cStart) return null;

  const normTeacher = candidate.muallimName.trim().toLowerCase();
  const normRoom = candidate.classroom.trim().toLowerCase();

  for (const h of allHalaqahs) {
    if (!h.timetableSlots || h.timetableSlots.length === 0) continue;
    const hTeacher = h.muallimName.trim().toLowerCase();
    for (const slot of h.timetableSlots) {
      if (slot.dayOfWeek !== candidate.dayOfWeek) continue;
      const sStart = timeToMinutes(slot.startTime);
      const sEnd = timeToMinutes(slot.endTime);
      if (sStart < 0 || sEnd <= sStart) continue;
      const overlaps = cStart < sEnd && sStart < cEnd;
      if (!overlaps) continue;

      const slotRoom = (slot.classroom || h.classroom || '').trim().toLowerCase();
      if (normTeacher && hTeacher === normTeacher && h.id !== candidate.halaqahId) {
        return {
          conflictingHalaqahId: h.id,
          conflictingHalaqahName: h.name,
          conflictReason: 'teacher_double_booked',
          dayOfWeek: slot.dayOfWeek,
          timeRange: `${slot.startTime}–${slot.endTime}`,
        };
      }
      if (normRoom && slotRoom === normRoom) {
        return {
          conflictingHalaqahId: h.id,
          conflictingHalaqahName: h.name,
          conflictReason: 'classroom_double_booked',
          dayOfWeek: slot.dayOfWeek,
          timeRange: `${slot.startTime}–${slot.endTime}`,
        };
      }
    }
  }
  return null;
}

export interface ResolvedStudentVisualAssets<TDoc = { documentType: string; imageDataUrl: string; uploadedAt: string; title: string }> {
  portraitDataUrl: string | null;
  portraitSource: 'id_card_a4' | 'profile_photo' | 'none';
  latestByType: {
    certificate?: TDoc;
    transcript?: TDoc;
    id_card?: TDoc;
    other?: TDoc;
  };
  allDocs: TDoc[];
}

export function resolveStudentVisualAssets<
  TDoc extends { studentId: string; documentType: string; imageDataUrl: string; uploadedAt: string; title: string }
>(
  student: { id: string; photoUrl?: string } | null | undefined,
  studentDocuments: TDoc[]
): ResolvedStudentVisualAssets<TDoc> {
  if (!student) {
    return { portraitDataUrl: null, portraitSource: 'none', latestByType: {}, allDocs: [] };
  }
  const docs = studentDocuments
    .filter((d) => d.studentId === student.id)
    .slice()
    .sort((a, b) => (b.uploadedAt || '').localeCompare(a.uploadedAt || ''));

  const latestByType: ResolvedStudentVisualAssets<TDoc>['latestByType'] = {};
  for (const d of docs) {
    if (d.documentType === 'certificate' && !latestByType.certificate) latestByType.certificate = d;
    else if (d.documentType === 'transcript' && !latestByType.transcript) latestByType.transcript = d;
    else if (d.documentType === 'id_card' && !latestByType.id_card) latestByType.id_card = d;
    else if (d.documentType === 'other' && !latestByType.other) latestByType.other = d;
  }

  const profilePhoto = student.photoUrl?.trim() || '';
  const idCardPhoto = latestByType.id_card?.imageDataUrl?.trim() || '';
  if (profilePhoto) {
    return {
      portraitDataUrl: profilePhoto,
      portraitSource: 'profile_photo',
      latestByType,
      allDocs: docs,
    };
  }
  if (idCardPhoto) {
    return {
      portraitDataUrl: idCardPhoto,
      portraitSource: 'id_card_a4',
      latestByType,
      allDocs: docs,
    };
  }
  return {
    portraitDataUrl: null,
    portraitSource: 'none',
    latestByType,
    allDocs: docs,
  };
}

export interface StudentFinancialStatement {
  totalOriginalBilledETB: number;
  totalWaivedETB: number;
  totalNetDueETB: number;
  totalPaidETB: number;
  outstandingBalanceETB: number;
  overdueInvoicesCount: number;
  invoicesCount: number;
  paymentsCount: number;
}

export function buildStudentFinancialStatement(
  studentId: string,
  invoices: Array<{
    studentId: string;
    originalAmount?: number;
    waiverAmount?: number;
    amountDue: number;
    amountPaid: number;
    balance: number;
    status: string;
    dueDate: string;
  }>,
  payments: Array<{
    studentId: string;
    amountETB: number;
    reversalStatus: string;
  }>,
  todayISO: string
): StudentFinancialStatement {
  const stuInvoices = invoices.filter((i) => i.studentId === studentId);
  const stuActivePayments = payments.filter(
    (p) => p.studentId === studentId && p.reversalStatus === 'active'
  );
  const totalNetDueETB = roundETB(stuInvoices.reduce((s, i) => s + (Number(i.amountDue) || 0), 0));
  const totalWaivedETB = roundETB(
    stuInvoices.reduce((s, i) => s + (Number(i.waiverAmount) || (i.status === 'waived' ? Number(i.originalAmount || i.amountDue) : 0)), 0)
  );
  const totalOriginalBilledETB = roundETB(
    stuInvoices.reduce((s, i) => s + (Number(i.originalAmount ?? i.amountDue) || 0), 0)
  );
  const totalPaidETB = roundETB(
    stuActivePayments.reduce((s, p) => s + (Number(p.amountETB) || 0), 0)
  );
  const outstandingBalanceETB = roundETB(
    stuInvoices.reduce((s, i) => s + (i.status === 'waived' ? 0 : Number(i.balance) || 0), 0)
  );
  const overdueInvoicesCount = stuInvoices.filter(
    (i) => i.status !== 'paid' && i.status !== 'waived' && i.balance > 0 && i.dueDate < todayISO
  ).length;

  return {
    totalOriginalBilledETB,
    totalWaivedETB,
    totalNetDueETB,
    totalPaidETB,
    outstandingBalanceETB,
    overdueInvoicesCount,
    invoicesCount: stuInvoices.length,
    paymentsCount: stuActivePayments.length,
  };
}

export interface DashboardSummaryCardsData {
  totalStudentsEnrolled: number;
  activeStudentsCount: number;
  graduatedStudentsCount: number;
  activeHalaqahs: number;
  totalHalaqahs: number;
  totalHalaqahCapacity: number;
  attendanceTodayRate: number;
  attendanceTodayPresent: number;
  attendanceTodayTotal: number;
}

export function computeDashboardSummaryCards(
  students: Array<{ status?: string }>,
  halaqahs: Array<{ active?: boolean; capacity?: number }>,
  attendance: Array<{
    recordType?: string;
    date?: string;
    status?: string;
    isCancelledDay?: boolean;
  }>,
  todayISO: string,
  cancelledDates: string[] = []
): DashboardSummaryCardsData {
  const totalStudentsEnrolled = students.length;
  const activeStudentsCount = students.filter((s) => s.status === 'active').length;
  const graduatedStudentsCount = students.filter((s) => s.status === 'graduated').length;

  const activeHalaqahList = halaqahs.filter((h) => h.active !== false);
  const activeHalaqahs = activeHalaqahList.length;
  const totalHalaqahs = halaqahs.length;
  const totalHalaqahCapacity = activeHalaqahList.reduce(
    (sum, h) => sum + (Number(h.capacity) || 0),
    0
  );

  const cancelledSet = new Set(cancelledDates);
  const todayAtt = attendance.filter(
    (a) =>
      a.recordType === 'student' &&
      a.date === todayISO &&
      !a.isCancelledDay &&
      !(a.date && cancelledSet.has(a.date))
  );
  const attendanceTodayPresent = todayAtt.filter(
    (a) => a.status === 'Present' || a.status === 'Late' || a.status === 'Left Early'
  ).length;
  const attendanceTodayTotal = todayAtt.length;
  const attendanceTodayRate =
    attendanceTodayTotal > 0
      ? Math.round((attendanceTodayPresent / attendanceTodayTotal) * 100)
      : 0;

  return {
    totalStudentsEnrolled,
    activeStudentsCount,
    graduatedStudentsCount,
    activeHalaqahs,
    totalHalaqahs,
    totalHalaqahCapacity,
    attendanceTodayRate,
    attendanceTodayPresent,
    attendanceTodayTotal,
  };
}

export function filterStaffDirectory<
  T extends {
    fullName: string;
    role: string;
    staffCode?: string;
    phone?: string;
    email?: string;
    teachingSubjects?: string;
  }
>(staff: T[], searchQuery: string, roleFilter = 'all'): T[] {
  const q = searchQuery.trim().toLowerCase();
  return staff
    .filter((member) => {
      if (roleFilter !== 'all' && member.role !== roleFilter) return false;
      if (!q) return true;
      return (
        member.fullName.toLowerCase().includes(q) ||
        (member.staffCode || '').toLowerCase().includes(q) ||
        (member.phone || '').toLowerCase().includes(q) ||
        (member.email || '').toLowerCase().includes(q) ||
        (member.teachingSubjects || '').toLowerCase().includes(q)
      );
    })
    .slice()
    .sort((a, b) => a.fullName.localeCompare(b.fullName));
}

export interface StaffAttendancePerformanceRow {
  staffId: string;
  staffCode: string;
  fullName: string;
  role: string;
  branchCode: string;
  employmentStatus: string;
  totalLogs: number;
  presentCount: number;
  lateCount: number;
  absentCount: number;
  excusedCount: number;
  leftEarlyCount: number;
  attendanceRate: number;
  latestDate: string;
  latestStatus: string;
  latestSignInTime: string;
  latestSignOutTime: string;
  evaluationCount: number;
  avgLessonPrep: number;
  avgTeachingMethod: number;
  avgStudentTracking: number;
  avgPunctuality: number;
  avgTotalScore: number;
  latestEvalDate: string;
}

export interface StaffAttendanceDailyTrendRow {
  date: string;
  totalLogs: number;
  presentCount: number;
  lateCount: number;
  absentCount: number;
  excusedCount: number;
  leftEarlyCount: number;
  attendanceRate: number;
}

export interface StaffAttendancePerformanceAnalytics {
  summary: {
    totalStaff: number;
    activeStaff: number;
    totalAttendanceLogs: number;
    presentCount: number;
    lateCount: number;
    absentCount: number;
    excusedCount: number;
    leftEarlyCount: number;
    overallAttendanceRate: number;
    totalEvaluations: number;
    averageEvaluationScore: number;
  };
  staffRows: StaffAttendancePerformanceRow[];
  dailyTrends: StaffAttendanceDailyTrendRow[];
  recentEvaluations: Array<{
    date: string;
    staffCode: string;
    staffName: string;
    evaluatorName: string;
    totalScore: number;
    improvementAction: string;
    notes: string;
  }>;
}

export function computeStaffAttendanceAndPerformanceTrends(params: {
  staff: Array<{
    id: string;
    staffCode: string;
    fullName: string;
    role: string;
    branchCode?: string;
    employmentStatus?: string;
  }>;
  attendance: Array<{
    recordType: 'student' | 'staff';
    targetId: string;
    targetName?: string;
    targetCode?: string;
    date: string;
    status: string;
    signInTime?: string;
    signOutTime?: string;
    isCancelledDay?: boolean;
  }>;
  teacherEvaluations: Array<{
    staffId: string;
    staffCode: string;
    staffName: string;
    date: string;
    lessonPrepScore: number;
    teachingMethodScore: number;
    studentTrackingScore: number;
    punctualityScore: number;
    totalScore: number;
    evaluatorName: string;
    improvementAction?: string;
    notes?: string;
  }>;
  dateFrom?: string;
  dateTo?: string;
}): StaffAttendancePerformanceAnalytics {
  const { staff, attendance, teacherEvaluations, dateFrom, dateTo } = params;

  const staffAtt = attendance.filter((a) => {
    if (a.recordType !== 'staff' || a.isCancelledDay) return false;
    if (dateFrom && a.date < dateFrom) return false;
    if (dateTo && a.date > dateTo) return false;
    return true;
  });

  const filteredEvals = teacherEvaluations.filter((ev) => {
    if (dateFrom && ev.date < dateFrom) return false;
    if (dateTo && ev.date > dateTo) return false;
    return true;
  });

  const staffRows: StaffAttendancePerformanceRow[] = staff
    .map((member) => {
      const logs = staffAtt
        .filter((a) => a.targetId === member.id || (a.targetCode && a.targetCode === member.staffCode))
        .slice()
        .sort((a, b) => b.date.localeCompare(a.date));

      let presentCount = 0;
      let lateCount = 0;
      let absentCount = 0;
      let excusedCount = 0;
      let leftEarlyCount = 0;

      for (const l of logs) {
        if (l.status === 'Present') presentCount += 1;
        else if (l.status === 'Late') lateCount += 1;
        else if (l.status === 'Absent') absentCount += 1;
        else if (l.status === 'Excused') excusedCount += 1;
        else if (l.status === 'Left Early') leftEarlyCount += 1;
      }

      const attendedCount = presentCount + lateCount + leftEarlyCount;
      const attendanceRate =
        logs.length > 0 ? Math.round((attendedCount / logs.length) * 100) : 0;

      const evals = filteredEvals
        .filter((ev) => ev.staffId === member.id || (ev.staffCode && ev.staffCode === member.staffCode))
        .slice()
        .sort((a, b) => b.date.localeCompare(a.date));

      const round1 = (val: number) => Math.round(val * 10) / 10;
      const evalLen = evals.length;
      const avgLessonPrep =
        evalLen > 0
          ? round1(evals.reduce((s, e) => s + (Number(e.lessonPrepScore) || 0), 0) / evalLen)
          : 0;
      const avgTeachingMethod =
        evalLen > 0
          ? round1(evals.reduce((s, e) => s + (Number(e.teachingMethodScore) || 0), 0) / evalLen)
          : 0;
      const avgStudentTracking =
        evalLen > 0
          ? round1(evals.reduce((s, e) => s + (Number(e.studentTrackingScore) || 0), 0) / evalLen)
          : 0;
      const avgPunctuality =
        evalLen > 0
          ? round1(evals.reduce((s, e) => s + (Number(e.punctualityScore) || 0), 0) / evalLen)
          : 0;
      const avgTotalScore =
        evalLen > 0
          ? round1(evals.reduce((s, e) => s + (Number(e.totalScore) || 0), 0) / evalLen)
          : 0;

      const latestLog = logs[0];
      return {
        staffId: member.id,
        staffCode: member.staffCode,
        fullName: member.fullName,
        role: member.role,
        branchCode: member.branchCode || '-',
        employmentStatus: member.employmentStatus || 'active',
        totalLogs: logs.length,
        presentCount,
        lateCount,
        absentCount,
        excusedCount,
        leftEarlyCount,
        attendanceRate,
        latestDate: latestLog?.date || '-',
        latestStatus: latestLog?.status || '-',
        latestSignInTime: latestLog?.signInTime || '-',
        latestSignOutTime: latestLog?.signOutTime || '-',
        evaluationCount: evalLen,
        avgLessonPrep,
        avgTeachingMethod,
        avgStudentTracking,
        avgPunctuality,
        avgTotalScore,
        latestEvalDate: evals[0]?.date || '-',
      };
    })
    .sort((a, b) => a.fullName.localeCompare(b.fullName));

  // Chronological daily trend aggregation
  const dateMap = new Map<
    string,
    {
      totalLogs: number;
      presentCount: number;
      lateCount: number;
      absentCount: number;
      excusedCount: number;
      leftEarlyCount: number;
    }
  >();

  for (const log of staffAtt) {
    const cur = dateMap.get(log.date) || {
      totalLogs: 0,
      presentCount: 0,
      lateCount: 0,
      absentCount: 0,
      excusedCount: 0,
      leftEarlyCount: 0,
    };
    cur.totalLogs += 1;
    if (log.status === 'Present') cur.presentCount += 1;
    else if (log.status === 'Late') cur.lateCount += 1;
    else if (log.status === 'Absent') cur.absentCount += 1;
    else if (log.status === 'Excused') cur.excusedCount += 1;
    else if (log.status === 'Left Early') cur.leftEarlyCount += 1;
    dateMap.set(log.date, cur);
  }

  const dailyTrends: StaffAttendanceDailyTrendRow[] = Array.from(dateMap.entries())
    .sort(([d1], [d2]) => d2.localeCompare(d1))
    .map(([date, counts]) => {
      const attended = counts.presentCount + counts.lateCount + counts.leftEarlyCount;
      return {
        date,
        ...counts,
        attendanceRate:
          counts.totalLogs > 0 ? Math.round((attended / counts.totalLogs) * 100) : 0,
      };
    });

  const presentCount = staffAtt.filter((a) => a.status === 'Present').length;
  const lateCount = staffAtt.filter((a) => a.status === 'Late').length;
  const absentCount = staffAtt.filter((a) => a.status === 'Absent').length;
  const excusedCount = staffAtt.filter((a) => a.status === 'Excused').length;
  const leftEarlyCount = staffAtt.filter((a) => a.status === 'Left Early').length;
  const totalAttended = presentCount + lateCount + leftEarlyCount;
  const overallAttendanceRate =
    staffAtt.length > 0 ? Math.round((totalAttended / staffAtt.length) * 100) : 0;

  const averageEvaluationScore =
    filteredEvals.length > 0
      ? Math.round(
          (filteredEvals.reduce((sum, ev) => sum + (Number(ev.totalScore) || 0), 0) /
            filteredEvals.length) *
            10
        ) / 10
      : 0;

  const recentEvaluations = filteredEvals
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 25)
    .map((ev) => ({
      date: ev.date,
      staffCode: ev.staffCode,
      staffName: ev.staffName,
      evaluatorName: ev.evaluatorName,
      totalScore: ev.totalScore,
      improvementAction: ev.improvementAction || '-',
      notes: ev.notes || '-',
    }));

  return {
    summary: {
      totalStaff: staff.length,
      activeStaff: staff.filter((s) => s.employmentStatus === 'active').length,
      totalAttendanceLogs: staffAtt.length,
      presentCount,
      lateCount,
      absentCount,
      excusedCount,
      leftEarlyCount,
      overallAttendanceRate,
      totalEvaluations: filteredEvals.length,
      averageEvaluationScore,
    },
    staffRows,
    dailyTrends,
    recentEvaluations,
  };
}

export type AttendancePeriodWindow = '14d' | '30d' | 'academic_period';

export interface AcademicAttendanceTrendPoint {
  key: string;
  label: string;
  present: number;
  late: number;
  excused: number;
  absent: number;
  total: number;
  attendanceRate: number;
  attendanceRatePlot: number | null;
}

export interface AcademicPeriodAttendanceSummary {
  windowMode: AttendancePeriodWindow;
  series: AcademicAttendanceTrendPoint[];
  overallAttendanceRate: number;
  totalPresent: number;
  totalLate: number;
  totalExcused: number;
  totalAbsent: number;
  totalRecords: number;
  activeDaysCount: number;
}

export function buildAcademicPeriodAttendanceTrends(params: {
  attendance: Array<{
    date: string;
    recordType: 'student' | 'staff';
    status: string;
    isCancelledDay?: boolean;
  }>;
  referenceDateISO: string;
  windowMode: AttendancePeriodWindow;
  cancelledDates?: string[];
  academicYearStartISO?: string;
}): AcademicPeriodAttendanceSummary {
  const {
    attendance,
    referenceDateISO,
    windowMode,
    cancelledDates = [],
    academicYearStartISO,
  } = params;
  const cancelledSet = new Set(cancelledDates);

  const validStudentAtt = attendance.filter(
    (rec) =>
      rec.recordType === 'student' &&
      /^\d{4}-\d{2}-\d{2}$/.test(rec.date || '') &&
      !rec.isCancelledDay &&
      !cancelledSet.has(rec.date) &&
      (!academicYearStartISO || windowMode !== 'academic_period' || rec.date >= academicYearStartISO)
  );

  const countByDate = new Map<
    string,
    { present: number; late: number; excused: number; absent: number }
  >();

  for (const rec of validStudentAtt) {
    const cur = countByDate.get(rec.date) || {
      present: 0,
      late: 0,
      excused: 0,
      absent: 0,
    };
    if (rec.status === 'Present' || rec.status === 'Left Early') cur.present += 1;
    else if (rec.status === 'Late') cur.late += 1;
    else if (rec.status === 'Excused') cur.excused += 1;
    else if (rec.status === 'Absent') cur.absent += 1;
    countByDate.set(rec.date, cur);
  }

  let series: AcademicAttendanceTrendPoint[] = [];

  if (windowMode === '14d' || windowMode === '30d') {
    const days = windowMode === '14d' ? 14 : 30;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((referenceDateISO || '').trim());
    const anchorUtc = match
      ? Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
      : Date.now();

    for (let offset = days - 1; offset >= 0; offset--) {
      const dateStr = new Date(anchorUtc - offset * 86_400_000).toISOString().slice(0, 10);
      const b = countByDate.get(dateStr) || {
        present: 0,
        late: 0,
        excused: 0,
        absent: 0,
      };
      const total = b.present + b.late + b.excused + b.absent;
      const rate = total > 0 ? Math.round(((b.present + b.late) / total) * 100) : 0;
      series.push({
        key: dateStr,
        label: dateStr.slice(5),
        present: b.present,
        late: b.late,
        excused: b.excused,
        absent: b.absent,
        total,
        attendanceRate: rate,
        attendanceRatePlot: total > 0 ? rate : null,
      });
    }
  } else {
    const sortedDates = Array.from(countByDate.keys()).sort((a, b) => a.localeCompare(b));
    if (sortedDates.length === 0) {
      return buildAcademicPeriodAttendanceTrends({
        attendance,
        referenceDateISO,
        windowMode: '30d',
        cancelledDates,
      });
    }

    if (sortedDates.length > 45) {
      // Aggregate into weekly Monday-start buckets for clean readability across a full academic year
      const weekMap = new Map<
        string,
        { present: number; late: number; excused: number; absent: number }
      >();
      for (const dateStr of sortedDates) {
        const dt = new Date(`${dateStr}T00:00:00Z`);
        const day = dt.getUTCDay();
        const diffToMon = (day + 6) % 7;
        const monDt = new Date(dt.getTime() - diffToMon * 86_400_000);
        const weekKey = monDt.toISOString().slice(0, 10);
        const b = countByDate.get(dateStr)!;
        const cur = weekMap.get(weekKey) || { present: 0, late: 0, excused: 0, absent: 0 };
        cur.present += b.present;
        cur.late += b.late;
        cur.excused += b.excused;
        cur.absent += b.absent;
        weekMap.set(weekKey, cur);
      }
      series = Array.from(weekMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([weekKey, b]) => {
          const total = b.present + b.late + b.excused + b.absent;
          const rate = total > 0 ? Math.round(((b.present + b.late) / total) * 100) : 0;
          return {
            key: weekKey,
            label: `Wk ${weekKey.slice(5)}`,
            ...b,
            total,
            attendanceRate: rate,
            attendanceRatePlot: total > 0 ? rate : null,
          };
        });
    } else {
      series = sortedDates.map((dateStr) => {
        const b = countByDate.get(dateStr)!;
        const total = b.present + b.late + b.excused + b.absent;
        const rate = total > 0 ? Math.round(((b.present + b.late) / total) * 100) : 0;
        return {
          key: dateStr,
          label: dateStr.slice(5),
          ...b,
          total,
          attendanceRate: rate,
          attendanceRatePlot: total > 0 ? rate : null,
        };
      });
    }
  }

  const totalPresent = series.reduce((s, p) => s + p.present, 0);
  const totalLate = series.reduce((s, p) => s + p.late, 0);
  const totalExcused = series.reduce((s, p) => s + p.excused, 0);
  const totalAbsent = series.reduce((s, p) => s + p.absent, 0);
  const totalRecords = totalPresent + totalLate + totalExcused + totalAbsent;
  const overallAttendanceRate =
    totalRecords > 0 ? Math.round(((totalPresent + totalLate) / totalRecords) * 100) : 0;
  const activeDaysCount = series.filter((p) => p.total > 0).length;

  return {
    windowMode,
    series,
    overallAttendanceRate,
    totalPresent,
    totalLate,
    totalExcused,
    totalAbsent,
    totalRecords,
    activeDaysCount,
  };
}

export interface HifzJuzMilestoneBucket {
  bucket: string;
  studentsCount: number;
  achievedGoalsCount: number;
  activeGoalsCount: number;
  sabaqPages: number;
}

export interface HifzTrackMilestonePoint {
  trackKey: string;
  label: string;
  studentsCount: number;
  avgJuz: number;
  sabaqPages: number;
}

export interface StudentHifzMilestonesSummary {
  academicYear: string;
  totalMonitoredStudents: number;
  haafizCount: number;
  advancedJuzCount: number;
  averageJuzLevel: number;
  achievedGoalsCount: number;
  activeGoalsCount: number;
  goalCompletionRate: number;
  totalPeriodSabaqPages: number;
  totalPeriodHifzLogs: number;
  juzBuckets: HifzJuzMilestoneBucket[];
  trackMilestones: HifzTrackMilestonePoint[];
}

export function buildStudentHifzMilestones(params: {
  students: Array<{
    id: string;
    status?: string;
    juzLevel?: number;
    track?: string;
  }>;
  hifzLogs: Array<{
    studentId: string;
    date?: string;
    sabaqPages?: number;
  }>;
  hifzGoals: Array<{
    studentId: string;
    date?: string;
    status?: string;
  }>;
  academicYear?: string;
}): StudentHifzMilestonesSummary {
  const { students, hifzLogs, hifzGoals, academicYear = '' } = params;
  const yearTokens: string[] = academicYear.match(/\d{4}/g) ?? [];
  const matchesAcademicYear = (dateStr?: string): boolean => {
    if (!yearTokens.length || !dateStr) return true;
    const prefix = dateStr.slice(0, 4);
    return yearTokens.includes(prefix);
  };

  const monitored = students.filter(
    (s) => s.status !== 'withdrawn' && s.status !== 'transferred'
  );

  const bucketDefs: Array<{ label: string; min: number; max: number }> = [
    { label: '0–5 Juz', min: 0, max: 5 },
    { label: '6–10 Juz', min: 6, max: 10 },
    { label: '11–15 Juz', min: 11, max: 15 },
    { label: '16–20 Juz', min: 16, max: 20 },
    { label: '21–25 Juz', min: 21, max: 25 },
    { label: '26–29 Juz', min: 26, max: 29 },
    { label: '30 Juz', min: 30, max: 99 },
  ];

  const getBucketIdx = (juzRaw?: number): number => {
    const j = Math.max(0, Math.min(30, Number(juzRaw) || 0));
    const idx = bucketDefs.findIndex((b) => j >= b.min && j <= b.max);
    return idx >= 0 ? idx : 0;
  };

  const studentBucketMap = new Map<string, number>();
  const studentTrackMap = new Map<string, string>();
  const buckets: HifzJuzMilestoneBucket[] = bucketDefs.map((b) => ({
    bucket: b.label,
    studentsCount: 0,
    achievedGoalsCount: 0,
    activeGoalsCount: 0,
    sabaqPages: 0,
  }));

  for (const stu of monitored) {
    const bIdx = getBucketIdx(stu.juzLevel);
    studentBucketMap.set(stu.id, bIdx);
    studentTrackMap.set(stu.id, stu.track || 'full_hifz');
    buckets[bIdx].studentsCount += 1;
  }

  const periodLogs = hifzLogs.filter((l) => matchesAcademicYear(l.date));
  const periodGoals = hifzGoals.filter((g) => matchesAcademicYear(g.date));

  const pagesByTrack = new Map<string, number>();
  let totalPeriodSabaqPages = 0;

  for (const log of periodLogs) {
    const pages = Math.max(0, Number(log.sabaqPages) || 0);
    totalPeriodSabaqPages += pages;
    const bIdx = studentBucketMap.get(log.studentId);
    if (bIdx !== undefined) {
      buckets[bIdx].sabaqPages = Number((buckets[bIdx].sabaqPages + pages).toFixed(1));
    }
    const trk = studentTrackMap.get(log.studentId);
    if (trk) {
      pagesByTrack.set(trk, Number(((pagesByTrack.get(trk) || 0) + pages).toFixed(1)));
    }
  }

  let achievedGoalsCount = 0;
  let activeGoalsCount = 0;

  for (const goal of periodGoals) {
    const bIdx = studentBucketMap.get(goal.studentId);
    if (goal.status === 'achieved') {
      achievedGoalsCount += 1;
      if (bIdx !== undefined) buckets[bIdx].achievedGoalsCount += 1;
    } else {
      activeGoalsCount += 1;
      if (bIdx !== undefined) buckets[bIdx].activeGoalsCount += 1;
    }
  }

  const haafizCount = monitored.filter(
    (s) => (Number(s.juzLevel) || 0) >= 30 || s.status === 'graduated'
  ).length;
  const advancedJuzCount = monitored.filter((s) => (Number(s.juzLevel) || 0) >= 15).length;
  const averageJuzLevel =
    monitored.length > 0
      ? Math.round(
          (monitored.reduce((sum, s) => sum + Math.max(0, Number(s.juzLevel) || 0), 0) /
            monitored.length) *
            10
        ) / 10
      : 0;
  const totalGoals = achievedGoalsCount + activeGoalsCount;
  const goalCompletionRate =
    totalGoals > 0 ? Math.round((achievedGoalsCount / totalGoals) * 100) : 0;

  const trackLabels: Array<{ key: string; label: string }> = [
    { key: 'full_hifz', label: 'Full Hifz' },
    { key: 'part_time_hifz', label: 'Part-Time' },
    { key: 'nazirah_tajweed', label: 'Nazirah' },
    { key: 'islamic_studies', label: 'Islamic Studies' },
  ];

  const trackMilestones: HifzTrackMilestonePoint[] = trackLabels.map((tr) => {
    const list = monitored.filter((s) => s.track === tr.key);
    const avgJuz =
      list.length > 0
        ? Math.round(
            (list.reduce((sum, s) => sum + Math.max(0, Number(s.juzLevel) || 0), 0) / list.length) *
              10
          ) / 10
        : 0;
    return {
      trackKey: tr.key,
      label: tr.label,
      studentsCount: list.length,
      avgJuz,
      sabaqPages: pagesByTrack.get(tr.key) || 0,
    };
  });

  return {
    academicYear: academicYear || 'Current Period',
    totalMonitoredStudents: monitored.length,
    haafizCount,
    advancedJuzCount,
    averageJuzLevel,
    achievedGoalsCount,
    activeGoalsCount,
    goalCompletionRate,
    totalPeriodSabaqPages: Number(totalPeriodSabaqPages.toFixed(1)),
    totalPeriodHifzLogs: periodLogs.length,
    juzBuckets: buckets,
    trackMilestones,
  };
}

export interface OfficialDameeItem {
  id: string;
  code: string;
  name: string;
  deliveryMode: 'In person' | 'Online' | 'Idilee' | 'Idilee & Online';
  locationNote: string;
}

export const OFFICIAL_DAMEE_BARNOOTAA: OfficialDameeItem[] = [
  {
    id: 'br-d01',
    code: 'D01',
    name: 'Damee Masjiid-Annuur',
    deliveryMode: 'In person',
    locationNote: 'Chiro · Masjiid-Annuur (In person)',
  },
  {
    id: 'br-d02',
    code: 'D02',
    name: "Damee Tadriisul-Qur'aan",
    deliveryMode: 'In person',
    locationNote: "Chiro · Tadriisul-Qur'aan (In person)",
  },
  {
    id: 'br-d03',
    code: 'D03',
    name: 'Damee Masjiidul-Hayaat',
    deliveryMode: 'In person',
    locationNote: 'Chiro · Masjiidul-Hayaat (In person)',
  },
  {
    id: 'br-d04',
    code: 'D04',
    name: 'Damee Masjiid-Assalaam',
    deliveryMode: 'In person',
    locationNote: 'Chiro · Masjiid-Assalaam (In person)',
  },
  {
    id: 'br-d05',
    code: 'D05',
    name: 'Damee Al-Furqaan Academy',
    deliveryMode: 'Online',
    locationNote: 'Online · Al-Furqaan Academy',
  },
  {
    id: 'br-d06',
    code: 'D06',
    name: 'Damee Al-Furqaan Halaqaa',
    deliveryMode: 'Online',
    locationNote: 'Online · Al-Furqaan Halaqaa',
  },
];

export const OFFICIAL_SAGANTAA_BARNOOTAA: string[] = [
  'HIFZII QURAANAA',
  "MURAAJA'AA",
  'TAJWIIDA/TALQIINA',
  'JAZARII',
  'TUHFAA',
  'FIQHII',
  'SIIRAA',
  "QUR'AANA IJAAN",
  'USUULA',
  'BULUUGA',
  'RIYAADA',
  'TAFSIIRA',
  'AQIIDAA',
];

export function generateKoodiiDameeFromSelections(
  selectedInputs: string[],
  availableBranches: Array<{ code: string; name: string }> = OFFICIAL_DAMEE_BARNOOTAA
): { branchCodes: string[]; branchNames: string[]; koodiiDamee: string } {
  const codeSet = new Set<string>();
  const lookup = new Map<string, { code: string; name: string }>();

  for (const br of availableBranches) {
    const c = br.code.trim().toUpperCase();
    const n = br.name.trim();
    if (!c) continue;
    lookup.set(c, { code: c, name: n });
    lookup.set(n.toLowerCase(), { code: c, name: n });
  }

  for (const raw of selectedInputs) {
    const tokens = String(raw || '')
      .split(/[,;|/]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    for (const token of tokens) {
      const upper = token.toUpperCase();
      if (lookup.has(upper)) {
        codeSet.add(lookup.get(upper)!.code);
        continue;
      }
      const lower = token.toLowerCase();
      if (lookup.has(lower)) {
        codeSet.add(lookup.get(lower)!.code);
        continue;
      }
      // Match tokens like "D01 — Damee Masjiid-Annuur"
      const codePrefixMatch = upper.match(/^(D\d{2})\b/);
      if (codePrefixMatch) {
        codeSet.add(codePrefixMatch[1]);
        continue;
      }
      // Match partial branch name or raw code
      const matched = availableBranches.find(
        (b) =>
          b.code.toUpperCase() === upper ||
          b.name.toLowerCase() === lower ||
          lower.includes(b.name.toLowerCase())
      );
      if (matched) {
        codeSet.add(matched.code.trim().toUpperCase());
      } else if (/^[A-Z0-9_-]{1,16}$/i.test(token)) {
        codeSet.add(upper);
      }
    }
  }

  const branchCodes = Array.from(codeSet).sort((a, b) => a.localeCompare(b));
  const branchNames = branchCodes.map((c) => lookup.get(c)?.name || c);
  return {
    branchCodes,
    branchNames,
    koodiiDamee: branchCodes.join(', '),
  };
}

export function matchesBranchCode(
  recordBranchCode?: string,
  recordBranchCodes?: string[],
  targetCode?: string
): boolean {
  const target = (targetCode || '').trim().toUpperCase();
  if (!target) return false;
  if (Array.isArray(recordBranchCodes)) {
    if (recordBranchCodes.some((c) => c.trim().toUpperCase() === target)) return true;
  }
  const raw = (recordBranchCode || '').trim();
  if (!raw) return false;
  return raw
    .split(/[,;|/]+/)
    .map((part) => part.trim().toUpperCase())
    .some((part) => part === target || part.startsWith(`${target} `));
}

export interface EarlyWarningPredictionItem {
  studentId: string;
  studentCode: string;
  studentName: string;
  halaqahGroup: string;
  riskLevel: 'high' | 'moderate';
  riskScore: number;
  attendanceRate: number;
  absenceCount: number;
  revisionFlagsCount: number;
  reasons: string[];
  recommendedAction: string;
}

export function computeAtRiskPredictions(
  students: Array<{
    id: string;
    code: string;
    fullName: string;
    halaqahGroup?: string;
    status: string;
  }>,
  attendance: Array<{
    recordType: 'student' | 'staff';
    targetId: string;
    status: string;
    isCancelledDay?: boolean;
  }>,
  hifzLogs: Array<{
    studentId: string;
    grade: string;
  }>
): EarlyWarningPredictionItem[] {
  const activeStudents = students.filter((s) => s.status === 'active');
  const results: EarlyWarningPredictionItem[] = [];

  for (const stu of activeStudents) {
    const stuAtt = attendance.filter(
      (a) => a.recordType === 'student' && a.targetId === stu.id && !a.isCancelledDay
    );
    const presentOrLate = stuAtt.filter(
      (a) => a.status === 'Present' || a.status === 'Late' || a.status === 'Left Early'
    ).length;
    const absenceCount = stuAtt.filter((a) => a.status === 'Absent').length;
    const attendanceRate =
      stuAtt.length > 0 ? Math.round((presentOrLate / stuAtt.length) * 100) : 100;

    const stuLogs = hifzLogs.filter((l) => l.studentId === stu.id);
    const revisionFlagsCount = stuLogs.filter((l) => l.grade === 'Needs Revision').length;

    const reasons: string[] = [];
    let riskScore = 0;

    if (stuAtt.length >= 2 && attendanceRate < 75) {
      riskScore += 50;
      reasons.push(`Attendance dropped to ${attendanceRate}% (${absenceCount} absence(s))`);
    } else if (absenceCount >= 2) {
      riskScore += 30;
      reasons.push(`${absenceCount} recent absences logged`);
    }

    if (revisionFlagsCount >= 2) {
      riskScore += 40;
      reasons.push(`${revisionFlagsCount} Hifz sessions graded Needs Revision`);
    } else if (revisionFlagsCount === 1) {
      riskScore += 20;
      reasons.push('1 recent Hifz revision flag');
    }

    if (riskScore >= 35) {
      const riskLevel: 'high' | 'moderate' = riskScore >= 60 ? 'high' : 'moderate';
      const recommendedAction =
        riskLevel === 'high'
          ? 'Schedule immediate Parent-Teacher Conference + assign targeted Manzil consolidation.'
          : 'Send proactive WhatsApp guardian check-in & adjust daily Sabaq target.';
      results.push({
        studentId: stu.id,
        studentCode: stu.code,
        studentName: stu.fullName,
        halaqahGroup: stu.halaqahGroup || 'General Halaqah',
        riskLevel,
        riskScore: Math.min(100, riskScore),
        attendanceRate,
        absenceCount,
        revisionFlagsCount,
        reasons,
        recommendedAction,
      });
    }
  }

  return results.sort((a, b) => b.riskScore - a.riskScore);
}

export interface MonthlyGuardianProgressReport {
  studentId: string;
  studentCode: string;
  studentName: string;
  guardianName: string;
  guardianPhone: string;
  halaqahGroup: string;
  branchDisplay: string;
  programDisplay: string;
  juzCompleted: number;
  monthYYYYMM: string;
  totalSessions: number;
  presentCount: number;
  lateCount: number;
  absentCount: number;
  excusedCount: number;
  attendanceRatePct: number;
  maxConsecutiveAbsences: number;
  hifzEntriesCount: number;
  totalSabaqPages: number;
  latestSurah: string;
  latestSabaqRange: string;
  latestHifzGrade: string;
  hifzGradesBreakdown: Record<string, number>;
  monthlyExamsCount: number;
  averageExamScore: number | null;
  latestExamTitle: string;
  latestExamScore: number | null;
  recentLogs: Array<{
    date: string;
    currentSurah: string;
    sabaqRange: string;
    sabaqPages: number;
    grade: string;
  }>;
  recentExams: Array<{
    date: string;
    examType: string;
    juzTested: string;
    totalScore: number;
    grade: string;
  }>;
  summaryTextEn: string;
  summaryTextOm: string;
  generatedAt: string;
}

export function buildMonthlyGuardianSummary(params: {
  student: {
    id: string;
    code: string;
    fullName: string;
    guardianName: string;
    guardianPhone: string;
    halaqahGroup?: string;
    branchCode?: string;
    branchCodes?: string[];
    program?: string;
    sagantaaBarnootaa?: string[];
    currentSurah?: string;
    juzLevel?: number;
  };
  monthYYYYMM: string;
  attendance: Array<{
    recordType: 'student' | 'staff';
    targetId: string;
    date: string;
    status: string;
    isCancelledDay?: boolean;
  }>;
  hifzLogs: Array<{
    studentId: string;
    date: string;
    currentSurah?: string;
    sabaqRange?: string;
    sabaqPages?: number;
    grade?: string;
  }>;
  exams: Array<{
    studentId: string;
    examDate?: string;
    examType: string;
    juzTested: string;
    totalScore: number;
    grade: string;
    approvalStatus?: string;
  }>;
}): MonthlyGuardianProgressReport {
  const { student, monthYYYYMM, attendance, hifzLogs, exams } = params;
  const cleanMonth = monthYYYYMM.trim().slice(0, 7);

  const monthAttendance = attendance
    .filter(
      (a) =>
        a.recordType === 'student' &&
        a.targetId === student.id &&
        !a.isCancelledDay &&
        a.date.startsWith(cleanMonth)
    )
    .sort((a, b) => a.date.localeCompare(b.date));

  const presentCount = monthAttendance.filter(
    (a) => a.status === 'Present' || a.status === 'Left Early'
  ).length;
  const lateCount = monthAttendance.filter((a) => a.status === 'Late').length;
  const absentCount = monthAttendance.filter((a) => a.status === 'Absent').length;
  const excusedCount = monthAttendance.filter((a) => a.status === 'Excused').length;
  const totalSessions = monthAttendance.length;
  const attendanceRatePct =
    totalSessions > 0
      ? Math.round(((presentCount + lateCount) / totalSessions) * 100)
      : 100;

  let streak = 0;
  let maxConsecutiveAbsences = 0;
  for (const row of monthAttendance) {
    if (row.status === 'Absent') {
      streak += 1;
      if (streak > maxConsecutiveAbsences) maxConsecutiveAbsences = streak;
    } else {
      streak = 0;
    }
  }

  const monthHifz = hifzLogs
    .filter((l) => l.studentId === student.id && l.date.startsWith(cleanMonth))
    .sort((a, b) => b.date.localeCompare(a.date));

  const totalSabaqPages = Number(
    monthHifz.reduce((sum, l) => sum + (Number(l.sabaqPages) || 0), 0).toFixed(1)
  );
  const hifzGradesBreakdown: Record<string, number> = {};
  for (const entry of monthHifz) {
    const g = entry.grade || 'Jayyid';
    hifzGradesBreakdown[g] = (hifzGradesBreakdown[g] || 0) + 1;
  }

  const publishedExams = exams
    .filter((ex) => ex.studentId === student.id && ex.approvalStatus === 'published')
    .sort((a, b) => (b.examDate || '').localeCompare(a.examDate || ''));
  const monthExams = publishedExams.filter((ex) => (ex.examDate || '').startsWith(cleanMonth));
  const examPool = monthExams.length > 0 ? monthExams : publishedExams.slice(0, 5);
  const averageExamScore =
    examPool.length > 0
      ? Math.round(
          (examPool.reduce((sum, ex) => sum + (Number(ex.totalScore) || 0), 0) /
            examPool.length) *
            10
        ) / 10
      : null;

  const latestLog = monthHifz[0];
  const latestExam = examPool[0];
  const branchDisplay =
    student.branchCodes?.length
      ? student.branchCodes.join(', ')
      : student.branchCode || 'D01';
  const programDisplay =
    student.program ||
    (student.sagantaaBarnootaa?.length
      ? student.sagantaaBarnootaa.join(', ')
      : student.currentSurah || 'HIFZII QURAANAA');
  const juzCompleted = Math.min(30, Math.max(0, Number(student.juzLevel) || 0));

  const attendanceDescriptorEn =
    totalSessions === 0
      ? 'No attendance sessions logged yet for this month.'
      : `${attendanceRatePct}% attendance (${presentCount + lateCount}/${totalSessions} attended, ${absentCount} absent, ${excusedCount} excused).`;
  const hifzDescriptorEn =
    monthHifz.length === 0
      ? 'No Hifz logs recorded this month.'
      : `${monthHifz.length} Hifz sessions totaling ${totalSabaqPages} Sabaq pages (latest: ${latestLog?.currentSurah || '-'} ${latestLog?.sabaqRange || ''}, graded ${latestLog?.grade || '-'}).`;
  const examDescriptorEn =
    averageExamScore === null
      ? 'No published exams recorded yet.'
      : `Exam average ${averageExamScore}/100 (latest: ${latestExam?.examType} ${latestExam?.totalScore}/100).`;

  const attendanceDescriptorOm =
    totalSessions === 0
      ? "Ji'a kana keessatti galmeen attendance hin galmoofne."
      : `Hirmaannaan attendance ${attendanceRatePct}% (${presentCount + lateCount}/${totalSessions} argaman, ${absentCount} hafan, ${excusedCount} hayyama qaban).`;
  const hifzDescriptorOm =
    monthHifz.length === 0
      ? "Ji'a kana keessatti galmeen Hifzii hin galmoofne."
      : `Galmeen Hifzii ${monthHifz.length} fuula ${totalSabaqPages} waliin galmaa'e (dhihoo: ${latestLog?.currentSurah || '-'} ${latestLog?.sabaqRange || ''}, sadarkaa ${latestLog?.grade || '-'}).`;
  const examDescriptorOm =
    averageExamScore === null
      ? 'Qormaanni maxxanfame ammaaf hin jiru.'
      : `Qabxiin qormaataa giddu-galeessaa ${averageExamScore}/100 (${latestExam?.examType}: ${latestExam?.totalScore}/100).`;

  return {
    studentId: student.id,
    studentCode: student.code,
    studentName: student.fullName,
    guardianName: student.guardianName,
    guardianPhone: student.guardianPhone,
    halaqahGroup: student.halaqahGroup || 'Unassigned',
    branchDisplay,
    programDisplay,
    juzCompleted,
    monthYYYYMM: cleanMonth,
    totalSessions,
    presentCount,
    lateCount,
    absentCount,
    excusedCount,
    attendanceRatePct,
    maxConsecutiveAbsences,
    hifzEntriesCount: monthHifz.length,
    totalSabaqPages,
    latestSurah: latestLog?.currentSurah || student.currentSurah || '-',
    latestSabaqRange: latestLog?.sabaqRange || '-',
    latestHifzGrade: latestLog?.grade || '-',
    hifzGradesBreakdown,
    monthlyExamsCount: monthExams.length,
    averageExamScore,
    latestExamTitle: latestExam ? `${latestExam.examType} (Juz ${latestExam.juzTested})` : '-',
    latestExamScore: latestExam ? latestExam.totalScore : null,
    recentLogs: monthHifz.slice(0, 10).map((l) => ({
      date: l.date,
      currentSurah: l.currentSurah || '-',
      sabaqRange: l.sabaqRange || '-',
      sabaqPages: Number(l.sabaqPages) || 0,
      grade: l.grade || '-',
    })),
    recentExams: examPool.slice(0, 6).map((ex) => ({
      date: ex.examDate || cleanMonth,
      examType: ex.examType,
      juzTested: ex.juzTested,
      totalScore: ex.totalScore,
      grade: ex.grade,
    })),
    summaryTextEn: `${student.fullName} (${student.code}) — Month ${cleanMonth}: ${attendanceDescriptorEn} ${hifzDescriptorEn} ${examDescriptorEn} Current memorization standing: Juz ${juzCompleted}/30.`,
    summaryTextOm: `${student.fullName} (${student.code}) — Ji'a ${cleanMonth}: ${attendanceDescriptorOm} ${hifzDescriptorOm} ${examDescriptorOm} Sadarkaa Hifzii ammaa: Juz ${juzCompleted}/30.`,
    generatedAt: new Date().toISOString(),
  };
}

export interface MonthlyConsolidatedDailyPoint {
  dateISO: string;
  dayLabel: string;
  present: number;
  late: number;
  absent: number;
  excused: number;
  attendanceRatePct: number | null;
  hifzLogsCount: number;
  sabaqPages: number;
}

export interface MonthlyConsolidatedHalaqahRow {
  halaqahId: string;
  halaqahName: string;
  studentCount: number;
  attendanceTotal: number;
  attendanceRatePct: number;
  hifzLogsCount: number;
  sabaqPages: number;
}

export interface MonthlyConsolidatedDashboardSummary {
  monthYYYYMM: string;
  totalStudents: number;
  attendanceTotal: number;
  presentCount: number;
  lateCount: number;
  absentCount: number;
  excusedCount: number;
  attendanceRatePct: number;
  activeDaysLogged: number;
  hifzLogsCount: number;
  totalSabaqPages: number;
  uniqueHifzLearners: number;
  mumtazCount: number;
  mumtazRatePct: number;
  goalsTotal: number;
  goalsAchieved: number;
  goalCompletionPct: number;
  averageJuzLevel: number;
  dailySeries: MonthlyConsolidatedDailyPoint[];
  byHalaqah: MonthlyConsolidatedHalaqahRow[];
}

export function buildMonthlyConsolidatedDashboardSummary(params: {
  monthYYYYMM: string;
  students: Array<{
    id: string;
    halaqahId?: string;
    halaqahGroup?: string;
    juzLevel?: number;
    status?: string;
  }>;
  halaqahs?: Array<{
    id: string;
    name: string;
  }>;
  attendance: Array<{
    recordType: 'student' | 'staff';
    targetId: string;
    halaqahId?: string;
    date: string;
    status: string;
    isCancelledDay?: boolean;
  }>;
  hifzLogs: Array<{
    studentId: string;
    halaqahId?: string;
    date: string;
    sabaqPages?: number;
    grade?: string;
  }>;
  hifzGoals?: Array<{
    studentId: string;
    date: string;
    status?: string;
  }>;
  cancelledDates?: string[];
}): MonthlyConsolidatedDashboardSummary {
  const cleanMonth = /^\d{4}-\d{2}$/.test((params.monthYYYYMM || '').trim())
    ? params.monthYYYYMM.trim()
    : todayISOEthiopia().slice(0, 7);
  const cancelledSet = new Set(params.cancelledDates || []);
  const activeStudents = params.students.filter(
    (s) => s.status !== 'withdrawn' && s.status !== 'transferred'
  );
  const studentHalaqahMap = new Map<string, string>();
  for (const s of activeStudents) {
    if (s.halaqahId) studentHalaqahMap.set(s.id, s.halaqahId);
  }

  const monthAtt = params.attendance.filter(
    (a) =>
      a.recordType === 'student' &&
      a.date.startsWith(cleanMonth) &&
      !a.isCancelledDay &&
      !cancelledSet.has(a.date)
  );
  let presentCount = 0;
  let lateCount = 0;
  let absentCount = 0;
  let excusedCount = 0;
  const activeDatesSet = new Set<string>();

  for (const a of monthAtt) {
    activeDatesSet.add(a.date);
    if (a.status === 'Present') presentCount += 1;
    else if (a.status === 'Late') lateCount += 1;
    else if (a.status === 'Excused') excusedCount += 1;
    else if (a.status === 'Absent') absentCount += 1;
  }

  const attendanceTotal = monthAtt.length;
  const attendanceRatePct =
    attendanceTotal > 0 ? Math.round(((presentCount + lateCount) / attendanceTotal) * 100) : 0;

  const monthHifz = params.hifzLogs.filter((h) => h.date.startsWith(cleanMonth));
  let totalSabaqPages = 0;
  let mumtazCount = 0;
  const learnerSet = new Set<string>();
  for (const h of monthHifz) {
    activeDatesSet.add(h.date);
    learnerSet.add(h.studentId);
    totalSabaqPages += Number(h.sabaqPages) || 0;
    if (h.grade === 'Mumtaz') mumtazCount += 1;
  }
  totalSabaqPages = Number(totalSabaqPages.toFixed(1));
  const mumtazRatePct =
    monthHifz.length > 0 ? Math.round((mumtazCount / monthHifz.length) * 100) : 0;

  const monthGoals = (params.hifzGoals || []).filter((g) => g.date.startsWith(cleanMonth));
  const goalsAchieved = monthGoals.filter((g) => g.status === 'achieved').length;
  const goalCompletionPct =
    monthGoals.length > 0 ? Math.round((goalsAchieved / monthGoals.length) * 100) : 0;

  const averageJuzLevel =
    activeStudents.length > 0
      ? Number(
          (
            activeStudents.reduce((sum, s) => sum + (Number(s.juzLevel) || 0), 0) /
            activeStudents.length
          ).toFixed(1)
        )
      : 0;

  // Daily series across logged days or days 1..daysInMonth
  const [yrStr, moStr] = cleanMonth.split('-');
  const yr = Number(yrStr) || 2026;
  const mo = Number(moStr) || 1;
  const daysInMonth = new Date(Date.UTC(yr, mo, 0)).getUTCDate();
  const dailyMap = new Map<string, MonthlyConsolidatedDailyPoint>();
  for (let d = 1; d <= daysInMonth; d += 1) {
    const dayStr = String(d).padStart(2, '0');
    const dateISO = `${cleanMonth}-${dayStr}`;
    dailyMap.set(dateISO, {
      dateISO,
      dayLabel: dayStr,
      present: 0,
      late: 0,
      absent: 0,
      excused: 0,
      attendanceRatePct: null,
      hifzLogsCount: 0,
      sabaqPages: 0,
    });
  }

  for (const a of monthAtt) {
    const pt = dailyMap.get(a.date);
    if (!pt) continue;
    if (a.status === 'Present') pt.present += 1;
    else if (a.status === 'Late') pt.late += 1;
    else if (a.status === 'Excused') pt.excused += 1;
    else if (a.status === 'Absent') pt.absent += 1;
  }

  for (const h of monthHifz) {
    const pt = dailyMap.get(h.date);
    if (!pt) continue;
    pt.hifzLogsCount += 1;
    pt.sabaqPages = Number((pt.sabaqPages + (Number(h.sabaqPages) || 0)).toFixed(1));
  }

  const dailySeries = Array.from(dailyMap.values()).map((pt) => {
    const tot = pt.present + pt.late + pt.absent + pt.excused;
    return {
      ...pt,
      attendanceRatePct: tot > 0 ? Math.round(((pt.present + pt.late) / tot) * 100) : null,
    };
  });

  // Halaqah consolidation
  const halaqahNameMap = new Map<string, string>();
  for (const hl of params.halaqahs || []) {
    halaqahNameMap.set(hl.id, hl.name);
  }
  for (const s of activeStudents) {
    if (s.halaqahId && s.halaqahGroup && !halaqahNameMap.has(s.halaqahId)) {
      halaqahNameMap.set(s.halaqahId, s.halaqahGroup);
    }
  }

  const hlAggMap = new Map<
    string,
    {
      halaqahId: string;
      halaqahName: string;
      studentCount: number;
      attOk: number;
      attTotal: number;
      hifzLogsCount: number;
      sabaqPages: number;
    }
  >();

  const ensureHl = (hlId: string) => {
    const key = hlId || 'unassigned';
    let entry = hlAggMap.get(key);
    if (!entry) {
      entry = {
        halaqahId: key,
        halaqahName: halaqahNameMap.get(key) || (key === 'unassigned' ? 'Unassigned' : key),
        studentCount: 0,
        attOk: 0,
        attTotal: 0,
        hifzLogsCount: 0,
        sabaqPages: 0,
      };
      hlAggMap.set(key, entry);
    }
    return entry;
  };

  for (const s of activeStudents) {
    ensureHl(s.halaqahId || 'unassigned').studentCount += 1;
  }
  for (const a of monthAtt) {
    const hlId = a.halaqahId || studentHalaqahMap.get(a.targetId) || 'unassigned';
    const e = ensureHl(hlId);
    e.attTotal += 1;
    if (a.status === 'Present' || a.status === 'Late') e.attOk += 1;
  }
  for (const h of monthHifz) {
    const hlId = h.halaqahId || studentHalaqahMap.get(h.studentId) || 'unassigned';
    const e = ensureHl(hlId);
    e.hifzLogsCount += 1;
    e.sabaqPages = Number((e.sabaqPages + (Number(h.sabaqPages) || 0)).toFixed(1));
  }

  const byHalaqah: MonthlyConsolidatedHalaqahRow[] = Array.from(hlAggMap.values())
    .filter((r) => r.studentCount > 0 || r.attTotal > 0 || r.hifzLogsCount > 0)
    .map((r) => ({
      halaqahId: r.halaqahId,
      halaqahName: r.halaqahName,
      studentCount: r.studentCount,
      attendanceTotal: r.attTotal,
      attendanceRatePct: r.attTotal > 0 ? Math.round((r.attOk / r.attTotal) * 100) : 0,
      hifzLogsCount: r.hifzLogsCount,
      sabaqPages: r.sabaqPages,
    }))
    .sort((a, b) => b.sabaqPages - a.sabaqPages || b.attendanceRatePct - a.attendanceRatePct);

  return {
    monthYYYYMM: cleanMonth,
    totalStudents: activeStudents.length,
    attendanceTotal,
    presentCount,
    lateCount,
    absentCount,
    excusedCount,
    attendanceRatePct,
    activeDaysLogged: activeDatesSet.size,
    hifzLogsCount: monthHifz.length,
    totalSabaqPages,
    uniqueHifzLearners: learnerSet.size,
    mumtazCount,
    mumtazRatePct,
    goalsTotal: monthGoals.length,
    goalsAchieved,
    goalCompletionPct,
    averageJuzLevel,
    dailySeries,
    byHalaqah,
  };
}



