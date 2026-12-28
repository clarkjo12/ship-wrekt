import { Suspense, useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { BallCollider, CuboidCollider, RigidBody, type RapierRigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { lobby } from "@/game/lobby";
import { peers, sorties, watchedPeer } from "@/game/peers";
import { ship, shot, ghost, rounds, bombs, splashes, torpedoes, wreck, tune, blooms, kablams, botTune, WORLD_R, run, seaVeil } from "@/game/sim";
import { skyAngle } from "@/game/sky";
import { waveHeight } from "@/game/waves";
import { Lamp, Phantom, fadeNight, nightAmount } from "@/components/helm/phantom";
import { glow } from "@/game/glow";
import { sea } from "@/game/sea";
import { mixWhistle, playSkybomb } from "@/game/audio";
import { boot } from "@/game/boot";

const eye = new THREE.Vector3();
const aim = new THREE.Vector3();
const quat = new THREE.Quaternion();
const flightLook = new THREE.Vector3();
const flightUp = new THREE.Vector3();
const smoothLook = new THREE.Vector3();
const worldUp = new THREE.Vector3(0, 1, 0);
const bombRed = new THREE.Color("#ff2a2a");
const bombHot = new THREE.Color("#fff5f5");

const BUOYS: ReadonlyArray<readonly [number, number, number]> = [
  [11, 0.2, -34],
  [-9, 0.2, -50],
  [15, 0.2, -66],
];

function Buoy({ position }: { position: readonly [number, number, number] }) {
  const body = useRef<RapierRigidBody>(null);
  useFrame((state, delta) => {
    const rb = body.current;
    if (!rb) return;
    const dt = Math.min(delta, 0.05);
    const tr = rb.translation();
    const lv = rb.linvel();
    const water = waveHeight(tr.x, tr.z, state.clock.elapsedTime);
    const forceY = (water - 0.15 - tr.y) * 1400 - lv.y * 90;
    const forceX = (position[0] - tr.x) * 18 - lv.x * 14;
    const forceZ = (position[2] - tr.z) * 18 - lv.z * 14;
    rb.applyImpulse({ x: forceX * dt, y: forceY * dt, z: forceZ * dt }, true);
  });

  return (
    <RigidBody
      ref={body}
      position={[position[0], position[1], position[2]]}
      colliders={false}
      canSleep={false}
      linearDamping={0.2}
      angularDamping={0.6}
    >
      <BallCollider args={[0.85]} mass={40} friction={0.4} restitution={0.15} />
      <mesh castShadow receiveShadow>
        <sphereGeometry args={[0.85, 20, 16]} />
        <meshStandardMaterial color="#d5dde4" roughness={0.42} metalness={0.12} />
      </mesh>
      <mesh>
        <cylinderGeometry args={[0.86, 0.86, 0.18, 16]} />
        <meshStandardMaterial color="#2a333a" roughness={0.6} metalness={0.1} />
      </mesh>
      <mesh position={[0, 0.7, 0]}>
        <cylinderGeometry args={[0.05, 0.05, 1.15, 8]} />
        <meshStandardMaterial color="#2a333a" />
      </mesh>
    </RigidBody>
  );
}

function Pier() {
  const columns = [-16.5, -5.5, 5.5, 16.5];
  return (
    <RigidBody type="fixed" colliders={false} position={[34, 0, -42]}>
      <CuboidCollider args={[2.7, 1.7, 22]} position={[0, 1.7, 0]} friction={0.85} />
      <mesh position={[0, 2.55, 0]} castShadow receiveShadow>
        <boxGeometry args={[5.4, 0.85, 44]} />
        <meshStandardMaterial color="#6d767e" roughness={0.92} metalness={0.04} />
      </mesh>
      {columns.map((z) => (
        <mesh key={z} position={[0, 1.35, z]} castShadow>
          <cylinderGeometry args={[0.7, 0.78, 3.4, 10]} />
          <meshStandardMaterial color="#4e575e" roughness={0.85} />
        </mesh>
      ))}
    </RigidBody>
  );
}

function Sky() {
  const mesh = useRef<THREE.Mesh>(null);
  const material = useMemo(() => {
    const moonMap = new THREE.TextureLoader().load("/moon.png");
    moonMap.colorSpace = THREE.NoColorSpace;
    moonMap.anisotropy = 8;
    return new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      toneMapped: false,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
        uSun: { value: new THREE.Vector3(0.4, 0.7, 0.2) },
        uMoon: { value: new THREE.Vector3(-0.4, -0.2, -0.2) },
        uMoonMap: { value: moonMap },
      },
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform vec3 uSun;
          uniform vec3 uMoon;
          uniform sampler2D uMoonMap;
          varying vec3 vDir;
          float hash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
          }
          float noise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            float a = hash(i);
            float b = hash(i + vec2(1.0, 0.0));
            float c = hash(i + vec2(0.0, 1.0));
            float d = hash(i + vec2(1.0, 1.0));
            return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
          }
          float fbm(vec2 p) {
            float v = 0.0;
            float a = 0.52;
            for (int i = 0; i < 2; i++) {
              v += a * noise(p);
              p = p * 2.07 + vec2(1.7, 9.2);
              a *= 0.5;
            }
            return v;
          }
          void main() {
            vec3 dir = normalize(vDir);
            float h = dir.y;
            vec3 zenith = vec3(0.10, 0.28, 0.48);
            vec3 high = vec3(0.28, 0.52, 0.72);
            vec3 mid = vec3(0.50, 0.72, 0.84);
            vec3 horizon = vec3(0.62, 0.80, 0.88);
            vec3 under = vec3(0.08, 0.24, 0.38);
            float up = max(h, 0.0);
            vec3 color = mix(horizon, mid, smoothstep(0.0, 0.045, up));
            color = mix(color, high, smoothstep(0.04, 0.28, up));
            color = mix(color, zenith, smoothstep(0.22, 0.85, up));
            color = mix(color, under, smoothstep(0.0, -0.22, h));
            float night = 1.0 - smoothstep(-0.22, 0.18, uSun.y);
            vec3 nZenith = vec3(0.02, 0.035, 0.1);
            vec3 nHigh = vec3(0.05, 0.08, 0.18);
            vec3 nHorizon = vec3(0.1, 0.14, 0.24);
            float drift = 0.5 + 0.5 * sin(uTime * 0.15 + dir.x * 2.0);
            nZenith += vec3(0.015, 0.01, 0.03) * drift;
            vec3 nightSky = mix(nHorizon, nHigh, smoothstep(0.0, 0.22, up));
            nightSky = mix(nightSky, nZenith, smoothstep(0.18, 0.85, up));
            color = mix(color, nightSky, night);
            vec3 sunDir = normalize(uSun);
            float sunDot = max(dot(dir, sunDir), 0.0);
            float sunUp = smoothstep(-0.04, 0.12, sunDir.y);
            vec3 sunCol = mix(vec3(1.0, 0.42, 0.16), vec3(1.0, 0.95, 0.75), smoothstep(0.02, 0.4, sunDir.y));
            color += sunCol * pow(sunDot, 36.0) * 0.7 * sunUp;
            color += sunCol * pow(sunDot, 8.0) * 0.16 * sunUp;
            float sunDisc = smoothstep(0.9972, 0.9988, sunDot) * sunUp;
            color = mix(color, vec3(1.0, 0.98, 0.9), sunDisc);
            vec3 moonDir = normalize(uMoon);
            float moonDot = max(dot(dir, moonDir), 0.0);
            float moonUp = smoothstep(0.02, 0.16, moonDir.y);
            float moonMask = smoothstep(0.9928, 0.9942, moonDot);
            vec3 pole = abs(moonDir.y) > 0.92 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
            vec3 moonX = normalize(cross(pole, moonDir));
            vec3 moonY = cross(moonDir, moonX);
            vec2 tang = vec2(dot(dir, moonX), dot(dir, moonY));
            vec2 muv = tang / 0.12;
            vec2 uv = vec2(muv.x, -muv.y) * 0.4114 + 0.5;
            vec3 moonCol = texture2D(uMoonMap, clamp(uv, 0.0, 1.0)).rgb;
            if (h > 0.28) {
              vec2 sky = dir.xz / max(h, 0.05);
              sky.x += uTime * 0.012;
              float cum = fbm(sky * 0.18);
              float puff = smoothstep(0.56, 0.82, cum);
              float belly = fbm(sky * 0.42 + 3.0);
              vec3 cloudCol = mix(vec3(0.62, 0.68, 0.78), vec3(1.0, 0.99, 0.97), smoothstep(0.35, 0.75, belly));
              cloudCol = mix(cloudCol, vec3(0.1, 0.14, 0.22), night * 0.85);
              puff *= smoothstep(0.28, 0.48, h);
              puff *= 1.0 - moonMask * moonUp;
              puff *= mix(1.0, 0.35, night);
              color = mix(color, cloudCol, puff * 0.92);
              float cir = fbm(vec2(sky.x * 1.8 + sky.y * 0.12, sky.y * 0.35 - uTime * 0.05));
              float wisp = smoothstep(0.58, 0.66, cir) * (1.0 - smoothstep(0.66, 0.78, cir));
              wisp *= smoothstep(0.34, 0.62, h) * (1.0 - puff) * (1.0 - night * 0.7);
              color = mix(color, vec3(0.96, 0.97, 1.0), wisp * 0.55);
            }
            float starN = hash(floor(dir.xz * 150.0 + dir.y * 80.0));
            float phase = starN * 48.0;
            float flicker = 0.72 + 0.2 * sin(uTime * (0.28 + starN * 0.35) + phase);
            flicker += 0.08 * sin(uTime * 0.11 + phase * 1.7);
            float star = smoothstep(0.984, 0.993, starN) * flicker;
            star *= night * smoothstep(0.0, 0.34, h);
            star *= 1.0 - smoothstep(0.9, 0.99, moonDot) * moonUp;
            color += vec3(0.85, 0.92, 1.0) * star;
            float band = smoothstep(0.18, 0.0, abs(dir.y - 0.28 + sin(dir.x * 3.0 + uTime * 0.08) * 0.04));
            band *= night * (0.35 + 0.65 * fbm(dir.xz * 4.0 + uTime * 0.02));
            color += vec3(0.12, 0.14, 0.22) * band * 0.45;
            color = mix(color, moonCol, moonMask * moonUp);
            float halo = smoothstep(0.978, 0.9928, moonDot) * (1.0 - moonMask) * moonUp;
            color += vec3(0.55, 0.55, 0.55) * halo * 0.22;
            gl_FragColor = vec4(color, 1.0);
          }
        `,
    });
  }, []);
  useFrame(({ camera, clock }) => {
    const sky = mesh.current;
    if (!sky) return;
    sky.position.copy(camera.position);
    const ang = skyAngle(clock.elapsedTime);
    const elev = Math.sin(ang);
    const across = Math.cos(ang);
    material.uniforms.uTime.value = clock.elapsedTime;
    material.uniforms.uSun.value.set(across * 0.9, elev, 0.22).normalize();
    material.uniforms.uMoon.value.set(-across * 0.55, -elev * 0.9, -0.16).normalize();
  });
  return (
    <mesh ref={mesh} material={material} frustumCulled={false} renderOrder={-1}>
      <sphereGeometry args={[900, 48, 24]} />
    </mesh>
  );
}

function Sun() {
  const light = useRef<THREE.DirectionalLight>(null);
  useFrame(({ clock }) => {
    const sun = light.current;
    if (!sun) return;
    const ang = skyAngle(clock.elapsedTime);
    const elev = Math.sin(ang);
    const across = Math.cos(ang);
    const day = elev > 0.05;
    sun.position.set(
      ship.x + (day ? across : -across) * 78,
      day ? 36 + elev * 74 : 82,
      ship.z + (day ? 28 : -22),
    );
    sun.color.set(day ? "#ffe2b5" : "#d7e6ff");
    sun.intensity = day ? 2.5 : 2.15;
    sun.target.position.set(ship.x, ship.y, ship.z);
    sun.target.updateMatrixWorld();
  });
  return (
    <directionalLight
      ref={light}
      intensity={2.6}
      color="#ffe2b5"
      castShadow
      shadow-mapSize-width={1024}
      shadow-mapSize-height={1024}
      shadow-camera-left={-95}
      shadow-camera-right={95}
      shadow-camera-top={95}
      shadow-camera-bottom={-95}
      shadow-camera-near={1}
      shadow-camera-far={260}
      shadow-bias={-0.00018}
      shadow-normalBias={0.035}
    />
  );
}

function Clouds() {
  const group = useRef<THREE.Group>(null);
  useFrame(({ camera, clock }) => {
    const node = group.current;
    if (!node) return;
    node.position.set(camera.position.x, 0, camera.position.z);
    const elev = Math.sin(skyAngle(clock.elapsedTime));
    const night = 1 - THREE.MathUtils.smoothstep(elev, -0.2, 0.16);
    node.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const material = obj.material;
      if (!(material instanceof THREE.MeshBasicMaterial)) return;
      const base = (obj.userData.baseOpacity as number | undefined) ?? material.opacity;
      obj.userData.baseOpacity = base;
      material.opacity = base * (1 - night * 0.62);
    });
  });
  const puffs: ReadonlyArray<readonly [number, number, number, number]> = [
    [-118, 128, -72, 34],
    [-86, 136, -44, 28],
    [-54, 124, -22, 22],
    [72, 140, 22, 38],
    [108, 132, 54, 27],
    [42, 148, 82, 23],
    [-34, 158, 126, 25],
    [118, 122, -104, 42],
    [82, 130, -132, 27],
    [8, 166, -146, 18],
    [-144, 134, 76, 30],
    [-100, 146, 104, 22],
  ];
  return (
    <group ref={group}>
      {puffs.map(([x, y, z, scale]) => (
        <group key={`${x}-${z}`} position={[x, y, z]}>
          <mesh position={[-scale * 0.34, 0, 0]} scale={[scale * 0.72, scale * 0.24, scale * 0.48]}>
            <sphereGeometry args={[1, 18, 12]} />
            <meshBasicMaterial color="#fff7ed" transparent opacity={0.22} depthWrite={false} fog={false} toneMapped={false} />
          </mesh>
          <mesh scale={[scale, scale * 0.34, scale * 0.62]}>
            <sphereGeometry args={[1, 20, 14]} />
            <meshBasicMaterial color="#fffaf3" transparent opacity={0.32} depthWrite={false} fog={false} toneMapped={false} />
          </mesh>
          <mesh position={[scale * 0.38, -scale * 0.04, -scale * 0.12]} scale={[scale * 0.64, scale * 0.26, scale * 0.45]}>
            <sphereGeometry args={[1, 18, 12]} />
            <meshBasicMaterial color="#dce7ec" transparent opacity={0.2} depthWrite={false} fog={false} toneMapped={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

export function ChaseRig() {
  const { camera } = useThree();
  const armed = useRef(false);
  const wasStarted = useRef(false);
  const wasEntering = useRef(false);
  const lastWatch = useRef("");
  const boostCam = useRef(0);
  const birdT = useRef(-1);
  const birdFrom = useRef(new THREE.Vector3());
  const birdAim = useRef(new THREE.Vector3());
  const birdFov = useRef(42);
  const fallLock = useRef(false);
  const fallEye = useRef(new THREE.Vector3());
  const splashFocus = useRef("");
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    if (ship.started && (run.falling || run.over) && !seaVeil.reveal) {
      if (!fallLock.current) {
        fallLock.current = true;
        fallEye.current.copy(camera.position);
      }
      camera.position.copy(fallEye.current);
      smoothLook.set(ship.x, ship.y, ship.z);
      camera.up.copy(worldUp);
      camera.lookAt(smoothLook);
      const dist = Math.max(8, camera.position.distanceTo(smoothLook));
      const fov = camera instanceof THREE.PerspectiveCamera ? camera.fov : 50;
      const span = 18 / dist / (2 * Math.tan((fov * Math.PI) / 360));
      if (run.over && span < 0.32) seaVeil.alpha = Math.min(1, seaVeil.alpha + dt / 0.35);
      if (seaVeil.alpha >= 1) seaVeil.reveal = true;
      const veil = document.getElementById("sea-veil");
      if (veil) veil.style.opacity = String(seaVeil.alpha);
      return;
    }
    fallLock.current = false;
    if (seaVeil.alpha > 0) seaVeil.alpha = Math.max(0, seaVeil.alpha - dt / 0.45);
    if (!run.falling && !run.over && seaVeil.alpha <= 0) seaVeil.reveal = false;
    const veil = document.getElementById("sea-veil");
    if (veil) veil.style.opacity = String(seaVeil.alpha);
    const want = ship.boosting ? 1 : 0;
    boostCam.current += (want - boostCam.current) * Math.min(1, dt * 2.4);
    const pull = boostCam.current;
    boot.view = true;
    const own = sea.ships.find((item) => item.id === sea.id);
    const entrance = Boolean(own && ((own.enter ?? 0) > 0 || ship.enter > 0));
    const arriving = ship.started && (ship.pendingDrop || entrance);
    const backToSea = run.over || (run.falling && run.fallAge > 1.35);
    const splashView = !ship.started || backToSea;
    const leader = peers.reduce<(typeof peers)[number] | null>((best, peer) => {
      if (!peer.fromServer || peer.dormant || peer.hp <= 0 || peer.falling) return best;
      if (!best) return peer;
      if (peer.kills !== best.kills) return peer.kills > best.kills ? peer : best;
      return (peer.born || 1e9) < (best.born || 1e9) ? peer : best;
    }, null);
    const splashHeld = peers.find(
      (peer) =>
        (peer.humanId || peer.id) === splashFocus.current &&
        peer.fromServer &&
        !peer.dormant &&
        peer.hp > 0 &&
        !peer.falling,
    );
    const splashWho = splashHeld ?? leader;
    if (splashView && splashWho) splashFocus.current = splashWho.humanId || splashWho.id;
    const watching = splashView ? splashWho : !arriving && lobby.seat === "queue" ? watchedPeer() : null;
    const leadJet = watching && !splashView && lobby.seat === "queue" ? sorties[peers.indexOf(watching)] : null;
    if (splashView && !watching) return;
    if (ship.pendingDrop && !own) return;
    let fov = 42;
    let flying = false;
    if (watching && leadJet?.live) {
      const back = 16;
      eye.set(
        leadJet.x - leadJet.nx * back,
        leadJet.y - leadJet.ny * back + 3.2,
        leadJet.z - leadJet.nz * back,
      );
      aim.set(
        leadJet.x + leadJet.nx * 28,
        leadJet.y + leadJet.ny * 28 + 1.2,
        leadJet.z + leadJet.nz * 28,
      );
      fov = 54;
    } else if (watching && "x" in watching) {
      const yaw = watching.yaw;
      const fx = -Math.sin(yaw);
      const fz = -Math.cos(yaw);
      const follow = splashView ? 78 : 61;
      const height = splashView ? 28 : 24;
      eye.set(watching.x - fx * follow + Math.cos(yaw) * 6, height, watching.z - fz * follow - Math.sin(yaw) * 6);
      aim.set(watching.x + fx * 28, 3.2, watching.z + fz * 28);
      fov = splashView ? 52 : 42;
    } else if (!ship.started) {
      return;
    } else {
      quat.set(ship.qx, ship.qy, ship.qz, ship.qw);
      fov = ship.bridge ? 52 : 40;
      if (shot.active && shot.wet) {
        const hx = -Math.sin(shot.yaw);
        const hz = -Math.cos(shot.yaw);
        eye.set(shot.x - hx * 52, shot.y + 30, shot.z - hz * 52);
        aim.set(shot.x, shot.y + 0.8, shot.z);
        flightUp.set(0, 1, 0);
        fov = 50;
      } else if (shot.active) {
      flying = true;
      const back = tune.jetZoom * (1 + pull * 0.18);
      const sp = Math.sin(shot.pitch);
      const cp = Math.cos(shot.pitch);
      const ux = Math.sin(shot.yaw) * sp;
      const uy = cp;
      const uz = Math.cos(shot.yaw) * sp;
      eye.set(
        shot.x - shot.nx * back + ux * back * 0.26,
        shot.y - shot.ny * back + uy * back * 0.26,
        shot.z - shot.nz * back + uz * back * 0.26,
      );
      aim.set(
        shot.x + shot.nx * back * 1.5,
        shot.y + shot.ny * back * 1.5,
        shot.z + shot.nz * back * 1.5,
      );
      flightUp.set(ux, uy, uz);
      fov = 54 + pull * 3;
    } else if (ship.bridge) {
      eye.set(2.05, 2.55, 2.4).applyQuaternion(quat);
      eye.x += ship.x;
      eye.y += ship.y;
      eye.z += ship.z;
      aim.set(0.2, 1.3, -24).applyQuaternion(quat);
      aim.x += ship.x;
      aim.y += ship.y;
      aim.z += ship.z;
    } else {
      const surface = wreck.sinking && wreck.age >= 2.6 ? 1.6 : ship.y;
      const speed = Math.min(1, Math.abs(ship.speed) / 18);
      const fromLip = Math.abs(Math.hypot(ship.x, ship.z) - WORLD_R);
      const approach = THREE.MathUtils.clamp((fromLip - 6) / 50, 0, 1);
      const outside = Math.hypot(ship.x, ship.z) - WORLD_R;
      const start = Math.max(20, tune.enterHold);
      const along = ship.enter > 0 ? THREE.MathUtils.clamp((start - outside) / Math.max(1, start - 14), 0, 1) : 1;
      const handoff = along * along * (3 - 2 * along);
      const playFollow = 61 + speed * 11 + pull * 12;
      const playHeight = 22 + speed * 3.2 + pull * 3.4;
      const follow = THREE.MathUtils.lerp(THREE.MathUtils.lerp(32, 100, approach), playFollow, handoff);
      const height = THREE.MathUtils.lerp(THREE.MathUtils.lerp(10, 16, approach), playHeight, handoff);
      const side = 4.5 * handoff;
      eye.set(ship.x - ship.fx * follow + ship.rx * side, surface + height, ship.z - ship.fz * follow + ship.rz * side);
      aim.set(
        ship.x + ship.fx * THREE.MathUtils.lerp(70, 8 + speed * 5, handoff),
        surface + THREE.MathUtils.lerp(9, 8, handoff),
        ship.z + ship.fz * THREE.MathUtils.lerp(70, 8 + speed * 5, handoff),
      );
      fov += THREE.MathUtils.lerp(8, speed * 3.5, handoff) + pull * 2.2;
    }
    }
    const gap = camera.position.distanceTo(eye);
    const follow = shot.wet ? 7.5 : flying ? 2.6 : 2.7;
    const lookRate = flying ? 4.8 : follow;
    const justStarted = ship.started && !wasStarted.current;
    wasStarted.current = ship.started;
    const enteringNow = ship.enter > 0 && !run.falling && !run.over;
    const enterBegan = enteringNow && !wasEntering.current;
    wasEntering.current = enteringNow;
    const watchId = watching ? ("humanId" in watching ? watching.humanId || watching.id : "") : "";
    const watchFlip = watchId !== lastWatch.current;
    lastWatch.current = watchId;
    if ((justStarted || enterBegan) && armed.current && birdT.current < 0) {
      birdT.current = 0;
      birdFrom.current.copy(camera.position);
      birdAim.current.copy(smoothLook);
      birdFov.current = camera instanceof THREE.PerspectiveCamera ? camera.fov : 42;
    }
    const lift = Math.max(40, tune.birdLift);
    if (birdT.current >= 0) {
      const dur = Math.max(0.4, tune.birdTime);
      birdT.current += dt;
      const u = Math.min(1, birdT.current / dur);
      const glide = u * u * u * (u * (u * 6 - 15) + 10);
      const hump = Math.sin(Math.PI * glide) ** 2;
      camera.position.lerpVectors(birdFrom.current, eye, glide);
      camera.position.y += hump * lift;
      const scoreBoat =
        peers.find(
          (peer) =>
            (peer.humanId || peer.id) === splashFocus.current &&
            peer.fromServer &&
            !peer.dormant &&
            peer.hp > 0 &&
            !peer.falling,
        ) ?? leader;
      if (scoreBoat) flightLook.set(scoreBoat.x, scoreBoat.y + 4, scoreBoat.z);
      if (scoreBoat) {
        const onto = THREE.MathUtils.smoothstep(glide, 0.06, 0.28);
        const off = THREE.MathUtils.smoothstep(glide, 0.72, 1);
        smoothLook.lerpVectors(birdAim.current, flightLook, onto);
        smoothLook.lerp(aim, off);
      } else {
        smoothLook.lerpVectors(birdAim.current, aim, glide);
      }
      camera.up.lerp(worldUp, 0.2);
      if (camera.up.lengthSq() < 1e-4) camera.up.copy(worldUp);
      else camera.up.normalize();
      camera.lookAt(smoothLook);
      if (camera instanceof THREE.PerspectiveCamera) {
        camera.fov = THREE.MathUtils.lerp(birdFov.current, fov, glide);
        camera.updateProjectionMatrix();
      }
      if (u >= 1) birdT.current = -1;
      armed.current = true;
      return;
    }
    const snap = ship.started
      ? !armed.current || backToSea || (gap > 90 && ship.enter <= 0) || (lobby.seat === "queue" && watchFlip)
      : true;
    const blend = snap ? 1 : 1 - Math.exp(-follow * dt);
    const lookBlend = snap ? 1 : 1 - Math.exp(-lookRate * dt);
    camera.position.lerp(eye, blend);
    if (snap) smoothLook.copy(aim);
    else smoothLook.lerp(aim, lookBlend);
    camera.up.lerp(flying ? flightUp : worldUp, lookBlend);
    if (camera.up.lengthSq() < 1e-4) camera.up.copy(worldUp);
    else camera.up.normalize();
    camera.lookAt(smoothLook);
    armed.current = true;
    if (camera instanceof THREE.PerspectiveCamera && Math.abs(camera.fov - fov) > 0.05) {
      camera.fov += (fov - camera.fov) * blend;
      camera.updateProjectionMatrix();
    }
  });
  return null;
}

function BoostFlame() {
  const nozzles = useRef<Array<THREE.Group | null>>([]);
  useFrame(() => {
    const flame = Math.max(0, glow.flame);
    const show = shot.active && !shot.wet && ship.boosting && flame > 0.02;
    const t = performance.now() * 0.001;
    const flicker = 0.82 + Math.sin(t * 46) * 0.1 + Math.sin(t * 91) * 0.06;
    const s = flicker * (0.35 + flame * 0.65);
    for (const node of nozzles.current) {
      if (!node) continue;
      node.visible = show;
      if (!show) continue;
      node.scale.set(0.72 + s * 0.38, 0.72 + s * 0.38, 0.55 + s * 0.85);
      node.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const material = obj.material;
        if (!(material instanceof THREE.MeshBasicMaterial)) return;
        if (typeof obj.userData.baseOpacity !== "number") obj.userData.baseOpacity = material.opacity;
        material.opacity = Math.min(1, (obj.userData.baseOpacity as number) * flame);
      });
    }
  });
  return (
    <>
      {([-0.055, 0.055] as const).map((x, index) => (
        <group key={x} position={[x, 0.22, 1.12]}>
          <group
            ref={(node) => {
              nozzles.current[index] = node;
            }}
            visible={false}
          >
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0.28]}>
              <coneGeometry args={[0.055, 0.5, 10]} />
              <meshBasicMaterial color="#ff8a1e" transparent opacity={0.82} depthWrite={false} toneMapped={false} />
            </mesh>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0.16]}>
              <coneGeometry args={[0.026, 0.28, 8]} />
              <meshBasicMaterial color="#fff1c2" transparent opacity={0.95} depthWrite={false} toneMapped={false} />
            </mesh>
          </group>
        </group>
      ))}
    </>
  );
}

const TRAIL_N = 120;
const TRAIL_LIFE = 2.8;
const TRAIL_STEP = 0.32;
const rig = new THREE.Object3D();
const tipV = new THREE.Vector3();
const LEFT_WING = new THREE.Vector3(-0.75, 0.33, 0.56);
const RIGHT_WING = new THREE.Vector3(0.75, 0.33, 0.56);

function wingTips(
  x: number,
  y: number,
  z: number,
  yaw: number,
  pitch: number,
  roll: number,
  nx: number,
  ny: number,
  nz: number,
) {
  const sp = Math.sin(pitch);
  const cp = Math.cos(pitch);
  rig.up.set(Math.sin(yaw) * sp, cp, Math.cos(yaw) * sp);
  rig.position.set(x, y, z);
  rig.lookAt(x - nx, y - ny, z - nz);
  rig.rotateZ(roll);
  rig.updateMatrixWorld(true);
  tipV.copy(LEFT_WING).applyMatrix4(rig.matrixWorld);
  const left = { x: tipV.x, y: tipV.y, z: tipV.z };
  tipV.copy(RIGHT_WING).applyMatrix4(rig.matrixWorld);
  const right = { x: tipV.x, y: tipV.y, z: tipV.z };
  return { left, right };
}

function JetTrails() {
  const count = sorties.length + 1;
  const geos = useMemo(
    () =>
      Array.from({ length: count * 2 }, () => {
        const geom = new THREE.BufferGeometry();
        geom.setAttribute("position", new THREE.BufferAttribute(new Float32Array(TRAIL_N * 3), 3));
        geom.setAttribute("tint", new THREE.BufferAttribute(new Float32Array(TRAIL_N * 4), 4));
        geom.setDrawRange(0, 0);
        return geom;
      }),
    [count],
  );
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        vertexShader: `
          attribute vec4 tint;
          varying vec4 vTint;
          void main() {
            vTint = tint;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          varying vec4 vTint;
          void main() {
            gl_FragColor = vTint;
          }
        `,
      }),
    [],
  );
  const history = useRef(
    Array.from({ length: count }, () => ({
      left: [] as Array<{ x: number; y: number; z: number; born: number; hot: number }>,
      right: [] as Array<{ x: number; y: number; z: number; born: number; hot: number }>,
    })),
  );

  useFrame(() => {
    const now = performance.now() * 0.001;
    const sources: Array<ReturnType<typeof wingTips> & { hot: number } | null> = [
      shot.active && !shot.wet
        ? {
            ...wingTips(shot.x, shot.y, shot.z, shot.yaw, shot.pitch, shot.roll, shot.nx, shot.ny, shot.nz),
            hot: ship.boosting ? 1 : 0,
          }
        : null,
    ];
    for (const sortie of sorties) {
      sources.push(
        sortie.live
          ? {
              ...wingTips(sortie.x, sortie.y, sortie.z, sortie.yaw, sortie.pitch, sortie.roll, sortie.nx, sortie.ny, sortie.nz),
              hot: 0,
            }
          : null,
      );
    }
    const write = (
      geom: THREE.BufferGeometry,
      list: Array<{ x: number; y: number; z: number; born: number; hot: number }>,
    ) => {
      const positions = geom.getAttribute("position") as THREE.BufferAttribute;
      const colors = geom.getAttribute("tint") as THREE.BufferAttribute;
      const n = list.length;
      if (n < 2) {
        geom.setDrawRange(0, 0);
        return;
      }
      for (let p = 0; p < n; p++) {
        const point = list[p];
        positions.setXYZ(p, point.x, point.y, point.z);
        const along = p / (n - 1);
        const age = Math.min(1, (now - point.born) / TRAIL_LIFE);
        const fade = (1 - age) * (0.2 + along * 0.8);
        const hot = point.hot;
        colors.setXYZW(p, 0.94 + hot * 0.06, 0.96 - hot * 0.18, 0.98 - hot * 0.42, fade * (hot ? 0.95 : 0.8));
      }
      positions.needsUpdate = true;
      colors.needsUpdate = true;
      geom.setDrawRange(0, n);
    };
    for (let i = 0; i < count; i++) {
      const trail = history.current[i];
      const src = sources[i];
      for (const side of ["left", "right"] as const) {
        const list = trail[side];
        if (src) {
          const tip = src[side];
          if (list.length < 2) {
            list.push({ ...tip, born: now, hot: src.hot });
          } else {
            const committed = list[list.length - 2];
            const head = list[list.length - 1];
            const gap = Math.hypot(tip.x - committed.x, tip.y - committed.y, tip.z - committed.z);
            if (gap >= TRAIL_STEP) list.push({ ...tip, born: now, hot: src.hot });
            else {
              head.x = tip.x;
              head.y = tip.y;
              head.z = tip.z;
              head.born = now;
              head.hot = src.hot;
            }
            if (list.length > TRAIL_N) list.shift();
          }
        }
        while (list.length && now - list[0].born > TRAIL_LIFE) list.shift();
      }
      write(geos[i * 2], trail.left);
      write(geos[i * 2 + 1], trail.right);
    }
  });

  const lines = useMemo(
    () =>
      geos.map((geometry) => {
        const line = new THREE.Line(geometry, material);
        line.frustumCulled = false;
        line.renderOrder = 6;
        return line;
      }),
    [geos, material],
  );

  return (
    <>
      {lines.map((line, index) => (
        <primitive key={index} object={line} />
      ))}
    </>
  );
}

function GhostJet() {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    const mesh = ref.current;
    if (!mesh) return;
    mesh.visible = ghost.live;
    if (!ghost.live) return;
    mesh.position.set(ghost.x, ghost.y, ghost.z);
    const sp = Math.sin(ghost.pitch);
    const cp = Math.cos(ghost.pitch);
    flightUp.set(Math.sin(ghost.yaw) * sp, cp, Math.cos(ghost.yaw) * sp);
    mesh.up.copy(flightUp);
    flightLook.set(ghost.x - ghost.nx, ghost.y - ghost.ny, ghost.z - ghost.nz);
    mesh.lookAt(flightLook);
    mesh.rotateZ(ghost.roll);
  });
  return (
    <group ref={ref} visible={false}>
      <Suspense fallback={null}>
        <Phantom />
      </Suspense>
    </group>
  );
}

export function Flyer() {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const show = shot.active && !shot.wet;
    mesh.visible = show;
    if (!show) return;
    mesh.position.set(shot.x, shot.y, shot.z);
    const sp = Math.sin(shot.pitch);
    const cp = Math.cos(shot.pitch);
    flightUp.set(Math.sin(shot.yaw) * sp, cp, Math.cos(shot.yaw) * sp);
    mesh.up.copy(flightUp);
    flightLook.set(shot.x - shot.nx, shot.y - shot.ny, shot.z - shot.nz);
    mesh.lookAt(flightLook);
    mesh.rotateZ(shot.roll);
  });
  return (
    <group ref={ref} visible={false}>
      <Suspense fallback={null}>
        <Phantom />
      </Suspense>
      <BoostFlame />
    </group>
  );
}

function Ordnance() {
  const roundRefs = useRef<Array<THREE.Group | null>>([]);
  const bombRefs = useRef<Array<THREE.Group | null>>([]);
  const torpedoRefs = useRef<Array<THREE.Mesh | null>>([]);
  const ringRefs = useRef<Array<THREE.Mesh | null>>([]);
  const rings = useMemo(
    () =>
      splashes.map(
        () =>
          new THREE.ShaderMaterial({
            uniforms: { uTime: { value: 0 }, uOpacity: { value: 0.5 } },
            transparent: true,
            depthWrite: false,
            toneMapped: false,
            side: THREE.DoubleSide,
            vertexShader: /* glsl */ `
              uniform float uTime;
              float waveHeight(vec2 p, float t) {
                float h = sin(p.x * 0.014 + t * 0.20) * 0.50;
                h += sin(p.y * 0.017 - t * 0.16 + 0.6) * 0.34;
                h += sin(p.x * 0.036 + t * 0.48) * 0.78;
                h += sin(p.y * 0.052 + t * 0.39 + 1.4) * 0.46;
                h += sin((p.x + p.y) * 0.078 + t * 0.68) * 0.24;
                h += sin(p.x * 0.19 - p.y * 0.16 + t * 1.28) * 0.075;
                h += sin(p.x * 0.43 + p.y * 0.36 - t * 1.72) * 0.034;
                h += sin(p.x * 0.82 - p.y * 0.70 + t * 2.08) * 0.018;
                h += sin(p.x * 1.34 + p.y * 1.12 - t * 2.7) * 0.008;
                return h;
              }
              void main() {
                vec4 world = modelMatrix * vec4(position, 1.0);
                world.y = waveHeight(world.xz, uTime) + 0.08;
                gl_Position = projectionMatrix * viewMatrix * world;
              }
            `,
            fragmentShader: /* glsl */ `
              uniform float uOpacity;
              void main() {
                gl_FragColor = vec4(0.91, 0.95, 0.96, uOpacity);
              }
            `,
          }),
      ),
    [],
  );
  useEffect(() => {
    return () => {
      for (const material of rings) material.dispose();
    };
  }, [rings]);
  useFrame(({ camera, clock }) => {
    const time = clock.elapsedTime;
    rounds.forEach((round, index) => {
      const node = roundRefs.current[index];
      if (!node) return;
      node.visible = round.live;
      if (!round.live) return;
      node.position.set(round.x, round.y, round.z);
      node.lookAt(round.x + round.vx, round.y + round.vy, round.z + round.vz);
      const body = node.children[0];
      const aa = round.chip > 0;
      if (body) {
        if (aa) body.scale.set(1, 1, 0.45);
        else body.scale.setScalar(tune.bullet);
      }
      const tracer = node.children[1];
      if (tracer) {
        const dist = camera.position.distanceTo(node.position);
        const reach = THREE.MathUtils.clamp(dist / 140, 1, 6.5);
        tracer.scale.set(reach, reach, reach * (aa ? 0.85 : 2.2));
      }
      const night = nightAmount(time);
      fadeNight(node, time, 1.35, 0, 0.5 + night * 0.5);
    });
    bombs.forEach((bomb, index) => {
      const node = bombRefs.current[index];
      if (!node) return;
      node.visible = bomb.live;
      if (!bomb.live) return;
      node.position.set(bomb.x, bomb.y, bomb.z);
      const speed = Math.hypot(bomb.vx, bomb.vy, bomb.vz);
      if (speed > 0.4) node.lookAt(bomb.x + bomb.vx, bomb.y + bomb.vy, bomb.z + bomb.vz);
      const nose = node.getObjectByName("bomb-nose");
      if (nose) {
        const night = nightAmount(time);
        const gain = Math.max(0, glow.bomb);
        nose.visible = gain > 0.02;
        const punch = gain * (0.7 + night * 0.45);
        nose.scale.setScalar(0.9 + Math.min(0.45, punch * 0.2));
        nose.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh) && !(obj instanceof THREE.Sprite)) return;
          const material = obj.material;
          if (!(material instanceof THREE.SpriteMaterial) && !(material instanceof THREE.MeshBasicMaterial)) return;
          material.color.copy(bombRed);
          if (punch > 1) material.color.lerp(bombHot, Math.min(0.45, (punch - 1) / 2));
          if (material instanceof THREE.SpriteMaterial) material.opacity = Math.min(0.95, 0.55 + punch * 0.25);
        });
      }
    });
    torpedoes.forEach((fish, index) => {
      const mesh = torpedoRefs.current[index];
      if (!mesh) return;
      mesh.visible = fish.live;
      if (!fish.live) return;
      mesh.position.set(fish.x, fish.y, fish.z);
      mesh.lookAt(fish.x + fish.vx, fish.y, fish.z + fish.vz);
    });
    splashes.forEach((splash, index) => {
      const mesh = ringRefs.current[index];
      const material = rings[index];
      if (!mesh || !material) return;
      mesh.visible = splash.live;
      if (!splash.live) return;
      const k = 1 - splash.life / Math.max(0.001, splash.max);
      const sea = splash.max > 1.8;
      mesh.position.set(splash.x, 0, splash.z);
      mesh.scale.setScalar((sea ? 8 : 1.2) + k * (sea ? 42 : splash.max > 0.8 ? 14 : 5));
      material.uniforms.uTime.value = time;
      material.uniforms.uOpacity.value = (1 - k) * (sea ? 0.78 : 0.55);
    });
  });
  return (
    <>
      {rounds.map((_, index) => (
        <group
          key={`round-${index}`}
          ref={(node) => {
            roundRefs.current[index] = node;
          }}
          visible={false}
        >
          <mesh>
            <boxGeometry args={[0.4, 0.4, 3.6]} />
            <meshBasicMaterial color="#1c2428" toneMapped={false} />
          </mesh>
          <group>
            <Lamp position={[0, 0, 1.1]} color="#ffb14a" size={0.055} />
          </group>
        </group>
      ))}
      {bombs.map((_, index) => (
        <group
          key={`bomb-${index}`}
          ref={(node) => {
            bombRefs.current[index] = node;
          }}
          visible={false}
        >
          <mesh>
            <sphereGeometry args={[0.55, 12, 10]} />
            <meshBasicMaterial color="#1c2428" toneMapped={false} />
          </mesh>
          <group name="bomb-nose" position={[0, 0, 0.78]}>
            <mesh>
              <sphereGeometry args={[0.16, 10, 8]} />
              <meshBasicMaterial color="#ff2a2a" toneMapped={false} />
            </mesh>
            <sprite scale={[0.62, 0.62, 1]}>
              <spriteMaterial color="#ff2a2a" transparent opacity={0.92} depthWrite={false} depthTest={false} toneMapped={false} />
            </sprite>
          </group>
        </group>
      ))}
      {torpedoes.map((_, index) => (
        <mesh
          key={`torpedo-${index}`}
          ref={(node) => {
            torpedoRefs.current[index] = node;
          }}
          visible={false}
        >
          <boxGeometry args={[0.55, 0.42, 4.8]} />
          <meshBasicMaterial color="#c4553a" toneMapped={false} />
        </mesh>
      ))}
      {splashes.map((_, index) => (
        <mesh
          key={`splash-${index}`}
          ref={(node) => {
            ringRefs.current[index] = node;
          }}
          visible={false}
          rotation-x={-Math.PI / 2}
          material={rings[index]}
        >
          <ringGeometry args={[0.45, 0.7, 64]} />
        </mesh>
      ))}
    </>
  );
}

const FIRE_SPOTS: ReadonlyArray<readonly [number, number, number]> = [
  [-2.2, 0.7, -7.5],
  [1.4, 0.55, -1.2],
  [3.7, 2.1, 5.8],
  [-0.8, 0.6, 8.4],
  [2.1, 0.5, 11.2],
];

export function HullFire({ read }: { read: () => number }) {
  const smoke = useRef<Array<THREE.Mesh | null>>([]);
  const flame = useRef<Array<THREE.Mesh | null>>([]);
  useFrame(({ clock }) => {
    const level = read();
    const time = clock.elapsedTime;
    const heavy = level >= 2;
    FIRE_SPOTS.forEach((spot, index) => {
      const puff = smoke.current[index];
      if (puff) {
        puff.visible = level > 0;
        const rise = ((time * (heavy ? 0.7 : 0.35) + index * 0.37) % 1);
        const scale = (heavy ? 1.15 : 0.55) * (0.7 + rise);
        puff.scale.setScalar(scale);
        puff.position.set(spot[0], spot[1] + rise * (heavy ? 3.2 : 1.4), spot[2]);
        const material = puff.material;
        if (material instanceof THREE.MeshBasicMaterial) material.opacity = heavy ? 0.42 : 0.22;
      }
      const fire = flame.current[index];
      if (!fire || index > 2) return;
      fire.visible = heavy;
      const flick = 0.55 + Math.sin(time * 16 + index * 2.1) * 0.28;
      fire.scale.set(flick, 0.8 + flick, flick);
      fire.position.set(spot[0], spot[1] + 0.35, spot[2]);
    });
  });
  return (
    <group>
      {FIRE_SPOTS.map((spot, index) => (
        <mesh
          key={`smoke-${index}`}
          ref={(node) => {
            smoke.current[index] = node;
          }}
          position={spot}
          visible={false}
        >
          <sphereGeometry args={[0.7, 6, 5]} />
          <meshBasicMaterial color="#5c6368" transparent opacity={0.3} depthWrite={false} toneMapped={false} />
        </mesh>
      ))}
      {FIRE_SPOTS.slice(0, 3).map((spot, index) => (
        <mesh
          key={`flame-${index}`}
          ref={(node) => {
            flame.current[index] = node;
          }}
          position={[spot[0], spot[1] + 0.3, spot[2]]}
          visible={false}
        >
          <coneGeometry args={[0.28, 0.9, 6]} />
          <meshBasicMaterial color="#e25822" transparent opacity={0.85} depthWrite={false} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

const barWorld = new THREE.Vector3();

export function HullBar({ read, y = 6.6 }: { read: () => number; y?: number }) {
  const group = useRef<THREE.Group>(null);
  const fill = useRef<THREE.Mesh>(null);
  const mat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: "#3dbe6e",
        toneMapped: false,
        depthWrite: false,
      }),
    [],
  );
  useEffect(() => () => mat.dispose(), [mat]);
  useFrame(({ camera }) => {
    const node = group.current;
    const bar = fill.current;
    if (!node || !bar) return;
    const ratio = Math.max(0, Math.min(1, read()));
    const span = Math.max(0.04, ratio);
    bar.scale.x = span;
    bar.position.x = -1.5 * (1 - span);
    mat.color.set(ratio > 0.55 ? "#3dbe6e" : ratio > 0.28 ? "#e2b23a" : "#d4534a");
    node.getWorldPosition(barWorld);
    node.lookAt(camera.position.x, barWorld.y, camera.position.z);
  });
  return (
    <group ref={group} position={[0, y, 1.2]}>
      <mesh>
        <planeGeometry args={[3.2, 0.32]} />
        <meshBasicMaterial
          color="#0c1216"
          transparent
          opacity={0.88}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh ref={fill} position={[0, 0, 0.02]}>
        <planeGeometry args={[3, 0.16]} />
        <primitive object={mat} attach="material" />
      </mesh>
    </group>
  );
}

function RemoteOrdnance() {
  const torps = useRef<Array<THREE.Mesh | null>>([]);
  const mines = useRef<Array<THREE.Mesh | null>>([]);
  useFrame(({ clock }) => {
    const time = clock.elapsedTime;
    const fish = (sea.ordnance.torpedoes || []).filter((item) => item.owner !== sea.id);
    const drops = (sea.ordnance.mines || []).filter((item) => item.owner !== sea.id);
    torps.current.forEach((mesh, index) => {
      if (!mesh) return;
      const item = fish[index];
      mesh.visible = Boolean(item);
      if (!item) return;
      mesh.position.set(item.x, 0.7, item.z);
      mesh.lookAt(item.x + item.fx, 0.7, item.z + item.fz);
    });
    mines.current.forEach((mesh, index) => {
      if (!mesh) return;
      const item = drops[index];
      mesh.visible = Boolean(item);
      if (!item) return;
      mesh.position.set(item.x, 0.55 + Math.sin(time * 1.4 + index) * 0.08, item.z);
    });
  });
  return (
    <>
      {Array.from({ length: 8 }, (_, index) => (
        <mesh
          key={`remote-torp-${index}`}
          ref={(node) => {
            torps.current[index] = node;
          }}
          visible={false}
        >
          <boxGeometry args={[0.55, 0.42, 4.8]} />
          <meshBasicMaterial color="#c4553a" toneMapped={false} />
        </mesh>
      ))}
      {Array.from({ length: 12 }, (_, index) => (
        <mesh
          key={`remote-mine-${index}`}
          ref={(node) => {
            mines.current[index] = node;
          }}
          visible={false}
        >
          <sphereGeometry args={[0.85, 10, 8]} />
          <meshBasicMaterial color="#1c2428" />
        </mesh>
      ))}
    </>
  );
}

function SkyBombs() {
  const refs = useRef<Array<THREE.Group | null>>([]);
  const heard = useRef(false);
  useFrame(({ camera: view }) => {
    const list = sea.skybombs;
    if (list.length === 0) heard.current = false;
    else if (!heard.current && playSkybomb()) heard.current = true;
    let nearest = -1;
    let nearestProgress = 0;
    for (let index = 0; index < refs.current.length; index++) {
      const node = refs.current[index];
      if (!node) continue;
      const bomb = list[index];
      node.visible = Boolean(bomb);
      if (!bomb) continue;
      node.position.set(bomb.x, bomb.y, bomb.z);
      const raw = view.position.distanceTo(node.position);
      const dist = Math.max(40, raw);
      const size = Math.min(7, Math.max(1, dist / 220)) * botTune.bomb;
      node.scale.setScalar(size);
      const span = Math.max(40, botTune.height - 6);
      const progress = 1 - Math.min(1, Math.max(0, (bomb.y - 6) / span));
      if (nearest < 0 || raw < nearest) {
        nearest = raw;
        nearestProgress = progress;
      }
    }
    mixWhistle(nearest < 0 ? null : nearest, nearestProgress, botTune.whistle);
  });
  const hull = "#f4f7f8";
  const plate = "#d5dee4";
  return (
    <>
      {[0, 1, 2].map((index) => (
        <group
          key={`skybomb-${index}`}
          ref={(node) => {
            refs.current[index] = node;
          }}
          visible={false}
          frustumCulled={false}
        >
          <mesh scale={[1, 1.32, 1]}>
            <sphereGeometry args={[6.4, 22, 16]} />
            <meshStandardMaterial color={hull} metalness={0.62} roughness={0.38} fog={false} />
          </mesh>
          <mesh position={[0, -7.6, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[1.25, 1.7, 0.55, 16]} />
            <meshStandardMaterial color={plate} metalness={0.5} roughness={0.45} fog={false} />
          </mesh>
          {(
            [
              [2.2, 1.4, 1.6],
              [-1.8, 0.2, 2.4],
              [0.4, -2.2, -2.2],
              [-2.4, 2.6, -0.6],
            ] as const
          ).map(([x, y, z]) => (
            <mesh key={`${x}-${y}`} position={[x, y, z]} rotation={[0.2, 0.4, 0.1]}>
              <boxGeometry args={[1.5, 0.16, 0.7]} />
              <meshStandardMaterial color={plate} metalness={0.5} roughness={0.45} fog={false} />
            </mesh>
          ))}
          <group position={[0, 8.8, 0]}>
            <mesh position={[0, 0, 3.5]}>
              <boxGeometry args={[8.6, 4.4, 0.38]} />
              <meshStandardMaterial color={hull} metalness={0.55} roughness={0.42} fog={false} />
            </mesh>
            <mesh position={[0, 0, -3.5]}>
              <boxGeometry args={[8.6, 4.4, 0.38]} />
              <meshStandardMaterial color={hull} metalness={0.55} roughness={0.42} fog={false} />
            </mesh>
            <mesh position={[3.5, 0, 0]}>
              <boxGeometry args={[0.38, 4.4, 8.6]} />
              <meshStandardMaterial color={hull} metalness={0.55} roughness={0.42} fog={false} />
            </mesh>
            <mesh position={[-3.5, 0, 0]}>
              <boxGeometry args={[0.38, 4.4, 8.6]} />
              <meshStandardMaterial color={hull} metalness={0.55} roughness={0.42} fog={false} />
            </mesh>
          </group>
          <group position={[0, -8.35, 0]}>
            <mesh>
              <sphereGeometry args={[0.48, 10, 8]} />
              <meshBasicMaterial color="#ff2a2a" fog={false} toneMapped={false} />
            </mesh>
            <sprite scale={[2.1, 2.1, 1]}>
              <spriteMaterial color="#ff2a2a" transparent opacity={0.92} depthWrite={false} depthTest={false} fog={false} toneMapped={false} />
            </sprite>
          </group>
        </group>
      ))}
    </>
  );
}

function kablamMap() {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 360;
  const g = canvas.getContext("2d");
  if (!g) return new THREE.CanvasTexture(canvas);
  g.clearRect(0, 0, 640, 360);
  g.translate(320, 186);
  g.beginPath();
  const spikes = 16;
  for (let i = 0; i < spikes; i++) {
    const ang = (i / spikes) * Math.PI * 2 - Math.PI / 2;
    const odd = i % 2 === 0;
    const x = Math.cos(ang) * (odd ? 250 : 150);
    const y = Math.sin(ang) * (odd ? 128 : 78);
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
  g.fillStyle = "#ffcf3a";
  g.fill();
  g.lineJoin = "round";
  g.lineWidth = 16;
  g.strokeStyle = "#16110a";
  g.stroke();
  g.font = "900 108px Impact, Arial Black, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineWidth = 12;
  g.strokeStyle = "#16110a";
  g.strokeText("KABLAM", 0, 2);
  g.fillStyle = "#fff6df";
  g.fillText("KABLAM", 0, 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function KablamWords() {
  const map = useMemo(() => kablamMap(), []);
  const refs = useRef<Array<THREE.Sprite | null>>([]);
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    for (const word of kablams) word.age += dt;
    for (let index = kablams.length - 1; index >= 0; index--) {
      const word = kablams[index];
      if (word && word.age > 1.45) kablams.splice(index, 1);
    }
    const size = Math.max(0.2, tune.kablam);
    for (let index = 0; index < refs.current.length; index++) {
      const node = refs.current[index];
      const word = kablams[index];
      if (!node) continue;
      node.visible = Boolean(word);
      if (!word) continue;
      const t = word.age;
      const pop = t < 0.12 ? 0.35 + (t / 0.12) * 0.85 : 1 + Math.sin(Math.min(1, (t - 0.12) / 0.22) * Math.PI) * 0.08;
      const fade = t < 0.5 ? 1 : Math.max(0, 1 - (t - 0.5) / 0.9);
      node.position.set(word.x, word.y + t * 3.2, word.z);
      node.scale.set(15.5 * size * pop, 8.7 * size * pop, 1);
      const material = node.material as THREE.SpriteMaterial;
      material.opacity = fade;
    }
  });
  return (
    <>
      {[0, 1, 2, 3, 4, 5].map((index) => (
        <sprite
          key={`kablam-${index}`}
          ref={(node) => {
            refs.current[index] = node;
          }}
          visible={false}
          renderOrder={8}
        >
          <spriteMaterial
            map={map}
            transparent
            opacity={0}
            depthWrite={false}
            fog={false}
            toneMapped={false}
          />
        </sprite>
      ))}
    </>
  );
}

function MushroomClouds() {
  const refs = useRef<Array<THREE.Group | null>>([]);
  useFrame(({ camera }, delta) => {
    const dt = Math.min(delta, 0.05);
    for (const bloom of blooms) bloom.age += dt;
    for (let index = blooms.length - 1; index >= 0; index--) {
      const bloom = blooms[index];
      if (bloom && bloom.age > 4.4) blooms.splice(index, 1);
    }
    for (let index = 0; index < refs.current.length; index++) {
      const node = refs.current[index];
      const bloom = blooms[index];
      if (!node) continue;
      node.visible = Boolean(bloom);
      if (!bloom) continue;
      node.position.set(bloom.x, bloom.y || 0, bloom.z);
      const dist = Math.max(1, camera.position.distanceTo(node.position));
      const size = bloom.scale || 1;
      node.scale.setScalar(Math.min(7, Math.max(1, dist / 260)) * size);
      const t = bloom.age;
      const flash = node.children[0] as THREE.Mesh;
      const stem = node.children[1] as THREE.Mesh;
      const cap = node.children[2] as THREE.Mesh;
      const ring = node.children[3] as THREE.Mesh;
      const flashMat = flash.material as THREE.MeshBasicMaterial;
      const stemMat = stem.material as THREE.MeshBasicMaterial;
      const capMat = cap.material as THREE.MeshBasicMaterial;
      const ringMat = ring.material as THREE.MeshBasicMaterial;
      const flashLeft = Math.max(0, 1 - t / 0.4);
      flash.visible = flashLeft > 0.02;
      flash.scale.setScalar(10 + t * 80);
      flashMat.opacity = flashLeft * 0.9;
      const height = Math.min(34, t * 20);
      stem.scale.set(1 + t * 0.35, Math.max(0.2, height), 1 + t * 0.35);
      stem.position.y = height * 0.5;
      stemMat.opacity = Math.max(0, 0.92 - t / 4.6);
      const spread = Math.max(0, Math.min(1, (t - 0.2) / 0.7));
      cap.position.y = Math.max(4, height * 0.94);
      cap.scale.set(5 + spread * 20, 2.4 + spread * 3.5, 5 + spread * 20);
      capMat.opacity = Math.max(0, 0.9 - Math.max(0, t - 2.2) / 2);
      ring.scale.setScalar(1 + t * 34);
      ringMat.opacity = Math.max(0, 0.6 - t / 2.1);
    }
  });
  return (
    <>
      {[0, 1, 2, 3, 4, 5, 6, 7].map((index) => (
        <group
          key={`bloom-${index}`}
          ref={(node) => {
            refs.current[index] = node;
          }}
          visible={false}
        >
          <mesh renderOrder={12}>
            <sphereGeometry args={[1, 16, 12]} />
            <meshBasicMaterial color="#fff6d8" transparent opacity={0} depthWrite={false} fog={false} toneMapped={false} />
          </mesh>
          <mesh renderOrder={12}>
            <cylinderGeometry args={[2.4, 4.2, 1, 16]} />
            <meshBasicMaterial color="#f7f1e4" transparent opacity={0.9} depthWrite={false} fog={false} toneMapped={false} />
          </mesh>
          <mesh renderOrder={12}>
            <sphereGeometry args={[1, 18, 12]} />
            <meshBasicMaterial color="#ff9a3c" transparent opacity={0.88} depthWrite={false} fog={false} toneMapped={false} />
          </mesh>
          <mesh renderOrder={12} rotation-x={-Math.PI / 2}>
            <ringGeometry args={[0.85, 1.2, 32]} />
            <meshBasicMaterial color="#fff1c4" transparent opacity={0.55} depthWrite={false} fog={false} side={THREE.DoubleSide} toneMapped={false} />
          </mesh>
        </group>
      ))}
    </>
  );
}

export function Seascape() {
  return (
    <>
      <Sky />
      <Sun />
      <hemisphereLight args={["#c5d8e8", "#102c35", 1.05]} />
      <ambientLight intensity={0.26} color="#d7e4f8" />
      <directionalLight position={[-55, 28, -70]} intensity={0.72} color="#8bb9d0" />
      <Clouds />
      <Pier />
      {BUOYS.map((position) => (
        <Buoy key={`${position[0]}-${position[2]}`} position={position} />
      ))}
      <Flyer />
      <GhostJet />
      <JetTrails />
      <Ordnance />
      <SkyBombs />
      <MushroomClouds />
      <KablamWords />
      <RemoteOrdnance />
    </>
  );
}
