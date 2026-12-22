/** 0 is noon, 1 is midnight. Held only while the debug slider is overriding. */
export const skyHold = {
  on: false,
  t: 0,
};

export function skyAngle(time: number) {
  if (skyHold.on) return Math.PI * 0.5 + skyHold.t * Math.PI;
  return ((time % 240) / 240) * Math.PI * 2;
}
