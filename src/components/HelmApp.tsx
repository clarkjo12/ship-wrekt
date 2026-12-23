import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { BootCard } from "@/components/BootCard";

const HelmScene = lazy(() => import("@/components/helm/HelmScene"));
const GameOverlay = lazy(() => import("@/components/Overlay").then((mod) => ({ default: mod.Overlay })));

// Client only. A top-level import() also runs while the page is rendered on the
// server, and the physics engine cannot load there.
if (typeof window !== "undefined") {
  void import("@/components/helm/HelmScene");
  void import("@/components/Overlay");
  void import("@/game/sea").then((mod) => {
    const watch = !mod.hasSeat();
    mod.connectSea(watch ? "Spectator" : "Carrier", watch);
  });
  void import("@dimforge/rapier3d-compat").then((mod) => mod.init());
}

export function HelmApp({ tabIndex }: { tabIndex?: number }) {
  const [live, setLive] = useState(false);
  const [cover, setCover] = useState(true);

  useEffect(() => {
    setLive(true);
  }, []);

  return (
    <main className="stage helm" tabIndex={tabIndex}>
      {live ? (
        <>
          <Suspense fallback={null}>
            <WebGLBoundary>
              <HelmScene />
            </WebGLBoundary>
          </Suspense>
          <Suspense fallback={null}>
            <GameOverlay onReady={() => setCover(false)} />
          </Suspense>
        </>
      ) : null}
      {cover ? <BootCard /> : null}
    </main>
  );
}

class WebGLBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return (
        <p className="lede" style={{ position: "absolute", left: 16, bottom: 16 }}>
          This helm needs WebGL.
        </p>
      );
    }
    return this.props.children;
  }
}
