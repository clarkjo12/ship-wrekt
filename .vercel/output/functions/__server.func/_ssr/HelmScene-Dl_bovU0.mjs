import { i as __toESM } from "../_runtime.mjs";
import { A as require_react, C as Quaternion, D as Vector2, E as SphereGeometry, O as Vector3, S as PlaneGeometry, T as ShaderMaterial, b as Object3D, d as ConeGeometry, f as CylinderGeometry, g as MathUtils, h as Fog, k as require_jsx_runtime, l as CanvasTexture, n as useFrame, o as BoxGeometry, r as useThree, t as Canvas, u as Color, v as MeshBasicMaterial, w as SRGBColorSpace, x as PerspectiveCamera, y as MeshStandardMaterial } from "../_libs/@react-three/fiber+[...].mjs";
import { a as consumeEdges, c as playLaunch, d as ship, f as shot, h as touch, i as clearFlight, l as readControls, m as splashes, o as playBomb, p as spawnMote, r as bombs, s as playGun, u as rounds } from "./Overlay-tCgGjwh0.mjs";
import { i as RigidBody, n as CuboidCollider, r as Physics, t as BallCollider } from "../_libs/@react-three/rapier+[...].mjs";
import { t as mergeGeometries } from "../_libs/three.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/HelmScene-Dl_bovU0.js
var import_react = /* @__PURE__ */ __toESM(require_react());
var import_jsx_runtime = require_jsx_runtime();
/** Keep this in lockstep with the ocean vertex/fragment shader. */
function waveHeight(x, z, t) {
	return Math.sin(x * .09 + t * .8) * .38 + Math.sin(z * .07 + t * .55 + 1.7) * .24 + Math.sin((x + z) * .05 + t * .32) * .16;
}
var vertexShader = `
  uniform float uTime;
  varying vec3 vWorld;
  float waveHeight(vec2 p, float t) {
    float h = 0.0;
    h += sin(p.x * 0.09 + t * 0.8) * 0.38;
    h += sin(p.y * 0.07 + t * 0.55 + 1.7) * 0.24;
    h += sin((p.x + p.y) * 0.05 + t * 0.32) * 0.16;
    return h;
  }
  void main() {
    vec4 world0 = modelMatrix * vec4(position, 1.0);
    float h = waveHeight(world0.xz, uTime);
    vec3 displaced = position + vec3(0.0, 0.0, h);
    vec4 world = modelMatrix * vec4(displaced, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;
var fragmentShader = `
  uniform float uTime;
  uniform vec3 uCam;
  uniform vec3 uSun;
  uniform vec2 uShip;
  uniform vec2 uFwd;
  uniform float uSpeed;
  varying vec3 vWorld;
  float waveHeight(vec2 p, float t) {
    float h = 0.0;
    h += sin(p.x * 0.09 + t * 0.8) * 0.38;
    h += sin(p.y * 0.07 + t * 0.55 + 1.7) * 0.24;
    h += sin((p.x + p.y) * 0.05 + t * 0.32) * 0.16;
    return h;
  }
  void main() {
    float e = 0.5;
    vec2 p = vWorld.xz;
    float hL = waveHeight(p - vec2(e, 0.0), uTime);
    float hR = waveHeight(p + vec2(e, 0.0), uTime);
    float hD = waveHeight(p - vec2(0.0, e), uTime);
    float hU = waveHeight(p + vec2(0.0, e), uTime);
    vec3 normal = normalize(vec3(hL - hR, 2.0 * e, hD - hU));
    vec3 viewDir = normalize(uCam - vWorld);
    float fres = pow(1.0 - clamp(dot(normal, viewDir), 0.0, 1.0), 4.0);
    float height = vWorld.y;
    vec3 deep = vec3(0.055, 0.20, 0.27);
    vec3 shallow = vec3(0.16, 0.42, 0.50);
    vec3 color = mix(deep, shallow, clamp(height * 1.1 + 0.35, 0.0, 1.0));
    vec3 reflectDir = reflect(-uSun, normal);
    float spec = pow(max(dot(reflectDir, viewDir), 0.0), 90.0);
    color += vec3(0.75, 0.82, 0.86) * spec * 0.45;
    float crest = smoothstep(0.28, 0.62, height);
    color = mix(color, vec3(0.82, 0.88, 0.90), fres * 0.28 + crest * 0.22);
    vec2 rel = p - uShip;
    vec2 fwd = uFwd;
    float along = dot(rel, -fwd);
    float side = abs(rel.x * fwd.y - rel.y * fwd.x);
    float wake = smoothstep(22.0, 1.2, along) * smoothstep(0.2, 3.0, along);
    wake *= smoothstep(4.2, 0.6, side);
    wake *= smoothstep(0.6, 3.0, uSpeed);
    color = mix(color, vec3(0.80, 0.87, 0.90), wake * 0.62);
    float dist = distance(uCam, vWorld);
    float fog = smoothstep(80.0, 270.0, dist);
    color = mix(color, vec3(0.659, 0.718, 0.761), fog);
    float under = step(uCam.y, vWorld.y - 0.15);
    color = mix(color, vec3(0.04, 0.16, 0.20), under);
    gl_FragColor = vec4(color, mix(0.84, 1.0, under));
  }
`;
function Ocean() {
	const group = (0, import_react.useRef)(null);
	const { camera } = useThree();
	const material = (0, import_react.useMemo)(() => new ShaderMaterial({
		uniforms: {
			uTime: { value: 0 },
			uCam: { value: new Vector3() },
			uSun: { value: new Vector3(.48, .78, .32).normalize() },
			uShip: { value: new Vector2() },
			uFwd: { value: new Vector2(0, -1) },
			uSpeed: { value: 0 }
		},
		vertexShader,
		fragmentShader,
		toneMapped: false,
		transparent: true,
		depthWrite: false,
		side: 2
	}), []);
	useFrame((state) => {
		const time = state.clock.elapsedTime;
		material.uniforms.uTime.value = time;
		material.uniforms.uCam.value.copy(camera.position);
		material.uniforms.uShip.value.set(ship.x, ship.z);
		material.uniforms.uFwd.value.set(ship.fx, ship.fz);
		material.uniforms.uSpeed.value = Math.abs(ship.speed);
		const followX = shot.active ? shot.x : ship.x;
		const followZ = shot.active ? shot.z : ship.z;
		const grid = 8;
		const x = Math.round(followX / grid) * grid;
		const z = Math.round(followZ / grid) * grid;
		group.current?.position.set(x, 0, z);
		const surface = waveHeight(followX, followZ, time);
		const under = camera.position.y < surface - .35;
		const fog = state.scene.fog;
		if (fog instanceof Fog) fog.color.set(under ? "#0a3038" : "#a8b7c2");
		const background = state.scene.background;
		if (background instanceof Color) background.set(under ? "#06242c" : "#a8b7c2");
	});
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("group", {
		ref: group,
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("mesh", {
			"rotation-x": -Math.PI / 2,
			position: [
				0,
				-16,
				0
			],
			renderOrder: -2,
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("planeGeometry", { args: [760, 760] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("meshBasicMaterial", {
				color: "#10262c",
				toneMapped: false
			})]
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("mesh", {
			"rotation-x": -Math.PI / 2,
			material,
			frustumCulled: false,
			renderOrder: 1,
			children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("planeGeometry", { args: [
				760,
				760,
				64,
				64
			] })
		})]
	});
}
function box(w, h, d, x, y, z, ry = 0) {
	const geometry = new BoxGeometry(w, h, d);
	if (ry) geometry.rotateY(ry);
	geometry.translate(x, y, z);
	return geometry;
}
function merge(parts) {
	const geometry = mergeGeometries(parts);
	for (const part of parts) part.dispose();
	if (!geometry) throw new Error("Carrier geometry failed to merge");
	return geometry;
}
function bowWedge() {
	const geometry = new BoxGeometry(6.6, 2.35, 6.4, 1, 1, 8);
	const position = geometry.attributes.position;
	if (!position) return geometry;
	for (let i = 0; i < position.count; i++) {
		const t = (position.getZ(i) + 3.2) / 6.4;
		const scale = .04 + .96 * t * t;
		position.setX(i, position.getX(i) * scale);
		const y = position.getY(i);
		position.setY(i, y * (.22 + .78 * t) - (1 - t) * .62);
	}
	geometry.computeVertexNormals();
	geometry.translate(0, -1.55, -12.5);
	return geometry;
}
function paintDeck(context, w, h) {
	context.fillStyle = "#5c6770";
	context.fillRect(0, 0, w, h);
	for (let i = 0; i < 2200; i++) {
		const shade = 78 + Math.random() * 28;
		context.fillStyle = `rgb(${shade}, ${shade + 4}, ${shade + 8})`;
		context.fillRect(Math.random() * w, Math.random() * h, 2, 2);
	}
	context.strokeStyle = "#e7eef2";
	context.lineWidth = 10;
	context.strokeRect(18, 18, w - 36, h - 36);
	context.strokeStyle = "#f3f6f8";
	context.lineWidth = 6;
	context.setLineDash([34, 26]);
	context.beginPath();
	context.moveTo(w / 2, 40);
	context.lineTo(w / 2, h - 40);
	context.stroke();
	context.setLineDash([]);
	context.strokeStyle = "#d5dde3";
	context.lineWidth = 5;
	context.beginPath();
	context.moveTo(w * .16, h * .7);
	context.lineTo(w * .4, h * .3);
	context.moveTo(w * .32, h * .76);
	context.lineTo(w * .58, h * .32);
	context.stroke();
	context.strokeStyle = "#232a30";
	context.lineWidth = 16;
	context.lineCap = "butt";
	context.beginPath();
	context.moveTo(w * .33, h * .05);
	context.lineTo(w * .33, h * .4);
	context.moveTo(w * .67, h * .05);
	context.lineTo(w * .67, h * .4);
	context.stroke();
	context.fillStyle = "#f4f7f8";
	context.textAlign = "center";
	context.textBaseline = "middle";
	context.font = "700 200px Arial, sans-serif";
	context.fillText("91", w / 2, h * .84);
	context.font = "700 110px Arial, sans-serif";
	context.fillText("91", w / 2, h * .15);
}
function paintStern(context, w, h) {
	context.fillStyle = "#1b252b";
	context.fillRect(0, 0, w, h);
	context.fillStyle = "#e8eef2";
	context.textAlign = "center";
	context.textBaseline = "middle";
	context.font = "600 68px Arial, sans-serif";
	context.fillText("KEELWAKE", w / 2, h * .4);
	context.font = "500 36px Arial, sans-serif";
	context.fillText("91", w / 2, h * .72);
}
function canvasTexture(width, height, paint) {
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const context = canvas.getContext("2d");
	if (!context) throw new Error("Canvas 2D unavailable");
	paint(context, width, height);
	const texture = new CanvasTexture(canvas);
	texture.colorSpace = SRGBColorSpace;
	texture.anisotropy = 8;
	texture.needsUpdate = true;
	return texture;
}
function jetBodyGeometry() {
	const nose = new ConeGeometry(.11, .42, 8);
	nose.rotateX(Math.PI / 2);
	nose.translate(0, .02, -.95);
	return merge([
		box(.22, .16, 1.25, 0, .02, -.15),
		nose,
		box(1.45, .035, .42, 0, .01, -.08),
		box(.58, .03, .2, 0, .04, .48),
		box(.045, .28, .22, 0, .18, .46)
	]);
}
function jetCanopyGeometry() {
	return box(.14, .09, .28, 0, .14, -.28);
}
var JET_SPOTS = [
	[
		-2.7,
		.28,
		-12.2
	],
	[
		-2.7,
		.28,
		-10.2
	],
	[
		-2.7,
		.28,
		-8.2
	],
	[
		-1.15,
		.28,
		-11.2
	],
	[
		-1.15,
		.28,
		-9.2
	],
	[
		1.15,
		.28,
		-12.2
	],
	[
		1.15,
		.28,
		-10.2
	],
	[
		1.15,
		.28,
		-8.2
	]
];
function buildCarrier() {
	const hull = merge([
		box(6.6, 2.55, 26.2, 0, -1.38, .7),
		bowWedge(),
		box(1.3, .7, 1.6, 0, -2.15, -14.6),
		box(.35, .45, 16, 0, -2.72, .2)
	]);
	const deck = new PlaneGeometry(10.05, 31.4);
	deck.rotateX(-Math.PI / 2);
	const stern = new PlaneGeometry(4.4, 1.35);
	const steelParts = [
		box(10.2, .28, 32, 0, .02, .15),
		box(1.85, 1.7, 5.6, 3.72, 1.05, 5.6),
		box(1.4, .95, 3.3, 3.72, 2.2, 6.15),
		box(.16, 2.3, .16, 3.9, 3.55, 6.7),
		box(1.9, .07, .08, 3.9, 4.5, 6.7),
		box(.08, 1.2, .9, 4.45, 3.2, 5.7),
		box(.7, .08, .7, 3.55, 4.55, 5.5)
	];
	const radome = new SphereGeometry(.38, 16, 12);
	radome.translate(3.55, 4.85, 5.55);
	steelParts.push(radome);
	for (const [x, y, z] of [
		[
			-4.7,
			.32,
			-13.2
		],
		[
			4.7,
			.32,
			-13.2
		],
		[
			-4.7,
			.32,
			13.4
		],
		[
			4.15,
			.32,
			11.2
		]
	]) {
		const base = new CylinderGeometry(.2, .24, .28, 8);
		base.translate(x, y, z);
		const gun = box(.08, .08, .5, x, y + .16, z - .18);
		steelParts.push(base, gun);
	}
	for (let i = 0; i < 4; i++) {
		const wire = new CylinderGeometry(.028, .028, 7.4, 6);
		wire.rotateZ(Math.PI / 2);
		wire.translate(-.4, .24, .4 + i * 1.25);
		steelParts.push(wire);
	}
	for (const side of [-1, 1]) for (let i = 0; i < 4; i++) steelParts.push(box(.55, .32, 1.15, side * 3.45, -.55, -4 + i * 3.1));
	const helo = [
		box(.42, .28, 1.5, -3.15, .48, 11.4),
		box(.16, .22, .7, -3.15, .62, 12.15),
		box(1.7, .04, .16, -3.15, .78, 11.35)
	];
	steelParts.push(...helo);
	const steel = merge(steelParts);
	const darkParts = [];
	for (const side of [-1, 1]) for (const z of [
		-2.5,
		3.2,
		8.4
	]) darkParts.push(box(.18, .72, 1.7, side * 3.32, -1.55, z));
	const dark = merge(darkParts);
	const stripe = box(6.85, .07, 22, 0, -1.6, .8);
	const deckTex = canvasTexture(512, 1024, paintDeck);
	const sternTex = canvasTexture(512, 256, paintStern);
	const hullMat = new MeshStandardMaterial({
		color: "#243038",
		roughness: .62,
		metalness: .28
	});
	const deckMat = new MeshStandardMaterial({
		map: deckTex,
		roughness: .88,
		metalness: .04
	});
	const sternMat = new MeshStandardMaterial({
		map: sternTex,
		roughness: .7,
		metalness: .12
	});
	const steelMat = new MeshStandardMaterial({
		color: "#3c474f",
		roughness: .55,
		metalness: .34
	});
	const darkMat = new MeshStandardMaterial({
		color: "#12171b",
		roughness: .8,
		metalness: .05
	});
	const stripeMat = new MeshStandardMaterial({
		color: "#d7dde4",
		roughness: .45,
		metalness: .08
	});
	const jetMat = new MeshStandardMaterial({
		color: "#4e5962",
		roughness: .48,
		metalness: .22
	});
	const canopyMat = new MeshStandardMaterial({
		color: "#8eafbc",
		roughness: .18,
		metalness: .55
	});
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
			canopyMat
		}
	};
}
var BUOY_POINTS = [
	[
		0,
		-1.9,
		-11
	],
	[
		0,
		-1.9,
		-4
	],
	[
		0,
		-1.9,
		4
	],
	[
		0,
		-1.9,
		11
	],
	[
		-3.1,
		-1.9,
		-5
	],
	[
		3.1,
		-1.9,
		-5
	],
	[
		-3.1,
		-1.9,
		6
	],
	[
		3.1,
		-1.9,
		6
	]
];
var BUOY_K = 980;
var BUOY_C = 210;
var THRUST = 7e3;
var REVERSE = 2800;
var YAW_TORQUE = 64e3;
var SPEED = 46;
function aimNose() {
	const cp = Math.cos(shot.pitch);
	shot.nx = -Math.sin(shot.yaw) * cp;
	shot.ny = Math.sin(shot.pitch);
	shot.nz = -Math.cos(shot.yaw) * cp;
	shot.vx = shot.nx * SPEED;
	shot.vy = shot.ny * SPEED;
	shot.vz = shot.nz * SPEED;
}
function stepMotes(dt, time) {
	for (const round of rounds) {
		if (!round.live) continue;
		round.vy -= 3 * dt;
		round.x += round.vx * dt;
		round.y += round.vy * dt;
		round.z += round.vz * dt;
		round.life -= dt;
		const water = waveHeight(round.x, round.z, time);
		if (round.life <= 0 || round.y <= water) {
			if (round.y <= water) spawnMote(splashes, round.x, water, round.z, 0, 0, 0, .45);
			round.live = false;
		}
	}
	for (const bomb of bombs) {
		if (!bomb.live) continue;
		bomb.vy -= 16 * dt;
		bomb.x += bomb.vx * dt;
		bomb.y += bomb.vy * dt;
		bomb.z += bomb.vz * dt;
		bomb.life -= dt;
		const water = waveHeight(bomb.x, bomb.z, time);
		if (bomb.y <= water || bomb.life <= 0) {
			if (bomb.y <= water) spawnMote(splashes, bomb.x, water, bomb.z, 0, 0, 0, 1.15);
			bomb.live = false;
		}
	}
	for (const splash of splashes) {
		if (!splash.live) continue;
		splash.life -= dt;
		if (splash.life <= 0) splash.live = false;
	}
}
var quat$1 = new Quaternion();
var forward = new Vector3();
var right = new Vector3();
var up = new Vector3();
var origin = new Vector3();
var local = new Vector3();
var world = new Vector3();
var offset = new Vector3();
var dummy = new Object3D();
var impulse = {
	x: 0,
	y: 0,
	z: 0
};
var at = {
	x: 0,
	y: 0,
	z: 0
};
var torque = {
	x: 0,
	y: 0,
	z: 0
};
function seedJets(mesh, hiddenJet) {
	if (!mesh) return;
	JET_SPOTS.forEach((spot, index) => {
		dummy.position.set(spot[0], spot[1], spot[2]);
		dummy.rotation.set(0, 0, 0);
		dummy.scale.setScalar(index === 0 && hiddenJet ? 1e-4 : 1);
		dummy.updateMatrix();
		mesh.setMatrixAt(index, dummy.matrix);
	});
	mesh.instanceMatrix.needsUpdate = true;
}
function Ship() {
	const body = (0, import_react.useRef)(null);
	const jets = (0, import_react.useRef)(null);
	const canopies = (0, import_react.useRef)(null);
	const rotor = (0, import_react.useRef)(null);
	const propPort = (0, import_react.useRef)(null);
	const propStbd = (0, import_react.useRef)(null);
	const rudder = (0, import_react.useRef)(null);
	const mastLight = (0, import_react.useRef)(null);
	const seeded = (0, import_react.useRef)(false);
	const hidden = (0, import_react.useRef)(false);
	const model = (0, import_react.useMemo)(() => buildCarrier(), []);
	(0, import_react.useEffect)(() => {
		return () => {
			model.hull.dispose();
			model.deck.dispose();
			model.stern.dispose();
			model.steel.dispose();
			model.dark.dispose();
			model.stripe.dispose();
			model.jetBody.dispose();
			model.jetCanopy.dispose();
			for (const texture of model.textures) texture.dispose();
			for (const material of Object.values(model.materials)) material.dispose();
		};
	}, [model]);
	useFrame((state, delta) => {
		const rb = body.current;
		if (!rb) return;
		const dt = Math.min(delta, .05);
		const time = state.clock.elapsedTime;
		if (!seeded.current) {
			seedJets(jets.current, false);
			seedJets(canopies.current, false);
			seeded.current = true;
		}
		const tr = rb.translation();
		const px = tr.x;
		const py = tr.y;
		const pz = tr.z;
		const rot = rb.rotation();
		quat$1.set(rot.x, rot.y, rot.z, rot.w);
		forward.set(0, 0, -1).applyQuaternion(quat$1);
		right.set(1, 0, 0).applyQuaternion(quat$1);
		up.set(0, 1, 0).applyQuaternion(quat$1);
		origin.set(px, py, pz);
		const lv = rb.linvel();
		const vx = lv.x;
		const vy = lv.y;
		const vz = lv.z;
		const av = rb.angvel();
		const ax = av.x;
		const ay = av.y;
		const az = av.z;
		for (const point of BUOY_POINTS) {
			local.set(point[0], point[1], point[2]);
			world.copy(local).applyQuaternion(quat$1).add(origin);
			const depth = waveHeight(world.x, world.z, time) - world.y;
			if (depth <= 0) continue;
			offset.set(world.x - px, world.y - py, world.z - pz);
			const pointVy = vy + (az * offset.x - ax * offset.z);
			const force = Math.min(depth, 1.2) * BUOY_K - pointVy * BUOY_C;
			impulse.x = 0;
			impulse.y = force * dt;
			impulse.z = 0;
			at.x = world.x;
			at.y = world.y;
			at.z = world.z;
			rb.applyImpulseAtPoint(impulse, at, true);
		}
		if (!ship.started) {
			ship.throttle = 0;
			ship.rudder = 0;
		} else {
			const controls = readControls();
			const edges = consumeEdges(controls);
			if (shot.active) ship.rudder = 0;
			else {
				const diff = controls.throttle - ship.throttle;
				const step = Math.sign(diff) * Math.min(Math.abs(diff), 1.5 * dt);
				ship.throttle += step;
				ship.rudder = controls.steer;
			}
			if (edges.bridge && !shot.active) ship.bridge = !ship.bridge;
			if (edges.reset) {
				rb.setTranslation({
					x: 0,
					y: 1.6,
					z: 0
				}, true);
				rb.setRotation({
					x: 0,
					y: 0,
					z: 0,
					w: 1
				}, true);
				rb.setLinvel({
					x: 0,
					y: 0,
					z: 0
				}, true);
				rb.setAngvel({
					x: 0,
					y: 0,
					z: 0
				}, true);
				ship.throttle = 0;
				clearFlight();
				touch.pull = false;
				touch.push = false;
				touch.gun = false;
				touch.bomb = false;
			}
			if (edges.launch && !shot.active) {
				shot.active = true;
				shot.age = 0;
				shot.left = 30;
				shot.yaw = Math.atan2(-forward.x, -forward.z);
				shot.pitch = .22;
				shot.roll = 0;
				shot.gunWait = 0;
				shot.x = px + forward.x * 14 - right.x * 2.7;
				shot.y = py + 1.35;
				shot.z = pz + forward.z * 14 - right.z * 2.7;
				aimNose();
				touch.ahead = false;
				touch.astern = false;
				touch.port = false;
				touch.starboard = false;
				playLaunch();
			}
			if (shot.active) {
				shot.age += dt;
				shot.left = Math.max(0, 30 - shot.age);
				shot.gunWait = Math.max(0, shot.gunWait - dt);
				shot.pitch = MathUtils.clamp(shot.pitch + controls.planePitch * 1.15 * dt, -.85, .72);
				shot.pitch = MathUtils.damp(shot.pitch, 0, .65, dt);
				shot.yaw += controls.planeYaw * 1.45 * dt;
				shot.roll = MathUtils.damp(shot.roll, -controls.planeYaw * .7, 5, dt);
				aimNose();
				shot.x += shot.vx * dt;
				shot.y += shot.vy * dt;
				shot.z += shot.vz * dt;
				const water = waveHeight(shot.x, shot.z, time);
				if (shot.y < water + 1.15) {
					shot.y = water + 1.15;
					if (shot.pitch < -.2) {
						spawnMote(splashes, shot.x, water, shot.z, 0, 0, 0, 1.2);
						clearFlight();
					} else {
						shot.pitch = Math.max(shot.pitch, .04);
						aimNose();
					}
				} else if (shot.y > 84) {
					shot.y = 84;
					shot.pitch = Math.min(shot.pitch, 0);
					aimNose();
				}
				if (shot.active && shot.age >= 30) clearFlight();
				if (shot.active && controls.gunHeld && shot.gunWait <= 0) {
					shot.gunWait = .07;
					spawnMote(rounds, shot.x + shot.nx * 1.4, shot.y + shot.ny * 1.4, shot.z + shot.nz * 1.4, shot.vx + shot.nx * 150, shot.vy + shot.ny * 150, shot.vz + shot.nz * 150, 1.35);
					playGun();
				}
				if (shot.active && edges.bomb) {
					spawnMote(bombs, shot.x, shot.y - 1.4, shot.z, shot.vx * .35, shot.vy * .2 - 2, shot.vz * .35, 6);
					playBomb();
				}
			}
			stepMotes(dt, time);
		}
		const fwdSpeed = vx * forward.x + vz * forward.z;
		const sideSpeed = vx * right.x + vz * right.z;
		const thrust = ship.throttle * (ship.throttle >= 0 ? THRUST : REVERSE);
		const fwdDrag = fwdSpeed * 50 + Math.abs(fwdSpeed) * fwdSpeed * 18;
		const sideDrag = sideSpeed * 900;
		impulse.x = (forward.x * (thrust - fwdDrag) - right.x * sideDrag) * dt;
		impulse.y = -vy * 40 * dt;
		impulse.z = (forward.z * (thrust - fwdDrag) - right.z * sideDrag) * dt;
		rb.applyImpulse(impulse, true);
		const reverse = fwdSpeed >= -.25 ? 1 : -1;
		const speedFactor = MathUtils.clamp(Math.abs(fwdSpeed) / 3.2, 0, 1);
		const wash = Math.max(ship.throttle, 0) * .2;
		let yawTorque = ship.rudder * YAW_TORQUE * (speedFactor + wash) * reverse;
		if (Math.abs(ay) > .5 && Math.sign(ay) === Math.sign(yawTorque)) yawTorque *= .2;
		yawTorque -= ay * 8e3;
		torque.x = -ax * 16e3 * dt;
		torque.y = yawTorque * dt;
		torque.z = -az * 16e3 * dt;
		rb.applyTorqueImpulse(torque, true);
		const speedXZ = Math.hypot(vx, vz);
		if (speedXZ > 26) {
			const scale = 26 / speedXZ;
			rb.setLinvel({
				x: vx * scale,
				y: vy,
				z: vz * scale
			}, true);
		}
		if (up.y < .45 || py < -5) {
			const half = Math.atan2(-forward.x, -forward.z) * .5;
			rb.setRotation({
				x: 0,
				y: Math.sin(half),
				z: 0,
				w: Math.cos(half)
			}, true);
			rb.setAngvel({
				x: 0,
				y: 0,
				z: 0
			}, true);
			rb.setLinvel({
				x: vx * .2,
				y: 0,
				z: vz * .2
			}, true);
			if (py < -5) rb.setTranslation({
				x: px,
				y: 1.6,
				z: pz
			}, true);
		}
		const hide = shot.active;
		if (hide !== hidden.current) {
			hidden.current = hide;
			seedJets(jets.current, hide);
			seedJets(canopies.current, hide);
		}
		const spin = dt * (7 + Math.abs(ship.throttle) * 36);
		if (propPort.current) propPort.current.rotation.z += spin;
		if (propStbd.current) propStbd.current.rotation.z += spin;
		if (rotor.current) rotor.current.rotation.y += dt * 14;
		if (rudder.current) rudder.current.rotation.y = -ship.rudder * .45;
		if (mastLight.current) mastLight.current.visible = Math.sin(time * 2.4) > 0;
		ship.x = px;
		ship.y = py;
		ship.z = pz;
		ship.qx = quat$1.x;
		ship.qy = quat$1.y;
		ship.qz = quat$1.z;
		ship.qw = quat$1.w;
		ship.fx = forward.x;
		ship.fy = forward.y;
		ship.fz = forward.z;
		ship.rx = right.x;
		ship.ry = right.y;
		ship.rz = right.z;
		ship.yaw = Math.atan2(-forward.x, -forward.z);
		ship.speed = fwdSpeed;
		ship.knots = fwdSpeed * 1.94384;
		ship.heading = (MathUtils.radToDeg(-ship.yaw) + 360) % 360;
		window.__ready = true;
	});
	const mat = model.materials;
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(RigidBody, {
		ref: body,
		position: [
			0,
			1.6,
			0
		],
		colliders: false,
		canSleep: false,
		ccd: true,
		linearDamping: .04,
		angularDamping: .18,
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CuboidCollider, {
				args: [
					4.8,
					1.35,
					14.6
				],
				position: [
					0,
					-1.15,
					.35
				],
				mass: 240,
				friction: .35,
				restitution: .02
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("mesh", {
				geometry: model.hull,
				material: mat.hullMat
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("mesh", {
				geometry: model.steel,
				material: mat.steelMat
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("mesh", {
				geometry: model.dark,
				material: mat.darkMat
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("mesh", {
				geometry: model.stripe,
				material: mat.stripeMat
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("mesh", {
				geometry: model.deck,
				material: mat.deckMat,
				position: [
					0,
					.175,
					.15
				],
				"rotation-y": Math.PI
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("mesh", {
				geometry: model.stern,
				material: mat.sternMat,
				position: [
					0,
					-1.15,
					14.05
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("instancedMesh", {
				ref: jets,
				args: [
					model.jetBody,
					mat.jetMat,
					JET_SPOTS.length
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("instancedMesh", {
				ref: canopies,
				args: [
					model.jetCanopy,
					mat.canopyMat,
					JET_SPOTS.length
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("group", {
				ref: rotor,
				position: [
					-3.15,
					.86,
					11.35
				],
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("mesh", {
					material: mat.darkMat,
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("boxGeometry", { args: [
						2.15,
						.025,
						.1
					] })
				})
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("group", {
				ref: propPort,
				position: [
					-1.35,
					-2.05,
					13.15
				],
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("mesh", {
					material: mat.darkMat,
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("boxGeometry", { args: [
						1.15,
						.06,
						.16
					] })
				})
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("group", {
				ref: propStbd,
				position: [
					1.35,
					-2.05,
					13.15
				],
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("mesh", {
					material: mat.darkMat,
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("boxGeometry", { args: [
						1.15,
						.06,
						.16
					] })
				})
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("group", {
				ref: rudder,
				position: [
					0,
					-2.05,
					13.7
				],
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("mesh", {
					position: [
						0,
						0,
						.45
					],
					material: mat.hullMat,
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("boxGeometry", { args: [
						.08,
						1.15,
						.9
					] })
				})
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("mesh", {
				position: [
					-4.85,
					.45,
					1.5
				],
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("sphereGeometry", { args: [
					.12,
					10,
					8
				] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("meshStandardMaterial", {
					color: "#c44949",
					emissive: "#c44949",
					emissiveIntensity: .8
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("mesh", {
				position: [
					4.85,
					.45,
					1.5
				],
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("sphereGeometry", { args: [
					.12,
					10,
					8
				] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("meshStandardMaterial", {
					color: "#2f8f62",
					emissive: "#2f8f62",
					emissiveIntensity: .8
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("mesh", {
				position: [
					0,
					.42,
					15.7
				],
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("sphereGeometry", { args: [
					.1,
					10,
					8
				] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("meshStandardMaterial", {
					color: "#e7eef2",
					emissive: "#e7eef2",
					emissiveIntensity: .7
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("mesh", {
				ref: mastLight,
				position: [
					3.9,
					4.72,
					6.7
				],
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("sphereGeometry", { args: [
					.09,
					10,
					8
				] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("meshStandardMaterial", {
					color: "#e7eef2",
					emissive: "#e7eef2",
					emissiveIntensity: 1
				})]
			})
		]
	});
}
var eye = new Vector3();
var aim = new Vector3();
var quat = new Quaternion();
var flightLook = new Vector3();
var smoothLook = new Vector3();
var BUOYS = [
	[
		11,
		.2,
		-34
	],
	[
		-9,
		.2,
		-50
	],
	[
		15,
		.2,
		-66
	]
];
function Buoy({ position }) {
	const body = (0, import_react.useRef)(null);
	useFrame((state, delta) => {
		const rb = body.current;
		if (!rb) return;
		const dt = Math.min(delta, .05);
		const tr = rb.translation();
		const lv = rb.linvel();
		const forceY = (waveHeight(tr.x, tr.z, state.clock.elapsedTime) - .15 - tr.y) * 1400 - lv.y * 90;
		const forceX = (position[0] - tr.x) * 18 - lv.x * 14;
		const forceZ = (position[2] - tr.z) * 18 - lv.z * 14;
		rb.applyImpulse({
			x: forceX * dt,
			y: forceY * dt,
			z: forceZ * dt
		}, true);
	});
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(RigidBody, {
		ref: body,
		position: [
			position[0],
			position[1],
			position[2]
		],
		colliders: false,
		canSleep: false,
		linearDamping: .2,
		angularDamping: .6,
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(BallCollider, {
				args: [.85],
				mass: 40,
				friction: .4,
				restitution: .15
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("mesh", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("sphereGeometry", { args: [
				.85,
				20,
				16
			] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("meshStandardMaterial", {
				color: "#d5dde4",
				roughness: .42,
				metalness: .12
			})] }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("mesh", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("cylinderGeometry", { args: [
				.86,
				.86,
				.18,
				16
			] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("meshStandardMaterial", {
				color: "#2a333a",
				roughness: .6,
				metalness: .1
			})] }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("mesh", {
				position: [
					0,
					.7,
					0
				],
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("cylinderGeometry", { args: [
					.05,
					.05,
					1.15,
					8
				] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("meshStandardMaterial", { color: "#2a333a" })]
			})
		]
	});
}
function Pier() {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(RigidBody, {
		type: "fixed",
		colliders: false,
		position: [
			34,
			0,
			-42
		],
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CuboidCollider, {
				args: [
					2.2,
					.8,
					16
				],
				position: [
					0,
					.45,
					0
				],
				friction: .6
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("mesh", {
				position: [
					0,
					.85,
					0
				],
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("boxGeometry", { args: [
					4.2,
					.45,
					32
				] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("meshStandardMaterial", {
					color: "#6d767e",
					roughness: .92,
					metalness: .04
				})]
			}),
			[
				-12,
				-4,
				4,
				12
			].map((z) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("mesh", {
				position: [
					0,
					.15,
					z
				],
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("cylinderGeometry", { args: [
					.28,
					.32,
					1.6,
					8
				] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("meshStandardMaterial", {
					color: "#4e575e",
					roughness: .85
				})]
			}, z))
		]
	});
}
function Sky() {
	const mesh = (0, import_react.useRef)(null);
	const material = (0, import_react.useMemo)(() => new ShaderMaterial({
		side: 1,
		depthWrite: false,
		toneMapped: false,
		vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
		fragmentShader: `
          varying vec3 vDir;
          void main() {
            float h = clamp(vDir.y, 0.0, 1.0);
            vec3 horizon = vec3(0.659, 0.718, 0.761);
            vec3 zenith = vec3(0.74, 0.82, 0.88);
            vec3 color = mix(horizon, zenith, smoothstep(0.0, 0.45, h));
            vec3 sun = normalize(vec3(0.48, 0.78, 0.32));
            float disc = pow(max(dot(normalize(vDir), sun), 0.0), 64.0);
            color += vec3(0.95, 0.97, 0.98) * disc;
            gl_FragColor = vec4(color, 1.0);
          }
        `
	}), []);
	useFrame(({ camera }) => {
		mesh.current?.position.copy(camera.position);
	});
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("mesh", {
		ref: mesh,
		material,
		frustumCulled: false,
		renderOrder: -1,
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("sphereGeometry", { args: [
			420,
			24,
			16
		] })
	});
}
function Sun() {
	const light = (0, import_react.useRef)(null);
	useFrame(() => {
		const sun = light.current;
		if (!sun) return;
		sun.position.set(ship.x + 48, 72, ship.z + 28);
		sun.target.position.set(ship.x, ship.y, ship.z);
		sun.target.updateMatrixWorld();
	});
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("directionalLight", {
		ref: light,
		intensity: 1.45,
		color: "#f4f7f8"
	});
}
function Clouds() {
	const group = (0, import_react.useRef)(null);
	useFrame(() => {
		group.current?.position.set(ship.x, 0, ship.z);
	});
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("group", {
		ref: group,
		children: [
			[
				-40,
				28,
				-20,
				16
			],
			[
				36,
				32,
				10,
				18
			],
			[
				-18,
				36,
				48,
				14
			],
			[
				55,
				30,
				-36,
				20
			],
			[
				8,
				40,
				-70,
				12
			]
		].map(([x, y, z, scale]) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("mesh", {
			position: [
				x,
				y,
				z
			],
			scale: [
				scale,
				scale * .28,
				scale * .7
			],
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("sphereGeometry", { args: [
				1,
				12,
				8
			] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("meshBasicMaterial", {
				color: "#e7eef2",
				transparent: true,
				opacity: .28,
				depthWrite: false
			})]
		}, `${x}-${z}`))
	});
}
function ChaseRig() {
	const { camera } = useThree();
	const armed = (0, import_react.useRef)(false);
	useFrame((_, delta) => {
		const dt = Math.min(delta, .1);
		quat.set(ship.qx, ship.qy, ship.qz, ship.qw);
		let fov = ship.bridge ? 52 : 40;
		if (shot.active) {
			eye.set(shot.x - shot.nx * 7.2, shot.y - shot.ny * 7.2 + 1.8, shot.z - shot.nz * 7.2);
			aim.set(shot.x + shot.nx * 18, shot.y + shot.ny * 18, shot.z + shot.nz * 18);
			fov = 58;
		} else if (ship.bridge) {
			eye.set(2.05, 2.55, 2.4).applyQuaternion(quat);
			eye.x += ship.x;
			eye.y += ship.y;
			eye.z += ship.z;
			aim.set(.2, 1.3, -24).applyQuaternion(quat);
			aim.x += ship.x;
			aim.y += ship.y;
			aim.z += ship.z;
		} else {
			eye.set(ship.x - ship.fx * 36, ship.y + 13, ship.z - ship.fz * 36);
			aim.set(ship.x + ship.fx * 10, ship.y + 1.4, ship.z + ship.fz * 10);
		}
		const gap = camera.position.distanceTo(eye);
		const blend = !armed.current || gap > 90 ? 1 : 1 - Math.exp(-3.2 * dt);
		camera.position.lerp(eye, blend);
		if (blend === 1) smoothLook.copy(aim);
		else smoothLook.lerp(aim, blend);
		camera.lookAt(smoothLook);
		armed.current = true;
		if (camera instanceof PerspectiveCamera && Math.abs(camera.fov - fov) > .05) {
			camera.fov += (fov - camera.fov) * blend;
			camera.updateProjectionMatrix();
		}
	});
	return null;
}
function Flyer() {
	const body = (0, import_react.useRef)(null);
	const canopy = (0, import_react.useRef)(null);
	const geometry = (0, import_react.useMemo)(() => jetBodyGeometry(), []);
	const glass = (0, import_react.useMemo)(() => jetCanopyGeometry(), []);
	(0, import_react.useEffect)(() => {
		return () => {
			geometry.dispose();
			glass.dispose();
		};
	}, [geometry, glass]);
	useFrame(() => {
		const mesh = body.current;
		const top = canopy.current;
		if (!mesh || !top) return;
		const show = shot.active;
		mesh.visible = show;
		top.visible = show;
		if (!show) return;
		mesh.position.set(shot.x, shot.y, shot.z);
		top.position.set(shot.x, shot.y, shot.z);
		flightLook.set(shot.x + shot.nx, shot.y + shot.ny, shot.z + shot.nz);
		mesh.lookAt(flightLook);
		mesh.rotateZ(shot.roll);
		top.quaternion.copy(mesh.quaternion);
	});
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("mesh", {
		ref: body,
		geometry,
		visible: false,
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("meshStandardMaterial", {
			color: "#4e5962",
			roughness: .48,
			metalness: .22
		})
	}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("mesh", {
		ref: canopy,
		geometry: glass,
		visible: false,
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("meshStandardMaterial", {
			color: "#8eafbc",
			roughness: .18,
			metalness: .55
		})
	})] });
}
function Ordnance() {
	const roundRefs = (0, import_react.useRef)([]);
	const bombRefs = (0, import_react.useRef)([]);
	const ringRefs = (0, import_react.useRef)([]);
	const rings = (0, import_react.useMemo)(() => splashes.map(() => new MeshBasicMaterial({
		color: "#e7eef2",
		transparent: true,
		opacity: .5,
		depthWrite: false,
		toneMapped: false
	})), []);
	(0, import_react.useEffect)(() => {
		return () => {
			for (const material of rings) material.dispose();
		};
	}, [rings]);
	useFrame(() => {
		rounds.forEach((round, index) => {
			const mesh = roundRefs.current[index];
			if (!mesh) return;
			mesh.visible = round.live;
			if (!round.live) return;
			mesh.position.set(round.x, round.y, round.z);
			mesh.lookAt(round.x + round.vx, round.y + round.vy, round.z + round.vz);
		});
		bombs.forEach((bomb, index) => {
			const mesh = bombRefs.current[index];
			if (!mesh) return;
			mesh.visible = bomb.live;
			if (!bomb.live) return;
			mesh.position.set(bomb.x, bomb.y, bomb.z);
		});
		splashes.forEach((splash, index) => {
			const mesh = ringRefs.current[index];
			const material = rings[index];
			if (!mesh || !material) return;
			mesh.visible = splash.live;
			if (!splash.live) return;
			const k = 1 - splash.life / Math.max(.001, splash.max);
			mesh.position.set(splash.x, splash.y + .2, splash.z);
			mesh.scale.setScalar(1.2 + k * (splash.max > .8 ? 14 : 5));
			material.opacity = (1 - k) * .55;
		});
	});
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
		rounds.map((_, index) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("mesh", {
			ref: (node) => {
				roundRefs.current[index] = node;
			},
			visible: false,
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("boxGeometry", { args: [
				.4,
				.4,
				3.6
			] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("meshBasicMaterial", {
				color: "#1c2428",
				toneMapped: false
			})]
		}, `round-${index}`)),
		bombs.map((_, index) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("mesh", {
			ref: (node) => {
				bombRefs.current[index] = node;
			},
			visible: false,
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("sphereGeometry", { args: [
				.55,
				12,
				10
			] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("meshBasicMaterial", {
				color: "#1c2428",
				toneMapped: false
			})]
		}, `bomb-${index}`)),
		splashes.map((_, index) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("mesh", {
			ref: (node) => {
				ringRefs.current[index] = node;
			},
			visible: false,
			"rotation-x": -Math.PI / 2,
			material: rings[index],
			children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ringGeometry", { args: [
				.45,
				.7,
				20
			] })
		}, `splash-${index}`))
	] });
}
function Seascape() {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Sky, {}),
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Sun, {}),
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)("hemisphereLight", { args: [
			"#d5e0e8",
			"#1a3038",
			.55
		] }),
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)("ambientLight", {
			intensity: .28,
			color: "#c5d0d8"
		}),
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Clouds, {}),
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Pier, {}),
		BUOYS.map((position) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Buoy, { position }, `${position[0]}-${position[2]}`)),
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Flyer, {}),
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Ordnance, {})
	] });
}
function HelmScene() {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Canvas, {
		className: "webgl",
		camera: {
			fov: 40,
			position: [
				0,
				14.6,
				36
			],
			near: .1,
			far: 700
		},
		dpr: [1, 1.5],
		gl: {
			antialias: true,
			toneMapping: 0,
			powerPreference: "high-performance"
		},
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("color", {
				attach: "background",
				args: ["#a8b7c2"]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("fog", {
				attach: "fog",
				args: [
					"#a8b7c2",
					90,
					280
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ChaseRig, {}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Physics, {
				gravity: [
					0,
					-9.81,
					0
				],
				timeStep: 1 / 60,
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Ocean, {}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Seascape, {}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Ship, {})
				]
			})
		]
	});
}
//#endregion
export { HelmScene as default };
