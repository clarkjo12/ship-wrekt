# Keelwake (CVN-91)

Browser naval combat. One player carrier, two stand-in enemy carriers, catapult jets, flat-earth disc sea pressed into a raised surrounding ocean with a waterfall rim.

Stack: React, TanStack Start, `@react-three/fiber`, `@react-three/rapier`, `three` 0.187. Entry is `src/routes/index.tsx`. Game state lives in `src/game/sim.ts`. The ship body is `src/components/helm/Ship.tsx`.

## Controls

- Any key starts.
- W ahead, S astern, A left, D right.
- On the ship: J anti-air (burst is the jet gun; AA chips jets, 4 hits), K mine (7s reload, damages you too).
- Space launches a jet. The carrier keeps the speed and course it had. Space returns early. Flight lasts 30s.
- In the jet: W dive, S climb, A left, D right, J burst gun (4 shots, then a pause), K bomb (1s).
- R again after a sink or after going over the falls. Ship returns near the center, clear of the other boats.

## Rules worth keeping

- Hull is 360. Side ram is 1x, rear ram is 2x.
- Jets have 16 HP. Plane guns one-shot jets. AA does 4 per connecting shot.
- Plane gun vs ships is 8. Bombs use the shared blast.
- Kill credit on a ship is whoever did the most percent. The sink card shows time survived, kills, dealt, taken, then 1st and 2nd.
- A plane kill note names only the last hit.
- Your own green name card shows only on your screen while you are flying.
- While a jet is out, the carrier drives itself straight. You have to get back before she reaches the falls.
- The play sea is the low disc. A giant ocean sits higher around it and pours in as falls. The roar is always on and gets louder near the rim.
- Enemy jets use the same burst gun and 1s bomb.
- This is meant to become a browser MMO with skill-bracketed lobbies. The two other carriers are stand-ins for remote players.

## Files below

Each section is the full current source. Paths are the real project paths.



# FILE src/routes/index.tsx

```tsx
import { useEffect, useState, lazy, Suspense, type ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Component } from "react";
import { bindInput } from "@/game/input";
import { Overlay } from "@/components/Overlay";

const HelmScene = lazy(() => import("@/components/helm/HelmScene"));

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(true);
    return bindInput();
  }, []);

  return (
    <main className="stage helm" tabIndex={0}>
      {ready ? (
        <WebGLBoundary>
          <Suspense fallback={null}>
            <HelmScene />
          </Suspense>
        </WebGLBoundary>
      ) : null}
      <Overlay />
    </main>
  );
}

class WebGLBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return (
        <p className="lede" style={{ position: "absolute", left: 16, bottom: 16 }}>
          This helm needs WebGL.
        </p>
      );
    }
    return this.props.children;
  }
}

```


# FILE src/game/sim.ts

```ts
export const ship = {
  x: 0,
  y: 1.6,
  z: 0,
  qx: 0,
  qy: 0,
  qz: 0,
  qw: 1,
  /** Body −Z, yaw 0 faces world −Z. */
  fx: 0,
  fy: 0,
  fz: -1,
  rx: 1,
  ry: 0,
  rz: 0,
  yaw: 0,
  speed: 0,
  knots: 0,
  heading: 0,
  throttle: 0,
  /** +1 is port (player left on the chase cam). */
  rudder: 0,
  started: false,
  bridge: false,
  vx: 0,
  vz: 0,
  hp: 360,
  maxHp: 360,
  mineWait: 0,
  aaWait: 0,
  /** Signed speed held while a jet is off the deck. */
  holdSpeed: 0,
};

/** Playable sea is a disc. Past this, the water stops and the falls begin. */
export const WORLD_R = 300;

/** Deck anti-air only tracks jets inside this radius. */
export const AA_RANGE = 105;

export const MINE_RELOAD = 7;
export const MINE_DAMAGE = 38;

export const run = {
  aliveTime: 0,
  falling: false,
  fallAge: 0,
  over: false,
  score: 0,
  dealt: 0,
  taken: 0,
  kills: 0,
};

export function resetRun() {
  run.aliveTime = 0;
  run.falling = false;
  run.fallAge = 0;
  run.over = false;
  run.score = 0;
  run.dealt = 0;
  run.taken = 0;
  run.kills = 0;
}

export function hurtPlayer(amount: number, by = "You") {
  if (wreck.sinking || ship.hp <= 0) return;
  const hit = Math.min(ship.hp, Math.max(0, amount));
  if (hit <= 0) return;
  ship.hp -= hit;
  run.taken += hit;
  addCredit(youBlame, by, hit);
  if (ship.hp <= 0) {
    const ranked = rankCredit(youBlame);
    wreck.sinking = true;
    wreck.age = 0;
    wreck.sunkBy = ranked.killer;
    wreck.firstName = ranked.firstName;
    wreck.first = ranked.first;
    wreck.secondName = ranked.secondName;
    wreck.second = ranked.second;
    wreck.lived = run.aliveTime;
    youBlame.length = 0;
  }
}

export function hurtPeer(
  peer: { id: string; name: string; hp: number; sunkAge: number },
  amount: number,
  by = "You",
) {
  if (peer.hp <= 0) return;
  const hit = Math.min(peer.hp, Math.max(0, amount));
  if (hit <= 0) return;
  peer.hp -= hit;
  if (by === "You") run.dealt += hit;
  const book = peerBook(peer.id);
  addCredit(book, by, hit);
  if (peer.hp <= 0) {
    peer.sunkAge = 0;
    postKill(peer.name, book);
  }
}

type Credit = { name: string; amount: number };

const youBlame: Credit[] = [];
const peerBlame = new Map<string, Credit[]>();

function peerBook(id: string) {
  let book = peerBlame.get(id);
  if (!book) {
    book = [];
    peerBlame.set(id, book);
  }
  return book;
}

function addCredit(book: Credit[], name: string, amount: number) {
  const row = book.find((item) => item.name === name);
  if (row) row.amount += amount;
  else book.push({ name, amount });
}

export type KillNote = {
  id: number;
  killer: string;
  victim: string;
  firstName: string;
  first: number;
  secondName: string;
  second: number;
  age: number;
};

export const killNotes: KillNote[] = [];
export type PlaneNote = {
  id: number;
  killer: string;
  victim: string;
  age: number;
};
export const planeNotes: PlaneNote[] = [];
let killSerial = 1;

export function notePlaneDown(killer: string, victim: string) {
  planeNotes.unshift({
    id: killSerial++,
    killer,
    victim,
    age: 0,
  });
  if (planeNotes.length > 3) planeNotes.pop();
}

function rankCredit(book: Credit[]) {
  const total = book.reduce((sum, item) => sum + item.amount, 0) || 1;
  const ranked = [...book].sort(
    (a, b) => b.amount - a.amount || (a.name === "You" ? -1 : 1),
  );
  const first = ranked[0];
  const second = ranked[1];
  const pct = (amount: number) => Math.round((amount / total) * 100);
  return {
    killer: first?.name ?? "Sea",
    firstName: first?.name ?? "—",
    first: pct(first?.amount ?? 0),
    secondName: second && second.amount > 0 ? second.name : "—",
    second: second && second.amount > 0 ? pct(second.amount) : 0,
    leaderIsYou: first?.name === "You",
  };
}

function postKill(victim: string, book: Credit[]) {
  const you = book.find((item) => item.name === "You");
  if ((you?.amount ?? 0) <= 0) {
    book.length = 0;
    return;
  }
  const ranked = rankCredit(book);
  if (ranked.leaderIsYou) run.kills += 1;
  killNotes.unshift({
    id: killSerial++,
    killer: ranked.killer,
    victim,
    firstName: ranked.firstName,
    first: ranked.first,
    secondName: ranked.secondName,
    second: ranked.second,
    age: 0,
  });
  if (killNotes.length > 3) killNotes.pop();
  book.length = 0;
}

export function stepKills(dt: number) {
  for (let index = killNotes.length - 1; index >= 0; index--) {
    const note = killNotes[index];
    if (!note) continue;
    note.age += dt;
    if (note.age > 4.4) killNotes.splice(index, 1);
  }
  for (let index = planeNotes.length - 1; index >= 0; index--) {
    const note = planeNotes[index];
    if (!note) continue;
    note.age += dt;
    if (note.age > 4.4) planeNotes.splice(index, 1);
  }
}

export const wreck = {
  sinking: false,
  age: 0,
  sunkBy: "—",
  firstName: "—",
  first: 0,
  secondName: "—",
  second: 0,
  lived: 0,
};

export type Raft = {
  live: boolean;
  x: number;
  z: number;
  wait: number;
};

export const rafts: Raft[] = [
  { live: false, x: 0, z: 0, wait: 1.4 },
  { live: false, x: 0, z: 0, wait: 3.2 },
];

export const FLIGHT_LIMIT = 30;
export const JET_HP = 16;

export const shot = {
  active: false,
  age: 0,
  left: 0,
  x: 0,
  y: 0,
  z: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  yaw: 0,
  pitch: 0,
  roll: 0,
  nx: 0,
  ny: 0,
  nz: -1,
  gunWait: 0,
  bombWait: 0,
  burst: 0,
  hp: JET_HP,
  maxHp: JET_HP,
};

export type Mote = {
  live: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
  foe: boolean;
  owner: string;
  /** Deck anti-air damage. 0 means a plane-gun round. */
  chip: number;
  /** Anti-air round that is aimed to connect. */
  lethal: boolean;
};

function pool(count: number): Mote[] {
  return Array.from({ length: count }, () => ({
    live: false,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    life: 0,
    max: 1,
    foe: false,
    owner: "",
    chip: 0,
    lethal: false,
  }));
}

export const rounds = pool(32);
export const bombs = pool(6);
export const splashes = pool(12);

export function spawnMote(
  list: Mote[],
  x: number,
  y: number,
  z: number,
  vx: number,
  vy: number,
  vz: number,
  life: number,
  foe = false,
  lethal = false,
  owner = "",
  chip = 0,
) {
  let slot = list[0];
  for (const mote of list) {
    if (!mote.live) {
      slot = mote;
      break;
    }
  }
  slot.live = true;
  slot.x = x;
  slot.y = y;
  slot.z = z;
  slot.vx = vx;
  slot.vy = vy;
  slot.vz = vz;
  slot.life = life;
  slot.max = life;
  slot.foe = foe;
  slot.lethal = lethal;
  slot.owner = owner;
  slot.chip = chip;
}

export type Mine = {
  live: boolean;
  x: number;
  z: number;
  age: number;
};

export const mines: Mine[] = Array.from({ length: 8 }, () => ({
  live: false,
  x: 0,
  z: 0,
  age: 0,
}));

export function layMine(x: number, z: number) {
  let free: Mine | null = null;
  let oldest = mines[0];
  for (const mine of mines) {
    if (!mine.live) {
      free = mine;
      break;
    }
    if (mine.age >= oldest.age) oldest = mine;
  }
  const slot = free ?? oldest;
  slot.live = true;
  slot.x = x;
  slot.z = z;
  slot.age = 0;
}

export function clearMines() {
  for (const mine of mines) mine.live = false;
}

export function clearFlight() {
  shot.active = false;
  shot.left = 0;
  shot.gunWait = 0;
  shot.bombWait = 0;
  shot.burst = 0;
}

declare global {
  interface Window {
    __ready?: boolean;
    __controlsTest?: {
      getYaw: () => number;
      getSpeed: () => number;
      setSteer?: (v: number) => void;
      setKeys?: (codes: string[]) => void;
    };
  }
}

```


# FILE src/game/waves.ts

```ts
/** Keep this in lockstep with the ocean shader's waveHeight. */
export function waveHeight(x: number, z: number, t: number): number {
  return (
    Math.sin(x * 0.041 + t * 0.52) * 0.46 +
    Math.sin(z * 0.057 + t * 0.4 + 1.4) * 0.28 +
    Math.sin((x + z) * 0.083 + t * 0.73) * 0.14 +
    Math.sin(x * 0.21 - z * 0.17 + t * 1.35) * 0.05 +
    Math.sin(x * 0.47 + z * 0.39 - t * 1.8) * 0.02 +
    Math.sin(x * 0.86 - z * 0.74 + t * 2.15) * 0.012
  );
}

```


# FILE src/game/input.ts

```ts
import { ship, shot } from "@/game/sim";

const realKeys = new Set<string>();
const injected = new Set<string>();
let injectedMode = false;
let steerOverride: number | null = null;
let launchQueued = false;
let resetQueued = false;

export const touch = {
  port: false,
  starboard: false,
  ahead: false,
  astern: false,
  pull: false,
  push: false,
  gun: false,
  bomb: false,
};

const CODE_BLOCK = new Set([
  "Space",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "KeyJ",
  "KeyK",
  "KeyC",
  "KeyR",
]);

export function focusHelm() {
  const stage = document.querySelector("main.stage");
  if (stage instanceof HTMLElement && document.activeElement !== stage) {
    stage.focus({ preventScroll: true });
  }
}

function attachProbe() {
  window.__controlsTest = {
    getYaw: () => ship.yaw,
    getSpeed: () => ship.speed,
    setSteer: (v: number) => {
      steerOverride = v;
    },
    setKeys: (codes: string[]) => {
      injectedMode = true;
      injected.clear();
      for (const code of codes) injected.add(code);
      if (codes.length > 0) ship.started = true;
    },
  };
}

if (typeof window !== "undefined") attachProbe();

export function bindInput() {
  const down = (event: KeyboardEvent) => {
    if (event.repeat) {
      realKeys.add(event.code);
      if (CODE_BLOCK.has(event.code)) event.preventDefault();
      return;
    }
    realKeys.add(event.code);
    if (CODE_BLOCK.has(event.code)) event.preventDefault();
  };
  const up = (event: KeyboardEvent) => {
    realKeys.delete(event.code);
  };
  const clear = () => {
    if (document.hasFocus()) return;
    realKeys.clear();
  };
  const grab = (event: Event) => {
    const target = event.target;
    if (target instanceof HTMLElement && target.closest("button, a, input, textarea")) return;
    focusHelm();
  };
  window.addEventListener("keydown", down, true);
  window.addEventListener("keyup", up, true);
  window.addEventListener("pointerdown", grab, true);
  window.addEventListener("blur", clear);
  const onVis = () => {
    if (document.hidden) clear();
  };
  document.addEventListener("visibilitychange", onVis);
  return () => {
    window.removeEventListener("keydown", down, true);
    window.removeEventListener("keyup", up, true);
    window.removeEventListener("pointerdown", grab, true);
    window.removeEventListener("blur", clear);
    document.removeEventListener("visibilitychange", onVis);
    realKeys.clear();
  };
}

let padCache: Gamepad | null = null;
let padTick = 0;

function readPad() {
  if (padTick++ % 12 !== 0) return padCache;
  try {
    padCache = navigator.getGamepads?.()?.[0] ?? null;
  } catch {
    padCache = null;
  }
  return padCache;
}

function currentKeys(): Set<string> {
  return injectedMode ? injected : realKeys;
}

export function requestLaunch() {
  launchQueued = true;
  ship.started = true;
}

export function requestReset() {
  resetQueued = true;
}

export function readControls() {
  const keys = currentKeys();
  let throttle =
    (touch.ahead ? 1 : 0) - (touch.astern ? 1 : 0);
  let steer = (touch.port ? 1 : 0) - (touch.starboard ? 1 : 0);

  const flying = shot.active;
  let planePitch = 0;
  let planeYaw = 0;
  if (flying) {
    if (touch.pull || keys.has("KeyW") || keys.has("ArrowUp")) planePitch -= 1;
    if (touch.push || keys.has("KeyS") || keys.has("ArrowDown")) planePitch += 1;
    if (touch.port || keys.has("KeyA") || keys.has("ArrowLeft")) planeYaw += 1;
    if (touch.starboard || keys.has("KeyD") || keys.has("ArrowRight")) planeYaw -= 1;
  } else {
    if (keys.has("KeyW") || keys.has("ArrowUp")) throttle += 1;
    if (keys.has("KeyS") || keys.has("ArrowDown")) throttle -= 1;
    if (keys.has("KeyA") || keys.has("ArrowLeft")) steer += 1;
    if (keys.has("KeyD") || keys.has("ArrowRight")) steer -= 1;
  }

  const pad = readPad();
  if (pad) {
    const axisX = pad.axes[0] ?? 0;
    const axisY = pad.axes[1] ?? 0;
    if (flying) {
      if (axisX < -0.18) planeYaw += 1;
      if (axisX > 0.18) planeYaw -= 1;
      if (axisY < -0.18) planePitch -= 1;
      if (axisY > 0.18) planePitch += 1;
    } else {
      if (Math.abs(axisX) > 0.18) steer += -axisX;
      if (axisY < -0.18) throttle += 1;
      if (axisY > 0.18) throttle -= 1;
    }
  }

  if (!flying && steerOverride !== null) steer = steerOverride;

  return {
    throttle: flying ? 0 : Math.max(-1, Math.min(1, throttle)),
    steer: flying ? 0 : Math.max(-1, Math.min(1, steer)),
    planePitch: Math.max(-1, Math.min(1, planePitch)),
    planeYaw: Math.max(-1, Math.min(1, planeYaw)),
    launchHeld: keys.has("Space") || launchQueued,
    bridgeEdge: keys.has("KeyC"),
    resetEdge: keys.has("KeyR") || resetQueued,
    gunHeld: keys.has("KeyJ") || touch.gun,
    bombHeld: keys.has("KeyK") || touch.bomb,
  };
}

let prevLaunch = false;
let prevBridge = false;
let prevReset = false;
let prevBomb = false;

export function acknowledgeHeld() {
  const keys = currentKeys();
  prevLaunch = keys.has("Space");
  prevBridge = keys.has("KeyC");
  prevReset = keys.has("KeyR");
  prevBomb = keys.has("KeyK");
}

export function consumeEdges(held: {
  launchHeld: boolean;
  bridgeEdge: boolean;
  resetEdge: boolean;
  bombHeld: boolean;
}) {
  const launch = (held.launchHeld && !prevLaunch) || launchQueued;
  const bridge = held.bridgeEdge && !prevBridge;
  const reset = (held.resetEdge && !prevReset) || resetQueued;
  const bomb = held.bombHeld && !prevBomb;
  prevLaunch = held.launchHeld;
  prevBridge = held.bridgeEdge;
  prevReset = held.resetEdge;
  prevBomb = held.bombHeld;
  launchQueued = false;
  resetQueued = false;
  return { launch, bridge, reset, bomb };
}

```


# FILE src/game/audio.ts

```ts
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

function blip(frequency: number, seconds: number, level: number, type: OscillatorType) {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, ctx.currentTime);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(level, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + seconds);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + seconds);
}

export function playGun() {
  blip(210, 0.045, 0.025, "square");
}

let fallsGain: GainNode | null = null;
let fallsHiss: GainNode | null = null;
let fallsFilter: BiquadFilterNode | null = null;
let hissFilter: BiquadFilterNode | null = null;
let fallsLevel = 0;
let hissLevel = 0;

function noiseBuffer(seconds: number, brownMix: number) {
  if (!ctx) return null;
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let brown = 0;
  for (let i = 0; i < data.length; i++) {
    const white = Math.random() * 2 - 1;
    brown = brown * 0.992 + white * 0.008;
    data[i] = Math.max(-1, Math.min(1, brown * brownMix + white * (1 - brownMix * 0.15)));
  }
  return buffer;
}

function ensureFalls() {
  if (!ctx || fallsGain) return;
  const roar = noiseBuffer(2.4, 4.5);
  const splash = noiseBuffer(1.6, 0.4);
  if (!roar || !splash) return;
  const low = ctx.createBufferSource();
  low.buffer = roar;
  low.loop = true;
  fallsFilter = ctx.createBiquadFilter();
  fallsFilter.type = "lowpass";
  fallsFilter.frequency.value = 420;
  fallsGain = ctx.createGain();
  fallsGain.gain.value = 0.04;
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
  fallsHiss.gain.value = 0.02;
  high.connect(hissFilter);
  hissFilter.connect(fallsHiss);
  fallsHiss.connect(ctx.destination);
  high.start();
}

/** Distant Niagara the whole time, louder as the carrier nears the rim. */
export function mixFalls(dist: number, falling: boolean) {
  if (!ctx) return;
  ensureFalls();
  if (!fallsGain || !fallsFilter || !fallsHiss || !hissFilter) return;
  const lip = WORLD_R - 8;
  const closeness = Math.max(0, Math.min(1, (dist - (lip - 120)) / 120));
  const roar = (falling ? 0.16 : 0.045 + closeness * closeness * 0.12);
  const hiss = (falling ? 0.07 : 0.018 + closeness * 0.06);
  fallsLevel += (roar - fallsLevel) * 0.06;
  hissLevel += (hiss - hissLevel) * 0.08;
  fallsGain.gain.value = fallsLevel;
  fallsHiss.gain.value = hissLevel;
  fallsFilter.frequency.value = falling ? 280 : 380 + closeness * 500;
  hissFilter.frequency.value = 1400 + closeness * 900;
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
  gain.gain.value = 0.22;
  source.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  source.start();

  const osc = ctx.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(90, ctx.currentTime);
  osc.frequency.exponentialRampToValueAtTime(28, ctx.currentTime + 0.45);
  const og = ctx.createGain();
  og.gain.setValueAtTime(0.12, ctx.currentTime);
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

export function playBomb() {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(130, ctx.currentTime);
  osc.frequency.exponentialRampToValueAtTime(42, ctx.currentTime + 0.28);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.07, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.3);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + 0.3);
}

export function stopEngineTimer() {
  if (timer) window.clearInterval(timer);
}

```


# FILE src/game/peers.ts

```ts
import { playFire } from "@/game/audio";
import { WORLD_R, bombs, hurtPeer, hurtPlayer, JET_HP, rounds, run, ship, shot, spawnMote, splashes } from "@/game/sim";
import { waveHeight } from "@/game/waves";

export type RemoteCarrier = {
  id: string;
  name: string;
  hull: string;
  stripe: string;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  heading: number;
  wander: number;
  nextTurn: number;
  fx: number;
  fz: number;
  rx: number;
  rz: number;
  vx: number;
  vz: number;
  hp: number;
  maxHp: number;
  sunkAge: number;
  launchIn: number;
};

export type Sortie = {
  id: string;
  live: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  nx: number;
  ny: number;
  nz: number;
  age: number;
  hp: number;
  gunWait: number;
  bombWait: number;
  burst: number;
};

/** Stand-ins for other browsers on this sea. Same pose a remote packet would carry. */
export const peers: RemoteCarrier[] = [
  {
    id: "p-marrow",
    name: "Marrow",
    hull: "74",
    stripe: "#c45a4a",
    x: 118,
    z: -42,
    yaw: 0.6,
    speed: 10,
    heading: 0,
    wander: 0.6,
    nextTurn: 5,
    fx: -Math.sin(0.6),
    fz: -Math.cos(0.6),
    rx: Math.cos(0.6),
    rz: -Math.sin(0.6),
    vx: 0,
    vz: 0,
    hp: 360,
    maxHp: 360,
    sunkAge: 0,
    launchIn: 7,
  },
  {
    id: "p-saltline",
    name: "Saltline",
    hull: "88",
    stripe: "#3d8f78",
    x: -56,
    z: 132,
    yaw: 2.4,
    speed: 12,
    heading: 0,
    wander: 2.4,
    nextTurn: 9,
    fx: -Math.sin(2.4),
    fz: -Math.cos(2.4),
    rx: Math.cos(2.4),
    rz: -Math.sin(2.4),
    vx: 0,
    vz: 0,
    hp: 360,
    maxHp: 360,
    sunkAge: 0,
    launchIn: 13,
  },
];

export const sorties: Sortie[] = peers.map((peer) => ({
  id: peer.id,
  live: false,
  x: peer.x,
  y: 8,
  z: peer.z,
  yaw: peer.yaw,
  pitch: 0,
  roll: 0,
  nx: peer.fx,
  ny: 0,
  nz: peer.fz,
  age: 0,
  hp: JET_HP,
  gunWait: 0,
  bombWait: 0,
  burst: 0,
}));

const JET_SPEED = 42;
const JET_TIME = 30;
const ramAt = new Map<string, number>();

function wrap(angle: number) {
  let value = angle;
  while (value > Math.PI) value -= Math.PI * 2;
  while (value < -Math.PI) value += Math.PI * 2;
  return value;
}

function aimPeer(peer: RemoteCarrier) {
  peer.fx = -Math.sin(peer.yaw);
  peer.fz = -Math.cos(peer.yaw);
  peer.rx = -peer.fz;
  peer.rz = peer.fx;
  peer.vx = peer.fx * peer.speed;
  peer.vz = peer.fz * peer.speed;
  peer.heading = ((-peer.yaw * 180) / Math.PI + 360) % 360;
}

function launchJet(peer: RemoteCarrier, sortie: Sortie, time: number) {
  const water = waveHeight(peer.x, peer.z, time);
  sortie.live = true;
  sortie.age = 0;
  sortie.hp = JET_HP;
  sortie.yaw = peer.yaw;
  sortie.pitch = 0.28;
  sortie.roll = 0;
  sortie.gunWait = 0;
  sortie.bombWait = 0;
  sortie.burst = 0;
  sortie.x = peer.x + peer.fx * 16;
  sortie.y = water + 3.2;
  sortie.z = peer.z + peer.fz * 16;
  sortie.nx = peer.fx;
  sortie.ny = 0.28;
  sortie.nz = peer.fz;
}

function stepSorties(dt: number, time: number) {
  if (!ship.started || run.falling || run.over) return;
  for (let index = 0; index < peers.length; index++) {
    const peer = peers[index];
    const sortie = sorties[index];
    if (!peer || !sortie) continue;
    if (peer.hp <= 0) {
      sortie.live = false;
      continue;
    }
    peer.launchIn -= dt;
    if (!sortie.live && peer.launchIn <= 0) {
      const gap = Math.hypot(peer.x - ship.x, peer.z - ship.z);
      if (gap < 280) launchJet(peer, sortie, time);
      peer.launchIn = 16 + Math.random() * 12;
    }
    if (!sortie.live) continue;
    sortie.age += dt;
    if (sortie.age > JET_TIME) {
      sortie.live = false;
      continue;
    }
    let tx = ship.x;
    let ty = Math.max(10, ship.y + 8);
    let tz = ship.z;
    if (shot.active) {
      tx = shot.x;
      ty = shot.y;
      tz = shot.z;
    }
    const dx = tx - sortie.x;
    const dy = ty - sortie.y;
    const dz = tz - sortie.z;
    const horiz = Math.hypot(dx, dz) || 1;
    const wantYaw = Math.atan2(-dx, -dz);
    const turn = wrap(wantYaw - sortie.yaw);
    const applied = Math.max(-1.15 * dt, Math.min(1.15 * dt, turn));
    sortie.yaw = wrap(sortie.yaw + applied);
    const wantPitch = Math.max(-0.5, Math.min(0.62, dy / horiz));
    sortie.pitch += (wantPitch - sortie.pitch) * Math.min(1, dt * 1.5);
    sortie.roll += ((applied / Math.max(dt, 0.001)) * -0.28 - sortie.roll) * Math.min(1, dt * 3);
    const cp = Math.cos(sortie.pitch);
    sortie.nx = -Math.sin(sortie.yaw) * cp;
    sortie.ny = Math.sin(sortie.pitch);
    sortie.nz = -Math.cos(sortie.yaw) * cp;
    sortie.x += sortie.nx * JET_SPEED * dt;
    sortie.y += sortie.ny * JET_SPEED * dt;
    sortie.z += sortie.nz * JET_SPEED * dt;
    const water = waveHeight(sortie.x, sortie.z, time);
    if (sortie.y < water + 1.15) {
      spawnMote(splashes, sortie.x, water, sortie.z, 0, 0, 0, 1);
      sortie.live = false;
      continue;
    }
    if (sortie.y > 72) {
      sortie.y = 72;
      sortie.pitch = Math.min(sortie.pitch, 0);
    }
    sortie.gunWait -= dt;
    const span = Math.hypot(dx, dy, dz) || 1;
    const align = (dx * sortie.nx + dy * sortie.ny + dz * sortie.nz) / span;
    const onGun = horiz < 120 && align > 0.9;
    if (!onGun) sortie.burst = 0;
    if (onGun && sortie.gunWait <= 0) {
      sortie.burst += 1;
      sortie.gunWait = sortie.burst >= 4 ? 0.7 : 0.07;
      if (sortie.burst >= 4) sortie.burst = 0;
      spawnMote(
        rounds,
        sortie.x + sortie.nx * 3,
        sortie.y + sortie.ny * 3,
        sortie.z + sortie.nz * 3,
        sortie.nx * 150,
        sortie.ny * 150,
        sortie.nz * 150,
        1.35,
        true,
        false,
        peer.name,
      );
    }
    sortie.bombWait -= dt;
    if (sortie.bombWait <= 0 && horiz < 30 && sortie.y > ty + 3) {
      sortie.bombWait = 1;
      spawnMote(
        bombs,
        sortie.x,
        sortie.y - 1.2,
        sortie.z,
        sortie.nx * 14,
        -4,
        sortie.nz * 14,
        5,
        true,
        false,
        peer.name,
      );
    }
  }
}

export function stepPeers(dt: number, time: number) {
  for (let index = 0; index < peers.length; index++) {
    const peer = peers[index];
    if (!peer) continue;
    if (peer.hp <= 0) {
      if (peer.sunkAge <= 0) playFire();
      peer.sunkAge += dt;
      peer.speed = 0;
      const sortie = sorties[index];
      if (sortie) sortie.live = false;
      if (peer.sunkAge > 8.2) {
        const ang = Math.random() * Math.PI * 2;
        const radius = 48 + Math.random() * 80;
        peer.x = Math.cos(ang) * radius;
        peer.z = Math.sin(ang) * radius;
        peer.yaw = Math.random() * Math.PI * 2;
        peer.hp = peer.maxHp;
        peer.sunkAge = 0;
        peer.speed = 8;
        peer.launchIn = 6 + Math.random() * 6;
      }
      aimPeer(peer);
      continue;
    }

    const dist = Math.hypot(peer.x, peer.z);
    let target = peer.wander;
    if (dist > WORLD_R * 0.58) {
      target = Math.atan2(peer.x, peer.z);
    } else if (time > peer.nextTurn) {
      peer.wander = wrap(peer.yaw + (Math.random() - 0.5) * 1.8);
      peer.nextTurn = time + 8 + Math.random() * 9;
      target = peer.wander;
    }

    const crowd: Array<{ x: number; z: number; player?: boolean }> = [
      { x: ship.x, z: ship.z, player: true },
    ];
    for (const other of peers) {
      if (other !== peer && other.hp > 0) crowd.push(other);
    }
    const noseX = -Math.sin(peer.yaw);
    const noseZ = -Math.cos(peer.yaw);
    for (const other of crowd) {
      const dx = peer.x - other.x;
      const dz = peer.z - other.z;
      const gap = Math.hypot(dx, dz);
      if (gap < 0.01) continue;
      if (other.player) {
        const ahead = ((other.x - peer.x) * noseX + (other.z - peer.z) * noseZ) / gap;
        if (gap < 100 && ahead > 0.12) continue;
      }
      if (gap < 40) {
        const away = Math.atan2(dx, dz);
        target = wrap(target + wrap(away - target) * ((40 - gap) / 40) * 0.85);
      }
    }

    const delta = wrap(target - peer.yaw);
    const limit = 0.32 * dt;
    peer.yaw = wrap(peer.yaw + Math.max(-limit, Math.min(limit, delta)));
    const want = 11.5 * (1 - Math.min(1, Math.abs(delta) / 0.9) * 0.4);
    peer.speed += (want - peer.speed) * Math.min(1, dt * 0.45);
    peer.x += -Math.sin(peer.yaw) * peer.speed * dt;
    peer.z += -Math.cos(peer.yaw) * peer.speed * dt;

    const radius = Math.hypot(peer.x, peer.z);
    const keep = WORLD_R - 30;
    if (radius > keep) {
      peer.x *= keep / radius;
      peer.z *= keep / radius;
      peer.wander = Math.atan2(peer.x, peer.z);
    }
    aimPeer(peer);
  }
  stepSorties(dt, time);
}

type Hull = {
  id: string;
  x: number;
  z: number;
  fx: number;
  fz: number;
  rx: number;
  rz: number;
  vx: number;
  vz: number;
  name: string;
  hurt: (amount: number, by: string) => void;
};

function playerHull(): Hull {
  return {
    id: "you",
    name: "You",
    x: ship.x,
    z: ship.z,
    fx: ship.fx,
    fz: ship.fz,
    rx: ship.rx,
    rz: ship.rz,
    vx: ship.vx,
    vz: ship.vz,
    hurt: (amount, by) => {
      hurtPlayer(amount, by);
    },
  };
}

function peerHull(peer: RemoteCarrier): Hull {
  return {
    id: peer.id,
    name: peer.name,
    x: peer.x,
    z: peer.z,
    fx: peer.fx,
    fz: peer.fz,
    rx: peer.rx,
    rz: peer.rz,
    vx: peer.vx,
    vz: peer.vz,
    hurt: (amount, by) => {
      hurtPeer(peer, amount, by);
    },
  };
}

function boxesTouch(a: Hull, b: Hull) {
  const hit = (self: Hull, x: number, z: number) => {
    const dx = x - self.x;
    const dz = z - self.z;
    const along = Math.abs(dx * self.fx + dz * self.fz);
    const beam = Math.abs(dx * self.rx + dz * self.rz);
    return along < 29 && beam < 10.5;
  };
  return hit(a, b.x, b.z) || hit(b, a.x, a.z);
}

/** 1 on the beam or the bow, 2 when the other hull is astern. */
function ramMul(victim: Hull, other: Hull) {
  const dx = other.x - victim.x;
  const dz = other.z - victim.z;
  const len = Math.hypot(dx, dz) || 1;
  const along = (dx / len) * victim.fx + (dz / len) * victim.fz;
  return along < -0.35 ? 2 : 1;
}

function ram(a: Hull, b: Hull, time: number) {
  const key = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
  if ((ramAt.get(key) ?? 0) > time) return;
  if (!boxesTouch(a, b)) return;
  const rel = Math.hypot(a.vx - b.vx, a.vz - b.vz);
  if (rel < 2.4) return;
  ramAt.set(key, time + 1.15);
  const base = Math.min(36, rel * 2.15);
  a.hurt(base * ramMul(a, b), b.name);
  b.hurt(base * ramMul(b, a), a.name);
}

export function resolveRams(time: number) {
  if (!ship.started || run.falling || run.over || ship.hp <= 0) return;
  const you = playerHull();
  const alive = peers.filter((peer) => peer.hp > 0);
  for (const peer of alive) ram(you, peerHull(peer), time);
  for (let i = 0; i < alive.length; i++) {
    for (let j = i + 1; j < alive.length; j++) {
      const left = alive[i];
      const right = alive[j];
      if (!left || !right) continue;
      ram(peerHull(left), peerHull(right), time);
    }
  }
}

```


# FILE src/components/Overlay.tsx

```tsx
import { useEffect, useState } from "react";
import { Compass } from "lucide-react";
import { startEngine } from "@/game/audio";
import { acknowledgeHeld, focusHelm, requestLaunch, requestReset, touch } from "@/game/input";
import { AA_RANGE, killNotes, planeNotes, run, ship, shot, wreck } from "@/game/sim";
import { peers, sorties } from "@/game/peers";

type Snap = {
  knots: number;
  heading: number;
  throttle: number;
  rudder: number;
  bridge: boolean;
  flying: boolean;
  jet: number;
  left: number;
  over: boolean;
  score: number;
  dealt: number;
  taken: number;
  killCount: number;
  sinking: boolean;
  sunkBy: string;
  sunkFirst: string;
  sunkFirstPct: number;
  sunkSecond: string;
  sunkSecondPct: number;
  lived: number;
  planes: Array<{
    id: number;
    killer: string;
    victim: string;
    age: number;
  }>;
  kills: Array<{
    id: number;
    killer: string;
    firstName: string;
    first: number;
    secondName: string;
    second: number;
    age: number;
  }>;
  hp: number;
  maxHp: number;
  mine: number;
  aa: boolean;
  others: Array<{
    id: string;
    name: string;
    hull: string;
    meters: number;
    bx: number;
    by: number;
    hp: number;
    maxHp: number;
  }>;
};

function readSnap(): Snap {
  return {
    knots: ship.knots,
    heading: ship.heading,
    throttle: ship.throttle,
    rudder: ship.rudder,
    bridge: ship.bridge,
    flying: shot.active,
    jet: shot.hp,
    left: shot.left,
    over: run.over,
    score: run.score,
    dealt: run.dealt,
    taken: run.taken,
    killCount: run.kills,
    sinking: wreck.sinking,
    sunkBy: wreck.sunkBy,
    sunkFirst: wreck.firstName,
    sunkFirstPct: wreck.first,
    sunkSecond: wreck.secondName,
    sunkSecondPct: wreck.second,
    lived: wreck.lived,
    planes: planeNotes.map((note) => ({
      id: note.id,
      killer: note.killer,
      victim: note.victim,
      age: note.age,
    })),
    kills: killNotes.map((note) => ({
      id: note.id,
      killer: note.killer,
      firstName: note.firstName,
      first: note.first,
      secondName: note.secondName,
      second: note.second,
      age: note.age,
    })),
    hp: ship.hp,
    maxHp: ship.maxHp,
    mine: ship.mineWait,
    aa: sorties.some(
      (sortie) =>
        sortie.live &&
        Math.hypot(sortie.x - ship.x, sortie.y - ship.y, sortie.z - ship.z) < AA_RANGE,
    ),
    others: peers.map((peer) => {
      const dx = peer.x - ship.x;
      const dz = peer.z - ship.z;
      const range = 48 / 300;
      return {
        id: peer.id,
        name: peer.name,
        hull: peer.hull,
        meters: Math.round(Math.hypot(dx, dz)),
        bx: (dx * ship.rx + dz * ship.rz) * range,
        by: -(dx * ship.fx + dz * ship.fz) * range,
        hp: peer.hp,
        maxHp: peer.maxHp,
      };
    }),
  };
}

const BEST_KEY = "keelwake-best";

function readBest() {
  try {
    const value = Number(localStorage.getItem(BEST_KEY));
    return Number.isFinite(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

function storeBest(seconds: number) {
  try {
    localStorage.setItem(BEST_KEY, String(seconds));
  } catch {
    /* private mode */
  }
}

function hullColor(ratio: number) {
  if (ratio > 0.55) return "#3dbe6e";
  if (ratio > 0.28) return "#e2b23a";
  return "#d4534a";
}

function clock(seconds: number) {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  const tenths = rem.toFixed(1).padStart(4, "0");
  return mins > 0 ? `${mins}:${tenths}` : `${rem.toFixed(1)}s`;
}

function hold(
  key: "port" | "starboard" | "ahead" | "astern" | "pull" | "push" | "gun" | "bomb",
  down: boolean,
) {
  touch[key] = down;
}

export function Overlay() {
  const [started, setStarted] = useState(false);
  const [best, setBest] = useState(0);
  const [snap, setSnap] = useState<Snap>(() => readSnap());

  useEffect(() => {
    setBest(readBest());
    focusHelm();
    let tries = 0;
    const wake = window.setInterval(() => {
      focusHelm();
      if (++tries > 6) window.clearInterval(wake);
    }, 300);
    const onKey = (event: KeyboardEvent) => {
      if (ship.started) return;
      event.preventDefault();
      begin();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.clearInterval(wake);
      window.removeEventListener("keydown", onKey, true);
    };
  }, []);

  useEffect(() => {
    if (!started) return;
    const id = window.setInterval(() => setSnap(readSnap()), 100);
    const focus = window.setTimeout(focusHelm, 0);
    return () => {
      window.clearInterval(id);
      window.clearTimeout(focus);
    };
  }, [started]);

  useEffect(() => {
    if (!started || !snap.over || snap.score <= best) return;
    storeBest(snap.score);
    setBest(snap.score);
  }, [started, snap.over, snap.score, best]);

  const begin = () => {
    ship.started = true;
    setStarted(true);
    startEngine();
    acknowledgeHeld();
    window.setTimeout(focusHelm, 0);
  };

  const heading = String(Math.round(snap.heading)).padStart(3, "0");
  const knots = `${snap.knots < 0 ? "−" : ""}${Math.abs(snap.knots).toFixed(1)}`;
  const order =
    snap.throttle > 0.08 ? "Ahead" : snap.throttle < -0.08 ? "Astern" : "Stop";

  return (
    <div className="overlay">
      {!started ? (
        <div className="scrim">
          <section className="panel">
            <p className="kicker">CVN-91</p>
            <h1 className="title">Keelwake</h1>
            <p className="lede">Press any key.</p>
            <p className="legend legend-inline">
              W = Ahead · S = Astern · A = Left · D = Right · J = Anti-Air · K = Mine · Space = Launch
            </p>
          </section>
        </div>
      ) : snap.over ? (
        <div className="scrim">
          <section className="panel" role="status">
            <p className="kicker">Over the edge</p>
            <p className="kicker">Time alive</p>
            <h2 className="title">{clock(snap.score)}</h2>
            <ul className="key-list">
              <li>
                <span>Dealt</span>
                {Math.round(snap.dealt)}
              </li>
              <li>
                <span>Taken</span>
                {Math.round(snap.taken)}
              </li>
            </ul>
            <p className="lede">
              {snap.score > 0 && snap.score >= best ? "New best. " : best > 0 ? `Best ${clock(best)}. ` : ""}
              R = Again
            </p>
          </section>
        </div>
      ) : (
        <>
          <div className="hud">
            <p className="kicker">
              <Compass size={14} strokeWidth={2} aria-hidden="true" />
              {snap.flying ? "Aloft" : "CVN-91 Keelwake"}
            </p>
            <p className="readout">
              {snap.flying ? Math.ceil(snap.left).toString() : knots}
            </p>
            <p className="unit">{snap.flying ? "seconds left" : `knots · ${order}`}</p>
            <p className="meta">
              {snap.flying
                ? `Jet ${Math.max(0, snap.jet)} · Space returns`
                : snap.mine > 0.05
                  ? `Mine ${snap.mine.toFixed(1)}s · HDG ${heading}`
                  : `Mine ready · HDG ${heading}`}
            </p>
            <div className="hull" aria-label="Hull">
              <span
                className="hull-fill"
                style={{
                  transform: `scaleX(${Math.max(0.04, snap.hp / Math.max(1, snap.maxHp))})`,
                  background: hullColor(snap.hp / Math.max(1, snap.maxHp)),
                }}
              />
            </div>
            <div className="meter" aria-hidden="true">
              <span
                className="meter-fill"
                style={{ transform: `scaleX(${Math.max(0.04, Math.abs(snap.throttle))})` }}
              />
            </div>
            <div className="rudder" aria-hidden="true">
              <span
                className="needle"
                style={{ transform: `rotate(${(-snap.rudder * 34).toFixed(1)}deg)` }}
              />
            </div>
          </div>
          <aside className="board" aria-label="Other carriers">
            <p className="kicker">On the sea</p>
            <ul>
              <li className="board-you">
                <span>You</span>
                <span>{Math.ceil(snap.hp)}</span>
                <span className="board-track" aria-hidden="true">
                  <span
                    style={{
                      transform: `scaleX(${Math.max(0.04, snap.hp / Math.max(1, snap.maxHp))})`,
                      background: hullColor(snap.hp / Math.max(1, snap.maxHp)),
                    }}
                  />
                </span>
              </li>
              {snap.others.map((peer) => (
                <li key={peer.id}>
                  <span>{peer.name}</span>
                  <span>{peer.hp <= 0 ? "sunk" : `${peer.meters} m`}</span>
                  <span className="board-track" aria-hidden="true">
                    <span
                      style={{
                        transform: `scaleX(${Math.max(0.04, peer.hp / Math.max(1, peer.maxHp))})`,
                        background: hullColor(peer.hp / Math.max(1, peer.maxHp)),
                      }}
                    />
                  </span>
                </li>
              ))}
            </ul>
            <div className="radar" aria-hidden="true">
              <span className="blip blip-you" />
              {snap.others.map((peer) => (
                <span
                  key={peer.id}
                  className="blip"
                  style={{ transform: `translate(${peer.bx.toFixed(1)}px, ${peer.by.toFixed(1)}px)` }}
                />
              ))}
            </div>
          </aside>
          {snap.sinking ? (
            <section className="panel sink-card" role="status">
              <p className="kicker">Sunk by {snap.sunkBy}</p>
              <ul className="key-list">
                <li className="sink-time">
                  <span>Time survived</span>
                  {clock(snap.lived)}
                </li>
                <li className="sink-kills">
                  <span>Kills</span>
                  {snap.killCount}
                </li>
                <li className="sink-damage">
                  <span>Dealt</span>
                  {Math.round(snap.dealt)}
                </li>
                <li className="sink-damage">
                  <span>Taken</span>
                  {Math.round(snap.taken)}
                </li>
                <li className="sink-first">
                  <span>1st</span>
                  {snap.sunkFirst} {snap.sunkFirstPct}%
                </li>
                <li className="sink-second">
                  <span>2nd</span>
                  {snap.sunkSecond}
                  {snap.sunkSecond === "—" ? "" : ` ${snap.sunkSecondPct}%`}
                </li>
              </ul>
              <p className="lede">R = Again</p>
            </section>
          ) : null}
          <div className="kill-feed">
            {snap.planes.map((note) => (
              <p
                key={`plane-${note.id}`}
                className="kill-note"
                style={{ opacity: note.age < 3 ? 1 : Math.max(0, 1 - (note.age - 3) / 1.4) }}
              >
                {note.killer} shot down {note.victim}
              </p>
            ))}
            {snap.kills.map((note) => (
              <p
                key={note.id}
                className="kill-note"
                style={{ opacity: note.age < 3 ? 1 : Math.max(0, 1 - (note.age - 3) / 1.4) }}
              >
                {note.killer} killed:
                <br />
                1st {note.firstName} {note.first}%
                <br />
                2nd {note.secondName}
                {note.secondName === "—" ? "" : ` ${note.second}%`}
              </p>
            ))}
          </div>
          <p className="legend">
            {snap.sinking
              ? "R = Again"
              : snap.flying
                ? "W = Dive · S = Climb · A = Left · D = Right · J = Gun · K = Bomb · Space = Return"
                : "W = Ahead · S = Astern · A = Left · D = Right · J = Anti-Air · K = Mine · Space = Launch"}
          </p>
          {snap.flying ? (
            <div className="touch-bar">
              <HoldButton label="Dive" code="pull" latch />
              <HoldButton label="Climb" code="push" latch />
              <HoldButton label="Port" code="port" latch />
              <HoldButton label="Stbd" code="starboard" latch />
              <HoldButton label="Gun" code="gun" />
              <HoldButton label="Bomb" code="bomb" />
              <button type="button" className="btn btn-ghost" onClick={() => requestLaunch()}>
                Return
              </button>
            </div>
          ) : (
            <div className="touch-bar">
              <HoldButton label="Port" code="port" latch />
              <HoldButton label="Astern" code="astern" latch />
              <HoldButton label="Ahead" code="ahead" latch />
              <HoldButton label="Stbd" code="starboard" latch />
              <HoldButton label="AA" code="gun" />
              <HoldButton label="Mine" code="bomb" />
              <button type="button" className="btn btn-ghost" onClick={() => requestLaunch()}>
                Launch
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  ship.bridge = !ship.bridge;
                  setSnap(readSnap());
                }}
              >
                View
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => requestReset()}>
                Reset
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function HoldButton({
  label,
  code,
  latch = false,
}: {
  label: string;
  code: "port" | "starboard" | "ahead" | "astern" | "pull" | "push" | "gun" | "bomb";
  latch?: boolean;
}) {
  const on = touch[code];
  return (
    <button
      type="button"
      className={on ? "btn btn-primary" : "btn btn-ghost"}
      onPointerDown={(event) => {
        event.preventDefault();
        if (latch) {
          const next = !touch[code];
          if (code === "ahead" || code === "astern") {
            touch.ahead = false;
            touch.astern = false;
          }
          if (code === "port" || code === "starboard" || code === "pull" || code === "push") {
            if (code === "port" || code === "starboard") {
              touch.port = false;
              touch.starboard = false;
            }
            if (code === "pull" || code === "push") {
              touch.pull = false;
              touch.push = false;
            }
          }
          touch[code] = next;
          return;
        }
        event.currentTarget.setPointerCapture(event.pointerId);
        hold(code, true);
        window.setTimeout(() => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) hold(code, false);
        }, 220);
      }}
      onPointerUp={() => {
        if (!latch) hold(code, false);
      }}
      onPointerCancel={() => {
        if (!latch) hold(code, false);
      }}
    >
      {label}
    </button>
  );
}

```


# FILE src/components/helm/HelmScene.tsx

```tsx
import { Canvas } from "@react-three/fiber";
import { Physics } from "@react-three/rapier";
import * as THREE from "three";
import { Ocean } from "@/components/helm/Ocean";
import { Peers } from "@/components/helm/Peers";
import { Ship } from "@/components/helm/Ship";
import { ChaseRig, Seascape } from "@/components/helm/Stage";

export default function HelmScene() {
  return (
    <Canvas
      className="webgl"
      camera={{ fov: 40, position: [0, 22, 64], near: 0.2, far: 1800 }}
      dpr={1}
      gl={{
        antialias: false,
        alpha: false,
        toneMapping: THREE.NoToneMapping,
        powerPreference: "high-performance",
      }}
    >
      <color attach="background" args={["#1d63d6"]} />
      <fog attach="fog" args={["#3d7fe0", 420, 1500]} />
      <ChaseRig />
      <Peers />
      <Physics gravity={[0, -9.81, 0]} timeStep={1 / 60}>
        <Ocean />
        <Seascape />
        <Ship />
      </Physics>
    </Canvas>
  );
}

```


# FILE src/components/helm/Ship.tsx

```tsx
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  CuboidCollider,
  RigidBody,
  type RapierRigidBody,
} from "@react-three/rapier";
import * as THREE from "three";
import { mixFalls, playBomb, playFallSplash, playFire, playGun, playLaunch } from "@/game/audio";
import { consumeEdges, readControls, touch } from "@/game/input";
import { peers, resolveRams, sorties, type Sortie } from "@/game/peers";
import {
  AA_RANGE,
  FLIGHT_LIMIT,
  JET_HP,
  MINE_DAMAGE,
  MINE_RELOAD,
  WORLD_R,
  bombs,
  clearFlight,
  clearMines,
  hurtPeer,
  hurtPlayer,
  layMine,
  mines,
  rafts,
  resetRun,
  rounds,
  run,
  ship,
  shot,
  spawnMote,
  splashes,
  stepKills,
  wreck,
  notePlaneDown,
} from "@/game/sim";
import { waveHeight } from "@/game/waves";
import { JET_SPOTS, buildCarrier } from "@/components/helm/parts";
import { HullBar, HullFire } from "@/components/helm/Stage";

const BUOY_POINTS: ReadonlyArray<readonly [number, number, number]> = [
  [0, -1.9, -11],
  [0, -1.9, -4],
  [0, -1.9, 4],
  [0, -1.9, 11],
  [-3.1, -1.9, -5],
  [3.1, -1.9, -5],
  [-3.1, -1.9, 6],
  [3.1, -1.9, 6],
];

const BUOY_K = 980;
const BUOY_C = 210;
const THRUST = 7000;
const REVERSE = 2800;
const YAW_TORQUE = 64000;
const SPEED = 46;

function aimNose() {
  const cp = Math.cos(shot.pitch);
  shot.nx = -Math.sin(shot.yaw) * cp;
  shot.ny = Math.sin(shot.pitch);
  shot.nz = -Math.cos(shot.yaw) * cp;
  shot.vx = shot.nx * SPEED;
  shot.vy = shot.ny * SPEED;
  shot.vz = shot.nz * SPEED;
}

function stepMotes(dt: number, time: number, px: number, py: number, pz: number) {
  for (const round of rounds) {
    if (!round.live) continue;
    round.vy -= 3 * dt;
    round.x += round.vx * dt;
    round.y += round.vy * dt;
    round.z += round.vz * dt;
    round.life -= dt;
    const water = waveHeight(round.x, round.z, time);
    if (round.life <= 0 || round.y <= water) {
      if (round.y <= water) spawnMote(splashes, round.x, water, round.z, 0, 0, 0, 0.45);
      round.live = false;
      continue;
    }
    if (round.lethal) {
      let home: Sortie | null = null;
      let homeD = 20;
      for (const sortie of sorties) {
        if (!sortie.live) continue;
        const dist = Math.hypot(sortie.x - round.x, sortie.y - round.y, sortie.z - round.z);
        if (dist < homeD) {
          home = sortie;
          homeD = dist;
        }
      }
      if (home) {
        if (homeD < 4.2) {
          home.hp -= round.chip || 4;
          if (home.hp <= 0) crashJet(home, time, "You");
          round.live = false;
          continue;
        }
        if (homeD < 18) {
          const dx = home.x - round.x;
          const dy = home.y - round.y;
          const dz = home.z - round.z;
          const len = Math.hypot(dx, dy, dz) || 1;
          round.vx = (dx / len) * 170;
          round.vy = (dy / len) * 170;
          round.vz = (dz / len) * 170;
        }
      }
      continue;
    }
    if (!round.foe) {
      let spent = false;
      for (const peer of peers) {
        if (peer.hp <= 0) continue;
        if (onHull(round.x, round.y, round.z, peer.x, 2, peer.z, peer.fx, peer.fz, peer.rx, peer.rz)) {
          hurtPeer(peer, 8, round.owner || "You");
          spent = true;
          break;
        }
      }
      if (!spent) {
        for (const sortie of sorties) {
          if (!sortie.live) continue;
          if (Math.hypot(sortie.x - round.x, sortie.y - round.y, sortie.z - round.z) < 3.4) {
            sortie.hp -= round.chip > 0 ? round.chip : JET_HP;
            if (sortie.hp <= 0) crashJet(sortie, time, round.owner || "You");
            spent = true;
            break;
          }
        }
      }
      if (spent) round.live = false;
    } else if (
      shot.active &&
      Math.hypot(shot.x - round.x, shot.y - round.y, shot.z - round.z) < 3.4
    ) {
      shot.hp -= JET_HP;
      round.live = false;
      if (shot.hp <= 0) downOwnJet(time, round.owner || "Sea");
    } else if (onHull(round.x, round.y, round.z, px, py, pz, ship.fx, ship.fz, ship.rx, ship.rz)) {
      hurtPlayer(8, round.owner || "Sea");
      round.live = false;
    }
  }
  for (const bomb of bombs) {
    if (!bomb.live) continue;
    bomb.vy -= 16 * dt;
    bomb.x += bomb.vx * dt;
    bomb.y += bomb.vy * dt;
    bomb.z += bomb.vz * dt;
    bomb.life -= dt;
    const water = waveHeight(bomb.x, bomb.z, time);
    if (bomb.y <= water || bomb.life <= 0) {
      if (bomb.y <= water) {
        spawnMote(splashes, bomb.x, water, bomb.z, 0, 0, 0, 1.15);
        blast(bomb.x, bomb.z, bomb.foe, time, bomb.owner || (bomb.foe ? "Sea" : "You"));
      }
      bomb.live = false;
    }
  }
  for (const splash of splashes) {
    if (!splash.live) continue;
    splash.life -= dt;
    if (splash.life <= 0) splash.live = false;
  }
}

function nearestJet(x: number, y: number, z: number, range: number) {
  let best: Sortie | null = null;
  let bestD = range;
  for (const sortie of sorties) {
    if (!sortie.live) continue;
    const dist = Math.hypot(sortie.x - x, sortie.y - y, sortie.z - z);
    if (dist < bestD) {
      best = sortie;
      bestD = dist;
    }
  }
  return best;
}

function downOwnJet(time: number, killer: string) {
  const water = waveHeight(shot.x, shot.z, time);
  spawnMote(splashes, shot.x, Math.max(water + 0.2, shot.y), shot.z, 0, 0, 0, 0.9);
  notePlaneDown(killer, "You");
  clearFlight();
}

function crashJet(sortie: Sortie, time: number, killer: string) {
  sortie.live = false;
  sortie.hp = 0;
  const water = waveHeight(sortie.x, sortie.z, time);
  spawnMote(splashes, sortie.x, Math.max(water + 0.2, 0.4), sortie.z, 0, 0, 0, 0.9);
  const name = peers.find((peer) => peer.id === sortie.id)?.name ?? "Jet";
  notePlaneDown(killer, name);
}

function fireAa(px: number, py: number, pz: number, right: THREE.Vector3, target: Sortie) {
  const ox = px + right.x * 3.4;
  const oy = py + 6.2;
  const oz = pz + right.z * 3.4;
  let dx = target.x - ox;
  let dy = target.y - oy;
  let dz = target.z - oz;
  let len = Math.hypot(dx, dy, dz) || 1;
  dx /= len;
  dy /= len;
  dz /= len;
  const lethal = Math.random() < 0.1;
  if (!lethal) {
    const kick = 0.32 + Math.random() * 0.28;
    const sign = Math.random() < 0.5 ? 1 : -1;
    const sideX = -dz * sign * kick;
    const sideZ = dx * sign * kick;
    dx += sideX;
    dz += sideZ;
    dy += (Math.random() - 0.5) * 0.16;
    len = Math.hypot(dx, dy, dz) || 1;
    dx /= len;
    dy /= len;
    dz /= len;
  }
  const speed = 170;
  spawnMote(
    rounds,
    ox + dx * 2,
    oy + dy * 2,
    oz + dz * 2,
    dx * speed,
    dy * speed,
    dz * speed,
    1.15,
    false,
    lethal,
    "You",
    4,
  );
}

function onHull(
  x: number,
  y: number,
  z: number,
  cx: number,
  cy: number,
  cz: number,
  fx: number,
  fz: number,
  rx: number,
  rz: number,
) {
  if (Math.abs(y - cy) > 16) return false;
  const dx = x - cx;
  const dz = z - cz;
  const along = dx * fx + dz * fz;
  const beam = dx * rx + dz * rz;
  return Math.abs(along) < 16 && Math.abs(beam) < 6.2;
}

function blast(x: number, z: number, foe: boolean, time: number, owner: string) {
  const hit = (cx: number, cz: number, apply: (amount: number) => void) => {
    const dist = Math.hypot(cx - x, cz - z);
    if (dist < 22) apply(46 * (1 - dist / 22));
  };
  if (foe) {
    hit(ship.x, ship.z, (amount) => {
      hurtPlayer(amount, owner);
    });
  } else {
    for (const peer of peers) {
      if (peer.hp <= 0) continue;
      hit(peer.x, peer.z, (amount) => {
        hurtPeer(peer, amount, owner);
      });
    }
  }
  for (const sortie of sorties) {
    if (!sortie.live) continue;
    if (Math.hypot(sortie.x - x, sortie.z - z) < 10 && sortie.y < 28) crashJet(sortie, time, owner);
  }
  if (shot.active && Math.hypot(shot.x - x, shot.z - z) < 10 && shot.y < 28) downOwnJet(time, owner);
}

function stepMines(dt: number, time: number, px: number, pz: number) {
  for (const mine of mines) {
    if (!mine.live) continue;
    mine.age += dt;
    if (mine.age < 0.85) continue;
    let hit = false;
    if (Math.hypot(px - mine.x, pz - mine.z) < 7.4) {
      hurtPlayer(MINE_DAMAGE, "You");
      hit = true;
    }
    if (!hit) {
      for (const peer of peers) {
        if (peer.hp <= 0) continue;
        if (Math.hypot(peer.x - mine.x, peer.z - mine.z) < 7.4) {
          hurtPeer(peer, MINE_DAMAGE, "You");
          hit = true;
          break;
        }
      }
    }
    if (!hit) continue;
    mine.live = false;
    const y = waveHeight(mine.x, mine.z, time);
    spawnMote(splashes, mine.x, y, mine.z, 0, 0, 0, 1.15);
    playBomb();
  }
}

const quat = new THREE.Quaternion();
const forward = new THREE.Vector3();
const right = new THREE.Vector3();
const up = new THREE.Vector3();
const origin = new THREE.Vector3();
const local = new THREE.Vector3();
const world = new THREE.Vector3();
const offset = new THREE.Vector3();
const dummy = new THREE.Object3D();
const impulse = { x: 0, y: 0, z: 0 };
const at = { x: 0, y: 0, z: 0 };
const torque = { x: 0, y: 0, z: 0 };

function seedJets(mesh: THREE.InstancedMesh | null, hiddenJet: boolean) {
  if (!mesh) return;
  JET_SPOTS.forEach((spot, index) => {
    dummy.position.set(spot[0], spot[1], spot[2]);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(index === 0 && hiddenJet ? 0.0001 : 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
}

function ownTag() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D unavailable");
  context.clearRect(0, 0, 512, 128);
  context.fillStyle = "rgba(18, 72, 46, 0.88)";
  context.beginPath();
  context.roundRect(36, 18, 440, 92, 28);
  context.fill();
  context.strokeStyle = "#7dffb2";
  context.lineWidth = 6;
  context.stroke();
  context.fillStyle = "#e9fff2";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = "600 54px Arial, sans-serif";
  context.fillText("Keelwake", 256, 48);
  context.fillStyle = "#b6f5cf";
  context.font = "500 28px Arial, sans-serif";
  context.fillText("CVN-91", 256, 86);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(14, 3.5, 1);
  sprite.position.set(0, 8.2, 4);
  sprite.visible = false;
  return sprite;
}

function OwnTag() {
  const tag = useMemo(() => ownTag(), []);
  useEffect(() => {
    return () => {
      tag.material.map?.dispose();
      tag.material.dispose();
    };
  }, [tag]);
  useFrame(() => {
    tag.visible = shot.active;
  });
  return <primitive object={tag} />;
}

function dropNearCenter(rb: RapierRigidBody) {
  let x = 0;
  let z = 0;
  for (let attempt = 0; attempt < 16; attempt++) {
    const ang = Math.random() * Math.PI * 2;
    const radius = 16 + Math.random() * 44;
    x = Math.cos(ang) * radius;
    z = Math.sin(ang) * radius;
    const clear = peers.every(
      (peer) => peer.hp <= 0 || Math.hypot(peer.x - x, peer.z - z) > 80,
    );
    if (clear) break;
  }
  const yaw = Math.random() * Math.PI * 2;
  const half = yaw * 0.5;
  rb.setTranslation({ x, y: 1.6, z }, true);
  rb.setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) }, true);
  rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
  rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
  ship.throttle = 0;
  ship.rudder = 0;
  ship.hp = ship.maxHp;
  ship.mineWait = 0;
  ship.holdSpeed = 0;
  clearFlight();
  clearMines();
  wreck.sinking = false;
  wreck.age = 0;
  resetRun();
  touch.pull = false;
  touch.push = false;
  touch.gun = false;
  touch.bomb = false;
}

export function Ship() {
  const body = useRef<RapierRigidBody>(null);
  const jets = useRef<THREE.InstancedMesh>(null);
  const canopies = useRef<THREE.InstancedMesh>(null);
  const rotor = useRef<THREE.Group>(null);
  const propPort = useRef<THREE.Group>(null);
  const propStbd = useRef<THREE.Group>(null);
  const rudder = useRef<THREE.Group>(null);
  const mastLight = useRef<THREE.Mesh>(null);
  const seeded = useRef(false);
  const hidden = useRef(false);
  const rimSplash = useRef(0);
  const lit = useRef(false);
  const model = useMemo(() => buildCarrier(), []);

  useEffect(() => {
    return () => {
      model.hull.dispose();
      model.deck.dispose();
      model.stern.dispose();
      model.steel.dispose();
      model.dark.dispose();
      model.stripe.dispose();
      model.jetBody.dispose();
      model.jetCanopy.dispose();
      for (const texture of model.textures) texture.dispose();
      for (const material of Object.values(model.materials)) material.dispose();
    };
  }, [model]);

  useFrame((state, delta) => {
    const rb = body.current;
    if (!rb) return;
    const dt = Math.min(delta, 0.05);
    const time = state.clock.elapsedTime;

    if (!seeded.current) {
      seedJets(jets.current, false);
      seedJets(canopies.current, false);
      seeded.current = true;
    }

    const tr = rb.translation();
    const px = tr.x;
    const py = tr.y;
    const pz = tr.z;
    const rot = rb.rotation();
    quat.set(rot.x, rot.y, rot.z, rot.w);
    forward.set(0, 0, -1).applyQuaternion(quat);
    right.set(1, 0, 0).applyQuaternion(quat);
    up.set(0, 1, 0).applyQuaternion(quat);
    origin.set(px, py, pz);

    const lv = rb.linvel();
    const vx = lv.x;
    const vy = lv.y;
    const vz = lv.z;
    const av = rb.angvel();
    const ax = av.x;
    const ay = av.y;
    const az = av.z;

    const dist = Math.hypot(px, pz);
    const offMap = dist > WORLD_R - 8;
    if (offMap && ship.started && !run.falling && !run.over && !wreck.sinking) {
      run.falling = true;
      run.fallAge = 0;
      run.score = run.aliveTime;
      clearFlight();
      playFallSplash();
      const nx = px / (dist || 1);
      const nz = pz / (dist || 1);
      rb.setLinvel({ x: vx * 0.25 + nx * 6, y: -6, z: vz * 0.25 + nz * 6 }, true);
      rb.applyTorqueImpulse({ x: nz * 14000, y: 0, z: -nx * 14000 }, true);
      for (let i = 0; i < 6; i++) {
        const spread = (i - 2.5) * 3.2;
        spawnMote(
          splashes,
          nx * (WORLD_R - 1) + nz * spread,
          1.2,
          nz * (WORLD_R - 1) - nx * spread,
          nx * 8,
          3 + i,
          nz * 8,
          1.1,
        );
      }
    }
    if (run.falling && !run.over) {
      run.fallAge += dt;
      if (run.fallAge > 5) run.over = true;
    } else if (!run.over && ship.started) {
      run.aliveTime += dt;
    }
    if (run.falling && py < -108) {
      rb.setTranslation({ x: px, y: -108, z: pz }, true);
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
      rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }

    let lift = 0;
    const onSurface = wreck.sinking && wreck.age < 2.6;
    if (!run.falling && (!wreck.sinking || onSurface)) {
      for (const point of BUOY_POINTS) {
        local.set(point[0], point[1], point[2]);
        world.copy(local).applyQuaternion(quat).add(origin);
        const water = waveHeight(world.x, world.z, time);
        const depth = water - world.y;
        if (depth <= 0) continue;
        offset.set(world.x - px, world.y - py, world.z - pz);
        const pointVy = vy + (az * offset.x - ax * offset.z);
        const force = Math.min(depth, 1.2) * BUOY_K - pointVy * BUOY_C;
        lift += force;
        const fy = force * dt;
        torque.x = -offset.z * fy;
        torque.y = 0;
        torque.z = offset.x * fy;
        rb.applyTorqueImpulse(torque, true);
      }
    }

    let respawned = false;
    if (!ship.started) {
      ship.throttle = 0;
      ship.rudder = 0;
    } else {
      const controls = readControls();
      const edges = consumeEdges(controls);
      ship.mineWait = Math.max(0, ship.mineWait - dt);
      ship.aaWait = Math.max(0, ship.aaWait - dt);
      if (edges.reset) {
        dropNearCenter(rb);
        respawned = true;
      }
      if (edges.launch && shot.active) {
        clearFlight();
      } else if (edges.launch && !shot.active && !run.falling && !wreck.sinking) {
        const signed = vx * forward.x + vz * forward.z;
        ship.holdSpeed =
          signed < -1 || ship.throttle < -0.15 ? Math.min(signed, -4) : Math.max(signed, 8);
        shot.active = true;
        shot.age = 0;
        shot.left = FLIGHT_LIMIT;
        shot.yaw = Math.atan2(-forward.x, -forward.z);
        shot.pitch = 0.22;
        shot.roll = 0;
        shot.gunWait = 0;
        shot.bombWait = 0;
        shot.burst = 0;
        shot.hp = JET_HP;
        shot.x = px + forward.x * 14 - right.x * 2.7;
        shot.y = py + 7;
        shot.z = pz + forward.z * 14 - right.z * 2.7;
        aimNose();
        touch.ahead = false;
        touch.astern = false;
        touch.port = false;
        touch.starboard = false;
        playLaunch();
      }
      if (shot.active) {
        ship.rudder = 0;
      } else {
        const diff = controls.throttle - ship.throttle;
        const step = Math.sign(diff) * Math.min(Math.abs(diff), 1.5 * dt);
        ship.throttle += step;
        ship.rudder = controls.steer;
      }
      if (edges.bridge && !shot.active && !respawned) ship.bridge = !ship.bridge;
      if (shot.active && !respawned) {
        shot.age += dt;
        shot.left = Math.max(0, FLIGHT_LIMIT - shot.age);
        shot.gunWait = Math.max(0, shot.gunWait - dt);
        shot.bombWait = Math.max(0, shot.bombWait - dt);
        const pitchInput = shot.age < 0.35 ? Math.max(0, controls.planePitch) : controls.planePitch;
        shot.pitch = THREE.MathUtils.clamp(shot.pitch + pitchInput * 1.15 * dt, -0.85, 0.72);
        shot.pitch = THREE.MathUtils.damp(shot.pitch, 0, 0.65, dt);
        shot.yaw += controls.planeYaw * 1.45 * dt;
        shot.roll = THREE.MathUtils.damp(shot.roll, controls.planeYaw * 0.7, 5, dt);
        aimNose();
        shot.x += shot.vx * dt;
        shot.y += shot.vy * dt;
        shot.z += shot.vz * dt;
        const water = waveHeight(shot.x, shot.z, time);
        if (shot.y < water + 1.15) {
          shot.y = water + 1.15;
          if (shot.pitch < -0.2) {
            spawnMote(splashes, shot.x, water, shot.z, 0, 0, 0, 1.2);
            clearFlight();
          } else {
            shot.pitch = Math.max(shot.pitch, 0.04);
            aimNose();
          }
        } else if (shot.y > 84) {
          shot.y = 84;
          shot.pitch = Math.min(shot.pitch, 0);
          aimNose();
        }
        if (shot.active && shot.age >= FLIGHT_LIMIT) clearFlight();
        if (shot.active && !controls.gunHeld) shot.burst = 0;
        if (shot.active && controls.gunHeld && shot.gunWait <= 0) {
          shot.burst += 1;
          shot.gunWait = shot.burst >= 4 ? 0.7 : 0.07;
          if (shot.burst >= 4) shot.burst = 0;
          spawnMote(
            rounds,
            shot.x + shot.nx * 1.4,
            shot.y + shot.ny * 1.4,
            shot.z + shot.nz * 1.4,
            shot.vx + shot.nx * 150,
            shot.vy + shot.ny * 150,
            shot.vz + shot.nz * 150,
            1.35,
            false,
            false,
            "You",
          );
          playGun();
        }
        if (shot.active && controls.bombHeld && shot.bombWait <= 0) {
          shot.bombWait = 1;
          spawnMote(
            bombs,
            shot.x,
            shot.y - 1.4,
            shot.z,
            shot.vx * 0.35,
            shot.vy * 0.2 - 2,
            shot.vz * 0.35,
            6,
            false,
            false,
            "You",
          );
          playBomb();
        }
      } else if (!run.falling && !wreck.sinking) {
        if (controls.gunHeld && ship.aaWait <= 0) {
          const target = nearestJet(px, py + 6, pz, AA_RANGE);
          if (target) {
            ship.aaWait = 0.16;
            fireAa(px, py, pz, right, target);
            playGun();
          }
        }
        if (edges.bomb && ship.mineWait <= 0) {
          layMine(px - forward.x * 22, pz - forward.z * 22);
          ship.mineWait = MINE_RELOAD;
          playBomb();
        }
      }
      stepMotes(dt, time, px, py, pz);
      stepMines(dt, time, px, pz);
    }

    const fwdSpeed = vx * forward.x + vz * forward.z;
    const flyingHold = shot.active && !run.falling && !wreck.sinking;
    if (wreck.sinking && !run.falling) {
      wreck.age += dt;
      clearFlight();
      ship.throttle = 0;
      ship.rudder = 0;
    }
    if (wreck.sinking && wreck.age >= 2.6 && !run.falling) {
      if (py < -28) {
        rb.setTranslation({ x: px, y: -28, z: pz }, true);
        rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
        rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
      } else {
        rb.setLinvel({ x: vx * 0.08, y: -3.4, z: vz * 0.08 }, true);
        rb.setAngvel({ x: 0.28, y: 0.08, z: -0.18 }, true);
      }
      ship.vx = 0;
      ship.vz = 0;
    } else if (!respawned && !run.falling) {
      const mass = Math.max(1, rb.mass());
      let nvx: number;
      let nvy: number;
      let nvz: number;
      if (flyingHold) {
        nvy = vy + ((lift - vy * 40) * dt) / mass;
        nvx = forward.x * ship.holdSpeed;
        nvz = forward.z * ship.holdSpeed;
        rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
      } else {
        const sideSpeed = vx * right.x + vz * right.z;
        const thrust = ship.throttle * (ship.throttle >= 0 ? THRUST : REVERSE);
        const fwdDrag = fwdSpeed * 50 + Math.abs(fwdSpeed) * fwdSpeed * 18;
        const sideDrag = sideSpeed * 900;
        nvx = vx + ((forward.x * (thrust - fwdDrag) - right.x * sideDrag) * dt) / mass;
        nvy = vy + ((lift - vy * 40) * dt) / mass;
        nvz = vz + ((forward.z * (thrust - fwdDrag) - right.z * sideDrag) * dt) / mass;
        const speedXZ = Math.hypot(nvx, nvz);
        if (speedXZ > 26) {
          const scale = 26 / speedXZ;
          nvx *= scale;
          nvz *= scale;
        }
        const reverse = fwdSpeed >= -0.25 ? 1 : -1;
        const speedFactor =
          0.45 + 0.55 * THREE.MathUtils.clamp(Math.abs(fwdSpeed) / 3.2, 0, 1);
        const wash = Math.max(ship.throttle, 0) * 0.2;
        let yawTorque = ship.rudder * YAW_TORQUE * (speedFactor + wash) * reverse;
        if (Math.abs(ay) > 0.5 && Math.sign(ay) === Math.sign(yawTorque)) {
          yawTorque *= 0.2;
        }
        yawTorque -= ay * 8000;
        torque.x = -ax * 16000 * dt;
        torque.y = yawTorque * dt;
        torque.z = -az * 16000 * dt;
        rb.applyTorqueImpulse(torque, true);
      }
      rb.setLinvel({ x: nvx, y: nvy, z: nvz }, true);
      ship.vx = nvx;
      ship.vz = nvz;
    } else {
      ship.vx = vx;
      ship.vz = vz;
    }

    if (!respawned && !run.falling && !wreck.sinking && up.y < 0.45) {
      const yaw = Math.atan2(-forward.x, -forward.z);
      const half = yaw * 0.5;
      rb.setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) }, true);
      rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
      rb.setLinvel({ x: vx * 0.2, y: 0, z: vz * 0.2 }, true);
    }

    if (ship.started && !wreck.sinking && !run.over) {
      const lip = WORLD_R - 8;
      const nx = px / (dist || 1);
      const nz = pz / (dist || 1);
      const closeness = Math.max(0, Math.min(1, (dist - (lip - 48)) / 48));
      if (run.falling || closeness > 0) {
        const mass = Math.max(1, rb.mass());
        const out = (run.falling ? 16 : closeness * closeness * 9) * mass * dt;
        const down = (run.falling ? 22 : closeness * closeness * 4) * mass * dt;
        rb.applyImpulse({ x: nx * out, y: -down, z: nz * out }, true);
        if (!run.falling && closeness > 0.35) {
          rb.applyTorqueImpulse({ x: nz * 2400 * closeness * dt, y: 0, z: -nx * 2400 * closeness * dt }, true);
        }
      }
      rimSplash.current -= dt;
      if (!run.falling && closeness > 0.4 && rimSplash.current <= 0) {
        rimSplash.current = 0.16;
        const y = waveHeight(nx * (WORLD_R - 2), nz * (WORLD_R - 2), time);
        spawnMote(splashes, nx * (WORLD_R - 2), y + 0.4, nz * (WORLD_R - 2), nx * 3, 2.2, nz * 3, 0.65);
      }
      if (!run.falling) rimSplash.current = 0.2;
    }
    mixFalls(dist, run.falling);

    const hide = shot.active;
    if (hide !== hidden.current) {
      hidden.current = hide;
      seedJets(jets.current, hide);
      seedJets(canopies.current, hide);
    }

    const spin = dt * (7 + Math.abs(ship.throttle) * 36);
    if (propPort.current) propPort.current.rotation.z += spin;
    if (propStbd.current) propStbd.current.rotation.z += spin;
    if (rotor.current) rotor.current.rotation.y += dt * 14;
    if (rudder.current) rudder.current.rotation.y = -ship.rudder * 0.45;
    if (mastLight.current) mastLight.current.visible = Math.sin(time * 2.4) > 0;

    if (respawned) {
      const placed = rb.translation();
      ship.x = placed.x;
      ship.y = placed.y;
      ship.z = placed.z;
      ship.speed = 0;
      ship.knots = 0;
    } else {
      ship.x = px;
      ship.y = py;
      ship.z = pz;
    }
    ship.qx = quat.x;
    ship.qy = quat.y;
    ship.qz = quat.z;
    ship.qw = quat.w;
    ship.fx = forward.x;
    ship.fy = forward.y;
    ship.fz = forward.z;
    ship.rx = right.x;
    ship.ry = right.y;
    ship.rz = right.z;
    ship.yaw = Math.atan2(-forward.x, -forward.z);
    ship.speed = fwdSpeed;
    ship.knots = fwdSpeed * 1.94384;
    ship.heading = (THREE.MathUtils.radToDeg(-ship.yaw) + 360) % 360;
    if (ship.started && !run.falling && !run.over) {
      resolveRams(time);
      stepRafts(dt);
    }
    if (wreck.sinking && !lit.current) {
      lit.current = true;
      playFire();
    }
    if (!wreck.sinking) lit.current = false;
    if (ship.started) stepKills(dt);
    window.__ready = true;
  });

  const mat = model.materials;

  return (
    <>
    <RigidBody
      ref={body}
      position={[0, 1.6, 0]}
      colliders={false}
      canSleep={false}
      ccd
      linearDamping={0.04}
      angularDamping={0.18}
    >
      <CuboidCollider
        args={[4.8, 1.35, 14.6]}
        position={[0, -1.15, 0.35]}
        mass={240}
        friction={0.35}
        restitution={0.02}
      />
      <mesh geometry={model.hull} material={mat.hullMat} />
      <mesh geometry={model.steel} material={mat.steelMat} />
      <mesh geometry={model.dark} material={mat.darkMat} />
      <mesh geometry={model.stripe} material={mat.stripeMat} />
      <mesh
        geometry={model.deck}
        material={mat.deckMat}
        position={[0, 0.175, 0.15]}
        rotation-y={Math.PI}
      />
      <mesh geometry={model.stern} material={mat.sternMat} position={[0, -1.15, 14.05]} />
      <instancedMesh ref={jets} args={[model.jetBody, mat.jetMat, JET_SPOTS.length]} />
      <instancedMesh
        ref={canopies}
        args={[model.jetCanopy, mat.canopyMat, JET_SPOTS.length]}
      />
      <group ref={rotor} position={[-3.15, 0.86, 11.35]}>
        <mesh material={mat.darkMat}>
          <boxGeometry args={[2.15, 0.025, 0.1]} />
        </mesh>
      </group>
      <group ref={propPort} position={[-1.35, -2.05, 13.15]}>
        <mesh material={mat.darkMat}>
          <boxGeometry args={[1.15, 0.06, 0.16]} />
        </mesh>
      </group>
      <group ref={propStbd} position={[1.35, -2.05, 13.15]}>
        <mesh material={mat.darkMat}>
          <boxGeometry args={[1.15, 0.06, 0.16]} />
        </mesh>
      </group>
      <group ref={rudder} position={[0, -2.05, 13.7]}>
        <mesh position={[0, 0, 0.45]} material={mat.hullMat}>
          <boxGeometry args={[0.08, 1.15, 0.9]} />
        </mesh>
      </group>
      <mesh position={[-4.85, 0.45, 1.5]}>
        <sphereGeometry args={[0.12, 10, 8]} />
        <meshStandardMaterial color="#c44949" emissive="#c44949" emissiveIntensity={0.8} />
      </mesh>
      <mesh position={[4.85, 0.45, 1.5]}>
        <sphereGeometry args={[0.12, 10, 8]} />
        <meshStandardMaterial color="#2f8f62" emissive="#2f8f62" emissiveIntensity={0.8} />
      </mesh>
      <mesh position={[0, 0.42, 15.7]}>
        <sphereGeometry args={[0.1, 10, 8]} />
        <meshStandardMaterial color="#e7eef2" emissive="#e7eef2" emissiveIntensity={0.7} />
      </mesh>
      <mesh ref={mastLight} position={[3.9, 4.72, 6.7]}>
        <sphereGeometry args={[0.09, 10, 8]} />
        <meshStandardMaterial color="#e7eef2" emissive="#e7eef2" emissiveIntensity={1} />
      </mesh>
      <HullBar read={() => (ship.maxHp > 0 ? ship.hp / ship.maxHp : 0)} />
      <OwnTag />
      <HullFire
        read={() => {
          const low = ship.maxHp > 0 && ship.hp / ship.maxHp < 0.2;
          return wreck.sinking ? 2 : low ? 1 : 0;
        }}
      />
    </RigidBody>
    <MineField />
    <RaftField />
    </>
  );
}

function placeRaft(index: number) {
  const other = rafts[1 - index];
  for (let attempt = 0; attempt < 12; attempt++) {
    const ang = Math.random() * Math.PI * 2;
    const radius = 40 + Math.random() * 150;
    const x = Math.cos(ang) * radius;
    const z = Math.sin(ang) * radius;
    const clearShip = Math.hypot(x - ship.x, z - ship.z) > 55;
    const clearPeer = peers.every(
      (peer) => peer.hp <= 0 || Math.hypot(peer.x - x, peer.z - z) > 45,
    );
    const clearOther = !other?.live || Math.hypot((other?.x ?? 0) - x, (other?.z ?? 0) - z) > 55;
    if (clearShip && clearPeer && clearOther) {
      const raft = rafts[index];
      if (!raft) return;
      raft.x = x;
      raft.z = z;
      raft.live = true;
      return;
    }
  }
}

function stepRafts(dt: number) {
  for (let index = 0; index < rafts.length; index++) {
    const raft = rafts[index];
    if (!raft) continue;
    if (!raft.live) {
      raft.wait -= dt;
      if (raft.wait <= 0) placeRaft(index);
      continue;
    }
    if (Math.hypot(ship.x - raft.x, ship.z - raft.z) < 18) {
      ship.hp = Math.min(ship.maxHp, ship.hp + ship.maxHp * 0.33);
      raft.live = false;
      raft.wait = 15 + Math.random() * 5;
    }
  }
}

function MineField() {
  const refs = useRef<Array<THREE.Group | null>>([]);
  useFrame(({ clock }) => {
    const time = clock.elapsedTime;
    mines.forEach((mine, index) => {
      const node = refs.current[index];
      if (!node) return;
      node.visible = mine.live;
      if (!mine.live) return;
      node.position.set(mine.x, waveHeight(mine.x, mine.z, time) + 0.35, mine.z);
      node.rotation.y = time * 0.35 + index;
    });
  });
  return (
    <>
      {mines.map((_, index) => (
        <group
          key={index}
          ref={(node) => {
            refs.current[index] = node;
          }}
          visible={false}
        >
          <mesh>
            <sphereGeometry args={[0.85, 14, 12]} />
            <meshStandardMaterial color="#1c2428" roughness={0.45} metalness={0.35} />
          </mesh>
          <mesh rotation-x={Math.PI / 2}>
            <torusGeometry args={[0.9, 0.12, 8, 16]} />
            <meshStandardMaterial color="#c44949" roughness={0.4} />
          </mesh>
          <mesh position={[0, 0.72, 0]}>
            <cylinderGeometry args={[0.06, 0.06, 0.7, 6]} />
            <meshStandardMaterial color="#2a333a" />
          </mesh>
          <mesh position={[0, 1.08, 0]}>
            <sphereGeometry args={[0.16, 8, 8]} />
            <meshStandardMaterial color="#e2b23a" emissive="#e2b23a" emissiveIntensity={0.45} />
          </mesh>
        </group>
      ))}
    </>
  );
}

function RaftField() {
  const refs = useRef<Array<THREE.Group | null>>([]);
  useFrame(({ clock }) => {
    const time = clock.elapsedTime;
    rafts.forEach((raft, index) => {
      const node = refs.current[index];
      if (!node) return;
      node.visible = raft.live;
      if (!raft.live) return;
      node.position.set(raft.x, waveHeight(raft.x, raft.z, time) + 0.2, raft.z);
      node.rotation.y = time * 0.2 + index;
    });
  });
  return (
    <>
      {rafts.map((_, index) => (
        <group
          key={index}
          ref={(node) => {
            refs.current[index] = node;
          }}
          visible={false}
        >
          <mesh rotation-x={Math.PI / 2}>
            <torusGeometry args={[2.4, 0.42, 8, 16]} />
            <meshStandardMaterial color="#e07a2f" roughness={0.55} />
          </mesh>
          <mesh rotation-x={Math.PI / 2}>
            <torusGeometry args={[2.4, 0.16, 6, 12]} />
            <meshStandardMaterial color="#f4f7f8" roughness={0.4} />
          </mesh>
          <mesh position={[0, 0.35, 0]}>
            <boxGeometry args={[1.1, 0.28, 1.6]} />
            <meshStandardMaterial color="#f2efe6" roughness={0.7} />
          </mesh>
        </group>
      ))}
    </>
  );
}

```


# FILE src/components/helm/Peers.tsx

```tsx
import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { peers, sorties, stepPeers } from "@/game/peers";
import { waveHeight } from "@/game/waves";
import { JET_SPOTS, buildCarrier, jetBodyGeometry, jetCanopyGeometry } from "@/components/helm/parts";
import { HullBar, HullFire } from "@/components/helm/Stage";

const dummy = new THREE.Object3D();

function seedJets(mesh: THREE.InstancedMesh | null) {
  if (!mesh) return;
  JET_SPOTS.forEach((spot, index) => {
    dummy.position.set(spot[0], spot[1], spot[2]);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
}

function nameSprite(name: string, hull: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D unavailable");
  context.clearRect(0, 0, 512, 128);
  context.fillStyle = "rgba(7, 12, 16, 0.72)";
  context.beginPath();
  context.roundRect(36, 18, 440, 92, 28);
  context.fill();
  context.fillStyle = "#e7eef2";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = "600 54px Arial, sans-serif";
  context.fillText(name, 256, 48);
  context.fillStyle = "#9eb0ba";
  context.font = "500 28px Arial, sans-serif";
  context.fillText(`CVN-${hull}`, 256, 86);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(14, 3.5, 1);
  sprite.position.set(0, 8.2, 4);
  return sprite;
}

export function Peers() {
  const models = useMemo(
    () =>
      peers.map((peer) =>
        buildCarrier({ hull: peer.hull, name: peer.name.toUpperCase(), stripe: peer.stripe }),
      ),
    [],
  );
  const tags = useMemo(
    () => peers.map((peer) => nameSprite(peer.name, peer.hull)),
    [],
  );
  const jets = useRef<Array<THREE.InstancedMesh | null>>([]);
  const canopies = useRef<Array<THREE.InstancedMesh | null>>([]);
  const propsA = useRef<Array<THREE.Group | null>>([]);
  const propsB = useRef<Array<THREE.Group | null>>([]);
  const rotors = useRef<Array<THREE.Group | null>>([]);
  const seeded = useRef(false);

  useEffect(() => {
    return () => {
      for (const model of models) {
        model.hull.dispose();
        model.deck.dispose();
        model.stern.dispose();
        model.steel.dispose();
        model.dark.dispose();
        model.stripe.dispose();
        model.jetBody.dispose();
        model.jetCanopy.dispose();
        for (const texture of model.textures) texture.dispose();
        for (const material of Object.values(model.materials)) material.dispose();
      }
      for (const tag of tags) {
        tag.material.map?.dispose();
        tag.material.dispose();
      }
    };
  }, [models, tags]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    stepPeers(dt, state.clock.elapsedTime);
    if (!seeded.current) {
      jets.current.forEach((mesh) => seedJets(mesh));
      canopies.current.forEach((mesh) => seedJets(mesh));
      seeded.current = true;
    }
    const spin = dt * 18;
    propsA.current.forEach((group) => {
      if (group) group.rotation.z += spin;
    });
    propsB.current.forEach((group) => {
      if (group) group.rotation.z += spin;
    });
    rotors.current.forEach((group) => {
      if (group) group.rotation.y += dt * 12;
    });
  });

  return (
    <>
      {peers.map((peer, index) => {
        const model = models[index];
        if (!model) return null;
        const mat = model.materials;
        return (
          <PeerHull
            key={peer.id}
            index={index}
            hull={model.hull}
            deck={model.deck}
            stern={model.stern}
            steel={model.steel}
            dark={model.dark}
            stripe={model.stripe}
            jetBody={model.jetBody}
            jetCanopy={model.jetCanopy}
            mat={mat}
            tag={tags[index]}
            jets={jets}
            canopies={canopies}
            propsA={propsA}
            propsB={propsB}
            rotors={rotors}
          />
        );
      })}
      <EnemyJets />
    </>
  );
}

function EnemyJets() {
  const body = useMemo(() => jetBodyGeometry(), []);
  const glass = useMemo(() => jetCanopyGeometry(), []);
  const meshes = useRef<Array<THREE.Mesh | null>>([]);
  const tops = useRef<Array<THREE.Mesh | null>>([]);
  const look = useMemo(() => new THREE.Vector3(), []);
  useEffect(
    () => () => {
      body.dispose();
      glass.dispose();
    },
    [body, glass],
  );
  useFrame(() => {
    sorties.forEach((sortie, index) => {
      const mesh = meshes.current[index];
      const top = tops.current[index];
      if (!mesh || !top) return;
      mesh.visible = sortie.live;
      top.visible = sortie.live;
      if (!sortie.live) return;
      mesh.position.set(sortie.x, sortie.y, sortie.z);
      top.position.set(sortie.x, sortie.y, sortie.z);
      look.set(sortie.x - sortie.nx, sortie.y - sortie.ny, sortie.z - sortie.nz);
      mesh.lookAt(look);
      mesh.rotateZ(sortie.roll);
      top.quaternion.copy(mesh.quaternion);
    });
  });
  return (
    <>
      {sorties.map((sortie, index) => (
        <group key={sortie.id}>
          <mesh
            ref={(node) => {
              meshes.current[index] = node;
            }}
            geometry={body}
            visible={false}
          >
            <meshStandardMaterial color={peers[index]?.stripe ?? "#c45a4a"} roughness={0.45} metalness={0.2} />
          </mesh>
          <mesh
            ref={(node) => {
              tops.current[index] = node;
            }}
            geometry={glass}
            visible={false}
          >
            <meshStandardMaterial color="#9fd0c4" roughness={0.16} metalness={0.5} />
          </mesh>
        </group>
      ))}
    </>
  );
}

function PeerHull({
  index,
  hull,
  deck,
  stern,
  steel,
  dark,
  stripe,
  jetBody,
  jetCanopy,
  mat,
  tag,
  jets,
  canopies,
  propsA,
  propsB,
  rotors,
}: {
  index: number;
  hull: THREE.BufferGeometry;
  deck: THREE.BufferGeometry;
  stern: THREE.BufferGeometry;
  steel: THREE.BufferGeometry;
  dark: THREE.BufferGeometry;
  stripe: THREE.BufferGeometry;
  jetBody: THREE.BufferGeometry;
  jetCanopy: THREE.BufferGeometry;
  mat: ReturnType<typeof buildCarrier>["materials"];
  tag: THREE.Sprite | undefined;
  jets: RefObject<Array<THREE.InstancedMesh | null>>;
  canopies: RefObject<Array<THREE.InstancedMesh | null>>;
  propsA: RefObject<Array<THREE.Group | null>>;
  propsB: RefObject<Array<THREE.Group | null>>;
  rotors: RefObject<Array<THREE.Group | null>>;
}) {
  const group = useRef<THREE.Group>(null);
  useFrame((state) => {
    const peer = peers[index];
    const node = group.current;
    if (!peer || !node) return;
    const water = waveHeight(peer.x, peer.z, state.clock.elapsedTime);
    const age = peer.hp <= 0 ? peer.sunkAge : 0;
    const sink = age > 2.6 ? Math.min(32, (age - 2.6) * 7) : 0;
    const roll = age > 0 ? Math.min(1.15, age * 0.2) : 0;
    node.position.set(peer.x, water + 1.55 - sink, peer.z);
    node.rotation.set(roll, peer.yaw, roll * 0.4);
  });

  return (
    <group ref={group}>
      <mesh geometry={hull} material={mat.hullMat} />
      <mesh geometry={steel} material={mat.steelMat} />
      <mesh geometry={dark} material={mat.darkMat} />
      <mesh geometry={stripe} material={mat.stripeMat} />
      <mesh geometry={deck} material={mat.deckMat} position={[0, 0.175, 0.15]} rotation-y={Math.PI} />
      <mesh geometry={stern} material={mat.sternMat} position={[0, -1.15, 14.05]} />
      <instancedMesh
        ref={(node) => {
          jets.current[index] = node;
        }}
        args={[jetBody, mat.jetMat, JET_SPOTS.length]}
      />
      <instancedMesh
        ref={(node) => {
          canopies.current[index] = node;
        }}
        args={[jetCanopy, mat.canopyMat, JET_SPOTS.length]}
      />
      <group
        ref={(node) => {
          rotors.current[index] = node;
        }}
        position={[-3.15, 0.86, 11.35]}
      >
        <mesh material={mat.darkMat}>
          <boxGeometry args={[2.15, 0.025, 0.1]} />
        </mesh>
      </group>
      <group
        ref={(node) => {
          propsA.current[index] = node;
        }}
        position={[-1.35, -2.05, 13.15]}
      >
        <mesh material={mat.darkMat}>
          <boxGeometry args={[1.15, 0.06, 0.16]} />
        </mesh>
      </group>
      <group
        ref={(node) => {
          propsB.current[index] = node;
        }}
        position={[1.35, -2.05, 13.15]}
      >
        <mesh material={mat.darkMat}>
          <boxGeometry args={[1.15, 0.06, 0.16]} />
        </mesh>
      </group>
      {tag ? <primitive object={tag} /> : null}
      <HullBar
        y={6.2}
        read={() => (peers[index].maxHp > 0 ? peers[index].hp / peers[index].maxHp : 0)}
      />
      <HullFire
        read={() => {
          const peer = peers[index];
          if (!peer || peer.maxHp <= 0) return 0;
          if (peer.hp <= 0) return 2;
          return peer.hp / peer.maxHp < 0.2 ? 1 : 0;
        }}
      />
    </group>
  );
}

```


# FILE src/components/helm/Ocean.tsx

```tsx
import { useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { WORLD_R, ship, shot } from "@/game/sim";
import { waveHeight } from "@/game/waves";

const waveFn = /* glsl */ `
  float waveHeight(vec2 p, float t) {
    float h = sin(p.x * 0.041 + t * 0.52) * 0.46;
    h += sin(p.y * 0.057 + t * 0.40 + 1.4) * 0.28;
    h += sin((p.x + p.y) * 0.083 + t * 0.73) * 0.14;
    h += sin(p.x * 0.21 - p.y * 0.17 + t * 1.35) * 0.05;
    h += sin(p.x * 0.47 + p.y * 0.39 - t * 1.8) * 0.02;
    h += sin(p.x * 0.86 - p.y * 0.74 + t * 2.15) * 0.012;
    return h;
  }
  vec2 waveGrad(vec2 p, float t) {
    vec2 g = vec2(cos(p.x * 0.041 + t * 0.52) * 0.01886, 0.0);
    g.y += cos(p.y * 0.057 + t * 0.40 + 1.4) * 0.01596;
    float w = cos((p.x + p.y) * 0.083 + t * 0.73) * 0.01162;
    g.x += w;
    g.y += w;
    float rip = cos(p.x * 0.21 - p.y * 0.17 + t * 1.35);
    g.x += rip * 0.0105;
    g.y -= rip * 0.0085;
    float chop = cos(p.x * 0.47 + p.y * 0.39 - t * 1.8);
    g.x += chop * 0.0094;
    g.y += chop * 0.0078;
    float lace = cos(p.x * 0.86 - p.y * 0.74 + t * 2.15);
    g.x += lace * 0.0103;
    g.y -= lace * 0.0089;
    return g;
  }
`;

const vertexShader = /* glsl */ `
  uniform float uTime;
  varying vec3 vWorld;
  ${waveFn}
  void main() {
    vec4 world0 = modelMatrix * vec4(position, 1.0);
    float h = waveHeight(world0.xz, uTime);
    vec3 displaced = position + vec3(0.0, 0.0, h);
    vec4 world = modelMatrix * vec4(displaced, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uTime;
  uniform vec3 uCam;
  uniform vec3 uSun;
  uniform vec2 uShip;
  uniform vec2 uFwd;
  uniform float uSpeed;
  uniform float uRadius;
  varying vec3 vWorld;
  ${waveFn}
  void main() {
    vec2 p = vWorld.xz;
    float rad = length(p);
    if (rad > uRadius) discard;
    vec2 g = waveGrad(p, uTime);
    vec3 normal = normalize(vec3(-g.x, 1.0, -g.y));
    float slope = length(g);
    vec3 viewDir = normalize(uCam - vWorld);
    float ndv = clamp(dot(normal, viewDir), 0.0, 1.0);
    float fres = pow(1.0 - ndv, 3.0);
    float height = vWorld.y;
    vec3 deep = vec3(0.10, 0.38, 0.68);
    vec3 mid = vec3(0.28, 0.62, 0.86);
    vec3 shoal = vec3(0.55, 0.80, 0.94);
    vec3 color = mix(deep, mid, smoothstep(-0.55, 0.06, height));
    color = mix(color, shoal, smoothstep(0.04, 0.42, height));
    float cau = sin(p.x * 0.31 + uTime * 0.7) * sin(p.y * 0.27 - uTime * 0.55);
    color += vec3(0.35, 0.62, 0.85) * smoothstep(0.2, 0.95, cau) * (1.0 - smoothstep(0.06, 0.4, height)) * 0.28;
    float spec = pow(max(dot(reflect(-uSun, normal), viewDir), 0.0), 64.0);
    color += vec3(1.0, 0.97, 0.9) * spec * 0.55;
    float spark = sin(p.x * 1.7 + uTime * 2.2) * sin(p.y * 1.45 - uTime * 1.8);
    float glitter = pow(max(dot(normal, normalize(viewDir * 0.35 + uSun)), 0.0), 90.0);
    glitter *= smoothstep(0.45, 0.92, spark * 0.5 + 0.5);
    color += vec3(0.9, 0.97, 1.0) * glitter * 0.45;
    float crest = smoothstep(0.16, 0.48, height + slope * 2.4);
    float lace = sin(p.x * 0.17 + p.y * 0.11 + uTime * 0.35) * 0.5 + 0.5;
    float thread = sin(p.x * 0.62 - p.y * 0.48 + uTime * 0.8) * 0.5 + 0.5;
    float foam = crest * smoothstep(0.42, 0.88, lace * 0.65 + thread * 0.35);
    foam = max(foam, smoothstep(uRadius - 28.0, uRadius - 2.0, rad));
    color = mix(color, vec3(0.96, 0.99, 1.0), clamp(foam, 0.0, 1.0) * 0.8);
    color = mix(color, vec3(0.78, 0.91, 0.99), fres * 0.22);
    vec2 rel = p - uShip;
    vec2 fwd = uFwd;
    float along = dot(rel, -fwd);
    float side = abs(rel.x * fwd.y - rel.y * fwd.x);
    float wake = smoothstep(28.0, 1.2, along) * smoothstep(0.2, 4.0, along);
    wake *= smoothstep(5.0, 0.55, side);
    wake *= smoothstep(0.6, 3.0, uSpeed);
    color = mix(color, vec3(0.92, 0.97, 0.96), wake * 0.75);
    float dist = distance(uCam, vWorld);
    color *= mix(1.0, 0.92, smoothstep(120.0, 560.0, dist));
    float under = step(uCam.y, vWorld.y - 0.15);
    color = mix(color, vec3(0.01, 0.07, 0.08), under);
    gl_FragColor = vec4(color, 1.0);
  }
`;

const fallVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fallFragment = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    float thread = sin(vUv.x * 180.0 + uTime * 0.4) * 0.42;
    thread += sin(vUv.x * 420.0 + 1.7) * 0.22;
    thread += sin(vUv.x * 64.0 - uTime * 0.8) * 0.24;
    float flow = fract(vUv.y * 11.0 + uTime * 1.65 + thread * 0.08);
    float body = smoothstep(-0.2, 0.8, thread) * (0.28 + flow * 0.72);
    vec3 deep = vec3(0.10, 0.32, 0.55);
    vec3 mid = vec3(0.38, 0.68, 0.86);
    vec3 pale = vec3(0.78, 0.92, 0.98);
    vec3 glass = mix(deep, mid, smoothstep(0.0, 0.45, vUv.y));
    glass = mix(glass, pale, smoothstep(0.45, 0.92, vUv.y));
    vec3 foam = vec3(0.94, 0.98, 1.0);
    vec3 color = mix(glass, foam, clamp(body, 0.0, 1.0) * 0.72);
    float lip = smoothstep(0.9, 1.0, vUv.y);
    color = mix(color, vec3(0.9, 0.96, 1.0), lip * 0.45);
    float crash = smoothstep(0.22, 0.0, vUv.y);
    crash *= 0.65 + 0.35 * sin(vUv.x * 48.0 + uTime * 3.0);
    color = mix(color, vec3(0.9, 0.97, 1.0), crash);
    float alpha = (0.34 + body * 0.58) * smoothstep(0.0, 0.04, vUv.y);
    alpha = max(alpha, crash * 0.55);
    alpha = max(alpha, lip * 0.8);
    gl_FragColor = vec4(color, alpha);
  }
`;

const discVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const abyssFragment = /* glsl */ `
  varying vec2 vUv;
  void main() {
    float r = length(vUv - 0.5) * 2.0;
    vec3 color = mix(vec3(0.05, 0.08, 0.12), vec3(0.01, 0.015, 0.02), smoothstep(0.15, 1.0, r));
    gl_FragColor = vec4(color, 1.0);
  }
`;

const shelfFragment = /* glsl */ `
  varying vec2 vUv;
  void main() {
    float r = length(vUv - 0.5) * 2.0;
    vec3 color = mix(vec3(0.45, 0.72, 0.9), vec3(0.12, 0.36, 0.62), smoothstep(0.05, 0.95, r));
    gl_FragColor = vec4(color, 1.0);
  }
`;

const rockFragment = /* glsl */ `
  varying vec2 vUv;
  void main() {
    float grit = sin(vUv.x * 90.0) * 0.04 + sin(vUv.y * 18.0) * 0.03;
    vec3 low = vec3(0.28, 0.2, 0.15);
    vec3 high = vec3(0.55, 0.44, 0.34);
    vec3 color = mix(low, high, smoothstep(0.0, 1.0, vUv.y)) + grit;
    gl_FragColor = vec4(color, 1.0);
  }
`;

const ringFragment = /* glsl */ `
  varying vec2 vUv;
  uniform float uSoft;
  void main() {
    float across = smoothstep(0.0, 1.0, vUv.x);
    vec3 color = mix(vec3(0.72, 0.86, 0.94), vec3(1.0, 0.99, 0.97), across);
    float alpha = mix(0.15, uSoft, smoothstep(0.08, 0.55, vUv.y) * (1.0 - smoothstep(0.72, 1.0, vUv.y)));
    gl_FragColor = vec4(color, alpha);
  }
`;

const SPRAY = 72;
const OUTER_Y = 36;
const FALL_H = 36;

function RimSpray() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const geo = useMemo(() => new THREE.SphereGeometry(0.85, 5, 4), []);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        fog: false,
        toneMapped: false,
        vertexShader: /* glsl */ `
          varying vec3 vN;
          void main() {
            vN = normalize(normal);
            gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          varying vec3 vN;
          void main() {
            float lift = clamp(vN.y * 0.5 + 0.5, 0.0, 1.0);
            vec3 color = mix(vec3(0.62, 0.78, 0.86), vec3(0.96, 0.99, 1.0), lift);
            gl_FragColor = vec4(color, 0.28 + lift * 0.28);
          }
        `,
      }),
    [],
  );
  useFrame(({ clock }) => {
    const mesh = ref.current;
    if (!mesh) return;
    const t = clock.elapsedTime;
    const shipDist = Math.hypot(ship.x, ship.z);
    const near = Math.max(0, Math.min(1, (shipDist - (WORLD_R - 80)) / 72));
    const shipAng = Math.atan2(ship.z, ship.x);
    for (let i = 0; i < SPRAY; i++) {
      const clustered = i < 28 && near > 0.15;
      const ang = clustered
        ? shipAng + (i / 28 - 0.5) * (0.55 - near * 0.3)
        : (i / SPRAY) * Math.PI * 2;
      const fall = (t * (clustered ? 0.7 : 0.38) + i * 0.013) % 1;
      const flare = fall * fall;
      const r = WORLD_R + 0.8 + flare * (clustered ? 10 : 22);
      dummy.position.set(Math.cos(ang) * r, OUTER_Y - fall * (FALL_H - 2), Math.sin(ang) * r);
      const s = (clustered ? 1.15 : 0.7) + fall * 2.8;
      dummy.scale.set(s * 0.7, s * 1.8, s * 0.7);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={ref} args={[geo, mat, SPRAY]} frustumCulled={false} />;
}

export function Ocean() {
  const { camera } = useThree();
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uCam: { value: new THREE.Vector3() },
          uSun: { value: new THREE.Vector3(0.55, 0.72, 0.28).normalize() },
          uShip: { value: new THREE.Vector2() },
          uFwd: { value: new THREE.Vector2(0, -1) },
          uSpeed: { value: 0 },
          uRadius: { value: WORLD_R },
        },
        vertexShader,
        fragmentShader,
        toneMapped: false,
        fog: false,
        depthWrite: true,
        side: THREE.BackSide,
      }),
    [],
  );
  const falls = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 } },
        vertexShader: fallVertex,
        fragmentShader: fallFragment,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
        toneMapped: false,
      }),
    [],
  );
  const abyss = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: discVertex,
        fragmentShader: abyssFragment,
        toneMapped: false,
        fog: false,
      }),
    [],
  );
  const shelf = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: discVertex,
        fragmentShader: shelfFragment,
        toneMapped: false,
        fog: false,
      }),
    [],
  );
  const lip = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uSoft: { value: 0.82 } },
        vertexShader: fallVertex,
        fragmentShader: ringFragment,
        transparent: true,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      }),
    [],
  );
  const outer = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uRadius: { value: WORLD_R },
        },
        toneMapped: false,
        fog: false,
        vertexShader: /* glsl */ `
          varying vec3 vWorld;
          void main() {
            vec4 world = modelMatrix * vec4(position, 1.0);
            vWorld = world.xyz;
            gl_Position = projectionMatrix * viewMatrix * world;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform float uRadius;
          varying vec3 vWorld;
          void main() {
            float r = length(vWorld.xz);
            float lip = smoothstep(uRadius + 28.0, uRadius + 1.2, r);
            vec3 far = vec3(0.10, 0.34, 0.62);
            vec3 mid = vec3(0.28, 0.58, 0.82);
            vec3 crest = vec3(0.86, 0.95, 0.99);
            float span = clamp((r - uRadius) / (uRadius * 6.0), 0.0, 1.0);
            vec3 color = mix(mid, far, span);
            float shimmer = sin(vWorld.x * 0.018 + uTime * 0.28) * sin(vWorld.z * 0.015 - uTime * 0.21);
            color += vec3(0.05, 0.07, 0.06) * shimmer;
            color = mix(color, crest, lip * 0.85);
            gl_FragColor = vec4(color, 1.0);
          }
        `,
      }),
    [],
  );
  const mist = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uSoft: { value: 0.4 } },
        vertexShader: fallVertex,
        fragmentShader: ringFragment,
        transparent: true,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      }),
    [],
  );

  useFrame((state) => {
    const time = state.clock.elapsedTime;
    material.uniforms.uTime.value = time;
    falls.uniforms.uTime.value = time;
    outer.uniforms.uTime.value = time;
    material.uniforms.uCam.value.copy(camera.position);
    material.uniforms.uShip.value.set(ship.x, ship.z);
    material.uniforms.uFwd.value.set(ship.fx, ship.fz);
    material.uniforms.uSpeed.value = Math.abs(ship.speed);
    const followX = shot.active ? shot.x : ship.x;
    const followZ = shot.active ? shot.z : ship.z;
    const surface = waveHeight(followX, followZ, time);
    const inside = Math.hypot(camera.position.x, camera.position.z) < WORLD_R - 4;
    const under = inside && camera.position.y < surface - 0.35;
    const nextSide = under ? THREE.FrontSide : THREE.BackSide;
    if (material.side !== nextSide) material.side = nextSide;
    const fog = state.scene.fog;
    const horizon = under ? "#04181c" : "#3d7fe0";
    if (fog instanceof THREE.Fog) fog.color.set(horizon);
    const background = state.scene.background;
    if (background instanceof THREE.Color) background.set(under ? "#021014" : "#1d63d6");
  });

  const span = WORLD_R * 2;

  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[0, -70, 0]} material={abyss}>
        <circleGeometry args={[WORLD_R + 80, 48]} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, -14, 0]} material={shelf} renderOrder={-2}>
        <circleGeometry args={[WORLD_R - 6, 64]} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} material={material} frustumCulled={false} renderOrder={1}>
        <planeGeometry args={[span, span, 64, 64]} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, OUTER_Y, 0]} material={outer} renderOrder={0}>
        <ringGeometry args={[WORLD_R + 1.2, WORLD_R * 8, 128]} />
      </mesh>
      <mesh material={falls} position={[0, OUTER_Y * 0.5, 0]} renderOrder={3}>
        <cylinderGeometry args={[WORLD_R + 0.6, WORLD_R - 6, FALL_H, 96, 12, true]} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, 1.1, 0]} material={mist} renderOrder={3}>
        <ringGeometry args={[WORLD_R - 16, WORLD_R + 4, 96]} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, OUTER_Y + 0.15, 0]} material={lip} renderOrder={3}>
        <ringGeometry args={[WORLD_R + 0.4, WORLD_R + 14, 96]} />
      </mesh>
      <RimSpray />
    </group>
  );
}

```


# FILE src/components/helm/Stage.tsx

```tsx
import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { BallCollider, CuboidCollider, RigidBody, type RapierRigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { ship, shot, rounds, bombs, splashes, wreck } from "@/game/sim";
import { waveHeight } from "@/game/waves";
import { jetBodyGeometry, jetCanopyGeometry } from "@/components/helm/parts";

const eye = new THREE.Vector3();
const aim = new THREE.Vector3();
const quat = new THREE.Quaternion();
const flightLook = new THREE.Vector3();
const smoothLook = new THREE.Vector3();

const BUOYS: ReadonlyArray<readonly [number, number, number]> = [
  [11, 0.2, -34],
  [-9, 0.2, -50],
  [15, 0.2, -66],
];

function Buoy({ position }: { position: readonly [number, number, number] }) {
  const body = useRef<RapierRigidBody>(null);
  useFrame((state, delta) => {
    const rb = body.current;
    if (!rb) return;
    const dt = Math.min(delta, 0.05);
    const tr = rb.translation();
    const lv = rb.linvel();
    const water = waveHeight(tr.x, tr.z, state.clock.elapsedTime);
    const forceY = (water - 0.15 - tr.y) * 1400 - lv.y * 90;
    const forceX = (position[0] - tr.x) * 18 - lv.x * 14;
    const forceZ = (position[2] - tr.z) * 18 - lv.z * 14;
    rb.applyImpulse({ x: forceX * dt, y: forceY * dt, z: forceZ * dt }, true);
  });

  return (
    <RigidBody
      ref={body}
      position={[position[0], position[1], position[2]]}
      colliders={false}
      canSleep={false}
      linearDamping={0.2}
      angularDamping={0.6}
    >
      <BallCollider args={[0.85]} mass={40} friction={0.4} restitution={0.15} />
      <mesh>
        <sphereGeometry args={[0.85, 20, 16]} />
        <meshStandardMaterial color="#d5dde4" roughness={0.42} metalness={0.12} />
      </mesh>
      <mesh>
        <cylinderGeometry args={[0.86, 0.86, 0.18, 16]} />
        <meshStandardMaterial color="#2a333a" roughness={0.6} metalness={0.1} />
      </mesh>
      <mesh position={[0, 0.7, 0]}>
        <cylinderGeometry args={[0.05, 0.05, 1.15, 8]} />
        <meshStandardMaterial color="#2a333a" />
      </mesh>
    </RigidBody>
  );
}

function Pier() {
  return (
    <RigidBody type="fixed" colliders={false} position={[34, 0, -42]}>
      <CuboidCollider args={[2.2, 0.8, 16]} position={[0, 0.45, 0]} friction={0.6} />
      <mesh position={[0, 0.85, 0]}>
        <boxGeometry args={[4.2, 0.45, 32]} />
        <meshStandardMaterial color="#6d767e" roughness={0.92} metalness={0.04} />
      </mesh>
      {[-12, -4, 4, 12].map((z) => (
        <mesh key={z} position={[0, 0.15, z]}>
          <cylinderGeometry args={[0.28, 0.32, 1.6, 8]} />
          <meshStandardMaterial color="#4e575e" roughness={0.85} />
        </mesh>
      ))}
    </RigidBody>
  );
}

function Sky() {
  const mesh = useRef<THREE.Mesh>(null);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        toneMapped: false,
        fog: false,
        uniforms: { uTime: { value: 0 } },
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          varying vec3 vDir;
          float hash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
          }
          float noise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            float a = hash(i);
            float b = hash(i + vec2(1.0, 0.0));
            float c = hash(i + vec2(0.0, 1.0));
            float d = hash(i + vec2(1.0, 1.0));
            return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
          }
          float fbm(vec2 p) {
            float v = 0.0;
            float a = 0.52;
            for (int i = 0; i < 2; i++) {
              v += a * noise(p);
              p = p * 2.07 + vec2(1.7, 9.2);
              a *= 0.5;
            }
            return v;
          }
          void main() {
            vec3 dir = normalize(vDir);
            float h = dir.y;
            vec3 zenith = vec3(0.03, 0.16, 0.72);
            vec3 high = vec3(0.22, 0.52, 0.96);
            vec3 mid = vec3(0.55, 0.78, 0.98);
            vec3 horizon = vec3(1.0, 0.62, 0.28);
            vec3 under = vec3(0.015, 0.01, 0.03);
            float up = max(h, 0.0);
            vec3 color = mix(horizon, mid, smoothstep(0.0, 0.045, up));
            color = mix(color, high, smoothstep(0.04, 0.28, up));
            color = mix(color, zenith, smoothstep(0.22, 0.85, up));
            color = mix(color, under, smoothstep(0.0, -0.22, h));
            vec3 sun = normalize(vec3(0.38, 0.55, 0.18));
            float sunDot = max(dot(dir, sun), 0.0);
            color += vec3(1.0, 0.97, 0.85) * pow(sunDot, 640.0);
            color += vec3(1.0, 0.78, 0.32) * pow(sunDot, 18.0) * 0.55;
            color += vec3(1.0, 0.55, 0.22) * pow(sunDot, 4.0) * 0.12;
            float shafts = pow(sunDot, 6.0) * (0.55 + 0.45 * sin(atan(dir.x, dir.z) * 22.0 + uTime * 0.12));
            color += vec3(1.0, 0.86, 0.55) * shafts * 0.07 * smoothstep(0.0, 0.18, up);
            if (h > 0.012) {
              vec2 sky = dir.xz / max(h, 0.05);
              sky.x += uTime * 0.012;
              float cum = fbm(sky * 0.18);
              float puff = smoothstep(0.56, 0.82, cum);
              float belly = fbm(sky * 0.42 + 3.0);
              vec3 cloudCol = mix(vec3(0.62, 0.68, 0.78), vec3(1.0, 0.99, 0.97), smoothstep(0.35, 0.75, belly));
              puff *= smoothstep(0.012, 0.16, h);
              color = mix(color, cloudCol, puff * 0.92);
              float cir = fbm(vec2(sky.x * 1.8 + sky.y * 0.12, sky.y * 0.35 - uTime * 0.02));
              float wisp = smoothstep(0.58, 0.66, cir) * (1.0 - smoothstep(0.66, 0.78, cir));
              wisp *= smoothstep(0.12, 0.4, h) * (1.0 - puff);
              color = mix(color, vec3(0.96, 0.97, 1.0), wisp * 0.55);
            }
            gl_FragColor = vec4(color, 1.0);
          }
        `,
      }),
    [],
  );
  useFrame(({ camera, clock }) => {
    const sky = mesh.current;
    if (!sky) return;
    sky.position.copy(camera.position);
    material.uniforms.uTime.value = clock.elapsedTime;
  });
  return (
    <mesh ref={mesh} material={material} frustumCulled={false} renderOrder={-1}>
      <sphereGeometry args={[900, 24, 16]} />
    </mesh>
  );
}

function Sun() {
  const light = useRef<THREE.DirectionalLight>(null);
  useFrame(() => {
    const sun = light.current;
    if (!sun) return;
    sun.position.set(ship.x + 48, 72, ship.z + 28);
    sun.target.position.set(ship.x, ship.y, ship.z);
    sun.target.updateMatrixWorld();
  });
  return <directionalLight ref={light} intensity={1.45} color="#f4f7f8" />;
}

function Clouds() {
  const group = useRef<THREE.Group>(null);
  useFrame(({ camera }) => {
    group.current?.position.set(camera.position.x, 0, camera.position.z);
  });
  const puffs: ReadonlyArray<readonly [number, number, number, number]> = [
    [-80, 62, -40, 30],
    [70, 70, 30, 34],
    [-28, 84, 90, 22],
    [100, 58, -70, 38],
    [12, 92, -120, 18],
    [-120, 66, 50, 28],
    [40, 54, 130, 26],
    [-46, 100, -96, 16],
  ];
  return (
    <group ref={group}>
      {puffs.map(([x, y, z, scale]) => (
        <mesh key={`${x}-${z}`} position={[x, y, z]} scale={[scale, scale * 0.32, scale * 0.72]}>
          <sphereGeometry args={[1, 14, 10]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.62} depthWrite={false} fog={false} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

export function ChaseRig() {
  const { camera } = useThree();
  const armed = useRef(false);
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    quat.set(ship.qx, ship.qy, ship.qz, ship.qw);
    let fov = ship.bridge ? 52 : 40;
    if (shot.active) {
      eye.set(
        shot.x - shot.nx * 7.2,
        shot.y - shot.ny * 7.2 + 1.8,
        shot.z - shot.nz * 7.2,
      );
      aim.set(shot.x + shot.nx * 18, shot.y + shot.ny * 18, shot.z + shot.nz * 18);
      fov = 58;
    } else if (ship.bridge) {
      eye.set(2.05, 2.55, 2.4).applyQuaternion(quat);
      eye.x += ship.x;
      eye.y += ship.y;
      eye.z += ship.z;
      aim.set(0.2, 1.3, -24).applyQuaternion(quat);
      aim.x += ship.x;
      aim.y += ship.y;
      aim.z += ship.z;
    } else {
      const surface = wreck.sinking && wreck.age >= 2.6 ? 1.6 : ship.y;
      eye.set(ship.x - ship.fx * 64, surface + 22, ship.z - ship.fz * 64);
      aim.set(ship.x + ship.fx * 8, surface + 1.2, ship.z + ship.fz * 8);
    }
    const gap = camera.position.distanceTo(eye);
    const blend = !armed.current || gap > 90 ? 1 : 1 - Math.exp(-3.2 * dt);
    camera.position.lerp(eye, blend);
    if (blend === 1) smoothLook.copy(aim);
    else smoothLook.lerp(aim, blend);
    camera.lookAt(smoothLook);
    armed.current = true;
    if (camera instanceof THREE.PerspectiveCamera && Math.abs(camera.fov - fov) > 0.05) {
      camera.fov += (fov - camera.fov) * blend;
      camera.updateProjectionMatrix();
    }
  });
  return null;
}

export function Flyer() {
  const body = useRef<THREE.Mesh>(null);
  const canopy = useRef<THREE.Mesh>(null);
  const geometry = useMemo(() => jetBodyGeometry(), []);
  const glass = useMemo(() => jetCanopyGeometry(), []);
  useEffect(() => {
    return () => {
      geometry.dispose();
      glass.dispose();
    };
  }, [geometry, glass]);
  useFrame(() => {
    const mesh = body.current;
    const top = canopy.current;
    if (!mesh || !top) return;
    const show = shot.active;
    mesh.visible = show;
    top.visible = show;
    if (!show) return;
    mesh.position.set(shot.x, shot.y, shot.z);
    top.position.set(shot.x, shot.y, shot.z);
    flightLook.set(shot.x - shot.nx, shot.y - shot.ny, shot.z - shot.nz);
    mesh.lookAt(flightLook);
    mesh.rotateZ(shot.roll);
    top.quaternion.copy(mesh.quaternion);
  });
  return (
    <>
      <mesh ref={body} geometry={geometry} visible={false}>
        <meshStandardMaterial color="#4e5962" roughness={0.48} metalness={0.22} />
      </mesh>
      <mesh ref={canopy} geometry={glass} visible={false}>
        <meshStandardMaterial color="#8eafbc" roughness={0.18} metalness={0.55} />
      </mesh>
    </>
  );
}

function Ordnance() {
  const roundRefs = useRef<Array<THREE.Mesh | null>>([]);
  const bombRefs = useRef<Array<THREE.Mesh | null>>([]);
  const ringRefs = useRef<Array<THREE.Mesh | null>>([]);
  const rings = useMemo(
    () =>
      splashes.map(
        () =>
          new THREE.MeshBasicMaterial({
            color: "#e7eef2",
            transparent: true,
            opacity: 0.5,
            depthWrite: false,
            toneMapped: false,
          }),
      ),
    [],
  );
  useEffect(() => {
    return () => {
      for (const material of rings) material.dispose();
    };
  }, [rings]);
  useFrame(() => {
    rounds.forEach((round, index) => {
      const mesh = roundRefs.current[index];
      if (!mesh) return;
      mesh.visible = round.live;
      if (!round.live) return;
      mesh.position.set(round.x, round.y, round.z);
      mesh.lookAt(round.x + round.vx, round.y + round.vy, round.z + round.vz);
    });
    bombs.forEach((bomb, index) => {
      const mesh = bombRefs.current[index];
      if (!mesh) return;
      mesh.visible = bomb.live;
      if (!bomb.live) return;
      mesh.position.set(bomb.x, bomb.y, bomb.z);
    });
    splashes.forEach((splash, index) => {
      const mesh = ringRefs.current[index];
      const material = rings[index];
      if (!mesh || !material) return;
      mesh.visible = splash.live;
      if (!splash.live) return;
      const k = 1 - splash.life / Math.max(0.001, splash.max);
      mesh.position.set(splash.x, splash.y + 0.2, splash.z);
      mesh.scale.setScalar(1.2 + k * (splash.max > 0.8 ? 14 : 5));
      material.opacity = (1 - k) * 0.55;
    });
  });
  return (
    <>
      {rounds.map((_, index) => (
        <mesh
          key={`round-${index}`}
          ref={(node) => {
            roundRefs.current[index] = node;
          }}
          visible={false}
        >
          <boxGeometry args={[0.4, 0.4, 3.6]} />
          <meshBasicMaterial color="#1c2428" toneMapped={false} />
        </mesh>
      ))}
      {bombs.map((_, index) => (
        <mesh
          key={`bomb-${index}`}
          ref={(node) => {
            bombRefs.current[index] = node;
          }}
          visible={false}
        >
          <sphereGeometry args={[0.55, 12, 10]} />
          <meshBasicMaterial color="#1c2428" toneMapped={false} />
        </mesh>
      ))}
      {splashes.map((_, index) => (
        <mesh
          key={`splash-${index}`}
          ref={(node) => {
            ringRefs.current[index] = node;
          }}
          visible={false}
          rotation-x={-Math.PI / 2}
          material={rings[index]}
        >
          <ringGeometry args={[0.45, 0.7, 20]} />
        </mesh>
      ))}
    </>
  );
}

const FIRE_SPOTS: ReadonlyArray<readonly [number, number, number]> = [
  [-2.2, 0.7, -7.5],
  [1.4, 0.55, -1.2],
  [3.7, 2.1, 5.8],
  [-0.8, 0.6, 8.4],
  [2.1, 0.5, 11.2],
];

export function HullFire({ read }: { read: () => number }) {
  const smoke = useRef<Array<THREE.Mesh | null>>([]);
  const flame = useRef<Array<THREE.Mesh | null>>([]);
  useFrame(({ clock }) => {
    const level = read();
    const time = clock.elapsedTime;
    const heavy = level >= 2;
    FIRE_SPOTS.forEach((spot, index) => {
      const puff = smoke.current[index];
      if (puff) {
        puff.visible = level > 0;
        const rise = ((time * (heavy ? 0.7 : 0.35) + index * 0.37) % 1);
        const scale = (heavy ? 1.15 : 0.55) * (0.7 + rise);
        puff.scale.setScalar(scale);
        puff.position.set(spot[0], spot[1] + rise * (heavy ? 3.2 : 1.4), spot[2]);
        const material = puff.material;
        if (material instanceof THREE.MeshBasicMaterial) material.opacity = heavy ? 0.42 : 0.22;
      }
      const fire = flame.current[index];
      if (!fire || index > 2) return;
      fire.visible = heavy;
      const flick = 0.55 + Math.sin(time * 16 + index * 2.1) * 0.28;
      fire.scale.set(flick, 0.8 + flick, flick);
      fire.position.set(spot[0], spot[1] + 0.35, spot[2]);
    });
  });
  return (
    <group>
      {FIRE_SPOTS.map((spot, index) => (
        <mesh
          key={`smoke-${index}`}
          ref={(node) => {
            smoke.current[index] = node;
          }}
          position={spot}
          visible={false}
        >
          <sphereGeometry args={[0.7, 6, 5]} />
          <meshBasicMaterial color="#5c6368" transparent opacity={0.3} depthWrite={false} toneMapped={false} />
        </mesh>
      ))}
      {FIRE_SPOTS.slice(0, 3).map((spot, index) => (
        <mesh
          key={`flame-${index}`}
          ref={(node) => {
            flame.current[index] = node;
          }}
          position={[spot[0], spot[1] + 0.3, spot[2]]}
          visible={false}
        >
          <coneGeometry args={[0.28, 0.9, 6]} />
          <meshBasicMaterial color="#e25822" transparent opacity={0.85} depthWrite={false} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

const barWorld = new THREE.Vector3();

export function HullBar({ read, y = 6.6 }: { read: () => number; y?: number }) {
  const group = useRef<THREE.Group>(null);
  const fill = useRef<THREE.Mesh>(null);
  const mat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: "#3dbe6e",
        toneMapped: false,
        depthWrite: false,
      }),
    [],
  );
  useEffect(() => () => mat.dispose(), [mat]);
  useFrame(({ camera }) => {
    const node = group.current;
    const bar = fill.current;
    if (!node || !bar) return;
    const ratio = Math.max(0, Math.min(1, read()));
    const span = Math.max(0.04, ratio);
    bar.scale.x = span;
    bar.position.x = -1.5 * (1 - span);
    mat.color.set(ratio > 0.55 ? "#3dbe6e" : ratio > 0.28 ? "#e2b23a" : "#d4534a");
    node.getWorldPosition(barWorld);
    node.lookAt(camera.position.x, barWorld.y, camera.position.z);
  });
  return (
    <group ref={group} position={[0, y, 1.2]}>
      <mesh>
        <planeGeometry args={[3.2, 0.32]} />
        <meshBasicMaterial
          color="#0c1216"
          transparent
          opacity={0.88}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh ref={fill} position={[0, 0, 0.02]}>
        <planeGeometry args={[3, 0.16]} />
        <primitive object={mat} attach="material" />
      </mesh>
    </group>
  );
}

export function Seascape() {
  return (
    <>
      <Sky />
      <Sun />
      <hemisphereLight args={["#8eb6ff", "#0c3a30", 0.7]} />
      <ambientLight intensity={0.22} color="#d7e4f8" />
      <Clouds />
      <Pier />
      {BUOYS.map((position) => (
        <Buoy key={`${position[0]}-${position[2]}`} position={position} />
      ))}
      <Flyer />
      <Ordnance />
    </>
  );
}

```


# FILE src/components/helm/parts.ts

```ts
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import * as THREE from "three";

function cyl(
  radiusTop: number,
  radiusBottom: number,
  height: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  rz = 0,
) {
  const geometry = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, 10);
  if (rx) geometry.rotateX(rx);
  if (rz) geometry.rotateZ(rz);
  geometry.translate(x, y, z);
  return geometry;
}
function box(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  ry = 0,
) {
  const geometry = new THREE.BoxGeometry(w, h, d);
  if (ry) geometry.rotateY(ry);
  geometry.translate(x, y, z);
  return geometry;
}

function merge(parts: THREE.BufferGeometry[]) {
  const geometry = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  if (!geometry) throw new Error("Carrier geometry failed to merge");
  return geometry;
}

function bowWedge() {
  const geometry = new THREE.BoxGeometry(6.6, 2.35, 6.4, 1, 1, 8);
  const position = geometry.attributes.position;
  if (!position) return geometry;
  for (let i = 0; i < position.count; i++) {
    const z = position.getZ(i);
    const t = (z + 3.2) / 6.4;
    const scale = 0.04 + 0.96 * t * t;
    position.setX(i, position.getX(i) * scale);
    const y = position.getY(i);
    position.setY(i, y * (0.22 + 0.78 * t) - (1 - t) * 0.62);
  }
  geometry.computeVertexNormals();
  geometry.translate(0, -1.55, -12.5);
  return geometry;
}

function paintDeck(context: CanvasRenderingContext2D, w: number, h: number, hull = "91") {
  context.fillStyle = "#5c6770";
  context.fillRect(0, 0, w, h);
  for (let i = 0; i < 2200; i++) {
    const shade = 78 + Math.random() * 28;
    context.fillStyle = `rgb(${shade}, ${shade + 4}, ${shade + 8})`;
    context.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }
  context.strokeStyle = "#e7eef2";
  context.lineWidth = 10;
  context.strokeRect(18, 18, w - 36, h - 36);
  context.strokeStyle = "#f3f6f8";
  context.lineWidth = 6;
  context.setLineDash([34, 26]);
  context.beginPath();
  context.moveTo(w / 2, 40);
  context.lineTo(w / 2, h - 40);
  context.stroke();
  context.setLineDash([]);
  context.strokeStyle = "#d5dde3";
  context.lineWidth = 5;
  context.beginPath();
  context.moveTo(w * 0.16, h * 0.7);
  context.lineTo(w * 0.4, h * 0.3);
  context.moveTo(w * 0.32, h * 0.76);
  context.lineTo(w * 0.58, h * 0.32);
  context.stroke();
  context.strokeStyle = "#232a30";
  context.lineWidth = 16;
  context.lineCap = "butt";
  context.beginPath();
  context.moveTo(w * 0.33, h * 0.05);
  context.lineTo(w * 0.33, h * 0.4);
  context.moveTo(w * 0.67, h * 0.05);
  context.lineTo(w * 0.67, h * 0.4);
  context.stroke();
  context.fillStyle = "#141a1e";
  context.fillRect(w * 0.22, h * 0.72, w * 0.56, h * 0.2);
  context.fillRect(w * 0.28, h * 0.06, w * 0.44, h * 0.14);
  context.fillStyle = "#f4f7f8";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = "700 168px Arial, sans-serif";
  context.fillText(hull, w / 2, h * 0.82);
  context.font = "700 92px Arial, sans-serif";
  context.fillText(hull, w / 2, h * 0.13);
}

function paintStern(
  context: CanvasRenderingContext2D,
  w: number,
  h: number,
  name = "KEELWAKE",
  hull = "91",
) {
  context.fillStyle = "#1b252b";
  context.fillRect(0, 0, w, h);
  context.fillStyle = "#e8eef2";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = "600 68px Arial, sans-serif";
  context.fillText(name, w / 2, h * 0.4);
  context.font = "500 36px Arial, sans-serif";
  context.fillText(hull, w / 2, h * 0.72);
}

function canvasTexture(
  width: number,
  height: number,
  paint: (context: CanvasRenderingContext2D, w: number, h: number) => void,
) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D unavailable");
  paint(context, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

export function jetBodyGeometry() {
  const nose = new THREE.ConeGeometry(0.11, 0.42, 8);
  nose.rotateX(Math.PI / 2);
  nose.translate(0, 0.02, -0.95);
  return merge([
    box(0.22, 0.16, 1.25, 0, 0.02, -0.15),
    nose,
    box(1.45, 0.035, 0.42, 0, 0.01, -0.08),
    box(0.58, 0.03, 0.2, 0, 0.04, 0.48),
    box(0.045, 0.28, 0.22, 0, 0.18, 0.46),
  ]);
}

export function jetCanopyGeometry() {
  return box(0.14, 0.09, 0.28, 0, 0.14, -0.28);
}

export const JET_SPOTS: ReadonlyArray<readonly [number, number, number]> = [
  [-2.7, 0.28, -12.2],
  [-2.7, 0.28, -10.2],
  [-2.7, 0.28, -8.2],
  [-1.15, 0.28, -11.2],
  [-1.15, 0.28, -9.2],
  [1.15, 0.28, -12.2],
  [1.15, 0.28, -10.2],
  [1.15, 0.28, -8.2],
];

export function buildCarrier(mark?: { hull?: string; name?: string; stripe?: string }) {
  const hullNo = mark?.hull ?? "91";
  const name = mark?.name ?? "KEELWAKE";
  const bulb = new THREE.SphereGeometry(0.85, 12, 10);
  bulb.scale(1, 0.72, 1.35);
  bulb.translate(0, -2.05, -15.2);
  const hull = merge([
    box(6.6, 2.55, 26.2, 0, -1.38, 0.7),
    bowWedge(),
    box(5.4, 2.15, 3.4, 0, -1.55, 13.55),
    box(4.2, 1.7, 1.8, 0, -1.7, 15.15),
    box(1.3, 0.7, 1.6, 0, -2.15, -14.6),
    box(0.35, 0.45, 16, 0, -2.72, 0.2),
    bulb,
    box(7.4, 0.35, 22, 0, -0.15, 1.2),
    box(0.22, 0.55, 18, -3.15, -2.35, 1),
    box(0.22, 0.55, 18, 3.15, -2.35, 1),
  ]);

  const deck = new THREE.PlaneGeometry(10.05, 31.4);
  deck.rotateX(-Math.PI / 2);

  const stern = new THREE.PlaneGeometry(4.4, 1.35);

  const steelParts: THREE.BufferGeometry[] = [
    box(10.2, 0.28, 32, 0, 0.02, 0.15),
    box(3.6, 0.22, 16, -3.3, 0.05, 2.4, -0.09),
    box(2.1, 2.15, 7.4, 3.85, 1.22, 5.4),
    box(1.7, 1.15, 4.2, 3.85, 2.55, 6.2),
    box(1.35, 0.7, 2.4, 3.85, 3.35, 6.55),
    box(0.16, 2.6, 0.16, 3.9, 4.55, 6.7),
    box(2.2, 0.06, 0.08, 3.9, 5.7, 6.7),
    box(0.08, 0.06, 1.4, 3.9, 5.15, 6.7),
    box(0.08, 1.35, 1.05, 4.7, 3.15, 5.4),
    cyl(0.22, 0.28, 1.15, 4.15, 3.55, 7.55),
    cyl(0.55, 0.55, 0.08, 3.35, 4.95, 4.7, Math.PI / 2.4),
    cyl(0.42, 0.42, 0.07, 4.35, 4.15, 4.15, Math.PI / 2),
    box(0.85, 0.08, 0.85, 3.45, 5.05, 5.35),
  ];

  const radome = new THREE.SphereGeometry(0.42, 14, 10);
  radome.translate(3.45, 5.28, 5.35);
  steelParts.push(radome);

  for (const [x, y, z] of [
    [-4.7, 0.32, -13.2],
    [4.7, 0.32, -13.2],
    [-4.7, 0.32, 13.4],
    [4.15, 0.32, 11.2],
    [-4.55, 0.32, 2.2],
    [4.55, 0.32, -2.4],
  ] as const) {
    steelParts.push(cyl(0.22, 0.26, 0.32, x, y, z));
    steelParts.push(box(0.08, 0.08, 0.55, x, y + 0.18, z - 0.2));
  }

  for (let i = 0; i < 4; i++) {
    steelParts.push(cyl(0.03, 0.03, 7.6, -0.4, 0.24, 0.4 + i * 1.25, 0, Math.PI / 2));
  }

  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      steelParts.push(box(0.62, 0.38, 1.25, side * 3.55, -0.55, -6.5 + i * 2.7));
    }
    for (let i = 0; i < 8; i++) {
      steelParts.push(box(0.08, 0.28, 0.08, side * 5.05, 0.28, -12 + i * 3.2));
    }
    steelParts.push(box(0.55, 0.42, 1.4, side * 3.7, -0.35, 12.2));
  }

  steelParts.push(
    box(0.08, 0.7, 1.3, -1.6, 0.5, -11.4),
    box(0.08, 0.7, 1.3, 1.6, 0.5, -11.4),
    box(1.15, 0.12, 2.4, -1.55, 0.22, 4.2),
    box(1.15, 0.12, 2.4, 0.2, 0.22, -6.4),
    box(0.42, 0.32, 1.7, -3.15, 0.48, 11.4),
    box(0.16, 0.24, 0.75, -3.15, 0.66, 12.2),
    box(1.9, 0.035, 0.16, -3.15, 0.82, 11.35),
    cyl(0.12, 0.16, 0.9, -2.4, -1.7, -13.4, Math.PI / 2),
    cyl(0.12, 0.16, 0.9, 2.4, -1.7, -13.4, Math.PI / 2),
  );

  const steel = merge(steelParts);

  const darkParts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    for (const z of [-6.2, -2.2, 1.6, 5.4, 9.2]) {
      darkParts.push(box(0.16, 0.85, 1.55, side * 3.32, -1.45, z));
    }
  }
  darkParts.push(
    box(1.55, 0.55, 2.2, 3.55, 1.55, 4.15),
    box(1.2, 0.28, 1.6, 3.7, 2.55, 5.35),
    box(2.2, 0.04, 3.6, -1.5, 0.2, 4.2),
    box(2.2, 0.04, 3.6, 0.15, 0.2, -6.4),
  );
  const dark = merge(darkParts);

  const stripe = box(6.85, 0.07, 22, 0, -1.6, 0.8);

function shade(material: THREE.MeshStandardMaterial) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vShade;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvShade = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vShade;")
      .replace(
        "#include <color_fragment>",
        "#include <color_fragment>\nfloat lift = clamp(vShade.y * 0.09 + 0.52, 0.0, 1.0);\ndiffuseColor.rgb *= mix(vec3(0.84, 0.9, 0.96), vec3(1.08, 1.04, 1.0), lift);",
      );
  };
  return material;
}

const deckTex = canvasTexture(512, 1024, (context, w, h) => paintDeck(context, w, h, hullNo));
  const sternTex = canvasTexture(512, 256, (context, w, h) => paintStern(context, w, h, name, hullNo));

  const hullMat = shade(new THREE.MeshStandardMaterial({
    color: "#243038",
    roughness: 0.62,
    metalness: 0.28,
  }));
  const deckMat = shade(new THREE.MeshStandardMaterial({
    map: deckTex,
    roughness: 0.88,
    metalness: 0.04,
  }));
  const sternMat = shade(new THREE.MeshStandardMaterial({
    map: sternTex,
    roughness: 0.7,
    metalness: 0.12,
  }));
  const steelMat = shade(new THREE.MeshStandardMaterial({
    color: "#3c474f",
    roughness: 0.55,
    metalness: 0.34,
  }));
  const darkMat = shade(new THREE.MeshStandardMaterial({
    color: "#12171b",
    roughness: 0.8,
    metalness: 0.05,
  }));
  const stripeMat = shade(new THREE.MeshStandardMaterial({
    color: mark?.stripe ?? "#d7dde4",
    roughness: 0.45,
    metalness: 0.08,
  }));
  const jetMat = shade(new THREE.MeshStandardMaterial({
    color: "#4e5962",
    roughness: 0.48,
    metalness: 0.22,
  }));
  const canopyMat = shade(new THREE.MeshStandardMaterial({
    color: "#8eafbc",
    roughness: 0.18,
    metalness: 0.55,
  }));

  return {
    hull,
    deck,
    stern,
    steel,
    dark,
    stripe,
    jetBody: jetBodyGeometry(),
    jetCanopy: jetCanopyGeometry(),
    textures: [deckTex, sternTex],
    materials: {
      hullMat,
      deckMat,
      sternMat,
      steelMat,
      darkMat,
      stripeMat,
      jetMat,
      canopyMat,
    },
  };
}

```


# FILE src/styles.css

```css
@import "tailwindcss";
@import "@fontsource/barlow/latin-400.css";
@import "@fontsource/barlow/latin-500.css";
@import "@fontsource/barlow/latin-600.css";
@import "@fontsource/barlow-condensed/latin-600.css";

@theme {
  --color-bg: #07080c;
  --color-elevated: #12151c;
  --color-fg: #e8eaed;
  --color-muted: #9aa3ad;
  --color-subtle: #6e7781;
  --color-accent: #d7dde4;
  --color-accent-fg: #121417;
  --color-border: #2a3140;
  --font-display: "Barlow Condensed", "Avenir Next Condensed", sans-serif;
  --font-sans: "Barlow", "Avenir Next", system-ui, sans-serif;
}

:root {
  --text-display: clamp(2.6rem, 1.6rem + 2.4vw, 3.6rem);
  --radius-panel: 18px;
  --radius-control: 6px;
  --shadow-panel: 0 18px 40px color-mix(in oklab, #000 45%, transparent);
}

@layer base {
  button:not(:disabled),
  [role="button"]:not(:disabled) {
    cursor: pointer;
  }

  html,
  body {
    height: 100%;
    margin: 0;
    background: var(--color-bg);
    color: var(--color-fg);
    font-family: var(--font-sans);
    overscroll-behavior: none;
  }

  button:focus-visible,
  input:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
}

.stage {
  position: fixed;
  inset: 0;
  overflow: hidden;
  background: var(--color-bg);
  touch-action: none;
  user-select: none;
  outline: none;
}

.arena {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
  touch-action: none;
}

.vignette {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: radial-gradient(
    ellipse at center,
    transparent 45%,
    color-mix(in oklab, var(--color-bg) 50%, transparent) 100%
  );
}

.overlay {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 5;
}

.overlay .panel,
.overlay .panel *,
.overlay .boost,
.overlay .hue,
.overlay .field {
  pointer-events: auto;
}

.scrim {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  overflow: auto;
  padding: 16px;
  padding-bottom: calc(16px + env(safe-area-inset-bottom));
}

.panel {
  width: min(26rem, 100%);
  background: var(--color-elevated);
  color: var(--color-fg);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-panel);
  padding: 16px;
  box-shadow: var(--shadow-panel);
  animation: rise 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

.kicker {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--color-muted);
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.title {
  margin: 8px 0 0;
  font-family: var(--font-display);
  font-size: var(--text-display);
  font-weight: 600;
  letter-spacing: -0.03em;
  line-height: 0.92;
}

.lede {
  margin: 12px 0 0;
  color: var(--color-muted);
  font-size: 0.95rem;
  line-height: 1.5;
}

.field-label {
  display: block;
  margin-top: 16px;
  color: var(--color-muted);
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.field {
  box-sizing: border-box;
  width: 100%;
  min-height: 48px;
  margin-top: 8px;
  border-radius: var(--radius-control);
  border: 1px solid var(--color-border);
  background: var(--color-bg);
  color: var(--color-fg);
  padding: 0 12px;
  font: inherit;
}

.hues {
  display: flex;
  gap: 8px;
  margin-top: 12px;
}

.hue {
  width: 36px;
  height: 36px;
  border-radius: 999px;
  border: 2px solid transparent;
  padding: 0;
}

.hue-on {
  border-color: var(--color-fg);
}

.hue[data-hue="68"] { background: hsl(68 78% 54%); }
.hue[data-hue="152"] { background: hsl(152 62% 46%); }
.hue[data-hue="198"] { background: hsl(198 70% 52%); }
.hue[data-hue="28"] { background: hsl(28 78% 54%); }
.hue[data-hue="320"] { background: hsl(320 62% 58%); }
.hue[data-hue="48"] { background: hsl(48 80% 56%); }

.key-list {
  margin: 16px 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 8px;
  font-size: 0.875rem;
}

.key-list span {
  display: inline-block;
  min-width: 3.2rem;
  margin-right: 8px;
  color: var(--color-fg);
  font-weight: 600;
}

.btn {
  border-radius: var(--radius-control);
  min-height: 48px;
  padding: 0 16px;
  font: inherit;
  font-weight: 600;
}

.btn:active {
  transform: scale(0.98);
}

.btn-primary {
  width: 100%;
  margin-top: 14px;
  border: 0;
  background: var(--color-accent);
  color: var(--color-accent-fg);
  min-height: 52px;
  font-size: 1.05rem;
}

.btn-ghost {
  border: 1px solid var(--color-border);
  background: var(--color-elevated);
  color: var(--color-fg);
}

a.btn {
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  text-decoration: none;
}

.play-btn {
  margin-top: 16px;
}

.hud {
  position: absolute;
  top: 16px;
  left: 16px;
  width: min(11rem, calc(100% - 32px));
  padding: 12px;
  border: 1px solid var(--color-border);
  border-radius: 16px;
  background: color-mix(in oklab, var(--color-elevated) 88%, transparent);
}

.readout {
  margin: 4px 0 0;
  font-family: var(--font-display);
  font-size: 2.6rem;
  font-weight: 600;
  letter-spacing: -0.03em;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}

.unit,
.meta {
  margin: 4px 0 0;
  color: var(--color-muted);
  font-size: 0.8125rem;
  font-variant-numeric: tabular-nums;
}

.panel .meta {
  margin: 0 0 12px;
}

.board {
  position: absolute;
  top: 16px;
  right: 16px;
  width: min(11rem, calc(100% - 32px));
  margin: 0;
  padding: 10px 12px;
  list-style: none;
  border: 1px solid var(--color-border);
  border-radius: 16px;
  background: color-mix(in oklab, var(--color-elevated) 88%, transparent);
  font-size: 0.8125rem;
  font-variant-numeric: tabular-nums;
}

.board li {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 2px 8px;
  padding: 4px 0;
  color: var(--color-muted);
}

.board-you {
  color: var(--color-accent);
}

.board-track {
  grid-column: 1 / -1;
  height: 3px;
  border-radius: 999px;
  background: color-mix(in oklab, var(--color-fg) 12%, transparent);
  overflow: hidden;
}

.board-track span {
  display: block;
  height: 100%;
  width: 100%;
  transform-origin: left center;
  background: #3dbe6e;
}

.hull {
  margin-top: 10px;
  height: 6px;
  border-radius: 999px;
  background: color-mix(in oklab, var(--color-fg) 12%, transparent);
  overflow: hidden;
}

.hull-fill {
  display: block;
  height: 100%;
  width: 100%;
  transform-origin: left center;
  background: #3dbe6e;
}

.hint {
  position: absolute;
  left: 16px;
  right: 16px;
  bottom: 16px;
  margin: 0;
  text-align: center;
  color: var(--color-fg);
  font-size: 0.8125rem;
  text-shadow: 0 1px 2px color-mix(in oklab, #000 55%, transparent);
}

.boost {
  display: none;
}

@media (min-width: 800px) {
  .scrim {
    padding: 24px;
  }
}

@media (pointer: coarse), (max-width: 800px) {
  .hint {
    display: none;
  }

  .boost {
    pointer-events: auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    position: absolute;
    right: 16px;
    bottom: calc(16px + env(safe-area-inset-bottom));
    min-width: 88px;
    min-height: 56px;
    border: 1px solid var(--color-border);
    border-radius: 999px;
    background: var(--color-accent);
    color: var(--color-accent-fg);
  }
}

@keyframes rise {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .panel {
    animation: none;
  }
}

.helm {
  background-color: #071820;
  background-image: linear-gradient(#123a96 0 34%, #f08a32 34% 40%, #042e34 40%);
}

.helm .webgl,
.helm canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
}

.helm .hud {
  width: min(16rem, calc(100% - 32px));
}

.murk {
  --color-accent: #d6f25a;
  --color-accent-fg: #14160a;
}

.meter {
  margin-top: 12px;
  height: 4px;
  border-radius: 999px;
  background: color-mix(in oklab, var(--color-fg) 12%, transparent);
  overflow: hidden;
}

.meter-fill {
  display: block;
  height: 100%;
  width: 100%;
  transform-origin: left center;
  background: var(--color-accent);
}

.rudder {
  position: relative;
  margin-top: 12px;
  height: 28px;
}

.rudder::before {
  content: "";
  position: absolute;
  left: 50%;
  top: 4px;
  width: 1px;
  height: 20px;
  background: var(--color-border);
}

.needle {
  position: absolute;
  left: 50%;
  top: 6px;
  width: 2px;
  height: 18px;
  margin-left: -1px;
  background: var(--color-accent);
  transform-origin: center bottom;
}

.hud-actions {
  pointer-events: auto;
  display: flex;
  gap: 8px;
  margin-top: 12px;
}

.hud-actions .btn {
  flex: 1;
  min-height: 44px;
}

.legend {
  position: absolute;
  left: 16px;
  right: 16px;
  bottom: 16px;
  margin: 0;
  color: var(--color-fg);
  font-size: 0.8125rem;
  text-align: center;
  text-shadow: 0 1px 2px color-mix(in oklab, #000 45%, transparent);
}

.legend-inline {
  position: static;
  margin-top: 16px;
}

.sink-card {
  position: absolute;
  left: 50%;
  top: 16%;
  transform: translateX(-50%);
  width: min(280px, calc(100% - 32px));
  pointer-events: none;
  z-index: 6;
}

.sink-time,
.sink-kills {
  font-size: 1.15rem;
}

.sink-kills {
  padding-bottom: 6px;
  border-bottom: 1px solid color-mix(in oklab, var(--color-fg) 45%, transparent);
}

.sink-damage {
  font-size: 0.95rem;
}

.sink-first {
  font-size: 0.78rem;
}

.sink-second {
  font-size: 0.66rem;
}

.kill-feed {
  position: absolute;
  left: 16px;
  bottom: 56px;
  display: grid;
  gap: 8px;
  width: min(260px, calc(100% - 32px));
  pointer-events: none;
  z-index: 6;
}

.kill-note {
  margin: 0;
  padding: 10px 14px;
  border-radius: 8px;
  background: color-mix(in oklab, var(--color-bg) 82%, transparent);
  color: var(--color-fg);
  text-align: center;
  font-size: 0.875rem;
}

.touch-bar {
  display: none;
}

```
