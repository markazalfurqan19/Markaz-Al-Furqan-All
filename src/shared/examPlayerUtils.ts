import type { ExamShareToken, MarkazLanguage, QuestionChoice } from './types.ts';

export const FOCUS_VIOLATION_AUTO_SUBMIT_THRESHOLD = 3;
export const FOCUS_EVENT_DEBOUNCE_MS = 450;

export function normalizeBilingualCompare(value: string | undefined | null): string {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/**
 * Splits bilingual question prompt into a primary line and a softer secondary line.
 * Eliminates duplicate lines when primary and secondary strings are identical.
 */
export function splitBilingualPrompt(params: {
  promptEn?: string;
  promptOm?: string;
  playerLangMode: 'om' | 'en' | 'both';
  uiLang?: MarkazLanguage;
  primaryLang?: 'en' | 'om';
}): { primary: string; secondary?: string } {
  const en = String(params.promptEn || '').trim();
  const om = String(params.promptOm || '').trim();

  if (params.playerLangMode === 'om') {
    return { primary: om || en };
  }
  if (params.playerLangMode === 'en') {
    return { primary: en || om };
  }

  // Bilingual (OM + EN)
  const preferOmPrimary = params.primaryLang
    ? params.primaryLang === 'om'
    : params.uiLang === 'om';
  const primary = preferOmPrimary ? om || en : en || om;
  const candidateSecondary = preferOmPrimary ? en : om;

  if (
    candidateSecondary &&
    normalizeBilingualCompare(candidateSecondary) !== normalizeBilingualCompare(primary)
  ) {
    return { primary, secondary: candidateSecondary };
  }
  return { primary };
}

/**
 * Formats an option choice cleanly and removes duplicate bilingual text such as "Ni baati / Ni baati".
 */
export function formatBilingualOption(params: {
  choice: QuestionChoice;
  playerLangMode: 'om' | 'en' | 'both';
  uiLang?: MarkazLanguage;
  primaryLang?: 'en' | 'om';
}): { primary: string; secondary?: string; singleLine: string } {
  const en = String(params.choice.textEn || '').trim();
  const om = String(params.choice.textOm || '').trim();

  if (params.playerLangMode === 'om') {
    const primary = om || en;
    return { primary, singleLine: primary };
  }
  if (params.playerLangMode === 'en') {
    const primary = en || om;
    return { primary, singleLine: primary };
  }

  const preferOmPrimary = params.primaryLang
    ? params.primaryLang === 'om'
    : params.uiLang === 'om';
  const primary = preferOmPrimary ? om || en : en || om;
  const candidateSecondary = preferOmPrimary ? en : om;

  if (
    candidateSecondary &&
    normalizeBilingualCompare(candidateSecondary) !== normalizeBilingualCompare(primary)
  ) {
    return {
      primary,
      secondary: candidateSecondary,
      singleLine: `${primary} — ${candidateSecondary}`,
    };
  }
  return { primary, singleLine: primary };
}

export function getOptionBadgeLetter(optionId: string, index: number): string {
  const low = String(optionId || '').toLowerCase();
  if (low === 'opt_a') return 'A';
  if (low === 'opt_b') return 'B';
  if (low === 'opt_c') return 'C';
  if (low === 'opt_d') return 'D';
  if (low === 'opt_e') return 'E';
  if (low === 'true') return 'T';
  if (low === 'false') return 'F';
  return ['A', 'B', 'C', 'D', 'E'][index] || String(index + 1);
}

/**
 * Formats 0-based question index into Oromo ordinal numbering: "Gaaffii 1ffaa", "Gaaffii 2ffaa", etc.
 */
export function formatQuestionOrdinal(index: number): string {
  const num = Math.max(1, Math.floor(index) + 1);
  return `Gaaffii ${num}ffaa`;
}

/**
 * Validates a short-lived Firestore `ExamShareToken` document against examId and expiration time.
 */
export function validateStudentExamTokenDoc(
  docData: Partial<ExamShareToken> | null | undefined,
  examId: string,
  nowMs = Date.now()
): { valid: boolean; reason?: string; tokenDoc?: ExamShareToken } {
  if (!docData || !docData.token || !docData.examId || !docData.studentId) {
    return { valid: false, reason: 'Student exam token document was not found.' };
  }
  if (docData.revoked) {
    return { valid: false, reason: 'This student exam link has been revoked by the examiner.' };
  }
  if (docData.examId !== examId) {
    return { valid: false, reason: 'Exam token does not match the requested exam.' };
  }
  const expiresAtMs = Date.parse(String(docData.expiresAt || ''));
  if (!Number.isFinite(expiresAtMs) || expiresAtMs <= nowMs) {
    return { valid: false, reason: 'This short-lived exam token has expired.' };
  }
  return { valid: true, tokenDoc: docData as ExamShareToken };
}

/**
 * Debounces rapid focus/visibility events so a single tab switch doesn't increment twice.
 */
export function shouldCountFocusEvent(
  lastEventMs: number,
  nowMs: number,
  minIntervalMs = FOCUS_EVENT_DEBOUNCE_MS
): boolean {
  if (lastEventMs <= 0) return true;
  return nowMs - lastEventMs >= minIntervalMs;
}

export function hasReachedFocusAutoSubmitLimit(
  count: number,
  threshold = FOCUS_VIOLATION_AUTO_SUBMIT_THRESHOLD
): boolean {
  return count >= threshold;
}

export function isQuestionAnsweredValue(
  value: string | string[] | number | undefined
): boolean {
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'number') return !Number.isNaN(value);
  return typeof value === 'string' && value.trim().length > 0;
}

export function computeExamNavigatorSummary(params: {
  questionIds: string[];
  answers: Record<string, string | string[] | number>;
  flaggedQuestionIds: string[];
  focusEventsCount: number;
}): {
  totalQuestions: number;
  answeredCount: number;
  unansweredCount: number;
  flaggedCount: number;
  completionPct: number;
  focusEventsCount: number;
} {
  const totalQuestions = params.questionIds.length;
  const answeredCount = params.questionIds.filter((qId) =>
    isQuestionAnsweredValue(params.answers[qId])
  ).length;
  const unansweredCount = Math.max(0, totalQuestions - answeredCount);
  const flaggedCount = params.questionIds.filter((qId) =>
    params.flaggedQuestionIds.includes(qId)
  ).length;
  const completionPct =
    totalQuestions > 0 ? Math.round((answeredCount / totalQuestions) * 100) : 0;
  return {
    totalQuestions,
    answeredCount,
    unansweredCount,
    flaggedCount,
    completionPct,
    focusEventsCount: Math.max(0, params.focusEventsCount),
  };
}

export const EXAM_LOW_TIME_WARNING_SECONDS = 5 * 60; // 5 minutes

export function isLowTimeWarningActive(
  secondsLeft: number,
  thresholdSeconds = EXAM_LOW_TIME_WARNING_SECONDS
): boolean {
  return Number.isFinite(secondsLeft) && secondsLeft > 0 && secondsLeft < thresholdSeconds;
}

export function buildExamDraftStorageKey(
  examId: string,
  examVersion: number,
  studentOrUserId: string
): string {
  return `afq_exam_draft_${examId}_${examVersion}_${studentOrUserId}`;
}

export function buildActiveExamRecoveryKey(userId: string): string {
  return `afq_active_exam_session_${userId}`;
}

/**
 * Determines whether Proctor Mode locks navigation away from the active exam sitting.
 */
export function isProctorNavigationLocked(params: {
  examActive: boolean;
  submitted: boolean;
  proctorModeEnabled: boolean;
}): boolean {
  return Boolean(params.examActive && !params.submitted && params.proctorModeEnabled);
}
