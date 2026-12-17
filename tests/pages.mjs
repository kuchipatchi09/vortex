import { chromium } from "playwright-core";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
await mkdir("work", { recursive: true });
const server = createServer(async (req, res) => {
  try {
    if (!req.url.startsWith("/vortex/") || req.url.includes(".."))
      throw Error();
    const file = "dist/" + (req.url.slice(8) || "index.html");
    const bytes = await readFile(file);
    res.setHeader(
      "content-type",
      {
        js: "application/javascript",
        html: "text/html",
        css: "text/css",
        json: "application/json",
        woff2: "font/woff2",
      }[file.split(".").at(-1)],
    );
    res.end(bytes);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(4789, "127.0.0.1", r));
const browser = await chromium.launch({
  headless: true,
  args: ["--disable-gpu"],
});
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await p.route("**/marine-api.open-meteo.com/**", (r) =>
    r.fulfill({ json: { error: true } }),
  );
  await p.goto("http://127.0.0.1:4789/vortex/");
  await p.locator(".theme").click();
  await p.reload();
  await p.locator(".theme").waitFor();
  assert.equal(await p.locator("html").getAttribute("data-theme"), "light");
  await p.getByLabel("학습 에피소드 수").selectOption("20000");
  await p.getByText("ANALYSIS", { exact: true }).click({ timeout: 300000 });
  await p.getByText(/완료 · 1650회/).waitFor({ timeout: 120000 });
  await p.screenshot({ path: "work/final-mobile.png" });
  console.log(await p.locator("table").innerText());
  for (const [label, name] of [
    ["개별 CSV", "rows.csv"],
    ["집계 CSV", "summary.csv"],
    ["설정·예보", "snapshot.json"],
  ]) {
    const download = p.waitForEvent("download");
    await p.getByText(label).click();
    await (await download).saveAs("work/" + name);
  }
  assert.equal(
    (await readFile("work/rows.csv", "utf8")).split("\n").length,
    1651,
  );
  assert.equal(
    (await readFile("work/summary.csv", "utf8")).split("\n").length,
    34,
  );
  await p.locator(".theme").click();
  assert.equal(await p.locator("html").getAttribute("data-theme"), "dark");
  await p.locator(".knob").press("ArrowUp");
  await p.getByText(/완료 · 1800회/).waitFor();
  await p.locator("select").selectOption("100");
  await p.getByText("중단", { exact: true }).click();
  await p.getByText("재실행", { exact: true }).click();
  await p.locator("select").selectOption("10");
  await p.locator("input[type=number]").first().fill("1");
  await p.locator("input[type=number]").first().press("Enter");
  await p.getByText("추천 가능한 항법 없음").waitFor({ timeout: 300000 });
  await p.getByText(/NAVIGATION/).click();
  await p.setViewportSize({ width: 1366, height: 768 });
  await p.getByLabel("출발지", { exact: true }).fill("34.54,126.35");
  await p.getByLabel("출발지", { exact: true }).press("Enter");
  await p.locator("nav button").last().click({ timeout: 300000 });
  await p.waitForTimeout(800);
  await p.screenshot({ path: "work/final.png" });
  console.log(
    "Pages subpath: JSON, workers, downloads, cancel, restart, 1 Wh, coordinates",
    errors,
  );
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  server.close();
}
