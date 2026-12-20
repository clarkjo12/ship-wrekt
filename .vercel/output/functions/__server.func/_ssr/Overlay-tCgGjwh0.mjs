import { i as __toESM } from "../_runtime.mjs";
import { A as require_react, k as require_jsx_runtime } from "../_libs/@react-three/fiber+[...].mjs";
import { n as Compass } from "../_libs/lucide-react.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/Overlay-tCgGjwh0.js
var import_react = /* @__PURE__ */ __toESM(require_react());
var import_jsx_runtime = require_jsx_runtime();
var ship = {
	x: 0,
	y: 1.6,
	z: 0,
	qx: 0,
	qy: 0,
	qz: 0,
	qw: 1,
	/** Body −Z, yaw 0 faces world −Z. */
	fx: 0,
	fy: 0,
	fz: -1,
	rx: 1,
	ry: 0,
	rz: 0,
	yaw: 0,
	speed: 0,
	knots: 0,
	heading: 0,
	throttle: 0,
	/** +1 is port (player left on the chase cam). */
	rudder: 0,
	started: false,
	bridge: false
};
var shot = {
	active: false,
	age: 0,
	left: 0,
	x: 0,
	y: 0,
	z: 0,
	vx: 0,
	vy: 0,
	vz: 0,
	yaw: 0,
	pitch: 0,
	roll: 0,
	nx: 0,
	ny: 0,
	nz: -1,
	gunWait: 0
};
function pool(count) {
	return Array.from({ length: count }, () => ({
		live: false,
		x: 0,
		y: 0,
		z: 0,
		vx: 0,
		vy: 0,
		vz: 0,
		life: 0,
		max: 1
	}));
}
var rounds = pool(32);
var bombs = pool(6);
var splashes = pool(12);
function spawnMote(list, x, y, z, vx, vy, vz, life) {
	let slot = list[0];
	for (const mote of list) if (!mote.live) {
		slot = mote;
		break;
	}
	slot.live = true;
	slot.x = x;
	slot.y = y;
	slot.z = z;
	slot.vx = vx;
	slot.vy = vy;
	slot.vz = vz;
	slot.life = life;
	slot.max = life;
}
function clearFlight() {
	shot.active = false;
	shot.left = 0;
	shot.gunWait = 0;
}
var ctx = null;
var engineGain = null;
var engineFilter = null;
var started = false;
function startEngine() {
	if (typeof window === "undefined") return;
	const AC = window.AudioContext || window.webkitAudioContext;
	if (!AC) return;
	try {
		if (!ctx) ctx = new AC();
		ctx.resume();
		if (started) return;
		started = true;
		const osc = ctx.createOscillator();
		osc.type = "sawtooth";
		osc.frequency.value = 46;
		engineFilter = ctx.createBiquadFilter();
		engineFilter.type = "lowpass";
		engineFilter.frequency.value = 140;
		engineGain = ctx.createGain();
		engineGain.gain.value = 1e-4;
		osc.connect(engineFilter);
		engineFilter.connect(engineGain);
		engineGain.connect(ctx.destination);
		osc.start();
		const sub = ctx.createOscillator();
		sub.type = "sine";
		sub.frequency.value = 31;
		const subGain = ctx.createGain();
		subGain.gain.value = .02;
		sub.connect(subGain);
		subGain.connect(ctx.destination);
		sub.start();
		const tick = () => {
			if (!ctx || !engineGain || !engineFilter) return;
			const drive = Math.max(0, ship.throttle);
			const level = ship.started ? .008 + drive * .028 + Math.min(Math.abs(ship.speed), 18) * .0012 : 1e-4;
			engineGain.gain.setTargetAtTime(level, ctx.currentTime, .18);
			engineFilter.frequency.setTargetAtTime(110 + drive * 160, ctx.currentTime, .18);
		};
		window.setInterval(tick, 120);
		document.addEventListener("visibilitychange", () => {
			if (!ctx) return;
			if (document.hidden) ctx.suspend();
			else ctx.resume();
		});
	} catch {
		started = false;
	}
}
function playLaunch() {
	if (!ctx) return;
	const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * .35), ctx.sampleRate);
	const data = buffer.getChannelData(0);
	for (let i = 0; i < data.length; i++) {
		const env = 1 - i / data.length;
		data[i] = (Math.random() * 2 - 1) * env * env;
	}
	const source = ctx.createBufferSource();
	source.buffer = buffer;
	const filter = ctx.createBiquadFilter();
	filter.type = "bandpass";
	filter.frequency.value = 740;
	const gain = ctx.createGain();
	gain.gain.value = .07;
	source.connect(filter);
	filter.connect(gain);
	gain.connect(ctx.destination);
	source.start();
}
function blip(frequency, seconds, level, type) {
	if (!ctx) return;
	const osc = ctx.createOscillator();
	osc.type = type;
	osc.frequency.setValueAtTime(frequency, ctx.currentTime);
	const gain = ctx.createGain();
	gain.gain.setValueAtTime(level, ctx.currentTime);
	gain.gain.exponentialRampToValueAtTime(1e-4, ctx.currentTime + seconds);
	osc.connect(gain);
	gain.connect(ctx.destination);
	osc.start();
	osc.stop(ctx.currentTime + seconds);
}
function playGun() {
	blip(210, .045, .025, "square");
}
function playBomb() {
	if (!ctx) return;
	const osc = ctx.createOscillator();
	osc.type = "sine";
	osc.frequency.setValueAtTime(130, ctx.currentTime);
	osc.frequency.exponentialRampToValueAtTime(42, ctx.currentTime + .28);
	const gain = ctx.createGain();
	gain.gain.setValueAtTime(.07, ctx.currentTime);
	gain.gain.exponentialRampToValueAtTime(1e-4, ctx.currentTime + .3);
	osc.connect(gain);
	gain.connect(ctx.destination);
	osc.start();
	osc.stop(ctx.currentTime + .3);
}
var realKeys = /* @__PURE__ */ new Set();
var injected = /* @__PURE__ */ new Set();
var injectedMode = false;
var steerOverride = null;
var launchQueued = false;
var resetQueued = false;
var touch = {
	port: false,
	starboard: false,
	ahead: false,
	astern: false,
	pull: false,
	push: false,
	gun: false,
	bomb: false
};
var CODE_BLOCK = /* @__PURE__ */ new Set([
	"Space",
	"ArrowUp",
	"ArrowDown",
	"ArrowLeft",
	"ArrowRight"
]);
function attachProbe() {
	window.__controlsTest = {
		getYaw: () => ship.yaw,
		getSpeed: () => ship.speed,
		setSteer: (v) => {
			steerOverride = v;
		},
		setKeys: (codes) => {
			injectedMode = true;
			injected.clear();
			for (const code of codes) injected.add(code);
			if (codes.length > 0) ship.started = true;
		}
	};
}
if (typeof window !== "undefined") attachProbe();
function bindInput() {
	const down = (event) => {
		realKeys.add(event.code);
		if (CODE_BLOCK.has(event.code)) event.preventDefault();
	};
	const up = (event) => {
		realKeys.delete(event.code);
	};
	const clear = () => {
		realKeys.clear();
	};
	window.addEventListener("keydown", down);
	window.addEventListener("keyup", up);
	window.addEventListener("blur", clear);
	const onVis = () => {
		if (document.hidden) clear();
	};
	document.addEventListener("visibilitychange", onVis);
	return () => {
		window.removeEventListener("keydown", down);
		window.removeEventListener("keyup", up);
		window.removeEventListener("blur", clear);
		document.removeEventListener("visibilitychange", onVis);
		realKeys.clear();
	};
}
function currentKeys() {
	return injectedMode ? injected : realKeys;
}
function requestLaunch() {
	launchQueued = true;
	ship.started = true;
}
function requestReset() {
	resetQueued = true;
}
function readControls() {
	const keys = currentKeys();
	let throttle = (touch.ahead ? 1 : 0) - (touch.astern ? 1 : 0);
	let steer = (touch.port ? 1 : 0) - (touch.starboard ? 1 : 0);
	const flying = shot.active;
	let planePitch = 0;
	let planeYaw = 0;
	if (flying) {
		if (touch.pull || keys.has("KeyW") || keys.has("ArrowUp")) planePitch += 1;
		if (touch.push || keys.has("KeyS") || keys.has("ArrowDown")) planePitch -= 1;
		if (touch.port || keys.has("KeyA") || keys.has("ArrowLeft")) planeYaw += 1;
		if (touch.starboard || keys.has("KeyD") || keys.has("ArrowRight")) planeYaw -= 1;
	} else {
		if (keys.has("KeyW") || keys.has("ArrowUp")) throttle += 1;
		if (keys.has("KeyS") || keys.has("ArrowDown")) throttle -= 1;
		if (keys.has("KeyA") || keys.has("ArrowLeft")) steer += 1;
		if (keys.has("KeyD") || keys.has("ArrowRight")) steer -= 1;
	}
	const pad = (navigator.getGamepads?.())?.[0];
	if (pad) {
		const axisX = pad.axes[0] ?? 0;
		const axisY = pad.axes[1] ?? 0;
		if (flying) {
			if (axisX < -.18) planeYaw += 1;
			if (axisX > .18) planeYaw -= 1;
			if (axisY < -.18) planePitch += 1;
			if (axisY > .18) planePitch -= 1;
		} else {
			if (Math.abs(axisX) > .18) steer += -axisX;
			if (axisY < -.18) throttle += 1;
			if (axisY > .18) throttle -= 1;
		}
	}
	if (!flying && steerOverride !== null) steer = steerOverride;
	return {
		throttle: flying ? 0 : Math.max(-1, Math.min(1, throttle)),
		steer: flying ? 0 : Math.max(-1, Math.min(1, steer)),
		planePitch: Math.max(-1, Math.min(1, planePitch)),
		planeYaw: Math.max(-1, Math.min(1, planeYaw)),
		launchHeld: keys.has("Space") || launchQueued,
		bridgeEdge: keys.has("KeyC"),
		resetEdge: keys.has("KeyR") || resetQueued,
		gunHeld: keys.has("Digit1") || keys.has("Numpad1") || touch.gun,
		bombHeld: keys.has("Digit2") || keys.has("Numpad2") || touch.bomb
	};
}
var prevLaunch = false;
var prevBridge = false;
var prevReset = false;
var prevBomb = false;
function consumeEdges(held) {
	const launch = held.launchHeld && !prevLaunch || launchQueued;
	const bridge = held.bridgeEdge && !prevBridge;
	const reset = held.resetEdge && !prevReset || resetQueued;
	const bomb = held.bombHeld && !prevBomb;
	prevLaunch = held.launchHeld;
	prevBridge = held.bridgeEdge;
	prevReset = held.resetEdge;
	prevBomb = held.bombHeld;
	launchQueued = false;
	resetQueued = false;
	return {
		launch,
		bridge,
		reset,
		bomb
	};
}
function readSnap() {
	return {
		knots: ship.knots,
		heading: ship.heading,
		throttle: ship.throttle,
		rudder: ship.rudder,
		bridge: ship.bridge,
		flying: shot.active,
		left: shot.left
	};
}
function hold(key, down) {
	touch[key] = down;
}
function Overlay() {
	const [started, setStarted] = (0, import_react.useState)(false);
	const [snap, setSnap] = (0, import_react.useState)(() => readSnap());
	(0, import_react.useEffect)(() => {
		if (!started) return;
		const id = window.setInterval(() => setSnap(readSnap()), 100);
		return () => window.clearInterval(id);
	}, [started]);
	const begin = () => {
		ship.started = true;
		setStarted(true);
		startEngine();
	};
	const heading = String(Math.round(snap.heading)).padStart(3, "0");
	const knots = `${snap.knots < 0 ? "−" : ""}${Math.abs(snap.knots).toFixed(1)}`;
	const order = snap.throttle > .08 ? "Ahead" : snap.throttle < -.08 ? "Astern" : "Stop";
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
		className: "overlay",
		children: !started ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
			className: "scrim",
			children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
				className: "panel",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "kicker",
						children: "CVN-91"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
						className: "title",
						children: "Keelwake"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "lede",
						children: "Helm the carrier on the water. Space puts you in a jet for thirty seconds: pitch and turn, hold 1 to fire, tap 2 to drop a bomb. Then you are back on the ship."
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("ul", {
						className: "key-list",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "W S" }), " Ahead and astern"] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "A D" }), " Rudder port and starboard"] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Space" }), " Launch. You fly the jet"] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "1 2" }), " Gun and bomb, thirty seconds"] })
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						className: "btn btn-primary",
						onClick: begin,
						children: "Start"
					})
				]
			})
		}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "hud",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
						className: "kicker",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Compass, {
							size: 14,
							strokeWidth: 2,
							"aria-hidden": "true"
						}), snap.flying ? "Aloft" : "CVN-91 Keelwake"]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "readout",
						children: snap.flying ? Math.ceil(snap.left).toString() : knots
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "unit",
						children: snap.flying ? "seconds left" : `knots · ${order}`
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "meta",
						children: snap.flying ? "1 gun · 2 bomb" : `HDG ${heading}`
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "meter",
						"aria-hidden": "true",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "meter-fill",
							style: { transform: `scaleX(${Math.max(.04, Math.abs(snap.throttle))})` }
						})
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "rudder",
						"aria-hidden": "true",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "needle",
							style: { transform: `rotate(${(-snap.rudder * 34).toFixed(1)}deg)` }
						})
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "hud-actions",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							className: "btn btn-ghost",
							onClick: () => {
								ship.bridge = !ship.bridge;
								setSnap(readSnap());
							},
							children: snap.bridge ? "Chase" : "Bridge"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							className: "btn btn-ghost",
							onClick: () => requestReset(),
							children: "Reset"
						})]
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "legend",
				children: snap.flying ? "W S pitch · A D turn · 1 gun · 2 bomb" : "W S throttle · A D rudder · Space launch · C bridge · R reset"
			}),
			snap.flying ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "touch-bar",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(HoldButton, {
						label: "Up",
						code: "pull"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(HoldButton, {
						label: "Down",
						code: "push"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(HoldButton, {
						label: "Port",
						code: "port"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(HoldButton, {
						label: "Stbd",
						code: "starboard"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(HoldButton, {
						label: "Gun",
						code: "gun"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(HoldButton, {
						label: "Bomb",
						code: "bomb"
					})
				]
			}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "touch-bar",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(HoldButton, {
						label: "Port",
						code: "port"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(HoldButton, {
						label: "Astern",
						code: "astern"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(HoldButton, {
						label: "Ahead",
						code: "ahead"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(HoldButton, {
						label: "Stbd",
						code: "starboard"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						className: "btn btn-ghost",
						onClick: () => requestLaunch(),
						children: "Launch"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						className: "btn btn-ghost",
						onClick: () => {
							ship.bridge = !ship.bridge;
							setSnap(readSnap());
						},
						children: "View"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						className: "btn btn-ghost",
						onClick: () => requestReset(),
						children: "Reset"
					})
				]
			})
		] })
	});
}
function HoldButton({ label, code }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
		type: "button",
		className: "btn btn-ghost",
		onPointerDown: (event) => {
			event.currentTarget.setPointerCapture(event.pointerId);
			hold(code, true);
		},
		onPointerUp: () => hold(code, false),
		onPointerCancel: () => hold(code, false),
		onLostPointerCapture: () => hold(code, false),
		children: label
	});
}
//#endregion
export { consumeEdges as a, playLaunch as c, ship as d, shot as f, touch as h, clearFlight as i, readControls as l, splashes as m, bindInput as n, playBomb as o, spawnMote as p, bombs as r, playGun as s, Overlay as t, rounds as u };
