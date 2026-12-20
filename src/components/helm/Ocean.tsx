import { useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { WORLD_R, ship, shot } from "@/game/sim";
import { waveHeight } from "@/game/waves";

const waveFn = /* glsl */ `
  float waveHeight(vec2 p, float t) {
    float h = sin(p.x * 0.014 + t * 0.20) * 0.36;
    h += sin(p.y * 0.017 - t * 0.16 + 0.6) * 0.24;
    h += sin(p.x * 0.036 + t * 0.48) * 0.58;
    h += sin(p.y * 0.052 + t * 0.39 + 1.4) * 0.34;
    h += sin((p.x + p.y) * 0.078 + t * 0.68) * 0.18;
    h += sin(p.x * 0.19 - p.y * 0.16 + t * 1.28) * 0.075;
    h += sin(p.x * 0.43 + p.y * 0.36 - t * 1.72) * 0.034;
    h += sin(p.x * 0.82 - p.y * 0.70 + t * 2.08) * 0.018;
    h += sin(p.x * 1.34 + p.y * 1.12 - t * 2.7) * 0.008;
    return h;
  }
  vec2 waveGrad(vec2 p, float t) {
    vec2 g = vec2(cos(p.x * 0.014 + t * 0.20) * 0.00504, 0.0);
    g.y += cos(p.y * 0.017 - t * 0.16 + 0.6) * 0.00408;
    g.x += cos(p.x * 0.036 + t * 0.48) * 0.02088;
    g.y += cos(p.y * 0.052 + t * 0.39 + 1.4) * 0.01768;
    float w = cos((p.x + p.y) * 0.078 + t * 0.68) * 0.01404;
    g.x += w;
    g.y += w;
    float rip = cos(p.x * 0.19 - p.y * 0.16 + t * 1.28) * 0.01425;
    g.x += rip;
    g.y -= rip * 0.84;
    float chop = cos(p.x * 0.43 + p.y * 0.36 - t * 1.72) * 0.01462;
    g.x += chop;
    g.y += chop * 0.84;
    float lace = cos(p.x * 0.82 - p.y * 0.70 + t * 2.08) * 0.01476;
    g.x += lace;
    g.y -= lace * 0.85;
    float capillary = cos(p.x * 1.34 + p.y * 1.12 - t * 2.7) * 0.01072;
    g.x += capillary;
    g.y += capillary * 0.84;
    return g;
  }
`;

const vertexShader = /* glsl */ `
  uniform float uTime;
  varying vec3 vWorld;
  varying vec2 vGrad;
  ${waveFn}
  void main() {
    vec4 world0 = modelMatrix * vec4(position, 1.0);
    float h = waveHeight(world0.xz, uTime);
    vGrad = waveGrad(world0.xz, uTime);
    vec3 displaced = position + vec3(0.0, 0.0, h);
    vec4 world = modelMatrix * vec4(displaced, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uTime;
  uniform vec3 uCam;
  uniform vec3 uSun;
  uniform vec2 uShip;
  uniform vec2 uFwd;
  uniform float uSpeed;
  uniform float uRadius;
  varying vec3 vWorld;
  varying vec2 vGrad;
  void main() {
    vec2 p = vWorld.xz;
    float rad = length(p);
    if (rad > uRadius) discard;
    vec2 g = vGrad;
    vec3 normal = normalize(vec3(-g.x * 1.5, 1.0, -g.y * 1.5));
    vec3 viewDir = normalize(uCam - vWorld);
    float ndl = max(dot(normal, normalize(uSun)), 0.0);
    float ndv = clamp(dot(normal, viewDir), 0.0, 1.0);
    float fres = pow(1.0 - ndv, 4.0);
    vec3 deep = vec3(0.06, 0.28, 0.48);
    vec3 mid = vec3(0.14, 0.46, 0.68);
    vec3 lit = vec3(0.38, 0.70, 0.84);
    vec3 color = mix(deep, mid, smoothstep(-0.7, 0.18, vWorld.y));
    color = mix(color, lit, smoothstep(0.12, 0.75, vWorld.y) * 0.55);
    color *= 0.86 + ndl * 0.22;
    float broad = sin(p.x * 0.08 + p.y * 0.11 + uTime * 0.24);
    float caustic = sin(p.x * 0.19 - p.y * 0.16 + uTime * 0.72);
    color += vec3(0.07, 0.17, 0.19) * (broad * 0.5 + 0.5) * 0.12;
    color += vec3(0.08, 0.22, 0.24) * smoothstep(0.2, 0.96, caustic) * 0.11;
    vec3 reflected = reflect(-normalize(uSun), normal);
    float tightSpec = pow(max(dot(reflected, viewDir), 0.0), 110.0);
    float softSpec = pow(max(dot(reflected, viewDir), 0.0), 18.0);
    color += vec3(1.0, 0.86, 0.65) * tightSpec * 0.22;
    color += vec3(0.54, 0.75, 0.78) * softSpec * 0.045;
    float glintNoise = sin(p.x * 1.65 + uTime * 2.1) * sin(p.y * 1.42 - uTime * 1.75);
    float glints = pow(max(dot(normal, normalize(viewDir * 0.28 + uSun)), 0.0), 120.0);
    glints *= smoothstep(0.72, 0.96, glintNoise * 0.5 + 0.5);
    color += vec3(0.72, 0.88, 0.88) * glints * 0.13;
    float crest = smoothstep(0.22, 0.56, vWorld.y + length(g) * 3.4);
    float foamPattern = sin(p.x * 0.21 + p.y * 0.14 + uTime * 0.38) * 0.5 + 0.5;
    float crossPattern = sin(p.x * 0.61 - p.y * 0.47 + uTime * 0.72) * 0.5 + 0.5;
    float foam = crest * smoothstep(0.78, 0.97, foamPattern * 0.58 + crossPattern * 0.42);
    vec2 rel = p - uShip;
    vec2 fwd = normalize(uFwd + vec2(0.0001));
    float along = dot(rel, -fwd);
    float side = abs(rel.x * fwd.y - rel.y * fwd.x);
    float speedWake = smoothstep(1.5, 7.0, uSpeed);
    float wakeCore = (1.0 - smoothstep(1.0, 42.0, along)) * smoothstep(0.4, 4.8, along);
    float wakeEdge = (1.0 - smoothstep(4.0, 8.5, side)) * smoothstep(0.25, 1.5, side);
    float wake = wakeCore * wakeEdge * speedWake;
    float wakeLine = (1.0 - smoothstep(0.0, 0.8, abs(side - (2.2 + along * 0.115)))) * wakeCore * speedWake;
    float bow = (1.0 - smoothstep(0.0, 1.0, abs(along + 13.5))) * (1.0 - smoothstep(0.6, 4.8, side)) * speedWake;
    foam = max(foam, wake * 0.62 + wakeLine * 0.44 + bow * 0.35);
    color = mix(color, vec3(0.72, 0.88, 0.86), clamp(foam, 0.0, 0.9) * 0.25);
    color = mix(color, vec3(0.27, 0.48, 0.5), fres * 0.25);
    float dist = distance(uCam, vWorld);
    color *= mix(1.0, 0.88, smoothstep(110.0, 560.0, dist));
    float under = step(uCam.y, vWorld.y - 0.15);
    color = mix(color, vec3(0.04, 0.18, 0.32), under);
    vec2 inward = -normalize(p + vec2(0.001));
    vec2 through = normalize(p - uCam.xz);
    float towardCenter = smoothstep(0.05, 0.55, dot(through, inward));
    color = mix(color, color * 0.9, towardCenter * 0.35);
    gl_FragColor = vec4(color, 1.0);
  }
`;

const discVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const abyssFragment = /* glsl */ `
  varying vec2 vUv;
  void main() {
    float r = length(vUv - 0.5) * 2.0;
    vec3 color = mix(vec3(0.08, 0.22, 0.36), vec3(0.04, 0.12, 0.22), smoothstep(0.15, 1.0, r));
    gl_FragColor = vec4(color, 1.0);
  }
`;

const OUTER_Y = 36;
const FALL_BOTTOM = -2.4;
const FALL_H = OUTER_Y - FALL_BOTTOM;

function Falls() {
  const sheets = useMemo(() => {
    return [1.8, 1.25, 2.2].map(
      (speed, index) =>
        new THREE.ShaderMaterial({
          uniforms: { uTime: { value: 0 }, uSpeed: { value: speed }, uPhase: { value: index * 1.7 } },
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          fog: false,
          toneMapped: false,
          vertexShader: /* glsl */ `
            varying vec2 vUv;
            varying vec3 vWorld;
            void main() {
              vUv = uv;
              vec4 world = modelMatrix * vec4(position, 1.0);
              vWorld = world.xyz;
              gl_Position = projectionMatrix * viewMatrix * world;
            }
          `,
          fragmentShader: /* glsl */ `
            uniform float uTime;
            uniform float uSpeed;
            uniform float uPhase;
            varying vec2 vUv;
            varying vec3 vWorld;
            float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
            void main() {
              float along = atan(vWorld.z, vWorld.x) * length(vWorld.xz);
              float y = clamp(vUv.y, 0.0, 1.0);
              float px = max(fwidth(along), 0.15);
              float freq = 0.42;
              float cell = floor(along * freq + uPhase);
              float n = hash(cell);
              float local = abs(fract(along * freq + uPhase) - 0.5);
              float width = mix(0.08, 0.22, hash(cell + 2.0));
              float line = smoothstep(width + px * freq, width * 0.35, local) * step(0.28, n);
              float drift = fract(y * 0.35 - uTime * uSpeed * 0.08 + n);
              line *= smoothstep(0.0, 0.08, drift) * (1.0 - smoothstep(0.72, 1.0, drift));
              float stream = mix(line, 0.22, smoothstep(0.55, 1.8, px * freq));
              float foot = 1.0 - smoothstep(0.02, 0.2, y);
              vec3 color = mix(vec3(0.18, 0.46, 0.66), vec3(0.58, 0.82, 0.92), smoothstep(0.0, 0.85, y));
              color = mix(color, vec3(0.78, 0.9, 0.96), stream * 0.55);
              float alpha = (0.34 + stream * 0.28) * (1.0 - foot * 0.55);
              gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.72));
            }
          `,
        }),
    );
  }, []);
  const splash = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 } },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
        toneMapped: false,
        vertexShader: /* glsl */ `
          varying vec3 vWorld;
          void main() {
            vec4 world = modelMatrix * vec4(position, 1.0);
            vWorld = world.xyz;
            gl_Position = projectionMatrix * viewMatrix * world;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          varying vec3 vWorld;
          float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
          float puff(float arc, float y, float scale, float lift, float seed) {
            float cell = floor(arc * scale + seed);
            float n = hash(cell + seed * 3.1);
            float n2 = hash(cell * 1.7 + seed);
            float center = (cell + 0.18 + n * 0.64) / scale;
            float dAng = abs(arc - center);
            dAng = min(dAng, 6.2831853 - dAng);
            float dx = dAng * length(vWorld.xz);
            float yC = lift + n2 * 4.2 + sin(uTime * 0.22 + n * 6.2) * 0.45;
            float dy = (y - yC) * 0.78;
            float rad = mix(6.0, 12.0, hash(cell + seed + 4.0));
            float d = length(vec2(dx, dy));
            float fw = clamp(fwidth(d), 0.02, 2.2);
            return (1.0 - smoothstep(rad * 0.28, rad + fw, d)) * mix(0.72, 1.0, n);
          }
          void main() {
            float arc = atan(vWorld.z, vWorld.x) + 3.14159265;
            float y = vWorld.y;
            float clouds = puff(arc, y, 42.0, 0.5, 1.0);
            clouds = max(clouds, puff(arc + 0.15, y, 27.0, 2.8, 8.0));
            clouds = max(clouds, puff(arc + 0.55, y, 18.0, 5.6, 15.0));
            float band = smoothstep(-0.2, 1.1, y) * (1.0 - smoothstep(10.5, 13.5, y));
            vec3 color = mix(vec3(0.78, 0.9, 0.96), vec3(0.97, 0.99, 1.0), clouds);
            gl_FragColor = vec4(color, clouds * band * 0.82);
          }
        `,
      }),
    [],
  );
  useFrame(({ clock }) => {
    const time = clock.elapsedTime;
    for (const sheet of sheets) sheet.uniforms.uTime.value = time;
    splash.uniforms.uTime.value = time;
  });
  const radii = [0.35, -0.15, 0.7];
  const feet = [-0.2, -0.55, 0.15];
  return (
    <group>
      {sheets.map((sheet, index) => (
        <mesh key={index} material={sheet} position={[0, (OUTER_Y + FALL_BOTTOM) * 0.5, 0]} renderOrder={3}>
          <cylinderGeometry args={[WORLD_R + radii[index], WORLD_R + feet[index], FALL_H, 80, 1, true]} />
        </mesh>
      ))}
      <mesh position={[0, 6.2, 0]} material={splash} renderOrder={3}>
        <cylinderGeometry args={[WORLD_R - 1.2, WORLD_R - 7.5, 12.4, 72, 1, true]} />
      </mesh>
      <mesh position={[0, 6.2, 0]} material={splash} renderOrder={3}>
        <cylinderGeometry args={[WORLD_R + 7.5, WORLD_R + 1.2, 12.4, 72, 1, true]} />
      </mesh>
    </group>
  );
}

export function Ocean() {
  const { camera } = useThree();
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uCam: { value: new THREE.Vector3() },
          uSun: { value: new THREE.Vector3(0.55, 0.72, 0.28).normalize() },
          uShip: { value: new THREE.Vector2() },
          uFwd: { value: new THREE.Vector2(0, -1) },
          uSpeed: { value: 0 },
          uRadius: { value: WORLD_R },
        },
        vertexShader,
        fragmentShader,
        toneMapped: false,
        fog: false,
        depthWrite: true,
      }),
    [],
  );
  const abyss = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: discVertex,
        fragmentShader: abyssFragment,
        toneMapped: false,
        fog: false,
      }),
    [],
  );
  const outer = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uRadius: { value: WORLD_R },
        },
        side: THREE.DoubleSide,
        toneMapped: false,
        fog: false,
        vertexShader: /* glsl */ `
          uniform float uTime;
          varying vec3 vWorld;
          varying float vCrest;
          void main() {
            vec4 world = modelMatrix * vec4(position, 1.0);
            vec2 p = world.xz;
            float h = sin(dot(p, vec2(0.009, 0.015)) + uTime * 0.28) * 2.2;
            h += sin(dot(p, vec2(-0.021, 0.007)) - uTime * 0.41) * 1.15;
            h += sin(dot(p, vec2(0.004, -0.006)) + uTime * 0.12) * 3.4;
            world.y += h;
            vCrest = h;
            vWorld = world.xyz;
            gl_Position = projectionMatrix * viewMatrix * world;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform float uRadius;
          varying vec3 vWorld;
          varying float vCrest;
          void main() {
            float r = length(vWorld.xz);
            float lip = smoothstep(uRadius + 28.0, uRadius + 1.2, r);
            vec3 far = vec3(0.30, 0.58, 0.78);
            vec3 mid = vec3(0.48, 0.76, 0.90);
            float span = clamp((r - uRadius) / (uRadius * 6.0), 0.0, 1.0);
            vec3 color = mix(mid, far, span);
            float swell = clamp(vCrest * 0.22 + 0.5, 0.0, 1.0);
            color = mix(color * 0.86, color + vec3(0.06, 0.08, 0.06), swell);
            float lane = sin(vWorld.x * 0.0035 + vWorld.z * 0.0012 - uTime * 0.16);
            float cross = sin(vWorld.x * -0.0016 + vWorld.z * 0.0048 + uTime * 0.07);
            color += vec3(0.025, 0.045, 0.04) * lane;
            color *= 0.93 + 0.07 * cross;
            float foam = smoothstep(0.4, 1.4, vCrest) * (0.35 + 0.65 * lip);
            color = mix(color, vec3(0.8, 0.9, 0.94), foam * 0.16);
            color = mix(color, vec3(0.86, 0.95, 0.99), lip * 0.7);
            gl_FragColor = vec4(color, 1.0);
          }
        `,
      }),
    [],
  );
  useFrame((state) => {
    const time = state.clock.elapsedTime;
    material.uniforms.uTime.value = time;
    outer.uniforms.uTime.value = time;
    material.uniforms.uCam.value.copy(camera.position);
    material.uniforms.uShip.value.set(ship.x, ship.z);
    material.uniforms.uFwd.value.set(ship.fx, ship.fz);
    material.uniforms.uSpeed.value = Math.abs(ship.speed);
    const followX = shot.active ? shot.x : ship.x;
    const followZ = shot.active ? shot.z : ship.z;
    const surface = waveHeight(followX, followZ, time);
    const inside = Math.hypot(camera.position.x, camera.position.z) < WORLD_R - 4;
    const under = inside && camera.position.y < surface - 0.35;
    const fog = state.scene.fog;
    const horizon = under ? "#0c3048" : "#7eb0c4";
    if (fog instanceof THREE.Fog) fog.color.set(horizon);
    const background = state.scene.background;
    if (background instanceof THREE.Color) background.set(under ? "#082436" : "#2f6f92");
  });

  const span = WORLD_R * 2;

  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[0, -70, 0]} material={abyss}>
        <circleGeometry args={[WORLD_R + 80, 24]} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} material={material} frustumCulled={false} renderOrder={1}>
        <planeGeometry args={[span, span, 64, 64]} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, OUTER_Y, 0]} material={outer} frustumCulled={false} renderOrder={2}>
        <ringGeometry args={[WORLD_R + 1.2, WORLD_R * 8, 96, 16]} />
      </mesh>
      <Falls />
    </group>
  );
}