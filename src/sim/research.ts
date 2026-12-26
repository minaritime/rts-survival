import { UPGRADES, type UpgradeKind, type UpgradeLevel } from '../data/upgrades.ts';
import { pay, refund } from './cost.ts';
import type { Building, Owner } from './entities.ts';
import { notify, stockOf, type World } from './world.ts';

/**
 * 업그레이드 연구 (기획.md 5-1). 연구하는 건물에서 한 번에 하나씩, 값은 시작할 때 낸다.
 * 같은 업그레이드를 두 건물에서 동시에 할 수 없다. 취소하거나 건물이 부서지면 값을 돌려준다.
 */

/** 다음에 연구할 단계 (1부터). 다 했으면 null */
export function nextLevel(world: World, owner: Owner, kind: UpgradeKind): number | null {
  const done = world.upgrades[owner][kind];
  return done < UPGRADES[kind].levels.length ? done + 1 : null;
}

export function levelSpec(kind: UpgradeKind, level: number): UpgradeLevel {
  const spec = UPGRADES[kind].levels[level - 1];
  if (!spec) throw new Error(`${kind} 에 ${level} 단계가 없음`);
  return spec;
}

/** 이 편이 어느 건물에서든 이 업그레이드를 연구 중인지 */
export function isResearching(world: World, owner: Owner, kind: UpgradeKind): boolean {
  return world.buildings.some((b) => b.owner === owner && b.research?.kind === kind);
}

/** 연구를 못 하는 까닭 (화면 말풍선용). 할 수 있으면 null */
export type ResearchBlock = 'maxed' | 'busy' | 'elsewhere' | 'cost';

export function researchBlock(world: World, b: Building, kind: UpgradeKind): ResearchBlock | null {
  const level = nextLevel(world, b.owner, kind);
  if (level === null) return 'maxed';
  if (b.research) return 'busy';
  if (isResearching(world, b.owner, kind)) return 'elsewhere';
  const stock = stockOf(world, b.owner);
  const cost = levelSpec(kind, level);
  return stock.mineral >= cost.mineral && stock.gas >= cost.gas ? null : 'cost';
}

export function commandResearch(world: World, buildingId: number, kind: UpgradeKind): boolean {
  if (world.outcome !== 'playing') return false;
  const b = world.buildings.find((x) => x.id === buildingId);
  if (!b || !b.complete || UPGRADES[kind].building !== b.kind) return false;
  if (b.owner === 'player' && world.lockedUpgrades.has(kind)) return false;
  if (researchBlock(world, b, kind) !== null) return false;
  const level = nextLevel(world, b.owner, kind)!;
  if (!pay(stockOf(world, b.owner), levelSpec(kind, level))) return false;
  b.research = { kind, level, seconds: 0 };
  return true;
}

/** 연구 취소: 값을 다 돌려준다 */
export function commandCancelResearch(world: World, buildingId: number): boolean {
  const b = world.buildings.find((x) => x.id === buildingId);
  if (!b || !b.research || b.owner !== 'player') return false;
  refundResearch(world, b);
  return true;
}

/** 연구 중이던 값을 돌려주고 연구를 멈춘다 (취소·건물이 부서질 때) */
export function refundResearch(world: World, b: Building): void {
  if (!b.research) return;
  refund(stockOf(world, b.owner), levelSpec(b.research.kind, b.research.level));
  b.research = null;
}

export function stepResearch(world: World, dt: number): void {
  for (const b of world.buildings) {
    const r = b.research;
    if (!r || !b.complete) continue;
    r.seconds += dt;
    if (r.seconds + 1e-9 < levelSpec(r.kind, r.level).seconds) continue;
    world.upgrades[b.owner][r.kind] = r.level;
    notify(world, b, { kind: 'research', what: r.kind });
    b.research = null;
  }
}

/** 연구 진행 (0 ~ 1) */
export function researchRatio(b: Building): number {
  if (!b.research) return 0;
  return Math.min(1, b.research.seconds / levelSpec(b.research.kind, b.research.level).seconds);
}
