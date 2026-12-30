/**
 * 침략 모드 점검 (2026-12-27). 개발 서버를 띄운 뒤
 *   node scripts/shot-invader.mjs [주소] [저장할 폴더]
 * 1 시작 화면 2 둥지와 사냥하는 사냥꾼(위 줄 식량, 위 가운데 정화까지 시간·중계탑·적 병력·보호막) 3 둥지를 고른 명령 칸
 * 4 보호막이 덮인 적 고원과 정화 장치 4b 귀퉁이 중계탑 자리 보호막 5 보호막이 걷힌 뒤 내 괴물이 적 기지를 치는 모습 6 정화 물결 7 패배 창.
 * 브라우저 오류가 있으면 실패.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const base = process.argv[2] ?? 'http://localhost:5180/?nolock&seed=1&stage=invader&nofog';
const outDir = process.argv[3] ?? 'screenshots';
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`예외: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`콘솔: ${m.text()}`);
});
const shot = (name) => page.screenshot({ path: join(outDir, name) });
const world = (expr) => page.evaluate((e) => new Function('w', `return (${e})`)(window.__rtsGame.scene.getScene('game').world), expr);
const centerOn = (tx, ty) => page.evaluate(({ tx, ty }) => window.__rtsGame.scene.getScene('game').cameras.main.centerOn(tx * 48, ty * 48), { tx, ty });
await page.goto(base, { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__rtsGame?.scene.getScene('game')?.children?.getByName('pause-button'));
await page.waitForTimeout(800);
await shot('1-title.png');
const b = await page.evaluate(() => {
  const r = window.__rtsGame.scene.getScene('game').children.getByName('pause-button').getBounds();
  return { x: r.centerX, y: r.centerY };
});
await page.mouse.click(b.x, b.y);
await page.mouse.move(640, 400);

const ok = await world(
  "w.objective === 'invade' && w.invader !== null && w.buildings.some((b) => b.kind === 'nest' && b.owner === 'player') && w.units.filter((u) => u.kind === 'hunter').length === 4 && w.lockedBuildings.has('barracks') && !w.lockedBuildings.has('den')",
);
if (!ok) errors.push('침략 판 시작 상태가 다름 (둥지·사냥꾼 넷·잠금)');
// 사냥꾼이 고기를 물고 돌아오는 모습
await page.waitForFunction(() => window.__rtsGame.scene.getScene('game').world.units.some((u) => u.kind === 'hunter' && u.carry > 0), null, {
  timeout: 60000,
});
const hunter = await world("(() => { const u = w.units.find((x) => x.kind === 'hunter' && x.carry > 0); return { x: u.x, y: u.y }; })()");
await centerOn(hunter.x, hunter.y - 2);
await page.waitForTimeout(400);
await shot('2-hunt.png');

// 둥지를 고르면 낳을 괴물 버튼
await page.evaluate(() => {
  const scene = window.__rtsGame.scene.getScene('game');
  const nest = scene.world.buildings.find((b) => b.kind === 'nest' && b.owner === 'player');
  scene.unitInput.selectOnly(nest.id);
});
await centerOn(39, 51);
await page.waitForTimeout(400);
await shot('3-nest.png');

await centerOn(40, 13);
await page.waitForTimeout(400);
await shot('4-shield.png');

// 귀퉁이 중계탑 자리: 다 지은 중계탑 + 포탑을 놓고 그 둘레 보호막
await page.evaluate(async () => {
  const w = window.__rtsGame.scene.getScene('game').world;
  const ent = await import('/src/sim/entities.ts');
  const wm = await import('/src/sim/world.ts');
  for (const [kind, at] of [['relay', { x: 10, y: 5 }], ['turret', { x: 13, y: 5 }]]) {
    const b = ent.createBuilding(w.nextId++, kind, at, 'enemy');
    b.complete = true;
    b.progress = 1;
    b.hp = b.maxHp;
    wm.addBuilding(w, b);
  }
});
await centerOn(12, 7);
await page.waitForTimeout(400);
await shot('4b-relay.png');

// 보호막이 걷힌 것으로 하고 괴물 무리를 적 남쪽 비탈 곁에
await page.evaluate(async () => {
  const w = window.__rtsGame.scene.getScene('game').world;
  w.invader.shieldUntil = 0;
  const ent = await import('/src/sim/entities.ts');
  const kinds = ['brood', 'brood', 'brood', 'brood', 'ram', 'ram', 'spewer', 'spewer', 'glider'];
  kinds.forEach((k, i) => w.units.push(ent.createTrainedUnit(w.nextId++, k, { x: 37 + (i % 5), y: 27 + Math.floor(i / 5) })));
  const cmd = await import('/src/sim/commands.ts');
  cmd.commandAttackMove(w, w.units.filter((u) => u.owner === 'player' && u.kind !== 'hunter').map((u) => u.id), { x: 40, y: 18 });
});
await centerOn(40, 22);
await page.waitForFunction(() => window.__rtsGame.scene.getScene('game').world.shots.length > 0, null, { timeout: 60000 });
await page.waitForTimeout(500);
await shot('5-assault.png');

// 정화 장치 완성: 물결이 퍼지는 중간과 패배 창
await page.evaluate(() => {
  const w = window.__rtsGame.scene.getScene('game').world;
  w.invader.purgeAt = w.tick / 20;
});
await page.waitForFunction(() => window.__rtsGame.scene.getScene('game').world.finale?.kind === 'purge', null, { timeout: 30000 });
await page.waitForFunction(() => {
  const w = window.__rtsGame.scene.getScene('game').world;
  return w.finale !== null && w.tick / 20 > w.finale.startedAt + 3.5;
}, null, { timeout: 60000 });
await centerOn(40, 22);
await shot('6-purge.png');
await page.waitForFunction(() => window.__rtsGame.scene.getScene('game').world.outcome === 'defeat', null, { timeout: 60000 });
await page.waitForTimeout(600);
await shot('7-defeat.png');

await browser.close();
if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`점검 그림 8장 저장: ${outDir}`);
