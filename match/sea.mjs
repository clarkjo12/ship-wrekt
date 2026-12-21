/**
 * Authoritative match. Browsers send inputs. This process owns ships, bots,
 * damage, and the queue. One WebSocket each, at /sea. No browser-to-browser link.
 *
 *   PORT=8090 node match/sea.mjs
 *   WORLD_R=947 for the current preview client. The shipped disc is 1114
 *   unless WORLD_R is set, so a redeploy matches the live client.
 */
import { readFileSync, existsSync, statSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer, request as forward } from "node:http";
import { WebSocketServer } from "ws";

const PORT = Number(process.env.PORT || 8090);
const WORLD_R = Number(process.env.WORLD_R || 1114);
const MAX_HP = 540;
const SEATS = 3;
const TICK = 1 / 60;
const MINE_RELOAD = 7;
const MINE_DAMAGE = 76;
const TORPEDO_RELOAD = 15;
const TORPEDO_SPEED = 46;
const TORPEDO_DAMAGE = 180;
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
const feed = [];
let nextBot = 1;
let feedSerial = 1;

function yawVec(yaw) {
  return { fx: -Math.sin(yaw), fz: -Math.cos(yaw) };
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

function makeShip(id, name, bot) {
  const spot = spawnSpot(living(id));
  const x = spot.x;
  const z = spot.z;
  return {
    id,
    name,
    bot,
    x,
    z,
    yaw: Math.atan2(x, z),
    speed: 8,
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
    playing: true,
    sunkAge: 0,
    calm: CALM,
    credited: false,
    kills: 0,
  };
}

function sinking(ship) {
  return ship.hp <= 0 && ship.sunkAge < 8.2;
}

function credit(victim, killerId) {
  if (victim.hp > 0 || victim.credited) return;
  victim.credited = true;
  const killer = killerId ? ships.get(killerId) : null;
  const name = killer && killer.id !== victim.id ? killer.name : "Falls";
  if (killer && killer.id !== victim.id) killer.kills += 1;
  feed.unshift({ id: feedSerial++, killer: name, victim: victim.name });
  if (feed.length > 8) feed.pop();
}

function markSunk(ship, killerId) {
  if (ship.hp > 0) return;
  ship.hp = 0;
  ship.speed = 0;
  ship.throttle = 0;
  credit(ship, killerId);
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
  const bots = [...ships.values()].filter((ship) => ship.bot && ship.playing && (ship.hp > 0 || sinking(ship)));
  while (bots.length < need) {
    const id = `bot-${nextBot++}`;
    const ship = makeShip(id, callsign(), true);
    ships.set(id, ship);
    bots.push(ship);
  }
  const extras = bots.slice(need);
  for (const bot of extras) ships.delete(bot.id);
}

function assignSeats() {
  humans.forEach((human, index) => {
    human.seat = index < SEATS ? "play" : "queue";
    human.ahead = Math.max(0, index - SEATS);
  });
  for (const human of humans) {
    if (human.seat === "play") {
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

function stepBots(dt) {
  for (const ship of ships.values()) {
    if (!ship.bot || ship.hp <= 0) continue;
    ship.calm = Math.max(0, ship.calm - dt);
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
      ship.throttle = 0.45;
      ship.steer = radius > SPAWN_RIM - 20 ? side * 0.35 : 0.1 * side;
    } else {
      const aimX = nearest.x;
      const aimZ = nearest.z;
      const want = Math.atan2(-(aimX - ship.x), -(aimZ - ship.z));
      const delta = wrap(want - ship.yaw);
      if (best < STANDOFF) {
        ship.steer = side;
        ship.throttle = 0.4;
        wantBoost = false;
      } else {
        ship.steer = Math.max(-1, Math.min(1, delta * 1.4));
        ship.throttle = 0.62;
        wantBoost = best > 860 && best < 1400 && Math.abs(delta) < 0.35;
      }
      ship.torpedoWait -= dt;
      if (ship.torpedoWait <= 0 && best > 300 && best < 640 && Math.abs(delta) < 0.28) {
        const { fx, fz } = yawVec(ship.yaw);
        torpedoes.push({
          x: ship.x + fx * 22,
          z: ship.z + fz * 22,
          fx,
          fz,
          by: ship.name,
          owner: ship.id,
          age: 0,
        });
        ship.torpedoWait = TORPEDO_RELOAD;
      }
      if (ship.mineWait <= 0 && best < 160 && Math.abs(delta) > 1.2) {
        const { fx, fz } = yawVec(ship.yaw);
        mines.push({ x: ship.x - fx * 22, z: ship.z - fz * 22, owner: ship.id, age: 0 });
        ship.mineWait = MINE_RELOAD;
      }
    }
    stepBoost(ship, dt, wantBoost);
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
    if (ship.hp <= 0) {
      ship.sunkAge += dt;
      ship.speed = 0;
      ship.throttle = 0;
      continue;
    }
    if (!ship.bot) stepBoost(ship, dt, ship.wantBoost);
    const target = ship.boost ? 28 : ship.throttle * 16;
    ship.speed += (target - ship.speed) * Math.min(1, dt * 0.9);
    const rate = ship.steer * 0.55 * (0.45 + Math.min(1, Math.abs(ship.speed) / 16));
    ship.yaw += rate * dt;
    const { fx, fz } = yawVec(ship.yaw);
    ship.x += fx * ship.speed * dt;
    ship.z += fz * ship.speed * dt;
    ship.mineWait = Math.max(0, ship.mineWait - dt);
    if (!ship.bot) ship.torpedoWait = Math.max(0, ship.torpedoWait - dt);
    if (Math.hypot(ship.x, ship.z) > WORLD_R - 6) {
      ship.hp = 0;
      markSunk(ship, null);
    }
  }
  shoveBots();
}

function hullHit(ship, x, z) {
  const { fx, fz } = yawVec(ship.yaw);
  const rx = -fz;
  const rz = fx;
  const dx = x - ship.x;
  const dz = z - ship.z;
  const beam = dx * rx + dz * rz;
  const along = -(dx * fx + dz * fz);
  return Math.abs(beam) < 5.4 && along > -15.9 && along < 16.2;
}

function stepWeapons(dt) {
  for (const mine of mines) mine.age += dt;
  for (let i = mines.length - 1; i >= 0; i--) {
    const mine = mines[i];
    let hit = null;
    for (const ship of ships.values()) {
      if (ship.hp <= 0) continue;
      if (ship.id === mine.owner && mine.age < 1.2) continue;
      if (hullHit(ship, mine.x, mine.z) || Math.hypot(ship.x - mine.x, ship.z - mine.z) < 14) hit = ship;
    }
    if (!hit && mine.age < 40) continue;
    if (hit) {
      hit.hp -= MINE_DAMAGE;
      if (hit.hp <= 0) markSunk(hit, mine.owner);
    }
    mines.splice(i, 1);
  }
  for (let i = torpedoes.length - 1; i >= 0; i--) {
    const fish = torpedoes[i];
    fish.age += dt;
    fish.x += fish.fx * TORPEDO_SPEED * dt;
    fish.z += fish.fz * TORPEDO_SPEED * dt;
    let hit = null;
    for (const ship of ships.values()) {
      if (ship.hp <= 0 || ship.id === fish.owner) continue;
      if (hullHit(ship, fish.x, fish.z) || Math.hypot(ship.x - fish.x, ship.z - fish.z) < 10) hit = ship;
    }
    if (hit) {
      hit.hp -= TORPEDO_DAMAGE;
      if (hit.hp <= 0) markSunk(hit, fish.owner);
    }
    if (hit || fish.age > 18 || Math.hypot(fish.x, fish.z) > WORLD_R) torpedoes.splice(i, 1);
  }
}

function reap() {
  for (const ship of [...ships.values()]) {
    if (ship.hp > 0 || sinking(ship)) continue;
    if (ship.bot) {
      ships.delete(ship.id);
      continue;
    }
    bench(ship.id);
  }
  assignSeats();
}

function snapshot(human) {
  const mine = ships.get(human.id);
  return {
    t: "world",
    id: human.id,
    seat: human.seat,
    ahead: human.ahead,
    kills: mine?.kills ?? 0,
    feed,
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
    })),
  };
}

function applyInput(human, input) {
  const ship = ships.get(human.id);
  if (!ship || human.seat !== "play" || ship.hp <= 0) return;
  ship.throttle = Math.max(-1, Math.min(1, Number(input.throttle) || 0));
  ship.steer = Math.max(-1, Math.min(1, Number(input.steer) || 0));
  ship.wantBoost = Boolean(input.boost);
  if (input.mine && ship.mineWait <= 0) {
    const { fx, fz } = yawVec(ship.yaw);
    mines.push({ x: ship.x - fx * 22, z: ship.z - fz * 22, owner: ship.id, age: 0 });
    ship.mineWait = MINE_RELOAD;
  }
  if (input.torpedo && ship.torpedoWait <= 0) {
    const { fx, fz } = yawVec(ship.yaw);
    torpedoes.push({
      x: ship.x + fx * 22,
      z: ship.z + fz * 22,
      fx,
      fz,
      by: ship.name,
      owner: ship.id,
      age: 0,
    });
    ship.torpedoWait = TORPEDO_RELOAD;
  }
}

const sockets = new Map();

function broadcast() {
  for (const human of humans) {
    const socket = sockets.get(human.id);
    if (socket && socket.readyState === 1) send(socket, snapshot(human));
  }
}

let acc = 0;
let last = Date.now();
setInterval(() => {
  const now = Date.now();
  acc += Math.min(0.1, (now - last) / 1000);
  last = now;
  while (acc >= TICK) {
    stepBots(TICK);
    stepShips(TICK);
    stepWeapons(TICK);
    reap();
    acc -= TICK;
  }
  broadcast();
}, 16);

function send(socket, obj) {
  if (socket.readyState === 1) socket.send(JSON.stringify(obj));
}

function attach(socket) {
  const id = `p-${Math.random().toString(36).slice(2, 10)}`;
  const human = { id, name: "Carrier", seat: "queue", ahead: 0, mineEdge: false, torpedoEdge: false };
  humans.push(human);
  sockets.set(id, socket);
  assignSeats();
  send(socket, { ...snapshot(human), t: "welcome" });
  socket.on("message", (raw) => {
    try {
      const msg = JSON.parse(String(raw));
      if (msg.t === "hello" && typeof msg.name === "string") {
        human.name = msg.name.slice(0, 18) || human.name;
        const ship = ships.get(id);
        if (ship) ship.name = human.name;
      }
      if (msg.t === "in") {
        const mineDown = Boolean(msg.mine) && !human.mineEdge;
        const torpedoDown = Boolean(msg.torpedo) && !human.torpedoEdge;
        human.mineEdge = Boolean(msg.mine);
        human.torpedoEdge = Boolean(msg.torpedo);
        applyInput(human, { ...msg, mine: mineDown, torpedo: torpedoDown });
      }
    } catch {
      /* ignore a bad frame */
    }
  });
  const drop = () => {
    sockets.delete(id);
    const index = humans.findIndex((item) => item.id === id);
    if (index >= 0) humans.splice(index, 1);
    ships.delete(id);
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
  ".webp": "image/webp",
  ".glb": "model/gltf-binary",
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
  if ((path === "/" || path === "/index.html") && existsSync(pageFile)) {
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
  const upstream = forward(
    {
      hostname: "127.0.0.1",
      port: 8080,
      path: req.url,
      method: req.method,
      headers: req.headers,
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
  if (path !== "/sea") {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => attach(ws));
});

http.listen(PORT, "0.0.0.0", () => {
  console.log(`[sea] listening on ${PORT} world ${WORLD_R}`);
});
