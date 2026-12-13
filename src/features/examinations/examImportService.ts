import { addDoc, collection, doc, setDoc } from 'firebase/firestore';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import { db, firebaseAuth } from '../../lib/firebase.ts';
import {
  type BulkRowValidationResult,
  type ParsedSpreadsheetResult,
  parseCsvText,
  validateAndMapBulkRows,
} from '../../shared/bulkImport.ts';
import type { ExamQuestion, ExamQuestionKey } from '../../shared/types.ts';

export interface MappedExamQuestionPair {
  rowIndex: number;
  displayLabel: string;
  questionPayload: Omit<ExamQuestion, 'id' | 'bankId' | 'createdBy' | 'createdAt' | 'updatedAt'>;
  keyPayload: Omit<ExamQuestionKey, 'id' | 'questionId' | 'updatedBy' | 'updatedAt'>;
  warnings: string[];
  errors: string[];
  source: 'gemini' | 'deterministic';
}

export interface GeminiMapResult {
  items: MappedExamQuestionPair[];
  usedGemini: boolean;
  fallbackReason?: string;
}

/**
 * Parses `.xlsx`, `.xls`, or `.csv` files using `xlsx` and `papaparse` into normalized row objects.
 * Supports browser File/Blob objects as well as raw strings or binary buffers for testing.
 */
export async function parseExamFileWithXlsxOrPapa(
  input: File | Blob | ArrayBuffer | Uint8Array | string,
  fileName = 'exam-questions.xlsx'
): Promise<ParsedSpreadsheetResult> {
  const lower = fileName.toLowerCase();

  if (typeof input === 'string') {
    return parseCsvText(input, fileName);
  }

  if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
    const text =
      input instanceof Blob
        ? await input.text()
        : new TextDecoder('utf-8').decode(input instanceof Uint8Array ? input : new Uint8Array(input));
    return parseCsvText(text, fileName);
  }

  const buffer = input instanceof Blob ? await input.arrayBuffer() : input;
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheetName = wb.SheetNames[0] || 'Sheet1';
  const sheet = wb.Sheets[sheetName];
  if (!sheet) {
    return { fileName, sheetName, headers: [], rows: [] };
  }

  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: '',
    raw: false,
  });

  if (rawRows.length === 0) {
    // Attempt CSV fallback via PapaParse if sheet was stored as text CSV
    const csvText = XLSX.utils.sheet_to_csv(sheet);
    if (csvText.trim()) {
      const csvParsed = Papa.parse<Record<string, unknown>>(csvText, {
        header: true,
        skipEmptyLines: 'greedy',
      });
      const headers = (csvParsed.meta.fields || []).map((h) => String(h || '').trim()).filter(Boolean);
      const rows = (csvParsed.data || []).map((r) => {
        const clean: Record<string, string> = {};
        headers.forEach((h) => {
          clean[h] = String(r[h] ?? '').trim();
        });
        return clean;
      });
      return { fileName, sheetName, headers, rows };
    }
    return { fileName, sheetName, headers: [], rows: [] };
  }

  const headers = Array.from(
    new Set(rawRows.flatMap((r) => Object.keys(r).map((k) => k.trim())).filter(Boolean))
  );
  const rows = rawRows.map((r) => {
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(r)) {
      clean[k.trim()] = String(v ?? '').trim();
    }
    return clean;
  });

  return { fileName, sheetName, headers, rows };
}

function buildDisplayLabel(
  q: Omit<ExamQuestion, 'id' | 'bankId' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  k: Omit<ExamQuestionKey, 'id' | 'questionId' | 'updatedBy' | 'updatedAt'>
): string {
  const keyBadge = k.correctOptionId
    ? k.correctOptionId.replace('opt_', '').toUpperCase()
    : Array.isArray(k.correctOptionIds) && k.correctOptionIds.length > 0
      ? k.correctOptionIds.map((id) => id.replace('opt_', '').toUpperCase()).join(',')
      : k.numericTarget !== undefined
        ? String(k.numericTarget)
        : k.sampleExpectedAnswerEn
          ? 'Text Key'
          : 'Manual';
  const optCount = q.options ? `${q.options.length} opts` : 'Open';
  const stem = q.promptEn.slice(0, 56) + (q.promptEn.length > 56 ? '…' : '');
  return `[${q.type.toUpperCase()} · ${optCount}] ${stem} (${q.maxMarks} pts · Key: ${keyBadge})`;
}

/**
 * Maps parsed spreadsheet/document rows into `ExamQuestion` + separated `ExamQuestionKey`
 * schema items using the server-side Gemini endpoint (`/api/v1/examinations/ai-map-questions`).
 * Automatically preserves pre-adjusted Option A–E, Answer Keys, and Max Marks, with deterministic
 * local schema fallback if Gemini is offline or unconfigured.
 */
export async function mapRowsToExamQuestionsWithGemini(params: {
  rows: Array<Record<string, string>>;
  subject?: string;
  defaultMarks?: number;
  preferGemini?: boolean;
  getAuthToken?: () => Promise<string>;
  fetchFn?: typeof fetch;
}): Promise<GeminiMapResult> {
  const {
    rows,
    subject = "Qur'an & Islamic Studies",
    defaultMarks = 10,
    preferGemini = true,
    getAuthToken,
    fetchFn = typeof fetch !== 'undefined' ? fetch : undefined,
  } = params;

  if (!rows || rows.length === 0) {
    return { items: [], usedGemini: false };
  }

  if (preferGemini && fetchFn) {
    try {
      const token = getAuthToken
        ? await getAuthToken()
        : await firebaseAuth.currentUser?.getIdToken().catch(() => '');

      const mappedPairs: MappedExamQuestionPair[] = [];
      // Process in safe chunks of up to 100 rows
      for (let offset = 0; offset < rows.length; offset += 100) {
        const chunk = rows.slice(offset, offset + 100);
        const res = await fetchFn('/api/v1/examinations/ai-map-questions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ rows: chunk, subject, defaultMarks }),
        });

        const json = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          mapped?: Array<{
            rowIndex?: number;
            questionPayload: Omit<
              ExamQuestion,
              'id' | 'bankId' | 'createdBy' | 'createdAt' | 'updatedAt'
            >;
            keyPayload: Omit<ExamQuestionKey, 'id' | 'questionId' | 'updatedBy' | 'updatedAt'>;
          }>;
        };

        if (!res.ok || !json.ok || !Array.isArray(json.mapped)) {
          throw new Error(json.error || `Gemini mapping endpoint returned ${res.status}`);
        }

        json.mapped.forEach((m, idx) => {
          const q = m.questionPayload;
          const k = m.keyPayload || {};
          mappedPairs.push({
            rowIndex: offset + idx + 1,
            displayLabel: buildDisplayLabel(q, k),
            questionPayload: q,
            keyPayload: k,
            warnings: [],
            errors: q.promptEn?.trim().length >= 2 ? [] : ['Prompt (EN) missing'],
            source: 'gemini',
          });
        });
      }

      if (mappedPairs.length > 0) {
        return { items: mappedPairs, usedGemini: true };
      }
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Gemini service unavailable';
      return {
        items: mapRowsDeterministically(rows),
        usedGemini: false,
        fallbackReason: reason,
      };
    }
  }

  return {
    items: mapRowsDeterministically(rows),
    usedGemini: false,
  };
}

export function mapRowsDeterministically(
  rows: Array<Record<string, string>>
): MappedExamQuestionPair[] {
  const validated: Array<BulkRowValidationResult> = validateAndMapBulkRows({
    entity: 'examQuestions',
    rows,
    students: [],
    halaqahs: [],
  });

  return validated.map((v) => {
    const payload = v.payload as
      | {
          questionPayload: Omit<
            ExamQuestion,
            'id' | 'bankId' | 'createdBy' | 'createdAt' | 'updatedAt'
          >;
          keyPayload: Omit<ExamQuestionKey, 'id' | 'questionId' | 'updatedBy' | 'updatedAt'>;
        }
      | undefined;

    return {
      rowIndex: v.rowIndex,
      displayLabel: v.displayLabel,
      questionPayload: payload?.questionPayload || {
        type: 'mcq',
        version: 1,
        status: 'draft',
        difficulty: 'intermediate',
        promptEn: v.raw['Prompt (EN)'] || v.raw.Question || '',
        promptOm: v.raw['Prompt (OM)'] || v.raw['Prompt (EN)'] || '',
        maxMarks: 10,
        tags: [],
      },
      keyPayload: payload?.keyPayload || {},
      warnings: v.warnings,
      errors: v.errors,
      source: 'deterministic',
    };
  });
}

/**
 * Persists mapped `ExamQuestion` items into `examQuestions` and their private
 * `ExamQuestionKey` counterparts into `examQuestionKeys` (strictly isolated).
 */
export async function importMappedQuestionsToFirestore(params: {
  items: MappedExamQuestionPair[];
  bankId: string;
  userId: string;
}): Promise<{ imported: number; skipped: number }> {
  const { items, bankId, userId } = params;
  const now = new Date().toISOString();
  let imported = 0;
  let skipped = 0;

  for (const item of items) {
    if (item.errors.length > 0 || !item.questionPayload.promptEn) {
      skipped += 1;
      continue;
    }

    const qRef = await addDoc(collection(db, 'examQuestions'), {
      ...item.questionPayload,
      bankId: bankId || 'default-bank',
      createdBy: userId,
      createdAt: now,
      updatedAt: now,
    });

    await setDoc(doc(db, 'examQuestionKeys', qRef.id), {
      ...item.keyPayload,
      questionId: qRef.id,
      updatedBy: userId,
      updatedAt: now,
    });

    imported += 1;
  }

  return { imported, skipped };
}
