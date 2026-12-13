import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { addDoc, collection } from 'firebase/firestore';
import jsQR from 'jsqr';
import { Camera, CheckCircle2, QrCode, Upload, VideoOff, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import { logAuditEvent } from '../lib/markazDb.ts';
import { t } from '../shared/i18n.ts';
import { parseSessionQrToken } from '../shared/quranData.ts';
import type {
  AttendanceRecord,
  AttendanceSessionRecord,
  MarkazLanguage,
  StaffMember,
  Student,
  UserProfile,
} from '../shared/types.ts';

interface QrAttendanceScannerModalProps {
  lang: MarkazLanguage;
  user: UserProfile;
  defaultMode: 'student' | 'staff';
  students: Student[];
  staff: StaffMember[];
  attendance: AttendanceRecord[];
  attendanceSessions: AttendanceSessionRecord[];
  onClose: () => void;
  onSuccess: (summary: string) => void;
}

export const QrAttendanceScannerModal: React.FC<QrAttendanceScannerModalProps> = ({
  lang,
  user,
  defaultMode,
  students,
  staff,
  attendance,
  attendanceSessions,
  onClose,
  onSuccess,
}) => {
  const [targetType, setTargetType] = useState<'student' | 'staff'>(defaultMode);
  const [selectedTargetId, setSelectedTargetId] = useState<string>('');
  const [checkInStatus, setCheckInStatus] = useState<'Present' | 'Late'>('Present');
  const [manualToken, setManualToken] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanResultMsg, setScanResultMsg] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastDecodedRef = useRef<{ token: string; ts: number }>({ token: '', ts: 0 });

  const activeStudents = useMemo(
    () => students.filter((s) => s.status === 'active'),
    [students]
  );
  const activeStaff = useMemo(
    () => staff.filter((st) => st.employmentStatus === 'active'),
    [staff]
  );

  // Auto-select sensible default target based on user role & mode
  useEffect(() => {
    if (targetType === 'staff') {
      const matchedStaff = activeStaff.find(
        (st) =>
          (st.email && user.email && st.email.toLowerCase() === user.email.toLowerCase()) ||
          st.fullName.toLowerCase() === user.displayName.toLowerCase()
      );
      setSelectedTargetId(matchedStaff?.id || activeStaff[0]?.id || user.uid);
    } else {
      const linkedFirst =
        user.linkedStudentIds?.length
          ? activeStudents.find((s) => user.linkedStudentIds.includes(s.id))
          : null;
      setSelectedTargetId(linkedFirst?.id || activeStudents[0]?.id || '');
    }
  }, [targetType, activeStaff, activeStudents, user]);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const processQrToken = useCallback(
    async (rawToken: string) => {
      const parsed = parseSessionQrToken(rawToken);
      if (!parsed) {
        setScanError('Unrecognized QR code. Please scan a valid Al-Furqaan session QR token.');
        return;
      }

      // Check active session registry if present in Firestore
      const matchingSession = attendanceSessions.find((s) => s.token === parsed.token);
      if (matchingSession && !matchingSession.active) {
        setScanError('This session QR code has been deactivated or expired.');
        return;
      }
      if (matchingSession && matchingSession.expiresAt) {
        const expMs = Date.parse(matchingSession.expiresAt);
        if (!Number.isNaN(expMs) && Date.now() > expMs) {
          setScanError('This daily session QR code has expired.');
          return;
        }
      }

      const resolvedRecordType = matchingSession?.recordType || parsed.recordType;
      const resolvedHalaqahId = matchingSession?.halaqahId || parsed.halaqahId;

      let targetId = selectedTargetId;
      let targetName = '';
      let targetCode = '';
      let halaqahId = '';

      if (resolvedRecordType === 'staff') {
        const stMember = activeStaff.find((st) => st.id === targetId) ||
          activeStaff.find(
            (st) => st.email && user.email && st.email.toLowerCase() === user.email.toLowerCase()
          );
        if (stMember) {
          targetId = stMember.id;
          targetName = stMember.fullName;
          targetCode = stMember.staffCode;
        } else {
          targetId = user.uid;
          targetName = user.displayName;
          targetCode = 'STAFF';
        }
      } else {
        const stu = activeStudents.find((s) => s.id === targetId);
        if (!stu) {
          setScanError('Please select a student before scanning a student attendance QR code.');
          return;
        }
        if (resolvedHalaqahId && stu.halaqahId && stu.halaqahId !== resolvedHalaqahId) {
          setScanError(
            `${stu.fullName} belongs to ${stu.halaqahGroup || 'another Halaqah'}, not the Halaqah scoped to this QR code.`
          );
          return;
        }
        targetId = stu.id;
        targetName = stu.fullName;
        targetCode = stu.code;
        halaqahId = stu.halaqahId || '';
      }

      const alreadyRecorded = attendance.some(
        (a) =>
          a.recordType === resolvedRecordType &&
          a.targetId === targetId &&
          a.date === parsed.date &&
          a.session === parsed.session
      );
      if (alreadyRecorded) {
        setScanError(
          `Attendance is already recorded for ${targetName} (${parsed.date} · ${parsed.session}).`
        );
        return;
      }

      setProcessing(true);
      setScanError(null);
      try {
        const ref = await addDoc(collection(db, 'attendance'), {
          recordType: resolvedRecordType,
          targetId,
          targetName,
          targetCode,
          halaqahId,
          date: parsed.date,
          session: parsed.session,
          status: checkInStatus,
          reason: 'Checked in via camera QR session scan',
          qrVerified: true,
          sessionToken: parsed.token,
          recordedBy: user.uid,
          createdAt: new Date().toISOString(),
        });

        await logAuditEvent({
          actorRole: user.role,
          action: 'QR_ATTENDANCE_CHECKIN',
          entity: 'attendance',
          entityId: ref.id,
          summary: `QR camera check-in (${checkInStatus}) for ${targetCode || targetId} on ${parsed.date} (${parsed.session})`,
        });

        const msg = `${targetName} marked ${checkInStatus} (${parsed.date} · ${parsed.session})`;
        setScanResultMsg(msg);
        setManualToken('');
        onSuccess(msg);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'attendance');
      } finally {
        setProcessing(false);
      }
    },
    [
      activeStaff,
      activeStudents,
      attendance,
      attendanceSessions,
      checkInStatus,
      onSuccess,
      selectedTargetId,
      user,
    ]
  );

  const scanFrameLoop = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !streamRef.current) return;

    if (video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'dontInvert',
        });
        if (code && code.data) {
          const now = Date.now();
          if (
            code.data !== lastDecodedRef.current.token ||
            now - lastDecodedRef.current.ts > 3500
          ) {
            lastDecodedRef.current = { token: code.data, ts: now };
            void processQrToken(code.data);
          }
        }
      }
    }
    rafRef.current = requestAnimationFrame(scanFrameLoop);
  }, [processQrToken]);

  const startCamera = async () => {
    setCameraError(null);
    setScanError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        'Device camera API is unavailable in this browser. Use QR image upload or paste the session token below.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      rafRef.current = requestAnimationFrame(scanFrameLoop);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to access camera. Check browser camera permissions.';
      setCameraError(message);
      stopCamera();
    }
  };

  const handleImageFileQrScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanError(null);
    setScanResultMsg(null);
    const objUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Failed to load QR image file.'));
        el.src = objUrl;
      });
      const canvas = canvasRef.current || document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas context unavailable.');
      ctx.drawImage(img, 0, 0);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = jsQR(imageData.data, imageData.width, imageData.height);
      if (!decoded || !decoded.data) {
        setScanError('No valid QR code was detected in the uploaded image.');
        return;
      }
      await processQrToken(decoded.data);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'QR image decoding failed.');
    } finally {
      URL.revokeObjectURL(objUrl);
      e.target.value = '';
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualToken.trim()) return;
    await processQrToken(manualToken.trim());
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#D6E3DA] bg-white p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-[#EAF3ED] pb-3">
          <div className="flex items-center gap-2">
            <QrCode className="h-4 w-4 text-[#145A32]" />
            <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
              {t(lang, 'scannerTitle')}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="rounded-lg p-1.5 text-[#4A6355] hover:bg-[#EAF3ED]"
            aria-label="Close scanner"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Who is checking in + status */}
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-[#4A6355]">Type</label>
            <select
              value={targetType}
              onChange={(e) => setTargetType(e.target.value as 'student' | 'staff')}
              className="w-full rounded-lg border border-[#D6E3DA] px-2.5 py-2 text-xs"
            >
              <option value="student">{t(lang, 'studentAttendance')}</option>
              <option value="staff">{t(lang, 'staffAttendance')}</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-[11px] font-semibold text-[#4A6355]">
              {t(lang, 'scannerTargetLabel')}
            </label>
            <select
              value={selectedTargetId}
              onChange={(e) => setSelectedTargetId(e.target.value)}
              className="w-full rounded-lg border border-[#D6E3DA] px-2.5 py-2 text-xs"
            >
              {targetType === 'student' ? (
                activeStudents.length === 0 ? (
                  <option value="">No active students</option>
                ) : (
                  activeStudents.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.fullName}
                    </option>
                  ))
                )
              ) : activeStaff.length === 0 ? (
                <option value={user.uid}>{user.displayName} (Current Account)</option>
              ) : (
                activeStaff.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.staffCode} — {st.fullName}
                  </option>
                ))
              )}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-[#4A6355]">{t(lang, 'scannerMarkAs')}:</span>
            {(['Present', 'Late'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setCheckInStatus(st)}
                className={`rounded-lg border px-3 py-1 text-xs font-semibold ${
                  checkInStatus === st
                    ? 'border-[#145A32] bg-[#145A32] text-white'
                    : 'border-[#D6E3DA] bg-[#F9FBF9] text-[#334E3F]'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {!cameraActive ? (
              <button
                type="button"
                onClick={() => void startCamera()}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#145A32] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#0B3D2E]"
              >
                <Camera className="h-3.5 w-3.5" />
                <span>Start Camera</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={stopCamera}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3.5 py-1.5 text-xs font-bold text-red-800"
              >
                <VideoOff className="h-3.5 w-3.5" />
                <span>Stop Camera</span>
              </button>
            )}
          </div>
        </div>

        {/* Camera Viewport */}
        <div className="relative overflow-hidden rounded-xl border border-[#D6E3DA] bg-[#0B3D2E]/95">
          <video
            ref={videoRef}
            playsInline
            muted
            className={`h-56 w-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
          />
          {!cameraActive && (
            <div className="flex h-44 flex-col items-center justify-center gap-2 px-4 text-center text-xs text-[#DCEBE1]">
              <Camera className="h-7 w-7 text-[#E6C573]" />
              <p>{t(lang, 'scannerListening')}</p>
            </div>
          )}
          {cameraActive && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="h-36 w-36 rounded-xl border-2 border-[#E6C573] shadow-[0_0_0_9999px_rgba(11,61,46,0.35)]" />
            </div>
          )}
          <canvas ref={canvasRef} className="hidden" />
        </div>

        {cameraError && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
            {cameraError}
          </div>
        )}
        {scanError && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            {scanError}
          </div>
        )}
        {scanResultMsg && (
          <div className="flex items-center gap-2 rounded-lg border border-[#145A32]/40 bg-[#EAF3ED] p-3 text-xs font-semibold text-[#0B3D2E]">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#145A32]" />
            <span>{scanResultMsg}</span>
          </div>
        )}

        {/* Fallback: Upload QR Image or Paste Token */}
        <div className="space-y-3 border-t border-[#EAF3ED] pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] px-3 py-1.5 text-xs font-semibold text-[#0B3D2E] hover:border-[#145A32]">
              <Upload className="h-3.5 w-3.5" />
              <span>{t(lang, 'scannerUploadQr')}</span>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => void handleImageFileQrScan(e)}
                className="hidden"
              />
            </label>
          </div>

          <form onSubmit={(e) => void handleManualSubmit(e)} className="flex flex-wrap gap-2">
            <input
              value={manualToken}
              onChange={(e) => setManualToken(e.target.value)}
              placeholder={t(lang, 'scannerPasteToken')}
              className="min-w-[200px] flex-1 rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs outline-none focus:border-[#145A32]"
            />
            <button
              type="submit"
              disabled={processing || !manualToken.trim()}
              className="rounded-lg bg-[#C49A45] px-4 py-2 text-xs font-bold text-[#0B3D2E] hover:bg-[#D5AE5C] disabled:opacity-50"
            >
              {processing ? t(lang, 'loading') : t(lang, 'scannerVerifyBtn')}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
