import Phaser from 'phaser';
import { TILE_SIZE } from '../data/constants.ts';
import { FINALE, FINALES, type FinaleKind } from '../data/finale.ts';
import { finaleRadius, finaleSources, type FinaleState } from '../sim/finale.ts';
import type { Point } from '../sim/grid.ts';
import { elapsedSeconds, type World } from '../sim/world.ts';
import { DEPTH } from './palette.ts';
import { FONT, textStyle } from './ui/tokens.ts';
import { makeFixer } from './ui/widgets.ts';

/**
 * 생존형 끝 연출 화면 (sim/finale.ts, 12/27 사용자: 판마다 다르게).
 * 장치가 켜지는 동안 장치 자리가 빛나고 이름이 뜬다. 그 뒤 물결 앞머리가 칸을 따라 퍼진다:
 * 1 빛줄기 포격, 2 불길, 4 넘치는 물, 5 열파, 8 산사태, 9 보라 파동, 12 굴 무너짐. 안개 위에 그려 미니맵에도 보인다.
 */
export interface FinaleDraw {
  update(world: World, timeMs: number): void;
}

interface Look {
  /** 이름 글자 색 */
  readonly title: string;
  /** 장치가 켜질 때 빛 */
  readonly glow: number;
  /** 물결이 퍼지기 시작할 때 화면 효과 */
  readonly start: 'flash' | 'shake' | 'quake' | 'none';
}

const LOOKS: Readonly<Record<FinaleKind, Look>> = {
  beacon: { title: '#ffe58f', glow: 0xfff1b8, start: 'flash' },
  wildfire: { title: '#ff9c6e', glow: 0xff7a45, start: 'none' },
  sluice: { title: '#91caff', glow: 0x69b1ff, start: 'shake' },
  heatwave: { title: '#ffc069', glow: 0xffa940, start: 'flash' },
  rockslide: { title: '#ffd591', glow: 0xff4d4f, start: 'shake' },
  resonance: { title: '#d3adf7', glow: 0xb37feb, start: 'flash' },
  cavein: { title: '#d9d9d9', glow: 0xff4d4f, start: 'quake' },
  purge: { title: '#b5f5ec', glow: 0x87e8de, start: 'flash' },
};

const FLASH_RGB: Readonly<Record<FinaleKind, readonly [number, number, number]>> = {
  beacon: [255, 244, 214],
  wildfire: [255, 160, 90],
  sluice: [180, 220, 255],
  heatwave: [255, 200, 140],
  rockslide: [255, 210, 160],
  resonance: [220, 190, 255],
  cavein: [200, 200, 200],
  purge: [220, 255, 250],
};

/** 칸마다 정해진 0~1 값 (난수 대신, 깜박이지 않게) */
function hash(i: number): number {
  return (((i * 2654435761) >>> 0) % 1000) / 1000;
}

export function createFinaleDraw(scene: Phaser.Scene, minimapCamera: Phaser.Cameras.Scene2D.Camera): FinaleDraw {
  const g = scene.add.graphics().setDepth(DEPTH.fog + 2);
  const fix = makeFixer(minimapCamera);
  const title = fix(
    scene.add
      .text(0, 0, '', { ...textStyle(FONT.large * 1.5, '#ffffff'), fontStyle: 'bold' })
      .setOrigin(0.5)
      .setShadow(0, 2, '#000000', 8, true, true)
      .setVisible(false),
  );
  let shown: FinaleState | null = null;
  let glowPoints: Point[] = [];
  let started = false;

  const begin = (world: World, f: FinaleState): void => {
    shown = f;
    started = false;
    glowPoints = devicePoints(world, f.kind);
    title.setText(FINALES[f.kind].title).setColor(LOOKS[f.kind].title);
  };

  const startEffect = (kind: FinaleKind): void => {
    const cam = scene.cameras.main;
    const [r, gr, b] = FLASH_RGB[kind];
    const look = LOOKS[kind].start;
    if (look === 'flash') cam.flash(700, r, gr, b);
    if (look === 'shake') cam.shake(500, 0.006);
    if (look === 'quake') cam.shake(1400, 0.014);
  };

  return {
    update(world, timeMs) {
      g.clear();
      const f = world.finale;
      if (!f || world.outcome === 'defeat') {
        title.setVisible(false);
        shown = null;
        return;
      }
      if (shown !== f) begin(world, f);
      const now = elapsedSeconds(world);
      const since = now - f.startedAt;
      const r = finaleRadius(f, now);
      if (r > 0 && !started) {
        started = true;
        startEffect(f.kind);
      }
      // 이름: 켜지는 동안 떠오르고, 결과 창이 뜨면 사라진다
      const { width, height } = scene.scale;
      title
        .setPosition(width / 2, height * 0.24)
        .setAlpha(Math.min(1, since / 0.6))
        .setVisible(world.outcome === 'playing');
      drawGlow(g, f.kind, glowPoints, since, timeMs);
      if (r > 0) drawWave(g, world, f, r, timeMs);
    },
  };
}

/** 장치가 있는 자리 (켜질 때 빛나는 곳) */
function devicePoints(world: World, kind: FinaleKind): Point[] {
  const source = FINALES[kind].source;
  if (source === 'commandCenters' || source === 'warmth') {
    const keep = source === 'warmth' ? ['commandCenter', 'generator'] : ['commandCenter'];
    const found = world.buildings
      .filter((b) => b.owner === 'player' && b.complete && b.hp > 0 && keep.includes(b.kind))
      .map((b) => ({ x: b.x + b.width / 2 - 0.5, y: b.y + b.height / 2 - 0.5 }));
    if (found.length > 0) return found;
  }
  if (source === 'crystals') return world.map.features.crystals.map((c) => ({ x: c.x + 0.5, y: c.y + 0.5 }));
  if (source === 'water') return [];
  return finaleSources(world, source);
}

/** 켜지는 동안: 장치 자리가 고동치며 빛나고, 신호탑은 하늘로 빛기둥, 폭약은 붉은 불이 깜박임 */
function drawGlow(g: Phaser.GameObjects.Graphics, kind: FinaleKind, points: readonly Point[], since: number, timeMs: number): void {
  const T = TILE_SIZE;
  const fade = since < FINALE.chargeSeconds ? 1 : Math.max(0, 1 - (since - FINALE.chargeSeconds) / 1.5);
  if (fade <= 0) return;
  const look = LOOKS[kind];
  const pulse = 0.55 + 0.45 * Math.abs(Math.sin(timeMs / 140));
  const grow = Math.min(1, since / FINALE.chargeSeconds);
  for (const p of points) {
    const cx = (p.x + 0.5) * T;
    const cy = (p.y + 0.5) * T;
    if (kind === 'rockslide' || kind === 'cavein') {
      g.fillStyle(look.glow, pulse * fade);
      g.fillCircle(cx, cy, 5);
      continue;
    }
    if (kind === 'wildfire') {
      g.fillStyle(0xff7a45, 0.6 * pulse * fade);
      g.fillTriangle(cx - 8, cy + 6, cx + 8, cy + 6, cx, cy - 10 - 8 * pulse);
      continue;
    }
    g.fillStyle(look.glow, 0.25 * pulse * fade);
    g.fillCircle(cx, cy, T * (1 + grow * 1.5));
    g.fillStyle(look.glow, 0.5 * fade);
    g.fillCircle(cx, cy, T * 0.6);
    if (kind === 'beacon') {
      // 하늘로 솟는 빛기둥
      const h = T * 8 * grow;
      g.fillStyle(0xfff1b8, 0.25 * fade);
      g.fillRect(cx - 14, cy - h, 28, h);
      g.fillStyle(0xffffff, 0.6 * fade);
      g.fillRect(cx - 4, cy - h, 8, h);
    }
  }
}

/** 물결: 앞머리(두께 FINALE.band)와 지나간 자리를 판마다 다르게 */
function drawWave(g: Phaser.GameObjects.Graphics, world: World, f: FinaleState, r: number, timeMs: number): void {
  const T = TILE_SIZE;
  const { width, height } = world.map.grid;
  const t = timeMs / 1000;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const behind = r - f.field[i]!;
      if (behind < 0) continue;
      const front = behind < FINALE.band ? 1 - behind / FINALE.band : 0;
      const px = x * T;
      const py = y * T;
      const h = hash(i);
      switch (f.kind) {
        case 'beacon':
          if (front <= 0) break;
          g.fillStyle(0xffe58f, 0.3 * front);
          g.fillRect(px, py, T, T);
          if (h < 0.16) {
            // 하늘에서 내리꽂는 빛줄기
            g.fillStyle(0xfff1b8, 0.35 * front);
            g.fillRect(px + T / 2 - 9, py - T * 6, 18, T * 6.5);
            g.fillStyle(0xffffff, 0.8 * front);
            g.fillRect(px + T / 2 - 3, py - T * 6, 6, T * 6.5);
            g.fillCircle(px + T / 2, py + T / 2, 10 * front + 4);
          }
          break;
        case 'wildfire': {
          g.fillStyle(0x140c08, Math.min(0.4, behind * 0.12));
          g.fillRect(px, py, T, T);
          if (front > 0) {
            g.fillStyle(0xff4d1a, 0.5 * front);
            g.fillRect(px, py, T, T);
            const flick = 0.6 + 0.4 * Math.sin(t * 12 + i);
            const top = py + T * 0.2 - T * 0.9 * flick * front;
            g.fillStyle(0xff7a45, 0.85 * front);
            g.fillTriangle(px + 4, py + T, px + T - 4, py + T, px + T / 2 + (h - 0.5) * 12, top);
            g.fillStyle(0xffd666, 0.8 * front);
            g.fillTriangle(px + 14, py + T, px + T - 14, py + T, px + T / 2, top + T * 0.35);
          } else if (h < 0.12 && behind < FINALE.band * 4) {
            g.fillStyle(0xff4d1a, 0.4 + 0.3 * Math.sin(t * 6 + i)); // 남은 불씨
            g.fillCircle(px + h * T * 6, py + T / 2, 3);
          }
          break;
        }
        case 'sluice':
          g.fillStyle(0x1f4f8f, 0.55);
          g.fillRect(px, py, T, T);
          if (front > 0) {
            g.fillStyle(0xe6f4ff, 0.65 * front);
            g.fillRect(px, py, T, T);
          } else if (h < 0.3) {
            const off = ((t * 30 + y * 7) % T) - T / 2;
            g.lineStyle(2, 0x8fc7ff, 0.5);
            g.lineBetween(px + T / 2 + off - 8, py + T / 2, px + T / 2 + off + 8, py + T / 2);
          }
          break;
        case 'heatwave': {
          const heat = Math.max(0, 1 - behind / (FINALE.band * 5));
          g.fillStyle(0xff9c6e, 0.2 * heat);
          g.fillRect(px, py, T, T);
          if (front > 0) {
            g.fillStyle(0xfff1b8, 0.5 * front);
            g.fillRect(px, py, T, T);
          }
          break;
        }
        case 'rockslide':
        case 'cavein': {
          const cave = f.kind === 'cavein';
          g.fillStyle(cave ? 0x262626 : 0x3d2b1f, Math.min(cave ? 0.45 : 0.3, behind * 0.1));
          g.fillRect(px, py, T, T);
          if (front > 0) {
            // 솟는 먼지 뭉치 (칸마다 자리·크기를 달리해 네모가 안 보이게)
            g.fillStyle(cave ? 0x8c8c8c : 0x8c6a4a, 0.45 * front);
            g.fillCircle(px + T * (0.2 + h * 0.6), py + T * (0.3 + hash(i + 7) * 0.4), T * (0.55 + h * 0.5) * (1.3 - front * 0.3));
            if (h < 0.4) {
              // 떨어지는 바위
              const fall = (1 - front) * T * 1.5;
              g.fillStyle(cave ? 0x434343 : 0x5c4033, 0.95);
              g.fillCircle(px + h * T * 2.2 + 6, py - T + fall, 12 + h * 22);
            }
          } else if (h < 0.25) {
            g.fillStyle(cave ? 0x434343 : 0x5c4033, 0.85); // 쌓인 돌
            g.fillCircle(px + h * T * 3.5, py + T / 2, 10 + h * 24);
          }
          break;
        }
        case 'resonance': {
          const frost = Math.max(0, 1 - behind / (FINALE.band * 6));
          g.fillStyle(0xadc6ff, 0.22 * frost);
          g.fillRect(px, py, T, T);
          if (front > 0) {
            g.fillStyle(0xb37feb, 0.45 * front);
            g.fillRect(px, py, T, T);
          }
          if (h < 0.15 && frost > 0) {
            // 얼음 조각
            g.fillStyle(0xd6f4ff, 0.85 * frost);
            const cx = px + h * T * 6;
            g.fillTriangle(cx - 5, py + T * 0.7, cx + 5, py + T * 0.7, cx, py + T * 0.15);
          }
          break;
        }
        case 'purge': {
          // 침략 모드 패배: 정화 장치의 푸른 흰빛이 퍼지고 지나간 자리는 하얗게 바랜다
          g.fillStyle(0xe6fffb, Math.min(0.35, behind * 0.08));
          g.fillRect(px, py, T, T);
          if (front > 0) {
            g.fillStyle(0x87e8de, 0.55 * front);
            g.fillRect(px, py, T, T);
            if (h < 0.2) {
              g.fillStyle(0xffffff, 0.8 * front);
              g.fillCircle(px + h * T * 5, py + T / 2, 4 + 8 * front);
            }
          }
          break;
        }
      }
    }
  }
}
