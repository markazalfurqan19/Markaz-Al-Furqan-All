import React, { useMemo, useState } from 'react';
import { addDoc, collection, doc, setDoc, updateDoc } from 'firebase/firestore';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  type MappedExamQuestionPair,
  mapRowsToExamQuestionsWithGemini,
  parseExamFileWithXlsxOrPapa,
} from '../features/examinations/examImportService.ts';
import { db, firebaseAuth, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import { getNextSequentialCode, logAuditEvent } from '../lib/markazDb.ts';
import {
  BULK_TEMPLATES,
  type BulkImportEntity,
  type BulkRowValidationResult,
  downloadBulkTemplateFile,
  parseSpreadsheetFile,
  validateAndMapBulkRows,
} from '../shared/bulkImport.ts';
import { t } from '../shared/i18n.ts';
import type {
  AttendanceRecord,
  BranchDepartment,
  GradingScaleConfig,
  Halaqah,
  MarkazLanguage,
  StaffMember,
  Student,
  SubjectCourse,
  UserProfile,
} from '../shared/types.ts';

interface BulkImportModalProps {
  lang: MarkazLanguage;
  user: UserProfile;
  defaultEntity: BulkImportEntity;
  students: Student[];
  halaqahs: Halaqah[];
  attendance?: AttendanceRecord[];
  staff?: StaffMember[];
  branches?: BranchDepartment[];
  subjects?: SubjectCourse[];
  gradingScale?: GradingScaleConfig;
  defaultAcademicYear?: string;
  defaultBankId?: string;
  allowEntitySwitch?: boolean;
  onClose: () => void;
}

async function fileToBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export const BulkImportModal: React.FC<BulkImportModalProps> = ({
  lang,
  user,
  defaultEntity,
  students,
  halaqahs,
  attendance = [],
  staff = [],
  branches = [],
  subjects = [],
  gradingScale,
  defaultAcademicYear = '2026 / 1447H',
  defaultBankId = 'default-bank',
  allowEntitySwitch = false,
  onClose,
}) => {
  const [entity, setEntity] = useState<BulkImportEntity>(defaultEntity);
  const [fileName, setFileName] = useState<string>('');
  const [sheetName, setSheetName] = useState<string>('');
  const [parsedRows, setParsedRows] = useState<Array<Record<string, string>>>([]);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [overwriteExistingAttendance, setOverwriteExistingAttendance] = useState(true);
  const [parsingFile, setParsingFile] = useState(false);
  const [useGeminiMapper, setUseGeminiMapper] = useState(true);
  const [aiMappedQuestions, setAiMappedQuestions] = useState<MappedExamQuestionPair[] | null>(null);
  const [aiMappingNotice, setAiMappingNotice] = useState<string | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{
    imported: number;
    updated: number;
    skipped: number;
  } | null>(null);

  const allowedEntities = useMemo<BulkImportEntity[]>(() => {
    const list: BulkImportEntity[] = [];
    if (['super_admin', 'director', 'registrar'].includes(user.role)) {
      list.push('students', 'branches');
    }
    if (['super_admin', 'director', 'registrar', 'examiner'].includes(user.role)) {
      list.push('subjects');
    }
    if (['super_admin', 'director'].includes(user.role)) {
      list.push('staff');
    }
    if (['super_admin', 'director', 'registrar', 'muallim'].includes(user.role)) {
      list.push('attendance');
    }
    if (['super_admin', 'director', 'muallim'].includes(user.role)) {
      list.push('hifzLogs');
    }
    if (['super_admin', 'director', 'examiner'].includes(user.role)) {
      list.push('exams', 'teacherEvaluations');
    }
    if (['super_admin', 'director', 'examiner', 'muallim'].includes(user.role)) {
      list.push('examQuestions');
    }
    if (['super_admin', 'director', 'registrar', 'accountant', 'librarian'].includes(user.role)) {
      list.push('assets');
    }
    return list;
  }, [user.role]);

  const validatedRows = useMemo<Array<BulkRowValidationResult>>(() => {
    if (entity === 'examQuestions' && aiMappedQuestions && aiMappedQuestions.length > 0) {
      return aiMappedQuestions.map((m) => ({
        rowIndex: m.rowIndex,
        raw: parsedRows[m.rowIndex - 1] || {},
        status: m.errors.length > 0 ? 'error' : 'valid',
        errors: m.errors,
        warnings: m.warnings,
        displayLabel: m.displayLabel,
        payload:
          m.errors.length === 0
            ? {
                questionPayload: m.questionPayload,
                keyPayload: m.keyPayload,
              }
            : undefined,
      }));
    }
    if (parsedRows.length === 0) return [];
    return validateAndMapBulkRows({
      entity,
      rows: parsedRows,
      students,
      halaqahs,
      staff,
      branches,
      subjects,
      gradingScale,
      defaultAcademicYear,
    });
  }, [
    entity,
    aiMappedQuestions,
    parsedRows,
    students,
    halaqahs,
    staff,
    branches,
    subjects,
    gradingScale,
    defaultAcademicYear,
  ]);

  const counts = useMemo(() => {
    let valid = 0;
    let duplicate = 0;
    let error = 0;
    for (const r of validatedRows) {
      if (r.status === 'valid') valid += 1;
      else if (r.status === 'duplicate') duplicate += 1;
      else error += 1;
    }
    const actionable = valid + (!skipDuplicates ? duplicate : 0);
    return { total: validatedRows.length, valid, duplicate, error, actionable };
  }, [validatedRows, skipDuplicates]);

  const isExamDocEntity = entity === 'exams' || entity === 'examQuestions';

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParseError(null);
    setImportResult(null);
    setAiMappedQuestions(null);
    setAiMappingNotice(null);
    setParsingFile(true);
    try {
      const lower = file.name.toLowerCase();
      const isDocFormat = lower.endsWith('.pdf') || lower.endsWith('.docx') || lower.endsWith('.doc');
      if (isDocFormat && !isExamDocEntity) {
        throw new Error('PDF and Word (.docx) upload is supported for Exam Scores and Exam Question Bank datasets.');
      }
      if (isDocFormat && file.size > 10 * 1024 * 1024) {
        throw new Error('Uploaded PDF/Word document exceeds the 10 MB limit.');
      }

      let rowsToProcess: Array<Record<string, string>> = [];
      let loadedName = file.name;
      let loadedSheet = 'Sheet1';

      if (isDocFormat && isExamDocEntity) {
        const token = await firebaseAuth.currentUser?.getIdToken().catch(() => '');
        const fileBase64 = await fileToBase64(file);
        const res = await fetch('/api/v1/examinations/bulk-parse', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            fileName: file.name,
            fileBase64,
            targetKind: entity,
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.parsed) {
          throw new Error(json.error || 'Failed to extract exam rows from document.');
        }
        const parsed = json.parsed as { fileName: string; sheetName: string; rows: Array<Record<string, string>> };
        loadedName = parsed.fileName || file.name;
        loadedSheet = parsed.sheetName || 'Document';
        rowsToProcess = parsed.rows || [];
      } else if (entity === 'examQuestions') {
        const parsed = await parseExamFileWithXlsxOrPapa(file, file.name);
        loadedName = parsed.fileName;
        loadedSheet = parsed.sheetName;
        rowsToProcess = parsed.rows;
      } else {
        const parsed = await parseSpreadsheetFile(file);
        loadedName = parsed.fileName;
        loadedSheet = parsed.sheetName;
        rowsToProcess = parsed.rows;
      }

      if (rowsToProcess.length === 0) {
        setParseError('No data rows or questions were detected in the uploaded file.');
        setParsedRows([]);
        setFileName(loadedName);
        setSheetName(loadedSheet);
        return;
      }

      setFileName(loadedName);
      setSheetName(loadedSheet);
      setParsedRows(rowsToProcess);

      if (entity === 'examQuestions') {
        const mapped = await mapRowsToExamQuestionsWithGemini({
          rows: rowsToProcess,
          preferGemini: useGeminiMapper,
        });
        setAiMappedQuestions(mapped.items);
        setAiMappingNotice(
          mapped.usedGemini
            ? `Gemini mapped ${mapped.items.length} questions (Options A–E, pre-adjusted Answer Keys & Marks).`
            : `Deterministic parser mapped ${mapped.items.length} questions (Options A–E, pre-adjusted Answer Keys & Marks)${mapped.fallbackReason ? ` — Gemini fallback: ${mapped.fallbackReason}` : ''}.`
        );
      }
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Failed to parse uploaded file.');
      setParsedRows([]);
    } finally {
      setParsingFile(false);
    }
  };

  const handleConfirmImport = async () => {
    if (counts.actionable === 0 || !allowedEntities.includes(entity)) return;
    setImporting(true);
    setParseError(null);
    const now = new Date().toISOString();
    let imported = 0;
    let updated = 0;
    let skipped = 0;

    try {
      for (const row of validatedRows) {
        if (row.status === 'error' || !row.payload) {
          skipped += 1;
          continue;
        }
        if (row.status === 'duplicate' && skipDuplicates) {
          skipped += 1;
          continue;
        }

        if (entity === 'students') {
          const code = await getNextSequentialCode('students', 'AFQ');
          await addDoc(collection(db, 'students'), {
            ...row.payload,
            code,
            institutionId: user.institutionId,
            createdBy: user.uid,
            createdAt: now,
            updatedAt: now,
          });
          imported += 1;
        } else if (entity === 'branches') {
          await addDoc(collection(db, 'branches'), {
            ...row.payload,
            createdAt: now,
            updatedAt: now,
          });
          imported += 1;
        } else if (entity === 'subjects') {
          await addDoc(collection(db, 'subjects'), {
            ...row.payload,
            createdAt: now,
            updatedAt: now,
          });
          imported += 1;
        } else if (entity === 'staff') {
          const payloadObj = row.payload as Record<string, unknown>;
          const staffCode =
            typeof payloadObj.staffCode === 'string' && payloadObj.staffCode.trim()
              ? payloadObj.staffCode.trim()
              : await getNextSequentialCode('staff', 'STF');
          await addDoc(collection(db, 'staff'), {
            ...payloadObj,
            staffCode,
            createdAt: now,
          });
          imported += 1;
        } else if (entity === 'teacherEvaluations') {
          const payloadObj = row.payload as Record<string, unknown>;
          const evaluationCode =
            typeof payloadObj.evaluationCode === 'string' && payloadObj.evaluationCode.trim()
              ? payloadObj.evaluationCode.trim()
              : await getNextSequentialCode('teacherEvaluations', 'AFQ-EVL');
          await addDoc(collection(db, 'teacherEvaluations'), {
            ...payloadObj,
            evaluationCode,
            recordedBy: user.uid,
            createdAt: now,
          });
          imported += 1;
        } else if (entity === 'attendance') {
          const payload = row.payload as {
            recordType: 'student' | 'staff';
            targetId: string;
            targetName: string;
            targetCode: string;
            halaqahId: string;
            date: string;
            session: 'fajr' | 'morning' | 'afternoon' | 'maghrib' | 'full_day';
            status: string;
            reason: string;
            qrVerified: boolean;
          };
          const existing = attendance.find(
            (a) =>
              a.recordType === payload.recordType &&
              a.targetId === payload.targetId &&
              a.date === payload.date &&
              a.session === payload.session
          );
          if (existing) {
            if (overwriteExistingAttendance) {
              await updateDoc(doc(db, 'attendance', existing.id), {
                status: payload.status,
                reason: payload.reason || existing.reason || '',
                originalStatus: existing.originalStatus || existing.status,
                correctionReason: 'Bulk spreadsheet import update',
                correctedBy: user.uid,
                correctedAt: now,
                recordedBy: user.uid,
              });
              updated += 1;
            } else {
              skipped += 1;
            }
          } else {
            await addDoc(collection(db, 'attendance'), {
              ...payload,
              recordedBy: user.uid,
              createdAt: now,
            });
            imported += 1;
          }
        } else if (entity === 'hifzLogs') {
          await addDoc(collection(db, 'hifzLogs'), {
            ...row.payload,
            muallimId: user.uid,
            muallimName: user.displayName,
            createdAt: now,
          });
          imported += 1;
        } else if (entity === 'exams') {
          await addDoc(collection(db, 'exams'), {
            ...row.payload,
            examinerId: user.uid,
            examinerName: user.displayName,
            createdAt: now,
          });
          imported += 1;
        } else if (entity === 'examQuestions') {
          const { questionPayload, keyPayload } = row.payload as {
            questionPayload: Record<string, unknown>;
            keyPayload: Record<string, unknown>;
          };
          const qRef = await addDoc(collection(db, 'examQuestions'), {
            ...questionPayload,
            bankId: defaultBankId || 'default-bank',
            createdBy: user.uid,
            createdAt: now,
            updatedAt: now,
          });
          await setDoc(doc(db, 'examQuestionKeys', qRef.id), {
            ...keyPayload,
            questionId: qRef.id,
            updatedBy: user.uid,
            updatedAt: now,
          });
          imported += 1;
        } else if (entity === 'assets') {
          const assetCode = await getNextSequentialCode('assets', 'AFQ-AST');
          await addDoc(collection(db, 'assets'), {
            ...row.payload,
            assetCode,
            createdBy: user.uid,
            createdAt: now,
            updatedAt: now,
          });
          imported += 1;
        }
      }

      await logAuditEvent({
        actorRole: user.role,
        action: `BULK_IMPORT_${entity.toUpperCase()}`,
        entity,
        entityId: fileName || 'spreadsheet',
        summary: `Bulk imported ${imported} created, ${updated} updated, ${skipped} skipped from ${fileName || 'spreadsheet'}`,
      });

      setImportResult({ imported, updated, skipped });
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, entity);
      } catch (wrapped) {
        setParseError(wrapped instanceof Error ? wrapped.message : 'Bulk import failed.');
      }
    } finally {
      setImporting(false);
    }
  };

  const templateSpec = BULK_TEMPLATES[entity];
  const isEntityAllowed = allowedEntities.includes(entity);

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-[#D6E3DA] bg-white p-6 space-y-5">
        <div className="flex items-start justify-between gap-4 border-b border-[#EAF3ED] pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EAF3ED] text-[#145A32]">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-[#0B3D2E]">
                {t(lang, 'bulkImportTitle')}
              </h3>
              <p className="text-xs text-[#4A6355]">{t(lang, 'bulkImportSub')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#4A6355] hover:bg-[#EAF3ED]"
            aria-label="Close bulk import modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Dataset selector & template download bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D6E3DA] bg-[#F9FBF9] p-4">
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <span className="font-bold text-[#0B3D2E]">Target Dataset:</span>
            {allowEntitySwitch ? (
              <select
                value={entity}
                onChange={(e) => {
                  setEntity(e.target.value as BulkImportEntity);
                  setImportResult(null);
                  setParseError(null);
                }}
                className="rounded-lg border border-[#D6E3DA] bg-white px-3 py-1.5 font-semibold text-[#0B3D2E]"
              >
                {allowedEntities.map((key) => (
                  <option key={key} value={key}>
                    {BULK_TEMPLATES[key].label}
                  </option>
                ))}
              </select>
            ) : (
              <span className="rounded-md bg-[#EAF3ED] px-2.5 py-1 font-bold text-[#145A32]">
                {templateSpec.label}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => downloadBulkTemplateFile(entity, 'xlsx')}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#145A32]/40 bg-white px-3 py-1.5 text-xs font-bold text-[#145A32] hover:bg-[#EAF3ED]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t(lang, 'downloadExcelTemplate')}</span>
            </button>
            <button
              type="button"
              onClick={() => downloadBulkTemplateFile(entity, 'csv')}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#D6E3DA] bg-white px-3 py-1.5 text-xs font-bold text-[#0B3D2E] hover:border-[#145A32]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t(lang, 'downloadCsvTemplate')}</span>
            </button>
            {templateSpec.oromoColumns && (
              <button
                type="button"
                onClick={() => downloadBulkTemplateFile(entity, 'csv', 'oromo')}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#C49A45]/70 bg-[#FAF6EB] px-3 py-1.5 text-xs font-bold text-[#7A5915] hover:bg-[#F3E9CF]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Afaan Oromoo CSV</span>
              </button>
            )}
          </div>
        </div>

        {/* File Picker */}
        <div className="rounded-xl border-2 border-dashed border-[#C49A45]/70 bg-[#FFFEFA] p-5 text-center space-y-2">
          <p className="text-xs font-semibold text-[#0B3D2E]">{templateSpec.description}</p>
          <p className="font-mono-tabular text-[11px] text-[#4A6355]">
            Expected columns: {templateSpec.columns.join(' · ')}
          </p>
          {entity === 'examQuestions' && (
            <label className="mx-auto inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#145A32]/30 bg-[#EAF3ED] px-3 py-1.5 text-[11px] font-bold text-[#145A32]">
              <input
                type="checkbox"
                checked={useGeminiMapper}
                onChange={(e) => setUseGeminiMapper(e.target.checked)}
                className="accent-[#145A32]"
              />
              <Sparkles className="h-3.5 w-3.5" />
              <span>{t(lang, 'aiSchemaMapGemini')}</span>
            </label>
          )}
          <div>
            <label className="mt-1 inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg bg-[#145A32] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E]">
              <Upload className="h-4 w-4" />
              <span>
                {parsingFile
                  ? t(lang, 'loading')
                  : isExamDocEntity
                    ? t(lang, 'uploadExamDocument')
                    : t(lang, 'uploadExcelOrCsv')}
              </span>
              <input
                type="file"
                disabled={parsingFile}
                accept={
                  isExamDocEntity
                    ? '.xlsx,.xls,.csv,.pdf,.docx,.doc,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document'
                    : '.xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv'
                }
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
          </div>
          {fileName && (
            <p className="font-mono-tabular text-xs font-semibold text-[#145A32]">
              Loaded: {fileName} ({sheetName}) · {parsedRows.length} rows
            </p>
          )}
          {aiMappingNotice && (
            <p className="text-[11px] font-semibold text-[#0B3D2E]">{aiMappingNotice}</p>
          )}
        </div>

        {!isEntityAllowed && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            Your role ({user.role}) does not have write permission for {templateSpec.label}.
          </div>
        )}

        {parseError && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="break-words">{parseError}</span>
          </div>
        )}

        {importResult && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[#145A32]/40 bg-[#EAF3ED] p-4 text-xs text-[#0B3D2E]">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-[#145A32]" />
              <span>
                Import completed: <strong>{importResult.imported}</strong> created,{' '}
                <strong>{importResult.updated}</strong> updated,{' '}
                <strong>{importResult.skipped}</strong> skipped.
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-[#145A32] px-3 py-1.5 font-bold text-white"
            >
              Done
            </button>
          </div>
        )}

        {/* Validation Preview */}
        {validatedRows.length > 0 && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-4 font-mono-tabular">
                <span className="font-bold text-[#0B3D2E]">Total: {counts.total}</span>
                <span className="font-bold text-[#145A32]">Valid: {counts.valid}</span>
                <span className="font-bold text-amber-700">Duplicates: {counts.duplicate}</span>
                <span className="font-bold text-red-700">Errors: {counts.error}</span>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                {['students', 'staff', 'branches', 'subjects'].includes(entity) && (
                  <label className="flex cursor-pointer items-center gap-1.5 font-semibold text-[#334E3F]">
                    <input
                      type="checkbox"
                      checked={skipDuplicates}
                      onChange={(e) => setSkipDuplicates(e.target.checked)}
                      className="accent-[#145A32]"
                    />
                    <span>Skip duplicate rows</span>
                  </label>
                )}
                {entity === 'attendance' && (
                  <label className="flex cursor-pointer items-center gap-1.5 font-semibold text-[#334E3F]">
                    <input
                      type="checkbox"
                      checked={overwriteExistingAttendance}
                      onChange={(e) => setOverwriteExistingAttendance(e.target.checked)}
                      className="accent-[#145A32]"
                    />
                    <span>Update existing session attendance</span>
                  </label>
                )}
              </div>
            </div>

            <div className="max-h-72 overflow-y-auto rounded-xl border border-[#D6E3DA]">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 border-b border-[#D6E3DA] bg-[#F3F7F4] text-[#334E3F]">
                  <tr>
                    <th className="px-3 py-2 font-semibold">#</th>
                    <th className="px-3 py-2 font-semibold">Status</th>
                    <th className="px-3 py-2 font-semibold">Record Summary</th>
                    <th className="px-3 py-2 font-semibold">Validation Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAF3ED]">
                  {validatedRows.slice(0, 120).map((r) => (
                    <tr
                      key={r.rowIndex}
                      className={
                        r.status === 'error'
                          ? 'bg-red-50/70'
                          : r.status === 'duplicate'
                            ? 'bg-amber-50/70'
                            : ''
                      }
                    >
                      <td className="px-3 py-2 font-mono-tabular">{r.rowIndex}</td>
                      <td className="px-3 py-2 font-bold uppercase">
                        <span
                          className={
                            r.status === 'valid'
                              ? 'text-[#145A32]'
                              : r.status === 'duplicate'
                                ? 'text-amber-700'
                                : 'text-red-700'
                          }
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="px-3 py-2 font-medium text-[#0E2419]">{r.displayLabel}</td>
                      <td className="px-3 py-2 text-[#4A6355]">
                        {[...r.errors, ...r.warnings].join(' · ') || 'Ready'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[#D6E3DA] px-4 py-2 text-xs font-semibold text-[#4A6355]"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="button"
                disabled={importing || !isEntityAllowed || counts.actionable === 0}
                onClick={() => void handleConfirmImport()}
                className="inline-flex min-h-[38px] items-center gap-2 rounded-lg bg-[#145A32] px-5 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E] disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>
                  {importing
                    ? t(lang, 'loading')
                    : `${t(lang, 'confirmBulkImport')} (${counts.actionable})`}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
