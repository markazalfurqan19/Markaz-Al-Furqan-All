import React, { useMemo, useState } from 'react';
import { addDoc, collection, doc, updateDoc } from 'firebase/firestore';
import {
  CalendarCheck,
  Clock,
  Download,
  LogIn,
  LogOut,
  Search,
  UserCheck,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import { logAuditEvent } from '../lib/markazDb.ts';
import { exportStaffPerformanceAttendancePdf } from '../lib/pdfReports.ts';
import { t } from '../shared/i18n.ts';
import {
  computeStaffAttendanceAndPerformanceTrends,
  filterStaffDirectory,
  todayISOEthiopia,
} from '../shared/quranData.ts';
import type {
  AttendanceRecord,
  AttendanceStatus,
  MarkazLanguage,
  StaffMember,
  TeacherEvaluation,
  UserProfile,
} from '../shared/types.ts';

function currentTimeHHMM(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export const StaffAttendanceModule: React.FC<{
  lang: MarkazLanguage;
  user: UserProfile;
  staff: StaffMember[];
  attendance: AttendanceRecord[];
  teacherEvaluations: TeacherEvaluation[];
}> = ({ lang, user, staff, attendance, teacherEvaluations }) => {
  const [selectedDate, setSelectedDate] = useState(todayISOEthiopia());
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [draftSignIn, setDraftSignIn] = useState<Record<string, string>>({});
  const [draftSignOut, setDraftSignOut] = useState<Record<string, string>>({});
  const [draftStatus, setDraftStatus] = useState<Record<string, AttendanceStatus>>({});
  const [draftReason, setDraftReason] = useState<Record<string, string>>({});

  const canManage = ['super_admin', 'director', 'registrar'].includes(user.role);

  const roleOptions = useMemo(() => {
    const set = new Set<string>();
    staff.forEach((s) => {
      if (s.role) set.add(s.role);
    });
    return Array.from(set).sort();
  }, [staff]);

  const filteredStaff = useMemo(
    () => filterStaffDirectory(staff, searchQuery, roleFilter),
    [staff, searchQuery, roleFilter]
  );

  const dailyRecordsByStaffId = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    for (const rec of attendance) {
      if (rec.recordType !== 'staff' || rec.date !== selectedDate) continue;
      const existing = map.get(rec.targetId);
      if (!existing || (rec.createdAt || '') > (existing.createdAt || '')) {
        map.set(rec.targetId, rec);
      }
    }
    return map;
  }, [attendance, selectedDate]);

  const analytics = useMemo(
    () =>
      computeStaffAttendanceAndPerformanceTrends({
        staff,
        attendance,
        teacherEvaluations,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
      }),
    [staff, attendance, teacherEvaluations, dateFrom, dateTo]
  );

  const todaySummary = useMemo(() => {
    let present = 0;
    let late = 0;
    let absent = 0;
    let excused = 0;
    let signedOut = 0;
    for (const rec of dailyRecordsByStaffId.values()) {
      if (rec.status === 'Present') present += 1;
      else if (rec.status === 'Late') late += 1;
      else if (rec.status === 'Absent') absent += 1;
      else if (rec.status === 'Excused') excused += 1;
      if (rec.signOutTime) signedOut += 1;
    }
    return {
      logged: dailyRecordsByStaffId.size,
      present,
      late,
      absent,
      excused,
      signedOut,
    };
  }, [dailyRecordsByStaffId]);

  const saveStaffAttendanceEntry = async (
    member: StaffMember,
    override: {
      signInTime?: string;
      signOutTime?: string;
      status?: AttendanceStatus;
      reason?: string;
      modeLabel: string;
    }
  ) => {
    if (!canManage) return;
    setSavingId(member.id);
    setFeedbackMsg(null);
    const existing = dailyRecordsByStaffId.get(member.id);
    const resolvedSignIn =
      override.signInTime !== undefined
        ? override.signInTime
        : draftSignIn[member.id] ?? existing?.signInTime ?? '';
    const resolvedSignOut =
      override.signOutTime !== undefined
        ? override.signOutTime
        : draftSignOut[member.id] ?? existing?.signOutTime ?? '';
    const resolvedStatus: AttendanceStatus =
      override.status ?? draftStatus[member.id] ?? existing?.status ?? 'Present';
    const resolvedReason =
      override.reason !== undefined
        ? override.reason
        : draftReason[member.id] ?? existing?.reason ?? '';

    const safeTargetName = member.fullName.trim().slice(0, 120) || 'Staff Member';
    const safeTargetCode = (member.staffCode || '').trim().slice(0, 40);
    const safeHalaqahId = (member.assignedHalaqahIds?.[0] || 'staff_all').slice(0, 80);
    const safeSignIn = resolvedSignIn.trim().slice(0, 20);
    const safeSignOut = resolvedSignOut.trim().slice(0, 20);
    const safeReason = resolvedReason.trim().slice(0, 300);
    const safeRole = (member.role || 'muallim').slice(0, 40);
    const safeBranch = (member.branchCode || '').slice(0, 40);

    try {
      if (existing) {
        await updateDoc(doc(db, 'attendance', existing.id), {
          status: resolvedStatus,
          signInTime: safeSignIn,
          signOutTime: safeSignOut,
          reason: safeReason,
          staffRole: safeRole,
          branchCode: safeBranch,
          recordedBy: user.uid,
        });
        await logAuditEvent({
          actorRole: user.role,
          action: 'UPDATE_STAFF_ATTENDANCE',
          entity: 'attendance',
          entityId: existing.id,
          summary: `${override.modeLabel}: ${safeTargetName} (${safeTargetCode}) on ${selectedDate} [${resolvedStatus}, In: ${safeSignIn || '-'}, Out: ${safeSignOut || '-'}]`,
        });
      } else {
        const ref = await addDoc(collection(db, 'attendance'), {
          recordType: 'staff',
          targetId: member.id,
          targetName: safeTargetName,
          targetCode: safeTargetCode,
          halaqahId: safeHalaqahId,
          date: selectedDate,
          session: 'full_day',
          status: resolvedStatus,
          signInTime: safeSignIn,
          signOutTime: safeSignOut,
          reason: safeReason,
          staffRole: safeRole,
          branchCode: safeBranch,
          recordedBy: user.uid,
          createdAt: new Date().toISOString(),
        });
        await logAuditEvent({
          actorRole: user.role,
          action: 'CREATE_STAFF_ATTENDANCE',
          entity: 'attendance',
          entityId: ref.id,
          summary: `${override.modeLabel}: ${safeTargetName} (${safeTargetCode}) on ${selectedDate} [${resolvedStatus}, In: ${safeSignIn || '-'}, Out: ${safeSignOut || '-'}]`,
        });
      }
      setFeedbackMsg(
        `Saved ${member.fullName}: ${resolvedStatus}${safeSignIn ? ` · In ${safeSignIn}` : ''}${safeSignOut ? ` · Out ${safeSignOut}` : ''}`
      );
    } catch (err) {
      handleFirestoreError(
        err,
        existing ? OperationType.UPDATE : OperationType.CREATE,
        existing ? `attendance/${existing.id}` : 'attendance'
      );
    } finally {
      setSavingId(null);
    }
  };

  const handleExportPdf = async () => {
    setExportingPdf(true);
    setFeedbackMsg(null);
    try {
      const result = await exportStaffPerformanceAttendancePdf({
        staff,
        attendance,
        teacherEvaluations,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        generatedByName: user.displayName,
      });
      await logAuditEvent({
        actorRole: user.role,
        action: 'EXPORT_STAFF_ATTENDANCE_PERFORMANCE_PDF',
        entity: 'staff',
        entityId: 'staff_attendance_pdf',
        summary: `Exported Staff Performance & Attendance PDF (${result.fileName}, Ref: ${result.verificationCode})`,
      });
      setFeedbackMsg(`Downloaded ${result.fileName} (Ref: ${result.verificationCode})`);
    } catch (err) {
      setFeedbackMsg(err instanceof Error ? err.message : 'Unable to generate PDF.');
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Actions */}
      <section className="rounded-xl border border-[#E7E2D8] bg-[#FFFDF9] p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E7E2D8] pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EAF3ED] text-[#145A32]">
              <CalendarCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-[#0B3D2E]">
                Staff Attendance — Daily Sign-In & Sign-Out
              </h2>
              <p className="text-xs text-[#57534E]">
                Log daily sign-in/sign-out times for teachers and staff, monitor punctuality, and export performance & attendance trends.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={exportingPdf}
            onClick={() => void handleExportPdf()}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#145A32] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#0B3D2E] disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <Download className="h-4 w-4" />
            <span>
              {exportingPdf ? t(lang, 'loading') : 'Staff Performance & Attendance PDF'}
            </span>
          </button>
        </div>

        {/* Single-Elevation KPI Strip */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-lg border border-[#E7E2D8] bg-white p-3.5">
            <p className="text-[11px] font-semibold text-[#57534E]">Logged on {selectedDate}</p>
            <p className="font-mono-tabular mt-1 text-xl font-bold text-[#0B3D2E]">
              {todaySummary.logged} / {staff.length}
            </p>
          </div>
          <div className="rounded-lg border border-[#E7E2D8] bg-white p-3.5">
            <p className="text-[11px] font-semibold text-[#57534E]">Present / Late</p>
            <p className="font-mono-tabular mt-1 text-xl font-bold text-[#145A32]">
              {todaySummary.present} <span className="text-xs font-semibold text-[#B45309]">· {todaySummary.late} Late</span>
            </p>
          </div>
          <div className="rounded-lg border border-[#E7E2D8] bg-white p-3.5">
            <p className="text-[11px] font-semibold text-[#57534E]">Signed Out / Absent</p>
            <p className="font-mono-tabular mt-1 text-xl font-bold text-[#0B3D2E]">
              {todaySummary.signedOut} <span className="text-xs font-semibold text-red-700">· {todaySummary.absent} Abs</span>
            </p>
          </div>
          <div className="rounded-lg border border-[#E7E2D8] bg-white p-3.5">
            <p className="text-[11px] font-semibold text-[#57534E]">Overall Staff Attendance</p>
            <p className="font-mono-tabular mt-1 text-xl font-bold text-[#145A32]">
              {analytics.summary.overallAttendanceRate}%
            </p>
          </div>
          <div className="rounded-lg border border-[#E7E2D8] bg-white p-3.5">
            <p className="text-[11px] font-semibold text-[#57534E]">Avg Evaluation Score</p>
            <p className="font-mono-tabular mt-1 text-xl font-bold text-[#0B3D2E]">
              {analytics.summary.averageEvaluationScore}
              <span className="text-xs font-normal text-[#57534E]">/100 ({analytics.summary.totalEvaluations})</span>
            </p>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-wrap items-end gap-3 pt-1">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-[#4A6355]">
              Attendance Date
            </label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="min-h-[38px] rounded-lg border border-[#E7E2D8] bg-white px-3 py-1.5 font-mono-tabular text-xs text-[#0B3D2E] outline-none focus:border-[#145A32]"
            />
          </div>

          <div className="min-w-[220px] flex-1">
            <label className="mb-1 block text-[11px] font-semibold text-[#4A6355]">
              Search Staff
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#57534E]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Name, code, subject..."
                className="min-h-[38px] w-full rounded-lg border border-[#E7E2D8] bg-white py-1.5 pr-3 pl-8 text-xs text-[#0B3D2E] outline-none focus:border-[#145A32]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-[#4A6355]">
              Role
            </label>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="min-h-[38px] rounded-lg border border-[#E7E2D8] bg-white px-3 py-1.5 text-xs font-semibold text-[#0B3D2E] outline-none focus:border-[#145A32]"
            >
              <option value="all">{t(lang, 'filterAll')} ({staff.length})</option>
              {roleOptions.map((r) => (
                <option key={r} value={r}>
                  {t(lang, `role_${r}`)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-[#4A6355]">
              Report From
            </label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="min-h-[38px] rounded-lg border border-[#E7E2D8] bg-white px-3 py-1.5 font-mono-tabular text-xs text-[#0B3D2E] outline-none focus:border-[#145A32]"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-[#4A6355]">
              Report To
            </label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="min-h-[38px] rounded-lg border border-[#E7E2D8] bg-white px-3 py-1.5 font-mono-tabular text-xs text-[#0B3D2E] outline-none focus:border-[#145A32]"
            />
          </div>
        </div>

        {feedbackMsg && (
          <div className="rounded-lg border border-[#145A32]/30 bg-[#EAF3ED] px-3.5 py-2 text-xs font-semibold text-[#0B3D2E]">
            {feedbackMsg}
          </div>
        )}
      </section>

      {/* Daily Sign-In & Sign-Out Register */}
      <section className="overflow-hidden rounded-xl border border-[#E7E2D8] bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E7E2D8] bg-[#FFFDF9] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-[#145A32]" />
            <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
              Daily Sign-In / Sign-Out Log ({filteredStaff.length})
            </h3>
          </div>
          {!canManage && (
            <span className="text-xs font-semibold text-[#57534E]">
              Read-only view · Director or Registrar required to modify logs
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E7E2D8] bg-[#FAF8F5] text-[#4A6355]">
              <tr>
                <th className="px-4 py-3 font-semibold">Staff Member</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Sign-In Time</th>
                <th className="px-4 py-3 font-semibold">Sign-Out Time</th>
                <th className="px-4 py-3 font-semibold">Notes</th>
                {canManage && <th className="px-4 py-3 text-right font-semibold">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAF3ED]">
              {filteredStaff.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 6 : 5} className="px-4 py-8 text-center text-[#57534E]">
                    {t(lang, 'noRecords')}
                  </td>
                </tr>
              ) : (
                filteredStaff.map((member) => {
                  const rec = dailyRecordsByStaffId.get(member.id);
                  const signInVal = draftSignIn[member.id] ?? rec?.signInTime ?? '';
                  const signOutVal = draftSignOut[member.id] ?? rec?.signOutTime ?? '';
                  const statusVal = draftStatus[member.id] ?? rec?.status ?? 'Present';
                  const reasonVal = draftReason[member.id] ?? rec?.reason ?? '';
                  const isSaving = savingId === member.id;

                  return (
                    <tr key={member.id} className="hover:bg-[#FAF8F5]/70">
                      <td className="px-4 py-3">
                        <p className="font-bold text-[#0B3D2E]">{member.fullName}</p>
                        <p className="font-mono-tabular text-[11px] text-[#57534E]">
                          {member.staffCode} · {t(lang, `role_${member.role}`)}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        {canManage ? (
                          <select
                            aria-label={`Status for ${member.fullName}`}
                            value={statusVal}
                            onChange={(e) =>
                              setDraftStatus((prev) => ({
                                ...prev,
                                [member.id]: e.target.value as AttendanceStatus,
                              }))
                            }
                            className="min-h-[34px] rounded-lg border border-[#D6E3DA] bg-white px-2.5 py-1 text-xs font-semibold text-[#0B3D2E]"
                          >
                            <option value="Present">Present</option>
                            <option value="Late">Late</option>
                            <option value="Left Early">Left Early</option>
                            <option value="Excused">Excused</option>
                            <option value="Absent">Absent</option>
                          </select>
                        ) : (
                          <span className="font-semibold text-[#0B3D2E]">
                            {rec?.status || 'Not Logged'}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {canManage ? (
                          <input
                            type="time"
                            aria-label={`Sign-in time for ${member.fullName}`}
                            value={signInVal}
                            onChange={(e) =>
                              setDraftSignIn((prev) => ({ ...prev, [member.id]: e.target.value }))
                            }
                            className="min-h-[34px] rounded-lg border border-[#D6E3DA] bg-white px-2 py-1 font-mono-tabular text-xs text-[#0B3D2E]"
                          />
                        ) : (
                          <span className="font-mono-tabular text-[#0B3D2E]">
                            {rec?.signInTime || '-'}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {canManage ? (
                          <input
                            type="time"
                            aria-label={`Sign-out time for ${member.fullName}`}
                            value={signOutVal}
                            onChange={(e) =>
                              setDraftSignOut((prev) => ({ ...prev, [member.id]: e.target.value }))
                            }
                            className="min-h-[34px] rounded-lg border border-[#D6E3DA] bg-white px-2 py-1 font-mono-tabular text-xs text-[#0B3D2E]"
                          />
                        ) : (
                          <span className="font-mono-tabular text-[#0B3D2E]">
                            {rec?.signOutTime || '-'}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {canManage ? (
                          <input
                            type="text"
                            value={reasonVal}
                            onChange={(e) =>
                              setDraftReason((prev) => ({ ...prev, [member.id]: e.target.value }))
                            }
                            placeholder="Optional note / reason"
                            className="min-h-[34px] w-40 rounded-lg border border-[#D6E3DA] bg-white px-2.5 py-1 text-xs text-[#0B3D2E]"
                          />
                        ) : (
                          <span className="text-[#57534E]">{rec?.reason || '-'}</span>
                        )}
                      </td>
                      {canManage && (
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() => {
                                const nowTime = signInVal || currentTimeHHMM();
                                const nextStatus =
                                  draftStatus[member.id] ||
                                  (nowTime > '08:15' ? 'Late' : 'Present');
                                setDraftSignIn((prev) => ({ ...prev, [member.id]: nowTime }));
                                setDraftStatus((prev) => ({ ...prev, [member.id]: nextStatus }));
                                void saveStaffAttendanceEntry(member, {
                                  signInTime: nowTime,
                                  status: nextStatus,
                                  modeLabel: 'Staff Sign-In',
                                });
                              }}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#145A32] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#0B3D2E] disabled:opacity-50 whitespace-nowrap"
                            >
                              <LogIn className="h-3.5 w-3.5" />
                              <span>Sign In</span>
                            </button>
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() => {
                                const nowOut = signOutVal || currentTimeHHMM();
                                setDraftSignOut((prev) => ({ ...prev, [member.id]: nowOut }));
                                void saveStaffAttendanceEntry(member, {
                                  signOutTime: nowOut,
                                  modeLabel: 'Staff Sign-Out',
                                });
                              }}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#C49A45] bg-[#FAF6EB] px-2.5 py-1 text-[11px] font-bold text-[#7A5915] hover:bg-[#F5ECCF] disabled:opacity-50 whitespace-nowrap"
                            >
                              <LogOut className="h-3.5 w-3.5" />
                              <span>Sign Out</span>
                            </button>
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() =>
                                void saveStaffAttendanceEntry(member, {
                                  modeLabel: 'Save Staff Attendance',
                                })
                              }
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#D6E3DA] bg-white px-2.5 py-1 text-[11px] font-bold text-[#0B3D2E] hover:border-[#145A32] disabled:opacity-50 whitespace-nowrap"
                            >
                              <UserCheck className="h-3.5 w-3.5" />
                              <span>{t(lang, 'save')}</span>
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Staff Attendance & Performance Trends Summary */}
      <section className="overflow-hidden rounded-xl border border-[#E7E2D8] bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E7E2D8] bg-[#FFFDF9] px-5 py-3.5">
          <div>
            <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
              Staff Performance & Attendance Trends Summary
            </h3>
            <p className="text-[11px] text-[#57534E]">
              Combined attendance rates, latest sign-in/sign-out times, and evaluation averages per staff member.
            </p>
          </div>
          <span className="font-mono-tabular text-xs font-semibold text-[#145A32]">
            {analytics.dailyTrends.length} Active Dates · {analytics.summary.totalEvaluations} Evaluations
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E7E2D8] bg-[#FAF8F5] text-[#4A6355]">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Staff Member</th>
                <th className="px-4 py-2.5 text-right font-semibold">Attendance %</th>
                <th className="px-4 py-2.5 text-right font-semibold">P / L / A</th>
                <th className="px-4 py-2.5 font-semibold">Latest Sign-In / Out</th>
                <th className="px-4 py-2.5 text-right font-semibold">Evaluations</th>
                <th className="px-4 py-2.5 text-right font-semibold">Avg Eval Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAF3ED]">
              {analytics.staffRows.map((row) => (
                <tr key={row.staffId}>
                  <td className="px-4 py-2.5">
                    <span className="font-semibold text-[#0B3D2E]">{row.fullName}</span>{' '}
                    <span className="font-mono-tabular text-[11px] text-[#57534E]">
                      ({row.staffCode})
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono-tabular font-bold text-[#145A32]">
                    {row.totalLogs > 0 ? `${row.attendanceRate}%` : '-'}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono-tabular text-[#4A6355]">
                    {row.presentCount} / {row.lateCount} / {row.absentCount}
                  </td>
                  <td className="px-4 py-2.5 font-mono-tabular text-[#4A6355]">
                    {row.latestDate !== '-'
                      ? `${row.latestDate} · ${row.latestSignInTime}–${row.latestSignOutTime}`
                      : '-'}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono-tabular">
                    {row.evaluationCount}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono-tabular font-bold text-[#0B3D2E]">
                    {row.evaluationCount > 0 ? `${row.avgTotalScore}/100` : '-'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
