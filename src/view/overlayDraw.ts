import type { CreatureKind } from '../data/monsters.ts';
import type Phaser from 'phaser';
import { SIEGE_ATTACK } from '../data/combat.ts';
import { TILE_SIZE } from '../data/constants.ts';
import { SIEGE_SHIFT_SECONDS, type UnitKind } from '../data/units.ts';
import type { Building, Unit } from '../sim/entities.ts';
import { workSecondsFor } from '../sim/systems/units.ts';
import { bunkerSeats } from '../sim/systems/bunker.ts';
import { GAS } from '../data/resources.ts';
import { shotTicks, type Shot, type World } from '../sim/world.ts';
import { isBuildingExplored, isVisibleAt } from '../sim/vision.ts';
import type { Point } from '../sim/grid.ts';
import { tileToPx, unitScreenPos } from './coords.ts';
import { PALETTE } from './palette.ts';
import { drawCarry, drawOrderQueue } from './unitMarks.ts';
import { drawFords } from './floodDraw.ts';
import { drawCold } from './coldDraw.ts';
import { drawMeteors } from './meteorDraw.ts';

/** 유닛 그림 위·아래에 얹는 표시: 발밑 선택 고리(그림보다 아래), 머리 위 작업 진행 막대(맨 위) */
function drawSelection(g: Phaser.GameObjects.Graphics, x: number, y: number, color: number = PALETTE.selection): void {
  g.lineStyle(2, color, 0.9);
  g.strokeEllipse(x, y + 4, 40, 18);
}

/** 적·괴물을 고르면 빨간 고리 (스타처럼 내 것과 색으로 나눔) */
const FOE_RING = 0xff4d4f;

/** 체력 비율에 따른 색: 넉넉 초록, 절반 아래 노랑, 30% 아래 빨강 */
function hpColor(ratio: number): number {
  if (ratio > 0.6) return 0x52c41a;
  if (ratio > 0.3) return 0xfaad14;
  return 0xff4d4f;
}

/** 체력 막대. 다쳤거나 골랐을 때만 그린다 */
function drawHpBar(g: Phaser.GameObjects.Graphics, cx: number, y: number, width: number, hp: number, maxHp: number): void {
  const ratio = Math.max(0, Math.min(1, hp / maxHp));
  const x = cx - width / 2;
  g.fillStyle(PALETTE.barBack, 0.75);
  g.fillRect(x - 1, y - 1, width + 2, 6);
  g.fillStyle(hpColor(ratio), 1);
  g.fillRect(x, y, width * ratio, 4);
}

/** 화염: 쏜 쪽에서 맞은 곳으로 퍼지는 주황 불덩이 + 맞은 곳 둘레 불꽃 */
function drawFlame(g: Phaser.GameObjects.Graphics, s: Shot, fade: number): void {
  const fx = tileToPx(s.fromX);
  const fy = tileToPx(s.fromY) - 18;
  const tx = tileToPx(s.toX);
  const ty = tileToPx(s.toY) - 14;
  for (let i = 1; i <= 4; i++) {
    const t = i / 4;
    g.fillStyle(i % 2 === 0 ? 0xff7a1a : 0xffc53d, 0.75 * fade);
    g.fillCircle(fx + (tx - fx) * t, fy + (ty - fy) * t, 4 + 9 * t * fade);
  }
  g.fillStyle(0xff4d0a, 0.35 * fade);
  g.fillCircle(tx, ty, TILE_SIZE * 0.9);
}

/** 치료: 치료병에서 아군으로 초록 선 + 아군 머리 위 작은 십자 빛 */
function drawHeal(g: Phaser.GameObjects.Graphics, s: Shot, fade: number): void {
  const tx = tileToPx(s.toX);
  const ty = tileToPx(s.toY) - 26;
  g.lineStyle(2, 0x73d13d, 0.8 * fade);
  g.lineBetween(tileToPx(s.fromX), tileToPx(s.fromY) - 22, tx, ty + 6);
  g.fillStyle(0xb7eb8f, fade);
  g.fillRect(tx - 6, ty - 2, 12, 4);
  g.fillRect(tx - 2, ty - 6, 4, 12);
}

/** 침 뱉기: 위로 휘어 날아가는 산성 방울 셋 + 맞은 곳 튀김 (연두색, 괴물의 빨강과 다르게) */
function drawSpit(g: Phaser.GameObjects.Graphics, s: Shot, fade: number): void {
  const fx = tileToPx(s.fromX);
  const fy = tileToPx(s.fromY) - 14;
  const tx = tileToPx(s.toX);
  const ty = tileToPx(s.toY) - 16;
  const lift = Math.hypot(tx - fx, ty - fy) * 0.3;
  g.fillStyle(0xbaff29, 0.85 * fade);
  for (const t of [0.35, 0.6, 0.85]) {
    const x = fx + (tx - fx) * t;
    const y = fy + (ty - fy) * t - Math.sin(t * Math.PI) * lift;
    g.fillCircle(x, y, 2 + t * 2);
  }
  g.fillStyle(0x7cb305, 0.7 * fade);
  g.fillCircle(tx, ty, 6 * fade + 3);
}

/** 포탄 (고정 전차): 높이 휘어 날아간 연기 줄 + 맞은 곳 폭발 고리. 다른 공격보다 크게 */
function drawShell(g: Phaser.GameObjects.Graphics, s: Shot, fade: number): void {
  const fx = tileToPx(s.fromX);
  const fy = tileToPx(s.fromY) - 34;
  const tx = tileToPx(s.toX);
  const ty = tileToPx(s.toY) - 6;
  const lift = Math.hypot(tx - fx, ty - fy) * 0.22;
  for (let i = 1; i < 10; i++) {
    const t = i / 10;
    g.fillStyle(0xd9d9d9, 0.45 * fade * t);
    g.fillCircle(fx + (tx - fx) * t, fy + (ty - fy) * t - Math.sin(t * Math.PI) * lift, 2 + t * 2);
  }
  const r = SIEGE_ATTACK.splash! * TILE_SIZE;
  g.fillStyle(0xff7a1a, 0.4 * fade);
  g.fillEllipse(tx, ty, r * 2 * (1.1 - fade * 0.4), r * 1.4 * (1.1 - fade * 0.4));
  g.fillStyle(0xfff1b8, 0.9 * fade);
  g.fillCircle(tx, ty, 12 * fade + 3);
}

/** 총알 선(노랑) / 근접 타격(빨간 불꽃) / 화염 / 치료 / 침 / 포탄. 잠깐(world.shotTicks) 흐려지며 사라짐 */
function drawShots(g: Phaser.GameObjects.Graphics, world: World): void {
  for (const s of world.shots) {
    const fade = 1 - (world.tick - s.tick) / shotTicks(s);
    const tx = tileToPx(s.toX);
    const ty = tileToPx(s.toY) - 16;
    if (s.kind === 'flame') {
      drawFlame(g, s, fade);
      continue;
    }
    if (s.kind === 'heal') {
      drawHeal(g, s, fade);
      continue;
    }
    if (s.kind === 'spit') {
      drawSpit(g, s, fade);
      continue;
    }
    if (s.kind === 'shell') {
      drawShell(g, s, fade);
      continue;
    }
    if (s.melee) {
      g.fillStyle(0xff5a36, 0.8 * fade);
      g.fillCircle(tx, ty, 7 * fade + 3);
      continue;
    }
    g.lineStyle(2, 0xffe58f, 0.9 * fade);
    g.lineBetween(tileToPx(s.fromX), tileToPx(s.fromY) - 22, tx, ty);
    g.fillStyle(0xfff1b8, fade);
    g.fillCircle(tx, ty, 3);
  }
}

function drawProgress(g: Phaser.GameObjects.Graphics, world: World, unit: Unit, x: number, y: number): void {
  const order = unit.order;
  let ratio: number;
  if (unit.shiftSeconds > 0) ratio = 1 - unit.shiftSeconds / SIEGE_SHIFT_SECONDS; // 전차가 고정하거나 푸는 중
  else if (unit.workSeconds <= 0) return;
  else if (order.type === 'gatherGas') ratio = Math.min(1, unit.workSeconds / GAS.workSeconds);
  else if (order.type === 'gather') {
    const node = world.nodes.find((n) => n.id === order.nodeId);
    if (!node) return;
    ratio = Math.min(1, unit.workSeconds / workSecondsFor(world, node.kind));
  } else return;
  g.fillStyle(PALETTE.barBack, 0.6);
  g.fillRect(x - 16, y - 44, 32, 5);
  g.fillStyle(PALETTE.progress, 1);
  g.fillRect(x - 16, y - 44, 32 * ratio, 5);
}

/** 벙커: 탄 자리는 채운 네모, 빈 자리는 테두리만 (지붕 위) */
function drawGarrison(top: Phaser.GameObjects.Graphics, world: World, b: Building): void {
  const seats = bunkerSeats(world, b);
  const x0 = (b.x + b.width / 2) * TILE_SIZE - (seats * 11 - 3) / 2;
  const y = b.y * TILE_SIZE - 22;
  for (let i = 0; i < seats; i++) {
    top.fillStyle(i < b.garrison.length ? PALETTE.selection : PALETTE.barBack, i < b.garrison.length ? 1 : 0.6);
    top.fillRect(x0 + i * 11, y, 8, 8);
    top.lineStyle(1, 0x000000, 0.9);
    top.strokeRect(x0 + i * 11, y, 8, 8);
  }
}

/** 건물: 고르면 자리 둘레에 초록 테두리, 짓는 중이면 위에 진행 막대 */
function drawBuilding(top: Phaser.GameObjects.Graphics, world: World, b: Building, selected: boolean): void {
  const T = TILE_SIZE;
  // 건물 그림이 자리를 꽉 덮으므로 테두리는 그림 위(top)에 그린다
  if (selected) {
    top.lineStyle(2, PALETTE.selection, 0.9);
    top.strokeRect(b.x * T - 2, b.y * T - 2, b.width * T + 4, b.height * T + 4);
  }
  if (b.complete) {
    if (selected || b.hp < b.maxHp) drawHpBar(top, (b.x + b.width / 2) * T, b.y * T - 10, b.width * T * 0.7, b.hp, b.maxHp);
    if (b.owner === 'player') drawGarrison(top, world, b);
    return;
  }
  const w = b.width * T * 0.8;
  const x = (b.x + b.width / 2) * T - w / 2;
  const y = b.y * T - 14;
  top.fillStyle(PALETTE.barBack, 0.7);
  top.fillRect(x, y, w, 8);
  top.fillStyle(PALETTE.progress, 1);
  top.fillRect(x, y, w * b.progress, 8);
  top.lineStyle(1, 0x000000, 1);
  top.strokeRect(x, y, w, 8);
}

/** 고른 생산 건물의 집결 지점: 건물 한가운데에서 선, 땅이면 깃발, 자원이면 노란 고리 */
function drawRally(ground: Phaser.GameObjects.Graphics, top: Phaser.GameObjects.Graphics, world: World, b: Building): void {
  const rally = b.rally;
  if (!rally || !b.complete) return;
  const T = TILE_SIZE;
  let tx: number;
  let ty: number;
  if (rally.kind === 'node') {
    const node = world.nodes.find((n) => n.id === rally.nodeId);
    if (!node) return;
    tx = tileToPx(node.x);
    ty = tileToPx(node.y);
  } else {
    tx = tileToPx(rally.x);
    ty = tileToPx(rally.y);
  }
  const cx = (b.x + b.width / 2) * T;
  const cy = (b.y + b.height / 2) * T;
  const color = rally.kind === 'node' ? 0xfadb14 : 0x52c41a;
  // 점선
  const len = Math.hypot(tx - cx, ty - cy);
  const steps = Math.floor(len / 14);
  ground.lineStyle(2, color, 0.75);
  for (let i = 0; i < steps; i += 2) {
    const a = i / steps;
    const z = Math.min(1, (i + 1) / steps);
    ground.lineBetween(cx + (tx - cx) * a, cy + (ty - cy) * a, cx + (tx - cx) * z, cy + (ty - cy) * z);
  }
  if (rally.kind === 'node') {
    ground.lineStyle(2, color, 0.95);
    ground.strokeEllipse(tx, ty + 4, 44, 20);
    return;
  }
  // 깃발: 땅에 납작한 고리 + 깃대 + 삼각 깃
  ground.lineStyle(2, color, 0.9);
  ground.strokeEllipse(tx, ty + 4, 30, 13);
  top.lineStyle(2, 0xd9d9d9, 1);
  top.lineBetween(tx, ty + 4, tx, ty - 30);
  top.fillStyle(color, 1);
  top.fillTriangle(tx, ty - 30, tx + 18, ty - 24, tx, ty - 18);
  top.lineStyle(1, 0x000000, 0.8);
  top.strokeTriangle(tx, ty - 30, tx + 18, ty - 24, tx, ty - 18);
}

/** 괴물 체력 막대: 그림 위로 띄우는 높이와 너비 (큰 괴물만 따로) */
const SMALL_UNIT_BAR = { lift: 52, width: 32 };
/** 큰 유닛 체력 막대 (강철 거인은 4x4칸 그림) */
const UNIT_BAR: Partial<Record<UnitKind, { lift: number; width: number }>> = {
  titan: { lift: 92, width: 60 },
};
const SMALL_CREATURE_BAR = { lift: 40, width: 26 };
const CREATURE_BAR: Partial<Record<CreatureKind, { lift: number; width: number }>> = {
  charger: { lift: 54, width: 40 },
  boss: { lift: 80, width: 64 },
  guardian: { lift: 110, width: 90 },
};

export function drawOverlays(
  ground: Phaser.GameObjects.Graphics,
  top: Phaser.GameObjects.Graphics,
  world: World,
  alpha: number,
  selectedIds: ReadonlySet<number>,
  inspected: Point | null,
): void {
  ground.clear();
  top.clear();
  drawFords(ground, world);
  drawCold(ground, top, world);
  drawMeteors(ground, top, world);
  // 고른 자원: 발밑 고리 / 살펴보는 칸: 칸 테두리
  for (const n of world.nodes) if (selectedIds.has(n.id)) drawSelection(ground, tileToPx(n.x), tileToPx(n.y));
  if (inspected) {
    top.lineStyle(2, PALETTE.selection, 0.8);
    top.strokeRect(inspected.x * TILE_SIZE, inspected.y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
  }
  for (const b of world.buildings) {
    if (b.owner === 'enemy' && !isBuildingExplored(world, b)) continue;
    drawBuilding(top, world, b, selectedIds.has(b.id));
    if (selectedIds.has(b.id) && b.owner === 'player') drawRally(ground, top, world, b);
  }
  for (const unit of world.units) {
    if (unit.hp <= 0 || (unit.owner === 'enemy' && !isVisibleAt(world, unit.x, unit.y))) continue;
    const { x, y } = unitScreenPos(unit, alpha);
    const picked = selectedIds.has(unit.id);
    const enemy = unit.owner === 'enemy';
    // 적 유닛은 늘 발밑에 옅은 붉은 고리 (편을 한눈에), 고르면 진한 빨강
    if (enemy && !picked) {
      ground.lineStyle(1.5, PALETTE.enemy, 0.45);
      ground.strokeEllipse(x, y + 4, 34, 15);
    }
    if (picked) drawSelection(ground, x, y, enemy ? FOE_RING : PALETTE.selection);
    drawProgress(top, world, unit, x, y);
    const bar = UNIT_BAR[unit.kind] ?? SMALL_UNIT_BAR;
    if (picked || unit.hp < unit.maxHp) drawHpBar(top, x, y - bar.lift, bar.width, unit.hp, unit.maxHp);
    drawCarry(top, unit, x, y);
    if (picked && !enemy) drawOrderQueue(ground, world, unit, x, y);
  }
  for (const c of world.creatures) {
    if (c.hp <= 0 || !isVisibleAt(world, c.x, c.y)) continue;
    const { x, y } = unitScreenPos(c, alpha);
    const picked = selectedIds.has(c.id);
    if (picked) drawSelection(ground, x, y, FOE_RING);
    if (picked || c.hp < c.maxHp) {
      const bar = CREATURE_BAR[c.kind] ?? SMALL_CREATURE_BAR;
      drawHpBar(top, x, y - bar.lift, bar.width, c.hp, c.maxHp);
    }
  }
  drawShots(top, world);
}
