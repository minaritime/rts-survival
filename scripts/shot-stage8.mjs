/**
 * 8스테이지 산악 점검 (2026-12-26). 개발 서버를 띄운 뒤
 *   node scripts/shot-stage8.mjs [주소] [저장할 폴더]
 * 1 시작 화면(판 고르기 줄) 2 시작 기지(위 줄: 생존 시간·밤·다음 공격) 3 첫 공격 입구 경고 4 밤에 본진 북쪽 길목으로 몰려온 괴물.
 * 브라우저 오류가 있으면 실패.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const TILE = 48;
const base = process.argv[2] ?? 'http://localhost:5180/?nolock&seed=1&stage=8&nofog';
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
if (!(await world('w.night !== null && w.waves.enabled && w.waves.surviveSeconds === 1200 && w.enemy === null'))) errors.push('8맵에 밤·20분 공격이 켜지지 않음');

// 첫 공격 20초 전: 입구 경고
await world('(w.tick = (270 - 20) * 20, true)');
await page.waitForTimeout(600);
await shot('3-gate-alert.png');

// 밤(5:00~)에 본진 북쪽 길목 앞으로 괴물을 둔다
await world('(w.tick = 305 * 20, true)');
await page.evaluate(async () => {
  const w = window.__rtsGame.scene.getScene('game').world;
  const ent = await import('/src/sim/entities.ts');
  for (let i = 0; i < 8; i++) w.creatures.push(ent.createCreature(w.nextId++, i % 4 === 0 ? 'charger' : 'swarm', { x: 29 + (i % 4), y: 24 + Math.floor(i / 4) }));
});
await page.waitForFunction(() => window.__rtsGame.scene.getScene('game').world.night.active, null, { timeout: 30000 });
await centerOn(31, 28);
await page.waitForTimeout(800);
await shot('4-night-pass.png');

await browser.close();
if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exit(1);
}
