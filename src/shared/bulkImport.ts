import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import {
  computeExamGrade,
  detectDuplicateStudent,
  generateKoodiiDameeFromSelections,
  roundETB,
  todayISOEthiopia,
} from './quranData.ts';
import type {
  AssetCategory,
  AssetCondition,
  AssetStatus,
  AttendanceStatus,
  BranchDepartment,
  DifficultyLevel,
  GradingScaleConfig,
  Halaqah,
  HifzGrade,
  QuestionChoice,
  QuestionStatus,
  QuestionType,
  StaffMember,
  Student,
  StudentStatus,
  StudyTrack,
  SubjectCourse,
  UserRole,
} from './types.ts';

export type BulkImportEntity =
  | 'students'
  | 'branches'
  | 'subjects'
  | 'staff'
  | 'attendance'
  | 'hifzLogs'
  | 'exams'
  | 'teacherEvaluations'
  | 'examQuestions'
  | 'assets';

export interface ParsedSpreadsheetResult {
  fileName: string;
  sheetName: string;
  headers: string[];
  rows: Array<Record<string, string>>;
}

export interface BulkRowValidationResult<T = Record<string, unknown>> {
  rowIndex: number; // 1-indexed data row
  raw: Record<string, string>;
  status: 'valid' | 'duplicate' | 'error';
  errors: string[];
  warnings: string[];
  payload?: T;
  displayLabel: string;
}

export interface BulkTemplateSpec {
  entity: BulkImportEntity;
  label: string;
  description: string;
  columns: string[];
  sampleRows: Array<Array<string | number>>;
  oromoColumns?: string[];
  oromoSampleRows?: Array<Array<string | number>>;
}

export const BULK_TEMPLATES: Record<BulkImportEntity, BulkTemplateSpec> = {
  students: {
    entity: 'students',
    label: 'Students Registry',
    description: 'Register multiple learners with duplicate detection and Halaqah matching.',
    columns: [
      'Full Name',
      'Gender',
      'Age',
      'DOB',
      'Guardian Name',
      'Guardian Phone',
      'Address',
      'Track',
      'Halaqah Group',
      'Sagantaa Barnootaa',
      'Juz Level',
      'Nationality',
      'Emergency Contact',
      'Academic Year',
      'Sponsorship Eligible',
      'Notes',
    ],
    sampleRows: [
      [
        'Abdurahman Yusuf',
        'male',
        13,
        '2013-04-12',
        'Yusuf Hassan',
        '+251911223344',
        'Chiro, West Hararghe',
        'full_hifz',
        'Halaqah Abu Bakr As-Siddiiq',
        'HIFZII QURAANAA',
        4,
        'Ethiopian',
        '+251911223345',
        '2026 / 1447H',
        'no',
        'Transferred from preparatory class',
      ],
      [
        'Sumayya Ahmed',
        'female',
        11,
        '2015-08-20',
        'Ahmed Ali',
        '+251922334455',
        'Chiro Kebele 02',
        'nazirah_tajweed',
        'Halaqah Ummul Mu’miniin Khadiijah',
        'TAJWIIDA/TALQIINA',
        1,
        'Ethiopian',
        '',
        '2026 / 1447H',
        'yes',
        '',
      ],
    ],
    oromoColumns: [
      'ID Barataa',
      'Koodii Damee',
      'Maqaa Guutuu',
      'Saala',
      'Umrii',
      'Bilbila',
      'Guyyaa Galmee',
      'Kutaa/Level',
      'Semester',
      'Sagantaa Barnootaa',
      'Haala Barnootaa',
      'Nama Quunnamuu',
      'Bilbila Nama Quunnamuu',
      'Yaada',
      'Guyyaa Haaromsaa',
    ],
    oromoSampleRows: [
      [
        'AFQ-2026-000101',
        'D01, D02',
        'Abdurahman Yusuf',
        'Dhiira',
        13,
        '+251911223340',
        todayISOEthiopia(),
        'Kutaa 1 / Hifz',
        'Semester 1',
        'HIFZII QURAANAA',
        'Barachaa Jira',
        'Yusuf Hassan',
        '+251911223344',
        'Galmee haarawa',
        todayISOEthiopia(),
      ],
    ],
  },
  branches: {
    entity: 'branches',
    label: 'Branches / Departments (Dameelee)',
    description: 'Import Al-Furqaan branches and departments with program type, semester, and capacity limits.',
    columns: [
      'Koodii',
      'Maqaa Damee',
      'Gosa Sagantaa',
      'Semester/Waggaa',
      'Daangaa Barattootaa',
      'Daangaa Barsiisotaa',
      'Haala',
      'Yaada',
    ],
    sampleRows: [
      ['D01', 'Damee Masjiid-Annuur', 'Idilee', '2026 / Semester 1', 150, 12, 'Active', 'Chiro · Masjiid-Annuur'],
      ['D02', "Damee Tadriisul-Qur'aan", 'Idilee', '2026 / Semester 1', 120, 8, 'Active', "Chiro · Tadriisul-Qur'aan"],
    ],
  },
  subjects: {
    entity: 'subjects',
    label: 'Subjects / Courses (Barnoota)',
    description: 'Import curriculum courses with branch code, weekly hours, teacher ID, grading weight, and goal.',
    columns: [
      'ID',
      'Koodii Damee',
      'Maqaa Barnootaa',
      'Semester',
      "Sa'aatii/Torban",
      'Barsiisaa ID',
      'Gosa Madaallii',
      'Ulfaatina Qabxii',
      'Kaayyoo',
      'Yaada',
    ],
    sampleRows: [
      [
        'BRN-001',
        'D01',
        'HIFZII QURAANAA',
        'Semester 1',
        15,
        'TC-001',
        'Qormaata Afaanii (Oral)',
        100,
        'Juz 5 xumuruu',
        'Core Hifz track',
      ],
    ],
  },
  staff: {
    entity: 'staff',
    label: 'Teachers & Staff (Barsiisota)',
    description: 'Import Mu’allims and staff directory records with branch code, subjects taught, rank, and attendance/evaluation metrics.',
    columns: [
      'ID Barsiisaa',
      'Koodii Damee',
      'Maqaa Guutuu',
      'Bilbila',
      'Gosa Hojii',
      'Barnoota Kennu',
      'Sadarkaa',
      'Guyyaa Ramaddii',
      'Haala',
      'Attendance %',
      'Qabxii Madaallii',
      'Yaada',
    ],
    sampleRows: [
      [
        'TC-001, TC-025, TC-028',
        'D01, D02, D05',
        'Kadir Hamza Siyum',
        '935097339',
        'Barsiisaa fi Hogganaa',
        'Hifzii, Tajwiidaa, Siiraa, Fiqhii',
        'Digrii',
        todayISOEthiopia(),
        'Active',
        98,
        95,
        'Senior Halaqah & Academy Lead',
      ],
    ],
  },
  attendance: {
    entity: 'attendance',
    label: 'Daily Attendance',
    description: 'Import student attendance logs by Student Code or Name, Date, Session, and Status.',
    columns: ['Student Code', 'Student Name', 'Date', 'Session', 'Status', 'Reason'],
    sampleRows: [
      ['AFQ-2026-000001', 'Abdurahman Yusuf', todayISOEthiopia(), 'morning', 'Present', ''],
      ['AFQ-2026-000002', 'Sumayya Ahmed', todayISOEthiopia(), 'morning', 'Left Early', 'Medical appointment'],
    ],
    oromoColumns: ['ID', 'Koodii Damee', 'ID Barataa', 'Guyyaa', 'Barnoota/Session', 'Argame', 'Hafee', 'Sababa'],
    oromoSampleRows: [
      ['ATT-001', 'D01', 'AFQ-2026-000001', todayISOEthiopia(), 'Morning', '1', '', ''],
      ['ATT-002', 'D01', 'AFQ-2026-000002', todayISOEthiopia(), 'Morning', '', '1', 'Sababa maatiitiin'],
    ],
  },
  hifzLogs: {
    entity: 'hifzLogs',
    label: 'Hifz Memorization Logs',
    description: 'Bulk import Sabaq, Sabqi, Manzil evaluations linked to active students.',
    columns: [
      'Student Code',
      'Student Name',
      'Date',
      'Current Surah',
      'Sabaq Range',
      'Sabaq Pages',
      'Sabqi Juz',
      'Manzil Juz',
      'Grade',
      'Remarks',
    ],
    sampleRows: [
      [
        'AFQ-2026-000001',
        'Abdurahman Yusuf',
        todayISOEthiopia(),
        'Al-Baqarah',
        'Aayah 1-20',
        2,
        'Juz 3',
        'Juz 1',
        'Mumtaz',
        'Strong fluency and Tajweed',
      ],
    ],
  },
  exams: {
    entity: 'exams',
    label: 'Exam Scores & Assessments',
    description: 'Import exam results from Excel, CSV, PDF, or Word (.docx) with optional Oral, Tajweed, and Written components.',
    columns: [
      'Student Code',
      'Student Name',
      'Exam Date',
      'Exam Type',
      'Subject',
      'Juz Tested',
      'Oral Score',
      'Tajweed Score',
      'Written Score',
      'Total Score',
      'Attendance State',
      'Academic Year',
      'Term',
      'Comments',
    ],
    sampleRows: [
      [
        'AFQ-2026-000001',
        'Abdurahman Yusuf',
        todayISOEthiopia(),
        'hifz_oral',
        'Qur’aan Hifz Evaluation',
        'Juz 1-5',
        45,
        28,
        19,
        92,
        'present',
        '2026 / 1447H',
        'Term 1',
        'Consistent Tajweed articulation',
      ],
    ],
    oromoColumns: [
      'ID Qabxii',
      'Koodii Damee',
      'ID Barataa',
      'ID Barnootaa',
      'Semester',
      'Qormaata',
      'Qabxii',
      '%',
      'Grade',
      'Guyyaa',
      'Barsiisaa ID',
      'Yaada',
    ],
    oromoSampleRows: [
      [
        'QBX-001',
        'D01',
        'AFQ-2026-000001',
        'BRN-001',
        'Semester 1',
        'Qormaata Hifzii',
        92,
        92,
        'Mumtaz',
        todayISOEthiopia(),
        'TC-001',
        'Raawii gaarii',
      ],
    ],
  },
  teacherEvaluations: {
    entity: 'teacherEvaluations',
    label: 'Teacher Evaluations (Madaallii Barsiisaa)',
    description: 'Import teacher rubric evaluations (lesson prep, teaching method, student tracking, punctuality, and total score).',
    columns: [
      'ID',
      'Koodii Damee',
      'ID Barsiisaa',
      'Guyyaa',
      'Qophii Barnootaa',
      'Sirna Barsiisuu',
      'Hordoffii Barattootaa',
      'Yeroo Eeguu',
      'Qabxii Waliigalaa',
      'Nama Madaale',
      "Tarkaanfii Fooyya'aa",
      'Yaada',
    ],
    sampleRows: [
      [
        'EVL-001',
        'D01',
        'TC-001',
        todayISOEthiopia(),
        24,
        24,
        23,
        25,
        96,
        'Director Office',
        'Continue mentorship',
        'Strong Halaqah pacing',
      ],
    ],
  },
  examQuestions: {
    entity: 'examQuestions',
    label: 'Exam Question Bank Items',
    description: 'Import bilingual MCQ, True/False, Numeric, Short, Long, or Oral exam questions from Excel, CSV, PDF, or Word (.docx) with separated private keys.',
    columns: [
      'Question Type',
      'Subject',
      'Difficulty',
      'Prompt (EN)',
      'Prompt (OM)',
      'Option A',
      'Option B',
      'Option C',
      'Option D',
      'Option E',
      'Correct Answer',
      'Max Marks',
      'Status',
      'Marker Guidance',
      'Tags',
    ],
    sampleRows: [
      [
        'mcq',
        'Tajwiid',
        'intermediate',
        'Which Tajwiid rule applies when Noon Sakinah is followed by Ya?',
        'Yeroo Nuun Sakinah qubee Yaa dura dhufu seerri maali?',
        'Izhar Halqi',
        'Idgham with Ghunnah',
        'Iqlab',
        'Ikhfa Haqiqi',
        'Idgham without Ghunnah',
        'B',
        10,
        'approved',
        'Yarmaloon letters trigger Idgham; Ya is part of Yanmoo (Ghunnah).',
        'tajwiid,noon-sakinah',
      ],
      [
        'true_false',
        'Hifz & Fiqh',
        'foundation',
        'Surah Al-Fatihah has 7 Ayahs including Bismillah.',
        'Suuraan Al-Faatihaa aayaa 7 qaba.',
        'True',
        'False',
        '',
        '',
        '',
        'true',
        5,
        'approved',
        'Basic structural knowledge',
        'quran,foundation',
      ],
    ],
  },
  assets: {
    entity: 'assets',
    label: 'Asset Inventory',
    description: 'Bulk register furniture, Mushafs, electronics, and school inventory items.',
    columns: [
      'Item Name',
      'Category',
      'Branch / Location',
      'Custodian Name',
      'Serial Number',
      'Quantity',
      'Unit Value ETB',
      'Condition',
      'Status',
      'Acquired Date',
      'Notes',
    ],
    sampleRows: [
      [
        'Madinah Mushaf Hardcover Set',
        'mushaf_books',
        'D01 — Damee Masjiid-Annuur',
        'Markaz Storekeeper',
        'MSH-2026-A',
        40,
        450,
        'new',
        'in_use',
        todayISOEthiopia(),
        'Batch for Hifz Wing A',
      ],
    ],
  },
};

function normalizeKey(key: string): string {
  return String(key || '')
    .replace(/^\uFEFF/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function getField(row: Record<string, string>, aliases: string[]): string {
  const entries = Object.entries(row);
  // 1. Exact trimmed case-insensitive match first (essential for symbol columns like '%')
  for (const alias of aliases) {
    const exactTarget = alias.trim().toLowerCase();
    const exactMatch = entries.find(
      ([k]) => k.replace(/^\uFEFF/, '').trim().toLowerCase() === exactTarget
    );
    if (exactMatch && String(exactMatch[1] ?? '').trim() !== '') {
      return String(exactMatch[1]).trim();
    }
  }
  // 2. Normalized alphanumeric match fallback (skipping empty normalized targets)
  for (const alias of aliases) {
    const target = normalizeKey(alias);
    if (!target) continue;
    const match = entries.find(([k]) => normalizeKey(k) === target);
    if (match && String(match[1] ?? '').trim() !== '') {
      return String(match[1]).trim();
    }
  }
  return '';
}

export function parseCsvText(text: string, fileName = 'import.csv'): ParsedSpreadsheetResult {
  const cleanText = String(text || '').replace(/^\uFEFF/, '');
  const parsed = Papa.parse<Record<string, unknown>>(cleanText, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => String(h || '').replace(/^\uFEFF/, '').trim(),
  });

  const headers = (parsed.meta.fields || []).map((h) => String(h || '').trim()).filter(Boolean);
  const rows: Array<Record<string, string>> = [];

  for (const rawRow of parsed.data || []) {
    const cleanRow: Record<string, string> = {};
    let hasValue = false;
    for (const h of headers) {
      const val = String(rawRow?.[h] ?? '').trim();
      cleanRow[h] = val;
      if (val !== '') hasValue = true;
    }
    if (hasValue) rows.push(cleanRow);
  }

  return { fileName, sheetName: 'CSV', headers, rows };
}

export function parseSpreadsheetBuffer(
  buffer: ArrayBuffer | Uint8Array,
  fileName: string
): ParsedSpreadsheetResult {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
    const text = new TextDecoder('utf-8').decode(buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer));
    return parseCsvText(text, fileName);
  }

  const wb = XLSX.read(buffer, { type: 'array', cellDates: false });
  const sheetName = wb.SheetNames[0] || 'Sheet1';
  const sheet = wb.Sheets[sheetName];
  if (!sheet) {
    return { fileName, sheetName, headers: [], rows: [] };
  }

  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: '',
    raw: false,
  });

  const headerSet = new Set<string>();
  for (const r of rawRows) {
    Object.keys(r).forEach((k) => {
      const trimmed = k.replace(/^\uFEFF/, '').trim();
      if (trimmed) headerSet.add(trimmed);
    });
  }
  const headers = Array.from(headerSet);

  const rows: Array<Record<string, string>> = [];
  for (const r of rawRows) {
    const cleanRow: Record<string, string> = {};
    let hasValue = false;
    for (const [k, v] of Object.entries(r)) {
      const key = k.replace(/^\uFEFF/, '').trim();
      if (!key) continue;
      const val = String(v ?? '').trim();
      cleanRow[key] = val;
      if (val !== '') hasValue = true;
    }
    if (hasValue) rows.push(cleanRow);
  }

  return { fileName, sheetName, headers, rows };
}

export async function parseSpreadsheetFile(file: File): Promise<ParsedSpreadsheetResult> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
    const text = await file.text();
    return parseCsvText(text, file.name);
  }
  const buffer = await file.arrayBuffer();
  return parseSpreadsheetBuffer(buffer, file.name);
}

function normalizeGender(val: string): 'male' | 'female' | null {
  const v = val.toLowerCase().trim();
  if (!v || ['m', 'male', 'boy', 'dhi', 'dhiira', 'dhira', 'ذكر'].includes(v)) return 'male';
  if (['f', 'female', 'girl', 'dubra', 'dubara', 'dhalaa', 'أنثى'].includes(v)) return 'female';
  return null;
}

function normalizeTrack(val: string): StudyTrack {
  const v = val.toLowerCase().replace(/[\s-]+/g, '_');
  if (v.includes('part')) return 'part_time_hifz';
  if (v.includes('nazirah') || v.includes('ijaan') || v.includes('tajweed')) return 'nazirah_tajweed';
  if (v.includes('islam') || v.includes('shari')) return 'islamic_studies';
  return 'full_hifz';
}

function normalizeStudentStatus(val: string): StudentStatus {
  const v = val.toLowerCase().trim();
  if (v === 'pending' || v.includes('eeggat')) return 'pending';
  if (v === 'suspended' || v.includes('dhork')) return 'suspended';
  if (v === 'withdrawn' || v.includes('addaan')) return 'withdrawn';
  if (v === 'graduated' || v.includes('xumur') || v.includes('eebb')) return 'graduated';
  if (v === 'archived' || v.includes('kuufam')) return 'archived';
  return 'active';
}

function normalizeStaffRole(val: string): UserRole {
  const v = val.toLowerCase().trim();
  if (v.includes('direct') || v.includes('hooggan')) return 'director';
  if (v.includes('exam') || v.includes('qorma')) return 'examiner';
  if (v.includes('reg') || v.includes('galme')) return 'registrar';
  if (v.includes('acc') || v.includes('herreg') || v.includes('faayin')) return 'accountant';
  if (v.includes('spons') || v.includes('kaf')) return 'sponsorship_officer';
  if (v.includes('lib') || v.includes('kitaab')) return 'librarian';
  return 'muallim';
}

function isTruthyPresenceFlag(val: string): boolean {
  const v = val.toLowerCase().trim();
  if (!v || ['0', 'no', 'false', 'lakki', 'miti', '-', 'n'].includes(v)) return false;
  return true;
}

function normalizeAttendanceStatus(val: string): AttendanceStatus | null {
  const v = val.toLowerCase().replace(/[\s_-]+/g, '');
  if (['present', 'p', 'argame', 'حاضر'].includes(v)) return 'Present';
  if (['absent', 'a', 'hafe', 'غائب'].includes(v)) return 'Absent';
  if (['late', 'l', 'barfame', 'متأخر'].includes(v)) return 'Late';
  if (['excused', 'e', 'hayyama', 'بعذر'].includes(v)) return 'Excused';
  if (['leftearly', 'le', 'durabahe'].includes(v)) return 'Left Early';
  return null;
}

function normalizeSession(val: string): 'fajr' | 'morning' | 'afternoon' | 'maghrib' | 'full_day' {
  const v = val.toLowerCase().replace(/[\s-]+/g, '_');
  if (v === 'fajr' || v === 'subhi') return 'fajr';
  if (v === 'afternoon' || v === 'waaree_booda') return 'afternoon';
  if (v === 'maghrib') return 'maghrib';
  if (v === 'full_day' || v === 'fullday' || v === 'all') return 'full_day';
  return 'morning';
}

function normalizeHifzGrade(val: string): HifzGrade {
  const v = val.toLowerCase().trim();
  if (v.includes('mumtaz')) return 'Mumtaz';
  if (v.includes('jiddan') || v.includes('very good')) return 'Jayyid Jiddan';
  if (v.includes('jayyid') || v.includes('good')) return 'Jayyid';
  if (v.includes('maqbul') || v.includes('pass')) return 'Maqbul';
  if (v.includes('revision') || v.includes('weak')) return 'Needs Revision';
  return 'Jayyid';
}

function normalizeExamType(val: string): 'hifz_oral' | 'tajweed' | 'revision' | 'written' {
  const v = val.toLowerCase().trim();
  if (v.includes('tajweed')) return 'tajweed';
  if (v.includes('rev')) return 'revision';
  if (v.includes('written') || v.includes('shari')) return 'written';
  return 'hifz_oral';
}

function normalizeAssetCategory(val: string): AssetCategory {
  const v = val.toLowerCase().replace(/[\s-]+/g, '_');
  if (v.includes('furn') || v.includes('desk') || v.includes('chair')) return 'furniture';
  if (v.includes('mushaf') || v.includes('book') || v.includes('kitaab')) return 'mushaf_books';
  if (v.includes('elect') || v.includes('comp') || v.includes('laptop')) return 'electronics';
  if (v.includes('audio') || v.includes('mic') || v.includes('proj')) return 'audio_visual';
  if (v.includes('facil') || v.includes('masjid') || v.includes('hall')) return 'facility';
  if (v.includes('stat') || v.includes('pen') || v.includes('paper')) return 'stationery';
  return 'other';
}

function normalizeAssetCondition(val: string): AssetCondition {
  const v = val.toLowerCase().replace(/[\s-]+/g, '_');
  if (v === 'new') return 'new';
  if (v === 'fair') return 'fair';
  if (v.includes('repair')) return 'needs_repair';
  if (v === 'damaged') return 'damaged';
  return 'good';
}

function normalizeAssetStatus(val: string): AssetStatus {
  const v = val.toLowerCase().replace(/[\s-]+/g, '_');
  if (v === 'available') return 'available';
  if (v.includes('maint')) return 'maintenance';
  if (v === 'retired') return 'retired';
  return 'in_use';
}

function normalizeDateString(val: string, fallback: string): string {
  const trimmed = val.trim();
  if (!trimmed) return fallback;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return fallback;
}

function normalizeQuestionType(val: string): QuestionType {
  const v = val.toLowerCase().replace(/[\s-]+/g, '_').trim();
  if (v === 'true_false' || v === 'tf' || v === 'boolean' || v.includes('true/false')) return 'true_false';
  if (v === 'multi_select' || v === 'multiselect' || v === 'checkbox') return 'multi_select';
  if (v === 'numeric' || v === 'number') return 'numeric';
  if (v === 'short' || v === 'short_answer') return 'short';
  if (v === 'long' || v === 'essay' || v === 'long_answer') return 'long';
  if (v === 'oral' || v === 'hifz_oral' || v === 'recitation') return 'oral';
  if (v === 'file') return 'file';
  return 'mcq';
}

function normalizeDifficulty(val: string): DifficultyLevel {
  const v = val.toLowerCase().trim();
  if (v.includes('found') || v.includes('easy') || v.includes('beg')) return 'foundation';
  if (v.includes('adv') || v.includes('hard')) return 'advanced';
  return 'intermediate';
}

function normalizeQuestionStatus(val: string): QuestionStatus {
  const v = val.toLowerCase().trim();
  if (v === 'draft') return 'draft';
  if (v === 'retired') return 'retired';
  return 'approved';
}

export function extractInlineMarksFromPrompt(text: string): {
  cleanText: string;
  marks?: number;
} {
  const raw = String(text || '').trim();
  const match = raw.match(/(?:\(|\[)\s*(?:marks?|pts?|points?|qabxii)?\s*:?\s*(\d+(?:\.\d+)?)\s*(?:marks?|pts?|points?|m|qabxii)?\s*(?:\)|\])\s*$/i);
  if (!match) return { cleanText: raw };
  const parsed = Number(match[1]);
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 200) {
    return { cleanText: raw };
  }
  const cleanText = raw.slice(0, match.index).trim();
  return { cleanText: cleanText || raw, marks: Math.round(parsed * 100) / 100 };
}

export function mapOptionLetterOrTextToId(
  val: string,
  qType: QuestionType,
  options?: QuestionChoice[]
): string {
  const trimmed = String(val || '').trim();
  if (qType === 'true_false') {
    const low = trimmed.toLowerCase();
    return ['false', 'f', 'no', 'soba', 'خطأ', 'b', 'opt_b'].includes(low) ? 'false' : 'true';
  }
  const cleanToken = trimmed
    .replace(/^(?:option|choice|filannoo)\s+/i, '')
    .replace(/[\)\].:]+$/, '')
    .trim()
    .toLowerCase();

  if (['a', 'opt_a', 'option_a', '1'].includes(cleanToken)) return 'opt_a';
  if (['b', 'opt_b', 'option_b', '2'].includes(cleanToken)) return 'opt_b';
  if (['c', 'opt_c', 'option_c', '3'].includes(cleanToken)) return 'opt_c';
  if (['d', 'opt_d', 'option_d', '4'].includes(cleanToken)) return 'opt_d';
  if (['e', 'opt_e', 'option_e', '5'].includes(cleanToken)) return 'opt_e';

  // Automatic full-text match against pre-adjusted Options A-E
  if (options && options.length > 0 && trimmed) {
    const lowFull = trimmed.toLowerCase();
    const matched = options.find(
      (opt) =>
        opt.id.toLowerCase() === lowFull ||
        opt.textEn.trim().toLowerCase() === lowFull ||
        opt.textOm.trim().toLowerCase() === lowFull ||
        (opt.textEn.trim().length > 2 && lowFull.includes(opt.textEn.trim().toLowerCase()))
    );
    if (matched) return matched.id;
  }

  return trimmed || 'opt_a';
}

/**
 * Deterministic parser converting raw text (PDF/Word) or HTML tables into tabular ParsedSpreadsheetResult
 * for either Exam Scores (`exams`) or Exam Question Bank Items (`examQuestions`).
 */
export function parseDocumentContentToBulkRows(params: {
  text: string;
  htmlTables?: Array<string[][]>;
  targetKind: 'exams' | 'examQuestions';
  fileName: string;
}): ParsedSpreadsheetResult {
  const { text, htmlTables = [], targetKind, fileName } = params;

  // 1. Prefer HTML tables (from Word DOCX mammoth.convertToHtml + cheerio) if populated
  for (const matrix of htmlTables) {
    if (matrix.length >= 2) {
      const headers = matrix[0].map((c, i) => String(c || '').trim() || `Column ${i + 1}`);
      const rows = matrix
        .slice(1)
        .map((cells) => {
          const obj: Record<string, string> = {};
          let nonEmpty = false;
          headers.forEach((h, i) => {
            const v = String(cells[i] ?? '').trim();
            obj[h] = v;
            if (v) nonEmpty = true;
          });
          return nonEmpty ? obj : null;
        })
        .filter((r): r is Record<string, string> => r !== null);
      if (rows.length > 0) {
        return {
          fileName,
          sheetName: 'Document Table',
          headers,
          rows,
        };
      }
    }
  }

  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return { fileName, sheetName: 'Document', headers: [], rows: [] };
  }

  // 2. Check for delimited tabular lines (tab, pipe "|", or multi-space aligned PDF columns)
  const splitDelimited = (line: string): string[] => {
    if (line.includes('\t')) return line.split('\t').map((s) => s.trim());
    if (line.includes('|')) {
      return line
        .replace(/^\|+|\|+$/g, '')
        .split('|')
        .map((s) => s.trim());
    }
    if (/\s{2,}/.test(line)) {
      return line.split(/\s{2,}/).map((s) => s.trim());
    }
    if (line.includes(',') && line.split(',').length >= 3) {
      return line.split(',').map((s) => s.trim().replace(/^"|"$/g, ''));
    }
    return [line];
  };

  // Detect a header line inside delimited lines
  const headerIdx = lines.findIndex((line) => {
    const low = line.toLowerCase();
    if (targetKind === 'examQuestions') {
      return (
        (low.includes('prompt') || low.includes('question')) &&
        (low.includes('type') || low.includes('option') || low.includes('mark') || low.includes('answer'))
      );
    }
    return (
      (low.includes('student') || low.includes('code') || low.includes('afq')) &&
      (low.includes('score') || low.includes('grade') || low.includes('juz') || low.includes('exam'))
    );
  });

  if (headerIdx >= 0) {
    const headers = splitDelimited(lines[headerIdx]).filter(Boolean);
    if (headers.length >= 2) {
      const rows: Array<Record<string, string>> = [];
      for (let i = headerIdx + 1; i < lines.length; i++) {
        const cols = splitDelimited(lines[i]);
        if (cols.length < 2) continue;
        const row: Record<string, string> = {};
        let hasContent = false;
        headers.forEach((h, idx) => {
          const val = String(cols[idx] ?? '').trim();
          row[h] = val;
          if (val) hasContent = true;
        });
        if (hasContent) rows.push(row);
      }
      if (rows.length > 0) {
        return {
          fileName,
          sheetName: 'Extracted Table',
          headers,
          rows,
        };
      }
    }
  }

  // 3. Parse natural Q&A Exam Paper format for `examQuestions`
  if (targetKind === 'examQuestions') {
    const questionRows: Array<Record<string, string>> = [];
    let current: Record<string, string> | null = null;

    const flushCurrent = () => {
      if (current && current['Prompt (EN)']?.trim()) {
        if (!current['Question Type']) {
          if (current['Option A'] || current['Option B']) {
            const ansTokens = (current['Correct Answer'] || '').split(/[,;]+/).filter(Boolean);
            current['Question Type'] = ansTokens.length > 1 ? 'multi_select' : 'mcq';
          } else if (['true', 'false', 'dhugaa', 'soba'].includes((current['Correct Answer'] || '').toLowerCase())) {
            current['Question Type'] = 'true_false';
          } else if (/^-?\d+(?:\.\d+)?$/.test((current['Correct Answer'] || '').trim())) {
            current['Question Type'] = 'numeric';
          } else {
            current['Question Type'] = 'short';
          }
        }
        questionRows.push(current);
      }
      current = null;
    };

    for (const line of lines) {
      const qStart = line.match(/^(?:Q\s*\d+|\d+)[\).:\-]\s+(.+)$/i);
      if (qStart) {
        flushCurrent();
        const { cleanText, marks } = extractInlineMarksFromPrompt(qStart[1].trim());
        current = {
          'Question Type': '',
          Subject: "Qur'an & Islamic Studies",
          Difficulty: 'intermediate',
          'Prompt (EN)': cleanText,
          'Prompt (OM)': '',
          'Option A': '',
          'Option B': '',
          'Option C': '',
          'Option D': '',
          'Option E': '',
          'Correct Answer': '',
          'Max Marks': marks !== undefined ? String(marks) : '10',
          Status: 'approved',
          'Marker Guidance': '',
        };
        continue;
      }

      if (!current) continue;

      const omMatch = line.match(/^(?:OM|Oromoo|Prompt\s*\(OM\))\s*:\s*(.+)$/i);
      if (omMatch) {
        current['Prompt (OM)'] = omMatch[1].trim();
        continue;
      }
      const optMatch = line.match(/^(\*?)\s*([A-E])[\).:\-]\s+(.+)$/i);
      if (optMatch) {
        const starPrefix = Boolean(optMatch[1]);
        const letter = optMatch[2].toUpperCase();
        let optText = optMatch[3].trim();
        const inlineCorrect = /\s*(?:\(|\[)\s*(?:correct|answer|sirrii|✓)\s*(?:\)|\])\s*$/i.test(optText) || /\s*[✓*]\s*$/.test(optText);
        if (inlineCorrect) {
          optText = optText
            .replace(/\s*(?:\(|\[)\s*(?:correct|answer|sirrii|✓)\s*(?:\)|\])\s*$/i, '')
            .replace(/\s*[✓*]\s*$/, '')
            .trim();
        }
        current[`Option ${letter}`] = optText;
        if (starPrefix || inlineCorrect) {
          current['Correct Answer'] = current['Correct Answer']
            ? `${current['Correct Answer']},${letter}`
            : letter;
        }
        continue;
      }
      const ansMatch = line.match(/^(?:Ans(?:wer)?|Correct\s*Answer|Answer\s*Key|Key|Deebii(?:\s+Sirrii)?|الإجابة)\s*:\s*(.+)$/i);
      if (ansMatch) {
        current['Correct Answer'] = ansMatch[1].trim();
        continue;
      }
      const marksMatch = line.match(/^(?:Marks|Max\s*Marks|Points|Score|Qabxii|الدرجة)\s*:\s*(\d+(?:\.\d+)?)/i);
      if (marksMatch) {
        current['Max Marks'] = marksMatch[1];
        continue;
      }
      const typeMatch = line.match(/^(?:Type|Question\s*Type)\s*:\s*(.+)$/i);
      if (typeMatch) {
        current['Question Type'] = typeMatch[1].trim();
        continue;
      }
      const subjMatch = line.match(/^Subject\s*:\s*(.+)$/i);
      if (subjMatch) {
        current.Subject = subjMatch[1].trim();
        continue;
      }
      const diffMatch = line.match(/^Difficulty\s*:\s*(.+)$/i);
      if (diffMatch) {
        current.Difficulty = diffMatch[1].trim();
        continue;
      }
      const noteMatch = line.match(/^(?:Guidance|Marker\s*Guidance|Explanation)\s*:\s*(.+)$/i);
      if (noteMatch) {
        current['Marker Guidance'] = noteMatch[1].trim();
        continue;
      }
    }
    flushCurrent();

    if (questionRows.length > 0) {
      return {
        fileName,
        sheetName: 'Q&A Paper',
        headers: BULK_TEMPLATES.examQuestions.columns,
        rows: questionRows,
      };
    }
  }

  // 4. Parse line-by-line Exam Score rows containing AFQ student codes (for `exams`)
  if (targetKind === 'exams') {
    const scoreRows: Array<Record<string, string>> = [];
    for (const line of lines) {
      const afqMatch = line.match(/(AFQ-\d{4}-\d{6})/i);
      if (!afqMatch) continue;
      const parts = splitDelimited(line);
      const code = afqMatch[1].toUpperCase();
      if (parts.length >= 3) {
        const numericCols = parts.filter((p) => /^\d{1,3}$/.test(p));
        const totalScore = numericCols[numericCols.length - 1] || '0';
        const nonCode = parts.filter((p) => !p.toUpperCase().includes(code) && !/^\d{1,3}$/.test(p));
        scoreRows.push({
          'Student Code': code,
          'Student Name': nonCode[0] || '',
          'Exam Type': nonCode.find((s) => /oral|tajw|rev|writ/i.test(s)) || 'hifz_oral',
          'Juz Tested': nonCode.find((s) => /juz/i.test(s)) || 'Juz 1',
          'Total Score': totalScore,
          'Exam Date': todayISOEthiopia(),
        });
      }
    }
    if (scoreRows.length > 0) {
      return {
        fileName,
        sheetName: 'Extracted Scores',
        headers: ['Student Code', 'Student Name', 'Exam Type', 'Juz Tested', 'Total Score', 'Exam Date'],
        rows: scoreRows,
      };
    }
  }

  return { fileName, sheetName: 'Document', headers: [], rows: [] };
}

function findStudentMatch(
  codeRaw: string,
  nameRaw: string,
  students: Student[]
): Student | undefined {
  const code = codeRaw.trim().toLowerCase();
  const name = nameRaw.trim().toLowerCase();
  if (code) {
    const byCode = students.find(
      (s) =>
        s.code.toLowerCase() === code ||
        (s.externalStudentId && s.externalStudentId.toLowerCase() === code)
    );
    if (byCode) return byCode;
  }
  if (name) {
    return students.find((s) => s.fullName.toLowerCase() === name);
  }
  return undefined;
}

export function validateAndMapBulkRows(params: {
  entity: BulkImportEntity;
  rows: Array<Record<string, string>>;
  students: Student[];
  halaqahs: Halaqah[];
  staff?: StaffMember[];
  branches?: BranchDepartment[];
  subjects?: SubjectCourse[];
  gradingScale?: GradingScaleConfig;
  defaultAcademicYear?: string;
}): Array<BulkRowValidationResult> {
  const {
    entity,
    rows,
    students,
    halaqahs,
    staff = [],
    branches = [],
    subjects = [],
    gradingScale,
    defaultAcademicYear = '2026 / 1447H',
  } = params;
  const today = todayISOEthiopia();
  const seenStudentKeys = new Set<string>();
  const seenStudentNames = new Set<string>();
  const seenBranchCodes = new Set<string>();
  const seenSubjectCodes = new Set<string>();
  const seenStaffNames = new Set<string>();

  return rows.map((raw, idx) => {
    const rowIndex = idx + 1;
    const errors: string[] = [];
    const warnings: string[] = [];

    if (entity === 'students') {
      const externalStudentId = getField(raw, ['ID Barataa', 'Student ID', 'External Student ID']);
      const rawBranchInput = getField(raw, ['Damee Barnootaa', 'Koodii Damee', 'Branch Code', 'Branch']);
      const resolvedDamee = rawBranchInput
        ? generateKoodiiDameeFromSelections([rawBranchInput], branches.length ? branches : undefined)
        : { branchCodes: [], branchNames: [], koodiiDamee: '' };
      const branchCode = resolvedDamee.koodiiDamee || rawBranchInput;
      const fullName = getField(raw, ['Full Name', 'fullName', 'Maqaa Guutuu', 'Student Name', 'Name', 'Maqaa']);
      const genderRaw = getField(raw, ['Gender', 'Sex', 'Saala']);
      const gender = normalizeGender(genderRaw || 'male');
      const dob = getField(raw, ['DOB', 'Date of Birth', 'BirthDate']);
      const ageNum = Number(getField(raw, ['Age', 'Umrii'])) || 12;
      const studentPhone = getField(raw, ['Student Phone', 'Bilbila']);
      const isOromoTemplate =
        externalStudentId !== '' ||
        branchCode !== '' ||
        'Maqaa Guutuu' in raw ||
        'Nama Quunnamuu' in raw ||
        'Bilbila Nama Quunnamuu' in raw;
      let guardianName = getField(raw, ['Guardian Name', 'guardianName', 'Nama Quunnamuu', 'Parent Name', 'Guardian', 'Maqaa Maatii']);
      let guardianPhone = getField(raw, ['Guardian Phone', 'guardianPhone', 'Bilbila Nama Quunnamuu', 'Parent Phone', 'Phone', 'Bilbila']);
      if (!guardianPhone && studentPhone.length >= 6) {
        guardianPhone = studentPhone;
      }
      if (isOromoTemplate && !guardianName && fullName.length >= 2) {
        guardianName = 'Parent / Guardian';
        warnings.push('Nama Quunnamuu defaulted to Parent / Guardian');
      }
      if (isOromoTemplate && !guardianPhone && fullName.length >= 2) {
        guardianPhone = '0900000000';
        warnings.push('Bilbila Nama Quunnamuu defaulted to 0900000000');
      }
      const address = getField(raw, ['Address', 'Teessoo']) || 'Chiro, West Hararghe';
      const levelOrGrade = getField(raw, ['Kutaa/Level', 'Level', 'Kutaa']);
      const semester = getField(raw, ['Semester', 'Term']);
      const trackRaw = getField(raw, ['Track', 'Study Track', 'Sagantaa']) || levelOrGrade;
      const track = normalizeTrack(trackRaw);
      const halaqahName = getField(raw, ['Halaqah Group', 'Halaqah', 'Class']) || levelOrGrade;
      const programRaw = getField(raw, ['Sagantaa Barnootaa', 'Program', 'Current Surah', 'Surah']) || 'HIFZII QURAANAA';
      const sagantaaBarnootaa = programRaw
        .split(/[,;|]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const currentSurah = programRaw;
      const juzNum = Math.min(30, Math.max(0, Number(getField(raw, ['Juz Level', 'Juz', 'Juz Completed'])) || 0));
      const nationality = getField(raw, ['Nationality']) || 'Ethiopian';
      const emergencyContact = getField(raw, ['Emergency Contact', 'Emergency Phone']);
      const academicYear = getField(raw, ['Academic Year']) || defaultAcademicYear;
      const sponsorshipRaw = getField(raw, ['Sponsorship Eligible', 'Sponsorship']).toLowerCase();
      const sponsorshipEligible = ['yes', 'true', '1', 'eeyyee'].includes(sponsorshipRaw);
      const enrollmentDate = normalizeDateString(getField(raw, ['Guyyaa Galmee', 'Enrollment Date']), today);
      const renewalDate = getField(raw, ['Guyyaa Haaromsaa', 'Renewal Date']);
      const studyCondition = getField(raw, ['Haala Barnootaa', 'Study Condition']);
      const status = normalizeStudentStatus(getField(raw, ['Status', 'Haala Barnootaa']));
      const notes = getField(raw, ['Notes', 'Yaada', 'Remarks']);
      const duplicateFlagRaw = getField(raw, ['Duplicate Maqaa']);

      if (fullName.length < 2 || fullName.length > 120) {
        errors.push('Full Name must be 2–120 characters');
      }
      if (!gender) {
        errors.push(`Invalid gender "${genderRaw}" (expected male/female)`);
      }
      if (guardianName.length < 2 || guardianName.length > 120) {
        errors.push('Guardian Name must be 2–120 characters');
      }
      if (guardianPhone.length < 6 || guardianPhone.length > 32) {
        errors.push('Guardian Phone must be 6–32 characters');
      }

      const matchedHalaqah = halaqahName
        ? halaqahs.find((h) => h.name.toLowerCase() === halaqahName.toLowerCase())
        : undefined;
      if (halaqahName && !matchedHalaqah && !levelOrGrade) {
        warnings.push(`Halaqah "${halaqahName}" not matched; saved as text/unassigned`);
      }

      const dupExisting = detectDuplicateStudent({ fullName, guardianPhone, dob }, students);
      const batchKey = `${fullName.toLowerCase()}::${guardianPhone.replace(/\D+/g, '')}`;
      const dupInBatch = seenStudentKeys.has(batchKey);
      if (batchKey !== '::') seenStudentKeys.add(batchKey);

      const nameKey = fullName.trim().toLowerCase();
      const sameNameExisting = nameKey
        ? students.find((s) => s.fullName.trim().toLowerCase() === nameKey)
        : undefined;
      const sameNameBatch = nameKey ? seenStudentNames.has(nameKey) : false;
      if (nameKey) seenStudentNames.add(nameKey);
      if (duplicateFlagRaw || (!dupExisting && !dupInBatch && (sameNameExisting || sameNameBatch))) {
        warnings.push('Duplicate Maqaa flagged — verify identical learner name');
      }

      let rowStatus: 'valid' | 'duplicate' | 'error' = errors.length > 0 ? 'error' : 'valid';
      if (errors.length === 0 && (dupExisting || dupInBatch)) {
        rowStatus = 'duplicate';
        warnings.push(
          dupExisting
            ? `Matches existing student ${dupExisting.code} (${dupExisting.fullName})`
            : 'Duplicate student row inside spreadsheet'
        );
      }

      return {
        rowIndex,
        raw,
        status: rowStatus,
        errors,
        warnings,
        displayLabel: `${externalStudentId ? `[${externalStudentId}] ` : ''}${fullName || 'Unnamed'} · ${guardianPhone || 'No phone'}`,
        payload:
          errors.length === 0
            ? {
                fullName,
                dob,
                age: Math.min(90, Math.max(3, ageNum)),
                gender: gender || 'male',
                guardianIds: [],
                guardianName,
                guardianPhone,
                address,
                track,
                currentSurah,
                juzLevel: juzNum,
                halaqahId: matchedHalaqah?.id || '',
                halaqahGroup: matchedHalaqah?.name || halaqahName || '',
                status,
                sponsorshipEligible,
                sponsorId: '',
                enrollmentDate,
                admissionSource: 'bulk_import',
                nationality,
                ...(emergencyContact ? { emergencyContact } : {}),
                ...(externalStudentId ? { externalStudentId } : {}),
                ...(branchCode ? { branchCode } : {}),
                ...(resolvedDamee.branchCodes.length ? { branchCodes: resolvedDamee.branchCodes, branchNames: resolvedDamee.branchNames } : {}),
                ...(sagantaaBarnootaa.length ? { sagantaaBarnootaa, program: sagantaaBarnootaa.join(', ') } : {}),
                ...(studentPhone ? { phone: studentPhone } : {}),
                ...(levelOrGrade ? { levelOrGrade } : {}),
                ...(semester ? { semester } : {}),
                ...(renewalDate ? { renewalDate } : {}),
                ...(studyCondition ? { studyCondition } : {}),
                academicYear,
                notes,
              }
            : undefined,
      };
    }

    if (entity === 'branches') {
      const code = getField(raw, ['Koodii', 'Branch Code', 'Code']);
      const name = getField(raw, ['Maqaa Damee', 'Branch Name', 'Name']);
      const programType = getField(raw, ['Gosa Sagantaa', 'Program Type', 'Program']) || 'Hifz & Islamic Studies';
      const semesterOrYear = getField(raw, ['Semester/Waggaa', 'Semester', 'Academic Year']) || defaultAcademicYear;
      const studentLimit = Math.max(0, Math.round(Number(getField(raw, ['Daangaa Barattootaa', 'Student Limit', 'Max Students'])) || 100));
      const teacherLimit = Math.max(0, Math.round(Number(getField(raw, ['Daangaa Barsiisotaa', 'Teacher Limit', 'Max Teachers'])) || 10));
      const statusRaw = getField(raw, ['Haala', 'Status']).toLowerCase();
      const status = (
        statusRaw.includes('inact') || statusRaw.includes('cuf')
          ? 'inactive'
          : statusRaw.includes('arch')
            ? 'archived'
            : 'active'
      ) as 'active' | 'inactive' | 'archived';
      const notes = getField(raw, ['Yaada', 'Notes']);

      if (code.length < 1 || code.length > 40) errors.push('Koodii Damee must be 1–40 characters');
      if (name.length < 2 || name.length > 120) errors.push('Maqaa Damee must be 2–120 characters');

      const codeLower = code.toLowerCase();
      const dupBranch =
        (codeLower && branches.some((b) => b.code.toLowerCase() === codeLower)) ||
        (codeLower && seenBranchCodes.has(codeLower));
      if (codeLower) seenBranchCodes.add(codeLower);
      if (errors.length === 0 && dupBranch) {
        warnings.push(`Branch code "${code}" already exists`);
      }

      return {
        rowIndex,
        raw,
        status: errors.length > 0 ? 'error' : dupBranch ? 'duplicate' : 'valid',
        errors,
        warnings,
        displayLabel: `${code || '?'} · ${name || 'Unnamed Branch'} (${studentLimit} stu / ${teacherLimit} tchr)`,
        payload:
          errors.length === 0
            ? {
                code,
                name,
                programType,
                semesterOrYear,
                studentLimit,
                teacherLimit,
                status,
                notes,
              }
            : undefined,
      };
    }

    if (entity === 'subjects') {
      const subjectCode = getField(raw, ['ID', 'Subject Code', 'Code']);
      const branchCode = getField(raw, ['Koodii Damee', 'Branch Code']);
      const name = getField(raw, ['Maqaa Barnootaa', 'Subject Name', 'Course Name', 'Name']);
      const semester = getField(raw, ['Semester', 'Term']) || 'Semester 1';
      const hoursPerWeek = Math.max(0, Number(getField(raw, ["Sa'aatii/Torban", 'Hours/Week', 'Hours Per Week', 'Hours'])) || 4);
      const teacherRef = getField(raw, ['Barsiisaa ID', 'Teacher ID', 'Muallim ID']);
      const matchedTeacher = teacherRef
        ? staff.find(
            (s) =>
              s.id === teacherRef ||
              s.staffCode.toLowerCase() === teacherRef.toLowerCase() ||
              s.fullName.toLowerCase() === teacherRef.toLowerCase()
          )
        : undefined;
      const assessmentType = getField(raw, ['Gosa Madaallii', 'Assessment Type']) || 'Written & Oral';
      const scoreWeightPct = Math.min(100, Math.max(0, Number(getField(raw, ['Ulfaatina Qabxii', 'Weight %', 'Score Weight'])) || 100));
      const goal = getField(raw, ['Kaayyoo', 'Goal', 'Objective']);
      const notes = getField(raw, ['Yaada', 'Notes']);

      if (subjectCode.length < 1 || subjectCode.length > 40) errors.push('Subject ID/Code must be 1–40 characters');
      if (name.length < 2 || name.length > 140) errors.push('Maqaa Barnootaa must be 2–140 characters');

      const codeLower = subjectCode.toLowerCase();
      const dupSubj =
        (codeLower && subjects.some((s) => s.subjectCode.toLowerCase() === codeLower)) ||
        (codeLower && seenSubjectCodes.has(codeLower));
      if (codeLower) seenSubjectCodes.add(codeLower);
      if (errors.length === 0 && dupSubj) {
        warnings.push(`Subject "${subjectCode}" already exists`);
      }

      return {
        rowIndex,
        raw,
        status: errors.length > 0 ? 'error' : dupSubj ? 'duplicate' : 'valid',
        errors,
        warnings,
        displayLabel: `${subjectCode || '?'} · ${name || 'Unnamed Subject'} (${hoursPerWeek}h/wk · ${scoreWeightPct}%)`,
        payload:
          errors.length === 0
            ? {
                subjectCode,
                branchCode,
                name,
                semester,
                hoursPerWeek,
                ...(matchedTeacher
                  ? { teacherId: matchedTeacher.id, teacherName: matchedTeacher.fullName }
                  : teacherRef
                    ? { teacherId: teacherRef }
                    : {}),
                assessmentType,
                scoreWeightPct,
                goal,
                notes,
              }
            : undefined,
      };
    }

    if (entity === 'staff') {
      const staffCode = getField(raw, ['ID Barsiisaa', 'Staff Code', 'Teacher ID', 'Code']);
      const rawStaffBranch = getField(raw, ['Koodii Damee', 'Dameewwan', 'Branch Code']);
      const resolvedStaffDamee = rawStaffBranch
        ? generateKoodiiDameeFromSelections([rawStaffBranch], branches.length ? branches : undefined)
        : { branchCodes: [], branchNames: [], koodiiDamee: '' };
      const branchCode = resolvedStaffDamee.koodiiDamee || rawStaffBranch;
      const fullName = getField(raw, ['Maqaa Guutuu', 'Full Name', 'Name']);
      const phone = getField(raw, ['Bilbila', 'Phone']);
      const jobTitle = getField(raw, ['Gosa Hojii', 'Job Type', 'Role']);
      const role = normalizeStaffRole(jobTitle);
      const teachingSubjects = getField(raw, ['Barnoota Kennu', 'Subjects Taught', 'Subjects']);
      const levelOrRank = getField(raw, ['Sadarkaa', 'Level', 'Qualification', 'Rank']) || 'Haafizul Qur’aan & Ijaazah';
      const assignmentDate = normalizeDateString(getField(raw, ['Guyyaa Ramaddii', 'Join Date', 'Assignment Date']), today);
      const statusRaw = getField(raw, ['Haala', 'Status']).toLowerCase();
      const employmentStatus = (
        statusRaw.includes('leave') || statusRaw.includes('boqon')
          ? 'on_leave'
          : statusRaw.includes('inact')
            ? 'inactive'
            : statusRaw.includes('arch')
              ? 'archived'
              : 'active'
      ) as 'active' | 'on_leave' | 'inactive' | 'archived';
      const attPctRaw = getField(raw, ['Attendance %', 'Attendance']);
      const evalRaw = getField(raw, ['Qabxii Madaallii', 'Evaluation Score']);
      const attendancePct = attPctRaw !== '' ? Math.min(100, Math.max(0, Number(attPctRaw) || 0)) : undefined;
      const evaluationScore = evalRaw !== '' ? Math.min(100, Math.max(0, Number(evalRaw) || 0)) : undefined;
      const notes = getField(raw, ['Yaada', 'Notes']);
      const duplicateFlagRaw = getField(raw, ['Duplicate Maqaa']);

      if (fullName.length < 2 || fullName.length > 120) {
        errors.push('Maqaa Guutuu must be 2–120 characters');
      }
      const nameLower = fullName.trim().toLowerCase();
      const dupExisting =
        (staffCode && staff.some((s) => s.staffCode.toLowerCase() === staffCode.toLowerCase())) ||
        (nameLower && staff.some((s) => s.fullName.trim().toLowerCase() === nameLower));
      const dupBatch = nameLower ? seenStaffNames.has(nameLower) : false;
      if (nameLower) seenStaffNames.add(nameLower);
      if (duplicateFlagRaw || dupExisting || dupBatch) {
        warnings.push('Duplicate Maqaa / existing teacher matched');
      }

      return {
        rowIndex,
        raw,
        status: errors.length > 0 ? 'error' : dupExisting || dupBatch ? 'duplicate' : 'valid',
        errors,
        warnings,
        displayLabel: `${staffCode || 'AUTO'} · ${fullName || 'Unnamed'} (${role})`,
        payload:
          errors.length === 0
            ? {
                ...(staffCode ? { staffCode, mergedStaffCodes: staffCode } : {}),
                fullName,
                role,
                ...(jobTitle ? { jobTitle } : {}),
                phone: phone || '(Hin ibsamne)',
                qualification: levelOrRank,
                employmentStatus,
                contractType: 'full_time',
                assignedHalaqahIds: [],
                joinDate: assignmentDate,
                ...(branchCode ? { branchCode } : {}),
                ...(resolvedStaffDamee.branchCodes.length ? { branchCodes: resolvedStaffDamee.branchCodes } : {}),
                ...(teachingSubjects ? { teachingSubjects } : {}),
                ...(levelOrRank ? { levelOrRank } : {}),
                assignmentDate,
                ...(attendancePct !== undefined ? { attendancePct } : {}),
                ...(evaluationScore !== undefined ? { evaluationScore } : {}),
                ...(notes ? { notes } : {}),
                active: employmentStatus === 'active',
              }
            : undefined,
      };
    }

    if (entity === 'attendance') {
      const externalRecordId = getField(raw, ['ID', 'Record ID']);
      const branchCode = getField(raw, ['Koodii Damee', 'Branch Code']);
      const studentCode = getField(raw, ['Student Code', 'ID Barataa', 'Code', 'AFQ Code']);
      const studentName = getField(raw, ['Student Name', 'Maqaa Guutuu', 'Full Name', 'Name']);
      const st = findStudentMatch(studentCode, studentName, students);
      const dateStr = normalizeDateString(getField(raw, ['Date', 'Guyyaa', 'Attendance Date']), today);
      const rawSessionText = getField(raw, ['Session', 'Barnoota/Session', 'Period']) || 'morning';
      const session = normalizeSession(rawSessionText);
      const attStatusRaw = getField(raw, ['Status', 'Attendance Status']);
      const argameRaw = getField(raw, ['Argame', 'Present']);
      const hafeeRaw = getField(raw, ['Hafee', 'Absent']);
      let attStatus = attStatusRaw ? normalizeAttendanceStatus(attStatusRaw) : null;
      if (!attStatus) {
        const presentMarked = isTruthyPresenceFlag(argameRaw);
        const absentMarked = isTruthyPresenceFlag(hafeeRaw);
        if (presentMarked && !absentMarked) attStatus = 'Present';
        else if (absentMarked) attStatus = 'Absent';
      }
      const reason = getField(raw, ['Reason', 'Sababa', 'Note', 'Remarks']);

      if (!st) {
        errors.push(`Student not found (${studentCode || studentName || 'missing code/name'})`);
      }
      if (!attStatus) {
        errors.push(
          `Invalid status "${attStatusRaw || `${argameRaw}/${hafeeRaw}`}" (expected Status or Argame/Hafee)`
        );
      }

      return {
        rowIndex,
        raw,
        status: errors.length > 0 ? 'error' : 'valid',
        errors,
        warnings,
        displayLabel: `${st ? `${st.code} (${st.fullName})` : studentCode || studentName || 'Unknown'} · ${dateStr} · ${attStatus || attStatusRaw}`,
        payload:
          errors.length === 0 && st && attStatus
            ? {
                recordType: 'student',
                targetId: st.id,
                targetName: st.fullName,
                targetCode: st.code,
                halaqahId: st.halaqahId || '',
                date: dateStr,
                session,
                status: attStatus,
                reason: reason.slice(0, 300),
                qrVerified: false,
                ...(externalRecordId ? { externalRecordId } : {}),
                ...(branchCode ? { branchCode } : {}),
                ...(rawSessionText ? { subjectName: rawSessionText } : {}),
              }
            : undefined,
      };
    }

    if (entity === 'hifzLogs') {
      const studentCode = getField(raw, ['Student Code', 'Code']);
      const studentName = getField(raw, ['Student Name', 'Full Name', 'Name']);
      const st = findStudentMatch(studentCode, studentName, students);
      const dateStr = normalizeDateString(getField(raw, ['Date']), today);
      const currentSurah = getField(raw, ['Current Surah', 'Surah']) || st?.currentSurah || 'Al-Baqarah';
      const sabaqRange = getField(raw, ['Sabaq Range', 'Sabaq', 'Ayah Range']) || 'Aayah 1-10';
      const sabaqPages = Math.max(0.5, Number(getField(raw, ['Sabaq Pages', 'Pages'])) || 1);
      const sabqiJuz = getField(raw, ['Sabqi Juz', 'Sabqi']) || 'Juz 1';
      const manzilJuz = getField(raw, ['Manzil Juz', 'Manzil']) || 'Juz 30';
      const grade = normalizeHifzGrade(getField(raw, ['Grade', 'Evaluation']));
      const remarks = getField(raw, ['Remarks', 'Notes']);

      if (!st) {
        errors.push(`Student not found (${studentCode || studentName || 'missing'})`);
      }
      if (!sabaqRange || sabaqRange.length > 120) {
        errors.push('Sabaq Range must be 1–120 characters');
      }

      return {
        rowIndex,
        raw,
        status: errors.length > 0 ? 'error' : 'valid',
        errors,
        warnings,
        displayLabel: `${st ? st.code : studentCode || studentName} · ${currentSurah} (${sabaqRange}) · ${grade}`,
        payload:
          errors.length === 0 && st
            ? {
                studentId: st.id,
                studentName: st.fullName,
                studentCode: st.code,
                halaqahId: st.halaqahId || '',
                date: dateStr,
                sabaqRange,
                sabaqPages,
                currentSurah,
                sabqiJuz,
                manzilJuz,
                grade,
                remarks,
                reviewStatus: 'submitted',
              }
            : undefined,
      };
    }

    if (entity === 'exams') {
      const externalExamId = getField(raw, ['ID Qabxii', 'Exam ID']);
      const branchCode = getField(raw, ['Koodii Damee', 'Branch Code']);
      const studentCode = getField(raw, ['Student Code', 'ID Barataa', 'Code']);
      const studentName = getField(raw, ['Student Name', 'Maqaa Guutuu', 'Full Name', 'Name']);
      const st = findStudentMatch(studentCode, studentName, students);
      const examDate = normalizeDateString(getField(raw, ['Exam Date', 'Guyyaa', 'Date']), today);
      const qormaataRaw = getField(raw, ['Exam Type', 'Qormaata', 'Type']);
      const examType = normalizeExamType(qormaataRaw);
      const subjectIdOrName = getField(raw, ['ID Barnootaa', 'Subject ID', 'Subject']);
      const matchedSubject = subjectIdOrName
        ? subjects.find(
            (sub) =>
              sub.id === subjectIdOrName ||
              sub.subjectCode.toLowerCase() === subjectIdOrName.toLowerCase() ||
              sub.name.toLowerCase() === subjectIdOrName.toLowerCase()
          )
        : undefined;
      const subject = matchedSubject?.name || subjectIdOrName || 'Qur’aan & Tajweed';
      const juzTested = getField(raw, ['Juz Tested', 'Juz']) || qormaataRaw || 'Juz 1';
      const oralRaw = getField(raw, ['Oral Score', 'Oral']);
      const tajweedRaw = getField(raw, ['Tajweed Score', 'Tajweed']);
      const writtenRaw = getField(raw, ['Written Score', 'Written']);
      const totalRaw = getField(raw, ['Total Score', 'Qabxii', 'Score']);
      const pctRaw = getField(raw, ['%', 'Percentage', 'Percent']);

      const oralScore = oralRaw !== '' ? Math.max(0, Number(oralRaw) || 0) : undefined;
      const tajweedScore = tajweedRaw !== '' ? Math.max(0, Number(tajweedRaw) || 0) : undefined;
      const writtenScore = writtenRaw !== '' ? Math.max(0, Number(writtenRaw) || 0) : undefined;
      const computedSum =
        totalRaw !== ''
          ? Number(totalRaw)
          : oralScore !== undefined || tajweedScore !== undefined || writtenScore !== undefined
            ? (oralScore ?? 0) + (tajweedScore ?? 0) + (writtenScore ?? 0)
            : pctRaw !== ''
              ? Number(pctRaw)
              : NaN;

      if (!st) {
        errors.push(`Student not found (${studentCode || studentName || 'missing'})`);
      }
      if (Number.isNaN(computedSum) || computedSum < 0 || computedSum > 100) {
        errors.push(`Score must be between 0 and 100 (got "${totalRaw || pctRaw || computedSum}")`);
      }

      const scale: GradingScaleConfig = gradingScale || {
        mumtazMin: 90,
        jayyidJiddanMin: 80,
        jayyidMin: 70,
        maqbulMin: 60,
      };
      const scoreNum = Math.min(100, Math.max(0, Math.round(Number(computedSum) || 0)));
      const percentageNum =
        pctRaw !== '' && Number.isFinite(Number(pctRaw))
          ? Math.min(100, Math.max(0, Math.round(Number(pctRaw) * 100) / 100))
          : scoreNum;
      const explicitGrade = getField(raw, ['Grade']);
      const grade = explicitGrade || computeExamGrade(percentageNum, scale);
      const attendanceStateRaw = getField(raw, ['Attendance State']).toLowerCase();
      const attendanceState = (
        ['present', 'absent', 'exempt', 'incomplete'].includes(attendanceStateRaw)
          ? attendanceStateRaw
          : 'present'
      ) as 'present' | 'absent' | 'exempt' | 'incomplete';
      const academicYear = getField(raw, ['Academic Year']) || defaultAcademicYear;
      const semester = getField(raw, ['Semester', 'Term']) || 'Term 1';
      const teacherRef = getField(raw, ['Barsiisaa ID', 'Teacher ID']);
      const comments = getField(raw, ['Comments', 'Yaada', 'Remarks']);

      return {
        rowIndex,
        raw,
        status: errors.length > 0 ? 'error' : 'valid',
        errors,
        warnings,
        displayLabel: `${st ? st.code : studentCode || studentName} · ${subject} (${scoreNum}/100 · ${percentageNum}% · ${grade})`,
        payload:
          errors.length === 0 && st
            ? {
                studentId: st.id,
                studentName: st.fullName,
                studentCode: st.code,
                halaqahId: st.halaqahId || '',
                examDate,
                examType,
                subject,
                juzTested,
                ...(oralScore !== undefined ? { oralScore } : {}),
                ...(tajweedScore !== undefined ? { tajweedScore } : {}),
                ...(writtenScore !== undefined ? { writtenScore } : {}),
                totalScore: scoreNum,
                maximumScore: 100,
                percentage: percentageNum,
                grade,
                attendanceState,
                academicYear,
                term: semester,
                semester,
                ...(externalExamId ? { externalExamId } : {}),
                ...(branchCode ? { branchCode } : {}),
                ...(matchedSubject?.id || subjectIdOrName ? { subjectId: matchedSubject?.id || subjectIdOrName } : {}),
                ...(teacherRef ? { teacherId: teacherRef } : {}),
                approvalStatus: 'marked',
                comments,
              }
            : undefined,
      };
    }

    if (entity === 'teacherEvaluations') {
      const evaluationCode = getField(raw, ['ID', 'Evaluation ID']);
      const branchCode = getField(raw, ['Koodii Damee', 'Branch Code']);
      const staffRef = getField(raw, ['ID Barsiisaa', 'Staff Code', 'Teacher ID', 'Staff ID']);
      const matchedStaff = staffRef
        ? staff.find(
            (s) =>
              s.id === staffRef ||
              s.staffCode.toLowerCase() === staffRef.toLowerCase() ||
              s.fullName.toLowerCase() === staffRef.toLowerCase()
          )
        : undefined;
      const date = normalizeDateString(getField(raw, ['Guyyaa', 'Date']), today);
      const lessonPrepScore = Math.min(100, Math.max(0, Number(getField(raw, ['Qophii Barnootaa', 'Lesson Prep'])) || 0));
      const teachingMethodScore = Math.min(100, Math.max(0, Number(getField(raw, ['Sirna Barsiisuu', 'Teaching Method'])) || 0));
      const studentTrackingScore = Math.min(100, Math.max(0, Number(getField(raw, ['Hordoffii Barattootaa', 'Student Tracking'])) || 0));
      const punctualityScore = Math.min(100, Math.max(0, Number(getField(raw, ['Yeroo Eeguu', 'Punctuality'])) || 0));
      const totalRaw = getField(raw, ['Qabxii Waliigalaa', 'Total Score']);
      const totalScore =
        totalRaw !== '' && Number.isFinite(Number(totalRaw))
          ? Math.min(400, Math.max(0, Number(totalRaw)))
          : lessonPrepScore + teachingMethodScore + studentTrackingScore + punctualityScore;
      const evaluatorName = getField(raw, ['Nama Madaale', 'Evaluator']) || 'Director Office';
      const improvementAction = getField(raw, ["Tarkaanfii Fooyya'aa", 'Improvement Action', 'Action Plan']);
      const notes = getField(raw, ['Yaada', 'Notes']);

      if (!staffRef) {
        errors.push('ID Barsiisaa is required');
      } else if (!matchedStaff && staff.length > 0) {
        warnings.push(`Teacher "${staffRef}" not in loaded directory; stored by code`);
      }

      return {
        rowIndex,
        raw,
        status: errors.length > 0 ? 'error' : 'valid',
        errors,
        warnings,
        displayLabel: `${matchedStaff ? `${matchedStaff.staffCode} (${matchedStaff.fullName})` : staffRef || 'Unknown'} · ${date} · ${totalScore} pts`,
        payload:
          errors.length === 0
            ? {
                ...(evaluationCode ? { evaluationCode } : {}),
                ...(branchCode ? { branchCode } : {}),
                staffId: matchedStaff?.id || staffRef,
                staffCode: matchedStaff?.staffCode || staffRef,
                staffName: matchedStaff?.fullName || staffRef,
                date,
                lessonPrepScore,
                teachingMethodScore,
                studentTrackingScore,
                punctualityScore,
                totalScore,
                evaluatorName,
                improvementAction,
                notes,
              }
            : undefined,
      };
    }

    if (entity === 'examQuestions') {
      const type = normalizeQuestionType(getField(raw, ['Question Type', 'Type', 'Format']));
      const subject = getField(raw, ['Subject', 'Course', 'Topic']) || "Qur'an & Tajwiid";
      const difficulty = normalizeDifficulty(getField(raw, ['Difficulty', 'Level']));
      const status = normalizeQuestionStatus(getField(raw, ['Status']));
      const rawPromptEn = getField(raw, ['Prompt (EN)', 'Prompt', 'Question', 'Question Text', 'Stem']);
      const extractedPrompt = extractInlineMarksFromPrompt(rawPromptEn);
      const promptEn = extractedPrompt.cleanText;
      const promptOm = getField(raw, ['Prompt (OM)', 'Gaaffii', 'Oromo Prompt']) || promptEn;
      const optA = getField(raw, ['Option A', 'A', 'Choice A']);
      const optB = getField(raw, ['Option B', 'B', 'Choice B']);
      const optC = getField(raw, ['Option C', 'C', 'Choice C']);
      const optD = getField(raw, ['Option D', 'D', 'Choice D']);
      const optE = getField(raw, ['Option E', 'E', 'Choice E']);
      const correctRaw = getField(raw, [
        'Correct Answer',
        'Answer Key',
        'Answer',
        'Key',
        'Deebii',
        'Expected Answer',
      ]);
      const marksFieldStr = getField(raw, ['Max Marks', 'Marks', 'Points', 'Point', 'Score', 'Qabxii']);
      const parsedMarks = marksFieldStr ? Number(marksFieldStr) : extractedPrompt.marks;
      const maxMarks =
        parsedMarks !== undefined && Number.isFinite(parsedMarks) && parsedMarks > 0
          ? Math.min(200, Math.round(parsedMarks * 100) / 100)
          : 10;
      const markerGuidanceEn = getField(raw, ['Marker Guidance', 'Explanation', 'Guidance', 'Notes']);
      const tagsRaw = getField(raw, ['Tags', 'Categories']);

      if (promptEn.length < 2 || promptEn.length > 4000) {
        errors.push('Prompt (EN) must be 2–4000 characters');
      }

      let options: QuestionChoice[] | undefined;
      if (type === 'mcq' || type === 'multi_select') {
        const list: QuestionChoice[] = [];
        if (optA) list.push({ id: 'opt_a', textEn: optA, textOm: optA });
        if (optB) list.push({ id: 'opt_b', textEn: optB, textOm: optB });
        if (optC) list.push({ id: 'opt_c', textEn: optC, textOm: optC });
        if (optD) list.push({ id: 'opt_d', textEn: optD, textOm: optD });
        if (optE) list.push({ id: 'opt_e', textEn: optE, textOm: optE });
        if (list.length < 2) {
          errors.push('MCQ/Multi-select questions require at least Option A and Option B');
        } else {
          options = list;
        }
      } else if (type === 'true_false') {
        options = [
          { id: 'true', textEn: optA || 'True', textOm: 'Dhugaa' },
          { id: 'false', textEn: optB || 'False', textOm: 'Soba' },
        ];
      }

      if ((type === 'mcq' || type === 'true_false') && !correctRaw) {
        warnings.push('No Correct Answer provided; defaulted key to first option');
      }

      const tags = Array.from(
        new Set(
          [
            subject.toLowerCase().replace(/\s+/g, '-'),
            type,
            difficulty,
            ...tagsRaw
              .split(/[,;]/)
              .map((t) => t.trim().toLowerCase())
              .filter(Boolean),
          ].filter(Boolean)
        )
      );

      // Build separated private key payload (NEVER merged into questionPayload)
      const keyPayload: Record<string, unknown> = {
        markerGuidanceEn,
      };
      if (type === 'mcq' || type === 'true_false') {
        keyPayload.correctOptionId = mapOptionLetterOrTextToId(
          correctRaw || (type === 'true_false' ? 'true' : 'opt_a'),
          type,
          options
        );
      } else if (type === 'multi_select') {
        const parts = (correctRaw || 'A')
          .split(/[,;]+/)
          .map((p) => p.trim())
          .filter(Boolean)
          .flatMap((part) => {
            const singleLetters = part.split(/\s+/);
            if (singleLetters.every((tok) => /^[A-E]$/i.test(tok))) {
              return singleLetters.map((tok) => mapOptionLetterOrTextToId(tok, 'mcq', options));
            }
            return [mapOptionLetterOrTextToId(part, 'mcq', options)];
          });
        keyPayload.correctOptionIds = Array.from(new Set(parts));
      } else if (type === 'numeric') {
        const num = Number(correctRaw);
        keyPayload.numericTarget = Number.isFinite(num) ? num : 0;
        keyPayload.numericTolerance = 0;
      } else if (correctRaw) {
        keyPayload.sampleExpectedAnswerEn = correctRaw;
      }

      const questionPayload: Record<string, unknown> = {
        type,
        version: 1,
        status,
        difficulty,
        promptEn,
        promptOm,
        ...(options ? { options } : {}),
        maxMarks,
        tags,
      };

      const keyBadge =
        keyPayload.correctOptionId
          ? String(keyPayload.correctOptionId).replace('opt_', '').toUpperCase()
          : Array.isArray(keyPayload.correctOptionIds)
            ? keyPayload.correctOptionIds.map((id) => String(id).replace('opt_', '').toUpperCase()).join(',')
            : keyPayload.numericTarget !== undefined
              ? String(keyPayload.numericTarget)
              : keyPayload.sampleExpectedAnswerEn
                ? 'Text Key'
                : 'Manual';

      return {
        rowIndex,
        raw,
        status: errors.length > 0 ? 'error' : 'valid',
        errors,
        warnings,
        displayLabel: `[${type.toUpperCase()} · ${options ? `${options.length} opts` : 'Open'}] ${promptEn.slice(0, 58)}${promptEn.length > 58 ? '…' : ''} (${maxMarks} pts · Key: ${keyBadge})`,
        payload:
          errors.length === 0
            ? {
                questionPayload,
                keyPayload,
              }
            : undefined,
      };
    }

    // assets
    const name = getField(raw, ['Item Name', 'Asset Name', 'Name']);
    const category = normalizeAssetCategory(getField(raw, ['Category']));
    const branchOrLocation = getField(raw, ['Branch / Location', 'Branch', 'Location']) || 'D01 — Damee Masjiid-Annuur';
    const custodianName = getField(raw, ['Custodian Name', 'Custodian']) || 'Markaz Custodian';
    const serialNumber = getField(raw, ['Serial Number', 'Serial', 'Model']);
    const quantity = Math.max(1, Math.round(Number(getField(raw, ['Quantity', 'Qty'])) || 1));
    const unitValueETB = Math.max(0, roundETB(Number(getField(raw, ['Unit Value ETB', 'Unit Value', 'Price'])) || 0));
    const totalValueETB = roundETB(quantity * unitValueETB);
    const condition = normalizeAssetCondition(getField(raw, ['Condition']));
    const status = normalizeAssetStatus(getField(raw, ['Status']));
    const acquiredDate = normalizeDateString(getField(raw, ['Acquired Date', 'Date']), today);
    const notes = getField(raw, ['Notes', 'Remarks']);

    if (name.length < 1 || name.length > 160) {
      errors.push('Item Name must be 1–160 characters');
    }

    return {
      rowIndex,
      raw,
      status: errors.length > 0 ? 'error' : 'valid',
      errors,
      warnings,
      displayLabel: `${name || 'Unnamed Asset'} · Qty ${quantity} · ${totalValueETB.toLocaleString()} ETB`,
      payload:
        errors.length === 0
          ? {
              name,
              category,
              branchOrLocation,
              custodianName,
              ...(serialNumber ? { serialNumber } : {}),
              quantity,
              unitValueETB,
              totalValueETB,
              condition,
              status,
              acquiredDate,
              notes,
            }
          : undefined,
    };
  });
}

export function downloadBulkTemplateFile(
  entity: BulkImportEntity,
  format: 'xlsx' | 'csv',
  variant: 'standard' | 'oromo' = 'standard'
): void {
  const spec = BULK_TEMPLATES[entity];
  const cols = variant === 'oromo' && spec.oromoColumns ? spec.oromoColumns : spec.columns;
  const rows = variant === 'oromo' && spec.oromoSampleRows ? spec.oromoSampleRows : spec.sampleRows;
  const suffix = variant === 'oromo' ? '-oromo-template' : '-template';

  if (format === 'csv') {
    const csv = Papa.unparse({
      fields: cols,
      data: rows,
    });
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `alfurqaan-${entity}${suffix}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    return;
  }

  const aoa = [cols, ...rows];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, spec.entity);
  XLSX.writeFile(wb, `alfurqaan-${entity}${suffix}.xlsx`);
}
