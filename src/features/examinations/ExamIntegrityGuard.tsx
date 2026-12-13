import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Lock, Maximize2, ShieldAlert } from 'lucide-react';
import {
  FOCUS_VIOLATION_AUTO_SUBMIT_THRESHOLD,
  hasReachedFocusAutoSubmitLimit,
  shouldCountFocusEvent,
} from '../../shared/examPlayerUtils.ts';
import type { FocusViolationLog, FocusViolationType } from '../../shared/types.ts';

export interface ExamIntegrityGuardProps {
  /** Whether proctored monitoring is actively enforcing integrity rules */
  active: boolean;
  /** True once exam attempt is submitted so monitoring & overlays immediately stand down */
  submitted: boolean;
  /** Whether fullscreen mode was successfully entered at session start */
  fullscreenActivated: boolean;
  /** Syncs fullscreen lock state when student re-enters or browser denies fullscreen */
  onFullscreenActivatedChange?: (activated: boolean) => void;
  /** Maximum allowed focus/fullscreen violations before triggering automatic submission */
  maxViolations?: number;
  /** Callback invoked whenever a new non-debounced violation is recorded */
  onViolation?: (count: number, logs: FocusViolationLog[], latestEntry: FocusViolationLog) => void;
  /** Callback invoked once when violation threshold is reached */
  onAutoSubmit: () => void;
  /** Localized CTA button text for returning to fullscreen lock */
  returnToFullscreenLabel?: string;
  /** Optional wrapper classes */
  className?: string;
  /** Optional header slot rendered above the dismissible warning banner (e.g., sticky top bar) */
  header?: React.ReactNode;
  /** Protected exam content */
  children: React.ReactNode;
}

export const ExamIntegrityGuard: React.FC<ExamIntegrityGuardProps> = ({
  active,
  submitted,
  fullscreenActivated,
  onFullscreenActivatedChange,
  maxViolations = FOCUS_VIOLATION_AUTO_SUBMIT_THRESHOLD,
  onViolation,
  onAutoSubmit,
  returnToFullscreenLabel = 'Return to Full-Screen',
  className = '',
  header,
  children,
}) => {
  const [violationCount, setViolationCount] = useState(0);
  const [warningBanner, setWarningBanner] = useState<string | null>(null);
  const [fullscreenBlocked, setFullscreenBlocked] = useState(false);
  const [focusLossOverlay, setFocusLossOverlay] = useState<{
    type: FocusViolationType;
    detail: string;
    timestamp: string;
  } | null>(null);

  const countRef = useRef(0);
  const logsRef = useRef<FocusViolationLog[]>([]);
  const lastEventAtRef = useRef(0);
  const autoSubmitFiredRef = useRef(false);
  const fullscreenActivatedRef = useRef(fullscreenActivated);

  useEffect(() => {
    fullscreenActivatedRef.current = fullscreenActivated;
  }, [fullscreenActivated]);

  // Clear overlays cleanly once exam is submitted or Proctor Mode is turned off
  useEffect(() => {
    if (!active || submitted) {
      setFullscreenBlocked(false);
      setFocusLossOverlay(null);
      setWarningBanner(null);
    }
  }, [active, submitted]);

  const recordViolation = useCallback(
    (type: FocusViolationType, detail: string) => {
      if (!active || submitted) return;
      const nowMs = Date.now();
      if (!shouldCountFocusEvent(lastEventAtRef.current, nowMs)) return;
      lastEventAtRef.current = nowMs;

      const nextCount = countRef.current + 1;
      countRef.current = nextCount;
      const entry: FocusViolationLog = {
        timestamp: new Date(nowMs).toISOString(),
        type,
        detail,
      };
      const nextLogs = [...logsRef.current, entry];
      logsRef.current = nextLogs;

      setViolationCount(nextCount);
      setFocusLossOverlay({
        type,
        detail,
        timestamp: entry.timestamp,
      });
      setWarningBanner(
        `Proctor Alert: Focus loss recorded (${detail}). ${Math.min(nextCount, maxViolations)} of ${maxViolations} warnings used.`
      );
      onViolation?.(nextCount, nextLogs, entry);

      if (
        (nextCount >= maxViolations || hasReachedFocusAutoSubmitLimit(nextCount)) &&
        !autoSubmitFiredRef.current
      ) {
        autoSubmitFiredRef.current = true;
        onAutoSubmit();
      }
    },
    [active, submitted, maxViolations, onViolation, onAutoSubmit]
  );

  useEffect(() => {
    if (!active || submitted) return;

    const handleVisibilityChange = () => {
      if (document.hidden) {
        recordViolation('tab_hidden', 'Student switched browser tab or minimized window.');
      }
    };

    const handleWindowBlur = () => {
      if (document.hidden) return; // visibilitychange already handles hidden tabs
      recordViolation('window_blur', 'Exam window lost focus.');
    };

    const handleFullscreenChange = () => {
      if (fullscreenActivatedRef.current && !document.fullscreenElement) {
        setFullscreenBlocked(true);
        recordViolation('fullscreen_exit', 'Exited full-screen exam lock early.');
      } else if (document.fullscreenElement) {
        fullscreenActivatedRef.current = true;
        onFullscreenActivatedChange?.(true);
        setFullscreenBlocked(false);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);
    document.addEventListener('fullscreenchange', handleFullscreenChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, [active, submitted, recordViolation, onFullscreenActivatedChange]);

  const handleResumeProctoredExam = async () => {
    if (
      fullscreenBlocked &&
      typeof document !== 'undefined' &&
      document.documentElement?.requestFullscreen
    ) {
      try {
        await document.documentElement.requestFullscreen();
        if (document.fullscreenElement) {
          fullscreenActivatedRef.current = true;
          onFullscreenActivatedChange?.(true);
          setFullscreenBlocked(false);
          setFocusLossOverlay(null);
          return;
        }
      } catch {
        // Fallback safely if browser denies fullscreen re-entry (e.g., mobile/restricted iframe)
      }
      fullscreenActivatedRef.current = false;
      onFullscreenActivatedChange?.(false);
    }
    setFullscreenBlocked(false);
    setFocusLossOverlay(null);
  };

  const overlayActive = Boolean((fullscreenBlocked || focusLossOverlay) && active && !submitted);

  return (
    <div
      onContextMenu={(e) => {
        if (active && !submitted) e.preventDefault();
      }}
      onCopy={(e) => {
        if (active && !submitted) e.preventDefault();
      }}
      onCut={(e) => {
        if (active && !submitted) e.preventDefault();
      }}
      onPaste={(e) => {
        const tag = (e.target as HTMLElement)?.tagName;
        if (active && !submitted && tag !== 'INPUT' && tag !== 'TEXTAREA') {
          e.preventDefault();
        }
      }}
      className={className}
    >
      {/* Proctor Mode Anti-Cheating Blocking Overlay on Focus Loss or Fullscreen Exit */}
      {overlayActive && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Proctor Mode Anti-Cheating Overlay"
          className="fixed inset-0 z-50 flex items-center justify-center bg-paper-ink/80 backdrop-blur-md p-4"
        >
          <div className="max-w-md w-full rounded-2xl border border-paper-amber bg-paper-card p-6 text-center space-y-4 shadow-2xl">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-paper-amber-soft text-paper-amber">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-paper-amber">
                <Lock className="h-3.5 w-3.5" />
                <span>Proctor Mode Active</span>
              </p>
              <h4 className="font-display text-lg font-bold text-paper-ink">
                {fullscreenBlocked
                  ? 'Full-Screen Exam Lock Interrupted'
                  : 'Focus Loss Detected During Exam'}
              </h4>
            </div>
            <p className="text-xs text-paper-muted leading-relaxed">
              {focusLossOverlay?.detail ||
                'Leaving the active exam window or exiting full-screen mode is restricted under Proctor Mode.'}{' '}
              Event{' '}
              <span className="font-mono-tabular font-bold text-paper-ink">
                {violationCount} of {maxViolations}
              </span>{' '}
              has been logged to your exam audit trail.
            </p>
            <button
              type="button"
              onClick={() => void handleResumeProctoredExam()}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-paper-green px-5 py-2.5 text-sm font-bold text-white hover:bg-paper-green-hover"
            >
              <Maximize2 className="h-4 w-4" />
              <span>
                {fullscreenBlocked ? returnToFullscreenLabel : 'Acknowledge & Resume Exam'}
              </span>
            </button>
          </div>
        </div>
      )}

      {header}

      {/* Proctor Mode Status & Focus Monitoring Strip */}
      {active && !submitted && (
        <div className="mx-4 mt-3 sm:mx-6 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-paper-green/30 bg-paper-mint/80 px-3.5 py-2 text-[11px] text-paper-ink">
          <span className="inline-flex items-center gap-1.5 font-bold text-paper-green">
            <Lock className="h-3.5 w-3.5 shrink-0" />
            <span>Proctor Mode Active — Tab switching & navigation locked until submission</span>
          </span>
          <span className="font-mono-tabular font-semibold text-paper-muted">
            Focus warnings: {violationCount} / {maxViolations}
          </span>
        </div>
      )}

      {/* Dismissible Anti-Cheating Warning Banner */}
      {warningBanner && active && !submitted && (
        <div
          role="status"
          className="mx-4 mt-3 sm:mx-6 flex items-center justify-between gap-3 rounded-xl border border-paper-amber bg-paper-amber-soft px-4 py-2.5 text-xs font-bold text-paper-amber-ink"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-paper-amber" />
            <span>{warningBanner}</span>
          </span>
          <button
            type="button"
            onClick={() => setWarningBanner(null)}
            className="text-[11px] underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className={overlayActive ? 'blur-md pointer-events-none select-none' : ''}>
        {children}
      </div>
    </div>
  );
};

