import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, CheckSquare, Download, History, RotateCcw, ShieldAlert, Square, Users } from 'lucide-react';
import {
  exportHalaqahBulkExamReportsPdf,
  exportStudentExamPerformancePdf,
} from '../../lib/pdfReports.ts';
import { computeExamAnalytics } from '../../shared/examAnalytics.ts';
import type {
  ExamAttempt,
  ExamBlueprint,
  ExamRecord,
  Halaqah,
  Student,
  StudentDocument,
} from '../../shared/types.ts';

export interface ExamAnalyticsTabProps {
  examAttempts: ExamAttempt[];
  examBlueprints: ExamBlueprint[];
  exams: ExamRecord[];
  students?: Student[];
  halaqahs?: Halaqah[];
  studentDocuments?: StudentDocument[];
  defaultPassingPct?: number;
  onOpenAuditPlayback: (attempt: ExamAttempt) => void;
}

export const ExamAnalyticsTab: React.FC<ExamAnalyticsTabProps> = ({
  examAttempts,
  examBlueprints,
  exams,
  students = [],
  halaqahs = [],
  studentDocuments = [],
  defaultPassingPct = 50,
  onOpenAuditPlayback,
}) => {
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [windowDays, setWindowDays] = useState<number>(0); // 0 = all time
  const [passMinPct, setPassMinPct] = useState<number>(defaultPassingPct);
  const [selectedPdfStudentId, setSelectedPdfStudentId] = useState<string>('');
  const [selectedHalaqahId, setSelectedHalaqahId] = useState<string>('__all__');
  const [selectedBulkStudentIds, setSelectedBulkStudentIds] = useState<string[]>([]);
  const [pdfBusyKey, setPdfBusyKey] = useState<string | null>(null);
  const [pdfMessage, setPdfMessage] = useState<string | null>(null);

  const reportStudents = useMemo(() => {
    const map = new Map<string, Pick<Student, 'id' | 'code' | 'fullName'> & Partial<Student>>();
    for (const st of students) {
      map.set(st.id, st);
    }
    for (const att of examAttempts) {
      if (att.status === 'in_progress') continue;
      if (!map.has(att.studentId)) {
        map.set(att.studentId, {
          id: att.studentId,
          code: att.studentIdNumber || att.studentCode || att.studentId,
          fullName: att.studentFullName || att.studentName || 'Student',
        });
      }
    }
    for (const rec of exams) {
      if (!map.has(rec.studentId)) {
        map.set(rec.studentId, {
          id: rec.studentId,
          code: rec.studentCode || rec.studentId,
          fullName: rec.studentName || 'Student',
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [students, examAttempts, exams]);

  const effectivePdfStudentId = selectedPdfStudentId || reportStudents[0]?.id || '';

  const selectedHalaqahObj = useMemo(
    () => halaqahs.find((h) => h.id === selectedHalaqahId) || null,
    [halaqahs, selectedHalaqahId]
  );

  const halaqahFilterStudents = useMemo(() => {
    if (selectedHalaqahId === '__all__') return reportStudents;
    return reportStudents.filter(
      (s) =>
        s.halaqahId === selectedHalaqahId ||
        (selectedHalaqahObj && s.halaqahGroup === selectedHalaqahObj.name)
    );
  }, [reportStudents, selectedHalaqahId, selectedHalaqahObj]);

  useEffect(() => {
    setSelectedBulkStudentIds(halaqahFilterStudents.map((s) => s.id));
  }, [halaqahFilterStudents]);

  const handleDownloadStudentPdf = async (
    targetStudent: Pick<Student, 'id' | 'code' | 'fullName'> & Partial<Student>,
    busyKey: string
  ) => {
    setPdfBusyKey(busyKey);
    setPdfMessage(null);
    try {
      const res = await exportStudentExamPerformancePdf({
        student: targetStudent,
        examAttempts,
        examBlueprints,
        exams,
        studentDocuments,
        passingPercentage: passMinPct,
      });
      setPdfMessage(
        `Downloaded ${res.fileName} (${res.report.summary.totalExams} exam(s) · Ref: ${res.verificationCode}).`
      );
    } catch (err) {
      setPdfMessage(
        err instanceof Error ? err.message : 'Unable to generate student PDF report.'
      );
    } finally {
      setPdfBusyKey(null);
    }
  };

  const handleBulkExportHalaqahPdf = async () => {
    const chosenStudents = halaqahFilterStudents.filter((s) =>
      selectedBulkStudentIds.includes(s.id)
    );
    if (chosenStudents.length === 0) {
      setPdfMessage('Select at least one student to export the Halaqah bulk PDF.');
      return;
    }
    setPdfBusyKey('halaqah_bulk');
    setPdfMessage(null);
    try {
      const halaqahName = selectedHalaqahObj?.name || 'All Halaqahs Cohort';
      const res = await exportHalaqahBulkExamReportsPdf({
        halaqahName,
        muallimName: selectedHalaqahObj?.muallimName,
        students: chosenStudents,
        examAttempts,
        examBlueprints,
        exams,
        passingPercentage: passMinPct,
      });
      setPdfMessage(
        `Exported Halaqah bulk PDF (${res.fileName}) covering ${res.studentCount} student(s) · Ref: ${res.verificationCode}.`
      );
    } catch (err) {
      setPdfMessage(
        err instanceof Error ? err.message : 'Unable to generate Halaqah bulk PDF.'
      );
    } finally {
      setPdfBusyKey(null);
    }
  };

  const analytics = useMemo(
    () =>
      computeExamAnalytics({
        examAttempts,
        examBlueprints,
        exams,
        passingPercentage: passMinPct,
        subjectFilter,
        windowDays: windowDays > 0 ? windowDays : null,
      }),
    [examAttempts, examBlueprints, exams, passMinPct, subjectFilter, windowDays]
  );

  const sortedAttempts = useMemo(
    () =>
      examAttempts
        .slice()
        .sort(
          (a, b) =>
            (Date.parse(b.submittedAt || b.updatedAt || b.startedAt) || 0) -
            (Date.parse(a.submittedAt || a.updatedAt || a.startedAt) || 0)
        ),
    [examAttempts]
  );

  const hasFilters = subjectFilter !== 'all' || windowDays !== 0 || passMinPct !== defaultPassingPct;

  return (
    <div className="space-y-6">
      {/* Toolbar & Filters */}
      <div className="rounded-xl border border-[#D6E3DA] bg-white p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-0.5">
          <h3 className="font-display text-base font-bold text-[#0B3D2E]">
            Examination Performance & Integrity Analytics
          </h3>
          <p className="text-xs text-[#4A6355]">
            Student performance trends · Average marks per subject · Pass/fail distribution over time
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <select
            aria-label="Filter analytics by subject"
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            className="min-h-[38px] rounded-lg border border-[#D6E3DA] bg-white px-3 py-1.5 font-medium text-[#0B3D2E] focus:border-[#145A32] focus:outline-none"
          >
            <option value="all">All Subjects ({analytics.availableSubjects.length})</option>
            {analytics.availableSubjects.map((subj) => (
              <option key={subj} value={subj}>
                {subj}
              </option>
            ))}
          </select>

          <div
            role="group"
            aria-label="Analytics time window"
            className="inline-flex items-center rounded-lg border border-[#D6E3DA] bg-[#F3F7F4] p-0.5"
          >
            {[
              { label: 'All Time', days: 0 },
              { label: '90 Days', days: 90 },
              { label: '30 Days', days: 30 },
            ].map((win) => (
              <button
                key={win.days}
                type="button"
                onClick={() => setWindowDays(win.days)}
                className={`px-3 py-1.5 rounded-md font-semibold transition whitespace-nowrap shrink-0 ${
                  windowDays === win.days
                    ? 'bg-white text-[#0B3D2E] shadow-xs'
                    : 'text-[#4A6355] hover:text-[#0B3D2E]'
                }`}
              >
                {win.label}
              </button>
            ))}
          </div>

          <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6E3DA] bg-white px-2.5 py-1.5 font-medium text-[#0B3D2E]">
            <span>Pass ≥</span>
            <input
              type="number"
              min={10}
              max={95}
              value={passMinPct}
              onChange={(e) => setPassMinPct(Math.max(10, Math.min(95, Number(e.target.value) || 50)))}
              className="w-12 text-right font-mono-tabular font-bold focus:outline-none"
            />
            <span>%</span>
          </label>

          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setSubjectFilter('all');
                setWindowDays(0);
                setPassMinPct(defaultPassingPct);
              }}
              className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#D6E3DA] bg-white px-3 py-1.5 font-semibold text-[#4A6355] hover:text-[#0B3D2E]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* 4-Column Tabular KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#D6E3DA] bg-white p-4">
          <p className="text-xs font-medium text-[#4A6355]">Graded Submissions</p>
          <p className="mt-1 font-mono-tabular text-2xl font-bold text-[#0B3D2E]">
            {analytics.summary.totalSubmissions}
          </p>
          <p className="mt-1 text-[11px] text-[#4A6355]">
            {analytics.availableSubjects.length} subject areas tracked
          </p>
        </div>

        <div className="rounded-xl border border-[#D6E3DA] bg-white p-4">
          <p className="text-xs font-medium text-[#4A6355]">Average Score</p>
          <p className="mt-1 font-mono-tabular text-2xl font-bold text-paper-green">
            {analytics.summary.averagePercentage}%
          </p>
          <p className="mt-1 text-[11px] text-[#4A6355]">
            Pass threshold: {passMinPct}%
          </p>
        </div>

        <div className="rounded-xl border border-[#D6E3DA] bg-white p-4">
          <p className="text-xs font-medium text-[#4A6355]">Overall Pass Rate</p>
          <p className="mt-1 font-mono-tabular text-2xl font-bold text-[#0B3D2E]">
            {analytics.summary.passRatePct}%
          </p>
          <p className="mt-1 font-mono-tabular text-[11px] text-[#4A6355]">
            {analytics.summary.passedCount} passed · {analytics.summary.failedCount} below pass mark
          </p>
        </div>

        <div className="rounded-xl border border-[#D6E3DA] bg-white p-4">
          <p className="text-xs font-medium text-[#4A6355]">Anti-Cheating Focus Events</p>
          <p
            className={`mt-1 font-mono-tabular text-2xl font-bold ${
              analytics.summary.flaggedFocusEventsTotal > 0 ? 'text-paper-amber' : 'text-[#0B3D2E]'
            }`}
          >
            {analytics.summary.flaggedFocusEventsTotal}
          </p>
          <p className="mt-1 font-mono-tabular text-[11px] text-[#4A6355]">
            Across {analytics.summary.flaggedAttemptsCount} sitting(s)
          </p>
        </div>
      </div>

      {analytics.summary.totalSubmissions === 0 ? (
        <div className="rounded-xl border border-dashed border-[#D6E3DA] bg-white p-10 text-center space-y-3">
          <BarChart3 className="mx-auto h-8 w-8 text-[#4A6355]" />
          <div className="space-y-1">
            <h4 className="font-display text-sm font-bold text-[#0B3D2E]">
              No Examination Results Match Current Filters
            </h4>
            <p className="text-xs text-[#4A6355] max-w-md mx-auto">
              Once students submit online sittings or term assessments are recorded, performance trends, subject averages, and pass/fail distributions will appear here.
            </p>
          </div>
          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setSubjectFilter('all');
                setWindowDays(0);
                setPassMinPct(defaultPassingPct);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#145A32] px-4 py-2 text-xs font-bold text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Filters</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Chart 1: Student Performance Trends Over Time */}
          <div className="rounded-xl border border-[#D6E3DA] bg-white p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EAF3ED] pb-3">
              <div>
                <h4 className="font-display text-sm font-bold text-[#0B3D2E]">
                  Student Performance Trends Over Time
                </h4>
                <p className="text-xs text-[#4A6355]">
                  Chronological average percentage vs. highest cohort score per sitting date
                </p>
              </div>
              <span className="font-mono-tabular text-xs text-[#4A6355]">
                {analytics.performanceTrendSeries.length} assessment date(s)
              </span>
            </div>
            <div className="h-[280px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={analytics.performanceTrendSeries}
                  margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="afqAvgTrendGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#15803D" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#15803D" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E7E2D8" />
                  <XAxis
                    dataKey="dateLabel"
                    tick={{ fontSize: 11, fill: '#4A6355' }}
                    stroke="#D6E3DA"
                  />
                  <YAxis
                    domain={[0, 100]}
                    unit="%"
                    tick={{ fontSize: 11, fill: '#4A6355' }}
                    stroke="#D6E3DA"
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFDF9',
                      borderColor: '#E7E2D8',
                      borderRadius: '10px',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <ReferenceLine
                    y={passMinPct}
                    stroke="#D97706"
                    strokeDasharray="4 4"
                    label={{
                      value: `Pass (${passMinPct}%)`,
                      position: 'insideTopRight',
                      fill: '#92400E',
                      fontSize: 11,
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="avgPercentage"
                    name="Average Score %"
                    stroke="#15803D"
                    strokeWidth={2.5}
                    fill="url(#afqAvgTrendGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="topPercentage"
                    name="Top Score %"
                    stroke="#C49A45"
                    strokeWidth={2}
                    fillOpacity={0}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Charts 2 & 3: Average Marks per Subject + Pass/Fail Distribution Over Time */}
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Average Marks per Subject */}
            <div className="rounded-xl border border-[#D6E3DA] bg-white p-5 space-y-3">
              <div className="border-b border-[#EAF3ED] pb-3">
                <h4 className="font-display text-sm font-bold text-[#0B3D2E]">
                  Average Marks & Percentage per Subject
                </h4>
                <p className="text-xs text-[#4A6355]">
                  Subject-by-subject mean score across graded student assessments
                </p>
              </div>
              <div className="h-[270px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={analytics.subjectAverageSeries}
                    margin={{ top: 10, right: 16, left: 0, bottom: 10 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E7E2D8" />
                    <XAxis
                      dataKey="subject"
                      tick={{ fontSize: 11, fill: '#4A6355' }}
                      stroke="#D6E3DA"
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fontSize: 11, fill: '#4A6355' }}
                      stroke="#D6E3DA"
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#FFFDF9',
                        borderColor: '#E7E2D8',
                        borderRadius: '10px',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar
                      dataKey="avgPercentage"
                      name="Avg Score (%)"
                      fill="#15803D"
                      radius={[6, 6, 0, 0]}
                    />
                    <Bar
                      dataKey="avgMarks"
                      name="Avg Raw Marks"
                      fill="#D97706"
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Pass / Fail Distribution Over Time */}
            <div className="rounded-xl border border-[#D6E3DA] bg-white p-5 space-y-3">
              <div className="border-b border-[#EAF3ED] pb-3">
                <h4 className="font-display text-sm font-bold text-[#0B3D2E]">
                  Pass / Fail Distribution Over Time
                </h4>
                <p className="text-xs text-[#4A6355]">
                  Stacked counts of passing vs. failing submissions per date (Pass ≥ {passMinPct}%)
                </p>
              </div>
              <div className="h-[270px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={analytics.passFailOverTimeSeries}
                    margin={{ top: 10, right: 16, left: 0, bottom: 10 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E7E2D8" />
                    <XAxis
                      dataKey="dateLabel"
                      tick={{ fontSize: 11, fill: '#4A6355' }}
                      stroke="#D6E3DA"
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: '#4A6355' }}
                      stroke="#D6E3DA"
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#FFFDF9',
                        borderColor: '#E7E2D8',
                        borderRadius: '10px',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar
                      dataKey="passed"
                      stackId="passfail"
                      name="Passed"
                      fill="#15803D"
                      radius={[0, 0, 0, 0]}
                    />
                    <Bar
                      dataKey="failed"
                      stackId="passfail"
                      name="Failed"
                      fill="#DC2626"
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Halaqah Cohort Bulk Multi-Student PDF Export */}
      <div className="rounded-xl border border-[#E7E2D8] bg-[#FFFDF9] p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E7E2D8] pb-3.5">
          <div className="flex items-start gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#EAF3ED] text-[#145A32]">
              <Users className="h-4 w-4" />
            </div>
            <div>
              <h4 className="font-display text-sm font-bold text-[#0B3D2E]">
                Halaqah Cohort Bulk PDF Export (With Crest Watermark)
              </h4>
              <p className="text-xs text-[#57534E]">
                Select a Halaqah and check multiple students to export a combined cohort ranking and individual analytics dossier.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              aria-label="Select Halaqah for bulk PDF export"
              value={selectedHalaqahId}
              onChange={(e) => setSelectedHalaqahId(e.target.value)}
              className="min-h-[38px] rounded-lg border border-[#E7E2D8] bg-white px-3 py-1.5 font-semibold text-[#0B3D2E] focus:border-[#145A32] focus:outline-none"
            >
              <option value="__all__">All Halaqahs ({reportStudents.length} Students)</option>
              {halaqahs.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name} {h.muallimName ? `· ${h.muallimName}` : ''}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={pdfBusyKey !== null || selectedBulkStudentIds.length === 0}
              onClick={() => void handleBulkExportHalaqahPdf()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0B3D2E] px-4 py-1.5 font-bold text-white hover:bg-[#145A32] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              <span>
                {pdfBusyKey === 'halaqah_bulk'
                  ? 'Exporting Bulk PDF...'
                  : `Export Halaqah Bulk PDF (${selectedBulkStudentIds.length})`}
              </span>
            </button>
          </div>
        </div>

        {halaqahFilterStudents.length === 0 ? (
          <p className="text-xs text-[#57534E]">
            No students currently assigned to this Halaqah filter.
          </p>
        ) : (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#0B3D2E]">
                Selected {selectedBulkStudentIds.length} of {halaqahFilterStudents.length} student(s)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedBulkStudentIds(halaqahFilterStudents.map((s) => s.id))}
                  className="inline-flex items-center gap-1 rounded-md border border-[#E7E2D8] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#145A32] hover:bg-[#EAF3ED]"
                >
                  <CheckSquare className="h-3 w-3" />
                  Select All
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedBulkStudentIds([])}
                  className="inline-flex items-center gap-1 rounded-md border border-[#E7E2D8] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#57534E] hover:bg-[#FAF8F5]"
                >
                  <Square className="h-3 w-3" />
                  Clear All
                </button>
              </div>
            </div>

            <div className="grid max-h-44 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
              {halaqahFilterStudents.map((st) => {
                const checked = selectedBulkStudentIds.includes(st.id);
                return (
                  <label
                    key={st.id}
                    className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs transition ${
                      checked
                        ? 'border-[#15803D] bg-[#EDF5F0] text-[#0B3D2E]'
                        : 'border-[#E7E2D8] bg-white text-[#57534E] hover:border-[#145A32]/40'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedBulkStudentIds((prev) =>
                            prev.includes(st.id) ? prev : [...prev, st.id]
                          );
                        } else {
                          setSelectedBulkStudentIds((prev) => prev.filter((id) => id !== st.id));
                        }
                      }}
                      className="h-3.5 w-3.5 accent-[#15803D]"
                    />
                    <span className="truncate font-semibold">{st.fullName}</span>
                    <span className="ml-auto shrink-0 font-mono-tabular text-[11px] text-[#57534E]">
                      {st.code}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Session Audit Playback & Student PDF Directory Table */}
      <div className="overflow-hidden rounded-xl border border-[#E7E2D8] bg-[#FFFDF9] shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E7E2D8] px-5 py-3.5">
          <div>
            <h4 className="font-display text-sm font-bold text-[#0B3D2E]">
              Student Exam Sitting Timeline, PDF Reports & Audit Playback ({sortedAttempts.length})
            </h4>
            <p className="text-xs text-[#57534E]">
              Download an individual student&apos;s exam performance &amp; analytics PDF or inspect session audit playback
            </p>
          </div>
          {reportStudents.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                aria-label="Select student for PDF report"
                value={effectivePdfStudentId}
                onChange={(e) => setSelectedPdfStudentId(e.target.value)}
                className="min-h-[38px] max-w-[230px] rounded-lg border border-[#E7E2D8] bg-white px-3 py-1.5 font-medium text-[#0B3D2E] focus:border-[#145A32] focus:outline-none"
              >
                {reportStudents.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.code} · {st.fullName}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={pdfBusyKey !== null}
                onClick={() => {
                  const chosen = reportStudents.find((s) => s.id === effectivePdfStudentId);
                  if (chosen) void handleDownloadStudentPdf(chosen, 'header_pdf');
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#145A32] px-3.5 py-1.5 font-bold text-white hover:bg-[#0B3D2E] disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                <span>
                  {pdfBusyKey === 'header_pdf' ? 'Generating PDF...' : 'Download Student PDF'}
                </span>
              </button>
            </div>
          )}
        </div>

        {pdfMessage && (
          <div className="border-b border-[#E7E2D8] bg-[#EDF5F0] px-5 py-2 text-xs font-medium text-[#0B3D2E]">
            {pdfMessage}
          </div>
        )}

        {sortedAttempts.length === 0 ? (
          <p className="p-5 text-xs text-[#4A6355]">
            No online or offline exam attempts recorded yet for session playback.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#D6E3DA] bg-[#F3F7F4] text-[#0B3D2E]">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Student</th>
                  <th className="px-4 py-2.5 font-semibold">Exam</th>
                  <th className="px-4 py-2.5 font-semibold">Started</th>
                  <th className="px-4 py-2.5 font-semibold">Finished</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Score</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Anti-Cheat Alerts</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAF3ED]">
                {sortedAttempts.map((att) => {
                  const alerts = Math.max(
                    Number(att.focusEventsCount) || 0,
                    att.focusViolationLogs?.length || 0
                  );
                  const studentMatch = students.find((s) => s.id === att.studentId) || {
                    id: att.studentId,
                    code: att.studentIdNumber || att.studentCode || att.studentId,
                    fullName: att.studentFullName || att.studentName,
                  };
                  return (
                    <tr key={att.id} className="hover:bg-[#F9FBF9]">
                      <td className="px-4 py-2.5 font-semibold text-[#0B3D2E]">
                        {att.studentFullName || att.studentName}
                        <span className="ml-1.5 font-mono-tabular text-[11px] font-normal text-[#4A6355]">
                          {att.studentIdNumber || att.studentCode}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-[#334E3F]">{att.examTitle}</td>
                      <td className="px-4 py-2.5 font-mono-tabular text-[#4A6355]">
                        {att.startedAt ? new Date(att.startedAt).toLocaleString() : '—'}
                      </td>
                      <td className="px-4 py-2.5 font-mono-tabular text-[#4A6355]">
                        {att.submittedAt ? new Date(att.submittedAt).toLocaleString() : att.status}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono-tabular font-bold text-[#145A32]">
                        {att.totalMarks}/{att.maximumMarks} ({att.percentage}%)
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono-tabular">
                        {alerts > 0 ? (
                          <span className="inline-flex items-center gap-1 font-bold text-paper-amber-ink">
                            <ShieldAlert className="h-3.5 w-3.5 text-paper-amber" />
                            <span>{alerts}</span>
                          </span>
                        ) : (
                          <span className="text-[#4A6355]">0</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={pdfBusyKey !== null}
                            onClick={() => void handleDownloadStudentPdf(studentMatch, att.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#D6E3DA] bg-white px-2.5 py-1.5 text-[11px] font-bold text-[#0B3D2E] hover:border-[#145A32] hover:bg-[#F3F7F4] disabled:opacity-60 whitespace-nowrap shrink-0"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>{pdfBusyKey === att.id ? 'PDF...' : 'PDF Report'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenAuditPlayback(att)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#145A32]/40 bg-[#EAF3ED] px-3 py-1.5 text-[11px] font-bold text-[#145A32] hover:bg-[#DCECE1] whitespace-nowrap shrink-0"
                          >
                            <History className="h-3.5 w-3.5" />
                            <span>Audit Playback</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
