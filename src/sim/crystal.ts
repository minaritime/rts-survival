import { BUILDINGS } from '../data/buildings.ts';
import { CRYSTAL } from '../data/resources.ts';
import { CRYSTAL_REFINING_BONUS } from '../data/upgrades.ts';
import { isUnderpowered, LOW_POWER_SPEED } from './power.ts';
import { stockOf, type World } from './world.ts';

/**
 * 결정 채굴 (기획.md 4-1, 9맵부터): 다 지은 결정 채굴기마다 일꾼 없이 CRYSTAL.seconds 마다 CRYSTAL.perHarvest 를 주인에게.
 * 전력이 모자라면 절반 빠르기, 결정 정제(10맵 전용 연구)를 마쳤으면 1.5배 빠르기. 지난 시간은 Building.mineSeconds 에 쌓는다.
 */
export function stepCrystal(world: World, dt: number): void {
  for (const b of world.buildings) {
    if (!b.complete || !BUILDINGS[b.kind].onCrystal) continue;
    const refined = world.upgrades[b.owner].crystalRefining > 0 ? CRYSTAL_REFINING_BONUS : 1;
    b.mineSeconds += dt * refined * (isUnderpowered(world, b) ? LOW_POWER_SPEED : 1);
    if (b.mineSeconds < CRYSTAL.seconds) continue;
    b.mineSeconds -= CRYSTAL.seconds;
    stockOf(world, b.owner).crystal += CRYSTAL.perHarvest;
  }
}
