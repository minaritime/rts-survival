import { BUILDINGS, BUNKER_RANGE_BONUS, type BuildingKind } from '../../data/buildings.ts';
import { isSoldier, isVehicle, UNITS, WORKER, type UnitKind } from '../../data/units.ts';
import { CRYSTAL, GAS } from '../../data/resources.ts';
import { UPGRADES } from '../../data/upgrades.ts';
import { researchRatio } from '../../sim/research.ts';
import { CREATURES } from '../../data/monsters.ts';
import { BUILDING_ATTACK } from '../../data/combat.ts';
import type { Building, Creature, ResourceNode, Unit } from '../../sim/entities.ts';
import { isSupplyBlocked } from '../../sim/systems/production.ts';
import { bunkerHolds } from '../../sim/systems/bunker.ts';
import { isPassable, type Point } from '../../sim/grid.ts';
import { isFord, type World } from '../../sim/world.ts';
import { BUILDING_SIGHT } from '../../data/vision.ts';
import { COLD } from '../../data/environment.ts';
import type { ControlGroups } from '../controlGroups.ts';

/**
 * 선택 정보 칸에 쓸 글. Phaser 를 모르는 순수 함수 (tests/describe.test.ts).
 */

/** 유닛이 지금 하는 일 */
export function describeOrder(world: World, unit: Unit): string {
  const order = unit.order;
  if (unit.shiftSeconds > 0) return unit.sieged ? '고정을 푸는 중' : '땅에 고정하는 중';
  if (unit.sieged) return unit.engageId !== null || order.type === 'attack' ? '고정 모드로 포격 중' : '고정 모드';
  if (order.type === 'idle') return unit.engageId !== null ? '싸우는 중' : '대기 중';
  if (order.type === 'move') return '이동 중';
  if (order.type === 'hold') return unit.engageId !== null ? (unit.kind === 'medic' ? '제자리에서 고치는 중' : '제자리에서 싸우는 중') : '위치 지키는 중';
  if (order.type === 'attack') {
    const b = world.buildings.find((x) => x.id === order.targetId);
    return b ? `${BUILDINGS[b.kind].name} 부수는 중` : '공격 중';
  }
  if (order.type === 'attackMove') return unit.engageId !== null ? '싸우는 중' : '공격하며 이동 중';
  const going = unit.path.length > 0;
  if (order.type === 'board') return '벙커로 가는 중';
  if (order.type === 'repairUnit') {
    const u = world.units.find((x) => x.id === order.unitId);
    return u ? `${unitName(u.kind)} ${going ? '고치러 가는 중' : '고치는 중'}` : '대기 중';
  }
  if (order.type === 'repair') {
    const b = world.buildings.find((x) => x.id === order.buildingId);
    if (!b) return '대기 중';
    return going ? `${BUILDINGS[b.kind].name} 고치러 가는 중` : `${BUILDINGS[b.kind].name} 고치는 중`;
  }
  if (order.type === 'build') {
    const b = world.buildings.find((x) => x.id === order.buildingId);
    if (!b) return '대기 중';
    const name = BUILDINGS[b.kind].name;
    return going ? `${name} 지으러 가는 중` : `${name} 짓는 중 ${Math.floor(b.progress * 100)}%`;
  }
  if (order.type === 'hunt') {
    if (unit.carry > 0) return '고기를 둥지로 나르는 중';
    if (unit.engageId !== null) return '들짐승 사냥 중';
    return going ? '사냥감 찾는 중' : '고기 뜯는 중';
  }
  if (unit.carry > 0) return CARRY_TEXT[unit.carryKind];
  if (order.type === 'gatherGas') return going ? '가스 뜨러 가는 중' : '가스 뜨는 중';
  const node = world.nodes.find((n) => n.id === order.nodeId);
  switch (node?.kind) {
    case 'mineral':
      return going ? '미네랄 캐러 가는 중' : '미네랄 캐는 중';
    case 'debris':
      return going ? '잔해 뒤지러 가는 중' : '잔해 뒤지는 중';
    case 'carcass':
      return going ? '고기 뜯으러 가는 중' : '고기 뜯는 중';
    default:
      return '대기 중';
  }
}

export interface SelectionText {
  readonly title: string;
  readonly status: string;
}

/** 건물이 하는 일 (선택 정보·버튼 설명). 4·5단계 기능은 그때 고칠 것 */
export function buildingRole(world: World, kind: BuildingKind): string {
  switch (kind) {
    case 'barricade':
      return '길을 막습니다';
    case 'scrapTurret':
      return `괴물을 쏘는 작은 포탑. 공격 ${BUILDING_ATTACK.scrapTurret!.damage}, 사거리 ${BUILDING_ATTACK.scrapTurret!.range}`;
    case 'commandCenter':
      return `일꾼을 뽑습니다. 보급 +${BUILDINGS.commandCenter.supply}. 일꾼이 캔 미네랄·가스를 받습니다`;
    case 'supplyDepot':
      return `보급 +${BUILDINGS.supplyDepot.supply}`;
    case 'barracks':
      return '보병(소총병·돌격병·화염병·치료병)을 뽑습니다';
    case 'infantryLab':
      return '보병 공격·방어를 연구합니다. 다 지으면 병영에서 돌격병을 뽑을 수 있습니다';
    case 'refinery':
      return `가스 분출구 위에 짓습니다. 일꾼을 보내면 가스를 ${GAS.perTrip}씩 떠 옵니다 (한 번에 한 명)`;
    case 'turret':
      return `괴물을 쏘는 포탑. 공격 ${BUILDING_ATTACK.turret!.damage}, 사거리 ${BUILDING_ATTACK.turret!.range}`;
    case 'factory':
      return '차량(정찰 차량·포격 전차·중장 보행기·강철 거인)을 뽑습니다';
    case 'vehicleLab':
      return '차량 공격·방어를 연구합니다. 다 지으면 공장에서 포격 전차를 뽑을 수 있습니다';
    case 'reinforcedWall':
      return '튼튼한 벽. 간이벽 위에 바로 올릴 수 있습니다';
    case 'bunker':
      return `보병 ${bunkerHolds(world, 'player')}명이 들어가 안에서 쏩니다. 사거리 +${BUNKER_RANGE_BONUS}`;
    case 'scoutTower':
      return `둘레 ${BUILDING_SIGHT.scoutTower}칸을 봅니다. 밤에도 시야가 줄지 않습니다`;
    case 'generator':
      return `전력 +${BUILDINGS.generator.power}. 혹한 때 둘레 ${COLD.warmRange}칸이 따뜻합니다`;
    case 'aaGun':
      return `나는 것만 쏘는 대공포. 공격 ${BUILDING_ATTACK.aaGun!.damage}, 사거리 ${BUILDING_ATTACK.aaGun!.range}, 전력 ${BUILDINGS.aaGun.powerUse}`;
    case 'airfield':
      return `비행 유닛(전투기·폭격기)을 뽑습니다. 전력 ${BUILDINGS.airfield.powerUse}, 모자라면 절반 빠르기`;
    case 'crystalExtractor':
      return `결정 광맥 위에 짓습니다. 일꾼 없이 ${CRYSTAL.seconds}초마다 결정 ${CRYSTAL.perHarvest}. 전력 ${BUILDINGS.crystalExtractor.powerUse}, 모자라면 절반 빠르기`;
    case 'advancedLab':
      return '다 지으면 공장에서 중장 보행기를 뽑을 수 있습니다';
    case 'nest':
      return `괴물을 낳습니다. 보급 +${BUILDINGS.nest.supply}. 사냥꾼이 나른 고기를 받습니다`;
    case 'den':
      return '다 지으면 둥지에서 돌진형·침 뱉기·자폭형을 낳을 수 있습니다';
    case 'roost':
      return '다 지으면 둥지에서 비행형을 낳을 수 있습니다';
    case 'sac':
      return `보급 +${BUILDINGS.sac.supply}`;
    case 'purifier':
      return '다 되면 둘레를 모두 쓸어버리는 장치. 부수면 이깁니다';
    case 'relay':
      return '정화 장치에 힘을 보탭니다. 부수면 정화가 늦어집니다';
  }
}

/** 자원(미네랄·잔해) 설명 */
export function describeNode(_world: World, node: ResourceNode): SelectionText {
  switch (node.kind) {
    case 'mineral':
      return { title: '미네랄', status: `고갈되지 않습니다\n일꾼이 한 번에 ${WORKER.mineralPerTrip}씩 캡니다` };
    case 'debris':
      return { title: '잔해', status: `일꾼이 뒤지면 미네랄 ${node.amount}이 나옵니다` };
    case 'carcass':
      return { title: '고기', status: `사냥꾼이 뜯어 둥지로 나릅니다. 남은 식량 ${Math.ceil(node.amount)}` };
  }
}

/**
 * 고를 수 없는 것(절벽·괴물 입구·가스 분출구)을 눌렀을 때 그 칸 설명. 빈 땅이면 null.
 */
export function describeTile(world: World, tile: Point): SelectionText | null {
  const f = world.map.features;
  const at = (list: readonly Point[]): boolean => list.some((p) => p.x === tile.x && p.y === tile.y);
  if (at(f.entrances.north) || at(f.entrances.east) || at(f.entrances.west)) return { title: '괴물 입구', status: '괴물이 이쪽으로 들어옵니다' };
  if (f.geysers.some((g) => tile.x >= g.x && tile.x <= g.x + 1 && tile.y >= g.y && tile.y <= g.y + 1)) {
    return { title: '가스 분출구', status: '위에 정제소를 지으면 일꾼이 가스를 떠 올 수 있습니다' };
  }
  if (f.crystals.some((g) => tile.x >= g.x && tile.x <= g.x + 1 && tile.y >= g.y && tile.y <= g.y + 1)) {
    return { title: '결정 광맥', status: `위에 결정 채굴기를 지으면 ${CRYSTAL.seconds}초마다 결정 ${CRYSTAL.perHarvest}이 쌓입니다` };
  }
  if (isFord(world, tile.x, tile.y)) {
    return world.flood?.active
      ? { title: '잠긴 여울', status: '물이 빠질 때까지 건널 수 없습니다' }
      : { title: '여울', status: '걸어서 건널 수 있지만 물이 차오르면 막힙니다. 지을 수는 없습니다' };
  }
  if (world.map.features.water.some((p) => p.x === tile.x && p.y === tile.y)) return { title: '호수', status: '지나갈 수도, 지을 수도 없습니다' };
  if (!isPassable(world.map.grid, tile.x, tile.y)) return { title: '절벽', status: '지나갈 수도, 지을 수도 없습니다' };
  return null;
}

export function unitName(kind: UnitKind): string {
  return UNITS[kind].name;
}

/** 건물 생산 상태: "일꾼 만드는 중 40%", 보급이 모자라면 "보급 부족". 줄이 비었으면 null. 대기열은 아이콘 줄(queueRow.ts) */
export function describeProduction(world: World, b: Building): string | null {
  const front = b.trainQueue[0];
  if (!front) return null;
  if (isSupplyBlocked(world, b)) return '보급 부족: 보급고를 지으세요';
  return `${UNITS[front].name} 만드는 중 ${Math.floor(b.trainProgress * 100)}%`;
}

/** 고른 것 설명. 아무것도 안 골랐으면 null */
export function describeSelection(world: World, selected: ReadonlySet<number>): SelectionText | null {
  const units = world.units.filter((u) => selected.has(u.id) && u.hp > 0);
  const buildings = world.buildings.filter((b) => selected.has(b.id));
  const nodes = world.nodes.filter((n) => selected.has(n.id));
  const creatures = world.creatures.filter((c) => selected.has(c.id) && c.hp > 0);
  const count = units.length + buildings.length + nodes.length + creatures.length;
  if (count === 0) return null;
  if (count > 1) {
    // 여럿: 종류별 개수 ("일꾼 3, 소총병 2")
    const counts = new Map<string, number>();
    for (const u of units) {
      const name = u.owner === 'enemy' ? `적 ${unitName(u.kind)}` : unitName(u.kind);
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    for (const b of buildings) counts.set(BUILDINGS[b.kind].name, (counts.get(BUILDINGS[b.kind].name) ?? 0) + 1);
    for (const n of nodes) counts.set(describeNode(world, n).title, (counts.get(describeNode(world, n).title) ?? 0) + 1);
    for (const c of creatures) counts.set(CREATURES[c.kind].name, (counts.get(CREATURES[c.kind].name) ?? 0) + 1);
    const title = [...counts].map(([name, n]) => (n > 1 ? `${name} ${n}` : name)).join(', ');
    return { title, status: `${count}개 선택` };
  }
  if (nodes[0]) return describeNode(world, nodes[0]);
  if (creatures[0]) return describeCreature(creatures[0]);

  const unit = units[0];
  if (unit) {
    const title = unit.owner === 'enemy' ? `적 ${unitName(unit.kind)}` : unitName(unit.kind);
    const upgrades = upgradeLine(world, unit);
    return { title, status: describeOrder(world, unit) + upgrades };
  }
  const b = buildings[0]!;
  const name = b.owner === 'enemy' ? `적 ${BUILDINGS[b.kind].name}` : BUILDINGS[b.kind].name;
  const state = b.complete
    ? (describeResearch(b) ?? describeProduction(world, b) ?? buildingRole(world, b.kind))
    : `짓는 중 ${Math.floor(b.progress * 100)}%`;
  return { title: name, status: state };
}

/** 연구 중이면 "보병 공격 2단계 연구 중 40%" */
function describeResearch(b: Building): string | null {
  if (!b.research) return null;
  return `${UPGRADES[b.research.kind].name} ${b.research.level}단계 연구 중 ${Math.floor(researchRatio(b) * 100)}%`;
}

/** 보병·차량 업그레이드 단계 줄. 하나도 안 했거나 받지 않는 유닛이면 빈 글 */
function upgradeLine(world: World, unit: Unit): string {
  const done = world.upgrades[unit.owner];
  const levels = isSoldier(unit.kind)
    ? { attack: done.infantryAttack, armor: done.infantryArmor }
    : isVehicle(unit.kind)
      ? { attack: done.vehicleAttack, armor: done.vehicleArmor }
      : { attack: 0, armor: 0 };
  return levels.attack === 0 && levels.armor === 0 ? '' : `\n공격 +${levels.attack} · 방어 +${levels.armor}`;
}

const CARRY_TEXT: Readonly<Record<Unit['carryKind'], string>> = {
  mineral: '미네랄 나르는 중',
  gas: '가스 나르는 중',
};

/** 지정한 부대 번호 줄. 예: "부대  1(1)  3(2)". 없으면 빈 글 */
export function describeGroups(groups: ControlGroups): string {
  const order = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0];
  const parts = order.filter((n) => (groups.get(n)?.length ?? 0) > 0).map((n) => `${n}(${groups.get(n)!.length})`);
  return parts.length === 0 ? '' : `부대  ${parts.join('  ')}`;
}

/** 괴물 설명 (체력은 막대로 따로 그린다) */
export function describeCreature(c: Creature): SelectionText {
  const spec = CREATURES[c.kind];
  const attack = spec.attack ? `\n공격 ${Math.round(spec.attack.damage * c.power)}` + (spec.attack.buildingFactor ? `, 건물에 ${spec.attack.buildingFactor}배` : '') : '';
  const stronger = c.power > 1 ? ` (강화 +${Math.round((c.power - 1) * 100)}%)` : '';
  return { title: `${spec.name}${stronger}`, status: `${spec.role}${attack}` };
}
