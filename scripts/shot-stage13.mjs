/**
 * 13스테이지 폐허 점검 (2026-12-27). 개발 서버를 띄운 뒤
 *   node scripts/shot-stage13.mjs [주소] [저장할 폴더]
 * 1 시작 화면 2 시작 기지(위 줄: 밤·폭풍·운석, 위 가운데: 우두머리·적 건물·적 병력) 3 무너진 신전과 신전 우두머리
 * 4 소총병이 신전에 들어가 우두머리와 싸우는 모습 5 적 기지와 우두머리를 다 잡은 뒤 엔딩 글. 브라우저 오류가 있으면 실패.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const base = process.argv[2] ?? 'http://localhost:5180/?nolock&seed=1&stage=13&nofog';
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
const centerOn = (tx, ty) => page.evaluate(({ tx, ty }) => window.__rtsGame.scene.getScene('game').cameras.main.centerOn(tx * 48, ty * 48), { tx, ty });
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
const ok = await world(
  "w.night !== null && w.storm !== null && w.meteor !== null && w.objective === 'annihilate' && w.creatures.some((c) => c.kind === 'guardian') && w.buildings.filter((b) => b.owner === 'enemy' && b.kind === 'commandCenter').length === 3 && !w.lockedUnits.has('titan')",
);
if (!ok) errors.push('13맵에 밤·폭풍·운석·우두머리·적 사령부 셋·강철 거인이 없음');

await centerOn(32, 24);
await page.waitForTimeout(500);
await shot('3-temple.png');

// 소총병 여섯을 신전 입구로
await page.evaluate(async () => {
  const w = window.__rtsGame.scene.getScene('game').world;
  const ent = await import('/src/sim/entities.ts');
  for (let i = 0; i < 6; i++) w.units.push(ent.createTrainedUnit(w.nextId++, 'rifleman', { x: 26 + (i % 2), y: 23 + Math.floor(i / 2) }));
});
await page.waitForFunction(() => window.__rtsGame.scene.getScene('game').world.shots.length > 0, null, { timeout: 30000 });
await page.waitForTimeout(400);
await shot('4-fight.png');

// 다 잡은 것으로
await page.evaluate(() => {
  const w = window.__rtsGame.scene.getScene('game').world;
  for (const c of w.creatures) c.hp = 0;
  for (const b of w.buildings) if (b.owner === 'enemy') b.hp = 0;
});
await page.waitForFunction(() => window.__rtsGame.scene.getScene('game').world.outcome === 'victory', null, { timeout: 30000 });
await page.waitForTimeout(600);
await shot('5-ending.png');

await browser.close();
if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`점검 그림 5장 저장: ${outDir}`);
