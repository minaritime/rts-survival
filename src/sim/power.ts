import { BUILDINGS } from '../data/buildings.ts';
import type { Building, Owner } from './entities.ts';
import type { World } from './world.ts';

/**
 * 전력 (기획.md 4-1, 5맵부터): 다 지은 발전기마다 10. 다 지은 건물이 쓰는 만큼 공급하고,
 * 쓰는 양이 공급보다 많으면 전력을 쓰는 건물이 모두 절반 빠르기로 일한다 (대공포는 절반 빠르기로 쏜다).
 */
export function powerSupply(world: World, owner: Owner = 'player'): number {
  let sum = 0;
  for (const b of world.buildings) if (b.owner === owner && b.complete) sum += BUILDINGS[b.kind].power ?? 0;
  return sum;
}

export function powerUsed(world: World, owner: Owner = 'player'): number {
  let sum = 0;
  for (const b of world.buildings) if (b.owner === owner && b.complete) sum += BUILDINGS[b.kind].powerUse ?? 0;
  return sum;
}

/** 이 건물이 전력을 쓰는데 모자라서 절반 빠르기인지 */
export function isUnderpowered(world: World, b: Building): boolean {
  if (!BUILDINGS[b.kind].powerUse) return false;
  return powerUsed(world, b.owner) > powerSupply(world, b.owner);
}

/** 전력이 모자랄 때 빠르기 (기획.md 4-1) */
export const LOW_POWER_SPEED = 0.5;
