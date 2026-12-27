import { UPGRADE_KINDS, UPGRADES, type UpgradeKind } from '../../data/upgrades.ts';
import { commandResearch, isResearching, levelSpec, nextLevel } from '../research.ts';
import type { EnemyState, World } from '../world.ts';
import { enemyBuildings } from './enemyQuery.ts';

/**
 * 적 업그레이드 (2026-11-29): 다 지은 연구 건물이 놀고 있으면 낮은 단계부터 번갈아 (같으면 공격 먼저).
 * 가스는 연구에만 쓰므로 가스가 모였으면 미네랄을 남겨 두고 기다린다 (그동안 병사 생산이 잠시 멈춤).
 * 돌려주는 값 = 남겨 둘 미네랄
 */
export function planResearch(world: World, enemy: EnemyState): number {
  for (const b of enemyBuildings(world)) {
    if (!b.complete || b.research) continue;
    const kind = pickUpgrade(world, b.kind);
    if (!kind) continue;
    const cost = levelSpec(kind, nextLevel(world, 'enemy', kind)!);
    if (enemy.stock.gas < cost.gas) continue; // 가스가 모일 때까지는 미네랄을 묶지 않는다
    if (commandResearch(world, b.id, kind)) continue;
    return cost.mineral;
  }
  return 0;
}

/** 거울 적이 하지 않는 연구: 벙커를 안 지으니 벙커 확장은 쓸모가 없다 */
const ENEMY_SKIPS: ReadonlySet<UpgradeKind> = new Set(['bunkerExpansion']);

/** 이 건물에서 할 수 있는 것 중 단계가 가장 낮은 것 */
function pickUpgrade(world: World, building: string): UpgradeKind | undefined {
  return UPGRADE_KINDS.filter(
    // 스테이지 전용 연구는 그 판이 연 것만 (world.lockedUpgrades 는 판이 정함)
    (k) =>
      UPGRADES[k].building === building &&
      !world.lockedUpgrades.has(k) &&
      !ENEMY_SKIPS.has(k) &&
      nextLevel(world, 'enemy', k) !== null &&
      !isResearching(world, 'enemy', k),
  ).sort((a, b) => world.upgrades.enemy[a] - world.upgrades.enemy[b])[0];
}
