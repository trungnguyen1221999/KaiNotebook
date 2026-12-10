"use client";

import { useEffect, useRef, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowDown01Icon, GlobeIcon, PauseIcon, PlayIcon, StopIcon } from "@hugeicons/core-free-icons";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { VoiceLevel, VoiceSession } from "@/components/workspace/voice/voice-session";
import { cn } from "@/lib/utils";

type Voice = VoiceSession;

/** Fish Audio language hints (ISO 639-1). "auto" lets the service detect it. */
export const VOICE_LANGUAGES: { code: string; label: string }[] = [
  { code: "auto", label: "Detect automatically" },
  { code: "en", label: "English" },
  { code: "es", label: "Spanish" },
  { code: "fr", label: "French" },
  { code: "de", label: "German" },
  { code: "it", label: "Italian" },
  { code: "pt", label: "Portuguese" },
  { code: "hi", label: "Hindi" },
  { code: "zh", label: "Chinese" },
  { code: "ja", label: "Japanese" },
  { code: "ko", label: "Korean" },
  { code: "ar", label: "Arabic" },
  { code: "ru", label: "Russian" },
];

/**
 * The floating recording bar shown while dictating: a live waveform, the
 * recording time and state, the language hint, and pause / resume / stop.
 */
export function VoiceRecorder({ voice, language, onLanguage }: { voice: Voice; language: string; onLanguage: (code: string) => void }) {
  const { status, speaking, pending } = voice;
  const recording = status === "recording";
  const paused = status === "paused";
  const live = recording || paused;

  const state = status === "starting"
    ? { label: "Starting microphone…", tone: "muted" }
    : status === "finishing"
      ? { label: "Writing last words…", tone: "muted" }
      : paused
        ? { label: "Paused", tone: "amber" }
        : speaking
          ? { label: "Hearing you", tone: "live" }
          : pending > 0
            ? { label: "Writing…", tone: "live" }
            : { label: "Listening", tone: "muted" };

  return (
    <div
      role="region"
      aria-label="Voice notes"
      className="pointer-events-auto flex max-w-[calc(100vw-2rem)] flex-col items-stretch overflow-hidden rounded-2xl border bg-background/95 shadow-lg shadow-black/5 ring-1 ring-black/[0.02] backdrop-blur-xl motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-2 dark:shadow-black/30"
    >
      <div className="flex items-center gap-2 py-1.5 pr-1.5 pl-3">
        <RecordDot status={status} speaking={speaking} />
        <Elapsed voice={voice} />
        <Waveform levels={voice.levels} active={recording} className="hidden h-8 w-24 min-[400px]:block sm:w-40" />
        <span role="status" aria-live="polite" className={cn("flex min-w-0 items-center gap-1.5 text-xs font-medium whitespace-nowrap", state.tone === "live" ? "text-foreground" : state.tone === "amber" ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground")}>
          {(status === "starting" || status === "finishing" || (pending > 0 && !speaking && live)) && <Spinner className="size-3" />}
          <span className="hidden sm:inline">{state.label}</span>
        </span>

        <span aria-hidden className="mx-0.5 h-5 w-px shrink-0 bg-border" />

        <LanguageMenu value={language} onChange={onLanguage} disabled={status === "finishing"} />
        <BarButton
          label={paused ? "Resume" : "Pause"}
          disabled={!live}
          onClick={() => (paused ? voice.resume() : voice.pause())}
          className="text-foreground"
        >
          <HugeiconsIcon icon={paused ? PlayIcon : PauseIcon} size={16} strokeWidth={2} />
        </BarButton>
        <BarButton
          label={status === "finishing" ? "Finishing" : "Stop recording"}
          disabled={status === "finishing"}
          onClick={() => voice.stop()}
          className="bg-red-500 text-white hover:bg-red-600 hover:text-white disabled:opacity-60"
        >
          <HugeiconsIcon icon={StopIcon} size={14} strokeWidth={2.25} />
        </BarButton>
      </div>
      {voice.lastText && live && (
        <p className="truncate border-t bg-muted/40 px-3 py-1 text-xs text-muted-foreground" title={voice.lastText}>
          <span className="font-medium text-foreground/70">Last: </span>
          {voice.lastText}
        </p>
      )}
    </div>
  );
}

function RecordDot({ status, speaking }: { status: Voice["status"]; speaking: boolean }) {
  const live = status === "recording";
  return (
    <span aria-hidden className="relative flex size-2.5 shrink-0">
      {live && speaking && <span className="absolute inset-0 animate-ping rounded-full bg-red-500/60" />}
      <span
        className={cn(
          "relative size-2.5 rounded-full transition-colors",
          live ? "bg-red-500" : status === "paused" ? "bg-amber-500" : "bg-muted-foreground/50",
          live && !speaking && "motion-safe:animate-pulse",
        )}
      />
    </span>
  );
}

/** Recording time, updated a few times a second without re-rendering the bar. */
function Elapsed({ voice }: { voice: Voice }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const tick = () => {
      const s = Math.floor(voice.elapsedMs() / 1000);
      const text = s >= 3600 ? `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : `${Math.floor(s / 60)}:${pad(s % 60)}`;
      if (ref.current && ref.current.textContent !== text) ref.current.textContent = text;
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [voice]);
  return <span ref={ref} className="w-10 shrink-0 text-xs font-medium text-foreground tabular-nums" aria-label="Recording time" />;
}

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Scrolling level bars: speech in the accent colour, silence muted. Each bar
 * is 40 ms of audio, drawn from the detector's frames on every animation frame.
 */
function Waveform({ levels, active, className }: { levels: VoiceLevel[]; active: boolean; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const ctx = el.getContext("2d");
    if (!ctx) return;
    let frame = 0;
    let colors = { speech: "#ef4444", quiet: "rgba(120,120,130,0.45)" };
    const readColors = () => {
      const style = getComputedStyle(el);
      colors = { speech: style.getPropertyValue("--wave-speech").trim() || colors.speech, quiet: style.color || colors.quiet };
    };
    readColors();

    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) {
        el.width = Math.round(w * dpr);
        el.height = Math.round(h * dpr);
        readColors();
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const bar = 2;
      const gap = 2;
      const count = Math.floor(w / (bar + gap));
      const src = levels;
      // Two 20 ms frames per bar.
      const bars: VoiceLevel[] = [];
      for (let i = src.length - 1; i > 0 && bars.length < count; i -= 2) {
        const a = src[i];
        const b = src[i - 1];
        bars.unshift({ level: Math.max(a.level, b.level), speech: a.speech || b.speech });
      }
      const offset = w - bars.length * (bar + gap);
      bars.forEach((b, i) => {
        const level = active ? b.level : b.level * 0.35;
        const bh = Math.max(2, Math.min(h, level * level * h * 1.15 + 2));
        ctx.fillStyle = b.speech && active ? colors.speech : colors.quiet;
        const x = offset + i * (bar + gap);
        const y = (h - bh) / 2;
        ctx.beginPath();
        ctx.roundRect(x, y, bar, bh, 1);
        ctx.fill();
      });
      // A faint baseline where there's no audio yet.
      ctx.fillStyle = colors.quiet;
      for (let x = 0; x < offset; x += bar + gap) ctx.fillRect(x, h / 2 - 0.5, bar, 1);

      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [levels, active]);

  return (
    <canvas
      ref={canvas}
      aria-hidden
      className={cn("shrink-0 text-zinc-400/70 [--wave-speech:#ef4444] dark:text-zinc-500/70 dark:[--wave-speech:#f87171]", className)}
    />
  );
}

function LanguageMenu({ value, onChange, disabled }: { value: string; onChange: (code: string) => void; disabled?: boolean }) {
  const current = VOICE_LANGUAGES.find((l) => l.code === value) ?? VOICE_LANGUAGES[0];
  const [open, setOpen] = useState(false);
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger
        disabled={disabled}
        aria-label={`Language: ${current.label}`}
        title="Spoken language"
        className="flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-medium text-muted-foreground uppercase transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 data-popup-open:bg-muted"
      >
        <HugeiconsIcon icon={GlobeIcon} size={14} strokeWidth={1.75} />
        {current.code === "auto" ? "Auto" : current.code}
        <HugeiconsIcon icon={ArrowDown01Icon} size={12} strokeWidth={2} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="max-h-80 w-52">
        <DropdownMenuLabel>Spoken language</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={current.code} onValueChange={(v) => onChange(String(v))}>
          {VOICE_LANGUAGES.map((l) => (
            <DropdownMenuRadioItem key={l.code} value={l.code}>
              {l.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function BarButton({
  label,
  onClick,
  disabled,
  className,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={label}
            onClick={onClick}
            disabled={disabled}
            className={cn(
              "flex size-8 shrink-0 items-center justify-center rounded-full transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-40",
              className,
            )}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={8}>
        {label}
      </TooltipContent>
    </Tooltip>
  );
}
