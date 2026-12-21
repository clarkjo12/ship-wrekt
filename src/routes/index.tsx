import { useEffect, useState, lazy, Suspense, type ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Component } from "react";
import { bindInput } from "@/game/input";
import { Overlay } from "@/components/Overlay";

const HelmScene = lazy(() => import("@/components/helm/HelmScene"));

export const Route = createFileRoute("/")({ component: Home });

export function Home() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(true);
    return bindInput();
  }, []);

  return (
    <main className="stage helm" tabIndex={0}>
      {ready ? (
        <WebGLBoundary>
          <Suspense fallback={null}>
            <HelmScene />
          </Suspense>
        </WebGLBoundary>
      ) : null}
      <Overlay />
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
