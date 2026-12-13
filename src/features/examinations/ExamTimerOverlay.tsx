import React, { useEffect, useState } from 'react';
import { AlertTriangle, Clock, X } from 'lucide-react';
import {
  EXAM_LOW_TIME_WARNING_SECONDS,
  isLowTimeWarningActive,
} from '../../shared/examPlayerUtils.ts';

export interface ExamTimerOverlayProps {
  /** True only while an exam sitting is actively in progress and unsubmitted */
  active: boolean;
  /** Remaining exam time in seconds */
  secondsLeft: number;
  /** Threshold in seconds below which the warm-amber warning is shown (default 300s = 5 min) */
  warningThresholdSeconds?: number;
  /** Optional click handler to open review/submit modal when expired or urgent */
  onReviewSubmitClick?: () => void;
}

function formatMinutesSeconds(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const ExamTimerOverlay: React.FC<ExamTimerOverlayProps> = ({
  active,
  secondsLeft,
  warningThresholdSeconds = EXAM_LOW_TIME_WARNING_SECONDS,
  onReviewSubmitClick,
}) => {
  const [dismissed, setDismissed] = useState(false);

  const isLow = active && isLowTimeWarningActive(secondsLeft, warningThresholdSeconds);
  const isExpired = active && secondsLeft <= 0;

  // Reset dismissal when timer goes back above threshold or hits zero
  useEffect(() => {
    if (!active || (!isLow && !isExpired)) {
      setDismissed(false);
    }
  }, [active, isLow, isExpired]);

  if (!active || (!isLow && !isExpired) || (dismissed && !isExpired)) {
    return null;
  }

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="fixed bottom-20 right-4 sm:bottom-6 sm:right-6 z-40 w-[calc(100%-2rem)] max-w-sm rounded-2xl border-2 border-paper-amber bg-paper-amber-soft p-4 text-paper-amber-ink shadow-xl"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-paper-amber text-white">
          {isExpired ? <AlertTriangle className="h-5 w-5" /> : <Clock className="h-5 w-5" />}
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <p className="font-display text-xs font-bold uppercase tracking-wide text-paper-amber-ink">
              {isExpired ? 'Time Expired' : 'Less Than 5 Minutes Remaining'}
            </p>
            <span className="rounded-md bg-paper-card px-2 py-0.5 font-mono-tabular text-xs font-bold text-paper-amber border border-paper-amber/40">
              {formatMinutesSeconds(secondsLeft)}
            </span>
          </div>
          <p className="text-xs leading-relaxed text-paper-amber-ink">
            {isExpired
              ? 'Your allocated exam time has ended. Please review and submit your responses now.'
              : 'Your exam window is closing soon. Review your flagged questions and prepare to submit.'}
          </p>
          {onReviewSubmitClick && (
            <button
              type="button"
              onClick={onReviewSubmitClick}
              className="mt-1.5 inline-flex min-h-[34px] items-center rounded-lg bg-paper-amber px-3 py-1 text-xs font-bold text-white hover:opacity-95"
            >
              Review & Submit
            </button>
          )}
        </div>

        {!isExpired && (
          <button
            type="button"
            aria-label="Dismiss low time warning"
            onClick={() => setDismissed(true)}
            className="rounded-lg p-1 text-paper-amber-ink/80 hover:bg-paper-card/60"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
};
