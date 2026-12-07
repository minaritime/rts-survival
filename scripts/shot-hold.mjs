/**
 * 위치 지키기·장갑 아이콘 화면 점검 (개발 서버 필요): 소총병 하나(경장), 사령부 하나(중장)를 골라 2장.
 * node scripts/shot-hold.mjs [주소] [폴더]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const url = process.argv[2] ?? 'http://localhost:5180/?nolock&stage=3&seed=1&nofog';
const outDir = process.argv[3] ?? 'screenshots/hold';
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

// 소총병을 고르고 H(위치 지키기) → 정보 칸에 "위치 지키는 중" + 경장 아이콘, 명령 칸에 말뚝 버튼
await page.evaluate(async () => {
  const s = window.__rtsGame.scene.getScene('game');
  const { createTrainedUnit } = await import('/src/sim/entities.ts');
  const w = s.world;
  const u = createTrainedUnit(w.nextId++, 'rifleman', { x: 14, y: 30 });
  w.units.push(u);
  s.cameras.main.centerOn(14 * 48, 30 * 48);
  s.unitInput.selected.clear();
  s.unitInput.selected.add(u.id);
});
await page.waitForTimeout(300);
await page.keyboard.press('h');
await page.waitForTimeout(400);
const order = await page.evaluate(() => {
  const s = window.__rtsGame.scene.getScene('game');
  const id = [...s.unitInput.selected][0];
  return s.world.units.find((u) => u.id === id)?.order.type;
});
if (order !== 'hold') errors.push(`H 를 눌렀는데 명령이 ${order}`);
await shot('1-rifleman-hold.png');

// 사령부를 고름 → 중장 아이콘
await page.evaluate(async () => {
  const s = window.__rtsGame.scene.getScene('game');
  const { createBuilding } = await import('/src/sim/entities.ts');
  const { addBuilding } = await import('/src/sim/world.ts');
  const w = s.world;
  const b = createBuilding(w.nextId++, 'commandCenter', { x: 5, y: 37 });
  b.complete = true;
  b.progress = 1;
  b.hp = b.maxHp;
  addBuilding(w, b);
  w.commandCenterPlaced = true;
  s.unitInput.selected.clear();
  s.unitInput.selected.add(b.id);
});
await page.waitForTimeout(400);
await shot('2-command-center.png');

await browser.close();
if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`ok: ${outDir}`);
