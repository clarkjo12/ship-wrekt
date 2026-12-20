import { useEffect } from "react";
import { connectSea } from "@/game/sea";

/** Joins the authoritative sea. Browsers never connect to each other. */
export function Online({ name }: { name: string }) {
  useEffect(() => {
    connectSea(name);
  }, [name]);
  return null;
}
