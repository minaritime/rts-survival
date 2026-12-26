/**
 * 9스테이지 빙하 점검 (2026-12-26). 개발 서버를 띄운 뒤
 *   node scripts/shot-stage9.mjs [주소] [저장할 폴더]
 * 1 시작 화면 2 시작 기지(위 줄: 결정·생존 시간·혹한·밤) 3 본진 결정 광맥에 선 결정 채굴기·고등 연구소·중장 보행기
 * 4 동쪽 틈으로 몰려온 자폭형·우두머리. 브라우저 오류가 있으면 실패.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const TILE = 48;
const base = process.argv[2] ?? 'http://localhost:5180/?nolock&seed=1&stage=9&nofog';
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
if (!(await world('w.night !== null && w.cold !== null && w.waves.enabled && w.waves.surviveSeconds === 1320 && w.map.features.crystals.length === 4'))) {
  errors.push('9맵에 혹한·밤·22분 공격·결정 광맥이 없음');
}

// 본진 결정 광맥에 채굴기, 곁에 발전기·고등 연구소·중장 보행기
await page.evaluate(async () => {
  const w = window.__rtsGame.scene.getScene('game').world;
  const ent = await import('/src/sim/entities.ts');
  const wd = await import('/src/sim/world.ts');
  const put = (kind, x, y) => {
    const b = ent.createBuilding(w.nextId++, kind, { x, y });
    b.complete = true;
    b.progress = 1;
    b.hp = b.maxHp;
    wd.addBuilding(w, b);
  };
  put('generator', 13, 31);
  put('crystalExtractor', 16, 31);
  put('advancedLab', 13, 28);
  w.units.push(ent.createTrainedUnit(w.nextId++, 'walker', { x: 18, y: 28 }));
  w.units.push(ent.createTrainedUnit(w.nextId++, 'walker', { x: 19, y: 30 }));
  w.stock.crystal = 35;
});
await centerOn(15, 29);
await page.waitForTimeout(800);
await shot('3-crystal.png');

// 동쪽 틈 밖에 자폭형·우두머리
await page.evaluate(async () => {
  const w = window.__rtsGame.scene.getScene('game').world;
  const ent = await import('/src/sim/entities.ts');
  w.creatures.push(ent.createCreature(w.nextId++, 'boss', { x: 27, y: 25 }));
  for (let i = 0; i < 6; i++) w.creatures.push(ent.createCreature(w.nextId++, 'exploder', { x: 25 + (i % 3), y: 23 + Math.floor(i / 3) * 4 }));
});
await centerOn(22, 26);
await page.waitForTimeout(700);
await shot('4-exploder-boss.png');

await browser.close();
if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`점검 그림 4장 저장: ${outDir}`);
