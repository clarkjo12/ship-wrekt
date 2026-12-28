import { ship, shot } from "@/game/sim";
import { cycleWatch, lobby } from "@/game/lobby";

const realKeys = new Set<string>();
const injected = new Set<string>();
let injectedMode = false;
let steerOverride: number | null = null;
let launchQueued = false;
let resetQueued = false;
export let debugOpen = false;
export let statsOpen = false;
export let lightsOpen = false;
export let botsOpen = false;

export const touch = {
  port: false,
  starboard: false,
  ahead: false,
  astern: false,
  pull: false,
  push: false,
  gun: false,
  bomb: false,
  boost: false,
  torpedo: false,
  brake: false,
};

/** Left stick. x is right, y is down. */
export const stick = { x: 0, y: 0 };

const CODE_BLOCK = new Set([
  "Space",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "KeyJ",
  "KeyK",
  "KeyL",
  "KeyI",
  "KeyC",
  "KeyR",
]);

export function focusHelm() {
  const stage = document.querySelector("main.stage");
  if (stage instanceof HTMLElement && document.activeElement !== stage) {
    stage.focus({ preventScroll: true });
  }
}

function attachProbe() {
  window.__controlsTest = {
    getYaw: () => ship.yaw,
    getSpeed: () => ship.speed,
    setSteer: (v: number) => {
      steerOverride = v;
    },
    setKeys: (codes: string[]) => {
      injectedMode = true;
      injected.clear();
      for (const code of codes) injected.add(code);
      if (codes.length > 0) ship.started = true;
    },
  };
}

if (typeof window !== "undefined") attachProbe();

export function toggleStats() {
  statsOpen = !statsOpen;
  window.dispatchEvent(new Event("keel-stats"));
}

export function toggleLights() {
  lightsOpen = !lightsOpen;
  window.dispatchEvent(new Event("keel-lights"));
}

export function toggleBots() {
  botsOpen = !botsOpen;
  window.dispatchEvent(new Event("keel-bots"));
}

export function toggleDebug() {
  debugOpen = !debugOpen;
  window.dispatchEvent(new Event("keel-debug"));
}

function eventCode(event: KeyboardEvent) {
  if (event.code && event.code !== "Unidentified") {
    if (/^Numpad[0-9]$/.test(event.code)) return `Digit${event.code.slice(6)}`;
    return event.code;
  }
  const key = event.key;
  if (key === " " || key === "Spacebar") return "Space";
  if (key === "ArrowUp" || key === "ArrowDown" || key === "ArrowLeft" || key === "ArrowRight") return key;
  if (/^[a-z]$/i.test(key)) return `Key${key.toUpperCase()}`;
  if (/^[0-9]$/.test(key)) return `Digit${key}`;
  const which = event.keyCode || event.which;
  if (which === 32) return "Space";
  if (which >= 37 && which <= 40) return ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"][which - 37];
  if (which >= 48 && which <= 57) return `Digit${which - 48}`;
  if (which >= 65 && which <= 90) return `Key${String.fromCharCode(which)}`;
  if (which >= 96 && which <= 105) return `Digit${which - 96}`;
  return "";
}

let inputBound = false;

export function bindInput() {
  if (inputBound) return () => {};
  inputBound = true;
  const down = (event: KeyboardEvent) => {
    const marked = event as KeyboardEvent & { _shipWrektKey?: boolean };
    if (marked._shipWrektKey) return;
    marked._shipWrektKey = true;
    const code = eventCode(event);
    const typed = event.key;
    const menu =
      typed === "5" || code === "Digit5"
        ? "5"
        : typed === "6" || code === "Digit6"
          ? "6"
          : typed === "7" || code === "Digit7"
            ? "7"
            : typed === "8" || code === "Digit8"
              ? "8"
              : "";
    const typing =
      event.target instanceof HTMLTextAreaElement ||
      (event.target instanceof HTMLInputElement && event.target.type !== "range");
    if (menu && !event.repeat && (ship.started || !typing)) {
      if (menu === "5") toggleDebug();
      if (menu === "6") toggleStats();
      if (menu === "7") toggleLights();
      if (menu === "8") toggleBots();
      if (typing && event.target instanceof HTMLElement) event.target.blur();
      event.preventDefault();
      focusHelm();
      return;
    }
    if (typing && !ship.started) return;
    if (ship.started && lobby.seat === "queue" && !event.repeat) {
      const pick =
        typed === "1" || code === "Digit1" || code === "Numpad1"
          ? 0
          : typed === "2" || code === "Digit2" || code === "Numpad2"
            ? 1
            : typed === "3" || code === "Digit3" || code === "Numpad3"
              ? 2
              : -1;
      if (pick >= 0) {
        if (pick < lobby.players.length) lobby.watch = pick;
        event.preventDefault();
        return;
      }
      if (code === "ArrowRight" || code === "KeyD") {
        cycleWatch(1);
        event.preventDefault();
        return;
      }
    }
    if (typing && event.target instanceof HTMLElement) event.target.blur();
    if (!code) return;
    if (event.repeat) {
      realKeys.add(code);
      if (CODE_BLOCK.has(code)) event.preventDefault();
      return;
    }
    realKeys.add(code);
    if (CODE_BLOCK.has(code)) event.preventDefault();
    focusHelm();
  };
  const up = (event: KeyboardEvent) => {
    const code = eventCode(event);
    if (code) realKeys.delete(code);
  };
  const clear = () => {
    if (document.hasFocus()) return;
    realKeys.clear();
  };
  const grab = (event: Event) => {
    if (!ship.started) return;
    const path = typeof event.composedPath === "function" ? event.composedPath() : [];
    for (const node of path) {
      if (node instanceof HTMLElement && node.closest("button, a, input, textarea, .scrim, .panel")) return;
    }
    const target = event.target;
    if (target instanceof HTMLElement && target.closest("button, a, input, textarea, .scrim, .panel")) return;
    focusHelm();
  };
  window.addEventListener("keydown", down, true);
  window.addEventListener("keyup", up, true);
  window.addEventListener("pointerdown", grab, true);
  window.addEventListener("blur", clear);
  const onVis = () => {
    if (!document.hidden) return;
    realKeys.clear();
    stick.x = 0;
    stick.y = 0;
    touch.port = false;
    touch.starboard = false;
    touch.ahead = false;
    touch.astern = false;
    touch.pull = false;
    touch.push = false;
    touch.gun = false;
    touch.bomb = false;
    touch.boost = false;
    touch.torpedo = false;
    touch.brake = false;
    window.dispatchEvent(new Event("keel-park"));
  };
  document.addEventListener("visibilitychange", onVis);
  return () => {
    window.removeEventListener("keydown", down, true);
    window.removeEventListener("keyup", up, true);
    window.removeEventListener("pointerdown", grab, true);
    window.removeEventListener("blur", clear);
    document.removeEventListener("visibilitychange", onVis);
    realKeys.clear();
    inputBound = false;
  };
}

let padCache: Gamepad | null = null;
let padTick = 0;

function readPad() {
  if (padTick++ % 12 !== 0) return padCache;
  try {
    padCache = navigator.getGamepads?.()?.[0] ?? null;
  } catch {
    padCache = null;
  }
  return padCache;
}

function currentKeys(): Set<string> {
  return injectedMode ? injected : realKeys;
}

export function inputAxes() {
  const keys = currentKeys();
  let x = stick.x;
  let y = stick.y;
  if (keys.has("KeyA") || keys.has("ArrowLeft") || touch.port) x -= 1;
  if (keys.has("KeyD") || keys.has("ArrowRight") || touch.starboard) x += 1;
  if (keys.has("KeyW") || keys.has("ArrowUp") || touch.ahead || touch.pull) y -= 1;
  if (keys.has("KeyS") || keys.has("ArrowDown") || touch.astern || touch.push) y += 1;
  return {
    x: Math.max(-1, Math.min(1, x)),
    y: Math.max(-1, Math.min(1, y)),
  };
}

export function requestLaunch() {
  launchQueued = true;
  ship.started = true;
}

export function requestReset() {
  resetQueued = true;
}

let hullThrottle = 0;

export function shipThrottle() {
  return hullThrottle;
}

export function readControls() {
  const keys = currentKeys();
  let throttle =
    (touch.ahead ? 1 : 0) - (touch.astern ? 1 : 0);
  let steer = (touch.port ? 1 : 0) - (touch.starboard ? 1 : 0);

  const flying = shot.active;
  let planePitch = 0;
  let planeYaw = 0;
  if (flying) {
    if (touch.pull || keys.has("KeyW") || keys.has("ArrowUp")) planePitch -= 1;
    if (touch.push || keys.has("KeyS") || keys.has("ArrowDown")) planePitch += 1;
    if (touch.port || keys.has("KeyA") || keys.has("ArrowLeft")) planeYaw += 1;
    if (touch.starboard || keys.has("KeyD") || keys.has("ArrowRight")) planeYaw -= 1;
  } else {
    if (keys.has("KeyW") || keys.has("ArrowUp")) throttle += 1;
    if (keys.has("KeyS") || keys.has("ArrowDown")) throttle -= 1;
    if (keys.has("KeyA") || keys.has("ArrowLeft")) steer += 1;
    if (keys.has("KeyD") || keys.has("ArrowRight")) steer -= 1;
  }

  if (Math.abs(stick.x) > 0.08 || Math.abs(stick.y) > 0.08) {
    if (flying) {
      planeYaw += -stick.x;
      planePitch += stick.y;
    } else {
      steer += -stick.x;
      throttle += -stick.y;
    }
  }

  const pad = readPad();
  if (pad) {
    const axisX = pad.axes[0] ?? 0;
    const axisY = pad.axes[1] ?? 0;
    if (flying) {
      if (axisX < -0.18) planeYaw += 1;
      if (axisX > 0.18) planeYaw -= 1;
      if (axisY < -0.18) planePitch -= 1;
      if (axisY > 0.18) planePitch += 1;
    } else {
      if (Math.abs(axisX) > 0.18) steer += -axisX;
      if (axisY < -0.18) throttle += 1;
      if (axisY > 0.18) throttle -= 1;
    }
  }

  if (!flying && steerOverride !== null) steer = steerOverride;

  const hull = Math.max(-1, Math.min(1, throttle));
  if (!flying) hullThrottle = hull;

  return {
    throttle: flying ? 0 : hull,
    steer: flying ? 0 : Math.max(-1, Math.min(1, steer)),
    planePitch: Math.max(-1, Math.min(1, planePitch)),
    planeYaw: Math.max(-1, Math.min(1, planeYaw)),
    launchHeld: keys.has("Space") || launchQueued,
    bridgeEdge: keys.has("KeyC"),
    resetEdge: keys.has("KeyR") || resetQueued,
    gunHeld: keys.has("KeyJ") || touch.gun,
    bombHeld: keys.has("KeyK") || touch.bomb,
    boostHeld: keys.has("KeyL") || touch.boost,
    torpedoHeld: !flying && (keys.has("KeyI") || touch.torpedo),
    brakeHeld: flying && (keys.has("KeyI") || touch.brake),
  };
}

let prevLaunch = false;
let prevBridge = false;
let prevReset = false;
let prevBomb = false;
let prevTorpedo = false;
let prevBrake = false;

export function acknowledgeHeld() {
  const keys = currentKeys();
  prevLaunch = keys.has("Space");
  prevBridge = keys.has("KeyC");
  prevReset = keys.has("KeyR");
  prevBomb = keys.has("KeyK");
  prevTorpedo = keys.has("KeyI");
  prevBrake = keys.has("KeyI");
}

export function consumeEdges(held: {
  launchHeld: boolean;
  bridgeEdge: boolean;
  resetEdge: boolean;
  bombHeld: boolean;
  torpedoHeld: boolean;
  brakeHeld: boolean;
}) {
  const sealed = ship.enter > 0.04 && !shot.active;
  const launch = !sealed && ((held.launchHeld && !prevLaunch) || launchQueued);
  const bridge = held.bridgeEdge && !prevBridge;
  const reset = (held.resetEdge && !prevReset) || resetQueued;
  const bomb = !sealed && held.bombHeld && !prevBomb;
  const torpedo = !sealed && held.torpedoHeld && !prevTorpedo;
  const brake = !sealed && held.brakeHeld && !prevBrake;
  prevLaunch = held.launchHeld;
  prevBridge = held.bridgeEdge;
  prevReset = held.resetEdge;
  prevBomb = held.bombHeld;
  prevTorpedo = held.torpedoHeld;
  prevBrake = held.brakeHeld;
  launchQueued = false;
  resetQueued = false;
  return { launch, bridge, reset, bomb, torpedo, brake };
}
