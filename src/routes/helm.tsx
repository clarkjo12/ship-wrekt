import { createFileRoute } from "@tanstack/react-router";
import { HelmApp } from "@/components/HelmApp";

export const Route = createFileRoute("/helm")({ component: Home });

function Home() {
  return <HelmApp />;
}
