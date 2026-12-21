/**
 * 멀리 보기·미니맵 명령·완료 알림 화면 점검 (개발 서버 필요).
 * node scripts/shot-overview.mjs [주소] [폴더]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const url = process.argv[2] ?? 'http://localhost:5180/?nolock&stage=2&seed=1&nofog';
const outDir = process.argv[3] ?? 'screenshots/overview';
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
await shot('0-title.png');
const button = await page.evaluate(() => {
  const b = window.__rtsGame.scene.getScene('game').children.getByName('pause-button').getBounds();
  return { x: b.centerX, y: b.centerY };
});
await page.mouse.click(button.x, button.y);
await page.mouse.move(800, 400);

// 사령부·병영·연구소를 세우고 일꾼·소총병이 나오게 + 연구가 곧 끝나게
await page.evaluate(async () => {
  const s = window.__rtsGame.scene.getScene('game');
  const { createBuilding, createTrainedUnit } = await import('/src/sim/entities.ts');
  const { addBuilding } = await import('/src/sim/world.ts');
  const w = s.world;
  const put = (kind, x, y) => {
    const b = createBuilding(w.nextId++, kind, { x, y });
    b.complete = true;
    b.progress = 1;
    b.hp = b.maxHp;
    addBuilding(w, b);
    return b;
  };
  put('commandCenter', 7, 33);
  const barracks = put('barracks', 14, 37);
  barracks.trainQueue.push('rifleman', 'rifleman');
  barracks.trainStarted = true;
  barracks.trainProgress = 0.98;
  const lab = put('infantryLab', 19, 33);
  lab.research = { kind: 'infantryAttack', level: 1, seconds: 59.5 };
  const depot = put('supplyDepot', 10, 28);
  depot.complete = false;
  depot.progress = 0.99;
  const worker = createTrainedUnit(w.nextId++, 'worker', { x: 12, y: 29 });
  worker.order = { type: 'build', buildingId: depot.id };
  w.units.push(worker);
  for (let i = 0; i < 6; i++) w.units.push(createTrainedUnit(w.nextId++, 'rifleman', { x: 14 + i, y: 30 }));
  s.unitInput.selected.clear();
  for (const u of w.units) if (u.kind === 'rifleman') s.unitInput.selected.add(u.id);
});
await page.waitForFunction(() => window.__rtsGame.scene.getScene('game').world.noticeCount >= 3, null, { timeout: 8000 });
await page.waitForTimeout(250);
await shot('1-notices.png');

const state = () =>
  page.evaluate(() => {
    const s = window.__rtsGame.scene.getScene('game');
    const u = s.world.units.find((x) => x.kind === 'rifleman');
    const cam = s.cameras.main;
    const m = s.minimap.camera;
    return { order: u.order, zoom: cam.zoom, view: { x: cam.worldView.x, y: cam.worldView.y }, m: { x: m.x, y: m.y } };
  });
// 미니맵 오른쪽 클릭 = 이동, A 다음 왼쪽 클릭 = 공격하며 이동 (화면은 그대로)
const before = await state();
const at = (tx, ty) => [before.m.x + (tx + 0.5) * 3, before.m.y + (ty + 0.5) * 3];
await page.mouse.click(...at(30, 30), { button: 'right' });
let now = await state();
check(now.order.type === 'move' && Math.hypot(now.order.target.x - 30, now.order.target.y - 30) < 5, `미니맵 이동 안 됨 ${JSON.stringify(now.order)}`);
await page.keyboard.press('KeyA');
await page.mouse.click(...at(40, 22));
now = await state();
check(now.order.type === 'attackMove' && Math.hypot(now.order.target.x - 40, now.order.target.y - 22) < 6, `미니맵 공격 이동 안 됨 ${JSON.stringify(now.order)}`);
check(now.view.x === before.view.x && now.view.y === before.view.y, '미니맵 명령에 화면이 움직임');
await shot('2-minimap-order.png');

// 휠: 커서 밑 땅이 그대로인지
await page.mouse.move(1000, 300);
const ground = () =>
  page.evaluate(() => {
    const p = window.__rtsGame.scene.getScene('game').cameras.main.getWorldPoint(1000, 300);
    return { x: p.x, y: p.y };
  });
await page.evaluate(() => window.__rtsGame.scene.getScene('game').cameras.main.centerOn(1500, 1100));
await page.waitForTimeout(100);
const g0 = await ground();
await page.mouse.wheel(0, -100);
await page.waitForTimeout(100);
const g1 = await ground();
check(Math.hypot(g0.x - g1.x, g0.y - g1.y) < 3, `확대할 때 커서 밑이 움직임 ${JSON.stringify([g0, g1])}`);
for (let i = 0; i < 8; i++) await page.mouse.wheel(0, 100);
await page.waitForTimeout(100);
await shot('3-far.png');
// 스페이스 = 마지막 알림 자리로
await page.keyboard.press('Space');
await page.waitForTimeout(100);
const jumped = await state();
check(jumped.view.y > 300 && jumped.view.x < 400, `스페이스로 안 감 ${JSON.stringify(jumped.view)}`);

await browser.close();
if (errors.length > 0) {
  process.stderr.write(errors.join('\n') + '\n');
  process.exit(1);
}
process.stdout.write('ok\n');
