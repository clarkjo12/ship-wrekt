import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { shot } from "@/game/sim";
import { peers, sorties, stepPeers } from "@/game/peers";
import { surfacePose } from "@/game/waves";
import { buildCarrier } from "@/components/helm/parts";
import { DeckJets, Phantom, RunwayLights, TowerLights } from "@/components/helm/phantom";
import { HullBar, HullFire } from "@/components/helm/Stage";

const tagAnchor = new THREE.Vector3();
const nameNorth = new THREE.Vector3();

function seatName(tag: THREE.Sprite, camera: THREE.Camera, grow: number) {
  const parent = tag.parent;
  tag.center.set(0.5, 0);
  if (!parent) return;
  parent.getWorldPosition(tagAnchor);
  nameNorth.set(0, 1, 0).applyQuaternion(camera.quaternion);
  tagAnchor.addScaledVector(nameNorth, 14 + grow * 2.4);
  parent.worldToLocal(tagAnchor);
  tag.position.copy(tagAnchor);
}

function repaintTag(tag: THREE.Sprite, name: string, _hull: string) {
  const canvas = tag.material.map?.image as HTMLCanvasElement | undefined;
  const context = canvas?.getContext("2d");
  if (!canvas || !context) return;
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "rgba(7, 12, 16, 0.72)";
  context.beginPath();
  context.roundRect(36, 18, 440, 92, 28);
  context.fill();
  context.fillStyle = "#e7eef2";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = "600 54px Arial, sans-serif";
  context.fillText(name, 256, 64);
  if (tag.material.map) tag.material.map.needsUpdate = true;
}

function repaintStern(material: THREE.MeshStandardMaterial, name: string, hull: string) {
  const canvas = material.map?.image as HTMLCanvasElement | undefined;
  const context = canvas?.getContext("2d");
  if (!canvas || !context) return;
  context.fillStyle = "#1b252b";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#e8eef2";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = "600 68px Arial, sans-serif";
  context.fillText(name, canvas.width / 2, canvas.height * 0.4);
  context.font = "500 36px Arial, sans-serif";
  context.fillText(hull, canvas.width / 2, canvas.height * 0.72);
  if (material.map) material.map.needsUpdate = true;
}

function nameSprite(name: string, _hull: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D unavailable");
  context.clearRect(0, 0, 512, 128);
  context.fillStyle = "rgba(7, 12, 16, 0.72)";
  context.beginPath();
  context.roundRect(36, 18, 440, 92, 28);
  context.fill();
  context.fillStyle = "#e7eef2";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = "600 54px Arial, sans-serif";
  context.fillText(name, 256, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(14, 3.5, 1);
  sprite.position.set(0, 12, 4);
  sprite.renderOrder = 20;
  return sprite;
}

export function Peers() {
  const models = useMemo(
    () =>
      peers.map((peer) =>
        buildCarrier({ hull: peer.hull, name: peer.name.toUpperCase(), stripe: peer.stripe }),
      ),
    [],
  );
  const tags = useMemo(
    () => peers.map((peer) => nameSprite(peer.name, peer.hull)),
    [],
  );
  const propsA = useRef<Array<THREE.Group | null>>([]);
  const propsB = useRef<Array<THREE.Group | null>>([]);
  const rotors = useRef<Array<THREE.Group | null>>([]);

  useEffect(() => {
    return () => {
      for (const model of models) {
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
      }
      for (const tag of tags) {
        tag.material.map?.dispose();
        tag.material.dispose();
      }
    };
  }, [models, tags]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    stepPeers(dt, state.clock.elapsedTime);
    const spin = dt * 18;
    propsA.current.forEach((group) => {
      if (group) group.rotation.z += spin;
    });
    propsB.current.forEach((group) => {
      if (group) group.rotation.z += spin;
    });
    rotors.current.forEach((group) => {
      if (group) group.rotation.y += dt * 12;
    });
    const flying = shot.active;
    for (const tag of tags) {
      const parent = tag.parent;
      const dist = parent
        ? state.camera.position.distanceTo(parent.getWorldPosition(tagAnchor))
        : state.camera.position.distanceTo(tag.getWorldPosition(tagAnchor));
      const grow = flying
        ? THREE.MathUtils.clamp(dist / 36, 1.6, 22)
        : THREE.MathUtils.clamp(1 + Math.max(0, dist - 180) / 90, 1, 8);
      tag.scale.set(14 * grow, 3.5 * grow, 1);
      seatName(tag, state.camera, grow);
    }
  });

  return (
    <>
      {peers.map((peer, index) => {
        const model = models[index];
        if (!model) return null;
        const mat = model.materials;
        return (
          <PeerHull
            key={peer.id}
            index={index}
            hull={model.hull}
            deck={model.deck}
            stern={model.stern}
            steel={model.steel}
            dark={model.dark}
            stripe={model.stripe}
            mat={mat}
            tag={tags[index]}
            propsA={propsA}
            propsB={propsB}
            rotors={rotors}
          />
        );
      })}
      <EnemyJets />
    </>
  );
}

function EnemyJets() {
  const groups = useRef<Array<THREE.Group | null>>([]);
  const look = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    sorties.forEach((sortie, index) => {
      const mesh = groups.current[index];
      if (!mesh) return;
      mesh.visible = sortie.live;
      if (!sortie.live) return;
      mesh.position.set(sortie.x, sortie.y, sortie.z);
      const sp = Math.sin(sortie.pitch);
      const cp = Math.cos(sortie.pitch);
      mesh.up.set(Math.sin(sortie.yaw) * sp, cp, Math.cos(sortie.yaw) * sp);
      look.set(sortie.x - sortie.nx, sortie.y - sortie.ny, sortie.z - sortie.nz);
      mesh.lookAt(look);
      mesh.rotateZ(sortie.roll);
    });
  });
  return (
    <>
      {sorties.map((sortie, index) => (
        <group
          key={sortie.id}
          ref={(node) => {
            groups.current[index] = node;
          }}
          visible={false}
        >
          <Phantom />
        </group>
      ))}
    </>
  );
}

function PeerHull({
  index,
  hull,
  deck,
  stern,
  steel,
  dark,
  stripe,
  mat,
  tag,
  propsA,
  propsB,
  rotors,
}: {
  index: number;
  hull: THREE.BufferGeometry;
  deck: THREE.BufferGeometry;
  stern: THREE.BufferGeometry;
  steel: THREE.BufferGeometry;
  dark: THREE.BufferGeometry;
  stripe: THREE.BufferGeometry;
  mat: ReturnType<typeof buildCarrier>["materials"];
  tag: THREE.Sprite | undefined;
  propsA: RefObject<Array<THREE.Group | null>>;
  propsB: RefObject<Array<THREE.Group | null>>;
  rotors: RefObject<Array<THREE.Group | null>>;
}) {
  const group = useRef<THREE.Group>(null);
  useFrame((state) => {
    const peer = peers[index];
    const node = group.current;
    if (!peer || !node) return;
    const label = `${peer.name}|${peer.hull}`;
    if (tag && tag.userData.label !== label) {
      tag.userData.label = label;
      repaintTag(tag, peer.name, peer.hull);
      repaintStern(mat.sternMat, peer.name.toUpperCase(), peer.hull);
    }
    node.visible = !peer.dormant || Boolean(peer.humanId);
    const time = state.clock.elapsedTime;
    const floated = surfacePose(peer.x, peer.z, peer.yaw, time);
    const age = peer.hp <= 0 ? peer.sunkAge : 0;
    const sink = age > 2.6 ? Math.min(32, (age - 2.6) * 7) : 0;
    const list = age > 0 ? Math.min(1.15, age * 0.2) : 0;
    node.rotation.order = "YXZ";
    node.position.set(peer.x, floated.y + 1.55 - sink, peer.z);
    node.rotation.set(floated.pitch, peer.yaw, floated.roll + list * 0.4);
  });

  return (
    <group ref={group}>
      <mesh geometry={hull} material={mat.hullMat} castShadow receiveShadow />
      <mesh geometry={steel} material={mat.steelMat} castShadow receiveShadow />
      <mesh geometry={dark} material={mat.darkMat} castShadow receiveShadow />
      <mesh geometry={stripe} material={mat.stripeMat} castShadow receiveShadow />
      <mesh geometry={deck} material={mat.deckMat} position={[0, 0.175, 0.15]} rotation-y={Math.PI} castShadow receiveShadow />
      <mesh geometry={stern} material={mat.sternMat} position={[0, -1.15, 14.05]} castShadow receiveShadow />
      <DeckJets />
      <RunwayLights />
      <TowerLights />
      <group
        ref={(node) => {
          rotors.current[index] = node;
        }}
        position={[-3.15, 0.86, 11.35]}
      >
        <mesh material={mat.darkMat}>
          <boxGeometry args={[2.15, 0.025, 0.1]} />
        </mesh>
      </group>
      <group
        ref={(node) => {
          propsA.current[index] = node;
        }}
        position={[-1.35, -2.05, 13.15]}
      >
        <mesh material={mat.darkMat}>
          <boxGeometry args={[1.15, 0.06, 0.16]} />
        </mesh>
      </group>
      <group
        ref={(node) => {
          propsB.current[index] = node;
        }}
        position={[1.35, -2.05, 13.15]}
      >
        <mesh material={mat.darkMat}>
          <boxGeometry args={[1.15, 0.06, 0.16]} />
        </mesh>
      </group>
      {tag ? <primitive object={tag} /> : null}
      <HullBar
        y={6.2}
        read={() => (peers[index].maxHp > 0 ? peers[index].hp / peers[index].maxHp : 0)}
      />
      <HullFire
        read={() => {
          const peer = peers[index];
          if (!peer || peer.maxHp <= 0) return 0;
          if (peer.hp <= 0) return 2;
          return peer.hp / peer.maxHp < 0.2 ? 1 : 0;
        }}
      />
    </group>
  );
}
