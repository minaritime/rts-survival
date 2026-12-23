/**
 * 1스테이지 "지휘관만 조작" 화면 점검 (개발 서버 필요): 병영 유지 수 버튼, 지휘관 따라와 버튼, 일꾼을 골랐을 때 빈 명령 칸.
 * node scripts/shot-auto.mjs [주소] [폴더]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const url = process.argv[2] ?? 'http://localhost:5180/?nolock&stage=1&seed=1&nofog';
const outDir = process.argv[3] ?? 'screenshots/auto';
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

// 사령부·병영을 다 지은 채로 놓고 병영 소총병 유지 3 → 1분 돌리기
const info = await page.evaluate(async () => {
  const s = window.__rtsGame.scene.getScene('game');
  const { createBuilding } = await import('/src/sim/entities.ts');
  const { addBuilding, stepWorld } = await import('/src/sim/world.ts');
  const { commandKeep } = await import('/src/sim/systems/autoControl.ts');
  const w = s.world;
  const done = (kind, x, y) => {
    const b = createBuilding(w.nextId++, kind, { x, y });
    b.complete = true;
    b.progress = 1;
    b.hp = b.maxHp;
    addBuilding(w, b);
    return b;
  };
  done('commandCenter', 12, 19);
  const barracks = done('barracks', 20, 25);
  w.commandCenterPlaced = true;
  w.stock.mineral = 2000;
  for (let i = 0; i < 3; i++) commandKeep(w, barracks.id, 'rifleman', 1);
  const end = w.tick + 20 * 90;
  while (w.tick < end) {
    w.satiety = 100;
    stepWorld(w);
  }
  s.cameras.main.centerOn(20 * 48, 24 * 48);
  s.unitInput.selected.clear();
  s.unitInput.selected.add(barracks.id);
  const mine = (kind) => w.units.filter((u) => u.owner === 'player' && u.kind === kind && u.hp > 0).length;
  const busy = w.units.filter((u) => u.kind === 'worker' && u.order.type !== 'idle').length;
  return { auto: w.autoControl, workers: mine('worker'), busy, rifles: mine('rifleman') };
});
await page.waitForTimeout(400);
await shot('1-barracks-keep.png');
if (!info.auto) errors.push('1스테이지인데 자동 판이 아님');
if (info.workers < 5) errors.push(`일꾼 ${info.workers} (5 이상이어야 함)`);
if (info.busy < info.workers) errors.push(`노는 일꾼 ${info.workers - info.busy}`);
if (info.rifles !== 3) errors.push(`소총병 ${info.rifles} (3 이어야 함)`);

// 지휘관: 따라와 버튼
await page.evaluate(() => {
  const s = window.__rtsGame.scene.getScene('game');
  s.unitInput.selected.clear();
  s.unitInput.selected.add(s.world.commanderId);
});
await page.waitForTimeout(300);
await shot('2-commander.png');

// 일꾼: 명령 칸이 비어야 함
const workerButtons = await page.evaluate(async () => {
  const s = window.__rtsGame.scene.getScene('game');
  const { commandsFor } = await import('/src/view/ui/commandButtons.ts');
  const worker = s.world.units.find((u) => u.kind === 'worker');
  s.unitInput.selected.clear();
  s.unitInput.selected.add(worker.id);
  return commandsFor(s.world, s.unitInput.selected).length;
});
await page.waitForTimeout(300);
await shot('3-worker.png');
if (workerButtons !== 0) errors.push(`일꾼 명령 버튼 ${workerButtons}`);

await browser.close();
if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exit(1);
}
process.stdout.write(`ok ${JSON.stringify(info)}\n`);
