/** One line both browsers and the server can print for the same fact. */
export function formatShare(event) {
  const parts = [`tick=${event.tick}`, `id=${event.id}`, event.kind];
  for (const key of ["ship", "name", "hp", "by", "byName", "x", "y", "z", "cause"]) {
    const value = event[key];
    if (value == null || value === "") continue;
    const shown = typeof value === "number" ? Math.round(value * 10) / 10 : value;
    parts.push(`${key}=${shown}`);
  }
  return parts.join(" ");
}

export function openLedger() {
  let seq = 1;
  const pending = [];
  return {
    note(tick, kind, fields = {}) {
      const event = { id: seq++, tick, kind, ...fields };
      event.line = formatShare(event);
      pending.push(event);
      console.log(`[share] ${event.line}`);
      return event;
    },
    drain() {
      return pending.splice(0, pending.length);
    },
  };
}
