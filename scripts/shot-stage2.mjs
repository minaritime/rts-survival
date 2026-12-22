/**
 * 2스테이지 숲 화면 점검 (개발 서버 필요): 시작 화면, 내 기지에 농장·저장고를 세우고 일꾼을 고른 명령 칸, 첫 공격.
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

// 내 기지: 사령부·농장·저장고·정제소를 다 지은 채로 + 일꾼 하나 골라 명령 칸에 농장(F)·저장고(G)가 보이는지
const info = await page.evaluate(async () => {
  const s = window.__rtsGame.scene.getScene('game');
  const { createBuilding, createTrainedUnit } = await import('/src/sim/entities.ts');
  const { addBuilding } = await import('/src/sim/world.ts');
  const { recomputeFoodCap } = await import('/src/sim/systems/support.ts');
  const w = s.world;
  const done = (kind, x, y) => {
    const b = createBuilding(w.nextId++, kind, { x, y });
    b.complete = true;
    b.progress = 1;
    b.hp = b.maxHp;
    addBuilding(w, b);
    return b;
  };
  done('commandCenter', 8, 33);
  done('farm', 14, 38);
  done('storage', 17, 38);
  done('refinery', 7, 42);
  recomputeFoodCap(w);
  w.commandCenterPlaced = true;
  const u = createTrainedUnit(w.nextId++, 'worker', { x: 13, y: 36 });
  w.units.push(u);
  s.cameras.main.centerOn(13 * 48, 37 * 48);
  s.unitInput.selected.clear();
  s.unitInput.selected.add(u.id);
  return { foodCap: w.foodCap, locked: [...w.lockedBuildings] };
});
await page.waitForTimeout(400);
await shot('2-farm-storage.png');
if (info.foodCap !== 150) errors.push(`식량 한도 ${info.foodCap} (150 이어야 함)`);
if (info.locked.length > 0) errors.push(`2맵인데 잠긴 건물 ${info.locked}`);

// 첫 공격 (5:00) 직후 북쪽 입구
await page.evaluate(async () => {
  const s = window.__rtsGame.scene.getScene('game');
  const { stepWorld } = await import('/src/sim/world.ts');
  const w = s.world;
  const c = w.units.find((u) => u.id === w.commanderId);
  c.hp = 1e9;
  while (w.tick < 20 * 303) {
    w.satiety = 100;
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
    w.satiety = 100;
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
    w.satiety = 100;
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
