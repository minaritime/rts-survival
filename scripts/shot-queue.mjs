/**
 * Shift 예약과 든 미네랄 그림 점검 (2026-12-24). 개발 서버를 띄운 뒤
 *   node scripts/shot-queue.mjs [주소] [저장할 폴더]
 * 일꾼 하나를 골라 우클릭으로 보내고 Shift+우클릭으로 세 곳 + 미네랄을 예약한 뒤 찍는다 (경유선이 보여야 함).
 * 다른 일꾼이 미네랄을 들고 오는 모습도 같은 장에 담긴다. 브라우저 오류가 있으면 실패.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const TILE = 48;
const base = process.argv[2] ?? 'http://localhost:5180/?nolock&seed=1&stage=1&nofog';
const outDir = process.argv[3] ?? 'screenshots';
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`예외: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`콘솔: ${m.text()}`);
});

const world = (expr) => page.evaluate((e) => new Function('w', `return (${e})`)(window.__rtsGame.scene.getScene('game').world), expr);
const waitForWorld = (src, timeout = 60000) =>
  page.waitForFunction((s) => new Function('world', `return (${s})`)(window.__rtsGame.scene.getScene('game').world), src, { timeout });
const toScreen = (tx, ty) =>
  page.evaluate(
    ({ tx, ty, tile }) => {
      const cam = window.__rtsGame.scene.getScene('game').cameras.main;
      return { x: (tx * tile + tile / 2 - cam.worldView.x) * cam.zoom, y: (ty * tile + tile / 2 - cam.worldView.y) * cam.zoom };
    },
    { tx, ty, tile: TILE },
  );

await page.goto(base, { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__rtsGame?.scene.getScene('game')?.children?.getByName('pause-button'));
await page.waitForTimeout(800);
const b = await page.evaluate(() => {
  const r = window.__rtsGame.scene.getScene('game').children.getByName('pause-button').getBounds();
  return { x: r.centerX, y: r.centerY };
});
await page.mouse.click(b.x, b.y);
await page.mouse.move(640, 400);
await page.waitForTimeout(500);

// 누군가 미네랄을 들고 오기 시작할 때까지
await waitForWorld('world.units.some((u) => u.carry > 0 && u.carryKind === "mineral")');
const worker = await world('w.units.find((u) => u.owner === "player" && u.kind === "worker" && u.carry === 0)');
const p = await toScreen(worker.x, worker.y);
await page.mouse.click(p.x, p.y);
const sx = Math.round(worker.x);
const sy = Math.round(worker.y);
const mineral = await world('w.nodes.find((n) => n.kind === "mineral")');
const right = async (tx, ty, shift) => {
  const q = await toScreen(tx, ty);
  if (shift) await page.keyboard.down('Shift');
  await page.mouse.click(q.x, q.y, { button: 'right' });
  if (shift) await page.keyboard.up('Shift');
};
await right(sx + 3, sy - 3, false);
await right(sx + 6, sy - 1, true);
await right(sx + 4, sy + 2, true);
await right(sx + 1, sy + 3, true);
await right(mineral.x, mineral.y, true);
const sel = await page.evaluate(() => [...window.__rtsGame.scene.getScene("game").unitInput.selected]);
const picked = await world(`w.units.filter((u) => ${JSON.stringify(sel)}.includes(u.id)).map((u) => ({ id: u.id, order: u.order, q: u.orderQueue }))`);
// 헤드리스는 느려서 첫 목적지에 벌써 닿았을 수 있다: 예약 3~4
const queued = picked[0]?.q.length ?? 0;
if (queued < 3) errors.push(`예약 ${queued} (3~4 여야 함)`);
await page.mouse.move(640, 300);
await page.waitForTimeout(300);
await page.screenshot({ path: join(outDir, 'queue.png') });
// 미네랄을 들고 가는 일꾼을 크게 (머리 위 결정 조각)
await waitForWorld('world.units.some((u) => u.carry > 0 && u.carryKind === "mineral")');
const carrier = await page.evaluate((tile) => {
  const s = window.__rtsGame.scene.getScene('game');
  const u = s.world.units.find((x) => x.carry > 0);
  const cam = s.cameras.main;
  cam.setZoom(1.1);
  cam.centerOn(u.x * tile + tile / 2, u.y * tile + tile / 2);
  return u.id;
}, TILE);
await page.waitForTimeout(100);
const at = await page.evaluate(
  ({ id, tile }) => {
    const s = window.__rtsGame.scene.getScene('game');
    const u = s.world.units.find((x) => x.id === id);
    const cam = s.cameras.main;
    return { x: Math.max(160, (u.x * tile + tile / 2 - cam.worldView.x) * cam.zoom), y: Math.max(140, (u.y * tile + tile / 2 - cam.worldView.y) * cam.zoom) };
  },
  { id: carrier, tile: TILE },
);
await page.screenshot({ path: join(outDir, 'carry.png'), clip: { x: at.x - 160, y: at.y - 140, width: 320, height: 240 } });

await browser.close();
if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exit(1);
}
