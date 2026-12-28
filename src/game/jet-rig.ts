import type { Object3D } from "three";

export const jetAnchors: Array<Object3D | null> = [];
export let playerJet: Object3D | null = null;

export function setPlayerJet(node: Object3D | null) {
  playerJet = node;
}
