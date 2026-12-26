import { describe, expect, it } from 'vitest';
import { BUILDINGS, type BuildingKind } from '../src/data/buildings.ts';
import { METEOR } from '../src/data/environment.ts';
import { MAP11_ENEMY, MAP11_ROWS } from '../src/maps/map11.ts';
import { canPlace, commandTrain } from '../src/sim/commands.ts';
import { createBuilding, createCreature, createTrainedUnit, type Owner } from '../src/sim/entities.ts';
import { parseMap } from '../src/sim/mapLoader.ts';
import { enableMeteors, meteorWarning, nextMeteorAt, visibleStrikes } from '../src/sim/meteor.ts';
import { findPath } from '../src/sim/path.ts';
import { commandResearch } from '../src/sim/research.ts';
import { addBuilding, createWorld, elapsedSeconds, isWalkable, type World } from '../src/sim/world.ts';
import { run } from './helpers.ts';

/** 11스테이지 화산 (2026-12-26): 가운데 둥지, 운석, 운석 감지, 강철 거인 */

function world(): World {
  return createWorld(parseMap(MAP11_ROWS), 1, null, false);
}

function built(w: World, kind: BuildingKind, x: number, y: number, owner: Owner = 'player') {
  const b = createBuilding(w.nextId++, kind, { x, y }, owner);
  b.complete = true;
  b.progress = 1;
  b.hp = BUILDINGS[kind].maxHp;
  addBuilding(w, b);
  return b;
}

describe('11맵 화산 지도', () => {
  it('괴물 입구는 가운데 분화구 둥지, 결정 광맥 넷', () => {
    const { entrances, crystals } = parseMap(MAP11_ROWS).features;
    expect(entrances.north.map((p) => `${p.x},${p.y}`).sort()).toEqual(['31,23', '31,24', '32,23', '32,24']);
    expect(crystals.map((c) => `${c.x},${c.y}`).sort()).toEqual(['14,33', '24,17', '38,29', '48,13']);
  });

  it('위아래는 서·동 식은 용암 다리와 분화구 한가운데로만 오간다', () => {
    const w = world();
    const mine = { x: 9, y: 39 };
    const theirs = { x: 55, y: 10 };
    expect(findPath((x, y) => isWalkable(w, x, y), mine, theirs)).not.toBeNull();
    const shut = new Set<number>();
    for (const p of w.map.features.fords) shut.add(p.y * 64 + p.x);
    for (let y = 13; y <= 34; y++) for (let x = 29; x <= 34; x++) shut.add(y * 64 + x);
    expect(findPath((x, y) => !shut.has(y * 64 + x) && isWalkable(w, x, y), mine, theirs)).toBeNull();
  });

  it('적 대본·보급고·확장 자리가 처음에 모두 놓을 수 있는 자리다', () => {
    const w = createWorld(parseMap(MAP11_ROWS), 1, MAP11_ENEMY);
    for (const s of MAP11_ENEMY.buildOrder) expect([s.kind, canPlace(w, s.kind, s.at, [])]).toEqual([s.kind, true]);
    for (const p of MAP11_ENEMY.depotSlots) expect([p, canPlace(w, 'supplyDepot', p, [])]).toEqual([p, true]);
    for (const p of MAP11_ENEMY.expansions) expect([p, canPlace(w, 'commandCenter', p, [])]).toEqual([p, true]);
    expect(w.buildings.filter((b) => b.owner === 'enemy' && b.kind === 'commandCenter').length).toBe(2);
  });
});

describe('운석', () => {
  it('첫 무리는 5:00, 세 발 모두 건물 곁 3칸 안, 떨어지기 5초 전부터 보인다', () => {
    const w = world();
    const cc = built(w, 'commandCenter', 6, 41);
    enableMeteors(w);
    run(w, METEOR.firstSeconds - METEOR.detectedWarnSeconds + 0.5);
    const strikes = w.meteor!.strikes;
    expect(strikes.map((s) => s.at)).toEqual([300, 301.5, 303]);
    for (const s of strikes) {
      expect(Math.abs(s.x - (cc.x + 1.5))).toBeLessThanOrEqual(METEOR.spread + 1);
      expect(Math.abs(s.y - (cc.y + 1.5))).toBeLessThanOrEqual(METEOR.spread + 1);
    }
    expect(visibleStrikes(w, elapsedSeconds(w))).toEqual([]);
    expect(visibleStrikes(w, 296).length).toBe(1);
    w.upgrades.player.meteorDetection = 1;
    expect(visibleStrikes(w, 291).length).toBe(1);
    // 위 줄 시계는 자리를 정한 뒤에도 다음 무리가 아니라 곧 떨어질 첫 발을 센다
    expect(nextMeteorAt(w)).toBe(300);
    expect(meteorWarning(w, 295)).toBe(5);
  });

  it('3x3칸 안 모든 것에 200 피해, 운석 감지를 마친 쪽 건물은 절반', () => {
    const w = world();
    enableMeteors(w);
    w.meteor!.nextShowerAt = 1e9;
    const mine = built(w, 'supplyDepot', 10, 36);
    const theirs = built(w, 'supplyDepot', 30, 38, 'enemy');
    const worker = createTrainedUnit(w.nextId++, 'worker', { x: 11, y: 38 });
    const far = createTrainedUnit(w.nextId++, 'worker', { x: 14, y: 38 });
    w.units.push(worker, far);
    const bug = createCreature(w.nextId++, 'boss', { x: 30.5, y: 40.5 });
    w.creatures.push(bug);
    w.upgrades.player.meteorDetection = 1;
    w.meteor!.strikes = [
      { x: 11.5, y: 37.5, at: 0.5 },
      { x: 30.5, y: 39.5, at: 0.5 },
    ];
    run(w, 1);
    expect(mine.hp).toBe(BUILDINGS.supplyDepot.maxHp - METEOR.damage * METEOR.detectedBuildingScale);
    expect(theirs.hp).toBe(BUILDINGS.supplyDepot.maxHp - METEOR.damage);
    expect(w.units.some((u) => u.id === worker.id)).toBe(false);
    expect(far.hp).toBe(far.maxHp);
    expect(bug.hp).toBe(bug.maxHp - METEOR.damage);
    expect(w.meteor!.impacts.length).toBe(2);
  });
});

describe('운석 감지 (정찰탑, 11맵만)', () => {
  it('잠긴 판에서는 못 하고, 열린 판에서는 정찰탑에서 시작한다', () => {
    const w = world();
    const tower = built(w, 'scoutTower', 9, 34);
    w.stock.mineral = 1000;
    w.stock.gas = 1000;
    w.lockedUpgrades = new Set(['meteorDetection']);
    expect(commandResearch(w, tower.id, 'meteorDetection')).toBe(false);
    w.lockedUpgrades = new Set();
    expect(commandResearch(w, tower.id, 'meteorDetection')).toBe(true);
  });
});

describe('강철 거인 (최종 유닛)', () => {
  function ready(): { w: World; factory: number } {
    const w = world();
    const f = built(w, 'factory', 22, 36);
    built(w, 'advancedLab', 9, 34);
    built(w, 'commandCenter', 6, 41);
    w.stock.mineral = 5000;
    w.stock.gas = 5000;
    w.stock.crystal = 500;
    return { w, factory: f.id };
  }

  it('잠긴 판에서는 못 뽑는다', () => {
    const { w, factory } = ready();
    w.lockedUnits = new Set(['titan']);
    expect(commandTrain(w, factory, 'titan')).toBe(false);
  });

  it('한 번에 한 기만: 줄에 있거나 살아 있으면 더 못 뽑는다', () => {
    const { w, factory } = ready();
    expect(commandTrain(w, factory, 'titan')).toBe(true);
    expect(commandTrain(w, factory, 'titan')).toBe(false);
    run(w, 91);
    const titans = w.units.filter((u) => u.kind === 'titan');
    expect(titans.length).toBe(1);
    expect(commandTrain(w, factory, 'titan')).toBe(false);
    titans[0]!.hp = 0;
    run(w, 0.1);
    expect(commandTrain(w, factory, 'titan')).toBe(true);
  });
});
