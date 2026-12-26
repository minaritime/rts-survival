/**
 * 7스테이지 사막 점검 (2026-12-26). 개발 서버를 띄운 뒤
 *   node scripts/shot-stage7.mjs [주소] [저장할 폴더]
 * 1 시작 화면(판 고르기 줄) 2 시작 기지(위 줄: 적 기지·가뭄·다음 공격) 3 괴물 입구 경고 4 가뭄 중 위 줄
 * 5 적 본진 관문벽에서 괴물과 싸우는 적. 브라우저 오류가 있으면 실패.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const TILE = 48;
const base = process.argv[2] ?? 'http://localhost:5180/?nolock&seed=1&stage=7&nofog';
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
if (!(await world('w.drought !== null && w.enemy !== null && w.waves.enabled && w.waves.surviveSeconds === null'))) errors.push('7맵에 가뭄·적·끝없는 공격이 켜지지 않음');

// 첫 공격 20초 전: 북쪽 입구 경고
await world('(w.tick = (360 - 20) * 20, true)');
await centerOn(31, 6);
await page.waitForTimeout(600);
await shot('3-gate-alert.png');

// 가뭄 중 (첫 가뭄 6:00 은 첫 공격과 같은 시각)
await page.waitForFunction(() => window.__rtsGame.scene.getScene('game').world.drought.active, null, { timeout: 60000 });
await page.waitForTimeout(300);
if (!(await world('w.creatures.length > 0'))) errors.push('첫 공격 괴물이 나오지 않음');
await shot('4-drought.png');

// 적 본진 비탈 관문벽 앞에 괴물을 두면 적이 맞서 싸운다
await page.evaluate(async () => {
  const w = window.__rtsGame.scene.getScene('game').world;
  const ent = await import('/src/sim/entities.ts');
  for (let i = 0; i < 6; i++) w.creatures.push(ent.createCreature(w.nextId++, 'swarm', { x: 52 + (i % 3), y: 26 + Math.floor(i / 3) }));
});
await centerOn(54, 29);
await page.waitForFunction(() => window.__rtsGame.scene.getScene('game').world.shots.length > 0, null, { timeout: 30000 });
await page.waitForTimeout(300);
await shot('5-enemy-vs-monsters.png');

await browser.close();
if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exit(1);
}
