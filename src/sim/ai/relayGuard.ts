import type { Point } from '../grid.ts';
import type { Unit } from '../entities.ts';
import type { EnemyState, World } from '../world.ts';
import { commandMove } from '../commands.ts';
import { distanceToBuilding } from '../systems/combat.ts';
import { forgetProvoker } from '../systems/provoke.ts';
import { enemyBuildings } from './enemyQuery.ts';

/**
 * 침략 모드의 거울 적은 중계탑을 먼저 지킨다 (2026-12-30 사용자: 내 둥지를 치는 것보다 중계소 지키기가 우선).
 * - 쉬는 병력은 서 있는 중계탑마다 나뉘어 곁에 서고, 남는 몫은 집결지(정화 장치 앞)에
 * - 중계탑 곁에서 맞았거나 중계탑 곁에 내 유닛이 오면 집 병력이 그쪽으로 먼저 간다
 * 적이 아는 것은 자기 중계탑 둘레뿐이다 (내 정보는 안 씀)
 */

/** 중계탑에서 이 칸 안에서 맞거나 내 유닛이 오면 지키러 간다 */
const THREAT_RADIUS = 9;

/** 자기 건물에서 이 칸 넘게 나간 병사는 쫓던 것을 놓고 지킬 자리로 돌아간다 (사용자: 적은 쳐들어오지 않음) */
export const LEASH_RADIUS = 14;

/** 이 적이 중계탑을 지키는지 (지키기만 하는 침략 모드 적) */
export function guardsRelays(world: World, enemy: EnemyState): boolean {
  return enemy.plan.defendOnly === true && world.invader !== null;
}

function relays(world: World): ReturnType<typeof enemyBuildings> {
  return enemyBuildings(world).filter((b) => b.kind === 'relay' && b.hp > 0);
}

/** 지킬 자리: 중계탑마다 바로 아래 칸, 그다음 집결지 */
function guardPosts(world: World, enemy: EnemyState): Point[] {
  return [...relays(world).map((b) => ({ x: b.x, y: b.y + b.height })), enemy.plan.rally];
}

/** 병력마다 설 자리 (id 차례로 돌아가며 나눔: 병력이 적으면 중계탑부터 채움) */
export function guardPostOf(world: World, enemy: EnemyState, army: readonly Unit[]): Map<number, Point> {
  const posts = guardPosts(world, enemy);
  const sorted = [...army].sort((a, b) => a.id - b.id);
  return new Map(sorted.map((u, i) => [u.id, posts[i % posts.length]!]));
}

/** 중계탑이 위험한 자리: 중계탑 곁에서 맞은 자리, 아니면 중계탑 곁에 온 내 유닛 */
export function relayThreat(world: World, hit: Point | undefined): Point | undefined {
  const towers = relays(world);
  if (towers.length === 0) return undefined;
  const near = (p: Point): boolean => towers.some((b) => Math.hypot(b.x + b.width / 2 - p.x, b.y + b.height / 2 - p.y) <= THREAT_RADIUS);
  if (hit && near(hit)) return hit;
  const intruder = world.units.find((u) => u.owner === 'player' && u.hp > 0 && near(u));
  return intruder ? { x: Math.round(intruder.x), y: Math.round(intruder.y) } : undefined;
}

/**
 * 자기 건물에서 LEASH_RADIUS 칸 넘게 나간 병사를 지킬 자리로 걸어 돌려보낸다 (12/30 직접 해 보니 중계탑 곁에서 맞은 병력이 내 괴물을 쫓아 둥지까지 와 판이 끝남).
 * 이동 명령 중에는 싸우지 않으므로 돌아가는 길에 다시 붙지 않는다. 쫓던 원한도 잊는다
 */
export function recallStrays(world: World, enemy: EnemyState, army: readonly Unit[]): void {
  const buildings = enemyBuildings(world).filter((b) => b.hp > 0);
  const homeward = (u: Unit): boolean => u.order.type === 'move' && u.engageId === null;
  const strays = army.filter((u) => !homeward(u) && !buildings.some((b) => distanceToBuilding(b, u.x, u.y) <= LEASH_RADIUS));
  if (strays.length === 0) return;
  const posts = guardPostOf(world, enemy, army);
  const groups = new Map<Point, number[]>();
  for (const u of strays) {
    forgetProvoker(u);
    const post = posts.get(u.id) ?? enemy.plan.rally;
    groups.set(post, [...(groups.get(post) ?? []), u.id]);
  }
  for (const [post, ids] of groups) commandMove(world, ids, post);
}
