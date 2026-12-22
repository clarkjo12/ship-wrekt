import { peers } from "@/game/peers";
import { sea } from "@/game/sea";

export const boot = {
  view: false,
  ocean: false,
  peers: false,
};

/** 100 only when the sea, the water, and another ship are actually on screen. */
export function bootPercent() {
  let n = 0;
  if (boot.view) n += 15;
  if (boot.ocean) n += 20;
  if (typeof window !== "undefined" && window.__ready) n += 25;
  if (boot.peers) n += 15;
  if (sea.on) n += 15;
  if (peers.some((peer) => peer.fromServer && !peer.dormant && peer.hp > 0)) n += 10;
  return n;
}
