/**
 * 개발 서버를 띄운 상태에서 실제로 눌러 보며 화면을 찍는다 (2026-12-23 스타식 시작에 맞춰 다시 씀).
 *   npm run dev  (다른 창)
 *   node scripts/screenshot.mjs [주소] [저장할 폴더]
 *
 * 튜토리얼: 시작 화면 → 시작 기지(사령부 + 일꾼 4) → 일꾼 클릭·끌어 고르기 → 미네랄 우클릭 → F1(노는 일꾼)
 * → 일꾼 뽑기(S) → 병영(B) 놓기. 그다음 1스테이지: 괴물 공격 경고·싸움·15분 승리.
 * 주소에 ?nolock 을 붙여 연다 (헤드리스 브라우저는 마우스 가두기를 못 씀)
 * 브라우저 오류(콘솔 error, 예외)가 하나라도 있으면 실패로 끝난다.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const TILE = 48;
const base = process.argv[2] ?? 'http://localhost:5180/?nolock&seed=1';
const outDir = process.argv[3] ?? 'screenshots';
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`예외: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`콘솔: ${m.text()}`);
});

let shotCount = 0;
const shot = async (name) => {
  await page.screenshot({ path: join(outDir, name) });
  shotCount += 1;
};

/** 칸 한가운데의 화면 좌표 (지금 카메라 기준) */
const tileToScreen = (tx, ty) =>
  page.evaluate(
    ({ tx, ty, tile }) => {
      const cam = window.__rtsGame.scene.getScene('game').cameras.main;
      return { x: (tx * tile + tile / 2 - cam.worldView.x) * cam.zoom, y: (ty * tile + tile / 2 - cam.worldView.y) * cam.zoom };
    },
    { tx, ty, tile: TILE },
  );

/** 유닛 몸 한가운데의 화면 좌표 */
const unitToScreen = (id) =>
  page.evaluate(
    ({ id, tile }) => {
      const s = window.__rtsGame.scene.getScene('game');
      const u = s.world.units.find((x) => x.id === id);
      const cam = s.cameras.main;
      return { x: (u.x * tile + tile / 2 - cam.worldView.x) * cam.zoom, y: (u.y * tile + tile / 2 - cam.worldView.y) * cam.zoom };
    },
    { id, tile: TILE },
  );

const click = async (tx, ty, button = 'left') => {
  const p = await tileToScreen(tx, ty);
  await page.mouse.click(p.x, p.y, { button });
};

/** 게임 상태가 조건을 만족할 때까지 기다린다 (헤드리스 브라우저는 게임 시간이 실제보다 느리게 흐름) */
const waitForWorld = (predicateSource, timeout = 30000) =>
  page.waitForFunction(
    (src) => new Function('world', `return (${src})`)(window.__rtsGame.scene.getScene('game').world),
    predicateSource,
    { timeout },
  );
const world = (expr) => page.evaluate((e) => new Function('w', `return (${e})`)(window.__rtsGame.scene.getScene('game').world), expr);
const selected = () => page.evaluate(() => [...window.__rtsGame.scene.getScene('game').unitInput.selected]);

const startGame = async (url) => {
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__rtsGame?.scene.getScene('game')?.children?.getByName('pause-button'));
  await page.waitForTimeout(800);
  const b = await page.evaluate(() => {
    const r = window.__rtsGame.scene.getScene('game').children.getByName('pause-button').getBounds();
    return { x: r.centerX, y: r.centerY };
  });
  await page.mouse.click(b.x, b.y);
  await page.mouse.move(640, 400);
  await page.waitForTimeout(500);
};

// ── 튜토리얼 ──
await page.goto(base, { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
await shot('0-title.png');
await startGame(base);

const start = await world(`({
  cc: w.buildings.filter((b) => b.owner === 'player').map((b) => ({ kind: b.kind, complete: b.complete, x: b.x, y: b.y })),
  workers: w.units.filter((u) => u.owner === 'player' && u.kind === 'worker').map((u) => u.id),
})`);
if (start.cc.length !== 1 || start.cc[0].kind !== 'commandCenter' || !start.cc[0].complete) errors.push(`시작 건물이 이상함 ${JSON.stringify(start.cc)}`);
if (start.workers.length !== 4) errors.push(`시작 일꾼 ${start.workers.length} (4 여야 함)`);
const cc = start.cc[0];
// 사령부·일꾼·미네랄이 위 줄·아래 판에 안 가리게
await page.evaluate(({ x, y }) => window.__rtsGame.scene.getScene('game').cameras.main.centerOn((x - 1) * 48, (y + 2) * 48), cc);
await page.waitForTimeout(200);
await shot('1-start-base.png');

// 일꾼 하나 클릭 → 하나 선택
const first = await unitToScreen(start.workers[0]);
await page.mouse.click(first.x, first.y);
if ((await selected()).length !== 1) errors.push('일꾼을 클릭해도 선택되지 않음');
// 빈 땅 클릭 → 해제
const empty = await tileToScreen(cc.x + 6, cc.y + 4);
await page.mouse.click(empty.x, empty.y);
if ((await selected()).length !== 0) errors.push('빈 땅을 클릭해도 선택이 안 풀림');
// 사령부 둘레를 크게 끌어 일꾼 넷을 고른다
const a = await tileToScreen(cc.x - 3, cc.y - 3);
const b = await tileToScreen(cc.x + 5, cc.y + 5);
await page.mouse.move(a.x, a.y);
await page.mouse.down();
await page.mouse.move(b.x, b.y, { steps: 8 });
await page.waitForTimeout(150);
await shot('2-drag.png');
await page.mouse.up();
const dragged = await selected();
if (dragged.length !== 4) errors.push(`끌어서 고른 유닛 ${dragged.length} (일꾼 4 여야 함)`);

// 가장 가까운 미네랄 우클릭 → 넷 다 캐러 감, 나른 미네랄이 들어옴
const mineral = await world(`(() => {
  const c = { x: ${cc.x} + 1, y: ${cc.y} + 1 };
  const n = w.nodes.filter((n) => n.kind === 'mineral').sort((p, q) => Math.hypot(p.x - c.x, p.y - c.y) - Math.hypot(q.x - c.x, q.y - c.y))[0];
  return { x: n.x, y: n.y };
})()`);
await click(mineral.x, mineral.y, 'right');
await page.mouse.move(640, 300);
await waitForWorld('world.stats.workerMineral > 0', 60000);
await shot('3-mining.png');
if ((await world(`w.units.filter((u) => u.kind === 'worker' && u.order.type === 'gather').length`)) < 4) errors.push('일꾼 넷이 모두 채집하지 않음');

// F1: 노는 일꾼이 없으면 아무것도 안 고름 → 하나를 세우면 그 일꾼을 고름
await page.mouse.click(empty.x, empty.y);
await page.keyboard.press('F1');
if ((await selected()).length !== 0) errors.push('노는 일꾼이 없는데 F1 이 무언가를 고름');
await page.evaluate((id) => {
  const w = window.__rtsGame.scene.getScene('game').world;
  w.units.find((u) => u.id === id).order = { type: 'idle' };
}, start.workers[3]);
await page.keyboard.press('F1');
const idlePick = await selected();
if (idlePick.length !== 1 || idlePick[0] !== start.workers[3]) errors.push(`F1 로 노는 일꾼을 못 고름 ${JSON.stringify(idlePick)}`);

// 사령부 클릭 → S(일꾼) → 일꾼이 나옴
await page.evaluate(({ x, y }) => window.__rtsGame.scene.getScene('game').cameras.main.centerOn((x - 1) * 48, (y + 2) * 48), cc);
await page.waitForTimeout(100);
await click(cc.x + 1, cc.y + 1);
await page.keyboard.press('KeyS');
await page.mouse.move(640, 300);
await waitForWorld('world.stats.unitsTrained >= 1', 60000);
await shot('4-trained-worker.png');

// 노는 일꾼을 고르고 B(병영) → 사령부 오른쪽에 놓기 → 다 지어짐
await page.keyboard.press('F1');
await page.evaluate(({ x, y }) => {
  const s = window.__rtsGame.scene.getScene('game');
  s.world.stock.mineral = Math.max(s.world.stock.mineral, 500);
  s.cameras.main.centerOn((x + 2) * 48, (y + 2) * 48); // F1 이 옮긴 화면을 사령부 곁으로 되돌림
}, cc);
await page.keyboard.press('KeyB');
const spot = await tileToScreen(cc.x + 6, cc.y + 1);
await page.mouse.move(spot.x, spot.y);
await page.waitForTimeout(200);
await shot('5-placing-barracks.png');
await page.mouse.click(spot.x, spot.y);
await waitForWorld("world.buildings.some((b) => b.kind === 'barracks' && b.complete)", 120000);
await page.mouse.move(640, 300);
await shot('6-barracks.png');

// ── 1스테이지 ──
await startGame(base.replace('?', '?stage=1&'));
if (!(await world('w.waves.enabled'))) errors.push('1스테이지인데 괴물 공격이 꺼져 있음');
// 소총병 넷을 사령부 앞에 두고, 공격을 8초 뒤로 당겨 경고·싸움을 본다
const fightAt = await page.evaluate(async () => {
  const s = window.__rtsGame.scene.getScene('game');
  const { createTrainedUnit } = await import('/src/sim/entities.ts');
  const w = s.world;
  const c = w.buildings.find((b) => b.owner === 'player');
  for (let i = 0; i < 4; i++) w.units.push(createTrainedUnit(w.nextId++, 'rifleman', { x: c.x + 4 + (i % 2), y: c.y + Math.floor(i / 2) }));
  w.waves.nextAt = w.tick / 20 + 8;
  return { x: c.x, y: c.y };
});
await page.waitForTimeout(400);
await shot('7-wave-warning.png');
await waitForWorld("world.creatures.some((c) => c.kind === 'swarm')", 60000);
await waitForWorld(`world.creatures.some((c) => Math.hypot(c.x - ${fightAt.x}, c.y - ${fightAt.y}) < 9) || world.stats.monstersKilled > 0`, 180000);
await page.evaluate(({ x, y }) => window.__rtsGame.scene.getScene('game').cameras.main.centerOn((x + 3) * 48, y * 48), fightAt);
await page.waitForTimeout(300);
await shot('8-fight.png');
await waitForWorld("world.stats.monstersKilled >= 1 || world.outcome === 'defeat'", 180000);
if ((await world('w.stats.monstersKilled')) < 1) errors.push('소총병이 괴물을 하나도 못 잡음');

// 15분 끝 → 퇴각 → 승리 창
await page.evaluate(() => {
  const w = window.__rtsGame.scene.getScene('game').world;
  for (const b of w.buildings) b.hp = 1e9;
  w.tick = (w.waves.surviveSeconds - 1) * 20;
  w.waves.nextAt = w.waves.surviveSeconds + 100;
});
await waitForWorld("world.outcome === 'victory'", 120000);
await page.waitForTimeout(300);
await shot('9-victory.png');

await browser.close();

if (errors.length > 0) {
  process.stderr.write(errors.join('\n') + '\n');
  process.exit(1);
}
process.stdout.write(`ok ${shotCount}장 -> ${outDir}\n`);
