import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import test from "node:test";
import { WebSocket } from "ws";
import { formatShare, openLedger } from "../match/ledger.mjs";

test("one share line names the tick, the fact, and the ship", () => {
  const ledger = openLedger();
  const held = [];
  const real = console.log;
  console.log = (line) => held.push(line);
  try {
    ledger.note(12, "hull", { ship: "p-a", hp: 463.26, by: "p-b", cause: "mine" });
    ledger.note(12, "sink", { ship: "p-a", by: "p-b" });
    ledger.note(13, "mine", { ship: "p-a", x: 10, z: -4 });
    ledger.note(14, "torpedo", { ship: "p-b", x: 1, z: 2 });
    ledger.note(15, "gun-hit", { ship: "p-a", hp: 536.8, by: "p-b" });
    ledger.note(16, "bomb-hit", { ship: "p-a", hp: 352.8, by: "p-b" });
    ledger.note(17, "jet-reject", { ship: "p-a", cause: "far" });
    ledger.note(18, "gun", { ship: "p-a", x: 3, y: 12, z: 9 });
  } finally {
    console.log = real;
  }
  const events = ledger.drain();
  assert.equal(events.length, 8);
  assert.deepEqual(
    events.map((event) => event.kind),
    ["hull", "sink", "mine", "torpedo", "gun-hit", "bomb-hit", "jet-reject", "gun"],
  );
  assert.equal(events[0].line, "tick=12 id=1 hull ship=p-a hp=463.3 by=p-b cause=mine");
  assert.equal(formatShare(events[4]), events[4].line);
  const first = events.splice(0, events.length);
  const again = first.map((event) => event.line);
  assert.deepEqual(again, held.map((line) => line.replace("[share] ", "")));
  assert.equal(new Set(again).size, again.length);
});

function waitFor(list, pred, timeout = 4000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      const found = list.find(pred);
      if (found) {
        clearInterval(timer);
        resolve(found);
      } else if (Date.now() - start > timeout) {
        clearInterval(timer);
        reject(new Error("timed out waiting for a share line"));
      }
    }, 20);
  });
}

test("two clients receive the same tick and the same jet lines", async () => {
  const child = spawn(process.execPath, ["match/sea.mjs"], {
    env: { ...process.env, PORT: "0", HOST: "127.0.0.1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let port = 0;
  let log = "";
  const ready = new Promise((resolve, reject) => {
    const fail = setTimeout(() => reject(new Error(log || "sea did not listen")), 8000);
    child.stdout.on("data", (chunk) => {
      log += chunk.toString();
      const match = log.match(/listening on (\d+)/);
      if (match) {
        clearTimeout(fail);
        port = Number(match[1]);
        resolve(port);
      }
    });
    child.stderr.on("data", (chunk) => {
      log += chunk.toString();
    });
    child.on("exit", (code) => {
      if (!port) reject(new Error(`sea exited ${code}: ${log}`));
    });
  });
  try {
    await ready;
    const open = (name) =>
      new Promise((resolve, reject) => {
        const ws = new WebSocket(`ws://127.0.0.1:${port}/sea`);
        const inbox = [];
        ws.on("message", (raw) => inbox.push(JSON.parse(String(raw))));
        ws.once("open", () => {
          ws.send(JSON.stringify({ t: "hello", name }));
          resolve({ ws, inbox });
        });
        ws.once("error", reject);
      });
    const a = await open("Alpha");
    const b = await open("Bravo");
    const welcome = await waitFor(a.inbox, (msg) => msg.t === "welcome" && msg.ships?.some((ship) => ship.id === msg.id));
    assert.equal(typeof welcome.tick, "number");
    const mine = welcome.ships.find((ship) => ship.id === welcome.id);
    const yaw = mine.yaw;
    const near = {
      x: mine.x + -Math.sin(yaw) * 16,
      y: 6,
      z: mine.z + -Math.cos(yaw) * 16,
      nx: -Math.sin(yaw),
      ny: 0.1,
      nz: -Math.cos(yaw),
      vx: 40,
      vy: 0,
      vz: 40,
    };
    a.ws.send(JSON.stringify({ t: "in", plane: { ...near, x: mine.x + 400, z: mine.z, y: 6, gun: false, bomb: false } }));
    const rejectedA = await waitFor(a.inbox, (msg) => msg.events?.some((event) => event.kind === "jet-reject"));
    const rejectedB = await waitFor(b.inbox, (msg) => msg.events?.some((event) => event.kind === "jet-reject"));
    const lineA = rejectedA.events.find((event) => event.kind === "jet-reject").line;
    const lineB = rejectedB.events.find((event) => event.kind === "jet-reject").line;
    assert.equal(lineA, lineB);
    assert.match(lineA, new RegExp(`ship=${welcome.id}`));
    assert.equal(rejectedA.tick, rejectedB.tick);
    a.ws.send(JSON.stringify({ t: "in", plane: { ...near, gun: true, bomb: false } }));
    const acceptedA = await waitFor(a.inbox, (msg) => msg.events?.some((event) => event.kind === "jet-accept"));
    const acceptedB = await waitFor(b.inbox, (msg) => msg.events?.some((event) => event.kind === "jet-accept"));
    assert.equal(
      acceptedA.events.find((event) => event.kind === "jet-accept").line,
      acceptedB.events.find((event) => event.kind === "jet-accept").line,
    );
    const bornA = await waitFor(a.inbox, (msg) => msg.events?.some((event) => event.kind === "gun"));
    const bornB = await waitFor(b.inbox, (msg) => msg.events?.some((event) => event.kind === "gun"));
    const gunA = bornA.events.find((event) => event.kind === "gun");
    const gunB = bornB.events.find((event) => event.kind === "gun");
    assert.equal(gunA.line, gunB.line);
    assert.equal(gunA.tick, gunB.tick);
    const posed = bornA.jets?.find((jet) => jet.id === welcome.id);
    assert.ok(posed);
    assert.equal(typeof posed.x, "number");
    a.ws.close();
    b.ws.close();
  } finally {
    child.kill("SIGTERM");
    await once(child, "exit").catch(() => {});
  }
});
