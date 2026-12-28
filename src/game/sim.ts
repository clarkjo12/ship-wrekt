import { lobby } from "@/game/lobby";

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
  hp: 540,
  maxHp: 540,
  /** Health from rafts, kept on top of the server number. */
  pack: 0,
  mineWait: 0,
  torpedoWait: 0,
  aaWait: 0,
  /** Signed speed held while a jet is off the deck. */
  holdSpeed: 0,
  /** Speed the white bar showed at launch, so it does not flicker through zero. */
  shownSpeed: 0,
  name: "Ship-Wrekt",
  hull: "91",
  boost: 1,
  boosting: false,
  boostWait: 0,
  /** Held through empty: wait until 20% is back before the next burst. */
  boostArm: false,
  launchWait: 0,
  shoveX: 0,
  shoveZ: 0,
  pendingDrop: false,
  /** Seconds left driving in through the falls. 0 means normal helm. */
  enter: 0,
};

const PHONETIC = [
  "Alpha",
  "Bravo",
  "Charlie",
  "Delta",
  "Echo",
  "Foxtrot",
  "Golf",
  "Hotel",
  "India",
  "Juliet",
  "Kilo",
  "Lima",
  "Mike",
  "November",
  "Oscar",
  "Papa",
  "Quebec",
  "Romeo",
  "Sierra",
  "Tango",
  "Uniform",
  "Victor",
  "Whiskey",
  "Xray",
  "Yankee",
  "Zulu",
];

const usedHulls = new Set<string>();
const SIGN_KEY = "keelwake-signs";

type Sign = { name: string; hull: string };
type SignBook = Record<string, Sign>;

function readSigns(): SignBook {
  if (typeof localStorage === "undefined") return {};
  try {
    const raw = localStorage.getItem(SIGN_KEY);
    if (!raw) return {};
    const saved = JSON.parse(raw) as SignBook;
    return saved && typeof saved === "object" ? saved : {};
  } catch {
    return {};
  }
}

function writeSigns(book: SignBook) {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(SIGN_KEY, JSON.stringify(book));
  } catch {
    /* private mode or a full disk must not block deploy */
  }
}

let signBook = readSigns();

export function rollCallsign() {
  let hull = "100";
  do {
    hull = String(Math.floor(Math.random() * 1000)).padStart(3, "0");
  } while (usedHulls.has(hull));
  usedHulls.add(hull);
  const word = PHONETIC[Math.floor(Math.random() * PHONETIC.length)] ?? "Alpha";
  return { name: `${word}-${hull}`, hull };
}

export function claimSign(slot: string): Sign {
  const saved = signBook[slot];
  if (saved && typeof saved.name === "string" && typeof saved.hull === "string") {
    usedHulls.add(saved.hull);
    return saved;
  }
  const rolled = rollCallsign();
  signBook = { ...signBook, [slot]: rolled };
  writeSigns(signBook);
  return rolled;
}

export function savePlayerName(name: string, hull = ship.hull) {
  const mark = hull.slice(0, 3) || ship.hull;
  signBook = { ...signBook, you: { name, hull: mark } };
  writeSigns(signBook);
  if (typeof window !== "undefined") window.dispatchEvent(new Event("keel-sign"));
}

ship.name = "";
ship.hull = "";

/** Call from the browser after the first paint so the saved name does not break hydration. */
export function adoptPlayerSign() {
  const rolled = claimSign("you");
  ship.name = rolled.name;
  ship.hull = rolled.hull;
  if (typeof window !== "undefined") window.dispatchEvent(new Event("keel-sign"));
  return rolled;
}

/** Seconds to empty the tank while L is held. */
export const BOOST_BURN = 5;
/** Pause after L is released before the tank starts filling. */
export const BOOST_COOLDOWN = 0.75;
/** Seconds to refill an empty tank once the cooldown ends. */
export const BOOST_REFILL = 8;

/** Playable sea is a disc. Past this, the water stops and the falls begin. */
export const WORLD_R = 947;

/** 0 at a hull-length outside the lip, 0.5 on the lip, 1 a hull-length inside. */
export function fallsProgress(x: number, z: number) {
  const outside = Math.hypot(x, z) - WORLD_R;
  return (15 - outside) / 30;
}
export const LAUNCH_COOLDOWN = 5;

/** Deck anti-air only tracks jets inside this radius. */
export const AA_RANGE = 105;

export const MINE_RELOAD = 7;
export const MINE_DAMAGE = 76;
export const TORPEDO_RELOAD = 15;
export const TORPEDO_SPEED = 46;
export const TORPEDO_DAMAGE = 180;
export const JET_GUN_INTERVAL = 0.08;
export const JET_GUN_DAMAGE = 3.2;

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

/** Black cover over the sea. The fall card stays above it. */
export const seaVeil = { alpha: 0, reveal: false };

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

export function hurtPlayer(amount: number, by = "You", blow = "") {
  if (wreck.sinking || ship.hp <= 0) return false;
  const hit = Math.min(ship.hp, Math.max(0, amount));
  if (hit <= 0) return false;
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
    const line = blow ? `${blow}, and it sunk!` : `${ranked.killer} sunk ${ship.name}`;
    notePlaneDown(ranked.killer, ship.name, line);
    dropRaft(ship.x, ship.z);
    clearOwnedMines(ship.name);
    clearOwnedChutes(ship.name);
    return true;
  }
  return false;
}

export function hurtPeer(
  peer: { id: string; name: string; hp: number; sunkAge: number; x: number; z: number; humanId?: string },
  amount: number,
  by = ship.name,
  blow = "",
) {
  if (peer.hp <= 0) return false;
  const hit = Math.min(peer.hp, Math.max(0, amount));
  if (hit <= 0) return false;
  peer.hp -= hit;
  if (by === ship.name) run.dealt += hit;
  const book = peerBook(peer.id);
  addCredit(book, by, hit);
  if (peer.humanId) lobby.report(peer.humanId, hit, by);
  if (peer.hp <= 0) {
    peer.sunkAge = 0;
    postKill(peer.name, book, blow);
    dropRaft(peer.x, peer.z);
    clearOwnedMines(peer.name);
    clearOwnedChutes(peer.name);
    return true;
  }
  return false;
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
  line: string;
  age: number;
};
export const planeNotes: PlaneNote[] = [];
let killSerial = 1;

export function notePlaneDown(killer: string, victim: string, line?: string) {
  if (!ship.started) return;
  const text = line ?? `${killer} shot down ${victim}`;
  if (planeNotes.some((note) => note.line === text && note.age < 2.5)) return;
  planeNotes.unshift({
    id: killSerial++,
    killer,
    victim,
    line: text,
    age: 0,
  });
  if (planeNotes.length > 6) planeNotes.pop();
}

function rankCredit(book: Credit[]) {
  const total = book.reduce((sum, item) => sum + item.amount, 0) || 1;
  const ranked = [...book].sort(
    (a, b) => b.amount - a.amount || (a.name === ship.name ? -1 : 1),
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
    leaderIsYou: first?.name === ship.name,
  };
}

function postKill(victim: string, book: Credit[], blow = "") {
  const ranked = rankCredit(book);
  const head = blow ? `${blow}, and it sunk!` : `${ranked.killer} sunk ${victim}`;
  const second = ranked.secondName === "—" ? "" : `\n2nd ${ranked.secondName} ${ranked.second}%`;
  notePlaneDown(ranked.killer, victim, `${head}\n1st ${ranked.firstName} ${ranked.first}%${second}`);
  const you = book.find((item) => item.name === ship.name);
  if ((you?.amount ?? 0) <= 0) {
    book.length = 0;
    return;
  }
  if (ranked.leaderIsYou) run.kills += 1;
  book.length = 0;
}

export function stepKills(dt: number) {
  if (!ship.started) {
    planeNotes.length = 0;
    killNotes.length = 0;
    return;
  }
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
  drop: boolean;
};

export const rafts: Raft[] = [
  { live: false, x: 0, z: 0, wait: 1.4, drop: false },
  { live: false, x: 0, z: 0, wait: 3.2, drop: false },
  { live: false, x: 0, z: 0, wait: 0, drop: true },
  { live: false, x: 0, z: 0, wait: 0, drop: true },
  { live: false, x: 0, z: 0, wait: 0, drop: true },
];

const SPAWN_SAFE = WORLD_R - 280;
const SPAWN_RIM = SPAWN_SAFE - 30;

function faceIn(x: number, z: number) {
  return Math.atan2(x, z);
}

function nearestGap(x: number, z: number, avoid: Array<{ x: number; z: number }>) {
  let gap = SPAWN_RIM * 2;
  for (const other of avoid) gap = Math.min(gap, Math.hypot(other.x - x, other.z - z));
  return gap;
}

export function separatedPoint(avoid: Array<{ x: number; z: number }>) {
  const ships = avoid.filter((ship) => Number.isFinite(ship.x) && Number.isFinite(ship.z));
  if (ships.length === 0) {
    const ang = Math.random() * Math.PI * 2;
    return { x: Math.cos(ang) * SPAWN_RIM, z: Math.sin(ang) * SPAWN_RIM };
  }
  let best = { x: SPAWN_RIM, z: 0 };
  let bestGap = -1;
  for (let i = 0; i < 180; i++) {
    const ang = (i / 180) * Math.PI * 2;
    const x = Math.cos(ang) * SPAWN_RIM;
    const z = Math.sin(ang) * SPAWN_RIM;
    const gap = nearestGap(x, z, ships);
    if (gap > bestGap) {
      bestGap = gap;
      best = { x, z };
    }
  }
  return best;
}

export function spawnYaw(x: number, z: number) {
  return faceIn(x, z);
}

/** Just outside the curtain. Bow points in, and toward a big bomb if one is falling, within 45°. */
export function fallsGate(avoid: Array<{ x: number; z: number }>, mark?: { x: number; z: number } | null) {
  const radius = WORLD_R + Math.max(12, Math.min(180, tune.enterHold));
  const ships = avoid.filter((spot) => Number.isFinite(spot.x) && Number.isFinite(spot.z));
  const cone = Math.PI / 4;
  let best: { x: number; z: number; gap: number; off: number } | null = null;
  for (let i = 0; i < 72; i++) {
    const ang = (i / 72) * Math.PI * 2;
    const x = Math.cos(ang) * radius;
    const z = Math.sin(ang) * radius;
    let gap = 1e9;
    for (const other of ships) gap = Math.min(gap, Math.hypot(other.x - x, other.z - z));
    if (ships.length === 0) gap = 1;
    let off = 0;
    if (mark) {
      const inbound = Math.atan2(x, z);
      const atBomb = Math.atan2(-(mark.x - x), -(mark.z - z));
      off = Math.abs(Math.atan2(Math.sin(atBomb - inbound), Math.cos(atBomb - inbound)));
    }
    const spot = { x, z, gap, off };
    if (!best) {
      best = spot;
      continue;
    }
    const spotIn = !mark || spot.off <= cone;
    const bestIn = !mark || best.off <= cone;
    if (spotIn && !bestIn) best = spot;
    else if (spotIn === bestIn && (spotIn ? spot.gap > best.gap : spot.off < best.off)) best = spot;
  }
  const spot = best ?? { x: radius, z: 0, gap: 1, off: 0 };
  const inbound = Math.atan2(spot.x, spot.z);
  let yaw = inbound;
  if (mark) {
    const atBomb = Math.atan2(-(mark.x - spot.x), -(mark.z - spot.z));
    const off = Math.atan2(Math.sin(atBomb - inbound), Math.cos(atBomb - inbound));
    yaw = inbound + Math.max(-cone, Math.min(cone, off));
  }
  return { x: spot.x, z: spot.z, yaw };
}

export function dropRaft(x: number, z: number) {
  const slot = rafts.find((raft) => raft.drop && !raft.live) ?? rafts.find((raft) => raft.drop);
  if (!slot) return;
  slot.live = true;
  slot.x = x;
  slot.z = z;
}

export type Chute = {
  live: boolean;
  falling: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  age: number;
  owner: string;
  serverId: number;
};

export const chutes: Chute[] = Array.from({ length: 6 }, () => ({
  live: false,
  falling: false,
  x: 0,
  y: 0,
  z: 0,
  vx: 0,
  vz: 0,
  age: 0,
  owner: "",
  serverId: 0,
}));

let pendingChute: { x: number; y: number; z: number } | null = null;

export function takeChuteDrop() {
  const value = pendingChute;
  pendingChute = null;
  return value;
}

export function ejectPilot(x: number, y: number, z: number, owner = ship.name, report = false) {
  let slot = chutes.find((chute) => !chute.live);
  if (!slot) slot = chutes.reduce((older, chute) => (chute.age > older.age ? chute : older));
  slot.live = true;
  slot.falling = true;
  slot.age = 0;
  slot.x = x;
  slot.y = y;
  slot.z = z;
  slot.vx = (Math.random() - 0.5) * 6;
  slot.vz = (Math.random() - 0.5) * 6;
  slot.owner = owner || ship.name;
  slot.serverId = 0;
  if (report) pendingChute = { x, y, z };
}

export function clearOwnedChutes(owner: string) {
  if (!owner) return;
  for (const chute of chutes) {
    if (chute.owner === owner) chute.live = false;
  }
}

export function syncChutes(
  list: Array<{ id: number; x: number; y: number; z: number; name: string; falling: boolean }>,
) {
  const ids = new Set(list.map((item) => item.id));
  for (const chute of chutes) {
    if (chute.serverId && !ids.has(chute.serverId)) chute.live = false;
  }
  for (const item of list) {
    let slot = chutes.find((chute) => chute.serverId === item.id);
    if (!slot) {
      slot = chutes.find(
        (chute) =>
          chute.live &&
          !chute.serverId &&
          chute.owner === item.name &&
          Math.hypot(chute.x - item.x, chute.z - item.z) < 14,
      );
    }
    if (!slot) slot = chutes.find((chute) => !chute.live);
    if (!slot) slot = chutes.reduce((older, chute) => (chute.age > older.age ? chute : older));
    slot.live = true;
    slot.serverId = item.id;
    slot.owner = item.name;
    slot.falling = item.falling;
    slot.x = item.x;
    slot.y = item.y;
    slot.z = item.z;
    slot.vx = 0;
    slot.vz = 0;
  }
}

export const FLIGHT_LIMIT = 30;
export const JET_HP = 16;
/** Same airframe for the player and every other jet. */
export const JET_SPEED = 64.5;
export const JET_BOOST = 2.23;
export const JET_YAW = 1.25;
export const JET_YAW_SLEW = 6.5;
export const JET_PITCH_RATE = 1.25;
/** A fresh tap stays at the base rate. */
export const JET_TAP = 0.5;
/** Held stick climbs to the old instant rate. */
export const JET_HOLD = 1;
/** Seconds of hold to reach the tightest turn. */
export const JET_HOLD_IN = 0.4;

export function flightScale(hold: number) {
  const grip = Math.max(0, Math.min(1, hold));
  return tune.tap + tune.hold * grip;
}

/** Nose rate. Releasing the stick settles faster than pressing it. */
export function steerRate(current: number, target: number, dt: number) {
  const releasing = Math.abs(target) + 0.02 < Math.abs(current);
  const slew = tune.slew * (releasing ? 2.4 : 1);
  return current + (target - current) * Math.min(1, dt * slew);
}

/** Hard turns give up a little speed. A straight line, and boost, stay quick. */
export function turnPace(yawRate: number, pitchRate: number, boost = 1) {
  const hard = Math.min(1, Math.hypot(yawRate, pitchRate) / 2.2);
  return tune.speed * boost * (1 - hard * 0.18);
}

const TUNE_DEFAULTS = {
  speed: JET_SPEED,
  boost: JET_BOOST,
  spool: 1.6,
  yaw: JET_YAW,
  pitch: 1.2,
  slew: JET_YAW_SLEW,
  tap: JET_TAP,
  hold: JET_HOLD,
  holdIn: JET_HOLD_IN,
  roll: 1.08,
  jetZoom: 16,
  pitchMin: -1.05,
  pitchMax: 1.05,
  ceiling: 420,
  levelWait: 2.2,
  levelRate: 0.1,
  flight: FLIGHT_LIMIT,
  brake: 1.5,
  crashRounds: 5,
  gunInterval: JET_GUN_INTERVAL,
  gunDamage: JET_GUN_DAMAGE,
  gunLife: 3.75,
  gunSpeed: 150,
  bullet: 0.3,
  bombDamage: 184,
  bombWait: 5,
  bombRadius: 22,
  chuteFall: 8,
  torpedoDamage: 180,
  torpedoWait: 15,
  torpedoSpeed: 46,
  enterHold: 110,
  pastEdge: 28,
  birdTime: 5.2,
  birdLift: 230,
  helm: 0.55,
  kablam: 1,
};

export const tuneDefaults = TUNE_DEFAULTS;

const TUNE_KEY = "keelwake-tune";

function loadTune() {
  if (typeof localStorage === "undefined") return {};
  try {
    const raw = localStorage.getItem(TUNE_KEY);
    if (!raw) return {};
    const saved = JSON.parse(raw) as Partial<typeof TUNE_DEFAULTS>;
    const next: Partial<typeof TUNE_DEFAULTS> = {};
    for (const key of Object.keys(TUNE_DEFAULTS) as Array<keyof typeof TUNE_DEFAULTS>) {
      if (key === "speed" || key === "boost" || key === "bombWait" || key === "roll" || key === "enterHold" || key === "birdTime" || key === "birdLift") continue;
      const value = saved[key];
      if (typeof value === "number" && Number.isFinite(value)) next[key] = value;
    }
    return next;
  } catch {
    return {};
  }
}

export const tune = { ...TUNE_DEFAULTS, ...loadTune(), speed: JET_SPEED, boost: JET_BOOST, bombWait: 5, roll: 1.08, pitch: 1.2 };

const FEEL_KEY = "keelwake-feel";
if (typeof localStorage !== "undefined" && localStorage.getItem(FEEL_KEY) !== "tap5") {
  tune.tap = 0.5;
  tune.gunLife = 3.75;
  tune.bombWait = 5;
  localStorage.setItem(FEEL_KEY, "tap5");
  localStorage.setItem(TUNE_KEY, JSON.stringify(tune));
}
Object.assign(tuneDefaults, tune);

export function saveTune() {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(TUNE_KEY, JSON.stringify(tune));
}

export function resetTune() {
  Object.assign(tune, tuneDefaults);
  saveTune();
}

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
  yawRate: 0,
  pitchRate: 0,
  boostMix: 0,
  turnHold: 0,
  turnScale: 2,
  rollHold: 0,
  roll: 0,
  levelWait: 0,
  nx: 0,
  ny: 0,
  nz: -1,
  gunWait: 0,
  bombWait: 0,
  brakeLeft: 0,
  brakeWait: 0,
  returnHold: 0,
  burst: 0,
  hp: JET_HP,
  maxHp: JET_HP,
  /** Pilot left. The empty jet nose-dives and does not drop a chute. */
  abandoned: false,
  /** Seconds to keep the camera on a crash before the jet is cleared. */
  crashLeft: 0,
  /** Hull is gone. Camera can linger on the splash. */
  wet: false,
};

/** Empty jet after the pilot ejects. Other players watch it dive. */
export const ghost = {
  live: false,
  x: 0,
  y: 0,
  z: 0,
  yaw: 0,
  pitch: 0,
  roll: 0,
  nx: 0,
  ny: 0,
  nz: -1,
  speed: 0,
};

export function launchGhost() {
  ghost.live = true;
  ghost.x = shot.x;
  ghost.y = shot.y;
  ghost.z = shot.z;
  ghost.yaw = shot.yaw;
  ghost.pitch = shot.pitch;
  ghost.roll = shot.roll;
  ghost.nx = shot.nx;
  ghost.ny = shot.ny;
  ghost.nz = shot.nz;
  ghost.speed = Math.max(42, Math.hypot(shot.vx, shot.vy, shot.vz));
}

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

export const rounds = pool(96);
export const bombs = pool(6);
export const splashes = pool(12);

export type Bloom = { x: number; y: number; z: number; age: number; scale: number };
export const blooms: Bloom[] = [];
/** Same cloud as the big bomb, small enough for a torpedo, a mine, or a jet bomb. */
export const SMALL_BLOOM = 0.38;
/** Half of that cloud, for a jet hitting another ship's hull. */
export const CRASH_BLOOM = SMALL_BLOOM * 0.5;
/** A small air burst when guns knock a jet down. */
export const JET_BLOOM = 0.22;

export type Kablam = { x: number; y: number; z: number; age: number };
export const kablams: Kablam[] = [];

/** Comic word balloon. Midair jet deaths only — water hits stay mushrooms. */
export function spawnKablam(x: number, y: number, z: number) {
  kablams.push({ x, y, z, age: 0 });
  if (kablams.length > 6) kablams.shift();
}

export function spawnMushroom(x: number, z: number, scale = 1, y = 0) {
  blooms.push({ x, y, z, age: 0, scale });
  if (blooms.length > 8) {
    const small = blooms.findIndex((bloom) => bloom.scale < 1);
    blooms.splice(small >= 0 ? small : 0, 1);
  }
}

export const botTune = {
  ships: 5,
  jets: 5,
  fall: 3.4,
  height: 1400,
  whistle: 0.05,
  bomb: 1,
};

/** Out-on-sea row motion. Tuned from the 8 panel. Not saved. */
export const boardTune = {
  shake: 0.38,
  sink: 1,
  slide: 0.46,
  tip: 28,
  falls: 0.5,
};

/** 5 is the current fight. 1 is soft, 10 is sharp. */
export function botLevel(level: number) {
  const n = Math.max(1, Math.min(10, level));
  return 0.4 + ((n - 1) / 9) * 1.35;
}

let atomQueued = false;

export function requestAtom() {
  atomQueued = true;
}

export function takeAtom() {
  const queued = atomQueued;
  atomQueued = false;
  return queued;
}

const jetCrashes: string[] = [];
const jetCrashSeen = new Set<string>();

/** One hull strike per pair, forwarded with the next sea input. */
export function reportJetCrash(byId: string, victimId: string) {
  if (!byId || !victimId) return;
  const key = `${byId}>${victimId}`;
  if (jetCrashSeen.has(key)) return;
  jetCrashSeen.add(key);
  jetCrashes.push(key);
  if (typeof window !== "undefined") window.setTimeout(() => jetCrashSeen.delete(key), 1200);
}

export function takeJetCrash() {
  return jetCrashes.shift() || "";
}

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
  owner: string;
};

export const mines: Mine[] = Array.from({ length: 16 }, () => ({
  live: false,
  x: 0,
  z: 0,
  age: 0,
  owner: "",
}));

export function layMine(x: number, z: number, owner = ship.name) {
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
  slot.owner = owner;
}

export function clearMines() {
  for (const mine of mines) mine.live = false;
}

export function clearOwnedMines(owner: string) {
  for (const mine of mines) {
    if (mine.owner === owner) mine.live = false;
  }
}

export type Torpedo = {
  live: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  owner: string;
};

export const torpedoes: Torpedo[] = Array.from({ length: 4 }, () => ({
  live: false,
  x: 0,
  y: 0,
  z: 0,
  vx: 0,
  vz: 0,
  owner: "",
}));

export function launchTorpedo(x: number, z: number, fx: number, fz: number, owner: string) {
  const slot = torpedoes.find((fish) => !fish.live) ?? torpedoes[0];
  slot.live = true;
  slot.x = x + fx * 22;
  slot.y = 0.4;
  slot.z = z + fz * 22;
  slot.vx = fx * tune.torpedoSpeed;
  slot.vz = fz * tune.torpedoSpeed;
  slot.owner = owner;
}

export function clearTorpedoes() {
  for (const fish of torpedoes) fish.live = false;
}

export function clearFlight() {
  if (shot.active) ship.launchWait = LAUNCH_COOLDOWN;
  shot.active = false;
  shot.abandoned = false;
  shot.wet = false;
  shot.left = 0;
  shot.gunWait = 0;
  shot.bombWait = 0;
  shot.brakeLeft = 0;
  shot.returnHold = 0;
  shot.burst = 0;
  shot.crashLeft = 0;
  shot.yawRate = 0;
  shot.pitchRate = 0;
  shot.boostMix = 0;
  shot.turnHold = 0;
  shot.rollHold = 0;
  shot.turnScale = 2;
  ship.shownSpeed = 0;
}

declare global {
  interface Window {
    __ready?: boolean;
    __bootAt?: number;
    __loadLead?: number;
    __bootOwned?: boolean;
    __word?: string;
    __code?: string;
    __controlsTest?: {
      getYaw: () => number;
      getSpeed: () => number;
      setSteer?: (v: number) => void;
      setKeys?: (codes: string[]) => void;
    };
  }
}
