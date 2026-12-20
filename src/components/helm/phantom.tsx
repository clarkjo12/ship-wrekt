import { useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { shot } from "@/game/sim";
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

function Lamp({
  position,
  color,
  size = 0.037,
}: {
  position: readonly [number, number, number];
  color: string;
  size?: number;
}) {
  return (
    <group position={position}>
      <mesh userData={{ glow: 1 }}>
        <sphereGeometry args={[size, 8, 8]} />
        <meshBasicMaterial color={lift(color)} transparent opacity={0} toneMapped={false} />
      </mesh>
      <mesh userData={{ glow: 0.462 }}>
        <sphereGeometry args={[size * 2.1, 8, 8]} />
        <meshBasicMaterial color={lift(color)} transparent opacity={0} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}

function useNightFade(ref: RefObject<THREE.Group | null>) {
  useFrame(({ clock }) => {
    const node = ref.current;
    if (!node) return;
    const elev = Math.sin(((clock.elapsedTime % 240) / 240) * Math.PI * 2);
    const night = 1 - THREE.MathUtils.smoothstep(elev, -0.2, 0.16);
    node.visible = night > 0.02;
    node.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const material = obj.material;
      if (!(material instanceof THREE.MeshBasicMaterial)) return;
      const glow = typeof obj.userData.glow === "number" ? obj.userData.glow : 1;
      material.opacity = glow * night;
    });
  });
}

function NavLights() {
  const ref = useRef<THREE.Group>(null);
  useNightFade(ref);
  return (
    <group ref={ref} visible={false}>
      <Lamp position={[-0.72, 0.34, 0.5]} color="#ff2a2a" />
      <Lamp position={[0.72, 0.34, 0.5]} color="#2ee06a" />
      <Lamp position={[0, 0.28, 1.08]} color="#fff4d2" size={0.024} />
      <Lamp position={[0, 0.32, -1.08]} color="#f4f7fb" size={0.029} />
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
  useNightFade(ref);
  return (
    <group ref={ref} visible={false}>
      {RUNWAY.map((lamp) => (
        <Lamp key={`${lamp[2]}-${lamp[3]}`} position={[lamp[0], lamp[1], lamp[2]]} color={lamp[3]} size={0.05} />
      ))}
    </group>
  );
}

export function Phantom() {
  const gltf = useGLTF(URL);
  const object = useMemo(() => {
    if (!template) template = prepare(gltf.scene);
    return template.clone(true);
  }, [gltf]);
  return (
    <group>
      <primitive object={object} />
      <NavLights />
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
      <Phantom />
    </group>
  );
}
