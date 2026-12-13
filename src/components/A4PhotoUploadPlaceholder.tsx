import React, { useRef, useState } from 'react';
import { Camera, Loader2, Trash2, Upload } from 'lucide-react';
import { estimateDataUrlKB } from '../lib/markazDb.ts';
import { t } from '../shared/i18n.ts';
import type { MarkazLanguage } from '../shared/types.ts';

interface A4PhotoUploadPlaceholderProps {
  lang: MarkazLanguage;
  title: string;
  hint?: string;
  photoUrl: string;
  error?: string | null;
  busy?: boolean;
  compact?: boolean;
  onSelectFile: (file: File) => void | Promise<void>;
  onRemove: () => void;
  testId?: string;
}

export const A4PhotoUploadPlaceholder: React.FC<A4PhotoUploadPlaceholderProps> = ({
  lang,
  title,
  hint,
  photoUrl,
  error,
  busy = false,
  compact = false,
  onSelectFile,
  onRemove,
  testId,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const sizeKB = estimateDataUrlKB(photoUrl);

  const handleFiles = (files: FileList | null) => {
    const file = files?.[0];
    if (file) {
      void onSelectFile(file);
    }
  };

  return (
    <div
      data-testid={testId}
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragActive(false);
        handleFiles(e.dataTransfer.files);
      }}
      className={`rounded-xl border transition-colors ${
        dragActive
          ? 'border-[#145A32] bg-[#EAF3ED]/70'
          : 'border-[#D6E3DA] bg-[#FBF9F2]'
      } ${compact ? 'p-3' : 'p-4'}`}
    >
      <div className="flex flex-wrap items-start gap-4">
        {/* True A4 Portrait Frame (210:297 ISO A4 aspect ratio) */}
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          aria-label={`${title} — A4 210x297 upload placeholder`}
          className={`group relative shrink-0 overflow-hidden rounded-lg border-2 border-dashed bg-white transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] ${
            photoUrl
              ? 'border-[#145A32] border-solid shadow-xs'
              : 'border-[#C49A45]/80 hover:border-[#145A32]'
          } aspect-[210/297] ${compact ? 'w-24 sm:w-28' : 'w-32 sm:w-36'}`}
        >
          {photoUrl ? (
            <>
              <img
                src={photoUrl}
                alt={title}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/35 to-transparent px-2 py-1.5 text-center text-[10px] font-semibold text-white opacity-95">
                A4 · {sizeKB} KB
              </span>
            </>
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 p-2 text-center">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#D6E3DA] bg-[#F3F7F4] text-[#145A32] group-hover:bg-[#EAF3ED]">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
              </div>
              <span className="text-[11px] font-bold leading-tight text-[#0B3D2E]">
                A4 Portrait
              </span>
              <span className="font-mono-tabular text-[10px] text-[#4A6355]">
                210 × 297
              </span>
              <span className="text-[10px] text-[#7A5915]">
                {busy ? t(lang, 'loading') : t(lang, 'uploadPhoto')}
              </span>
            </div>
          )}
        </button>

        <div className="min-w-[200px] flex-1 space-y-2">
          <div>
            <p className="text-xs font-bold text-[#0B3D2E]">{title}</p>
            <p className="mt-0.5 text-[11px] text-[#4A6355]">
              {hint || t(lang, 'photoHint')}
            </p>
            <p className="mt-1 font-mono-tabular text-[11px] text-[#334E3F]">
              {photoUrl
                ? `Uploaded (${sizeKB} KB / 760 KB max allowed)`
                : 'A4 frame · Automatically adjusted up to ~720 KB (760 KB max)'}
            </p>
            {error && <p className="mt-1 text-[11px] font-semibold text-red-700">{error}</p>}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-[#145A32] bg-white px-3.5 py-2 text-xs font-bold text-[#145A32] hover:bg-[#EAF3ED]">
              <Upload className="h-3.5 w-3.5" />
              <span>{photoUrl ? `${t(lang, 'uploadPhoto')} (Replace)` : t(lang, 'uploadPhoto')}</span>
              <input
                ref={inputRef}
                type="file"
                accept="image/*"
                onChange={(e) => {
                  handleFiles(e.target.files);
                  e.target.value = '';
                }}
                className="hidden"
              />
            </label>
            {photoUrl && (
              <button
                type="button"
                onClick={onRemove}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{t(lang, 'removePhoto')}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
