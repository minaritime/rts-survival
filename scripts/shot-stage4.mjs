/**
 * 4스테이지 호숫가 점검 (2026-12-24). 개발 서버를 띄운 뒤
 *   node scripts/shot-stage4.mjs [주소] [저장할 폴더]
 * 1 시작 화면(판 고르기 줄) 2 시작 기지 3 마른 여울 4 잠긴 여울 + 위 줄 물결 시계 5 정찰탑 버튼(T 쪽) 6 지은 정찰탑. 브라우저 오류가 있으면 실패.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const TILE = 48;
const base = process.argv[2] ?? 'http://localhost:5180/?nolock&seed=1&stage=4&nofog';
const outDir = process.argv[3] ?? 'screenshots';
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`예외: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`콘솔: ${m.text()}`);
});
const shot = (name) => page.screenshot({ path: join(outDir, name) });
const world = (expr) => page.evaluate((e) => new Function('w', `return (${e})`)(window.__rtsGame.scene.getScene('game').world), expr);
const centerOn = (tx, ty) =>
  page.evaluate(({ tx, ty, tile }) => window.__rtsGame.scene.getScene('game').cameras.main.centerOn(tx * tile, ty * tile), { tx, ty, tile: TILE });
const toScreen = (tx, ty) =>
  page.evaluate(
    ({ tx, ty, tile }) => {
      const cam = window.__rtsGame.scene.getScene('game').cameras.main;
      return { x: (tx * tile + tile / 2 - cam.worldView.x) * cam.zoom, y: (ty * tile + tile / 2 - cam.worldView.y) * cam.zoom };
    },
    { tx, ty, tile: TILE },
  );

await page.goto(base, { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__rtsGame?.scene.getScene('game')?.children?.getByName('pause-button'));
await page.waitForTimeout(800);
await shot('1-title.png');
const b = await page.evaluate(() => {
  const r = window.__rtsGame.scene.getScene('game').children.getByName('pause-button').getBounds();
  return { x: r.centerX, y: r.centerY };
});
await page.mouse.click(b.x, b.y);
await page.mouse.move(640, 400);
await page.waitForTimeout(500);
await shot('2-start.png');

if (!(await world('w.flood !== null && w.map.features.fords.length > 0'))) errors.push('4맵에 물 차오름이 켜지지 않음');
await centerOn(32, 24);
await page.waitForTimeout(300);
await shot('3-ford-dry.png');

// 잠기기 직전으로 시계를 옮긴다 (헤드리스는 느려서 기다리지 않음)
await world('(w.tick = (240 - 1) * 20, true)');
await page.waitForFunction(() => window.__rtsGame.scene.getScene('game').world.flood.active, null, { timeout: 30000 });
await page.waitForTimeout(400);
await shot('4-ford-flooded.png');

// 일꾼을 골라 고급 건물 쪽(T)을 연다: 정찰탑 버튼
const worker = await world('w.units.find((u) => u.owner === "player" && u.kind === "worker")');
await centerOn(worker.x, worker.y);
await page.waitForTimeout(200);
const p = await toScreen(worker.x, worker.y);
await page.mouse.click(p.x, p.y);
await world('(w.stock.mineral = 500, w.stock.gas = 200, true)');
await page.keyboard.press('t');
await page.waitForTimeout(300);
await shot('5-tower-button.png');

// Z = 정찰탑, 일꾼 곁에 놓고 다 지은 것으로
await page.keyboard.press('z');
const spot = await toScreen(12.5, 34.5);
await page.mouse.move(spot.x, spot.y);
await page.waitForTimeout(100);
await page.mouse.click(spot.x, spot.y);
await page.waitForTimeout(300);
const placed = await world(
  '(() => { const t = w.buildings.find((b) => b.kind === "scoutTower"); if (!t) return false; t.complete = true; t.progress = 1; t.hp = t.maxHp; return true; })()',
);
if (!placed) errors.push('정찰탑을 놓지 못함');
await page.mouse.move(640, 300);
await page.waitForTimeout(500);
await shot('6-tower.png');

await browser.close();
if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exit(1);
}
