export const perf = {
  fps: 0,
  frameMs: 0,
  gpuMs: -1,
  calls: 0,
  triangles: 0,
  geometries: 0,
  textures: 0,
  programs: 0,
  heap: 0,
  renderer: "",
  lost: 0,
};

const lines: string[] = [];
let installed = false;
let low = 0;

export function perfLines() {
  return lines.slice();
}

export function note(message: string) {
  const stamp = new Date().toISOString().slice(11, 19);
  const line = `${stamp} ${message}`;
  lines.push(line);
  if (lines.length > 48) lines.shift();
  try {
    localStorage.setItem("shiprekt-log", lines.join("\n"));
  } catch {
    /* private mode */
  }
  console.info("[ship-rekt]", line);
}

export function sampleTick() {
  if (perf.fps > 0 && perf.fps < 12) {
    low += 1;
    if (low === 2) {
      note(
        `stall fps ${perf.fps.toFixed(0)} cpu ${perf.frameMs.toFixed(1)} gpu ${
          perf.gpuMs < 0 ? "n/a" : perf.gpuMs.toFixed(1)
        } calls ${perf.calls} tris ${perf.triangles} heap ${perf.heap.toFixed(0)}`,
      );
    }
  } else low = 0;
}

export function installCrashLog() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  try {
    const prev = localStorage.getItem("shiprekt-log");
    if (prev) {
      lines.push("— previous —");
      for (const line of prev.split("\n").slice(-10)) lines.push(line);
    }
  } catch {
    /* ignore */
  }
  note(`boot ${navigator.userAgent.slice(0, 90)}`);
  window.addEventListener("error", (event) => {
    note(`error ${event.message} @ ${event.filename}:${event.lineno}`);
  });
  window.addEventListener("unhandledrejection", (event) => {
    const reason = event.reason instanceof Error ? event.reason.message : String(event.reason);
    note(`reject ${reason.slice(0, 180)}`);
  });
}
