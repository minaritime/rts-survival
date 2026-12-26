/**
 * 10스테이지 늪 점검 (2026-12-26). 개발 서버를 띄운 뒤
 *   node scripts/shot-stage10.mjs [주소] [저장할 폴더]
 * 1 시작 화면 2 시작 기지(폭풍, 적 사령부 둘) 3 적 본진의 적 전용 결정 채굴기·고등 연구소·비행장·중장 보행기
 * 4 내 고등 연구소를 골랐을 때 결정 정제 버튼. 브라우저 오류가 있으면 실패.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const TILE = 48;
const base = process.argv[2] ?? 'http://localhost:5180/?nolock&seed=1&stage=10&nofog';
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
if (!(await world("w.storm !== null && !w.waves.enabled && w.map.features.crystals.length === 5 && !w.lockedUpgrades.has('crystalRefining') && w.buildings.filter((b) => b.owner === 'enemy' && b.kind === 'commandCenter').length === 2"))) {
  errors.push('10맵에 폭풍·결정 광맥·결정 정제·적 사령부 둘이 없음');
}

// 적 본진: 결정 채굴기·고등 연구소·비행장·중장 보행기 (적 전용 그림)
await page.evaluate(async () => {
  const w = window.__rtsGame.scene.getScene('game').world;
  const ent = await import('/src/sim/entities.ts');
  const wd = await import('/src/sim/world.ts');
  const put = (kind, x, y, owner) => {
    const b = ent.createBuilding(w.nextId++, kind, { x, y }, owner);
    b.complete = true;
    b.progress = 1;
    b.hp = b.maxHp;
    wd.addBuilding(w, b);
    return b;
  };
  put('crystalExtractor', 48, 12, 'enemy');
  put('advancedLab', 52, 8, 'enemy');
  put('airfield', 51, 13, 'enemy');
  w.units.push(ent.createTrainedUnit(w.nextId++, 'walker', { x: 50, y: 17 }, 'enemy'));
  w.units.push(ent.createTrainedUnit(w.nextId++, 'walker', { x: 52, y: 18 }, 'enemy'));
  put('generator', 8, 26, 'player');
  window.__lab = put('advancedLab', 8, 29, 'player').id;
});
await centerOn(52, 12);
await page.waitForTimeout(800);
await shot('3-enemy-crystal.png');

// 내 고등 연구소를 골라 결정 정제 버튼
await page.evaluate(() => {
  const scene = window.__rtsGame.scene.getScene('game');
  const lab = scene.world.buildings.find((b) => b.id === window.__lab);
  scene.cameras.main.centerOn((lab.x + 1) * 48, (lab.y + 1) * 48);
});
await page.waitForTimeout(400);
const lab = await page.evaluate(() => {
  const scene = window.__rtsGame.scene.getScene('game');
  const lab = scene.world.buildings.find((b) => b.id === window.__lab);
  const cam = scene.cameras.main;
  return { x: ((lab.x + 1) * 48 - cam.worldView.x) * cam.zoom, y: ((lab.y + 1) * 48 - cam.worldView.y) * cam.zoom };
});
await page.mouse.click(lab.x, lab.y);
await page.waitForTimeout(500);
await shot('4-refining.png');

await browser.close();
if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`점검 그림 4장 저장: ${outDir}`);
