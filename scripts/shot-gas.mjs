/**
 * 가스·정제소·연구 화면 점검 (개발 서버 필요): 3맵 내 기지에 정제소·연구소를 세우고 2장 찍는다.
 * node scripts/shot-gas.mjs [주소] [폴더]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const url = process.argv[2] ?? 'http://localhost:5180/?nolock&stage=3&seed=1&nofog';
const outDir = process.argv[3] ?? 'screenshots/gas';
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const shot = (name) => page.screenshot({ path: join(outDir, name) });

await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
const button = await page.evaluate(() => {
  const b = window.__rtsGame.scene.getScene('game').children.getByName('pause-button').getBounds();
  return { x: b.centerX, y: b.centerY };
});
await page.mouse.click(button.x, button.y);
await page.mouse.move(640, 400);
await page.waitForTimeout(500);

// 내 기지: 사령부·정제소·연구소를 다 지은 채로 세우고 일꾼 3기를 가스로
const labScreen = await page.evaluate(async () => {
  const s = window.__rtsGame.scene.getScene('game');
  const { createBuilding, createTrainedUnit } = await import('/src/sim/entities.ts');
  const { addBuilding, stepWorld } = await import('/src/sim/world.ts');
  const { commandSmart } = await import('/src/sim/commands.ts');
  const w = s.world;
  const done = (kind, x, y) => {
    const b = createBuilding(w.nextId++, kind, { x, y });
    b.complete = true;
    b.progress = 1;
    b.hp = b.maxHp;
    addBuilding(w, b);
    return b;
  };
  done('commandCenter', 5, 37);
  done('refinery', 5, 33);
  const lab = done('infantryLab', 10, 33);
  w.commandCenterPlaced = true;
  const ids = [0, 1, 2].map((i) => {
    const u = createTrainedUnit(w.nextId++, 'worker', { x: 9 + i, y: 36 });
    w.units.push(u);
    return u.id;
  });
  commandSmart(w, ids, { x: 5, y: 33 });
  w.stock.mineral = 400;
  for (let i = 0; i < 20 * 40; i++) stepWorld(w);
  s.cameras.main.centerOn(8 * 48, 35 * 48);
  s.unitInput.selected.clear();
  s.unitInput.selected.add(lab.id);
  const cam = s.cameras.main;
  return { gas: w.stock.gas, x: (11 * 48 - cam.worldView.x) * cam.zoom, y: (34 * 48 - cam.worldView.y) * cam.zoom };
});
await page.waitForTimeout(400);
await shot('1-base-lab.png');
if (labScreen.gas <= 0) errors.push('40초 동안 가스가 안 모임');

// 가스를 채우고 Q → 보병 공격 연구 시작
await page.evaluate(() => {
  window.__rtsGame.scene.getScene('game').world.stock.gas = 200;
});
await page.waitForTimeout(200);
await page.keyboard.press('q');
await page.waitForTimeout(400);
await shot('2-researching.png');
const researching = await page.evaluate(() => {
  const w = window.__rtsGame.scene.getScene('game').world;
  return w.buildings.some((b) => b.research?.kind === 'infantryAttack');
});
if (!researching) errors.push('Q 로 보병 공격 연구가 시작되지 않음');

await browser.close();
if (errors.length > 0) {
  process.stderr.write(errors.join('\n') + '\n');
  process.exit(1);
}
process.stdout.write(`ok (가스 ${labScreen.gas})\n`);
