import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { bindInput } from "@/game/input";
import { Overlay } from "@/components/Overlay";
import "@/styles.css";

const HelmScene = lazy(() => import("@/components/helm/HelmScene"));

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

function App() {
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

const root = document.getElementById("root");
if (root) createRoot(root).render(<App />);
