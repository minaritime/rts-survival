import Phaser from 'phaser';
import { TILE_SIZE } from '../data/constants.ts';
import { isBuildingExplored, isExploredAt, isVisibleAt } from '../sim/vision.ts';
import { waveWarning } from '../sim/systems/waves.ts';
import { elapsedSeconds, type World } from '../sim/world.ts';
import type { ScreenPoint } from './coords.ts';
import { PALETTE } from './palette.ts';
import { MINIMAP_SIZE } from './ui/layout.ts';

/** 미니맵 한 칸의 크기 (픽셀). 64x48 보다 큰 지도(침략 80x60)는 미니맵 자리(MINIMAP_SIZE)에 맞게 줄인다 */
const MINIMAP_TILE = 3;
const MARGIN = 12;

export interface Minimap {
  readonly camera: Phaser.Cameras.Scene2D.Camera;
  /** 화면 좌표가 미니맵 위인지. 지도 클릭 처리는 미니맵 위 클릭을 무시해야 한다 */
  contains(point: ScreenPoint): boolean;
  /**
   * 주 카메라가 보는 범위 사각형 + 점 표시(내 유닛 초록, 내 건물 파랑, 괴물 빨강).
   * 공격이 30초 안에 오면 그 방향 입구가 깜박인다
   */
  update(world: World, timeMs: number): void;
  /** 화면 좌표 → 그 미니맵 자리의 지도 픽셀 */
  toWorld(point: ScreenPoint): ScreenPoint;
  /** 미니맵에 고리를 잠깐 그린다 (지도 픽셀 좌표). order = 명령한 자리, notice = 완료 알림 (더 크고 오래) */
  ring(x: number, y: number, color: number, kind: RingKind): void;
  /** HUD 배치(ui/layout.ts)가 정한 자리로 옮긴다 */
  layout(at: { readonly x: number; readonly y: number }): void;
}

export type RingKind = 'order' | 'notice';

/** 고리: 사라지기까지 밀리초, 가장 큰 반지름 (미니맵 픽셀), 되풀이 횟수 */
const RINGS: Readonly<Record<RingKind, { ms: number; radius: number; waves: number }>> = {
  order: { ms: 700, radius: 7, waves: 1 },
  notice: { ms: 2400, radius: 12, waves: 3 },
};

interface Ring {
  readonly x: number;
  readonly y: number;
  readonly color: number;
  readonly kind: RingKind;
  readonly bornMs: number;
}

/**
 * cursorAt: 지금 커서의 화면 좌표 (마우스를 가둔 동안은 게임이 그리는 커서, cursor.ts)
 * isActive: 일시정지 중이면 false (그동안 클릭은 무시)
 * isTargeting: 공격할 곳을 고르는 중이면 true (그때 왼쪽 클릭은 화면 이동이 아니라 명령, unitInput.ts)
 */
export function createMinimap(
  scene: Phaser.Scene,
  worldWidth: number,
  worldHeight: number,
  tilesWide: number,
  tilesHigh: number,
  cursorAt: () => ScreenPoint,
  isActive: () => boolean,
  isTargeting: () => boolean,
): Minimap {
  const tilePx = Math.min(MINIMAP_TILE, MINIMAP_SIZE.width / tilesWide, MINIMAP_SIZE.height / tilesHigh);
  const width = Math.round(tilesWide * tilePx);
  const height = Math.round(tilesHigh * tilePx);
  const zoom = width / worldWidth;

  const camera = scene.cameras
    .add(MARGIN, scene.scale.height - height - MARGIN, width, height)
    .setZoom(zoom)
    .setName('minimap')
    .setBackgroundColor(PALETTE.minimapBg);
  camera.centerOn(worldWidth / 2, worldHeight / 2);

  // 미니맵에만 보이는 "지금 보는 범위" 사각형
  const frame = scene.add.graphics();
  scene.cameras.main.ignore(frame);
  // 점 표시: 미니맵에서는 그림이 너무 작아 안 보이므로 색 점을 따로 찍는다
  const dots = scene.add.graphics().setDepth(1e6);
  scene.cameras.main.ignore(dots);
  const T = TILE_SIZE;
  const drawDots = (world: World, timeMs: number): void => {
    dots.clear();
    const warning = waveWarning(world, elapsedSeconds(world));
    if (warning) {
      dots.fillStyle(0xff4d4f, 0.4 + 0.6 * Math.abs(Math.sin(timeMs / 250)));
      for (const g of warning.directions.flatMap((d) => world.map.features.entrances[d])) dots.fillRect((g.x - 1) * T, (g.y - 1) * T, 3 * T, 3 * T);
    }
    // 가스 분출구 (정제소가 서면 건물 색이 덮음)
    dots.fillStyle(0x36cfc9, 1);
    for (const g of world.map.features.geysers) if (isExploredAt(world, g.x, g.y)) dots.fillRect(g.x * T, g.y * T, 2 * T, 2 * T);
    // 결정 광맥 (보라)
    dots.fillStyle(0xb37feb, 1);
    for (const g of world.map.features.crystals) if (isExploredAt(world, g.x, g.y)) dots.fillRect(g.x * T, g.y * T, 2 * T, 2 * T);
    for (const b of world.buildings) {
      if (b.owner === 'enemy' && !isBuildingExplored(world, b)) continue;
      dots.fillStyle(b.owner === 'enemy' ? 0xcf1322 : 0x4096ff, 1);
      dots.fillRect(b.x * T, b.y * T, b.width * T, b.height * T);
    }
    for (const u of world.units) {
      if (u.hp <= 0 || (u.owner === 'enemy' && !isVisibleAt(world, u.x, u.y))) continue;
      dots.fillStyle(u.owner === 'enemy' ? 0xff7875 : 0x52c41a, 1);
      dots.fillRect((u.x - 0.6) * T, (u.y - 0.6) * T, 1.7 * T, 1.7 * T);
    }
    for (const c of world.creatures) {
      // 들짐승(침략 모드)은 괴물이 아니라 사냥감이라 옅은 황토색
      dots.fillStyle(c.herd !== null ? 0xd4b483 : 0xff4d4f, 1);
      if (c.hp > 0 && isVisibleAt(world, c.x, c.y)) dots.fillRect((c.x - 0.6) * T, (c.y - 0.6) * T, 1.7 * T, 1.7 * T);
    }
  };

  let rings: Ring[] = [];
  const drawRings = (): void => {
    const now = performance.now();
    rings = rings.filter((r) => now - r.bornMs < RINGS[r.kind].ms);
    for (const r of rings) {
      const spec = RINGS[r.kind];
      const t = (((now - r.bornMs) / spec.ms) * spec.waves) % 1;
      // 명령은 줄어들고(그리로 모임), 알림은 퍼진다
      const radius = (r.kind === 'order' ? spec.radius * (1 - t) + 1 : spec.radius * t + 2) / zoom;
      dots.lineStyle(2 / zoom, r.color, 1 - t * 0.7);
      dots.strokeCircle(r.x, r.y, radius);
    }
  };

  const isOnMinimap = (p: ScreenPoint): boolean =>
    p.x >= camera.x && p.x <= camera.x + width && p.y >= camera.y && p.y <= camera.y + height;

  const moveMainCameraTo = (p: ScreenPoint): void => {
    const target = camera.getWorldPoint(p.x, p.y);
    scene.cameras.main.centerOn(target.x, target.y);
  };

  // 왼쪽 버튼으로 미니맵 위에서 누르기 시작한 경우에만 끌어서 이동.
  // 지도에서 시작한 끌기(선택 상자)가 미니맵으로 들어와도 화면이 움직이지 않게.
  let dragging = false;
  scene.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
    const at = cursorAt();
    if (!isActive() || isTargeting() || !pointer.leftButtonDown() || !isOnMinimap(at)) return;
    dragging = true;
    moveMainCameraTo(at);
  });
  scene.input.on('pointerup', () => {
    dragging = false;
  });

  return {
    camera,
    contains: isOnMinimap,
    toWorld: (p) => {
      const w = camera.getWorldPoint(p.x, p.y);
      return { x: w.x, y: w.y };
    },
    ring(x, y, color, kind) {
      // 명령 자리는 마지막 것 하나만
      rings = [...rings.filter((r) => kind === 'notice' || r.kind !== 'order'), { x, y, color, kind, bornMs: performance.now() }];
    },
    update(world, timeMs) {
      drawDots(world, timeMs);
      drawRings();
      // 끄는 중이면 커서를 따라간다 (마우스를 가둔 동안은 pointermove 위치가 안 바뀌어서 매 프레임 확인)
      const at = cursorAt();
      if (dragging && isActive() && isOnMinimap(at)) moveMainCameraTo(at);
      const view = scene.cameras.main.worldView;
      frame.clear();
      frame.lineStyle(2 / zoom, PALETTE.minimapFrame, 1);
      frame.strokeRect(view.x, view.y, view.width, view.height);
    },
    layout(at) {
      camera.setPosition(at.x, at.y);
    },
  };
}
