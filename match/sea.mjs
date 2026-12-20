/**
 * Authoritative match. Browsers send inputs. This process owns ships, bots,
 * damage, and the queue. One WebSocket each, at /sea. No browser-to-browser link.
 *
 *   PORT=8090 node match/sea.mjs
 */
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "node:http";
import { WebSocketServer } from "ws";

const PORT = Number(process.env.PORT || 8090);
const WORLD_R = 1114;
const MAX_HP = 540;
const SEATS = 3;
const TICK = 1 / 60;
const MINE_RELOAD = 7;
const MINE_DAMAGE = 76;
const TORPEDO_RELOAD = 15;
const TORPEDO_SPEED = 46;
const TORPEDO_DAMAGE = 180;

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
const humans = [];
const ships = new Map();
const mines = [];
const torpedoes = [];
let nextBot = 1;

function yawVec(yaw) {
  return { fx: -Math.sin(yaw), fz: -Math.cos(yaw) };
}

function makeShip(id, name, bot) {
  const others = [...ships.values()].filter((ship) => ship.hp > 0);
  let x = 420;
  let z = 0;
  let bestGap = -1;
  for (let attempt = 0; attempt < 40; attempt++) {
    const dist = 240 + Math.random() * 560;
    const ang = Math.random() * Math.PI * 2;
    const tx = Math.cos(ang) * dist;
    const tz = Math.sin(ang) * dist;
    let gap = 1e9;
    for (const other of others) gap = Math.min(gap, Math.hypot(other.x - tx, other.z - tz));
    if (gap > bestGap) {
      bestGap = gap;
      x = tx;
      z = tz;
    }
    if (gap >= 560) break;
  }
  const yaw = Math.random() * Math.PI * 2;
  return {
    id,
    name,
    bot,
    x,
    z,
    yaw,
    speed: 8,
    hp: MAX_HP,
    maxHp: MAX_HP,
    throttle: 0,
    steer: 0,
    boost: false,
    mineWait: 2,
    torpedoWait: 4,
    playing: true,
  };
}

function playingShips() {
  return [...ships.values()].filter((ship) => ship.playing && ship.hp > 0);
}

function fillBots() {
  const pilots = humans.filter((human) => human.seat === "play");
  const need = Math.max(0, SEATS - pilots.length);
  const bots = [...ships.values()].filter((ship) => ship.bot && ship.playing && ship.hp > 0);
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
      if (!ships.has(human.id) || ships.get(human.id).hp <= 0) {
        const ship = makeShip(human.id, human.name, false);
        ships.set(human.id, ship);
      } else {
        ships.get(human.id).playing = true;
        ships.get(human.id).name = human.name;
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
    ship.throttle = best < 32 ? 0.75 : 1;
    ship.boost = best < 520 && best > 36;
    if (nearest) {
      const lead = yawVec(nearest.yaw);
      const side = ship.id.charCodeAt(ship.id.length - 1) % 2 === 0 ? 1 : -1;
      const ahead = Math.min(42, best * 0.18);
      const aimX = nearest.x + lead.fx * ahead + lead.fz * side * 16;
      const aimZ = nearest.z + lead.fz * ahead - lead.fx * side * 16;
      const want = Math.atan2(-(aimX - ship.x), -(aimZ - ship.z));
      let delta = want - ship.yaw;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      const gain = best < 70 ? 1.2 : 2.1;
      ship.steer = Math.max(-1, Math.min(1, delta * gain));
      if (best < 30) ship.steer *= 0.4;
      ship.torpedoWait -= dt;
      if (ship.torpedoWait <= 0 && best > 40 && best < 720 && Math.abs(delta) < 0.55) {
        const { fx, fz } = yawVec(ship.yaw);
        torpedoes.push({ x: ship.x, z: ship.z, fx, fz, by: ship.name, owner: ship.id, age: 0 });
        ship.torpedoWait = TORPEDO_RELOAD;
      }
      if (ship.mineWait <= 0 && best < 200 && Math.abs(delta) > 1.1) {
        const { fx, fz } = yawVec(ship.yaw);
        mines.push({ x: ship.x - fx * 22, z: ship.z - fz * 22, owner: ship.id, age: 0 });
        ship.mineWait = 6;
      }
    } else {
      ship.steer = 0;
    }
  }
}

function stepShips(dt) {
  for (const ship of ships.values()) {
    if (ship.hp <= 0) continue;
    const target = ship.boost ? 28 : ship.throttle * 16;
    ship.speed += (target - ship.speed) * Math.min(1, dt * 0.9);
    const rate = ship.steer * 0.55 * (0.45 + Math.min(1, Math.abs(ship.speed) / 16));
    ship.yaw += rate * dt;
    const { fx, fz } = yawVec(ship.yaw);
    ship.x += fx * ship.speed * dt;
    ship.z += fz * ship.speed * dt;
    ship.mineWait = Math.max(0, ship.mineWait - dt);
    ship.torpedoWait = Math.max(0, ship.torpedoWait - dt);
    if (Math.hypot(ship.x, ship.z) > WORLD_R - 6) ship.hp = 0;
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
      if (Math.hypot(ship.x - mine.x, ship.z - mine.z) < 16) hit = ship;
    }
    if (!hit && mine.age < 40) continue;
    if (hit) hit.hp -= MINE_DAMAGE;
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
      if (Math.hypot(ship.x - fish.x, ship.z - fish.z) < 10) hit = ship;
    }
    if (hit) hit.hp -= TORPEDO_DAMAGE;
    if (hit || fish.age > 18 || Math.hypot(fish.x, fish.z) > WORLD_R) torpedoes.splice(i, 1);
  }
}

function reap() {
  for (const ship of [...ships.values()]) {
    if (ship.hp > 0) continue;
    if (ship.bot) {
      ships.delete(ship.id);
      continue;
    }
    bench(ship.id);
  }
  assignSeats();
}

function snapshot(human) {
  return {
    t: "world",
    id: human.id,
    seat: human.seat,
    ahead: human.ahead,
    ships: [...ships.values()].map((ship) => ({
      id: ship.id,
      name: ship.name,
      bot: ship.bot,
      x: ship.x,
      z: ship.z,
      yaw: ship.yaw,
      hp: Math.max(0, ship.hp),
      speed: ship.speed,
    })),
  };
}

function applyInput(human, input) {
  const ship = ships.get(human.id);
  if (!ship || human.seat !== "play") return;
  ship.throttle = Math.max(-1, Math.min(1, Number(input.throttle) || 0));
  ship.steer = Math.max(-1, Math.min(1, Number(input.steer) || 0));
  ship.boost = Boolean(input.boost);
  if (input.mine && ship.mineWait <= 0) {
    const { fx, fz } = yawVec(ship.yaw);
    mines.push({ x: ship.x - fx * 22, z: ship.z - fz * 22, owner: ship.id, age: 0 });
    ship.mineWait = MINE_RELOAD;
  }
  if (input.torpedo && ship.torpedoWait <= 0) {
    const { fx, fz } = yawVec(ship.yaw);
    torpedoes.push({ x: ship.x, z: ship.z, fx, fz, by: ship.name, owner: ship.id, age: 0 });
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
  send(socket, { t: "welcome", id });
  socket.on("message", (raw) => {
    try {
      const msg = JSON.parse(String(raw));
      if (msg.t === "hello" && typeof msg.name === "string") {
        human.name = msg.name.slice(0, 18) || human.name;
        const ship = ships.get(id);
        if (ship) ship.name = human.name;
      }
      if (msg.t === "in") {
        const mine = Boolean(msg.mine) && !human.mineEdge;
        const torpedo = Boolean(msg.torpedo) && !human.torpedoEdge;
        human.mineEdge = Boolean(msg.mine);
        human.torpedoEdge = Boolean(msg.torpedo);
        applyInput(human, { ...msg, mine, torpedo });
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

const pageFile = join(dirname(fileURLToPath(import.meta.url)), "index.html");

const http = createServer((req, res) => {
  const path = (req.url || "/").split("?")[0];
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
  res.writeHead(404, { "content-type": "text/plain" });
  res.end("not found");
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
  console.log(`[sea] listening on ${PORT}`);
});
