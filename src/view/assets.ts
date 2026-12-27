import type Phaser from 'phaser';

/**
 * Blender 로 만든 그림 목록 (art/blender/render_sprites.py, render_terrain.py 가 만든 것).
 * 스프라이트는 전부 2x2칸 크기이고 그림 한가운데 = 바닥의 그 칸 한가운데.
 */
export const SPRITE_FRAME = 96;

/**
 * 방향 시트: 줄 = 방향 0~7 (0 동, 시계 방향), 칸 = 장.
 * turret 이면 칸 = 포탑이 차체보다 몇 방향 더 돌았는지 (전차). size = 한 장 크기 (없으면 SPRITE_FRAME)
 */
export const SHEETS = {
  worker: { frames: 5 },
  rifleman: { frames: 5 },
  assault: { frames: 5 },
  medic: { frames: 5 },
  flamer: { frames: 5 },
  scout: { frames: 1 },
  tank: { frames: 8, turret: true },
  tank_siege: { frames: 8, turret: true, size: 144 },
  swarm: { frames: 5 },
  charger: { frames: 5 },
  spitter: { frames: 5 },
  flyer: { frames: 5, size: 144 },
  // 비행 유닛 (6맵, 12/24): 떠 있는 판과 폭풍에 내려앉은 판, 3x3칸 그림
  fighter: { frames: 1, size: 144 },
  fighter_landed: { frames: 1, size: 144 },
  bomber: { frames: 1, size: 144 },
  bomber_landed: { frames: 1, size: 144 },
  // 중장 보행기 (9맵, 12/26): 서 있기 + 걷기 4장, 3x3칸 그림
  walker: { frames: 5, size: 144 },
  // 강철 거인 (11맵, 12/26): 서 있기 + 걷기 4장, 4x4칸 그림
  titan: { frames: 5, size: 192 },
  // 9맵 괴물 (12/26): 자폭형, 우두머리 (3x3칸 그림)
  exploder: { frames: 5 },
  boss: { frames: 5, size: 144 },
  // 13맵 신전 우두머리 (12/27): 4x4칸 그림
  guardian: { frames: 5, size: 192 },
  // 침략 모드 (12/27): 들짐승 (서 있기 한 장), 내 사냥꾼
  grazer: { frames: 1 },
  hunter: { frames: 5 },
} as const;

/** 명령 버튼 아이콘 (art/tools/make-icons.mjs). 게임 안 이름(BuildingKind·UnitKind) → 그림 파일 이름 */
const ICON_FILES: Readonly<Record<string, string>> = {
  barricade: 'barricade',
  scrapTurret: 'scrap_turret',
  turret: 'turret',
  commandCenter: 'command_center',
  supplyDepot: 'supply_depot',
  barracks: 'barracks',
  infantryLab: 'infantry_lab',
  refinery: 'refinery',
  factory: 'factory',
  vehicleLab: 'vehicle_lab',
  reinforcedWall: 'reinforced_wall',
  bunker: 'bunker',
  scoutTower: 'scout_tower',
  generator: 'generator',
  aaGun: 'aa_gun',
  airfield: 'airfield',
  crystalExtractor: 'crystal_extractor',
  advancedLab: 'advanced_lab',
  walker: 'walker',
  titan: 'titan',
  fighter: 'fighter',
  bomber: 'bomber',
  scout: 'scout',
  tank: 'tank',
  tankSiege: 'tank_siege',
  worker: 'worker',
  rifleman: 'rifleman',
  assault: 'assault',
  medic: 'medic',
  flamer: 'flamer',
  swarm: 'swarm',
  charger: 'charger',
  spitter: 'spitter',
  flyer: 'flyer',
  exploder: 'exploder',
  boss: 'boss',
  guardian: 'guardian',
  grazer: 'grazer',
  hunter: 'hunter',
  brood: 'swarm',
  ram: 'charger',
  spewer: 'spitter',
  burster: 'exploder',
  glider: 'flyer',
  nest: 'nest',
  den: 'den',
  roost: 'roost',
  sac: 'sac',
  purifier: 'purifier',
  relay: 'relay',
  carcass: 'meat',
  mineral: 'mineral_0',
  debris: 'debris_0',
};

/**
 * 거울 적 전용 그림이 있는 것 (render_sprites.py ENEMY_NAMES, 이름 = <원래 이름>_enemy).
 * 바이저·불빛은 빨강, 사람의 어깨·팔다리와 건물의 장갑판은 검붉게. 없는 것은 붉은 색 곱하기로
 */
const ENEMY_ART: ReadonlySet<string> = new Set([
  'airfield',
  'crystal_extractor',
  'advanced_lab',
  'walker',
  'worker',
  'rifleman',
  'assault',
  'medic',
  'flamer',
  'command_center',
  'command_center_frame',
  'barricade',
  'scrap_turret',
  'supply_depot',
  'barracks',
  'turret',
  'infantry_lab',
  'refinery',
  'frame_1',
  'frame_2',
  'frame_3',
  // 6맵부터 적도 쓴다 (12/24)
  'factory',
  'vehicle_lab',
  'tank',
  'generator',
  'aa_gun',
  // 침략 모드 적 전용 건물 (12/27)
  'purifier',
  'relay',
]);

export function hasEnemyArt(key: string): boolean {
  return ENEMY_ART.has(key);
}

/** 그 편의 그림 이름: 적이고 전용 그림이 있으면 <이름>_enemy */
export function textureFor(key: string, enemy: boolean): string {
  return enemy && ENEMY_ART.has(key) ? `${key}_enemy` : key;
}

/** 아이콘 이름. enemy 면 적 전용 아이콘(있을 때) */
export function iconKey(kind: string, enemy = false): string {
  const file = ICON_FILES[kind] ?? kind;
  return `icon_${textureFor(file, enemy)}`;
}

/** 적인데 전용 그림이 없어서 붉은 색 곱하기가 필요한지 (key = 그림 이름) */
export function needsEnemyTint(key: string, enemy: boolean): boolean {
  return enemy && !ENEMY_ART.has(key);
}

/** 아이콘판: kind = 게임 안 이름(commandCenter 등) */
export function needsEnemyIconTint(kind: string, enemy: boolean): boolean {
  return needsEnemyTint(ICON_FILES[kind] ?? kind, enemy);
}

export const IMAGES = [
  'mineral_0',
  'mineral_1',
  'mineral_2',
  'debris_0',
  'debris_1',
  // 건물: 3x3 칸, 그림 192x288 (그림 한가운데 = 건물 자리 한가운데)
  'command_center',
  'command_center_frame',
  'barricade',
  'scrap_turret',
  'supply_depot',
  'barracks',
  'turret',
  'infantry_lab',
  'refinery',
  'factory',
  'vehicle_lab',
  'reinforced_wall',
  'bunker',
  // 정찰탑 (1칸이지만 높아서 그림 96x192)
  'scout_tower',
  'generator',
  'aa_gun',
  // 비행장 (3x3, 낮고 넓어서 그림 192x240)
  'airfield',
  // 가스 분출구 (2x2, 그림 144x192)
  'geyser',
  // 결정 (9맵, 12/26): 광맥 (2x2, 그림 144x192)·채굴기·고등 연구소 (2x2)
  'crystal_vein',
  'crystal_extractor',
  'advanced_lab',
  // 짓는 중 (크기 공용 비계): 1칸, 2x2, 3x3
  'frame_1',
  'frame_2',
  'frame_3',
  // 침략 모드 (12/27): 괴물 건물 넷 + 짓는 중 고치 (2x2·3x3), 적 정화 장치 (4x4, 그림 240x336)·중계탑, 고기
  'nest',
  'den',
  'roost',
  'sac',
  'cocoon_2',
  'cocoon_3',
  'purifier',
  'relay',
  'meat',
] as const;

export type ImageKey = (typeof IMAGES)[number];
export type SheetKey = keyof typeof SHEETS;

export interface SheetSpec {
  readonly frames: number;
  readonly turret?: boolean;
  readonly size?: number;
}

/** 지도마다 지형 그림 한 장 (art/blender/render_terrain.py) */
export const TERRAIN_KEYS = { map1: 'terrain-map1', map2: 'terrain-map2', map3: 'terrain-map3', map4: 'terrain-map4', map5: 'terrain-map5', map6: 'terrain-map6', map7: 'terrain-map7', map8: 'terrain-map8', map9: 'terrain-map9', map10: 'terrain-map10', map11: 'terrain-map11', map12: 'terrain-map12', map13: 'terrain-map13', map14: 'terrain-map14' } as const;
export type MapName = keyof typeof TERRAIN_KEYS;

export function preloadAssets(scene: Phaser.Scene): void {
  const base = 'assets/';
  for (const [name, key] of Object.entries(TERRAIN_KEYS)) scene.load.image(key, `${base}terrain/${name}.jpg`);
  for (const key of IMAGES) scene.load.image(key, `${base}sprites/${key}.png`);
  const icons = new Set(Object.values(ICON_FILES));
  for (const file of icons) {
    scene.load.image(`icon_${file}`, `${base}icons/${file}.png`);
    if (ENEMY_ART.has(file)) scene.load.image(`icon_${file}_enemy`, `${base}icons/${file}_enemy.png`);
  }
  for (const key of IMAGES) {
    if (ENEMY_ART.has(key)) scene.load.image(`${key}_enemy`, `${base}sprites/${key}_enemy.png`);
  }
  for (const key of Object.keys(SHEETS) as SheetKey[]) {
    const sheet: SheetSpec = SHEETS[key];
    const size = sheet.size ?? SPRITE_FRAME;
    const frame = { frameWidth: size, frameHeight: size };
    scene.load.spritesheet(key, `${base}sprites/${key}.png`, frame);
    if (ENEMY_ART.has(key)) scene.load.spritesheet(`${key}_enemy`, `${base}sprites/${key}_enemy.png`, frame);
  }
}

/** 화면 이동 방향 (dx, dy, 아래가 +) → 방향 번호 0~7 */
export function directionIndex(dx: number, dy: number): number {
  const k = Math.round(Math.atan2(dy, dx) / (Math.PI / 4));
  return ((k % 8) + 8) % 8;
}
