/**
 * Authoritative match. Browsers send inputs. This process owns ships, bots,
 * damage, and the queue. One WebSocket each, at /sea. No browser-to-browser link.
 *
 *   PORT=8090 node match/sea.mjs
 *   Disc matches the client (947). Set WORLD_R only to override.
 */
import { readFileSync, existsSync, statSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer, request as forward } from "node:http";
import { connect as connectTcp } from "node:net";
import { WebSocketServer } from "ws";
import { openLedger } from "./ledger.mjs";

const PORT = Number(process.env.PORT || 8090);
const WORLD_R = Number(process.env.WORLD_R || 947);
const MAX_HP = 540;
const SEATS = 3;
const TICK = 1 / 60;
const MINE_RELOAD = 7;
const MINE_DAMAGE = 76;
const TORPEDO_RELOAD = 15;
const TORPEDO_SPEED = 46;
const TORPEDO_DAMAGE = 180;
const GUN_DAMAGE = 3.2;
const GUN_INTERVAL = 0.08;
const BOMB_DAMAGE = 184;
const BOMB_WAIT = 5;
const GUN_LIFE = 3.75;
const BOMB_RADIUS = 22;
const JET_MAX = 150;
const BOXES = [
  [-4.18, 4.18, -0.09, 0.13, -12.97, 13.27],
  [-2.71, 2.71, -2.43, -0.33, -10.04, 11.44],
  [2.99, 4.71, 0.33, 2.11, 2.37, 8.43],
  [3.15, 4.55, 2.07, 3.03, 4.48, 7.92],
  [3.29, 4.41, 3.06, 3.64, 5.57, 7.53],
  [3.83, 3.97, 3.48, 5.62, 6.63, 6.77],
  [3, 4.8, 5.68, 5.75, 6.67, 6.73],
  [3.11, 3.79, 4.94, 5.62, 5.01, 5.69],
  [3.47, 3.57, 5.21, 6.24, 5.3, 5.4],
  [4.67, 4.73, 2.6, 3.71, 4.97, 5.84],
];
const PIER_COLS = [-16.5, -5.5, 5.5, 16.5].map((z) => ({ x: 34, z: -42 + z }));
const PIER_R = 1.4;
const PIER = { x: 34, z: -42, hx: 2.7, hz: 22 };
const SPAWN_RIM = WORLD_R - 320;
const CALM = 14;
const STANDOFF = 520;
const BOOST_BURN = 5;
const BOOST_COOLDOWN = 0.75;
const BOOST_REFILL = 8;

const PHONETIC = [
  "Alpha", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot", "Golf", "Hotel",
  "India", "Juliet", "Kilo", "Lima", "Mike", "November", "Oscar", "Papa",
  "Quebec", "Romeo", "Sierra", "Tango", "Uniform", "Victor", "Whiskey",
  "Xray", "Yankee", "Zulu",
];

const humans = [];
const ships = new Map();
const mines = [];
const torpedoes = [];
const chutes = [];
const rounds = [];
const bombs = [];
const feed = [];
const ledger = openLedger();
let tick = 0;
let nextBot = 1;
let bornSerial = 1;
let bombFall = 3.4;
let bombHeight = 640;
let botDrive = 1;
let botAim = 1;
let botNerve = 1;
let feedSerial = 1;

function yawVec(yaw) {
  return { fx: -Math.sin(yaw), fz: -Math.cos(yaw) };
}

/** The grey pier is solid. A hull sample inside it is pushed out the nearest face. */
function keepOffPier(ship) {
  const spots = [
    [0, 0],
    [4.6, 0],
    [-4.6, 0],
    [0, 13.5],
    [0, -13.5],
    [4.2, 12],
    [-4.2, 12],
    [4.2, -12],
    [-4.2, -12],
  ];
  for (let pass = 0; pass < 4; pass++) {
    const { fx, fz } = yawVec(ship.yaw);
    const rx = -fz;
    const rz = fx;
    let push = null;
    for (const [beam, fore] of spots) {
      const x = ship.x + rx * beam + fx * fore;
      const z = ship.z + rz * beam + fz * fore;
      const dx = x - PIER.x;
      const dz = z - PIER.z;
      if (Math.abs(dx) >= PIER.hx || Math.abs(dz) >= PIER.hz) continue;
      const penX = PIER.hx - Math.abs(dx);
      const penZ = PIER.hz - Math.abs(dz);
      const next =
        penX < penZ
          ? { x: Math.sign(dx || 1) * (penX + 0.4), z: 0, pen: penX }
          : { x: 0, z: Math.sign(dz || 1) * (penZ + 0.4), pen: penZ };
      if (!push || next.pen < push.pen) push = next;
    }
    if (!push) return;
    ship.x += push.x;
    ship.z += push.z;
    ship.speed = 0;
  }
}

function wrap(angle) {
  while (angle > Math.PI) angle -= Math.PI * 2;
  while (angle < -Math.PI) angle += Math.PI * 2;
  return angle;
}

function callsign() {
  const taken = new Set([...ships.values()].map((ship) => ship.name));
  for (let attempt = 0; attempt < 40; attempt++) {
    const word = PHONETIC[Math.floor(Math.random() * PHONETIC.length)];
    const hull = String(Math.floor(Math.random() * 1000)).padStart(3, "0");
    const name = `${word}-${hull}`;
    if (!taken.has(name)) return name;
  }
  return `Sierra-${String(Math.floor(Math.random() * 1000)).padStart(3, "0")}`;
}

function claimName(wanted, selfId) {
  const base = String(wanted || "Carrier").trim().slice(0, 18) || "Carrier";
  const taken = (name) => [...ships.values()].some((ship) => ship.id !== selfId && ship.name === name);
  if (!taken(base)) return base;
  for (let n = 2; n < 8; n++) {
    const next = `${base.slice(0, 15)}-${n}`;
    if (!taken(next)) return next;
  }
  return callsign();
}

function living(exceptId) {
  return [...ships.values()].filter((ship) => ship.id !== exceptId && ship.hp > 0 && ship.playing);
}

/** Farthest point on the inner rim from every living hull. Never the 80–300 pile. */
function spawnSpot(others) {
  if (others.length === 0) {
    const ang = Math.random() * Math.PI * 2;
    return { x: Math.cos(ang) * SPAWN_RIM, z: Math.sin(ang) * SPAWN_RIM };
  }
  let best = null;
  let bestGap = -1;
  for (let ring = 0; ring < 4; ring++) {
    const radius = SPAWN_RIM * (1 - ring * 0.06);
    for (let i = 0; i < 180; i++) {
      const ang = (i / 180) * Math.PI * 2 + ring * 0.02;
      const x = Math.cos(ang) * radius;
      const z = Math.sin(ang) * radius;
      let gap = 1e9;
      for (const other of others) gap = Math.min(gap, Math.hypot(other.x - x, other.z - z));
      if (gap > bestGap) {
        bestGap = gap;
        best = { x, z };
      }
    }
  }
  return best;
}

function clampSea(x, z) {
  const limit = WORLD_R - 90;
  const radius = Math.hypot(x, z) || 1;
  if (radius <= limit) return { x, z };
  return { x: (x / radius) * limit, z: (z / radius) * limit };
}

/** The bomb target stays put. Anyone stacked on it, or sitting behind it, steps aside. */
function clearDebut(target, viewer) {
  const min = 300;
  const live = [...ships.values()].filter((ship) => ship.hp > 0 && ship !== target);
  const vx = target.x - viewer.x;
  const vz = target.z - viewer.z;
  const view = Math.hypot(vx, vz) || 1;
  const nx = vx / view;
  const nz = vz / view;
  const px = -nz;
  const pz = nx;
  for (const ship of live) {
    const ox = ship.x - viewer.x;
    const oz = ship.z - viewer.z;
    const along = ox * nx + oz * nz;
    const side = ox * px + oz * pz;
    if (along > view - 40 && Math.abs(side) < 200) {
      const sign = side >= 0 ? 1 : -1;
      const push = 200 - Math.abs(side);
      ship.x += px * sign * push;
      ship.z += pz * sign * push;
    }
  }
  for (let pass = 0; pass < 8; pass++) {
    for (const ship of live) {
      let dx = ship.x - target.x;
      let dz = ship.z - target.z;
      const dist = Math.hypot(dx, dz) || 1;
      if (dist < min) {
        ship.x = target.x + (dx / dist) * min;
        ship.z = target.z + (dz / dist) * min;
      }
      let vx = ship.x - viewer.x;
      let vz = ship.z - viewer.z;
      const fromYou = Math.hypot(vx, vz) || 1;
      if (fromYou < min) {
        ship.x = viewer.x + (vx / fromYou) * min;
        ship.z = viewer.z + (vz / fromYou) * min;
      }
      const held = clampSea(ship.x, ship.z);
      ship.x = held.x;
      ship.z = held.z;
    }
    for (let i = 0; i < live.length; i++) {
      for (let j = i + 1; j < live.length; j++) {
        const a = live[i];
        const b = live[j];
        let dx = b.x - a.x;
        let dz = b.z - a.z;
        const dist = Math.hypot(dx, dz) || 1;
        if (dist >= min) continue;
        const need = (min - dist) * 0.5;
        a.x -= (dx / dist) * need;
        a.z -= (dz / dist) * need;
        b.x += (dx / dist) * need;
        b.z += (dz / dist) * need;
        const ca = clampSea(a.x, a.z);
        const cb = clampSea(b.x, b.z);
        a.x = ca.x;
        a.z = ca.z;
        b.x = cb.x;
        b.z = cb.z;
      }
    }
  }
}

function debutSpot() {
  const bots = [...ships.values()].filter((ship) => ship.bot && ship.hp > 0);
  if (bots.length === 0) return null;
  let target = bots[0];
  for (const bot of bots) if (bot.hp > target.hp) target = bot;
  const others = living("").filter((ship) => ship !== target);
  const dist = 560;
  const limit = WORLD_R - 90;
  let best = null;
  let bestScore = -1;
  for (let i = 0; i < 96; i++) {
    const ang = (i / 96) * Math.PI * 2;
    let x = target.x + Math.cos(ang) * dist;
    let z = target.z + Math.sin(ang) * dist;
    const radius = Math.hypot(x, z);
    if (radius > limit) {
      x *= limit / radius;
      z *= limit / radius;
    }
    let gap = Math.hypot(target.x - x, target.z - z);
    let blocked = 0;
    const vx = target.x - x;
    const vz = target.z - z;
    const view = Math.hypot(vx, vz) || 1;
    for (const other of others) {
      gap = Math.min(gap, Math.hypot(other.x - x, other.z - z));
      const along = ((other.x - x) * vx + (other.z - z) * vz) / view;
      const off = Math.hypot(other.x - x - (vx / view) * along, other.z - z - (vz / view) * along);
      if (along > view - 40 && off < 180) blocked = 1;
    }
    if (gap < 280) continue;
    const score = gap + (blocked ? 0 : 400);
    if (score > bestScore) {
      bestScore = score;
      best = { x, z };
    }
  }
  const spot = best ?? clampSea(target.x + dist, target.z);
  clearDebut(target, spot);
  return { x: spot.x, z: spot.z, yaw: Math.atan2(-(target.x - spot.x), -(target.z - spot.z)) };
}

function makeShip(id, name, bot) {
  const debut = bot ? null : debutSpot();
  const spot = debut ?? spawnSpot(living(id));
  const x = spot.x;
  const z = spot.z;
  return {
    id,
    name,
    bot,
    x,
    z,
    yaw: debut ? debut.yaw : Math.atan2(x, z),
    speed: 0,
    hp: MAX_HP,
    maxHp: MAX_HP,
    throttle: 0,
    steer: 0,
    boost: false,
    wantBoost: false,
    boostTank: 1,
    boostWait: 0,
    boostArm: false,
    mineWait: 2,
    torpedoWait: 4,
    gunWait: 0,
    bombWait: 0,
    playing: true,
    cruiseLock: 0,
    sunkAge: 0,
    calm: CALM,
    credited: false,
    kills: 0,
    score: 0,
    born: bornSerial++,
  };
}

function sinking(ship) {
  return ship.hp <= 0 && ship.sunkAge < 2.6;
}

function credit(victim, killerId) {
  if (victim.hp > 0 || victim.credited) return false;
  victim.credited = true;
  const killer = killerId ? ships.get(killerId) : null;
  const name = killer && killer.id !== victim.id ? killer.name : "Falls";
  if (killer && killer.id !== victim.id) killer.kills += 1;
  feed.unshift({ id: feedSerial++, killer: name, victim: victim.name });
  if (feed.length > 8) feed.pop();
  return true;
}

function markSunk(ship, killerId) {
  if (ship.hp > 0) return;
  ship.hp = 0;
  ship.speed = 0;
  ship.throttle = 0;
  ship.cruiseLock = 0;
  clearOwnedOrdnance(ship.id);
  if (credit(ship, killerId)) ledger.note(tick, "sink", { ship: ship.id, by: killerId || "" });
}

function clearOwnedOrdnance(id) {
  for (let i = mines.length - 1; i >= 0; i--) if (mines[i].owner === id) mines.splice(i, 1);
  for (let i = chutes.length - 1; i >= 0; i--) if (chutes[i].owner === id) chutes.splice(i, 1);
}

function stepBoost(ship, dt, want) {
  const dry = ship.boostArm && ship.boostTank < 0.2;
  if (want && ship.boostTank > 0.001 && !dry) {
    ship.boostTank = Math.max(0, ship.boostTank - dt / BOOST_BURN);
    ship.boost = ship.boostTank > 0.001;
    ship.boostWait = BOOST_COOLDOWN;
    if (ship.boostTank <= 0.001) ship.boostArm = true;
    return;
  }
  ship.boost = false;
  if (want && ship.boostArm) {
    ship.boostTank = Math.min(1, ship.boostTank + dt / BOOST_REFILL);
    if (ship.boostTank >= 0.2) ship.boostArm = false;
    return;
  }
  ship.boostWait = Math.max(0, ship.boostWait - dt);
  if (!want) ship.boostArm = false;
  if (!want && ship.boostWait <= 0) ship.boostTank = Math.min(1, ship.boostTank + dt / BOOST_REFILL);
}

function fillBots() {
  const pilots = humans.filter((human) => human.seat === "play");
  const need = Math.max(0, SEATS - pilots.length);
  const bots = [...ships.values()].filter(
    (ship) => ship.bot && ship.playing && !ship.clearing && (ship.hp > 0 || sinking(ship)),
  );
  while (bots.length < need) {
    const id = `bot-${nextBot++}`;
    const ship = makeShip(id, callsign(), true);
    ships.set(id, ship);
    bots.push(ship);
  }
  while (bots.length > need) {
    const living = bots.filter((bot) => bot.hp > 0);
    if (living.length === 0) break;
    let doomed = living[0];
    for (const bot of living) if (bot.hp > doomed.hp) doomed = bot;
    beginClear(doomed);
    bots.splice(bots.indexOf(doomed), 1);
  }
}

const skybombs = [];

function beginClear(ship) {
  if (!ship || ship.clearing || ship.hp <= 0) return;
  ship.clearing = true;
  ship.throttle = 0;
  ship.steer = 0;
  ship.speed = 0;
  ship.wantBoost = false;
  ship.boost = false;
  skybombs.push({ x: ship.x, z: ship.z, y: bombHeight, y0: bombHeight, y1: 6, age: 0, fall: bombFall, target: ship.id });
}

function stepSkybombs(dt) {
  for (let i = skybombs.length - 1; i >= 0; i--) {
    const bomb = skybombs[i];
    const ship = ships.get(bomb.target);
    if (!ship || ship.hp <= 0) {
      skybombs.splice(i, 1);
      continue;
    }
    bomb.x = ship.x;
    bomb.z = ship.z;
    bomb.age += dt;
    const span = Math.max(0.6, bomb.fall || bombFall);
    const t = Math.min(1, bomb.age / span);
    bomb.y = bomb.y0 + (bomb.y1 - bomb.y0) * t * t;
    if (t < 1) continue;
    ship.hp = 0;
    ship.speed = 0;
    ship.throttle = 0;
    ship.steer = 0;
    ship.credited = true;
    ledger.note(tick, "skybomb", { ship: ship.id, name: ship.name, x: ship.x, z: ship.z, hp: 0 });
    skybombs.splice(i, 1);
  }
}

function assignSeats() {
  let playIndex = 0;
  for (const human of humans) {
    if (human.seat === "watch") {
      human.ahead = 0;
      if (ships.has(human.id)) ships.delete(human.id);
      continue;
    }
    const playing = playIndex < SEATS;
    human.seat = playing ? "play" : "queue";
    human.ahead = Math.max(0, playIndex - SEATS);
    playIndex += 1;
    if (playing) {
      const current = ships.get(human.id);
      if (!current) {
        ships.set(human.id, makeShip(human.id, human.name, false));
      } else if (current.hp <= 0 && !sinking(current)) {
        ships.set(human.id, makeShip(human.id, human.name, false));
      } else {
        current.playing = true;
        current.name = human.name;
      }
    } else if (ships.has(human.id)) {
      ships.delete(human.id);
    }
  }
  fillBots();
}

function bench(id) {
  const index = humans.findIndex((human) => human.id === id);
  if (index < 0) return;
  const [human] = humans.splice(index, 1);
  humans.push(human);
  ships.delete(id);
  assignSeats();
}

function spawnTorpedo(ship) {
  const { fx, fz } = yawVec(ship.yaw);
  const x = ship.x + fx * 22;
  const z = ship.z + fz * 22;
  torpedoes.push({ x, z, fx, fz, by: ship.name, owner: ship.id, age: 0 });
  ship.torpedoWait = TORPEDO_RELOAD;
  ledger.note(tick, "torpedo", { ship: ship.id, x, z });
}

function spawnMine(ship) {
  const { fx, fz } = yawVec(ship.yaw);
  const x = ship.x - fx * 22;
  const z = ship.z - fz * 22;
  mines.push({ x, z, owner: ship.id, age: 0 });
  ship.mineWait = MINE_RELOAD;
  ledger.note(tick, "mine", { ship: ship.id, x, z });
}

let chuteSerial = 1;

function dropChute(owner, name, x, y, z) {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
  chutes.push({
    id: chuteSerial++,
    owner,
    name: name || "Pilot",
    x,
    y,
    z,
    vx: (Math.random() - 0.5) * 6,
    vz: (Math.random() - 0.5) * 6,
    age: 0,
    falling: true,
  });
  if (chutes.length > 12) chutes.shift();
}

function stepSeaChutes(dt) {
  for (let i = chutes.length - 1; i >= 0; i--) {
    const chute = chutes[i];
    chute.age += dt;
    if (chute.falling) {
      chute.x += chute.vx * dt;
      chute.z += chute.vz * dt;
      chute.vx *= Math.max(0, 1 - dt * 0.15);
      chute.vz *= Math.max(0, 1 - dt * 0.15);
      chute.y -= (8 + Math.min(chute.y, 80) * 0.04) * dt;
      if (Math.hypot(chute.x, chute.z) > WORLD_R - 8) {
        chutes.splice(i, 1);
        continue;
      }
      if (chute.y <= 1.2) {
        chute.falling = false;
        chute.y = 1.2;
      }
    }
    const bot = botUnderChute(chute);
    if (bot) {
      chutes.splice(i, 1);
      bot.hp = Math.min(MAX_HP, bot.hp + MAX_HP * 0.066);
      notePickup(bot, chute.name);
      continue;
    }
    if (chute.age > 45) chutes.splice(i, 1);
  }
}

function takeChute(human, chuteId, ownerName, plane) {
  const ship = ships.get(human.id);
  if (!ship) return null;
  if (chuteId) {
    const exact = chutes.findIndex((chute) => chute.id === chuteId);
    if (exact >= 0) {
      const [chute] = chutes.splice(exact, 1);
      return chute;
    }
  }
  const spots = [{ x: ship.x, y: 2, z: ship.z, reach: 34 }];
  const jet = plane && Number.isFinite(Number(plane.x)) ? plane : human.jet;
  if (jet && Number.isFinite(Number(jet.x))) {
    spots.push({ x: Number(jet.x), y: Number(jet.y) || 0, z: Number(jet.z), reach: 22 });
  }
  let index = -1;
  let best = 1e9;
  for (let i = 0; i < chutes.length; i++) {
    const chute = chutes[i];
    for (const spot of spots) {
      const gap = Math.hypot(chute.x - spot.x, (chute.y - spot.y) * 0.25, chute.z - spot.z);
      if (gap >= spot.reach) continue;
      const score = gap + (ownerName && chute.name !== ownerName ? 6 : 0);
      if (score < best) {
        best = score;
        index = i;
      }
    }
  }
  if (index < 0) return null;
  const [chute] = chutes.splice(index, 1);
  return chute;
}

function notePickup(ship, pilot) {
  ledger.note(tick, "pickup", {
    ship: ship.id,
    name: pilot || "a pilot",
    hp: ship.hp,
    by: ship.id,
    byName: ship.name,
  });
}

function botUnderChute(chute) {
  let best = null;
  let bestGap = 22;
  if (chute.falling && chute.y >= 16) return null;
  for (const ship of ships.values()) {
    if (!ship.bot || ship.hp <= 0) continue;
    const gap = Math.hypot(chute.x - ship.x, chute.z - ship.z);
    if (gap < bestGap) {
      bestGap = gap;
      best = ship;
    }
  }
  return best;
}

function humanById(id) {
  for (const human of humans) if (human.id === id) return human;
  return null;
}

function lockCruise(ship) {
  if (ship.boost || ship.wantBoost || ship.speed > 16) {
    ship.cruiseLock = 16;
    return;
  }
  if (ship.speed < -1) {
    ship.cruiseLock = Math.max(-16, Math.min(-4, ship.speed));
    return;
  }
  ship.cruiseLock = Math.max(8, Math.min(16, ship.speed < 0.5 ? 8 : ship.speed));
}

function stepBots(dt) {
  for (const ship of ships.values()) {
    if (!ship.bot || ship.hp <= 0 || ship.clearing) continue;
    ship.calm = Math.max(0, ship.calm - dt * botNerve);
    let nearest = null;
    let best = 1e9;
    for (const other of ships.values()) {
      if (other === ship || other.hp <= 0) continue;
      const gap = Math.hypot(other.x - ship.x, other.z - ship.z);
      if (gap < best) {
        best = gap;
        nearest = other;
      }
    }
    const side = ship.id.charCodeAt(ship.id.length - 1) % 2 === 0 ? 1 : -1;
    let wantBoost = false;
    if (ship.calm > 0 || !nearest) {
      const radius = Math.hypot(ship.x, ship.z);
      ship.throttle = 0.62;
      ship.steer = 0;
      if (radius > SPAWN_RIM - 80) {
        const inbound = Math.atan2(ship.x, ship.z);
        ship.steer = Math.max(-1, Math.min(1, wrap(inbound - ship.yaw) * 1.2));
      }
    } else {
      const aimX = nearest.x;
      const aimZ = nearest.z;
      const want = Math.atan2(-(aimX - ship.x), -(aimZ - ship.z));
      const delta = wrap(want - ship.yaw);
      if (best < 200) {
        const pass = wrap(want + side * 1.15);
        ship.steer = Math.max(-0.65, Math.min(0.65, wrap(pass - ship.yaw) * 1.1));
        ship.throttle = 0.72;
      } else {
        ship.steer = Math.max(-1, Math.min(1, delta * 1.4));
        ship.throttle = 0.7;
        wantBoost = best > 860 && best < 1400 && Math.abs(delta) < 0.35;
      }
      ship.torpedoWait -= dt;
      if (ship.torpedoWait <= 0 && best > 300 && best < 640 && Math.abs(delta) < 0.28 * botAim) spawnTorpedo(ship);
      if (ship.mineWait <= 0 && best < 160 && Math.abs(delta) > 1.2) spawnMine(ship);
    }
    stepBoost(ship, dt, wantBoost);
    ship.throttle = Math.max(-1, Math.min(1, ship.throttle * botDrive));
  }
}

function shoveBots() {
  const live = [...ships.values()].filter((ship) => ship.hp > 0);
  const min = 220;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < live.length; i++) {
      for (let j = i + 1; j < live.length; j++) {
        const a = live[i];
        const b = live[j];
        if (!a.bot && !b.bot) continue;
        let dx = b.x - a.x;
        let dz = b.z - a.z;
        const dist = Math.hypot(dx, dz) || 1;
        if (dist >= min) continue;
        dx /= dist;
        dz /= dist;
        const need = min - dist;
        if (a.clearing || b.clearing) {
          if (a.clearing && b.clearing) continue;
          if (a.clearing) {
            b.x += dx * need;
            b.z += dz * need;
          } else {
            a.x -= dx * need;
            a.z -= dz * need;
          }
          continue;
        }
        if (a.bot && b.bot) {
          a.x -= dx * need * 0.5;
          a.z -= dz * need * 0.5;
          b.x += dx * need * 0.5;
          b.z += dz * need * 0.5;
        } else if (a.bot) {
          a.x -= dx * need;
          a.z -= dz * need;
        } else {
          b.x += dx * need;
          b.z += dz * need;
        }
      }
    }
  }
}

function stepShips(dt) {
  for (const ship of ships.values()) {
    if (ship.clearing && ship.hp > 0) {
      ship.speed = 0;
      ship.throttle = 0;
      ship.steer = 0;
      continue;
    }
    if (ship.hp <= 0) {
      ship.sunkAge += dt;
      ship.speed = 0;
      ship.throttle = 0;
      continue;
    }
    ship.score += dt;
    const pilot = ship.bot ? null : humanById(ship.id);
    if (!ship.bot) {
      if (pilot?.away && ship.hp > 0) {
        ship.throttle = 0.75;
        ship.steer = 0;
        ship.wantBoost = false;
        ship.boost = false;
        ship.cruiseLock = 0;
      }
      stepBoost(ship, dt, Boolean(ship.wantBoost) && !pilot?.away);
    }
    const locked = Boolean(pilot?.jet && ship.cruiseLock && !pilot.away);
    const target = pilot?.away ? 12 : locked ? ship.cruiseLock : ship.boost ? 28 : ship.throttle * 16;
    ship.speed += (target - ship.speed) * Math.min(1, dt * 0.9);
    const rate = ship.steer * 0.55 * (0.45 + Math.min(1, Math.abs(ship.speed) / 16));
    ship.yaw += rate * dt;
    const { fx, fz } = yawVec(ship.yaw);
    ship.x += fx * ship.speed * dt;
    ship.z += fz * ship.speed * dt;
    keepOffPier(ship);
    ship.mineWait = Math.max(0, ship.mineWait - dt);
    if (!ship.bot) ship.torpedoWait = Math.max(0, ship.torpedoWait - dt);
    if (Math.hypot(ship.x, ship.z) > WORLD_R - 6) {
      ship.hp = 0;
      ledger.note(tick, "hull", { ship: ship.id, hp: 0, cause: "rim" });
      markSunk(ship, null);
    }
  }
  shoveBots();
}

function parkQuiet(now) {
  for (const human of humans) {
    const ship = ships.get(human.id);
    if (!ship || ship.bot) continue;
    if (human.away) {
      if (ship.hp > 0) {
        ship.throttle = 0.75;
        ship.steer = 0;
        ship.wantBoost = false;
        ship.boost = false;
        ship.cruiseLock = 0;
      }
      continue;
    }
    if (human.heard && now - human.heard < 700) continue;
    ship.throttle = 0;
    ship.steer = 0;
    ship.wantBoost = false;
    if (human.jet) {
      human.jet.gun = false;
      human.jet.bomb = false;
    }
  }
}

const jetCrashAt = new Map();

function awardJetCrash(byId, victimId, rounds) {
  const victim = ships.get(victimId);
  if (!victim || victim.hp <= 0) return;
  const key = `${byId}>${victimId}`;
  const now = Date.now();
  if (now - (jetCrashAt.get(key) || 0) < 900) return;
  jetCrashAt.set(key, now);
  const hits = Number.isFinite(rounds) ? rounds : 5;
  hurt(victim, hits * GUN_DAMAGE, byId, "crash", "crash");
}

function jetNose(jet) {
  const tip = 0.85;
  return {
    x0: jet.x,
    y0: jet.y,
    z0: jet.z,
    x1: jet.x + jet.nx * tip,
    y1: jet.y + jet.ny * tip,
    z1: jet.z + jet.nz * tip,
  };
}

function jetHitsShip(jet, ship) {
  if (!jet || !ship) return false;
  const nose = jetNose(jet);
  return hitsHull(ship, nose.x0, nose.y0, nose.z0, nose.x1, nose.y1, nose.z1);
}

function stepCrashes(now) {
  for (const human of humans) {
    const jet = human.jet;
    if (!jet || human.jetCrash) continue;
    const armed = human.jetSince && now - human.jetSince >= 750;
    if (!armed) continue;
    for (const ship of ships.values()) {
      if (ship.hp <= 0) continue;
      if (!jetHitsShip(jet, ship)) continue;
      awardJetCrash(human.id, ship.id, human.crashRounds);
      human.jetCrash = true;
      break;
    }
  }
}

function hitsHull(ship, x0, y0, z0, x1, y1, z1) {
  const { fx, fz } = yawVec(ship.yaw);
  const rx = -fz;
  const rz = fx;
  const oy = 1.6;
  const local = (x, y, z) => {
    const dx = x - ship.x;
    const dz = z - ship.z;
    return [dx * rx + dz * rz, y - oy, -(dx * fx + dz * fz)];
  };
  const a = local(x0, y0, z0);
  const b = local(x1, y1, z1);
  const clip = (origin, delta, min, max, range) => {
    if (Math.abs(delta) < 1e-8) return origin >= min && origin <= max;
    let tA = (min - origin) / delta;
    let tB = (max - origin) / delta;
    if (tA > tB) {
      const swap = tA;
      tA = tB;
      tB = swap;
    }
    range.t0 = Math.max(range.t0, tA);
    range.t1 = Math.min(range.t1, tB);
    return range.t0 <= range.t1;
  };
  for (const box of BOXES) {
    const range = { t0: 0, t1: 1 };
    if (!clip(a[0], b[0] - a[0], box[0], box[1], range)) continue;
    if (!clip(a[1], b[1] - a[1], box[2], box[3], range)) continue;
    if (!clip(a[2], b[2] - a[2], box[4], box[5], range)) continue;
    return true;
  }
  return false;
}

function hitsColumn(x0, z0, x1, z1) {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const len2 = dx * dx + dz * dz;
  for (const col of PIER_COLS) {
    let t = 0;
    if (len2 > 1e-8) t = Math.max(0, Math.min(1, ((col.x - x0) * dx + (col.z - z0) * dz) / len2));
    const gap = Math.hypot(x0 + dx * t - col.x, z0 + dz * t - col.z);
    if (gap <= PIER_R) return true;
  }
  return false;
}

function deckHit(ship, x, z) {
  return hitsHull(ship, x, 1.6, z, x, 1.6, z);
}

function hurt(ship, amount, killerId, kind = "hull", cause = "") {
  if (!ship || ship.hp <= 0 || amount <= 0) return;
  ship.hp -= amount;
  const killer = killerId ? ships.get(killerId) : null;
  ledger.note(tick, kind, {
    ship: ship.id,
    name: ship.name,
    hp: Math.max(0, ship.hp),
    by: killerId || "",
    byName: killer?.name || "",
    x: ship.x,
    z: ship.z,
    cause,
  });
  if (ship.hp <= 0) markSunk(ship, killerId);
}

function readPlane(msg) {
  const plane = msg && msg.plane;
  if (!plane || typeof plane !== "object") return null;
  const raw = [plane.x, plane.y, plane.z, plane.nx, plane.ny, plane.nz, plane.vx, plane.vy, plane.vz].map(Number);
  if (raw.some((n) => !Number.isFinite(n))) return false;
  const [x, y, z, nx, ny, nz, vx, vy, vz] = raw;
  if (Math.hypot(x, z) > WORLD_R + 40 || y < -8 || y > 140) return false;
  const len = Math.hypot(nx, ny, nz) || 1;
  return {
    x,
    y,
    z,
    nx: nx / len,
    ny: ny / len,
    nz: nz / len,
    vx: Math.max(-JET_MAX, Math.min(JET_MAX, vx)),
    vy: Math.max(-JET_MAX, Math.min(JET_MAX, vy)),
    vz: Math.max(-JET_MAX, Math.min(JET_MAX, vz)),
    gun: Boolean(plane.gun),
    bomb: Boolean(plane.bomb),
  };
}

function takePlane(human, ship, reported) {
  if (reported == null) {
    human.jet = null;
    human.jetNote = "";
    human.jetSince = 0;
    human.jetCrash = false;
    ship.cruiseLock = 0;
    return;
  }
  const reject = (cause) => {
    if (human.jetNote === cause) return;
    human.jetNote = cause;
    ledger.note(tick, "jet-reject", { ship: ship.id, cause });
  };
  if (reported === false) {
    reject("bounds");
    return;
  }
  const now = Date.now();
  const jet = human.jet;
  if (!jet) {
    const gap = Math.hypot(reported.x - ship.x, reported.z - ship.z);
    if (gap > 55 || reported.y > 28) {
      reject(gap > 55 ? "far" : "high");
      return;
    }
    human.jet = { ...reported, at: now };
    human.jetNote = "";
    human.jetSince = now;
    human.jetCrash = false;
    lockCruise(ship);
    ledger.note(tick, "jet-accept", { ship: ship.id, x: reported.x, y: reported.y, z: reported.z });
    return;
  }
  const dt = Math.max(0, (now - jet.at) / 1000);
  const step = Math.hypot(reported.x - jet.x, reported.y - jet.y, reported.z - jet.z);
  const allow = Math.max(8, JET_MAX * dt);
  if (step > allow) {
    Object.assign(jet, reported, { gun: false, bomb: false, at: now });
    reject("step");
    return;
  }
  human.jetNote = "";
  Object.assign(jet, reported, { at: now });
}

function stepPlanes(dt) {
  for (const human of humans) {
    const ship = ships.get(human.id);
    const jet = human.jet;
    if (!ship || ship.hp <= 0 || !jet) continue;
    ship.gunWait = Math.max(0, ship.gunWait - dt);
    ship.bombWait = Math.max(0, ship.bombWait - dt);
    const pace = Math.min(JET_MAX, Math.hypot(jet.vx, jet.vy, jet.vz));
    if (jet.gun && ship.gunWait <= 0) {
      ship.gunWait = GUN_INTERVAL;
      const round = {
        x: jet.x + jet.nx * 1.4,
        y: jet.y + jet.ny * 1.4,
        z: jet.z + jet.nz * 1.4,
        vx: jet.nx * (pace + 150),
        vy: jet.ny * (pace + 150),
        vz: jet.nz * (pace + 150),
        life: GUN_LIFE,
        owner: ship.id,
      };
      rounds.push(round);
      ledger.note(tick, "gun", { ship: ship.id, x: round.x, y: round.y, z: round.z });
      if (rounds.length > 120) rounds.shift();
    }
    if (jet.bomb && ship.bombWait <= 0) {
      ship.bombWait = BOMB_WAIT;
      const bomb = {
        x: jet.x,
        y: jet.y - 1.4,
        z: jet.z,
        vx: jet.nx * pace * 0.35,
        vy: jet.ny * pace * 0.2 - 2,
        vz: jet.nz * pace * 0.35,
        life: 6,
        owner: ship.id,
        armed: jet.y - 1.4,
      };
      bombs.push(bomb);
      ledger.note(tick, "bomb", { ship: ship.id, x: bomb.x, y: bomb.y, z: bomb.z });
      if (bombs.length > 24) bombs.shift();
    }
  }
}

function stepWeapons(dt) {
  for (const mine of mines) mine.age += dt;
  for (let i = mines.length - 1; i >= 0; i--) {
    const mine = mines[i];
    let hit = null;
    for (const ship of ships.values()) {
      if (ship.hp <= 0) continue;
      if (ship.id === mine.owner && mine.age < 1.2) continue;
      if (deckHit(ship, mine.x, mine.z)) hit = ship;
    }
    if (!hit && mine.age < 40) continue;
    if (hit) hurt(hit, MINE_DAMAGE, mine.owner, "hull", "mine");
    mines.splice(i, 1);
  }
  for (const fish of torpedoes) {
    fish.px = fish.x;
    fish.pz = fish.z;
    fish.age += dt;
    fish.x += fish.fx * TORPEDO_SPEED * dt;
    fish.z += fish.fz * TORPEDO_SPEED * dt;
  }
  for (let i = torpedoes.length - 1; i >= 0; i--) {
    const fish = torpedoes[i];
    const mineIndex = mines.findIndex((mine) => Math.hypot(mine.x - fish.x, mine.z - fish.z) <= 3.4);
    if (mineIndex < 0) continue;
    const mine = mines[mineIndex];
    ledger.note(tick, "splash", { x: (fish.x + mine.x) * 0.5, z: (fish.z + mine.z) * 0.5, cause: "torpedo" });
    mines.splice(mineIndex, 1);
    torpedoes.splice(i, 1);
  }
  const blown = new Set();
  for (let i = 0; i < torpedoes.length; i++) {
    if (blown.has(i)) continue;
    for (let j = i + 1; j < torpedoes.length; j++) {
      if (blown.has(j)) continue;
      const a = torpedoes[i];
      const b = torpedoes[j];
      if (Math.hypot(a.x - b.x, a.z - b.z) > 3.2) continue;
      blown.add(i);
      blown.add(j);
      ledger.note(tick, "splash", { x: (a.x + b.x) * 0.5, z: (a.z + b.z) * 0.5, cause: "torpedo" });
    }
  }
  for (let i = torpedoes.length - 1; i >= 0; i--) {
    const fish = torpedoes[i];
    if (blown.has(i)) {
      torpedoes.splice(i, 1);
      continue;
    }
    const x0 = fish.px;
    const z0 = fish.pz;
    if (hitsColumn(x0, z0, fish.x, fish.z)) {
      ledger.note(tick, "splash", { x: fish.x, z: fish.z, cause: "pier" });
      torpedoes.splice(i, 1);
      continue;
    }
    let hit = null;
    for (const ship of ships.values()) {
      if (ship.hp <= 0) continue;
      if (ship.id === fish.owner && fish.age < 0.7) continue;
      if (hitsHull(ship, x0, 1.6, z0, fish.x, 1.6, fish.z)) {
        hit = ship;
        break;
      }
    }
    if (hit) hurt(hit, TORPEDO_DAMAGE, fish.owner, "hull", "torpedo");
    if (hit || fish.age > 18 || Math.hypot(fish.x, fish.z) > WORLD_R) torpedoes.splice(i, 1);
  }
  for (let i = rounds.length - 1; i >= 0; i--) {
    const round = rounds[i];
    const x0 = round.x;
    const y0 = round.y;
    const z0 = round.z;
    round.life -= dt;
    round.x += round.vx * dt;
    round.y += round.vy * dt;
    round.z += round.vz * dt;
    let hit = null;
    if (round.life > 0 && round.y > 0) {
      for (const ship of ships.values()) {
        if (ship.hp <= 0 || ship.id === round.owner) continue;
        if (hitsHull(ship, x0, y0, z0, round.x, round.y, round.z)) {
          hit = ship;
          break;
        }
      }
    }
    if (hit) hurt(hit, GUN_DAMAGE, round.owner, "gun-hit", "gun");
    if (hit || round.life <= 0 || round.y <= 0) rounds.splice(i, 1);
  }
  for (let i = bombs.length - 1; i >= 0; i--) {
    const bomb = bombs[i];
    const x0 = bomb.x;
    const y0 = bomb.y;
    const z0 = bomb.z;
    bomb.vy -= 16 * dt;
    bomb.x += bomb.vx * dt;
    bomb.y += bomb.vy * dt;
    bomb.z += bomb.vz * dt;
    bomb.life -= dt;
    const fallen = bomb.armed - bomb.y > 1.5;
    let hit = null;
    if (fallen) {
      for (const ship of ships.values()) {
        if (ship.hp <= 0) continue;
        if (hitsHull(ship, x0, y0, z0, bomb.x, bomb.y, bomb.z)) {
          hit = ship;
          break;
        }
      }
    }
    if (hit) hurt(hit, BOMB_DAMAGE, bomb.owner, "bomb-hit", "bomb");
    if (hit || bomb.y <= 1.2 || bomb.life <= 0) {
      if (!hit && bomb.y <= 1.2) {
        for (const ship of ships.values()) {
          if (ship.hp <= 0) continue;
          const dist = Math.hypot(ship.x - bomb.x, ship.z - bomb.z);
          if (dist >= BOMB_RADIUS) continue;
          const amount = BOMB_DAMAGE * (1 - dist / BOMB_RADIUS);
          if (amount > 1) hurt(ship, amount, bomb.owner, "bomb-hit", "bomb");
        }
      }
      bombs.splice(i, 1);
    }
  }
}

function reap() {
  for (const ship of [...ships.values()]) {
    if (ship.hp > 0 || sinking(ship)) continue;
    if (ship.bot) {
      ships.delete(ship.id);
      continue;
    }
    const human = humanById(ship.id);
    if (human?.away) {
      const index = humans.findIndex((item) => item.id === ship.id);
      if (index >= 0) humans.splice(index, 1);
      sockets.delete(ship.id);
      ships.delete(ship.id);
      continue;
    }
    bench(ship.id);
  }
  assignSeats();
}

function snapshot(human, events = []) {
  const mine = ships.get(human.id);
  const jets = [];
  for (const other of humans) {
    if (!other.jet) continue;
    jets.push({
      id: other.id,
      x: other.jet.x,
      y: other.jet.y,
      z: other.jet.z,
      nx: other.jet.nx,
      ny: other.jet.ny,
      nz: other.jet.nz,
    });
  }
  return {
    t: "world",
    tick,
    id: human.id,
    seat: human.seat,
    ahead: human.ahead,
    queue: humans.filter((item) => item.seat === "queue").length,
    kills: mine?.kills ?? 0,
    feed,
    events,
    jets,
    ships: [...ships.values()].map((ship) => ({
      id: ship.id,
      name: ship.name,
      bot: ship.bot,
      x: ship.x,
      z: ship.z,
      yaw: ship.yaw,
      hp: Math.max(0, ship.hp),
      speed: ship.speed,
      kills: ship.kills,
      score: ship.score || 0,
      born: ship.born || 0,
      away: Boolean(humanById(ship.id)?.away),
    })),
    torpedoes: torpedoes.map((fish) => ({
      x: fish.x,
      z: fish.z,
      fx: fish.fx,
      fz: fish.fz,
      owner: fish.owner,
    })),
    mines: mines.map((mine) => ({ x: mine.x, z: mine.z, owner: mine.owner })),
    chutes: chutes.map((chute) => ({
      id: chute.id,
      x: chute.x,
      y: chute.y,
      z: chute.z,
      name: chute.name,
      falling: chute.falling,
    })),
    skybombs: skybombs.map((bomb) => ({ x: bomb.x, y: bomb.y, z: bomb.z })),
  };
}

function applyInput(human, input) {
  const ship = ships.get(human.id);
  if (!ship || human.seat !== "play") {
    human.jet = null;
    return;
  }
  if (ship.hp <= 0) {
    const reported = readPlane(input);
    if (!human.jet || !reported || reported === false) {
      human.jet = null;
      ship.cruiseLock = 0;
      return;
    }
    const ny = Math.min(reported.ny, -0.55);
    const flat = Math.hypot(reported.nx, reported.nz) || 1;
    const scale = Math.sqrt(Math.max(0.0001, 1 - ny * ny));
    human.jet.x = reported.x;
    human.jet.y = reported.y;
    human.jet.z = reported.z;
    human.jet.nx = (reported.nx / flat) * scale;
    human.jet.ny = ny;
    human.jet.nz = (reported.nz / flat) * scale;
    human.jet.vx = reported.vx;
    human.jet.vy = reported.vy;
    human.jet.vz = reported.vz;
    human.jet.gun = false;
    human.jet.bomb = false;
    human.jet.at = Date.now();
    if (reported.y < 1.4) human.jet = null;
    return;
  }
  ship.throttle = Math.max(-1, Math.min(1, Number(input.throttle) || 0));
  ship.steer = Math.max(-1, Math.min(1, Number(input.steer) || 0));
  ship.wantBoost = Boolean(input.boost);
  takePlane(human, ship, readPlane(input));
  if (input.mine && ship.mineWait <= 0) spawnMine(ship);
  if (input.torpedo && ship.torpedoWait <= 0) spawnTorpedo(ship);
}

const sockets = new Map();

function broadcast() {
  const events = ledger.drain();
  for (const human of humans) {
    const socket = sockets.get(human.id);
    if (socket && socket.readyState === 1) send(socket, snapshot(human, events));
  }
}

let acc = 0;
let last = Date.now();
setInterval(() => {
  const now = Date.now();
  acc += Math.min(0.1, (now - last) / 1000);
  last = now;
  while (acc >= TICK) {
    tick += 1;
    stepBots(TICK);
    parkQuiet(Date.now());
    stepShips(TICK);
    stepPlanes(TICK);
    stepCrashes(Date.now());
    stepWeapons(TICK);
    stepSeaChutes(TICK);
    stepSkybombs(TICK);
    reap();
    acc -= TICK;
  }
  broadcast();
}, 16);

function send(socket, obj) {
  if (socket.readyState === 1) socket.send(JSON.stringify(obj));
}

function dropAtom() {
  const bots = [...ships.values()].filter((ship) => ship.bot && ship.hp > 0 && !ship.clearing);
  if (bots.length === 0) return;
  let doomed = bots[0];
  for (const bot of bots) if (bot.hp > doomed.hp) doomed = bot;
  beginClear(doomed);
}

function freshHuman() {
  return {
    id: `p-${Math.random().toString(36).slice(2, 10)}`,
    token: `${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`,
    name: "Carrier",
    seat: "watch",
    ahead: 0,
    away: false,
    mineEdge: false,
    torpedoEdge: false,
    atomEdge: false,
    jet: null,
    jetNote: "",
    heard: 0,
    crashRounds: 5,
    jetSince: 0,
    jetCrash: false,
    jetPrev: null,
    retire: () => {},
    dropAt: 0,
    healAt: 0,
  };
}

function sendWelcome(socket, human, extra = {}) {
  send(socket, {
    ...snapshot(human),
    t: "welcome",
    resume: human.seat === "play" ? human.token : "",
    resumed: Boolean(extra.resumed),
    resumeMiss: extra.resumeMiss || "",
  });
}

function attach(socket) {
  let human = freshHuman();
  let retired = false;
  human.retire = () => {
    retired = true;
  };
  humans.push(human);
  sockets.set(human.id, socket);
  assignSeats();

  const claim = (token) => {
    if (!token || typeof token !== "string") return "gone";
    const old = humans.find((item) => item !== human && item.token === token);
    if (!old) return "gone";
    const ship = ships.get(old.id);
    if (!ship || ship.hp <= 0) return "gone";
    if (!old.away && old.heard && Date.now() - old.heard < 2000) return "busy";
    old.retire?.();
    const oldSocket = sockets.get(old.id);
    sockets.delete(human.id);
    const index = humans.indexOf(human);
    if (index >= 0) humans.splice(index, 1);
    ships.delete(human.id);
    if (oldSocket && oldSocket !== socket) {
      try {
        oldSocket.close();
      } catch {
        /* already closing */
      }
    }
    human = old;
    human.away = false;
    human.heard = Date.now();
    human.retire = () => {
      retired = true;
    };
    sockets.set(human.id, socket);
    return "ok";
  };

  const promote = (name) => {
    human.name = claimName(name, human.id);
    human.seat = "play";
    human.away = false;
    const index = humans.indexOf(human);
    if (index >= 0) humans.splice(index, 1);
    humans.push(human);
  };

  socket.on("message", (raw) => {
    try {
      const msg = JSON.parse(String(raw));
      if (msg.t === "hello" && typeof msg.name === "string") {
        let resumed = false;
        let resumeMiss = "";
        const wantsSeat = !msg.watch && typeof msg.resume === "string" && msg.resume;
        if (wantsSeat) {
          const result = claim(msg.resume);
          resumed = result === "ok";
          if (!resumed) resumeMiss = result;
        }
        if (!resumed) {
          if (msg.watch || wantsSeat) {
            human.seat = "watch";
            human.name = "Spectator";
            human.away = false;
            if (ships.has(human.id)) ships.delete(human.id);
          } else {
            promote(msg.name);
          }
        }
        assignSeats();
        const ship = ships.get(human.id);
        if (ship && !resumed) ship.name = human.name;
        sendWelcome(socket, human, { resumed, resumeMiss });
      }
      if (msg.t === "deploy" && typeof msg.name === "string") {
        let resumed = false;
        if (typeof msg.resume === "string" && msg.resume) {
          const result = claim(msg.resume);
          resumed = result === "ok";
        }
        if (!resumed) promote(msg.name);
        assignSeats();
        const ship = ships.get(human.id);
        if (ship && !resumed) ship.name = human.name;
        sendWelcome(socket, human, { resumed, resumeMiss: "" });
      }
      if (msg.t === "in") {
        human.heard = Date.now();
        if (human.away) human.away = false;
        if (typeof msg.crashRounds === "number" && Number.isFinite(msg.crashRounds)) {
          human.crashRounds = Math.max(0, Math.min(20, Math.round(msg.crashRounds)));
        }
        if (typeof msg.bombFall === "number" && Number.isFinite(msg.bombFall)) {
          bombFall = Math.max(0.6, Math.min(12, msg.bombFall));
        }
        if (typeof msg.bombHeight === "number" && Number.isFinite(msg.bombHeight)) {
          bombHeight = Math.max(80, Math.min(1400, msg.bombHeight));
        }
        if (typeof msg.botDrive === "number" && Number.isFinite(msg.botDrive)) botDrive = Math.max(0.35, Math.min(2, msg.botDrive));
        if (typeof msg.botAim === "number" && Number.isFinite(msg.botAim)) botAim = Math.max(0.25, Math.min(2.5, msg.botAim));
        if (typeof msg.botNerve === "number" && Number.isFinite(msg.botNerve)) botNerve = Math.max(0.35, Math.min(2.5, msg.botNerve));
        if (msg.drop && typeof msg.drop === "object") {
          const x = Number(msg.drop.x);
          const y = Number(msg.drop.y);
          const z = Number(msg.drop.z);
          if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z) && Date.now() - (human.dropAt || 0) > 400) {
            human.dropAt = Date.now();
            const named = ships.get(human.id);
            dropChute(human.id, named?.name || human.name, x, y, z);
          }
        }
        const atomDown = Boolean(msg.atom) && !human.atomEdge;
        human.atomEdge = Boolean(msg.atom);
        if (atomDown) dropAtom();
        const mineDown = Boolean(msg.mine) && !human.mineEdge;
        const torpedoDown = Boolean(msg.torpedo) && !human.torpedoEdge;
        human.mineEdge = Boolean(msg.mine);
        human.torpedoEdge = Boolean(msg.torpedo);
        if (msg.heal === "raft" && Date.now() - (human.healAt || 0) >= 700) {
          const healed = ships.get(human.id);
          if (healed && healed.hp > 0) {
            human.healAt = Date.now();
            healed.hp = Math.min(MAX_HP, healed.hp + MAX_HP * 0.33);
            ledger.note(tick, "heal", { ship: healed.id, name: healed.name, hp: healed.hp, cause: "raft" });
          }
        }
        if (msg.heal === "chute" && Date.now() - (human.healAt || 0) >= 350) {
          const healed = ships.get(human.id);
          if (healed && healed.hp > 0) {
            human.healAt = Date.now();
            const taken = takeChute(
              human,
              Number(msg.chuteId) || 0,
              typeof msg.chuteOwner === "string" ? msg.chuteOwner : "",
              msg.plane,
            );
            const pilot = taken?.name || (typeof msg.chuteOwner === "string" ? msg.chuteOwner : "");
            if (pilot) {
              healed.hp = Math.min(MAX_HP, healed.hp + MAX_HP * 0.066);
              notePickup(healed, pilot);
            }
          }
        }
        applyInput(human, { ...msg, mine: mineDown, torpedo: torpedoDown });
        if (typeof msg.jetCrash === "string" && msg.jetCrash.includes(">") && human.jet && !human.jetCrash) {
          const [byId, victimId] = msg.jetCrash.split(">");
          const victim = ships.get(victimId);
          const armed = human.jetSince && Date.now() - human.jetSince >= 750;
          if (byId === human.id && victim && armed && jetHitsShip(human.jet, victim)) {
            awardJetCrash(byId, victimId, human.crashRounds);
            human.jetCrash = true;
          }
        }
      }
    } catch {
      /* ignore a bad frame */
    }
  });
  const drop = () => {
    if (retired) return;
    sockets.delete(human.id);
    const ship = ships.get(human.id);
    const keep = ship && human.seat === "play" && (ship.hp > 0 || sinking(ship));
    if (!keep) {
      const index = humans.findIndex((item) => item.id === human.id);
      if (index >= 0) humans.splice(index, 1);
      if (ship) ships.delete(human.id);
      assignSeats();
      return;
    }
    human.away = true;
    human.heard = 0;
    human.jet = null;
    human.jetSince = 0;
    human.jetCrash = false;
    if (ship.hp > 0) {
      ship.steer = 0;
      ship.wantBoost = false;
      ship.boost = false;
      ship.throttle = 0.75;
      ship.cruiseLock = 0;
    }
    assignSeats();
  };
  socket.on("close", drop);
  socket.on("error", drop);
}

const here = dirname(fileURLToPath(import.meta.url));
const pageFile = join(here, "index.html");
const publicDir = resolve(here, "..", "public");
const types = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
  ".glb": "model/gltf-binary",
  ".wasm": "application/wasm",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
};

const http = createServer((req, res) => {
  const path = decodeURIComponent((req.url || "/").split("?")[0]);
  if (path === "/health") {
    res.writeHead(200, { "content-type": "text/plain" });
    res.end("ok");
    return;
  }
  if (process.env.PREVIEW_QUEUE === "1" && path === "/" && !String(req.url || "").includes("look=")) {
    res.writeHead(302, { location: "/?look=queue" });
    res.end();
    return;
  }
  if ((path === "/" || path === "/index.html") && existsSync(pageFile) && process.env.DEV_PAGE !== "1") {
    res.writeHead(200, {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
    });
    res.end(readFileSync(pageFile));
    return;
  }
  const rel = path.replace(/^\/+/, "");
  if (rel && !rel.includes("..")) {
    const file = resolve(publicDir, rel);
    if (file.startsWith(publicDir + "/") && existsSync(file) && statSync(file).isFile()) {
      const type = types[extname(file).toLowerCase()] || "application/octet-stream";
      res.writeHead(200, { "content-type": type, "cache-control": "public, max-age=86400" });
      res.end(readFileSync(file));
      return;
    }
  }
  const headers = { ...req.headers, host: "127.0.0.1:8080" };
  const upstream = forward(
    {
      hostname: "127.0.0.1",
      port: 8080,
      path: req.url,
      method: req.method,
      headers,
    },
    (up) => {
      res.writeHead(up.statusCode || 502, up.headers);
      up.pipe(res);
    },
  );
  upstream.on("error", () => {
    if (res.headersSent) return;
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not found");
  });
  req.pipe(upstream);
});

const wss = new WebSocketServer({ noServer: true });
http.on("upgrade", (req, socket, head) => {
  const path = (req.url || "").split("?")[0];
  if (path === "/sea") {
    wss.handleUpgrade(req, socket, head, (ws) => attach(ws));
    return;
  }
  if (process.env.DEV_PAGE !== "1") {
    socket.destroy();
    return;
  }
  const upstream = connectTcp(8080, "127.0.0.1", () => {
    const headers = { ...req.headers, host: "127.0.0.1:8080" };
    const lines = [`${req.method || "GET"} ${req.url} HTTP/1.1`];
    for (const [key, value] of Object.entries(headers)) {
      if (value == null) continue;
      lines.push(`${key}: ${Array.isArray(value) ? value.join(", ") : value}`);
    }
    upstream.write(`${lines.join("\r\n")}\r\n\r\n`);
    if (head?.length) upstream.write(head);
    socket.pipe(upstream);
    upstream.pipe(socket);
  });
  upstream.on("error", () => socket.destroy());
  socket.on("error", () => upstream.destroy());
});

http.listen(PORT, process.env.HOST || "0.0.0.0", () => {
  const bound = http.address();
  const port = bound && typeof bound === "object" ? bound.port : PORT;
  console.log(`[sea] listening on ${port} world ${WORLD_R}`);
});
