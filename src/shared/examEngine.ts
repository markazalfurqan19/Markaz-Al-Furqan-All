import { computeExamGrade } from './quranData.ts';
import type {
  AnswerEvent,
  DeterministicGradingResult,
  ExamBlueprint,
  ExamBlueprintQuestionRef,
  ExamProjection,
  ExamQuestion,
  ExamQuestionKey,
  ExamRubric,
  GradingScaleConfig,
  MarkazLanguage,
  ObjectiveQuestionEvaluation,
  RecitationRubricAssessment,
  RubricCriterion,
  RubricCriterionScore,
  RubricProficiencyLevel,
} from './types.ts';

export const GRADING_ENGINE_VERSION = 'afq-exam-engine-v1.0';

/** Deterministic FNV-1a / multi-round hash (works synchronously in both browser and Node) */
export function deterministicHashHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  const part3 = ((h1 ^ h2) >>> 0).toString(16).padStart(8, '0');
  const part4 = (Math.imul(h1 ^ 0xa5a5a5a5, 0x27d4eb2d) >>> 0).toString(16).padStart(8, '0');
  return `${part1}${part2}${part3}${part4}`;
}

/** Canonical JSON stringify with sorted keys so hashes match across browser & server */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalJson(v)).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

export function computeAnswerEventHash(params: {
  prevHash: string;
  eventId: string;
  seq: number;
  timestamp: string;
  questionId: string;
  response: string | string[] | number | null;
}): string {
  const payload = canonicalJson({
    eventId: params.eventId,
    seq: params.seq,
    timestamp: params.timestamp,
    questionId: params.questionId,
    response: params.response,
  });
  return deterministicHashHex(`${params.prevHash}|${payload}`);
}

export function verifyAnswerEventChain(events: AnswerEvent[]): {
  valid: boolean;
  reason?: string;
  headHash: string;
  answers: Record<string, string | string[] | number>;
} {
  if (!Array.isArray(events)) {
    return { valid: false, reason: 'Missing event array', headHash: '', answers: {} };
  }
  const seenEventIds = new Set<string>();
  let expectedPrevHash = 'GENESIS';
  const answers: Record<string, string | string[] | number> = {};

  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    if (!ev || typeof ev.eventId !== 'string' || !ev.eventId.trim()) {
      return { valid: false, reason: `Invalid eventId at index ${i}`, headHash: expectedPrevHash, answers };
    }
    if (seenEventIds.has(ev.eventId)) {
      return { valid: false, reason: `Duplicate eventId ${ev.eventId}`, headHash: expectedPrevHash, answers };
    }
    seenEventIds.add(ev.eventId);

    if (ev.seq !== i + 1) {
      return {
        valid: false,
        reason: `Out-of-order sequence at index ${i}: expected ${i + 1}, got ${ev.seq}`,
        headHash: expectedPrevHash,
        answers,
      };
    }
    if (ev.prevHash !== expectedPrevHash) {
      return {
        valid: false,
        reason: `Hash chain break at seq ${ev.seq}`,
        headHash: expectedPrevHash,
        answers,
      };
    }
    const computed = computeAnswerEventHash({
      prevHash: ev.prevHash,
      eventId: ev.eventId,
      seq: ev.seq,
      timestamp: ev.timestamp,
      questionId: ev.questionId,
      response: ev.response ?? null,
    });
    if (computed !== ev.hash) {
      return {
        valid: false,
        reason: `Hash mismatch at seq ${ev.seq}`,
        headHash: expectedPrevHash,
        answers,
      };
    }
    expectedPrevHash = ev.hash;
    if (ev.response !== null && ev.response !== undefined) {
      answers[ev.questionId] = ev.response;
    }
  }

  return { valid: true, headHash: expectedPrevHash, answers };
}

/** Build a student-safe exam projection guaranteeing answer keys and marker notes are stripped */
export function buildStudentExamProjection(params: {
  blueprint: ExamBlueprint;
  questionsById: Map<string, ExamQuestion>;
  rubric?: ExamRubric | null;
}): ExamProjection {
  const { blueprint, questionsById, rubric = null } = params;
  const projectedQuestions = blueprint.questionRefs
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((ref) => {
      const q = questionsById.get(ref.questionId);
      if (!q) return null;
      return {
        id: q.id,
        type: q.type,
        order: ref.order,
        difficulty: q.difficulty,
        promptEn: q.promptEn,
        promptOm: q.promptOm,
        ...(q.promptAr ? { promptAr: q.promptAr } : {}),
        ...(q.options ? { options: q.options.map((opt) => ({ ...opt })) } : {}),
        maxMarks: ref.maxMarks || q.maxMarks,
        ...(q.guidanceStudentEn ? { guidanceStudentEn: q.guidanceStudentEn } : {}),
        ...(q.guidanceStudentOm ? { guidanceStudentOm: q.guidanceStudentOm } : {}),
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  return {
    id: blueprint.id,
    examId: blueprint.id,
    examVersion: blueprint.version,
    titleEn: blueprint.titleEn,
    titleOm: blueprint.titleOm,
    ...(blueprint.titleAr ? { titleAr: blueprint.titleAr } : {}),
    subject: blueprint.subject,
    academicYear: blueprint.academicYear,
    term: blueprint.term,
    timeLimitMinutes: blueprint.timeLimitMinutes,
    offlineEnabled: blueprint.offlineEnabled,
    randomizeOrder: blueprint.randomizeOrder,
    antiCheatingEnabled: blueprint.antiCheatingEnabled !== false,
    status: blueprint.status,
    totalMarks:
      projectedQuestions.reduce((acc, q) => acc + (Number(q.maxMarks) || 0), 0) ||
      blueprint.totalMarks,
    questions: projectedQuestions,
    rubricSnapshot: rubric,
    publishedAt: new Date().toISOString(),
  };
}

/** Authoritative deterministic grading for objective question types */
export function gradeObjectiveQuestions(params: {
  questions: Array<{ id: string; type: ExamQuestion['type']; maxMarks: number }>;
  keysByQuestionId: Map<string, ExamQuestionKey>;
  answers: Record<string, string | string[] | number | undefined>;
  manualMarksByQuestionId?: Record<string, number>;
  gradingScale?: GradingScaleConfig;
  language?: MarkazLanguage;
}): DeterministicGradingResult {
  const {
    questions,
    keysByQuestionId,
    answers,
    manualMarksByQuestionId = {},
    gradingScale,
    language = 'en',
  } = params;

  let rawMarks = 0;
  let maximumMarks = 0;
  let manualPending = false;
  const flags: string[] = [];
  const evaluations: ObjectiveQuestionEvaluation[] = [];

  for (const q of questions) {
    const maxMarks = Math.max(0, Number(q.maxMarks) || 0);
    maximumMarks += maxMarks;
    const key = keysByQuestionId.get(q.id);
    const ans = answers[q.id];

    const isObjective =
      q.type === 'mcq' ||
      q.type === 'true_false' ||
      q.type === 'multi_select' ||
      q.type === 'numeric';

    if (!isObjective) {
      const manualScore = manualMarksByQuestionId[q.id];
      if (typeof manualScore === 'number' && !Number.isNaN(manualScore)) {
        const clamped = Math.min(maxMarks, Math.max(0, Number(manualScore)));
        rawMarks += clamped;
        evaluations.push({
          questionId: q.id,
          type: q.type,
          earnedMarks: clamped,
          maxMarks,
          status: 'auto_marked',
        });
      } else {
        manualPending = true;
        evaluations.push({
          questionId: q.id,
          type: q.type,
          earnedMarks: 0,
          maxMarks,
          status: 'manual_pending',
        });
      }
      continue;
    }

    if (!key) {
      flags.push(`missing_answer_key:${q.id}`);
      evaluations.push({
        questionId: q.id,
        type: q.type,
        earnedMarks: 0,
        maxMarks,
        status: 'manual_pending',
      });
      manualPending = true;
      continue;
    }

    let earned = 0;
    if (q.type === 'mcq' || q.type === 'true_false') {
      const expected = String(key.correctOptionId || '').trim();
      const actual = typeof ans === 'string' || typeof ans === 'number' ? String(ans).trim() : '';
      if (expected && actual === expected) {
        earned = maxMarks;
      }
    } else if (q.type === 'multi_select') {
      const expectedSet = new Set((key.correctOptionIds || []).map((v) => String(v).trim()).filter(Boolean));
      const actualArr = Array.isArray(ans)
        ? ans.map((v) => String(v).trim()).filter(Boolean)
        : typeof ans === 'string' && ans.trim()
          ? [ans.trim()]
          : [];
      const actualSet = new Set(actualArr);
      if (expectedSet.size > 0 && actualSet.size > 0) {
        let correctHits = 0;
        let wrongHits = 0;
        for (const chosen of actualSet) {
          if (expectedSet.has(chosen)) correctHits += 1;
          else wrongHits += 1;
        }
        const ratio = Math.max(0, (correctHits - wrongHits) / expectedSet.size);
        earned = Math.round(maxMarks * ratio * 100) / 100;
      }
    } else if (q.type === 'numeric') {
      const target = Number(key.numericTarget);
      const tol = Math.max(0, Number(key.numericTolerance ?? 0));
      const actualNum = typeof ans === 'number' ? ans : Number(String(ans ?? '').trim());
      if (Number.isFinite(target) && ans !== undefined && ans !== '' && Number.isFinite(actualNum)) {
        if (Math.abs(actualNum - target) <= tol) {
          earned = maxMarks;
        }
      }
    }

    rawMarks += earned;
    const explanation =
      language === 'om' ? key.explanationOm || key.explanationEn : key.explanationEn || key.explanationOm;
    evaluations.push({
      questionId: q.id,
      type: q.type,
      earnedMarks: Math.round(earned * 100) / 100,
      maxMarks,
      status: 'auto_marked',
      ...(explanation ? { explanation } : {}),
    });
  }

  rawMarks = Math.round(rawMarks * 100) / 100;
  const percentage = maximumMarks > 0 ? Math.round((rawMarks / maximumMarks) * 1000) / 10 : 0;
  const gradeBand = computeExamGrade(percentage, gradingScale);
  if (manualPending) {
    flags.push('awaiting_teacher_manual_or_oral_signoff');
  }

  return {
    rawMarks,
    maximumMarks,
    percentage,
    gradeBand,
    manualPending,
    flags,
    engineVersion: GRADING_ENGINE_VERSION,
    evaluations,
  };
}

/** Built-in Bilingual Hifzi & Tajwiid Rubric covering all rules specified in Al-Furqan Guide */
export function buildDefaultHifziTajwiidRubric(createdBy = 'system'): ExamRubric {
  const makeDescriptors = (
    enBase: string,
    omBase: string
  ): RubricCriterion['descriptors'] => ({
    independent: {
      en: `${enBase}: fluent and independent without prompting.`,
      om: `${omBase}: sirriitti fi gargaarsa malee of danda'ee qara'a.`,
    },
    with_prompt: {
      en: `${enBase}: accurate after minor teacher prompt.`,
      om: `${omBase}: yaadachiisa xiqqaa barsiisaa booda sirreessa.`,
    },
    inconsistent: {
      en: `${enBase}: repeated slips requiring focused revision.`,
      om: `${omBase}: dogoggora irra deddeebi'aa irra-deebii barbaadu.`,
    },
    not_demonstrated: {
      en: `${enBase}: unable to demonstrate criterion reliably.`,
      om: `${omBase}: ulaagaa kana sirnaan agarsiisuu hin dandeenye.`,
    },
  });

  const criteria: RubricCriterion[] = [
    {
      id: 'hifzi_completeness',
      category: 'hifzi',
      titleEn: 'Hifzi Completeness & Passage Continuity',
      titleOm: 'Guutummaa Hifzii fi Itti Fufiinsa Qaraatii',
      titleAr: 'تمام الحفظ واسترسال التلاوة',
      maxMarks: 15,
      majorErrorPenalty: 2,
      minorErrorPenalty: 0.5,
      descriptors: makeDescriptors('Memorized recall completeness', 'Guutummaa yaadannoo Hifzii'),
    },
    {
      id: 'hifzi_sequence_recovery',
      category: 'hifzi',
      titleEn: 'Sequence Accuracy, Hesitation & Self-Recovery',
      titleOm: 'Tartiiba Aayaa, Shakkii fi Of-Sirreessuu',
      titleAr: 'دقة الترتيب والتدارك',
      maxMarks: 15,
      majorErrorPenalty: 2,
      minorErrorPenalty: 0.5,
      descriptors: makeDescriptors('Ayah order & self-correction', 'Tartiiba aayaa fi of-sirreessuu'),
    },
    {
      id: 'tajwiid_makharij_sifat',
      category: 'tajwiid',
      titleEn: 'Makharij & Sifat (Articulation & Letter Characteristics)',
      titleOm: 'Makharijaa fi Sifaata Qubeewwanii',
      titleAr: 'مخارج الحروف وصفاتها',
      maxMarks: 15,
      majorErrorPenalty: 2,
      minorErrorPenalty: 0.5,
      descriptors: makeDescriptors('Articulation points & letter traits', 'Iddoo ba\'umsaa fi amala qubee'),
    },
    {
      id: 'tajwiid_noon_meem_rules',
      category: 'tajwiid',
      titleEn: 'Idgham, Ikhfa, Iqlab, Izhar & Ghunnah',
      titleOm: 'Seera Idghaam, Ikhfaa, Iqlaab, Izhaar fi Ghunnaa',
      titleAr: 'أحكام النون والميم والغنة',
      maxMarks: 15,
      majorErrorPenalty: 1.5,
      minorErrorPenalty: 0.5,
      descriptors: makeDescriptors('Noon/Meem Sakinah & Ghunnah', 'Seera Nuun/Miim fi Ghunnaa'),
    },
    {
      id: 'tajwiid_madd_qalqalah',
      category: 'tajwiid',
      titleEn: 'Madd Durations & Qalqalah Resonance',
      titleOm: 'Dheerina Maddii fi Qalqalah',
      titleAr: 'المدود والقلقلة',
      maxMarks: 10,
      majorErrorPenalty: 1.5,
      minorErrorPenalty: 0.5,
      descriptors: makeDescriptors('Elongation counts & echoing stop', 'Safara Maddii fi Qalqalah'),
    },
    {
      id: 'tajwiid_waqf_ibtida',
      category: 'tajwiid',
      titleEn: 'Waqf & Ibtida (Permissible Stopping & Starting)',
      titleOm: 'Waqfii fi Ibtidaa (Dhaabbii fi Jalqabbii Sirrii)',
      titleAr: 'الوقف والابتداء',
      maxMarks: 10,
      majorErrorPenalty: 1,
      minorErrorPenalty: 0.5,
      descriptors: makeDescriptors('Meaning-preserving pauses & starts', 'Iddoo dhaabbii fi jalqabbii hiika eegu'),
    },
  ];

  return {
    id: 'rubric-hifzi-tajwiid-standard',
    nameEn: 'Al-Furqan Standard Hifzi & Tajwiid Rubric',
    nameOm: 'Ulaagaa Qormaata Hifzii fi Tajwiidii Al-Furqaan',
    track: 'full_hifz',
    criteria,
    requireSecondReviewThreshold: 50,
    createdBy,
    updatedAt: new Date().toISOString(),
  };
}

export function computeRubricCriterionMarks(params: {
  criterion: RubricCriterion;
  level: RubricProficiencyLevel;
  majorErrors: number;
  minorErrors: number;
}): number {
  const { criterion, level, majorErrors, minorErrors } = params;
  const levelBaseFactor: Record<RubricProficiencyLevel, number> = {
    independent: 1.0,
    with_prompt: 0.8,
    inconsistent: 0.5,
    not_demonstrated: 0.15,
  };
  const base = criterion.maxMarks * levelBaseFactor[level];
  const penalty =
    Math.max(0, majorErrors) * criterion.majorErrorPenalty +
    Math.max(0, minorErrors) * criterion.minorErrorPenalty;
  return Math.max(0, Math.round((base - penalty) * 100) / 100);
}

export function summarizeRecitationRubricAssessment(params: {
  rubric: ExamRubric;
  scores: RubricCriterionScore[];
  teacherConfidence: RecitationRubricAssessment['teacherConfidence'];
  examinerUid: string;
  examinerName: string;
}): RecitationRubricAssessment {
  const { rubric, scores, teacherConfidence, examinerUid, examinerName } = params;
  const maxRubricMarks = rubric.criteria.reduce((a, c) => a + c.maxMarks, 0);
  const totalRubricMarks = Math.round(
    scores.reduce((a, s) => a + Math.max(0, Number(s.marksAwarded) || 0), 0) * 100
  ) / 100;
  const overallMajorErrors = scores.reduce((a, s) => a + Math.max(0, Number(s.majorErrors) || 0), 0);
  const overallMinorErrors = scores.reduce((a, s) => a + Math.max(0, Number(s.minorErrors) || 0), 0);
  const pct = maxRubricMarks > 0 ? (totalRubricMarks / maxRubricMarks) * 100 : 100;
  const needsSecondReview =
    typeof rubric.requireSecondReviewThreshold === 'number' &&
    pct < rubric.requireSecondReviewThreshold;

  return {
    rubricId: rubric.id,
    criterionScores: scores,
    totalRubricMarks,
    maxRubricMarks,
    overallMajorErrors,
    overallMinorErrors,
    teacherConfidence,
    examinerUid,
    examinerName,
    signedOffAt: new Date().toISOString(),
    secondReviewStatus: needsSecondReview ? 'pending' : 'not_required',
  };
}

/** Formula-injection defense for CSV/XLSX exports (prefixes =, +, -, @, tab, CR with ') */
export function escapeSpreadsheetFormula(value: unknown): string | number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0;
  }
  const str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export function buildVerificationCode(prefix = 'AFQ-EXM'): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = `${prefix}-`;
  for (let i = 0; i < 8; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function mergeQuestionsIntoBlueprint(
  blueprint: Pick<ExamBlueprint, 'questionRefs'>,
  questionIds: string[],
  questionsById: Map<string, Pick<ExamQuestion, 'id' | 'maxMarks'>>
): {
  questionRefs: ExamBlueprintQuestionRef[];
  totalMarks: number;
  addedCount: number;
} {
  const existingRefs = Array.isArray(blueprint.questionRefs) ? blueprint.questionRefs : [];
  const seenIds = new Set(existingRefs.map((ref) => ref.questionId));
  const combined: ExamBlueprintQuestionRef[] = existingRefs.map((ref) => ({ ...ref }));
  let addedCount = 0;

  for (const rawId of questionIds) {
    const qId = String(rawId || '').trim();
    if (!qId || seenIds.has(qId)) continue;
    const question = questionsById.get(qId);
    if (!question) continue;
    seenIds.add(qId);
    combined.push({
      questionId: qId,
      order: combined.length + 1,
      maxMarks: Math.max(0.5, Number(question.maxMarks) || 10),
    });
    addedCount += 1;
  }

  const reindexed = combined.map((ref, idx) => ({ ...ref, order: idx + 1 }));
  const totalMarks =
    Math.round(reindexed.reduce((sum, ref) => sum + (Number(ref.maxMarks) || 0), 0) * 100) / 100;

  return { questionRefs: reindexed, totalMarks, addedCount };
}

export function removeQuestionsFromBlueprint(
  blueprint: Pick<ExamBlueprint, 'questionRefs'>,
  questionIds: string[]
): {
  questionRefs: ExamBlueprintQuestionRef[];
  totalMarks: number;
  removedCount: number;
} {
  const removeSet = new Set(questionIds.map((id) => String(id || '').trim()).filter(Boolean));
  const existingRefs = Array.isArray(blueprint.questionRefs) ? blueprint.questionRefs : [];
  const kept = existingRefs.filter((ref) => !removeSet.has(ref.questionId));
  const reindexed = kept.map((ref, idx) => ({ ...ref, order: idx + 1 }));
  const totalMarks =
    Math.round(reindexed.reduce((sum, ref) => sum + (Number(ref.maxMarks) || 0), 0) * 100) / 100;

  return {
    questionRefs: reindexed,
    totalMarks,
    removedCount: existingRefs.length - reindexed.length,
  };
}
