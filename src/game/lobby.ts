export type Seat = "play" | "queue";

export type LobbyPlayer = { id: string; name: string };

export const lobby = {
  selfId: "",
  seat: "play" as Seat,
  ahead: 0,
  watch: 0,
  players: [] as LobbyPlayer[],
  report: (_id: string, _amount: number, _by: string) => {},
};

export function cycleWatch(dir: number) {
  const count = lobby.players.length;
  if (count <= 0) return;
  lobby.watch = (lobby.watch + dir + count) % count;
}
