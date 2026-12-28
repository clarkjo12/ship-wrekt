import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Compass } from "lucide-react";
import { startEngine } from "@/game/audio";
import { skyHold } from "@/game/sky";
import { glow } from "@/game/glow";
import { acknowledgeHeld, bindInput, botsOpen, debugOpen, focusHelm, inputAxes, lightsOpen, readControls, requestLaunch, requestReset, statsOpen, stick, touch } from "@/game/input";
import { installCrashLog, perf, perfLines } from "@/game/perf";
import { AA_RANGE, LAUNCH_COOLDOWN, MINE_RELOAD, TORPEDO_RELOAD, adoptPlayerSign, botTune, boardTune, fallsProgress, killNotes, planeNotes, requestAtom, resetRun, resetTune, rollCallsign, run, savePlayerName, saveTune, ship, shot, tune, tuneDefaults, wreck, WORLD_R } from "@/game/sim";
import { connectSea, deploySea, sea } from "@/game/sea";
import { bootPercent } from "@/game/boot";
import { Online } from "@/components/Online";
import { lobby, cycleWatch } from "@/game/lobby";
import { sorties } from "@/game/peers";
import logo from "@/assets/ship-wrekt-logo.png";
import deckShot from "@/assets/cvn-deck.jpg";

const look =
  typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("look") || "";
const lookQueue = look === "queue";
const lookFit = look === "fit";
const lookShips = [
  { id: "foxtrot", name: "Foxtrot-085", hull: 1 },
  { id: "xray", name: "Xray-374", hull: 0.62 },
  { id: "uniform", name: "Uniform-704", hull: 0.9 },
];

function sayYou(line: string) {
  const name = ship.name.trim();
  const self = (who: string) => Boolean(name) && who === name;
  let next = line.replace(/(.+?) hit \1 with (a \w+)/g, (_match, who: string, weapon: string) =>
    self(who) ? `You hit yourself with ${weapon}` : `${who} hit their own ship with ${weapon}`,
  );
  next = next.replace(/(.+?) crashed into \1\b/g, (_match, who: string) =>
    self(who) ? "You crashed into yourself" : `${who} crashed into their own ship`,
  );
  next = next.replace(/(.+?) picked up \1's parachute/g, (_match, who: string) =>
    self(who) ? "You picked up your parachute" : `${who} picked up their parachute`,
  );
  if (!name) return next;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  next = next.replace(new RegExp(`${escaped}'s`, "g"), "Your").replace(new RegExp(escaped, "g"), "You");
  return next.replace("picked up Your parachute", "picked up your parachute");
}

function youName(name: string) {
  return name === ship.name ? "You" : name;
}

function boldNames(line: string) {
  const parts = line.split(/([A-Za-z]+-\d+|You|Your)/g);
  return parts.map((part, index) =>
    /^(?:[A-Za-z]+-\d+|You|Your)$/.test(part) ? <strong key={index}>{part}</strong> : part,
  );
}

type Snap = {
  knots: number;
  boosting: boolean;
  heading: number;
  throttle: number;
  rudder: number;
  bridge: boolean;
  flying: boolean;
  jet: number;
  left: number;
  over: boolean;
  score: number;
  dealt: number;
  taken: number;
  killCount: number;
  sinking: boolean;
  sunkBy: string;
  sunkFirst: string;
  sunkFirstPct: number;
  sunkSecond: string;
  sunkSecondPct: number;
  lived: number;
  planes: Array<{
    id: number;
    killer: string;
    line: string;
    age: number;
  }>;
  kills: Array<{
    id: number;
    killer: string;
    firstName: string;
    first: number;
    secondName: string;
    second: number;
    age: number;
  }>;
  hp: number;
  maxHp: number;
  name: string;
  mine: number;
  launch: number;
  torpedo: number;
  brake: number;
  bomb: number;
  boost: number;
  debug: boolean;
  pitch: number;
  yawRate: number;
  hold: number;
  scale: number;
  pace: number;
  aa: boolean;
  seat: "play" | "queue";
  ahead: number;
  queue: number;
  watch: number;
  watching: string;
  seats: string[];
  others: Array<{
    id: string;
    name: string;
    hull: string;
    meters: number;
    bx: number;
    by: number;
    hp: number;
    maxHp: number;
    kills: number;
    score: number;
    born: number;
    clearing: boolean;
  }>;
};

function readSnap(): Snap {
  if (lookQueue) {
    lobby.seat = "queue";
    lobby.ahead = 0;
    sea.queue = 1;
    lobby.players = lookShips.map((item) => ({ id: item.id, name: item.name }));
  } else if (lookFit) {
    lobby.seat = "play";
  }
  return {
    knots: ship.knots,
    boosting: ship.boosting,
    heading: ship.heading,
    throttle: ship.throttle,
    rudder: ship.rudder,
    bridge: ship.bridge,
    flying: shot.active,
    jet: shot.hp,
    left: shot.left,
    over: run.over,
    score: run.score,
    dealt: run.dealt,
    taken: run.taken,
    killCount: run.kills,
    sinking: wreck.sinking,
    sunkBy: wreck.sunkBy,
    sunkFirst: wreck.firstName,
    sunkFirstPct: wreck.first,
    sunkSecond: wreck.secondName,
    sunkSecondPct: wreck.second,
    lived: wreck.lived,
    planes: planeNotes.map((note) => ({
      id: note.id,
      killer: note.killer,
      line: note.line,
      age: note.age,
    })),
    kills: killNotes.map((note) => ({
      id: note.id,
      killer: note.killer,
      firstName: note.firstName,
      first: note.first,
      secondName: note.secondName,
      second: note.second,
      age: note.age,
    })),
    hp: ship.hp,
    maxHp: ship.maxHp,
    name: ship.name,
    mine: ship.mineWait,
    launch: ship.launchWait,
    torpedo: ship.torpedoWait,
    brake: shot.brakeWait,
    bomb: shot.bombWait,
    boost: ship.boost,
    debug: debugOpen,
    pitch: shot.pitch,
    yawRate: shot.yawRate,
    hold: shot.turnHold,
    scale: shot.turnScale,
    pace: tune.speed * (1 + (tune.boost - 1) * shot.boostMix),
    aa: sorties.some(
      (sortie) =>
        sortie.live &&
        Math.hypot(sortie.x - ship.x, sortie.y - ship.y, sortie.z - ship.z) < AA_RANGE,
    ),
    seat: lobby.seat,
    ahead: lobby.ahead,
    queue: sea.queue,
    watch: lobby.watch,
    watching: lobby.players[lobby.watch]?.name ?? "",
    seats: lobby.players.map((player) => player.name),
    others: (lookQueue ? [] : sea.ships.filter((item) => item.id !== sea.id && item.hp > 0)).map((item) => {
      const dx = item.x - ship.x;
      const dz = item.z - ship.z;
      const range = 48 / WORLD_R;
      return {
        id: item.id,
        name: item.name,
        hull: "",
        meters: Math.round(Math.hypot(dx, dz)),
        bx: (dx * ship.rx + dz * ship.rz) * range,
        by: -(dx * ship.fx + dz * ship.fz) * range,
        hp: item.hp,
        maxHp: 540,
        kills: item.kills ?? 0,
        score: item.score ?? item.kills ?? 0,
        born: item.born ?? 0,
        clearing: Boolean(item.clearing),
      };
    }),
  };
}

const BEST_KEY = "keelwake-best";

function readBest() {
  try {
    const value = Number(localStorage.getItem(BEST_KEY));
    return Number.isFinite(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

function storeBest(seconds: number) {
  try {
    localStorage.setItem(BEST_KEY, String(seconds));
  } catch {
    /* private mode */
  }
}

function hullColor(ratio: number) {
  if (ratio > 0.55) return "#3dbe6e";
  if (ratio > 0.28) return "#e2b23a";
  return "#d4534a";
}

const TUNE_ROWS: Array<{
  key: keyof typeof tune;
  label: string;
  min: number;
  max: number;
  step: number;
}> = [
  { key: "speed", label: "Speed", min: 10, max: 120, step: 0.5 },
  { key: "boost", label: "Boost", min: 1, max: 3, step: 0.01 },
  { key: "spool", label: "Boost spool", min: 0.2, max: 8, step: 0.1 },
  { key: "yaw", label: "Yaw", min: 0.2, max: 8, step: 0.05 },
  { key: "pitch", label: "Pitch", min: 0.2, max: 8, step: 0.05 },
  { key: "slew", label: "Slew", min: 1, max: 24, step: 0.1 },
  { key: "tap", label: "Tap", min: 0, max: 8, step: 0.05 },
  { key: "hold", label: "Hold extra", min: 0, max: 8, step: 0.05 },
  { key: "holdIn", label: "Hold time", min: 0.05, max: 2, step: 0.01 },
  { key: "roll", label: "Bank", min: 0, max: 2.5, step: 0.01 },
  { key: "jetZoom", label: "Jet zoom", min: 4, max: 80, step: 0.5 },
  { key: "ceiling", label: "Ceiling", min: 40, max: 900, step: 5 },
  { key: "levelWait", label: "Level delay", min: 0, max: 8, step: 0.05 },
  { key: "levelRate", label: "Level pull", min: 0, max: 3, step: 0.01 },
  { key: "flight", label: "Flight seconds", min: 5, max: 90, step: 1 },
  { key: "brake", label: "Brake seconds", min: 0.4, max: 4, step: 0.1 },
  { key: "crashRounds", label: "Crash rounds", min: 0, max: 20, step: 1 },
  { key: "gunInterval", label: "Gun interval", min: 0.02, max: 0.4, step: 0.01 },
  { key: "gunDamage", label: "Gun damage", min: 0.2, max: 30, step: 0.1 },
  { key: "gunLife", label: "Gun life", min: 0.2, max: 6, step: 0.05 },
  { key: "gunSpeed", label: "Gun speed", min: 40, max: 400, step: 5 },
  { key: "bullet", label: "Bullet size", min: 0.05, max: 1.5, step: 0.01 },
  { key: "bombDamage", label: "Bomb damage", min: 10, max: 600, step: 1 },
  { key: "bombWait", label: "Bomb cooldown", min: 0.1, max: 5, step: 0.05 },
  { key: "bombRadius", label: "Bomb radius", min: 4, max: 80, step: 1 },
  { key: "kablam", label: "Kablam size", min: 0.4, max: 2.8, step: 0.05 },
  { key: "chuteFall", label: "Chute drop", min: 1, max: 36, step: 0.5 },
  { key: "torpedoDamage", label: "Torpedo damage", min: 20, max: 500, step: 5 },
  { key: "torpedoWait", label: "Torpedo delay", min: 0.5, max: 30, step: 0.5 },
  { key: "torpedoSpeed", label: "Torpedo speed", min: 12, max: 90, step: 1 },
  { key: "enterHold", label: "To edge", min: 20, max: 160, step: 2 },
  { key: "pastEdge", label: "Past edge", min: 8, max: 120, step: 2 },
  { key: "birdTime", label: "Bird cam", min: 0.6, max: 8, step: 0.1 },
  { key: "birdLift", label: "Bird lift", min: 40, max: 480, step: 5 },
  { key: "helm", label: "Ship turn", min: 0.15, max: 1.4, step: 0.05 },
];

function StatsMenu() {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    installCrashLog();
    const id = window.setInterval(() => setTick((n) => n + 1), 400);
    return () => window.clearInterval(id);
  }, []);
  void tick;
  const gpu = perf.gpuMs < 0 ? "n/a" : `${perf.gpuMs.toFixed(1)} ms`;
  const rows = [
    ["FPS", perf.fps.toFixed(0)],
    ["CPU frame", `${perf.frameMs.toFixed(1)} ms`],
    ["GPU frame", gpu],
    ["Draw calls", String(perf.calls)],
    ["Triangles", String(perf.triangles)],
    ["Geometries", String(perf.geometries)],
    ["Textures", String(perf.textures)],
    ["Programs", String(perf.programs)],
    ["JS heap", perf.heap > 0 ? `${perf.heap.toFixed(0)} MB` : "n/a"],
    ["Context lost", String(perf.lost)],
    ["GPU", perf.renderer || "…"],
  ];
  return (
    <aside className="debug-card stats-card">
      <p className="debug-title">Stats · 6 hides</p>
      {rows.map(([label, value]) => (
        <p key={label} className="stat-row">
          <span>{label}</span>
          <span>{value}</span>
        </p>
      ))}
      <p className="debug-title">Run log</p>
      <pre className="stat-log">{perfLines().slice(-12).join("\n")}</pre>
    </aside>
  );
}
function TuneMenu() {
  const [, bump] = useState(0);
  return (
    <aside className="debug-card">
      <p className="debug-title">Plane · 5 hides</p>
      {TUNE_ROWS.map((row) => {
        const dirty = Math.abs(tune[row.key] - tuneDefaults[row.key]) > row.step / 2;
        return (
          <label key={row.key} className={dirty ? "debug-row is-dirty" : "debug-row"}>
            {row.key === "chuteFall" ? <span className="debug-title debug-split">Sea</span> : null}
            <span>{row.label}</span>
            <span>{Number(tune[row.key].toFixed(2))}</span>
            <input
              type="range"
              min={row.min}
              max={row.max}
              step={row.step}
              value={tune[row.key]}
              onInput={(event) => {
                const next = Number(event.currentTarget.value);
                tune[row.key] = next;
                saveTune();
                bump((n) => n + 1);
              }}
            />
          </label>
        );
      })}
      <button
        type="button"
        className="btn btn-ghost debug-reset"
        onClick={() => {
          resetTune();
          bump((n) => n + 1);
        }}
      >
        Reset
      </button>
    </aside>
  );
}

const LIGHT_ROWS: Array<{ key: keyof typeof glow; label: string }> = [
  { key: "jet", label: "Jet lights" },
  { key: "flame", label: "Boost flame" },
  { key: "mine", label: "Mine light" },
  { key: "bomb", label: "Bomb light" },
  { key: "boat", label: "Boat lights" },
  { key: "tower", label: "Tower lights" },
  { key: "chute", label: "Parachute light" },
  { key: "raft", label: "Health raft light" },
];

function LightMenu() {
  const [, bump] = useState(0);
  return (
    <aside className="debug-card lights-card">
      <p className="debug-title">Lights · 7 hides</p>
      <label className={skyHold.on ? "debug-row is-dirty" : "debug-row"}>
        <span>Day to night</span>
        <span>{skyHold.on ? skyHold.t.toFixed(2) : "auto"}</span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={skyHold.t}
          onInput={(event) => {
            skyHold.t = Number(event.currentTarget.value);
            skyHold.on = true;
            bump((n) => n + 1);
          }}
        />
      </label>
      {skyHold.on ? (
        <button
          type="button"
          className="btn btn-ghost debug-reset"
          onClick={() => {
            skyHold.on = false;
            bump((n) => n + 1);
          }}
        >
          Resume cycle
        </button>
      ) : null}
      {LIGHT_ROWS.map((row) => {
        const dirty = Math.abs(glow[row.key] - 1) > 0.02;
        return (
          <label key={row.key} className={dirty ? "debug-row is-dirty" : "debug-row"}>
            <span>{row.label}</span>
            <span>{glow[row.key].toFixed(2)}</span>
            <input
              type="range"
              min={0}
              max={4}
              step={0.05}
              value={glow[row.key]}
              onInput={(event) => {
                glow[row.key] = Number(event.currentTarget.value);
                bump((n) => n + 1);
              }}
            />
          </label>
        );
      })}
    </aside>
  );
}

function BotMenu() {
  const [, bump] = useState(0);
  const rows: Array<{
    label: string;
    key: keyof typeof botTune;
    min: number;
    max: number;
    step: number;
    text?: (value: number) => string;
  }> = [
    { label: "Bot ships", key: "ships", min: 1, max: 10, step: 1, text: (value) => `${Math.round(value)}` },
    { label: "Bot jets", key: "jets", min: 1, max: 10, step: 1, text: (value) => `${Math.round(value)}` },
    { label: "Bomb fall", key: "fall", min: 0.6, max: 12, step: 0.1, text: (value) => `${value.toFixed(1)}s` },
    { label: "Drop height", key: "height", min: 80, max: 1400, step: 10, text: (value) => `${Math.round(value)}` },
    { label: "Whistle", key: "whistle", min: 0, max: 2.5, step: 0.05 },
    { label: "Bomb size", key: "bomb", min: 0.4, max: 4, step: 0.05, text: (value) => `${value.toFixed(2)}x` },
  ];
  return (
    <aside className="debug-card">
      <p className="debug-title">Bots · 8 hides</p>
      {rows.map((row) => (
        <label key={row.key} className="debug-row">
          <span>{row.label}</span>
          <span>{row.text ? row.text(botTune[row.key]) : botTune[row.key].toFixed(2)}</span>
          <input
            type="range"
            min={row.min}
            max={row.max}
            step={row.step}
            value={botTune[row.key]}
            onInput={(event) => {
              botTune[row.key] = Number(event.currentTarget.value);
              bump((n) => n + 1);
            }}
          />
        </label>
      ))}
      <button
        type="button"
        className="btn btn-ghost debug-reset"
        disabled={(() => {
          const ready = sea.ships.filter(
            (item) => item.bot && item.hp > 0 && !item.clearing && fallsProgress(item.x, item.z) >= 0.5,
          );
          return ready.length === 0;
        })()}
        onClick={() => requestAtom()}
      >
        Drop atom bomb
      </button>
      <p className="debug-title debug-split">Out on sea</p>
      {(
        [
          { label: "Row shake", key: "shake", min: 0.1, max: 1.2, step: 0.02, text: (value: number) => `${value.toFixed(2)}s` },
          { label: "Sink pace", key: "sink", min: 0.35, max: 1.8, step: 0.02, text: (value: number) => `${value.toFixed(2)}×` },
          { label: "Falls cue", key: "falls", min: 0.32, max: 0.72, step: 0.01, text: (value: number) => value.toFixed(2) },
          { label: "Row slide", key: "slide", min: 0.15, max: 1.2, step: 0.02, text: (value: number) => `${value.toFixed(2)}s` },
          { label: "Row tip", key: "tip", min: 6, max: 42, step: 1, text: (value: number) => `${Math.round(value)}°` },
        ] as const
      ).map((row) => (
        <label key={row.key} className="debug-row">
          <span>{row.label}</span>
          <span>{row.text(boardTune[row.key])}</span>
          <input
            type="range"
            min={row.min}
            max={row.max}
            step={row.step}
            value={boardTune[row.key]}
            onInput={(event) => {
              boardTune[row.key] = Number(event.currentTarget.value);
              bump((n) => n + 1);
            }}
          />
        </label>
      ))}
    </aside>
  );
}

function clock(seconds: number) {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  const tenths = rem.toFixed(1).padStart(4, "0");
  return mins > 0 ? `${mins}:${tenths}` : `${rem.toFixed(1)}s`;
}

function hold(
  key: "port" | "starboard" | "ahead" | "astern" | "pull" | "push" | "gun" | "bomb",
  down: boolean,
) {
  touch[key] = down;
}

function nameTaken(name: string) {
  const key = name.trim().toLowerCase();
  if (!key) return false;
  return sea.names.some((item) => item.toLowerCase() === key);
}

function rollOpen() {
  for (let attempt = 0; attempt < 40; attempt++) {
    const rolled = rollCallsign();
    if (!nameTaken(rolled.name)) return rolled;
  }
  return rollCallsign();
}

function takingSeat() {
  const live = sea.ships.filter((item) => item.id !== sea.id && item.hp > 0 && !item.clearing);
  const bots = live.filter((item) => item.bot);
  const newest = (list: typeof bots) => {
    let picked = list[0];
    for (const bot of list) if ((bot.born || 0) > (picked.born || 0)) picked = bot;
    return picked;
  };
  if (sea.seat === "queue") {
    const incoming = bots.filter((bot) => fallsProgress(bot.x, bot.z) < 0.51);
    if (incoming.length > 0) return { join: true, out: newest(incoming).id };
  }
  if (live.length < 3 || bots.length === 0) return { join: true, out: "" };
  const past = bots.filter((bot) => fallsProgress(bot.x, bot.z) >= 0.51);
  const pool = past.length > 0 ? past : bots;
  return { join: true, out: newest(pool).id };
}

function signParts(full: string, hull: string) {
  const cut = full.lastIndexOf("-");
  const word = (cut > 0 ? full.slice(0, cut) : full).replace(/-/g, "").slice(0, 12);
  const code = (cut > 0 ? full.slice(cut + 1) : hull).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3);
  return { word, code };
}

export function Overlay({ onReady }: { onReady?: () => void }) {
  const [started, setStarted] = useState(() => ship.started);
  const [best, setBest] = useState(0);
  const [word, setWord] = useState(() => (typeof window === "undefined" ? "" : (window.__word ?? "")));
  const [code, setCode] = useState(() => (typeof window === "undefined" ? "" : (window.__code ?? "")));
  const [named, setNamed] = useState(() => typeof window !== "undefined" && Boolean(window.__word || window.__code));
  const [load, setLoad] = useState(() =>
    typeof window === "undefined" ? 0 : Math.round(window.__loadLead ?? 0),
  );
  const [snap, setSnap] = useState<Snap>(() => readSnap());
  const autoName = useRef(true);
  const nameLocked = useRef(false);
  const boardList = useRef<HTMLUListElement>(null);
  const boardSpots = useRef(new Map<string, number>());
  const knownBoard = useRef(new Map<string, { name: string; score: number; born: number }>());
  const farewell = useRef(new Map<string, { id: string; name: string; score: number; born: number; at: number }>());
  const boardSeeded = useRef(false);
  const boardArm = useRef(0);
  const shownIds = useRef(new Set<string>());
  const bumpBoard = useRef(() => {});
  const [boardTick, setBoardTick] = useState(0);
  bumpBoard.current = () => setBoardTick((n) => n + 1);
  const gunPad = useRef<HTMLButtonElement>(null);
  const aaPad = useRef<HTMLButtonElement>(null);
  const dock = useRef<HTMLDivElement>(null);
  const wordRef = useRef(word);
  const codeRef = useRef(code);
  wordRef.current = word;
  codeRef.current = code;
  const [debug, setDebug] = useState(false);
  const [stats, setStats] = useState(false);
  const [lights, setLights] = useState(false);
  const [bots, setBots] = useState(false);
  const [dropping, setDropping] = useState(false);
  const [heldOut, setHeldOut] = useState("");
  const [onBoard, setOnBoard] = useState(false);
  const armed = named && load >= 100;
  const armedRef = useRef(false);
  const onReadyRef = useRef(onReady);
  armedRef.current = armed;
  onReadyRef.current = onReady;

  useEffect(() => bindInput(), []);

  useEffect(() => {
    let frame = 0;
    const tick = () => {
      const controls = readControls();
      const waiting = ship.enter > 0.04 && !shot.active;
      dock.current?.classList.toggle("is-waiting", waiting);
      const press = (label: string, on: boolean) => {
        dock.current?.querySelector(`[aria-label="${label}"]`)?.classList.toggle("is-down", on);
      };
      if (waiting) {
        press("Launch", controls.launchHeld);
        press("Gun", controls.gunHeld);
        press("Anti-air", controls.gunHeld);
        press("Brake", controls.brakeHeld);
        press("Torpedo", controls.torpedoHeld);
        press("Mine", controls.bombHeld);
        press("Bomb", controls.bombHeld);
        press("Boost", controls.boostHeld);
      } else {
        press("Launch", false);
        press("Brake", false);
        press("Torpedo", false);
        press("Mine", false);
        press("Bomb", false);
        press("Boost", false);
        gunPad.current?.classList.toggle("is-down", controls.gunHeld);
        aaPad.current?.classList.toggle("is-down", controls.gunHeld);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!lookQueue && !lookFit) return;
    ship.started = true;
    setStarted(true);
  }, []);

  useEffect(() => {
    const onResume = (event: Event) => {
      const detail = (event as CustomEvent<{ name?: string }>).detail;
      if (!detail?.name) return;
      ship.name = detail.name;
      ship.pendingDrop = false;
      ship.started = true;
      setStarted(true);
      setDropping(false);
      window.setTimeout(focusHelm, 0);
      try {
        startEngine();
      } catch {
        /* sound is optional */
      }
    };
    window.addEventListener("keel-resume", onResume);
    if (ship.started) setStarted(true);
    return () => window.removeEventListener("keel-resume", onResume);
  }, []);

  useEffect(() => {
    const again = () => {
      run.falling = false;
      run.over = false;
      run.fallAge = 0;
      wreck.sinking = false;
      ship.started = false;
      setStarted(false);
      setOnBoard(false);
      setHeldOut("");
      autoName.current = false;
      nameLocked.current = false;
      const parts = signParts(ship.name, ship.hull);
      if (parts.word) {
        wordRef.current = parts.word;
        codeRef.current = parts.code || ship.hull;
        setWord(parts.word);
        setCode(parts.code || ship.hull);
      }
    };
    window.addEventListener("keel-again", again);
    return () => window.removeEventListener("keel-again", again);
  }, []);

  useEffect(() => {
    const rolled = adoptPlayerSign();
    if (window.__word || window.__code) {
      setNamed(true);
      return;
    }
    const parts = signParts(rolled.name, rolled.hull);
    setWord(parts.word);
    setCode(parts.code);
    setNamed(true);
  }, []);

  useEffect(() => {
    connectSea("Spectator", true);
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setDropping(sea.skybombs.length > 0), 80);
    return () => window.clearInterval(id);
  }, []);

  useLayoutEffect(() => {
    window.__bootOwned = true;
    const typing = document.activeElement instanceof HTMLElement ? document.activeElement.id : "";
    onReadyRef.current?.();
    if (typing === "ship-word" || typing === "ship-code") {
      requestAnimationFrame(() => {
        const field = document.getElementById(typing);
        if (field instanceof HTMLElement) field.focus();
      });
    }
    const startedAt = window.__bootAt ?? performance.now();
    let slowFrom: number | null = null;
    let raf = 0;
    const tick = () => {
      const now = performance.now();
      const elapsed = now - startedAt;
      const real = bootPercent();
      let shown: number;
      if (real >= 100) {
        shown = 100;
      } else if (elapsed < 900) {
        shown = (elapsed / 900) * 25;
      } else if (elapsed < 3900 && real < 75) {
        shown = 25 + ((elapsed - 900) / 3000) * 50;
      } else {
        if (slowFrom == null) slowFrom = elapsed < 3900 ? now : startedAt + 3900;
        const slow = Math.min(1, (now - slowFrom) / 6000);
        shown = 75 + slow * 20;
      }
      const next = Math.round(shown);
      setLoad((prev) => (prev === next ? prev : next));
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    const sync = () => setDebug(debugOpen);
    window.addEventListener("keel-debug", sync);
    return () => window.removeEventListener("keel-debug", sync);
  }, []);

  useEffect(() => {
    const sync = () => setLights(lightsOpen);
    window.addEventListener("keel-lights", sync);
    return () => window.removeEventListener("keel-lights", sync);
  }, []);

  useEffect(() => {
    const sync = () => setBots(botsOpen);
    window.addEventListener("keel-bots", sync);
    return () => window.removeEventListener("keel-bots", sync);
  }, []);

  useEffect(() => {
    const sync = () => setStats(statsOpen);
    window.addEventListener("keel-stats", sync);
    return () => window.removeEventListener("keel-stats", sync);
  }, []);

  useEffect(() => {
    setBest(readBest());
  }, []);

  useEffect(() => {
    const sync = () => {
      setSnap(readSnap());
      if (ship.started || !autoName.current) return;
      const current = `${wordRef.current}-${codeRef.current}`;
      if (!nameTaken(current)) return;
      const rolled = rollOpen();
      const parts = signParts(rolled.name, rolled.hull);
      wordRef.current = parts.word;
      codeRef.current = parts.code;
      setWord(parts.word);
      setCode(parts.code);
    };
    const id = window.setInterval(sync, 100);
    window.addEventListener("keel-sea", sync);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("keel-sea", sync);
    };
  }, []);

  useEffect(() => {
    if (!started) return;
    const focus = window.setTimeout(focusHelm, 0);
    return () => window.clearTimeout(focus);
  }, [started]);

  useEffect(() => {
    if (!started || !snap.over || snap.score <= best) return;
    storeBest(snap.score);
    setBest(snap.score);
  }, [started, snap.over, snap.score, best]);

  const reroll = () => {
    const rolled = rollOpen();
    const parts = signParts(rolled.name, rolled.hull);
    autoName.current = true;
    wordRef.current = parts.word;
    codeRef.current = parts.code;
    setWord(parts.word);
    setCode(parts.code);
  };

  const begin = () => {
    if (!armedRef.current) return;
    const call = word.trim().replace(/-/g, "").slice(0, 12) || "Alpha";
    const mark = code.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3) || "100";
    ship.name = `${call}-${mark}`;
    ship.hull = mark;
    resetRun();
    const take = takingSeat();
    setOnBoard(take.join);
    setHeldOut(take.out);
    setDropping(true);
    setSnap(readSnap());
    const placed = deploySea(ship.name);
    ship.pendingDrop = !placed;
    ship.started = true;
    setStarted(true);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    try {
      savePlayerName(ship.name, mark);
    } catch {
      /* name can still be used this session */
    }
    try {
      startEngine();
    } catch {
      /* sound is optional */
    }
    try {
      acknowledgeHeld();
    } catch {
      /* edges catch up on the next press */
    }
    window.setTimeout(focusHelm, 0);
  };

  useEffect(() => {
    const wake = () => {
      try {
        startEngine();
      } catch {
        /* sound is optional */
      }
    };
    window.addEventListener("pointerdown", wake);
    return () => window.removeEventListener("pointerdown", wake);
  }, []);

  useEffect(() => {
    if (started) return;
    let spaceDown = false;
    const onKey = (event: KeyboardEvent) => {
      if (ship.started || nameLocked.current) return;
      const space = event.key === " " || event.code === "Space";
      if (space) {
        if (event.repeat) return;
        if (event.type === "keydown") {
          spaceDown = true;
          event.preventDefault();
          return;
        }
        if (event.type !== "keyup" || !spaceDown) return;
        spaceDown = false;
        event.preventDefault();
        begin();
        return;
      }
      if (event.type !== "keydown" || event.key !== "Enter") return;
      event.preventDefault();
      begin();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
    };
  }, [started, word, code]);

  const youOn = started && snap.hp > 0 && (onBoard || snap.seat === "play");
  const meShip = sea.ships.find((item) => item.id === sea.id);
  const youDown = started && (run.falling || run.over || snap.hp <= 0);
  const deckReady = (item: { x: number; z: number }) => fallsProgress(item.x, item.z) >= boardTune.falls;
  const meWaiting = Boolean(meShip && meShip.hp > 0 && !deckReady(meShip));
  const incomingIds = new Set(
    sea.ships.filter((item) => item.hp > 0 && !item.clearing && !deckReady(item)).map((item) => item.id),
  );
  const youId = sea.id || "you";
  type BoardRow = {
    id: string;
    name: string;
    score: number;
    hull: number;
    born: number;
    you: boolean;
    sunk: boolean;
    incoming: boolean;
  };
  const alive = new Map<string, { name: string; score: number; born: number }>();
  const pool: BoardRow[] = [];
  if (youOn && !youDown) {
    const row: BoardRow = {
      id: youId,
      name: snap.name,
      score: snap.killCount,
      hull: snap.hp / Math.max(1, snap.maxHp),
      born: meShip?.born ?? 1e9,
      you: true,
      sunk: false,
      incoming: meWaiting,
    };
    pool.push(row);
    alive.set(row.id, { name: row.name, score: row.score, born: row.born });
  }
  for (const peer of snap.others) {
    if (peer.hp <= 0) continue;
    const row: BoardRow = {
      id: peer.id,
      name: peer.name,
      score: peer.kills,
      hull: peer.hp / Math.max(1, peer.maxHp),
      born: peer.born || 1e9,
      you: false,
      sunk: false,
      incoming: incomingIds.has(peer.id),
    };
    pool.push(row);
    alive.set(row.id, { name: row.name, score: row.score, born: row.born });
  }
  if (!started || !sea.on) {
    knownBoard.current.clear();
    farewell.current.clear();
    shownIds.current.clear();
    boardSeeded.current = false;
  } else if (!boardSeeded.current) {
    const meHere = alive.has(youId);
    if (meHere && sea.ships.length > 0) {
      knownBoard.current = alive;
      boardSeeded.current = true;
      boardArm.current = performance.now() + 1600;
    }
  } else {
    for (const id of [...farewell.current.keys()]) {
      if (alive.has(id)) farewell.current.delete(id);
    }
    if (performance.now() >= boardArm.current) {
      for (const [id, info] of knownBoard.current) {
        if (!alive.has(id) && !farewell.current.has(id)) {
          farewell.current.set(id, { id, ...info, at: performance.now() });
        }
      }
    }
    const listed = new Set(shownIds.current);
    knownBoard.current = alive;
    const pending = [...farewell.current.values()];
    const arriving = pool.filter((row) => !row.incoming && !listed.has(row.id));
    while (arriving.length > 0 && pending.length > 0) {
      const drop = pending.shift();
      if (!drop) break;
      farewell.current.delete(drop.id);
      arriving.shift();
    }
    const cap = (8.6 + Math.max(12, Math.min(180, tune.enterHold)) / (14.4 * 0.78) + 4) * 1000;
    const now = performance.now();
    for (const ex of [...farewell.current.values()]) {
      if (now - ex.at > cap) farewell.current.delete(ex.id);
    }
  }
  const exits = [...farewell.current.values()];
  pool.sort((a, b) => b.score - a.score || a.born - b.born);
  const steady = pool.filter((row) => !row.incoming && row.id !== heldOut);
  const later = pool.filter((row) => row.id === heldOut && !row.incoming);
  const livingRows = [...steady, ...later].slice(0, Math.max(0, 3 - exits.length));
  let boardRows: BoardRow[] = [
    ...livingRows,
    ...exits.map((ex) => ({
      id: ex.id,
      name: ex.name,
      score: ex.score,
      hull: 0,
      born: ex.born,
      you: false,
      sunk: true,
      incoming: false,
    })),
  ];
  if (boardRows.length === 0 && (lookQueue || lookFit)) {
    boardRows = lookShips.map((peer) => ({
      id: peer.id,
      name: peer.name,
      score: 0,
      hull: peer.hull,
      born: 1e9,
      you: false,
      sunk: false,
      incoming: false,
    }));
  }
  boardRows.sort((a, b) => {
    if (a.sunk !== b.sunk) return a.sunk ? 1 : -1;
    return b.score - a.score || a.born - b.born;
  });
  const sunkRows = boardRows.filter((row) => row.sunk);
  boardRows = [...boardRows.filter((row) => !row.sunk).slice(0, 3), ...sunkRows];
  for (const id of farewell.current.keys()) {
    if (!boardRows.some((row) => row.sunk && row.id === id)) farewell.current.delete(id);
  }
  if (started && sea.on) {
    shownIds.current = new Set(boardRows.filter((row) => !row.sunk).map((row) => row.id));
  }
  void boardTick;

  useLayoutEffect(() => {
    const list = boardList.current;
    if (!list) {
      boardSpots.current.clear();
      return;
    }
    const had = boardSpots.current.size > 0;
    const items = [...list.querySelectorAll<HTMLLIElement>("[data-row]")];
    const seen = new Set<string>();
    for (const item of items) {
      const id = item.dataset.row || "";
      seen.add(id);
      const next = item.offsetTop;
      const prev = boardSpots.current.get(id);
      boardSpots.current.set(id, next);
      if (item.dataset.sink === "1") {
        if (item.dataset.sinkPlay === "1" || item.dataset.sinkPlay === "live") continue;
        item.dataset.sinkPlay = "1";
        const arm = () => {
          item.dataset.sinkPlay = "live";
        };
        const dy = prev == null ? 0 : prev - next;
        if (Math.abs(dy) >= 2) {
          item.getAnimations().forEach((clip) => clip.cancel());
          const hop = dy > 0;
          item.style.zIndex = hop ? "3" : "1";
          const hopClip = item.animate(
            [
              { transform: `translate(0px, ${dy}px)` },
              {
                transform: hop ? `translate(-16px, ${dy * 0.42}px)` : `translate(8px, ${dy * 0.58}px)`,
                offset: 0.46,
              },
              { transform: "translate(0px, 0px)" },
            ],
            { duration: 520, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
          );
          hopClip.onfinish = () => {
            item.style.zIndex = "";
            arm();
          };
        } else arm();
        continue;
      }
      if (prev == null) {
        if (had) {
          item.animate(
            [{ transform: "translateX(118%)" }, { transform: "translateX(0px)" }],
            { duration: Math.max(0.15, boardTune.slide) * 1000, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
          );
        }
        continue;
      }
      const dy = prev - next;
      if (Math.abs(dy) < 2) continue;
      item.getAnimations().forEach((clip) => clip.cancel());
      const hop = dy > 0;
      item.style.zIndex = hop ? "3" : "1";
      const clip = item.animate(
        [
          { transform: `translate(0px, ${dy}px)` },
          {
            transform: hop ? `translate(-16px, ${dy * 0.42}px)` : `translate(8px, ${dy * 0.58}px)`,
            offset: 0.46,
          },
          { transform: "translate(0px, 0px)" },
        ],
        { duration: 520, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      );
      clip.onfinish = () => {
        item.style.zIndex = "";
      };
    }
    for (const id of boardSpots.current.keys()) if (!seen.has(id)) boardSpots.current.delete(id);
  });

  useEffect(() => {
    let frame = 0;
    const paint = () => {
      const list = boardList.current;
      if (list) {
        const cue = boardTune.falls;
        const outside = Math.max(12, Math.min(180, tune.enterHold));
        const start = (15 - outside) / 30;
        const span = Math.max(0.08, cue - start);
        let fp = start;
        let born = -1;
        for (const ship of sea.ships) {
          if (ship.hp <= 0 || ship.clearing) continue;
          const here = fallsProgress(ship.x, ship.z);
          if (here >= cue) continue;
          const age = ship.born || 0;
          if (age >= born) {
            born = age;
            fp = here;
          }
        }
        const approach = Math.max(0, Math.min(1, (fp - start) / span));
        const paced = Math.min(1, approach * Math.max(0.2, boardTune.sink));
        const tip = Math.max(6, boardTune.tip);
        const now = performance.now();
        for (const item of list.querySelectorAll<HTMLLIElement>("[data-sink='1']")) {
          if (item.dataset.sinkPlay !== "live") continue;
          const note = farewell.current.get(item.dataset.row || "");
          const age = note ? (now - note.at) / 1000 : 0;
          const shake = Math.max(0.1, boardTune.shake);
          let x = 0;
          let rot = -tip * paced;
          if (age < shake) {
            const wobble = Math.sin((age / shake) * Math.PI * 3);
            x = wobble * 3.5;
            rot += wobble * -1.4;
          }
          item.style.transformOrigin = "right center";
          item.style.transform = `translate(${x.toFixed(2)}px, ${(paced * 6).toFixed(2)}px) rotate(${rot.toFixed(2)}deg)`;
        }
      }
      frame = requestAnimationFrame(paint);
    };
    frame = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div className="overlay">
      <div id="sea-veil" className="sea-veil" aria-hidden="true" />
      {(debug || lights || stats || bots) && (
        <div
          className="debug-dock"
          style={{
            width: `min(${[debug, bots, lights, stats].filter(Boolean).length * 276}px, calc(100vw - 24px))`,
          }}
        >
          {debug ? <TuneMenu /> : null}
          {bots ? <BotMenu /> : null}
          {lights ? <LightMenu /> : null}
          {stats ? <StatsMenu /> : null}
        </div>
      )}
      <aside className="board" aria-label="Out on sea">
          <p className="kicker board-kicker">
            <span>Out on sea</span>
            <span>Score</span>
          </p>
          <ul ref={boardList}>
            {boardRows.map((row) => (
                <li
                  key={row.id}
                  data-row={row.id}
                  data-sink={row.sunk ? "1" : undefined}
                  className={row.you ? "board-you" : row.sunk ? "board-sinking" : undefined}
                >
                  <span className="board-name">
                    <Compass size={14} strokeWidth={2} aria-hidden="true" />
                    {row.name}
                  </span>
                  <span className="board-score">{Math.floor(row.score)}</span>
                  <span className="board-track" aria-hidden="true">
                    <span
                      style={{
                        transform: `scaleX(${row.sunk ? 0 : Math.max(0.04, Math.min(1, row.hull))})`,
                        background: hullColor(row.hull),
                      }}
                    />
                  </span>
                  {row.you ? (
                    <div className="meter" aria-label="Speed">
                      <span
                        className="meter-fill"
                        style={{
                          transform: `scaleX(${Math.min(1, Math.abs(snap.knots) / ((16 / 0.65) * 1.94384))})`,
                        }}
                      />
                    </div>
                  ) : null}
                </li>
              ))}
          </ul>
          {started && snap.queue > 0 ? <p className="board-queue">Queue: {snap.queue}</p> : null}
          <div className="radar" aria-hidden="true">
            <span className="blip blip-you" />
            {snap.others.map((peer) => (
              <span
                key={peer.id}
                className="blip"
                style={{ transform: `translate(${peer.bx.toFixed(1)}px, ${peer.by.toFixed(1)}px)` }}
              />
            ))}
          </div>
        </aside>
      {!started && !dropping ? (
        <div className="scrim">
          <section className="panel">
            <div className="title-mark">
              <div className="title-group">
                <div className="title-slot">
                  <h1 className="title">
                    <img className="title-logo" src={logo} alt="Ship-Wrekt" />
                  </h1>
                </div>
                <svg className="title-squiggle" viewBox="0 0 410 44" preserveAspectRatio="none" aria-hidden="true" strokeLinecap="round" strokeLinejoin="round">
                <path
                  d="M 9.6 8 L 18.6 10.1 L 28.4 11.4 L 37.7 11.4 L 48.5 11.5 L 56.7 10.5 L 67.7 8.7 L 74.4 7.9 L 86.2 8.4 L 96.1 9 L 102.7 8.5 L 109.5 8.2 L 117.3 7.2 L 126.4 5.4 L 137.5 4.1 L 147.5 3.4 L 157.7 2.9 L 165.7 2.7 L 177.7 3.7 L 188.1 5.3 L 195.8 6 L 202.7 6 L 211.4 6.6 L 220.1 7.7 L 231.2 9.5 L 238.9 9.5 L 248 10.3 L 256.6 11.8 L 266.6 11.7 L 274.6 12 L 282.9 11.1 L 293.6 11.4 L 301.4 10.6 L 308.3 9 L 315.7 8.5 L 324.7 8.2 L 335.2 7.2 L 345.3 5.7 L 354.1 3.8 L 362.1 2 L 373 2 L 384.4 1.6 L 393 0.9 L 403.1 1.4"
                  fill="none"
                  stroke="#dcdde1"
                  strokeWidth="3.2"
                />
                <path
                  d="M 9.6 17.6 L 18.6 19.7 L 28.4 21 L 37.7 21 L 48.5 21.1 L 56.7 20.1 L 67.7 18.3 L 74.4 17.5 L 86.2 18 L 96.1 18.6 L 102.7 18.1 L 109.5 17.8 L 117.3 16.8 L 126.4 15 L 137.5 13.7 L 147.5 13 L 157.7 12.5 L 165.7 12.3 L 177.7 13.3 L 188.1 14.9 L 195.8 15.6 L 202.7 15.6 L 211.4 16.2 L 220.1 17.3 L 231.2 19.1 L 238.9 19.1 L 248 19.9 L 256.6 21.4 L 266.6 21.3 L 274.6 21.6 L 282.9 20.7 L 293.6 21 L 301.4 20.2 L 308.3 18.6 L 315.7 18.1 L 324.7 17.8 L 335.2 16.8 L 345.3 15.3 L 354.1 13.4 L 362.1 11.6 L 373 11.6 L 384.4 11.2 L 393 10.5 L 403.1 11"
                  fill="none"
                  stroke="#dcdde1"
                  strokeWidth="3.2"
                />
                <path
                  d="M 9.6 27.2 L 18.6 29.3 L 28.4 30.6 L 37.7 30.6 L 48.5 30.7 L 56.7 29.7 L 67.7 27.9 L 74.4 27.1 L 86.2 27.6 L 96.1 28.2 L 102.7 27.7 L 109.5 27.4 L 117.3 26.4 L 126.4 24.6 L 137.5 23.3 L 147.5 22.6 L 157.7 22.1 L 165.7 21.9 L 177.7 22.9 L 188.1 24.5 L 195.8 25.2 L 202.7 25.2 L 211.4 25.8 L 220.1 26.9 L 231.2 28.7 L 238.9 28.7 L 248 29.5 L 256.6 31 L 266.6 30.9 L 274.6 31.2 L 282.9 30.3 L 293.6 30.6 L 301.4 29.8 L 308.3 28.2 L 315.7 27.7 L 324.7 27.4 L 335.2 26.4 L 345.3 24.9 L 354.1 23 L 362.1 21.2 L 373 21.2 L 384.4 20.8 L 393 20.1 L 403.1 20.6"
                  fill="none"
                  stroke="#dcdde1"
                  strokeWidth="3.2"
                />
              </svg>
              </div>
            </div>
            <div className="name-block">
              <label className="field-label name-label-word" htmlFor="ship-word">
                Custom ship name
              </label>
              <span className="name-label-dash" aria-hidden="true">
                -
              </span>
              <div className="name-side">
                <span className="field-label name-label-code">
                  <label htmlFor="ship-code">CVN</label>
                  <span className="hull-info">
                    <button
                      type="button"
                      className="hull-info-mark"
                      aria-describedby="cvn-tip"
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={(event) => event.preventDefault()}
                    >
                      i
                    </button>
                    <div className="hull-info-tip" id="cvn-tip" role="tooltip">
                      <img className="hull-info-shot" src={deckShot} alt="Hull number painted on the flight deck" />
                      <p className="hull-info-copy">
                        CVN is the hull code for a nuclear-powered aircraft carrier. ..usually numbers, can be any 3
                        characters for this game
                      </p>
                      <p className="hull-info-keys">
                        C = Cruiser Class · V = Fixed Winged Aircraft · N = Nuclear Propulsion
                      </p>
                    </div>
                  </span>
                </span>
              </div>
              <input
                id="ship-word"
                className="field name-word"
                value={word}
                maxLength={12}
                autoComplete="off"
                spellCheck={false}
                suppressHydrationWarning
                onFocus={() => {
                  nameLocked.current = true;
                }}
                onChange={(event) => {
                  autoName.current = false;
                  nameLocked.current = true;
                  setWord(event.target.value.replace(/-/g, "").slice(0, 12));
                }}
              />
              <span className="name-dash" aria-hidden="true">
                -
              </span>
              <div className="name-side">
                <input
                  id="ship-code"
                  className="field name-code"
                  value={code}
                  maxLength={3}
                  autoComplete="off"
                  spellCheck={false}
                  suppressHydrationWarning
                  onFocus={() => {
                    nameLocked.current = true;
                  }}
                  onChange={(event) => {
                    autoName.current = false;
                    nameLocked.current = true;
                    setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3));
                  }}
                />
                <div className="name-roll-slot">
                  <button
                    type="button"
                    className="btn btn-ghost name-roll"
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={(event) => {
                      event.preventDefault();
                      reroll();
                    }}
                  >
                    Random
                  </button>
                </div>
              </div>
            </div>
            {armed ? (
              <button
                type="button"
                className="btn btn-primary play-btn"
                onPointerDown={(event) => {
                  event.stopPropagation();
                  begin();
                }}
                onClick={(event) => {
                  event.preventDefault();
                  begin();
                }}
              >
                Deploy carrier
              </button>
            ) : (
              <div className="load-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={load}>
                <span className="load-fill" suppressHydrationWarning style={{ transform: `scaleX(${load / 100})` }} />
                <span className="load-label" suppressHydrationWarning>Loading.. {load}%</span>
                <span
                  className="load-label load-label-ink"
                  suppressHydrationWarning
                  style={{ clipPath: `inset(0 ${100 - load}% 0 0)` }}
                >
                  Loading.. {load}%
                </span>
              </div>
            )}
            <p className="legend legend-inline">
              Space = Deploy, until a name box is clicked · W = Ahead · S = Astern · A = Left · D = Right · J = Anti-Air · K = Mine · L = Boost · I = Torpedo or jet brake · Space = Launch
            </p>
          </section>
        </div>
      ) : snap.over ? (
        <div className="scrim">
          <section className="panel" role="status">
            <p className="kicker edge-title">Your ship fell!</p>
            <p className="edge-score">
              <span>Score</span>
              {Math.floor(snap.killCount)}
            </p>
            <ul className="key-list">
              <li>
                <span>Dealt</span>
                {Math.round(snap.dealt)}
              </li>
              <li>
                <span>Taken</span>
                {Math.round(snap.taken)}
              </li>
            </ul>
            <p className="lede">
              {snap.score > 0 && snap.score >= best ? "New best." : best > 0 ? `Best ${clock(best)}.` : ""}
            </p>
            <button
              type="button"
              className="btn btn-primary play-btn"
              onPointerDown={(event) => {
                event.stopPropagation();
                window.dispatchEvent(new Event("keel-again"));
              }}
              onClick={(event) => {
                event.preventDefault();
                window.dispatchEvent(new Event("keel-again"));
              }}
            >
              Main menu
            </button>
            <p className="legend legend-inline">Space = Main menu</p>
          </section>
        </div>
      ) : (
        <>
          {snap.sinking ? (
            <section className="panel sink-card" role="status">
              <p className="kicker">Sunk by {snap.sunkBy}</p>
              <ul className="key-list">
                <li className="sink-time">
                  <span>Time survived</span>
                  {clock(snap.lived)}
                </li>
                <li className="sink-kills">
                  <span>Kills</span>
                  {snap.killCount}
                </li>
                <li className="sink-damage">
                  <span>Dealt</span>
                  {Math.round(snap.dealt)}
                </li>
                <li className="sink-damage">
                  <span>Taken</span>
                  {Math.round(snap.taken)}
                </li>
              </ul>
              <button
                type="button"
                className="btn btn-primary play-btn"
                onPointerDown={(event) => {
                  event.stopPropagation();
                  window.dispatchEvent(new Event("keel-again"));
                }}
                onClick={(event) => {
                  event.preventDefault();
                  window.dispatchEvent(new Event("keel-again"));
                }}
              >
                Main menu
              </button>
              <p className="legend legend-inline">Space = Main menu</p>
            </section>
          ) : null}
          <div className="kill-feed">
            {snap.planes.map((note) => (
              <p
                key={`plane-${note.id}`}
                className="kill-note"
                style={{ opacity: note.age < 3 ? 1 : Math.max(0, 1 - (note.age - 3) / 1.4) }}
              >
                {boldNames(sayYou(note.line))}
              </p>
            ))}
            {snap.kills.map((note) => (
              <p
                key={note.id}
                className="kill-note"
                style={{ opacity: note.age < 3 ? 1 : Math.max(0, 1 - (note.age - 3) / 1.4) }}
              >
                {boldNames(
                  `${youName(note.killer)} killed: 1st ${youName(note.firstName)} ${note.first}%${note.secondName === "—" ? "" : ` · 2nd ${youName(note.secondName)} ${note.second}%`}`,
                )}
              </p>
            ))}
          </div>
          {started ? <Online name={ship.name} /> : null}
          {started && snap.seat === "queue" ? (
            <section className="queue-card">
              <p className="queue-place">
                Queue: {lookQueue ? 1 : snap.ahead + 1}/
                {lookQueue
                  ? 4
                  : Math.max(
                      snap.ahead + 1,
                      sea.ships.filter((item) => !item.bot && item.hp > 0).length + snap.queue,
                    )}
              </p>
              <p className="queue-spec">Spectating...</p>
              <div className="queue-cams">
                <p className="queue-who">{snap.watching || "the fight"}</p>
                <button type="button" className="cam-arrow" aria-label="Next ship" onClick={() => cycleWatch(1)}>
                  {">"}
                </button>
              </div>
            </section>
          ) : null}
          {started && snap.seat !== "queue" ? <Stick /> : null}
          {started && snap.seat !== "queue" ? (
            <div className="side-dock" ref={dock}>
              <button
                type="button"
                className={`jet-timer${
                  (snap.flying ? snap.left / tune.flight : snap.launch > 0 ? 1 - snap.launch / LAUNCH_COOLDOWN : 1) >=
                  0.995
                    ? " is-full"
                    : ""
                }`}
                aria-label="Launch"
                style={{
                  ["--jet" as string]: `${
                    snap.flying ? snap.left / tune.flight : snap.launch > 0 ? 1 - snap.launch / LAUNCH_COOLDOWN : 1
                  }turn`,
                }}
                onPointerDown={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  requestLaunch();
                }}
              >
                <span className="jet-timer-ring" />
                <img className="jet-timer-mark" src="/jet-icon.png" alt="" />
              </button>
              <div className="helm-row">
                <div className="dial-col">
                  {snap.flying ? (
                    <button
                      type="button"
                      className="torpedo-timer gun-pad is-full"
                      aria-label="Gun"
                      ref={gunPad}
                      onPointerDown={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        event.currentTarget.setPointerCapture(event.pointerId);
                        touch.gun = true;
                      }}
                      onPointerUp={() => {
                        touch.gun = false;
                      }}
                      onPointerCancel={() => {
                        touch.gun = false;
                      }}
                    >
                      <span className="torpedo-timer-ring" />
                      <svg className="mine-pad-mark gun-mark" viewBox="0 0 32 32" aria-hidden="true">
                        <path d="M5 25.5 13 17.5" />
                        <path d="M9 27.5 17 19.5" />
                        <path d="M13 29.5 21 21.5" />
                        <ellipse cx="15.2" cy="15.2" rx="2.3" ry="1.15" transform="rotate(-45 15.2 15.2)" />
                        <ellipse cx="19.2" cy="17.2" rx="2.3" ry="1.15" transform="rotate(-45 19.2 17.2)" />
                        <ellipse cx="23.2" cy="19.2" rx="2.3" ry="1.15" transform="rotate(-45 23.2 19.2)" />
                      </svg>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="aa-pad is-full"
                      aria-label="Anti-air"
                      ref={aaPad}
                      onPointerDown={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        event.currentTarget.setPointerCapture(event.pointerId);
                        touch.gun = true;
                      }}
                      onPointerUp={() => {
                        touch.gun = false;
                      }}
                      onPointerCancel={() => {
                        touch.gun = false;
                      }}
                    >
                      <span className="aa-pad-ring" />
                      <svg className="aa-pad-mark" viewBox="0 0 32 32" aria-hidden="true">
                        <path d="M10 24V14" />
                        <path d="M16 24V12" />
                        <path d="M10 12V7" />
                        <path d="M16 10V5" />
                        <path d="M7 24h12" />
                      </svg>
                    </button>
                  )}
                  {snap.flying ? (
                    <button
                      type="button"
                      className={`torpedo-timer${snap.brake > 0 ? "" : " is-full"}`}
                      aria-label="Brake"
                      style={{
                        ["--fish" as string]: `${snap.brake > 0 ? 1 - snap.brake / TORPEDO_RELOAD : 1}turn`,
                      }}
                      onPointerDown={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        event.currentTarget.setPointerCapture(event.pointerId);
                        touch.brake = true;
                      }}
                      onPointerUp={() => {
                        touch.brake = false;
                      }}
                      onPointerCancel={() => {
                        touch.brake = false;
                      }}
                    >
                      <span className="torpedo-timer-ring" />
                      <svg className="mine-pad-mark" viewBox="0 0 32 32" aria-hidden="true">
                        <path d="M22 6 12 16 22 26" />
                        <path d="M14 6 4 16 14 26" />
                      </svg>
                    </button>
                  ) : (
                  <button
                    type="button"
                    className={`torpedo-timer${snap.torpedo > 0 ? "" : " is-full"}`}
                    aria-label="Torpedo"
                    style={{
                      ["--fish" as string]: `${snap.torpedo > 0 ? 1 - snap.torpedo / Math.max(0.05, tune.torpedoWait) : 1}turn`,
                    }}
                    onPointerDown={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      event.currentTarget.setPointerCapture(event.pointerId);
                      touch.torpedo = true;
                    }}
                    onPointerUp={() => {
                      touch.torpedo = false;
                    }}
                    onPointerCancel={() => {
                      touch.torpedo = false;
                    }}
                  >
                    <span className="torpedo-timer-ring" />
                    <svg className="torpedo-timer-mark" viewBox="0 0 64 28" aria-hidden="true">
                      <path
                        fill="#ff3a2a"
                        stroke="#1a0908"
                        strokeWidth="1.4"
                        strokeLinejoin="round"
                        d="M10 14c0-4 6-6 12-6h22l6-5 2 5h4l4-3v8l-4-3h-4l-2 5-6-5H22c-6 0-12-2-12-6z"
                      />
                    </svg>
                  </button>
                  )}
                  <button
                    type="button"
                    className={`mine-pad${(snap.flying ? snap.bomb : snap.mine) > 0 ? "" : " is-full"}`}
                    aria-label={snap.flying ? "Bomb" : "Mine"}
                    style={{
                      ["--mine" as string]: `${
                        snap.flying
                          ? snap.bomb > 0
                            ? 1 - snap.bomb / Math.max(0.05, tune.bombWait)
                            : 1
                          : snap.mine > 0
                            ? 1 - snap.mine / MINE_RELOAD
                            : 1
                      }turn`,
                    }}
                    onPointerDown={(event) => {
                      event.preventDefault();
                      event.currentTarget.setPointerCapture(event.pointerId);
                      touch.bomb = true;
                    }}
                    onPointerUp={() => {
                      touch.bomb = false;
                    }}
                    onPointerCancel={() => {
                      touch.bomb = false;
                    }}
                  >
                    <span className="mine-pad-ring" />
                    {snap.flying ? (
                      <svg className="torpedo-timer-mark" viewBox="0 0 32 32" aria-hidden="true">
                        <path
                          fill="#1a0908"
                          d="M16 3.2c2.4 0 4.2 4.4 4.2 9.4 0 3.1-1.1 5.5-2.1 6.6V22h3.4l1.3 3.4H9.2L10.5 22h3.4v-2.8c-1-1.1-2.1-3.5-2.1-6.6 0-5 1.8-9.4 4.2-9.4z"
                        />
                        <path fill="#c45c18" d="M13.6 9.2h4.8v1.6h-4.8z" />
                        <path stroke="#1a0908" strokeWidth="1.4" strokeLinecap="round" d="M11 27.2h10" />
                      </svg>
                    ) : (
                      <svg className="mine-pad-mark" viewBox="0 0 32 32" aria-hidden="true">
                        <circle cx="16" cy="16" r="5.5" />
                        <path d="M16 4v5M16 23v5M4 16h5M23 16h5M7 7l3.5 3.5M21.5 21.5L25 25M25 7l-3.5 3.5M10.5 21.5L7 25" />
                      </svg>
                    )}
                  </button>
                  <button
                    type="button"
                    className={`boost-pad${snap.boost >= 0.995 ? " is-full" : ""}`}
                    aria-label="Boost"
                    style={{ ["--boost" as string]: `${snap.boost}turn` }}
                    onPointerDown={(event) => {
                      event.preventDefault();
                      event.currentTarget.setPointerCapture(event.pointerId);
                      touch.boost = true;
                    }}
                    onPointerUp={() => {
                      touch.boost = false;
                    }}
                    onPointerCancel={() => {
                      touch.boost = false;
                    }}
                  >
                    <span className="boost-pad-ring" />
                    <svg className="boost-pad-mark" viewBox="0 0 32 32" aria-hidden="true">
                      <path d="M8 18 L16 10 L24 18" />
                      <path d="M8 24 L16 16 L24 24" />
                    </svg>
                  </button>
                </div>
              </div>
            </div>
          ) : null}
          <p className="legend">
            {snap.sinking
              ? "Space = Main menu"
              : snap.flying
                ? "W = Dive · S = Climb · A = Left · D = Right · J = Gun · K = Bomb · L = Boost · Space = Return · 5 = Tune · 6 = Stats"
                : "W = Ahead · S = Astern · A = Left · D = Right · J = Anti-Air · K = Mine · L = Boost · I = Torpedo or jet brake · Space = Launch · 5 = Tune · 6 = Stats"}
          </p>
          {snap.flying ? (
            <div className="touch-bar">
              <HoldButton label="Dive" code="pull" latch />
              <HoldButton label="Climb" code="push" latch />
              <HoldButton label="Port" code="port" latch />
              <HoldButton label="Stbd" code="starboard" latch />
              <HoldButton label="Gun" code="gun" />
              <HoldButton label="Bomb" code="bomb" />
              <button type="button" className="btn btn-ghost" onClick={() => requestLaunch()}>
                Return
              </button>
            </div>
          ) : (
            <div className="touch-bar">
              <HoldButton label="Port" code="port" latch />
              <HoldButton label="Astern" code="astern" latch />
              <HoldButton label="Ahead" code="ahead" latch />
              <HoldButton label="Stbd" code="starboard" latch />
              <HoldButton label="AA" code="gun" />
              <HoldButton label="Mine" code="bomb" />
              <button type="button" className="btn btn-ghost" onClick={() => requestLaunch()}>
                Launch
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  ship.bridge = !ship.bridge;
                  setSnap(readSnap());
                }}
              >
                View
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => requestReset()}>
                Reset
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Stick() {
  const base = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLSpanElement>(null);
  const ring = useRef<HTMLSpanElement>(null);
  const count = useRef<HTMLSpanElement>(null);
  const held = useRef(0);
  const span = useRef(0);
  useEffect(() => {
    let frame = 0;
    const tick = () => {
      const node = base.current;
      const mark = knob.current;
      const left = ship.enter;
      if (left > held.current) held.current = left;
      if (left <= 0.04) held.current = 0;
      let intro = 0;
      if (left > 0.04) {
        stick.x = 0;
        stick.y = 0;
        const gap = Math.max(0, 0.5 - fallsProgress(ship.x, ship.z));
        if (gap > 0.02) {
          if (gap > span.current) span.current = gap;
          intro = Math.min(1, gap / Math.max(span.current, 0.001));
        } else if (span.current > 0.02) intro = 0;
        else intro = 1;
      } else span.current = 0;
      const traveled = 1 - intro;
      const leave = Math.pow(Math.min(1, Math.max(0, traveled)), 2.2);
      const ease = 1 - leave;
      if (node) {
        if (ease > 0.004) {
          const parent = node.offsetParent as HTMLElement | null;
          const pw = parent?.clientWidth || window.innerWidth;
          const ph = parent?.clientHeight || window.innerHeight;
          const cx = node.offsetLeft + node.offsetWidth / 2;
          const cy = node.offsetTop + node.offsetHeight / 2;
          const dx = (pw / 2 - cx) * ease;
          const dy = (ph / 2 - cy) * ease;
          const scale = 1 + ease * 2;
          node.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${scale.toFixed(3)})`;
          node.style.zIndex = "12";
          node.style.pointerEvents = "none";
        } else {
          node.style.transform = "";
          node.style.zIndex = "";
          node.style.pointerEvents = left > 0.04 ? "none" : "";
        }
      }
      if (node && mark) {
        const max = node.clientWidth * 0.34;
        const axes = inputAxes();
        mark.hidden = left > 0.04;
        mark.style.transform = `translate(${axes.x * max}px, ${axes.y * max}px)`;
      }
      const total = Math.max(held.current, 0.001);
      const fill = left > 0.04 ? Math.max(0, Math.min(1, 1 - left / total)) : 0;
      const band = ring.current;
      const digits = count.current;
      if (band) {
        band.hidden = left <= 0.04;
        band.style.setProperty("--release", `${fill}turn`);
      }
      if (digits) digits.hidden = left <= 0.04;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);
  const place = (clientX: number, clientY: number) => {
    if (ship.enter > 0.04) return;
    const node = base.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    const max = rect.width * 0.34;
    let dx = clientX - (rect.left + rect.width / 2);
    let dy = clientY - (rect.top + rect.height / 2);
    const len = Math.hypot(dx, dy) || 1;
    if (len > max) {
      dx = (dx / len) * max;
      dy = (dy / len) * max;
    }
    stick.x = dx / max;
    stick.y = dy / max;
  };
  const clear = () => {
    stick.x = 0;
    stick.y = 0;
  };
  return (
    <div
      className="stick"
      ref={base}
      aria-label="Stick"
      onPointerDown={(event) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        place(event.clientX, event.clientY);
      }}
      onPointerMove={(event) => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
        place(event.clientX, event.clientY);
      }}
      onPointerUp={clear}
      onPointerCancel={clear}
    >
      <span className="stick-ring" ref={ring} hidden />
      <span className="stick-knob" ref={knob} />
      <span className="stick-count" ref={count} hidden>
        get ready!
      </span>
    </div>
  );
}

function HoldButton({
  label,
  code,
  latch = false,
}: {
  label: string;
  code: "port" | "starboard" | "ahead" | "astern" | "pull" | "push" | "gun" | "bomb";
  latch?: boolean;
}) {
  const on = touch[code];
  return (
    <button
      type="button"
      className={on ? "btn btn-primary" : "btn btn-ghost"}
      onPointerDown={(event) => {
        event.preventDefault();
        if (latch) {
          const next = !touch[code];
          if (code === "ahead" || code === "astern") {
            touch.ahead = false;
            touch.astern = false;
          }
          if (code === "port" || code === "starboard" || code === "pull" || code === "push") {
            if (code === "port" || code === "starboard") {
              touch.port = false;
              touch.starboard = false;
            }
            if (code === "pull" || code === "push") {
              touch.pull = false;
              touch.push = false;
            }
          }
          touch[code] = next;
          return;
        }
        event.currentTarget.setPointerCapture(event.pointerId);
        hold(code, true);
        window.setTimeout(() => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) hold(code, false);
        }, 220);
      }}
      onPointerUp={() => {
        if (!latch) hold(code, false);
      }}
      onPointerCancel={() => {
        if (!latch) hold(code, false);
      }}
    >
      {label}
    </button>
  );
}
