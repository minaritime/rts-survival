/**
 * 5스테이지 설원 점검 (2026-12-24). 개발 서버를 띄운 뒤
 *   node scripts/shot-stage5.mjs [주소] [저장할 폴더]
 * 1 시작 화면(판 고르기 줄) 2 시작 기지 + 위 줄 전력 3 발전기·대공포 버튼(T 쪽) 4 지은 발전기·대공포
 * 5 혹한(위 줄 눈송이, 따뜻한 곳 둘레, 밖의 일꾼 서리 표시) 6 날아오는 비행형과 쏘는 대공포. 브라우저 오류가 있으면 실패.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const TILE = 48;
const base = process.argv[2] ?? 'http://localhost:5180/?nolock&seed=1&stage=5&nofog';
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
const finish = (kind) =>
  world(`(() => { const b = w.buildings.find((x) => x.kind === "${kind}"); if (!b) return false; b.complete = true; b.progress = 1; b.hp = b.maxHp; return true; })()`);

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
if (!(await world('w.cold !== null && !w.lockedBuildings.has("generator")'))) errors.push('5맵에 혹한·전력이 켜지지 않음');

// 일꾼을 골라 고급 건물 쪽(T): X 발전기, C 대공포
const worker = await world('w.units.find((u) => u.owner === "player" && u.kind === "worker")');
await centerOn(31, 38);
await page.waitForTimeout(200);
const p = await toScreen(worker.x, worker.y);
await page.mouse.click(p.x, p.y);
await world('(w.stock.mineral = 800, w.stock.gas = 300, true)');
await page.keyboard.press('t');
await page.waitForTimeout(300);
await shot('3-power-buttons.png');

const place = async (key, tx, ty) => {
  await page.keyboard.press(key);
  const spot = await toScreen(tx, ty);
  await page.mouse.move(spot.x, spot.y);
  await page.waitForTimeout(100);
  await page.mouse.click(spot.x, spot.y);
  await page.waitForTimeout(300);
};
await place('x', 34.5, 36.5);
if (!(await finish('generator'))) errors.push('발전기를 놓지 못함');
await page.keyboard.press('t');
await page.waitForTimeout(200);
await place('c', 37.5, 36.5);
if (!(await finish('aaGun'))) errors.push('대공포를 놓지 못함 (발전기가 있어야 함)');
await page.mouse.move(640, 300);
await page.waitForTimeout(500);
await shot('4-generator-aa.png');

// 혹한 직전으로: 일꾼 하나를 따뜻한 곳 밖으로 보낸 뒤 (공격은 미룬다)
await world('(() => { const u = w.units.find((x) => x.kind === "worker"); u.x = 40; u.y = 41; u.prevX = 40; u.prevY = 41; u.order = { type: "idle" }; u.path = []; return true; })()');
await world('(w.tick = (330 - 1) * 20, w.waves.nextAt = 99999, true)');
await page.waitForFunction(() => window.__rtsGame.scene.getScene('game').world.cold.active, null, { timeout: 30000 });
await centerOn(34, 38);
await page.waitForTimeout(500);
await shot('5-cold.png');

// 비행형이 섞인 8번째 공격을 북쪽에서 부르고, 비행형만 남긴다 (헤드리스는 느려서 기다리지 않음)
await world('(w.waves.number = 8, w.waves.directions = ["north"], w.waves.nextAt = w.tick / 20 + 0.2, true)');
await page.waitForFunction(() => window.__rtsGame.scene.getScene('game').world.creatures.length > 0, null, { timeout: 30000 });
await world('(() => { const keep = w.creatures.filter((c) => c.kind === "flyer"); w.creatures.length = 0; w.creatures.push(...keep); return keep.length; })()');
await page.waitForFunction(
  () => window.__rtsGame.scene.getScene('game').world.creatures.some((c) => c.kind === 'flyer' && c.y > 27),
  null,
  { timeout: 120000 },
);
await centerOn(35, 32);
await page.waitForTimeout(300);
await shot('6-flyers.png');

await browser.close();
if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exit(1);
}
