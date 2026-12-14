const path = require("node:path");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const fs = require("node:fs/promises");
const http = require("node:http");
const { spawn } = require("node:child_process");
async function serverFor(dir) {
  const base = path.resolve(dir);
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://127.0.0.1");
      const p = path.join(
        base,
        url.pathname === "/" ? "index.html" : url.pathname,
      );
      if (!p.startsWith(base + path.sep)) throw Error();
      const mime = {
        ".html": "text/html;charset=utf-8",
        ".css": "text/css;charset=utf-8",
        ".js": "text/javascript;charset=utf-8",
        ".json": "application/json",
        ".svg": "image/svg+xml",
        ".png": "image/png",
        ".webp": "image/webp",
      };
      res.setHeader(
        "content-type",
        mime[path.extname(p)] || "application/octet-stream",
      );
      res.end(await fs.readFile(p));
    } catch {
      res.statusCode = 404;
      res.end("Not found");
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return [server, "http://127.0.0.1:" + server.address().port];
}
function ratio(a, b) {
  const srgb = (hex) =>
    hex
      .slice(1)
      .match(/../g)
      .map((x) => parseInt(x, 16) / 255);
  const L = (h) =>
    srgb(h)
      .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
      .reduce((y, x, i) => y + x * [0.2126, 0.7152, 0.0722][i], 0);
  return +(
    (Math.max(L(a), L(b)) + 0.05) /
    (Math.min(L(a), L(b)) + 0.05)
  ).toFixed(2);
}
const ev = "evidence";
const output = [];
function pass(msg) {
  output.push(msg);
  console.log(msg);
}
(async () => {
  const options = { headless: true };
  if (process.env.CHROME_PATH) options.executablePath = process.env.CHROME_PATH;
  const browser = await chromium.launch(options);
  const [server, origin] = await serverFor("dist");
  try {
    const page = await browser.newPage({
      viewport: { width: 1120, height: 840 },
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const routes = [
      ["home", "/", "Найдите следующую игру"],
      ["catalog", "/catalog", "Каталог игр"],
      ["detail", "/game/hades", "Hades"],
      ["settings", "/settings", "Настройки"],
      ["saved", "/saved", "Избранное"],
    ];
    async function load(route) {
      const target = origin + "/#" + route;
      if (page.url() !== target) await page.goto(target);
      await page.reload();
      let name = route.split("/")[1] || "home";
      await page
        .locator('main[data-status="success"][data-page="' + name + '"]')
        .waitFor();
    }
    async function fit(width) {
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        width,
      );
      assert.deepEqual(
        await page
          .locator("input,select")
          .evaluateAll((fields) =>
            fields.filter((x) => !x.labels.length).map((x) => x.id),
          ),
        [],
      );
      assert.equal(
        await page
          .locator("img:not([alt]),.motif:not([aria-hidden=true])")
          .count(),
        0,
      );
      assert.equal(
        await page.locator(".nav__link[aria-current=page]").count(),
        1,
      );
      assert.deepEqual(
        await page
          .locator(".button,.nav__link")
          .evaluateAll((nodes) =>
            nodes
              .filter(
                (x) => x.offsetHeight < 44 || x.scrollWidth > x.clientWidth + 1,
              )
              .map((x) => x.textContent),
          ),
        [],
      );
    }
    await load("/catalog");
    assert.equal(await page.locator(".card").count(), 6);
    assert.equal(
      await page
        .locator(".badge")
        .first()
        .evaluate((e) => getComputedStyle(e).borderRadius),
      "99px",
    );
    await page.locator("#genre").selectOption({ label: "Рогалик" });
    assert.equal(await page.locator(".card").count(), 2);
    await page.locator("#search").fill(" hAdES ");
    assert.equal(await page.locator(".card").count(), 1);
    await page.locator(".card h2 a").click();
    await page.locator("main[data-page=game]").waitFor();
    await page.locator(".back").click();
    assert.equal(await page.locator("#search").inputValue(), " hAdES ");
    assert.equal(await page.locator("#genre").inputValue(), "Рогалик");
    await page.locator("#search").fill("§§§");
    assert.match(
      await page.locator(".notice").textContent(),
      /ничего не найдено/,
    );
    assert.equal(await page.locator("section[data-status=empty]").count(), 1);
    await page.screenshot({ path: ev + "/empty.png" });
    await page.getByText("Сбросить", { exact: true }).click();
    assert.equal(await page.locator(".card").count(), 6);
    const favorite = page.locator(".card").first().getByRole("button");
    await favorite.focus();
    await page.keyboard.press("Space");
    assert.equal(await favorite.getAttribute("aria-pressed"), "true");
    await page.locator("nav a[data-route=saved]").click();
    await page.locator('main[data-page="saved"]').waitFor();
    assert.equal(await page.locator(".card").count(), 1);
    await page.reload();
    await page.locator('[data-status="success"]').waitFor();
    assert.equal(await page.locator(".card").count(), 1);
    pass(
      "PASS. «Рогалик»: 2 игры; с запросом « hAdES »: 1. Возврат из карточки сохраняет фильтры. Пустая выдача, сброс, Space и сохранение избранного после перезагрузки.",
    );
    for (const [device, width, height, columns] of [
      ["desktop", 1120, 840, 3],
      ["tablet", 768, 1024, 2],
      ["mobile", 390, 844, 1],
      ["narrow", 320, 640, 1],
      ["break1", 571, 840, 2],
      ["break2", 821, 840, 3],
    ]) {
      await page.setViewportSize({ width, height });
      for (const [name, route, label] of routes) {
        await load(route);
        assert.equal(await page.locator("main h1").innerText(), label);
        await fit(width);
        if (name === "catalog") {
          assert.equal(
            await page
              .locator(".grid")
              .evaluate(
                (e) =>
                  getComputedStyle(e).gridTemplateColumns.split(" ").length,
              ),
            columns,
          );
          assert.equal(
            await page
              .locator(".card")
              .first()
              .evaluate((e) => getComputedStyle(e).animationName),
            "none",
          );
        }
        if (["desktop", "tablet", "mobile"].includes(device))
          await page.screenshot({
            path: ev + "/" + device + "-" + name + ".png",
            fullPage: false,
          });
      }
      pass(
        "PASS. Ширина " +
          width +
          " px: 5 экранов без горизонтальной прокрутки, сетка: " +
          columns +
          " кол., у полей есть метки, высота кнопок не менее 44 px.",
      );
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await load("/saved");
    await page.locator(".card").first().getByRole("button").click();
    assert.match(await page.locator(".notice").textContent(), /пусто/);
    await load("/settings");
    await page.locator("#theme").selectOption("light");
    await page.reload();
    await page.locator('[data-status="success"]').waitFor();
    assert.equal(
      await page.locator("html").getAttribute("data-theme"),
      "light",
    );
    await page.screenshot({ path: ev + "/light.png" });
    const metrics = [];
    for (const mode of ["light", "dark"]) {
      await page.locator("#theme").selectOption(mode);
      const css = await page.evaluate(() =>
        Object.fromEntries(
          [
            "text",
            "bg",
            "muted",
            "more",
            "surface",
            "on",
            "primary",
            "pressed",
            "danger",
          ].map((k) => [
            k,
            getComputedStyle(document.documentElement)
              .getPropertyValue("--" + k)
              .trim(),
          ]),
        ),
      );
      for (const [fore, back] of [
        ["text", "bg"],
        ["text", "surface"],
        ["text", "more"],
        ["muted", "bg"],
        ["muted", "surface"],
        ["muted", "more"],
        ["on", "primary"],
        ["on", "pressed"],
        ["danger", "surface"],
      ]) {
        const value = ratio(css[fore], css[back]);
        assert(value >= 4.5);
        metrics.push({
          mode,
          fore,
          back,
          fg: css[fore],
          bg: css[back],
          ratio: value,
        });
      }
    }
    await fs.writeFile(ev + "/contrast.json", JSON.stringify(metrics, null, 2));
    pass(
      "PASS. Удаление избранного, сохранение темы. Контраст 18 цветовых пар: минимум " +
        Math.min(...metrics.map((x) => x.ratio)) +
        ":1. Стили прочитаны из DOM.",
    );
    await load("/catalog");
    await page.keyboard.press("Tab");
    assert.equal(
      await page.locator(":focus").textContent(),
      "Перейти к содержанию",
    );
    await page.keyboard.press("Enter");
    assert.equal(await page.locator(":focus").getAttribute("id"), "content");
    await page.keyboard.press("Tab");
    assert.equal(await page.locator(":focus").getAttribute("id"), "search");
    await page.keyboard.press("Tab");
    assert.equal(await page.locator(":focus").getAttribute("id"), "genre");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    assert.equal(
      await page
        .locator(".card")
        .first()
        .evaluate((e) => getComputedStyle(e).animationName),
      "appear",
    );
    await page.emulateMedia({ reducedMotion: "reduce" });
    assert.equal(
      await page
        .locator(".card")
        .first()
        .evaluate((e) => getComputedStyle(e).animationName),
      "none",
    );
    pass(
      "PASS. Tab → ссылка пропуска → Enter → Tab → поиск → Tab → жанр. При reduced motion появление карточек отключено.",
    );
    await page.setViewportSize({ width: 1120, height: 840 });
    let fail = true;
    await page.route("**/games.json", async (r) => {
      if (fail) {
        await new Promise((r) => setTimeout(r, 850));
        return r.fulfill({ status: 503, body: "Unavailable" });
      }
      return r.continue();
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.locator('main[data-status="loading"]').waitFor();
    await page.screenshot({ path: ev + "/loading.png" });
    await page.locator('main[data-status="error"]').waitFor();
    await page.screenshot({ path: ev + "/error.png" });
    fail = false;
    await page.getByRole("button", { name: "Повторить" }).click();
    await page.locator('main[data-status="success"]').waitFor();
    await page.unroute("**/games.json");
    await page.route("**/games.json", (r) =>
      r.fulfill({ json: [{ title: "broken" }] }),
    );
    await page.reload();
    await page.locator('main[data-status="error"]').waitFor();
    await page.unroute("**/games.json");
    await load("/game/missing");
    assert.match(await page.locator(".notice").textContent(), /не найдена/);
    await page.evaluate(() =>
      localStorage.setItem("compass-favorites", "<bad>"),
    );
    await load("/saved");
    assert.match(await page.locator(".notice").textContent(), /пусто/);
    await page.goto(origin + "/presentation.html");
    for (const [width, height] of [
      [1440, 960],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      for (let i = 1; i <= 7; i++) {
        await page.goto(origin + "/presentation.html#" + i);
        await page.getByText(i + " из 7", { exact: true }).waitFor();
        await page.locator("#demo > *").waitFor();
        const pic = page.locator("#demo img");
        if (await pic.count()) {
          await page.waitForFunction(
            () => document.querySelector("#demo img")?.naturalWidth > 0,
          );
        } else {
          await page
            .frameLocator("#demo iframe")
            .locator('main[data-status="success"]')
            .waitFor();
        }
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth),
          width,
        );
        if (process.env.TEST_CAPTURE)
          await page.screenshot({
            path:
              process.env.TEST_CAPTURE + "/demo-" + width + "-" + i + ".png",
            fullPage: true,
          });
      }
    }
    await page.getByRole("button", { name: "В начало" }).click();
    await page.getByText("1 из 7", { exact: true }).waitFor();
    await page.keyboard.press("ArrowRight");
    await page.getByText("2 из 7", { exact: true }).waitFor();
    await page.keyboard.press("ArrowLeft");
    await page.getByText("1 из 7", { exact: true }).waitFor();
    pass(
      "PASS. Семь разделов интерактивной презентации открылись при ширине 390 и 1440 px, без горизонтальной прокрутки. Клавиши со стрелками переключают разделы.",
    );
    if (process.env.RAWG_TEST_DIR) {
      const [api, base] = await serverFor(process.env.RAWG_TEST_DIR);
      try {
        let ok = true;
        let calls = 0;
        await page.route(base + "/api/games", (r) => {
          calls++;
          return ok
            ? r.fulfill({
                json: [
                  {
                    id: 1,
                    title: "Mock game",
                    genre: "Тест",
                    slug: "test",
                    platform: "PC",
                    summary: "Демонстрационная запись",
                    motif: "night",
                  },
                ],
              })
            : r.fulfill({ status: 503, body: "Unavailable" });
        });
        await page.goto(base + "/#/catalog");
        await page.locator('main[data-status="success"]').waitFor();
        assert.equal(await page.locator(".card h2").innerText(), "Mock game");
        assert.equal(await page.locator("#rawg-credit").isVisible(), true);
        await page.locator(".card button").click();
        ok = false;
        await page.reload();
        await page.locator('main[data-status="success"]').waitFor();
        assert.equal(await page.locator(".card").count(), 6);
        assert.equal(await page.locator("#saved-count").textContent(), "0");
        assert.equal(await page.locator("#rawg-credit").isVisible(), false);
        assert.equal(calls, 2);
        pass(
          "PASS. VITE_USE_RAWG=1: тестовая запись от /api/games отобразилась; после HTTP 503 загружены все шесть записей из JSON. Совпадающие ID разных источников не смешали избранное.",
        );
      } finally {
        api.close();
      }
    }

    assert.deepEqual(errors, []);
    pass(
      "PASS. Загрузка, HTTP 503 и повтор, некорректный JSON по структуре, неизвестная игра, повреждённое избранное. Ошибок приложения не обнаружено.",
    );
    pass(
      "Chromium " +
        browser.version() +
        ". Локальная сборка. Сетевые ошибки моделировались перехватом ответа. Реальный RAWG и публичный адрес не проверялись.",
    );
    await fs.writeFile(ev + "/tests.txt", output.join("\n") + "\n");
  } finally {
    await browser.close();
    server.close();
  }
  if (process.argv.includes("--lighthouse")) {
    const [http2, url] = await serverFor("dist");
    try {
      const cli =
        process.env.LIGHTHOUSE_CLI || "node_modules/lighthouse/cli/index.js";
      const p = spawn(
        process.execPath,
        [
          cli,
          url + "/#/catalog",
          "--quiet",
          "--output=json",
          "--output=html",
          "--output-path=evidence/lighthouse",
          "--only-categories=performance,accessibility",
          "--chrome-flags=--headless --no-sandbox --disable-dev-shm-usage",
          "--max-wait-for-load=20000",
        ],
        { stdio: "inherit" },
      );
      const rc = await new Promise((r) => p.once("exit", r));
      if (rc) throw Error("Lighthouse returned " + rc);
      for (const kind of ["json", "html"])
        await fs.rename(
          "evidence/lighthouse.report." + kind,
          "evidence/lighthouse." + kind,
        );
      const report = JSON.parse(
        await fs.readFile("evidence/lighthouse.json", "utf8"),
      );
      console.log(
        report.lighthouseVersion,
        report.categories.performance.score,
        report.categories.accessibility.score,
      );
      assert(
        report.categories.performance.score >= 0.8 &&
          report.categories.accessibility.score >= 0.9,
      );
      const b = await chromium.launch(options);
      try {
        const a = await b.newPage({
          viewport: { width: 1100, height: 720 },
          reducedMotion: "reduce",
        });
        await a.route("**/*", (r) => r.abort());
        await a.setContent(
          await fs.readFile("evidence/lighthouse.html", "utf8"),
        );
        await a
          .getByText("Accessibility", { exact: true })
          .filter({ visible: true })
          .first()
          .waitFor({ timeout: 8000 });
        await a.screenshot({ path: ev + "/lighthouse.png" });
      } finally {
        await b.close();
      }
    } finally {
      http2.close();
    }
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
