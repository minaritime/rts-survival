// 메인화면(게임 모음) 배경 장면 찍기 (개발 서버 5181 필요). node scripts/shot-hub.mjs [png] → webp 로 바꿔 메인화면/img/rts-survival-bg·tile 에 넣는다
import { chromium } from 'playwright';
const out = process.argv[2] ?? '미리보기/메인화면/rts-bg.png';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto('http://localhost:5181/?nolock&nofog&stage=1&seed=1', { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__rtsGame?.scene.getScene('game')?.children?.getByName('pause-button'));
await page.waitForTimeout(800);
const b = await page.evaluate(() => {
  const r = window.__rtsGame.scene.getScene('game').children.getByName('pause-button').getBounds();
  return { x: r.centerX, y: r.centerY };
});
await page.mouse.click(b.x, b.y);
await page.mouse.move(960, 540); // 가장자리면 화면이 밀려 움직임
await page.waitForTimeout(400);
await page.evaluate(async () => {
  const s = window.__rtsGame.scene.getScene('game');
  const { createTrainedUnit, createCreature, createBuilding } = await import('/src/sim/entities.ts');
  const { commandGather, commandAttackMove } = await import('/src/sim/commands.ts');
  const { addBuilding } = await import('/src/sim/world.ts');
  const w = s.world;
  w.waves.enabled = false;
  const cc = w.buildings.find((x) => x.owner === 'player');
  const put = (kind, x, y) => {
    const bd = createBuilding(w.nextId++, kind, { x, y });
    bd.complete = true;
    bd.progress = 1;
    bd.hp = bd.maxHp;
    addBuilding(w, bd);
  };
  put('barracks', cc.x + 4, cc.y + 4);
  put('supplyDepot', cc.x + 1, cc.y + 5);
  put('turret', cc.x + 8, cc.y + 1);
  // 일꾼을 더 두고 미네랄로
  for (let i = 0; i < 4; i++) w.units.push(createTrainedUnit(w.nextId++, 'worker', { x: cc.x - 1, y: cc.y + i }));
  const minerals = w.nodes.filter((n) => n.kind === 'mineral');
  const workers = w.units.filter((u) => u.kind === 'worker');
  workers.forEach((u, i) => commandGather(w, [u.id], minerals[i % minerals.length].id));
  // 일꾼이 미네랄 줄과 사령부를 오가게 먼저 40초 돌린다
  const { stepWorld } = await import('/src/sim/world.ts');
  for (let t = 0; t < 40 * 20; t++) stepWorld(w);
  // 동쪽에서 오는 괴물과 맞서는 소총병·돌격병·화염병
  const army = [];
  const kinds = ['rifleman', 'rifleman', 'assault', 'rifleman', 'flamer', 'rifleman', 'medic', 'rifleman'];
  kinds.forEach((k, i) => {
    const u = createTrainedUnit(w.nextId++, k, { x: cc.x + 8 + (i % 2), y: cc.y - 4 + i });
    w.units.push(u);
    army.push(u.id);
  });
  for (let i = 0; i < 12; i++) {
    const c = createCreature(w.nextId++, i % 4 === 3 ? 'charger' : 'swarm', { x: cc.x + 14 + (i % 3), y: cc.y - 5 + i * 0.8 });
    c.hp *= 4;
    w.creatures.push(c);
  }
  void army;
  void commandAttackMove;
  for (const cam of s.cameras.cameras) if (cam !== s.cameras.main) cam.setVisible(false);
  // 장면(미네랄 ~ 괴물)을 화면 오른쪽에: 왼쪽은 메인화면 글씨 자리
  // 메인화면은 왼쪽 28% 와 아래쪽을 어둡게 덮으므로, 사령부를 가운데 조금 오른쪽 위에 둔다 (지도 밖은 검정이라 범위를 푼다)
  const zoom = 1.2;
  s.cameras.main.removeBounds();
  s.cameras.main.setZoom(zoom);
  s.cameras.main.centerOn((cc.x + 1.5) * 48 + 20 / zoom, (cc.y + 1.5) * 48 + 130 / zoom);
  window.__ccAt = cc;
});
await page.waitForFunction(() => {
  const w = window.__rtsGame.scene.getScene('game').world;
  return w.shots.length > 4 && w.creatures.some((c) => Math.hypot(c.x - (window.__ccAt.x + 9), c.y - window.__ccAt.y) < 5);
}, null, { timeout: 120000 });
await page.screenshot({ path: out });
await browser.close();
process.stdout.write(errors.length ? errors.join('\n') + '\n' : 'ok\n');
