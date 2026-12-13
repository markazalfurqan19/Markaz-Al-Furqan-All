import { addDoc, collection } from 'firebase/firestore';
import {
  buildParentAbsenceWhatsAppMessage,
  computeStudentAbsenceSummary,
  maskPhoneForDisplay,
  normalizeWhatsAppPhone,
} from '../shared/quranData.ts';
import type { AttendanceRecord, MarkazLanguage, Student } from '../shared/types.ts';
import { db, firebaseAuth, handleFirestoreError, OperationType } from './firebase.ts';
import { logAuditEvent } from './markazDb.ts';

export interface WhatsAppAbsenceDispatchResult {
  studentId: string;
  studentName: string;
  studentCode: string;
  deliveryStatus: 'sent' | 'queued' | 'failed' | 'no_phone';
  provider: string;
  maskedPhone: string;
  messageText: string;
  waMeUrl: string;
  providerMessageId?: string;
  error?: string;
  dispatchedAt: string;
}

export async function dispatchAutomatedParentAbsenceWhatsApp(params: {
  student: Student;
  halaqahName?: string;
  date: string;
  session: AttendanceRecord['session'];
  reason?: string;
  language: MarkazLanguage;
  attendance: AttendanceRecord[];
  actorRole: string;
}): Promise<WhatsAppAbsenceDispatchResult> {
  const { student, halaqahName, date, session, reason, language, attendance, actorRole } = params;
  const monthPrefix = date.slice(0, 7);
  const summary = computeStudentAbsenceSummary(student.id, attendance, monthPrefix, true);

  const normalized = normalizeWhatsAppPhone(student.guardianPhone || '');
  const messageText = buildParentAbsenceWhatsAppMessage({
    language,
    studentName: student.fullName,
    studentCode: student.code,
    guardianName: student.guardianName,
    halaqahName: halaqahName || student.halaqahGroup || '',
    date,
    session,
    reason,
    summary,
  });

  if (!normalized.valid) {
    return {
      studentId: student.id,
      studentName: student.fullName,
      studentCode: student.code,
      deliveryStatus: 'no_phone',
      provider: 'none',
      maskedPhone: '—',
      messageText,
      waMeUrl: '',
      error: 'Guardian phone number is missing or invalid in student profile.',
      dispatchedAt: new Date().toISOString(),
    };
  }

  const maskedPhone = maskPhoneForDisplay(normalized.e164);
  const fallbackWaMe = `https://wa.me/${normalized.digits}?text=${encodeURIComponent(messageText)}`;

  let deliveryStatus: 'sent' | 'queued' | 'failed' = 'queued';
  let provider = 'whatsapp_dispatch_queue';
  let providerMessageId = '';
  let waMeUrl = fallbackWaMe;
  let errorMsg: string | undefined;

  try {
    const idToken = await firebaseAuth.currentUser?.getIdToken();
    if (idToken) {
      const res = await fetch('/api/v1/whatsapp/absence-report', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          studentId: student.id,
          studentName: student.fullName,
          studentCode: student.code,
          guardianName: student.guardianName,
          guardianPhone: normalized.e164,
          halaqahName: halaqahName || student.halaqahGroup || '',
          date,
          session,
          reason: reason || '',
          language,
          summary,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        deliveryStatus?: 'sent' | 'queued' | 'failed';
        provider?: string;
        providerMessageId?: string;
        waMeUrl?: string;
        error?: string;
      };

      if (json.deliveryStatus) deliveryStatus = json.deliveryStatus;
      if (json.provider) provider = json.provider;
      if (json.providerMessageId) providerMessageId = json.providerMessageId;
      if (json.waMeUrl) waMeUrl = json.waMeUrl;
      if (!res.ok) {
        deliveryStatus = 'failed';
        errorMsg = json.error || `Dispatch failed (${res.status})`;
      }
    }
  } catch (err) {
    deliveryStatus = 'queued';
    errorMsg = err instanceof Error ? err.message : 'Network fallback to WhatsApp queue';
  }

  const notifTitle = `WhatsApp Absence Report · ${student.code} (${student.fullName})`.slice(0, 155);
  const safeNotifBody = `${date} (${session}) · Present: ${summary.presentDays}, Absent: ${summary.absentDays}, Late: ${summary.lateDays} (${summary.attendanceRate}%) · Recipient: ${maskedPhone}`.slice(
    0,
    980
  );

  try {
    await addDoc(collection(db, 'notifications'), {
      recipientRole: 'director',
      recipientUid: '',
      title: notifTitle,
      message: safeNotifBody,
      channel: 'whatsapp',
      language,
      deliveryStatus,
      consentVerified: true,
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'notifications');
  }

  await logAuditEvent({
    actorRole,
    action: 'AUTO_WHATSAPP_ABSENCE_REPORT',
    entity: 'notifications',
    entityId: student.id,
    summary: `Dispatched WhatsApp absence summary for ${student.code} (${maskedPhone}) [${deliveryStatus}:${provider}]`,
  });

  return {
    studentId: student.id,
    studentName: student.fullName,
    studentCode: student.code,
    deliveryStatus,
    provider,
    maskedPhone,
    messageText,
    waMeUrl,
    providerMessageId,
    error: errorMsg,
    dispatchedAt: new Date().toISOString(),
  };
}
