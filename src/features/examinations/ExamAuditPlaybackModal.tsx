import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Flag,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-react';
import {
  type AuditPlaybackEventKind,
  buildExamAuditTimeline,
} from '../../shared/examAnalytics.ts';
import type { ExamAttempt, ExamQuestion } from '../../shared/types.ts';

export interface ExamAuditPlaybackModalProps {
  attempt: ExamAttempt;
  questionsById: Map<string, ExamQuestion>;
  onClose: () => void;
}

export const ExamAuditPlaybackModal: React.FC<ExamAuditPlaybackModalProps> = ({
  attempt,
  questionsById,
  onClose,
}) => {
  const playback = useMemo(
    () => buildExamAuditTimeline(attempt, questionsById),
    [attempt, questionsById]
  );

  const [kindFilter, setKindFilter] = useState<'all' | 'anti_cheat_violation' | 'answer_recorded'>('all');
  const [cursorIndex, setCursorIndex] = useState<number>(() =>
    Math.max(0, playback.events.length - 1)
  );
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [speedMultiplier, setSpeedMultiplier] = useState<1 | 2>(1);

  const visibleEvents = useMemo(() => {
    if (kindFilter === 'all') return playback.events;
    return playback.events.filter(
      (ev) => ev.kind === kindFilter || ev.kind === 'session_started' || ev.kind === 'session_finished'
    );
  }, [playback.events, kindFilter]);

  useEffect(() => {
    setCursorIndex(Math.max(0, visibleEvents.length - 1));
    setIsPlaying(false);
  }, [attempt.id, kindFilter, visibleEvents.length]);

  useEffect(() => {
    if (!isPlaying || visibleEvents.length <= 1) return;
    const intervalMs = speedMultiplier === 2 ? 450 : 900;
    const timer = window.setInterval(() => {
      setCursorIndex((prev) => {
        if (prev + 1 >= visibleEvents.length) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [isPlaying, speedMultiplier, visibleEvents.length]);

  const safeCursor = Math.min(cursorIndex, Math.max(0, visibleEvents.length - 1));
  const activeEvent = visibleEvents[safeCursor];
  const progressEvents = visibleEvents.slice(0, safeCursor + 1);
  const violationsUpToCursor = progressEvents.filter((e) => e.kind === 'anti_cheat_violation').length;
  const answersUpToCursor = progressEvents.filter((e) => e.kind === 'answer_recorded').length;

  const badgeIcon = (kind: AuditPlaybackEventKind) => {
    if (kind === 'anti_cheat_violation') return <ShieldAlert className="h-4 w-4 text-paper-amber" />;
    if (kind === 'session_finished') return <CheckCircle2 className="h-4 w-4 text-paper-green" />;
    if (kind === 'session_started') return <Clock className="h-4 w-4 text-paper-ink" />;
    return <Flag className="h-4 w-4 text-[#145A32]" />;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Student Exam Session Audit Playback"
      className="fixed inset-0 z-50 flex items-center justify-center bg-paper-ink/60 backdrop-blur-xs p-4"
    >
      <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl border border-paper-border bg-paper-card shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-3 border-b border-paper-border bg-paper-bg px-6 py-4">
          <div className="space-y-1">
            <h3 className="font-display text-base sm:text-lg font-bold text-paper-ink">
              Session Audit Playback · {playback.studentName}
            </h3>
            <p className="font-mono-tabular text-xs text-paper-muted">
              {playback.studentCode} · {playback.examTitle} · Mode: {playback.mode.toUpperCase()} · Status:{' '}
              <span className="font-bold text-paper-ink uppercase">{playback.status}</span>
            </p>
          </div>
          <button
            type="button"
            aria-label="Close audit playback"
            onClick={onClose}
            className="rounded-lg border border-paper-border bg-white p-1.5 text-paper-muted hover:text-paper-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Session Timing & Integrity Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 border-b border-paper-border bg-white px-6 py-3.5 text-xs">
          <div>
            <p className="text-[11px] text-paper-muted">Session Started</p>
            <p className="mt-0.5 font-mono-tabular font-bold text-paper-ink">
              {new Date(playback.startedAt).toLocaleString()}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-paper-muted">Session Finished</p>
            <p className="mt-0.5 font-mono-tabular font-bold text-paper-ink">
              {playback.finishedAt ? new Date(playback.finishedAt).toLocaleString() : 'In Progress'}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-paper-muted">Elapsed Duration</p>
            <p className="mt-0.5 font-mono-tabular font-bold text-paper-green">
              {playback.durationLabel}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-paper-muted">Anti-Cheating Events</p>
            <p
              className={`mt-0.5 font-mono-tabular font-bold flex items-center gap-1 ${
                playback.totalViolations > 0 ? 'text-paper-amber' : 'text-paper-ink'
              }`}
            >
              {playback.totalViolations > 0 && <AlertTriangle className="h-3.5 w-3.5" />}
              <span>
                {playback.totalViolations}
                {playback.autoSubmittedByViolation ? ' (Auto-Submitted)' : ''}
              </span>
            </p>
          </div>
        </div>

        {/* Interactive Playback Scrubber & Controls */}
        <div className="border-b border-paper-border bg-paper-bg/70 px-6 py-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setCursorIndex(0);
                }}
                title="Reset to start"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-paper-border bg-white text-paper-ink hover:bg-paper-bg"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={safeCursor <= 0}
                onClick={() => {
                  setIsPlaying(false);
                  setCursorIndex((prev) => Math.max(0, prev - 1));
                }}
                title="Previous event"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-paper-border bg-white text-paper-ink disabled:opacity-40"
              >
                <SkipBack className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!isPlaying && safeCursor >= visibleEvents.length - 1) {
                    setCursorIndex(0);
                  }
                  setIsPlaying((prev) => !prev);
                }}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-paper-green px-3.5 py-1.5 text-xs font-bold text-white hover:bg-paper-green-hover"
              >
                {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                <span>{isPlaying ? 'Pause' : 'Replay Timeline'}</span>
              </button>
              <button
                type="button"
                disabled={safeCursor >= visibleEvents.length - 1}
                onClick={() => {
                  setIsPlaying(false);
                  setCursorIndex((prev) => Math.min(visibleEvents.length - 1, prev + 1));
                }}
                title="Next event"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-paper-border bg-white text-paper-ink disabled:opacity-40"
              >
                <SkipForward className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setSpeedMultiplier((s) => (s === 1 ? 2 : 1))}
                className="min-h-[36px] rounded-lg border border-paper-border bg-white px-2.5 py-1 text-xs font-mono-tabular font-bold text-paper-ink"
              >
                {speedMultiplier}x
              </button>
            </div>

            {/* Filter Buttons */}
            <div
              role="group"
              aria-label="Filter playback timeline events"
              className="inline-flex items-center rounded-lg border border-paper-border bg-white p-0.5 text-[11px] font-semibold"
            >
              {[
                { id: 'all', label: 'All Events' },
                { id: 'anti_cheat_violation', label: 'Anti-Cheating' },
                { id: 'answer_recorded', label: 'Answers' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setKindFilter(opt.id as typeof kindFilter)}
                  className={`px-2.5 py-1 rounded-md transition ${
                    kindFilter === opt.id
                      ? 'bg-paper-ink text-white'
                      : 'text-paper-muted hover:text-paper-ink'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Scrubber Bar */}
          {visibleEvents.length > 0 && (
            <div className="space-y-1.5">
              <input
                type="range"
                aria-label="Audit playback timeline position"
                min={0}
                max={Math.max(0, visibleEvents.length - 1)}
                value={safeCursor}
                onChange={(e) => {
                  setIsPlaying(false);
                  setCursorIndex(Number(e.target.value));
                }}
                className="w-full accent-[#15803D]"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-tabular text-paper-muted">
                <span>
                  Step {safeCursor + 1} / {visibleEvents.length} · Elapsed {activeEvent?.elapsedLabel || '+00:00'}
                </span>
                <span>
                  Answers Logged: {answersUpToCursor} · Alerts Triggered: {violationsUpToCursor}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Chronological Event Timeline */}
        <div className="flex-1 overflow-y-auto p-6 space-y-2.5">
          {visibleEvents.map((ev, idx) => {
            const isCurrent = idx === safeCursor;
            const isFuture = idx > safeCursor;
            const rowBorder =
              ev.severity === 'critical'
                ? 'border-red-300 bg-red-50/70'
                : ev.severity === 'warning'
                  ? 'border-paper-amber bg-paper-amber-soft/60'
                  : ev.severity === 'success'
                    ? 'border-paper-green/40 bg-paper-mint/70'
                    : 'border-paper-border bg-white';

            return (
              <button
                key={ev.id}
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setCursorIndex(idx);
                }}
                className={`w-full text-left rounded-xl border p-3.5 transition flex items-start gap-3 ${rowBorder} ${
                  isCurrent ? 'ring-2 ring-paper-ink' : ''
                } ${isFuture ? 'opacity-45' : 'opacity-100'}`}
              >
                <div className="mt-0.5 shrink-0">{badgeIcon(ev.kind)}</div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-paper-ink">{ev.title}</p>
                    <span className="font-mono-tabular text-[11px] text-paper-muted">
                      {ev.elapsedLabel} · {new Date(ev.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="text-xs text-paper-muted leading-relaxed">{ev.detail}</p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
