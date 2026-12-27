/**
 * 생존형 끝 연출 점검 (2026-12-27). 개발 서버를 띄운 뒤
 *   node scripts/shot-finale.mjs [주소] [저장할 폴더]
 * 생존형 일곱 판(1·2·4·5·8·9·12)을 끝나기 직전으로 돌려 괴물을 흩어 두고, 장치가 켜질 때 1장 + 물결이 퍼지는 중 1장,
 * 1맵은 결과 창까지 1장 더. 브라우저 오류가 있거나 이기지 못하면 실패.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const base = process.argv[2] ?? 'http://localhost:5180/';
const outDir = process.argv[3] ?? 'screenshots';
mkdirSync(outDir, { recursive: true });
const STAGES = [1, 2, 4, 5, 8, 9, 12];

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`예외: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`콘솔: ${m.text()}`);
});
const scene = () => window.__rtsGame.scene.getScene('game');

for (const stage of STAGES) {
  await page.goto(`${base}?nolock&nofog&seed=1&stage=${stage}`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__rtsGame?.scene.getScene('game')?.children?.getByName('pause-button'));
  const b = await page.evaluate(() => {
    const r = window.__rtsGame.scene.getScene('game').children.getByName('pause-button').getBounds();
    return { x: r.centerX, y: r.centerY };
  });
  await page.mouse.click(b.x, b.y);
  await page.mouse.move(640, 400);
  // 끝나기 1초 전으로, 괴물을 지도에 흩어 둔다
  await page.evaluate(async () => {
    const w = window.__rtsGame.scene.getScene('game').world;
    const ent = await import('/src/sim/entities.ts');
    w.meteor = null; // 시간을 건너뛰면 밀린 운석이 한꺼번에 떨어진다 (점검에서만)
    w.tick = (w.waves.surviveSeconds - 1) * 20;
    w.waves.nextAt = w.waves.surviveSeconds + 100;
    for (let i = 0; i < 40; i++) {
      const x = 3 + ((i * 17) % (w.map.grid.width - 6));
      const y = 3 + ((i * 11) % (w.map.grid.height - 6));
      if (w.map.grid.passable[y * w.map.grid.width + x]) w.creatures.push(ent.createCreature(w.nextId++, 'swarm', { x, y }));
    }
    const cam = window.__rtsGame.scene.getScene('game').cameras.main;
    cam.setZoom(0.5);
    cam.centerOn((w.map.grid.width / 2) * 48, (w.map.grid.height / 2) * 48);
  });
  await page.waitForFunction(() => {
    const w = window.__rtsGame.scene.getScene('game').world;
    return w.finale && w.tick / 20 - w.finale.startedAt > 1.2;
  }, null, { timeout: 60000 });
  await page.screenshot({ path: join(outDir, `${stage}-a-charge.png`) });
  await page.waitForFunction(() => {
    const w = window.__rtsGame.scene.getScene('game').world;
    const r = (w.tick / 20 - w.finale.startedAt - 2) * 14;
    return r > w.finale.reach * 0.4;
  }, null, { timeout: 60000 });
  await page.screenshot({ path: join(outDir, `${stage}-b-wave.png`) });
  if (stage === 1) {
    await page.waitForFunction(() => window.__rtsGame.scene.getScene('game').world.outcome === 'victory', null, { timeout: 60000 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(outDir, `${stage}-c-victory.png`) });
  }
}

await browser.close();
if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`점검 그림 저장: ${outDir}`);
