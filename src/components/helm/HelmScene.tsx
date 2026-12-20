import { Suspense } from "react";
import { Canvas } from "@react-three/fiber";
import { Physics } from "@react-three/rapier";
import * as THREE from "three";
import { Ocean } from "@/components/helm/Ocean";
import { PerfProbe } from "@/components/helm/PerfProbe";
import { Peers } from "@/components/helm/Peers";
import { Ship } from "@/components/helm/Ship";
import { ChaseRig, Seascape } from "@/components/helm/Stage";

export default function HelmScene() {
  return (
    <Canvas
      className="webgl"
      camera={{ fov: 42, position: [0, 22, 64], near: 0.1, far: 12000 }}
      dpr={[1, 1.25]}
      shadows
      gl={{
        antialias: false,
        alpha: false,
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.12,
        outputColorSpace: THREE.SRGBColorSpace,
        powerPreference: "high-performance",
      }}
    >
      <Suspense fallback={null}>
        <color attach="background" args={["#2f6f92"]} />
        <fog attach="fog" args={["#7eb0c4", 420, 1600]} />
        <ChaseRig />
        <Peers />
        <Physics gravity={[0, -9.81, 0]} timeStep={1 / 60}>
          <PerfProbe />
        <Ocean />
          <Seascape />
          <Ship />
        </Physics>
      </Suspense>
    </Canvas>
  );
}
