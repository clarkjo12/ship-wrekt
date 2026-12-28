import { WORLD_R, ship } from "@/game/sim";

let ctx: AudioContext | null = null;
let engineGain: GainNode | null = null;
let engineFilter: BiquadFilterNode | null = null;
let started = false;
let timer = 0;

export function startEngine() {
  if (typeof window === "undefined") return;
  const AC =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AC) return;
  try {
    if (!ctx) ctx = new AC();
    void ctx.resume();
    if (started) return;
    started = true;
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.value = 46;
    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = "lowpass";
    engineFilter.frequency.value = 140;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0.0001;
    osc.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(ctx.destination);
    osc.start();

    const sub = ctx.createOscillator();
    sub.type = "sine";
    sub.frequency.value = 31;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.02;
    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start();

    const tick = () => {
      if (!ctx || !engineGain || !engineFilter) return;
      const drive = Math.max(0, ship.throttle);
      const level = ship.started
        ? 0.008 + drive * 0.028 + Math.min(Math.abs(ship.speed), 18) * 0.0012
        : 0.0001;
      engineGain.gain.setTargetAtTime(level, ctx.currentTime, 0.18);
      engineFilter.frequency.setTargetAtTime(
        110 + drive * 160,
        ctx.currentTime,
        0.18,
      );
    };
    timer = window.setInterval(tick, 120);
    ensureFalls();
    ensureWhistle();
    document.addEventListener("visibilitychange", () => {
      if (!ctx) return;
      if (document.hidden) void ctx.suspend();
      else void ctx.resume();
    });
  } catch {
    started = false;
  }
}

export function playLaunch() {
  if (!ctx) return;
  const duration = 0.35;
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * duration), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    const env = 1 - i / data.length;
    data[i] = (Math.random() * 2 - 1) * env * env;
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = 740;
  const gain = ctx.createGain();
  gain.gain.value = 0.07;
  source.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  source.start();
}

function burst(
  seconds: number,
  color: number,
  type: BiquadFilterType,
  freq: number,
  q: number,
  level: number,
) {
  if (!ctx) return;
  const buffer = noiseBuffer(seconds, color);
  if (!buffer) return;
  const now = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = freq;
  filter.Q.value = q;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(level, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  src.start(now);
  src.stop(now + seconds + 0.02);
}

export function playGun() {
  const snap = 2400 + Math.random() * 700;
  burst(0.022, 0.04, "highpass", snap, 0.7, 0.1);
  burst(0.04, 0.9, "lowpass", 160 + Math.random() * 30, 0.5, 0.05);
}

export function playEject() {
  if (!ctx) return;
  const now = ctx.currentTime;
  burst(0.12, 0.35, "highpass", 1400, 0.7, 0.045);
  const osc = ctx.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(180, now);
  osc.frequency.exponentialRampToValueAtTime(460, now + 0.28);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.035, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.46);
}

export function playStrike(pitch = 1) {
  if (!ctx) return;
  const now = ctx.currentTime;
  burst(0.016, 0.02, "highpass", (3400 + Math.random() * 1400) * pitch, 0.8, 0.08);
  burst(0.045, 0.75, "lowpass", (190 + Math.random() * 40) * pitch, 0.5, 0.035);
  const base = (1600 + Math.random() * 700) * pitch;
  const partials = [1, 2.27, 3.71];
  for (const ratio of partials) {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.value = base * ratio;
    const gain = ctx.createGain();
    const dur = 0.03 + Math.random() * 0.02;
    gain.gain.setValueAtTime(0.008 / ratio, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.01);
  }
}

let fallsGain: GainNode | null = null;
let fallsHiss: GainNode | null = null;
let fallsFilter: BiquadFilterNode | null = null;
let hissFilter: BiquadFilterNode | null = null;
let fallsLevel = 0;
let hissLevel = 0;

function noiseBuffer(seconds: number, color: number) {
  if (!ctx) return null;
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let brown = 0;
  let peak = 0.0001;
  for (let i = 0; i < data.length; i++) {
    const white = Math.random() * 2 - 1;
    brown = brown * 0.985 + white * 0.015;
    data[i] = brown * color + white * (1 - color);
    peak = Math.max(peak, Math.abs(data[i]));
  }
  const norm = 0.4 / peak;
  for (let i = 0; i < data.length; i++) data[i] *= norm;
  return buffer;
}

function ensureFalls() {
  if (!ctx || fallsGain) return;
  const roar = noiseBuffer(2.4, 0.82);
  const splash = noiseBuffer(1.6, 0.25);
  if (!roar || !splash) return;
  const low = ctx.createBufferSource();
  low.buffer = roar;
  low.loop = true;
  fallsFilter = ctx.createBiquadFilter();
  fallsFilter.type = "lowpass";
  fallsFilter.frequency.value = 420;
  fallsGain = ctx.createGain();
  fallsGain.gain.value = 0;
  low.connect(fallsFilter);
  fallsFilter.connect(fallsGain);
  fallsGain.connect(ctx.destination);
  low.start();

  const high = ctx.createBufferSource();
  high.buffer = splash;
  high.loop = true;
  hissFilter = ctx.createBiquadFilter();
  hissFilter.type = "bandpass";
  hissFilter.frequency.value = 1800;
  hissFilter.Q.value = 0.6;
  fallsHiss = ctx.createGain();
  fallsHiss.gain.value = 0;
  high.connect(hissFilter);
  hissFilter.connect(fallsHiss);
  fallsHiss.connect(ctx.destination);
  high.start();
}

let whistleGain: GainNode | null = null;
let whistleOsc: OscillatorNode | null = null;
let whistleHigh: OscillatorNode | null = null;
let whistleFilter: BiquadFilterNode | null = null;

function ensureWhistle() {
  if (!ctx || whistleGain) return;
  whistleOsc = ctx.createOscillator();
  whistleOsc.type = "sine";
  whistleOsc.frequency.value = 1500;
  whistleHigh = ctx.createOscillator();
  whistleHigh.type = "sine";
  whistleHigh.frequency.value = 3040;
  whistleFilter = ctx.createBiquadFilter();
  whistleFilter.type = "bandpass";
  whistleFilter.frequency.value = 1600;
  whistleFilter.Q.value = 6;
  const highGain = ctx.createGain();
  highGain.gain.value = 0.22;
  whistleGain = ctx.createGain();
  whistleGain.gain.value = 0.0001;
  whistleOsc.connect(whistleFilter);
  whistleHigh.connect(highGain);
  highGain.connect(whistleFilter);
  whistleFilter.connect(whistleGain);
  whistleGain.connect(ctx.destination);
  whistleOsc.start();
  whistleHigh.start();
}

/** Faint falling tone. Louder and a little brighter when the bomb is near. */
export function mixWhistle(dist: number | null, progress: number, loud: number) {
  if (!ctx) return;
  ensureWhistle();
  if (!whistleGain || !whistleOsc || !whistleHigh || !whistleFilter) return;
  const now = ctx.currentTime;
  if (dist == null || loud <= 0) {
    whistleGain.gain.setTargetAtTime(0.0001, now, 0.12);
    return;
  }
  const along = 1 - Math.min(1, Math.max(0, (dist - 28) / 920));
  const shaped = Math.pow(along, 1.35);
  const fall = 0.7 + 0.3 * Math.min(1, Math.max(0, progress));
  const level = Math.max(0.0001, 0.28 * loud * (0.85 + 0.15 * shaped) * fall);
  whistleGain.gain.setTargetAtTime(level, now, 0.06);
  const pitch = 1720 - progress * 780 - (1 - shaped) * 160;
  const tone = Math.max(380, pitch);
  whistleOsc.frequency.setTargetAtTime(tone, now, 0.08);
  whistleHigh.frequency.setTargetAtTime(tone * 2.02, now, 0.08);
  whistleFilter.frequency.setTargetAtTime(tone, now, 0.08);
}

/** Quiet in the middle. The same rise on either side of the rim, then the peak on the drop. */
export function mixFalls(dist: number, hold: boolean) {
  if (!ctx) return;
  ensureFalls();
  if (!fallsGain || !fallsFilter || !fallsHiss || !hissFilter) return;
  const lip = WORLD_R - 8;
  const reach = 190;
  const gap = Math.abs(dist - lip);
  const along = gap >= reach ? 0 : 1 - gap / reach;
  const shaped = Math.pow(along, 1.15);
  const roar = hold ? 0.175 : shaped * 0.126;
  const hiss = hold ? 0.091 : shaped * 0.059;
  if (!hold && along === 0) {
    fallsLevel = 0;
    hissLevel = 0;
  } else {
    const follow = hold ? 0.45 : 0.38;
    fallsLevel += (roar - fallsLevel) * follow;
    hissLevel += (hiss - hissLevel) * follow;
  }
  fallsGain.gain.value = fallsLevel;
  fallsHiss.gain.value = hissLevel;
  fallsFilter.frequency.value = 280 + shaped * 420 + (hold ? 80 : 0);
  hissFilter.frequency.value = 1400 + shaped * 800;
}

export function playFallSplash() {
  if (!ctx) return;
  const duration = 0.7;
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * duration), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    const n = i / data.length;
    const env = Math.sin(Math.min(1, n * 8) * Math.PI * 0.5) * Math.pow(1 - n, 1.4);
    data[i] = (Math.random() * 2 - 1) * env;
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 900;
  const gain = ctx.createGain();
  gain.gain.value = 0.11;
  source.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  source.start();

  const osc = ctx.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(90, ctx.currentTime);
  osc.frequency.exponentialRampToValueAtTime(28, ctx.currentTime + 0.45);
  const og = ctx.createGain();
  og.gain.setValueAtTime(0.06, ctx.currentTime);
  og.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.5);
  osc.connect(og);
  og.connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + 0.5);
}

export function playFire() {
  if (!ctx) return;
  const duration = 1.6;
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * duration), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    const n = i / data.length;
    const env = Math.pow(1 - n, 0.55);
    const pop = Math.random() < 0.0035 ? Math.random() * 2 - 1 : 0;
    const hiss = (Math.random() * 2 - 1) * 0.18;
    data[i] = (pop * 0.85 + hiss) * env;
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = 1600;
  filter.Q.value = 0.7;
  const gain = ctx.createGain();
  gain.gain.value = 0.05;
  source.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  source.start();
}

export function mixTorpedoAlarm(active: boolean, time: number) {
  if (!active || !ctx) return;
  if (time < alarmAt) return;
  alarmAt = time + 0.62;
  const now = ctx.currentTime;
  const tone = (freq: number, at: number) => {
    const osc = ctx!.createOscillator();
    osc.type = "square";
    osc.frequency.setValueAtTime(freq, at);
    const filter = ctx!.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 1400;
    const gain = ctx!.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.045, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.16);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx!.destination);
    osc.start(at);
    osc.stop(at + 0.18);
  };
  tone(620, now);
  tone(460, now + 0.18);
}

let alarmAt = 0;

/** Two quick rising whoops. Played once, three seconds before the jet timer ends. */
export function playFlightWarn() {
  if (!ctx) return;
  const now = ctx.currentTime;
  const woop = (at: number) => {
    const osc = ctx!.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(420, at);
    osc.frequency.exponentialRampToValueAtTime(880, at + 0.18);
    const filter = ctx!.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(980, at);
    filter.frequency.exponentialRampToValueAtTime(1700, at + 0.18);
    const gain = ctx!.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.06, at + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx!.destination);
    osc.start(at);
    osc.stop(at + 0.24);
  };
  woop(now);
  woop(now + 0.3);
}

export function playTorpedo() {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  osc.type = "sine";
  const now = ctx.currentTime;
  osc.frequency.setValueAtTime(54, now);
  osc.frequency.exponentialRampToValueAtTime(28, now + 0.28);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.05, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.34);
}

export function playMine() {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  osc.type = "sine";
  const now = ctx.currentTime;
  osc.frequency.setValueAtTime(72, now);
  osc.frequency.exponentialRampToValueAtTime(32, now + 0.16);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.04, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.2);
}

export function playBomb(peak = 0.07) {
  if (!ctx) return;
  const now = ctx.currentTime;
  const hold = peak > 0.1 ? 0.75 : 0.3;
  const osc = ctx.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(peak > 0.1 ? 90 : 130, now);
  osc.frequency.exponentialRampToValueAtTime(peak > 0.1 ? 28 : 42, now + hold * 0.85);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(peak, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + hold);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start();
  osc.stop(now + hold);
}

export function stopEngineTimer() {
  if (timer) window.clearInterval(timer);
}
