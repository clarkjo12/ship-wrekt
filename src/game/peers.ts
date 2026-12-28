import { lobby } from "@/game/lobby";
import { playEject, playFallSplash, playFire, playMine, playTorpedo } from "@/game/audio";
import { WORLD_R, bombs, botTune, botLevel, claimSign, ejectPilot, flightScale, JET_HP, LAUNCH_COOLDOWN, launchTorpedo, layMine, notePlaneDown, reportJetCrash, rounds, run, separatedPoint, ship, shot, spawnMote, spawnMushroom, spawnKablam, CRASH_BLOOM, spawnYaw, splashes, steerRate, tune, turnPace, wreck } from "@/game/sim";
import { jetTouchesCarrier } from "@/game/carrier-hit";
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
  rudder: number;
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
  kills: number;
  score: number;
  born: number;
  sunkAge: number;
  launchIn: number;
  torpedoWait: number;
  mineWait: number;
  /** Set when this hull is driven by another browser. Empty means a bot. */
  humanId: string;
  /** Set when this hull is a ship the server is already simulating. */
  fromServer: boolean;
  /** Server bots still fly a local jet. Real players do not. */
  bot: boolean;
  /** Hidden until a third human takes this hull. */
  dormant: boolean;
  /** Name card hides the moment this hull is the deploy target. */
  doomed: boolean;
  /** Seat is held, but the browser is gone. AA fires on its own. */
  away: boolean;
  aaWait: number;
  falling: boolean;
  y: number;
  pitch: number;
  roll: number;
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
  yawRate: number;
  pitchRate: number;
  turnHold: number;
  nx: number;
  ny: number;
  nz: number;
  age: number;
  hp: number;
  gunWait: number;
  bombWait: number;
  burst: number;
  px?: number;
  py?: number;
  pz?: number;
  ditched?: boolean;
};

/** Stand-ins for other browsers on this sea. Same pose a remote packet would carry. */
const marrow = claimSign("p-marrow");
const saltline = claimSign("p-saltline");
const lee = claimSign("p-lee");
export const peers: RemoteCarrier[] = [
  {
    id: "p-marrow",
    name: marrow.name,
    hull: marrow.hull,
    stripe: "#c45a4a",
    x: 620,
    z: 40,
    yaw: 0.6,
    speed: 10,
    rudder: 0,
    heading: 0,
    wander: 0.6,
    nextTurn: 5,
    fx: -Math.sin(0.6),
    fz: -Math.cos(0.6),
    rx: Math.cos(0.6),
    rz: -Math.sin(0.6),
    vx: 0,
    vz: 0,
    hp: 540,
    maxHp: 540,
    kills: 0,
    score: 0,
    born: 0,
    sunkAge: 0,
    launchIn: 5,
    torpedoWait: 4,
    mineWait: 2,
    humanId: "",
    fromServer: false,
    bot: true,
    dormant: false,
    doomed: false,
    away: false,
    aaWait: 0,
    falling: false,
    y: 0,
    pitch: 0,
    roll: 0,
  },
  {
    id: "p-saltline",
    name: saltline.name,
    hull: saltline.hull,
    stripe: "#3d8f78",
    x: -310,
    z: 540,
    yaw: 2.4,
    speed: 12,
    rudder: 0,
    heading: 0,
    wander: 2.4,
    nextTurn: 9,
    fx: -Math.sin(2.4),
    fz: -Math.cos(2.4),
    rx: Math.cos(2.4),
    rz: -Math.sin(2.4),
    vx: 0,
    vz: 0,
    hp: 540,
    maxHp: 540,
    kills: 0,
    score: 0,
    born: 0,
    sunkAge: 0,
    launchIn: 8,
    torpedoWait: 7,
    mineWait: 3.5,
    humanId: "",
    fromServer: false,
    bot: true,
    dormant: false,
    doomed: false,
    away: false,
    aaWait: 0,
    falling: false,
    y: 0,
    pitch: 0,
    roll: 0,
  },
  {
    id: "p-keel",
    name: "Keel",
    hull: "330",
    stripe: "#d7dde4",
    x: 210,
    z: -460,
    yaw: 1.2,
    speed: 11,
    rudder: 0,
    heading: 0,
    wander: 1.2,
    nextTurn: 12,
    fx: -Math.sin(1.2),
    fz: -Math.cos(1.2),
    rx: Math.cos(1.2),
    rz: -Math.sin(1.2),
    vx: 0,
    vz: 0,
    hp: 540,
    maxHp: 540,
    kills: 0,
    score: 0,
    born: 0,
    sunkAge: 0,
    launchIn: 9,
    torpedoWait: 6,
    mineWait: 4,
    humanId: "",
    fromServer: false,
    bot: true,
    dormant: false,
    doomed: false,
    away: false,
    aaWait: 0,
    falling: false,
    y: 0,
    pitch: 0,
    roll: 0,
  },
  {
    id: "p-lee",
    name: lee.name,
    hull: lee.hull,
    stripe: "#e2b23a",
    x: -480,
    z: -220,
    yaw: -0.8,
    speed: 0,
    rudder: 0,
    heading: 0,
    wander: -0.8,
    nextTurn: 14,
    fx: -Math.sin(-0.8),
    fz: -Math.cos(-0.8),
    rx: Math.cos(-0.8),
    rz: -Math.sin(-0.8),
    vx: 0,
    vz: 0,
    hp: 540,
    maxHp: 540,
    kills: 0,
    score: 0,
    born: 0,
    sunkAge: 0,
    launchIn: 11,
    torpedoWait: 8,
    mineWait: 5,
    humanId: "",
    fromServer: false,
    bot: true,
    dormant: true,
    doomed: false,
    away: false,
    aaWait: 0,
    falling: false,
    y: 0,
    pitch: 0,
    roll: 0,
  },
];

export function markDoomed() {
  let best: RemoteCarrier | null = null;
  for (const peer of peers) {
    if (peer.dormant || peer.hp <= 0) continue;
    if (!best || peer.hp > best.hp) best = peer;
  }
  if (best) best.doomed = true;
}

export const sorties: Sortie[] = peers.map((peer) => ({
  id: peer.id,
  live: false,
  x: peer.x,
  y: 8,
  z: peer.z,
  yaw: peer.yaw,
  pitch: 0,
  roll: 0,
  yawRate: 0,
  pitchRate: 0,
  turnHold: 0,
  nx: peer.fx,
  ny: 0,
  nz: peer.fz,
  age: 0,
  hp: JET_HP,
  gunWait: 0,
  bombWait: 0,
  burst: 0,
}));

function buryJet(sortie: Sortie, time: number) {
  if (!sortie.live) return;
  const rim = Math.hypot(sortie.x, sortie.z) > WORLD_R - 12 && sortie.y < 40;
  if (sortie.y < 8 || rim) {
    if (rim) spawnKablam(sortie.x, sortie.y, sortie.z);
    const water = waveHeight(sortie.x, sortie.z, time);
    spawnMote(splashes, sortie.x, water + 0.05, sortie.z, 0, 0, 0, 2.4);
    playFallSplash();
  }
  sortie.live = false;
}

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
  sortie.yawRate = 0;
  sortie.pitchRate = 0;
  sortie.turnHold = 0;
  sortie.gunWait = 0;
  sortie.bombWait = 0;
  sortie.burst = 0;
  sortie.ditched = false;
  sortie.x = peer.x + peer.fx * 16;
  sortie.y = water + 3.2;
  sortie.z = peer.z + peer.fz * 16;
  sortie.nx = peer.fx;
  sortie.ny = 0.28;
  sortie.nz = peer.fz;
}

function sortieStrike(sortie: Sortie, dt: number, time: number, ownerId: string) {
  const pace = turnPace(sortie.yawRate, sortie.pitchRate);
  const vx = sortie.nx * pace;
  const vy = sortie.ny * pace;
  const vz = sortie.nz * pace;
  const hit = (
    ox: number,
    oy: number,
    oz: number,
    fx: number,
    fz: number,
    rx: number,
    rz: number,
  ) =>
    jetTouchesCarrier(
      sortie.x,
      sortie.y,
      sortie.z,
      sortie.nx,
      sortie.ny,
      sortie.nz,
      sortie.roll,
      vx,
      vy,
      vz,
      dt,
      ox,
      oy,
      oz,
      fx,
      fz,
      rx,
      rz,
    );
  if (hit(ship.x, ship.y, ship.z, ship.fx, ship.fz, ship.rx, ship.rz)) return lobby.selfId;
  for (const other of peers) {
    if (other.hp <= 0 || other.id === ownerId) continue;
    const deck = waveHeight(other.x, other.z, time) + 1.55;
    if (hit(other.x, deck, other.z, other.fx, other.fz, other.rx, other.rz)) return other.humanId;
  }
  return "";
}

function stepSorties(dt: number, time: number) {
  if (!ship.started || run.falling || run.over) return;
  let botUp = false;
  for (let index = 0; index < peers.length; index++) {
    const peer = peers[index];
    const sortie = sorties[index];
    if (!peer || !sortie) continue;
    if (peer.hp <= 0) {
      if (peer.humanId && !peer.bot) continue;
      if (!sortie.live) continue;
      sortie.pitch = Math.max(-1.15, sortie.pitch - dt * 1.05);
      sortie.pitchRate = 0;
      sortie.yawRate = 0;
      const dive = Math.cos(sortie.pitch);
      sortie.nx = -Math.sin(sortie.yaw) * dive;
      sortie.ny = Math.sin(sortie.pitch);
      sortie.nz = -Math.cos(sortie.yaw) * dive;
      const pace = tune.speed * 0.72;
      sortie.px = sortie.x;
      sortie.py = sortie.y;
      sortie.pz = sortie.z;
      sortie.x += sortie.nx * pace * dt;
      sortie.y += sortie.ny * pace * dt;
      sortie.z += sortie.nz * pace * dt;
      const water = waveHeight(sortie.x, sortie.z, time);
      const struck = sortie.y < 22 ? sortieStrike(sortie, dt, time, peer.id) : "";
      if (struck && peer.humanId) reportJetCrash(peer.humanId, struck);
      if (struck) spawnMushroom(sortie.x, sortie.z, CRASH_BLOOM);
      if (struck || sortie.y < water + 0.8) {
        spawnMote(splashes, sortie.x, Math.max(water, 0.4), sortie.z, 0, 3, 0, 1);
        sortie.live = false;
      }
      continue;
    }
    if (peer.humanId && !peer.bot) continue;
    if (sortie.live) {
      if (botUp) {
        sortie.live = false;
        continue;
      }
      botUp = true;
    } else if (botUp) {
      peer.launchIn = Math.max(peer.launchIn, 2);
      continue;
    }
    peer.launchIn -= dt;
    if (!sortie.live && peer.launchIn <= 0) {
      const mark = ship.started ? ship : peers.find((other) => other !== peer && other.hp > 0 && !other.dormant);
      if (mark && Math.hypot(peer.x - mark.x, peer.z - mark.z) < WORLD_R) launchJet(peer, sortie, time);
    }
    if (!sortie.live) continue;
    sortie.age += dt;
    const gliding = sortie.age > tune.flight;
    let tx = ship.x;
    let ty = Math.max(18, ship.y + 14);
    let tz = ship.z;
    if (!ship.started) {
      const foe = peers.find((other) => other !== peer && other.hp > 0 && !other.dormant);
      if (foe) {
        tx = foe.x;
        ty = 18;
        tz = foe.z;
      }
    } else if (shot.active && Math.hypot(shot.x - sortie.x, shot.z - sortie.z) < 160) {
      tx = shot.x;
      ty = shot.y + 6;
      tz = shot.z;
    }
    const dx = tx - sortie.x;
    const dy = ty - sortie.y;
    const dz = tz - sortie.z;
    const horiz = Math.hypot(dx, dz) || 1;
    const j = botLevel(botTune.jets);
    if (gliding) {
      if (!sortie.ditched) {
        sortie.ditched = true;
        ejectPilot(sortie.x, sortie.y, sortie.z, peer.name);
        playEject();
      }
      sortie.pitchRate = 0;
      sortie.yawRate = 0;
      sortie.pitch = Math.max(-1.05, sortie.pitch - dt * 1.6);
      sortie.roll *= Math.max(0, 1 - dt * 2.2);
    } else {
    const wantYaw = Math.atan2(-dx, -dz);
    const turn = wrap(wantYaw - sortie.yaw);
    const wantPitch = Math.atan2(dy, horiz);
    const pitchErr = Math.atan2(Math.sin(wantPitch - sortie.pitch), Math.cos(wantPitch - sortie.pitch));
    const pitchStick = Math.max(-0.65, Math.min(0.65, (pitchErr / 0.7) * j));
    const yawStick = Math.max(-0.7, Math.min(0.7, (turn / 0.9) * j));
    const pitching = Math.abs(pitchStick) > 0.08 || Math.abs(yawStick) > 0.08;
    if (pitching) sortie.turnHold = Math.min(1, sortie.turnHold + dt / tune.holdIn);
    else sortie.turnHold = Math.max(0, sortie.turnHold - dt / 0.14);
    const scale = flightScale(sortie.turnHold);
    const pitchTarget = pitchStick * tune.pitch * scale;
    sortie.pitchRate = steerRate(sortie.pitchRate, pitchTarget, dt);
    sortie.pitch += sortie.pitchRate * dt;
    sortie.pitch = Math.atan2(Math.sin(sortie.pitch), Math.cos(sortie.pitch));
    const yawTarget = yawStick * tune.yaw * scale;
    sortie.yawRate = steerRate(sortie.yawRate, yawTarget, dt);
    sortie.yaw = wrap(sortie.yaw + sortie.yawRate * dt);
    sortie.roll += (yawStick * tune.roll - sortie.roll) * Math.min(1, dt * 4.4);
    }
    const cp = Math.cos(sortie.pitch);
    sortie.nx = -Math.sin(sortie.yaw) * cp;
    sortie.ny = Math.sin(sortie.pitch);
    sortie.nz = -Math.cos(sortie.yaw) * cp;
    const pace = turnPace(sortie.yawRate, sortie.pitchRate) * (0.82 + 0.18 * j);
    sortie.px = sortie.x;
    sortie.py = sortie.y;
    sortie.pz = sortie.z;
    sortie.x += sortie.nx * pace * dt;
    sortie.y += sortie.ny * pace * dt;
    sortie.z += sortie.nz * pace * dt;
    if (Math.hypot(sortie.x, sortie.z) > WORLD_R - 6 && sortie.y < 40) {
      spawnKablam(sortie.x, sortie.y, sortie.z);
      spawnMote(splashes, sortie.x, sortie.y, sortie.z, 0, 4, 0, 1.2);
      spawnMote(splashes, sortie.x, sortie.y, sortie.z, 3, 2, -2, 0.9);
      notePlaneDown(peer.name, peer.name, `${peer.name}'s jet flew into the falls`);
      sortie.live = false;
      peer.launchIn = LAUNCH_COOLDOWN * 1.8;
      continue;
    }
    const struck = sortieStrike(sortie, dt, time, peer.id);
    if (struck && sortie.y < 22) {
      spawnMote(splashes, sortie.x, sortie.y, sortie.z, 0, 3, 0, 1);
      spawnMushroom(sortie.x, sortie.z, CRASH_BLOOM);
      reportJetCrash(peer.humanId, struck);
      sortie.live = false;
      peer.launchIn = LAUNCH_COOLDOWN * 1.8;
      continue;
    }
    const water = waveHeight(sortie.x, sortie.z, time);
    const water0 = waveHeight(sortie.px ?? sortie.x, sortie.pz ?? sortie.z, time);
    if (sortie.age > 0.45 && (sortie.y < water + 0.2 || ((sortie.py ?? sortie.y) >= water0 - 0.2 && sortie.y < water + 0.35))) {
      spawnMote(splashes, sortie.x, water + 0.05, sortie.z, 0, 0, 0, 2.4);
      playFallSplash();
      sortie.live = false;
      peer.launchIn = LAUNCH_COOLDOWN * 1.8;
      continue;
    }
    if (sortie.y > tune.ceiling) sortie.y = tune.ceiling;
    const nose = Math.cos(sortie.pitch);
    sortie.nx = -Math.sin(sortie.yaw) * nose;
    sortie.ny = Math.sin(sortie.pitch);
    sortie.nz = -Math.cos(sortie.yaw) * nose;
    sortie.gunWait -= dt;
    const span = Math.hypot(dx, dy, dz) || 1;
    const align = (dx * sortie.nx + dy * sortie.ny + dz * sortie.nz) / span;
    const need = Math.min(0.995, Math.max(0.9, 0.97 + (1 - j) * 0.06));
    const onGun = horiz < 48 + 24 * j && align > need;
    if (onGun && !gliding && sortie.gunWait <= 0) {
      sortie.gunWait = (tune.gunInterval * 1.8) / Math.max(0.45, j);
      spawnMote(
        rounds,
        sortie.x + sortie.nx * 3,
        sortie.y + sortie.ny * 3,
        sortie.z + sortie.nz * 3,
        sortie.nx * tune.gunSpeed,
        sortie.ny * tune.gunSpeed,
        sortie.nz * tune.gunSpeed,
        tune.gunLife,
        true,
        false,
        peer.name,
      );
    }
    sortie.bombWait -= dt;
    if (!gliding && sortie.bombWait <= 0 && horiz < 10 + 8 * j && sortie.y > ty + 8) {
      sortie.bombWait = tune.bombWait * 1.6;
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

type Quarry = { x: number; z: number; fx: number; fz: number; vx: number; vz: number };

function nearestQuarry(peer: RemoteCarrier): Quarry | null {
  const options: Quarry[] = [];
  if (ship.started && ship.hp > 0 && !wreck.sinking && !run.falling) {
    options.push({ x: ship.x, z: ship.z, fx: ship.fx, fz: ship.fz, vx: ship.vx, vz: ship.vz });
  }
  for (const other of peers) {
    if (other === peer || other.hp <= 0) continue;
    options.push({ x: other.x, z: other.z, fx: other.fx, fz: other.fz, vx: other.vx, vz: other.vz });
  }
  let best: Quarry | null = null;
  let bestD = 1e9;
  for (const option of options) {
    const gap = Math.hypot(option.x - peer.x, option.z - peer.z);
    if (gap < bestD) {
      best = option;
      bestD = gap;
    }
  }
  return best;
}

type JetPose = {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  yaw: number;
  pitch: number;
  roll: number;
};

type HumanPose = {
  name: string;
  x: number;
  z: number;
  yaw: number;
  hp: number;
  speed: number;
  y?: number;
  pitch?: number;
  roll?: number;
  falling?: boolean;
  jet: JetPose | null;
};

const poses = new Map<string, HumanPose>();

export function pushPose(id: string, pose: HumanPose) {
  poses.set(id, pose);
}

export function bindHumans(playerIds: string[], selfId: string) {
  const active = playerIds.slice(0, 3);
  const remotes = active.filter((id) => id !== selfId);
  const botsNeeded = Math.max(0, 3 - active.length);
  const shown = remotes.length + botsNeeded;
  for (let index = 0; index < peers.length; index++) {
    const peer = peers[index];
    if (!peer) continue;
    const humanId = remotes[index] ?? "";
    const show = index < shown;
    if (peer.humanId && peer.humanId !== humanId) poses.delete(peer.humanId);
    if (!humanId && show && (peer.humanId || peer.dormant || peer.hp <= 0)) {
      const sign = claimSign(peer.id);
      peer.name = sign.name;
      peer.hull = sign.hull;
      peer.hp = peer.maxHp;
      peer.sunkAge = 0;
      peer.speed = 10;
      if (Math.hypot(peer.x, peer.z) < 40) {
        const side = index % 2 === 0 ? 1 : -1;
        peer.x = side * (260 + index * 40);
        peer.z = 140 + index * 30;
        peer.yaw = side > 0 ? 0.6 : 2.4;
      }
    }
    if (humanId && peer.humanId !== humanId && peer.hp <= 0) {
      peer.hp = peer.maxHp;
      peer.sunkAge = 0;
    }
    peer.humanId = humanId;
    peer.dormant = !show;
  }
}

export function watchedPeer() {
  const who = lobby.players[lobby.watch];
  if (!who) return null;
  return peers.find((peer) => peer.humanId === who.id) ?? null;
}

export function stepPeers(dt: number, time: number) {
  for (let index = 0; index < peers.length; index++) {
    const peer = peers[index];
    if (!peer) continue;
    if (peer.dormant && !peer.humanId) continue;
    if (peer.hp <= 0) {
      const pose = peer.humanId ? poses.get(peer.humanId) : null;
      const over = Boolean(pose?.falling);
      if (over && !peer.falling) {
        playFallSplash();
        const dist = Math.hypot(pose?.x ?? peer.x, pose?.z ?? peer.z) || 1;
        const nx = (pose?.x ?? peer.x) / dist;
        const nz = (pose?.z ?? peer.z) / dist;
        for (let i = 0; i < 5; i++) {
          const spread = (i - 2) * 3.4;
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
      peer.falling = over;
      if (!over) {
        if (peer.sunkAge <= 0) playFire();
        peer.sunkAge += dt;
      }
      peer.speed = 0;
      const sortie = sorties[index];
      if (pose?.jet && sortie) {
        sortie.live = true;
        sortie.x = pose.jet.x;
        sortie.y = pose.jet.y;
        sortie.z = pose.jet.z;
        sortie.nx = pose.jet.nx;
        sortie.ny = pose.jet.ny;
        sortie.nz = pose.jet.nz;
        sortie.yaw = pose.jet.yaw;
        sortie.pitch = pose.jet.pitch;
        sortie.roll = pose.jet.roll;
      } else if (sortie && peer.humanId && !peer.bot) {
        buryJet(sortie, time);
      }
      if (peer.humanId) {
        if (pose && pose.hp > 0 && peer.sunkAge > 2.6) {
          peer.hp = pose.hp;
          peer.sunkAge = 0;
          peer.x = pose.x;
          peer.z = pose.z;
          peer.yaw = pose.yaw;
          peer.speed = pose.speed;
        } else if (pose && pose.hp <= 0) {
          peer.x = pose.x;
          peer.z = pose.z;
          peer.yaw = pose.yaw;
          peer.y = pose.y ?? peer.y;
          peer.pitch = pose.pitch ?? 0;
          peer.roll = pose.roll ?? 0;
          peer.falling = Boolean(pose.falling);
        }
        aimPeer(peer);
        continue;
      }
      if (peer.sunkAge > 2.6) {
        const avoid = [{ x: ship.x, z: ship.z }];
        for (const other of peers) {
          if (other !== peer && other.hp > 0) avoid.push({ x: other.x, z: other.z });
        }
        const spot = separatedPoint(avoid);
        peer.x = spot.x;
        peer.z = spot.z;
        peer.yaw = spawnYaw(spot.x, spot.z);
        peer.hp = peer.maxHp;
        peer.sunkAge = 0;
        peer.speed = 8;
        peer.launchIn = LAUNCH_COOLDOWN * 1.8;
      }
      aimPeer(peer);
      continue;
    }

    if (peer.humanId) {
      const pose = poses.get(peer.humanId);
      if (pose) {
        peer.name = pose.name || peer.name;
        peer.hp = pose.hp;
        const gap = Math.hypot(pose.x - peer.x, pose.z - peer.z);
        if (gap > 80) {
          peer.x = pose.x;
          peer.z = pose.z;
          peer.yaw = pose.yaw;
          peer.speed = pose.speed;
        } else {
          const glide = 1 - Math.exp(-dt * 14);
          peer.x += (pose.x - peer.x) * glide;
          peer.z += (pose.z - peer.z) * glide;
          peer.yaw = wrap(peer.yaw + wrap(pose.yaw - peer.yaw) * glide);
          peer.speed += (pose.speed - peer.speed) * glide;
        }
        aimPeer(peer);
        if (ship.started && !wreck.sinking && peer.hp > 0 && !peer.fromServer) {
          const dx = ship.x - peer.x;
          const dz = ship.z - peer.z;
          const gap = Math.hypot(dx, dz) || 1;
          const ahead = (dx * peer.fx + dz * peer.fz) / gap;
          peer.torpedoWait = Math.max(0, peer.torpedoWait - dt);
          peer.mineWait = Math.max(0, peer.mineWait - dt);
          if (peer.torpedoWait <= 0 && gap > 180 && gap < 480 && ahead > 0.97) {
            launchTorpedo(peer.x, peer.z, peer.fx, peer.fz, peer.name);
            peer.torpedoWait = tune.torpedoWait;
            playTorpedo();
          }
          if (peer.mineWait <= 0 && gap < 90 && ahead < -0.55) {
            layMine(peer.x - peer.fx * 22, peer.z - peer.fz * 22, peer.name);
            peer.mineWait = 7;
            playMine();
          }
        }
        const sortie = sorties[index];
        if (sortie && pose.jet) {
          sortie.live = true;
          sortie.x = pose.jet.x;
          sortie.y = pose.jet.y;
          sortie.z = pose.jet.z;
          sortie.nx = pose.jet.nx;
          sortie.ny = pose.jet.ny;
          sortie.nz = pose.jet.nz;
          sortie.yaw = pose.jet.yaw;
          sortie.pitch = pose.jet.pitch;
          sortie.roll = pose.jet.roll;
        } else if (sortie && peer.humanId && !peer.bot) {
          buryJet(sortie, time);
        }
      }
      continue;
    }

    const dist = Math.hypot(peer.x, peer.z);
    const quarry = nearestQuarry(peer);
    let target = peer.wander;
    let speedWant = 11;
    if (dist > WORLD_R * 0.72) {
      target = Math.atan2(peer.x, peer.z);
      speedWant = 13;
    } else if (quarry && Math.hypot(quarry.x - peer.x, quarry.z - peer.z) < 260) {
      const dx = quarry.x - peer.x;
      const dz = quarry.z - peer.z;
      const gap = Math.hypot(dx, dz) || 1;
      const noseX = -Math.sin(peer.yaw);
      const noseZ = -Math.cos(peer.yaw);
      const ahead = (dx * noseX + dz * noseZ) / gap;
      const onStern = -((dx * quarry.fx + dz * quarry.fz) / gap);
      const aimX = quarry.x - quarry.fx * 26 + quarry.vx * 0.45;
      const aimZ = quarry.z - quarry.fz * 26 + quarry.vz * 0.45;
      const chase = Math.atan2(-(aimX - peer.x), -(aimZ - peer.z));
      const side = peer.id.endsWith("w") ? 1 : -1;
      if (gap < 90) {
        const pass = Math.atan2(-(peer.x - quarry.x), -(peer.z - quarry.z));
        target = wrap(pass + side * 0.9);
        speedWant = 14;
      } else if (ahead < -0.4 && gap < 140) {
        const side = Math.sign(dx * Math.cos(peer.yaw) - dz * Math.sin(peer.yaw)) || 1;
        target = wrap(peer.yaw + side * 0.7);
        speedWant = 14;
      } else if (onStern > 0.55 && gap < 160) {
        target = chase;
        speedWant = 15;
      } else if (ahead > 0.35 && gap < 120) {
        target = wrap(chase + side * 0.8);
        speedWant = 13;
      } else {
        target = chase;
        speedWant = 14;
      }
    } else if (time > peer.nextTurn) {
      peer.wander = wrap(peer.yaw + (Math.random() - 0.5) * 1.1);
      peer.nextTurn = time + 6 + Math.random() * 6;
      target = peer.wander;
    }

    const crowd: Array<{ x: number; z: number }> = [];
    if (ship.started && ship.hp > 0) crowd.push({ x: ship.x, z: ship.z });
    for (const other of peers) {
      if (other !== peer && other.hp > 0) crowd.push(other);
    }
    for (const other of crowd) {
      const dx = peer.x - other.x;
      const dz = peer.z - other.z;
      const gap = Math.hypot(dx, dz);
      if (gap < 0.01 || gap > 72) continue;
      const away = Math.atan2(-dx, -dz);
      target = wrap(target + wrap(away - target) * ((72 - gap) / 72) * 0.85);
    }

    const delta = wrap(target - peer.yaw);
    const steer = Math.max(-1, Math.min(1, delta / 0.38));
    peer.rudder += (steer - peer.rudder) * Math.min(1, dt * 4);
    const throttle = Math.max(-0.2, Math.min(1, speedWant / 18));
    const way = Math.max(0, Math.min(1, Math.abs(peer.speed) / 8));
    const yawRate = peer.rudder * tune.helm * way;
    peer.yaw = wrap(peer.yaw + yawRate * dt);
    const cruise = 19.8 * throttle;
    peer.speed += (cruise - peer.speed) * Math.min(1, dt * 0.9);
    peer.x += -Math.sin(peer.yaw) * peer.speed * dt;
    peer.z += -Math.cos(peer.yaw) * peer.speed * dt;

    const radius = Math.hypot(peer.x, peer.z);
    if (radius > WORLD_R * 0.7) peer.wander = Math.atan2(peer.x, peer.z);
    aimPeer(peer);
    peer.torpedoWait = Math.max(0, peer.torpedoWait - dt);
    peer.mineWait = Math.max(0, peer.mineWait - dt);
    if (quarry && !peer.fromServer && (!ship.started || !wreck.sinking)) {
      const dx = quarry.x - peer.x;
      const dz = quarry.z - peer.z;
      const gap = Math.hypot(dx, dz) || 1;
      const ahead = (dx * peer.fx + dz * peer.fz) / gap;
      if (peer.torpedoWait <= 0 && gap > 180 && gap < 280 && ahead > 0.96) {
        launchTorpedo(peer.x, peer.z, peer.fx, peer.fz, peer.name);
        peer.torpedoWait = tune.torpedoWait * 1.8;
      }
      if (peer.mineWait <= 0 && gap < 120 && ahead < -0.35) {
        layMine(peer.x - peer.fx * 22, peer.z - peer.fz * 22, peer.name);
        peer.mineWait = 11;
        playMine();
      }
    }
  }
  stepSorties(dt, time);
}

const HULL_LONG = 16.15;
const HULL_BEAM = 5.1;

function separate(
  a: { x: number; z: number; fx: number; fz: number; rx: number; rz: number },
  b: typeof a,
  bias = 0,
) {
  let dx = b.x - a.x;
  let dz = b.z - a.z;
  if (dx * dx + dz * dz < 0.04) {
    dx = a.fx || 1;
    dz = a.fz;
  }
  const axes = [
    [a.fx, a.fz],
    [a.rx, a.rz],
    [b.fx, b.fz],
    [b.rx, b.rz],
  ];
  let best = Infinity;
  let pushX = 0;
  let pushZ = 0;
  for (const [ax, az] of axes) {
    const len = Math.hypot(ax, az) || 1;
    const nx = ax / len;
    const nz = az / len;
    const dist = dx * nx + dz * nz;
    const span =
      (Math.abs(a.fx * nx + a.fz * nz) + Math.abs(b.fx * nx + b.fz * nz)) * HULL_LONG +
      (Math.abs(a.rx * nx + a.rz * nz) + Math.abs(b.rx * nx + b.rz * nz)) * HULL_BEAM;
    const overlap = span - Math.abs(dist);
    if (overlap <= 0) return 0;
    if (overlap < best) {
      best = overlap;
      const sign = dist >= 0 ? 1 : -1;
      pushX = nx * sign * (overlap + 0.04);
      pushZ = nz * sign * (overlap + 0.04);
    }
  }
  const share = Math.max(-1, Math.min(1, bias)) * 0.5;
  a.x -= pushX * (0.5 - share);
  a.z -= pushZ * (0.5 - share);
  b.x += pushX * (0.5 + share);
  b.z += pushZ * (0.5 + share);
  return best;
}

function keepHullsApart(dt: number) {
  const alive = peers.filter((peer) => peer.hp > 0);
  ship.shoveX = 0;
  ship.shoveZ = 0;
  const startX = ship.x;
  const startZ = ship.z;
  const shoved = new Set<RemoteCarrier>();
  for (let pass = 0; pass < 4; pass++) {
    for (const peer of alive) {
      const ahead = (peer.x - ship.x) * ship.fx + (peer.z - ship.z) * ship.fz;
      const bulldoze = ship.boosting && ahead > 2;
      if (separate(ship, peer, bulldoze ? 1 : 0) > 0 && bulldoze) shoved.add(peer);
    }
    for (let i = 0; i < alive.length; i++) {
      for (let j = i + 1; j < alive.length; j++) {
        const left = alive[i];
        const right = alive[j];
        if (left && right) separate(left, right);
      }
    }
  }
  if (ship.boosting) {
    for (const peer of shoved) {
      peer.x += ship.fx * 26 * dt;
      peer.z += ship.fz * 26 * dt;
    }
  }
  ship.shoveX = ship.x - startX;
  ship.shoveZ = ship.z - startZ;
}

export function resolveRams(time: number, dt: number) {
  ship.shoveX = 0;
  ship.shoveZ = 0;
  if (!ship.started || run.falling || run.over || ship.hp <= 0) return;
  keepHullsApart(dt);
}
