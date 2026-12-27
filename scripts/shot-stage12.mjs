/**
 * 12스테이지 폐광 점검 (2026-12-27). 개발 서버를 띄운 뒤
 *   node scripts/shot-stage12.mjs [주소] [저장할 폴더]
 * 1 시작 화면 2 시작 기지(가운데 굴, 위 줄: 밤·운석·괴물) 3 북쪽 수직갱 둘 경고(따로 깜박임, 남은 초는 하나)
 * 4 보병 연구소를 골랐을 때 벙커 확장 버튼(E) 5 벙커 확장 뒤 벙커에 6기가 탄 모습. 브라우저 오류가 있으면 실패.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const TILE = 48;
const base = process.argv[2] ?? 'http://localhost:5180/?nolock&seed=1&stage=12&nofog';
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
await page.waitForTimeout(500);
await shot('2-start.png');
if (!(await world("w.meteor !== null && w.night !== null && w.waves.enabled && w.map.features.entrances.north.length === 6 && !w.lockedUpgrades.has('bunkerExpansion') && w.lockedUpgrades.has('meteorDetection') && w.lockedUnits.has('titan')"))) {
  errors.push('12맵에 밤·운석·괴물 공격·벙커 확장이 없거나 다른 판 것이 열림');
}

// 북쪽 공격 25초 전으로, 멀리 보기
await page.evaluate(() => {
  const scene = window.__rtsGame.scene.getScene('game');
  const w = scene.world;
  w.waves.directions = ['north'];
  w.waves.nextAt = w.tick / 20 + 25;
  scene.cameras.main.setZoom(0.5);
  scene.cameras.main.centerOn(31.5 * 48, 12 * 48);
});
await page.waitForTimeout(600);
await shot('3-shafts.png');

// 보병 연구소·벙커(보병 6기)를 놓고 벙커 확장을 마친 상태
await page.evaluate(async () => {
  const scene = window.__rtsGame.scene.getScene('game');
  const w = scene.world;
  w.waves.nextAt += 600;
  scene.cameras.main.setZoom(0.7);
  const ent = await import('/src/sim/entities.ts');
  const wd = await import('/src/sim/world.ts');
  const put = (kind, x, y) => {
    const b = ent.createBuilding(w.nextId++, kind, { x, y });
    b.complete = true;
    b.progress = 1;
    b.hp = b.maxHp;
    wd.addBuilding(w, b);
    return b;
  };
  window.__lab = put('infantryLab', 24, 26).id;
  const bunker = put('bunker', 22, 20);
  window.__bunker = bunker.id;
  w.upgrades.player.bunkerExpansion = 1;
  for (let i = 0; i < 6; i++) bunker.garrison.push(ent.createTrainedUnit(w.nextId++, 'rifleman', { x: 22, y: 20 }));
});

/** 그 건물을 화면 가운데로 옮기고 누른다 */
const clickBuilding = async (id) => {
  await page.evaluate((id) => {
    const scene = window.__rtsGame.scene.getScene('game');
    const b = scene.world.buildings.find((x) => x.id === id);
    scene.cameras.main.centerOn((b.x + b.width / 2) * 48, (b.y + b.height / 2) * 48);
  }, id);
  await page.waitForTimeout(400);
  const at = await page.evaluate((id) => {
    const scene = window.__rtsGame.scene.getScene('game');
    const b = scene.world.buildings.find((x) => x.id === id);
    const cam = scene.cameras.main;
    return { x: ((b.x + b.width / 2) * 48 - cam.worldView.x) * cam.zoom, y: ((b.y + b.height / 2) * 48 - cam.worldView.y) * cam.zoom };
  }, id);
  await page.mouse.click(at.x, at.y);
  await page.waitForTimeout(500);
};
// 연구 전 버튼을 보려고 잠깐 되돌림
await page.evaluate(() => (window.__rtsGame.scene.getScene('game').world.upgrades.player.bunkerExpansion = 0));
await clickBuilding(await page.evaluate(() => window.__lab));
await shot('4-lab.png');
await page.evaluate(() => (window.__rtsGame.scene.getScene('game').world.upgrades.player.bunkerExpansion = 1));
await clickBuilding(await page.evaluate(() => window.__bunker));
await shot('5-bunker.png');

await browser.close();
if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`점검 그림 5장 저장: ${outDir}`);
