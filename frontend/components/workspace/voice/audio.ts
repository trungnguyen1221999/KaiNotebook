/**
 * Audio helpers for voice notes: resampling the microphone to 16 kHz, an
 * energy-based voice activity detector (VAD) that cuts speech into phrases,
 * and WAV encoding. Only phrases the VAD accepts are ever uploaded, so
 * silence and background noise cost nothing.
 */

export const SAMPLE_RATE = 16_000;
/** VAD frame: 20 ms. */
export const FRAME = 320;
export const FRAME_MS = (FRAME / SAMPLE_RATE) * 1000;

/* -------------------------------------------------------------------------- */
/* Resampling                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Streams audio from the device rate down to 16 kHz. Each output sample is
 * the average of the input samples it covers, which also low-passes enough
 * to keep aliasing out of the speech band.
 */
export class Downsampler {
  private readonly ratio: number;
  private acc = 0;
  private count = 0;
  /** Input position (in input samples) where the current output sample ends. */
  private edge: number;
  private pos = 0;

  constructor(inputRate: number) {
    this.ratio = inputRate / SAMPLE_RATE;
    this.edge = this.ratio;
  }

  push(input: Float32Array): Float32Array {
    if (this.ratio === 1) return input;
    const out = new Float32Array(Math.ceil(input.length / this.ratio) + 1);
    let n = 0;
    for (let i = 0; i < input.length; i++) {
      this.acc += input[i];
      this.count++;
      this.pos++;
      if (this.pos >= this.edge) {
        out[n++] = this.acc / this.count;
        this.acc = 0;
        this.count = 0;
        this.edge += this.ratio;
      }
    }
    // Keep positions small so floating error never builds up.
    const whole = Math.floor(this.pos);
    this.pos -= whole;
    this.edge -= whole;
    return out.subarray(0, n);
  }
}

/* -------------------------------------------------------------------------- */
/* Voice activity detection                                                   */
/* -------------------------------------------------------------------------- */

export type VadOptions = {
  /** Silence that ends a phrase. Shorter is snappier; longer keeps sentences whole. */
  endSilenceMs: number;
  /** After this long, any brief pause ends the phrase, so text keeps flowing during long monologues. */
  softMaxMs: number;
  /** Shorter pause used to end a phrase once it passed `softMaxMs`. */
  softEndSilenceMs: number;
  /** Hard cap on a phrase. */
  maxMs: number;
  /** Phrases with less voiced audio than this are treated as noise and dropped. */
  minSpeechMs: number;
  /** Audio kept from just before speech was detected, so first syllables aren't clipped. */
  preRollMs: number;
  /** Consecutive voiced frames needed to start a phrase. */
  startFrames: number;
};

export const DEFAULT_VAD: VadOptions = {
  endSilenceMs: 600,
  softMaxMs: 7_000,
  softEndSilenceMs: 220,
  maxMs: 18_000,
  minSpeechMs: 240,
  preRollMs: 320,
  startFrames: 3,
};

export type Phrase = {
  samples: Float32Array;
  /** Audio-clock time (ms since recording started) where the phrase begins and ends. */
  startMs: number;
  endMs: number;
};

export type FrameInfo = { level: number; speech: boolean; inPhrase: boolean };

const dbOf = (rms: number) => 20 * Math.log10(rms + 1e-9);

/**
 * Splits a 16 kHz stream into spoken phrases. A frame is voiced when its
 * energy clears an adaptive noise floor by a margin (with hysteresis once a
 * phrase is open) and its zero-crossing rate looks like a voice rather than
 * hiss. Phrases open after a few voiced frames and close after a pause.
 */
export class VoiceActivityDetector {
  private readonly opts: VadOptions;
  private floorDb = -60;
  private calibrated = 0;
  private frames = 0;
  private pending = new Float32Array(FRAME);
  private pendingLen = 0;
  private preRoll: Float32Array[] = [];
  private run = 0;
  private phrase: Float32Array[] | null = null;
  private phraseStart = 0;
  private voiced = 0;
  private silence = 0;

  constructor(
    private readonly onPhrase: (phrase: Phrase) => void,
    private readonly onFrame?: (info: FrameInfo) => void,
    opts: Partial<VadOptions> = {},
  ) {
    this.opts = { ...DEFAULT_VAD, ...opts };
  }

  get speaking() {
    return this.phrase !== null;
  }

  /** Feeds 16 kHz samples of any length. */
  push(samples: Float32Array) {
    let i = 0;
    while (i < samples.length) {
      const take = Math.min(FRAME - this.pendingLen, samples.length - i);
      this.pending.set(samples.subarray(i, i + take), this.pendingLen);
      this.pendingLen += take;
      i += take;
      if (this.pendingLen === FRAME) {
        this.frame(this.pending);
        this.pending = new Float32Array(FRAME);
        this.pendingLen = 0;
      }
    }
  }

  /** Ends the open phrase now (on pause or stop), keeping it if it holds enough speech. */
  flush() {
    if (this.phrase) this.close(0);
    this.preRoll = [];
    this.run = 0;
  }

  private frame(frame: Float32Array) {
    this.frames++;
    let sum = 0;
    let crossings = 0;
    for (let k = 0; k < frame.length; k++) {
      sum += frame[k] * frame[k];
      if (k && frame[k] >= 0 !== frame[k - 1] >= 0) crossings++;
    }
    const rms = Math.sqrt(sum / frame.length);
    const db = dbOf(rms);
    const zcr = crossings / frame.length;
    const o = this.opts;

    // The first ~300 ms of real audio set the room's noise floor (mics often open with digital silence).
    if (this.calibrated < 15 && db > -85) {
      this.floorDb = this.calibrated === 0 ? db : Math.min(this.floorDb, db);
      this.calibrated++;
    }

    const margin = this.phrase ? 6 : 10;
    const loudEnough = db > Math.max(this.floorDb + margin, -55);
    // Voiced speech sits well below hiss and clicks in zero-crossing rate.
    const voiceLike = zcr < 0.35;
    const speech = loudEnough && voiceLike;

    // Track the floor: fall quickly to quieter audio, rise slowly while nobody speaks.
    if (db < this.floorDb) this.floorDb += (db - this.floorDb) * 0.2;
    else if (!this.phrase && !speech) this.floorDb += Math.min(db - this.floorDb, 20) * 0.01;
    this.floorDb = Math.min(Math.max(this.floorDb, -90), -25);

    this.onFrame?.({ level: Math.min(1, Math.max(0, (db + 62) / 52)), speech, inPhrase: this.phrase !== null });

    const copy = frame.slice();
    if (!this.phrase) {
      this.preRoll.push(copy);
      const keep = Math.ceil(o.preRollMs / FRAME_MS) + o.startFrames;
      if (this.preRoll.length > keep) this.preRoll.shift();
      this.run = speech ? this.run + 1 : 0;
      if (this.run >= o.startFrames) {
        this.phrase = this.preRoll;
        this.phraseStart = (this.frames - this.preRoll.length) * FRAME_MS;
        this.preRoll = [];
        this.voiced = this.run;
        this.silence = 0;
        this.run = 0;
      }
      return;
    }

    this.phrase.push(copy);
    if (speech) {
      this.voiced++;
      this.silence = 0;
    } else {
      this.silence++;
    }
    const length = this.phrase.length * FRAME_MS;
    const pause = this.silence * FRAME_MS;
    const endAfter = length >= o.softMaxMs ? o.softEndSilenceMs : o.endSilenceMs;
    if (pause >= endAfter || length >= o.maxMs) {
      // Keep ~200 ms of the trailing pause so the last word isn't cut short.
      this.close(Math.max(0, this.silence - Math.round(200 / FRAME_MS)));
    }
  }

  private close(trimFrames: number) {
    const frames = this.phrase!;
    const kept = frames.slice(0, frames.length - trimFrames);
    const voicedMs = this.voiced * FRAME_MS;
    const startMs = this.phraseStart;
    this.phrase = null;
    this.voiced = 0;
    this.silence = 0;
    if (voicedMs < this.opts.minSpeechMs || !kept.length) return;
    const samples = new Float32Array(kept.length * FRAME);
    kept.forEach((f, i) => samples.set(f, i * FRAME));
    this.onPhrase({ samples, startMs, endMs: startMs + kept.length * FRAME_MS });
  }
}

/* -------------------------------------------------------------------------- */
/* WAV                                                                        */
/* -------------------------------------------------------------------------- */

/** 16-bit mono PCM WAV at 16 kHz, lightly normalised so quiet speakers transcribe as well as loud ones. */
export function encodeWav(samples: Float32Array): Blob {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
  const gain = peak > 0 ? Math.min(4, 0.9 / peak) : 1;

  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const text = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i] * gain));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buffer], { type: "audio/wav" });
}

/* -------------------------------------------------------------------------- */
/* Microphone tap                                                             */
/* -------------------------------------------------------------------------- */

/** An AudioWorklet that forwards microphone samples to the main thread in ~20 ms blocks. */
const TAP_WORKLET = `
class VoiceTap extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(1024); this.n = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) {
      for (let i = 0; i < ch.length; i++) {
        this.buf[this.n++] = ch[i];
        if (this.n === this.buf.length) { this.port.postMessage(this.buf); this.buf = new Float32Array(1024); this.n = 0; }
      }
    }
    return true;
  }
}
registerProcessor("voice-tap", VoiceTap);
`;

let workletUrl: string | null = null;

export async function createTap(ctx: AudioContext, source: MediaStreamAudioSourceNode, onSamples: (samples: Float32Array) => void) {
  workletUrl ??= URL.createObjectURL(new Blob([TAP_WORKLET], { type: "application/javascript" }));
  await ctx.audioWorklet.addModule(workletUrl);
  const node = new AudioWorkletNode(ctx, "voice-tap", { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: "explicit" });
  node.port.onmessage = (e: MessageEvent<Float32Array>) => onSamples(e.data);
  // A muted path to the output keeps the graph pulling audio in every browser.
  const mute = ctx.createGain();
  mute.gain.value = 0;
  source.connect(node);
  node.connect(mute);
  mute.connect(ctx.destination);
  return () => {
    node.port.onmessage = null;
    source.disconnect();
    node.disconnect();
    mute.disconnect();
  };
}
