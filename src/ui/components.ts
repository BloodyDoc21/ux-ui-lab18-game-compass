import type { Game } from "../types/game";
export function node<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls = "",
  txt = "",
): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  n.className = cls;
  n.textContent = txt;
  return n;
}
export function link(text: string, href: string, cls = "") {
  const a = node("a", cls, text);
  a.href = href;
  return a;
}
export function header(kicker: string, title: string, intro: string) {
  const e = node("section", "page-title");
  e.append(
    node("p", "page-title__label", kicker),
    node("h1", "", title),
    node("p", "page-title__summary", intro),
  );
  return e;
}
export function heading(name: string) {
  return node("h2", "", name);
}
const motifs: Record<string, string> = {
  ember: "◈",
  night: "✦",
  orbit: "◉",
  garden: "✺",
  ice: "▲",
  spire: "▥",
};
export function motif(game: Game, extra = "") {
  const e = node(
    "div",
    "motif motif--" + game.motif + " " + extra,
    motifs[game.motif],
  );
  e.setAttribute("aria-hidden", "true");
  return e;
}
