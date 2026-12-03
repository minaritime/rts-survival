import { HEAL, isBiological } from '../../data/units.ts';
import { unitTile, type Unit } from '../entities.ts';
import { gateBreaker, pathToward } from '../navigation.ts';
import { findUnit, type World } from '../world.ts';

/**
 * 치료병 (기획.md 5-1): 공격 없이, 가만히 있거나 공격하며 이동하는 동안 곁의 다친 생물 아군을 초당 4 고친다.
 * 다친 아군을 알아채면(HEAL.acquire) 다가가 사거리(HEAL.range) 안에서 고친다. 고칠 대상은 engageId 에 둔다.
 * 이동 명령 중에는 안 고친다 (스타처럼 빼낼 때는 빼낸다).
 */

/** 화면에 치료 선을 다시 그리기까지 (초) */
const HEAL_FX_SECONDS = 0.5;

function canHeal(medic: Unit, u: Unit): boolean {
  return u.id !== medic.id && u.owner === medic.owner && u.hp > 0 && u.hp < u.maxHp && isBiological(u.kind);
}

/** 지금 고칠 대상: 고치던 것이 아직 다쳤고 멀지 않으면 그대로, 아니면 within 안 가장 가까운 다친 아군 */
function pickPatient(world: World, medic: Unit, within: number = HEAL.acquire): Unit | undefined {
  const current = medic.engageId === null ? undefined : findUnit(world, medic.engageId);
  const keep = within === HEAL.acquire ? HEAL.acquire + 2 : within;
  if (current && canHeal(medic, current) && Math.hypot(current.x - medic.x, current.y - medic.y) <= keep) return current;
  let best: Unit | undefined;
  let bestD: number = within;
  for (const u of world.units) {
    if (!canHeal(medic, u)) continue;
    const d = Math.hypot(u.x - medic.x, u.y - medic.y);
    if (d <= bestD) {
      best = u;
      bestD = d;
    }
  }
  return best;
}

/** 위치 지키는 치료병: 움직이지 않고 사거리 안의 다친 아군만 고친다 */
export function healInPlace(world: World, medic: Unit, dt: number): void {
  const patient = pickPatient(world, medic, HEAL.range);
  medic.engageId = patient?.id ?? null;
  if (patient) heal(world, medic, patient, dt);
}

function heal(world: World, medic: Unit, patient: Unit, dt: number): void {
  patient.hp = Math.min(patient.maxHp, patient.hp + HEAL.perSecond * dt);
  if (medic.cooldown <= 0) {
    world.shots.push({ fromX: medic.x, fromY: medic.y, toX: patient.x, toY: patient.y, tick: world.tick, melee: false, kind: 'heal' });
    medic.cooldown = HEAL_FX_SECONDS;
  }
}

/** 치료병 한 틱. 고치는 중이거나 고치러 가는 중이면 true (공격하며 이동은 그동안 목적지로 안 감) */
export function stepMedic(world: World, medic: Unit, dt: number): boolean {
  const patient = pickPatient(world, medic);
  if (!patient) {
    medic.engageId = null;
    return false;
  }
  medic.engageId = patient.id;
  const d = Math.hypot(patient.x - medic.x, patient.y - medic.y);
  if (d <= HEAL.range) {
    if (medic.path.length > 1) medic.path = medic.path.slice(0, 1); // 걷던 칸까지만
    heal(world, medic, patient, dt);
    return true;
  }
  const goal = { x: Math.round(patient.x), y: Math.round(patient.y) };
  const end = medic.path.at(-1);
  if (end && Math.hypot(end.x - goal.x, end.y - goal.y) <= 1.5) return true;
  const path = pathToward(world, unitTile(medic), goal, gateBreaker(medic));
  if (path === null) {
    medic.engageId = null;
    return false;
  }
  medic.path = path;
  return true;
}
