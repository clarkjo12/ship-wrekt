import { readControls } from "@/game/input";
import { lobby } from "@/game/lobby";
import { pushPose, peers } from "@/game/peers";
import { ship, shot } from "@/game/sim";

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
    peer.humanId = item.id;
    peer.name = item.name;
    peer.hp = item.hp;
    peer.maxHp = 540;
    const fx = -Math.sin(item.yaw);
    const fz = -Math.cos(item.yaw);
    pushPose(item.id, {
      name: item.name,
      x: item.x,
      z: item.z,
      yaw: item.yaw,
      hp: item.hp,
      speed: item.speed,
      jet: null,
    });
    peer.fx = fx;
    peer.fz = fz;
  }
}

function applyWorld(data: { id?: string; seat?: "play" | "queue"; ahead?: number; ships?: SeaShip[] }) {
  if (data.id) sea.id = data.id;
  sea.seat = data.seat === "queue" ? "queue" : "play";
  sea.ahead = data.ahead ?? 0;
  sea.ships = data.ships ?? [];
  sea.on = true;
  lobby.seat = sea.seat;
  lobby.ahead = sea.ahead;
  lobby.selfId = sea.id;
  lobby.players = sea.ships.map((item) => ({ id: item.id, name: item.name }));
  if (lobby.watch >= lobby.players.length) lobby.watch = 0;
  showShips(sea.ships);
  const me = sea.ships.find((item) => item.id === sea.id);
  if (!me) {
    shot.active = false;
    return;
  }
  ship.hp = me.hp;
}

const helm = { id: "", x: 0, z: 0, yaw: 0, speed: 0 };

function wrapYaw(angle: number) {
  while (angle > Math.PI) angle -= Math.PI * 2;
  while (angle < -Math.PI) angle += Math.PI * 2;
  return angle;
}

/** Draw the local carrier from the keys, then ease it toward the server so packets don't hitch. */
export function smoothSea(dt: number) {
  const me = selfShip();
  if (!me || sea.seat !== "play") return null;
  const step = Math.min(0.05, Math.max(0, dt));
  if (helm.id !== me.id) {
    helm.id = me.id;
    helm.x = me.x;
    helm.z = me.z;
    helm.yaw = me.yaw;
    helm.speed = me.speed;
  }
  const controls = readControls();
  const target = controls.boostHeld ? 28 : controls.throttle * 16;
  helm.speed += (target - helm.speed) * Math.min(1, step * 0.9);
  const rate = controls.steer * 0.55 * (0.45 + Math.min(1, Math.abs(helm.speed) / 16));
  helm.yaw += rate * step;
  helm.x += -Math.sin(helm.yaw) * helm.speed * step;
  helm.z += -Math.cos(helm.yaw) * helm.speed * step;
  const gap = Math.hypot(me.x - helm.x, me.z - helm.z);
  if (gap > 60) {
    helm.x = me.x;
    helm.z = me.z;
    helm.yaw = me.yaw;
    helm.speed = me.speed;
  } else {
    const pull = 1 - Math.exp(-step * 2.4);
    helm.x += (me.x - helm.x) * pull;
    helm.z += (me.z - helm.z) * pull;
    helm.yaw += wrapYaw(me.yaw - helm.yaw) * pull;
    helm.speed += (me.speed - helm.speed) * pull;
  }
  const fx = -Math.sin(helm.yaw);
  const fz = -Math.cos(helm.yaw);
  ship.x = helm.x;
  ship.z = helm.z;
  ship.y = 1.6;
  ship.yaw = helm.yaw;
  ship.fx = fx;
  ship.fz = fz;
  ship.rx = Math.cos(helm.yaw);
  ship.rz = -Math.sin(helm.yaw);
  ship.speed = helm.speed;
  ship.knots = helm.speed * 1.94384;
  ship.heading = (((-helm.yaw * 180) / Math.PI) + 360) % 360;
  ship.hp = me.hp;
  const half = helm.yaw * 0.5;
  ship.qx = 0;
  ship.qy = Math.sin(half);
  ship.qz = 0;
  ship.qw = Math.cos(half);
  return helm;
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
