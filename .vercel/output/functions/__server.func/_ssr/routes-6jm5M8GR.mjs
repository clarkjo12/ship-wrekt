import { i as __toESM } from "../_runtime.mjs";
import { A as require_react, k as require_jsx_runtime } from "../_libs/@react-three/fiber+[...].mjs";
import { n as bindInput, t as Overlay } from "./Overlay-tCgGjwh0.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/routes-6jm5M8GR.js
var import_react = /* @__PURE__ */ __toESM(require_react());
var import_jsx_runtime = require_jsx_runtime();
var HelmScene = (0, import_react.lazy)(() => import("./HelmScene-Dl_bovU0.mjs"));
function Home() {
	const [ready, setReady] = (0, import_react.useState)(false);
	(0, import_react.useEffect)(() => {
		setReady(true);
		return bindInput();
	}, []);
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("main", {
		className: "stage helm",
		children: [ready ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(WebGLBoundary, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_react.Suspense, {
			fallback: null,
			children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(HelmScene, {})
		}) }) : null, /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Overlay, {})]
	});
}
var WebGLBoundary = class extends import_react.Component {
	state = { failed: false };
	static getDerivedStateFromError() {
		return { failed: true };
	}
	render() {
		if (this.state.failed) return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
			className: "lede",
			style: {
				position: "absolute",
				left: 16,
				bottom: 16
			},
			children: "This helm needs WebGL."
		});
		return this.props.children;
	}
};
//#endregion
export { Home as component };
