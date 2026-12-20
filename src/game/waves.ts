/**
 * Shared ocean surface used by the shader, buoyancy and splash collision.
 * Keep these components in sync with Ocean.tsx's waveHeight / waveGrad GLSL.
 */
export function waveHeight(x: number, z: number, t: number): number {
  return (
    Math.sin(x * 0.014 + t * 0.2) * 0.36 +
    Math.sin(z * 0.017 - t * 0.16 + 0.6) * 0.24 +
    Math.sin(x * 0.036 + t * 0.48) * 0.58 +
    Math.sin(z * 0.052 + t * 0.39 + 1.4) * 0.34 +
    Math.sin((x + z) * 0.078 + t * 0.68) * 0.18 +
    Math.sin(x * 0.19 - z * 0.16 + t * 1.28) * 0.075 +
    Math.sin(x * 0.43 + z * 0.36 - t * 1.72) * 0.034 +
    Math.sin(x * 0.82 - z * 0.7 + t * 2.08) * 0.018 +
    Math.sin(x * 1.34 + z * 1.12 - t * 2.7) * 0.008
  );
}

/** Approximate vertical surface velocity for water-relative buoyancy damping. */
export function waveVelocityY(x: number, z: number, t: number): number {
  const sample = 0.035;
  return (waveHeight(x, z, t + sample) - waveHeight(x, z, t - sample)) / (sample * 2);
}
