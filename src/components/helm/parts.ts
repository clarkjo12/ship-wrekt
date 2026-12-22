import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import * as THREE from "three";

function cyl(
  radiusTop: number,
  radiusBottom: number,
  height: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  rz = 0,
) {
  const geometry = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, 10);
  if (rx) geometry.rotateX(rx);
  if (rz) geometry.rotateZ(rz);
  geometry.translate(x, y, z);
  return geometry;
}
function box(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  ry = 0,
) {
  const geometry = new THREE.BoxGeometry(w, h, d);
  if (ry) geometry.rotateY(ry);
  geometry.translate(x, y, z);
  return geometry;
}

function merge(parts: THREE.BufferGeometry[]) {
  const geometry = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  if (!geometry) throw new Error("Carrier geometry failed to merge");
  return geometry;
}

function bowWedge() {
  const geometry = new THREE.BoxGeometry(6.6, 2.35, 6.4, 1, 1, 8);
  const position = geometry.attributes.position;
  if (!position) return geometry;
  for (let i = 0; i < position.count; i++) {
    const z = position.getZ(i);
    const t = (z + 3.2) / 6.4;
    const scale = 0.04 + 0.96 * t * t;
    position.setX(i, position.getX(i) * scale);
    const y = position.getY(i);
    position.setY(i, y * (0.22 + 0.78 * t) - (1 - t) * 0.62);
  }
  geometry.computeVertexNormals();
  geometry.translate(0, -1.55, -12.5);
  return geometry;
}

function paintDeck(context: CanvasRenderingContext2D, w: number, h: number, hull = "91") {
  const base = context.createLinearGradient(0, 0, w, h);
  base.addColorStop(0, "#66737b");
  base.addColorStop(0.5, "#525f68");
  base.addColorStop(1, "#414e57");
  context.fillStyle = base;
  context.fillRect(0, 0, w, h);

  // Fine non-repeating deck wear and subtle anti-slip texture.
  for (let i = 0; i < 4200; i++) {
    const shade = 66 + Math.random() * 44;
    const alpha = 0.08 + Math.random() * 0.16;
    context.fillStyle = `rgba(${shade}, ${shade + 5}, ${shade + 9}, ${alpha})`;
    context.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1);
  }
  context.strokeStyle = "rgba(231, 239, 242, 0.9)";
  context.lineWidth = 9;
  context.strokeRect(19, 19, w - 38, h - 38);
  context.strokeStyle = "rgba(238, 243, 245, 0.78)";
  context.lineWidth = 5;
  context.setLineDash([34, 26]);
  context.beginPath();
  context.moveTo(w / 2, 38);
  context.lineTo(w / 2, h - 38);
  context.stroke();
  context.setLineDash([]);

  // Angled landing area, runway threshold blocks and optical landing marks.
  context.strokeStyle = "rgba(231, 238, 241, 0.82)";
  context.lineWidth = 5;
  context.beginPath();
  context.moveTo(w * 0.16, h * 0.70);
  context.lineTo(w * 0.41, h * 0.30);
  context.moveTo(w * 0.31, h * 0.76);
  context.lineTo(w * 0.57, h * 0.33);
  context.stroke();
  context.fillStyle = "rgba(242, 245, 246, 0.8)";
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const x = w * (0.17 + t * 0.25);
    const y = h * (0.70 - t * 0.4);
    context.save();
    context.translate(x, y);
    context.rotate(-0.55);
    context.fillRect(-5, -30, 10, 60);
    context.restore();
  }

  // Catapult tracks and yellow taxi guides.
  context.strokeStyle = "rgba(25, 34, 40, 0.82)";
  context.lineWidth = 17;
  context.beginPath();
  context.moveTo(w * 0.33, h * 0.05);
  context.lineTo(w * 0.33, h * 0.39);
  context.moveTo(w * 0.67, h * 0.05);
  context.lineTo(w * 0.67, h * 0.39);
  context.stroke();
  context.strokeStyle = "rgba(235, 190, 82, 0.8)";
  context.lineWidth = 4;
  context.beginPath();
  context.moveTo(w * 0.18, h * 0.08);
  context.lineTo(w * 0.18, h * 0.42);
  context.moveTo(w * 0.82, h * 0.08);
  context.lineTo(w * 0.82, h * 0.42);
  context.stroke();

  // Parking boxes, tie-down points and edge hazard striping.
  context.strokeStyle = "rgba(218, 229, 232, 0.42)";
  context.lineWidth = 2;
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 4; col++) {
      const x = w * (0.12 + col * 0.19);
      const y = h * (0.12 + row * 0.085);
      context.strokeRect(x, y, w * 0.12, h * 0.052);
      context.fillStyle = "rgba(230, 237, 239, 0.35)";
      for (let dx = 0; dx < 4; dx++) {
        context.beginPath();
        context.arc(x + 8 + dx * 12, y + h * 0.026, 2.2, 0, Math.PI * 2);
        context.fill();
      }
    }
  }
  context.save();
  context.translate(w * 0.06, h * 0.5);
  context.rotate(Math.PI / 2);
  context.fillStyle = "rgba(226, 182, 70, 0.72)";
  for (let i = -8; i < 8; i++) context.fillRect(i * 34, 0, 16, 10);
  context.restore();

  // Hull marking and a restrained, high-contrast deck number.
  context.fillStyle = "rgba(13, 20, 25, 0.76)";
  context.fillRect(w * 0.22, h * 0.72, w * 0.56, h * 0.2);
  context.fillRect(w * 0.28, h * 0.045, w * 0.44, h * 0.14);
  context.fillStyle = "#f0f4f5";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = "700 168px Arial, sans-serif";
  context.fillText(hull, w / 2, h * 0.82);
  context.font = "700 92px Arial, sans-serif";
  context.fillText(hull, w / 2, h * 0.12);
}

function paintStern(
  context: CanvasRenderingContext2D,
  w: number,
  h: number,
  name = "SHIP-WREKT",
  hull = "91",
) {
  context.fillStyle = "#1b252b";
  context.fillRect(0, 0, w, h);
  context.fillStyle = "#e8eef2";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = "600 68px Arial, sans-serif";
  context.fillText(name, w / 2, h * 0.4);
  context.font = "500 36px Arial, sans-serif";
  context.fillText(hull, w / 2, h * 0.72);
}

function canvasTexture(
  width: number,
  height: number,
  paint: (context: CanvasRenderingContext2D, w: number, h: number) => void,
) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D unavailable");
  paint(context, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

export function jetBodyGeometry() {
  const nose = new THREE.ConeGeometry(0.11, 0.42, 8);
  nose.rotateX(Math.PI / 2);
  nose.translate(0, 0.02, -0.95);
  return merge([
    box(0.22, 0.16, 1.25, 0, 0.02, -0.15),
    nose,
    box(1.45, 0.035, 0.42, 0, 0.01, -0.08),
    box(0.58, 0.03, 0.2, 0, 0.04, 0.48),
    box(0.045, 0.28, 0.22, 0, 0.18, 0.46),
  ]);
}

export function jetCanopyGeometry() {
  return box(0.14, 0.09, 0.28, 0, 0.14, -0.28);
}

export const JET_SPOTS: ReadonlyArray<readonly [number, number, number]> = [
  [-2.7, 0.28, -12.2],
  [-2.7, 0.28, -10.2],
  [-2.7, 0.28, -8.2],
  [-1.15, 0.28, -11.2],
  [-1.15, 0.28, -9.2],
  [1.15, 0.28, -12.2],
  [1.15, 0.28, -10.2],
  [1.15, 0.28, -8.2],
];

export function buildCarrier(mark?: { hull?: string; name?: string; stripe?: string }) {
  const hullNo = mark?.hull ?? "91";
  const name = mark?.name ?? "SHIP-WREKT";
  const bulb = new THREE.SphereGeometry(0.85, 12, 10);
  bulb.scale(1, 0.72, 1.35);
  bulb.translate(0, -2.05, -15.2);
  const hull = merge([
    box(6.6, 2.55, 26.2, 0, -1.38, 0.7),
    bowWedge(),
    box(5.4, 2.15, 3.4, 0, -1.55, 13.55),
    box(4.2, 1.7, 1.8, 0, -1.7, 15.15),
    box(1.3, 0.7, 1.6, 0, -2.15, -14.6),
    box(0.35, 0.45, 16, 0, -2.72, 0.2),
    bulb,
    box(7.4, 0.35, 22, 0, -0.15, 1.2),
    box(0.22, 0.55, 18, -3.15, -2.35, 1),
    box(0.22, 0.55, 18, 3.15, -2.35, 1),
  ]);

  const deck = new THREE.PlaneGeometry(10.05, 31.4);
  deck.rotateX(-Math.PI / 2);

  const stern = new THREE.PlaneGeometry(4.4, 1.35);

  const steelParts: THREE.BufferGeometry[] = [
    box(10.2, 0.28, 32, 0, 0.02, 0.15),
    box(3.6, 0.22, 16, -3.3, 0.05, 2.4, -0.09),
    box(2.1, 2.15, 7.4, 3.85, 1.22, 5.4),
    box(1.7, 1.15, 4.2, 3.85, 2.55, 6.2),
    box(1.35, 0.7, 2.4, 3.85, 3.35, 6.55),
    box(0.16, 2.6, 0.16, 3.9, 4.55, 6.7),
    box(2.2, 0.06, 0.08, 3.9, 5.7, 6.7),
    box(0.08, 0.06, 1.4, 3.9, 5.15, 6.7),
    box(0.08, 1.35, 1.05, 4.7, 3.15, 5.4),
    cyl(0.22, 0.28, 1.15, 4.15, 3.55, 7.55),
    cyl(0.55, 0.55, 0.08, 3.35, 4.95, 4.7, Math.PI / 2.4),
    cyl(0.42, 0.42, 0.07, 4.35, 4.15, 4.15, Math.PI / 2),
    box(0.85, 0.08, 0.85, 3.45, 5.05, 5.35),
  ];

  const radome = new THREE.SphereGeometry(0.42, 14, 10);
  radome.translate(3.45, 5.28, 5.35);
  steelParts.push(radome);

  // Bridge glazing, deck-edge rail supports and a denser antenna silhouette.
  for (let i = 0; i < 7; i++) {
    steelParts.push(box(0.035, 0.2, 0.34, 4.93, 2.58, 2.85 + i * 0.78));
  }
  for (let i = 0; i < 5; i++) {
    steelParts.push(box(0.08, 0.1, 0.1, 4.72, 3.75, 3.25 + i * 0.82));
  }
  steelParts.push(
    box(0.12, 1.25, 0.12, 3.52, 5.72, 5.35),
    box(1.4, 0.055, 0.055, 3.52, 6.32, 5.35),
    box(0.055, 0.72, 0.055, 3.1, 5.9, 5.35),
    box(0.055, 0.72, 0.055, 3.95, 5.9, 5.35),
    box(0.08, 0.08, 2.2, -4.95, 0.58, -4.6),
    box(0.08, 0.08, 2.2, 4.95, 0.58, -4.6),
  );

  for (const [x, y, z] of [
    [-4.7, 0.32, -13.2],
    [4.7, 0.32, -13.2],
    [-4.7, 0.32, 13.4],
    [4.15, 0.32, 11.2],
    [-4.55, 0.32, 2.2],
    [4.55, 0.32, -2.4],
  ] as const) {
    steelParts.push(cyl(0.22, 0.26, 0.32, x, y, z));
    steelParts.push(box(0.08, 0.08, 0.55, x, y + 0.18, z - 0.2));
  }

  for (let i = 0; i < 4; i++) {
    steelParts.push(cyl(0.03, 0.03, 7.6, -0.4, 0.24, 0.4 + i * 1.25, 0, Math.PI / 2));
  }

  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      steelParts.push(box(0.62, 0.38, 1.25, side * 3.55, -0.55, -6.5 + i * 2.7));
    }
    for (let i = 0; i < 8; i++) {
      steelParts.push(box(0.08, 0.28, 0.08, side * 5.05, 0.28, -12 + i * 3.2));
    }
    steelParts.push(box(0.55, 0.42, 1.4, side * 3.7, -0.35, 12.2));
  }

  steelParts.push(
    box(0.08, 0.7, 1.3, -1.6, 0.5, -11.4),
    box(0.08, 0.7, 1.3, 1.6, 0.5, -11.4),
    box(1.15, 0.12, 2.4, -1.55, 0.22, 4.2),
    box(1.15, 0.12, 2.4, 0.2, 0.22, -6.4),
    box(0.42, 0.32, 1.7, -3.15, 0.48, 11.4),
    box(0.16, 0.24, 0.75, -3.15, 0.66, 12.2),
    box(1.9, 0.035, 0.16, -3.15, 0.82, 11.35),
    cyl(0.12, 0.16, 0.9, -2.4, -1.7, -13.4, Math.PI / 2),
    cyl(0.12, 0.16, 0.9, 2.4, -1.7, -13.4, Math.PI / 2),
  );

  const steel = merge(steelParts);

  const darkParts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    for (const z of [-6.2, -2.2, 1.6, 5.4, 9.2]) {
      darkParts.push(box(0.16, 0.85, 1.55, side * 3.32, -1.45, z));
    }
  }
  darkParts.push(
    box(1.55, 0.55, 2.2, 3.55, 1.55, 4.15),
    box(1.2, 0.28, 1.6, 3.7, 2.55, 5.35),
    box(2.2, 0.04, 3.6, -1.5, 0.2, 4.2),
    box(2.2, 0.04, 3.6, 0.15, 0.2, -6.4),
  );
  const dark = merge(darkParts);

  const stripe = box(6.85, 0.07, 22, 0, -1.6, 0.8);

function shade(material: THREE.MeshStandardMaterial) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vShade;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvShade = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vShade;")
      .replace(
        "#include <color_fragment>",
        "#include <color_fragment>\nfloat lift = clamp(vShade.y * 0.09 + 0.52, 0.0, 1.0);\ndiffuseColor.rgb *= mix(vec3(0.84, 0.9, 0.96), vec3(1.08, 1.04, 1.0), lift);",
      );
  };
  return material;
}

const deckTex = canvasTexture(512, 1024, (context, w, h) => paintDeck(context, w, h, hullNo));
  const sternTex = canvasTexture(512, 256, (context, w, h) => paintStern(context, w, h, name, hullNo));

  const hullMat = shade(new THREE.MeshStandardMaterial({
    color: "#243038",
    roughness: 0.52,
    metalness: 0.34,
  }));
  const deckMat = shade(new THREE.MeshStandardMaterial({
    map: deckTex,
    roughness: 0.94,
    metalness: 0.02,
  }));
  const sternMat = shade(new THREE.MeshStandardMaterial({
    map: sternTex,
    roughness: 0.7,
    metalness: 0.12,
  }));
  const steelMat = shade(new THREE.MeshStandardMaterial({
    color: "#3c474f",
    roughness: 0.42,
    metalness: 0.42,
  }));
  const darkMat = shade(new THREE.MeshStandardMaterial({
    color: "#12171b",
    roughness: 0.8,
    metalness: 0.05,
  }));
  const stripeMat = shade(new THREE.MeshStandardMaterial({
    color: mark?.stripe ?? "#d7dde4",
    roughness: 0.45,
    metalness: 0.08,
  }));
  const jetMat = shade(new THREE.MeshStandardMaterial({
    color: "#4e5962",
    roughness: 0.48,
    metalness: 0.22,
  }));
  const canopyMat = shade(new THREE.MeshStandardMaterial({
    color: "#8eafbc",
    roughness: 0.18,
    metalness: 0.55,
  }));

  return {
    hull,
    deck,
    stern,
    steel,
    dark,
    stripe,
    jetBody: jetBodyGeometry(),
    jetCanopy: jetCanopyGeometry(),
    textures: [deckTex, sternTex],
    materials: {
      hullMat,
      deckMat,
      sternMat,
      steelMat,
      darkMat,
      stripeMat,
      jetMat,
      canopyMat,
    },
  };
}

/** Local boxes: beam, height, length. Matched to the mesh, including the thin mast. */
export const CARRIER_BOXES: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
  [-4.18, 4.18, -0.09, 0.13, -12.97, 13.27],
  [-2.71, 2.71, -2.43, -0.33, -10.04, 11.44],
  [2.99, 4.71, 0.33, 2.11, 2.37, 8.43],
  [3.15, 4.55, 2.07, 3.03, 4.48, 7.92],
  [3.29, 4.41, 3.06, 3.64, 5.57, 7.53],
  [3.83, 3.97, 3.48, 5.62, 6.63, 6.77],
  [3, 4.8, 5.68, 5.75, 6.67, 6.73],
  [3.11, 3.79, 4.94, 5.62, 5.01, 5.69],
  [3.47, 3.57, 5.21, 6.24, 5.3, 5.4],
  [4.67, 4.73, 2.6, 3.71, 4.97, 5.84],
];

const JET_SKIN: ReadonlyArray<readonly [number, number, number]> = [
  [0, 0.02, 0.72],
  [0, 0.01, 0.12],
  [0, 0.01, -0.62],
  [0.36, 0.01, -0.02],
  [-0.36, 0.01, -0.02],
  [0, 0.12, 0.12],
];

export function jetTouchesCarrier(
  x: number,
  y: number,
  z: number,
  nx: number,
  ny: number,
  nz: number,
  roll: number,
  vx: number,
  vy: number,
  vz: number,
  dt: number,
  ox: number,
  oy: number,
  oz: number,
  fx: number,
  fz: number,
  rx: number,
  rz: number,
) {
  const dx0 = x - ox;
  const dz0 = z - oz;
  if (dx0 * dx0 + dz0 * dz0 > 50 * 50 || Math.abs(y - oy) > 20) return false;
  let sx = nz;
  let sz = -nx;
  const sl = Math.hypot(sx, sz) || 1;
  sx /= sl;
  sz /= sl;
  const ux = ny * sz;
  const uy = nz * sx - nx * sz;
  const uz = -ny * sx;
  const ul = Math.hypot(ux, uy, uz) || 1;
  const c = Math.cos(roll);
  const s = Math.sin(roll);
  const rxj = sx * c + (ux / ul) * s;
  const ryj = (uy / ul) * s;
  const rzj = sz * c + (uz / ul) * s;
  const uux = -sx * s + (ux / ul) * c;
  const uuy = (uy / ul) * c;
  const uuz = -sz * s + (uz / ul) * s;
  const steps = 4;
  for (let step = 0; step <= steps; step++) {
    const back = (dt * step) / steps;
    const px = x - vx * back;
    const py = y - vy * back;
    const pz = z - vz * back;
    for (const [lx, ly, lz] of JET_SKIN) {
      const wx = px + rxj * lx + uux * ly + nx * lz;
      const wy = py + ryj * lx + uuy * ly + ny * lz;
      const wz = pz + rzj * lx + uuz * ly + nz * lz;
      const dx = wx - ox;
      const dz = wz - oz;
      const beam = dx * rx + dz * rz;
      const rise = wy - oy;
      const along = -(dx * fx + dz * fz);
      for (const box of CARRIER_BOXES) {
        if (beam < box[0] || beam > box[1]) continue;
        if (rise < box[2] || rise > box[3]) continue;
        if (along < box[4] || along > box[5]) continue;
        return true;
      }
    }
  }
  return false;
}
