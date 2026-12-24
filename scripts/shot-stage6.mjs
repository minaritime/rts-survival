/**
 * 6스테이지 고원 점검 (2026-12-24). 개발 서버를 띄운 뒤
 *   node scripts/shot-stage6.mjs [주소] [저장할 폴더]
 * 1 시작 화면(판 고르기 줄) 2 시작 기지 3 고급 건물 쪽 비행장 버튼 4 비행장 + 절벽을 넘는 전투기·폭격기
 * 5 폭풍(먼지, 위 줄 바람, 내려앉은 비행 유닛) 6 적 본진(관문벽·포탑). 브라우저 오류가 있으면 실패.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const TILE = 48;
const base = process.argv[2] ?? 'http://localhost:5180/?nolock&seed=1&stage=6&nofog';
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
/** 다 지은 건물·뽑은 유닛을 바로 놓는다 (점검용) */
const spawn = (what, kind, x, y) =>
  page.evaluate(
    async ({ what, kind, x, y }) => {
      const w = window.__rtsGame.scene.getScene('game').world;
      const ent = await import('/src/sim/entities.ts');
      const wm = await import('/src/sim/world.ts');
      if (what === 'building') {
        const b = ent.createBuilding(w.nextId++, kind, { x, y });
        b.complete = true;
        b.progress = 1;
        b.hp = b.maxHp;
        wm.addBuilding(w, b);
        return b.id;
      }
      const u = ent.createTrainedUnit(w.nextId++, kind, { x, y });
      w.units.push(u);
      return u.id;
    },
    { what, kind, x, y },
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
if (!(await world('w.storm !== null && w.enemy !== null && !w.lockedBuildings.has("airfield")'))) errors.push('6맵에 폭풍·적·비행장이 켜지지 않음');

// 공장·발전기를 두고 일꾼을 골라 고급 건물 쪽(T) → V 비행장
await spawn('building', 'factory', 8, 14);
await spawn('building', 'generator', 13, 17);
const worker = await world('w.units.find((u) => u.owner === "player" && u.kind === "worker")');
await centerOn(10, 26);
await page.waitForTimeout(200);
const p = await toScreen(worker.x, worker.y);
await page.mouse.click(p.x, p.y);
await world('(w.stock.mineral = 800, w.stock.gas = 400, true)');
await page.keyboard.press('t');
await page.waitForTimeout(300);
await shot('3-airfield-button.png');
await page.keyboard.press('v');
const spot = await toScreen(13, 29);
await page.mouse.move(spot.x, spot.y);
await page.waitForTimeout(100);
await page.mouse.click(spot.x, spot.y);
await page.waitForTimeout(300);
const placed = await world('(() => { const b = w.buildings.find((x) => x.kind === "airfield"); if (!b) return false; b.complete = true; b.progress = 1; b.hp = b.maxHp; return true; })()');
if (!placed) errors.push('비행장을 놓지 못함 (공장이 있어야 함)');

// 비행 유닛이 내 고원 절벽(x20~21)을 넘어 들판으로
const ids = [];
for (const [k, x, y] of [['fighter', 15, 27], ['fighter', 15, 28], ['bomber', 14, 30]]) ids.push(await spawn('unit', k, x, y));
await page.evaluate(async (ids) => {
  const w = window.__rtsGame.scene.getScene('game').world;
  const c = await import('/src/sim/commands.ts');
  c.commandMove(w, ids, { x: 30, y: 29 });
}, ids);
await page.waitForFunction(() => window.__rtsGame.scene.getScene('game').world.units.some((u) => u.kind === 'bomber' && u.x > 19), null, { timeout: 60000 });
await centerOn(17, 28);
await page.mouse.move(640, 300);
await page.waitForTimeout(300);
await shot('4-air.png');

// 폭풍 직전으로 옮겨 불 때까지 (헤드리스는 느려서 시각을 옮김)
await world('(w.tick = (420 - 1) * 20, true)');
await page.waitForFunction(() => window.__rtsGame.scene.getScene('game').world.storm.active, null, { timeout: 30000 });
await page.waitForTimeout(400);
if (!(await world('w.units.filter((u) => u.kind === "fighter" || u.kind === "bomber").every((u) => u.landed)'))) errors.push('폭풍에 비행 유닛이 내려앉지 않음');
await centerOn(20, 28);
await page.waitForTimeout(300);
await shot('5-storm.png');

// 적 본진 (관문벽·포탑)
await world('(w.tick = 30 * 20, true)');
await centerOn(52, 24);
await page.waitForTimeout(600);
await shot('6-enemy.png');

await browser.close();
if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exit(1);
}
