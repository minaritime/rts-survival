/**
 * 차량 단계 화면 점검: 고급 건물 쪽, 공장·벙커 카드, 전차 고정 포격 (개발 서버 필요).
 * node scripts/shot-vehicles.mjs [주소] [폴더]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const url = process.argv[2] ?? 'http://localhost:5180/?nolock&stage=2&seed=1&nofog';
const outDir = process.argv[3] ?? 'screenshots/vehicles';
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const shot = (name) => page.screenshot({ path: join(outDir, name) });
const check = (ok, what) => ok || errors.push(what);

await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__rtsGame?.scene.getScene('game')?.children?.getByName('pause-button'));
const button = await page.evaluate(() => {
  const b = window.__rtsGame.scene.getScene('game').children.getByName('pause-button').getBounds();
  return { x: b.centerX, y: b.centerY };
});
await page.mouse.click(button.x, button.y);
await page.mouse.move(800, 300);

const ids = await page.evaluate(async () => {
  const s = window.__rtsGame.scene.getScene('game');
  const { createBuilding, createTrainedUnit } = await import('/src/sim/entities.ts');
  const { addBuilding } = await import('/src/sim/world.ts');
  const w = s.world;
  w.stock.mineral = 1000;
  w.stock.gas = 500;
  const put = (kind, x, y) => {
    const b = createBuilding(w.nextId++, kind, { x, y });
    b.complete = true;
    b.progress = 1;
    b.hp = b.maxHp;
    addBuilding(w, b);
    return b.id;
  };
  const unit = (kind, x, y) => {
    const u = createTrainedUnit(w.nextId++, kind, { x, y });
    w.units.push(u);
    return u.id;
  };
  put('commandCenter', 7, 33);
  put('barracks', 13, 37);
  const factory = put('factory', 18, 36);
  put('vehicleLab', 23, 37);
  const bunker = put('bunker', 20, 31);
  for (let y = 30; y < 35; y++) put('reinforcedWall', 24, y);
  put('barricade', 24, 35);
  const men = [0, 1, 2].map((i) => unit('rifleman', 18 + i, 34));
  const tanks = [unit('tank', 15, 30), unit('tank', 17, 30), unit('tank', 16, 32)];
  unit('scout', 13, 30);
  unit('scout', 14, 33);
  return { factory, bunker, men, tanks };
});
const select = (list) =>
  page.evaluate((l) => {
    const s = window.__rtsGame.scene.getScene('game').unitInput.selected;
    s.clear();
    for (const id of l) s.add(id);
  }, list);
const world = (fn, arg) => page.evaluate(fn, arg);

await page.keyboard.press('F1');
await page.keyboard.press('KeyT');
await page.waitForTimeout(150);
await page.mouse.move(1446, 740); // 공장 단추 (E)
await page.waitForTimeout(150);
await shot('1-advanced.png');

await select([ids.factory]);
await page.keyboard.press('KeyA');
await page.keyboard.press('KeyS');
await page.waitForTimeout(150);
await shot('2-factory.png');
check(await world((id) => window.__rtsGame.scene.getScene('game').world.buildings.find((b) => b.id === id).trainQueue.join() === 'scout,tank', ids.factory), '공장 생산 단축키 안 됨');

// 보병을 벙커에 (오른쪽 클릭)
await select(ids.men);
const at = await world((id) => {
  const s = window.__rtsGame.scene.getScene('game');
  const b = s.world.buildings.find((x) => x.id === id);
  const cam = s.cameras.main;
  return { x: ((b.x + 1) * 48 - cam.worldView.x) * cam.zoom, y: ((b.y + 1) * 48 - cam.worldView.y) * cam.zoom };
}, ids.bunker);
await page.mouse.click(at.x, at.y, { button: 'right' });
await page.waitForFunction((id) => window.__rtsGame.scene.getScene('game').world.buildings.find((b) => b.id === id).garrison.length === 3, ids.bunker, { timeout: 8000 }).catch(() => errors.push('벙커에 안 탐'));
await select([ids.bunker]);
await page.waitForTimeout(150);
await shot('3-bunker.png');

// 전차 둘만 고정 (E). 하나는 이동 모드로 남겨 둔다
await select(ids.tanks.slice(0, 2));
await page.keyboard.press('KeyE');
await page.waitForTimeout(1500);
await shot('4-shifting.png');
await page.waitForFunction((id) => window.__rtsGame.scene.getScene('game').world.units.find((u) => u.id === id).sieged, ids.tanks[0], { timeout: 8000 });
await world(async () => {
  const s = window.__rtsGame.scene.getScene('game');
  const { createCreature } = await import('/src/sim/entities.ts');
  for (let i = 0; i < 9; i++) s.world.creatures.push(createCreature(s.world.nextId++, i % 3 ? 'swarm' : 'charger', { x: 26 + (i % 3), y: 30 + Math.floor(i / 3) }));
});
await page.waitForFunction(() => window.__rtsGame.scene.getScene('game').world.shots.some((x) => x.kind === 'shell'), null, { timeout: 6000 });
await shot('5-siege.png');

await browser.close();
if (errors.length > 0) {
  process.stderr.write(errors.join('\n') + '\n');
  process.exit(1);
}
process.stdout.write('ok\n');
