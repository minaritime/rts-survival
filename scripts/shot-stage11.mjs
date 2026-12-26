/**
 * 11스테이지 화산 점검 (2026-12-26). 개발 서버를 띄운 뒤
 *   node scripts/shot-stage11.mjs [주소] [저장할 폴더]
 * 1 시작 화면 2 시작 기지(위 줄: 가뭄·운석·괴물) 3 분화구 둥지 경고 + 내 앞마당에 떨어질 운석 표시와 떨어지는 바위
 * 4 운석이 떨어진 자리 5 공장을 골랐을 때 강철 거인 버튼과 강철 거인 6 정찰탑을 골랐을 때 운석 감지 버튼. 브라우저 오류가 있으면 실패.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const TILE = 48;
const base = process.argv[2] ?? 'http://localhost:5180/?nolock&seed=1&stage=11&nofog';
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
const centerOn = (tx, ty) =>
  page.evaluate(({ tx, ty, tile }) => window.__rtsGame.scene.getScene('game').cameras.main.centerOn(tx * tile, ty * tile), { tx, ty, tile: TILE });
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
if (!(await world("w.meteor !== null && w.drought !== null && w.waves.enabled && w.map.features.entrances.north.length === 4 && !w.lockedUnits.has('titan') && !w.lockedUpgrades.has('meteorDetection') && w.lockedUpgrades.has('crystalRefining')"))) {
  errors.push('11맵에 운석·가뭄·괴물 둥지·강철 거인·운석 감지가 없음');
}


// 내 기지에 건물을 놓아 두고 (공장·고등 연구소·정찰탑·앞마당 사령부), 운석 두 발을 3초·0.6초 뒤로
await page.evaluate(async () => {
  const w = window.__rtsGame.scene.getScene('game').world;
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
  put('commandCenter', 30, 41);
  window.__factory = put('factory', 22, 36).id;
  put('advancedLab', 13, 36);
  window.__tower = put('scoutTower', 15, 32).id;
  w.units.push(ent.createTrainedUnit(w.nextId++, 'titan', { x: 26, y: 38 }));
  const now = wd.elapsedSeconds(w);
  w.meteor.strikes.push({ x: 35.5, y: 38.5, at: now + 3 }, { x: 27.5, y: 43.5, at: now + 0.6 });
  // 괴물 공격 25초 전으로 (둥지 경고)
  w.waves.nextAt = now + 25;
});
await centerOn(31, 38);
await page.waitForTimeout(500);
await shot('3-nest-meteor.png');
await page.waitForFunction(() => window.__rtsGame.scene.getScene('game').world.meteor.impacts.length >= 2, null, { timeout: 60000 });
await shot('4-impact.png');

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
await clickBuilding(await page.evaluate(() => window.__factory));
await shot('5-titan.png');
await clickBuilding(await page.evaluate(() => window.__tower));
await shot('6-detection.png');

await browser.close();
if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`점검 그림 6장 저장: ${outDir}`);
