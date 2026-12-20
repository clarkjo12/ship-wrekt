import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { installCrashLog, note, perf, sampleTick } from "@/game/perf";

export function PerfProbe() {
  const { gl } = useThree();
  const last = useRef(performance.now());
  const frames = useRef(0);
  const acc = useRef(0);
  const logged = useRef(0);

  useEffect(() => {
    installCrashLog();
    const canvas = gl.domElement;
    const ctx = gl.getContext();
    const debug = ctx.getExtension("WEBGL_debug_renderer_info");
    perf.renderer = debug
      ? String(ctx.getParameter(debug.UNMASKED_RENDERER_WEBGL))
      : String(ctx.getParameter(ctx.RENDERER));
    note(`gpu ${perf.renderer} dpr ${gl.getPixelRatio().toFixed(2)}`);
    const lost = () => {
      perf.lost += 1;
      note(`webglcontextlost #${perf.lost} calls ${perf.calls} tris ${perf.triangles}`);
    };
    const back = () => note("webglcontextrestored");
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", back);
    return () => {
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", back);
    };
  }, [gl]);

  useFrame(() => {
    const now = performance.now();
    const dt = now - last.current;
    last.current = now;
    frames.current += 1;
    acc.current += dt;
    if (acc.current < 500) return;
    perf.fps = (frames.current * 1000) / acc.current;
    perf.frameMs = acc.current / frames.current;
    frames.current = 0;
    acc.current = 0;
    const info = gl.info;
    perf.calls = info.render.calls;
    perf.triangles = info.render.triangles;
    perf.geometries = info.memory.geometries;
    perf.textures = info.memory.textures;
    perf.programs = info.programs?.length ?? 0;
    const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
    perf.heap = memory ? memory.usedJSHeapSize / 1048576 : 0;
    sampleTick();
    logged.current += 1;
    if (logged.current % 8 === 0) {
      note(
        `run fps ${perf.fps.toFixed(0)} cpu ${perf.frameMs.toFixed(1)} calls ${perf.calls} tris ${perf.triangles} heap ${perf.heap.toFixed(0)}`,
      );
    }
  });

  return null;
}