const genres = {
  action: "Экшен",
  indie: "Инди",
  puzzle: "Головоломка",
  platformer: "Платформер",
  simulation: "Симулятор",
  strategy: "Стратегия",
  adventure: "Приключения",
  rpg: "Ролевая игра",
};
const motifs = ["ember", "night", "orbit", "garden", "ice", "spire"];
export default async function handler(req, res) {
  if (req.method !== "GET")
    return res.status(405).json({ error: "Method not allowed" });
  const key = process.env.RAWG_API_KEY;
  if (!key) return res.status(503).json({ error: "RAWG not configured" });
  try {
    const url = new URL("https://api.rawg.io/api/games");
    url.searchParams.set("key", key);
    url.searchParams.set("page_size", "12");
    url.searchParams.set("ordering", "-rating");
    const remote = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!remote.ok)
      return res.status(502).json({ error: "Catalog unavailable" });
    const upstream = await remote.json();
    if (!Array.isArray(upstream.results))
      return res.status(502).json({ error: "Unexpected data" });
    const list = upstream.results
      .filter(
        (g) =>
          Number.isSafeInteger(g.id) &&
          typeof g.name === "string" &&
          typeof g.slug === "string" &&
          /^[a-z0-9-]+$/.test(g.slug),
      )
      .map((g, i) => ({
        id: g.id,
        slug: g.slug,
        title: g.name,
        genre: genres[g.genres?.[0]?.slug] ?? g.genres?.[0]?.name ?? "Другие",
        summary: Number.isFinite(g.rating)
          ? "Оценка в каталоге RAWG: " + g.rating.toFixed(1) + " из 5."
          : "Карточка игры из каталога RAWG.",
        platform:
          (Array.isArray(g.platforms) ? g.platforms : [])
            .slice(0, 4)
            .map((p) => p?.platform?.name)
            .filter((x) => typeof x === "string")
            .join(", ") || "Не указаны",
        motif: motifs[i % motifs.length],
      }));
    res.setHeader("Cache-Control", "s-maxage=900, stale-while-revalidate=3600");
    return res.status(200).json(list);
  } catch {
    return res.status(502).json({ error: "Catalog unavailable" });
  }
}
