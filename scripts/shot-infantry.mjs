/**
 * 치료병·화염병 화면 점검 (개발 서버 필요): 병영 버튼과, 화염병·치료병이 떼거리와 싸우는 장면 2장.
 * node scripts/shot-infantry.mjs [주소] [폴더]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const url = process.argv[2] ?? 'http://localhost:5180/?nolock&stage=3&seed=1&nofog';
const outDir = process.argv[3] ?? 'screenshots/infantry';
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

// 병영 + 연구소를 세우고 병영을 고른다 → F 화염병, G 치료병 버튼
const raxScreen = await page.evaluate(async () => {
  const s = window.__rtsGame.scene.getScene('game');
  const { createBuilding } = await import('/src/sim/entities.ts');
  const { addBuilding } = await import('/src/sim/world.ts');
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
  const rax = done('barracks', 12, 37);
  done('infantryLab', 10, 33);
  w.commandCenterPlaced = true;
  w.stock.mineral = 500;
  w.stock.gas = 100;
  s.cameras.main.centerOn(10 * 48, 36 * 48);
  s.unitInput.selected.clear();
  s.unitInput.selected.add(rax.id);
  return true;
});
await page.waitForTimeout(400);
await shot('1-barracks.png');
if (!raxScreen) errors.push('병영 화면 준비 실패');

// 싸움: 화염병 2 + 치료병 1 + 소총병 2 앞에 떼거리 6
await page.evaluate(async () => {
  const s = window.__rtsGame.scene.getScene('game');
  const { createCreature, createTrainedUnit } = await import('/src/sim/entities.ts');
  const { stepWorld } = await import('/src/sim/world.ts');
  const w = s.world;
  const add = (kind, x, y) => {
    const u = createTrainedUnit(w.nextId++, kind, { x, y });
    w.units.push(u);
    return u;
  };
  add('flamer', 18, 31);
  add('flamer', 18, 33);
  add('rifleman', 16, 31);
  const hurt = add('rifleman', 16, 33);
  hurt.hp = 20;
  add('medic', 15, 32);
  for (let i = 0; i < 6; i++) w.creatures.push(createCreature(w.nextId++, 'swarm', { x: 21 + (i % 2), y: 30 + i * 0.7 }));
  for (let i = 0; i < 12; i++) stepWorld(w);
  s.cameras.main.centerOn(18 * 48, 32 * 48);
  s.unitInput.selected.clear();
});
await page.waitForTimeout(150);
await shot('2-fight.png');

await browser.close();
if (errors.length > 0) {
  process.stderr.write(errors.join('\n') + '\n');
  process.exit(1);
}
process.stdout.write('ok\n');
