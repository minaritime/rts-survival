import { PROVOKE } from '../../data/combat.ts';
import { TICKS_PER_SECOND } from '../../data/constants.ts';
import { isGroundArmy } from '../../data/units.ts';
import { type Building, type Creature, type Unit } from '../entities.ts';
import type { Point } from '../grid.ts';
import { isPrey, type World } from '../world.ts';

/**
 * 맞으면 때린 것에게 간다 (2026-12-21 사용자 요청: "포탑에 맞고 있는데 앞에 있는 방어벽을 때리다 보니 멍청하다고 느껴져").
 * 맞은 적과 그 둘레의 적이 때린 내 유닛·포탑을 잠시 기억한다. 무엇을 칠지는 creatures.ts·combat.ts 가 이 기억을 보고 정한다.
 * 적 쪽만 쓴다: 괴물, 거울 적 병사. 내 유닛은 지금처럼 명령대로 움직인다
 */

type Angry = Creature | Unit;

function centerOf(b: Building | Unit | Creature): Point {
  return 'width' in b ? { x: b.x + (b.width - 1) / 2, y: b.y + (b.height - 1) / 2 } : b;
}

/** 때린 내 유닛·건물 (이미 죽었거나 기억이 끝났으면 undefined) */
export function provoker(world: World, who: Angry): Unit | Building | undefined {
  if (who.provokedBy === null || world.tick >= who.provokedUntil) return undefined;
  const id = who.provokedBy;
  const found = world.units.find((u) => u.id === id) ?? world.buildings.find((b) => b.id === id);
  return found && found.hp > 0 ? found : undefined;
}

/** 때린 것에게 갈 길이 없다: 다시 맞을 때까지 잊는다 (틱마다 길을 찾지 않게) */
export function forgetProvoker(who: Angry): void {
  who.provokedBy = null;
}

/** 맞은 적 하나에게 적어 둔다. 이미 노리는 것이 있으면 더 가까운 쪽만 남긴다 (포탑 여럿에 맞을 때 왔다 갔다 하지 않게) */
function remember(world: World, who: Angry, attacker: Unit | Building): void {
  const old = provoker(world, who);
  const at = centerOf(attacker);
  if (old && old !== attacker) {
    const prev = centerOf(old);
    if (Math.hypot(prev.x - who.x, prev.y - who.y) <= Math.hypot(at.x - who.x, at.y - who.y) + PROVOKE.switchMargin) return;
  }
  who.provokedBy = attacker.id;
  who.provokedUntil = world.tick + PROVOKE.memorySeconds * TICKS_PER_SECOND;
}

/** 내 유닛·포탑(attacker)이 적(victim)을 때렸다: 맞은 적과 둘레 PROVOKE.shareRadius 칸의 같은 무리가 기억한다 */
export function provoke(world: World, attacker: Unit | Building, victim: Angry): void {
  const near = (o: Angry): boolean => o.hp > 0 && Math.hypot(o.x - victim.x, o.y - victim.y) <= PROVOKE.shareRadius;
  if ('retreating' in victim) {
    // 신전 우두머리(13맵)는 누구에게 맞든 기억한다
    if (victim.home) {
      remember(world, victim, attacker);
      return;
    }
    // 괴물은 자기가 노리는 편에게 맞았을 때만 (혼합형이면 거울 적에게도, isPrey)
    if (!isPrey(world, attacker.owner)) return;
    for (const c of world.creatures) if (!c.retreating && !c.home && near(c)) remember(world, c, attacker);
    return;
  }
  if (attacker.owner !== 'player' || victim.owner !== 'enemy') return;
  for (const u of world.units) if (u.owner === 'enemy' && isGroundArmy(u.kind) && near(u)) remember(world, u, attacker);
}
