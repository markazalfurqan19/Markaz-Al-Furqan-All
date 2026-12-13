import { formatQuestionOrdinal } from './examPlayerUtils.ts';
import type { ExamAttempt, ExamBlueprint, ExamQuestion, ExamRecord } from './types.ts';

export interface PerformanceTrendPoint {
  dateKey: string;
  dateLabel: string;
  avgPercentage: number;
  topPercentage: number;
  submissions: number;
}

export interface SubjectAveragePoint {
  subject: string;
  avgMarks: number;
  avgPercentage: number;
  passRatePct: number;
  submissions: number;
}

export interface PassFailOverTimePoint {
  dateKey: string;
  dateLabel: string;
  passed: number;
  failed: number;
  total: number;
  passRatePct: number;
}

export interface ExamAnalyticsSummary {
  totalSubmissions: number;
  averagePercentage: number;
  passRatePct: number;
  passedCount: number;
  failedCount: number;
  flaggedFocusEventsTotal: number;
  flaggedAttemptsCount: number;
}

export interface ExamAnalyticsDataset {
  summary: ExamAnalyticsSummary;
  availableSubjects: string[];
  performanceTrendSeries: PerformanceTrendPoint[];
  subjectAverageSeries: SubjectAveragePoint[];
  passFailOverTimeSeries: PassFailOverTimePoint[];
}

interface NormalizedAssessmentRow {
  dateKey: string;
  subject: string;
  marks: number;
  maxMarks: number;
  percentage: number;
  passed: boolean;
  focusEventsCount: number;
}

function formatShortDateLabel(dateKey: string): string {
  const parsed = Date.parse(`${dateKey}T00:00:00Z`);
  if (!Number.isFinite(parsed)) return dateKey;
  return new Date(parsed).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function inferSubjectLabel(rawSubject?: string, titleFallback?: string, examType?: string): string {
  const s = String(rawSubject || '').trim();
  if (s) return s;
  if (examType === 'hifz_oral') return "Qur'an Hifz";
  if (examType === 'tajweed') return 'Tajwiid';
  if (examType === 'revision') return 'Muraaja’ah';
  const title = String(titleFallback || '').trim();
  if (!title) return 'General Studies';
  if (/tajw/i.test(title)) return 'Tajwiid';
  if (/tafs/i.test(title)) return 'Tafsiir';
  if (/hifz|qur/i.test(title)) return "Qur'an & Hifz";
  if (/hadith/i.test(title)) return 'Hadith';
  if (/fiqh/i.test(title)) return 'Fiqh';
  return title.split(/[-–:|]/)[0].trim().slice(0, 28) || 'General Studies';
}

function extractDateKey(isoOrDate?: string): string {
  const raw = String(isoOrDate || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const ms = Date.parse(raw);
  if (Number.isFinite(ms)) return new Date(ms).toISOString().slice(0, 10);
  return new Date().toISOString().slice(0, 10);
}

export function computeExamAnalytics(params: {
  examAttempts: ExamAttempt[];
  examBlueprints: ExamBlueprint[];
  exams?: ExamRecord[];
  passingPercentage?: number;
  subjectFilter?: string;
  windowDays?: number | null;
  referenceDateMs?: number;
}): ExamAnalyticsDataset {
  const passMin = Number.isFinite(params.passingPercentage)
    ? Math.max(1, Math.min(100, Number(params.passingPercentage)))
    : 50;
  const nowMs = params.referenceDateMs ?? Date.now();
  const cutoffMs =
    params.windowDays && params.windowDays > 0
      ? nowMs - params.windowDays * 24 * 60 * 60 * 1000
      : null;

  const blueprintById = new Map<string, ExamBlueprint>();
  for (const bp of params.examBlueprints) {
    blueprintById.set(bp.id, bp);
  }

  const allRows: NormalizedAssessmentRow[] = [];

  // 1. Online / Offline ExamCenter attempts (graded or submitted)
  for (const att of params.examAttempts) {
    if (att.status === 'in_progress') continue;
    const timestamp = att.submittedAt || att.updatedAt || att.startedAt;
    const tsMs = Date.parse(timestamp);
    if (cutoffMs !== null && Number.isFinite(tsMs) && tsMs < cutoffMs) continue;

    const bp = blueprintById.get(att.examId);
    const subject = inferSubjectLabel(bp?.subject, att.examTitle);
    const maxMarks = Math.max(1, Number(att.maximumMarks) || 100);
    const totalMarks = Number(att.totalMarks) || 0;
    const pct =
      Number.isFinite(Number(att.percentage)) && att.maximumMarks > 0
        ? Math.max(0, Math.min(100, Math.round(Number(att.percentage))))
        : Math.max(0, Math.min(100, Math.round((totalMarks / maxMarks) * 100)));

    allRows.push({
      dateKey: extractDateKey(timestamp),
      subject,
      marks: Math.round(totalMarks * 10) / 10,
      maxMarks,
      percentage: pct,
      passed: pct >= passMin,
      focusEventsCount: Number(att.focusEventsCount) || 0,
    });
  }

  // 2. Term Assessments / Oral ExamRecords (where student sat the exam)
  for (const rec of params.exams || []) {
    if (rec.attendanceState === 'absent' || rec.attendanceState === 'exempt') continue;
    const tsMs = Date.parse(`${rec.examDate}T12:00:00Z`);
    if (cutoffMs !== null && Number.isFinite(tsMs) && tsMs < cutoffMs) continue;

    const maxMarks = Math.max(1, Number(rec.maximumScore) || 100);
    const totalMarks = Number(rec.totalScore) || 0;
    const pct = Math.max(0, Math.min(100, Math.round((totalMarks / maxMarks) * 100)));

    allRows.push({
      dateKey: extractDateKey(rec.examDate),
      subject: inferSubjectLabel(rec.subject, undefined, rec.examType),
      marks: Math.round(totalMarks * 10) / 10,
      maxMarks,
      percentage: pct,
      passed: pct >= passMin,
      focusEventsCount: 0,
    });
  }

  const availableSubjects = Array.from(new Set(allRows.map((r) => r.subject))).sort((a, b) =>
    a.localeCompare(b)
  );

  const filtered =
    params.subjectFilter && params.subjectFilter !== 'all'
      ? allRows.filter((r) => r.subject === params.subjectFilter)
      : allRows;

  // Summary KPIs
  const totalSubmissions = filtered.length;
  const averagePercentage =
    totalSubmissions > 0
      ? Math.round(
          (filtered.reduce((acc, r) => acc + r.percentage, 0) / totalSubmissions) * 10
        ) / 10
      : 0;
  const passedCount = filtered.filter((r) => r.passed).length;
  const failedCount = Math.max(0, totalSubmissions - passedCount);
  const passRatePct =
    totalSubmissions > 0 ? Math.round((passedCount / totalSubmissions) * 100) : 0;
  const flaggedFocusEventsTotal = filtered.reduce((acc, r) => acc + r.focusEventsCount, 0);
  const flaggedAttemptsCount = filtered.filter((r) => r.focusEventsCount > 0).length;

  // Chronological grouping for Performance Trends & Pass/Fail Over Time
  const byDate = new Map<string, NormalizedAssessmentRow[]>();
  for (const row of filtered) {
    const arr = byDate.get(row.dateKey) || [];
    arr.push(row);
    byDate.set(row.dateKey, arr);
  }
  const sortedDates = Array.from(byDate.keys()).sort((a, b) => a.localeCompare(b));

  const performanceTrendSeries: PerformanceTrendPoint[] = sortedDates.map((dateKey) => {
    const rows = byDate.get(dateKey)!;
    const avgPct =
      Math.round((rows.reduce((acc, r) => acc + r.percentage, 0) / rows.length) * 10) / 10;
    const topPct = Math.max(...rows.map((r) => r.percentage));
    return {
      dateKey,
      dateLabel: formatShortDateLabel(dateKey),
      avgPercentage: avgPct,
      topPercentage: topPct,
      submissions: rows.length,
    };
  });

  const passFailOverTimeSeries: PassFailOverTimePoint[] = sortedDates.map((dateKey) => {
    const rows = byDate.get(dateKey)!;
    const passed = rows.filter((r) => r.passed).length;
    const failed = rows.length - passed;
    return {
      dateKey,
      dateLabel: formatShortDateLabel(dateKey),
      passed,
      failed,
      total: rows.length,
      passRatePct: Math.round((passed / rows.length) * 100),
    };
  });

  // Grouping by Subject for Average Marks per Subject
  const bySubject = new Map<string, NormalizedAssessmentRow[]>();
  for (const row of filtered) {
    const arr = bySubject.get(row.subject) || [];
    arr.push(row);
    bySubject.set(row.subject, arr);
  }
  const subjectAverageSeries: SubjectAveragePoint[] = Array.from(bySubject.entries())
    .map(([subject, rows]) => {
      const avgMarks =
        Math.round((rows.reduce((acc, r) => acc + r.marks, 0) / rows.length) * 10) / 10;
      const avgPercentage =
        Math.round((rows.reduce((acc, r) => acc + r.percentage, 0) / rows.length) * 10) / 10;
      const passed = rows.filter((r) => r.passed).length;
      return {
        subject,
        avgMarks,
        avgPercentage,
        passRatePct: Math.round((passed / rows.length) * 100),
        submissions: rows.length,
      };
    })
    .sort((a, b) => b.avgPercentage - a.avgPercentage);

  return {
    summary: {
      totalSubmissions,
      averagePercentage,
      passRatePct,
      passedCount,
      failedCount,
      flaggedFocusEventsTotal,
      flaggedAttemptsCount,
    },
    availableSubjects,
    performanceTrendSeries,
    subjectAverageSeries,
    passFailOverTimeSeries,
  };
}

export type AuditPlaybackEventKind =
  | 'session_started'
  | 'answer_recorded'
  | 'anti_cheat_violation'
  | 'session_finished';

export interface AuditPlaybackEvent {
  id: string;
  kind: AuditPlaybackEventKind;
  timestamp: string;
  elapsedSeconds: number;
  elapsedLabel: string;
  title: string;
  detail: string;
  severity: 'info' | 'success' | 'warning' | 'critical';
}

export interface ExamAuditPlaybackSummary {
  attemptId: string;
  studentName: string;
  studentCode: string;
  examTitle: string;
  mode: ExamAttempt['mode'];
  status: ExamAttempt['status'];
  startedAt: string;
  finishedAt: string | null;
  durationSeconds: number;
  durationLabel: string;
  totalViolations: number;
  totalAnswerEvents: number;
  autoSubmittedByViolation: boolean;
  events: AuditPlaybackEvent[];
}

export function formatElapsedOffset(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `+${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `+${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatSessionDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export function buildExamAuditTimeline(
  attempt: ExamAttempt,
  questionsById?: Map<string, ExamQuestion>
): ExamAuditPlaybackSummary {
  const startIso = attempt.startedAt || attempt.submittedAt || attempt.updatedAt;
  const startMs = Date.parse(startIso) || Date.now();
  const finishIso =
    attempt.status === 'in_progress'
      ? null
      : attempt.submittedAt || attempt.syncedAt || attempt.updatedAt || null;
  const finishMs = finishIso ? Date.parse(finishIso) : null;

  const events: AuditPlaybackEvent[] = [
    {
      id: `start_${attempt.id}`,
      kind: 'session_started',
      timestamp: startIso,
      elapsedSeconds: 0,
      elapsedLabel: '+00:00',
      title: 'Exam Session Started',
      detail: `${attempt.studentFullName || attempt.studentName} (${attempt.studentIdNumber || attempt.studentCode}) initiated ${attempt.mode} sitting for "${attempt.examTitle}".`,
      severity: 'info',
    },
  ];

  // Question index lookup for consistent Gaaffii Xffaa labels
  const answerOrderIds = Object.keys(attempt.answers || {});
  const questionOrderIndex = new Map<string, number>();
  answerOrderIds.forEach((qId, idx) => questionOrderIndex.set(qId, idx));

  const answerEvents = attempt.answerEvents || [];
  for (const ev of answerEvents) {
    const evMs = Date.parse(ev.timestamp);
    const elapsedSec = Number.isFinite(evMs) ? Math.max(0, Math.round((evMs - startMs) / 1000)) : 0;
    const q = questionsById?.get(ev.questionId);
    let qIdx = questionOrderIndex.get(ev.questionId);
    if (qIdx === undefined) {
      qIdx = questionOrderIndex.size;
      questionOrderIndex.set(ev.questionId, qIdx);
    }
    const respPreview = Array.isArray(ev.response)
      ? ev.response.join(', ')
      : ev.response !== null && ev.response !== undefined
        ? String(ev.response)
        : 'Cleared';
    events.push({
      id: `ans_${ev.eventId}`,
      kind: 'answer_recorded',
      timestamp: ev.timestamp,
      elapsedSeconds: elapsedSec,
      elapsedLabel: formatElapsedOffset(elapsedSec),
      title: `Response Recorded · ${formatQuestionOrdinal(qIdx)}`,
      detail: `${q ? q.promptEn.slice(0, 70) : ev.questionId} → ${respPreview.slice(0, 60)}`,
      severity: 'info',
    });
  }

  // Anti-cheating violations
  const violationLogs = attempt.focusViolationLogs || [];
  const autoSubmittedByViolation = (attempt.integrityFlags || []).includes(
    'auto_submitted_tab_switch_limit'
  );

  for (let i = 0; i < violationLogs.length; i++) {
    const log = violationLogs[i];
    const logMs = Date.parse(log.timestamp);
    const elapsedSec = Number.isFinite(logMs)
      ? Math.max(0, Math.round((logMs - startMs) / 1000))
      : 0;
    const typeLabel =
      log.type === 'fullscreen_exit'
        ? 'Full-Screen Exit Detected'
        : log.type === 'tab_hidden'
          ? 'Tab Switched / Window Hidden'
          : log.type === 'window_blur'
            ? 'Exam Window Focus Lost'
            : 'Restricted Copy Attempt';

    events.push({
      id: `viol_${i}_${log.timestamp}`,
      kind: 'anti_cheat_violation',
      timestamp: log.timestamp,
      elapsedSeconds: elapsedSec,
      elapsedLabel: formatElapsedOffset(elapsedSec),
      title: `Anti-Cheating Alert #${i + 1}: ${typeLabel}`,
      detail: log.detail,
      severity: i + 1 >= 3 ? 'critical' : 'warning',
    });
  }

  // Fallback for legacy attempts that recorded focusEventsCount / integrityFlags without detailed logs
  const recordedCount = Number(attempt.focusEventsCount) || 0;
  if (violationLogs.length === 0 && recordedCount > 0) {
    const fallbackElapsed =
      finishMs && Number.isFinite(finishMs)
        ? Math.max(0, Math.round((finishMs - startMs) / 2000))
        : 0;
    events.push({
      id: `viol_summary_${attempt.id}`,
      kind: 'anti_cheat_violation',
      timestamp: finishIso || startIso,
      elapsedSeconds: fallbackElapsed,
      elapsedLabel: formatElapsedOffset(fallbackElapsed),
      title: `Anti-Cheating Summary: ${recordedCount} Focus Event${recordedCount === 1 ? '' : 's'} Recorded`,
      detail: (attempt.integrityFlags || []).join(', ') || 'Focus violation count logged during sitting.',
      severity: recordedCount >= 3 ? 'critical' : 'warning',
    });
  }

  if (finishIso && finishMs !== null && Number.isFinite(finishMs)) {
    const totalDur = Math.max(0, Math.round((finishMs - startMs) / 1000));
    events.push({
      id: `finish_${attempt.id}`,
      kind: 'session_finished',
      timestamp: finishIso,
      elapsedSeconds: totalDur,
      elapsedLabel: formatElapsedOffset(totalDur),
      title: autoSubmittedByViolation
        ? 'Exam Auto-Submitted (Violation Limit Reached)'
        : 'Exam Session Finished & Submitted',
      detail: `Final Score: ${attempt.totalMarks}/${attempt.maximumMarks} (${attempt.percentage}%) · Receipt: ${attempt.receiptCode || 'Recorded'}`,
      severity: autoSubmittedByViolation ? 'critical' : 'success',
    });
  }

  // Chronological sort (tie-break: session_started first, session_finished last)
  const kindRank: Record<AuditPlaybackEventKind, number> = {
    session_started: 0,
    answer_recorded: 1,
    anti_cheat_violation: 2,
    session_finished: 3,
  };
  events.sort((a, b) => {
    const tA = Date.parse(a.timestamp) || 0;
    const tB = Date.parse(b.timestamp) || 0;
    if (tA !== tB) return tA - tB;
    return kindRank[a.kind] - kindRank[b.kind];
  });

  const durationSeconds =
    finishMs !== null && Number.isFinite(finishMs)
      ? Math.max(0, Math.round((finishMs - startMs) / 1000))
      : 0;

  return {
    attemptId: attempt.id,
    studentName: attempt.studentFullName || attempt.studentName,
    studentCode: attempt.studentIdNumber || attempt.studentCode,
    examTitle: attempt.examTitle,
    mode: attempt.mode,
    status: attempt.status,
    startedAt: startIso,
    finishedAt: finishIso,
    durationSeconds,
    durationLabel: finishIso ? formatSessionDuration(durationSeconds) : 'In Progress',
    totalViolations: Math.max(recordedCount, violationLogs.length),
    totalAnswerEvents: Math.max(Number(attempt.eventCount) || 0, answerEvents.length),
    autoSubmittedByViolation,
    events,
  };
}

export interface StudentExamAttemptRow {
  id: string;
  source: 'online_attempt' | 'term_assessment';
  dateKey: string;
  timestamp: string;
  examTitle: string;
  subject: string;
  modeOrType: string;
  marks: number;
  maxMarks: number;
  percentage: number;
  gradeBand: string;
  passed: boolean;
  status: string;
  durationLabel: string;
  focusEventsCount: number;
  receiptCode?: string;
}

export interface StudentExamPerformanceSummary {
  totalExams: number;
  averagePercentage: number;
  highestPercentage: number;
  lowestPercentage: number;
  passRatePct: number;
  passedCount: number;
  failedCount: number;
  totalFocusEvents: number;
  latestGradeBand: string;
  trendDeltaPct: number;
  trendDirection: 'improving' | 'declining' | 'steady';
}

export interface StudentExamPerformanceReportData {
  studentId: string;
  studentCode: string;
  studentName: string;
  passingPercentage: number;
  summary: StudentExamPerformanceSummary;
  analytics: ExamAnalyticsDataset;
  attemptHistory: StudentExamAttemptRow[];
}

export function computeStudentExamPerformanceReport(params: {
  student: { id: string; code: string; fullName: string };
  examAttempts: ExamAttempt[];
  examBlueprints: ExamBlueprint[];
  exams?: ExamRecord[];
  passingPercentage?: number;
}): StudentExamPerformanceReportData {
  const passMin = Number.isFinite(params.passingPercentage)
    ? Math.max(1, Math.min(100, Number(params.passingPercentage)))
    : 50;

  const targetId = String(params.student.id || '').trim();
  const targetCode = String(params.student.code || '').trim().toLowerCase();

  const matchesStudent = (sId?: string, sCode?: string, sIdNum?: string) => {
    if (targetId && sId === targetId) return true;
    if (targetCode) {
      if (sCode && sCode.trim().toLowerCase() === targetCode) return true;
      if (sIdNum && sIdNum.trim().toLowerCase() === targetCode) return true;
    }
    return false;
  };

  const studentAttempts = params.examAttempts.filter(
    (att) =>
      att.status !== 'in_progress' &&
      matchesStudent(att.studentId, att.studentCode, att.studentIdNumber)
  );
  const studentExams = (params.exams || []).filter(
    (rec) =>
      rec.attendanceState !== 'absent' &&
      rec.attendanceState !== 'exempt' &&
      matchesStudent(rec.studentId, rec.studentCode)
  );

  const analytics = computeExamAnalytics({
    examAttempts: studentAttempts,
    examBlueprints: params.examBlueprints,
    exams: studentExams,
    passingPercentage: passMin,
  });

  const blueprintById = new Map<string, ExamBlueprint>();
  for (const bp of params.examBlueprints) {
    blueprintById.set(bp.id, bp);
  }

  const attemptHistory: StudentExamAttemptRow[] = [];

  for (const att of studentAttempts) {
    const bp = blueprintById.get(att.examId);
    const subject = inferSubjectLabel(bp?.subject, att.examTitle);
    const maxMarks = Math.max(1, Number(att.maximumMarks) || 100);
    const marks = Math.round((Number(att.totalMarks) || 0) * 10) / 10;
    const pct =
      Number.isFinite(Number(att.percentage)) && att.maximumMarks > 0
        ? Math.max(0, Math.min(100, Math.round(Number(att.percentage))))
        : Math.max(0, Math.min(100, Math.round((marks / maxMarks) * 100)));
    const ts = att.submittedAt || att.updatedAt || att.startedAt;
    const startMs = Date.parse(att.startedAt);
    const endMs = Date.parse(att.submittedAt || att.syncedAt || att.updatedAt);
    const durationLabel =
      Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs
        ? formatSessionDuration(Math.round((endMs - startMs) / 1000))
        : '-';
    const focusAlerts = Math.max(
      Number(att.focusEventsCount) || 0,
      att.focusViolationLogs?.length || 0
    );

    attemptHistory.push({
      id: att.id,
      source: 'online_attempt',
      dateKey: extractDateKey(ts),
      timestamp: ts,
      examTitle: att.examTitle,
      subject,
      modeOrType: att.mode.toUpperCase(),
      marks,
      maxMarks,
      percentage: pct,
      gradeBand: att.gradeBand || (pct >= passMin ? 'Passed' : 'Needs Revision'),
      passed: pct >= passMin,
      status: att.status,
      durationLabel,
      focusEventsCount: focusAlerts,
      receiptCode: att.receiptCode,
    });
  }

  for (const rec of studentExams) {
    const maxMarks = Math.max(1, Number(rec.maximumScore) || 100);
    const marks = Math.round((Number(rec.totalScore) || 0) * 10) / 10;
    const pct = Math.max(0, Math.min(100, Math.round((marks / maxMarks) * 100)));
    const ts = `${rec.examDate}T12:00:00Z`;
    attemptHistory.push({
      id: rec.id,
      source: 'term_assessment',
      dateKey: extractDateKey(rec.examDate),
      timestamp: ts,
      examTitle: rec.juzTested ? `${rec.examType} (${rec.juzTested})` : rec.examType,
      subject: inferSubjectLabel(rec.subject, undefined, rec.examType),
      modeOrType: rec.examType.replace(/_/g, ' ').toUpperCase(),
      marks,
      maxMarks,
      percentage: pct,
      gradeBand: rec.grade || (pct >= passMin ? 'Passed' : 'Needs Revision'),
      passed: pct >= passMin,
      status: rec.approvalStatus,
      durationLabel: '-',
      focusEventsCount: 0,
    });
  }

  // Chronological sort (oldest -> newest) for trend calculation, then reverse for display table
  const chronological = attemptHistory
    .slice()
    .sort((a, b) => (Date.parse(a.timestamp) || 0) - (Date.parse(b.timestamp) || 0));

  let trendDeltaPct = 0;
  let trendDirection: StudentExamPerformanceSummary['trendDirection'] = 'steady';
  if (chronological.length >= 2) {
    const split = Math.floor(chronological.length / 2);
    const earlier = chronological.slice(0, split);
    const recent = chronological.slice(split);
    const avgEarlier = earlier.reduce((sum, r) => sum + r.percentage, 0) / earlier.length;
    const avgRecent = recent.reduce((sum, r) => sum + r.percentage, 0) / recent.length;
    trendDeltaPct = Math.round((avgRecent - avgEarlier) * 10) / 10;
    if (trendDeltaPct >= 2) trendDirection = 'improving';
    else if (trendDeltaPct <= -2) trendDirection = 'declining';
  }

  const percentages = chronological.map((r) => r.percentage);
  const highestPercentage = percentages.length > 0 ? Math.max(...percentages) : 0;
  const lowestPercentage = percentages.length > 0 ? Math.min(...percentages) : 0;
  const latestGradeBand =
    chronological.length > 0 ? chronological[chronological.length - 1].gradeBand : '-';

  const sortedNewestFirst = chronological.slice().reverse();

  return {
    studentId: params.student.id,
    studentCode: params.student.code,
    studentName: params.student.fullName,
    passingPercentage: passMin,
    summary: {
      totalExams: analytics.summary.totalSubmissions,
      averagePercentage: analytics.summary.averagePercentage,
      highestPercentage,
      lowestPercentage,
      passRatePct: analytics.summary.passRatePct,
      passedCount: analytics.summary.passedCount,
      failedCount: analytics.summary.failedCount,
      totalFocusEvents: analytics.summary.flaggedFocusEventsTotal,
      latestGradeBand,
      trendDeltaPct,
      trendDirection,
    },
    analytics,
    attemptHistory: sortedNewestFirst,
  };
}

