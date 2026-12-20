import { readControls } from "@/game/input";
import { lobby } from "@/game/lobby";
import { pushPose, peers } from "@/game/peers";
import { ship } from "@/game/sim";

export type SeaShip = {
  id: string;
  name: string;
  bot: boolean;
  x: number;
  z: number;
  yaw: number;
  hp: number;
  speed: number;
};

export const sea = {
  on: false,
  id: "",
  seat: "play" as "play" | "queue",
  ahead: 0,
  ships: [] as SeaShip[],
};

let socket: WebSocket | null = null;
let timer = 0;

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
    if (peer.humanId !== item.id) peer.hp = item.hp;
    peer.humanId = item.id;
    peer.name = item.name;
    peer.maxHp = 540;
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
    ship.hp = me.hp;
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
    const pfx = -Math.sin(drawn.yaw);
    const pfz = -Math.cos(drawn.yaw);
    pushPose(item.id, {
      name: item.name,
      x: drawn.x,
      z: drawn.z,
      yaw: drawn.yaw,
      hp: item.hp,
      speed: drawn.speed,
      jet: null,
    });
    peer.fx = pfx;
    peer.fz = pfz;
  }
  return local;
}

function applyWorld(data: { id?: string; seat?: "play" | "queue"; ahead?: number; ships?: SeaShip[] }) {
  if (data.id) sea.id = data.id;
  sea.seat = data.seat === "queue" ? "queue" : "play";
  sea.ahead = data.ahead ?? 0;
  sea.ships = data.ships ?? [];
  sea.on = true;
  lobby.seat = "play";
  lobby.ahead = sea.ahead;
  lobby.selfId = sea.id;
  lobby.players = sea.ships.map((item) => ({ id: item.id, name: item.name }));
  if (lobby.watch >= lobby.players.length) lobby.watch = 0;
  if (sea.ships.length > 0) {
    history.push({ t: performance.now(), ships: sea.ships });
    if (history.length > 12) history.shift();
  }
  showShips(sea.ships);
  const me = sea.ships.find((item) => item.id === sea.id);
  if (me) ship.hp = me.hp;
}

export function connectSea(name: string) {
  if (socket && socket.readyState !== WebSocket.CLOSED) return;
  const ws = new WebSocket(socketUrl());
  socket = ws;
  const fail = window.setTimeout(() => {
    if (!sea.on) {
      ws.close();
      socket = null;
    }
  }, 2000);
  ws.onopen = () => {
    window.clearTimeout(fail);
    ws.send(JSON.stringify({ t: "hello", name }));
  };
  ws.onmessage = (event) => {
    try {
      const data = JSON.parse(String(event.data)) as { t?: string };
      if (data.t === "welcome" || data.t === "world") applyWorld(data as never);
    } catch {
      /* ignore */
    }
  };
  ws.onclose = () => {
    window.clearTimeout(fail);
    if (socket === ws) socket = null;
    sea.on = false;
  };
  timer = window.setInterval(() => {
    if (!sea.on || ws.readyState !== WebSocket.OPEN) return;
    const controls = readControls();
    ws.send(
      JSON.stringify({
        t: "in",
        throttle: controls.throttle,
        steer: controls.steer,
        boost: controls.boostHeld,
        mine: controls.bombHeld,
        torpedo: controls.torpedoHeld,
      }),
    );
  }, 16);
}

export function selfShip() {
  return sea.ships.find((item) => item.id === sea.id) ?? null;
}
