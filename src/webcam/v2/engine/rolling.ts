import {
  analyze,
  defaults,
  type Frame,
  type Options,
  type Result,
} from "./signal.ts";
import { minSeconds, planWindow } from "./windows.ts";

// Spectral HMM over heart rate in 1 bpm states. Each second the belief
// spreads by a plausible physiological change, then is multiplied by the
// fused spectrum of the current window. Every update needs a fresh spectrum;
// without one the belief is not advanced and no rate is reported.
export const trackingDefaults = {
  drift: 3, // bpm per second of plausible change
  floor: 0.2,
  sharpen: 1,
  confidence: 0.2, // belief mass within band of the peak
  evidence: 0.25, // running spectrum share at the tracked rate
  persistence: 0.3,
  band: 5,
  minSeconds: 5,
  window: 10,
  memory: 6, // seconds a belief survives without a spectrum
  keepMotion: true,
  learn: 0, // region reliability learning rate, off by default
};
export class PulseTracker {
  belief?: number[];
  time = -Infinity;
  settings = { ...trackingDefaults };
  // Per-region reliability: how often a region's own peak has matched the
  // confidently tracked rate. Expressions, glints or hair can contaminate one
  // region for a while; the pulse itself appears in all of them.
  reliability = [1, 1, 1];
  // Running share of each new window's spectrum at the tracked rate. A pulse
  // keeps adding power at the same frequency; noise does not, even when the
  // belief itself is concentrated.
  evidence = 0;
  reset() {
    this.belief = undefined;
    this.time = -Infinity;
    this.reliability = [1, 1, 1];
    this.evidence = 0;
  }
  // Combine region spectra, weighting each by its reliability.
  combine(regions: { roi: number; spec: number[]; weight: number }[]) {
    if (!regions.length) return undefined;
    const out = Array(regions[0].spec.length).fill(0);
    for (const r of regions) {
      const w = (this.reliability[r.roi] ?? 1) ** 2;
      r.spec.forEach((v, i) => (out[i] += w * v));
    }
    return out;
  }
  learn(regions: { roi: number; spec: number[] }[], index: number) {
    const rate = this.settings.learn;
    for (const r of regions) {
      const peak = r.spec.indexOf(Math.max(...r.spec));
      const hit = Math.abs(peak - index) <= 6 ? 1 : 0;
      this.reliability[r.roi] = Math.max(0.2, (1 - rate) * this.reliability[r.roi] + rate * hit);
    }
  }
  update(t: number, spectrum?: number[]) {
    const s = this.settings;
    if (!spectrum?.length) {
      if (t - this.time > s.memory) this.reset();
      return null;
    }
    const n = spectrum.length;
    if (!this.belief || this.belief.length !== n || t - this.time > s.memory)
      this.belief = Array(n).fill(1 / n);
    // Spread in proportion to elapsed time, so a gap widens the belief.
    const sigma = s.drift * Math.sqrt(Math.max(0.25, Math.min(s.memory, t - this.time)));
    const reach = Math.ceil(3 * sigma);
    const kernel = Array.from({ length: 2 * reach + 1 }, (_, i) =>
      Math.exp(-((i - reach) ** 2) / (2 * sigma * sigma)),
    );
    const spread = Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      let sum = 0,
        weight = 0;
      for (let k = -reach; k <= reach; k++) {
        const j = i + k;
        if (j < 0 || j >= n) continue;
        sum += this.belief[j] * kernel[k + reach];
        weight += kernel[k + reach];
      }
      spread[i] = sum / weight;
    }
    const total = spectrum.reduce((a, b) => a + b, 0) || 1;
    let norm = 0;
    const next = spread.map((p, i) => {
      const v = (0.98 * p + 0.02 / n) * (spectrum[i] / total + s.floor / n) ** s.sharpen;
      norm += v;
      return v;
    });
    this.belief = next.map((v) => v / norm);
    this.time = t;
    const b = this.belief;
    const idx = b.indexOf(Math.max(...b));
    const left = b[idx - 1] ?? b[idx],
      right = b[idx + 1] ?? b[idx],
      curve = left - 2 * b[idx] + right;
    const offset = curve < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (left - right)) / curve)) : 0;
    const confidence = b.reduce((a, v, i) => a + (Math.abs(i - idx) <= s.band ? v : 0), 0);
    const share =
      spectrum.reduce((a, v, i) => a + (Math.abs(i - idx) <= s.band ? v : 0), 0) / total;
    this.evidence += s.persistence * (share - this.evidence);
    return { index: idx + offset, confidence, evidence: this.evidence };
  }
}
// A random-walk Kalman filter consolidates accepted observations only.
// A rejected interval has no estimate, even while we retain a short prior.
export class RateTracker {
  pulse = new PulseTracker();
  value?: number;
  variance = 9;
  time = -Infinity;
  pending?: { value: number; t: number };
  // Full reset, used when the worker clears its buffers.
  reset() {
    this.pulse.reset();
    this.forget();
  }
  // Move all stored times onto a new clock.
  shift(offset: number) {
    this.time += offset;
    this.pulse.time += offset;
    if (this.pending) this.pending.t += offset;
  }
  // Kalman state only. The spectral belief has its own memory.
  forget() {
    this.time = -Infinity;
    this.value = undefined;
    this.variance = 9;
    this.pending = undefined;
  }
  observe(t: number, rate: number | null, sqi: number | null) {
    if (t - this.time > 4 || t <= this.time) this.forget();
    if (rate == null || !sqi) return null;
    if (this.value != null && Math.abs(rate - this.value) > 12) {
      if (
        !this.pending ||
        t - this.pending.t > 1.6 ||
        Math.abs(rate - this.pending.value) > 4
      ) {
        this.pending = { value: rate, t };
        return null;
      }
      this.forget();
    }
    if (this.value == null) this.value = rate;
    else {
      const p = this.variance + 4 * (t - this.time);
      const measurementNoise = 2 + 12 * (1 - sqi / 100);
      const k = p / (p + measurementNoise);
      this.value += k * (rate - this.value);
      this.variance = (1 - k) * p;
    }
    this.pending = undefined;
    this.time = t;
    return this.value;
  }
}
function supports(r: Result, bpm: number, mode: string) {
  const agreed = r.list.filter(
    (c) =>
      !c.reason &&
      (c.mode === mode || mode === "Fusion") &&
      Math.abs(c.bpm - bpm) <= 5,
  );
  return (
    new Set(agreed.map((c) => c.roi)).size >= 2 &&
    (mode !== "Fusion" || new Set(agreed.map((c) => c.mode)).size >= 2)
  );
}
// Tracking mode: one trailing window (growing from 5 to 10 s) per second,
// with the rate chosen by the spectral HMM. Frame-level failures, strong
// lighting changes and motion still withhold the reading.
function tracked(frames: Frame[], opts: Options, tracker: RateTracker) {
  const end = frames.at(-1)?.t ?? 0;
  const s = tracker.pulse.settings;
  // Brief movement or lighting flags still carry valid colour samples. The
  // regression, fusion and tracking absorb them better than a restart does.
  // Lost, multiple or out-of-range faces still break the window.
  const input = frames
    .filter((f) => f.t >= end - s.window - 0.25)
    .map((f) =>
      s.keepMotion && f.reason && f.recoverable && f.z.filter(Boolean).length >= 2
        ? { ...f, reason: "" }
        : f,
    );
  const r = analyze(input, { ...opts, minSeconds: s.minSeconds });
  const regions =
    "regionSpectra" in r
      ? (r.regionSpectra as { roi: number; spec: number[]; weight: number }[] | undefined)
      : undefined;
  const spectrum = regions ? tracker.pulse.combine(regions) : undefined;
  const state = tracker.pulse.update(end, spectrum);
  if (state && regions && state.confidence >= s.confidence) tracker.pulse.learn(regions, state.index);
  const lighting = r.factors?.lighting ?? 1,
    motion = r.factors?.motion ?? 1;
  const raw =
    state &&
    state.confidence >= s.confidence &&
    state.evidence >= s.evidence &&
    lighting >= 0.5 &&
    motion >= 0.3
      ? Math.round((opts.low + state.index) * 10) / 10
      : null;
  const hr = tracker.observe(end, raw, raw == null ? null : Math.max(1, r.sqi ?? 1));
  return {
    ...r,
    windowStart: input[0]?.t ?? end,
    hr: raw == null ? null : hr,
    raw,
    windows: [] as { seconds: number; hr: number | null; reason: string; sqi: number | null }[],
    confirmed: false,
    confidence: state?.confidence ?? null,
    evidence: state?.evidence ?? null,
    trace: raw == null ? [] : r.trace,
    reason: raw != null ? "" : r.reason || (state ? "Weak pulse signal" : "Collecting a 5 s window"),
  };
}
export function rolling(
  frames: Frame[],
  opts: Options = defaults,
  tracker = new RateTracker(),
) {
  if (opts.tracking && opts.mode === "Fusion") return tracked(frames, opts, tracker);
  const end = frames.at(-1)?.t ?? 0;
  const plan = planWindow(frames);
  // Up to 250 ms allowance for a fractional sample at each window boundary.
  const recent = (s: number) => frames.filter((f) => f.t >= end - s - 0.25);
  // The last accepted rate guides peak choice in the fused spectrum only.
  const prior =
    tracker.value != null && end - tracker.time <= 4 ? tracker.value : undefined;
  const medium = analyze(recent(18), opts, prior);
  let shortInput = recent(10);
  let short =
    medium.seconds > 10.25 && !medium.recovery
      ? analyze(shortInput, opts, prior)
      : medium;
  // Isolated rejected frames can leave the short window a few samples shy.
  // Extend by time only, before looking at any candidate rate. The same gap,
  // missingness, tracking and spectral checks still apply.
  if (
    short !== medium &&
    !short.recovery &&
    short.seconds < minSeconds &&
    short.progress < 1
  ) {
    shortInput = recent(minSeconds / 0.9);
    short = analyze(shortInput, opts, prior);
  }
  const long = plan.seconds >= 29.9 ? analyze(frames, opts, prior) : undefined;
  const windows = [...new Set([short, medium, long])]
    .filter((r): r is Result => !!r)
    .map((r) => ({
      seconds: r.seconds,
      hr: r.hr,
      reason: r.reason,
      sqi: r.sqi,
    }));
  let chosen = medium,
    conflict = "";
  if (!medium.recovery && short !== medium) {
    if (short.hr && medium.hr && Math.abs(short.hr - medium.hr) > 6) {
      conflict = "Analysis windows disagree";
    } else if (short.hr && !medium.hr) chosen = short;
    else if (!short.hr && medium.hr && !supports(short, medium.hr, opts.mode))
      chosen = short;
    if (
      !short.hr &&
      !medium.hr &&
      long?.hr &&
      supports(short, long.hr, opts.mode) &&
      supports(medium, long.hr, opts.mode)
    )
      chosen = long;
  }
  // A separate 30 s observation can confirm an accepted recent rate.
  // Prefer the shortest separately accepted observation after the original conflict checks.
  if (!conflict && short.hr && medium.hr && !medium.recovery) chosen = short;
  const raw = conflict ? null : chosen.hr;
  const hr = tracker.observe(end, raw, chosen.sqi);
  const confirmed = !!(
    hr &&
    long?.hr &&
    chosen.hr &&
    chosen !== long &&
    Math.abs(chosen.hr - long.hr) <= 5
  );
  return {
    ...chosen,
    windowStart: (chosen === long ? frames : chosen === medium ? recent(18) :
      shortInput)[0]?.t ?? end,
    hr,
    raw,
    windows,
    confirmed,
    trace: hr ? chosen.trace : [],
    reason: conflict || (raw && !hr ? "Unstable pulse rate" : chosen.reason),
  };
}
export type RollingResult = ReturnType<typeof rolling>;
