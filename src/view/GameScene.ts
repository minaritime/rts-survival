import Phaser from 'phaser';
import { MAX_TICKS_PER_FRAME, TICK_SECONDS, TILE_SIZE } from '../data/constants.ts';
import { MAP1_ROWS } from '../maps/map1.ts';
import { MAP2_ROWS } from '../maps/map2.ts';
import { MAP4_ROWS } from '../maps/map4.ts';
import { MAP5_ROWS } from '../maps/map5.ts';
import { MAP6_ENEMY, MAP6_ROWS } from '../maps/map6.ts';
import { MAP7_ENEMY, MAP7_ROWS } from '../maps/map7.ts';
import { MAP8_ROWS } from '../maps/map8.ts';
import { MAP9_ROWS } from '../maps/map9.ts';
import { UPGRADE_KINDS, UPGRADES, type UpgradeKind } from '../data/upgrades.ts';
import { MAP10_ENEMY, MAP10_ROWS } from '../maps/map10.ts';
import { MAP11_ENEMY, MAP11_ROWS } from '../maps/map11.ts';
import { MAP12_ROWS } from '../maps/map12.ts';
import { MAP13_ENEMY, MAP13_GUARDIAN, MAP13_ROWS } from '../maps/map13.ts';
import { MAP14_ENEMY, MAP14_INVADER, MAP14_ROWS } from '../maps/map14.ts';
import type { InvaderPlan } from '../data/invader.ts';
import { createInvaderHud, type InvaderHud } from './invaderHud.ts';
import { spawnGuardian } from '../sim/systems/creatures.ts';
import { enableMeteors } from '../sim/meteor.ts';
import { enableFlood } from '../sim/flood.ts';
import { enableCold } from '../sim/cold.ts';
import { enableStorm } from '../sim/storm.ts';
import { enableDrought } from '../sim/drought.ts';
import { MAP3_ENEMY, MAP3_ROWS, type EnemyPlan } from '../maps/map3.ts';
import { createStepper, type Stepper } from '../sim/fixedStep.ts';
import { parseMap } from '../sim/mapLoader.ts';
import { createWorld, stepWorld, type World } from '../sim/world.ts';
import { startTutorial, stepTutorial, viewTutorial, type TutorialInput, type TutorialState } from '../tutorial/quests.ts';
import { preloadAssets, TERRAIN_KEYS, type MapName } from './assets.ts';
import { createEnemyHud, type EnemyHud } from './enemyHud.ts';
import { createCameraControl, type CameraControl } from './cameraControl.ts';
import { createCursor, type Cursor } from './cursor.ts';
import { createHud, type Hud } from './ui/hud.ts';
import { BOTTOM_PANEL_HEIGHT } from './ui/layout.ts';
import { createMinimap, type Minimap } from './minimap.ts';
import { drawOverlays } from './overlayDraw.ts';
import { DEPTH } from './palette.ts';
import { createPauseMenu, type PauseMenu } from './pauseMenu.ts';
import { createPlacement, type Placement } from './placement.ts';
import { createSpriteLayer, type SpriteLayer } from './spriteLayer.ts';
import { createStageDialog, type StageDialog } from './stageDialog.ts';
import { canBuild } from '../sim/entities.ts';
import { createTutorialView, type TutorialView } from './tutorialView.ts';
import { createUnitInput, type UnitInput } from './unitInput.ts';
import { createWaveAlert, type WaveAlert } from './waveAlert.ts';
import { createStormDraw, type StormDraw } from './stormDraw.ts';
import { createFinaleDraw, type FinaleDraw } from './finaleDraw.ts';
import { createResultDialog, type ResultDialog } from './resultDialog.ts';
import {
  AIR_UNLOCKS,
  BUILDINGS,
  CRYSTAL_UNLOCKS,
  ENEMY_ONLY_BUILDINGS,
  INVADER_BUILDINGS,
  POWER_UNLOCKS,
  STAGE_UNLOCKS,
  type BuildingKind,
} from '../data/buildings.ts';
import { STAGE1_WAVES, STAGE2_WAVES, STAGE4_WAVES, STAGE5_WAVES, STAGE7_WAVES, STAGE8_WAVES, STAGE9_WAVES, STAGE11_WAVES, STAGE12_WAVES, type WavePlan } from '../data/monsters.ts';
import { startWaves } from '../sim/systems/waves.ts';
import { enableNight } from '../sim/night.ts';
import { enableVision } from '../sim/vision.ts';
import { createFogLayer, type FogLayer } from './fogLayer.ts';
import { createPings, PING_COLORS, type Pings } from './commandPings.ts';
import { createHudCamera } from './hudCamera.ts';
import { createNoticeFeed, type NoticeFeed } from './noticeFeed.ts';
import { createZoomControl, type ZoomControl } from './zoom.ts';

const cursorPoint = (c: Cursor): { x: number; y: number } => ({ x: c.x, y: c.y });

/** tutorial: 1맵 튜토리얼 (빠른 규칙 + 목표 칸) / stage1: 같은 지도를 정상 규칙으로 / stage2: 숲 생존 18분 / stage3: 협곡 섬멸형 (거울 적 기지) */
export type GameMode = 'tutorial' | 'stage1' | 'stage2' | 'stage3' | 'stage4' | 'stage5' | 'stage6' | 'stage7' | 'stage8' | 'stage9' | 'stage10' | 'stage11' | 'stage12' | 'stage13' | 'invader';

interface ModeSpec {
  readonly label: string;
  readonly title: string;
  readonly map: MapName;
  readonly rows: readonly string[];
  readonly enemy: EnemyPlan | null;
  /** 생존형 공격 일정. 없으면 공격 없음 */
  readonly waves: WavePlan | null;
  /** 아직 안 열린 건물 (차량 단계는 2맵부터) */
  readonly locked: readonly BuildingKind[];
  /** 안개 (튜토리얼만 끔) */
  readonly fog: boolean;
  /** 환경 위협 밤 (기획.md 10장) */
  readonly night: boolean;
  /** 물 차오름 (4맵, sim/flood.ts) */
  readonly flood?: boolean;
  /** 혹한 (5맵, sim/cold.ts) */
  readonly cold?: boolean;
  /** 폭풍 (6맵, sim/storm.ts) */
  readonly storm?: boolean;
  /** 가뭄 (7맵, sim/drought.ts) */
  readonly drought?: boolean;
  /** 이 판에서 여는 스테이지 전용 연구 (기획.md 6장 갈림 전용). 나머지 전용 연구는 잠김 */
  readonly research?: readonly UpgradeKind[];
  /** 운석 (11맵, sim/meteor.ts) */
  readonly meteor?: boolean;
  /** 최종 유닛(강철 거인)을 뽑을 수 있는 판 (11맵부터) */
  readonly finalUnit?: boolean;
  /** 신전 우두머리 자리 (13맵). 잡아야 이긴다 */
  readonly guardian?: { readonly x: number; readonly y: number };
  /** 침략 모드 (12/27): 내가 괴물 편. 괴물 건물만 열리고 사람 편 건물은 모두 잠김 */
  readonly invader?: InvaderPlan;
}

/** 마지막 판(13맵)을 이기면 결과 창 위에 띄우는 짧은 엔딩 (12/27 사용자 선택) */
const ENDING: readonly string[] = [
  '마지막 적 기지가 무너지고, 신전의 우두머리도 쓰러졌습니다.',
  '괴물과 기계가 다투던 땅에 처음으로 고요한 아침이 옵니다.',
  '살아남은 사람들이 폐허 위에 다시 불을 밝힙니다.',
];

/** 1맵까지 잠긴 건물: 가스 단계(STAGE_UNLOCKS), 전력 단계(POWER_UNLOCKS, 5맵부터), 비행 단계(AIR_UNLOCKS, 6맵부터) */
const FIRST_LOCKS: readonly BuildingKind[] = [...STAGE_UNLOCKS, ...POWER_UNLOCKS, ...AIR_UNLOCKS, ...CRYSTAL_UNLOCKS];
/** 침략 모드에서 잠긴 건물: 괴물 건물 말고 전부 */
const HUMAN_BUILDINGS: readonly BuildingKind[] = (Object.keys(BUILDINGS) as BuildingKind[]).filter((k) => !INVADER_BUILDINGS.includes(k));
/** 생존형·섬멸형에서는 괴물 건물과 적 전용 건물을 늘 잠근다 */
const MONSTER_LOCKS: readonly BuildingKind[] = [...INVADER_BUILDINGS, ...ENEMY_ONLY_BUILDINGS];

/** 2~4맵: 전력·비행·결정 단계가 잠김 */
const GAS_LOCKS: readonly BuildingKind[] = [...POWER_UNLOCKS, ...AIR_UNLOCKS, ...CRYSTAL_UNLOCKS];

const MODES: Readonly<Record<GameMode, ModeSpec>> = {
  tutorial: { label: '튜토리얼', title: '튜토리얼', map: 'map1', rows: MAP1_ROWS, enemy: null, waves: null, locked: FIRST_LOCKS, fog: false, night: false },
  stage1: { label: '1 초원', title: '1스테이지 초원', map: 'map1', rows: MAP1_ROWS, enemy: null, waves: STAGE1_WAVES, locked: FIRST_LOCKS, fog: true, night: false },
  stage2: { label: '2 숲', title: '2스테이지 숲: 18분을 버티십시오', map: 'map2', rows: MAP2_ROWS, enemy: null, waves: STAGE2_WAVES, locked: GAS_LOCKS, fog: true, night: true },
  stage3: { label: '3 협곡', title: '3스테이지 협곡: 적 기지를 부수십시오', map: 'map3', rows: MAP3_ROWS, enemy: MAP3_ENEMY, waves: null, locked: GAS_LOCKS, fog: true, night: false },
  stage4: { label: '4 호숫가', title: '4스테이지 호숫가: 18분을 버티십시오', map: 'map4', rows: MAP4_ROWS, enemy: null, waves: STAGE4_WAVES, locked: GAS_LOCKS, fog: true, night: true, flood: true },
  stage5: { label: '5 설원', title: '5스테이지 설원: 20분을 버티십시오', map: 'map5', rows: MAP5_ROWS, enemy: null, waves: STAGE5_WAVES, locked: [...AIR_UNLOCKS, ...CRYSTAL_UNLOCKS], fog: true, night: false, cold: true },
  stage6: { label: '6 고원', title: '6스테이지 고원: 적 기지를 부수십시오', map: 'map6', rows: MAP6_ROWS, enemy: MAP6_ENEMY, waves: null, locked: CRYSTAL_UNLOCKS, fog: true, night: false, storm: true },
  stage7: { label: '7 사막', title: '7스테이지 사막: 괴물을 견디며 적 기지를 부수십시오', map: 'map7', rows: MAP7_ROWS, enemy: MAP7_ENEMY, waves: STAGE7_WAVES, locked: CRYSTAL_UNLOCKS, fog: true, night: false, drought: true },
  stage8: { label: '8 산악', title: '8스테이지 산악: 20분을 버티십시오', map: 'map8', rows: MAP8_ROWS, enemy: null, waves: STAGE8_WAVES, locked: CRYSTAL_UNLOCKS, fog: true, night: true },
  stage9: { label: '9 빙하', title: '9스테이지 빙하: 22분을 버티십시오', map: 'map9', rows: MAP9_ROWS, enemy: null, waves: STAGE9_WAVES, locked: [], fog: true, night: true, cold: true },
  stage10: { label: '10 늪', title: '10스테이지 늪: 적 기지 둘을 부수십시오', map: 'map10', rows: MAP10_ROWS, enemy: MAP10_ENEMY, waves: null, locked: [], fog: true, night: false, storm: true, research: ['crystalRefining'] },
  stage11: { label: '11 화산', title: '11스테이지 화산: 괴물을 견디며 적 기지 둘을 부수십시오', map: 'map11', rows: MAP11_ROWS, enemy: MAP11_ENEMY, waves: STAGE11_WAVES, locked: [], fog: true, night: false, drought: true, meteor: true, finalUnit: true, research: ['meteorDetection'] },
  stage12: { label: '12 폐광', title: '12스테이지 폐광: 22분을 버티십시오', map: 'map12', rows: MAP12_ROWS, enemy: null, waves: STAGE12_WAVES, locked: [], fog: true, night: true, meteor: true, research: ['bunkerExpansion'] },
  stage13: { label: '13 폐허', title: '13스테이지 폐허: 적 기지 셋과 신전 우두머리를 쓰러뜨리십시오', map: 'map13', rows: MAP13_ROWS, enemy: MAP13_ENEMY, waves: null, locked: [], fog: true, night: true, storm: true, meteor: true, finalUnit: true, guardian: MAP13_GUARDIAN },
  invader: { label: '침략', title: '침략: 정화 장치가 완성되기 전에 부수십시오', map: 'map14', rows: MAP14_ROWS, enemy: MAP14_ENEMY, waves: null, locked: HUMAN_BUILDINGS, fog: true, night: false, invader: MAP14_INVADER },
};

/** 주소의 ?stage=3 등으로 처음 판을 고른다 (화면 점검 스크립트도 씀) */
function modeFromUrl(): GameMode | undefined {
  const stage = new URLSearchParams(window.location.search).get('stage');
  if (stage === '1') return 'stage1';
  if (stage === '2') return 'stage2';
  if (stage === '3') return 'stage3';
  if (stage === '4') return 'stage4';
  if (stage === '5') return 'stage5';
  if (stage === '6') return 'stage6';
  if (stage === '7') return 'stage7';
  if (stage === '8') return 'stage8';
  if (stage === '9') return 'stage9';
  if (stage === '10') return 'stage10';
  if (stage === '11') return 'stage11';
  if (stage === '12') return 'stage12';
  if (stage === '13') return 'stage13';
  if (stage === 'invader') return 'invader';
  return undefined;
}

/**
 * 판의 시드: 주소에 ?seed=123 이 있으면 그 값(같은 판 재현용), 없으면 판마다 새로 (적 공격 시기·괴물 방향이 매판 다름)
 */
function seedForGame(): number {
  const fixed = Number.parseInt(new URLSearchParams(window.location.search).get('seed') ?? '', 10);
  if (Number.isFinite(fixed)) return fixed;
  return Math.floor(Math.random() * 0x7fffffff) + 1;
}

export class GameScene extends Phaser.Scene {
  private world!: World;
  private stepper!: Stepper;
  private cursor!: Cursor;
  private pauseMenu!: PauseMenu;
  private cameraControl!: CameraControl;
  private minimap!: Minimap;
  private hud!: Hud;
  private unitInput!: UnitInput;
  private sprites!: SpriteLayer;
  private fog!: FogLayer;
  private placement!: Placement;
  private tutorialView!: TutorialView;
  private tutorial!: TutorialState;
  private stageDialog!: StageDialog;
  private waveAlert!: WaveAlert;
  private stormDraw!: StormDraw;
  private finaleDraw!: FinaleDraw;
  private resultDialog!: ResultDialog;
  private enemyHud!: EnemyHud;
  private invaderHud!: InvaderHud;
  private pings!: Pings;
  private hudCamera!: Phaser.Cameras.Scene2D.Camera;
  private zoom!: ZoomControl;
  private notices!: NoticeFeed;
  private mode: GameMode = 'tutorial';
  private groundOverlay!: Phaser.GameObjects.Graphics;
  private topOverlay!: Phaser.GameObjects.Graphics;
  /** 튜토리얼 "지도 둘러보기" 판정용: 카메라가 움직인 거리 합 (칸) */
  private cameraTravelTiles = 0;
  /** 게임이 진행된 시간 (일시정지 동안은 안 흐름). 튜토리얼 표시 시간에 씀 */
  private playMs = 0;
  private lastScroll = { x: 0, y: 0 };

  constructor() {
    super('game');
  }

  /** scene.restart({ mode }) 로 넘어온 값 */
  init(data: { mode?: GameMode }): void {
    this.mode = data.mode ?? modeFromUrl() ?? 'tutorial';
  }

  preload(): void {
    preloadAssets(this);
  }

  create(): void {
    // Phaser 는 다시 시작해도 같은 씬 객체를 쓴다. 필드 초깃값이 남지 않게 여기서 비운다
    this.cameraTravelTiles = 0;
    this.playMs = 0;
    const spec = MODES[this.mode];
    this.world = createWorld(parseMap(spec.rows), seedForGame(), spec.enemy, true, spec.invader ?? null);
    // 튜토리얼: 끝날 때까지 짓기·채집·생산을 빠르게 (data/tutorial.ts). 1스테이지는 정상 규칙
    this.world.tutorialRules = this.mode === 'tutorial';
    this.world.lockedBuildings = new Set(spec.invader ? spec.locked : [...spec.locked, ...MONSTER_LOCKS]);
    this.world.lockedUpgrades = new Set(UPGRADE_KINDS.filter((k) => UPGRADES[k].stageOnly && !(spec.research ?? []).includes(k)));
    this.world.lockedUnits = new Set(spec.finalUnit ? [] : ['titan']);
    if (spec.night) enableNight(this.world);
    if (spec.flood) enableFlood(this.world);
    if (spec.cold) enableCold(this.world);
    if (spec.storm) enableStorm(this.world);
    if (spec.drought) enableDrought(this.world);
    if (spec.meteor) enableMeteors(this.world);
    if (spec.guardian) spawnGuardian(this.world, spec.guardian);
    // ?nofog: 화면 점검 스크립트가 적 기지 등을 찍을 때 안개를 끈다
    if (spec.fog && !new URLSearchParams(window.location.search).has('nofog')) enableVision(this.world);
    // 괴물 공격은 생존형·혼합형 스테이지만 (튜토리얼은 배우는 데만 집중). 생존형은 그 시간을 버티면 승리, 혼합형은 끝없이 온다
    if (spec.waves) startWaves(this.world, spec.waves);
    this.stepper = createStepper(TICK_SECONDS, MAX_TICKS_PER_FRAME);

    const { grid, features } = this.world.map;
    const worldWidth = grid.width * TILE_SIZE;
    const worldHeight = grid.height * TILE_SIZE;

    // 지형은 Blender 로 지도 한 장을 통째로 찍은 그림 (art/blender/render_terrain.py)
    this.add.image(0, 0, TERRAIN_KEYS[spec.map]).setOrigin(0, 0).setDisplaySize(worldWidth, worldHeight).setDepth(DEPTH.terrain);
    this.groundOverlay = this.add.graphics().setDepth(DEPTH.groundOverlay);
    this.sprites = createSpriteLayer(this, this.world);
    this.fog = createFogLayer(this, this.world, worldWidth, worldHeight);
    this.topOverlay = this.add.graphics().setDepth(DEPTH.topOverlay);

    const main = this.cameras.main;
    const isRunning = (): boolean => this.pauseMenu?.running ?? false;
    const cursorAt = (): { x: number; y: number } => ({ x: this.cursor.x, y: this.cursor.y });
    this.zoom = createZoomControl(this, { width: worldWidth, height: worldHeight }, BOTTOM_PANEL_HEIGHT, cursorAt, isRunning);
    this.hudCamera = createHudCamera(this);
    main.centerOn((features.start.x + 0.5) * TILE_SIZE, (features.start.y + 0.5) * TILE_SIZE);
    this.lastScroll = { x: main.scrollX, y: main.scrollY };

    const isTargeting = (): boolean => this.unitInput?.targeting ?? false;
    this.minimap = createMinimap(this, worldWidth, worldHeight, grid.width, grid.height, cursorAt, isRunning, isTargeting);
    this.cursor = createCursor(this);
    this.hud = createHud(this, this.minimap.camera, {
      isActive: isRunning,
      getState: () => ({ world: this.world, selected: this.unitInput.selected }),
      cursorAt,
      onMenu: () => this.pauseMenu.requestPause(),
      startPlacement: (kind) => {
        if (this.builders().length > 0) this.placement.start(kind);
      },
      startAttack: () => this.unitInput.startAttackTarget(),
      cancelAttack: () => this.unitInput.cancelTargeting(),
      getGroups: () => this.unitInput.groups,
      getInspected: () => this.unitInput.inspected,
      selectOnly: (id) => this.unitInput.selectOnly(id),
    });
    this.minimap.layout(this.hud.layout.minimap);
    this.cameraControl = createCameraControl(this, this.cursor, this.minimap.contains);
    this.tutorialView = createTutorialView(this, this.minimap.camera, () => this.hud.layout);
    this.pings = createPings();
    this.notices = createNoticeFeed(this, this.minimap, () => this.hud.layout, cursorAt, isRunning);
    this.unitInput = createUnitInput(this, {
      getWorld: () => this.world,
      getAlpha: () => this.stepper.alpha,
      cursorAt,
      isBlockedAt: (p) =>
        this.minimap.contains(p) || this.hud.blocks(p) || this.notices.contains(p) || this.stageDialog.contains(p) || this.resultDialog.contains(p),
      isActive: isRunning,
      isPlacing: () => this.placement?.active ?? false,
      minimapCamera: this.minimap.camera,
      minimapPoint: (p) => (this.minimap.contains(p) ? this.minimap.toWorld(p) : null),
      onPing: (x, y, kind) => {
        this.pings.add(x, y, kind);
        this.minimap.ring(x, y, PING_COLORS[kind], 'order');
      },
    });
    // unitInput 다음에 만든다: 같은 클릭에서 unitInput 이 먼저 "놓는 중" 을 보고 양보해야 함
    this.placement = createPlacement(this, {
      getWorld: () => this.world,
      getBuilders: () => this.builders(),
      cursorAt,
      isBlockedAt: (p) => this.minimap.contains(p) || this.hud.blocks(p) || this.notices.contains(p) || this.stageDialog.contains(p),
      isActive: isRunning,
      minimapCamera: this.minimap.camera,
    });
    this.waveAlert = createWaveAlert(this, this.minimap.camera);
    this.stormDraw = createStormDraw(this, this.minimap.camera);
    this.finaleDraw = createFinaleDraw(this, this.minimap.camera);
    this.waveAlert.layout(this.scale.width, this.scale.height);
    this.resultDialog = createResultDialog(
      this,
      this.minimap.camera,
      cursorAt,
      isRunning,
      () => this.scene.restart({ mode: this.mode }),
      spec.guardian ? ENDING : null,
    );
    this.enemyHud = createEnemyHud(this, this.minimap.camera);
    this.enemyHud.layout(this.scale.width, this.scale.height);
    this.invaderHud = createInvaderHud(this, this.minimap.camera);
    this.invaderHud.layout(this.scale.width, this.scale.height);
    const stages = (Object.keys(MODES) as GameMode[]).map((m) => ({
      label: MODES[m].label,
      current: m === this.mode,
      pick: () => this.scene.restart({ mode: m }),
    }));
    this.pauseMenu = createPauseMenu(this, this.cursor, this.minimap.camera, spec.title, stages);
    this.tutorial = startTutorial(this.tutorialInput());
    this.stageDialog = createStageDialog(this, this.minimap.camera, cursorAt, isRunning, () =>
      this.scene.restart({ mode: 'stage1' }),
    );

    // 다시 시작해도 키 처리가 겹치지 않게 (Phaser 키보드는 씬을 다시 시작해도 키를 들고 있음)
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.input.keyboard?.removeAllKeys(true));

    // scale 은 게임 전체가 같이 쓰므로, 씬이 끝날 때 직접 떼어 내야 옛 씬의 layout 이 남지 않는다
    const onResize = (size: Phaser.Structs.Size): void => this.layout(size.width, size.height);
    this.scale.on('resize', onResize);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.scale.off('resize', onResize));
  }

  update(time: number, deltaMs: number): void {
    const running = this.pauseMenu.running;
    if (running) {
      this.playMs += deltaMs;
      this.stepper.advance(deltaMs / 1000, () => stepWorld(this.world));
      this.cameraControl.update(deltaMs);
    }
    this.trackCameraTravel();

    const alpha = this.stepper.alpha;
    this.sprites.update(this.world, alpha, time);
    this.fog.update(this.world);
    drawOverlays(this.groundOverlay, this.topOverlay, this.world, alpha, this.unitInput.selected, this.unitInput.inspected);
    this.pings.draw(this.groundOverlay, performance.now());
    this.notices.update(this.world);
    this.minimap.update(this.world, time);
    this.waveAlert.update(this.world, time);
    this.stormDraw.update(this.world, time);
    this.enemyHud.update(this.world);
    this.invaderHud.update(this.world, time);
    this.resultDialog.update(this.world, cursorPoint(this.cursor));
    // 버텼다: 그 판의 장치가 켜지고 괴물을 쓸어 낸다 (sim/finale.ts)
    this.finaleDraw.update(this.world, time);
    this.hud.update(cursorPoint(this.cursor));
    this.cursor.update();
    this.unitInput.update();
    this.placement.update();

    this.stageDialog.update(cursorPoint(this.cursor));
    if (this.mode !== 'tutorial') {
      this.tutorialView.update(null, this.world, alpha, time, false);
      return;
    }
    const input = this.tutorialInput();
    if (running) this.tutorial = stepTutorial(this.tutorial, input, this.playMs);
    if (this.tutorial.finishedAtMs !== null) {
      this.world.tutorialRules = false;
      this.stageDialog.show();
    }
    this.tutorialView.update(viewTutorial(this.tutorial, input, this.playMs), this.world, alpha, time, running);
  }

  /** 고른 것 중 건물을 지을 수 있는 유닛 (일꾼) */
  private builders(): number[] {
    return this.world.units.filter((u) => this.unitInput.selected.has(u.id) && u.hp > 0 && canBuild(u)).map((u) => u.id);
  }

  private tutorialInput(): TutorialInput {
    return {
      world: this.world,
      selectedIds: this.unitInput.selected,
      cameraTravelTiles: this.cameraTravelTiles,
    };
  }

  private trackCameraTravel(): void {
    const cam = this.cameras.main;
    const moved = Math.hypot(cam.scrollX - this.lastScroll.x, cam.scrollY - this.lastScroll.y);
    this.cameraTravelTiles += moved / TILE_SIZE;
    this.lastScroll = { x: cam.scrollX, y: cam.scrollY };
  }

  private layout(width: number, height: number): void {
    this.cameras.main.setSize(width, height);
    this.hudCamera.setSize(width, height);
    this.zoom.layout();
    this.hud.resize(width, height);
    this.cursor.resize(width, height);
    this.minimap.layout(this.hud.layout.minimap);
    this.pauseMenu.layout(width, height);
    this.stageDialog.layout(width, height);
    this.waveAlert.layout(width, height);
    this.enemyHud.layout(width, height);
    this.invaderHud.layout(width, height);
    this.resultDialog.layout(width, height);
  }
}
