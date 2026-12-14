export type Source = "RAWG" | "Локальный набор";
export interface Game {
  id: number;
  slug: string;
  title: string;
  genre: string;
  summary: string;
  platform: string;
  motif: string;
}
export type Load =
  | { kind: "loading" }
  | { kind: "success"; games: Game[]; source: Source }
  | { kind: "error"; message: string };
export function isGames(v: unknown): v is Game[] {
  return (
    Array.isArray(v) &&
    new Set(v.map((g) => g?.id)).size === v.length &&
    new Set(v.map((g) => g?.slug)).size === v.length &&
    v.every(
      (g) =>
        g &&
        Number.isSafeInteger(g.id) &&
        ["slug", "title", "genre", "summary", "platform", "motif"].every(
          (k) => typeof g[k] === "string" && g[k].trim().length > 0,
        ) &&
        /^[a-z0-9-]+$/.test(g.slug) &&
        ["ember", "night", "orbit", "garden", "ice", "spire"].includes(g.motif),
    )
  );
}
