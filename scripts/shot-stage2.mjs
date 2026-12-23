/**
 * 2스테이지 숲 화면 점검 (개발 서버 필요): 시작 화면, 시작 기지에서 일꾼을 고른 명령 칸, 첫 공격, 밤, 침 뱉기.
 * node scripts/shot-stage2.mjs [주소] [폴더]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const url = process.argv[2] ?? 'http://localhost:5180/?nolock&stage=2&seed=1';
const outDir = process.argv[3] ?? 'screenshots/stage2';
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const shot = (name) => page.screenshot({ path: join(outDir, name) });

await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__rtsGame?.scene.getScene('game')?.children?.getByName('pause-button'));
const button = await page.evaluate(() => {
  const b = window.__rtsGame.scene.getScene('game').children.getByName('pause-button').getBounds();
  return { x: b.centerX, y: b.centerY };
});
await page.mouse.click(button.x, button.y);
await page.mouse.move(640, 400);
await page.waitForTimeout(500);
await shot('1-start.png');

// 시작 기지(사령부 + 일꾼 4): 일꾼 하나를 골라 명령 칸을 본다
const info = await page.evaluate(() => {
  const s = window.__rtsGame.scene.getScene('game');
  const w = s.world;
  const cc = w.buildings.find((b) => b.owner === 'player' && b.kind === 'commandCenter');
  const u = w.units.find((x) => x.owner === 'player' && x.kind === 'worker');
  s.cameras.main.centerOn((cc.x + 1.5) * 48, (cc.y + 1.5) * 48);
  s.unitInput.selected.clear();
  s.unitInput.selected.add(u.id);
  return { cc: Boolean(cc?.complete), workers: w.units.filter((x) => x.owner === 'player').length, locked: [...w.lockedBuildings] };
});
await page.waitForTimeout(400);
await shot('2-start-base.png');
if (!info.cc || info.workers !== 4) errors.push(`시작 기지가 이상함: 사령부 ${info.cc}, 일꾼 ${info.workers}`);
if (info.locked.length > 0) errors.push(`2맵인데 잠긴 건물 ${info.locked}`);

// 첫 공격 (5:00) 직후 북쪽 입구
await page.evaluate(async () => {
  const s = window.__rtsGame.scene.getScene('game');
  const { stepWorld } = await import('/src/sim/world.ts');
  const w = s.world;
  for (const b of w.buildings) b.hp = 1e9; // 내 건물이 다 부서져 판이 끝나지 않게
  while (w.tick < 20 * 303) {
    stepWorld(w);
  }
  const m = w.creatures.find((x) => x.kind === 'swarm');
  if (m) s.cameras.main.centerOn(m.x * 48, m.y * 48);
});
await page.waitForTimeout(400);
await shot('3-first-wave.png');

// 밤 (5:00~8:00): 본진에서 시야가 절반으로 줄고 화면이 어두워진다
const night = await page.evaluate(async () => {
  const s = window.__rtsGame.scene.getScene('game');
  const { stepWorld } = await import('/src/sim/world.ts');
  const w = s.world;
  while (w.tick < 20 * 340) {
    stepWorld(w);
  }
  s.cameras.main.centerOn(13 * 48, 36 * 48);
  return w.night?.active ?? false;
});
await page.waitForTimeout(400);
await shot('3b-night.png');
if (!night) errors.push('5:40 인데 밤이 아님');

// 5번째 공격(10:00)부터 침 뱉기: 본진 뒷문(2칸)에 간이벽과 소총병을 두고 다가올 때까지
const spit = await page.evaluate(async () => {
  const s = window.__rtsGame.scene.getScene('game');
  const { createBuilding, createTrainedUnit } = await import('/src/sim/entities.ts');
  const { addBuilding, stepWorld } = await import('/src/sim/world.ts');
  const w = s.world;
  for (const x of [9, 10]) {
    const b = createBuilding(w.nextId++, 'barricade', { x, y: 27 });
    b.complete = true;
    b.progress = 1;
    b.hp = b.maxHp;
    addBuilding(w, b);
  }
  for (const x of [8, 11]) w.units.push(createTrainedUnit(w.nextId++, 'rifleman', { x, y: 29 }));
  const limit = 20 * 720;
  let shots = 0;
  while (w.tick < limit) {
    stepWorld(w);
    shots = w.shots.filter((x) => x.kind === 'spit').length;
    if (w.tick > 20 * 600 && shots > 0) break;
  }
  const m = w.creatures.find((x) => x.kind === 'spitter');
  if (m) s.cameras.main.centerOn(m.x * 48, m.y * 48);
  return { spitters: w.creatures.filter((x) => x.kind === 'spitter').length, shots, at: Math.round(w.tick / 20) };
});
await page.waitForTimeout(100);
await shot('4-spitter.png');
if (spit.spitters === 0) errors.push('10:00 공격에 침 뱉기가 없음');

await browser.close();
if (errors.length > 0) {
  process.stderr.write(errors.join('\n') + '\n');
  process.exit(1);
}
process.stdout.write('ok\n');
