import crypto from 'node:crypto';
import { GoogleGenAI, Type } from '@google/genai';
import * as cheerio from 'cheerio';
import express, { type NextFunction, type Request, type Response } from 'express';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import mammoth from 'mammoth';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import * as XLSX from 'xlsx';
import {
  type AuthenticatedRequest,
  createRateLimiter,
  logSecurityEvent,
  requireRoles,
  resolveEffectiveUserRole,
} from '../src/middleware/auth.ts';
import {
  BULK_TEMPLATES,
  extractInlineMarksFromPrompt,
  mapOptionLetterOrTextToId,
  type ParsedSpreadsheetResult,
  parseDocumentContentToBulkRows,
  parseSpreadsheetBuffer,
} from '../src/shared/bulkImport.ts';
import {
  buildVerificationCode,
  canonicalJson,
  deterministicHashHex,
  escapeSpreadsheetFormula,
  gradeObjectiveQuestions,
  verifyAnswerEventChain,
} from '../src/shared/examEngine.ts';
import type {
  AiRubricSuggestion,
  AnswerEvent,
  ExamAttempt,
  ExamBlueprint,
  ExamProjectionQuestion,
  ExamQuestionKey,
  MarkazLanguage,
  UserRole,
} from '../src/shared/types.ts';

const EPHEMERAL_HMAC_KEY = crypto.randomBytes(32);
let warnedEphemeralSecret = false;

function getExamSigningKey(): Buffer | string {
  const configured = process.env.EXAM_SIGNING_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  if (process.env.NODE_ENV === 'production' && !warnedEphemeralSecret) {
    warnedEphemeralSecret = true;
    logSecurityEvent('warn', 'exam_signing_secret_ephemeral', {
      message: 'EXAM_SIGNING_SECRET is unset or <16 chars; offline packages will not survive server restarts.',
    });
  }
  return EPHEMERAL_HMAC_KEY;
}

export interface SignedOfflineExamPackage {
  packageVersion: 'afq-offline-pkg-v1';
  packageId: string;
  examId: string;
  examVersion: number;
  titleEn: string;
  titleOm: string;
  titleAr?: string;
  subject: string;
  timeLimitMinutes: number;
  studentId: string;
  studentCode: string;
  studentName: string;
  issuedAt: string;
  expiresAt: string;
  questions: ExamProjectionQuestion[];
  signature: string;
}

export function stripAnswerKeyFields(question: Record<string, unknown>): ExamQuestionStripSafe {
  const {
    answerKey: _a,
    correctOptionId: _b,
    correctOptionIds: _c,
    numericTarget: _d,
    markerGuidanceEn: _e,
    markerGuidanceOm: _f,
    sampleExpectedAnswerEn: _g,
    sampleExpectedAnswerOm: _h,
    ...rest
  } = question;
  return rest as unknown as ExamQuestionStripSafe;
}

type ExamQuestionStripSafe = ExamProjectionQuestion;

export function signOfflineExamPackage(params: {
  examId: string;
  examVersion: number;
  titleEn: string;
  titleOm: string;
  titleAr?: string;
  subject: string;
  timeLimitMinutes: number;
  studentId: string;
  studentCode: string;
  studentName: string;
  questions: Array<Record<string, unknown>>;
  validHours?: number;
}): SignedOfflineExamPackage {
  const now = Date.now();
  const validHours = Math.min(72, Math.max(1, Number(params.validHours || 24)));
  const packageId = `PKG-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
  const issuedAt = new Date(now).toISOString();
  const expiresAt = new Date(now + validHours * 3600 * 1000).toISOString();
  const safeQuestions = params.questions.map((q) => stripAnswerKeyFields(q));

  const body = {
    packageVersion: 'afq-offline-pkg-v1' as const,
    packageId,
    examId: params.examId,
    examVersion: params.examVersion,
    titleEn: params.titleEn,
    titleOm: params.titleOm,
    ...(params.titleAr ? { titleAr: params.titleAr } : {}),
    subject: params.subject,
    timeLimitMinutes: Math.max(5, Number(params.timeLimitMinutes) || 45),
    studentId: params.studentId,
    studentCode: params.studentCode,
    studentName: params.studentName,
    issuedAt,
    expiresAt,
    questions: safeQuestions,
  };

  const hmac = crypto.createHmac('sha256', getExamSigningKey());
  hmac.update(canonicalJson(body));
  const signature = hmac.digest('hex');

  return {
    ...body,
    signature,
  };
}

export function verifyOfflinePackageSignature(pkg: SignedOfflineExamPackage): {
  valid: boolean;
  reason?: string;
} {
  if (!pkg || typeof pkg !== 'object' || typeof pkg.signature !== 'string') {
    return { valid: false, reason: 'missing_package_signature' };
  }
  const { signature, ...unsigned } = pkg;
  const expected = crypto
    .createHmac('sha256', getExamSigningKey())
    .update(canonicalJson(unsigned))
    .digest('hex');

  const sigBuf = Buffer.from(signature, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { valid: false, reason: 'invalid_package_hmac_signature' };
  }
  const expMs = Date.parse(pkg.expiresAt);
  if (!Number.isFinite(expMs) || Date.now() > expMs) {
    return { valid: false, reason: 'offline_package_expired' };
  }
  return { valid: true };
}

export function verifyAndProcessOfflineSync(params: {
  pkg: SignedOfflineExamPackage;
  studentId: string;
  events: AnswerEvent[];
  idempotencyKey: string;
  keysByQuestionId?: Map<string, ExamQuestionKey>;
  language?: MarkazLanguage;
}) {
  const { pkg, studentId, events, idempotencyKey, keysByQuestionId, language = 'en' } = params;
  const flags: string[] = [];

  const sigCheck = verifyOfflinePackageSignature(pkg);
  if (!sigCheck.valid && sigCheck.reason) {
    flags.push(sigCheck.reason);
  }
  if (pkg.studentId !== studentId) {
    flags.push('student_package_mismatch');
  }
  const chain = verifyAnswerEventChain(events);
  if (!chain.valid) {
    flags.push(`event_chain_invalid:${chain.reason || 'unknown'}`);
  }

  if (flags.length > 0) {
    return {
      ok: false,
      status: 'needs_review' as const,
      idempotencyKey,
      integrityFlags: flags,
      needsReviewReason: flags.join('; '),
      answers: chain.answers,
      eventChainHeadHash: chain.headHash,
      eventCount: Array.isArray(events) ? events.length : 0,
      receiptCode: `NRV-${deterministicHashHex(idempotencyKey).slice(0, 8).toUpperCase()}`,
    };
  }

  const keyMap = keysByQuestionId || new Map<string, ExamQuestionKey>();
  const gradingResult = gradeObjectiveQuestions({
    questions: pkg.questions.map((q) => ({ id: q.id, type: q.type, maxMarks: q.maxMarks })),
    keysByQuestionId: keyMap,
    answers: chain.answers,
    language,
  });

  return {
    ok: true,
    status: gradingResult.manualPending ? ('synced' as const) : ('marked' as const),
    idempotencyKey,
    integrityFlags: [] as string[],
    answers: chain.answers,
    eventChainHeadHash: chain.headHash,
    eventCount: events.length,
    receiptCode: `RCP-${deterministicHashHex(`${idempotencyKey}|${chain.headHash}`).slice(0, 10).toUpperCase()}`,
    gradingResult,
  };
}

export function validateAiRubricSuggestion(params: {
  rawText: string;
  validCriterionIds: string[];
  modelVersion: string;
  promptVersion: string;
  schemaVersion: string;
}): AiRubricSuggestion {
  const parsed = JSON.parse(params.rawText) as Partial<AiRubricSuggestion>;
  const level = String(parsed.level ?? '').trim() as AiRubricSuggestion['level'];
  if (!['0', '1', '2', '3', '4'].includes(level)) {
    throw new Error('AI suggestion level out of range (expected 0-4)');
  }
  const criterionId = String(parsed.criterionId ?? '').trim();
  if (!criterionId || (params.validCriterionIds.length > 0 && !params.validCriterionIds.includes(criterionId))) {
    throw new Error('AI suggestion referenced unknown rubric criterionId');
  }
  const evidence = String(parsed.evidence ?? '').trim();
  if (evidence.length < 5) {
    throw new Error('AI suggestion rejected because evidence note was empty');
  }
  const confidence = Number(parsed.confidence);
  if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
    throw new Error('AI suggestion confidence out of bounds [0,1]');
  }
  const responseHash = deterministicHashHex(params.rawText);
  return {
    criterionId,
    level,
    evidence: evidence.slice(0, 400),
    confidence: Math.round(confidence * 100) / 100,
    needsTeacherReview: true, // Always requires teacher verification
    modelVersion: params.modelVersion,
    promptVersion: params.promptVersion,
    schemaVersion: params.schemaVersion,
    responseHash,
  };
}

export function buildExamExportWorkbookBuffer(params: {
  blueprint: Partial<ExamBlueprint>;
  attempts: ExamAttempt[];
  requestedByName: string;
  verificationCode: string;
}): Buffer {
  const wb = XLSX.utils.book_new();
  const { blueprint, attempts, requestedByName, verificationCode } = params;

  const avgPct =
    attempts.length > 0
      ? Math.round((attempts.reduce((a, b) => a + (b.percentage || 0), 0) / attempts.length) * 10) / 10
      : 0;
  const releasedCount = attempts.filter((a) => a.releasedToLearner).length;
  const needsReviewCount = attempts.filter((a) => a.status === 'needs_review').length;

  const summaryRows = [
    ['Al-Furqaan Examination Summary Export', ''],
    ['Exam Title (EN)', escapeSpreadsheetFormula(blueprint.titleEn || 'Markaz Examination')],
    ['Exam Title (OM)', escapeSpreadsheetFormula(blueprint.titleOm || '')],
    ['Subject', escapeSpreadsheetFormula(blueprint.subject || '')],
    ['Academic Year / Term', escapeSpreadsheetFormula(`${blueprint.academicYear || ''} ${blueprint.term || ''}`.trim())],
    ['Exam Version', blueprint.version || 1],
    ['Total Attempts', attempts.length],
    ['Released Attempts', releasedCount],
    ['Needs Review Count', needsReviewCount],
    ['Mean Percentage', `${avgPct}%`],
    ['Verification Code', verificationCode],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summaryRows), 'Summary');

  const learnerHeader = [
    'Student Code',
    'Student Name',
    'Mode',
    'Status',
    'Auto Marks',
    'Manual Marks',
    'Total Marks',
    'Max Marks',
    'Percentage %',
    'Grade Band',
    'Integrity Flags',
    'Receipt Code',
  ];
  const learnerRows = attempts.map((a) => [
    escapeSpreadsheetFormula(a.studentCode),
    escapeSpreadsheetFormula(a.studentName),
    escapeSpreadsheetFormula(a.mode),
    escapeSpreadsheetFormula(a.status),
    escapeSpreadsheetFormula(a.autoMarks),
    escapeSpreadsheetFormula(a.manualMarks),
    escapeSpreadsheetFormula(a.totalMarks),
    escapeSpreadsheetFormula(a.maximumMarks),
    escapeSpreadsheetFormula(a.percentage),
    escapeSpreadsheetFormula(a.gradeBand),
    escapeSpreadsheetFormula((a.integrityFlags || []).join('; ') || 'NONE'),
    escapeSpreadsheetFormula(a.receiptCode || '-'),
  ]);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([learnerHeader, ...learnerRows]), 'Learner');

  const qMap = new Map<string, { total: number; earned: number; max: number; pending: number }>();
  for (const att of attempts) {
    for (const ev of att.gradingResult?.evaluations || []) {
      const cur = qMap.get(ev.questionId) || { total: 0, earned: 0, max: ev.maxMarks, pending: 0 };
      cur.total += 1;
      cur.earned += ev.earnedMarks;
      if (ev.status === 'manual_pending') cur.pending += 1;
      qMap.set(ev.questionId, cur);
    }
  }
  const qaHeader = ['Question ID', 'Responses', 'Max Marks', 'Mean Marks', 'Pending Manual'];
  const qaRows = Array.from(qMap.entries()).map(([qId, stat]) => [
    escapeSpreadsheetFormula(qId),
    stat.total,
    stat.max,
    stat.total > 0 ? Math.round((stat.earned / stat.total) * 100) / 100 : 0,
    stat.pending,
  ]);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([qaHeader, ...qaRows]), 'Question Analysis');

  const rubricHeader = [
    'Student Code',
    'Student Name',
    'Criterion ID',
    'Proficiency Level',
    'Marks Awarded',
    'Major Errors',
    'Minor Errors',
    'Teacher Evidence Note',
    'Examiner Sign-Off',
  ];
  const rubricRows: (string | number)[][] = [];
  for (const att of attempts) {
    if (!att.rubricAssessment) continue;
    for (const sc of att.rubricAssessment.criterionScores) {
      rubricRows.push([
        escapeSpreadsheetFormula(att.studentCode),
        escapeSpreadsheetFormula(att.studentName),
        escapeSpreadsheetFormula(sc.criterionId),
        escapeSpreadsheetFormula(sc.level),
        escapeSpreadsheetFormula(sc.marksAwarded),
        escapeSpreadsheetFormula(sc.majorErrors),
        escapeSpreadsheetFormula(sc.minorErrors),
        escapeSpreadsheetFormula(sc.evidenceNote),
        escapeSpreadsheetFormula(att.rubricAssessment.examinerName),
      ]);
    }
  }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([rubricHeader, ...rubricRows]), 'Hifzi Tajwiid Rubric');

  const metaRows = [
    ['Generated At', new Date().toISOString()],
    ['Generated By', escapeSpreadsheetFormula(requestedByName)],
    ['Verification Code', verificationCode],
    ['Formula Injection Defense', 'Enabled (leading =,+,-, @, tab, CR neutralized)'],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(metaRows), 'Metadata');

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

function extractHtmlTablesMatrix(html: string): Array<string[][]> {
  if (!html || !html.trim()) return [];
  const $ = cheerio.load(html);
  const tables: Array<string[][]> = [];
  $('table').each((_ti, tableEl) => {
    const matrix: string[][] = [];
    $(tableEl)
      .find('tr')
      .each((_ri, rowEl) => {
        const rowCells: string[] = [];
        $(rowEl)
          .find('th, td')
          .each((_ci, cellEl) => {
            rowCells.push($(cellEl).text().replace(/\s+/g, ' ').trim());
          });
        if (rowCells.some((c) => c.length > 0)) {
          matrix.push(rowCells);
        }
      });
    if (matrix.length > 0) tables.push(matrix);
  });
  return tables;
}

async function extractPdfStructuredText(buffer: Buffer): Promise<string> {
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    disableWorker: true,
    verbosity: 0,
  } as Parameters<typeof pdfjsLib.getDocument>[0]);
  const pdfDoc = await loadingTask.promise;
  const allLines: string[] = [];

  for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
    const page = await pdfDoc.getPage(pageNum);
    const content = await page.getTextContent();
    const rowBuckets = new Map<number, Array<{ x: number; str: string }>>();

    for (const item of content.items as Array<{ str?: string; transform?: number[] }>) {
      const text = String(item?.str || '').trim();
      if (!text) continue;
      const x = Array.isArray(item.transform) ? Number(item.transform[4] || 0) : 0;
      const y = Array.isArray(item.transform) ? Number(item.transform[5] || 0) : 0;
      const yBucket = Math.round(y / 3) * 3;
      const bucket = rowBuckets.get(yBucket) || [];
      bucket.push({ x, str: text });
      rowBuckets.set(yBucket, bucket);
    }

    const sortedYs = Array.from(rowBuckets.keys()).sort((a, b) => b - a);
    for (const yKey of sortedYs) {
      const cells = (rowBuckets.get(yKey) || []).sort((a, b) => a.x - b.x);
      let line = '';
      let prevEndX = -1;
      for (const cell of cells) {
        if (prevEndX >= 0) {
          const gap = cell.x - prevEndX;
          line += gap > 18 ? '  ' : ' ';
        }
        line += cell.str;
        prevEndX = cell.x + cell.str.length * 4.5;
      }
      if (line.trim()) allLines.push(line.trim());
    }
  }

  return allLines.join('\n');
}

export async function parseExamBulkDocumentBuffer(params: {
  buffer: Buffer;
  fileName: string;
  targetKind: 'exams' | 'examQuestions';
  apiKey?: string;
}): Promise<ParsedSpreadsheetResult> {
  const { buffer, fileName, targetKind, apiKey } = params;
  const lower = fileName.toLowerCase();

  // 1. Excel or CSV spreadsheets
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv') || lower.endsWith('.txt')) {
    return parseSpreadsheetBuffer(buffer, fileName);
  }

  // 2. Word Document (.docx / legacy .doc)
  if (lower.endsWith('.docx') || lower.endsWith('.doc')) {
    let rawText = '';
    let htmlTables: Array<string[][]> = [];
    if (lower.endsWith('.docx')) {
      const htmlResult = await mammoth.convertToHtml({ buffer });
      htmlTables = extractHtmlTablesMatrix(htmlResult.value || '');
      const textResult = await mammoth.extractRawText({ buffer });
      rawText = textResult.value || '';
    } else {
      rawText = buffer.toString('utf8').replace(/[^\x20-\x7E\r\n\u0600-\u06FF]/g, ' ');
    }

    const parsed = parseDocumentContentToBulkRows({
      text: rawText,
      htmlTables,
      targetKind,
      fileName,
    });
    if (parsed.rows.length > 0) return parsed;

    if (apiKey && rawText.trim().length > 10) {
      return extractStructuredRowsWithGemini({
        targetKind,
        fileName,
        apiKey,
        textPayload: rawText,
      });
    }
    return parsed;
  }

  // 3. PDF Document (.pdf)
  if (lower.endsWith('.pdf')) {
    const pdfText = await extractPdfStructuredText(buffer);
    const parsed = parseDocumentContentToBulkRows({
      text: pdfText,
      targetKind,
      fileName,
    });
    if (parsed.rows.length > 0) return parsed;

    if (apiKey) {
      return extractStructuredRowsWithGemini({
        targetKind,
        fileName,
        apiKey,
        pdfBuffer: buffer,
        textPayload: pdfText,
      });
    }
    return parsed;
  }

  throw new Error('Unsupported document format. Upload .xlsx, .xls, .csv, .pdf, or .docx.');
}

async function extractStructuredRowsWithGemini(params: {
  targetKind: 'exams' | 'examQuestions';
  fileName: string;
  apiKey: string;
  pdfBuffer?: Buffer;
  textPayload?: string;
}): Promise<ParsedSpreadsheetResult> {
  const { targetKind, fileName, apiKey, pdfBuffer, textPayload } = params;
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const targetColumns = BULK_TEMPLATES[targetKind].columns;
  const prompt = [
    `Extract structured ${targetKind === 'examQuestions' ? 'exam question bank items (supporting MCQ options A through E)' : 'student exam assessment score rows'} from this document.`,
    `Return an object with "rows" containing items mapped strictly to these keys: ${targetColumns.join(', ')}.`,
    targetKind === 'examQuestions'
      ? 'Preserve ALL options A, B, C, D, and E when present, automatically capture the pre-adjusted Correct Answer (letter A-E, true/false, numeric, or text), and preserve the exact pre-adjusted Max Marks / Points for each question.'
      : '',
    'Preserve bilingual English and Afaan Oromoo text accurately when present. Do not invent records that are not in the document.',
  ]
    .filter(Boolean)
    .join('\n');

  const contents: Array<Record<string, unknown> | string> = [prompt];
  if (pdfBuffer) {
    contents.push({
      inlineData: {
        mimeType: 'application/pdf',
        data: pdfBuffer.toString('base64'),
      },
    });
  } else if (textPayload) {
    contents.push(textPayload.slice(0, 24000));
  }

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: contents as Parameters<typeof ai.models.generateContent>[0]['contents'],
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          rows: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: Object.fromEntries(
                targetColumns.map((col) => [col, { type: Type.STRING }])
              ),
            },
          },
        },
        required: ['rows'],
      },
    },
  });

  const parsedJson = JSON.parse((response.text || '{}').trim()) as {
    rows?: Array<Record<string, unknown>>;
  };
  const cleanRows = (parsedJson.rows || []).map((r) => {
    const out: Record<string, string> = {};
    for (const col of targetColumns) {
      out[col] = String(r?.[col] ?? '').trim();
    }
    return out;
  });

  return {
    fileName,
    sheetName: 'AI Document Extract',
    headers: targetColumns,
    rows: cleanRows,
  };
}

const EXAM_STAFF_ROLES: UserRole[] = ['super_admin', 'director', 'examiner', 'muallim'];
const EXAM_EXPORT_ROLES: UserRole[] = [
  'super_admin',
  'director',
  'examiner',
  'muallim',
  'registrar',
  'auditor',
  'support_operator',
];
const EXAM_PARTICIPANT_ROLES: UserRole[] = [
  'super_admin',
  'director',
  'examiner',
  'muallim',
  'registrar',
  'student',
  'guardian',
  'support_operator',
];

export function createExaminationRouter(
  authMiddleware: (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void> | void
) {
  const router = express.Router();
  const examAiLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 25, keyPrefix: 'exam-ai' });
  const examOpsLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 60, keyPrefix: 'exam-ops' });

  router.post(
    '/bulk-parse',
    authMiddleware,
    requireRoles(EXAM_STAFF_ROLES),
    examOpsLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const { fileName, fileBase64, targetKind = 'examQuestions' } = req.body || {};
        if (!fileName || typeof fileBase64 !== 'string' || !fileBase64.trim()) {
          res.status(400).json({ error: 'fileName and base64 fileBase64 payload are required.' });
          return;
        }
        const cleanBase64 = fileBase64.includes(',') ? fileBase64.split(',').pop() || '' : fileBase64;
        const buffer = Buffer.from(cleanBase64, 'base64');
        if (buffer.length === 0 || buffer.length > 10 * 1024 * 1024) {
          res.status(400).json({ error: 'Document must be non-empty and under 10 MB (15 MB JSON limit).' });
          return;
        }

      const kind: 'exams' | 'examQuestions' = targetKind === 'exams' ? 'exams' : 'examQuestions';
      const parsed = await parseExamBulkDocumentBuffer({
        buffer,
        fileName: String(fileName),
        targetKind: kind,
        apiKey: process.env.GEMINI_API_KEY,
      });
      res.json({ ok: true, parsed });
    } catch (err) {
      res.status(422).json({
        error: err instanceof Error ? err.message : 'Failed to parse exam document.',
      });
    }
  });

  router.post(
    '/offline-package',
    authMiddleware,
    requireRoles(EXAM_PARTICIPANT_ROLES),
    examOpsLimiter,
    (req: AuthenticatedRequest, res: Response) => {
    try {
      const {
        examId,
        examVersion,
        titleEn,
        titleOm,
        titleAr,
        subject,
        timeLimitMinutes,
        studentId,
        studentCode,
        studentName,
        questions,
        validHours,
      } = req.body || {};

      if (!examId || !studentId || !Array.isArray(questions) || questions.length === 0) {
        res.status(400).json({ error: 'examId, studentId, and non-empty questions[] are required.' });
        return;
      }

      const pkg = signOfflineExamPackage({
        examId: String(examId),
        examVersion: Math.max(1, Number(examVersion || 1)),
        titleEn: String(titleEn || 'Al-Furqan Examination'),
        titleOm: String(titleOm || titleEn || 'Qormaata Al-Furqaan'),
        titleAr: typeof titleAr === 'string' ? titleAr : undefined,
        subject: String(subject || "Qur'an & Islamic Studies"),
        timeLimitMinutes: Math.max(5, Number(timeLimitMinutes || 45)),
        studentId: String(studentId),
        studentCode: String(studentCode || 'AFQ-STU'),
        studentName: String(studentName || 'Student'),
        questions,
        validHours: Number(validHours || 24),
      });

      res.json({ ok: true, package: pkg });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to sign offline exam package',
      });
    }
  });

  router.post(
    '/offline-sync',
    authMiddleware,
    requireRoles(EXAM_PARTICIPANT_ROLES),
    examOpsLimiter,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const { pkg, studentId, events, idempotencyKey, questionKeys, language } = req.body || {};
        if (!pkg || !studentId || !Array.isArray(events) || !idempotencyKey) {
          res.status(400).json({
            error: 'pkg, studentId, events[], and idempotencyKey are required for offline sync.',
          });
          return;
        }
        const callerRole = resolveEffectiveUserRole(req.user);
        if (
          (callerRole === 'student' || callerRole === 'guardian') &&
          Array.isArray(req.user?.linkedStudentIds) &&
          req.user.linkedStudentIds.length > 0 &&
          !req.user.linkedStudentIds.includes(String(studentId))
        ) {
          res.status(403).json({ error: 'Forbidden: Cannot sync offline attempt for another student.' });
          return;
        }

      const keyMap = new Map<string, ExamQuestionKey>();
      if (Array.isArray(questionKeys)) {
        for (const k of questionKeys as ExamQuestionKey[]) {
          if (k && k.questionId) keyMap.set(k.questionId, k);
        }
      }

      const result = verifyAndProcessOfflineSync({
        pkg: pkg as SignedOfflineExamPackage,
        studentId: String(studentId),
        events: events as AnswerEvent[],
        idempotencyKey: String(idempotencyKey),
        keysByQuestionId: keyMap,
        language: (['om', 'ar', 'en'].includes(language) ? language : 'en') as MarkazLanguage,
      });

      res.json(result);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Offline exam sync failed',
      });
    }
  });

  router.post(
    '/grade',
    authMiddleware,
    requireRoles(EXAM_PARTICIPANT_ROLES),
    examOpsLimiter,
    (req: AuthenticatedRequest, res: Response) => {
    try {
      const { questions, questionKeys, answers, manualMarksByQuestionId, gradingScale, language, idempotencyKey } =
        req.body || {};
      if (!Array.isArray(questions) || !answers || typeof answers !== 'object') {
        res.status(400).json({ error: 'questions[] and answers map are required.' });
        return;
      }

      const keyMap = new Map<string, ExamQuestionKey>();
      if (Array.isArray(questionKeys)) {
        for (const k of questionKeys as ExamQuestionKey[]) {
          if (k && k.questionId) keyMap.set(k.questionId, k);
        }
      }

      const gradingResult = gradeObjectiveQuestions({
        questions,
        keysByQuestionId: keyMap,
        answers,
        manualMarksByQuestionId,
        gradingScale,
        language: (['om', 'ar', 'en'].includes(language) ? language : 'en') as MarkazLanguage,
      });

      const receiptSeed = `${idempotencyKey || req.user?.uid || 'anon'}|${canonicalJson(answers)}`;
      res.json({
        ok: true,
        receiptCode: `RCP-${deterministicHashHex(receiptSeed).slice(0, 10).toUpperCase()}`,
        gradingResult,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Grading failed' });
    }
  });

  router.post(
    '/ai-suggest',
    authMiddleware,
    requireRoles(EXAM_STAFF_ROLES),
    examAiLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        res.status(503).json({
          error: 'GEMINI_API_KEY is not configured on the server.',
        });
        return;
      }

      const {
        criterionId,
        criterionTitle,
        studentResponseText,
        teacherObservationNotes,
        validCriterionIds = [],
        language = 'en',
      } = req.body || {};

      if (!criterionId || (!studentResponseText && !teacherObservationNotes)) {
        res.status(400).json({
          error: 'criterionId and studentResponseText or teacherObservationNotes are required.',
        });
        return;
      }

      const modelVersion = 'gemini-4-hydrogen';
      const promptVersion = 'afq-exam-rubric-assist-v1';
      const schemaVersion = 'rubric-suggestion-schema-v1';

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const response = await ai.models.generateContent({
        model: modelVersion,
        contents: [
          'You are assisting an Islamic school teacher with a draft rubric classification.',
          'Important: You do NOT verify Qur’anic recitation independently, do NOT reveal answer keys, and do NOT finalize student marks.',
          `Target Language for evidence note: ${language === 'om' ? 'Afaan Oromoo' : language === 'ar' ? 'Arabic' : 'English'}`,
          `Criterion ID: ${String(criterionId)}`,
          `Criterion Title: ${String(criterionTitle || criterionId)}`,
          `Learner Response / Recitation Summary: ${String(studentResponseText || '').slice(0, 1200)}`,
          `Teacher Observation Notes: ${String(teacherObservationNotes || '').slice(0, 1200)}`,
          'Return JSON matching the required schema with level "0" (not_demonstrated) to "4" (independent), concise factual evidence, confidence 0..1, and needsTeacherReview=true.',
        ].join('\n'),
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              criterionId: { type: Type.STRING },
              level: { type: Type.STRING, enum: ['0', '1', '2', '3', '4'] },
              evidence: { type: Type.STRING },
              confidence: { type: Type.NUMBER },
              needsTeacherReview: { type: Type.BOOLEAN },
            },
            required: ['criterionId', 'level', 'evidence', 'confidence', 'needsTeacherReview'],
          },
        },
      });

      const rawText = (response.text || '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini returned an empty rubric suggestion.' });
        return;
      }

      const validated = validateAiRubricSuggestion({
        rawText,
        validCriterionIds: Array.isArray(validCriterionIds) ? validCriterionIds : [String(criterionId)],
        modelVersion,
        promptVersion,
        schemaVersion,
      });

      res.json({
        ok: true,
        suggestion: validated,
        disclaimer:
          'Draft AI suggestion only. Qualified teacher sign-off is required before saving or releasing any mark.',
      });
    } catch (err) {
      res.status(422).json({
        error: err instanceof Error ? err.message : 'AI rubric suggestion validation failed',
      });
    }
  });

  router.post(
    '/ai-map-questions',
    authMiddleware,
    requireRoles(EXAM_STAFF_ROLES),
    examAiLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY?.trim();
      if (!apiKey) {
        res.status(503).json({
          error: 'GEMINI_API_KEY is not configured on the server.',
        });
        return;
      }

      const { rows, subject = "Qur'an & Islamic Studies", defaultMarks = 10 } = req.body || {};
      if (!Array.isArray(rows) || rows.length === 0) {
        res.status(400).json({ error: 'Non-empty rows[] array is required.' });
        return;
      }
      if (rows.length > 150) {
        res.status(400).json({ error: 'Maximum 150 rows per Gemini mapping batch.' });
        return;
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          'Map the provided spreadsheet/document question rows into the Al-Furqan ExamQuestion schema.',
          'Rules:',
          '1. Supported types: mcq, true_false, multi_select, numeric, short, long, oral, file.',
          '2. MCQ and multi_select support up to 5 choices: optionA, optionB, optionC, optionD, optionE.',
          '3. Automatically utilize the pre-adjusted Answer Key (correctAnswer: letter A-E, comma-separated letters for multi_select, true/false, numeric target, or expected short/oral answer). Never discard pre-adjusted answer keys.',
          '4. Automatically preserve pre-adjusted maxMarks / points from each row (or inline prompt marks like "(5 marks)"); fall back to defaultMarks only if absent.',
          '5. Preserve bilingual promptEn and promptOm cleanly without inventing unrelated content.',
          `Default subject: ${String(subject)} | Default marks fallback: ${Number(defaultMarks) || 10}`,
          `Input rows JSON:\n${JSON.stringify(rows).slice(0, 32000)}`,
        ].join('\n'),
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    rowIndex: { type: Type.NUMBER },
                    type: {
                      type: Type.STRING,
                      enum: ['mcq', 'true_false', 'multi_select', 'numeric', 'short', 'long', 'oral', 'file'],
                    },
                    difficulty: { type: Type.STRING, enum: ['foundation', 'intermediate', 'advanced'] },
                    status: { type: Type.STRING, enum: ['draft', 'approved', 'retired'] },
                    promptEn: { type: Type.STRING },
                    promptOm: { type: Type.STRING },
                    optionA: { type: Type.STRING },
                    optionB: { type: Type.STRING },
                    optionC: { type: Type.STRING },
                    optionD: { type: Type.STRING },
                    optionE: { type: Type.STRING },
                    correctAnswer: { type: Type.STRING },
                    maxMarks: { type: Type.NUMBER },
                    markerGuidanceEn: { type: Type.STRING },
                    tags: { type: Type.STRING },
                  },
                  required: ['type', 'promptEn', 'maxMarks'],
                },
              },
            },
            required: ['items'],
          },
        },
      });

      const rawText = (response.text || '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini returned an empty schema mapping response.' });
        return;
      }

      const parsed = JSON.parse(rawText) as {
        items?: Array<Record<string, unknown>>;
      };
      const items = Array.isArray(parsed.items) ? parsed.items : [];
      if (items.length === 0) {
        res.status(502).json({ error: 'Gemini did not return any mapped ExamQuestion items.' });
        return;
      }

      const mapped = items.map((item, idx) => {
        const typeRaw = String(item.type || 'mcq');
        const qType = (
          ['mcq', 'true_false', 'multi_select', 'numeric', 'short', 'long', 'oral', 'file'].includes(typeRaw)
            ? typeRaw
            : 'mcq'
        ) as 'mcq' | 'true_false' | 'multi_select' | 'numeric' | 'short' | 'long' | 'oral' | 'file';

        const extractedPrompt = extractInlineMarksFromPrompt(String(item.promptEn || ''));
        const promptEn = extractedPrompt.cleanText || `Question ${idx + 1}`;
        const promptOm = String(item.promptOm || '').trim() || promptEn;
        const difficulty = ['foundation', 'intermediate', 'advanced'].includes(String(item.difficulty || ''))
          ? String(item.difficulty)
          : 'intermediate';
        const status = ['draft', 'approved', 'retired'].includes(String(item.status || ''))
          ? String(item.status)
          : 'approved';

        const marksNum = Number(item.maxMarks);
        const fallbackMarks = Number(defaultMarks) || 10;
        const maxMarks =
          Number.isFinite(marksNum) && marksNum > 0
            ? Math.min(200, Math.round(marksNum * 100) / 100)
            : extractedPrompt.marks || fallbackMarks;

        const choices = [
          { id: 'opt_a', val: String(item.optionA || '').trim() },
          { id: 'opt_b', val: String(item.optionB || '').trim() },
          { id: 'opt_c', val: String(item.optionC || '').trim() },
          { id: 'opt_d', val: String(item.optionD || '').trim() },
          { id: 'opt_e', val: String(item.optionE || '').trim() },
        ].filter((c) => c.val.length > 0);

        const options =
          qType === 'mcq' || qType === 'multi_select'
            ? choices.map((c) => ({ id: c.id, textEn: c.val, textOm: c.val }))
            : qType === 'true_false'
              ? [
                  { id: 'true', textEn: choices[0]?.val || 'True', textOm: 'Dhugaa' },
                  { id: 'false', textEn: choices[1]?.val || 'False', textOm: 'Soba' },
                ]
              : undefined;

        const correctRaw = String(item.correctAnswer || '').trim();
        const keyPayload: Record<string, unknown> = {
          markerGuidanceEn: String(item.markerGuidanceEn || '').trim(),
        };

        if (qType === 'mcq' || qType === 'true_false') {
          keyPayload.correctOptionId = mapOptionLetterOrTextToId(
            correctRaw || (qType === 'true_false' ? 'true' : 'opt_a'),
            qType,
            options
          );
        } else if (qType === 'multi_select') {
          const parts = (correctRaw || 'A')
            .split(/[,;]+/)
            .map((p) => p.trim())
            .filter(Boolean)
            .map((p) => mapOptionLetterOrTextToId(p, 'mcq', options));
          keyPayload.correctOptionIds = Array.from(new Set(parts));
        } else if (qType === 'numeric') {
          const n = Number(correctRaw);
          keyPayload.numericTarget = Number.isFinite(n) ? n : 0;
          keyPayload.numericTolerance = 0;
        } else if (correctRaw) {
          keyPayload.sampleExpectedAnswerEn = correctRaw;
        }

        const tags = Array.from(
          new Set([
            String(subject).toLowerCase().replace(/\s+/g, '-'),
            qType,
            difficulty,
            ...String(item.tags || '')
              .split(/[,;]/)
              .map((t) => t.trim().toLowerCase())
              .filter(Boolean),
          ])
        );

        const questionPayload = stripAnswerKeyFields({
          type: qType,
          version: 1,
          status,
          difficulty,
          promptEn,
          promptOm,
          ...(options ? { options } : {}),
          maxMarks,
          tags,
        });

        return {
          rowIndex: Number(item.rowIndex) || idx + 1,
          questionPayload,
          keyPayload,
        };
      });

      res.json({
        ok: true,
        model: 'gemini-4-hydrogen',
        mapped,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Gemini ExamQuestion schema mapping failed.',
      });
    }
  });

  router.post(
    '/reports/export',
    authMiddleware,
    requireRoles(EXAM_EXPORT_ROLES),
    examOpsLimiter,
    (req: AuthenticatedRequest, res: Response) => {
    try {
      const {
        format = 'xlsx',
        blueprint = {},
        attempts = [],
        requestedByName = req.user?.name || req.user?.email || 'Staff',
      } = req.body || {};

      if (!Array.isArray(attempts)) {
        res.status(400).json({ error: 'attempts[] must be an array.' });
        return;
      }

      const verificationCode = buildVerificationCode('AFQ-EXM');
      const snapshotHash = deterministicHashHex(
        canonicalJson({ blueprintId: blueprint?.id || 'all', count: attempts.length, verificationCode })
      );

      if (format === 'xlsx') {
        const buffer = buildExamExportWorkbookBuffer({
          blueprint: blueprint as Partial<ExamBlueprint>,
          attempts: attempts as ExamAttempt[],
          requestedByName: String(requestedByName),
          verificationCode,
        });
        res.setHeader(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        );
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="alfurqaan-exam-report-${verificationCode}.xlsx"`
        );
        res.setHeader('X-Verification-Code', verificationCode);
        res.setHeader('X-Snapshot-Hash', snapshotHash);
        res.send(buffer);
        return;
      }

      // PDF Exam Snapshot
      const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
      const pageWidth = doc.internal.pageSize.getWidth();
      doc.setFillColor(11, 61, 46);
      doc.rect(0, 0, pageWidth, 84, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.text('AL-FURQAAN MARKAZ — EXAMINATION REPORT SNAPSHOT', 36, 34);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.text(
        `${String(blueprint?.titleEn || 'Markaz Examination')} · ${String(blueprint?.academicYear || '')} ${String(blueprint?.term || '')}`,
        36,
        52
      );
      doc.text(
        `Verification: ${verificationCode} · Snapshot Hash: ${snapshotHash.slice(0, 16)}`,
        36,
        68
      );

      autoTable(doc, {
        startY: 102,
        head: [['Code', 'Student', 'Mode', 'Status', 'Marks', '%', 'Grade']],
        body: (attempts as ExamAttempt[]).map((a) => [
          a.studentCode,
          a.studentName,
          a.mode,
          a.status,
          `${a.totalMarks}/${a.maximumMarks}`,
          `${a.percentage}%`,
          a.gradeBand,
        ]),
        headStyles: { fillColor: [20, 90, 50], textColor: 255 },
        styles: { fontSize: 8.5, cellPadding: 4 },
      });

      const pdfBuffer = Buffer.from(doc.output('arraybuffer'));
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="alfurqaan-exam-snapshot-${verificationCode}.pdf"`
      );
      res.setHeader('X-Verification-Code', verificationCode);
      res.setHeader('X-Snapshot-Hash', snapshotHash);
      res.send(pdfBuffer);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Examination export failed',
      });
    }
  });

  return router;
}
