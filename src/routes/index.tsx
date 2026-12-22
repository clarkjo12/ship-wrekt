import { createFileRoute } from "@tanstack/react-router";
import { HelmApp } from "@/components/HelmApp";

export const Route = createFileRoute("/")({ component: Home });

export function Home() {
  return <HelmApp tabIndex={0} />;
}
