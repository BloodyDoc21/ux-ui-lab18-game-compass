import { node, link, header, heading, motif } from "./ui/components";
import "./styles/main.scss";
import { getGames } from "./api/client";
import type { Game, Load } from "./types/game";

const content = document.querySelector<HTMLElement>("#content")!;
const topNav = document.querySelector<HTMLElement>("nav")!;
const stored = (k: string, fallback: string) => {
  try {
    return localStorage.getItem(k) ?? fallback;
  } catch {
    return fallback;
  }
};
function save(k: string, v: string) {
  try {
    localStorage.setItem(k, v);
    return true;
  } catch {
    return false;
  }
}
const favorites = new Set<number>();
let favoriteKey = "compass-favorites";
let persistent = true;
function restoreFavorites(source: string) {
  const key =
    source === "RAWG" ? "compass-rawg-favorites" : "compass-favorites";
  if (!persistent && key === favoriteKey) return;
  favoriteKey = key;
  favorites.clear();
  persistent = true;
  try {
    const v: unknown = JSON.parse(stored(key, "[]"));
    if (Array.isArray(v))
      for (const id of v) if (Number.isSafeInteger(id)) favorites.add(id);
  } catch {
    /* Ignore corrupted storage. */
  }
}
let theme = stored("compass-theme", "dark") === "light" ? "light" : "dark";
document.documentElement.dataset.theme = theme;
let state: Load = { kind: "loading" };
let active: AbortController | undefined;
let query = "",
  genre = "";

function scrollFocus() {
  content.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
function activeRoute() {
  const [first, detail] = location.hash.replace(/^#\/?/, "").split("/");
  return {
    route: ["catalog", "saved", "settings", "game"].includes(first)
      ? first
      : "home",
    detail,
  };
}
function toggle(game: Game, target: HTMLButtonElement) {
  if (favorites.has(game.id)) favorites.delete(game.id);
  else favorites.add(game.id);
  persistent = save(favoriteKey, JSON.stringify([...favorites]));
  updateCount();
  setFavoriteText(game, target);
  if (activeRoute().route === "saved") {
    render();
    content.focus({ preventScroll: true });
  }
}
function setFavoriteText(game: Game, b: HTMLButtonElement) {
  const exists = favorites.has(game.id);
  b.textContent = exists ? "В избранном" : "В избранное";
  b.setAttribute("aria-pressed", String(exists));
  b.setAttribute(
    "aria-label",
    (exists ? "Убрать из избранного: " : "Добавить в избранное: ") + game.title,
  );
}
function favorite(game: Game) {
  const b = node("button", "button button--secondary");
  b.type = "button";
  setFavoriteText(game, b);
  b.onclick = () => toggle(game, b);
  return b;
}
function updateCount() {
  const count =
    state.kind === "success"
      ? state.games.filter((g) => favorites.has(g.id)).length
      : 0;
  document.querySelector("#saved-count")!.textContent = String(count);
}

function card(g: Game, level: "h2" | "h3") {
  const a = node("article", "card");
  a.append(motif(g));
  const d = node("div", "card__body");
  const badge = node("p", "badge", g.genre);
  const title = node(level);
  title.append(link(g.title, "#/game/" + g.slug));
  const body = node("p", "card__copy", g.summary);
  d.append(badge, title, body, favorite(g));
  a.append(d);
  return a;
}
function showState(
  parent: HTMLElement,
  results: Game[],
  message: string,
  level: "h2" | "h3" = "h2",
) {
  if (state.kind === "loading") {
    const status = node("p", "notice", "Загружаем игры…");
    status.setAttribute("role", "status");
    parent.append(status);
    return;
  }
  if (state.kind === "error") {
    const box = node("div", "notice notice--error");
    box.setAttribute("role", "alert");
    const retry = node("button", "button button--primary", "Повторить");
    retry.onclick = () => void load();
    box.append(
      node("strong", "", "Не удалось загрузить каталог"),
      node("p", "", state.message),
      retry,
    );
    parent.append(box);
    return;
  }
  if (!results.length) {
    const e = node("p", "notice", message);
    e.setAttribute("role", "status");
    parent.append(e);
    return;
  }
  const grid = node("div", "grid");
  grid.append(...results.map((g) => card(g, level)));
  parent.append(grid);
}
function render() {
  const { route, detail } = activeRoute();
  for (const a of topNav.querySelectorAll("a")) {
    if (a.dataset.route === (route === "game" ? "catalog" : route))
      a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  const names: Record<string, string> = {
    home: "Главная",
    catalog: "Каталог игр",
    saved: "Избранное",
    game: "Карточка игры",
    settings: "Настройки",
  };
  document.title = names[route] + " | Игровой компас";
  document.querySelector<HTMLElement>("#rawg-credit")!.hidden = !(
    state.kind === "success" && state.source === "RAWG"
  );
  updateCount();
  content.replaceChildren();
  content.dataset.page = route;
  content.dataset.status = state.kind;
  const games = state.kind === "success" ? state.games : [];
  if (route === "home") {
    const hero = header(
      "КАТАЛОГ ИГР",
      "Найдите следующую игру",
      "Подберите игру по жанру, посмотрите детали и соберите личную подборку. Регистрация не нужна.",
    );
    hero.classList.add("page-title--hero");
    const buttons = node("div", "actions");
    buttons.append(
      link("Открыть каталог", "#/catalog", "button button--primary"),
      link("Моё избранное", "#/saved", "button button--secondary"),
    );
    hero.append(buttons);
    content.append(hero, heading("Стоит посмотреть"));
    showState(
      content,
      games.slice(0, 3),
      "Подборка появится после загрузки.",
      "h3",
    );
    return;
  }
  if (route === "catalog") {
    content.append(
      header(
        "ПОДБОР ПО ЖАНРУ",
        "Каталог игр",
        "Название и жанр можно искать одновременно.",
      ),
    );
    const filters = node("div", "filters");
    const search = node("input");
    search.id = "search";
    search.type = "search";
    search.maxLength = 80;
    search.value = query;
    search.placeholder = "Например, Hades";
    const pick = node("select");
    pick.id = "genre";
    const base = node("option", "", "Все жанры");
    base.value = "";
    pick.append(base);
    for (const name of Array.from(new Set(games.map((g) => g.genre))).sort(
      (a, b) => a.localeCompare(b, "ru"),
    )) {
      const o = node("option", "", name);
      o.value = name;
      pick.append(o);
    }
    if (Array.from(pick.options).some((o) => o.value === genre))
      pick.value = genre;
    else genre = "";
    const searchLabel = node("label", "", "Название");
    searchLabel.htmlFor = search.id;
    const pickLabel = node("label", "", "Жанр");
    pickLabel.htmlFor = pick.id;
    const first = node("div");
    first.append(searchLabel, search);
    const second = node("div");
    second.append(pickLabel, pick);
    const clear = node("button", "button button--secondary", "Сбросить");
    clear.type = "button";
    filters.append(first, second, clear);
    const status = node("p", "count");
    status.setAttribute("role", "status");
    const results = node("section");
    results.setAttribute("aria-label", "Результаты поиска");
    function filter() {
      const matches = games.filter(
        (g) =>
          (!genre || g.genre === genre) &&
          g.title
            .toLocaleLowerCase()
            .includes(query.trim().toLocaleLowerCase()),
      );
      results.replaceChildren();
      results.dataset.status =
        state.kind === "success" && !matches.length ? "empty" : state.kind;
      status.textContent =
        state.kind === "success"
          ? `Найдено: ${matches.length} · ${state.source}`
          : "";
      showState(
        results,
        matches,
        "По запросу ничего не найдено. Измените название или жанр.",
      );
    }
    search.addEventListener("input", () => {
      query = search.value;
      filter();
    });
    pick.onchange = () => {
      genre = pick.value;
      filter();
    };
    clear.onclick = () => {
      query = "";
      genre = "";
      search.value = "";
      pick.value = "";
      filter();
      search.focus();
    };
    content.append(filters, status, results);
    filter();
    return;
  }
  if (route === "game") {
    const game = games.find((g) => g.slug === detail);
    if (!game) {
      content.append(header("ДЕТАЛИ", "Карточка игры", ""));
      showState(content, [], "Игра не найдена.");
      content.append(
        link("В каталог", "#/catalog", "button button--secondary"),
      );
      return;
    }
    document.title = game.title + " | Игровой компас";
    content.append(
      link("Назад в каталог", "#/catalog", "back"),
      header(game.genre.toUpperCase(), game.title, game.summary),
    );
    const detailNode = node("div", "detail");
    detailNode.append(motif(game, "motif--large"));
    const detailBody = node("section", "detail__panel");
    detailBody.append(
      heading("Об игре"),
      node("p", "", `Жанр: ${game.genre}`),
      node("p", "", `Платформы: ${game.platform}`),
    );
    const a = link(
      "Карточка в RAWG",
      "https://rawg.io/games/" + game.slug,
      "button button--secondary",
    );
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    const buttons = node("div", "actions");
    buttons.append(favorite(game), a);
    detailBody.append(buttons);
    detailNode.append(detailBody);
    content.append(detailNode);
    return;
  }
  if (route === "saved") {
    content.append(
      header(
        "ЛИЧНАЯ ПОДБОРКА",
        "Избранное",
        persistent
          ? "Сохранённые игры доступны после перезагрузки."
          : "Хранилище недоступно. Подборка действует до перезагрузки.",
      ),
    );
    showState(
      content,
      games.filter((g) => favorites.has(g.id)),
      "Здесь пока пусто. Откройте каталог и добавьте игру.",
    );
    content.append(
      link("Выбрать игры", "#/catalog", "button button--secondary bottom"),
    );
    return;
  }
  content.append(
    header(
      "ПЕРСОНАЛИЗАЦИЯ",
      "Настройки",
      "Тема применяется к каждому экрану и сохраняется в браузере.",
    ),
  );
  const box = node("form", "settings");
  box.onsubmit = (e) => e.preventDefault();
  const label = node("label", "", "Цветовая тема");
  label.htmlFor = "theme";
  const select = node("select");
  select.id = "theme";
  for (const [id, title] of [
    ["dark", "Тёмная"],
    ["light", "Светлая"],
  ]) {
    const o = node("option", "", title);
    o.value = id;
    select.append(o);
  }
  select.value = theme;
  const feedback = node("p", "count", "");
  feedback.setAttribute("role", "status");
  select.onchange = () => {
    theme = select.value === "light" ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    feedback.textContent = save("compass-theme", theme)
      ? "Тема сохранена."
      : "Хранилище недоступно. Тема действует до перезагрузки.";
  };
  box.append(label, select, feedback);
  content.append(box);
}
async function load() {
  active?.abort();
  const a = new AbortController();
  active = a;
  state = { kind: "loading" };
  render();
  try {
    const data = await getGames(a.signal);
    if (a.signal.aborted) return;
    restoreFavorites(data.source);
    state = { kind: "success", ...data };
  } catch {
    if (a.signal.aborted) return;
    state = {
      kind: "error",
      message: "Проверьте доступность данных и повторите запрос.",
    };
  }
  render();
}
addEventListener("hashchange", () => {
  render();
  scrollFocus();
});
void load();
document
  .querySelector<HTMLAnchorElement>(".skip")!
  .addEventListener("click", (event) => {
    event.preventDefault();
    content.focus();
    content.scrollIntoView({ block: "start" });
  });
