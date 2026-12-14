import { isGames, type Game, type Source } from "../types/game";
async function request<T>(
  url: string,
  signal: AbortSignal,
  accepts: (x: unknown) => x is T,
): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("HTTP " + response.status);
  const data: unknown = await response.json();
  if (!accepts(data)) throw new Error("Неожиданный формат данных");
  return data;
}
export async function getGames(
  signal: AbortSignal,
): Promise<{ games: Game[]; source: Source }> {
  if (import.meta.env.VITE_USE_RAWG === "1") {
    try {
      const games = await request("./api/games", signal, isGames);
      if (games.length) return { games, source: "RAWG" };
    } catch (error) {
      if (signal.aborted) throw error;
    }
  }
  return {
    games: await request("./games.json", signal, isGames),
    source: "Локальный набор",
  };
}
