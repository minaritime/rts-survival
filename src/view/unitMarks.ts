import type Phaser from 'phaser';
import { TILE_SIZE } from '../data/constants.ts';
import type { Order, Unit } from '../sim/entities.ts';
import { findTarget } from '../sim/systems/combat.ts';
import { findUnit, type World } from '../sim/world.ts';
import { tileToPx } from './coords.ts';

/** 일꾼 머리 위에 든 것: 미네랄은 푸른 결정 조각 셋, 가스는 초록 통 (12/24 사용자 요청: 세모가 미네랄 같지 않음) */
export function drawCarry(g: Phaser.GameObjects.Graphics, unit: Unit, x: number, y: number): void {
  if (unit.carry <= 0) return;
  if (unit.kind === 'hunter') drawMeat(g, x, y - 30);
  else if (unit.carryKind === 'gas') drawGasCan(g, x, y - 36);
  else drawCrystals(g, x, y - 38);
}

/** 사냥꾼이 문 고기: 붉은 덩어리 + 뼈 (침략 모드) */
function drawMeat(g: Phaser.GameObjects.Graphics, x: number, y: number): void {
  g.fillStyle(0xe8dcc0, 1);
  g.fillRect(x + 3, y - 2, 9, 3);
  g.fillCircle(x + 12, y - 2, 2.5);
  g.fillStyle(0x8b1a1a, 1);
  g.fillEllipse(x - 1, y, 14, 10);
  g.fillStyle(0xc0392b, 1);
  g.fillEllipse(x - 3, y - 2, 7, 4);
  g.lineStyle(1, 0x2b0505, 0.9);
  g.strokeEllipse(x - 1, y, 14, 10);
}

/** 바닥 (x, y) 에서 위로 솟은 뾰족한 결정 하나 (밝은 왼쪽 면 + 어두운 오른쪽 면) */
function shard(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number): void {
  const tip = { x, y: y - h };
  const left = { x: x - w, y: y - h * 0.35 };
  const right = { x: x + w, y: y - h * 0.35 };
  const bottom = { x, y };
  g.fillStyle(0x9be7ff, 1);
  g.fillPoints([tip, left, bottom], true);
  g.fillStyle(0x1e88c8, 1);
  g.fillPoints([tip, bottom, right], true);
  g.lineStyle(1, 0x06283d, 0.9);
  g.strokePoints([tip, left, bottom, right], true);
}

function drawCrystals(g: Phaser.GameObjects.Graphics, x: number, y: number): void {
  shard(g, x - 7, y + 5, 4, 12);
  shard(g, x + 7, y + 5, 4, 11);
  shard(g, x, y + 7, 5, 19);
}

function drawGasCan(g: Phaser.GameObjects.Graphics, x: number, y: number): void {
  g.fillStyle(0x2e7d32, 1);
  g.fillRoundedRect(x - 5, y - 6, 10, 12, 3);
  g.fillStyle(0x76ff03, 0.9);
  g.fillRect(x - 3, y - 2, 6, 5);
  g.lineStyle(1, 0x0b2e0d, 0.9);
  g.strokeRoundedRect(x - 5, y - 6, 10, 12, 3);
}

const MOVE_COLOR = 0x52c41a;
const ATTACK_COLOR = 0xff4d4f;
const WORK_COLOR = 0xfadb14;

/** 명령이 가리키는 자리(픽셀)와 색. 자리가 없는 명령(쉬기·지키기)이나 사라진 대상은 undefined */
function orderSpot(world: World, order: Order): { x: number; y: number; color: number } | undefined {
  const T = TILE_SIZE;
  const rectCenter = (r: { x: number; y: number; width: number; height: number }) => ({ x: (r.x + r.width / 2) * T, y: (r.y + r.height / 2) * T });
  switch (order.type) {
    case 'move':
      return { x: tileToPx(order.target.x), y: tileToPx(order.target.y), color: MOVE_COLOR };
    case 'attackMove':
      return { x: tileToPx(order.target.x), y: tileToPx(order.target.y), color: ATTACK_COLOR };
    case 'attack': {
      const t = findTarget(world, order.targetId);
      if (!t) return undefined;
      return 'width' in t ? { ...rectCenter(t), color: ATTACK_COLOR } : { x: tileToPx(t.x), y: tileToPx(t.y), color: ATTACK_COLOR };
    }
    case 'gather': {
      const n = world.nodes.find((x) => x.id === order.nodeId);
      return n ? { x: tileToPx(n.x), y: tileToPx(n.y), color: WORK_COLOR } : undefined;
    }
    case 'repairUnit': {
      const u = findUnit(world, order.unitId);
      return u ? { x: tileToPx(u.x), y: tileToPx(u.y), color: WORK_COLOR } : undefined;
    }
    case 'gatherGas':
    case 'build':
    case 'repair':
    case 'board': {
      const b = world.buildings.find((x) => x.id === order.buildingId);
      return b ? { ...rectCenter(b), color: WORK_COLOR } : undefined;
    }
    default:
      return undefined;
  }
}

/** 고른 내 유닛의 Shift 예약: 지금 목적지 → 예약한 자리들을 차례로 잇는 가는 선과 점 (스타의 경유점 표시) */
export function drawOrderQueue(g: Phaser.GameObjects.Graphics, world: World, unit: Unit, x: number, y: number): void {
  if (unit.orderQueue.length === 0) return;
  let from = { x, y };
  for (const order of [unit.order, ...unit.orderQueue]) {
    const spot = orderSpot(world, order);
    if (!spot) continue;
    g.lineStyle(1.5, spot.color, 0.55);
    g.lineBetween(from.x, from.y, spot.x, spot.y);
    g.fillStyle(spot.color, 0.85);
    g.fillCircle(spot.x, spot.y, 4);
    from = spot;
  }
}
