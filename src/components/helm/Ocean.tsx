import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { WORLD_R, run, ship, shot } from "@/game/sim";
import { boot } from "@/game/boot";
import { peers } from "@/game/peers";
import { waveHeight } from "@/game/waves";

const waveFn = /* glsl */ `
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
  vec2 waveGrad(vec2 p, float t) {
    vec2 g = vec2(cos(p.x * 0.014 + t * 0.20) * 0.00700, 0.0);
    g.y += cos(p.y * 0.017 - t * 0.16 + 0.6) * 0.00578;
    g.x += cos(p.x * 0.036 + t * 0.48) * 0.02808;
    g.y += cos(p.y * 0.052 + t * 0.39 + 1.4) * 0.02392;
    float w = cos((p.x + p.y) * 0.078 + t * 0.68) * 0.01872;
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
  uniform vec4 uWake[36];
  uniform float uWakeN;
  varying vec3 vWorld;
  varying vec2 vGrad;
  void main() {
    vec2 p = vWorld.xz;
    float rad = length(p);
    if (rad > uRadius) discard;
    vec2 g = vGrad;
    vec3 normal = normalize(vec3(-g.x * 1.5, 1.0, -g.y * 1.5));
    float rip = sin(p.x * 0.47 + uTime * 0.9) * sin(p.y * 0.41 - uTime * 0.7);
    float rip2 = sin(p.x * 0.93 - p.y * 0.71 + uTime * 0.55);
    float nearRip = 1.0 - smoothstep(24.0, 140.0, length(uCam.xz - p));
    normal = normalize(normal + vec3((rip * 0.07 + rip2 * 0.035) * nearRip, 0.0, (rip2 * 0.06 - rip * 0.02) * nearRip));
    vec3 viewDir = normalize(uCam - vWorld);
    float ndl = max(dot(normal, normalize(uSun)), 0.0);
    float ndv = clamp(dot(normal, viewDir), 0.0, 1.0);
    float fres = pow(1.0 - ndv, 4.0);
    vec3 deep = vec3(0.06, 0.24, 0.42);
    vec3 mid = vec3(0.12, 0.38, 0.56);
    vec3 lit = vec3(0.30, 0.58, 0.70);
    float swell = smoothstep(-1.45, 1.4, vWorld.y);
    vec3 color = mix(deep, mid, swell);
    color = mix(color, lit, smoothstep(-0.35, 1.45, vWorld.y) * 0.18);
    color *= 0.97 + ndl * 0.05;
    float broad = sin(p.x * 0.08 + p.y * 0.11 + uTime * 0.24);
    float caustic = sin(p.x * 0.19 - p.y * 0.16 + uTime * 0.72);
    color += vec3(0.05, 0.12, 0.14) * (broad * 0.5 + 0.5) * 0.08;
    color += vec3(0.05, 0.14, 0.16) * smoothstep(-0.15, 0.95, caustic) * 0.07;
    vec3 reflected = reflect(-normalize(uSun), normal);
    float tightSpec = pow(max(dot(reflected, viewDir), 0.0), 36.0);
    float softSpec = pow(max(dot(reflected, viewDir), 0.0), 8.0);
    color += vec3(0.72, 0.82, 0.78) * tightSpec * 0.035;
    color += vec3(0.40, 0.58, 0.62) * softSpec * 0.04;
    float glintNoise = sin(p.x * 0.31 + p.y * 0.17 + uTime * 1.1);
    float glints = pow(max(dot(normal, normalize(viewDir * 0.28 + uSun)), 0.0), 16.0);
    glints *= smoothstep(0.35, 0.92, glintNoise * 0.5 + 0.5);
    float sparkNear = 1.0 - smoothstep(16.0, 80.0, length(uCam.xz - p));
    color += vec3(0.62, 0.76, 0.78) * glints * sparkNear * 0.06;
    float crest = smoothstep(-0.15, 0.9, vWorld.y + length(g) * 2.2);
    float foamPattern = sin(p.x * 0.07 + p.y * 0.05 + uTime * 0.22) * 0.5 + 0.5;
    float crossPattern = sin(p.x * 0.13 - p.y * 0.09 + uTime * 0.34) * 0.5 + 0.5;
    float foam = crest * smoothstep(0.28, 0.95, foamPattern * 0.62 + crossPattern * 0.38);
    float traced = 0.0;
    vec2 fromShip = p - uShip;
    if (dot(fromShip, fromShip) < 32400.0) {
    float count = min(uWakeN, 36.0);
    for (int i = 0; i < 35; i++) {
      if (float(i) + 1.0 >= count) break;
      if (uWake[i].w < 0.0) continue;
      vec2 a = uWake[i].xy;
      vec2 b = uWake[i + 1].xy;
      vec2 ab = b - a;
      float len2 = dot(ab, ab);
      if (len2 < 0.15 || len2 > 900.0) continue;
      float t = clamp(dot(p - a, ab) / len2, 0.0, 1.0);
      vec2 closest = a + ab * t;
      float inv = inversesqrt(len2);
      vec2 side = vec2(-ab.y, ab.x) * inv;
      float fade = mix(uWake[i].z, uWake[i + 1].z, t);
      float span = abs(uWake[i].w);
      float along = t * sqrt(len2);
      float off = 3.05 + span * 0.42 + along * 0.03;
      float beam = 0.85 + span * 1.05;
      float left = length(p - (closest + side * off));
      float right = length(p - (closest - side * off));
      float rail = 1.0 - smoothstep(0.18, beam, min(left, right));
      float wash = 1.0 - smoothstep(0.35, off, length(p - closest));
      float boil = 0.8 + 0.2 * sin(p.x * 0.33 + p.y * 0.21 - uTime * 1.5 + along * 0.35);
      traced = max(traced, (rail * 0.96 + wash * 0.3) * fade * boil);
    }
    }
    vec2 fwd = normalize(uFwd + vec2(0.0001));
    vec2 rel = p - uShip;
    float alongBow = dot(rel, fwd);
    float beamBow = abs(rel.x * fwd.y - rel.y * fwd.x);
    float bow = (1.0 - smoothstep(10.0, 16.0, alongBow)) * (1.0 - smoothstep(0.4, 5.2, beamBow)) * smoothstep(0.8, 3.0, alongBow);
    bow *= smoothstep(0.6, 2.4, max(uSpeed, 0.0));
    foam = max(foam, bow * 0.35);
    color = mix(color, vec3(0.50, 0.70, 0.72), clamp(foam, 0.0, 0.85) * 0.18);
    color = mix(color, vec3(0.74, 0.88, 0.92), clamp(traced, 0.0, 1.0) * 0.68);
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

const OUTER_Y = 78;
const FALL_BOTTOM = -2.4;
const FALL_H = OUTER_Y - FALL_BOTTOM;
const hull0 = new THREE.Vector4();
const hull1 = new THREE.Vector4();
const hull2 = new THREE.Vector4();
const hull3 = new THREE.Vector4();
const hullSlots = [hull0, hull1, hull2, hull3];


function fallUniforms(speed = 0) {
  return {
    uTime: { value: 0 },
    uSpeed: { value: speed },
    uRim: { value: WORLD_R },
    uHull0: { value: hull0 },
    uHull1: { value: hull1 },
    uHull2: { value: hull2 },
    uHull3: { value: hull3 },
    uClear: { value: 0 },
    uJet: { value: 0 },
  };
}

function Falls() {
  const curtain = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: fallUniforms(1.6),
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
        toneMapped: false,
        vertexShader: /* glsl */ `
          uniform float uTime;
          uniform float uRim;
          uniform vec4 uHull0;
          uniform vec4 uHull1;
          uniform vec4 uHull2;
          uniform vec4 uHull3;
          varying vec2 vUv;
          varying vec3 vWorld;
          void drape(inout vec3 p, vec4 hull) {
            if (hull.w < 0.5) return;
            float rad = max(length(p.xz), 1.0);
            float near = 1.0 - smoothstep(2.0, 26.0, abs(rad - uRim));
            float ang = atan(p.z, p.x);
            float hang = atan(hull.y, hull.x);
            float dang = atan(sin(ang - hang), cos(ang - hang));
            float chord = dang * rad;
            float absC = abs(chord);
            float deck = smoothstep(-1.5, 2.2, p.y) * (1.0 - smoothstep(5.0, 14.0, p.y));
            float reach = 1.0 - smoothstep(5.5, 18.0, absC);
            float gather = deck * near * reach * (1.0 - smoothstep(4.0, 13.7, p.y));
            float flutter = 0.84 + 0.16 * sin(uTime * 2.1 + p.y * 0.55);
            float slide = sign(chord) * gather * 6.8 * flutter;
            float lip = smoothstep(1.8, 6.5, absC) * (1.0 - smoothstep(8.0, 16.5, absC));
            float bow = lip * deck * near * 5.2;
            vec2 outv = p.xz / rad;
            vec2 side = vec2(-outv.y, outv.x);
            p.xz += side * slide + outv * bow;
            p.y -= lip * deck * near * 2.4;
          }
          void main() {
            vec3 p = (modelMatrix * vec4(position, 1.0)).xyz;
            drape(p, uHull0);
            drape(p, uHull1);
            drape(p, uHull2);
            drape(p, uHull3);
            vUv = uv;
            vWorld = p;
            gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform float uSpeed;
          uniform float uRim;
          uniform vec4 uHull0;
          uniform vec4 uHull1;
          uniform vec4 uHull2;
          uniform vec4 uHull3;
          uniform float uClear;
          uniform float uJet;
          varying vec2 vUv;
          varying vec3 vWorld;
          void main() {
            vec2 xz = vWorld.xz;
            float rad = max(length(xz), 1.0);
            float ang = atan(xz.y, xz.x);
            float hAng = ang;
            float y = clamp(vUv.y, 0.0, 1.0);
            float px = length(fwidth(xz)) / rad;
            float wanted = clamp(0.28 / max(px, 0.0008), 10.0, 48.0);
            float lo = exp2(floor(log2(wanted)));
            float hi = lo * 2.0;
            float blend = clamp((wanted - lo) / lo, 0.0, 1.0);
            float column = mix(sin(ang * lo), sin(ang * hi), blend) * 0.5 + 0.5;
            float vein = smoothstep(0.78, 0.98, column);
            float ribs = mix(0.86, 1.0, column);
            float gleam = 0.95 + 0.05 * sin(y * 2.2 - uTime * uSpeed * 0.7 + ang * lo);
            vec3 deep = vec3(0.16, 0.45, 0.68);
            vec3 mid = vec3(0.42, 0.72, 0.88);
            vec3 lip = vec3(0.70, 0.84, 0.92);
            vec3 color = mix(deep, mid, smoothstep(0.02, 0.55, y));
            color = mix(color, lip, smoothstep(0.9, 0.99, y));
            color *= ribs * gleam;
            color = mix(color, vec3(0.78, 0.90, 0.95), vein * 0.14);
            color = mix(color, vec3(0.86, 0.95, 0.99), smoothstep(0.93, 1.0, y));
            color = mix(vec3(0.72, 0.84, 0.90), color, smoothstep(0.0, 0.12, y));
            float gap = 0.0;
            float spray = 0.0;
            float crossH = 0.0;
            float dang = 0.0;
            float chord = 0.0;
            float slot = 0.0;
            float foam = 0.0;
            if (uHull0.w >= 0.5) {
              crossH = 1.0 - smoothstep(4.0, 22.0, abs(length(uHull0.xy) - uRim));
              dang = atan(sin(hAng - atan(uHull0.y, uHull0.x)), cos(hAng - atan(uHull0.y, uHull0.x)));
              chord = abs(dang) * rad;
              float pinch = mix(8.6, 2.0, smoothstep(2.6, 13.5, vWorld.y));
              float lipN = chord + sin(vWorld.y * 1.25 - uTime * 2.6) * 0.9;
              slot = (1.0 - smoothstep(pinch * 0.32, pinch, lipN)) * crossH;
              gap = max(gap, slot);
              foam = smoothstep(pinch * 0.5, pinch * 0.9, lipN) * (1.0 - smoothstep(pinch, pinch * 1.75, lipN));
              spray = max(spray, foam * crossH);
            }
            if (uHull1.w >= 0.5) {
              crossH = 1.0 - smoothstep(4.0, 22.0, abs(length(uHull1.xy) - uRim));
              dang = atan(sin(hAng - atan(uHull1.y, uHull1.x)), cos(hAng - atan(uHull1.y, uHull1.x)));
              chord = abs(dang) * rad;
              float pinch = mix(8.6, 2.0, smoothstep(2.6, 13.5, vWorld.y));
              float lipN = chord + sin(vWorld.y * 1.25 - uTime * 2.6) * 0.9;
              slot = (1.0 - smoothstep(pinch * 0.32, pinch, lipN)) * crossH;
              gap = max(gap, slot);
              foam = smoothstep(pinch * 0.5, pinch * 0.9, lipN) * (1.0 - smoothstep(pinch, pinch * 1.75, lipN));
              spray = max(spray, foam * crossH);
            }
            if (uHull2.w >= 0.5) {
              crossH = 1.0 - smoothstep(4.0, 22.0, abs(length(uHull2.xy) - uRim));
              dang = atan(sin(hAng - atan(uHull2.y, uHull2.x)), cos(hAng - atan(uHull2.y, uHull2.x)));
              chord = abs(dang) * rad;
              float pinch = mix(8.6, 2.0, smoothstep(2.6, 13.5, vWorld.y));
              float lipN = chord + sin(vWorld.y * 1.25 - uTime * 2.6) * 0.9;
              slot = (1.0 - smoothstep(pinch * 0.32, pinch, lipN)) * crossH;
              gap = max(gap, slot);
              foam = smoothstep(pinch * 0.5, pinch * 0.9, lipN) * (1.0 - smoothstep(pinch, pinch * 1.75, lipN));
              spray = max(spray, foam * crossH);
            }
            if (uHull3.w >= 0.5) {
              crossH = 1.0 - smoothstep(4.0, 22.0, abs(length(uHull3.xy) - uRim));
              dang = atan(sin(hAng - atan(uHull3.y, uHull3.x)), cos(hAng - atan(uHull3.y, uHull3.x)));
              chord = abs(dang) * rad;
              float pinch = mix(8.6, 2.0, smoothstep(2.6, 13.5, vWorld.y));
              float lipN = chord + sin(vWorld.y * 1.25 - uTime * 2.6) * 0.9;
              slot = (1.0 - smoothstep(pinch * 0.32, pinch, lipN)) * crossH;
              gap = max(gap, slot);
              foam = smoothstep(pinch * 0.5, pinch * 0.9, lipN) * (1.0 - smoothstep(pinch, pinch * 1.75, lipN));
              spray = max(spray, foam * crossH);
            }

            float open = 1.0 - smoothstep(0.08, 0.2, y);
            gap *= open;
            spray *= open;

            color = mix(color, vec3(0.93, 0.98, 1.0), spray * 0.85);
            vec3 outward = normalize(vec3(vWorld.x, 0.0, vWorld.z));
            float back = smoothstep(-0.05, 0.35, dot(normalize(cameraPosition - vWorld), outward));
            float alpha = mix(0.98, 0.9, back);
            float camR = length(cameraPosition.xz);
            float camOut = smoothstep(uRim - 6.0, uRim + 24.0, camR);
            float facing = smoothstep(0.2, 0.82, dot(xz / rad, cameraPosition.xz / max(camR, 1.0)));
            alpha *= mix(1.0, 0.62, uClear * camOut * facing);
            alpha *= 1.0 - gap;
            alpha = max(alpha, spray * 0.45 * (1.0 - gap));
            gl_FragColor = vec4(color, alpha);
          }
        `,
      }),
    [],
  );
  const veil = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: fallUniforms(),
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
        toneMapped: false,
        vertexShader: /* glsl */ `
          uniform float uTime;
          uniform float uRim;
          uniform vec4 uHull0;
          uniform vec4 uHull1;
          uniform vec4 uHull2;
          uniform vec4 uHull3;
          varying vec3 vWorld;
          void drape(inout vec3 p, vec4 hull) {
            if (hull.w < 0.5) return;
            float rad = max(length(p.xz), 1.0);
            float near = 1.0 - smoothstep(2.0, 26.0, abs(rad - uRim));
            float ang = atan(p.z, p.x);
            float hang = atan(hull.y, hull.x);
            float dang = atan(sin(ang - hang), cos(ang - hang));
            float chord = dang * rad;
            float absC = abs(chord);
            float deck = smoothstep(-1.5, 2.2, p.y) * (1.0 - smoothstep(5.0, 14.0, p.y));
            float reach = 1.0 - smoothstep(5.5, 18.0, absC);
            float gather = deck * near * reach * (1.0 - smoothstep(4.0, 13.7, p.y));
            float flutter = 0.84 + 0.16 * sin(uTime * 2.1 + p.y * 0.55);
            float slide = sign(chord) * gather * 6.8 * flutter;
            float lip = smoothstep(1.8, 6.5, absC) * (1.0 - smoothstep(8.0, 16.5, absC));
            float bow = lip * deck * near * 5.2;
            vec2 outv = p.xz / rad;
            vec2 side = vec2(-outv.y, outv.x);
            p.xz += side * slide + outv * bow;
            p.y -= lip * deck * near * 2.4;
          }
          void main() {
            vec3 p = (modelMatrix * vec4(position, 1.0)).xyz;
            drape(p, uHull0);
            drape(p, uHull1);
            drape(p, uHull2);
            drape(p, uHull3);
            vWorld = p;
            gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uRim;
          uniform float uTime;
          uniform vec4 uHull0;
          uniform vec4 uHull1;
          uniform vec4 uHull2;
          uniform vec4 uHull3;
          uniform float uClear;
          uniform float uJet;
          varying vec3 vWorld;
          void main() {
            vec2 xz = vWorld.xz;
            float rad = max(length(xz), 1.0);
            float ang = atan(xz.y, xz.x);
            float hAng = ang;
            float px = length(fwidth(xz)) / rad;
            float wanted = clamp(0.22 / max(px, 0.0008), 16.0, 64.0);
            float lo = exp2(floor(log2(wanted)));
            float along = ang * lo / 6.2831853;
            float dist = abs(fract(along) - 0.5);
            float line = smoothstep(0.28, 0.08, dist);
            float fade = 1.0 - smoothstep(0.012, 0.05, px);
            float gap = 0.0;
            float spray = 0.0;
            float crossH = 0.0;
            float dang = 0.0;
            float chord = 0.0;
            float slot = 0.0;
            float foam = 0.0;
            if (uHull0.w >= 0.5) {
              crossH = 1.0 - smoothstep(4.0, 22.0, abs(length(uHull0.xy) - uRim));
              dang = atan(sin(hAng - atan(uHull0.y, uHull0.x)), cos(hAng - atan(uHull0.y, uHull0.x)));
              chord = abs(dang) * rad;
              float pinch = mix(8.6, 2.0, smoothstep(2.6, 13.5, vWorld.y));
              float lipN = chord + sin(vWorld.y * 1.25 - uTime * 2.6) * 0.9;
              slot = (1.0 - smoothstep(pinch * 0.32, pinch, lipN)) * crossH;
              gap = max(gap, slot);
              foam = smoothstep(pinch * 0.5, pinch * 0.9, lipN) * (1.0 - smoothstep(pinch, pinch * 1.75, lipN));
              spray = max(spray, foam * crossH);
            }
            if (uHull1.w >= 0.5) {
              crossH = 1.0 - smoothstep(4.0, 22.0, abs(length(uHull1.xy) - uRim));
              dang = atan(sin(hAng - atan(uHull1.y, uHull1.x)), cos(hAng - atan(uHull1.y, uHull1.x)));
              chord = abs(dang) * rad;
              float pinch = mix(8.6, 2.0, smoothstep(2.6, 13.5, vWorld.y));
              float lipN = chord + sin(vWorld.y * 1.25 - uTime * 2.6) * 0.9;
              slot = (1.0 - smoothstep(pinch * 0.32, pinch, lipN)) * crossH;
              gap = max(gap, slot);
              foam = smoothstep(pinch * 0.5, pinch * 0.9, lipN) * (1.0 - smoothstep(pinch, pinch * 1.75, lipN));
              spray = max(spray, foam * crossH);
            }
            if (uHull2.w >= 0.5) {
              crossH = 1.0 - smoothstep(4.0, 22.0, abs(length(uHull2.xy) - uRim));
              dang = atan(sin(hAng - atan(uHull2.y, uHull2.x)), cos(hAng - atan(uHull2.y, uHull2.x)));
              chord = abs(dang) * rad;
              float pinch = mix(8.6, 2.0, smoothstep(2.6, 13.5, vWorld.y));
              float lipN = chord + sin(vWorld.y * 1.25 - uTime * 2.6) * 0.9;
              slot = (1.0 - smoothstep(pinch * 0.32, pinch, lipN)) * crossH;
              gap = max(gap, slot);
              foam = smoothstep(pinch * 0.5, pinch * 0.9, lipN) * (1.0 - smoothstep(pinch, pinch * 1.75, lipN));
              spray = max(spray, foam * crossH);
            }
            if (uHull3.w >= 0.5) {
              crossH = 1.0 - smoothstep(4.0, 22.0, abs(length(uHull3.xy) - uRim));
              dang = atan(sin(hAng - atan(uHull3.y, uHull3.x)), cos(hAng - atan(uHull3.y, uHull3.x)));
              chord = abs(dang) * rad;
              float pinch = mix(8.6, 2.0, smoothstep(2.6, 13.5, vWorld.y));
              float lipN = chord + sin(vWorld.y * 1.25 - uTime * 2.6) * 0.9;
              slot = (1.0 - smoothstep(pinch * 0.32, pinch, lipN)) * crossH;
              gap = max(gap, slot);
              foam = smoothstep(pinch * 0.5, pinch * 0.9, lipN) * (1.0 - smoothstep(pinch, pinch * 1.75, lipN));
              spray = max(spray, foam * crossH);
            }

            float open = 1.0 - smoothstep(4.0, 13.7, vWorld.y);
            gap *= open;
            spray *= open;

            float alpha = line * fade * 0.16 * (1.0 - gap) + spray * 0.2;
            float camR = length(cameraPosition.xz);
            float camOut = smoothstep(uRim - 6.0, uRim + 24.0, camR);
            float facing = smoothstep(0.2, 0.82, dot(xz / rad, cameraPosition.xz / max(camR, 1.0)));
            alpha *= mix(1.0, 0.55, uClear * camOut * facing);
            vec3 outward = normalize(vec3(vWorld.x, 0.0, vWorld.z));
            float back = smoothstep(-0.05, 0.35, dot(normalize(cameraPosition - vWorld), outward));
            gl_FragColor = vec4(vec3(0.78, 0.88, 0.94), alpha * mix(1.0, 0.62, back));
          }
        `,
      }),
    [],
  );
  const splash = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uClear: { value: 0 }, uJet: { value: 0 }, uRim: { value: WORLD_R } },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
        toneMapped: false,
        vertexShader: /* glsl */ `
          uniform float uTime;
          varying vec3 vWorld;
          ${waveFn}
          void main() {
            vec4 world = modelMatrix * vec4(position, 1.0);
            world.y = waveHeight(world.xz, uTime) + 0.12;
            vWorld = world.xyz;
            gl_Position = projectionMatrix * viewMatrix * world;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform float uClear;
          uniform float uJet;
          uniform float uRim;
          varying vec3 vWorld;
          void main() {
            if (uJet > 0.5) discard;
            float rad = length(vWorld.xz);
            float arc = atan(vWorld.z, vWorld.x);
            float band = 1.0 - smoothstep(0.4, 11.0, abs(rad - uRim));
            float streak = 0.62 + 0.38 * sin(arc * 54.0 + uTime * 1.6);
            streak *= 0.75 + 0.25 * sin(arc * 19.0 - uTime * 0.9 + rad * 0.15);
            vec3 outward = normalize(vec3(vWorld.x, 0.0, vWorld.z));
            float back = smoothstep(-0.05, 0.35, dot(normalize(cameraPosition - vWorld), outward));
            float camR = length(cameraPosition.xz);
            if (rad < uRim - 0.8 && camR < uRim - 1.5) discard;
            float camOut = smoothstep(uRim - 6.0, uRim + 24.0, camR);
            float facing = smoothstep(0.2, 0.82, dot(normalize(vWorld.xz), cameraPosition.xz / max(camR, 1.0)));
            float open = uClear * camOut * facing;
            float elev = (vWorld.y - cameraPosition.y) / max(length(vWorld - cameraPosition), 1.0);
            float farBand = smoothstep(0.14, 0.03, abs(elev)) * smoothstep(90.0, 240.0, length(vWorld.xz - cameraPosition.xz));
            float inland = smoothstep(uRim + 6.0, uRim - 50.0, camR);
            float highFar = smoothstep(48.0, 90.0, cameraPosition.y) * smoothstep(140.0, 380.0, length(vWorld.xz - cameraPosition.xz));
            float airborne = smoothstep(52.0, 96.0, cameraPosition.y);
            float alpha = band * streak * 0.5 * mix(1.0, 0.55, back) * mix(1.0, 0.22, open);
            alpha *= 1.0 - airborne * max(farBand * inland, highFar);
            gl_FragColor = vec4(vec3(0.78, 0.9, 0.94), alpha);
          }
        `,
      }),
    [],
  );
  useFrame(({ clock }) => {
    const time = clock.elapsedTime;
    let count = 0;
    const note = (x: number, z: number, live: boolean) => {
      if (!live || count >= hullSlots.length) return;
      if (Math.abs(Math.hypot(x, z) - WORLD_R) > 70) return;
      hullSlots[count].set(x, z, 0, 1);
      count += 1;
    };
    note(ship.x, ship.z, ship.started && ship.hp > 0 && !run.falling);
    for (const peer of peers) note(peer.x, peer.z, peer.hp > 0 && !peer.dormant);
    for (let i = count; i < hullSlots.length; i++) hullSlots[i].set(0, 0, 0, 0);
    const rim = Math.hypot(ship.x, ship.z);
    const clear =
      ship.started && ship.hp > 0 && !run.falling ? Math.max(0, Math.min(1, (WORLD_R + 4 - rim) / 36)) : 0;
    curtain.uniforms.uClear.value = clear;
    veil.uniforms.uClear.value = clear;
    splash.uniforms.uClear.value = clear;
    const flying = shot.active ? 1 : 0;
    curtain.uniforms.uJet.value = flying;
    veil.uniforms.uJet.value = flying;
    splash.uniforms.uJet.value = flying;
    curtain.uniforms.uTime.value = time;
    veil.uniforms.uTime.value = time;
    splash.uniforms.uTime.value = time;
  });
  return (
    <group>
      <mesh material={curtain} position={[0, (OUTER_Y + FALL_BOTTOM) * 0.5, 0]} frustumCulled={false} renderOrder={3}>
        <cylinderGeometry args={[WORLD_R, WORLD_R - 1.2, FALL_H, 960, 24, true]} />
      </mesh>
      <mesh material={veil} position={[0, (OUTER_Y + FALL_BOTTOM) * 0.5, 0]} frustumCulled={false} renderOrder={4}>
        <cylinderGeometry args={[WORLD_R - 3.2, WORLD_R - 4.2, FALL_H, 640, 16, true]} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} material={splash} renderOrder={3}>
        <ringGeometry args={[WORLD_R - 14, WORLD_R - 1.2, 160, 6]} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} material={splash} renderOrder={3}>
        <ringGeometry args={[WORLD_R + 1.2, WORLD_R + 12, 160, 6]} />
      </mesh>
    </group>
  );
}

type BakedCloud = { x: number; y: number; z: number; sx: number; sy: number; sz: number; yaw: number };

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Two cloud sizes around the fall foot. Each pair shares one overlap, then the ring is closed. */
function bakeBaseClouds() {
  const ring = WORLD_R - 8;
  const circ = Math.PI * 2 * ring;
  const rand = mulberry32(0x5c10d);
  const max = 900;
  const radii: number[] = [];
  const big: boolean[] = [];
  const overlaps: number[] = [];
  for (let i = 0; i < max; i++) {
    const large = i % 2 === 0;
    big.push(large);
    const span = (large ? 9.5 : 15.75) * (0.86 + rand() * 0.28);
    radii.push(span);
    overlaps.push(0.12 + rand() * 0.16);
  }
  let count = 80;
  let best = 99;
  for (let n = 48; n <= max; n++) {
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      sum += (radii[i] + radii[next]) * (1 - overlaps[i]);
    }
    const fit = Math.abs(circ / sum - 1);
    if (fit < best) {
      best = fit;
      count = n;
    }
  }
  let sum = 0;
  const steps: number[] = [];
  for (let i = 0; i < count; i++) {
    const next = (i + 1) % count;
    const step = (radii[i] + radii[next]) * (1 - overlaps[i]);
    steps.push(step);
    sum += step;
  }
  const scale = circ / sum;
  const large: BakedCloud[] = [];
  const small: BakedCloud[] = [];
  let angle = rand() * Math.PI * 2;
  for (let i = 0; i < count; i++) {
    const radius = radii[i];
    const fat = big[i];
    const height = fat ? radius * 0.34 : 4.4 + rand() * 0.9;
    const depth = fat ? radius * (0.7 + rand() * 0.12) : radius * 0.28;
    const width = radius;
    const y = height * 0.46 + rand() * 0.3;
    const x = Math.cos(angle) * ring;
    const z = Math.sin(angle) * ring;
    const cloud = {
      x,
      y,
      z,
      sx: width,
      sy: height,
      sz: depth,
      yaw: Math.atan2(-Math.cos(angle), -Math.sin(angle)),
    };
    (fat ? large : small).push(cloud);
    angle += (steps[i] * scale) / ring;
  }
  return { large, small };
}

const BASE_CLOUDS = bakeBaseClouds();

function CloudBank({ clouds, opacity }: { clouds: BakedCloud[]; opacity: number }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  useLayoutEffect(() => {
    const node = mesh.current;
    if (!node) return;
    clouds.forEach((cloud, index) => {
      dummy.position.set(cloud.x, cloud.y, cloud.z);
      dummy.rotation.set(0, cloud.yaw, 0);
      dummy.scale.set(cloud.sx, cloud.sy, cloud.sz);
      dummy.updateMatrix();
      node.setMatrixAt(index, dummy.matrix);
    });
    node.instanceMatrix.needsUpdate = true;
    node.computeBoundingSphere();
  }, [clouds, dummy]);
  if (clouds.length === 0) return null;
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, clouds.length]} frustumCulled={false} renderOrder={3}>
      <sphereGeometry args={[1, 10, 7]} />
      <meshBasicMaterial
        color="#d5e6f0"
        transparent
        opacity={opacity}
        depthWrite={false}
        toneMapped={false}
        fog={false}
      />
    </instancedMesh>
  );
}

function BaseClouds() {
  return (
    <group>
      <CloudBank clouds={BASE_CLOUDS.large} opacity={0.2} />
      <CloudBank clouds={BASE_CLOUDS.small} opacity={0.16} />
    </group>
  );
}

const WAKE_N = 64;

type WakeSample = {
  x: number;
  z: number;
  rx: number;
  rz: number;
  born: number;
  speed: number;
  boost: number;
  cut: boolean;
};

function Wake({
  pose,
}: {
  pose: () => { x: number; z: number; fx: number; fz: number; speed: number; boost: number; live: boolean };
}) {
  const history = useRef<WakeSample[]>([]);
  const geometry = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(WAKE_N * 4 * 3), 3));
    geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(WAKE_N * 4 * 4), 4));
    geo.setIndex([]);
    return geo;
  }, []);
  useFrame((state) => {
    const now = performance.now() * 0.001;
    const time = state.clock.elapsedTime;
    const sample = pose();
    const points = history.current;
    const speed = sample.speed;
    const moving = sample.live && Math.abs(speed) > 0.7;
    const head = points[0];
    if (!sample.live) {
      const anchor = head ? Math.hypot(sample.x - head.x, sample.z - head.z) : 0;
      if (anchor > 80) points.length = 0;
    }
    if (moving) {
      const astern = speed < 0 ? 1 : -1;
      const emitX = sample.x + sample.fx * 13.6 * astern;
      const emitZ = sample.z + sample.fz * 13.6 * astern;
      const rx = -sample.fz;
      const rz = sample.fx;
      const jump = head ? Math.hypot(emitX - head.x, emitZ - head.z) : 0;
      if (jump > 70) points.length = 0;
      const fresh = !points.length || jump > 8 || jump > 1.35;
      if (!points.length || jump > 70 || fresh) {
        if (points.length < WAKE_N) {
          points.unshift({
            x: emitX,
            z: emitZ,
            rx,
            rz,
            born: now,
            speed: Math.abs(speed),
            boost: sample.boost,
            cut: jump > 8 && jump <= 70,
          });
        } else {
          points.pop();
          points.unshift({
            x: emitX,
            z: emitZ,
            rx,
            rz,
            born: now,
            speed: Math.abs(speed),
            boost: sample.boost,
            cut: jump > 8 && jump <= 70,
          });
        }
      } else {
        head.x = emitX;
        head.z = emitZ;
        head.rx = rx;
        head.rz = rz;
        head.speed = Math.abs(speed);
        head.boost = sample.boost;
        head.born = now;
      }
    }
    while (points.length) {
      const tail = points[points.length - 1];
      const life = 2.1 + Math.min(1, tail.speed / 14) * 4.6;
      if (now - tail.born <= life) break;
      points.pop();
    }
    const position = geometry.getAttribute("position") as THREE.BufferAttribute;
    const color = geometry.getAttribute("color") as THREE.BufferAttribute;
    const count = Math.min(points.length, WAKE_N);
    const traveled = new Array<number>(count).fill(0);
    for (let i = 1; i < count; i++) {
      const prev = points[i - 1];
      const point = points[i];
      const step = prev.cut ? 0 : Math.hypot(point.x - prev.x, point.z - prev.z);
      traveled[i] = prev.cut ? 0 : traveled[i - 1] + step;
    }
    for (let i = 0; i < WAKE_N; i++) {
      const point = i < count ? points[i] : null;
      for (let strip = 0; strip < 2; strip++) {
        const slot = strip * WAKE_N * 2 + i * 2;
        if (!point) {
          position.setXYZ(slot, 0, -20, 0);
          position.setXYZ(slot + 1, 0, -20, 0);
          color.setXYZW(slot, 0.78, 0.9, 0.92, 0);
          color.setXYZW(slot + 1, 0.78, 0.9, 0.92, 0);
          continue;
        }
        const sp = Math.min(1.35, point.speed / 14);
        const life = 2.1 + Math.min(1, point.speed / 14) * 4.6;
        const age = Math.min(1, (now - point.born) / life);
        const fade = 1 - age;
        const along = traveled[i] || 0;
        const sign = strip === 0 ? -1 : 1;
        const open = along * (0.045 + sp * 0.07);
        const spread = 1.65 + sp * 0.85 + open;
        const flutter = 0.86 + Math.sin(time * 3.4 + i * 0.85 + strip) * 0.14;
        const half = (0.15 + sp * 0.36 + point.boost * 0.28) * flutter * (0.55 + fade * 0.45);
        const side = sign * spread;
        const x0 = point.x + point.rx * (side + half);
        const z0 = point.z + point.rz * (side + half);
        const x1 = point.x + point.rx * (side - half);
        const z1 = point.z + point.rz * (side - half);
        const y0 = waveHeight(x0, z0, time) + 0.06;
        const y1 = waveHeight(x1, z1, time) + 0.06;
        position.setXYZ(slot, x0, y0, z0);
        position.setXYZ(slot + 1, x1, y1, z1);
        const broken = 0.72 + 0.28 * Math.abs(Math.sin(time * 2.2 + i * 1.3 + strip));
        const alpha = (0.34 + sp * 0.7 + point.boost * 0.2) * Math.pow(fade, 0.55) * broken;
        color.setXYZW(slot, 0.8, 0.92, 0.93, alpha);
        color.setXYZW(slot + 1, 0.74, 0.88, 0.9, alpha * 0.45);
      }
    }
    const index: number[] = [];
    for (let strip = 0; strip < 2; strip++) {
      const base = strip * WAKE_N * 2;
      for (let i = 0; i < count - 1; i++) {
        if (points[i].cut) continue;
        const a = base + i * 2;
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    geometry.setIndex(index);
    position.needsUpdate = true;
    color.needsUpdate = true;
  });
  return (
    <mesh geometry={geometry} frustumCulled={false} renderOrder={4}>
      <meshBasicMaterial
        vertexColors
        transparent
        depthWrite={false}
        toneMapped={false}
        side={THREE.DoubleSide}
        polygonOffset
        polygonOffsetFactor={-2}
      />
    </mesh>
  );
}

function Wakes() {
  return (
    <>
      <Wake
        pose={() => ({
          x: ship.x,
          z: ship.z,
          fx: ship.fx,
          fz: ship.fz,
          speed: ship.speed,
          boost: ship.boosting ? 1 : 0,
          live: ship.started && ship.hp > 0 && !run.over && !run.falling,
        })}
      />
      {peers.map((peer) => (
        <Wake
          key={peer.id}
          pose={() => ({
            x: peer.x,
            z: peer.z,
            fx: peer.fx,
            fz: peer.fz,
            speed: peer.speed,
            boost: 0,
            live: !peer.dormant && peer.hp > 0,
          })}
        />
      ))}
    </>
  );
}

const FOAM_N = 36;

type FoamPoint = { x: number; z: number; born: number; width: number; cut: boolean };

export function Ocean() {
  const { camera } = useThree();
  const foam = useRef<FoamPoint[]>([]);
  useLayoutEffect(() => {
    boot.ocean = true;
  }, []);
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
          uWake: { value: Array.from({ length: 36 }, () => new THREE.Vector4()) },
          uWakeN: { value: 0 },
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
          uniform float uRadius;
          varying vec3 vWorld;
          varying float vCrest;
          void main() {
            vec4 world = modelMatrix * vec4(position, 1.0);
            vec2 p = world.xz;
            float radial = length(p);
            float h = sin(dot(p, vec2(0.009, 0.015)) + uTime * 0.28) * 2.2;
            h += sin(dot(p, vec2(-0.021, 0.007)) - uTime * 0.41) * 1.15;
            h += sin(dot(p, vec2(0.004, -0.006)) + uTime * 0.12) * 3.4;
            float inland = smoothstep(uRadius + 1.0, uRadius + 70.0, radial);
            world.y += h * inland;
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
            if (cameraPosition.y < vWorld.y - 0.35) discard;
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
    material.uniforms.uRadius.value = WORLD_R;
    outer.uniforms.uRadius.value = WORLD_R;
    material.uniforms.uCam.value.copy(camera.position);
    material.uniforms.uShip.value.set(ship.x, ship.z);
    material.uniforms.uFwd.value.set(ship.fx, ship.fz);
    material.uniforms.uSpeed.value = ship.speed;
    const now = performance.now() * 0.001;
    const points = foam.current;
    const speed = ship.speed;
    const moving = ship.hp > 0 && !run.over && !run.falling && Math.abs(speed) > 0.65;
    if (moving) {
      const astern = speed < 0 ? 1 : -1;
      const emitX = ship.x + ship.fx * 13.6 * astern;
      const emitZ = ship.z + ship.fz * 13.6 * astern;
      const head = points[0];
      const jump = head ? Math.hypot(emitX - head.x, emitZ - head.z) : 999;
      if (jump > 70) points.length = 0;
      const width = 0.7 + Math.min(1.8, Math.abs(speed) / 9);
      const cut = jump > 8 && jump <= 70;
      if (!points.length || jump > 70 || jump > 3.1 || cut) {
        points.unshift({ x: emitX, z: emitZ, born: now, width, cut });
        if (points.length > FOAM_N) points.pop();
      } else if (head) {
        head.x = emitX;
        head.z = emitZ;
        head.born = now;
        head.width = width;
      }
    }
    while (points.length) {
      const tail = points[points.length - 1];
      const life = 3.4 + Math.min(8.5, tail.width * 4.2);
      if (now - tail.born <= life) break;
      points.pop();
    }
    const samples = material.uniforms.uWake.value as THREE.Vector4[];
    const count = Math.min(points.length, FOAM_N);
    for (let i = 0; i < FOAM_N; i++) {
      const point = i < count ? points[i] : null;
      if (!point) {
        samples[i].set(0, 0, 0, 0);
        continue;
      }
      const life = 3.4 + Math.min(8.5, point.width * 4.2);
      const fade = Math.max(0, 1 - (now - point.born) / life);
      samples[i].set(point.x, point.z, fade * Math.min(1, 0.45 + point.width), point.cut ? -point.width : point.width);
    }
    material.uniforms.uWakeN.value = count;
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
        <planeGeometry args={[span, span, 192, 192]} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, OUTER_Y, 0]} material={outer} frustumCulled={false} renderOrder={2}>
        <ringGeometry args={[WORLD_R + 0.4, WORLD_R * 8, 96, 16]} />
      </mesh>
      <Falls />
      <BaseClouds />
      <Wakes />
    </group>
  );
}