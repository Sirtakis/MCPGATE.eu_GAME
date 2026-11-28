import React, { useRef, useState } from 'react';
import {
  Film,
  ImagePlus,
  Sparkles,
  Download,
  X,
  AlertCircle,
  Loader2,
  RectangleHorizontal,
  RectangleVertical,
} from 'lucide-react';
import {
  ALLOWED_VIDEO_DURATIONS,
  ALLOWED_VIDEO_RESOLUTIONS,
  VIDEO_GENERATION_MODEL,
  VideoAspectRatio,
  VideoDuration,
  VideoResolution,
} from '../engine/aiStudioConfig';
import { Language } from '../engine/types';
import { playClick } from './sound';

interface VideoStudioModalProps {
  open: boolean;
  lang: Language;
  onClose: () => void;
}

type StudioTab = 'text' | 'image';

interface GeneratedClip {
  src: string;
  aspectRatio: VideoAspectRatio;
  mode: StudioTab;
  prompt: string;
}

const TEXT_PRESETS: Record<Language, string[]> = {
  de: [
    'Ein futuristischer Sicherheitskontrollraum der Acme GmbH: leuchtende Datenpakete fließen durch eine gläserne 8-Stufen-Gateway-Pipeline, ein rotes Schutzschild blockiert einen unbefugten Zugriff, kinoreife Kamerafahrt.',
    'Ein freundlicher KI-Assistent am Schreibtisch schickt strukturierte JSON-RPC-Signale durch ein schimmerndes Sicherheitstor in einen Tresorraum voller Server-Racks, saubere Architektur-Beleuchtung.',
  ],
  en: [
    'Cinematic tracking shot inside Acme GmbH security operations vault: luminous data packets glide through a glass 8-stage MCP gateway pipeline while a crimson policy barrier cleanly intercepts an unauthorized call.',
    'Clean architectural motion graphic of an AI agent desk transmitting glowing cyan fiber pulses through an armored copper-and-steel security gateway into enterprise server racks.',
  ],
};

export const VideoStudioModal: React.FC<VideoStudioModalProps> = ({ open, lang, onClose }) => {
  const [tab, setTab] = useState<StudioTab>('text');
  const [prompt, setPrompt] = useState('');
  const [aspectRatio, setAspectRatio] = useState<VideoAspectRatio>('16:9');
  const [duration, setDuration] = useState<VideoDuration>('8s');
  const [resolution, setResolution] = useState<VideoResolution>('720p');

  // Image upload state for Animate Image into Video
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [uploadedMimeType, setUploadedMimeType] = useState<string | null>(null);
  const [uploadedBase64, setUploadedBase64] = useState<string | null>(null);
  const [uploadedPreviewUrl, setUploadedPreviewUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clip, setClip] = useState<GeneratedClip | null>(null);

  if (!open) return null;

  const handleFileChange = (file: File | null | undefined) => {
    setError(null);
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError(
        lang === 'de'
          ? 'Bitte lade ein PNG-, JPEG- oder WebP-Bild hoch.'
          : 'Please upload a PNG, JPEG, or WebP photo.'
      );
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setError(
        lang === 'de'
          ? 'Die Bilddatei ist zu groß (max. 15 MB).'
          : 'Image file is too large (max 15 MB).'
      );
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      const commaIdx = dataUrl.indexOf(',');
      if (commaIdx === -1) return;
      setUploadedFileName(file.name);
      setUploadedMimeType(file.type);
      setUploadedBase64(dataUrl.slice(commaIdx + 1));
      setUploadedPreviewUrl(dataUrl);
    };
    reader.readAsDataURL(file);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmed = prompt.trim();
    if (trimmed.length < 3) {
      setError(
        lang === 'de'
          ? 'Bitte gib eine Videobeschreibung mit mindestens 3 Zeichen ein.'
          : 'Please enter a video prompt of at least 3 characters.'
      );
      return;
    }

    if (tab === 'image' && (!uploadedBase64 || !uploadedMimeType)) {
      setError(
        lang === 'de'
          ? 'Bitte lade zuerst ein Foto zum Animieren hoch.'
          : 'Please upload a photo to animate first.'
      );
      return;
    }

    setGenerating(true);
    try {
      const endpoint = tab === 'text' ? '/api/video/generate' : '/api/video/animate';
      const payload =
        tab === 'text'
          ? { prompt: trimmed, aspectRatio, duration, resolution }
          : {
              prompt: trimmed,
              aspectRatio,
              imageBase64: uploadedBase64,
              mimeType: uploadedMimeType,
            };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        videoDataUrl?: string;
        videoUri?: string;
        error?: string;
      };

      if (!res.ok) {
        throw new Error(data.error || `Video generation failed (${res.status})`);
      }

      const src = data.videoDataUrl
        ? data.videoDataUrl
        : data.videoUri
        ? `/api/video/proxy?uri=${encodeURIComponent(data.videoUri)}`
        : null;

      if (!src) {
        throw new Error('Server did not return a playable video URL.');
      }

      setClip({
        src,
        aspectRatio,
        mode: tab,
        prompt: trimmed,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Video generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75"
      role="dialog"
      aria-modal="true"
      aria-labelledby="video-studio-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !generating) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[90vh] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] text-slate-900 dark:text-slate-100 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <header className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
              <Film className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="video-studio-title" className="font-display font-bold text-base sm:text-lg truncate">
                {lang === 'de' ? 'Acme Briefing-Videostudio' : 'Acme Briefing Video Studio'}
              </h2>
              <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                {VIDEO_GENERATION_MODEL} · Interactions API · 16:9 & 9:16
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              playClick();
              onClose();
            }}
            aria-label={lang === 'de' ? 'Videostudio schließen' : 'Close video studio'}
            className="w-8 h-8 rounded-lg border border-slate-300 dark:border-slate-700 inline-flex items-center justify-center hover:border-sky-500 transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </header>

        {/* Mode Tabs: Text-to-Video vs Animate Image into Video */}
        <div
          role="tablist"
          aria-label={lang === 'de' ? 'Videogenerierungs-Modus' : 'Video generation mode'}
          className="px-5 pt-3.5 pb-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1220] flex items-center gap-2 shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'text'}
            onClick={() => {
              playClick();
              setTab('text');
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
              tab === 'text'
                ? 'bg-sky-500 text-slate-950'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            {lang === 'de' ? 'Text zu Video' : 'Generate Video from Text'}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'image'}
            onClick={() => {
              playClick();
              setTab('image');
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
              tab === 'image'
                ? 'bg-sky-500 text-slate-950'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
            {lang === 'de' ? 'Bild zu Video animieren' : 'Animate Image into Video'}
          </button>
        </div>

        {/* Main Content Split */}
        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form onSubmit={handleGenerate} className="lg:col-span-6 space-y-4">
            {/* Image Upload Dropzone (Animate Image tab) */}
            {tab === 'image' && (
              <div className="space-y-2">
                <label
                  htmlFor="video-photo-upload"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  {lang === 'de' ? 'Ausgangsbild hochladen (PNG, JPEG, WebP)' : 'Upload Photo (PNG, JPEG, WebP)'}
                </label>
                <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#111B2E] p-4 flex flex-col items-center justify-center gap-3 text-center">
                  {uploadedPreviewUrl ? (
                    <div className="w-full space-y-2">
                      <img
                        src={uploadedPreviewUrl}
                        alt={uploadedFileName ?? 'Uploaded frame'}
                        className="max-h-40 mx-auto rounded-lg border border-slate-300 dark:border-slate-700 object-contain"
                      />
                      <div className="flex items-center justify-between text-xs font-mono text-slate-500 dark:text-slate-400">
                        <span className="truncate">{uploadedFileName}</span>
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="text-sky-600 dark:text-sky-400 hover:underline shrink-0 ml-2"
                        >
                          {lang === 'de' ? 'Ändern' : 'Replace'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <ImagePlus className="w-7 h-7 text-sky-500" aria-hidden="true" />
                      <div className="text-xs text-slate-600 dark:text-slate-400">
                        {lang === 'de'
                          ? 'Foto auswählen, das als Startbild für das Video animiert wird.'
                          : 'Choose a photo to animate as the starting frame of your video.'}
                      </div>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:border-sky-500"
                      >
                        {lang === 'de' ? 'Foto auswählen' : 'Choose Photo'}
                      </button>
                    </>
                  )}
                  <input
                    ref={fileInputRef}
                    id="video-photo-upload"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => handleFileChange(e.target.files?.[0])}
                    className="sr-only"
                  />
                </div>
              </div>
            )}

            {/* Prompt */}
            <div className="space-y-1.5">
              <label
                htmlFor="video-prompt-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                {tab === 'text'
                  ? lang === 'de'
                    ? 'Szenenbeschreibung (Text-to-Video)'
                    : 'Scene Prompt (Text-to-Video)'
                  : lang === 'de'
                  ? 'Bewegungsanweisung (Image-to-Video)'
                  : 'Motion Prompt (Image-to-Video)'}
              </label>
              <textarea
                id="video-prompt-input"
                rows={4}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={
                  tab === 'text'
                    ? lang === 'de'
                      ? 'Beschreibe Kamera, Licht und Handlung für das Briefing-Video…'
                      : 'Describe camera motion, lighting, and action for the generated video…'
                    : lang === 'de'
                    ? 'Beschreibe, wie sich das hochgeladene Bild bewegen soll…'
                    : 'Describe how the uploaded photo should come to life…'
                }
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111B2E] p-3 text-sm focus:outline-none focus:border-sky-500"
              />
              {tab === 'text' && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {TEXT_PRESETS[lang].map((preset, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        playClick();
                        setPrompt(preset);
                      }}
                      className="text-[11px] px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-sky-500 transition-colors"
                    >
                      {lang === 'de' ? `Acme-Vorlage ${idx + 1}` : `Acme Preset ${idx + 1}`}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Aspect Ratio Selector (16:9 Landscape or 9:16 Portrait) */}
            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                {lang === 'de' ? 'Seitenverhältnis' : 'Aspect Ratio'}
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    setAspectRatio('16:9');
                  }}
                  aria-pressed={aspectRatio === '16:9'}
                  className={`flex items-center justify-center gap-2 py-2.5 rounded-xl border text-xs font-semibold transition-colors ${
                    aspectRatio === '16:9'
                      ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                      : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-sky-500'
                  }`}
                >
                  <RectangleHorizontal className="w-4 h-4" aria-hidden="true" />
                  16:9 · {lang === 'de' ? 'Querformat' : 'Landscape'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    setAspectRatio('9:16');
                  }}
                  aria-pressed={aspectRatio === '9:16'}
                  className={`flex items-center justify-center gap-2 py-2.5 rounded-xl border text-xs font-semibold transition-colors ${
                    aspectRatio === '9:16'
                      ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                      : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-sky-500'
                  }`}
                >
                  <RectangleVertical className="w-4 h-4" aria-hidden="true" />
                  9:16 · {lang === 'de' ? 'Hochformat' : 'Portrait'}
                </button>
              </div>
            </div>

            {/* Duration & Resolution (Text-to-Video options) */}
            {tab === 'text' && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="video-duration-select" className="block text-xs font-semibold">
                    {lang === 'de' ? 'Dauer' : 'Duration'}
                  </label>
                  <select
                    id="video-duration-select"
                    value={duration}
                    onChange={(e) => setDuration(e.target.value as VideoDuration)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111B2E] text-xs"
                  >
                    {ALLOWED_VIDEO_DURATIONS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="video-res-select" className="block text-xs font-semibold">
                    {lang === 'de' ? 'Auflösung' : 'Resolution'}
                  </label>
                  <select
                    id="video-res-select"
                    value={resolution}
                    onChange={(e) => setResolution(e.target.value as VideoResolution)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111B2E] text-xs"
                  >
                    {ALLOWED_VIDEO_RESOLUTIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 p-3 rounded-xl border border-rose-500/40 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={generating}
              className="w-full h-11 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 font-display font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors"
            >
              {generating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  {lang === 'de'
                    ? 'Video wird generiert (kann 30–90 Sek. dauern)…'
                    : 'Generating video (may take 30–90s)…'}
                </>
              ) : (
                <>
                  <Film className="w-4 h-4" aria-hidden="true" />
                  {tab === 'text'
                    ? lang === 'de'
                      ? 'Video aus Text generieren'
                      : 'Generate Video'
                    : lang === 'de'
                    ? 'Foto zu Video animieren'
                    : 'Animate Photo into Video'}
                </>
              )}
            </button>
          </form>

          {/* Right Preview Stage */}
          <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 p-4 flex flex-col justify-between min-h-[300px]">
            <div className="flex-1 flex items-center justify-center">
              {generating ? (
                <div className="text-center space-y-3 p-6">
                  <Loader2 className="w-9 h-9 animate-spin text-sky-400 mx-auto" aria-hidden="true" />
                  <p className="text-xs font-mono text-slate-300">
                    {VIDEO_GENERATION_MODEL} · {aspectRatio}
                  </p>
                  <p className="text-xs text-slate-400 max-w-xs">
                    {lang === 'de'
                      ? 'Omni Flash rendert dein Briefing-Video über die Interactions API…'
                      : 'Omni Flash is rendering your video clip via the Interactions API…'}
                  </p>
                </div>
              ) : clip ? (
                <video
                  key={clip.src}
                  src={clip.src}
                  controls
                  playsInline
                  className={`rounded-lg bg-black ${
                    clip.aspectRatio === '9:16'
                      ? 'max-h-[420px] aspect-[9/16]'
                      : 'w-full aspect-video'
                  }`}
                />
              ) : (
                <div className="text-center space-y-2 p-6 text-slate-400">
                  <Film className="w-10 h-10 mx-auto text-slate-600" aria-hidden="true" />
                  <p className="text-sm font-display font-semibold text-slate-200">
                    {lang === 'de' ? 'Video-Vorschau' : 'Video Output Preview'}
                  </p>
                  <p className="text-xs max-w-xs">
                    {lang === 'de'
                      ? 'Generierte 16:9- oder 9:16-Videos erscheinen direkt hier zum Abspielen und Herunterladen.'
                      : 'Generated 16:9 landscape or 9:16 portrait videos appear here ready to play and download.'}
                  </p>
                </div>
              )}
            </div>

            {clip && (
              <div className="pt-3 mt-3 border-t border-slate-800 flex items-center justify-between gap-2 text-xs">
                <span className="font-mono text-slate-400 truncate">
                  {clip.aspectRatio} · {VIDEO_GENERATION_MODEL}
                </span>
                <a
                  href={clip.src}
                  download={`gateway-academy-${clip.mode}-${clip.aspectRatio.replace(':', 'x')}.mp4`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 font-medium whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  {lang === 'de' ? 'MP4 laden' : 'Download MP4'}
                </a>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
