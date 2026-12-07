/**
 * 적 고원 관문벽·입구 포탑 화면 점검 (개발 서버 필요): 서쪽 문, 남쪽 틈 2장.
 * node scripts/shot-gates.mjs [주소] [폴더]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const url = process.argv[2] ?? 'http://localhost:5180/?nolock&stage=3&seed=1&nofog';
const outDir = process.argv[3] ?? 'screenshots/gates';
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
const button = await page.evaluate(() => {
  const b = window.__rtsGame.scene.getScene('game').children.getByName('pause-button').getBounds();
  return { x: b.centerX, y: b.centerY };
});
await page.mouse.click(button.x, button.y);
await page.mouse.move(640, 400);
await page.waitForTimeout(500);

const gates = await page.evaluate(() => window.__rtsGame.scene.getScene('game').world.buildings.filter((b) => b.owner === 'enemy' && b.kind === 'barricade').length);
if (gates !== 6) errors.push(`관문벽이 ${gates}개`);

for (const [name, x, y] of [['1-west.png', 40, 16], ['2-south.png', 56, 22]]) {
  await page.evaluate(([cx, cy]) => window.__rtsGame.scene.getScene('game').cameras.main.centerOn(cx * 48, cy * 48), [x, y]);
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(outDir, name) });
}

await browser.close();
if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`ok: ${outDir}`);
