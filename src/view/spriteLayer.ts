import Phaser from 'phaser';
import { TILE_SIZE } from '../data/constants.ts';
import { CREATURES } from '../data/monsters.ts';
import { isAirUnit } from '../data/units.ts';
import { isFreezing } from '../sim/cold.ts';
import type { Building, Creature, ResourceNode, Unit } from '../sim/entities.ts';
import { BUILDING_IMAGE } from './placement.ts';
import type { World } from '../sim/world.ts';
import { SHEETS, directionIndex, needsEnemyTint, textureFor, type ImageKey, type SheetKey, type SheetSpec } from './assets.ts';
import { tileToPx, unitScreenPos } from './coords.ts';
import { PALETTE } from './palette.ts';
import { playDeath } from './deathFx.ts';
import { isBuildingExplored, isVisibleAt } from '../sim/vision.ts';

/** 한 틱에 이만큼(칸)도 안 움직였으면 서 있는 것으로 그린다 (살짝 밀릴 때 걷는 그림·방향이 떨리지 않게) */
const MOVE_EPSILON = 0.02;

/** 괴물이 강해진 배율이 1 늘 때 그림이 커지는 비율 */
const POWER_SCALE = 0.3;

/** 걷기 그림이 넘어가는 속도 (장/초) */
const WALK_FPS = 8;
/** 나는 괴물 그림을 땅의 그림(depth = 화면 y, 지도 높이 픽셀 안)보다 위로. 안개(DEPTH.fog)보다는 아래 */
const FLYING_DEPTH = 10_000;

export interface SpriteLayer {
  update(world: World, alpha: number, timeMs: number): void;
}

function buildingTexture(b: Building): string {
  const images = BUILDING_IMAGE[b.kind];
  return textureFor(b.complete ? images.done : images.frame, b.owner === 'enemy');
}

/** 침략 모드의 내 괴물은 괴물 그림을 같이 쓴다 (사냥꾼만 따로) */
const MONSTER_SHEET: Readonly<Partial<Record<Unit['kind'], SheetKey>>> = {
  brood: 'swarm',
  ram: 'charger',
  spewer: 'spitter',
  burster: 'exploder',
  glider: 'flyer',
};

/** 유닛 그림: 고정 모드 전차, 폭풍에 내려앉은 비행 유닛은 따로 */
function unitSheet(unit: Unit): SheetKey {
  if (unit.sieged) return 'tank_siege';
  if (unit.landed && (unit.kind === 'fighter' || unit.kind === 'bomber')) return `${unit.kind}_landed`;
  return MONSTER_SHEET[unit.kind] ?? (unit.kind as SheetKey);
}

function nodeTexture(node: ResourceNode): ImageKey {
  switch (node.kind) {
    case 'mineral':
      return (['mineral_0', 'mineral_1', 'mineral_2'] as const)[node.id % 3]!;
    case 'debris':
      return node.id % 2 === 0 ? 'debris_0' : 'debris_1';
    case 'carcass':
      return 'meat';
  }
}

/**
 * 자원·유닛을 Blender 그림으로 그린다.
 * 바닥점이 아래(남)에 있을수록 앞에 오도록 depth = 화면 y.
 */
export function createSpriteLayer(scene: Phaser.Scene, world: World): SpriteLayer {
  const nodeImages = new Map<number, Phaser.GameObjects.Image>();
  const buildingImages = new Map<number, Phaser.GameObjects.Image>();
  const unitSprites = new Map<number, Phaser.GameObjects.Sprite>();
  const facing = new Map<number, number>();

  // 가스 분출구 (2x2): 정제소가 서면 그 그림이 위를 덮는다
  for (const g of world.map.features.geysers) {
    scene.add.image((g.x + 1) * TILE_SIZE, (g.y + 1) * TILE_SIZE, 'geyser').setDepth((g.y + 2) * TILE_SIZE - 2);
  }
  // 결정 광맥 (2x2): 채굴기가 서면 그 그림이 위를 덮는다
  for (const g of world.map.features.crystals) {
    scene.add.image((g.x + 1) * TILE_SIZE, (g.y + 1) * TILE_SIZE, 'crystal_vein').setDepth((g.y + 2) * TILE_SIZE - 2);
  }
  const creatureSprites = new Map<number, Phaser.GameObjects.Sprite>();
  /** 죽음 연출을 시작한 id (세계에 남아 있어도 그림을 다시 만들지 않음) */
  const fallen = new Set<number>();

  /** 이번 프레임의 자원 id → 자원 (유닛마다 world.nodes 를 처음부터 훑지 않게) */
  let nodeById = new Map<number, ResourceNode>();

  const syncNodes = (): void => {
    nodeById = new Map(world.nodes.map((n) => [n.id, n]));
    for (const node of world.nodes) {
      const key = nodeTexture(node);
      const img = nodeImages.get(node.id);
      if (!img) {
        nodeImages.set(node.id, scene.add.image(tileToPx(node.x), tileToPx(node.y), key).setDepth(tileToPx(node.y)));
      } else if (img.texture.key !== key) {
        img.setTexture(key);
      }
    }
    for (const [id, img] of nodeImages) {
      if (nodeById.has(id)) continue;
      img.destroy();
      nodeImages.delete(id);
    }
  };

  /** 건물: 그림 한가운데 = 건물 자리 한가운데. 아래쪽 끝을 depth 로 써서 건물 앞(남쪽) 유닛이 앞에 그려진다 */
  const syncBuildings = (): void => {
    const alive = new Set<number>();
    for (const b of world.buildings) {
      alive.add(b.id);
      const key = buildingTexture(b);
      const img = buildingImages.get(b.id);
      if (!img) {
        const x = (b.x + b.width / 2) * TILE_SIZE;
        const y = (b.y + b.height / 2) * TILE_SIZE;
        const img = scene.add.image(x, y, key).setDepth((b.y + b.height) * TILE_SIZE - 1);
        buildingImages.set(b.id, img);
      } else if (img.texture.key !== key) {
        img.setTexture(key);
      }
      // 적 건물은 한 번 본 곳이면 보인다 (스타처럼 기억)
      if (b.owner === 'enemy') buildingImages.get(b.id)!.setVisible(isBuildingExplored(world, b));
    }
    for (const [id, img] of buildingImages) {
      if (alive.has(id)) continue;
      img.destroy();
      buildingImages.delete(id);
    }
  };

  /** 지금 싸우는 상대 쪽 방향. 없으면 null */
  const foeDirection = (unit: Unit): number | null => {
    const foeId = unit.order.type === 'attack' ? unit.order.targetId : unit.engageId;
    const foe =
      foeId === null ? undefined : (world.creatures.find((c) => c.id === foeId) ?? world.units.find((u) => u.id === foeId));
    if (foe) return directionIndex(foe.x - unit.x, foe.y - unit.y);
    const site = foeId === null ? undefined : world.buildings.find((b) => b.id === foeId);
    return site ? directionIndex(site.x + (site.width - 1) / 2 - unit.x, site.y + (site.height - 1) / 2 - unit.y) : null;
  };

  /** 걷는 중이면 걷는 방향, 채집 중이면 자원 쪽, 싸우는 중이면 상대 쪽, 아니면 마지막 방향 */
  const faceOf = (unit: Unit): number => {
    const dx = unit.x - unit.prevX;
    const dy = unit.y - unit.prevY;
    let dir = facing.get(unit.id) ?? 2;
    // 전차는 차체를 그대로 두고 포탑만 돌린다 (syncUnits)
    const foeDir = unit.kind === 'tank' ? null : foeDirection(unit);
    if (Math.hypot(dx, dy) > MOVE_EPSILON) dir = directionIndex(dx, dy);
    else if (foeDir !== null) dir = foeDir;
    else if (unit.order.type === 'gather' && unit.path.length === 0) {
      const node = nodeById.get(unit.order.nodeId);
      if (node) dir = directionIndex(node.x - unit.x, node.y - unit.y);
    } else if (unit.order.type === 'gatherGas' && unit.path.length === 0) {
      const id = unit.order.buildingId;
      const r = world.buildings.find((b) => b.id === id);
      if (r) dir = directionIndex(r.x + 0.5 - unit.x, r.y + 0.5 - unit.y);
    }
    facing.set(unit.id, dir);
    return dir;
  };

  /** 괴물: 걷는 방향으로. 멈춰 있으면 마지막 방향 */
  const faceOfCreature = (c: Creature): number => {
    const dx = c.x - c.prevX;
    const dy = c.y - c.prevY;
    const dir = Math.hypot(dx, dy) > MOVE_EPSILON ? directionIndex(dx, dy) : (facing.get(c.id) ?? (c.id * 3) % 8);
    facing.set(c.id, dir);
    return dir;
  };

  const syncCreatures = (alpha: number, timeMs: number): void => {
    const alive = new Set<number>();
    for (const c of world.creatures) {
      alive.add(c.id);
      let sprite = creatureSprites.get(c.id);
      if (!sprite) {
        // 강해진 괴물은 조금 크게 (뒤 공격일수록)
        sprite = scene.add.sprite(0, 0, c.kind).setScale(1 + (c.power - 1) * POWER_SCALE);
        creatureSprites.set(c.id, sprite);
      }
      const { x, y } = unitScreenPos(c, alpha);
      const cols = SHEETS[c.kind].frames;
      // 나는 괴물은 멈춰 있어도 늘 날갯짓
      const flying = CREATURES[c.kind].flying === true;
      const moving = flying || Math.hypot(c.x - c.prevX, c.y - c.prevY) > MOVE_EPSILON;
      // 괴물은 걸음이 빠르므로 그림도 빠르게 넘긴다
      const fps = c.kind === 'swarm' || flying ? WALK_FPS * 1.6 : WALK_FPS;
      const step = moving && cols > 1 ? 1 + (Math.floor((timeMs / 1000) * fps) % (cols - 1)) : 0;
      // 나는 괴물은 땅의 것(건물·유닛) 위에 그린다
      sprite.setPosition(x, y).setDepth(flying ? y + FLYING_DEPTH : y).setFrame(faceOfCreature(c) * cols + step);
      // 안개 속 괴물은 안 보인다 (vision.ts)
      sprite.setVisible(isVisibleAt(world, c.x, c.y));
    }
    for (const [id, sprite] of creatureSprites) {
      if (alive.has(id)) continue;
      playDeath(scene, sprite, id, true);
      creatureSprites.delete(id);
      facing.delete(id);
    }
  };

  const syncUnits = (alpha: number, timeMs: number): void => {
    const alive = new Set<number>();
    for (const unit of world.units) {
      alive.add(unit.id);
      if (fallen.has(unit.id)) continue;
      if (unit.hp <= 0) {
        // 체력이 다한 순간 쓰러지기 시작
        const dying = unitSprites.get(unit.id);
        if (dying) playDeath(scene, dying, unit.id, false);
        unitSprites.delete(unit.id);
        facing.delete(unit.id);
        fallen.add(unit.id);
        continue;
      }
      let sprite = unitSprites.get(unit.id);
      if (!sprite) {
        const enemy = unit.owner === 'enemy';
        sprite = scene.add.sprite(0, 0, textureFor(unit.kind, enemy));
        unitSprites.set(unit.id, sprite);
      }
      const key = textureFor(unitSheet(unit), unit.owner === 'enemy');
      if (sprite.texture.key !== key) sprite.setTexture(key);
      const { x, y } = unitScreenPos(unit, alpha);
      const sheet: SheetSpec = SHEETS[unitSheet(unit)];
      const cols = sheet.frames;
      const moving = Math.hypot(unit.x - unit.prevX, unit.y - unit.prevY) > MOVE_EPSILON;
      const dir = faceOf(unit);
      let step = moving && cols > 1 ? 1 + (Math.floor((timeMs / 1000) * WALK_FPS) % (cols - 1)) : 0;
      if (sheet.turret) step = ((foeDirection(unit) ?? dir) - dir + 8) % 8;
      // 떠 있는 비행 유닛은 땅의 것 위에 그린다 (비행형 괴물과 같이)
      const airborne = isAirUnit(unit.kind) && !unit.landed;
      sprite.setPosition(x, y).setDepth(airborne ? y + FLYING_DEPTH : y).setFrame(dir * cols + step);
      sprite.setVisible(unit.owner === 'player' || isVisibleAt(world, unit.x, unit.y));
      // 혹한에 따뜻한 곳 밖이면 푸르게 언다 (다치는 중)
      const enemyTint = needsEnemyTint(unit.kind, unit.owner === 'enemy');
      if (isFreezing(world, unit)) sprite.setTint(PALETTE.frost);
      else if (enemyTint) sprite.setTint(PALETTE.enemyTint);
      else sprite.clearTint();
    }
    // 세계에서 빠진 유닛의 그림·방향 기억을 지운다
    for (const id of fallen) if (!alive.has(id)) fallen.delete(id);
    const boarded = new Set(world.buildings.flatMap((b) => b.garrison.map((u) => u.id)));
    for (const [id, sprite] of unitSprites) {
      if (alive.has(id)) continue;
      // 벙커에 탄 것은 죽은 게 아니다
      if (boarded.has(id)) sprite.destroy();
      else playDeath(scene, sprite, id, false);
      unitSprites.delete(id);
      facing.delete(id);
    }
  };

  return {
    update(_world, alpha, timeMs) {
      syncNodes();
      syncBuildings();
      syncUnits(alpha, timeMs);
      syncCreatures(alpha, timeMs);
    },
  };
}
