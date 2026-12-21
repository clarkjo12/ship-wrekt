/**
 * Shared ocean surface used by the shader, buoyancy and splash collision.
 * Keep these components in sync with Ocean.tsx's waveHeight / waveGrad GLSL.
 */
export function waveHeight(x: number, z: number, t: number): number {
  return (
    Math.sin(x * 0.014 + t * 0.2) * 0.5 +
    Math.sin(z * 0.017 - t * 0.16 + 0.6) * 0.34 +
    Math.sin(x * 0.036 + t * 0.48) * 0.78 +
    Math.sin(z * 0.052 + t * 0.39 + 1.4) * 0.46 +
    Math.sin((x + z) * 0.078 + t * 0.68) * 0.24 +
    Math.sin(x * 0.19 - z * 0.16 + t * 1.28) * 0.075 +
    Math.sin(x * 0.43 + z * 0.36 - t * 1.72) * 0.034 +
    Math.sin(x * 0.82 - z * 0.7 + t * 2.08) * 0.018 +
    Math.sin(x * 1.34 + z * 1.12 - t * 2.7) * 0.008
  );
}

/** Height and lean of the water under a hull. Pitch lifts the bow. */
export function surfacePose(x: number, z: number, yaw: number, time: number) {
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  const rx = Math.cos(yaw);
  const rz = -Math.sin(yaw);
  const bow = waveHeight(x + fx * 12, z + fz * 12, time);
  const stern = waveHeight(x - fx * 12, z - fz * 12, time);
  const port = waveHeight(x - rx * 4.2, z - rz * 4.2, time);
  const starboard = waveHeight(x + rx * 4.2, z + rz * 4.2, time);
  return {
    y: (bow + stern + port + starboard) * 0.25,
    pitch: Math.atan2(bow - stern, 24),
    roll: Math.atan2(starboard - port, 8.4),
  };
}

/** Approximate vertical surface velocity for water-relative buoyancy damping. */
export function waveVelocityY(x: number, z: number, t: number): number {
  const sample = 0.035;
  return (waveHeight(x, z, t + sample) - waveHeight(x, z, t - sample)) / (sample * 2);
}
