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
  const fx = -Math.sin(me.yaw);
  const fz = -Math.cos(me.yaw);
  ship.x = me.x;
  ship.z = me.z;
  ship.y = 1.6;
  ship.yaw = me.yaw;
  ship.fx = fx;
  ship.fz = fz;
  ship.rx = Math.cos(me.yaw);
  ship.rz = -Math.sin(me.yaw);
  ship.hp = me.hp;
  ship.speed = me.speed;
  ship.knots = me.speed * 1.94384;
  ship.heading = (((-me.yaw * 180) / Math.PI) + 360) % 360;
  const half = me.yaw * 0.5;
  ship.qx = 0;
  ship.qy = Math.sin(half);
  ship.qz = 0;
  ship.qw = Math.cos(half);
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
  }, 50);
}

export function selfShip() {
  return sea.ships.find((item) => item.id === sea.id) ?? null;
}
