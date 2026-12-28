import { Suspense, useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { shot } from "@/game/sim";
import { skyAngle } from "@/game/sky";
import { glow } from "@/game/glow";
import { JET_SPOTS } from "@/components/helm/parts";

const URL = "/models/phantom.glb";
const LENGTH = 2.35;

useGLTF.preload(URL);

let template: THREE.Group | null = null;

function prepare(scene: THREE.Object3D) {
  const src = scene.clone(true);
  src.rotation.x = -Math.PI / 2;
  src.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(src);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  src.position.set(-center.x, -box.min.y, -center.z);
  src.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = false;
      obj.receiveShadow = false;
    }
  });
  const group = new THREE.Group();
  group.scale.setScalar(LENGTH / Math.max(size.z, 0.001));
  group.add(src);
  return group;
}

function lift(hex: string) {
  const n = Number.parseInt(hex.slice(1), 16);
  const channels = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((channel) =>
    Math.min(255, Math.round(channel + (255 - channel) * 0.28)),
  );
  return `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

export function nightAmount(time: number) {
  const elev = Math.sin(skyAngle(time));
  return 1 - THREE.MathUtils.smoothstep(elev, -0.2, 0.16);
}

export function fadeNight(node: THREE.Object3D, time: number, gain = 1, pulse = 0, nightLock = -1) {
  const night = nightLock >= 0 ? nightLock : nightAmount(time);
  const bright = Math.max(0, gain);
  const blink = pulse > 0 ? 0.5 + 0.5 * Math.sin(time * pulse) : 1;
  node.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const lamp = obj.userData.glow;
    if (typeof lamp !== "number") return;
    const material = obj.material;
    if (!(material instanceof THREE.MeshBasicMaterial)) return;
    if (!(obj.userData.baseColor instanceof THREE.Color)) obj.userData.baseColor = material.color.clone();
    const base = obj.userData.baseColor as THREE.Color;
    material.color.copy(base);
    if (bright > 1) material.color.lerp(WHITE, Math.min(0.8, (bright - 1) / 3));
    obj.visible = night > 0.02 && bright > 0.01;
    material.opacity = Math.min(1, lamp * night * bright * blink);
    obj.scale.setScalar(Math.max(0.2, Math.sqrt(Math.max(bright, 0.01))));
  });
}

const lampWorld = new THREE.Vector3();

export function Lamp({
  position,
  color,
  size = 0.037,
  far = false,
}: {
  position: readonly [number, number, number];
  color: string;
  size?: number;
  far?: boolean;
}) {
  return (
    <group position={position}>
      <mesh userData={{ glow: 1 }}>
        <sphereGeometry args={[size, 8, 8]} />
        <meshBasicMaterial color={lift(color)} transparent opacity={0} fog={!far} toneMapped={false} />
      </mesh>
      <mesh userData={{ glow: far ? 0.42 : 0.462 }}>
        <sphereGeometry args={[size * (far ? 3.1 : 2.1), 8, 8]} />
        <meshBasicMaterial color={lift(color)} transparent opacity={0} depthWrite={false} fog={!far} toneMapped={false} />
      </mesh>
    </group>
  );
}

const WHITE = new THREE.Color("#ffffff");

function useNightFade(ref: RefObject<THREE.Group | null>, gain = () => 1) {
  useFrame(({ clock }) => {
    const node = ref.current;
    if (!node) return;
    const night = nightAmount(clock.elapsedTime);
    const bright = Math.max(0, gain());
    node.visible = night > 0.02 && bright > 0.01;
    node.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const material = obj.material;
      if (!(material instanceof THREE.MeshBasicMaterial)) return;
      const glow = typeof obj.userData.glow === "number" ? obj.userData.glow : 1;
      if (!(obj.userData.baseColor instanceof THREE.Color)) obj.userData.baseColor = material.color.clone();
      const base = obj.userData.baseColor as THREE.Color;
      material.color.copy(base);
      if (bright > 1) material.color.lerp(WHITE, Math.min(0.8, (bright - 1) / 3));
      material.opacity = Math.min(1, glow * night * bright);
      obj.scale.setScalar(Math.max(0.2, Math.sqrt(bright)));
    });
  });
}

function NavLights({ far = false }: { far?: boolean }) {
  const ref = useRef<THREE.Group>(null);
  useNightFade(ref, () => glow.jet);
  useFrame(({ camera }) => {
    const node = ref.current;
    if (!node || !far) return;
    const dist = camera.position.distanceTo(node.getWorldPosition(lampWorld));
    node.scale.setScalar(THREE.MathUtils.clamp(dist / 140, 1, 2.2));
  });
  return (
    <group ref={ref} visible={false}>
      <Lamp far position={[-0.72, 0.34, 0.5]} color="#ff2a2a" />
      <Lamp far position={[0.72, 0.34, 0.5]} color="#2ee06a" />
      <Lamp far position={[0, 0.28, 1.08]} color="#fff4d2" size={0.024} />
      <Lamp far position={[0, 0.32, -1.08]} color="#f4f7fb" size={0.029} />
    </group>
  );
}

const RUNWAY: ReadonlyArray<readonly [number, number, number, string]> = [
  [1.15, 0.36, 12.4, "#fff6d0"],
  [1.15, 0.36, 9.4, "#e2b23a"],
  [1.15, 0.36, 6.4, "#fff6d0"],
  [1.15, 0.36, 3.4, "#e2b23a"],
  [1.15, 0.36, 0.4, "#fff6d0"],
  [1.15, 0.36, -2.6, "#e2b23a"],
  [1.15, 0.36, -5.6, "#fff6d0"],
];

export function RunwayLights() {
  const ref = useRef<THREE.Group>(null);
  useNightFade(ref, () => glow.boat);
  return (
    <group ref={ref} visible={false}>
      {RUNWAY.map((lamp) => (
        <Lamp key={`${lamp[2]}-${lamp[3]}`} position={[lamp[0], lamp[1], lamp[2]]} color={lamp[3]} size={0.05} />
      ))}
    </group>
  );
}

const TOWER_WINDOWS: ReadonlyArray<readonly [number, number, number, "x" | "z"]> = [
  [3.14, 3.42, 5.75, "x"],
  [3.14, 3.42, 6.2, "x"],
  [3.14, 3.42, 6.65, "x"],
  [3.14, 3.42, 7.1, "x"],
  [2.96, 2.62, 4.7, "x"],
  [2.96, 2.62, 5.45, "x"],
  [2.96, 2.62, 6.2, "x"],
  [2.96, 2.62, 6.95, "x"],
  [2.96, 2.62, 7.7, "x"],
  [2.74, 1.55, 3.45, "x"],
  [2.74, 1.55, 4.15, "x"],
  [2.74, 1.55, 4.85, "x"],
  [4.52, 3.42, 5.85, "x"],
  [4.52, 3.42, 6.55, "x"],
  [4.52, 3.42, 7.15, "x"],
  [4.7, 2.62, 4.85, "x"],
  [4.7, 2.62, 5.7, "x"],
  [4.7, 2.62, 6.55, "x"],
  [4.7, 2.62, 7.4, "x"],
  [4.9, 1.55, 3.6, "x"],
  [4.9, 1.55, 4.7, "x"],
  [4.9, 1.55, 5.8, "x"],
  [4.9, 1.55, 6.9, "x"],
  [3.25, 1.45, 1.68, "z"],
  [3.9, 1.45, 1.68, "z"],
  [4.5, 1.45, 1.68, "z"],
  [3.4, 2.5, 4.08, "z"],
  [4.3, 2.5, 4.08, "z"],
  [3.3, 1.45, 9.08, "z"],
  [3.95, 1.45, 9.08, "z"],
  [4.55, 1.45, 9.08, "z"],
  [3.45, 2.55, 8.28, "z"],
  [4.25, 2.55, 8.28, "z"],
];

function TowerWindow({
  position,
  face,
}: {
  position: readonly [number, number, number];
  face: "x" | "z";
}) {
  return (
    <mesh position={position} userData={{ glow: 1 }}>
      <boxGeometry args={face === "z" ? [0.32, 0.18, 0.05] : [0.05, 0.18, 0.32]} />
      <meshBasicMaterial color={lift("#ffd2a1")} transparent opacity={0} toneMapped={false} />
    </mesh>
  );
}

export function TowerLights() {
  const windows = useRef<THREE.Group>(null);
  const beacons = useRef<THREE.Group>(null);
  useNightFade(windows, () => glow.tower);
  useFrame(({ clock }) => {
    const node = beacons.current;
    if (!node) return;
    const time = clock.elapsedTime;
    fadeNight(node, time, glow.tower, 3.1);
    node.visible = nightAmount(time) > 0.02 && glow.tower > 0.01;
  });
  return (
    <group>
      <group ref={windows} visible={false}>
        {TOWER_WINDOWS.map((spot) => (
          <TowerWindow key={`t-${spot[0]}-${spot[1]}-${spot[2]}`} position={[spot[0], spot[1], spot[2]]} face={spot[3]} />
        ))}
      </group>
      <group ref={beacons} visible={false}>
        <Lamp position={[3.52, 6.5, 5.35]} color="#ff3b3b" size={0.07} />
        <Lamp position={[2.82, 6.32, 5.35]} color="#ffd9a0" size={0.035} />
        <Lamp position={[4.22, 6.32, 5.35]} color="#ffd9a0" size={0.035} />
        <Lamp position={[3.9, 5.98, 6.7]} color="#f4f7fb" size={0.06} />
        <Lamp position={[2.85, 5.72, 6.7]} color="#ff3b3b" size={0.04} />
        <Lamp position={[4.95, 5.72, 6.7]} color="#ff3b3b" size={0.04} />
      </group>
    </group>
  );
}

export function Phantom({ far = false }: { far?: boolean }) {
  const gltf = useGLTF(URL);
  const object = useMemo(() => {
    if (!template) template = prepare(gltf.scene);
    return template.clone(true);
  }, [gltf]);
  return (
    <group>
      <primitive object={object} />
      <NavLights far={far} />
    </group>
  );
}

export function DeckJets({ catapult }: { catapult?: boolean }) {
  return (
    <>
      {JET_SPOTS.map((spot, index) => (
        <DeckSlot key={`${spot[0]}-${spot[2]}`} spot={spot} catapult={Boolean(catapult && index === 0)} />
      ))}
    </>
  );
}

function DeckSlot({
  spot,
  catapult,
}: {
  spot: readonly [number, number, number];
  catapult: boolean;
}) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    const node = ref.current;
    if (!node) return;
    node.visible = !(catapult && shot.active);
  });
  return (
    <group ref={ref} position={[spot[0], spot[1], spot[2]]}>
      <Suspense fallback={null}>
        <Phantom />
      </Suspense>
    </group>
  );
}
