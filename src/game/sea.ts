import { readControls } from "@/game/input";
import { lobby } from "@/game/lobby";
import { pushPose, peers } from "@/game/peers";
import { playBomb, playStrike } from "@/game/audio";
import { notePlaneDown, planeNotes, run, ship, shot, spawnMote, spawnMushroom, SMALL_BLOOM, splashes, tune, wreck, dropRaft, botTune, botLevel, takeAtom, takeJetCrash, takeChuteDrop, syncChutes, clearOwnedMines, clearOwnedChutes } from "@/game/sim";

export type SeaShip = {
  id: string;
  name: string;
  bot: boolean;
  x: number;
  z: number;
  yaw: number;
  hp: number;
  speed: number;
  kills?: number;
  score?: number;
  born?: number;
  away?: boolean;
};

export type SeaOrdnance = {
  torpedoes: Array<{ x: number; z: number; fx: number; fz: number; owner: string }>;
  mines: Array<{ x: number; z: number; owner: string }>;
};

export type SeaJet = {
  id: string;
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
};

export type SeaEvent = {
  id: number;
  tick: number;
  kind: string;
  line: string;
  ship?: string;
  name?: string;
  hp?: number;
  by?: string;
  byName?: string;
  x?: number;
  z?: number;
  cause?: string;
};

export type SeaSkybomb = { x: number; y: number; z: number };

export const sea = {
  on: false,
  id: "",
  tick: 0,
  seat: "play" as "play" | "queue" | "watch",
  ahead: 0,
  queue: 0,
  ships: [] as SeaShip[],
  jets: [] as SeaJet[],
  skybombs: [] as SeaSkybomb[],
  serverHp: 540,
  ordnance: { torpedoes: [], mines: [] } as SeaOrdnance,
};

let socket: WebSocket | null = null;
let timer = 0;

if (typeof window !== "undefined") {
  window.addEventListener("keel-park", () => {
    if (socket && socket.readyState === WebSocket.OPEN) sendInput(socket, true);
  });
}

function socketUrl() {
  const query = new URLSearchParams(location.search).get("sea");
  if (query) return query;
  const configured = import.meta.env.VITE_SEA_URL as string | undefined;
  if (configured) return configured;
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${location.host}/sea`;
}

function showShips(list: SeaShip[]) {
  const others = list.filter((item) => item.id !== sea.id);
  for (let index = 0; index < peers.length; index++) {
    const peer = peers[index];
    const item = others[index];
    if (!peer) continue;
    if (!item) {
      peer.humanId = "";
      peer.dormant = true;
      continue;
    }
    peer.dormant = false;
    peer.bot = item.bot;
    peer.fromServer = true;
    const hp = holdHp(item.id, item.hp, item.x, item.z);
    peer.hp = hp;
    if (peer.humanId !== item.id) {
      peer.doomed = false;
      peer.sunkAge = 0;
      peer.x = item.x;
      peer.z = item.z;
    }
    peer.humanId = item.id;
    peer.name = item.name;
    peer.maxHp = 540;
    peer.kills = item.kills ?? peer.kills ?? 0;
    peer.score = item.score ?? peer.score ?? 0;
    peer.born = item.born ?? peer.born ?? 0;
    peer.away = Boolean(item.away);
    const flown = sea.jets.find((jet) => jet.id === item.id);
    pushPose(item.id, {
      name: item.name,
      x: item.x,
      z: item.z,
      yaw: item.yaw,
      hp,
      speed: item.speed,
      jet: flown
        ? {
            x: flown.x,
            y: flown.y,
            z: flown.z,
            nx: flown.nx,
            ny: flown.ny,
            nz: flown.nz,
            yaw: Math.atan2(-flown.nx, -flown.nz),
            pitch: Math.asin(Math.max(-1, Math.min(1, flown.ny))),
            roll: 0,
          }
        : null,
    });
  }
}

type Snap = { t: number; ships: SeaShip[] };
const history: Snap[] = [];
const local = { ready: false, id: "", x: 0, z: 0, yaw: 0, speed: 0 };
let glideLeft = 0;

function wrap(angle: number) {
  while (angle > Math.PI) angle -= Math.PI * 2;
  while (angle < -Math.PI) angle += Math.PI * 2;
  return angle;
}

function sample(id: string, when: number) {
  if (history.length === 0) return null;
  let older = history[0];
  let newer = history[history.length - 1];
  for (let i = 0; i < history.length; i++) {
    if (history[i].t <= when) older = history[i];
    if (history[i].t >= when) {
      newer = history[i];
      break;
    }
  }
  const a = older.ships.find((item) => item.id === id);
  const b = newer.ships.find((item) => item.id === id);
  if (!a) return b ?? null;
  if (!b || older === newer) return a;
  const span = Math.max(1, newer.t - older.t);
  const mix = Math.max(0, Math.min(1, (when - older.t) / span));
  return {
    ...b,
    x: a.x + (b.x - a.x) * mix,
    z: a.z + (b.z - a.z) * mix,
    yaw: a.yaw + wrap(b.yaw - a.yaw) * mix,
    speed: a.speed + (b.speed - a.speed) * mix,
  };
}

/** Draw the 60Hz dots as a smooth path. The local ship is stepped at 120Hz. */
export function glideFrame(dt: number) {
  const step = 1 / 120;
  glideLeft = Math.min(0.05, glideLeft + dt);
  const controls = readControls();
  if (!local.ready) {
    const me = selfShip();
    if (!me) return null;
    local.ready = true;
    local.id = me.id;
    local.x = me.x;
    local.z = me.z;
    local.yaw = me.yaw;
    local.speed = me.speed;
  }
  while (glideLeft >= step) {
    const target = controls.boostHeld ? 28 : controls.throttle * 16;
    local.speed += (target - local.speed) * Math.min(1, step * 0.9);
    const rate = controls.steer * 0.55 * (0.45 + Math.min(1, Math.abs(local.speed) / 16));
    local.yaw += rate * step;
    local.x += -Math.sin(local.yaw) * local.speed * step;
    local.z += -Math.cos(local.yaw) * local.speed * step;
    glideLeft -= step;
  }
  const me = selfShip();
  if (me) {
    if (!local.ready || local.id !== me.id) {
      local.ready = true;
      local.id = me.id;
      local.x = me.x;
      local.z = me.z;
      local.yaw = me.yaw;
      local.speed = me.speed;
    } else {
      const gap = Math.hypot(me.x - local.x, me.z - local.z);
      if (gap > 60) {
        local.x = me.x;
        local.z = me.z;
        local.yaw = me.yaw;
        local.speed = me.speed;
      } else {
        const pull = 1 - Math.exp(-Math.min(dt, 0.05) * 2.4);
        local.x += (me.x - local.x) * pull;
        local.z += (me.z - local.z) * pull;
        local.yaw += wrap(me.yaw - local.yaw) * pull;
        local.speed += (me.speed - local.speed) * pull;
      }
    }
    if (me.name) ship.name = me.name;
    paintHp(me.hp, me.x, me.z);
  }
  const fx = -Math.sin(local.yaw);
  const fz = -Math.cos(local.yaw);
  ship.x = local.x;
  ship.z = local.z;
  ship.y = 1.6;
  ship.yaw = local.yaw;
  ship.fx = fx;
  ship.fz = fz;
  ship.rx = Math.cos(local.yaw);
  ship.rz = -Math.sin(local.yaw);
  ship.speed = local.speed;
  ship.knots = local.speed * 1.94384;
  ship.heading = (((-local.yaw * 180) / Math.PI) + 360) % 360;
  const half = local.yaw * 0.5;
  ship.qx = 0;
  ship.qy = Math.sin(half);
  ship.qz = 0;
  ship.qw = Math.cos(half);

  const when = performance.now() - 50;
  const others = sea.ships.filter((item) => item.id !== sea.id);
  for (let index = 0; index < peers.length; index++) {
    const peer = peers[index];
    const item = others[index];
    if (!peer || !item) continue;
    const drawn = sample(item.id, when) ?? item;
    const flown = sea.jets.find((jet) => jet.id === item.id);
    const pfx = -Math.sin(drawn.yaw);
    const pfz = -Math.cos(drawn.yaw);
    pushPose(item.id, {
      name: item.name,
      x: drawn.x,
      z: drawn.z,
      yaw: drawn.yaw,
      hp: holdHp(item.id, item.hp, item.x, item.z),
      speed: drawn.speed,
      jet: flown
        ? {
            x: flown.x,
            y: flown.y,
            z: flown.z,
            nx: flown.nx,
            ny: flown.ny,
            nz: flown.nz,
            yaw: Math.atan2(-flown.nx, -flown.nz),
            pitch: Math.asin(Math.max(-1, Math.min(1, flown.ny))),
            roll: 0,
          }
        : null,
    });
    peer.fx = pfx;
    peer.fz = pfz;
  }
  return local;
}

const heldHp = new Map<string, number>();
const heldAt = new Map<string, { x: number; z: number }>();
const healQueue: Array<{ kind: string; owner: string; id: number }> = [];

function holdHp(id: string, reported: number, x = 0, z = 0) {
  const prev = heldHp.get(id);
  const place = heldAt.get(id);
  const jumped = place != null && Math.hypot(x - place.x, z - place.z) > 420;
  if (Number.isFinite(x) && Number.isFinite(z)) heldAt.set(id, { x, z });
  const room = id === (sea.id || "self") ? ship.pack + 1 : 0;
  if (
    prev == null ||
    prev <= 0 ||
    reported <= prev ||
    (jumped && reported > prev) ||
    (reported > prev && reported - prev <= room)
  ) {
    heldHp.set(id, reported);
    return reported;
  }
  return prev;
}

export function liftHp(id: string, hp: number) {
  if (!Number.isFinite(hp)) return;
  heldHp.set(id, hp);
}

function paintHp(reported: number, x = 0, z = 0) {
  const prev = sea.serverHp;
  const next = holdHp(sea.id || "self", reported, x, z);
  if (next <= 0 || (prev <= 0 && next > 0)) ship.pack = 0;
  else if (next > prev + 0.5) ship.pack = Math.max(0, ship.pack - (next - prev));
  sea.serverHp = next;
  const shown = Math.min(ship.maxHp, Math.max(0, next) + ship.pack);
  if (shown >= ship.maxHp) ship.pack = Math.max(0, ship.maxHp - Math.max(0, next));
  ship.hp = Math.min(ship.maxHp, Math.max(0, next) + ship.pack);
}

const seenFeed = new Set<number>();
const seenShare = new Set<number>();
let feedCaughtUp = false;

export function noteLocal(kind: string, fields: Record<string, string | number>) {
  const parts = [`tick=${sea.tick}`, "local", kind];
  for (const [key, value] of Object.entries(fields)) parts.push(`${key}=${value}`);
  console.log(`[share] ${parts.join(" ")}`);
}

function hitLine(item: SeaEvent) {
  if (item.kind === "gun-hit" || item.cause === "rim" || item.kind === "splash" || item.kind === "heal") return "";
  if (item.kind === "pickup") {
    const by = item.byName || "Someone";
    const name = item.name || "a pilot";
    return `${by} picked up ${name}'s parachute`;
  }
  if (item.kind === "crash") {
    const by = item.byName || "A jet";
    const name = item.name || "a carrier";
    return by === name ? `${by} crashed into ${by}` : `${by}'s jet flew into ${name}`;
  }
  const weapon =
    item.kind === "bomb-hit" ? "a bomb" : item.cause === "mine" ? "a mine" : item.cause === "torpedo" ? "a torpedo" : "";
  if (!weapon) return "";
  const by = item.byName || "Sea";
  const name = item.name || "a carrier";
  return `${by} hit ${name} with ${weapon}`;
}

function rememberShare(items: SeaEvent[] | undefined) {
  if (!items) return;
  for (const item of items) {
    if (seenShare.has(item.id)) continue;
    seenShare.add(item.id);
    console.log(`[share] ${item.line}`);
    if (item.kind === "skybomb") {
      const x = item.x ?? 0;
      const z = item.z ?? 0;
      dropRaft(x, z);
      spawnMushroom(x, z);
      spawnMote(splashes, x, 2.6, z, 0, 9, 0, 1.8);
      spawnMote(splashes, x, 1.4, z, 5, 3, -3, 1.3);
      spawnMote(splashes, x, 1.4, z, -4, 4, 4, 1.3);
      playBomb();
    }
    if (item.kind === "heal" && item.ship && typeof item.hp === "number") liftHp(item.ship, item.hp);
    if (item.kind === "splash" && Number.isFinite(item.x) && Number.isFinite(item.z)) {
      const x = item.x ?? 0;
      const z = item.z ?? 0;
      if (item.cause === "torpedo") spawnMushroom(x, z, SMALL_BLOOM);
      spawnMote(splashes, x, 1.3, z, 0, 6, 0, 1.05);
      spawnMote(splashes, x, 0.8, z, 2.4, 2, -1.6, 0.7);
      playStrike(0.45);
    }
    const line = hitLine(item);
    const dead = typeof item.hp === "number" && item.hp <= 0;
    if (line) notePlaneDown(item.byName || "Sea", item.name || "a carrier", dead ? `${line}, and it sunk!` : line);
    if (item.kind === "bomb-hit" && Number.isFinite(item.x) && Number.isFinite(item.z)) {
      spawnMote(splashes, item.x ?? 0, 2.2, item.z ?? 0, 0, 5, 0, 1.15);
      spawnMote(splashes, item.x ?? 0, 1.4, item.z ?? 0, 2, 2, -1, 0.8);
      playBomb();
    } else if (item.kind === "hull") {
      if ((item.cause === "mine" || item.cause === "torpedo") && Number.isFinite(item.x) && Number.isFinite(item.z)) {
        spawnMushroom(item.x ?? 0, item.z ?? 0, SMALL_BLOOM);
      }
      playStrike(item.cause === "mine" ? 0.6 : 0.7);
    }
  }
  while (seenShare.size > 80) {
    const first = seenShare.values().next().value;
    if (first === undefined) break;
    seenShare.delete(first);
  }
}

function alreadySunk(name: string) {
  return planeNotes.some((note) => note.victim === name && note.age < 3 && note.line.includes("sunk!"));
}

function rememberFeed(items: Array<{ id: number; killer: string; victim: string }> | undefined) {
  if (!items) return;
  if (!ship.started || !feedCaughtUp) {
    for (const item of items) seenFeed.add(item.id);
    if (ship.started) feedCaughtUp = true;
    while (seenFeed.size > 40) {
      const first = seenFeed.values().next().value;
      if (first === undefined) break;
      seenFeed.delete(first);
    }
    return;
  }
  for (const item of items) {
    if (seenFeed.has(item.id)) continue;
    seenFeed.add(item.id);
    if (item.victim === ship.name) wreck.sunkBy = item.killer;
    if (alreadySunk(item.victim)) continue;
    const blow = planeNotes.find(
      (note) =>
        note.victim === item.victim &&
        note.age < 3 &&
        /( hit |flew into |crashed into |ran into )/.test(note.line),
    );
    if (blow) {
      blow.line = `${blow.line}, and it sunk!`;
      continue;
    }
    notePlaneDown(item.killer, item.victim, `${item.killer} sunk ${item.victim}`);
  }
  while (seenFeed.size > 40) {
    const first = seenFeed.values().next().value;
    if (first === undefined) break;
    seenFeed.delete(first);
  }
}

/** A raft heal is applied on the ship you can see, then confirmed by the server. */
export function grantPack(fraction = 0.33, owner = "", chuteId = 0) {
  const gain = ship.maxHp * fraction;
  ship.hp = Math.min(ship.maxHp, ship.hp + gain);
  ship.pack += gain;
  healQueue.push({ kind: fraction >= 0.2 ? "raft" : "chute", owner, id: chuteId });
}

function applyWorld(data: {
  id?: string;
  tick?: number;
  seat?: "play" | "queue" | "watch";
  ahead?: number;
  queue?: number;
  kills?: number;
  feed?: Array<{ id: number; killer: string; victim: string }>;
  events?: SeaEvent[];
  jets?: SeaJet[];
  skybombs?: SeaSkybomb[];
  ships?: SeaShip[];
  torpedoes?: SeaOrdnance["torpedoes"];
  mines?: SeaOrdnance["mines"];
  chutes?: Array<{ id: number; x: number; y: number; z: number; name: string; falling: boolean }>;
  resume?: string;
  resumed?: boolean;
  resumeMiss?: string;
}) {
  if (data.id) sea.id = data.id;
  if (typeof data.tick === "number") sea.tick = data.tick;
  sea.seat = data.seat === "queue" || data.seat === "watch" ? data.seat : "play";
  sea.ahead = data.ahead ?? 0;
  sea.queue = data.queue ?? 0;
  sea.ships = data.ships ?? [];
  sea.jets = data.jets ?? [];
  sea.skybombs = data.skybombs ?? [];
  sea.ordnance = {
    torpedoes: data.torpedoes ?? [],
    mines: data.mines ?? [],
  };
  if (data.chutes) syncChutes(data.chutes);
  for (const item of sea.ships) {
    if (item.hp <= 0) {
      clearOwnedChutes(item.name);
      clearOwnedMines(item.name);
    }
  }
  sea.on = true;
  lobby.seat = sea.seat === "watch" ? "queue" : sea.seat;
  lobby.ahead = sea.ahead;
  lobby.selfId = sea.id;
  lobby.players = sea.ships.map((item) => ({ id: item.id, name: item.name }));
  if (lobby.watch >= lobby.players.length) lobby.watch = 0;
  if (sea.ships.length > 0) {
    history.push({ t: performance.now(), ships: sea.ships });
    if (history.length > 12) history.shift();
  }
  rememberShare(data.events);
  showShips(sea.ships);
  const me = sea.ships.find((item) => item.id === sea.id);
  if (me && ship.started) {
    if (me.name) ship.name = me.name;
    paintHp(me.hp, me.x, me.z);
    if (typeof data.kills === "number") run.kills = data.kills;
    else if (typeof me.kills === "number") run.kills = me.kills;
  }
  rememberFeed(data.feed);
}

function sendInput(ws: WebSocket, forced = false) {
  if (ws.readyState !== WebSocket.OPEN) return;
  const parked = forced || document.hidden;
  const controls = parked ? null : readControls();
  const flying = shot.active;
  const drop = takeChuteDrop();
  const heal = healQueue.shift();
  const plane = flying
    ? {
        x: shot.x,
        y: shot.y,
        z: shot.z,
        nx: shot.nx,
        ny: shot.ny,
        nz: shot.nz,
        vx: shot.vx,
        vy: shot.vy,
        vz: shot.vz,
        gun: controls?.gunHeld ?? false,
        bomb: controls?.bombHeld ?? false,
      }
    : null;
  ws.send(
    JSON.stringify({
      t: "in",
      throttle: controls?.throttle ?? 0,
      steer: controls?.steer ?? 0,
      boost: controls?.boostHeld ?? false,
      mine: controls?.bombHeld ?? false,
      torpedo: controls?.torpedoHeld ?? false,
      crashRounds: tune.crashRounds,
      bombFall: botTune.fall,
      bombHeight: botTune.height,
      botDrive: botLevel(botTune.ships),
      botAim: botLevel(botTune.ships),
      botNerve: botLevel(botTune.ships),
      atom: takeAtom(),
      jetCrash: takeJetCrash(),
      heal: heal?.kind || "",
      chuteOwner: heal?.owner || "",
      chuteId: heal?.id || 0,
      drop,
      plane,
    }),
  );
}

let wantDeploy: string | null = null;
let reconnects = 0;
let reconnectTimer = 0;

const SEAT_KEY = "ship-wrekt-seat";

export function readSeat() {
  try {
    return localStorage.getItem(SEAT_KEY) || "";
  } catch {
    return "";
  }
}

function writeSeat(token: string) {
  try {
    if (token) localStorage.setItem(SEAT_KEY, token);
  } catch {
    /* private mode */
  }
}

function clearSeat() {
  try {
    localStorage.removeItem(SEAT_KEY);
  } catch {
    /* private mode */
  }
}

export function hasSeat() {
  return Boolean(readSeat());
}

export function connectSea(name: string, watch = false) {
  if (socket && socket.readyState !== WebSocket.CLOSED) return;
  const ws = new WebSocket(socketUrl());
  socket = ws;
  const fail = window.setTimeout(() => {
    if (!sea.on) ws.close();
  }, 2000);
  const hello = () => {
    window.clearTimeout(fail);
    const token = readSeat();
    if (wantDeploy) {
      ws.send(JSON.stringify({ t: "deploy", name: wantDeploy, resume: token }));
      wantDeploy = null;
      return;
    }
    if ((!watch || ship.started) && token) {
      ws.send(JSON.stringify({ t: "hello", name: ship.name || name, watch: false, resume: token }));
      return;
    }
    ws.send(JSON.stringify({ t: "hello", name, watch: true }));
  };
  ws.onopen = hello;
  ws.onmessage = (event) => {
    try {
      const data = JSON.parse(String(event.data)) as {
        t?: string;
        resume?: string;
        resumed?: boolean;
        resumeMiss?: string;
        seat?: string;
        id?: string;
        ships?: SeaShip[];
      };
      if (data.t === "welcome" || data.t === "world") {
        reconnects = 0;
        applyWorld(data as never);
      }
      if (data.t === "welcome") {
        if (data.resume && data.seat === "play") writeSeat(data.resume);
        if (data.resumeMiss === "gone") clearSeat();
        if (data.resumed) {
          const me = data.ships?.find((item) => item.id === data.id);
          const resumedName = me?.name || "";
          if (resumedName) {
            ship.name = resumedName;
            ship.pendingDrop = false;
            ship.started = true;
            window.dispatchEvent(new CustomEvent("keel-resume", { detail: { name: resumedName } }));
          }
        }
      }
    } catch {
      /* ignore */
    }
  };
  ws.onclose = () => {
    window.clearTimeout(fail);
    if (socket === ws) socket = null;
    sea.on = false;
    for (const peer of peers) {
      if (!peer.fromServer) continue;
      peer.fromServer = false;
      peer.humanId = "";
    }
    if (reconnects >= 6) return;
    reconnects += 1;
    window.clearTimeout(reconnectTimer);
    const token = readSeat();
    const back = Boolean(ship.started && token);
    reconnectTimer = window.setTimeout(() => connectSea(back ? ship.name : name, back ? false : watch), 400);
  };
  if (!timer) {
    timer = window.setInterval(() => {
      if (!sea.on || !socket || socket.readyState !== WebSocket.OPEN) return;
      sendInput(socket);
    }, 16);
  }
}

export function deploySea(name: string) {
  wantDeploy = name;
  const token = readSeat();
  if (socket && socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ t: "deploy", name, resume: token }));
    wantDeploy = null;
    return true;
  }
  if (!socket) connectSea(name, false);
  return false;
}

export function selfShip() {
  return sea.ships.find((item) => item.id === sea.id) ?? null;
}
