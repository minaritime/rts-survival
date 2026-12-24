import { ORDER_QUEUE_MAX } from '../data/units.ts';
import { unitTile, type Order, type Unit } from './entities.ts';
import { gateBreaker, pathToward } from './navigation.ts';
import type { World } from './world.ts';

/**
 * Shift 예약 (스타식): 명령을 지금 하는 일 뒤에 줄 세운다. 한 유닛에 ORDER_QUEUE_MAX 개까지.
 * 지금 일이 끝나 쉬게 되면(order idle) 다음 틱에 줄 맨 앞을 시작한다 (stepUnits → startQueued).
 */

/** 끝이 없는 일 (쉬기·채집·지키기): 이 일 중에는 예약해도 기다리지 않고 바로 바꾼다 */
function isEndless(order: Order): boolean {
  return order.type === 'idle' || order.type === 'gather' || order.type === 'gatherGas' || order.type === 'hold';
}

/** 이 명령을 줄 뒤에 세울지 (Shift 이고, 끝나는 일을 하는 중이거나 이미 줄이 있을 때) */
export function willQueue(unit: Unit, queue: boolean): boolean {
  return queue && (!isEndless(unit.order) || unit.orderQueue.length > 0);
}

/** 줄 뒤에 세운다. 가득 찼으면 false */
export function enqueue(unit: Unit, order: Order): boolean {
  if (unit.orderQueue.length >= ORDER_QUEUE_MAX) return false;
  unit.orderQueue.push(order);
  return true;
}

/** 하던 일과 예약을 모두 비우고 새 명령 */
export function reorder(unit: Unit, order: Order): void {
  unit.order = order;
  unit.path = [];
  unit.orderQueue = [];
  unit.workSeconds = 0;
  unit.engageId = null;
}

/** 명령 내리기: queue(Shift) 면 예약, 아니면 바로. 받아들였으면 true */
export function issue(unit: Unit, order: Order, queue: boolean): boolean {
  if (willQueue(unit, queue)) return enqueue(unit, order);
  reorder(unit, order);
  return true;
}

/** 쉬는 유닛이 예약한 다음 일을 시작한다. 이동이면 여기서 길을 찾고, 갈 수 없으면 다시 쉰다 (다음 틱에 그다음 예약) */
export function startQueued(world: World, unit: Unit): void {
  const next = unit.orderQueue.shift();
  if (!next) return;
  unit.order = next;
  unit.path = [];
  unit.workSeconds = 0;
  unit.engageId = null;
  if (next.type !== 'move') return;
  const path = pathToward(world, unitTile(unit), next.target, gateBreaker(unit));
  if (path === null) unit.order = { type: 'idle' };
  else unit.path = path;
}
