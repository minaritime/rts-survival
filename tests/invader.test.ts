import { describe, expect, it } from 'vitest';
import { BUILDINGS, type BuildingKind } from '../src/data/buildings.ts';
import { HERD, HUNT, INVADER_START, PURGE, SHIELD } from '../src/data/invader.ts';
import { MAP14_ENEMY, MAP14_INVADER, MAP14_RELAYS, MAP14_ROWS } from '../src/maps/map14.ts';
import { isShielded } from '../src/sim/invader.ts';
import { LEASH_RADIUS } from '../src/sim/ai/relayGuard.ts';
import { canPlace, commandAttackMove, commandMove, commandSmart, commandTrain } from '../src/sim/commands.ts';
import { createBuilding, createTrainedUnit, type Owner } from '../src/sim/entities.ts';
import { parseMap } from '../src/sim/mapLoader.ts';
import { addBuilding, createWorld, elapsedSeconds, supplyUsed, type World } from '../src/sim/world.ts';
import { run, runUntil } from './helpers.ts';

/** 침략 모드 시제품 14맵 (2026-12-27): 사냥·식량·보호막·정화 장치·중계탑 */

function invaderWorld(enemy = true): World {
  return createWorld(parseMap(MAP14_ROWS), 1, enemy ? MAP14_ENEMY : null, true, MAP14_INVADER);
}

function built(w: World, kind: BuildingKind, x: number, y: number, owner: Owner = 'player') {
  const b = createBuilding(w.nextId++, kind, { x, y }, owner);
  b.complete = true;
  b.progress = 1;
  b.hp = BUILDINGS[kind].maxHp;
  addBuilding(w, b);
  return b;
}

describe('14맵 침략 모드 시작', () => {
  it('둥지 + 사냥꾼 넷 + 식량, 적은 사령부 + 일꾼 넷, 정화 장치와 들짐승 무리', () => {
    const w = invaderWorld();
    expect(w.objective).toBe('invade');
    expect(w.buildings.filter((b) => b.owner === 'player').map((b) => b.kind)).toEqual(['nest']);
    expect(w.units.filter((u) => u.owner === 'player' && u.kind === 'hunter').length).toBe(INVADER_START.hunters);
    expect(w.stock.mineral).toBe(INVADER_START.food);
    expect(w.buildings.filter((b) => b.owner === 'enemy').map((b) => b.kind).sort()).toEqual(['commandCenter', 'purifier']);
    expect(w.units.filter((u) => u.owner === 'enemy' && u.kind === 'worker').length).toBe(4);
    expect(w.creatures.filter((c) => c.kind === 'grazer').length).toBe(MAP14_INVADER.herds.length * HERD.size);
  });

  it('적 대본·보급고·확장 자리를 처음에 모두 놓을 수 있다', () => {
    const w = invaderWorld();
    for (const s of MAP14_ENEMY.buildOrder) expect([s.kind, s.at, canPlace(w, s.kind, s.at, [])]).toEqual([s.kind, s.at, true]);
    for (const p of MAP14_ENEMY.depotSlots) expect([p, canPlace(w, 'supplyDepot', p, [])]).toEqual([p, true]);
    for (const p of MAP14_ENEMY.expansions) expect([p, canPlace(w, 'commandCenter', p, [])]).toEqual([p, true]);
  });
});

describe('사냥', () => {
  it('사냥꾼이 들짐승을 잡아 고기를 둥지로 나른다', () => {
    const w = invaderWorld(false);
    const food = w.stock.mineral;
    run(w, 60);
    expect(w.stock.mineral).toBeGreaterThanOrEqual(food + HUNT.perTrip * 4);
    // 쓰러진 들짐승은 잡은 괴물 수에 안 센다
    expect(w.stats.monstersKilled).toBe(0);
  });

  it('잡힌 무리는 천천히 다시 불어난다', () => {
    // 사냥꾼이 안 가는 먼 무리 (북동 70,16)
    const w = invaderWorld(false);
    const far = 8;
    for (const c of w.creatures) if (c.herd === far) c.hp = 0;
    run(w, 1);
    expect(w.creatures.filter((c) => c.herd === far).length).toBe(0);
    run(w, HERD.emptyRegrowSeconds - 5);
    expect(w.creatures.filter((c) => c.herd === far).length).toBe(0);
    run(w, 10);
    expect(w.creatures.filter((c) => c.herd === far).length).toBe(1);
    run(w, HERD.regrowSeconds);
    expect(w.creatures.filter((c) => c.herd === far).length).toBe(2);
  });

  it('들짐승을 오른쪽 클릭하면 사냥꾼은 그 무리를 사냥한다', () => {
    const w = invaderWorld(false);
    const hunter = w.units.find((u) => u.kind === 'hunter')!;
    const prey = w.creatures.find((c) => c.herd === 3)!;
    commandSmart(w, [hunter.id], { x: Math.round(prey.x), y: Math.round(prey.y) });
    expect(hunter.order).toEqual({ type: 'hunt', herd: 3 });
  });

  it('포탑·병사는 들짐승을 스스로 노리지 않는다', () => {
    const w = invaderWorld(false);
    const prey = w.creatures.find((c) => c.herd === 2)!;
    const turret = built(w, 'turret', Math.round(prey.x) + 2, Math.round(prey.y) - 3, 'enemy');
    run(w, 3);
    expect(turret.cooldown).toBe(0);
    expect(w.creatures.filter((c) => c.herd === 2).every((c) => c.hp === c.maxHp)).toBe(true);
  });
});

describe('보호막', () => {
  it('처음 몇 분은 내 괴물이 적 고원에 못 들어가고, 안의 적은 밖에서 때려도 안 다친다', () => {
    const w = invaderWorld();
    // 안으로 가라는 명령은 길이 없어 안 받고, 안에 있던 것은 밖으로 밀려난다
    const brood = createTrainedUnit(w.nextId++, 'brood', { x: 39, y: 28 });
    w.units.push(brood);
    expect(commandMove(w, [brood.id], { x: 39, y: 20 })).toBe(false);
    // 처음 소총병이 서는 집결지 (40,21) 에서 먼 자리
    const inside = createTrainedUnit(w.nextId++, 'brood', { x: 52, y: 22 });
    w.units.push(inside);
    run(w, 1);
    expect(inside.y).toBeGreaterThan(MAP14_INVADER.shield[0]!.y1);
    const spewer = createTrainedUnit(w.nextId++, 'spewer', { x: 39, y: 27 });
    w.units.push(spewer);
    const relay = built(w, 'relay', 39, 21, 'enemy');
    run(w, 4);
    expect(relay.hp).toBe(relay.maxHp);
  });

  it('보호막이 걷히면 들어간다', () => {
    const w = invaderWorld(false);
    run(w, SHIELD.seconds + 1);
    const brood = createTrainedUnit(w.nextId++, 'brood', { x: 39, y: 28 });
    w.units.push(brood);
    commandMove(w, [brood.id], { x: 39, y: 20 });
    run(w, 6);
    expect(Math.round(brood.y)).toBe(20);
  });
});

describe('정화 장치와 중계탑', () => {
  it('중계탑을 부수면 정화가 늦어지고 식량이 들어온다', () => {
    const w = invaderWorld(false);
    const relay = built(w, 'relay', 10, 40, 'enemy');
    const food = w.stock.mineral;
    relay.hp = 0;
    run(w, 0.05);
    expect(w.invader!.purgeAt).toBe(PURGE.seconds + PURGE.relayDelay);
    expect(w.stock.mineral).toBeGreaterThan(food);
  });

  it('정화 장치를 부수면 이긴다', () => {
    const w = invaderWorld();
    w.buildings.find((b) => b.kind === 'purifier')!.hp = 0;
    run(w, 0.05);
    expect(w.outcome).toBe('victory');
  });

  it('정화 장치가 완성되면 정화 물결이 내 괴물을 쓸고 진다', () => {
    const w = invaderWorld(false);
    w.invader!.purgeAt = 5;
    runUntil(w, () => w.outcome !== 'playing', 30);
    expect(w.outcome).toBe('defeat');
    expect(w.finale?.kind).toBe('purge');
    expect(w.units.filter((u) => u.owner === 'player').length).toBe(0);
  });

  it('적은 쳐들어오지 않는다 (10분 동안 공격대 없음)', () => {
    const w = invaderWorld();
    runUntil(w, () => elapsedSeconds(w) >= 600 || w.outcome !== 'playing', 700);
    expect(w.enemy!.attacksLaunched).toBe(0);
    expect(w.units.filter((u) => u.owner === 'enemy' && u.kind !== 'worker').length).toBeGreaterThan(0);
  }, 120_000);
});

describe('중계탑 자리와 지키기 (12/30)', () => {
  it('중계탑 넷은 정화 장치에서 멀고, 처음에는 모두 보호막 안', () => {
    const w = invaderWorld(false);
    const p = MAP14_INVADER.purifier;
    const relays = MAP14_ENEMY.buildOrder.filter((s) => s.kind === 'relay');
    expect(relays.map((s) => s.at)).toEqual([...MAP14_RELAYS]);
    for (const r of MAP14_RELAYS) {
      expect(Math.hypot(r.x - p.x, r.y - p.y)).toBeGreaterThan(25);
      expect(isShielded(w, r.x, r.y)).toBe(true);
      expect(isShielded(w, r.x + 1, r.y + 1)).toBe(true);
      expect(canPlace(w, 'relay', r)).toBe(true);
    }
    // 중계탑 곁 포탑도 보호막 안, 보호막이 걷히기 전에 대본에 있음
    const turrets = MAP14_ENEMY.buildOrder.filter((s) => s.kind === 'turret' && s.afterSeconds < SHIELD.seconds);
    expect(turrets).toHaveLength(4);
    for (const t of turrets) expect(isShielded(w, t.at.x, t.at.y)).toBe(true);
  });

  it('귀퉁이 보호막 안에 있던 내 괴물도 밖으로 밀려난다', () => {
    const w = invaderWorld(false);
    const r = MAP14_RELAYS[2];
    const brood = createTrainedUnit(w.nextId++, 'brood', { x: r.x + 3, y: r.y });
    w.units.push(brood);
    run(w, 0.1);
    expect(isShielded(w, brood.x, brood.y)).toBe(false);
  });

  it('쉬는 적 병력은 중계탑마다 나뉘어 서고, 중계탑 곁에 내 괴물이 오면 그쪽으로 간다', () => {
    const w = invaderWorld();
    (w.invader as { shieldUntil: number }).shieldUntil = 0;
    const relays = MAP14_RELAYS.slice(0, 2).map((r) => built(w, 'relay', r.x, r.y, 'enemy'));
    const guards = [0, 1, 2, 3, 4, 5].map((i) => {
      const u = createTrainedUnit(w.nextId++, 'rifleman', { x: 38 + i, y: 21 }, 'enemy');
      w.units.push(u);
      return u;
    });
    run(w, 25);
    const nearRelay = (u: { x: number; y: number }, b: { x: number; y: number }): boolean => Math.hypot(u.x - b.x, u.y - b.y) < 6;
    expect(guards.filter((u) => nearRelay(u, relays[0]!)).length).toBe(2);
    expect(guards.filter((u) => nearRelay(u, relays[1]!)).length).toBe(2);
    // 둘째 중계탑 곁에 내 괴물: 쉬는 병력이 모두 그쪽으로
    const brood = createTrainedUnit(w.nextId++, 'brood', { x: relays[1]!.x - 4, y: relays[1]!.y + 3 });
    w.units.push(brood);
    run(w, 2);
    const toward = guards.filter((u) => u.hp > 0 && u.order.type === 'attackMove');
    expect(toward.length).toBeGreaterThanOrEqual(4);
  });

  it('자기 건물에서 멀리 나간 적 병사는 내 둥지를 치지 않고 돌아간다 (12/30 직접 해 보니 쫓아와 판이 끝남)', () => {
    const w = invaderWorld();
    const nest = w.buildings.find((b) => b.owner === 'player' && b.kind === 'nest')!;
    const chaser = createTrainedUnit(w.nextId++, 'rifleman', { x: nest.x + 1, y: nest.y - 3 }, 'enemy');
    w.units.push(chaser);
    // 중계탑 곁에서 맞고 반격하러 나와 쫓다가 여기까지 온 셈
    commandAttackMove(w, [chaser.id], { x: nest.x + 1, y: nest.y + 4 });
    run(w, 30);
    expect(nest.hp).toBe(nest.maxHp);
    expect(chaser.y).toBeLessThan(nest.y - LEASH_RADIUS);
  });
});

describe('떼거리 (12/30 사용자: 한 번에 둘)', () => {
  it('식량 25 로 한 번 낳으면 둘이 나오고, 둘이 보급 1', () => {
    const w = invaderWorld(false);
    const nest = w.buildings.find((b) => b.kind === 'nest')!;
    w.stock.mineral = 25;
    const before = w.units.filter((u) => u.kind === 'brood').length;
    const used = supplyUsed(w);
    commandTrain(w, nest.id, 'brood');
    expect(w.stock.mineral).toBe(0);
    run(w, 11);
    expect(w.units.filter((u) => u.kind === 'brood').length).toBe(before + 2);
    expect(supplyUsed(w)).toBe(used + 1);
  });
});
