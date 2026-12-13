import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import express from 'express';
import * as XLSX from 'xlsx';
import { createApiRouter } from '../server/routes.ts';
import { detectAvailableSqlSocketPort } from '../src/db/index.ts';
import { computeBackoffDelayMs, SqlSyncQueueManager } from '../src/lib/sqlSync.ts';
import {
  BULK_TEMPLATES,
  parseCsvText,
  parseSpreadsheetBuffer,
  validateAndMapBulkRows,
} from '../src/shared/bulkImport.ts';
import {
  aggregateDonationDistribution,
  buildAcademicPeriodAttendanceTrends,
  buildStudentHifzMilestones,
  buildStudentTranscriptSummary,
  buildWeeklyTrends,
  computeDailyHifzGoalProgress,
  computeDashboardSummaryCards,
  computeExamGrade,
  computeStudentAbsenceSummary,
  detectDuplicateStudent,
  detectTimetableConflict,
  filterAttendanceByMonth,
  filterStaffDirectory,
  formatETB,
  formatSequentialCode,
  hasDuplicateInvoice,
  QURAN_SURAHS,
  recalculateInvoiceTotals,
  resolveStudentVisualAssets,
  roundETB,
  summarizeAssetInventory,
} from '../src/shared/quranData.ts';
import { isProctorNavigationLocked } from '../src/shared/examPlayerUtils.ts';
import { detectThreeDayConsecutiveAbsences } from '../src/lib/attendanceMonitorService.ts';
import { t } from '../src/shared/i18n.ts';
import {
  AssetItem,
  AttendanceRecord,
  BranchDepartment,
  Campaign,
  Donation,
  ExamRecord,
  Halaqah,
  HifzLog,
  Payment,
  Pledge,
  ROLE_NAV_ACCESS,
  Sponsor,
  StaffMember,
  Student,
  StudentDocument,
  SubjectCourse,
  UserProfile,
} from '../src/shared/types.ts';

describe('Al-Furqaan Markaz Domain & Security Verification', () => {
  it('provides all 114 Quran Surahs and trilingual dictionary completeness', () => {
    expect(QURAN_SURAHS).toHaveLength(114);
    expect(QURAN_SURAHS[0].latin).toBe('Al-Fatihah');
    expect(QURAN_SURAHS[113].latin).toBe('An-Nas');
    expect(t('om', 'brandMain')).toContain('AL-FURQAAN');
    expect(t('ar', 'brandMain')).toContain('الْفُرْقَانِ');
    expect(t('en', 'brandMain')).toContain('AL-FURQAAN');
  });

  it('formats sequential AFQ codes and ETB currency properly', () => {
    expect(formatSequentialCode('AFQ', 7, '2026')).toBe('AFQ-2026-000007');
    expect(formatSequentialCode('AFQ-RCP', 42, '2026')).toBe('AFQ-RCP-2026-000042');
    expect(formatSequentialCode('AFQ-CERT', 1, 'BATCH1447')).toBe('AFQ-CERT-BATCH1447-000001');
    expect(formatETB(1500, 'en')).toBe('1,500 ETB');
  });

  it('detects duplicate student registrations by name+phone or name+DOB', () => {
    const existing = [
      {
        id: 'stu1',
        code: 'AFQ-2026-000001',
        fullName: 'Abdurrahman Ahmad',
        guardianPhone: '+251911223344',
        dob: '2014-05-10',
      },
    ];
    const match = detectDuplicateStudent(
      { fullName: 'abdurrahman   ahmad', guardianPhone: '0911223344', dob: '' },
      existing
    );
    expect(match?.code).toBe('AFQ-2026-000001');
    expect(
      detectDuplicateStudent(
        { fullName: 'Yusuf Ibrahim', guardianPhone: '0911223344', dob: '' },
        existing
      )
    ).toBeNull();
  });

  it('computes exam grades and restricts Guardian role navigation scope', () => {
    expect(computeExamGrade(95)).toBe('Mumtaz');
    expect(computeExamGrade(82)).toBe('Jayyid Jiddan');
    expect(computeExamGrade(50)).toBe('Needs Revision');
    expect(ROLE_NAV_ACCESS.guardian).toEqual(['guardian_portal', 'management_hub', 'examinations']);
    expect(ROLE_NAV_ACCESS.student).toEqual(['examinations', 'management_hub']);
    expect(ROLE_NAV_ACCESS.muallim).not.toContain('finance_care');
    expect(Object.values(ROLE_NAV_ACCESS).every((navs) => navs.length < 7)).toBe(true);
  });

  it('serves /api/v1/health and enforces auth + RBAC on AI, export, and SQL endpoints', async () => {
    const unauthApp = express();
    unauthApp.use(express.json());
    unauthApp.use('/api/v1', createApiRouter());

    const unauthServer = unauthApp.listen(0);
    const unauthAddr = unauthServer.address();
    const unauthPort = typeof unauthAddr === 'object' && unauthAddr ? unauthAddr.port : 3001;

    try {
      const healthRes = await fetch(`http://127.0.0.1:${unauthPort}/api/v1/health`);
      expect(healthRes.status).toBe(200);
      const healthJson = await healthRes.json();
      expect(healthJson.ok).toBe(true);
      expect(healthJson.service).toBe('al-furqaan-markaz');

      const protectedUnauthChecks = await Promise.all([
        fetch(`http://127.0.0.1:${unauthPort}/api/v1/exports/pdf`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: 'Report' }),
        }),
        fetch(`http://127.0.0.1:${unauthPort}/api/v1/exports/pptx`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: 'Report' }),
        }),
        fetch(`http://127.0.0.1:${unauthPort}/api/v1/exports/xlsx`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sheetName: 'Students', columns: ['A'], rows: [['1']] }),
        }),
        fetch(`http://127.0.0.1:${unauthPort}/api/v1/ai/report-draft`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ language: 'en', topic: 'executive', aggregates: {} }),
        }),
        fetch(`http://127.0.0.1:${unauthPort}/api/v1/ai/search-grounding`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: 'Hifz curriculum' }),
        }),
        fetch(`http://127.0.0.1:${unauthPort}/api/v1/sql/health`),
      ]);
      for (const res of protectedUnauthChecks) {
        expect(res.status).toBe(401);
      }
    } finally {
      unauthServer.close();
    }

    // Role-based access & Halaqah ownership enforcement
    const guardianApp = express();
    guardianApp.use(express.json());
    guardianApp.use(
      '/api/v1',
      createApiRouter({
        authMiddleware: (req, _res, next) => {
          (req as unknown as { user: { uid: string; email: string; role: string } }).user = {
            uid: 'grd_1',
            email: 'guardian@alfurqaan.org',
            role: 'guardian',
          };
          next();
        },
      })
    );
    const guardianSrv = guardianApp.listen(0);
    const guardianPort = (guardianSrv.address() as { port: number }).port;
    try {
      const forbiddenCalls = await Promise.all([
        fetch(`http://127.0.0.1:${guardianPort}/api/v1/exports/pdf`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: 'Report' }),
        }),
        fetch(`http://127.0.0.1:${guardianPort}/api/v1/ai/report-draft`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ language: 'en', topic: 'executive', aggregates: {} }),
        }),
        fetch(`http://127.0.0.1:${guardianPort}/api/v1/sql/hifz-goals`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: 'goal_1',
            studentId: 'stu_1',
            date: '2026-11-28',
            targetSurah: 'Al-Baqarah',
            targetAyahFrom: 1,
            targetAyahTo: 10,
          }),
        }),
        fetch(`http://127.0.0.1:${guardianPort}/api/v1/sql/health`),
        fetch(`http://127.0.0.1:${guardianPort}/api/v1/sql/summary`),
      ]);
      for (const res of forbiddenCalls) {
        expect(res.status).toBe(403);
      }
    } finally {
      guardianSrv.close();
    }

    // Muallim restricted to assignedHalaqahIds for SQL writes
    const muallimApp = express();
    muallimApp.use(express.json());
    muallimApp.use(
      '/api/v1',
      createApiRouter({
        authMiddleware: (req, _res, next) => {
          (
            req as unknown as {
              user: { uid: string; email: string; role: string; assignedHalaqahIds: string[] };
            }
          ).user = {
            uid: 'mul_1',
            email: 'muallim@alfurqaan.org',
            role: 'muallim',
            assignedHalaqahIds: ['hlq_allowed'],
          };
          next();
        },
      })
    );
    const muallimSrv = muallimApp.listen(0);
    const muallimPort = (muallimSrv.address() as { port: number }).port;
    try {
      const wrongGoalRes = await fetch(`http://127.0.0.1:${muallimPort}/api/v1/sql/hifz-goals`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firestoreId: 'goal_x',
          studentFirestoreId: 'stu_1',
          halaqahId: 'hlq_other',
          goalDate: '2026-11-28',
          targetSurah: 'Al-Baqarah',
          targetAyahFrom: 1,
          targetAyahTo: 10,
        }),
      });
      expect(wrongGoalRes.status).toBe(403);

      const wrongAlertRes = await fetch(
        `http://127.0.0.1:${muallimPort}/api/v1/sql/attendance-alerts`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            alertKey: 'abs3_stu_1_2026-11-28',
            studentFirestoreId: 'stu_1',
            studentName: 'Test Student',
            halaqahId: 'hlq_other',
            alertDate: '2026-11-28',
          }),
        }
      );
      expect(wrongAlertRes.status).toBe(403);
    } finally {
      muallimSrv.close();
    }

    // Authorized super_admin can generate PDF, PPTX, and XLSX exports cleanly
    const adminApp = express();
    adminApp.use(express.json());
    adminApp.use(
      '/api/v1',
      createApiRouter({
        authMiddleware: (req, _res, next) => {
          (req as unknown as { user: { uid: string; email: string; role: string } }).user = {
            uid: 'admin_1',
            email: 'markazalfurqan19@gmail.com',
            role: 'super_admin',
          };
          next();
        },
      })
    );
    const adminSrv = adminApp.listen(0);
    const adminPort = (adminSrv.address() as { port: number }).port;
    try {
      const pdfRes = await fetch(`http://127.0.0.1:${adminPort}/api/v1/exports/pdf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Executive Markaz Overview Report',
          narrativeText: 'Active students increased steadily with strong Sabqi and Manzil attendance.',
          kpis: [{ label: 'Active Students', value: '42' }],
          columns: ['Code', 'Name'],
          rows: [['AFQ-2026-000001', 'Test Student']],
        }),
      });
      expect(pdfRes.status).toBe(200);
      expect(pdfRes.headers.get('content-type')).toContain('application/pdf');

      const pptxRes = await fetch(`http://127.0.0.1:${adminPort}/api/v1/exports/pptx`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Executive Markaz Overview Report',
          narrativeText: 'Executive Summary\n\nActive learners completed 128 Sabaq entries.',
          kpis: [{ label: 'Active Students', value: '42' }],
          columns: ['Code', 'Name'],
          rows: [['AFQ-2026-000001', 'Test Student']],
        }),
      });
      expect(pptxRes.status).toBe(200);
      expect(pptxRes.headers.get('content-type')).toContain(
        'application/vnd.openxmlformats-officedocument.presentationml.presentation'
      );

      const xlsxRes = await fetch(`http://127.0.0.1:${adminPort}/api/v1/exports/xlsx`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sheetName: 'Students',
          columns: ['Code', 'Name'],
          rows: [['AFQ-2026-000001', 'Test Student']],
        }),
      });
      expect(xlsxRes.status).toBe(200);
      expect(xlsxRes.headers.get('content-type')).toContain('spreadsheetml.sheet');
    } finally {
      adminSrv.close();
    }
  });

  it('detects 3+ consecutive days of student absence while ignoring gaps and non-absent sessions', () => {
    const baseStudents: Student[] = [
      {
        id: 'stu-streak',
        code: 'AFQ-2026-000010',
        fullName: 'Bilal Hassan',
        dob: '2013-02-01',
        age: 13,
        gender: 'male',
        guardianIds: [],
        guardianName: 'Hassan Ali',
        guardianPhone: '+251911000010',
        address: 'Chiro',
        track: 'full_hifz',
        currentSurah: 'Al-Baqarah',
        juzLevel: 5,
        halaqahId: 'hlq-1',
        halaqahGroup: 'Halaqah 1',
        status: 'active',
        sponsorshipEligible: false,
        enrollmentDate: '2026-01-01',
        admissionSource: 'manual',
        institutionId: 'al-furqaan-chiro',
        createdBy: 'u1',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'stu-gap',
        code: 'AFQ-2026-000011',
        fullName: 'Sumayyah Yusuf',
        dob: '2014-03-10',
        age: 12,
        gender: 'female',
        guardianIds: [],
        guardianName: 'Yusuf Omar',
        guardianPhone: '+251911000011',
        address: 'Chiro',
        track: 'nazirah_tajweed',
        currentSurah: 'An-Naba',
        juzLevel: 1,
        halaqahId: 'hlq-2',
        halaqahGroup: 'Halaqah 2',
        status: 'active',
        sponsorshipEligible: false,
        enrollmentDate: '2026-01-01',
        admissionSource: 'manual',
        institutionId: 'al-furqaan-chiro',
        createdBy: 'u1',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'stu-withdrawn',
        code: 'AFQ-2026-000012',
        fullName: 'Archived Student',
        dob: '2012-01-01',
        age: 14,
        gender: 'male',
        guardianIds: [],
        guardianName: 'Guardian',
        guardianPhone: '+251911000012',
        address: 'Chiro',
        track: 'full_hifz',
        currentSurah: 'Al-Fatihah',
        juzLevel: 1,
        halaqahId: 'hlq-1',
        halaqahGroup: 'Halaqah 1',
        status: 'withdrawn',
        sponsorshipEligible: false,
        enrollmentDate: '2026-01-01',
        admissionSource: 'manual',
        institutionId: 'al-furqaan-chiro',
        createdBy: 'u1',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ];

    const makeRec = (
      id: string,
      targetId: string,
      date: string,
      status: AttendanceRecord['status'],
      session: AttendanceRecord['session'] = 'morning',
      recordType: AttendanceRecord['recordType'] = 'student'
    ): AttendanceRecord => ({
      id,
      recordType,
      targetId,
      targetName: 'Test',
      targetCode: 'CODE',
      halaqahId: 'hlq-1',
      date,
      session,
      status,
      recordedBy: 'u1',
      createdAt: `${date}T08:00:00.000Z`,
    });

    const records: AttendanceRecord[] = [
      // stu-streak: exact 3 consecutive days
      makeRec('a1', 'stu-streak', '2026-11-12', 'Absent'),
      makeRec('a2', 'stu-streak', '2026-11-13', 'Absent'),
      makeRec('a3', 'stu-streak', '2026-11-14', 'Absent'),
      // stu-gap: 3 absent records same day + non-consecutive + Present session breaking middle day
      makeRec('b1', 'stu-gap', '2026-11-10', 'Absent', 'fajr'),
      makeRec('b2', 'stu-gap', '2026-11-10', 'Absent', 'morning'),
      makeRec('b3', 'stu-gap', '2026-11-10', 'Absent', 'afternoon'),
      makeRec('b4', 'stu-gap', '2026-11-11', 'Absent', 'fajr'),
      makeRec('b5', 'stu-gap', '2026-11-11', 'Present', 'morning'),
      makeRec('b6', 'stu-gap', '2026-11-12', 'Absent', 'morning'),
      // stu-withdrawn: 3 days absent, but student is withdrawn (should ignore)
      makeRec('c1', 'stu-withdrawn', '2026-11-12', 'Absent'),
      makeRec('c2', 'stu-withdrawn', '2026-11-13', 'Absent'),
      makeRec('c3', 'stu-withdrawn', '2026-11-14', 'Absent'),
      // staff record: 3 days absent (should ignore)
      makeRec('d1', 'staff-1', '2026-11-12', 'Absent', 'morning', 'staff'),
      makeRec('d2', 'staff-1', '2026-11-13', 'Absent', 'morning', 'staff'),
      makeRec('d3', 'staff-1', '2026-11-14', 'Absent', 'morning', 'staff'),
    ];

    const alerts = detectThreeDayConsecutiveAbsences(records, baseStudents);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].studentId).toBe('stu-streak');
    expect(alerts[0].studentCode).toBe('AFQ-2026-000010');
    expect(alerts[0].consecutiveDays).toBe(3);
    expect(alerts[0].dates).toEqual(['2026-11-12', '2026-11-13', '2026-11-14']);
    expect(alerts[0].alertKey).toBe('abs3_stu-streak_2026-11-14');
  });

  it('filters monthly attendance records for CSV export and validates Workspace RBAC & i18n keys', () => {
    const sample = [
      { id: '1', date: '2026-11-02', recordType: 'student' as const, status: 'Present' },
      { id: '2', date: '2026-11-15', recordType: 'staff' as const, status: 'Present' },
      { id: '3', date: '2026-10-28', recordType: 'student' as const, status: 'Absent' },
      { id: '4', date: '2026-11-01', recordType: 'student' as const, status: 'Late' },
    ];
    const novStudents = filterAttendanceByMonth(sample, '2026-11', 'student');
    expect(novStudents.map((r) => r.id)).toEqual(['4', '1']);
    expect(filterAttendanceByMonth(sample, 'invalid')).toEqual([]);

    expect(ROLE_NAV_ACCESS.super_admin.length).toBeLessThan(7);
    expect(ROLE_NAV_ACCESS.super_admin).toContain('management_hub');
    expect(ROLE_NAV_ACCESS.guardian).not.toContain('settings_audit');
    expect(ROLE_NAV_ACCESS.student).not.toContain('settings_audit');

    expect(t('om', 'dailyGoalTitle')).toContain('Galma');
    expect(t('ar', 'dailyGoalTitle')).toContain('الهدف');
    expect(t('en', 'monthlyCsvExport')).toContain('CSV');
  });

  it('computes daily Hifz goal progress and 7-day weekly attendance/Hifz trends accurately', () => {
    const partialProgress = computeDailyHifzGoalProgress(
      {
        studentId: 'stu-1',
        date: '2026-11-16',
        targetSurah: 'Al-Baqarah',
        targetAyahFrom: 1,
        targetAyahTo: 20,
        targetPages: 2,
        status: 'active',
      },
      [
        {
          studentId: 'stu-1',
          date: '2026-11-16',
          currentSurah: 'Al-Baqarah',
          sabaqRange: 'Aayah 1–10',
          sabaqPages: 1,
        },
      ]
    );
    expect(partialProgress.currentAyahs).toBe(10);
    expect(partialProgress.targetAyahs).toBe(20);
    expect(partialProgress.percent).toBe(50);

    const achievedProgress = computeDailyHifzGoalProgress(
      {
        studentId: 'stu-1',
        date: '2026-11-16',
        targetSurah: 'Al-Baqarah',
        targetAyahFrom: 1,
        targetAyahTo: 20,
        targetPages: 2,
        status: 'achieved',
      },
      []
    );
    expect(achievedProgress.percent).toBe(100);
    expect(achievedProgress.currentAyahs).toBe(20);

    const trends = buildWeeklyTrends(
      [
        { date: '2026-11-15', recordType: 'student', status: 'Present' },
        { date: '2026-11-15', recordType: 'student', status: 'Absent' },
        { date: '2026-11-16', recordType: 'student', status: 'Present' },
        { date: '2026-11-16', recordType: 'staff', status: 'Present' },
      ],
      [
        { date: '2026-11-14', sabaqPages: 2.5 },
        { date: '2026-11-16', sabaqPages: 1.5 },
        { date: '2026-11-16', sabaqPages: 2 },
      ],
      '2026-11-16',
      7
    );
    expect(trends.series).toHaveLength(7);
    expect(trends.series[0].date).toBe('2026-11-10');
    expect(trends.series[6].date).toBe('2026-11-16');
    expect(trends.totalWeeklyAttendance).toBe(3);
    expect(trends.weeklyAttendanceAvg).toBe(67);
    expect(trends.totalWeeklyHifzLogs).toBe(3);
    expect(trends.totalWeeklyPages).toBe(6);
  });

  it('analyzes monthly attendance patterns with proactive strategies and builds Hifz progress timeline', async () => {
    const { analyzeMonthlyAttendancePatterns, buildHifzProgressTimeline } = await import(
      '../src/shared/quranData.ts'
    );

    const patterns = analyzeMonthlyAttendancePatterns(
      [
        { recordType: 'student', targetId: 's1', targetName: 'A', halaqahId: 'h1', date: '2026-11-02', session: 'fajr', status: 'Absent' },
        { recordType: 'student', targetId: 's2', targetName: 'B', halaqahId: 'h1', date: '2026-11-03', session: 'fajr', status: 'Absent' },
        { recordType: 'student', targetId: 's1', targetName: 'A', halaqahId: 'h1', date: '2026-11-04', session: 'fajr', status: 'Present' },
        { recordType: 'student', targetId: 's3', targetName: 'C', halaqahId: 'h2', date: '2026-11-04', session: 'morning', status: 'Present' },
      ],
      [
        { id: 's1', halaqahId: 'h1', halaqahGroup: 'Halaqah Abu Bakr' },
        { id: 's2', halaqahId: 'h1', halaqahGroup: 'Halaqah Abu Bakr' },
        { id: 's3', halaqahId: 'h2', halaqahGroup: 'Halaqah Khadijah' },
      ],
      [
        { id: 'h1', name: 'Halaqah Abu Bakr', muallimName: 'Ustaaz Ahmad' },
        { id: 'h2', name: 'Halaqah Khadijah', muallimName: 'Ustaaza Fatima' },
      ],
      '2026-11'
    );

    expect(patterns.totalRecords).toBe(4);
    expect(patterns.totalAbsences).toBe(2);
    expect(patterns.highlightedClassesCount).toBe(1);
    expect(patterns.classPatterns[0].className).toBe('Halaqah Abu Bakr');
    expect(patterns.classPatterns[0].severity).toBe('high');
    expect(patterns.classPatterns[0].peakAbsenceSession).toBe('fajr');
    expect(patterns.proactiveStrategies.length).toBeGreaterThan(0);

    const timeline = buildHifzProgressTimeline(
      {
        id: 's1',
        fullName: 'Abdurrahman Ahmad',
        track: 'full_hifz',
        juzLevel: 15,
        currentSurah: 'Al-Kahf',
        enrollmentDate: '2025-01-01',
        expectedCompletionDate: '2027-01-01',
      },
      [
        {
          id: 'l1',
          studentId: 's1',
          date: '2025-06-01',
          currentSurah: 'Al-Baqarah',
          sabaqRange: '1-50',
          sabaqPages: 5,
          grade: 'Mumtaz',
        },
        {
          id: 'l2',
          studentId: 's1',
          date: '2026-06-01',
          currentSurah: 'Al-Kahf',
          sabaqRange: '1-30',
          sabaqPages: 4,
          grade: 'Jayyid Jiddan',
        },
      ],
      [
        {
          id: 'g1',
          studentId: 's1',
          date: '2026-11-16',
          targetSurah: 'Al-Kahf',
          targetAyahFrom: 1,
          targetAyahTo: 15,
          status: 'achieved',
        },
      ],
      [],
      '2026-11-16'
    );

    expect(timeline.startDate).toBe('2025-01-01');
    expect(timeline.expectedCompletionDate).toBe('2027-01-01');
    expect(timeline.completionPercent).toBe(50);
    expect(timeline.milestones.some((m) => m.kind === 'expected_target')).toBe(true);
    expect(timeline.chartPoints.length).toBeGreaterThanOrEqual(4);
  });

  it('builds/parses daily session QR tokens, normalizes WhatsApp numbers, and builds parent absence summaries', async () => {
    const {
      buildSessionQrToken,
      parseSessionQrToken,
      normalizeWhatsAppPhone,
      maskPhoneForDisplay,
      computeStudentAbsenceSummary,
      buildParentAbsenceWhatsAppMessage,
    } = await import('../src/shared/quranData.ts');

    const token6 = buildSessionQrToken({
      date: '2026-11-16',
      session: 'morning',
      recordType: 'student',
      halaqahId: 'hlq_1',
      nonce: 'ABC12345',
    });
    expect(token6).toBe('AFQ-ATT:2026-11-16:morning:student:hlq_1:ABC12345');

    const parsed6 = parseSessionQrToken(token6);
    expect(parsed6).toEqual({
      token: token6,
      date: '2026-11-16',
      session: 'morning',
      recordType: 'student',
      halaqahId: 'hlq_1',
      nonce: 'ABC12345',
    });

    const parsedAll = parseSessionQrToken('AFQ-ATT:2026-11-16:fajr:staff:ALL:XYZ98765');
    expect(parsedAll?.recordType).toBe('staff');
    expect(parsedAll?.halaqahId).toBe('');

    const parsedLegacy = parseSessionQrToken('AFQ-ATT:2026-11-16:maghrib:LEGACY99');
    expect(parsedLegacy?.session).toBe('maghrib');
    expect(parsedLegacy?.recordType).toBe('student');

    expect(parseSessionQrToken('INVALID:2026-11-16:morning:1234')).toBeNull();
    expect(parseSessionQrToken('AFQ-ATT:bad-date:morning:student:ALL:123456')).toBeNull();

    expect(normalizeWhatsAppPhone('0911 22-33-44')).toEqual({
      e164: '+251911223344',
      digits: '251911223344',
      valid: true,
    });
    expect(normalizeWhatsAppPhone('0712345678').e164).toBe('+251712345678');
    expect(normalizeWhatsAppPhone('+251911223344').e164).toBe('+251911223344');
    expect(normalizeWhatsAppPhone('123').valid).toBe(false);
    expect(maskPhoneForDisplay('+251911223344')).toBe('+2519***3344');

    const summary = computeStudentAbsenceSummary(
      'stu-1',
      [
        { recordType: 'student', targetId: 'stu-1', date: '2026-11-01', status: 'Present' },
        { recordType: 'student', targetId: 'stu-1', date: '2026-11-02', status: 'Present' },
        { recordType: 'student', targetId: 'stu-1', date: '2026-11-03', status: 'Late' },
        { recordType: 'student', targetId: 'stu-1', date: '2026-10-29', status: 'Absent' },
        { recordType: 'staff', targetId: 'stu-1', date: '2026-11-04', status: 'Absent' },
      ],
      '2026-11',
      true
    );
    expect(summary).toEqual({
      presentDays: 2,
      absentDays: 1,
      lateDays: 1,
      excusedDays: 0,
      totalRecorded: 4,
      attendanceRate: 75,
    });

    const msgOm = buildParentAbsenceWhatsAppMessage({
      language: 'om',
      studentName: 'Abdurrahman Ahmad',
      studentCode: 'AFQ-2026-000001',
      guardianName: 'Ahmad Ali',
      halaqahName: 'Halaqah Abu Bakr',
      date: '2026-11-16',
      session: 'morning',
      reason: 'Family travel',
      summary,
    });
    expect(msgOm).toContain('Gabaasa Hafuu Guyyaa');
    expect(msgOm).toContain('75%');

    const msgAr = buildParentAbsenceWhatsAppMessage({
      language: 'ar',
      studentName: 'Abdurrahman Ahmad',
      date: '2026-11-16',
      session: 'morning',
      summary,
    });
    expect(msgAr).toContain('تقرير الغياب اليومي');

    const msgEn = buildParentAbsenceWhatsAppMessage({
      language: 'en',
      studentName: 'Abdurrahman Ahmad',
      date: '2026-11-16',
      session: 'morning',
      summary,
    });
    expect(msgEn).toContain('Student Absence Summary Report');
  });

  it('requires authentication for POST /api/v1/whatsapp/absence-report', async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/v1', createApiRouter());

    const server = app.listen(0);
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 3002;

    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/v1/whatsapp/absence-report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentName: 'Test Student',
          guardianPhone: '+251911223344',
          date: '2026-11-16',
          session: 'morning',
        }),
      });
      expect(res.status).toBe(401);
    } finally {
      server.close();
    }
  });

  it('unwraps nested Drizzle/AggregateError causes and detects transient Cloud SQL startup errors', async () => {
    const { isTransientPgError, unwrapPgError } = await import('../src/db/repositories.ts');

    const socketErr = Object.assign(new Error('connect ENOENT /app/cloudsql/.s.PGSQL.5432'), {
      code: 'ENOENT',
    });
    const aggregate = new AggregateError([socketErr], '');
    const drizzleErr = Object.assign(new Error('Failed query: insert into "users"...'), {
      cause: aggregate,
    });

    const unwrapped = unwrapPgError(drizzleErr);
    expect(unwrapped.code).toBe('ENOENT');
    expect(unwrapped.message).toContain('connect ENOENT');
    expect(isTransientPgError(drizzleErr)).toBe(true);

    const startupPgErr = Object.assign(new Error('the database system is starting up'), {
      code: '57P03',
    });
    expect(isTransientPgError({ cause: startupPgErr })).toBe(true);

    const constraintErr = Object.assign(new Error('null value in column "email"'), {
      code: '23502',
    });
    expect(isTransientPgError({ cause: constraintErr })).toBe(false);
  });

  it('aggregates financial donation distributions, asset inventory, student transcripts, and new i18n keys', () => {
    expect(formatSequentialCode('AFQ-AST', 14, '2026')).toBe('AFQ-AST-2026-000014');

    const campaigns: Campaign[] = [
      {
        id: 'camp1',
        title: 'Ramadan Sponsorship',
        description: 'Support',
        targetETB: 100000,
        pledgedETB: 5000,
        raisedETB: 25000,
        startDate: '2026-11-01',
        status: 'active',
        createdAt: '2026-11-01T00:00:00Z',
      },
    ];
    const donations: Donation[] = [
      {
        id: 'don1',
        donorName: 'Ahmed',
        isAnonymous: false,
        campaignId: 'camp1',
        campaignTitle: 'Ramadan Sponsorship',
        amountETB: 15000,
        method: 'bank',
        receiptNo: 'DON-1',
        receivedAt: '2026-11-10',
        recordedBy: 'u1',
      },
      {
        id: 'don2',
        donorName: 'Fatima',
        isAnonymous: false,
        campaignId: 'camp1',
        campaignTitle: 'Ramadan Sponsorship',
        amountETB: 10000,
        method: 'mobile',
        receiptNo: 'DON-2',
        receivedAt: '2026-11-11',
        recordedBy: 'u1',
      },
    ];
    const pledges: Pledge[] = [
      {
        id: 'pl1',
        donorName: 'Musa',
        donorPhone: '+251911000000',
        campaignId: 'camp1',
        campaignTitle: 'Ramadan Sponsorship',
        amountETB: 5000,
        tier: 'Monthly',
        status: 'pledged',
        pledgedAt: '2026-11-12',
      },
    ];

    const dist = aggregateDonationDistribution(donations, campaigns, pledges);
    expect(dist.totalReceivedETB).toBe(25000);
    expect(dist.totalPledgedETB).toBe(5000);
    expect(dist.byMethod.find((m) => m.name === 'Bank Transfer')?.value).toBe(15000);
    expect(dist.byMethod.find((m) => m.name === 'Mobile Money')?.value).toBe(10000);
    expect(dist.byCampaign[0].pledgedETB).toBe(5000);

    const assets: AssetItem[] = [
      {
        id: 'a1',
        assetCode: 'AFQ-AST-2026-000001',
        name: 'Quran Racks',
        category: 'furniture',
        branchOrLocation: 'Masjiid Al-Nasri (Idilee)',
        custodianName: 'Ustaaz Khadiir Hamzaa',
        quantity: 10,
        unitValueETB: 1200,
        totalValueETB: 12000,
        condition: 'good',
        status: 'in_use',
        acquiredDate: '2026-10-01',
        createdBy: 'u1',
        createdAt: '2026-10-01T00:00:00Z',
        updatedAt: '2026-10-01T00:00:00Z',
      },
      {
        id: 'a2',
        assetCode: 'AFQ-AST-2026-000002',
        name: 'Wireless Mic',
        category: 'audio_visual',
        branchOrLocation: 'Masjiid Al-Hayat (Idilee)',
        custodianName: 'Ustaaz Huzeeyfaa Aadam',
        quantity: 2,
        unitValueETB: 3000,
        totalValueETB: 6000,
        condition: 'needs_repair',
        status: 'maintenance',
        acquiredDate: '2026-10-02',
        createdBy: 'u1',
        createdAt: '2026-10-02T00:00:00Z',
        updatedAt: '2026-10-02T00:00:00Z',
      },
    ];
    const assetSummary = summarizeAssetInventory(assets);
    expect(assetSummary.totalRecords).toBe(2);
    expect(assetSummary.totalUnits).toBe(12);
    expect(assetSummary.totalValuationETB).toBe(18000);
    expect(assetSummary.maintenanceCount).toBe(1);

    const stu: Student = {
      id: 'st1',
      code: 'AFQ-2026-000001',
      fullName: 'Yahya Umar',
      dob: '2012-01-01',
      age: 14,
      gender: 'male',
      guardianName: 'Umar',
      guardianPhone: '+251935097339',
      guardianIds: ['g1'],
      address: 'Chiro',
      track: 'full_hifz',
      halaqahId: 'hlq_1',
      halaqahGroup: 'Halaqah Abu Bakr',
      currentSurah: 'Al-Baqarah',
      juzLevel: 15,
      sponsorshipEligible: false,
      status: 'active',
      enrollmentDate: '2025-09-01',
      admissionSource: 'walk_in',
      institutionId: 'markaz-alfurqaan',
      createdBy: 'u1',
      notes: '',
      createdAt: '2025-09-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    };
    const stAttendance: AttendanceRecord[] = [
      {
        id: 'at1',
        recordType: 'student',
        targetId: 'st1',
        targetName: 'Yahya Umar',
        targetCode: 'AFQ-2026-000001',
        halaqahId: 'hlq_1',
        date: '2026-11-10',
        session: 'morning',
        status: 'Present',
        recordedBy: 'u1',
        createdAt: '2026-11-10T08:00:00Z',
      },
      {
        id: 'at2',
        recordType: 'student',
        targetId: 'st1',
        targetName: 'Yahya Umar',
        targetCode: 'AFQ-2026-000001',
        halaqahId: 'hlq_1',
        date: '2026-11-11',
        session: 'morning',
        status: 'Absent',
        recordedBy: 'u1',
        createdAt: '2026-11-11T08:00:00Z',
      },
    ];
    const stHifz: HifzLog[] = [
      {
        id: 'h1',
        studentId: 'st1',
        studentName: 'Yahya Umar',
        studentCode: 'AFQ-2026-000001',
        halaqahId: 'hlq_1',
        date: '2026-11-10',
        sabaqRange: '1-20',
        sabaqPages: 2,
        currentSurah: 'Al-Baqarah',
        sabqiJuz: 'Juz 14',
        manzilJuz: 'Juz 1-13',
        grade: 'Mumtaz',
        muallimId: 'm1',
        muallimName: 'Ustaaz Abdulhakiim',
        reviewStatus: 'reviewed',
        createdAt: '2026-11-10T09:00:00Z',
      },
    ];
    const stExams: ExamRecord[] = [
      {
        id: 'ex1',
        studentId: 'st1',
        studentName: 'Yahya Umar',
        studentCode: 'AFQ-2026-000001',
        examDate: '2026-11-05',
        examType: 'hifz_oral',
        juzTested: 'Juz 15',
        totalScore: 95,
        maximumScore: 100,
        grade: 'Mumtaz',
        examinerId: 'e1',
        examinerName: 'Ustaaz Khadiir Hamzaa',
        approvalStatus: 'published',
        createdAt: '2026-11-05T10:00:00Z',
      },
    ];

    const transcript = buildStudentTranscriptSummary(stu, stHifz, stExams, stAttendance);
    expect(transcript.juzCompletionPct).toBe(50);
    expect(transcript.attendanceRate).toBe(50);
    expect(transcript.averageExamScore).toBe(95);
    expect(transcript.overallGrade).toBe('Mumtaz');
    expect(transcript.totalSabaqPages).toBe(2);

    expect(t('om', 'nav_assets')).toBeTruthy();
    expect(t('en', 'printReport')).toBe('Print Report');
    expect(t('ar', 'exportInvoicePdf')).toBeTruthy();
    expect(t('om', 'generalProfileTitle')).toBeTruthy();
    expect(t('en', 'a4DocumentVaultTitle')).toBeTruthy();
    expect(t('en', 'databaseHealthTitle')).toBe('Database Health & SQL Auto-Sync');
    expect(t('en', 'bulkImport')).toBe('Import Excel / CSV');
    expect(t('om', 'summaryReportPdf')).toBeTruthy();
    expect(t('ar', 'reportCardPdf')).toBeTruthy();
  });

  it('parses CSV and real XLSX buffers and validates/maps students, attendance, hifzLogs, exams, and assets', () => {
    const existingStudent: Student = {
      id: 'st_existing',
      code: 'AFQ-2026-000001',
      fullName: 'Yahya Umar',
      dob: '2012-01-01',
      age: 14,
      gender: 'male',
      guardianName: 'Umar',
      guardianPhone: '+251935097339',
      guardianIds: [],
      address: 'Chiro',
      track: 'full_hifz',
      halaqahId: 'hlq_1',
      halaqahGroup: 'Halaqah Abu Bakr',
      currentSurah: 'Al-Baqarah',
      juzLevel: 15,
      sponsorshipEligible: false,
      status: 'active',
      enrollmentDate: '2025-09-01',
      admissionSource: 'walk_in',
      institutionId: 'markaz-alfurqaan',
      createdBy: 'u1',
      notes: '',
      createdAt: '2025-09-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    };
    const halaqahs: Halaqah[] = [
      {
        id: 'hlq_1',
        name: 'Halaqah Abu Bakr',
        level: 'Hifz',
        track: 'full_hifz',
        muallimId: 'm1',
        muallimName: 'Ustaaz Abdulhakiim',
        schedule: 'Morning',
        shift: 'morning',
        classroom: 'Hall A',
        capacity: 25,
        active: true,
        createdAt: '2026-01-01T00:00:00Z',
      },
    ];

    // 1. CSV parsing + duplicate student detection
    const csv = [
      'Full Name,Gender,Age,Guardian Name,Guardian Phone,Track,Halaqah Group,Juz Level',
      'Yahya Umar,male,14,Umar,0935097339,full_hifz,Halaqah Abu Bakr,15',
      'Amina Hassan,female,11,Hassan Ali,+251911002233,nazirah_tajweed,Halaqah Abu Bakr,2',
    ].join('\n');
    const csvParsed = parseCsvText(csv, 'students.csv');
    expect(csvParsed.rows).toHaveLength(2);

    const stuValidated = validateAndMapBulkRows({
      entity: 'students',
      rows: csvParsed.rows,
      students: [existingStudent],
      halaqahs,
    });
    expect(stuValidated[0].status).toBe('duplicate');
    expect(stuValidated[1].status).toBe('valid');
    expect(stuValidated[1].payload?.halaqahId).toBe('hlq_1');

    // 2. Real XLSX buffer parsing for Attendance (including Left Early + unknown student error)
    const wb = XLSX.utils.book_new();
    const attWs = XLSX.utils.aoa_to_sheet([
      ['Student Code', 'Student Name', 'Date', 'Session', 'Status', 'Reason'],
      ['AFQ-2026-000001', 'Yahya Umar', '2026-11-20', 'morning', 'Left Early', 'Clinic visit'],
      ['AFQ-9999-999999', 'Ghost Student', '2026-11-20', 'morning', 'Present', ''],
    ]);
    XLSX.utils.book_append_sheet(wb, attWs, 'Attendance');
    const xlsxBuf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const xlsxParsed = parseSpreadsheetBuffer(xlsxBuf, 'attendance.xlsx');
    expect(xlsxParsed.rows).toHaveLength(2);

    const attValidated = validateAndMapBulkRows({
      entity: 'attendance',
      rows: xlsxParsed.rows,
      students: [existingStudent],
      halaqahs,
    });
    expect(attValidated[0].status).toBe('valid');
    expect(attValidated[0].payload?.status).toBe('Left Early');
    expect(attValidated[1].status).toBe('error');

    // 3. Hifz logs, Exams component score sum, and Assets validation
    const hifzValidated = validateAndMapBulkRows({
      entity: 'hifzLogs',
      rows: [
        {
          'Student Code': 'AFQ-2026-000001',
          Date: '2026-11-20',
          'Current Surah': 'Al-Imran',
          'Sabaq Range': 'Aayah 1-15',
          'Sabaq Pages': '2',
          Grade: 'Mumtaz',
        },
      ],
      students: [existingStudent],
      halaqahs,
    });
    expect(hifzValidated[0].status).toBe('valid');
    expect(hifzValidated[0].payload?.sabaqPages).toBe(2);

    const examValidated = validateAndMapBulkRows({
      entity: 'exams',
      rows: [
        {
          'Student Code': 'AFQ-2026-000001',
          'Exam Type': 'hifz_oral',
          'Juz Tested': 'Juz 15',
          'Oral Score': '45',
          'Tajweed Score': '27',
          'Written Score': '20',
        },
      ],
      students: [existingStudent],
      halaqahs,
    });
    expect(examValidated[0].status).toBe('valid');
    expect(examValidated[0].payload?.totalScore).toBe(92);
    expect(examValidated[0].payload?.grade).toBe('Mumtaz');

    const assetValidated = validateAndMapBulkRows({
      entity: 'assets',
      rows: [
        {
          'Item Name': 'Madinah Mushaf Set',
          Category: 'mushaf_books',
          'Branch / Location': 'Masjiid Al-Nasri (Idilee)',
          'Custodian Name': 'Librarian',
          Quantity: '10',
          'Unit Value ETB': '450',
        },
      ],
      students: [],
      halaqahs: [],
    });
    expect(assetValidated[0].status).toBe('valid');
    expect(assetValidated[0].payload?.totalValueETB).toBe(4500);
  });

  it('computes exponential backoff and retries transient 202 SQL sync jobs automatically', async () => {
    expect(computeBackoffDelayMs(0, 100, 1000, 0)).toBe(100);
    expect(computeBackoffDelayMs(1, 100, 1000, 0)).toBe(200);
    expect(computeBackoffDelayMs(2, 100, 1000, 0)).toBe(400);
    expect(computeBackoffDelayMs(5, 100, 1000, 1)).toBe(1000);

    let callCount = 0;
    const manager = new SqlSyncQueueManager({
      baseDelayMs: 10,
      maxDelayMs: 50,
      maxAttempts: 4,
      getHeaders: async () => ({
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-token',
      }),
      fetchFn: async () => {
        callCount += 1;
        if (callCount === 1) {
          return new Response(JSON.stringify({ ok: true, deferred: true, message: 'Warming up' }), {
            status: 202,
          });
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      },
    });

    const firstAttempt = await manager.enqueue({
      jobKey: 'profile:u1',
      kind: 'profile',
      endpoint: '/api/v1/sql/users/sync',
      label: 'Profile u1',
      payload: { displayName: 'Director' },
    });
    expect(firstAttempt).toBe(false);
    expect(manager.getSnapshot().pendingCount).toBe(1);

    await new Promise((resolve) => setTimeout(resolve, 60));
    const snapAfterRetry = manager.getSnapshot();
    expect(callCount).toBeGreaterThanOrEqual(2);
    expect(snapAfterRetry.pendingCount).toBe(0);
    expect(snapAfterRetry.totalSucceeded).toBe(1);
    expect(snapAfterRetry.status).toBe('healthy');
    manager.dispose();
  });

  it('auto-detects .s.PGSQL.5432 socket when configured SQL_PORT 1414 socket is absent', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'afq-pgsock-'));
    try {
      fs.writeFileSync(path.join(tmpDir, '.s.PGSQL.5432'), '');
      expect(detectAvailableSqlSocketPort(tmpDir, 1414)).toBe(5432);
      expect(detectAvailableSqlSocketPort(tmpDir, 5432)).toBe(5432);
      expect(detectAvailableSqlSocketPort(path.join(tmpDir, 'missing'), 1414)).toBeNull();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('supports finance rounding/recalculation, timetable conflicts, visual asset resolution, and cancelledDates analytics', () => {
    expect(roundETB(100.125)).toBe(100.13);
    expect(
      hasDuplicateInvoice(
        [{ studentId: 's1', period: '2026-11', feeType: 'tuition', status: 'unpaid' }],
        's1',
        '2026-11',
        'tuition'
      )
    ).toBe(true);

    const recalc = recalculateInvoiceTotals(
      { id: 'inv1', amountDue: 1000, status: 'paid' },
      [
        { invoiceId: 'inv1', amountETB: 600, reversalStatus: 'active' },
        { invoiceId: 'inv1', amountETB: 400, reversalStatus: 'reversed' },
      ]
    );
    expect(recalc.amountPaid).toBe(600);
    expect(recalc.balance).toBe(400);
    expect(recalc.status).toBe('partial');

    const conflict = detectTimetableConflict(
      {
        halaqahId: 'h2',
        muallimName: 'Ustaaz Khadiir Hamzaa',
        classroom: 'Hall B',
        dayOfWeek: 'Sat',
        startTime: '07:00',
        endTime: '08:00',
      },
      [
        {
          id: 'h1',
          name: 'Halaqah Abu Bakr',
          muallimName: 'Ustaaz Khadiir Hamzaa',
          classroom: 'Hall A',
          timetableSlots: [
            { id: 's1', dayOfWeek: 'Sat', startTime: '06:30', endTime: '08:30' },
          ],
        },
      ]
    );
    expect(conflict?.conflictReason).toBe('teacher_double_booked');

    const docs: StudentDocument[] = [
      {
        id: 'd1',
        studentId: 'st1',
        studentCode: 'AFQ-2026-000001',
        studentName: 'Yahya Umar',
        documentType: 'id_card',
        title: 'A4 ID Scan',
        imageDataUrl: 'data:image/png;base64,AAAA',
        uploadedBy: 'u1',
        uploadedAt: '2026-11-20T00:00:00Z',
      },
    ];
    const resolved = resolveStudentVisualAssets({ id: 'st1', photoUrl: '' }, docs);
    expect(resolved.portraitSource).toBe('id_card_a4');
    expect(resolved.portraitDataUrl).toBe('data:image/png;base64,AAAA');

    const attWithCancelled: AttendanceRecord[] = [
      {
        id: 'a1',
        recordType: 'student',
        targetId: 'st1',
        targetName: 'Yahya Umar',
        targetCode: 'AFQ-2026-000001',
        halaqahId: 'h1',
        date: '2026-11-20',
        session: 'morning',
        status: 'Left Early',
        recordedBy: 'u1',
        createdAt: '2026-11-20T08:00:00Z',
      },
      {
        id: 'a2',
        recordType: 'student',
        targetId: 'st1',
        targetName: 'Yahya Umar',
        targetCode: 'AFQ-2026-000001',
        halaqahId: 'h1',
        date: '2026-11-21',
        session: 'morning',
        status: 'Absent',
        recordedBy: 'u1',
        createdAt: '2026-11-21T08:00:00Z',
      },
    ];
    const trends = buildWeeklyTrends(attWithCancelled, [], '2026-11-21', 2, ['2026-11-21']);
    expect(trends.series[0].present).toBe(1); // Left Early counts as present
    expect(trends.series[1].absent).toBe(0); // 2026-11-21 is cancelled

    const absenceSummary = computeStudentAbsenceSummary(
      'st1',
      [{ ...attWithCancelled[0] }, { ...attWithCancelled[1], isCancelledDay: true }],
      undefined,
      false
    );
    expect(absenceSummary.presentDays).toBe(1);
    expect(absenceSummary.absentDays).toBe(0);
  });

  it('enforces <7 consolidated navigation items per role, Management Hub routing, and legacy deep links', async () => {
    const { resolveNavTarget } = await import('../src/shared/types.ts');

    for (const [role, items] of Object.entries(ROLE_NAV_ACCESS)) {
      expect(items.length, `Role ${role} must have strictly < 7 nav items`).toBeLessThan(7);
      expect(items.length, `Role ${role} should have at least 1 nav item`).toBeGreaterThanOrEqual(1);
    }

    expect(resolveNavTarget('students')).toEqual({ hub: 'academics', subTab: 'students' });
    expect(resolveNavTarget('hifz')).toEqual({ hub: 'academics', subTab: 'hifz' });
    expect(resolveNavTarget('exams')).toEqual({ hub: 'examinations', subTab: 'assessments' });
    expect(resolveNavTarget('certificates')).toEqual({ hub: 'examinations', subTab: 'certificates' });
    expect(resolveNavTarget('donations')).toEqual({ hub: 'finance_care', subTab: 'donations' });
    expect(resolveNavTarget('assets')).toEqual({ hub: 'management_hub', subTab: 'assets' });
    expect(resolveNavTarget('reports_ai')).toEqual({ hub: 'management_hub', subTab: 'reports_ai' });
    expect(resolveNavTarget('public_portal')).toEqual({ hub: 'management_hub', subTab: 'public_portal' });
    expect(resolveNavTarget('campus_ops', 'librarian')).toEqual({ hub: 'management_hub', subTab: 'library' });
    expect(resolveNavTarget('students', 'librarian')).toEqual({ hub: 'management_hub', subTab: 'students' });
  });

  it('grades objective questions authoritatively, strips answer keys from projections, and computes Hifzi/Tajwiid rubric totals', async () => {
    const {
      buildDefaultHifziTajwiidRubric,
      buildStudentExamProjection,
      computeRubricCriterionMarks,
      gradeObjectiveQuestions,
      summarizeRecitationRubricAssessment,
    } = await import('../src/shared/examEngine.ts');
    const { stripAnswerKeyFields } = await import('../server/examinations.ts');

    const keysMap = new Map([
      [
        'q_mcq',
        {
          id: 'q_mcq',
          questionId: 'q_mcq',
          correctOptionId: 'opt_b',
          explanationEn: 'Noon Sakinah before Ya triggers Idgham with Ghunnah.',
          updatedBy: 'ex1',
          updatedAt: '2026-11-24T00:00:00Z',
        },
      ],
      [
        'q_tf',
        {
          id: 'q_tf',
          questionId: 'q_tf',
          correctOptionId: 'true',
          updatedBy: 'ex1',
          updatedAt: '2026-11-24T00:00:00Z',
        },
      ],
      [
        'q_multi',
        {
          id: 'q_multi',
          questionId: 'q_multi',
          correctOptionIds: ['opt_a', 'opt_c'],
          updatedBy: 'ex1',
          updatedAt: '2026-11-24T00:00:00Z',
        },
      ],
      [
        'q_num',
        {
          id: 'q_num',
          questionId: 'q_num',
          numericTarget: 6,
          numericTolerance: 0,
          updatedBy: 'ex1',
          updatedAt: '2026-11-24T00:00:00Z',
        },
      ],
    ]);

    const result = gradeObjectiveQuestions({
      questions: [
        { id: 'q_mcq', type: 'mcq', maxMarks: 10 },
        { id: 'q_tf', type: 'true_false', maxMarks: 5 },
        { id: 'q_multi', type: 'multi_select', maxMarks: 10 },
        { id: 'q_num', type: 'numeric', maxMarks: 5 },
        { id: 'q_oral', type: 'oral', maxMarks: 20 },
      ],
      keysByQuestionId: keysMap,
      answers: {
        q_mcq: 'opt_b',
        q_tf: 'true',
        q_multi: ['opt_a', 'opt_c'],
        q_num: 6,
        q_oral: 'Recited Juz Amma',
      },
      language: 'en',
    });

    expect(result.rawMarks).toBe(30);
    expect(result.maximumMarks).toBe(50);
    expect(result.manualPending).toBe(true);
    expect(result.evaluations.find((e) => e.questionId === 'q_mcq')?.explanation).toContain('Idgham');
    expect(result.evaluations.find((e) => e.questionId === 'q_oral')?.status).toBe('manual_pending');

    // Projection and offline sanitization never leak answer keys or marker notes
    const stripped = stripAnswerKeyFields({
      id: 'q_mcq',
      type: 'mcq',
      promptEn: 'What rule applies?',
      promptOm: 'Seerri maali?',
      maxMarks: 10,
      difficulty: 'intermediate',
      order: 1,
      correctOptionId: 'opt_b',
      answerKey: 'opt_b',
      markerGuidanceEn: 'Check Ghunnah',
    });
    expect('correctOptionId' in stripped).toBe(false);
    expect('answerKey' in stripped).toBe(false);
    expect('markerGuidanceEn' in stripped).toBe(false);

    const rubric = buildDefaultHifziTajwiidRubric('ex1');
    expect(rubric.criteria).toHaveLength(6);

    const proj = buildStudentExamProjection({
      blueprint: {
        id: 'bp_1',
        titleEn: 'Juz Amma Final',
        titleOm: 'Qormaata Juz Ammaa',
        subject: 'Hifz & Tajwiid',
        track: 'full_hifz',
        academicYear: '2026',
        term: 'Term 1',
        status: 'open',
        version: 1,
        timeLimitMinutes: 45,
        offlineEnabled: true,
        randomizeOrder: false,
        showInstantExplanationAfterSubmit: false,
        questionRefs: [{ questionId: 'q_mcq', order: 1, maxMarks: 10 }],
        totalMarks: 10,
        createdBy: 'ex1',
        createdAt: '2026-11-24T00:00:00Z',
        updatedAt: '2026-11-24T00:00:00Z',
      },
      questionsById: new Map([
        [
          'q_mcq',
          {
            id: 'q_mcq',
            bankId: 'bank1',
            type: 'mcq',
            version: 1,
            status: 'approved',
            difficulty: 'intermediate',
            promptEn: 'What rule applies?',
            promptOm: 'Seerri maali?',
            maxMarks: 10,
            tags: ['tajwiid'],
            createdBy: 'ex1',
            createdAt: '2026-11-24T00:00:00Z',
            updatedAt: '2026-11-24T00:00:00Z',
          },
        ],
      ]),
      rubric,
    });
    expect(proj.questions).toHaveLength(1);
    expect(JSON.stringify(proj)).not.toContain('correctOptionId');

    // Hifzi & Tajwiid rubric penalties and second-review triggering below 50%
    const makharij = rubric.criteria.find((c) => c.id === 'tajwiid_makharij_sifat')!;
    const marks = computeRubricCriterionMarks({
      criterion: makharij,
      level: 'inconsistent',
      majorErrors: 2,
      minorErrors: 2,
    });
    // 15 * 0.5 - (2*2 + 2*0.5) = 7.5 - 5 = 2.5
    expect(marks).toBe(2.5);

    const lowRubric = summarizeRecitationRubricAssessment({
      rubric,
      scores: rubric.criteria.map((c) => ({
        criterionId: c.id,
        level: 'not_demonstrated' as const,
        marksAwarded: 1,
        majorErrors: 3,
        minorErrors: 2,
        evidenceNote: 'Requires revision',
      })),
      teacherConfidence: 'moderate',
      examinerUid: 'ex1',
      examinerName: 'Ustaaz Khadiir',
    });
    expect(lowRubric.secondReviewStatus).toBe('pending');
    expect(lowRubric.overallMajorErrors).toBe(18);
  });

  it('signs offline exam packages without keys, verifies hash-chained events, and detects tampering', async () => {
    const { computeAnswerEventHash } = await import('../src/shared/examEngine.ts');
    const { signOfflineExamPackage, verifyAndProcessOfflineSync } = await import(
      '../server/examinations.ts'
    );

    const pkg = signOfflineExamPackage({
      examId: 'exam_1',
      examVersion: 1,
      titleEn: 'Tajwiid Test',
      titleOm: 'Qormaata Tajwiidii',
      subject: 'Tajwiid',
      timeLimitMinutes: 30,
      studentId: 'stu_1',
      studentCode: 'AFQ-2026-000001',
      studentName: 'Yahya Umar',
      questions: [
        {
          id: 'q1',
          type: 'mcq',
          order: 1,
          difficulty: 'foundation',
          promptEn: 'Count madd counts',
          promptOm: 'Maddii lakkaa\'i',
          maxMarks: 10,
          correctOptionId: 'opt_a', // Should be stripped automatically!
        },
      ],
      validHours: 12,
    });

    expect(JSON.stringify(pkg)).not.toContain('correctOptionId');
    expect(pkg.signature.length).toBeGreaterThan(20);

    const ts1 = '2026-11-24T08:00:00.000Z';
    const h1 = computeAnswerEventHash({
      prevHash: 'GENESIS',
      eventId: 'ev_1',
      seq: 1,
      timestamp: ts1,
      questionId: 'q1',
      response: 'opt_a',
    });

    const cleanSync = verifyAndProcessOfflineSync({
      pkg,
      studentId: 'stu_1',
      idempotencyKey: 'att_exam_1_stu_1',
      events: [
        {
          eventId: 'ev_1',
          seq: 1,
          timestamp: ts1,
          questionId: 'q1',
          response: 'opt_a',
          prevHash: 'GENESIS',
          hash: h1,
        },
      ],
      keysByQuestionId: new Map([
        [
          'q1',
          {
            id: 'q1',
            questionId: 'q1',
            correctOptionId: 'opt_a',
            updatedBy: 'ex1',
            updatedAt: ts1,
          },
        ],
      ]),
    });
    expect(cleanSync.ok).toBe(true);
    expect(cleanSync.status).toBe('marked');
    expect(cleanSync.gradingResult?.rawMarks).toBe(10);

    // Tampered package signature or broken hash chain routes to needs_review cleanly
    const tamperedSync = verifyAndProcessOfflineSync({
      pkg: { ...pkg, signature: 'tampered_deadbeef' },
      studentId: 'stu_1',
      idempotencyKey: 'att_exam_1_stu_1',
      events: [
        {
          eventId: 'ev_1',
          seq: 1,
          timestamp: ts1,
          questionId: 'q1',
          response: 'opt_a',
          prevHash: 'GENESIS',
          hash: 'broken_hash',
        },
      ],
    });
    expect(tamperedSync.ok).toBe(false);
    expect(tamperedSync.status).toBe('needs_review');
    expect(tamperedSync.integrityFlags).toContain('invalid_package_hmac_signature');
    expect(tamperedSync.integrityFlags.some((f) => f.startsWith('event_chain_invalid'))).toBe(true);
  });

  it('validates bounded AI rubric drafts, escapes spreadsheet formulas, and serves examination API routes safely', async () => {
    const { validateAiRubricSuggestion, buildExamExportWorkbookBuffer } = await import(
      '../server/examinations.ts'
    );

    const validAi = validateAiRubricSuggestion({
      rawText: JSON.stringify({
        criterionId: 'tajwiid_madd_qalqalah',
        level: '3',
        evidence: 'Demonstrated Madd Muttasil with one minor hesitation on Qalqalah.',
        confidence: 0.84,
        needsTeacherReview: true,
      }),
      validCriterionIds: ['tajwiid_madd_qalqalah'],
      modelVersion: 'gemini-4-hydrogen',
      promptVersion: 'v1',
      schemaVersion: 'v1',
    });
    expect(validAi.needsTeacherReview).toBe(true);
    expect(validAi.level).toBe('3');

    expect(() =>
      validateAiRubricSuggestion({
        rawText: JSON.stringify({
          criterionId: 'unknown_criterion',
          level: '9',
          evidence: '',
          confidence: 0.5,
          needsTeacherReview: false,
        }),
        validCriterionIds: ['tajwiid_madd_qalqalah'],
        modelVersion: 'gemini-4-hydrogen',
        promptVersion: 'v1',
        schemaVersion: 'v1',
      })
    ).toThrow();

    // Formula injection neutralization + 5 workbook sheets
    const xlsxBuf = buildExamExportWorkbookBuffer({
      blueprint: { titleEn: '=HYPERLINK("http://evil.example","Click")', version: 1 },
      attempts: [
        {
          id: 'att1',
          examId: 'ex1',
          examVersion: 1,
          examTitle: 'Juz 1',
          studentId: 's1',
          studentCode: '+AFQ-2026-000001',
          studentName: '@MaliciousFormula()',
          actorUid: 'u1',
          mode: 'online',
          status: 'marked',
          answers: {},
          autoMarks: 90,
          manualMarks: 0,
          totalMarks: 90,
          maximumMarks: 100,
          percentage: 90,
          gradeBand: 'Mumtaz',
          idempotencyKey: 'k1',
          eventCount: 1,
          integrityFlags: [],
          startedAt: '2026-11-24T00:00:00Z',
          updatedAt: '2026-11-24T00:00:00Z',
        },
      ],
      requestedByName: '-Admin',
      verificationCode: 'AFQ-EXM-TEST1234',
    });
    const parsedWb = XLSX.read(xlsxBuf, { type: 'buffer' });
    expect(parsedWb.SheetNames).toEqual([
      'Summary',
      'Learner',
      'Question Analysis',
      'Hifzi Tajwiid Rubric',
      'Metadata',
    ]);
    const learnerSheet = XLSX.utils.sheet_to_json<Record<string, unknown>>(parsedWb.Sheets.Learner);
    expect(learnerSheet[0]['Student Code']).toBe("'+AFQ-2026-000001");
    expect(learnerSheet[0]['Student Name']).toBe("'@MaliciousFormula()");

    // Verify default unauthenticated API rejection (fail-closed)
    const unauthApp = express();
    unauthApp.use(express.json());
    unauthApp.use('/api/v1', createApiRouter());
    const unauthSrv = unauthApp.listen(0);
    const unauthPort = (unauthSrv.address() as { port: number }).port;
    try {
      const unauthRes = await fetch(
        `http://127.0.0.1:${unauthPort}/api/v1/examinations/offline-package`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }
      );
      expect(unauthRes.status).toBe(401);
    } finally {
      unauthSrv.close();
    }

    // Verify authenticated /api/v1/examinations/* route behavior
    const authApp = express();
    authApp.use(express.json());
    authApp.use(
      '/api/v1',
      createApiRouter({
        authMiddleware: (req, _res, next) => {
          (req as unknown as { user: { uid: string; email: string; role: string } }).user = {
            uid: 'ex1',
            email: 'examiner@alfurqaan.org',
            role: 'examiner',
          };
          next();
        },
      })
    );
    const authSrv = authApp.listen(0);
    const authPort = (authSrv.address() as { port: number }).port;
    try {
      const pkgRes = await fetch(`http://127.0.0.1:${authPort}/api/v1/examinations/offline-package`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          examId: 'ex1',
          studentId: 'stu1',
          questions: [{ id: 'q1', type: 'mcq', maxMarks: 10, promptEn: 'Q', promptOm: 'G' }],
        }),
      });
      expect(pkgRes.status).toBe(200);
      const pkgJson = await pkgRes.json();
      expect(pkgJson.ok).toBe(true);
      expect(pkgJson.package.examId).toBe('ex1');

      const expRes = await fetch(`http://127.0.0.1:${authPort}/api/v1/examinations/reports/export`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ format: 'pdf', blueprint: { titleEn: 'Exam 1' }, attempts: [] }),
      });
      expect(expRes.status).toBe(200);
      expect(expRes.headers.get('content-type')).toContain('application/pdf');
      expect(expRes.headers.get('x-verification-code')).toContain('AFQ-EXM-');
    } finally {
      authSrv.close();
    }
  });

  it('parses Excel, PDF, CSV, and Word Q&A/table exam documents and serves POST /api/v1/examinations/bulk-parse', async () => {
    const { parseDocumentContentToBulkRows } = await import('../src/shared/bulkImport.ts');
    const { parseExamBulkDocumentBuffer } = await import('../server/examinations.ts');
    const { jsPDF } = await import('jspdf');

    // 1. Q&A exam paper extraction + strict key separation
    const qaText = [
      '1. How many counts is Madd Wajib Muttasil?',
      'A) 2 counts',
      'B) 4-5 counts',
      'C) 6 counts',
      'Answer: B',
      'Marks: 5',
      '',
      '2. Recite Surah Al-Mulk verses 1 to 5 with Idgham.',
      'Type: oral',
      'Marks: 20',
    ].join('\n');

    const qaParsed = parseDocumentContentToBulkRows({
      text: qaText,
      targetKind: 'examQuestions',
      fileName: 'tajwiid_exam.docx',
    });
    expect(qaParsed.rows).toHaveLength(2);
    expect(qaParsed.rows[0]['Question Type']).toBe('mcq');
    expect(qaParsed.rows[0]['Correct Answer']).toBe('B');
    expect(qaParsed.rows[1]['Question Type']).toBe('oral');

    const mappedQuestions = validateAndMapBulkRows({
      entity: 'examQuestions',
      rows: qaParsed.rows,
      students: [],
      halaqahs: [],
    });
    expect(mappedQuestions[0].status).toBe('valid');
    const q0 = mappedQuestions[0].payload as {
      questionPayload: Record<string, unknown>;
      keyPayload: Record<string, unknown>;
    };
    const q1 = mappedQuestions[1].payload as {
      questionPayload: Record<string, unknown>;
      keyPayload: Record<string, unknown>;
    };
    expect(String(q0.questionPayload.promptEn)).toContain('Madd Wajib');
    expect('correctOptionId' in q0.questionPayload).toBe(false);
    expect(q0.keyPayload.correctOptionId).toBe('opt_b');
    expect(mappedQuestions[1].status).toBe('valid');
    expect(q1.questionPayload.type).toBe('oral');

    // 2. Real PDF document parsing via parseExamBulkDocumentBuffer
    const pdfDoc = new jsPDF();
    pdfDoc.text('1. Which Surah is known as Qalb al-Quran?', 15, 20);
    pdfDoc.text('A) Al-Baqarah', 15, 30);
    pdfDoc.text('B) Ya-Sin', 15, 40);
    pdfDoc.text('Answer: B', 15, 50);
    pdfDoc.text('Marks: 5', 15, 60);
    const pdfBuf = Buffer.from(pdfDoc.output('arraybuffer'));
    const parsedPdf = await parseExamBulkDocumentBuffer({
      buffer: pdfBuf,
      fileName: 'qiraat_questions.pdf',
      targetKind: 'examQuestions',
    });
    expect(parsedPdf.rows.length).toBeGreaterThanOrEqual(1);
    expect(parsedPdf.rows[0]['Prompt (EN)']).toContain('Qalb al-Quran');

    // 3. Real XLSX + CSV buffer parsing via parseExamBulkDocumentBuffer
    const csvParsed = await parseExamBulkDocumentBuffer({
      buffer: Buffer.from('Type,Prompt (EN),Marks,Option A,Option B,Correct Answer\nmcq,What is Ikhfa?,5,Clear,Concealment,B\n', 'utf8'),
      fileName: 'bank.csv',
      targetKind: 'examQuestions',
    });
    expect(csvParsed.rows).toHaveLength(1);

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ['Student Code', 'Exam Type', 'Juz Tested', 'Total Score'],
        ['AFQ-2026-000001', 'tajweed', 'Juz 30', '88'],
      ]),
      'Exams'
    );
    const parsedXlsx = await parseExamBulkDocumentBuffer({
      buffer: XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer,
      fileName: 'scores.xlsx',
      targetKind: 'exams',
    });
    expect(parsedXlsx.rows).toHaveLength(1);
    expect(parsedXlsx.rows[0]['Total Score']).toBe('88');

    // 4. HTTP endpoint auth guard + authenticated parse
    const unauthApp = express();
    unauthApp.use(express.json());
    unauthApp.use('/api/v1', createApiRouter());
    const unauthSrv = unauthApp.listen(0);
    const unauthPort = (unauthSrv.address() as { port: number }).port;
    try {
      const res401 = await fetch(`http://127.0.0.1:${unauthPort}/api/v1/examinations/bulk-parse`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName: 'test.csv', fileBase64: Buffer.from('a,b\n1,2').toString('base64') }),
      });
      expect(res401.status).toBe(401);
    } finally {
      unauthSrv.close();
    }

    const authApp = express();
    authApp.use(express.json());
    authApp.use(
      '/api/v1',
      createApiRouter({
        authMiddleware: (req, _res, next) => {
          (req as unknown as { user: { uid: string; email: string; role: string } }).user = {
            uid: 'ex1',
            email: 'examiner@alfurqaan.org',
            role: 'examiner',
          };
          next();
        },
      })
    );
    const authSrv = authApp.listen(0);
    const authPort = (authSrv.address() as { port: number }).port;
    try {
      const res200 = await fetch(`http://127.0.0.1:${authPort}/api/v1/examinations/bulk-parse`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: 'questions.pdf',
          targetKind: 'examQuestions',
          fileBase64: pdfBuf.toString('base64'),
        }),
      });
      expect(res200.status).toBe(200);
      const json200 = await res200.json();
      expect(json200.ok).toBe(true);
      expect(json200.parsed.rows.length).toBeGreaterThanOrEqual(1);
    } finally {
      authSrv.close();
    }
  });

  it('parses A-E options, auto-preserves pre-adjusted keys/marks, validates Gemini schema mapping, and checks token & bilingual UI helpers', async () => {
    const { parseDocumentContentToBulkRows, validateAndMapBulkRows } = await import(
      '../src/shared/bulkImport.ts'
    );
    const { mapRowsToExamQuestionsWithGemini, parseExamFileWithXlsxOrPapa } = await import(
      '../src/features/examinations/examImportService.ts'
    );
    const {
      computeExamNavigatorSummary,
      formatBilingualOption,
      getOptionBadgeLetter,
      hasReachedFocusAutoSubmitLimit,
      shouldCountFocusEvent,
      splitBilingualPrompt,
      validateStudentExamTokenDoc,
    } = await import('../src/shared/examPlayerUtils.ts');

    // 1. Q&A document with Option A-E, inline marks "(7.5 marks)", inline "*E." answer & text matching
    const qa5Opts = [
      '1. Which Ayah ends with a silent Meem? (7.5 marks)',
      'A) Option One',
      'B) Option Two',
      'C) Option Three',
      'D) Option Four',
      'E) Option Five (Correct)',
      '',
      '2. Identify the Tajwiid rule for Noon + Ba:',
      'A) Izhar',
      'B) Idgham',
      'C) Iqlab',
      'D) Ikhfa',
      'E) Ghunnah',
      'Answer: Iqlab',
      'Points: 15',
    ].join('\n');

    const parsedDoc = parseDocumentContentToBulkRows({
      text: qa5Opts,
      targetKind: 'examQuestions',
      fileName: 'five_options.docx',
    });
    expect(parsedDoc.rows).toHaveLength(2);
    expect(parsedDoc.rows[0]['Option E']).toBe('Option Five');
    expect(parsedDoc.rows[0]['Correct Answer']).toBe('E');
    expect(parsedDoc.rows[0]['Max Marks']).toBe('7.5');
    expect(parsedDoc.rows[1]['Correct Answer']).toBe('Iqlab');
    expect(parsedDoc.rows[1]['Max Marks']).toBe('15');

    const mapped = validateAndMapBulkRows({
      entity: 'examQuestions',
      rows: parsedDoc.rows,
      students: [],
      halaqahs: [],
    });
    expect(mapped[0].status).toBe('valid');
    const firstPayload = mapped[0].payload as {
      questionPayload: { options: Array<{ id: string }>; maxMarks: number };
      keyPayload: { correctOptionId: string };
    };
    const secondPayload = mapped[1].payload as {
      questionPayload: { options: Array<{ id: string }>; maxMarks: number };
      keyPayload: { correctOptionId: string };
    };
    expect(firstPayload.questionPayload.options).toHaveLength(5);
    expect(firstPayload.questionPayload.options[4].id).toBe('opt_e');
    expect(firstPayload.questionPayload.maxMarks).toBe(7.5);
    expect(firstPayload.keyPayload.correctOptionId).toBe('opt_e');
    expect(secondPayload.keyPayload.correctOptionId).toBe('opt_c');
    expect(secondPayload.questionPayload.maxMarks).toBe(15);

    // 2. examImportService XLSX + PapaParse parsing
    const csvParsed = await parseExamFileWithXlsxOrPapa(
      'Question Type,Prompt (EN),Option A,Option B,Option C,Option D,Option E,Correct Answer,Max Marks\n' +
        'mcq,How many pillars of Iman?,Four,Five,Six,Seven,Eight,C,12\n',
      'pillars.csv'
    );
    expect(csvParsed.rows).toHaveLength(1);
    expect(csvParsed.rows[0]['Option E']).toBe('Eight');

    // 3. Gemini AI mapper client service (mocked fetch -> verifies schema pass-through & fallback)
    const mockFetch = async () =>
      new Response(
        JSON.stringify({
          ok: true,
          mapped: [
            {
              rowIndex: 1,
              questionPayload: {
                type: 'mcq',
                version: 1,
                status: 'approved',
                difficulty: 'foundation',
                promptEn: 'How many pillars of Iman?',
                promptOm: 'Utubaaleen Iimaanaa meeqa?',
                options: [
                  { id: 'opt_a', textEn: 'Four', textOm: 'Afur' },
                  { id: 'opt_b', textEn: 'Five', textOm: 'Shan' },
                  { id: 'opt_c', textEn: 'Six', textOm: 'Jaha' },
                  { id: 'opt_d', textEn: 'Seven', textOm: 'Torba' },
                  { id: 'opt_e', textEn: 'Eight', textOm: 'Saddeet' },
                ],
                maxMarks: 12,
                tags: ['aqiidah'],
              },
              keyPayload: {
                correctOptionId: 'opt_c',
                markerGuidanceEn: 'Six pillars of Iman',
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );

    const aiRes = await mapRowsToExamQuestionsWithGemini({
      rows: csvParsed.rows,
      getAuthToken: async () => 'test-token',
      fetchFn: mockFetch as unknown as typeof fetch,
    });
    expect(aiRes.usedGemini).toBe(true);
    expect(aiRes.items[0].questionPayload.options).toHaveLength(5);
    expect(aiRes.items[0].keyPayload.correctOptionId).toBe('opt_c');
    expect(aiRes.items[0].questionPayload.maxMarks).toBe(12);
    expect('correctOptionId' in aiRes.items[0].questionPayload).toBe(false);

    // Fallback when API fails
    const fallbackRes = await mapRowsToExamQuestionsWithGemini({
      rows: csvParsed.rows,
      getAuthToken: async () => 'test-token',
      fetchFn: (async () =>
        new Response(JSON.stringify({ error: 'Not configured' }), { status: 503 })) as unknown as typeof fetch,
    });
    expect(fallbackRes.usedGemini).toBe(false);
    expect(fallbackRes.items[0].keyPayload.correctOptionId).toBe('opt_c');
    expect(fallbackRes.items[0].questionPayload.maxMarks).toBe(12);

    // 4. Bilingual deduplication (fixes "Ni baati / Ni baati") + Option A-E badges
    const dedupedOpt = formatBilingualOption({
      choice: { id: 'opt_e', textEn: 'Ni baati', textOm: 'ni baati' },
      playerLangMode: 'both',
      uiLang: 'om',
    });
    expect(dedupedOpt.primary).toBe('ni baati');
    expect(dedupedOpt.secondary).toBeUndefined();
    expect(dedupedOpt.singleLine).toBe('ni baati');
    expect(getOptionBadgeLetter('opt_e', 4)).toBe('E');

    const promptSplit = splitBilingualPrompt({
      promptEn: 'What is Madd?',
      promptOm: 'Maddi maali?',
      playerLangMode: 'both',
      uiLang: 'om',
    });
    expect(promptSplit.primary).toBe('Maddi maali?');
    expect(promptSplit.secondary).toBe('What is Madd?');

    // 5. Short-lived student exam token verification
    const nowMs = Date.parse('2026-11-25T10:00:00Z');
    const validTok = validateStudentExamTokenDoc(
      {
        id: 'AFQ-STK-1',
        token: 'AFQ-STK-1',
        examId: 'exam-1',
        studentId: 'stu-1',
        studentCode: 'AFQ-2026-000001',
        studentName: 'Abdurahman',
        expiresAt: '2026-11-25T14:00:00Z',
        used: false,
        revoked: false,
      },
      'exam-1',
      nowMs
    );
    expect(validTok.valid).toBe(true);
    expect(
      validateStudentExamTokenDoc(
        {
          token: 'AFQ-STK-1',
          examId: 'exam-1',
          studentId: 'stu-1',
          expiresAt: '2026-11-25T09:00:00Z',
          revoked: false,
        },
        'exam-1',
        nowMs
      ).valid
    ).toBe(false);
    expect(
      validateStudentExamTokenDoc(
        {
          token: 'AFQ-STK-1',
          examId: 'exam-1',
          studentId: 'stu-1',
          expiresAt: '2026-11-25T14:00:00Z',
          revoked: true,
        },
        'exam-1',
        nowMs
      ).valid
    ).toBe(false);

    // 6. Auth guard on POST /api/v1/examinations/ai-map-questions
    const unauthApp2 = express();
    unauthApp2.use(express.json());
    unauthApp2.use('/api/v1', createApiRouter());
    const srv2 = unauthApp2.listen(0);
    const port2 = (srv2.address() as { port: number }).port;
    try {
      const r401 = await fetch(`http://127.0.0.1:${port2}/api/v1/examinations/ai-map-questions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows: [{ Question: 'Test' }] }),
      });
      expect(r401.status).toBe(401);
    } finally {
      srv2.close();
    }

    // 7. English primary prompt ordering (serif EN primary + OM sans underneath) & anti-cheating helpers
    const enPrimaryPrompt = splitBilingualPrompt({
      promptEn: 'What is Izhar?',
      promptOm: 'Izhaar maali?',
      playerLangMode: 'both',
      primaryLang: 'en',
      uiLang: 'om',
    });
    expect(enPrimaryPrompt.primary).toBe('What is Izhar?');
    expect(enPrimaryPrompt.secondary).toBe('Izhaar maali?');

    // Debounce avoids double-counting simultaneous visibilitychange + blur
    expect(shouldCountFocusEvent(0, 10_000)).toBe(true);
    expect(shouldCountFocusEvent(10_000, 10_200)).toBe(false);
    expect(shouldCountFocusEvent(10_000, 10_600)).toBe(true);

    // Auto-submit threshold at 3 violations
    expect(hasReachedFocusAutoSubmitLimit(0)).toBe(false);
    expect(hasReachedFocusAutoSubmitLimit(2)).toBe(false);
    expect(hasReachedFocusAutoSubmitLimit(3)).toBe(true);

    // Navigator summary breakdown
    const navSummary = computeExamNavigatorSummary({
      questionIds: ['q1', 'q2', 'q3', 'q4'],
      answers: { q1: 'opt_a', q2: ['opt_b'] },
      flaggedQuestionIds: ['q2', 'q3'],
      focusEventsCount: 1,
    });
    expect(navSummary.totalQuestions).toBe(4);
    expect(navSummary.answeredCount).toBe(2);
    expect(navSummary.unansweredCount).toBe(2);
    expect(navSummary.flaggedCount).toBe(2);
    expect(navSummary.completionPct).toBe(50);
    expect(navSummary.focusEventsCount).toBe(1);

    const {
      formatQuestionOrdinal,
      isLowTimeWarningActive,
      buildExamDraftStorageKey,
      buildActiveExamRecoveryKey,
    } = await import('../src/shared/examPlayerUtils.ts');
    expect(formatQuestionOrdinal(0)).toBe('Gaaffii 1ffaa');
    expect(formatQuestionOrdinal(1)).toBe('Gaaffii 2ffaa');
    expect(formatQuestionOrdinal(2)).toBe('Gaaffii 3ffaa');

    // Low time warning below 5 minutes (300s)
    expect(isLowTimeWarningActive(305)).toBe(false);
    expect(isLowTimeWarningActive(300)).toBe(false);
    expect(isLowTimeWarningActive(299)).toBe(true);
    expect(isLowTimeWarningActive(1)).toBe(true);
    expect(isLowTimeWarningActive(0)).toBe(false);

    // LocalStorage draft & active reload recovery keys
    expect(buildExamDraftStorageKey('ex1', 2, 'stu9')).toBe('afq_exam_draft_ex1_2_stu9');
    expect(buildActiveExamRecoveryKey('uid1')).toBe('afq_active_exam_session_uid1');
  });

  it('computes exam analytics trends, subject averages, pass/fail distribution, and audit playback timelines', async () => {
    const { computeExamAnalytics, buildExamAuditTimeline } = await import(
      '../src/shared/examAnalytics.ts'
    );
    type ExamAttemptType = import('../src/shared/types.ts').ExamAttempt;
    type ExamBlueprintType = import('../src/shared/types.ts').ExamBlueprint;
    type ExamQuestionType = import('../src/shared/types.ts').ExamQuestion;

    const blueprints: ExamBlueprintType[] = [
      {
        id: 'bp_tafsir',
        titleEn: 'Tafsiira 1ffaa',
        titleOm: 'Tafsiira 1ffaa',
        subject: 'Tafsiir',
        track: 'full_hifz',
        academicYear: '2026',
        term: 'Term 1',
        status: 'open',
        version: 1,
        timeLimitMinutes: 45,
        offlineEnabled: true,
        randomizeOrder: false,
        showInstantExplanationAfterSubmit: false,
        questionRefs: [],
        totalMarks: 100,
        createdBy: 'ex1',
        createdAt: '2026-11-01T08:00:00Z',
        updatedAt: '2026-11-01T08:00:00Z',
      },
      {
        id: 'bp_tajwid',
        titleEn: 'Tajwiid Final',
        titleOm: 'Tajwiid Xumuraa',
        subject: 'Tajwiid',
        track: 'nazirah_tajweed',
        academicYear: '2026',
        term: 'Term 1',
        status: 'open',
        version: 1,
        timeLimitMinutes: 30,
        offlineEnabled: true,
        randomizeOrder: false,
        showInstantExplanationAfterSubmit: false,
        questionRefs: [],
        totalMarks: 50,
        createdBy: 'ex1',
        createdAt: '2026-11-01T08:00:00Z',
        updatedAt: '2026-11-01T08:00:00Z',
      },
    ];

    const attempts: ExamAttemptType[] = [
      {
        id: 'att_1',
        examId: 'bp_tafsir',
        examVersion: 1,
        examTitle: 'Tafsiira 1ffaa',
        studentId: 'stu_1',
        studentCode: 'AFQ-2026-000001',
        studentName: 'Abdurrahman',
        actorUid: 'u1',
        mode: 'online',
        status: 'marked',
        answers: { q1: 'opt_a', q2: 'opt_b' },
        autoMarks: 80,
        manualMarks: 0,
        totalMarks: 80,
        maximumMarks: 100,
        percentage: 80,
        gradeBand: 'Jayyid Jiddan',
        idempotencyKey: 'att_1',
        receiptCode: 'AFQ-RCP-1',
        integrityFlags: ['focus_events:1'],
        focusEventsCount: 1,
        focusViolationLogs: [
          {
            timestamp: '2026-11-10T09:05:00Z',
            type: 'tab_hidden',
            detail: 'Tab switched away during exam',
          },
        ],
        answerEvents: [
          {
            eventId: 'ev1',
            seq: 1,
            timestamp: '2026-11-10T09:02:00Z',
            questionId: 'q1',
            response: 'opt_a',
            prevHash: 'GENESIS',
            hash: 'h1',
          },
        ],
        startedAt: '2026-11-10T09:00:00Z',
        submittedAt: '2026-11-10T09:20:00Z',
        updatedAt: '2026-11-10T09:20:00Z',
      },
      {
        id: 'att_2',
        examId: 'bp_tafsir',
        examVersion: 1,
        examTitle: 'Tafsiira 1ffaa',
        studentId: 'stu_2',
        studentCode: 'AFQ-2026-000002',
        studentName: 'Fatima',
        actorUid: 'u2',
        mode: 'online',
        status: 'marked',
        answers: { q1: 'opt_b' },
        autoMarks: 40,
        manualMarks: 0,
        totalMarks: 40,
        maximumMarks: 100,
        percentage: 40,
        gradeBand: 'Needs Revision',
        idempotencyKey: 'att_2',
        receiptCode: 'AFQ-RCP-2',
        integrityFlags: ['auto_submitted_tab_switch_limit'],
        focusEventsCount: 3,
        focusViolationLogs: [
          { timestamp: '2026-11-10T09:03:00Z', type: 'window_blur', detail: 'Lost focus 1' },
          { timestamp: '2026-11-10T09:06:00Z', type: 'fullscreen_exit', detail: 'Exited fullscreen' },
          { timestamp: '2026-11-10T09:09:00Z', type: 'tab_hidden', detail: 'Tab switch limit reached' },
        ],
        startedAt: '2026-11-10T09:00:00Z',
        submittedAt: '2026-11-10T09:09:05Z',
        updatedAt: '2026-11-10T09:09:05Z',
      },
      {
        id: 'att_3',
        examId: 'bp_tajwid',
        examVersion: 1,
        examTitle: 'Tajwiid Final',
        studentId: 'stu_1',
        studentCode: 'AFQ-2026-000001',
        studentName: 'Abdurrahman',
        actorUid: 'u1',
        mode: 'online',
        status: 'marked',
        answers: { q1: 'opt_c' },
        autoMarks: 45,
        manualMarks: 0,
        totalMarks: 45,
        maximumMarks: 50,
        percentage: 90,
        gradeBand: 'Mumtaz',
        idempotencyKey: 'att_3',
        integrityFlags: [],
        focusEventsCount: 0,
        startedAt: '2026-11-20T10:00:00Z',
        submittedAt: '2026-11-20T10:15:00Z',
        updatedAt: '2026-11-20T10:15:00Z',
      },
      {
        id: 'att_in_progress',
        examId: 'bp_tajwid',
        examVersion: 1,
        examTitle: 'Tajwiid Final',
        studentId: 'stu_3',
        studentCode: 'AFQ-2026-000003',
        studentName: 'Draft Student',
        actorUid: 'u3',
        mode: 'online',
        status: 'in_progress',
        answers: {},
        autoMarks: 0,
        manualMarks: 0,
        totalMarks: 0,
        maximumMarks: 50,
        percentage: 0,
        gradeBand: 'Pending',
        idempotencyKey: 'att_in_progress',
        integrityFlags: [],
        startedAt: '2026-11-24T08:00:00Z',
        updatedAt: '2026-11-24T08:05:00Z',
      },
    ];

    const analytics = computeExamAnalytics({
      examAttempts: attempts,
      examBlueprints: blueprints,
      exams: [],
      passingPercentage: 50,
      referenceDateMs: Date.parse('2026-11-25T00:00:00Z'),
    });

    expect(analytics.summary.totalSubmissions).toBe(3); // excludes in_progress
    expect(analytics.summary.passedCount).toBe(2);
    expect(analytics.summary.failedCount).toBe(1);
    expect(analytics.summary.passRatePct).toBe(67);
    expect(analytics.summary.averagePercentage).toBe(70);
    expect(analytics.summary.flaggedFocusEventsTotal).toBe(4);
    expect(analytics.summary.flaggedAttemptsCount).toBe(2);
    expect(analytics.availableSubjects).toEqual(['Tafsiir', 'Tajwiid']);

    expect(analytics.performanceTrendSeries).toHaveLength(2);
    expect(analytics.performanceTrendSeries[0].dateKey).toBe('2026-11-10');
    expect(analytics.performanceTrendSeries[0].avgPercentage).toBe(60);
    expect(analytics.performanceTrendSeries[0].topPercentage).toBe(80);
    expect(analytics.performanceTrendSeries[1].dateKey).toBe('2026-11-20');
    expect(analytics.performanceTrendSeries[1].avgPercentage).toBe(90);

    expect(analytics.passFailOverTimeSeries[0]).toMatchObject({
      dateKey: '2026-11-10',
      passed: 1,
      failed: 1,
      total: 2,
    });
    expect(analytics.subjectAverageSeries[0].subject).toBe('Tajwiid');
    expect(analytics.subjectAverageSeries[0].avgMarks).toBe(45);

    // Subject & rolling window filtering
    const tafsirOnly = computeExamAnalytics({
      examAttempts: attempts,
      examBlueprints: blueprints,
      subjectFilter: 'Tafsiir',
      windowDays: 10,
      referenceDateMs: Date.parse('2026-11-25T00:00:00Z'),
    });
    expect(tafsirOnly.summary.totalSubmissions).toBe(0); // 2026-11-10 is >10 days before Nov 25

    // Audit playback timeline reconstruction
    const qMap = new Map<string, ExamQuestionType>([
      [
        'q1',
        {
          id: 'q1',
          bankId: 'b1',
          type: 'mcq',
          version: 1,
          status: 'approved',
          difficulty: 'foundation',
          promptEn: 'What is the meaning of Tafsiir?',
          promptOm: 'Hiikaan Tafsiiraa maali?',
          maxMarks: 10,
          tags: [],
          createdBy: 'ex1',
          createdAt: '2026-11-01T00:00:00Z',
          updatedAt: '2026-11-01T00:00:00Z',
        },
      ],
    ]);

    const playback1 = buildExamAuditTimeline(attempts[0], qMap);
    expect(playback1.durationSeconds).toBe(1200);
    expect(playback1.durationLabel).toBe('20m 0s');
    expect(playback1.totalViolations).toBe(1);
    expect(playback1.autoSubmittedByViolation).toBe(false);
    expect(playback1.events.map((e) => e.kind)).toEqual([
      'session_started',
      'answer_recorded',
      'anti_cheat_violation',
      'session_finished',
    ]);
    expect(playback1.events[1].elapsedLabel).toBe('+02:00');
    expect(playback1.events[2].elapsedLabel).toBe('+05:00');

    const playbackAutoSub = buildExamAuditTimeline(attempts[1], qMap);
    expect(playbackAutoSub.autoSubmittedByViolation).toBe(true);
    expect(playbackAutoSub.totalViolations).toBe(3);
    expect(playbackAutoSub.events[playbackAutoSub.events.length - 1].severity).toBe('critical');
  });

  it('builds student exam performance analytics and generates downloadable PDF reports', async () => {
    const { computeStudentExamPerformanceReport } = await import('../src/shared/examAnalytics.ts');
    const { buildStudentExamPerformancePdfDoc } = await import('../src/lib/pdfReports.ts');
    type ExamAttemptType = import('../src/shared/types.ts').ExamAttempt;
    type ExamBlueprintType = import('../src/shared/types.ts').ExamBlueprint;
    type ExamRecordType = import('../src/shared/types.ts').ExamRecord;

    const blueprints: ExamBlueprintType[] = [
      {
        id: 'bp_1',
        titleEn: 'Tafsiira 1ffaa',
        titleOm: 'Tafsiira 1ffaa',
        subject: 'Tafsiir',
        track: 'full_hifz',
        academicYear: '2026',
        term: 'Term 1',
        status: 'open',
        version: 1,
        timeLimitMinutes: 45,
        offlineEnabled: true,
        randomizeOrder: false,
        showInstantExplanationAfterSubmit: false,
        questionRefs: [],
        totalMarks: 100,
        createdBy: 'ex1',
        createdAt: '2026-11-01T08:00:00Z',
        updatedAt: '2026-11-01T08:00:00Z',
      },
    ];

    const attempts: ExamAttemptType[] = [
      {
        id: 'att_s1_1',
        examId: 'bp_1',
        examVersion: 1,
        examTitle: 'Tafsiira 1ffaa',
        studentId: 'stu_1',
        studentCode: 'AFQ-2026-000001',
        studentName: 'Abdurrahman Ahmad',
        actorUid: 'u1',
        mode: 'online',
        status: 'marked',
        answers: { q1: 'opt_a' },
        autoMarks: 60,
        manualMarks: 0,
        totalMarks: 60,
        maximumMarks: 100,
        percentage: 60,
        gradeBand: 'Jayyid',
        idempotencyKey: 'att_s1_1',
        integrityFlags: ['focus_events:1'],
        focusEventsCount: 1,
        startedAt: '2026-11-05T09:00:00Z',
        submittedAt: '2026-11-05T09:20:00Z',
        updatedAt: '2026-11-05T09:20:00Z',
      },
      {
        id: 'att_other',
        examId: 'bp_1',
        examVersion: 1,
        examTitle: 'Tafsiira 1ffaa',
        studentId: 'stu_99',
        studentCode: 'AFQ-2026-000099',
        studentName: 'Other Student',
        actorUid: 'u99',
        mode: 'online',
        status: 'marked',
        answers: {},
        autoMarks: 30,
        manualMarks: 0,
        totalMarks: 30,
        maximumMarks: 100,
        percentage: 30,
        gradeBand: 'Needs Revision',
        idempotencyKey: 'att_other',
        integrityFlags: [],
        focusEventsCount: 0,
        startedAt: '2026-11-05T09:00:00Z',
        submittedAt: '2026-11-05T09:10:00Z',
        updatedAt: '2026-11-05T09:10:00Z',
      },
    ];

    const termExams: ExamRecordType[] = [
      {
        id: 'ex_s1_2',
        studentId: 'stu_1',
        studentName: 'Abdurrahman Ahmad',
        studentCode: 'AFQ-2026-000001',
        examDate: '2026-11-18',
        examType: 'tajweed',
        subject: 'Tajwiid',
        juzTested: 'Juz 30',
        totalScore: 90,
        maximumScore: 100,
        grade: 'Mumtaz',
        examinerId: 'ex1',
        examinerName: 'Ustaaz Khadiir',
        approvalStatus: 'published',
        createdAt: '2026-11-18T10:00:00Z',
      },
    ];

    const report = computeStudentExamPerformanceReport({
      student: { id: 'stu_1', code: 'AFQ-2026-000001', fullName: 'Abdurrahman Ahmad' },
      examAttempts: attempts,
      examBlueprints: blueprints,
      exams: termExams,
      passingPercentage: 50,
    });

    expect(report.summary.totalExams).toBe(2);
    expect(report.summary.averagePercentage).toBe(75);
    expect(report.summary.highestPercentage).toBe(90);
    expect(report.summary.lowestPercentage).toBe(60);
    expect(report.summary.passRatePct).toBe(100);
    expect(report.summary.totalFocusEvents).toBe(1);
    expect(report.summary.trendDirection).toBe('improving');
    expect(report.summary.trendDeltaPct).toBe(30);
    expect(report.analytics.subjectAverageSeries).toHaveLength(2);
    expect(report.attemptHistory[0].examTitle).toContain('tajweed');

    const pdfOut = await buildStudentExamPerformancePdfDoc({
      student: {
        id: 'stu_1',
        code: 'AFQ-2026-000001',
        fullName: 'Abdurrahman Ahmad',
        track: 'full_hifz',
        guardianName: 'Ahmad Ali',
        guardianPhone: '+251911223344',
        status: 'active',
      },
      examAttempts: attempts,
      examBlueprints: blueprints,
      exams: termExams,
      passingPercentage: 50,
    });

    expect(pdfOut.fileName).toContain('alfurqaan-exam-analytics-AFQ-2026-000001');
    expect(pdfOut.verificationCode).toContain('AFQ-EXM-');
    const pdfBytes = new Uint8Array(pdfOut.doc.output('arraybuffer'));
    const headerStr = Buffer.from(pdfBytes.slice(0, 5)).toString('ascii');
    expect(headerStr).toBe('%PDF-');
    expect(pdfBytes.byteLength).toBeGreaterThan(1500);
  });

  it('builds QR verification URLs, safe archivedReport payloads, and Halaqah bulk/certificate/transcript PDFs', async () => {
    const {
      buildVerificationUrl,
      extractVerifyTokenFromUrl,
      buildArchivedReportPayload,
      ARCHIVE_PDF_DATA_URL_MAX_CHARS,
    } = await import('../src/lib/reportArchiveService.ts');
    const {
      buildHalaqahBulkExamReportsPdfDoc,
      buildStudentCertificatePdfDoc,
      buildStudentTranscriptPdfDoc,
    } = await import('../src/lib/pdfReports.ts');
    const { resolveNavTarget } = await import('../src/shared/types.ts');

    const url = buildVerificationUrl('AFQCERT12345678', 'https://markaz.example.com/');
    expect(url).toBe('https://markaz.example.com/?verifyToken=AFQCERT12345678');
    expect(extractVerifyTokenFromUrl('?foo=1&verifyToken=AFQCERT12345678')).toBe('AFQCERT12345678');

    expect(resolveNavTarget('archived_reports')).toEqual({
      hub: 'management_hub',
      subTab: 'archived_reports',
    });

    const oversizedPdf = 'data:application/pdf;base64,' + 'A'.repeat(ARCHIVE_PDF_DATA_URL_MAX_CHARS + 50);
    const archivedTooLarge = buildArchivedReportPayload({
      reportType: 'certificate',
      title: 'Graduation Certificate',
      studentId: 'stu_1',
      studentCode: 'AFQ-2026-000001',
      studentName: 'Abdurrahman Ahmad',
      track: 'full_hifz',
      halaqahId: 'hlq_1',
      halaqahGroup: 'Halaqah Abu Bakr',
      verificationToken: 'AFQCERT1234567890',
      certificateNo: 'AFQ-CERT-2026-000001',
      totalJuzCompleted: 30,
      generatedByUid: 'dir_1',
      generatedByName: 'Ustaaz Director',
      generatedByRole: 'director',
      fileName: 'cert.pdf',
      pdfDataUrl: oversizedPdf,
    });
    expect(archivedTooLarge.archiveDocPayload.pdfDataUrl).toBeUndefined();
    expect(archivedTooLarge.publicSummaryPayload?.documentType).toBe('certificate');
    expect(archivedTooLarge.publicSummaryPayload?.studentInitials).toBe('A. A.');

    const smallPdf = 'data:application/pdf;base64,JVBERi0xLjQK';
    const archivedSmall = buildArchivedReportPayload({
      reportType: 'transcript',
      title: 'Official Transcript',
      studentId: 'stu_1',
      studentCode: 'AFQ-2026-000001',
      studentName: 'Abdurrahman Ahmad',
      track: 'full_hifz',
      verificationToken: 'AFQTRNS1234567890',
      totalJuzCompleted: 18,
      scoreSummary: '91/100 (Mumtaz)',
      generatedByUid: 'reg_1',
      generatedByName: 'Registrar',
      generatedByRole: 'registrar',
      fileName: 'transcript.pdf',
      pdfDataUrl: smallPdf,
    });

    expect(archivedSmall.archiveDocPayload.pdfDataUrl).toBe(smallPdf);
    expect(archivedSmall.publicSummaryPayload?.documentType).toBe('transcript');
    expect(archivedSmall.publicSummaryPayload?.scoreSummary).toBe('91/100 (Mumtaz)');

    const bulkPdf = await buildHalaqahBulkExamReportsPdfDoc({
      halaqahName: 'Halaqah Abu Bakr',
      muallimName: 'Ustaaz Abdulhakiim',
      students: [
        { id: 'stu_1', code: 'AFQ-2026-000001', fullName: 'Abdurrahman Ahmad' },
        { id: 'stu_2', code: 'AFQ-2026-000002', fullName: 'Amina Hassan' },
      ],
      examAttempts: [],
      examBlueprints: [],
      exams: [],
      passingPercentage: 50,
    });
    expect(bulkPdf.studentReports).toHaveLength(2);
    expect(bulkPdf.verificationCode).toContain('AFQ-HLQ-');
    const bulkHeader = Buffer.from(
      new Uint8Array(bulkPdf.doc.output('arraybuffer')).slice(0, 5)
    ).toString('ascii');
    expect(bulkHeader).toBe('%PDF-');

    const certPdf = await buildStudentCertificatePdfDoc({
      certificate: {
        id: 'cert_1',
        certificateNo: 'AFQ-CERT-2026-000001',
        studentId: 'stu_1',
        studentName: 'Abdurrahman Ahmad',
        studentCode: 'AFQ-2026-000001',
        graduationBatch: '2026',
        track: 'full_hifz',
        totalJuzCompleted: 30,
        finalGrade: 'Mumtaz',
        issuedAt: '2026-11-27',
        verificationToken: 'AFQCERT1234567890',
        status: 'active',
        approvedBy: 'Ustaz Khedir Hamza',
      },
    });
    expect(certPdf.fileName).toContain('AFQ-CERT-2026-000001');
    expect(certPdf.pdfDataUrl.startsWith('data:application/pdf')).toBe(true);

    const transcriptPdf = await buildStudentTranscriptPdfDoc({
      student: {
        id: 'stu_1',
        code: 'AFQ-2026-000001',
        fullName: 'Abdurrahman Ahmad',
        gender: 'male',
        dob: '2012-01-01',
        age: 14,
        track: 'full_hifz',
        halaqahId: 'hlq_1',
        halaqahGroup: 'Halaqah Abu Bakr',
        juzLevel: 18,
        currentSurah: 'Al-Kahf',
        status: 'active',
        guardianIds: [],
        guardianName: 'Ahmad Ali',
        guardianPhone: '+251911223344',
        address: 'Chiro',
        sponsorshipEligible: false,
        enrollmentDate: '2025-09-01',
        admissionSource: 'walk_in',
        notes: '',
        institutionId: 'al-furqaan-chiro',
        createdBy: 'reg_1',
        createdAt: '2025-09-01T00:00:00Z',
        updatedAt: '2025-09-01T00:00:00Z',
      },
      transcript: {
        juzCompleted: 18,
        juzCompletionPct: 60,
        totalHifzSessions: 12,
        totalSabaqPages: 24,
        mumtazCount: 4,
        examCount: 2,
        presentDays: 28,
        absentDays: 2,
        lateDays: 0,
        excusedDays: 0,
        attendanceRate: 93,
        averageExamScore: 91,
        overallGrade: 'Mumtaz',
        examRows: [],
        recentHifzRows: [],
      },
      verificationToken: 'AFQTRNS1234567890',
    });
    expect(transcriptPdf.verificationToken).toBe('AFQTRNS1234567890');
    expect(transcriptPdf.pdfDataUrl.startsWith('data:application/pdf')).toBe(true);
  });

  it('exposes the minimized 5-category HTML-aligned bilingual hierarchy with strict RBAC filtering and zero orphaned hubs', async () => {
    const {
      PRIMARY_MENU_TREE,
      filterMenuTreeForRole,
      formatMenuGroupLabel,
      formatSubMenuLabel,
    } = await import('../src/shared/navigationSchema.ts');
    const { ROLE_NAV_ACCESS } = await import('../src/shared/types.ts');

    // Exact 5 primary menu categories in strict order 1..5 matching the HTML portal
    expect(PRIMARY_MENU_TREE).toHaveLength(5);
    expect(PRIMARY_MENU_TREE.map((g) => g.order)).toEqual([1, 2, 3, 4, 5]);
    expect(PRIMARY_MENU_TREE.map((g) => g.labelEn)).toEqual([
      '1. Overview & AI Insights',
      '2. Academics & Hifz',
      '3. People & Engagement',
      '4. Finance & Integrations',
      '5. Multi-Tenancy & Privacy',
    ]);

    const totalSubmenus = PRIMARY_MENU_TREE.reduce((acc, g) => acc + g.submenus.length, 0);
    expect(totalSubmenus).toBe(27);

    const validHubs = new Set([
      'dashboard',
      'academics',
      'examinations',
      'finance_care',
      'management_hub',
      'settings_audit',
      'guardian_portal',
    ]);

    for (const group of PRIMARY_MENU_TREE) {
      expect(group.allowedRoles.length).toBeGreaterThan(0);
      expect(formatMenuGroupLabel(group, 'om').trim().length).toBeGreaterThan(0);
      expect(formatMenuGroupLabel(group, 'en').trim().length).toBeGreaterThan(0);
      expect(formatMenuGroupLabel(group, 'ar').trim().length).toBeGreaterThan(0);
      for (const sub of group.submenus) {
        expect(validHubs.has(sub.hub)).toBe(true);
        expect(formatSubMenuLabel(sub, 'om').trim().length).toBeGreaterThan(0);
        expect(formatSubMenuLabel(sub, 'en').trim().length).toBeGreaterThan(0);
        expect(formatSubMenuLabel(sub, 'ar').trim().length).toBeGreaterThan(0);
      }
    }

    // Preserve legacy ROLE_NAV_ACCESS < 7 items rule
    for (const navList of Object.values(ROLE_NAV_ACCESS)) {
      expect(navList.length).toBeLessThan(7);
    }

    // RBAC checks
    const superAdminTree = filterMenuTreeForRole('super_admin');
    expect(superAdminTree).toHaveLength(5);

    const guardianTree = filterMenuTreeForRole('guardian');
    expect(guardianTree.some((g) => g.id === 'menu_system')).toBe(false);
    expect(guardianTree.some((g) => g.id === 'menu_overview')).toBe(false);
    expect(
      guardianTree.some((g) => g.submenus.some((s) => s.id === 'por_parent_dash'))
    ).toBe(true);

    const librarianTree = filterMenuTreeForRole('librarian');
    expect(
      librarianTree.some((g) => g.submenus.some((s) => s.id === 'lib_inv'))
    ).toBe(true);
    expect(librarianTree.some((g) => g.id === 'menu_system')).toBe(false);

    // Search filtering across Oromo / English / Arabic labels
    const searchHifz = filterMenuTreeForRole('super_admin', 'Hifz');
    expect(searchHifz.length).toBeGreaterThan(0);
    expect(searchHifz.every((g) => g.submenus.length > 0)).toBe(true);

    const searchLibrary = filterMenuTreeForRole('librarian', 'Kitaabaa');
    expect(searchLibrary.some((g) => g.id === 'menu_finance_pdf')).toBe(true);
  });

  it('parses and maps all 8 Al-Furqaan Afaan Oromoo CSV templates with duplicate detection and symbol columns', () => {
    const mockBranch: BranchDepartment = {
      id: 'br_1',
      code: 'DM-01',
      name: 'Damee Chiro Idilee',
      programType: 'Full Hifz',
      semesterOrYear: '2026 / Semester 1',
      studentLimit: 150,
      teacherLimit: 12,
      status: 'active',
      createdAt: '2026-01-01T00:00:00Z',
    };
    const mockStaff: StaffMember = {
      id: 'stf_doc_1',
      staffCode: 'STF-0001',
      fullName: 'Ustaaz Khadiir Hamzaa',
      role: 'muallim',
      phone: '+251911001122',
      qualification: 'Haafiz & Ijaazah',
      employmentStatus: 'active',
      contractType: 'full_time',
      assignedHalaqahIds: [],
      joinDate: '2025-09-01',
      branchCode: 'DM-01',
      active: true,
      createdAt: '2025-09-01T00:00:00Z',
    };
    const mockSubject: SubjectCourse = {
      id: 'sub_doc_1',
      subjectCode: 'BRN-001',
      branchCode: 'DM-01',
      name: 'Hifzii Qur’aanaa',
      semester: 'Semester 1',
      hoursPerWeek: 15,
      teacherId: 'stf_doc_1',
      teacherName: 'Ustaaz Khadiir Hamzaa',
      assessmentType: 'Oral',
      scoreWeightPct: 100,
      createdAt: '2026-01-01T00:00:00Z',
    };
    const existingStudent: Student = {
      id: 'stu_1',
      code: 'AFQ-2026-000001',
      externalStudentId: 'EXT-101',
      branchCode: 'DM-01',
      fullName: 'Abdurahman Yusuf',
      dob: '2013-01-01',
      age: 13,
      gender: 'male',
      guardianIds: [],
      guardianName: 'Yusuf Hassan',
      guardianPhone: '+251911223344',
      address: 'Chiro',
      track: 'full_hifz',
      currentSurah: 'Al-Baqarah',
      juzLevel: 5,
      halaqahId: 'hlq_1',
      halaqahGroup: 'Halaqah Abu Bakr',
      status: 'active',
      sponsorshipEligible: false,
      enrollmentDate: '2026-01-01',
      admissionSource: 'direct_registration',
      institutionId: 'al-furqaan-chiro',
      createdBy: 'reg_1',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };

    // 1. Dameelee (Branches)
    const branchCsv = parseCsvText(
      [
        'Koodii,Maqaa Damee,Gosa Sagantaa,Semester/Waggaa,Daangaa Barattootaa,Daangaa Barsiisotaa,Haala,Yaada',
        'DM-02,Damee Al-Hayat,Nazirah & Tajweed,2026 / Sem 1,120,8,Active,Weekend wing',
      ].join('\n'),
      'Dameelee.csv'
    );
    const branchMapped = validateAndMapBulkRows({
      entity: 'branches',
      rows: branchCsv.rows,
      students: [existingStudent],
      halaqahs: [],
      branches: [mockBranch],
    });
    expect(branchMapped).toHaveLength(1);
    expect(branchMapped[0].status).toBe('valid');
    expect(branchMapped[0].payload?.code).toBe('DM-02');
    expect(branchMapped[0].payload?.studentLimit).toBe(120);

    // 2. Barnoota (Subjects)
    const subjectCsv = parseCsvText(
      [
        "ID,Koodii Damee,Maqaa Barnootaa,Semester,Sa'aatii/Torban,Barsiisaa ID,Gosa Madaallii,Ulfaatina Qabxii,Kaayyoo,Yaada",
        'BRN-002,DM-01,Tajwiida Qur’aanaa,Semester 1,6,STF-0001,Qormaata Afaanii,100,Makharij sirreessuu,Core course',
      ].join('\n'),
      'Barnoota.csv'
    );
    const subjectMapped = validateAndMapBulkRows({
      entity: 'subjects',
      rows: subjectCsv.rows,
      students: [existingStudent],
      halaqahs: [],
      staff: [mockStaff],
      subjects: [mockSubject],
    });
    expect(subjectMapped[0].status).toBe('valid');
    expect(subjectMapped[0].payload?.subjectCode).toBe('BRN-002');
    expect(subjectMapped[0].payload?.teacherName).toBe('Ustaaz Khadiir Hamzaa');

    // 3. Al_Furqaan & Barattoota (Students + Duplicate Maqaa)
    const studentCsv = parseCsvText(
      [
        'ID Barataa,Koodii Damee,Maqaa Guutuu,Saala,Umrii,Bilbila,Guyyaa Galmee,Kutaa/Level,Semester,Haala Barnootaa,Nama Quunnamuu,Bilbila Nama Quunnamuu,Yaada,Guyyaa Haaromsaa,Duplicate Maqaa',
        'EXT-202,DM-01,Halima Umar,Dubara,12,+251933445566,2026-09-01,Kutaa 2,Semester 1,Barachaa Jira,Umar Hasan,+251944556677,Galmee haaraa,2027-09-01,',
        'EXT-203,DM-01,Abdurahman Yusuf,Dhiira,14,+251955667788,2026-09-01,Kutaa 3,Semester 1,Barachaa Jira,,,,2027-09-01,YES',
      ].join('\n'),
      'Barattoota.csv'
    );
    const studentMapped = validateAndMapBulkRows({
      entity: 'students',
      rows: studentCsv.rows,
      students: [existingStudent],
      halaqahs: [],
    });
    expect(studentMapped).toHaveLength(2);
    expect(studentMapped[0].status).toBe('valid');
    expect(studentMapped[0].payload?.gender).toBe('female');
    expect(studentMapped[0].payload?.externalStudentId).toBe('EXT-202');
    expect(studentMapped[0].payload?.branchCode).toBe('DM-01');
    expect(studentMapped[1].status).toBe('valid');
    expect(studentMapped[1].warnings.some((w) => w.includes('Duplicate Maqaa'))).toBe(true);
    expect(studentMapped[1].payload?.guardianName).toBe('Parent / Guardian');

    // 4. Barsiisota (Staff with trailing empty columns & Duplicate Maqaa)
    const staffCsv = parseCsvText(
      [
        'ID Barsiisaa,Koodii Damee,Maqaa Guutuu,Bilbila,Gosa Hojii,Barnoota Kennu,Sadarkaa,Guyyaa Ramaddii,Haala,Attendance %,Qabxii Madaallii,Yaada,,,Duplicate Maqaa',
        'STF-0002,DM-01,Ustaaz Abdullaahi Muhammad,+251911889900,Muallim,Fiqhi & Tafsiir,Ijaazah,2026-09-01,Active,97,94,Lead instructor,,,',
      ].join('\n'),
      'Barsiisota.csv'
    );
    const staffMapped = validateAndMapBulkRows({
      entity: 'staff',
      rows: staffCsv.rows,
      students: [existingStudent],
      halaqahs: [],
      staff: [mockStaff],
    });
    expect(staffMapped[0].status).toBe('valid');
    expect(staffMapped[0].payload?.staffCode).toBe('STF-0002');
    expect(staffMapped[0].payload?.attendancePct).toBe(97);
    expect(staffMapped[0].payload?.evaluationScore).toBe(94);

    // 5. Hordoffii (Attendance Argame / Hafee + decorative arrow column)
    const attCsv = parseCsvText(
      [
        'ID,Koodii Damee,ID Barataa,Guyyaa,Barnoota/Session,Argame,Hafee,Sababa,➜  ATTENDANCE GALCHI — FORM',
        'ATT-10,DM-01,EXT-101,2026-11-28,Morning,1,,',
        'ATT-11,DM-01,AFQ-2026-000001,2026-11-28,Afternoon,,1,Dhukkuba,',
      ].join('\n'),
      'Hordoffii.csv'
    );
    const attMapped = validateAndMapBulkRows({
      entity: 'attendance',
      rows: attCsv.rows,
      students: [existingStudent],
      halaqahs: [],
    });
    expect(attMapped[0].status).toBe('valid');
    expect(attMapped[0].payload?.status).toBe('Present');
    expect(attMapped[0].payload?.externalRecordId).toBe('ATT-10');
    expect(attMapped[1].status).toBe('valid');
    expect(attMapped[1].payload?.status).toBe('Absent');
    expect(attMapped[1].payload?.reason).toBe('Dhukkuba');

    // 6. Madaallii Barsiisaa (Teacher Evaluation auto-total when Qabxii Waliigalaa omitted)
    const evalCsv = parseCsvText(
      [
        "ID,Koodii Damee,ID Barsiisaa,Guyyaa,Qophii Barnootaa,Sirna Barsiisuu,Hordoffii Barattootaa,Yeroo Eeguu,Qabxii Waliigalaa,Nama Madaale,Tarkaanfii Fooyya'aa,Yaada",
        'EVL-01,DM-01,STF-0001,2026-11-28,24,23,22,25,,Director Office,Keep going,Excellent',
      ].join('\n'),
      'Madaallii_Barsiisaa.csv'
    );
    const evalMapped = validateAndMapBulkRows({
      entity: 'teacherEvaluations',
      rows: evalCsv.rows,
      students: [],
      halaqahs: [],
      staff: [mockStaff],
    });
    expect(evalMapped[0].status).toBe('valid');
    expect(evalMapped[0].payload?.totalScore).toBe(94);
    expect(evalMapped[0].payload?.staffName).toBe('Ustaaz Khadiir Hamzaa');

    // 7. Qabxii (Exams with literal '%' column)
    const examCsv = parseCsvText(
      [
        'ID Qabxii,Koodii Damee,ID Barataa,ID Barnootaa,Semester,Qormaata,Qabxii,%,Grade,Guyyaa,Barsiisaa ID,Yaada',
        'QBX-10,DM-01,EXT-101,BRN-001,Semester 1,Qormaata Hifzii,91,91.5,,2026-11-28,STF-0001,Very fluent',
      ].join('\n'),
      'Qabxii.csv'
    );
    const examMapped = validateAndMapBulkRows({
      entity: 'exams',
      rows: examCsv.rows,
      students: [existingStudent],
      halaqahs: [],
      subjects: [mockSubject],
    });
    expect(examMapped[0].status).toBe('valid');
    expect(examMapped[0].payload?.percentage).toBe(91.5);
    expect(examMapped[0].payload?.grade).toBe('Mumtaz');
    expect(examMapped[0].payload?.subject).toBe('Hifzii Qur’aanaa');

    // Verify Oromo template definitions exist on BULK_TEMPLATES
    expect(BULK_TEMPLATES.students.oromoColumns).toContain('ID Barataa');
    expect(BULK_TEMPLATES.attendance.oromoColumns).toContain('Argame');
    expect(BULK_TEMPLATES.exams.oromoColumns).toContain('%');
  });

  it('sanitizes AI aggregates strictly, generates high-entropy verification tokens, and provides submenu descriptions & breadcrumbs', async () => {
    const { sanitizeAggregateInput } = await import('../server/routes.ts');
    const { generateVerificationToken } = await import('../src/lib/markazDb.ts');
    const {
      PRIMARY_MENU_TREE,
      buildBreadcrumbTrail,
      formatSubMenuDescription,
    } = await import('../src/shared/navigationSchema.ts');

    const sanitized = sanitizeAggregateInput({
      totalActiveStudents: 148,
      monthlyOverallAbsenceRate: 4.5,
      period: '2026-11 user@example.com +251911223344',
      guardianPhone: '+251911223344',
      fullName: 'Secret Student Name',
      email: 'student@example.com',
      unknownNested: { secret: 'leak' },
    });
    expect(sanitized.totalActiveStudents).toBe(148);
    expect(sanitized.monthlyOverallAbsenceRate).toBe(4.5);
    expect(sanitized.period).toContain('[EMAIL-MASKED]');
    expect(sanitized.period).toContain('[PHONE-MASKED]');
    expect(sanitized.guardianPhone).toBeUndefined();
    expect(sanitized.fullName).toBeUndefined();
    expect(sanitized.email).toBeUndefined();
    expect(sanitized.unknownNested).toBeUndefined();

    const tok1 = generateVerificationToken();
    const tok2 = generateVerificationToken();
    expect(tok1.length).toBeGreaterThanOrEqual(24);
    expect(tok1.startsWith('AFQV')).toBe(true);
    expect(tok1).not.toBe(tok2);

    // Every submenu item across all 5 categories has non-empty OM, EN, and AR tooltip descriptions
    for (const group of PRIMARY_MENU_TREE) {
      for (const sub of group.submenus) {
        expect(formatSubMenuDescription(group, sub, 'om').length).toBeGreaterThan(10);
        expect(formatSubMenuDescription(group, sub, 'en').length).toBeGreaterThan(10);
        expect(formatSubMenuDescription(group, sub, 'ar').length).toBeGreaterThan(10);
      }
    }

    // Breadcrumb trail reflects full hierarchy without duplicating Overview root
    const attTrail = buildBreadcrumbTrail({
      activeMenuId: 'menu_academics',
      activeSubMenuId: 'att_daily',
      activeNav: 'academics',
      lang: 'en',
      role: 'super_admin',
    });
    expect(attTrail.map((s) => s.label)).toEqual([
      '1. Overview & AI Insights',
      '2. Academics & Hifz',
      'Daily Attendance',
    ]);
    expect(attTrail[2].isCurrent).toBe(true);
    expect(attTrail[0].isCurrent).toBe(false);

    const dashTrail = buildBreadcrumbTrail({
      activeMenuId: 'menu_overview',
      activeSubMenuId: 'dash_overview',
      activeNav: 'dashboard',
      lang: 'om',
      role: 'director',
    });
    expect(dashTrail.map((s) => s.label)).toEqual([
      '1. Walii Galaa & AI',
      'Cuunfaa Walii Galaa',
    ]);

    const guardianTrail = buildBreadcrumbTrail({
      activeMenuId: 'menu_academics',
      activeSubMenuId: 'exam_report_cards',
      activeNav: 'examinations',
      lang: 'en',
      role: 'guardian',
    });
    expect(guardianTrail.map((s) => s.label)).toEqual([
      '2. Academics & Hifz',
      'Gradebook & Report Card',
    ]);
  });

  it('provides official 13 Sagantaalee Barnootaa, 25 Barsiisoota/Ustaazoota, dynamic detail breadcrumbs, dashboard summary cards, and staff directory filtering', async () => {
    const {
      OFFICIAL_ALFURQAAN_PROGRAMS,
      OFFICIAL_ALFURQAAN_TEACHERS,
      normalizeGeneralProfileWithOfficialLists,
      DEFAULT_INSTITUTION_SETTINGS,
    } = await import('../src/lib/markazDb.ts');
    const {
      buildBreadcrumbTrail,
      resolveMenuForSubTab,
    } = await import('../src/shared/navigationSchema.ts');

    expect(OFFICIAL_ALFURQAAN_PROGRAMS.map((p) => p.title)).toEqual([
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
    ]);

    expect(OFFICIAL_ALFURQAAN_TEACHERS.map((u) => u.teacherName)).toEqual([
      'Aadil Md',
      'Abdulhakim Ahmad Abdurahman',
      'Abdulmanan Mahmud Umar',
      'Aliyi Ahmad Umar',
      'Ammaar Ibrahim Hasan',
      'Fahmii Ahmad Jamal',
      'Farhaan Ahmad Hashim',
      'Hassan Hussen Ahmad',
      'Huzeeyfaa Aadam Hasan',
      'Ibsaa Mdnuur',
      'Ilyas Ahmad Arabuu',
      'Jafar Abdallah Musa',
      'Jamal Abdulle Adam',
      'Kaalid Qaasim',
      'Kadir Hamza Siyum',
      'Lammi Misbaah Aadem',
      'Mahdii Nuure Ahmad',
      'Nasir Yuusuf Hasan',
      'Nuuree Ahmadin Muumme',
      'Ramadan Usman Ahmad',
      'Rayyaan Md',
      'Riyaad Misbaah Ibrahim',
      'Salman Abdu Laxif',
      'Tamaam Aliyi Haajii',
      'Yahyaa Zeeyni Bushraa',
    ]);

    // Legacy 3-program / 5-teacher doc upgrades cleanly while preserving custom announcements
    const normalized = normalizeGeneralProfileWithOfficialLists({
      programs: [
        { id: 'prog-quran-ijaan', numberLabel: '1', title: 'Old' },
        { id: 'prog-quran-hifz', numberLabel: '2', title: 'Old 2' },
      ],
      teachers: [
        { id: 'tch-acad-1', group: 'academy', numberLabel: '1', teacherName: 'Legacy', subjectAndSchedule: 'All' },
      ],
      announcements: [
        { id: 'ann-custom', title: 'Custom Notice', body: 'Kept safely', publishedAt: '2026-11-30' },
      ],
    });
    expect(normalized.programs).toHaveLength(13);
    expect(normalized.teachers).toHaveLength(25);
    expect(normalized.announcements[0].id).toBe('ann-custom');

    // Basic Institution Settings include editable contact & leadership defaults
    expect(DEFAULT_INSTITUTION_SETTINGS.directorName).toBe('Ustaaz Kadir Hamza Siyum');
    expect(DEFAULT_INSTITUTION_SETTINGS.contactPhone).toBe('+251935097339');

    // Multi-level breadcrumb with detailLabel + resolveMenuForSubTab
    const resolvedStaffDir = resolveMenuForSubTab('management_hub', 'staff_directory', 'super_admin');
    expect(resolvedStaffDir).toEqual({ menuId: 'menu_people', subItemId: 'staff_dir' });

    const detailTrail = buildBreadcrumbTrail({
      activeMenuId: 'menu_people',
      activeSubMenuId: 'staff_dir',
      activeNav: 'management_hub',
      activeSubTab: 'staff_directory',
      detailLabel: 'Staff Directory',
      lang: 'en',
      role: 'super_admin',
    });
    expect(detailTrail.map((s) => s.label)).toEqual([
      '1. Overview & AI Insights',
      '3. People & Engagement',
      'Staff Directory & HR',
      'Staff Directory',
    ]);
    expect(detailTrail[3].isCurrent).toBe(true);

    // Dashboard summary cards calculation (excludes cancelled dates)
    const summary = computeDashboardSummaryCards(
      [
        { status: 'active' },
        { status: 'active' },
        { status: 'graduated' },
        { status: 'withdrawn' },
      ],
      [
        { active: true, capacity: 25 },
        { active: true, capacity: 30 },
        { active: false, capacity: 20 },
      ],
      [
        { recordType: 'student', date: '2026-11-30', status: 'Present' },
        { recordType: 'student', date: '2026-11-30', status: 'Late' },
        { recordType: 'student', date: '2026-11-30', status: 'Absent' },
        { recordType: 'staff', date: '2026-11-30', status: 'Present' },
        { recordType: 'student', date: '2026-11-29', status: 'Absent', isCancelledDay: true },
      ],
      '2026-11-30',
      []
    );
    expect(summary.totalStudentsEnrolled).toBe(4);
    expect(summary.activeStudentsCount).toBe(2);
    expect(summary.graduatedStudentsCount).toBe(1);
    expect(summary.activeHalaqahs).toBe(2);
    expect(summary.totalHalaqahCapacity).toBe(55);
    expect(summary.attendanceTodayPresent).toBe(2);
    expect(summary.attendanceTodayTotal).toBe(3);
    expect(summary.attendanceTodayRate).toBe(67);

    // Staff directory search filter by name & role
    const sampleStaff = [
      { fullName: 'Kadir Hamza Siyum', role: 'director', staffCode: 'TC-001, TC-025, TC-028', phone: '935097339', teachingSubjects: 'Hifzii, Tajwiidaa, Siiraa, Fiqhii' },
      { fullName: 'Aadil Md', role: 'muallim', staffCode: 'TC-015', phone: '940769139', teachingSubjects: 'Siiraa' },
      { fullName: 'Yahyaa Zeeyni Bushraa', role: 'muallim', staffCode: 'TC-021', phone: '915881541', teachingSubjects: 'Buluugaa fi Riyaadaa' },
    ];
    expect(filterStaffDirectory(sampleStaff, 'Aadil').map((s) => s.fullName)).toEqual(['Aadil Md']);
    expect(filterStaffDirectory(sampleStaff, '', 'muallim').map((s) => s.fullName)).toEqual([
      'Aadil Md',
      'Yahyaa Zeeyni Bushraa',
    ]);

    // Official 6 Damee Barnootaa, multi-branch Koodii Damee auto-generation, 13 Sagantaalee Barnootaa & 25 consolidated teachers
    const {
      OFFICIAL_DAMEE_BARNOOTAA,
      OFFICIAL_SAGANTAA_BARNOOTAA,
      generateKoodiiDameeFromSelections,
      matchesBranchCode,
    } = await import('../src/shared/quranData.ts');
    const { OFFICIAL_STAFF_DIRECTORY } = await import('../src/lib/markazDb.ts');

    expect(OFFICIAL_DAMEE_BARNOOTAA.map((b) => [b.code, b.name])).toEqual([
      ['D01', 'Damee Masjiid-Annuur'],
      ['D02', "Damee Tadriisul-Qur'aan"],
      ['D03', 'Damee Masjiidul-Hayaat'],
      ['D04', 'Damee Masjiid-Assalaam'],
      ['D05', 'Damee Al-Furqaan Academy'],
      ['D06', 'Damee Al-Furqaan Halaqaa'],
    ]);
    expect(OFFICIAL_SAGANTAA_BARNOOTAA).toHaveLength(13);
    expect(OFFICIAL_SAGANTAA_BARNOOTAA).toContain('TAJWIIDA/TALQIINA');
    expect(generateKoodiiDameeFromSelections(['D05', 'D01', 'D02', 'D01'])).toEqual({
      branchCodes: ['D01', 'D02', 'D05'],
      branchNames: [
        'Damee Masjiid-Annuur',
        "Damee Tadriisul-Qur'aan",
        'Damee Al-Furqaan Academy',
      ],
      koodiiDamee: 'D01, D02, D05',
    });
    expect(matchesBranchCode('D01, D02, D05', ['D01', 'D02', 'D05'], 'D02')).toBe(true);
    expect(matchesBranchCode('D01, D02, D05', undefined, 'D02')).toBe(true);
    expect(matchesBranchCode('D01, D02, D05', ['D01', 'D02', 'D05'], 'D04')).toBe(false);

    expect(OFFICIAL_STAFF_DIRECTORY).toHaveLength(25);
    const kadir = OFFICIAL_STAFF_DIRECTORY.find((t) => t.fullName === 'Kadir Hamza Siyum');
    expect(kadir?.mergedStaffCodes).toBe('TC-001, TC-025, TC-028');
    expect(kadir?.branchCodes).toEqual(['D01', 'D02', 'D05']);
    expect(kadir?.phone).toBe('935097339');
    expect(kadir?.role).toBe('director');
    const kaalid = OFFICIAL_STAFF_DIRECTORY.find((t) => t.fullName === 'Kaalid Qaasim');
    expect(kaalid?.staffCode).toBe('TC-031');
    expect(kaalid?.phone).toBe('(Hin ibsamne)');
  });

  it('enforces rolesConfig RBAC matrix, computes staff attendance & performance trends, builds watermarked staff PDF, and propagates antiCheatingEnabled toggle', async () => {
    const {
      ROLES_CONFIG,
      ORDERED_ROLE_IDS,
      mapUserRoleToRoleId,
      mapRoleIdToUserRole,
      getModuleScope,
      hasModulePermission,
      getDefaultLandingForRole,
    } = await import('../src/shared/rolesConfig.ts');
    const { computeStaffAttendanceAndPerformanceTrends } = await import(
      '../src/shared/quranData.ts'
    );
    const { buildStaffPerformanceAttendancePdfDoc } = await import('../src/lib/pdfReports.ts');
    const { buildStudentExamProjection } = await import('../src/shared/examEngine.ts');
    const { resolveMenuForSubTab } = await import('../src/shared/navigationSchema.ts');

    // 1. rolesConfig verification
    expect(ORDERED_ROLE_IDS).toHaveLength(8);
    expect(Object.keys(ROLES_CONFIG)).toHaveLength(8);
    expect(ROLES_CONFIG.ADMIN.defaultRoute).toBe('/dashboard');
    expect(ROLES_CONFIG.ADMIN.permissions.finance.scope).toBe('all');
    expect(ROLES_CONFIG.ADMIN.permissions.finance.actions).toEqual([
      'create',
      'read',
      'update',
      'delete',
    ]);
    expect(hasModulePermission('ADMIN', 'branches', 'delete')).toBe(true);
    expect(hasModulePermission('TEACHER', 'attendance_hifz', 'create')).toBe(true);
    expect(hasModulePermission('TEACHER', 'finance', 'read')).toBe(false);
    expect(getModuleScope('TEACHER', 'students')).toBe('class');
    expect(getModuleScope('PARENT', 'students')).toBe('own');
    expect(getModuleScope('STUDENT', 'scores')).toBe('own');
    expect(hasModulePermission('auditor', 'finance', 'read')).toBe(true);
    expect(hasModulePermission('auditor', 'finance', 'create')).toBe(false);
    expect(mapUserRoleToRoleId('muallim')).toBe('TEACHER');
    expect(mapRoleIdToUserRole('TEACHER')).toBe('muallim');
    expect(getDefaultLandingForRole('director')).toEqual({ hub: 'dashboard' });
    expect(getDefaultLandingForRole('muallim')).toEqual({ hub: 'academics', subTab: 'hifz' });
    expect(getDefaultLandingForRole('student')).toEqual({ hub: 'examinations', subTab: 'player' });

    // Breadcrumb route resolution for Staff Attendance
    expect(
      resolveMenuForSubTab('management_hub', 'staff_attendance', 'super_admin')
    ).toEqual({ menuId: 'menu_academics', subItemId: 'att_daily' });

    // 2. Staff Attendance & Performance Trends computation
    const staffList: StaffMember[] = [
      {
        id: 'stf_1',
        staffCode: 'STF-0001',
        fullName: 'Aadil Mohammed',
        role: 'muallim',
        phone: '+251911111111',
        qualification: 'Haafiz',
        employmentStatus: 'active',
        contractType: 'full_time',
        assignedHalaqahIds: ['hlq_1'],
        joinDate: '2025-09-01',
        branchCode: 'DM-01',
        active: true,
        createdAt: '2025-09-01T00:00:00Z',
      },
      {
        id: 'stf_2',
        staffCode: 'STF-0002',
        fullName: 'Kadir Hamza Siyum',
        role: 'director',
        phone: '+251935097339',
        qualification: 'Director',
        employmentStatus: 'active',
        contractType: 'full_time',
        assignedHalaqahIds: [],
        joinDate: '2024-01-01',
        branchCode: 'DM-01',
        active: true,
        createdAt: '2024-01-01T00:00:00Z',
      },
    ];

    const staffAttendanceLogs: AttendanceRecord[] = [
      {
        id: 'att_s1',
        recordType: 'staff',
        targetId: 'stf_1',
        targetName: 'Aadil Mohammed',
        targetCode: 'STF-0001',
        halaqahId: '',
        date: '2026-11-28',
        session: 'full_day',
        status: 'Present',
        signInTime: '07:55',
        signOutTime: '16:05',
        staffRole: 'muallim',
        recordedBy: 'reg_1',
        createdAt: '2026-11-28T07:55:00Z',
      },
      {
        id: 'att_s2',
        recordType: 'staff',
        targetId: 'stf_1',
        targetName: 'Aadil Mohammed',
        targetCode: 'STF-0001',
        halaqahId: '',
        date: '2026-11-29',
        session: 'full_day',
        status: 'Late',
        signInTime: '08:20',
        signOutTime: '16:00',
        staffRole: 'muallim',
        recordedBy: 'reg_1',
        createdAt: '2026-11-29T08:20:00Z',
      },
      {
        id: 'att_s3',
        recordType: 'staff',
        targetId: 'stf_2',
        targetName: 'Kadir Hamza Siyum',
        targetCode: 'STF-0002',
        halaqahId: '',
        date: '2026-11-29',
        session: 'full_day',
        status: 'Absent',
        reason: 'Official travel',
        staffRole: 'director',
        recordedBy: 'reg_1',
        createdAt: '2026-11-29T09:00:00Z',
      },
      {
        id: 'att_stu_ignored',
        recordType: 'student',
        targetId: 'stu_x',
        targetName: 'Student X',
        targetCode: 'AFQ-2026-000999',
        halaqahId: 'hlq_1',
        date: '2026-11-29',
        session: 'morning',
        status: 'Absent',
        recordedBy: 'reg_1',
        createdAt: '2026-11-29T09:00:00Z',
      },
    ];

    const evaluations = [
      {
        staffId: 'stf_1',
        staffCode: 'STF-0001',
        staffName: 'Aadil Mohammed',
        date: '2026-11-28',
        lessonPrepScore: 24,
        teachingMethodScore: 23,
        studentTrackingScore: 22,
        punctualityScore: 25,
        totalScore: 94,
        evaluatorName: 'Kadir Hamza Siyum',
        improvementAction: 'Continue peer mentoring',
        notes: 'Strong Tajweed supervision',
      },
    ];

    const analytics = computeStaffAttendanceAndPerformanceTrends({
      staff: staffList,
      attendance: staffAttendanceLogs,
      teacherEvaluations: evaluations,
    });

    expect(analytics.summary.totalStaff).toBe(2);
    expect(analytics.summary.activeStaff).toBe(2);
    expect(analytics.summary.totalAttendanceLogs).toBe(3);
    expect(analytics.summary.presentCount).toBe(1);
    expect(analytics.summary.lateCount).toBe(1);
    expect(analytics.summary.absentCount).toBe(1);
    expect(analytics.summary.overallAttendanceRate).toBe(67);
    expect(analytics.summary.totalEvaluations).toBe(1);
    expect(analytics.summary.averageEvaluationScore).toBe(94);

    const aadilRow = analytics.staffRows.find((r) => r.staffId === 'stf_1');
    expect(aadilRow?.attendanceRate).toBe(100);
    expect(aadilRow?.latestSignInTime).toBe('08:20');
    expect(aadilRow?.latestSignOutTime).toBe('16:00');
    expect(aadilRow?.avgTotalScore).toBe(94);
    expect(analytics.dailyTrends[0].date).toBe('2026-11-29');

    // Date-range filtering
    const nov28Only = computeStaffAttendanceAndPerformanceTrends({
      staff: staffList,
      attendance: staffAttendanceLogs,
      teacherEvaluations: evaluations,
      dateFrom: '2026-11-28',
      dateTo: '2026-11-28',
    });
    expect(nov28Only.summary.totalAttendanceLogs).toBe(1);
    expect(nov28Only.summary.overallAttendanceRate).toBe(100);

    // 3. Staff Performance & Attendance PDF generation
    const pdfResult = await buildStaffPerformanceAttendancePdfDoc({
      staff: staffList,
      attendance: staffAttendanceLogs,
      teacherEvaluations: evaluations as any,
      generatedByName: 'Director Office',
    });
    expect(pdfResult.verificationCode.startsWith('AFQ-STF-')).toBe(true);
    expect(pdfResult.doc.getNumberOfPages()).toBeGreaterThanOrEqual(1);
    expect(pdfResult.analytics.summary.totalAttendanceLogs).toBe(3);

    // 4. Exam antiCheatingEnabled propagation (explicit OFF vs default ON)
    const sampleQuestionMap = new Map([
      [
        'q1',
        {
          id: 'q1',
          bankId: 'b1',
          type: 'mcq' as const,
          version: 1,
          status: 'approved' as const,
          difficulty: 'foundation' as const,
          promptEn: 'How many Juz are in the Holy Quran?',
          promptOm: 'Qur’aanni Juzii meeqa qaba?',
          options: [
            { id: 'o1', textEn: '30', textOm: '30' },
            { id: 'o2', textEn: '20', textOm: '20' },
          ],
          maxMarks: 10,
          tags: ['hifz'],
          createdBy: 'ex_1',
          createdAt: '2026-11-01T00:00:00Z',
          updatedAt: '2026-11-01T00:00:00Z',
        },
      ],
    ]);

    const projOff = buildStudentExamProjection({
      blueprint: {
        id: 'bp_off',
        titleEn: 'Practice Quiz (Guard OFF)',
        titleOm: 'Qormaata Shaakalaa',
        subject: 'HIFZII',
        track: 'full_hifz',
        academicYear: '2026',
        term: 'Term 1',
        halaqahId: 'hlq_1',
        status: 'open',
        version: 1,
        timeLimitMinutes: 30,
        offlineEnabled: true,
        randomizeOrder: false,
        antiCheatingEnabled: false,
        showInstantExplanationAfterSubmit: false,
        questionRefs: [{ questionId: 'q1', order: 1, maxMarks: 10 }],
        totalMarks: 10,
        createdBy: 'ex_1',
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      },
      questionsById: sampleQuestionMap,
    });
    expect(projOff.antiCheatingEnabled).toBe(false);

    const projDefaultOn = buildStudentExamProjection({
      blueprint: {
        id: 'bp_on',
        titleEn: 'Official Exam (Guard ON)',
        titleOm: 'Qormaata Idilee',
        subject: 'HIFZII',
        track: 'full_hifz',
        academicYear: '2026',
        term: 'Term 1',
        halaqahId: 'hlq_1',
        status: 'open',
        version: 1,
        timeLimitMinutes: 30,
        offlineEnabled: true,
        randomizeOrder: false,
        showInstantExplanationAfterSubmit: false,
        questionRefs: [{ questionId: 'q1', order: 1, maxMarks: 10 }],
        totalMarks: 10,
        createdBy: 'ex_1',
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      },
      questionsById: sampleQuestionMap,
    });
    expect(projDefaultOn.antiCheatingEnabled).toBe(true);
  });

  it('enforces Proctor Mode navigation lock during active sittings and computes academic period attendance & Hifz milestone analytics', () => {
    // 1. Proctor navigation lock state matrix
    expect(
      isProctorNavigationLocked({
        examActive: true,
        submitted: false,
        proctorModeEnabled: true,
      })
    ).toBe(true);
    expect(
      isProctorNavigationLocked({
        examActive: true,
        submitted: true,
        proctorModeEnabled: true,
      })
    ).toBe(false);
    expect(
      isProctorNavigationLocked({
        examActive: true,
        submitted: false,
        proctorModeEnabled: false,
      })
    ).toBe(false);
    expect(
      isProctorNavigationLocked({
        examActive: false,
        submitted: false,
        proctorModeEnabled: true,
      })
    ).toBe(false);

    // 2. Academic period attendance trends (excludes staff logs & cancelled days)
    const attTrends = buildAcademicPeriodAttendanceTrends({
      attendance: [
        { date: '2026-11-28', recordType: 'student', status: 'Present' },
        { date: '2026-11-28', recordType: 'student', status: 'Late' },
        { date: '2026-11-28', recordType: 'student', status: 'Absent' },
        { date: '2026-11-29', recordType: 'student', status: 'Present' },
        { date: '2026-11-29', recordType: 'student', status: 'Excused' },
        { date: '2026-11-29', recordType: 'staff', status: 'Absent' },
        { date: '2026-11-30', recordType: 'student', status: 'Absent', isCancelledDay: true },
        { date: '2026-11-27', recordType: 'student', status: 'Absent' },
      ],
      referenceDateISO: '2026-11-30',
      windowMode: '14d',
      cancelledDates: ['2026-11-27'],
    });
    expect(attTrends.series).toHaveLength(14);
    expect(attTrends.totalPresent).toBe(2);
    expect(attTrends.totalLate).toBe(1);
    expect(attTrends.totalExcused).toBe(1);
    expect(attTrends.totalAbsent).toBe(1);
    expect(attTrends.totalRecords).toBe(5);
    expect(attTrends.overallAttendanceRate).toBe(60); // (2 + 1) / 5
    expect(attTrends.activeDaysCount).toBe(2);

    const periodAll = buildAcademicPeriodAttendanceTrends({
      attendance: [
        { date: '2026-09-15', recordType: 'student', status: 'Present' },
        { date: '2026-11-28', recordType: 'student', status: 'Present' },
      ],
      referenceDateISO: '2026-11-30',
      windowMode: 'academic_period',
    });
    expect(periodAll.series).toHaveLength(2);
    expect(periodAll.overallAttendanceRate).toBe(100);

    // 3. Student Hifz progress milestones across Juz buckets and tracks
    const milestones = buildStudentHifzMilestones({
      students: [
        { id: 's1', status: 'active', juzLevel: 4, track: 'full_hifz' },
        { id: 's2', status: 'active', juzLevel: 18, track: 'full_hifz' },
        { id: 's3', status: 'graduated', juzLevel: 30, track: 'full_hifz' },
        { id: 's4', status: 'withdrawn', juzLevel: 10, track: 'part_time_hifz' },
      ],
      hifzLogs: [
        { studentId: 's1', date: '2026-11-20', sabaqPages: 2.5 },
        { studentId: 's2', date: '2026-11-21', sabaqPages: 4 },
        { studentId: 's2', date: '2025-05-01', sabaqPages: 9 }, // different academic year
      ],
      hifzGoals: [
        { studentId: 's1', date: '2026-11-20', status: 'achieved' },
        { studentId: 's2', date: '2026-11-21', status: 'active' },
      ],
      academicYear: '2026',
    });

    expect(milestones.totalMonitoredStudents).toBe(3);
    expect(milestones.haafizCount).toBe(1);
    expect(milestones.advancedJuzCount).toBe(2);
    expect(milestones.averageJuzLevel).toBe(17.3);
    expect(milestones.achievedGoalsCount).toBe(1);
    expect(milestones.activeGoalsCount).toBe(1);
    expect(milestones.goalCompletionRate).toBe(50);
    expect(milestones.totalPeriodSabaqPages).toBe(6.5);
    expect(milestones.juzBuckets.find((b) => b.bucket === '0–5 Juz')?.studentsCount).toBe(1);
    expect(milestones.juzBuckets.find((b) => b.bucket === '16–20 Juz')?.studentsCount).toBe(1);
    expect(milestones.juzBuckets.find((b) => b.bucket === '30 Juz')?.studentsCount).toBe(1);
    expect(milestones.trackMilestones.find((tr) => tr.trackKey === 'full_hifz')?.studentsCount).toBe(
      3
    );
  });

  it('uses Sponsorship terminology consistently across roles, navigation targets, and i18n keys', async () => {
    const { ROLE_NAV_ACCESS, resolveNavTarget } = await import('../src/shared/types.ts');
    const { getDefaultLandingForRole } = await import('../src/shared/rolesConfig.ts');
    const { resolveMenuForSubTab } = await import('../src/shared/navigationSchema.ts');

    expect(ROLE_NAV_ACCESS.sponsorship_officer).toEqual([
      'dashboard',
      'management_hub',
      'finance_care',
    ]);
    expect(resolveNavTarget('sponsorship', 'sponsorship_officer')).toEqual({
      hub: 'finance_care',
      subTab: 'sponsorship',
    });
    expect(getDefaultLandingForRole('sponsorship_officer')).toEqual({
      hub: 'finance_care',
      subTab: 'sponsorship',
    });
    expect(resolveMenuForSubTab('finance_care', 'sponsorship', 'sponsorship_officer')).toEqual({
      menuId: 'menu_people',
      subItemId: 'spn_dashboard',
    });
    expect(t('en', 'nav_sponsorship')).toBe('Sponsorship Management');
    expect(t('en', 'role_sponsorship_officer')).toBe('Sponsorship Officer');
    expect(t('en', 'sponsorshipEligible')).toBe('Sponsorship Eligible');
  });

  it('converts Ethiopian calendar dates accurately and separates Buusii Sponsorship vs Student Tuition ledgers', async () => {
    const {
      AL_FURQAAN_BANK_ACCOUNTS,
      ETHIOPIAN_MONTHS,
      gregorianToEthiopian,
      buildBuusiiLedgerRows,
      buildStudentFeeLedgerRows,
      computeSeparatedFinanceMetrics,
    } = await import('../src/shared/ethiopianCalendar.ts');

    expect(ETHIOPIAN_MONTHS).toHaveLength(12);
    expect(ETHIOPIAN_MONTHS[0]).toBe('Fulbaana');
    expect(ETHIOPIAN_MONTHS[11]).toBe('Hagayya');
    expect(AL_FURQAAN_BANK_ACCOUNTS).toHaveLength(6);

    // Regular Ethiopian New Year: 2024-09-11 -> Fulbaana 1, 2017 E.C.
    const regularNewYear = gregorianToEthiopian('2024-09-11');
    expect(regularNewYear.year).toBe(2017);
    expect(regularNewYear.month).toBe('Fulbaana');
    expect(regularNewYear.day).toBe(1);
    expect(regularNewYear.isQaammee).toBe(false);

    // Leap-shifted Ethiopian New Year (since 2024 is Gregorian leap year, 2023-09-12 -> Fulbaana 1, 2016)
    const leapNewYear = gregorianToEthiopian('2023-09-12');
    expect(leapNewYear.year).toBe(2016);
    expect(leapNewYear.month).toBe('Fulbaana');
    expect(leapNewYear.day).toBe(1);

    // Qaammee maps billingMonth cleanly to Hagayya
    const qaammeeDay = gregorianToEthiopian('2025-09-07');
    expect(qaammeeDay.isQaammee).toBe(true);
    expect(qaammeeDay.month).toBe('Qaammee');
    expect(qaammeeDay.billingMonth).toBe('Hagayya');

    const sponsors: Sponsor[] = [
      {
        id: 'sp-1',
        memberCode: 'BM-001',
        fullName: 'Abdurahman Kadir',
        phone: '+251911000001',
        commitmentETB: 1000,
        frequency: 'monthly',
        preferredBank: 'CBE',
        startDate: '2025-09-11',
        monthsPaid: 1,
        status: 'active',
        approvalStatus: 'Approved',
        anonymousReporting: false,
        createdAt: '2025-09-11T08:00:00Z',
      },
      {
        id: 'sp-2',
        memberCode: 'BM-002',
        fullName: 'Halima Yusuf',
        phone: '+251911000002',
        commitmentETB: 600,
        frequency: 'monthly',
        preferredBank: 'Hijraa',
        startDate: '2025-09-11',
        monthsPaid: 0,
        status: 'active',
        approvalStatus: 'Approved',
        anonymousReporting: false,
        createdAt: '2025-09-11T08:00:00Z',
      },
    ];

    const donations: Donation[] = [
      {
        id: 'dn-1',
        sponsorId: 'sp-1',
        donorName: 'Abdurahman Kadir',
        isAnonymous: false,
        campaignId: 'camp-1',
        campaignTitle: 'Buusii Miseensaa',
        amountETB: 1000,
        method: 'bank',
        ethiopianMonth: 'Fulbaana',
        ethiopianYear: 2018,
        receiptNo: 'BM-RCP-001',
        receivedAt: '2025-09-15',
        recordedBy: 'acc-1',
      },
    ];

    const students: Student[] = [
      {
        id: 'st-1',
        code: 'AFQ-2018-001',
        fullName: 'Yusuf Ahmed',
        dob: '2014-05-10',
        age: 11,
        gender: 'male',
        guardianIds: ['g-1'],
        guardianName: 'Ahmed Ali',
        guardianPhone: '+251922000001',
        address: 'Chiro Kebele 01',
        halaqahId: 'h-1',
        halaqahGroup: 'Halaqah An-Nuur',
        track: 'full_hifz',
        branchCode: 'D01',
        branchCodes: ['D01'],
        juzLevel: 5,
        currentSurah: 'Al-Maida',
        monthlyFeeETB: 750,
        enrollmentDate: '2025-09-11',
        status: 'active',
        sponsorshipEligible: false,
        admissionSource: 'Direct',
        institutionId: 'al-furqaan-chiro',
        createdBy: 'reg-1',
        createdAt: '2025-09-11T08:00:00Z',
        updatedAt: '2025-09-11T08:00:00Z',
      },
      {
        id: 'st-2',
        code: 'AFQ-2018-002',
        fullName: 'Amina Hassan',
        dob: '2015-03-14',
        age: 10,
        gender: 'female',
        guardianIds: ['g-2'],
        guardianName: 'Hassan Omar',
        guardianPhone: '+251922000002',
        address: 'Chiro Kebele 02',
        halaqahId: 'h-1',
        halaqahGroup: 'Halaqah An-Nuur',
        track: 'full_hifz',
        branchCode: 'D01',
        branchCodes: ['D01'],
        juzLevel: 8,
        currentSurah: 'Al-Anfal',
        monthlyFeeETB: 750,
        enrollmentDate: '2025-09-11',
        status: 'active',
        sponsorshipEligible: false,
        admissionSource: 'Direct',
        institutionId: 'al-furqaan-chiro',
        createdBy: 'reg-1',
        createdAt: '2025-09-11T08:00:00Z',
        updatedAt: '2025-09-11T08:00:00Z',
      },
    ];

    const payments: Payment[] = [
      {
        id: 'pay-1',
        receiptNo: 'AFQ-RCP-2025-000001',
        invoiceId: '',
        studentId: 'st-1',
        studentName: 'Yusuf Ahmed',
        payerName: 'Ahmed Ali',
        amountETB: 750,
        method: 'cash',
        ethiopianMonth: 'Fulbaana',
        ethiopianYear: 2018,
        transactionDate: '2025-09-15',
        recordedBy: 'acc-1',
        reversalStatus: 'active',
        createdAt: '2025-09-15T09:00:00Z',
      },
    ];

    const buusiiRows = buildBuusiiLedgerRows({
      sponsors,
      donations,
      ethiopianMonth: 'Fulbaana',
      ethiopianYear: 2018,
    });
    expect(buusiiRows).toHaveLength(2);
    expect(buusiiRows[0].status).toBe('Paid');
    expect(buusiiRows[1].status).toBe('Unpaid');

    const feeRows = buildStudentFeeLedgerRows({
      students,
      invoices: [],
      payments,
      ethiopianMonth: 'Fulbaana',
      ethiopianYear: 2018,
    });
    expect(feeRows).toHaveLength(2);
    expect(feeRows[0].status).toBe('Paid');
    expect(feeRows[1].status).toBe('Unpaid');

    const metrics = computeSeparatedFinanceMetrics({
      sponsors,
      donations,
      pledges: [],
      students,
      invoices: [],
      payments,
      ethiopianMonth: 'Fulbaana',
      ethiopianYear: 2018,
    });
    expect(metrics.buusiiExpectedETB).toBe(1600);
    expect(metrics.buusiiCollectedETB).toBe(1000);
    expect(metrics.buusiiOutstandingETB).toBe(600);
    expect(metrics.studentExpectedETB).toBe(1500);
    expect(metrics.studentCollectedETB).toBe(750);
    expect(metrics.studentOutstandingETB).toBe(750);
  });

  it('renders DashboardView real-time summary counts directly from passed students, halaqahs, and attendance props', async () => {
    const React = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { DashboardView } = await import('../src/components/DashboardView.tsx');
    const { todayISOEthiopia } = await import('../src/shared/quranData.ts');

    const today = todayISOEthiopia();
    const html = renderToStaticMarkup(
      React.createElement(DashboardView, {
        lang: 'en',
        user: {
          uid: 'usr-admin',
          email: 'admin@alfurqaan.org',
          displayName: 'Director Test',
          role: 'director',
          institutionId: 'al-furqaan-chiro',
          assignedHalaqahIds: [],
          linkedStudentIds: [],
          preferredLanguage: 'en',
          active: true,
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z',
        },
        students: [
          {
            id: 's1',
            code: 'AFQ-2026-000001',
            fullName: 'Student One',
            dob: '2014-01-01',
            age: 12,
            gender: 'male',
            guardianIds: [],
            guardianName: 'Parent One',
            guardianPhone: '+251911000001',
            address: 'Chiro',
            track: 'full_hifz',
            currentSurah: 'Al-Baqarah',
            juzLevel: 4,
            halaqahId: 'h1',
            halaqahGroup: 'Halaqah Abu Bakr',
            status: 'active',
            sponsorshipEligible: false,
            enrollmentDate: '2026-01-01',
            admissionSource: 'portal',
            institutionId: 'al-furqaan-chiro',
            createdBy: 'usr-admin',
            createdAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-01T00:00:00Z',
          },
          {
            id: 's2',
            code: 'AFQ-2026-000002',
            fullName: 'Student Two',
            dob: '2015-01-01',
            age: 11,
            gender: 'female',
            guardianIds: [],
            guardianName: 'Parent Two',
            guardianPhone: '+251911000002',
            address: 'Chiro',
            track: 'part_time_hifz',
            currentSurah: 'An-Naba',
            juzLevel: 1,
            halaqahId: 'h2',
            halaqahGroup: 'Halaqah Umar',
            status: 'active',
            sponsorshipEligible: true,
            enrollmentDate: '2026-01-01',
            admissionSource: 'portal',
            institutionId: 'al-furqaan-chiro',
            createdBy: 'usr-admin',
            createdAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-01T00:00:00Z',
          },
          {
            id: 's3',
            code: 'AFQ-2026-000003',
            fullName: 'Student Three',
            dob: '2012-01-01',
            age: 14,
            gender: 'male',
            guardianIds: [],
            guardianName: 'Parent Three',
            guardianPhone: '+251911000003',
            address: 'Chiro',
            track: 'full_hifz',
            currentSurah: 'An-Nas',
            juzLevel: 30,
            halaqahId: 'h1',
            halaqahGroup: 'Halaqah Abu Bakr',
            status: 'graduated',
            sponsorshipEligible: false,
            enrollmentDate: '2024-01-01',
            admissionSource: 'portal',
            institutionId: 'al-furqaan-chiro',
            createdBy: 'usr-admin',
            createdAt: '2024-01-01T00:00:00Z',
            updatedAt: '2026-01-01T00:00:00Z',
          },
        ],
        halaqahs: [
          {
            id: 'h1',
            name: 'Halaqah Abu Bakr',
            level: 'Hifz Intensive',
            track: 'full_hifz',
            muallimId: 'm1',
            muallimName: 'Ustaaz Aadil',
            schedule: 'Morning 05:30 - 08:30',
            shift: 'morning',
            classroom: 'Hall A1',
            capacity: 25,
            active: true,
            createdAt: '2026-01-01T00:00:00Z',
          },
          {
            id: 'h2',
            name: 'Halaqah Umar',
            level: 'Part-Time Hifz',
            track: 'part_time_hifz',
            muallimId: 'm2',
            muallimName: 'Ustaaz Nasir',
            schedule: 'Afternoon 14:00 - 17:00',
            shift: 'afternoon',
            classroom: 'Room B1',
            capacity: 30,
            active: true,
            createdAt: '2026-01-01T00:00:00Z',
          },
          {
            id: 'h3',
            name: 'Halaqah Archived',
            level: 'Islamic Studies',
            track: 'islamic_studies',
            muallimId: 'm3',
            muallimName: 'Ustaaz Mahdii',
            schedule: 'Evening 18:00 - 20:00',
            shift: 'evening',
            classroom: 'Room C1',
            capacity: 20,
            active: false,
            createdAt: '2026-01-01T00:00:00Z',
          },
        ],
        attendance: [
          {
            id: 'a1',
            recordType: 'student',
            targetId: 's1',
            targetName: 'Student One',
            targetCode: 'AFQ-2026-000001',
            halaqahId: 'h1',
            date: today,
            session: 'morning',
            status: 'Present',
            recordedBy: 'usr-admin',
            createdAt: `${today}T08:00:00Z`,
          },
          {
            id: 'a2',
            recordType: 'student',
            targetId: 's2',
            targetName: 'Student Two',
            targetCode: 'AFQ-2026-000002',
            halaqahId: 'h2',
            date: today,
            session: 'morning',
            status: 'Absent',
            recordedBy: 'usr-admin',
            createdAt: `${today}T08:00:00Z`,
          },
        ],
        hifzLogs: [],
        exams: [],
        payments: [],
        sponsors: [],
        campaigns: [],
        pledges: [],
        donations: [],
        admissions: [],
        staff: [],
        onNavigate: () => {},
      })
    );

    expect(html).toContain('Total Students Enrolled');
    expect(html).toContain('2 active · 1 graduated');
    expect(html).toContain('Active Halaqahs');
    expect(html).toContain('3 total groups · 55 seat capacity');
    expect(html).toContain('Attendance Today');
    expect(html).toContain('50%');
    expect(html).toContain(`1 / 2 logged (${today})`);
  });

  it('grants open Al-Furqan App Link users access to operational roles while reserving super_admin', async () => {
    const { OPEN_LINK_ACCESS_ROLES, resolveOpenLinkRole } = await import('../src/lib/markazDb.ts');
    const fs = await import('node:fs');
    const rules = fs.readFileSync('firestore.rules', 'utf8');

    expect(OPEN_LINK_ACCESS_ROLES.has('director')).toBe(true);
    expect(OPEN_LINK_ACCESS_ROLES.has('muallim')).toBe(true);
    expect(OPEN_LINK_ACCESS_ROLES.has('registrar')).toBe(true);
    expect(OPEN_LINK_ACCESS_ROLES.has('examiner')).toBe(true);
    expect(OPEN_LINK_ACCESS_ROLES.has('accountant')).toBe(true);
    expect(OPEN_LINK_ACCESS_ROLES.has('librarian')).toBe(true);
    expect(OPEN_LINK_ACCESS_ROLES.has('student')).toBe(true);
    expect(OPEN_LINK_ACCESS_ROLES.has('guardian')).toBe(true);
    expect(OPEN_LINK_ACCESS_ROLES.has('super_admin')).toBe(false);

    expect(resolveOpenLinkRole('director')).toBe('director');
    expect(resolveOpenLinkRole('muallim')).toBe('muallim');
    expect(resolveOpenLinkRole('super_admin')).toBe('guardian');
    expect(resolveOpenLinkRole(undefined)).toBe('guardian');

    expect(rules).toContain("request.resource.data.get('roleAssignedByAdmin', false) == false");
    expect(rules).toContain("resource.data.get('roleAssignedByAdmin', false) == false");
  });

  it('replaces Kafalat with Sponsorship across UI/import code and enforces A4 (210x297) max-size profile photo placeholders on teacher and student registration forms', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const React = await import('react');
    const { StaffModule } = await import('../src/components/OperationsAndGovernanceModules.tsx');
    const { StudentsModule } = await import('../src/components/AcademicModules.tsx');
    const { PublicPortalView } = await import('../src/components/PublicPortalView.tsx');
    const { MAX_FIRESTORE_PHOTO_CHARS, TARGET_PROFILE_A4_PHOTO_CHARS, estimateDataUrlKB } =
      await import('../src/lib/markazDb.ts');

    // 1. Verify no active code or config references Kafalat
    const filesToScan = [
      'src/shared/bulkImport.ts',
      'src/shared/i18n.ts',
      'src/shared/types.ts',
      'src/components/DashboardView.tsx',
      'src/components/AcademicModules.tsx',
      'src/components/FinanceAndCareModules.tsx',
      'firestore.rules',
      'firebase-blueprint.json',
    ];
    for (const rel of filesToScan) {
      const content = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
      expect(content.toLowerCase()).not.toContain('kafalat');
    }

    // 2. Verify Firestore max photo allowance & compression targets (~760 KB ceiling)
    const rules = fs.readFileSync('firestore.rules', 'utf8');
    const blueprint = fs.readFileSync('firebase-blueprint.json', 'utf8');
    expect(MAX_FIRESTORE_PHOTO_CHARS).toBe(760000);
    expect(TARGET_PROFILE_A4_PHOTO_CHARS).toBe(720000);
    expect(estimateDataUrlKB('x'.repeat(512 * 1024))).toBe(512);
    expect(rules).toContain('isValidString(request.resource.data.photoUrl, 0, 760000)');
    expect(blueprint).toContain('"maxLength": 760000');

    const adminUser = {
      uid: 'usr-admin',
      displayName: 'Director Test',
      email: 'director@markaz.test',
      role: 'super_admin' as const,
      preferredLanguage: 'en' as const,
      assignedHalaqahIds: [],
      linkedStudentIds: [],
      active: true,
      institutionId: 'al-furqaan-chiro',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };

    // 3. Teacher Registration form renders A4 portrait placeholder
    const staffHtml = renderToStaticMarkup(
      React.createElement(StaffModule, {
        lang: 'en',
        user: adminUser,
        staff: [],
        branches: [],
        halaqahs: [],
        teacherEvaluations: [],
        attendance: [],
      })
    );
    expect(staffHtml).toContain('data-testid="teacher-registration-a4-photo"');
    expect(staffHtml).toContain('aspect-[210/297]');
    expect(staffHtml).toContain('210 × 297');
    expect(staffHtml).toContain('760 KB max');

    // 4. Student Registration form renders A4 portrait placeholder
    const studentsHtml = renderToStaticMarkup(
      React.createElement(StudentsModule, {
        lang: 'en',
        user: adminUser,
        students: [],
        halaqahs: [],
        branches: [],
        hifzLogs: [],
        exams: [],
        attendance: [],
        invoices: [],
        studentDocuments: [],
        navFocus: {
          menuId: 'menu_students',
          subItemId: 'stu_registration',
          subMode: 'register',
          nonce: 1,
        },
      })
    );
    expect(studentsHtml).toContain('data-testid="student-registration-a4-photo"');
    expect(studentsHtml).toContain('aspect-[210/297]');
    expect(studentsHtml).toContain('210 × 297');

    // 5. Public Student Admission form renders A4 portrait placeholder
    const publicHtml = renderToStaticMarkup(
      React.createElement(PublicPortalView, {
        lang: 'en',
        onChangeLang: () => {},
        onSignInGoogle: async () => {},
        signingIn: false,
        authError: null,
        portalPhotos: [],
        courseMaterials: [],
        initialRegistrationTab: 'student_admission',
      })
    );
    expect(publicHtml).toContain('data-testid="public-student-registration-a4-photo"');
    expect(publicHtml).toContain('aspect-[210/297]');
  });

  it('supports Exam Blueprint Select All / Clear Selection, bulk merge/remove helpers, and Batch Action Bar', async () => {
    const { mergeQuestionsIntoBlueprint, removeQuestionsFromBlueprint } = await import(
      '../src/shared/examEngine.ts'
    );
    const { renderToStaticMarkup } = await import('react-dom/server');
    const React = await import('react');
    const { ExamCenterModule } = await import('../src/features/examinations/ExamCenterModule.tsx');

    const qMap = new Map([
      ['q1', { id: 'q1', maxMarks: 5 }],
      ['q2', { id: 'q2', maxMarks: 10 }],
      ['q3', { id: 'q3', maxMarks: 15 }],
    ]);

    const merged = mergeQuestionsIntoBlueprint(
      { questionRefs: [{ questionId: 'q1', order: 1, maxMarks: 5 }] },
      ['q1', 'q2', 'q3'],
      qMap
    );
    expect(merged.addedCount).toBe(2);
    expect(merged.questionRefs).toHaveLength(3);
    expect(merged.questionRefs.map((r) => r.order)).toEqual([1, 2, 3]);
    expect(merged.totalMarks).toBe(30);

    const stripped = removeQuestionsFromBlueprint(
      { questionRefs: merged.questionRefs },
      ['q1', 'q3']
    );
    expect(stripped.removedCount).toBe(2);
    expect(stripped.questionRefs).toEqual([{ questionId: 'q2', order: 1, maxMarks: 10 }]);
    expect(stripped.totalMarks).toBe(10);

    const examinerUser = {
      uid: 'usr-exam',
      displayName: 'Ustaaz Examiner',
      email: 'examiner@markaz.test',
      role: 'examiner' as const,
      preferredLanguage: 'en' as const,
      assignedHalaqahIds: [],
      linkedStudentIds: [],
      active: true,
      institutionId: 'al-furqaan-chiro',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };

    const { DEFAULT_INSTITUTION_SETTINGS } = await import('../src/lib/markazDb.ts');
    const html = renderToStaticMarkup(
      React.createElement(ExamCenterModule, {
        lang: 'en',
        user: examinerUser,
        students: [],
        halaqahs: [],
        exams: [],
        certificates: [],
        hifzLogs: [],
        attendance: [],
        studentDocuments: [],
        settings: DEFAULT_INSTITUTION_SETTINGS,
        questionBanks: [],
        examQuestions: [
          {
            id: 'q1',
            bankId: 'default-bank',
            type: 'mcq',
            version: 1,
            status: 'approved',
            difficulty: 'foundation',
            promptEn: 'What is the ruling on Noon Sakinah before Ba?',
            promptOm: 'Seera Nuun Sakinah dura Baa?',
            maxMarks: 5,
            tags: ['tajwiid'],
            createdBy: 'usr-exam',
            createdAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-01T00:00:00Z',
          },
        ],
        examQuestionKeys: [],
        examBlueprints: [],
        examProjections: [],
        examAttempts: [],
        examRubrics: [],
        examMarkRevisions: [],
        releasedExamReports: [],
        examExportJobs: [],
        initialTab: 'banks',
      })
    );

    expect(html).toContain('Assemble Exam Blueprint (Select Approved Questions)');
    expect(html).toContain('data-testid="bp-select-all-btn"');
    expect(html).toContain('data-testid="bp-clear-selection-btn"');
    expect(html).toContain('Select All (1)');
    expect(html).toContain('Clear Selection');
  });

  it('adds Download Report archiving for DashboardView and dashboard_snapshot rules/payloads', async () => {
    const fs = await import('node:fs');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const React = await import('react');
    const { DashboardView } = await import('../src/components/DashboardView.tsx');
    const { buildArchivedReportPayload } = await import('../src/lib/reportArchiveService.ts');

    const rules = fs.readFileSync('firestore.rules', 'utf8');
    expect(rules).toContain("dashboard_snapshot");

    const built = buildArchivedReportPayload({
      reportType: 'dashboard_snapshot',
      title: 'Dashboard Executive Snapshot (2026-12-04)',
      studentId: 'MARKAZ-DASHBOARD',
      studentCode: 'AFQ-DASH',
      studentName: 'Al-Furqaan Markaz',
      track: 'full_hifz',
      generatedByUid: 'usr-dir',
      generatedByName: 'Director Test',
      generatedByRole: 'director',
      fileName: 'alfurqaan-dashboard-report-2026-12-04.pdf',
      verificationToken: 'DASHBOARDTOKEN123',
      summaryData: {
        dashboardSummary: {
          totalStudents: 120,
          activeStudents: 112,
          graduates: 8,
          activeHalaqahs: 6,
          totalHalaqahs: 7,
          seatCapacity: 150,
          attendanceTodayRate: 94,
          presentTodayCount: 105,
          todayAttTotal: 112,
          totalHifzLogs: 450,
          tuitionCollectedETB: 45000,
          totalDonatedETB: 18000,
          activeSponsors: 12,
          avgExamScore: 88,
          academicYear: '2026 / 1447',
          trackBreakdown: [{ track: 'Full Hifz', count: 80 }],
        },
      },
    });

    expect(built.archiveCode).toContain('-DASH-');
    expect(built.archiveDocPayload.reportType).toBe('dashboard_snapshot');
    expect(built.publicSummaryPayload).toBeNull();

    const adminUser = {
      uid: 'usr-dir',
      displayName: 'Director Test',
      email: 'director@markaz.test',
      role: 'director' as const,
      preferredLanguage: 'en' as const,
      assignedHalaqahIds: [],
      linkedStudentIds: [],
      active: true,
      institutionId: 'al-furqaan-chiro',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };

    const html = renderToStaticMarkup(
      React.createElement(DashboardView, {
        lang: 'en',
        user: adminUser,
        students: [],
        halaqahs: [],
        attendance: [],
        hifzLogs: [],
        exams: [],
        payments: [],
        sponsors: [],
        campaigns: [],
        pledges: [],
        donations: [],
        admissions: [],
        staff: [],
        archivedReports: [built.archiveDocPayload],
        onNavigate: () => {},
      })
    );

    expect(html).toContain('data-testid="dashboard-download-report-btn"');
    expect(html).toContain('Download Report (1)');
  });

  it('exposes quick A4 student & teacher registration inside ManagementHubModule and live Documents/HTML/Code exports in Settings', async () => {
    const { renderToStaticMarkup } = await import('react-dom/server');
    const React = await import('react');
    const { ManagementHubModule } = await import('../src/components/ManagementHubModule.tsx');
    const { SettingsAndAuditModule } = await import('../src/components/OperationsAndGovernanceModules.tsx');
    const {
      buildSelfUpdatingAppHtmlDocument,
      buildSelfUpdatingAppMarkdownDoc,
    } = await import('../src/lib/appSelfExport.ts');
    const { buildZipBuffer } = await import('../server/zipBuilder.ts');
    const { DEFAULT_GENERAL_PROFILE, DEFAULT_INSTITUTION_SETTINGS } = await import(
      '../src/lib/markazDb.ts'
    );

    const adminUser = {
      uid: 'usr-admin',
      displayName: 'Super Admin',
      email: 'admin@markaz.test',
      role: 'super_admin' as const,
      preferredLanguage: 'en' as const,
      assignedHalaqahIds: [],
      linkedStudentIds: [],
      active: true,
      institutionId: 'al-furqaan-chiro',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };

    const hubHtml = renderToStaticMarkup(
      React.createElement(ManagementHubModule, {
        lang: 'en',
        user: adminUser,
        settings: DEFAULT_INSTITUTION_SETTINGS,
        allUsers: [adminUser],
        students: [],
        halaqahs: [],
        staff: [],
        attendance: [],
        attendanceSessions: [],
        hifzLogs: [],
        hifzGoals: [],
        exams: [],
        feePlans: [],
        invoices: [],
        payments: [],
        sponsors: [],
        campaigns: [],
        pledges: [],
        donations: [],
        admissions: [],
        books: [],
        bookLoans: [],
        certificates: [],
        notifications: [],
        auditLogs: [],
        assets: [],
        studentDocuments: [],
        generalProfile: DEFAULT_GENERAL_PROFILE,
        portalPhotos: [],
        courseMaterials: [],
        pushPermission: 'default',
        onEnablePush: () => {},
      })
    );
    expect(hubHtml).toContain('data-testid="hub-quick-register-student"');
    expect(hubHtml).toContain('data-testid="hub-quick-register-teacher"');

    const settingsHtml = renderToStaticMarkup(
      React.createElement(SettingsAndAuditModule, {
        lang: 'en',
        user: adminUser,
        settings: DEFAULT_INSTITUTION_SETTINGS,
        allUsers: [adminUser],
        halaqahs: [],
        students: [],
        staff: [],
        auditLogs: [],
      })
    );
    expect(settingsHtml).toContain('data-testid="settings-app-export-center"');
    expect(settingsHtml).toContain('data-testid="export-app-docs-md-btn"');
    expect(settingsHtml).toContain('data-testid="export-app-docs-pdf-btn"');
    expect(settingsHtml).toContain('data-testid="export-app-html-btn"');
    expect(settingsHtml).toContain('data-testid="export-app-code-btn"');

    const updatedSettings = {
      ...DEFAULT_INSTITUTION_SETTINGS,
      institutionNameEn: 'Al-Furqaan Auto-Synced Markaz',
      activeAcademicYear: '2027 / 1448',
    };
    const md = buildSelfUpdatingAppMarkdownDoc({
      settings: updatedSettings,
      students: [],
      halaqahs: [],
      staff: [],
      branches: [],
      subjects: [],
      allUsers: [adminUser],
      manifest: {
        revisionFingerprint: 'AFQ-TEST123456',
        generatedAt: '2026-12-04T00:00:00Z',
        latestSourceModifiedAt: '2026-12-04T00:00:00Z',
        fileCount: 42,
        totalBytes: 120000,
        appName: 'al-furqaan',
        version: '2.1.0',
        collections: ['students', 'staff', 'archivedReports'],
        topFiles: [],
      },
    });
    expect(md).toContain('Al-Furqaan Auto-Synced Markaz');
    expect(md).toContain('AFQ-TEST123456');
    expect(md).toContain('HIFZII QURAANAA');
    expect(md).toContain('D01');

    const exportedHtml = buildSelfUpdatingAppHtmlDocument({
      settings: updatedSettings,
      students: [],
      halaqahs: [],
      staff: [],
      branches: [],
      subjects: [],
      allUsers: [adminUser],
      manifest: null,
    });
    expect(exportedHtml).toContain('<!DOCTYPE html>');
    expect(exportedHtml).toContain('Al-Furqaan Auto-Synced Markaz');
    expect(exportedHtml).toContain('2027 / 1448');

    const zipBuf = buildZipBuffer([
      { path: 'src/App.tsx', content: 'export const appVersion = "live";' },
      { path: 'APP_REVISION_MANIFEST.json', content: '{"revisionFingerprint":"AFQ-TEST123456"}' },
    ]);
    // Standard PKZIP signatures: PK\x03\x04 local header and PK\x05\x06 EOCD
    expect(zipBuf.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
    expect(zipBuf.includes(Buffer.from([0x50, 0x4b, 0x05, 0x06]))).toBe(true);

    // Server route enforces authentication on /api/v1/exports/app-bundle
    const app = express();
    app.use('/api/v1', createApiRouter());
    const srv = app.listen(0);
    const addr = srv.address();
    const port = typeof addr === 'object' && addr ? addr.port : 3009;
    try {
      const unauthRes = await fetch(`http://127.0.0.1:${port}/api/v1/exports/app-bundle?kind=code`);
      expect(unauthRes.status).toBe(401);
    } finally {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
  });

  it('enforces IlmCore multi-tenant scoping, currency/calendar plugins, 5-category RBAC + 2FA policies, SSRF protection, and AI/SaaS UI panels', async () => {
    const {
      DEFAULT_SAAS_TENANTS,
      formatDualCalendarDate,
      formatTenantCurrency,
      formatTenantReceiptId,
      formatTenantStudentId,
      tenantCollectionPath,
    } = await import('../src/lib/tenantScoping.ts');
    const { ROLE_SECURITY_POLICIES, SIDEBAR_GROUPS, requiresTwoFactorForRole } = await import(
      '../src/config/rolesConfig.ts'
    );
    const { computeAtRiskPredictions } = await import('../src/shared/quranData.ts');
    const { isSafePublicWebhookUrl } = await import('../server/routes.ts');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const React = await import('react');
    const { PublicPortalView } = await import('../src/components/PublicPortalView.tsx');
    const { DashboardView } = await import('../src/components/DashboardView.tsx');
    const { GuardianPortalModule, SettingsAndAuditModule } = await import(
      '../src/components/OperationsAndGovernanceModules.tsx'
    );
    const { ExamCenterModule } = await import('../src/features/examinations/ExamCenterModule.tsx');
    const { DEFAULT_GENERAL_PROFILE, DEFAULT_INSTITUTION_SETTINGS } = await import(
      '../src/lib/markazDb.ts'
    );

    // 1. Multi-tenant path guard, prefixes, currencies, and dual calendars
    expect(() => tenantCollectionPath('', 'students')).toThrow(/SecurityViolation/);
    expect(() => tenantCollectionPath('   ', 'invoices')).toThrow(/SecurityViolation/);
    expect(tenantCollectionPath('alfurqaan', '/students/')).toBe('tenants/alfurqaan/students');
    expect(formatTenantStudentId('AFQ', 7, 2026)).toBe('AFQ-2026-0007');
    expect(formatTenantStudentId('DAR', 12, 2026)).toBe('DAR-2026-0012');
    expect(formatTenantReceiptId('AFQ', 42)).toBe('AFQ-RCP-0042');
    expect(formatTenantReceiptId('NOO', 9)).toBe('NOO-RCP-0009');
    expect(formatTenantCurrency(1250, 'ETB')).toContain('ETB');
    expect(formatTenantCurrency(99.5, 'USD')).toContain('$99.50');
    expect(formatTenantCurrency(80, 'GBP')).toContain('£80.00');
    expect(formatTenantCurrency(500, 'SAR')).toContain('SAR');
    expect(formatTenantCurrency(350, 'AED')).toContain('AED');

    const ethCal = formatDualCalendarDate('2026-12-04', 'Ethiopian + Hijri', 'en');
    const gregCal = formatDualCalendarDate('2026-12-04', 'Gregorian + Hijri', 'en');
    expect(ethCal.combined).toContain('E.C.');
    expect(ethCal.hijriLabel.length).toBeGreaterThan(2);
    expect(gregCal.combined).toContain('2026');

    // 2. 5-category RBAC sidebar groups & mandatory 2FA policies
    expect(SIDEBAR_GROUPS).toHaveLength(5);
    expect(ROLE_SECURITY_POLICIES.super_admin.requires2FA).toBe(true);
    expect(ROLE_SECURITY_POLICIES.accountant.requires2FA).toBe(true);
    expect(ROLE_SECURITY_POLICIES.examiner.requires2FA).toBe(true);
    expect(requiresTwoFactorForRole('super_admin')).toBe(true);
    expect(requiresTwoFactorForRole('accountant')).toBe(true);
    expect(requiresTwoFactorForRole('examiner')).toBe(true);
    expect(requiresTwoFactorForRole('mudir')).toBe(false);
    expect(requiresTwoFactorForRole('ustaz')).toBe(false);
    expect(requiresTwoFactorForRole('parent')).toBe(false);

    // 3. Early-warning predictive cohort alerts
    const atRisk = computeAtRiskPredictions(
      [
        {
          id: 'stu-risk-1',
          code: 'AFQ-2026-0101',
          fullName: 'Bilal Hasan',
          halaqahGroup: 'Halaqah Abu Bakr',
          status: 'active',
        },
        {
          id: 'stu-ok-1',
          code: 'AFQ-2026-0102',
          fullName: 'Saara Umar',
          halaqahGroup: 'Halaqah Abu Bakr',
          status: 'active',
        },
      ],
      [
        { recordType: 'student', targetId: 'stu-risk-1', status: 'Absent' },
        { recordType: 'student', targetId: 'stu-risk-1', status: 'Absent' },
        { recordType: 'student', targetId: 'stu-risk-1', status: 'Absent' },
        { recordType: 'student', targetId: 'stu-ok-1', status: 'Present' },
      ],
      [
        { studentId: 'stu-risk-1', grade: 'Needs Revision' },
        { studentId: 'stu-risk-1', grade: 'Needs Revision' },
      ]
    );
    expect(atRisk.some((item) => item.studentId === 'stu-risk-1')).toBe(true);
    expect(atRisk.some((item) => item.studentId === 'stu-ok-1')).toBe(false);

    // 4. Server auth enforcement & SSRF webhook URL validation
    expect(isSafePublicWebhookUrl('http://hooks.example.com/events')).toBe(false);
    expect(isSafePublicWebhookUrl('https://localhost/hook')).toBe(false);
    expect(isSafePublicWebhookUrl('https://127.0.0.1/hook')).toBe(false);
    expect(isSafePublicWebhookUrl('https://169.254.169.254/latest/meta-data')).toBe(false);
    expect(isSafePublicWebhookUrl('https://10.0.0.5/hook')).toBe(false);
    expect(isSafePublicWebhookUrl('https://192.168.1.50/hook')).toBe(false);
    expect(isSafePublicWebhookUrl('https://hooks.ilmcore.cloud/events')).toBe(true);

    const saasApp = express();
    saasApp.use(express.json());
    saasApp.use('/api/v1', createApiRouter());
    const saasSrv = saasApp.listen(0);
    const saasAddr = saasSrv.address();
    const saasPort = typeof saasAddr === 'object' && saasAddr ? saasAddr.port : 3011;
    try {
      const aiRes = await fetch(`http://127.0.0.1:${saasPort}/api/v1/ai/exam-generator`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: 'Tajwid' }),
      });
      expect(aiRes.status).toBe(401);

      const payRes = await fetch(`http://127.0.0.1:${saasPort}/api/v1/payments/verify-webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gateway: 'chapa', invoiceId: 'inv-1', txRef: 'tx-1', amount: 500 }),
      });
      expect(payRes.status).toBe(401);
    } finally {
      await new Promise<void>((resolve) => saasSrv.close(() => resolve()));
    }

    // 5. Render verification across SaaS portals & modules
    const adminUser = {
      uid: 'usr-saas-admin',
      displayName: 'IlmCore Admin',
      email: 'admin@ilmcore.cloud',
      role: 'super_admin' as const,
      preferredLanguage: 'en' as const,
      assignedHalaqahIds: [],
      linkedStudentIds: [],
      active: true,
      institutionId: 'alfurqaan',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };

    const publicHtml = renderToStaticMarkup(
      React.createElement(PublicPortalView, {
        lang: 'en',
        onChangeLang: () => {},
        onSignInGoogle: async () => {},
        signingIn: false,
        authError: null,
        generalProfile: DEFAULT_GENERAL_PROFILE,
        initialRegistrationTab: 'student_admission',
        activeTenant: DEFAULT_SAAS_TENANTS[0],
        tenants: DEFAULT_SAAS_TENANTS,
      })
    );
    expect(publicHtml).toContain('data-testid="ilmcore-portal-mode-switcher"');
    expect(publicHtml).toContain('data-testid="public-student-registration-a4-photo"');

    const dashHtml = renderToStaticMarkup(
      React.createElement(DashboardView, {
        lang: 'en',
        user: adminUser,
        settings: DEFAULT_INSTITUTION_SETTINGS,
        students: [],
        halaqahs: [],
        attendance: [],
        hifzLogs: [],
        exams: [],
        payments: [],
        sponsors: [],
        campaigns: [],
        pledges: [],
        donations: [],
        admissions: [],
        staff: [],
        activeTenant: DEFAULT_SAAS_TENANTS[0],
        onNavigate: () => {},
      })
    );
    expect(dashHtml).toContain('data-testid="dash-early-warning-panel"');

    const guardianHtml = renderToStaticMarkup(
      React.createElement(GuardianPortalModule, {
        lang: 'en',
        user: adminUser,
        students: [
          {
            id: 'stu-g1',
            code: 'AFQ-2026-0001',
            fullName: 'Abdurrahman Ahmad',
            dob: '2014-05-10',
            age: 12,
            gender: 'male',
            guardianIds: [],
            guardianName: 'Ahmad',
            guardianPhone: '+251911223344',
            address: 'Chiro, Oromia',
            halaqahId: 'h1',
            halaqahGroup: 'Halaqah A',
            track: 'full_hifz',
            currentSurah: 'Al-Baqarah',
            juzLevel: 10,
            monthlyFeeETB: 500,
            status: 'active',
            sponsorshipEligible: false,
            enrollmentDate: '2026-01-01',
            admissionSource: 'Direct',
            institutionId: 'alfurqaan',
            createdBy: 'usr-saas-admin',
            createdAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-01T00:00:00Z',
          },
        ],
        hifzLogs: [],
        attendance: [],
        exams: [],
        invoices: [],
        activeTenant: DEFAULT_SAAS_TENANTS[0],
      })
    );
    expect(guardianHtml).toContain('data-testid="guardian-engagement-tabs"');

    const settingsHtml = renderToStaticMarkup(
      React.createElement(SettingsAndAuditModule, {
        lang: 'en',
        user: adminUser,
        settings: DEFAULT_INSTITUTION_SETTINGS,
        allUsers: [adminUser],
        halaqahs: [],
        students: [],
        auditLogs: [],
        activeTenant: DEFAULT_SAAS_TENANTS[0],
        requires2FA: true,
        mfaVerified: false,
      })
    );
    expect(settingsHtml).toContain('id="settings-tenancy"');
    expect(settingsHtml).toContain('id="settings-privacy"');
    expect(settingsHtml).toContain('data-testid="export-app-docs-md-btn"');

    const examHtml = renderToStaticMarkup(
      React.createElement(ExamCenterModule, {
        lang: 'en',
        user: adminUser,
        students: [],
        exams: [],
        certificates: [],
        hifzLogs: [],
        attendance: [],
        studentDocuments: [],
        settings: DEFAULT_INSTITUTION_SETTINGS,
        questionBanks: [],
        examQuestions: [],
        examQuestionKeys: [],
        examBlueprints: [],
        examProjections: [],
        examAttempts: [],
        examRubrics: [],
        examMarkRevisions: [],
        releasedExamReports: [],
        examExportJobs: [],
        initialTab: 'banks',
      })
    );
    expect(examHtml).toContain('data-testid="exam-ai-copilot-panel"');
  });

  it('configures the 6 Al-Furqaan Dameelee Barnootaa tenants, removes duplicate Damee Barnootaa and Guyyaa Dhalootaa from registration, computes monthly guardian reports, and safely exports attendance/fee CSVs', async () => {
    const {
      DEFAULT_SAAS_TENANTS,
      resolveTenantByIdOrSlug,
    } = await import('../src/lib/tenantScoping.ts');
    const {
      buildMonthlyGuardianSummary,
    } = await import('../src/shared/quranData.ts');
    const {
      escapeCsvCell,
      buildCsvString,
      DEFAULT_GENERAL_PROFILE,
      DEFAULT_INSTITUTION_SETTINGS,
    } = await import('../src/lib/markazDb.ts');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const React = await import('react');
    const { StudentsModule, AttendanceModule } = await import('../src/components/AcademicModules.tsx');
    const { PublicPortalView } = await import('../src/components/PublicPortalView.tsx');
    const { GuardianPortalModule, ReportsAndAiModule } = await import(
      '../src/components/OperationsAndGovernanceModules.tsx'
    );
    const { FinanceModule } = await import('../src/components/FinanceAndCareModules.tsx');
    const { ManagementHubModule } = await import('../src/components/ManagementHubModule.tsx');

    // 1. Official 6 Al-Furqaan Dameelee Barnootaa (Tenants)
    expect(DEFAULT_SAAS_TENANTS).toHaveLength(6);
    expect(DEFAULT_SAAS_TENANTS.map((t) => t.name)).toEqual([
      'D01. Damee Masjiid-Annuur (In person)',
      "D02. Damee Tadriisul-Qur'aan (In person)",
      'D03. Damee Masjiidul-Hayaat (In person)',
      'D04. Damee Masjiid-Assalaam (In person)',
      'D05. Damee Al-Furqaan Academy (Online)',
      'D06. Damee Al-Furqaan Halaqaa (Online)',
    ]);
    expect(DEFAULT_SAAS_TENANTS.map((t) => t.deliveryMode)).toEqual([
      'In person',
      'In person',
      'In person',
      'In person',
      'Online',
      'Online',
    ]);
    expect(resolveTenantByIdOrSlug('alfurqaan').tenantId).toBe('d01');
    expect(resolveTenantByIdOrSlug('D05').slug).toBe('d05-alfurqaan-academy');

    const adminUser: UserProfile = {
      uid: 'usr-admin-test',
      displayName: 'Al-Furqaan Mudir',
      email: 'mudir@alfurqaan.org',
      role: 'super_admin',
      preferredLanguage: 'om',
      assignedHalaqahIds: [],
      linkedStudentIds: [],
      active: true,
      institutionId: 'd01',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };

    const sampleStudent: Student = {
      id: 'stu-monthly-1',
      code: 'D01-2026-0001',
      fullName: 'Abdurrahman Ahmad',
      dob: '',
      age: 12,
      gender: 'male',
      guardianIds: ['g-1'],
      guardianName: 'Ahmad Ali',
      guardianPhone: '+251911223344',
      address: 'Chiro, Oromia',
      halaqahId: 'hlq-1',
      halaqahGroup: 'Halaqah Abu Bakr',
      branchCode: 'D01',
      branchCodes: ['D01'],
      program: 'HIFZII',
      sagantaaBarnootaa: ['HIFZII'],
      track: 'full_hifz',
      currentSurah: 'Al-Mulk',
      juzLevel: 14,
      monthlyFeeETB: 500,
      status: 'active',
      sponsorshipEligible: false,
      enrollmentDate: '2026-01-10',
      admissionSource: 'Direct',
      institutionId: 'd01',
      createdBy: 'usr-admin-test',
      createdAt: '2026-01-10T00:00:00Z',
      updatedAt: '2026-01-10T00:00:00Z',
    };

    // 2. Student registration form keeps multi-select Dameelee Barnootaa, removes duplicate Damee Barnootaa & Guyyaa Dhalootaa
    const studentsRegHtml = renderToStaticMarkup(
      React.createElement(StudentsModule, {
        lang: 'om',
        user: adminUser,
        students: [sampleStudent],
        halaqahs: [],
        hifzLogs: [],
        attendance: [],
        exams: [],
        invoices: [],
        payments: [],
        studentDocuments: [],
        settings: DEFAULT_INSTITUTION_SETTINGS,
        navFocus: {
          menuId: 'menu_people',
          subItemId: 'people_students',
          subMode: 'register',
          nonce: 99,
        },
      })
    );
    expect(studentsRegHtml).toContain('Dameelee Barnootaa (Tokko ykn Isaa Ol Filadhu)');
    expect(studentsRegHtml).not.toContain('Guyyaa Dhalootaa');
    expect(studentsRegHtml).not.toContain('>Damee Barnootaa<');

    const publicRegHtml = renderToStaticMarkup(
      React.createElement(PublicPortalView, {
        lang: 'om',
        onChangeLang: () => {},
        onSignInGoogle: async () => {},
        signingIn: false,
        authError: null,
        generalProfile: DEFAULT_GENERAL_PROFILE,
        initialRegistrationTab: 'student_admission',
        activeTenant: DEFAULT_SAAS_TENANTS[0],
        tenants: DEFAULT_SAAS_TENANTS,
      })
    );
    expect(publicRegHtml).toContain('Dameelee Barnootaa (Tokko ykn Isaa Ol Filadhu)');
    expect(publicRegHtml).not.toContain('Guyyaa Dhalootaa');
    expect(publicRegHtml).toContain('D01.');
    expect(publicRegHtml).toContain('D06.');
    expect(publicRegHtml).toContain('Online');

    // 3. Automated monthly guardian progress & attendance summary aggregation + UI hooks
    const monthlySummary = buildMonthlyGuardianSummary({
      student: sampleStudent,
      monthYYYYMM: '2026-12',
      attendance: [
        { recordType: 'student', targetId: 'stu-monthly-1', date: '2026-12-01', status: 'Present' },
        { recordType: 'student', targetId: 'stu-monthly-1', date: '2026-12-02', status: 'Late' },
        { recordType: 'student', targetId: 'stu-monthly-1', date: '2026-12-03', status: 'Absent' },
        { recordType: 'student', targetId: 'stu-monthly-1', date: '2026-12-04', status: 'Present' },
        { recordType: 'student', targetId: 'stu-monthly-1', date: '2026-11-30', status: 'Absent' },
      ],
      hifzLogs: [
        {
          studentId: 'stu-monthly-1',
          date: '2026-12-02',
          currentSurah: 'Al-Qalam',
          sabaqRange: '1-20',
          sabaqPages: 2.5,
          grade: 'Mumtaz',
        },
        {
          studentId: 'stu-monthly-1',
          date: '2026-12-04',
          currentSurah: 'Al-Haqqah',
          sabaqRange: '1-15',
          sabaqPages: 1.5,
          grade: 'Jayyid',
        },
      ],
      exams: [
        {
          studentId: 'stu-monthly-1',
          examDate: '2026-12-05',
          examType: 'Monthly Assessment',
          juzTested: 'Juz 14',
          totalScore: 92,
          grade: 'Mumtaz',
          approvalStatus: 'published',
        },
        {
          studentId: 'stu-monthly-1',
          examDate: '2026-12-05',
          examType: 'Draft Quiz',
          juzTested: 'Juz 14',
          totalScore: 40,
          grade: 'Needs Revision',
          approvalStatus: 'draft',
        },
      ],
    });
    expect(monthlySummary.totalSessions).toBe(4);
    expect(monthlySummary.presentCount).toBe(2);
    expect(monthlySummary.lateCount).toBe(1);
    expect(monthlySummary.absentCount).toBe(1);
    expect(monthlySummary.attendanceRatePct).toBe(75);
    expect(monthlySummary.totalSabaqPages).toBe(4);
    expect(monthlySummary.hifzEntriesCount).toBe(2);
    expect(monthlySummary.latestSurah).toBe('Al-Haqqah');
    expect(monthlySummary.monthlyExamsCount).toBe(1);
    expect(monthlySummary.averageExamScore).toBe(92);

    const guardianMonthlyHtml = renderToStaticMarkup(
      React.createElement(GuardianPortalModule, {
        lang: 'en',
        user: adminUser,
        students: [sampleStudent],
        hifzLogs: [],
        attendance: [],
        exams: [],
        invoices: [],
        activeTenant: DEFAULT_SAAS_TENANTS[0],
      })
    );
    expect(guardianMonthlyHtml).toContain('data-testid="guardian-monthly-progress-summary"');
    expect(guardianMonthlyHtml).toContain('data-testid="guardian-download-monthly-pdf-btn"');

    const reportsMonthlyHtml = renderToStaticMarkup(
      React.createElement(ReportsAndAiModule, {
        lang: 'en',
        user: adminUser,
        students: [sampleStudent],
        attendance: [],
        hifzLogs: [],
        exams: [],
        invoices: [],
        payments: [],
        sponsors: [],
        settings: DEFAULT_INSTITUTION_SETTINGS,
      })
    );
    expect(reportsMonthlyHtml).toContain('data-testid="automated-guardian-monthly-reports-card"');
    expect(reportsMonthlyHtml).toContain('data-testid="export-guardian-summaries-csv-btn"');
    expect(reportsMonthlyHtml).toContain('data-testid="dispatch-guardian-monthly-reports-btn"');
    expect(reportsMonthlyHtml).toContain('data-testid="reports-guardian-monthly-pdf-btn"');

    // 4. Formula-safe CSV builder & attendance/fee payment CSV export buttons
    expect(escapeCsvCell('=CMD("calc")')).toBe(`"'=CMD(""calc"")"`);
    expect(escapeCsvCell('+1+1')).toBe("'+1+1");
    expect(escapeCsvCell('-SUM(A1)')).toBe("'-SUM(A1)");
    expect(escapeCsvCell('@SUM')).toBe("'@SUM");
    const csvOutput = buildCsvString(['Name', 'Amount'], [['Abdurrahman, Ali', 500]]);
    expect(csvOutput).toBe('Name,Amount\n"Abdurrahman, Ali",500');

    const attendanceHtml = renderToStaticMarkup(
      React.createElement(AttendanceModule, {
        lang: 'en',
        user: adminUser,
        students: [sampleStudent],
        staff: [],
        halaqahs: [],
        attendance: [],
        settings: DEFAULT_INSTITUTION_SETTINGS,
      })
    );
    expect(attendanceHtml).toContain('data-testid="export-attendance-logs-csv-btn"');

    const financeHtml = renderToStaticMarkup(
      React.createElement(FinanceModule, {
        lang: 'en',
        user: adminUser,
        students: [sampleStudent],
        feePlans: [],
        invoices: [],
        payments: [],
        tenant: DEFAULT_SAAS_TENANTS[0],
      })
    );
    expect(financeHtml).toContain('data-testid="export-fee-payments-csv-btn"');

    const hubHtml = renderToStaticMarkup(
      React.createElement(ManagementHubModule, {
        lang: 'en',
        user: adminUser,
        settings: DEFAULT_INSTITUTION_SETTINGS,
        allUsers: [adminUser],
        students: [sampleStudent],
        halaqahs: [],
        staff: [],
        attendance: [],
        attendanceSessions: [],
        hifzLogs: [],
        hifzGoals: [],
        exams: [],
        feePlans: [],
        invoices: [],
        payments: [],
        sponsors: [],
        campaigns: [],
        pledges: [],
        donations: [],
        admissions: [],
        books: [],
        bookLoans: [],
        certificates: [],
        notifications: [],
        auditLogs: [],
        assets: [],
        studentDocuments: [],
        generalProfile: DEFAULT_GENERAL_PROFILE,
        portalPhotos: [],
        courseMaterials: [],
        pushPermission: 'default',
        onEnablePush: () => {},
        activeTenant: DEFAULT_SAAS_TENANTS[0],
      })
    );
    expect(hubHtml).toContain('data-testid="hub-export-attendance-csv-btn"');
    expect(hubHtml).toContain('data-testid="hub-export-fee-payments-csv-btn"');
  });

  it('exports filtered student directory as formal PDF and renders the monthly consolidated attendance & Hifz progress dashboard widget', async () => {
    const { buildMonthlyConsolidatedDashboardSummary } = await import('../src/shared/quranData.ts');
    const { exportFilteredStudentsListPdf } = await import('../src/lib/pdfReports.ts');
    const { DEFAULT_INSTITUTION_SETTINGS } = await import('../src/lib/markazDb.ts');
    const { DEFAULT_SAAS_TENANTS } = await import('../src/lib/tenantScoping.ts');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const React = await import('react');
    const { StudentsModule } = await import('../src/components/AcademicModules.tsx');
    const { DashboardView } = await import('../src/components/DashboardView.tsx');

    const adminUser: UserProfile = {
      uid: 'usr-admin-consolidated',
      displayName: 'Al-Furqaan Director',
      email: 'director@alfurqaan.org',
      role: 'super_admin',
      preferredLanguage: 'en',
      assignedHalaqahIds: [],
      linkedStudentIds: [],
      active: true,
      institutionId: 'd01',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };

    const studentsList: Student[] = [
      {
        id: 'stu-c1',
        code: 'D01-2026-0001',
        fullName: 'Abdurrahman Yusuf',
        dob: '',
        age: 13,
        gender: 'male',
        guardianIds: [],
        guardianName: 'Yusuf Ahmad',
        guardianPhone: '+251911223344',
        address: 'Chiro',
        halaqahId: 'hlq-a',
        halaqahGroup: 'Halaqah Abu Bakr',
        branchCode: 'D01',
        branchCodes: ['D01'],
        program: 'HIFZII QURAANAA',
        sagantaaBarnootaa: ['HIFZII QURAANAA'],
        track: 'full_hifz',
        currentSurah: 'Al-Mulk',
        juzLevel: 18,
        monthlyFeeETB: 500,
        status: 'active',
        sponsorshipEligible: true,
        enrollmentDate: '2026-01-01',
        admissionSource: 'Direct',
        institutionId: 'd01',
        createdBy: 'usr-admin-consolidated',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
      {
        id: 'stu-c2',
        code: 'D05-2026-0002',
        fullName: 'Maryam Ibrahim',
        dob: '',
        age: 11,
        gender: 'female',
        guardianIds: [],
        guardianName: 'Ibrahim Musa',
        guardianPhone: '+251922334455',
        address: 'Online',
        halaqahId: 'hlq-b',
        halaqahGroup: 'Halaqah Khadijah',
        branchCode: 'D05',
        branchCodes: ['D05'],
        program: 'NAZIRAH',
        sagantaaBarnootaa: ['NAZIRAH'],
        track: 'nazirah_tajweed',
        currentSurah: 'Al-Naba',
        juzLevel: 6,
        monthlyFeeETB: 600,
        status: 'active',
        sponsorshipEligible: false,
        enrollmentDate: '2026-01-02',
        admissionSource: 'Online',
        institutionId: 'd05',
        createdBy: 'usr-admin-consolidated',
        createdAt: '2026-01-02T00:00:00Z',
        updatedAt: '2026-01-02T00:00:00Z',
      },
    ];

    // 1. Formal PDF generation for filtered students
    const pdfResult = await exportFilteredStudentsListPdf({
      students: [studentsList[0]],
      filterSummary: 'Status: active · Damee: D01',
      institutionName: 'Markazul-Furqaan',
      preparedBy: 'Al-Furqaan Director',
      saveDownload: false,
    });
    expect(pdfResult.rowCount).toBe(1);
    expect(pdfResult.fileName).toMatch(/^AlFurqaan_Filtered_Students_\d{4}-\d{2}-\d{2}\.pdf$/);
    expect(pdfResult.verificationCode).toContain('AFQ-STU');

    const emptyPdfResult = await exportFilteredStudentsListPdf({
      students: [],
      filterSummary: 'Status: archived',
      saveDownload: false,
    });
    expect(emptyPdfResult.rowCount).toBe(0);

    // 2. Monthly Consolidated Attendance & Hifz Progress Summary aggregator
    const consolidated = buildMonthlyConsolidatedDashboardSummary({
      monthYYYYMM: '2026-12',
      students: studentsList,
      halaqahs: [
        { id: 'hlq-a', name: 'Halaqah Abu Bakr' },
        { id: 'hlq-b', name: 'Halaqah Khadijah' },
      ],
      attendance: [
        { recordType: 'student', targetId: 'stu-c1', halaqahId: 'hlq-a', date: '2026-12-01', status: 'Present' },
        { recordType: 'student', targetId: 'stu-c1', halaqahId: 'hlq-a', date: '2026-12-02', status: 'Late' },
        { recordType: 'student', targetId: 'stu-c2', halaqahId: 'hlq-b', date: '2026-12-01', status: 'Absent' },
        { recordType: 'student', targetId: 'stu-c2', halaqahId: 'hlq-b', date: '2026-12-02', status: 'Present' },
        { recordType: 'student', targetId: 'stu-c1', halaqahId: 'hlq-a', date: '2026-11-30', status: 'Absent' },
        { recordType: 'staff', targetId: 'stf-1', date: '2026-12-01', status: 'Present' },
      ],
      hifzLogs: [
        { studentId: 'stu-c1', halaqahId: 'hlq-a', date: '2026-12-01', sabaqPages: 2.5, grade: 'Mumtaz' },
        { studentId: 'stu-c1', halaqahId: 'hlq-a', date: '2026-12-02', sabaqPages: 1.5, grade: 'Jayyid Jiddan' },
        { studentId: 'stu-c2', halaqahId: 'hlq-b', date: '2026-12-02', sabaqPages: 1.0, grade: 'Mumtaz' },
        { studentId: 'stu-c1', halaqahId: 'hlq-a', date: '2026-11-28', sabaqPages: 5.0, grade: 'Mumtaz' },
      ],
      hifzGoals: [
        { studentId: 'stu-c1', date: '2026-12-01', status: 'achieved' },
        { studentId: 'stu-c2', date: '2026-12-02', status: 'active' },
      ],
    });
    expect(consolidated.monthYYYYMM).toBe('2026-12');
    expect(consolidated.attendanceTotal).toBe(4);
    expect(consolidated.presentCount).toBe(2);
    expect(consolidated.lateCount).toBe(1);
    expect(consolidated.absentCount).toBe(1);
    expect(consolidated.attendanceRatePct).toBe(75);
    expect(consolidated.hifzLogsCount).toBe(3);
    expect(consolidated.totalSabaqPages).toBe(5);
    expect(consolidated.uniqueHifzLearners).toBe(2);
    expect(consolidated.mumtazCount).toBe(2);
    expect(consolidated.mumtazRatePct).toBe(67);
    expect(consolidated.goalsTotal).toBe(2);
    expect(consolidated.goalsAchieved).toBe(1);
    expect(consolidated.goalCompletionPct).toBe(50);
    expect(consolidated.averageJuzLevel).toBe(12);
    expect(consolidated.dailySeries).toHaveLength(31);
    expect(consolidated.byHalaqah[0].halaqahName).toBe('Halaqah Abu Bakr');
    expect(consolidated.byHalaqah[0].sabaqPages).toBe(4);
    expect(consolidated.byHalaqah[0].attendanceRatePct).toBe(100);

    // 3. UI verification via SSR
    const studentsDirHtml = renderToStaticMarkup(
      React.createElement(StudentsModule, {
        lang: 'en',
        user: adminUser,
        students: studentsList,
        halaqahs: [],
        hifzLogs: [],
        attendance: [],
        exams: [],
        invoices: [],
        payments: [],
        studentDocuments: [],
        settings: DEFAULT_INSTITUTION_SETTINGS,
      })
    );
    expect(studentsDirHtml).toContain('data-testid="students-branch-filter"');
    expect(studentsDirHtml).toContain('data-testid="export-filtered-students-pdf-btn"');
    expect(studentsDirHtml).toContain('Export Filtered PDF (2)');

    const dashWidgetHtml = renderToStaticMarkup(
      React.createElement(DashboardView, {
        lang: 'en',
        user: adminUser,
        settings: DEFAULT_INSTITUTION_SETTINGS,
        students: studentsList,
        halaqahs: [
          {
            id: 'hlq-a',
            name: 'Halaqah Abu Bakr',
            level: 'Level 1',
            track: 'full_hifz',
            muallimId: 'stf-1',
            muallimName: 'Ustaz Ahmad',
            schedule: 'Morning',
            shift: 'morning',
            classroom: 'Room A',
            capacity: 25,
            active: true,
            createdAt: '2026-01-01T00:00:00Z',
          },
        ],
        attendance: [
          {
            id: 'att-1',
            recordType: 'student',
            targetId: 'stu-c1',
            targetName: 'Abdurrahman Yusuf',
            targetCode: 'D01-2026-0001',
            halaqahId: 'hlq-a',
            date: '2026-12-01',
            session: 'morning',
            status: 'Present',
            recordedBy: 'usr-admin-consolidated',
            createdAt: '2026-12-01T08:00:00Z',
          },
        ],
        hifzLogs: [
          {
            id: 'hl-1',
            studentId: 'stu-c1',
            studentName: 'Abdurrahman Yusuf',
            studentCode: 'D01-2026-0001',
            halaqahId: 'hlq-a',
            date: '2026-12-01',
            currentSurah: 'Al-Mulk',
            sabaqRange: '1-10',
            sabaqPages: 2,
            sabqiJuz: 'Juz 18',
            manzilJuz: 'Juz 17',
            grade: 'Mumtaz',
            muallimId: 'stf-1',
            muallimName: 'Ustaz Ahmad',
            reviewStatus: 'reviewed',
            createdAt: '2026-12-01T09:00:00Z',
          },
        ],
        exams: [],
        payments: [],
        sponsors: [],
        campaigns: [],
        pledges: [],
        donations: [],
        admissions: [],
        staff: [],
        activeTenant: DEFAULT_SAAS_TENANTS[0],
        onNavigate: () => {},
      })
    );
    expect(dashWidgetHtml).toContain('data-testid="dash-monthly-consolidated-widget"');
    expect(dashWidgetHtml).toContain('data-testid="dash-monthly-consolidated-picker"');
    expect(dashWidgetHtml).toContain('data-testid="dash-monthly-consolidated-pdf-btn"');
    expect(dashWidgetHtml).toContain('Monthly Consolidated Attendance &amp; Hifz Progress Summary');
  });
});



