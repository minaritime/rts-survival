import { METEOR } from '../data/environment.ts';
import type { Owner } from './entities.ts';
import type { Point } from './grid.ts';
import { between, pickOne } from './random.ts';
import type { World } from './world.ts';

/**
 * 운석 (기획.md 9장, 11맵 화산, 수치 data/environment.ts METEOR): 4분마다 3발이 한 발씩 떨어진다.
 * 떨어질 곳은 나와 적의 건물 곁 (어느 편인지 반반, 그 편 건물 하나를 골라 3칸 안 무작위). 3x3칸 안 모든 것
 * (내 것·적 것·괴물, 나는 것도)에 200 피해. 운석 감지 연구를 마친 쪽 건물은 절반만 받는다.
 * 표시는 화면 쪽 (view/meteorDraw.ts): 떨어지기 5초 전 (운석 감지면 10초 전).
 */
export interface MeteorStrike {
  /** 3x3칸 가운데 (칸 좌표, 가운데 칸의 한가운데) */
  readonly x: number;
  readonly y: number;
  /** 떨어지는 시각 (초) */
  readonly at: number;
}

export interface MeteorImpact {
  readonly x: number;
  readonly y: number;
  readonly tick: number;
}

export interface MeteorState {
  /** 자리를 정했고 아직 안 떨어진 운석 */
  strikes: MeteorStrike[];
  /** 최근에 떨어진 곳 (화면 효과용) */
  impacts: MeteorImpact[];
  /** 다음 무리의 첫 발 시각 */
  nextShowerAt: number;
}

/** 떨어진 자리 효과를 남겨 두는 틱 수 (화면이 그을음을 지우는 때) */
export const METEOR_IMPACT_TICKS = 20 * 6;

export function enableMeteors(world: World): void {
  world.meteor = { strikes: [], impacts: [], nextShowerAt: METEOR.firstSeconds };
}

/** 그 편이 운석 감지를 마쳤는지 */
export function hasMeteorDetection(world: World, owner: Owner): boolean {
  return world.upgrades[owner].meteorDetection > 0;
}

/** 내 화면에 표시하는 운석: 떨어지기 5초 전부터 (운석 감지면 10초 전부터) */
export function visibleStrikes(world: World, seconds: number): MeteorStrike[] {
  if (!world.meteor) return [];
  const warn = hasMeteorDetection(world, 'player') ? METEOR.detectedWarnSeconds : METEOR.warnSeconds;
  return world.meteor.strikes.filter((s) => seconds >= s.at - warn);
}

/** 다음 운석이 떨어지는 시각 (자리를 정한 운석이 있으면 그중 가장 이른 것, 없으면 다음 무리). 위 줄 표시 */
export function nextMeteorAt(world: World): number | null {
  const m = world.meteor;
  if (!m) return null;
  return m.strikes.length > 0 ? Math.min(...m.strikes.map((s) => s.at)) : m.nextShowerAt;
}

/** 다음 운석까지 남은 초 (위 줄 경고, METEOR.alertSeconds 안일 때만), 아니면 null */
export function meteorWarning(world: World, seconds: number): number | null {
  const at = nextMeteorAt(world);
  if (at === null) return null;
  const left = at - seconds;
  return left > 0 && left <= METEOR.alertSeconds ? left : null;
}

export function stepMeteors(world: World, seconds: number): void {
  const m = world.meteor;
  if (!m) return;
  // 가장 이른 표시(운석 감지 10초 전)보다 먼저 자리를 정해 둔다
  if (seconds >= m.nextShowerAt - METEOR.detectedWarnSeconds) {
    for (let i = 0; i < METEOR.count; i++) {
      const at = pickSpot(world);
      if (at) m.strikes.push({ ...at, at: m.nextShowerAt + i * METEOR.staggerSeconds });
    }
    m.nextShowerAt += METEOR.intervalSeconds;
  }
  const due = m.strikes.filter((s) => seconds >= s.at);
  if (due.length > 0) {
    m.strikes = m.strikes.filter((s) => seconds < s.at);
    for (const s of due) {
      strike(world, s);
      m.impacts.push({ x: s.x, y: s.y, tick: world.tick });
    }
  }
  if (m.impacts.length > 0) m.impacts = m.impacts.filter((i) => world.tick - i.tick < METEOR_IMPACT_TICKS);
}

/** 건물이 있는 편 하나를 고르고 그 편 건물 곁 3칸 안 (건물이 하나도 없으면 null) */
function pickSpot(world: World): Point | null {
  const owners = (['player', 'enemy'] as const).filter((o) => world.buildings.some((b) => b.owner === o));
  if (owners.length === 0) return null;
  const owner = pickOne(world, owners);
  const b = pickOne(world, world.buildings.filter((x) => x.owner === owner));
  const { width, height } = world.map.grid;
  const half = Math.floor(METEOR.size / 2);
  const x = clamp(Math.floor(b.x + b.width / 2 + between(world, [-METEOR.spread, METEOR.spread])), half, width - 1 - half);
  const y = clamp(Math.floor(b.y + b.height / 2 + between(world, [-METEOR.spread, METEOR.spread])), half, height - 1 - half);
  return { x: x + 0.5, y: y + 0.5 };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/** 3x3칸 안 모든 것에 피해 */
function strike(world: World, s: MeteorStrike): void {
  const half = METEOR.size / 2;
  const inside = (p: { x: number; y: number }) => Math.abs(p.x - s.x) <= half && Math.abs(p.y - s.y) <= half;
  for (const u of world.units) if (u.hp > 0 && inside(u)) u.hp -= METEOR.damage;
  for (const c of world.creatures) if (c.hp > 0 && !c.retreating && inside(c)) c.hp -= METEOR.damage;
  for (const b of world.buildings) {
    const overlaps = b.x < s.x + half && b.x + b.width > s.x - half && b.y < s.y + half && b.y + b.height > s.y - half;
    if (!overlaps || b.hp <= 0) continue;
    const scale = hasMeteorDetection(world, b.owner) ? METEOR.detectedBuildingScale : 1;
    b.hp -= METEOR.damage * scale;
  }
}
