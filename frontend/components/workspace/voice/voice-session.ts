import { Downsampler, VoiceActivityDetector, createTap, encodeWav, type FrameInfo, type Phrase } from "@/components/workspace/voice/audio";

export type VoiceStatus = "idle" | "starting" | "recording" | "paused" | "finishing";

/** A level bar for the live waveform. */
export type VoiceLevel = { level: number; speech: boolean };

export type VoiceTextOptions = {
  /** Start a new paragraph: the first phrase, after a long pause, or after resuming. */
  newParagraph: boolean;
};

export type VoiceOptions = {
  notebookId: string;
  /** ISO 639-1 hint, or null to let Fish Audio detect the language. */
  language: string | null;
  /** Receives transcribed phrases in the order they were spoken. */
  onText: (text: string, opts: VoiceTextOptions) => void;
  onError: (title: string, description?: string) => void;
  /** The plan has no AI uses left. */
  onLimit: () => void;
  /** The server accepted the session (one AI use). */
  onSessionStart?: () => void;
};

/** A pause longer than this between phrases starts a new paragraph. */
const PARAGRAPH_PAUSE_MS = 3_500;
/** Phrases transcribed at once; Fish Audio limits concurrent requests per account. */
const MAX_IN_FLIGHT = 3;
const LEVELS_KEPT = 120;

type Job = { seq: number; phrase: Phrase; newParagraph: boolean; attempt: number };

class SessionError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly description?: string,
  ) {
    super(message);
  }
}

class TranscribeError extends Error {}

async function openSession(notebookId: string, signal: AbortSignal) {
  const res = await fetch("/api/voice/session", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ notebookId }),
    signal,
  });
  const data = (await res.json().catch(() => null)) as { token?: string; error?: string } | null;
  if (!res.ok || !data?.token) throw new SessionError("Couldn't start voice notes", res.status, data?.error);
  return data.token;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * One dictation engine per workspace. It records the microphone, cuts it into
 * spoken phrases with voice activity detection and transcribes each phrase
 * with Fish Audio as soon as it ends. Silence is never sent. Up to three
 * phrases transcribe in parallel and text is delivered in speaking order.
 */
export class VoiceSession {
  status: VoiceStatus = "idle";
  speaking = false;
  pending = 0;
  lastText = "";
  /** Recent frame levels for the waveform; read on animation frames, never rendered by React. */
  readonly levels: VoiceLevel[] = [];

  private abort: AbortController | null = null;
  private token: Promise<string> | null = null;
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private untap: (() => void) | null = null;
  private vad: VoiceActivityDetector | null = null;
  private seq = 0;
  private next = 0;
  private queue: Job[] = [];
  private inFlight = 0;
  private done = new Map<number, { text: string; newParagraph: boolean }>();
  private carryParagraph = false;
  private lastEndMs = 0;
  private breakNext = false;
  private failed = 0;
  private activeMs = 0;
  private resumedAt: number | null = null;
  /** Bumped per recording so late callbacks from an old one are ignored. */
  private generation = 0;

  private cb: VoiceOptions | null = null;

  /** `onChange` runs when status, speaking, pending or the last phrase changes. */
  constructor(private readonly onChange: () => void) {}

  /** Latest options and callbacks; call on every render. */
  configure(options: VoiceOptions) {
    this.cb = options;
  }

  /** Recording time, not counting pauses. */
  elapsedMs() {
    return this.activeMs + (this.resumedAt !== null ? performance.now() - this.resumedAt : 0);
  }

  async start() {
    if (this.status !== "idle") return;
    if (!navigator.mediaDevices?.getUserMedia || typeof AudioWorkletNode === "undefined") {
      this.opts.onError("Voice notes aren't supported here", "Try a recent version of Chrome, Edge, Safari or Firefox.");
      return;
    }
    const gen = ++this.generation;
    this.reset();
    this.set({ status: "starting", lastText: "" });
    const abort = new AbortController();
    this.abort = abort;
    this.token = openSession(this.opts.notebookId, abort.signal);
    this.token.catch(() => {}); // awaited below

    // The mic permission prompt and the session request run in parallel.
    const mic = navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    try {
      const stream = await mic;
      if (gen !== this.generation) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      // Owned from here, so any failure below releases it.
      this.stream = stream;
      await this.token;
      if (gen !== this.generation) return;

      const ctx = new AudioContext();
      this.ctx = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const down = new Downsampler(ctx.sampleRate);
      const vad = new VoiceActivityDetector(
        (phrase) => this.onPhrase(phrase),
        (info) => this.onFrame(info),
      );
      this.vad = vad;
      this.untap = await createTap(ctx, source, (block) => {
        if (this.status !== "recording" || this.vad !== vad) return;
        vad.push(down.push(block));
        if (vad.speaking !== this.speaking) this.set({ speaking: vad.speaking });
      });
      if (gen !== this.generation) return;
      if (ctx.state === "suspended") await ctx.resume();
      stream.getAudioTracks()[0]?.addEventListener("ended", () => {
        if (gen === this.generation && (this.status === "recording" || this.status === "paused")) {
          this.opts.onError("The microphone disconnected");
          this.stop();
        }
      });
      this.resumedAt = performance.now();
      this.set({ status: "recording" });
      this.opts.onSessionStart?.();
    } catch (err) {
      if (gen !== this.generation) return;
      this.cancel();
      if (err instanceof SessionError) {
        this.opts.onError(err.status === 402 ? "You've used all your AI requests" : err.message, err.description);
        if (err.status === 402) this.opts.onLimit();
        return;
      }
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotAllowedError" || name === "SecurityError")
        this.opts.onError("Microphone access is blocked", "Allow the microphone for this site in your browser, then try again.");
      else if (name === "NotFoundError" || name === "OverconstrainedError") this.opts.onError("No microphone found", "Connect a microphone and try again.");
      else this.opts.onError("Couldn't start recording", err instanceof Error ? err.message : undefined);
    }
  }

  pause() {
    if (this.status !== "recording") return;
    this.vad?.flush();
    this.holdClock();
    this.breakNext = true;
    void this.ctx?.suspend();
    this.stream?.getAudioTracks().forEach((t) => (t.enabled = false));
    this.set({ status: "paused", speaking: false });
  }

  resume() {
    if (this.status !== "paused") return;
    this.stream?.getAudioTracks().forEach((t) => (t.enabled = true));
    void this.ctx?.resume();
    this.resumedAt = performance.now();
    this.set({ status: "recording" });
  }

  /** Stops listening; phrases already captured still finish transcribing and are written. */
  stop() {
    if (this.status === "starting") {
      this.cancel();
      return;
    }
    if (this.status !== "recording" && this.status !== "paused") return;
    this.vad?.flush();
    this.holdClock();
    this.releaseAudio();
    this.set({ status: "finishing", speaking: false });
    this.finishIfIdle();
  }

  /** Ends everything at once, dropping anything still transcribing (leaving the notebook). */
  cancel() {
    this.generation++;
    this.abort?.abort();
    this.releaseAudio();
    this.reset();
    this.set({ status: "idle", speaking: false, pending: 0 });
  }

  /* ------------------------------- Internals ------------------------------ */

  private get opts(): VoiceOptions {
    if (!this.cb) throw new Error("VoiceSession used before configure().");
    return this.cb;
  }

  private set(patch: Partial<Pick<VoiceSession, "status" | "speaking" | "pending" | "lastText">>) {
    Object.assign(this, patch);
    this.onChange();
  }

  private reset() {
    this.seq = 0;
    this.next = 0;
    this.queue = [];
    this.inFlight = 0;
    this.done = new Map();
    this.carryParagraph = false;
    this.lastEndMs = 0;
    this.breakNext = false;
    this.failed = 0;
    this.activeMs = 0;
    this.resumedAt = null;
    this.levels.length = 0;
  }

  private holdClock() {
    if (this.resumedAt !== null) this.activeMs += performance.now() - this.resumedAt;
    this.resumedAt = null;
  }

  private releaseAudio() {
    this.untap?.();
    this.untap = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.vad = null;
  }

  private onFrame(info: FrameInfo) {
    this.levels.push({ level: info.level, speech: info.inPhrase || info.speech });
    if (this.levels.length > LEVELS_KEPT) this.levels.splice(0, this.levels.length - LEVELS_KEPT);
  }

  private onPhrase(phrase: Phrase) {
    const newParagraph = this.seq === 0 || this.breakNext || phrase.startMs - this.lastEndMs > PARAGRAPH_PAUSE_MS;
    this.breakNext = false;
    this.lastEndMs = phrase.endMs;
    this.queue.push({ seq: this.seq++, phrase, newParagraph, attempt: 0 });
    this.pump();
  }

  private pump() {
    const gen = this.generation;
    while (this.inFlight < MAX_IN_FLIGHT && this.queue.length) {
      const job = this.queue.shift()!;
      this.inFlight++;
      void this.transcribe(job, gen).finally(() => {
        if (gen !== this.generation) return;
        this.inFlight--;
        this.deliver();
        this.pump();
        this.finishIfIdle();
      });
    }
    this.set({ pending: this.inFlight + this.queue.length });
  }

  private async transcribe(job: Job, gen: number): Promise<void> {
    const signal = this.abort!.signal;
    const body = encodeWav(job.phrase.samples);
    for (let attempt = 0; ; attempt++) {
      try {
        const lang = this.opts.language;
        const params = new URLSearchParams({ notebook: this.opts.notebookId });
        if (lang) params.set("lang", lang);
        const res = await fetch(`/api/voice/transcribe?${params}`, {
          method: "POST",
          headers: { "content-type": "audio/wav", "x-voice-token": await this.token! },
          body,
          signal,
        });
        const data = (await res.json().catch(() => null)) as { text?: string; code?: string } | null;
        if (res.ok) {
          if (gen === this.generation) this.done.set(job.seq, { text: data?.text ?? "", newParagraph: job.newParagraph });
          return;
        }
        if (res.status === 401 && data?.code === "session_expired" && attempt === 0) {
          this.token = openSession(this.opts.notebookId, signal);
          continue;
        }
        // Busy or briefly unavailable: back off and try again.
        if ((res.status === 429 || res.status >= 500) && attempt < 3) {
          await wait(400 * 2 ** attempt + Math.random() * 200);
          continue;
        }
        throw new TranscribeError(`Transcription failed (${res.status})`);
      } catch (err) {
        if (signal.aborted || gen !== this.generation) return;
        // Network hiccups get two more tries; a refused phrase does not.
        if (!(err instanceof TranscribeError) && attempt < 2) {
          await wait(500 * 2 ** attempt);
          continue;
        }
        console.error("Voice note transcription failed", err);
        this.failed++;
        this.done.set(job.seq, { text: "", newParagraph: job.newParagraph });
        return;
      }
    }
  }

  /** Hands finished phrases to the page in speaking order. */
  private deliver() {
    while (this.done.has(this.next)) {
      const item = this.done.get(this.next)!;
      this.done.delete(this.next);
      this.next++;
      this.carryParagraph ||= item.newParagraph;
      if (item.text) {
        this.opts.onText(item.text, { newParagraph: this.carryParagraph });
        this.carryParagraph = false;
        this.lastText = item.text;
      }
    }
    this.set({ pending: this.inFlight + this.queue.length });
  }

  private finishIfIdle() {
    if (this.status !== "finishing" || this.inFlight || this.queue.length) return;
    if (this.failed) this.opts.onError("Some speech couldn't be transcribed", "Check your connection. The rest of your notes were written.");
    this.abort = null;
    this.token = null;
    this.set({ status: "idle", pending: 0 });
  }
}
