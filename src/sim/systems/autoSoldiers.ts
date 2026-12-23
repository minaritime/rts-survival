import { AUTO } from '../../data/autoControl.ts';
import { commandAttackMove, commandMove, nearestWalkable } from '../commands.ts';
import { isMonster, unitTile, type Building, type Unit } from '../entities.ts';
import type { Point } from '../grid.ts';
import type { World } from '../world.ts';
import { isFighter } from './autoControl.ts';

/**
 * 자동 병사 (지휘관만 조작하는 판, autoControl.ts).
 * - 지킴: 자기 건물의 깃발(집결 지점, 없으면 건물 앞)에 서 있다가 깃발 둘레에 들어온 괴물·적을 친다.
 *   너무 멀리 쫓아갔으면 싸움을 멈추고 돌아온다 (구멍 밖까지 쫓아 나가 흩어지지 않게)
 * - 따라감: "따라와"를 받은 병사는 지휘관 곁에 붙어 싸우며 다닌다
 */

/** 이 병사가 지킬 자리 */
function postOf(world: World, unit: Unit): Point {
  const home = world.buildings.find((b) => b.id === unit.homeId && b.owner === 'player');
  const base = home ?? world.buildings.find((b) => b.owner === 'player' && b.kind === 'commandCenter');
  if (!base) return unitTile(unit);
  if (base === home && home.rally?.kind === 'point') return { x: home.rally.x, y: home.rally.y };
  return frontOf(world, base) ?? unitTile(unit);
}

/** 건물 앞(화면 아래쪽) 한 칸 띄운 자리 */
function frontOf(world: World, b: Building): Point | undefined {
  return nearestWalkable(world, { x: b.x + Math.floor(b.width / 2), y: b.y + b.height + 1 });
}

/** 지킬 자리 둘레에서 가장 가까운 괴물·적 유닛 */
function threatNear(world: World, at: Point): Point | undefined {
  let best: Point | undefined;
  let bestD: number = AUTO.guardRadius;
  const consider = (x: number, y: number): void => {
    const d = Math.hypot(x - at.x, y - at.y);
    if (d <= bestD) {
      bestD = d;
      best = { x: Math.round(x), y: Math.round(y) };
    }
  };
  for (const c of world.creatures) if (isMonster(c) && c.hp > 0 && !c.retreating) consider(c.x, c.y);
  for (const u of world.units) if (u.owner === 'enemy' && u.hp > 0) consider(u.x, u.y);
  return best;
}

const far = (u: Unit, p: Point, d: number): boolean => Math.hypot(u.x - p.x, u.y - p.y) > d;

/** 따라가는 병사들: 지휘관에게서 떨어졌으면 한꺼번에 다시 붙인다 (도착 칸을 나눠 받게) */
function follow(world: World, followers: readonly Unit[]): void {
  const commander = world.units.find((u) => u.id === world.commanderId && u.hp > 0);
  if (!commander) {
    for (const u of followers) u.following = false;
    return;
  }
  const at = unitTile(commander);
  const stray = followers.filter((u) => {
    if (u.engageId !== null || !far(u, at, AUTO.followGap)) return false;
    // 이미 지휘관 곁으로 가는 중이면 그대로
    return !(u.order.type === 'attackMove' && !far({ ...u, x: u.order.target.x, y: u.order.target.y }, at, AUTO.followGap));
  });
  if (stray.length > 0) commandAttackMove(world, stray.map((u) => u.id), at);
}

/** 지키는 병사들: 깃발마다 묶어서 돌려보내거나 다가온 적에게 보낸다 */
function guard(world: World, guards: readonly Unit[]): void {
  const toPost = new Map<string, { post: Point; ids: number[] }>();
  const posts = new Map(guards.map((u) => [u.id, postOf(world, u)]));
  const keyOf = (p: Point): string => `${p.x},${p.y}`;
  // 깃발 하나에 병사가 많으면 둘레로 퍼져 서므로 도착으로 볼 거리를 늘린다 (안 그러면 바깥 병사가 자리를 계속 다시 받음)
  const crowd = new Map<string, number>();
  for (const p of posts.values()) crowd.set(keyOf(p), (crowd.get(keyOf(p)) ?? 0) + 1);
  for (const u of guards) {
    const post = posts.get(u.id)!;
    if (u.engageId !== null) {
      if (!far(u, post, AUTO.leash)) continue;
      commandMove(world, [u.id], post);
      u.engageId = null;
      continue;
    }
    if (u.order.type !== 'idle') continue;
    const threat = threatNear(world, post);
    if (threat) {
      commandAttackMove(world, [u.id], threat);
      continue;
    }
    const key = keyOf(post);
    if (!far(u, post, AUTO.postSlack + Math.sqrt(crowd.get(key) ?? 1) / 2)) continue;
    const group = toPost.get(key) ?? { post, ids: [] };
    group.ids.push(u.id);
    toPost.set(key, group);
  }
  for (const { post, ids } of toPost.values()) commandAttackMove(world, ids, post);
}

export function stepAutoSoldiers(world: World): void {
  const fighters = world.units.filter((u) => isFighter(world, u));
  follow(world, fighters.filter((u) => u.following));
  guard(world, fighters.filter((u) => !u.following));
}
