import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import {
  CuboidCollider,
  RigidBody,
  type RapierRigidBody,
} from "@react-three/rapier";
import * as THREE from "three";
import { mixFalls, mixTorpedoAlarm, playBomb, playEject, playFallSplash, playFire, playFlightWarn, playGun, playLaunch, playMine, playStrike, playTorpedo } from "@/game/audio";
import { consumeEdges, readControls, touch } from "@/game/input";
import { peers, resolveRams, sorties, type Sortie } from "@/game/peers";
import {
  AA_RANGE,
  BOOST_BURN,
  BOOST_COOLDOWN,
  BOOST_REFILL,
  JET_HP,
  LAUNCH_COOLDOWN,
  MINE_DAMAGE,
  MINE_RELOAD,
  TORPEDO_RELOAD,
  WORLD_R,
  bombs,
  chutes,
  clearFlight,
  clearMines,
  clearOwnedChutes,
  clearOwnedMines,
  clearTorpedoes,
  dropRaft,
  ejectPilot,
  flightScale,
  hurtPeer,
  hurtPlayer,
  layMine,
  launchTorpedo,
  mines,
  notePlaneDown,
  reportJetCrash,
  rafts,
  resetRun,
  rounds,
  run,
  fallsGate,
  ship,
  shot,
  ghost,
  launchGhost,
  spawnMote,
  spawnMushroom,
  spawnKablam,
  SMALL_BLOOM,
  CRASH_BLOOM,
  splashes,
  steerRate,
  stepKills,
  torpedoes,
  tune,
  turnPace,
  wreck,
} from "@/game/sim";
import { lobby } from "@/game/lobby";
import { glideFrame, grantPack, noteLocal, sea } from "@/game/sea";
import { surfacePose, waveHeight, waveVelocityY } from "@/game/waves";
import { CARRIER_BOXES, buildCarrier, jetReaches, jetTouchesCarrier, jetsOverlap } from "@/components/helm/parts";
import { DeckJets, Lamp, RunwayLights, TowerLights, fadeNight, nightAmount } from "@/components/helm/phantom";
import { glow } from "@/game/glow";
import { HullFire } from "@/components/helm/Stage";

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
const floatEuler = new THREE.Euler(0, 0, 0, "YXZ");

function aimNose() {
  const boost = 1 + (tune.boost - 1) * shot.boostMix;
  const pace = turnPace(shot.yawRate, shot.pitchRate, boost) * (shot.brakeLeft > 0 ? 0.5 : 1);
  const cp = Math.cos(shot.pitch);
  shot.nx = -Math.sin(shot.yaw) * cp;
  shot.ny = Math.sin(shot.pitch);
  shot.nz = -Math.cos(shot.yaw) * cp;
  shot.vx = shot.nx * pace;
  shot.vy = shot.ny * pace;
  shot.vz = shot.nz * pace;
}

function segDist(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, px: number, py: number, pz: number) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dz = z1 - z0;
  const len2 = dx * dx + dy * dy + dz * dz;
  let t = 0;
  if (len2 > 1e-8) t = Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy + (pz - z0) * dz) / len2));
  return Math.hypot(x0 + dx * t - px, y0 + dy * t - py, z0 + dz * t - pz);
}

function popLocalMine(mine: (typeof mines)[number], time: number) {
  mine.live = false;
  const y = waveHeight(mine.x, mine.z, time);
  spawnMote(splashes, mine.x, y, mine.z, 0, 2.2, 0, 0.85);
  if (!sea.on) spawnMushroom(mine.x, mine.z, SMALL_BLOOM);
}

function popLocalFish(fish: (typeof torpedoes)[number]) {
  fish.live = false;
  spawnMote(splashes, fish.x, fish.y || 0.5, fish.z, 0, 2.2, 0, 0.85);
  if (!sea.on) spawnMushroom(fish.x, fish.z, SMALL_BLOOM);
}

function ordnanceOnSegment(
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  mineR: number,
  fishR: number,
  time: number,
) {
  for (const mine of mines) {
    if (!mine.live) continue;
    if (segDist(x0, y0, z0, x1, y1, z1, mine.x, 0.55, mine.z) > mineR) continue;
    popLocalMine(mine, time);
    return true;
  }
  for (const fish of torpedoes) {
    if (!fish.live) continue;
    if (segDist(x0, y0, z0, x1, y1, z1, fish.x, fish.y || 0.55, fish.z) > fishR) continue;
    popLocalFish(fish);
    return true;
  }
  if (!sea.on) return false;
  for (const mine of sea.ordnance.mines) {
    if (segDist(x0, y0, z0, x1, y1, z1, mine.x, 0.55, mine.z) <= mineR) return true;
  }
  for (const fish of sea.ordnance.torpedoes) {
    if (segDist(x0, y0, z0, x1, y1, z1, fish.x, 0.55, fish.z) <= fishR) return true;
  }
  return false;
}

function sweepLocalOrdnance(x: number, z: number, radius: number, time: number) {
  for (const mine of mines) {
    if (!mine.live) continue;
    if (Math.hypot(mine.x - x, mine.z - z) <= radius) popLocalMine(mine, time);
  }
  for (const fish of torpedoes) {
    if (!fish.live) continue;
    if (Math.hypot(fish.x - x, fish.z - z) <= radius) popLocalFish(fish);
  }
}

function stepMotes(dt: number, time: number, px: number, py: number, pz: number) {
  for (const round of rounds) {
    if (!round.live) continue;
    const x0 = round.x;
    const y0 = round.y;
    const z0 = round.z;
    round.vy -= 3 * dt;
    round.x += round.vx * dt;
    round.y += round.vy * dt;
    round.z += round.vz * dt;
    round.life -= dt;
    if (ordnanceOnSegment(x0, y0, z0, round.x, round.y, round.z, 2.6, 3.4, time)) {
      round.live = false;
      continue;
    }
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
          playStrike(1.9);
          if (home.hp <= 0) crashJet(home, time, ship.name);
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
        const deck = waveHeight(peer.x, peer.z, time) + 1.55;
        const gunHit =
          round.chip > 0
            ? looseHull(round.x, round.y, round.z, peer.x, deck, peer.z, peer.fx, peer.fz, peer.rx, peer.rz)
            : roundTouchesHull(round, dt, peer.x, deck, peer.z, peer.fx, peer.fz, peer.rx, peer.rz);
        if (gunHit) {
          const owner = round.owner || ship.name;
          const blow = round.chip > 0 ? "" : `${owner} hit ${peer.name} with guns`;
          if (!sea.on) hurtPeer(peer, tune.gunDamage, owner, blow);
          else noteLocal("gun-hit", { ship: peer.humanId || peer.name, by: owner });
          playStrike(0.55);
          spent = true;
          break;
        }
      }
      if (!spent) spent = strikeJet(round, time);
      if (spent) round.live = false;
    } else {
      let spent = false;
      if (roundTouchesHull(round, dt, px, py, pz, ship.fx, ship.fz, ship.rx, ship.rz)) {
        const owner = round.owner || "Sea";
        if (!sea.on) hurtPlayer(tune.gunDamage, owner, `${owner} hit ${ship.name} with guns`);
        else noteLocal("gun-hit", { ship: sea.id || ship.name, by: owner });
        playStrike();
        spent = true;
      }
      if (!spent) spent = strikeJet(round, time);
      if (spent) round.live = false;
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
    const x0 = bomb.x - bomb.vx * dt;
    const y0 = bomb.y - bomb.vy * dt;
    const z0 = bomb.z - bomb.vz * dt;
    if (ordnanceOnSegment(x0, y0, z0, bomb.x, bomb.y, bomb.z, 3.2, 3.6, time)) {
      sweepLocalOrdnance(bomb.x, bomb.z, 11, time);
      spawnMote(splashes, bomb.x, Math.max(water, 0.4), bomb.z, 0, 0, 0, 1.15);
      if (!sea.on) {
        spawnMushroom(bomb.x, bomb.z, SMALL_BLOOM);
        blast(bomb.x, bomb.z, bomb.foe, bomb.owner || (bomb.foe ? "Sea" : ship.name));
      }
      bomb.live = false;
      continue;
    }
    const pier = bombHitsPier(x0, y0, z0, bomb.x, bomb.y, bomb.z);
    if (pier) {
      sweepLocalOrdnance(pier.x, pier.z, 11, time);
      if (!sea.on) {
        spawnMushroom(pier.x, pier.z, SMALL_BLOOM);
        blast(pier.x, pier.z, bomb.foe, bomb.owner || (bomb.foe ? "Sea" : ship.name));
      }
      bomb.live = false;
      continue;
    }
    if (bomb.y <= water || bomb.life <= 0) {
      if (bomb.y <= water) {
        sweepLocalOrdnance(bomb.x, bomb.z, 11, time);
        spawnMote(splashes, bomb.x, water, bomb.z, 0, 0, 0, 1.15);
        blast(bomb.x, bomb.z, bomb.foe, bomb.owner || (bomb.foe ? "Sea" : ship.name));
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

function crashJet(sortie: Sortie, time: number, killer: string) {
  sortie.live = false;
  sortie.hp = 0;
  const owner = peers.find((peer) => peer.id === sortie.id);
  if (owner) owner.launchIn = LAUNCH_COOLDOWN;
  const water = waveHeight(sortie.x, sortie.z, time);
  spawnKablam(sortie.x, sortie.y, sortie.z);
  spawnMote(splashes, sortie.x, Math.max(water + 0.2, 0.4), sortie.z, 0, 0, 0, 0.9);
  ejectPilot(sortie.x, sortie.y, sortie.z, owner?.name || "Jet");
  playEject();
  notePlaneDown(killer, owner?.name ?? "Jet");
}

function strikeJet(round: (typeof rounds)[number], time: number) {
  const near = (x: number, y: number, z: number) =>
    Math.hypot(round.x - x, round.y - y, round.z - z) < 3.2;
  if (shot.active && round.owner !== ship.name && near(shot.x, shot.y, shot.z)) {
    shot.hp -= tune.gunDamage;
    playStrike(1.9);
    if (shot.hp <= 0) {
      spawnKablam(shot.x, shot.y, shot.z);
      ejectPilot(shot.x, shot.y, shot.z, ship.name, true);
      playEject();
      notePlaneDown(round.owner || "Jet", ship.name);
      clearFlight();
      ship.launchWait = LAUNCH_COOLDOWN;
    }
    return true;
  }
  for (const sortie of sorties) {
    if (!sortie.live) continue;
    const pilot = peers.find((peer) => peer.id === sortie.id);
    if (pilot && round.owner === pilot.name) continue;
    if (!near(sortie.x, sortie.y, sortie.z)) continue;
    sortie.hp -= tune.gunDamage;
    playStrike(1.9);
    if (sortie.hp <= 0) crashJet(sortie, time, round.owner || ship.name);
    return true;
  }
  return false;
}

function fireAa(
  px: number,
  py: number,
  pz: number,
  right: THREE.Vector3,
  target: { x: number; y: number; z: number },
  owner = ship.name,
  lethalChance = 0.1,
) {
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
  const lethal = Math.random() < lethalChance;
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
    owner,
    4,
  );
}

function nearestAir(x: number, y: number, z: number, range: number, includePlayer: boolean) {
  let best: { x: number; y: number; z: number } | null = null;
  let bestD = range;
  const consider = (px: number, py: number, pz: number) => {
    const dist = Math.hypot(px - x, py - y, pz - z);
    if (dist < bestD) {
      best = { x: px, y: py, z: pz };
      bestD = dist;
    }
  };
  if (includePlayer && shot.active) consider(shot.x, shot.y, shot.z);
  for (const sortie of sorties) {
    if (!sortie.live) continue;
    consider(sortie.x, sortie.y, sortie.z);
  }
  return best;
}

const PIER_COLS = [-16.5, -5.5, 5.5, 16.5].map((z) => ({ x: 34, z: -42 + z }));
const PIER_R = 1.4;

function pushHullOffPier(x: number, z: number, fx: number, fz: number) {
  const rx = -fz;
  const rz = fx;
  const spots: Array<[number, number]> = [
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
  let px = x;
  let pz = z;
  for (let pass = 0; pass < 4; pass++) {
    let push: { x: number; z: number; pen: number } | null = null;
    for (const [beam, fore] of spots) {
      const sx = px + rx * beam + fx * fore;
      const sz = pz + rz * beam + fz * fore;
      const dx = sx - 34;
      const dz = sz + 42;
      if (Math.abs(dx) >= 2.7 || Math.abs(dz) >= 22) continue;
      const penX = 2.7 - Math.abs(dx);
      const penZ = 22 - Math.abs(dz);
      const next =
        penX < penZ
          ? { x: Math.sign(dx || 1) * (penX + 0.4), z: 0, pen: penX }
          : { x: 0, z: Math.sign(dz || 1) * (penZ + 0.4), pen: penZ };
      if (!push || next.pen < push.pen) push = next;
    }
    if (!push) break;
    px += push.x;
    pz += push.z;
  }
  return { x: px, z: pz };
}

function hitsPierColumn(x0: number, z0: number, x1: number, z1: number) {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const len2 = dx * dx + dz * dz;
  for (const col of PIER_COLS) {
    let t = 0;
    if (len2 > 1e-8) t = Math.max(0, Math.min(1, ((col.x - x0) * dx + (col.z - z0) * dz) / len2));
    if (Math.hypot(x0 + dx * t - col.x, z0 + dz * t - col.z) <= PIER_R) return true;
  }
  return false;
}

function bombHitsPier(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
  const top = 2.98;
  if (y0 !== y1 && (y0 - top) * (y1 - top) <= 0) {
    const t = (top - y0) / (y1 - y0);
    if (t >= 0 && t <= 1) {
      const x = x0 + (x1 - x0) * t;
      const z = z0 + (z1 - z0) * t;
      if (Math.abs(x - 34) <= 2.7 && Math.abs(z + 42) <= 22) return { x, z };
    }
  }
  if (Math.min(y0, y1) <= 3.4 && Math.max(y0, y1) >= 0 && hitsPierColumn(x0, z0, x1, z1)) {
    return { x: x1, z: z1 };
  }
  return null;
}

const SHIP_BOXES = CARRIER_BOXES;

function strikeHull(time: number, dt: number) {
  if (
    jetTouchesCarrier(
      shot.x,
      shot.y,
      shot.z,
      shot.nx,
      shot.ny,
      shot.nz,
      shot.roll,
      shot.vx,
      shot.vy,
      shot.vz,
      dt,
      ship.x,
      ship.y,
      ship.z,
      ship.fx,
      ship.fz,
      ship.rx,
      ship.rz,
    )
  ) {
    return lobby.selfId;
  }
  for (const peer of peers) {
    if (peer.hp <= 0) continue;
    const deck = waveHeight(peer.x, peer.z, time) + 1.55;
    if (
      jetTouchesCarrier(
        shot.x,
        shot.y,
        shot.z,
        shot.nx,
        shot.ny,
        shot.nz,
        shot.roll,
        shot.vx,
        shot.vy,
        shot.vz,
        dt,
        peer.x,
        deck,
        peer.z,
        peer.fx,
        peer.fz,
        peer.rx,
        peer.rz,
      )
    ) {
      return peer.humanId;
    }
  }
  return "";
}

function looseHull(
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

function roundTouchesHull(
  round: { x: number; y: number; z: number; vx: number; vy: number; vz: number },
  dt: number,
  ox: number,
  oy: number,
  oz: number,
  fx: number,
  fz: number,
  rx: number,
  rz: number,
) {
  const span = Math.hypot(round.vx, round.vy, round.vz) || 1;
  const ix = round.vx / span;
  const iy = round.vy / span;
  const iz = round.vz / span;
  const tip = 1.8 * tune.bullet;
  const x1 = round.x + ix * tip;
  const y1 = round.y + iy * tip;
  const z1 = round.z + iz * tip;
  const x0 = round.x - ix * tip - round.vx * dt;
  const y0 = round.y - iy * tip - round.vy * dt;
  const z0 = round.z - iz * tip - round.vz * dt;
  const local = (x: number, y: number, z: number) => {
    const dx = x - ox;
    const dz = z - oz;
    return [dx * rx + dz * rz, y - oy, -(dx * fx + dz * fz)] as const;
  };
  const a = local(x0, y0, z0);
  const b = local(x1, y1, z1);
  const clip = (origin: number, delta: number, min: number, max: number, range: { t0: number; t1: number }) => {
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
  for (const box of SHIP_BOXES) {
    const range = { t0: 0, t1: 1 };
    if (!clip(a[0], b[0] - a[0], box[0], box[1], range)) continue;
    if (!clip(a[1], b[1] - a[1], box[2], box[3], range)) continue;
    if (!clip(a[2], b[2] - a[2], box[4], box[5], range)) continue;
    return true;
  }
  return false;
}

function blast(x: number, z: number, foe: boolean, owner: string) {
  let damaged = false;
  const hit = (cx: number, cz: number, apply: (amount: number) => void) => {
    const dist = Math.hypot(cx - x, cz - z);
    const radius = tune.bombRadius;
    if (dist < radius) apply(tune.bombDamage * (1 - dist / radius));
  };
  if (foe) {
    hit(ship.x, ship.z, (amount) => {
      if (amount <= 0) return;
      damaged = true;
      if (sea.on) {
        noteLocal("bomb-hit", { ship: sea.id || ship.name, by: owner });
        return;
      }
      const line = `${owner} hit ${ship.name} with a bomb`;
      const sunk = hurtPlayer(amount, owner, line);
      if (!sunk) notePlaneDown(owner, ship.name, line);
    });
  } else {
    for (const peer of peers) {
      if (peer.hp <= 0) continue;
      hit(peer.x, peer.z, (amount) => {
        if (amount <= 0) return;
        damaged = true;
        if (sea.on) {
          noteLocal("bomb-hit", { ship: peer.humanId || peer.name, by: owner });
          return;
        }
        const line = `${owner} hit ${peer.name} with a bomb`;
        const sunk = hurtPeer(peer, amount, owner, line);
        if (!sunk) notePlaneDown(owner, peer.name, line);
      });
    }
  }
  if (damaged && !sea.on) spawnMushroom(x, z, SMALL_BLOOM);
}

function insideShip(
  x: number,
  y: number,
  z: number,
  ox: number,
  oy: number,
  oz: number,
  fx: number,
  fz: number,
  rx: number,
  rz: number,
) {
  const dx = x - ox;
  const dz = z - oz;
  if (dx * dx + dz * dz > 42 * 42) return false;
  const beam = dx * rx + dz * rz;
  const rise = y - oy;
  const along = -(dx * fx + dz * fz);
  for (const box of CARRIER_BOXES) {
    if (beam < box[0] || beam > box[1]) continue;
    if (rise < box[2] || rise > box[3]) continue;
    if (along < box[4] || along > box[5]) continue;
    return true;
  }
  return false;
}

function popBlast(x: number, z: number) {
  if (sea.on) return;
  spawnMushroom(x, z, SMALL_BLOOM);
}

function stepTorpedoes(dt: number, time: number) {
  for (const fish of torpedoes) {
    if (!fish.live) continue;
    const pace = Math.hypot(fish.vx, fish.vz) || 1;
    fish.vx = (fish.vx / pace) * tune.torpedoSpeed;
    fish.vz = (fish.vz / pace) * tune.torpedoSpeed;
    const x0 = fish.x;
    const z0 = fish.z;
    fish.x += fish.vx * dt;
    fish.z += fish.vz * dt;
    fish.y = waveHeight(fish.x, fish.z, time) + 0.35;
    if (hitsPierColumn(x0, z0, fish.x, fish.z)) {
      fish.live = false;
      spawnMote(splashes, fish.x, fish.y, fish.z, 0, 2.2, 0, 0.9);
      popBlast(fish.x, fish.z);
      continue;
    }
    for (const other of torpedoes) {
      if (other === fish || !other.live) continue;
      if (Math.hypot(other.x - fish.x, other.z - fish.z) > 3.2) continue;
      other.live = false;
      fish.live = false;
      spawnMote(splashes, (fish.x + other.x) * 0.5, fish.y, (fish.z + other.z) * 0.5, 0, 3, 0, 1);
      popBlast((fish.x + other.x) * 0.5, (fish.z + other.z) * 0.5);
      break;
    }
    if (!fish.live) continue;
    if (sea.on) {
      const met = sea.ordnance.torpedoes.some(
        (other) => other.owner !== sea.id && Math.hypot(other.x - fish.x, other.z - fish.z) <= 3.2,
      );
      if (met) {
        fish.live = false;
        spawnMote(splashes, fish.x, fish.y, fish.z, 0, 3, 0, 1);
        popBlast(fish.x, fish.z);
        continue;
      }
    }
    if (Math.hypot(fish.x, fish.z) > WORLD_R) {
      fish.live = false;
      spawnMote(splashes, fish.x, fish.y, fish.z, 0, 1.4, 0, 0.7);
      continue;
    }
    const samples: Array<readonly [number, number]> = [
      [fish.x, fish.z],
      [(x0 + fish.x) * 0.5, (z0 + fish.z) * 0.5],
    ];
    if (torpedoHitsMine(x0, z0, fish.x, fish.z, time)) {
      fish.live = false;
      continue;
    }
    const strike = (
      ox: number,
      oy: number,
      oz: number,
      fx: number,
      fz: number,
      rx: number,
      rz: number,
    ) => samples.some(([x, z]) => insideShip(x, oy, z, ox, oy, oz, fx, fz, rx, rz));
    const clearOfPlayer = fish.owner !== ship.name || Math.hypot(fish.x - ship.x, fish.z - ship.z) > 30;
    if (clearOfPlayer && strike(ship.x, ship.y, ship.z, ship.fx, ship.fz, ship.rx, ship.rz)) {
      const owner = fish.owner || ship.name;
      const line = `${owner} hit ${ship.name} with a torpedo`;
      if (!sea.on) {
        const sunk = hurtPlayer(tune.torpedoDamage, owner, line);
        if (!sunk) notePlaneDown(owner, ship.name, line);
      } else noteLocal("hull", { ship: sea.id || ship.name, by: owner, cause: "torpedo" });
      playStrike();
      spawnMote(splashes, fish.x, fish.y, fish.z, 0, 2.2, 0, 1);
      popBlast(fish.x, fish.z);
      fish.live = false;
      continue;
    }
    for (const peer of peers) {
      if (peer.hp <= 0) continue;
      const deck = waveHeight(peer.x, peer.z, time) + 1.55;
      if (!strike(peer.x, deck, peer.z, peer.fx, peer.fz, peer.rx, peer.rz)) continue;
      const owner = fish.owner || ship.name;
      const line = `${owner} hit ${peer.name} with a torpedo`;
      if (!sea.on) {
        const sunk = hurtPeer(peer, tune.torpedoDamage, owner, line);
        if (!sunk) notePlaneDown(owner, peer.name, line);
      } else noteLocal("hull", { ship: peer.humanId || peer.name, by: owner, cause: "torpedo" });
      playStrike(0.7);
      spawnMote(splashes, fish.x, fish.y, fish.z, 0, 2.2, 0, 1);
      popBlast(fish.x, fish.z);
      fish.live = false;
      break;
    }
  }
  const near = (x: number, z: number) => Math.hypot(x - ship.x, z - ship.z) < 96;
  const localThreat = torpedoes.some((fish) => fish.live && fish.owner !== ship.name && near(fish.x, fish.z));
  const seaThreat =
    sea.on &&
    sea.ordnance.torpedoes.some((fish) => fish.owner !== sea.id && fish.owner !== ship.name && near(fish.x, fish.z));
  mixTorpedoAlarm(localThreat || seaThreat, time);
}

function mineOnHull(mine: (typeof mines)[number], px: number, pz: number, fx: number, fz: number, rx: number, rz: number) {
  const touches = (ox: number, oz: number, ofx: number, ofz: number, orx: number, orz: number) => {
    const dx = mine.x - ox;
    const dz = mine.z - oz;
    const beam = dx * orx + dz * orz;
    const along = -(dx * ofx + dz * ofz);
    return Math.abs(beam) < 5.4 && along > -14.8 && along < 15.4;
  };
  if (touches(px, pz, fx, fz, rx, rz)) return ship.name;
  for (const peer of peers) {
    if (peer.hp <= 0) continue;
    if (touches(peer.x, peer.z, peer.fx, peer.fz, peer.rx, peer.rz)) return peer.name;
  }
  return "";
}

function burstMine(mine: (typeof mines)[number], time: number) {
  mine.live = false;
  const y = waveHeight(mine.x, mine.z, time);
  spawnMote(splashes, mine.x, y, mine.z, 0, 0, 0, 1.15);
  popBlast(mine.x, mine.z);
  const layer = mine.owner || ship.name;
  const victim = mineOnHull(mine, ship.x, ship.z, ship.fx, ship.fz, ship.rx, ship.rz);
  if (!victim) {
    playBomb();
    return;
  }
  if (victim === layer && mine.age < 0.85) {
    playBomb();
    return;
  }
  const line = `${layer} hit ${victim} with a mine`;
  const sunk = sea.on
    ? false
    : victim === ship.name
      ? hurtPlayer(MINE_DAMAGE, layer, line)
      : (() => {
          const peer = peers.find((item) => item.name === victim && item.hp > 0);
          return peer ? hurtPeer(peer, MINE_DAMAGE, layer, line) : false;
        })();
  if (sea.on) {
    const peer = peers.find((item) => item.name === victim && item.hp > 0);
    noteLocal("hull", { ship: victim === ship.name ? sea.id || ship.name : peer?.humanId || victim, by: layer, cause: "mine" });
  }
  if (!sea.on && !sunk) notePlaneDown(layer, victim, line);
  if (victim === layer) playMine();
  else playBomb();
}

function torpedoHitsMine(x0: number, z0: number, x1: number, z1: number, time: number) {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const len2 = dx * dx + dz * dz;
  for (const mine of mines) {
    if (!mine.live) continue;
    let t = 0;
    if (len2 > 0.0001) t = Math.max(0, Math.min(1, ((mine.x - x0) * dx + (mine.z - z0) * dz) / len2));
    const gap = Math.hypot(x0 + dx * t - mine.x, z0 + dz * t - mine.z);
    if (gap > 3) continue;
    burstMine(mine, time);
    return true;
  }
  return false;
}

function stepMines(
  dt: number,
  time: number,
  px: number,
  pz: number,
  fx: number,
  fz: number,
  rx: number,
  rz: number,
) {
  for (const mine of mines) {
    if (!mine.live) continue;
    mine.age += dt;
    if (mine.age < 0.85) continue;
    if (!mineOnHull(mine, px, pz, fx, fz, rx, rz)) continue;
    burstMine(mine, time);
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
const impulse = { x: 0, y: 0, z: 0 };
const at = { x: 0, y: 0, z: 0 };
const torque = { x: 0, y: 0, z: 0 };

function paintTag(canvas: HTMLCanvasElement, name: string, ratio: number) {
  const context = canvas.getContext("2d");
  if (!context) return;
  const width = canvas.width;
  const height = canvas.height;
  context.clearRect(0, 0, width, height);
  context.font = "600 46px Arial, sans-serif";
  const textW = context.measureText(name).width;
  const plateW = Math.min(width - 16, textW + 52);
  const plateX = (width - plateW) / 2;
  const plateY = 8;
  const plateH = 88;
  context.beginPath();
  context.roundRect(plateX, plateY, plateW, plateH, 18);
  context.fillStyle = "rgba(18, 72, 46, 0.9)";
  context.fill();
  context.strokeStyle = "rgba(168, 236, 186, 0.9)";
  context.lineWidth = 3;
  context.stroke();
  context.fillStyle = "#e9fff2";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(name, width / 2, plateY + plateH / 2);
}

const tagAnchor = new THREE.Vector3();
const nameNorth = new THREE.Vector3();

function seatName(tag: THREE.Sprite, camera: THREE.Camera, grow: number) {
  const parent = tag.parent;
  tag.center.set(0.5, 0);
  if (!parent) {
    tag.position.set(0, 12 + grow * 2, 0);
    return;
  }
  parent.getWorldPosition(tagAnchor);
  nameNorth.set(0, 1, 0).applyQuaternion(camera.quaternion);
  tagAnchor.addScaledVector(nameNorth, 22 + grow * 1.4);
  parent.worldToLocal(tagAnchor);
  tag.position.copy(tagAnchor);
}

function ownTag() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 176;
  paintTag(canvas, "You", ship.maxHp > 0 ? ship.hp / ship.maxHp : 1);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    fog: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(14, 4.8, 1);
  sprite.position.set(0, 12, 4);
  sprite.renderOrder = 20;
  sprite.visible = false;
  sprite.userData.painted = "you";
  return sprite;
}

function OwnTag() {
  const [mark, setMark] = useState(0);
  useEffect(() => {
    const sync = () => setMark((n) => n + 1);
    window.addEventListener("keel-sign", sync);
    return () => window.removeEventListener("keel-sign", sync);
  }, []);
  const tag = useMemo(() => ownTag(), [mark]);
  useEffect(() => {
    return () => {
      tag.material.map?.dispose();
      tag.material.dispose();
    };
  }, [tag]);
  useFrame(({ camera }) => {
    const ratio = ship.maxHp > 0 ? ship.hp / ship.maxHp : 0;
    const painted = tag.userData.painted as string;
    const next = "you";
    if (painted !== next && tag.material.map?.image instanceof HTMLCanvasElement) {
      paintTag(tag.material.map.image, "You", ratio);
      tag.material.map.needsUpdate = true;
      tag.userData.painted = next;
    }
    tag.visible = shot.active && !shot.wet && !wreck.sinking;
    const home = tag.parent;
    const dist = home
      ? camera.position.distanceTo(home.getWorldPosition(tagAnchor))
      : camera.position.distanceTo(tag.getWorldPosition(tagAnchor));
    const helm = THREE.MathUtils.clamp(1 + Math.max(0, dist - 180) / 90, 1, 8);
    const grow = shot.active ? Math.min(6, helm * 1.4) : helm;
    tag.scale.set(14 * grow, 4.8 * grow, 1);
    seatName(tag, camera, grow);
  });
  return <primitive object={tag} />;
}

function dropNearCenter(rb: RapierRigidBody) {
  const avoid = peers
    .filter((peer) => peer.hp > 0)
    .map((peer) => ({ x: peer.x, z: peer.z }));
  const mark = sea.skybombs.length ? sea.skybombs[sea.skybombs.length - 1] : null;
  const spot = fallsGate(avoid, mark);
  const yaw = spot.yaw;
  const half = yaw * 0.5;
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  rb.setTranslation({ x: spot.x, y: 1.6, z: spot.z }, true);
  rb.setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) }, true);
  rb.setLinvel({ x: fx * 11, y: 0, z: fz * 11 }, true);
  rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
  ship.throttle = 0.78;
  ship.rudder = 0;
  ship.enter = tune.enterHold;
  ship.hp = ship.maxHp;
  ship.pack = 0;
  ship.mineWait = 0;
  ship.torpedoWait = 0;
  ship.holdSpeed = 0;
  ship.boost = 1;
  ship.boosting = false;
  ship.boostWait = 0;
  ship.boostArm = false;
  clearFlight();
  ship.launchWait = 0;
  clearMines();
  clearTorpedoes();
  wreck.sinking = false;
  wreck.age = 0;
  resetRun();
  touch.pull = false;
  touch.push = false;
  touch.gun = false;
  touch.bomb = false;
  touch.boost = false;
}

function stepGhost(dt: number, time: number) {
  if (!ghost.live) return;
  ghost.pitch = Math.max(-1.05, ghost.pitch - dt * 1.6);
  ghost.roll *= Math.max(0, 1 - dt * 2.2);
  const cp = Math.cos(ghost.pitch);
  ghost.nx = -Math.sin(ghost.yaw) * cp;
  ghost.ny = Math.sin(ghost.pitch);
  ghost.nz = -Math.cos(ghost.yaw) * cp;
  ghost.x += ghost.nx * ghost.speed * dt;
  ghost.y += ghost.ny * ghost.speed * dt;
  ghost.z += ghost.nz * ghost.speed * dt;
  const water = waveHeight(ghost.x, ghost.z, time);
  if (Math.hypot(ghost.x, ghost.z) > WORLD_R - 6 && ghost.y < 40) {
    spawnKablam(ghost.x, ghost.y, ghost.z);
    spawnMote(splashes, ghost.x, ghost.y, ghost.z, 0, 4, 0, 1.2);
    playBomb();
    ghost.live = false;
    return;
  }
  if (ghost.y < water + 0.35) {
    spawnMote(splashes, ghost.x, water + 0.05, ghost.z, 0, 0, 0, 2.4);
    playFallSplash();
    ghost.live = false;
  }
}

let flightMarks = 0;

export function Ship() {
  const body = useRef<RapierRigidBody>(null);
  const [mark, setMark] = useState(0);
  useEffect(() => {
    const sync = () => setMark((n) => n + 1);
    window.addEventListener("keel-sign", sync);
    return () => window.removeEventListener("keel-sign", sync);
  }, []);
  const rotor = useRef<THREE.Group>(null);
  const propPort = useRef<THREE.Group>(null);
  const propStbd = useRef<THREE.Group>(null);
  const rudder = useRef<THREE.Group>(null);
  const boatLamps = useRef<THREE.Group>(null);
  const rimSplash = useRef(0);
  const lit = useRef(false);
  const serverDeath = useRef(false);
  const model = useMemo(
    () => buildCarrier({ hull: ship.hull, name: ship.name.toUpperCase() }),
    [mark],
  );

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
    if (!window.__ready) {
      window.__ready = true;
      window.dispatchEvent(new Event("keel-ready"));
    }
    const dt = Math.min(delta, 0.05);
    if (lobby.seat === "queue") {
      if (run.falling || run.over) {
        run.fallAge += dt;
        if (run.fallAge > 1.35) run.over = true;
        if (run.over && consumeEdges(readControls()).launch) {
          run.falling = false;
          run.over = false;
          run.fallAge = 0;
          serverDeath.current = false;
          ship.started = false;
          window.dispatchEvent(new Event("keel-again"));
        } else {
          const lin = rb.linvel();
          const tr = rb.translation();
          rb.setLinvel({ x: lin.x, y: Math.min(lin.y - 14 * dt, -10), z: lin.z }, true);
          ship.x = tr.x;
          ship.y = tr.y;
          ship.z = tr.z;
        }
        return;
      }
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
      rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
      rb.setTranslation({ x: 0, y: -80, z: 0 }, true);
      return;
    }
    const smooth = sea.on && !shot.active ? glideFrame(dt) : null;
    const serverDead = sea.on && sea.serverHp <= 0;
    if (serverDead && ship.started && !run.falling && !run.over && !wreck.sinking) {
      serverDeath.current = true;
      const where = smooth ?? { x: ship.x, z: ship.z };
      if (Math.hypot(where.x, where.z) > WORLD_R - 8 && ship.enter <= 0) {
        run.falling = true;
        run.fallAge = 0;
        ship.hp = 0;
        notePlaneDown("Falls", ship.name, `${ship.name} crashed into the falls`);
        clearOwnedMines(ship.name);
        clearOwnedChutes(ship.name);
        run.score = run.aliveTime;
        if (shot.active) spawnKablam(shot.x, shot.y, shot.z);
        clearFlight();
        playFallSplash();
      } else {
        wreck.sinking = true;
        wreck.age = 0;
        wreck.sunkBy = wreck.sunkBy === "—" ? "Sea" : wreck.sunkBy;
        wreck.lived = run.aliveTime;
        clearOwnedMines(ship.name);
        clearOwnedChutes(ship.name);
        if (shot.active) shot.abandoned = true;
      }
    }
    const comingBack = sea.on && sea.serverHp > 0 && ship.enter > 0;
    if ((run.falling || run.over) && run.fallAge > 4.6 && (comingBack || !sea.on)) {
      serverDeath.current = false;
      if (!sea.on) {
        dropNearCenter(rb);
      } else {
        wreck.sinking = false;
        wreck.age = 0;
        run.falling = false;
        run.fallAge = 0;
        run.over = false;
        run.aliveTime = 0;
        ship.hp = sea.serverHp;
      }
    } else if (
      serverDeath.current &&
      sea.serverHp > 0 &&
      ((wreck.sinking && wreck.age > 2.6) || ((run.falling || run.over) && run.fallAge > 4.6))
    ) {
      serverDeath.current = false;
      wreck.sinking = false;
      wreck.age = 0;
      run.falling = false;
      run.fallAge = 0;
      run.over = false;
      ship.hp = sea.serverHp;
    }
    const posing = Boolean(smooth) && !run.falling && !run.over && !wreck.sinking;
    if (posing && smooth) {
      const floated = surfacePose(smooth.x, smooth.z, smooth.yaw, state.clock.elapsedTime);
      floatEuler.set(floated.pitch, smooth.yaw, floated.roll);
      quat.setFromEuler(floatEuler);
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
      rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
      rb.setTranslation({ x: smooth.x, y: floated.y + 1.62, z: smooth.z }, true);
      rb.setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w }, true);
    }
    const time = state.clock.elapsedTime;

    const tr = rb.translation();
    let px = tr.x;
    const py = tr.y;
    let pz = tr.z;
    const rot = rb.rotation();
    quat.set(rot.x, rot.y, rot.z, rot.w);
    forward.set(0, 0, -1).applyQuaternion(quat);
    right.set(1, 0, 0).applyQuaternion(quat);
    up.set(0, 1, 0).applyQuaternion(quat);
    origin.set(px, py, pz);
    if (!posing && ship.started && !run.falling && !wreck.sinking) {
      const shoved = pushHullOffPier(px, pz, forward.x, forward.z);
      if (shoved.x !== px || shoved.z !== pz) {
        px = shoved.x;
        pz = shoved.z;
        rb.setTranslation({ x: px, y: py, z: pz }, true);
        const lin = rb.linvel();
        rb.setLinvel({ x: lin.x * 0.15, y: lin.y, z: lin.z * 0.15 }, true);
        origin.set(px, py, pz);
      }
    }

    const lv = rb.linvel();
    const vx = lv.x;
    const vy = lv.y;
    const vz = lv.z;
    const av = rb.angvel();
    const ax = av.x;
    const ay = av.y;
    const az = av.z;

    const dist = Math.hypot(px, pz);
    const offMap = dist > WORLD_R - 8 && ship.enter <= 0;
    if (offMap && ship.started && !run.falling && !run.over && !wreck.sinking) {
      run.falling = true;
      run.fallAge = 0;
      ship.hp = 0;
      notePlaneDown("Falls", ship.name, `${ship.name} crashed into the falls`);
      clearOwnedMines(ship.name);
      clearOwnedChutes(ship.name);
      run.score = run.aliveTime;
      if (shot.active) spawnKablam(shot.x, shot.y, shot.z);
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
      if (run.fallAge > 1.35) run.over = true;
    } else if (!run.over && ship.started) {
      run.aliveTime += dt;
    }
    if (run.falling || run.over) {
      const lin = rb.linvel();
      rb.setLinvel({ x: lin.x, y: Math.min(lin.y - 14 * dt, -10), z: lin.z }, true);
    }

    let lift = 0;
    const onSurface = wreck.sinking && wreck.age < 2.6;
    if (!run.falling && (!wreck.sinking || onSurface)) {
      for (const point of BUOY_POINTS) {
        local.set(point[0], point[1], point[2]);
        world.copy(local).applyQuaternion(quat).add(origin);
        const water = waveHeight(world.x, world.z, time);
        const depth = water - world.y;
        // A soft waterline avoids the old on/off buoyancy pop as a wave crosses the hull.
        const submerged = THREE.MathUtils.clamp((depth + 0.2) / 0.92, 0, 1);
        if (submerged <= 0.005) continue;
        offset.set(world.x - px, world.y - py, world.z - pz);
        const pointVy = vy + (az * offset.x - ax * offset.z);
        const waterVy = waveVelocityY(world.x, world.z, time);
        const relativeVerticalSpeed = pointVy - waterVy;
        const displaced = Math.max(0, depth) + submerged * 0.2;
        const springForce = Math.min(displaced, 2.4) * BUOY_K * 0.9;
        const dampingForce = relativeVerticalSpeed * BUOY_C * submerged;
        const force = Math.max(-BUOY_K * 0.2, springForce - dampingForce);
        lift += force;
        const fy = force * dt;
        torque.x = -offset.z * fy;
        torque.y = 0;
        torque.z = offset.x * fy;
        rb.applyTorqueImpulse(torque, true);
      }

      // Gently align the hull to the local water plane rather than forcing it flat.
      const sample = 8;
      const slopeX =
        (waveHeight(px + sample, pz, time) - waveHeight(px - sample, pz, time)) / (sample * 2);
      const slopeZ =
        (waveHeight(px, pz + sample, time) - waveHeight(px, pz - sample, time)) / (sample * 2);
      const targetUpX = -slopeX;
      const targetUpZ = -slopeZ;
      torque.x = (targetUpZ - up.z) * 7200 - ax * 6400;
      torque.y = 0;
      torque.z = (up.x - targetUpX) * 7200 - az * 6400;
      rb.applyTorqueImpulse({ x: torque.x * dt, y: 0, z: torque.z * dt }, true);
    }

    if (!ship.started) {
      rb.setTranslation({ x: 0, y: -80, z: 0 }, true);
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
      rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
      ship.throttle = 0;
      ship.rudder = 0;
      if (!window.__ready) {
        window.__ready = true;
        window.dispatchEvent(new Event("keel-ready"));
      }
      return;
    }

    if (!run.falling && !wreck.sinking && py < -4) {
      rb.setTranslation({ x: px, y: 1.6, z: pz }, true);
      rb.setLinvel({ x: vx, y: 0, z: vz }, true);
      rb.setAngvel({ x: 0, y: ay, z: 0 }, true);
    }

    let respawned = false;
    if (ship.pendingDrop) {
      ship.pendingDrop = false;
      serverDeath.current = false;
      dropNearCenter(rb);
      respawned = true;
    }
    if (!ship.started) {
      ship.throttle = 0;
      ship.rudder = 0;
    } else {
      const controls = readControls();
      const edges = consumeEdges(controls);
      ship.mineWait = Math.max(0, ship.mineWait - dt);
      ship.torpedoWait = Math.min(tune.torpedoWait, Math.max(0, ship.torpedoWait - dt));
      ship.aaWait = Math.max(0, ship.aaWait - dt);
      ship.launchWait = Math.max(0, ship.launchWait - dt);
      let wentMenu = false;
      if (run.over && edges.launch) {
        wentMenu = true;
        serverDeath.current = false;
        run.falling = false;
        run.over = false;
        run.fallAge = 0;
        ship.started = false;
        window.dispatchEvent(new Event("keel-again"));
        respawned = true;
      } else if (edges.reset && !wreck.sinking && !run.falling && !run.over) {
        serverDeath.current = false;
        dropNearCenter(rb);
        respawned = true;
      }
      if (wreck.sinking && edges.launch) {
        wentMenu = true;
        serverDeath.current = false;
        wreck.sinking = false;
        wreck.age = 0;
        ship.started = false;
        window.dispatchEvent(new Event("keel-again"));
      }
      if (shot.active) {
        if (!wentMenu && edges.launch && !shot.abandoned && !wreck.sinking) {
          ejectPilot(shot.x, shot.y, shot.z, ship.name, true);
          playEject();
          clearFlight();
        }
      } else if (!wentMenu && edges.launch && ship.launchWait <= 0 && !run.falling && !wreck.sinking) {
        const body = vx * forward.x + vz * forward.z;
        const signed = Math.abs(body) > 0.5 ? body : ship.speed;
        if (signed < -1 || ship.throttle < -0.15) {
          ship.holdSpeed = ship.boosting ? -26 : Math.max(-26, Math.min(signed, -4));
        } else {
          const full = sea.on ? 14.4 : 16;
          if (ship.boosting || signed > full + 0.8) {
            ship.holdSpeed = full;
          } else {
            const aimed = Math.max(signed, Math.max(0, ship.throttle) * full);
            ship.holdSpeed = Math.min(full, Math.max(full * 0.5, aimed));
          }
        }
        ship.shownSpeed = signed;
        shot.active = true;
        shot.abandoned = false;
        shot.wet = false;
        shot.age = 0;
        shot.left = tune.flight;
        flightMarks = 0;
        shot.brakeLeft = 0;
        shot.brakeWait = 0;
        shot.yaw = Math.atan2(-forward.x, -forward.z);
        shot.pitch = 0.22;
        shot.levelWait = 1.15;
        shot.yawRate = 0;
        shot.pitchRate = 0;
        shot.boostMix = 0;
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
        ship.rudder = THREE.MathUtils.damp(ship.rudder, controls.steer, 7, dt);
      }
      if (ship.enter > 0 && !sea.on) {
        const inside = WORLD_R - Math.hypot(ship.x, ship.z);
        ship.enter = Math.max(0, tune.pastEdge - inside);
        ship.throttle = 0.78;
        ship.rudder = 0;
        ship.boosting = false;
      }
      const blocked = run.falling || run.over || wreck.sinking;
      const dry = ship.boostArm && ship.boost < 0.2;
      if (!blocked && ship.enter <= 0 && controls.boostHeld && ship.boost > 0.001 && !dry) {
        ship.boost = Math.max(0, ship.boost - dt / BOOST_BURN);
        ship.boosting = ship.boost > 0.001;
        ship.boostWait = BOOST_COOLDOWN;
        if (ship.boost <= 0.001) ship.boostArm = true;
      } else {
        ship.boosting = false;
        if (controls.boostHeld && ship.boostArm) {
          ship.boost = Math.min(1, ship.boost + dt / BOOST_REFILL);
          if (ship.boost >= 0.2) ship.boostArm = false;
        } else {
          ship.boostWait = Math.max(0, ship.boostWait - dt);
          if (!controls.boostHeld) ship.boostArm = false;
          if (!controls.boostHeld && ship.boostWait <= 0) {
            ship.boost = Math.min(1, ship.boost + dt / BOOST_REFILL);
          }
        }
      }
      if (edges.bridge && !shot.active && !respawned) ship.bridge = !ship.bridge;
      if (shot.active && !respawned) {
        shot.age += dt;
        shot.left = Math.max(0, tune.flight - shot.age);
        for (const mark of [3, 2, 1]) {
          const bit = 1 << mark;
          if (shot.left > mark + 0.35) flightMarks &= ~bit;
          else if ((flightMarks & bit) === 0 && tune.flight > mark && shot.left <= mark && shot.left > 0) {
            flightMarks |= bit;
            playFlightWarn();
          }
        }
        if (shot.age >= tune.flight && !wreck.sinking && shot.crashLeft <= 0 && !shot.wet) {
          ejectPilot(shot.x, shot.y, shot.z, ship.name, true);
          playEject();
          launchGhost();
          clearFlight();
        }
        if (shot.active) {
        shot.gunWait = Math.max(0, shot.gunWait - dt);
        shot.bombWait = Math.max(0, shot.bombWait - dt);
        shot.brakeLeft = Math.max(0, shot.brakeLeft - dt);
        shot.brakeWait = Math.max(0, shot.brakeWait - dt);
        if (edges.brake && shot.brakeWait <= 0 && shot.brakeLeft <= 0) {
          shot.brakeLeft = tune.brake;
          shot.brakeWait = TORPEDO_RELOAD;
        }
        const handsOff = shot.abandoned;
        const yawStick = handsOff ? 0 : controls.planeYaw;
        const pitchInput = handsOff ? 0 : shot.age < 0.35 ? Math.max(0, controls.planePitch) : controls.planePitch;
        const deflected = Math.hypot(pitchInput, yawStick) > 0.05;
        if (deflected) shot.turnHold = Math.min(1, shot.turnHold + dt / tune.holdIn);
        else shot.turnHold = Math.max(0, shot.turnHold - dt / 0.14);
        shot.turnScale = flightScale(shot.turnHold);
        const pitchTarget = pitchInput * tune.pitch * shot.turnScale;
        shot.pitchRate = steerRate(shot.pitchRate, pitchTarget, dt);
        shot.pitch += shot.pitchRate * dt;
        shot.pitch = Math.atan2(Math.sin(shot.pitch), Math.cos(shot.pitch));
        const yawTarget = yawStick * tune.yaw * shot.turnScale;
        shot.yawRate = steerRate(shot.yawRate, yawTarget, dt);
        if (Math.abs(yawStick) > 0.05) shot.rollHold += dt;
        else shot.rollHold = 0;
        if (Math.abs(yawStick) > 0.05 && shot.rollHold > 0.92 * tune.holdIn + 0.5) {
          shot.roll += yawStick * (2.4 + shot.turnScale) * dt;
        } else if (Math.abs(yawStick) > 0.05) {
          shot.roll = THREE.MathUtils.damp(shot.roll, yawStick * tune.roll, 4.4, dt);
        } else {
          const wrapped = Math.atan2(Math.sin(shot.roll), Math.cos(shot.roll));
          const step = 3.4 * dt;
          shot.roll = Math.abs(wrapped) <= step ? 0 : wrapped - Math.sign(wrapped) * step;
        }
        shot.roll = Math.atan2(Math.sin(shot.roll), Math.cos(shot.roll));
        shot.yaw += shot.yawRate * dt;
        if (Math.abs(pitchInput) > 0.05) shot.levelWait = tune.levelWait;
        else shot.levelWait = Math.max(0, shot.levelWait - dt);
        if (shot.levelWait <= 0 && !shot.abandoned) shot.pitch = THREE.MathUtils.damp(shot.pitch, 0, tune.levelRate, dt);
        const spool = ship.boosting && !shot.abandoned ? 1 : 0;
        shot.boostMix += (spool - shot.boostMix) * Math.min(1, dt * tune.spool);
        if (shot.abandoned || wreck.sinking) {
          shot.abandoned = true;
          shot.pitchRate = 0;
          shot.yawRate = 0;
          if (wreck.sinking) {
            shot.pitch = Math.max(-1.15, shot.pitch - dt * 1.05);
          } else {
            const aim = Math.min(shot.pitch, -0.22);
            shot.pitch = THREE.MathUtils.damp(shot.pitch, aim, 0.65, dt);
            shot.roll = THREE.MathUtils.damp(shot.roll, 0, 1.2, dt);
          }
        }
        aimNose();
        if (shot.crashLeft > 0) {
          shot.crashLeft -= dt;
          shot.pitch = Math.max(-1.05, shot.pitch - dt * 0.35);
          aimNose();
          shot.vx *= 0.92;
          shot.vy = Math.min(shot.vy, -4);
          shot.vz *= 0.92;
          shot.x += shot.vx * dt;
          shot.y += shot.vy * dt;
          shot.z += shot.vz * dt;
          const crashWater = waveHeight(shot.x, shot.z, time);
          if (shot.y < crashWater + 0.35) {
            shot.y = crashWater + 0.35;
            shot.vy = 0;
          }
          if (shot.crashLeft <= 0) clearFlight();
        } else {
        const x0 = shot.x;
        const y0 = shot.y;
        const z0 = shot.z;
        shot.x += shot.vx * dt;
        shot.y += shot.vy * dt;
        shot.z += shot.vz * dt;
        const water = waveHeight(shot.x, shot.z, time);
        const rim = Math.hypot(shot.x, shot.z);
        const struck = shot.age > 0.75 ? strikeHull(time, dt) : "";
        let rammed: (typeof sorties)[number] | null = null;
        if (!struck && shot.age > 0.45) {
          for (const sortie of sorties) {
            if (!sortie.live) continue;
            const bot = peers.find((peer) => peer.id === sortie.id);
            if (bot?.bot && sortie.age < 0.45) continue;
            if (!jetsOverlap(shot, sortie)) continue;
            rammed = sortie;
            break;
          }
        }
        const beginCrash = () => {
          shot.crashLeft = 0.7;
        };
        if (rim > WORLD_R - 6 && shot.y < 40) {
          spawnKablam(shot.x, shot.y, shot.z);
          spawnMote(splashes, shot.x, shot.y, shot.z, 0, 4, 0, 1.3);
          spawnMote(splashes, shot.x, shot.y, shot.z, 3, 2, -2, 1);
          spawnMote(splashes, shot.x, shot.y, shot.z, -3, 3, 2, 1);
          playBomb();
          notePlaneDown(ship.name, ship.name, `${ship.name}'s jet flew into the falls`);
          beginCrash();
        } else if (struck) {
          spawnKablam(shot.x, Math.max(shot.y, 2), shot.z);
          spawnMote(splashes, shot.x, shot.y, shot.z, 0, 3, 0, 1.1);
          spawnMote(splashes, shot.x, shot.y, shot.z, 2, 1, -2, 0.8);
          if (!sea.on && struck !== lobby.selfId) spawnMushroom(shot.x, shot.z, CRASH_BLOOM);
          playBomb();
          const named =
            struck === lobby.selfId
              ? ship.name
              : peers.find((peer) => peer.humanId === struck)?.name || "a carrier";
          const line =
            named === ship.name
              ? `${ship.name} crashed into ${ship.name}`
              : `${ship.name}'s jet flew into ${named}`;
          notePlaneDown(ship.name, named, line);
          reportJetCrash(lobby.selfId, struck);
          beginCrash();
        } else if (rammed) {
          spawnKablam(shot.x, shot.y, shot.z);
          spawnKablam(rammed.x, rammed.y, rammed.z);
          spawnMote(splashes, shot.x, shot.y, shot.z, 0, 3, 0, 1);
          playBomb();
          const other = peers.find((peer) => peer.id === rammed.id);
          const otherName = other?.name || "a jet";
          notePlaneDown(ship.name, otherName, `${ship.name}'s jet flew into ${otherName}'s jet`);
          rammed.live = false;
          rammed.hp = 0;
          if (other) other.launchIn = LAUNCH_COOLDOWN;
          beginCrash();
        } else if (
          shot.age > 0.45 &&
          ordnanceOnSegment(
            x0 - shot.nx * 1.3,
            y0 - shot.ny * 1.3,
            z0 - shot.nz * 1.3,
            shot.x + shot.nx * 1.4,
            shot.y + shot.ny * 1.4,
            shot.z + shot.nz * 1.4,
            4.4,
            5.6,
            time,
          )
        ) {
          spawnKablam(shot.x, shot.y, shot.z);
          playBomb();
          beginCrash();
        } else if (shot.age > 0.45 && (shot.y < water + 0.2 || (y0 >= waveHeight(x0, z0, time) - 0.2 && shot.y < water + 0.35))) {
          shot.y = water + 0.15;
          shot.vx = 0;
          shot.vy = 0;
          shot.vz = 0;
          shot.wet = true;
          spawnMote(splashes, shot.x, water + 0.05, shot.z, 0, 0, 0, 2.4);
          playFallSplash();
          shot.crashLeft = 1.15;
        } else if (shot.y > tune.ceiling) {
          shot.y = tune.ceiling;
          if (Math.sin(shot.pitch) > 0) {
            shot.pitch = Math.atan2(Math.sin(shot.pitch), Math.cos(shot.pitch));
          }
          aimNose();
        }
        }
        if (shot.crashLeft <= 0 && shot.active && !shot.abandoned && controls.gunHeld && shot.gunWait <= 0) {
          shot.gunWait = tune.gunInterval;
          spawnMote(
            rounds,
            shot.x + shot.nx * 1.4,
            shot.y + shot.ny * 1.4,
            shot.z + shot.nz * 1.4,
            shot.vx + shot.nx * tune.gunSpeed,
            shot.vy + shot.ny * tune.gunSpeed,
            shot.vz + shot.nz * tune.gunSpeed,
            tune.gunLife,
            false,
            false,
            ship.name,
          );
          playGun();
        }
        if (shot.crashLeft <= 0 && shot.active && !shot.abandoned && controls.bombHeld && shot.bombWait <= 0) {
          shot.bombWait = tune.bombWait;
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
            ship.name,
          );
          playBomb();
        }
        }
      } else if (!run.falling && !wreck.sinking) {
        if (controls.gunHeld && ship.enter <= 0.04 && ship.aaWait <= 0) {
          const target = nearestJet(px, py + 6, pz, AA_RANGE);
          if (target) {
            ship.aaWait = 0.16;
            fireAa(px, py, pz, right, target);
            playGun();
          }
        }
        for (const peer of peers) {
          if (!peer.away || peer.hp <= 0 || peer.dormant) continue;
          peer.aaWait = Math.max(0, peer.aaWait - dt);
          if (peer.aaWait > 0) continue;
          const deck = waveHeight(peer.x, peer.z, time);
          const target = nearestAir(peer.x, deck + 6, peer.z, AA_RANGE, true);
          if (!target) continue;
          peer.aaWait = 0.16;
          const right = new THREE.Vector3(peer.rx, 0, peer.rz);
          fireAa(peer.x, deck, peer.z, right, target, peer.name, 0.05);
          playGun();
        }
        if (edges.bomb && ship.mineWait <= 0) {
          layMine(px - forward.x * 22, pz - forward.z * 22);
          ship.mineWait = MINE_RELOAD;
          playBomb();
        }
        if (edges.torpedo && ship.torpedoWait <= 0) {
          launchTorpedo(px, pz, forward.x, forward.z, ship.name);
          ship.torpedoWait = tune.torpedoWait;
          playTorpedo();
        }
      }
      stepMotes(dt, time, px, py, pz);
      stepGhost(dt, time);
      stepMines(dt, time, px, pz, forward.x, forward.z, right.x, right.z);
      stepTorpedoes(dt, time);
      for (const sortie of sorties) {
        if (!sortie.live) continue;
        if (
          !ordnanceOnSegment(
            (sortie.px ?? sortie.x) - sortie.nx * 1.3,
            (sortie.py ?? sortie.y) - sortie.ny * 1.3,
            (sortie.pz ?? sortie.z) - sortie.nz * 1.3,
            sortie.x + sortie.nx * 1.4,
            sortie.y + sortie.ny * 1.4,
            sortie.z + sortie.nz * 1.4,
            4.4,
            5.6,
            time,
          )
        )
          continue;
        spawnKablam(sortie.x, sortie.y, sortie.z);
        sortie.live = false;
        sortie.hp = 0;
        const owner = peers.find((peer) => peer.id === sortie.id);
        if (owner) owner.launchIn = LAUNCH_COOLDOWN;
      }
      for (let i = 0; i < sorties.length; i++) {
        const a = sorties[i];
        if (!a?.live) continue;
        for (let j = i + 1; j < sorties.length; j++) {
          const b = sorties[j];
          if (!b?.live) continue;
          if (!jetsOverlap(a, b)) continue;
          spawnKablam(a.x, a.y, a.z);
          spawnKablam(b.x, b.y, b.z);
          playBomb();
          const ownerA = peers.find((peer) => peer.id === a.id);
          const ownerB = peers.find((peer) => peer.id === b.id);
          notePlaneDown(ownerA?.name || "A jet", ownerB?.name || "a jet", `${ownerA?.name || "A jet"}'s jet flew into ${ownerB?.name || "a jet"}'s jet`);
          a.live = false;
          b.live = false;
          a.hp = 0;
          b.hp = 0;
          if (ownerA?.bot) ownerA.launchIn = LAUNCH_COOLDOWN;
          if (ownerB?.bot) ownerB.launchIn = LAUNCH_COOLDOWN;
        }
      }
    }

    const fwdSpeed = vx * forward.x + vz * forward.z;
    const flyingHold = shot.active && !run.falling && !wreck.sinking;
    if (wreck.sinking && !run.falling) {
      wreck.age += dt;
      if (shot.active) shot.abandoned = true;
      ship.throttle = 0;
      ship.rudder = 0;
    }
    if (wreck.sinking && wreck.age >= 2.6 && !run.falling) {
      if (py < -46) {
        rb.setTranslation({ x: px, y: -46, z: pz }, true);
        rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
        rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
      } else {
        rb.setLinvel({ x: vx * 0.08, y: -4.2, z: vz * 0.08 }, true);
        rb.setAngvel({ x: 0.42, y: 0.06, z: -0.16 }, true);
      }
      ship.vx = 0;
      ship.vz = 0;
    } else if (!respawned && !run.falling && !smooth) {
      const mass = Math.max(1, rb.mass());
      let nvx: number;
      let nvy: number;
      let nvz: number;
      if (flyingHold) {
        nvy = vy + ((lift - vy * 40) / mass - 9.81) * dt;
        ship.shownSpeed += (ship.holdSpeed - ship.shownSpeed) * Math.min(1, dt * 0.9);
        const cruise = ship.shownSpeed;
        nvx = forward.x * cruise;
        nvz = forward.z * cruise;
        rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
      } else {
        const sideSpeed = vx * right.x + vz * right.z;
        const thrust = ship.throttle * (ship.throttle >= 0 ? THRUST : REVERSE);
        const kick = ship.boosting ? 9800 : 0;
        const fwdDrag = fwdSpeed * 58 + Math.abs(fwdSpeed) * fwdSpeed * 20;
        const sideDrag = sideSpeed * 1080;
        nvx = vx + ((forward.x * (thrust + kick - fwdDrag) - right.x * sideDrag) * dt) / mass;
        nvy = vy + ((lift - vy * 40) / mass - 9.81) * dt;
        nvz = vz + ((forward.z * (thrust + kick - fwdDrag) - right.z * sideDrag) * dt) / mass;
        const speedXZ = Math.hypot(nvx, nvz);
        const cap = ship.boosting ? 36 : 23.4;
        if (speedXZ > cap) {
          const scale = cap / speedXZ;
          nvx *= scale;
          nvz *= scale;
        }
        const reverse = fwdSpeed >= -0.25 ? 1 : -1;
        const way = THREE.MathUtils.clamp(Math.abs(fwdSpeed) / 8, 0, 1);
        const wanted = ship.rudder * tune.helm * way * reverse;
        torque.x = -ax * 18500 * dt;
        torque.y = (wanted - ay) * 90000 * dt;
        // A heavy hull leans slightly into the turn instead of rotating like a rigid toy.
        torque.z = (-az * 18500 - ship.rudder * Math.abs(fwdSpeed) * 520) * dt;
        rb.applyTorqueImpulse(torque, true);
      }
      rb.setLinvel({ x: nvx, y: nvy, z: nvz }, true);
      ship.vx = nvx;
      ship.vz = nvz;
    } else {
      ship.vx = vx;
      ship.vz = vz;
    }

    if (!smooth && !respawned && !run.falling && !wreck.sinking && up.y < 0.45) {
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
      if ((run.falling || closeness > 0) && ship.enter <= 0) {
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
    mixFalls(dist, (run.falling || run.over) && ship.enter <= 0);

    const spin = dt * (7 + Math.abs(ship.throttle) * 36);
    if (propPort.current) propPort.current.rotation.z += spin;
    if (propStbd.current) propStbd.current.rotation.z += spin;
    if (rotor.current) rotor.current.rotation.y += dt * 14;
    if (rudder.current) rudder.current.rotation.y = -ship.rudder * 0.45;
    const boat = boatLamps.current;
    if (boat) {
      const night = nightAmount(time);
      const bright = Math.max(0, glow.boat);
      boat.visible = night > 0.02 && bright > 0.01;
      boat.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const material = obj.material;
        if (!(material instanceof THREE.MeshStandardMaterial)) return;
        if (typeof obj.userData.baseEmit !== "number") obj.userData.baseEmit = material.emissiveIntensity;
        material.emissiveIntensity = (obj.userData.baseEmit as number) * night * bright;
      });
    }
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
    const pace = posing && smooth ? smooth.speed : fwdSpeed;
    ship.speed = pace;
    ship.knots = (shot.active ? ship.shownSpeed : pace) * 1.94384;
    ship.heading = (THREE.MathUtils.radToDeg(-ship.yaw) + 360) % 360;
    if (ship.started && !run.falling && !run.over) {
      resolveRams(time, dt);
      if (ship.shoveX !== 0 || ship.shoveZ !== 0) {
        const placed = rb.translation();
        rb.setTranslation(
          { x: placed.x + ship.shoveX, y: placed.y, z: placed.z + ship.shoveZ },
          true,
        );
        const lin = rb.linvel();
        const len = Math.hypot(ship.shoveX, ship.shoveZ) || 1;
        const nx = ship.shoveX / len;
        const nz = ship.shoveZ / len;
        const into = lin.x * -nx + lin.z * -nz;
        const nvx = into > 0 ? lin.x + nx * into : lin.x;
        const nvz = into > 0 ? lin.z + nz * into : lin.z;
        rb.setLinvel({ x: nvx, y: lin.y, z: nvz }, true);
        ship.x += ship.shoveX;
        ship.z += ship.shoveZ;
        ship.vx = nvx;
        ship.vz = nvz;
      }
      stepRafts(dt);
      stepChutes(dt);
    }
    if (wreck.sinking && !lit.current) {
      lit.current = true;
      playFire();
    }
    if (!wreck.sinking) lit.current = false;
    if (ship.started) stepKills(dt);
    if (!window.__ready) {
      window.__ready = true;
      window.dispatchEvent(new Event("keel-ready"));
    }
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
      gravityScale={0}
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
      <mesh geometry={model.hull} material={mat.hullMat} castShadow receiveShadow />
      <mesh geometry={model.steel} material={mat.steelMat} castShadow receiveShadow />
      <mesh geometry={model.dark} material={mat.darkMat} castShadow receiveShadow />
      <mesh geometry={model.stripe} material={mat.stripeMat} castShadow receiveShadow />
      <mesh
        geometry={model.deck}
        castShadow
        receiveShadow
        material={mat.deckMat}
        position={[0, 0.175, 0.15]}
        rotation-y={Math.PI}
      />
      <mesh geometry={model.stern} material={mat.sternMat} position={[0, -1.15, 14.05]} />
      <DeckJets catapult />
      <RunwayLights />
      <TowerLights />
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
      <group ref={boatLamps}>
        <mesh position={[-4.85, 0.45, 1.5]}>
          <sphereGeometry args={[0.12, 10, 8]} />
          <meshStandardMaterial color="#c44949" emissive="#c44949" emissiveIntensity={0.96} />
        </mesh>
        <mesh position={[4.85, 0.45, 1.5]}>
          <sphereGeometry args={[0.12, 10, 8]} />
          <meshStandardMaterial color="#2f8f62" emissive="#2f8f62" emissiveIntensity={0.96} />
        </mesh>
        <mesh position={[0, 0.42, 15.7]}>
          <sphereGeometry args={[0.1, 10, 8]} />
          <meshStandardMaterial color="#e7eef2" emissive="#e7eef2" emissiveIntensity={0.84} />
        </mesh>
      </group>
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
    <ChuteField />
    </>
  );
}

function placeRaft(index: number) {
  const raft = rafts[index];
  if (!raft || raft.drop) return;
  for (let attempt = 0; attempt < 24; attempt++) {
    const ang = Math.random() * Math.PI * 2;
    const radius = 80 + Math.random() * (WORLD_R * 0.55);
    const x = Math.cos(ang) * radius;
    const z = Math.sin(ang) * radius;
    const clearShip = Math.hypot(x - ship.x, z - ship.z) > 55;
    const clearPeer = peers.every(
      (peer) => peer.hp <= 0 || Math.hypot(peer.x - x, peer.z - z) > 45,
    );
    const clearOther = rafts.every(
      (other, otherIndex) =>
        otherIndex === index || !other.live || Math.hypot(other.x - x, other.z - z) > 55,
    );
    if (clearShip && clearPeer && clearOther) {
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
      if (raft.drop) continue;
      raft.wait -= dt;
      if (raft.wait <= 0) placeRaft(index);
      continue;
    }
    const along = (ship.x - raft.x) * ship.fx + (ship.z - raft.z) * ship.fz;
    const side = (ship.x - raft.x) * ship.rx + (ship.z - raft.z) * ship.rz;
    const boat =
      ship.hp > 0 &&
      !wreck.sinking &&
      !run.falling &&
      Math.abs(along) < 20 &&
      Math.abs(side) < 9;
    const surface = waveHeight(raft.x, raft.z, performance.now() * 0.001) + 0.35;
    const jet = shot.active && jetReaches(shot, raft.x, surface, raft.z, 1.45);
    if (boat || jet) {
      heal(0.33);
      raft.live = false;
      if (!raft.drop) raft.wait = 15 + Math.random() * 5;
    }
  }
}

function heal(fraction: number, owner = "", chuteId = 0) {
  if (sea.on) grantPack(fraction, owner, chuteId);
  else ship.hp = Math.min(ship.maxHp, ship.hp + ship.maxHp * fraction);
}

function discHitsShip(
  x: number,
  z: number,
  low: number,
  high: number,
  radius: number,
  ox: number,
  oy: number,
  oz: number,
  fx: number,
  fz: number,
  rx: number,
  rz: number,
) {
  const dx = x - ox;
  const dz = z - oz;
  if (dx * dx + dz * dz > 48 * 48) return false;
  const beam = dx * rx + dz * rz;
  const along = -(dx * fx + dz * fz);
  const y0 = Math.min(low, high) - oy;
  const y1 = Math.max(low, high) - oy;
  for (const box of CARRIER_BOXES) {
    const nearBeam = Math.max(box[0], Math.min(beam, box[1]));
    const nearAlong = Math.max(box[4], Math.min(along, box[5]));
    const db = beam - nearBeam;
    const da = along - nearAlong;
    if (db * db + da * da > radius * radius) continue;
    if (y1 < box[2] || y0 > box[3]) continue;
    return true;
  }
  return false;
}

function chuteOnShip(
  x: number,
  z: number,
  y0: number,
  y1: number,
  open: boolean,
  ox: number,
  oy: number,
  oz: number,
  fx: number,
  fz: number,
  rx: number,
  rz: number,
) {
  const pad = open ? 0.46 : 0.06;
  const cloth0 = y0 + (open ? 1.05 : 0.02);
  const cloth1 = y1 + (open ? 1.05 : 0.02);
  if (discHitsShip(x, z, Math.min(cloth0, cloth1), Math.max(cloth0, cloth1) + pad, 1.45, ox, oy, oz, fx, fz, rx, rz)) {
    return true;
  }
  if (!open) return false;
  return discHitsShip(x, z, Math.min(y0, y1) + 0.12, Math.max(y0, y1) + 1.05, 0.2, ox, oy, oz, fx, fz, rx, rz);
}

function overDeck(
  x: number,
  z: number,
  ox: number,
  oz: number,
  fx: number,
  fz: number,
  rx: number,
  rz: number,
) {
  const dx = x - ox;
  const dz = z - oz;
  if (dx * dx + dz * dz > 40 * 40) return false;
  const beam = dx * rx + dz * rz;
  const along = -(dx * fx + dz * fz);
  return Math.abs(beam) < 7.4 && along > -15.2 && along < 15.6;
}

function stepChutes(dt: number) {
  const time = performance.now() * 0.001;
  for (const chute of chutes) {
    if (!chute.live) continue;
    chute.age += dt;
    const prevY = chute.y;
    const dropping = chute.falling;
    if (chute.falling && !chute.serverId) {
      chute.x += chute.vx * dt;
      chute.z += chute.vz * dt;
      chute.vx *= Math.max(0, 1 - dt * 0.15);
      chute.vz *= Math.max(0, 1 - dt * 0.15);
      chute.y -= (tune.chuteFall + Math.min(chute.y, 80) * tune.chuteFall * 0.005) * dt;
      if (Math.hypot(chute.x, chute.z) > WORLD_R - 8) {
        chute.live = false;
        continue;
      }
      const water = waveHeight(chute.x, chute.z, time);
      if (chute.y <= water + 0.35) {
        chute.falling = false;
        chute.y = water + 0.35;
      }
    }
    const low = Math.min(prevY, chute.y);
    const high = Math.max(prevY, chute.y);
    const open = dropping;
    const lowEnough = !chute.falling || chute.y < 14;
    let caught = "";
    if (
      ship.hp > 0 &&
      !wreck.sinking &&
      !run.falling &&
      (chuteOnShip(
        chute.x,
        chute.z,
        low,
        high,
        open,
        ship.x,
        ship.y,
        ship.z,
        ship.fx,
        ship.fz,
        ship.rx,
        ship.rz,
      ) ||
        (lowEnough && overDeck(chute.x, chute.z, ship.x, ship.z, ship.fx, ship.fz, ship.rx, ship.rz)))
    ) {
      caught = "you";
    } else {
      for (const peer of peers) {
        if (peer.hp <= 0) continue;
        const deck = waveHeight(peer.x, peer.z, time) + 1.55;
        if (
          chuteOnShip(
            chute.x,
            chute.z,
            low,
            high,
            open,
            peer.x,
            deck,
            peer.z,
            peer.fx,
            peer.fz,
            peer.rx,
            peer.rz,
          ) ||
          (lowEnough && overDeck(chute.x, chute.z, peer.x, peer.z, peer.fx, peer.fz, peer.rx, peer.rz))
        ) {
          caught = "peer";
          break;
        }
      }
    }
    const canopyY = chute.falling ? chute.y + 1.1 : waveHeight(chute.x, chute.z, time) + 1.1;
    const jetGrab = shot.active && jetReaches(shot, chute.x, canopyY, chute.z, 0.95);
    if (jetGrab) caught = "you";
    if (caught === "you") {
      heal(0.066, chute.owner, chute.serverId || 0);
      if (chute.owner) {
        notePlaneDown(ship.name, chute.owner, `${ship.name} picked up ${chute.owner}'s parachute`);
      }
      chute.live = false;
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
      fadeNight(node, time, glow.mine);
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
            <meshStandardMaterial color="#e2b23a" emissive="#e2b23a" emissiveIntensity={0.54} />
          </mesh>
          <Lamp position={[0, 1.28, 0]} color="#ff2a2a" />
        </group>
      ))}
    </>
  );
}

function crestHeight(x: number, z: number, time: number) {
  let high = waveHeight(x, z, time);
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    high = Math.max(high, waveHeight(x + Math.cos(angle) * 1.6, z + Math.sin(angle) * 1.6, time));
  }
  return high;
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
      fadeNight(node, time, glow.raft, 1.35);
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
          <mesh position={[0, 0.56, 0]}>
            <boxGeometry args={[0.86, 0.14, 0.32]} />
            <meshStandardMaterial color="#3caf6e" roughness={0.45} />
          </mesh>
          <mesh position={[0, 0.56, 0]}>
            <boxGeometry args={[0.32, 0.14, 0.86]} />
            <meshStandardMaterial color="#3caf6e" roughness={0.45} />
          </mesh>
          <Lamp position={[0, 1.15, 0]} color="#2ee06a" size={0.09} />
        </group>
      ))}
    </>
  );
}

function ChuteField() {
  const refs = useRef<Array<THREE.Group | null>>([]);
  const canopy = useMemo(() => {
    const gores = 16;
    const positions: number[] = [];
    const colors: number[] = [];
    const radius = 1.45;
    const crown = 0.46;
    for (let i = 0; i < gores; i++) {
      const a0 = (i / gores) * Math.PI * 2;
      const a1 = ((i + 1) / gores) * Math.PI * 2;
      const red = i % 2 === 0 ? [0.82, 0.2, 0.2] : [0.96, 0.97, 0.96];
      positions.push(
        0, crown, 0,
        Math.cos(a0) * radius, 0, Math.sin(a0) * radius,
        Math.cos(a1) * radius, 0, Math.sin(a1) * radius,
      );
      for (let point = 0; point < 3; point++) colors.push(red[0] ?? 1, red[1] ?? 1, red[2] ?? 1);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    return geometry;
  }, []);
  useFrame(({ clock }) => {
    const time = clock.elapsedTime;
    chutes.forEach((chute, index) => {
      const node = refs.current[index];
      if (!node) return;
      node.visible = chute.live;
      if (!chute.live) return;
      const open = chute.falling;
      const crest = crestHeight(chute.x, chute.z, time);
      const floated = surfacePose(chute.x, chute.z, 0, time);
      const y = open ? chute.y : crest + 0.55;
      node.position.set(chute.x, y, chute.z);
      node.rotation.order = "YXZ";
      node.rotation.set(open ? 0 : floated.pitch * 0.7, open ? time * 0.12 + index : index, open ? Math.sin(time * 1.3 + index) * 0.07 : floated.roll * 0.7);
      const cloth = node.children[0] as THREE.Object3D | undefined;
      const lines = node.children[1] as THREE.Object3D | undefined;
      if (cloth) {
        cloth.scale.set(1, open ? 1 : 0.08, 1);
        cloth.position.y = open ? 1.05 : 0.16;
      }
      if (lines) lines.visible = open;
      const mark = node.children[3];
      if (mark) mark.position.y = open ? 1.35 : 0.62;
      fadeNight(node, time, glow.chute, 1.15, 1);
    });
  });
  return (
    <>
      {chutes.map((_, index) => (
        <group
          key={index}
          ref={(node) => {
            refs.current[index] = node;
          }}
          visible={false}
        >
          <group>
            <mesh geometry={canopy}>
              <meshStandardMaterial vertexColors side={THREE.DoubleSide} roughness={0.55} />
            </mesh>
          </group>
          <group>
            <mesh position={[0, 0.7, 0]}>
              <cylinderGeometry args={[0.015, 0.015, 1.2, 4]} />
              <meshStandardMaterial color="#d7dde4" />
            </mesh>
            <mesh position={[0.28, 0.72, 0]} rotation-z={0.28}>
              <cylinderGeometry args={[0.012, 0.012, 1.15, 4]} />
              <meshStandardMaterial color="#d7dde4" />
            </mesh>
            <mesh position={[-0.28, 0.72, 0]} rotation-z={-0.28}>
              <cylinderGeometry args={[0.012, 0.012, 1.15, 4]} />
              <meshStandardMaterial color="#d7dde4" />
            </mesh>
          </group>
          <mesh position={[0, 0.12, 0]}>
            <boxGeometry args={[0.18, 0.22, 0.14]} />
            <meshStandardMaterial color="#1c2428" />
          </mesh>
          <Lamp position={[0, 1.35, 0]} color="#2ee06a" size={0.16} />
        </group>
      ))}
    </>
  );
}
