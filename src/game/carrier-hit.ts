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
