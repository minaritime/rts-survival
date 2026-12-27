import Phaser from 'phaser';
import { TILE_SIZE } from '../data/constants.ts';
import { METEOR } from '../data/environment.ts';
import { gateClusters } from './gateClusters.ts';
import type { Point } from '../sim/grid.ts';
import { hasMoreWaves, waveProgress, waveWarning } from '../sim/systems/waves.ts';
import { nextNightChange, nightWarning } from '../sim/night.ts';
import { floodWarning, nextFloodChange } from '../sim/flood.ts';
import { coldWarning, nextColdChange } from '../sim/cold.ts';
import { nextStormChange, stormWarning } from '../sim/storm.ts';
import { droughtWarning, nextDroughtChange } from '../sim/drought.ts';
import { meteorWarning, nextMeteorAt } from '../sim/meteor.ts';
import { isVisibleAt } from '../sim/vision.ts';
import { elapsedSeconds, formatClock, isPrey, type World } from '../sim/world.ts';
import { iconKey } from './assets.ts';
import { DEPTH } from './palette.ts';
import { BOTTOM_PANEL_HEIGHT, TOP_BAR_HEIGHT } from './ui/layout.ts';
import { COLOR, FONT, textStyle } from './ui/tokens.ts';
import { makeFixer } from './ui/widgets.ts';

/**
 * 괴물 공격 알림 (사용자 요청 11/25: 문장 대신 지도에 표현).
 * - 공격 30초 전부터 나올 때까지: 그 입구 칸을 빨갛게 깜박이고 안쪽을 가리키는 화살표 + 남은 초.
 *   입구가 화면 밖이면 화면 가장자리에 빨간 화살표.
 * - 위 가운데(글 없이): 모래시계 + 버틸 시간, 괴물 그림 + 다음 공격까지 시간(막대). 공격 중이면 괴물 수.
 * 공격이 꺼진 판(튜토리얼)에서는 아무것도 안 보인다.
 */
export interface WaveAlert {
  update(world: World, timeMs: number): void;
  layout(width: number, height: number): void;
}

const RED = 0xff4d4f;
/** 한꺼번에 공격이 오는 방향 수의 최대 (북·동·서) */
const MAX_WAYS = 3;
const BAR = { width: 120, height: 5 } as const;
const ROW_Y = TOP_BAR_HEIGHT + 8;
/** 섬멸형 위 가운데 적 기지 칸(enemyHud)의 오른쪽 끝 (가운데에서 픽셀) */
const ENEMY_HUD_RIGHT = 110;


/** 입구 칸들에서 괴물이 나오는 방향들 (한 칸 단위). 지도 안쪽 둥지(11맵 분화구)는 남북 두 쪽 */
function inwardOf(world: World, gates: readonly Point[]): Point[] {
  const g = gates[0]!;
  const { width, height } = world.map.grid;
  if (g.y === 0) return [{ x: 0, y: 1 }];
  if (g.y === height - 1) return [{ x: 0, y: -1 }];
  if (g.x === 0) return [{ x: 1, y: 0 }];
  if (g.x === width - 1) return [{ x: -1, y: 0 }];
  return [
    { x: 0, y: 1 },
    { x: 0, y: -1 },
  ];
}

export function createWaveAlert(scene: Phaser.Scene, minimapCamera: Phaser.Cameras.Scene2D.Camera): WaveAlert {
  const main = scene.cameras.main;
  // 지도 위 표시 (미니맵은 minimap.ts 가 따로 깜박임)
  const onMap = scene.add.graphics().setDepth(DEPTH.topOverlay);
  minimapCamera.ignore(onMap);
  // 한꺼번에 오는 방향마다 하나씩
  const countdowns = Array.from({ length: MAX_WAYS }, () =>
    scene.add
      .text(0, 0, '', { ...textStyle(FONT.large * 1.4, '#ff4d4f'), fontStyle: 'bold', stroke: '#000000', strokeThickness: 5 })
      .setOrigin(0.5)
      .setDepth(DEPTH.topOverlay + 1)
      .setVisible(false),
  );
  minimapCamera.ignore(countdowns);

  // 화면에 붙는 것: 가장자리 화살표, 위 가운데 줄
  const fix = makeFixer(minimapCamera, DEPTH.hud + 1);
  const edge = fix(scene.add.graphics());
  const top = fix(scene.add.graphics());
  const style = { ...textStyle(FONT.number, COLOR.text), fontStyle: 'bold', stroke: '#000000', strokeThickness: 4 };
  const surviveText = fix(scene.add.text(0, ROW_Y, '', style).setOrigin(0, 0));
  const monsterIcon = fix(scene.add.image(0, ROW_Y + 11, iconKey('swarm')).setDisplaySize(26, 26));
  const waveText = fix(scene.add.text(0, ROW_Y, '', style).setOrigin(0, 0));
  const nightText = fix(scene.add.text(0, ROW_Y, '', style).setOrigin(0, 0));
  const floodText = fix(scene.add.text(0, ROW_Y, '', style).setOrigin(0, 0));
  const coldText = fix(scene.add.text(0, ROW_Y, '', style).setOrigin(0, 0));
  const stormText = fix(scene.add.text(0, ROW_Y, '', style).setOrigin(0, 0));
  const droughtText = fix(scene.add.text(0, ROW_Y, '', style).setOrigin(0, 0));
  const meteorText = fix(scene.add.text(0, ROW_Y, '', style).setOrigin(0, 0));
  let width = scene.scale.width;
  let height = scene.scale.height;

  const hideAll = (): void => {
    for (const o of [...countdowns, surviveText, monsterIcon, waveText, nightText, floodText, coldText, stormText, droughtText, meteorText]) o.setVisible(false);
  };

  /** 불꼬리를 단 운석 (운석 무리까지) */
  const drawMeteor = (x: number, y: number, alpha: number): void => {
    top.fillStyle(0x000000, 0.6 * alpha);
    top.fillCircle(x + 14, y + 14, 8);
    top.fillStyle(0xff7a45, alpha);
    top.fillTriangle(x + 1, y + 1, x + 14, y + 9, x + 9, y + 15);
    top.fillStyle(0x8c6e5a, alpha);
    top.fillCircle(x + 14, y + 14, 6.5);
    top.fillStyle(0xffc069, alpha);
    top.fillCircle(x + 12, y + 12, 2);
  };

  /** 물결 세 줄 (물 차오름). full 이면 진하게 (잠긴 동안) */
  const drawWaves = (x: number, y: number, full: boolean, alpha: number): void => {
    top.lineStyle(5, 0x000000, 0.7 * alpha);
    for (let i = 0; i < 3; i++) waveLine(x, y + 4 + i * 6);
    top.lineStyle(2.5, full ? 0x69b1ff : 0xbfbfbf, alpha);
    for (let i = 0; i < 3; i++) waveLine(x, y + 4 + i * 6);
  };
  const waveLine = (x: number, y: number): void => {
    top.beginPath();
    top.moveTo(x, y);
    for (let s = 1; s <= 8; s++) top.lineTo(x + s * 2.5, y + Math.sin((s / 8) * Math.PI * 2) * 2);
    top.strokePath();
  };

  /** 눈송이 (혹한): 가지 여섯 + 끝의 작은 갈래. 혹한 중이면 푸른 흰빛 */
  const drawSnowflake = (cx: number, cy: number, active: boolean, alpha: number): void => {
    const arms = (width: number, color: number, a: number): void => {
      top.lineStyle(width, color, a);
      for (let i = 0; i < 6; i++) {
        const t = (i / 6) * Math.PI * 2;
        const ex = cx + Math.cos(t) * 10;
        const ey = cy + Math.sin(t) * 10;
        top.lineBetween(cx, cy, ex, ey);
        const bx = cx + Math.cos(t) * 6;
        const by = cy + Math.sin(t) * 6;
        for (const s of [-1, 1]) top.lineBetween(bx, by, bx + Math.cos(t + s * 0.8) * 3.5, by + Math.sin(t + s * 0.8) * 3.5);
      }
    };
    arms(4.5, 0x000000, 0.7 * alpha);
    arms(2, active ? 0x91caff : 0xbfbfbf, alpha);
  };

  /** 바람 세 줄기 (폭풍): 끝이 말린 가로 줄. 폭풍 중이면 모래빛 */
  const drawGust = (x: number, y: number, active: boolean, alpha: number): void => {
    const gusts = (lineWidth: number, color: number, a: number): void => {
      top.lineStyle(lineWidth, color, a);
      for (const [dy, len] of [[3, 18], [10, 22], [17, 14]] as const) {
        top.beginPath();
        top.moveTo(x, y + dy);
        top.lineTo(x + len - 4, y + dy);
        top.arc(x + len - 4, y + dy - 3, 3, Math.PI / 2, -Math.PI / 2, true);
        top.strokePath();
      }
    };
    gusts(5, 0x000000, 0.7 * alpha);
    gusts(2.5, active ? 0xd4b106 : 0xbfbfbf, alpha);
  };

  /** 가스 방울 (가뭄). 가뭄 중이면 마른 갈색에 금이 간다 */
  const drawDrop = (x: number, y: number, dry: boolean, alpha: number): void => {
    const cx = x + 11;
    const drop = (color: number, a: number, grow: number): void => {
      top.fillStyle(color, a);
      top.fillTriangle(cx, y - grow, cx - 7 - grow, y + 12, cx + 7 + grow, y + 12);
      top.fillCircle(cx, y + 14, 7 + grow);
    };
    drop(0x000000, 0.7 * alpha, 2);
    drop(dry ? 0x8c5a2b : 0x52c41a, alpha, 0);
    if (!dry) return;
    top.lineStyle(2, 0x2b1a0c, alpha);
    top.beginPath();
    top.moveTo(cx, y + 4);
    top.lineTo(cx - 3, y + 11);
    top.lineTo(cx + 2, y + 15);
    top.lineTo(cx - 1, y + 20);
    top.strokePath();
  };

  /** 모래시계 (글 대신) */
  const drawHourglass = (x: number, y: number, color: number): void => {
    top.fillStyle(color, 1);
    top.fillTriangle(x, y, x + 14, y, x + 7, y + 10);
    top.fillTriangle(x, y + 20, x + 14, y + 20, x + 7, y + 10);
    top.lineStyle(2, 0x000000, 0.8);
    top.strokeTriangle(x, y, x + 14, y, x + 7, y + 10);
    top.strokeTriangle(x, y + 20, x + 14, y + 20, x + 7, y + 10);
  };

  /** 해 (낮): 노란 원 + 짧은 빛살 여덟 */
  const drawSun = (cx: number, cy: number, alpha: number): void => {
    top.fillStyle(0xffd666, alpha);
    top.fillCircle(cx, cy, 6);
    top.lineStyle(2, 0xffd666, alpha);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      top.lineBetween(cx + Math.cos(a) * 8, cy + Math.sin(a) * 8, cx + Math.cos(a) * 11, cy + Math.sin(a) * 11);
    }
  };

  /** 달 (밤): 푸른 흰 원에서 한쪽을 어두운 원으로 가린 초승달 */
  const drawMoon = (cx: number, cy: number, alpha: number): void => {
    top.fillStyle(0xd6e4ff, alpha);
    top.fillCircle(cx, cy, 10);
    top.fillStyle(0x10141c, 1);
    top.fillCircle(cx + 5, cy - 3, 8.5);
  };

  /** 한 방향의 입구 표시: 떨어진 입구(12맵 북쪽 수직갱 둘)는 따로 그리고 남은 초는 첫 입구에만 */
  const drawGateAlert = (world: World, gates: readonly Point[], countdown: Phaser.GameObjects.Text, secondsLeft: number, timeMs: number): void => {
    gateClusters(gates).forEach((cluster, i) => drawGateCluster(world, cluster, i === 0 ? countdown : null, secondsLeft, timeMs));
  };

  /** 붙은 입구 칸 한 덩이 표시 + 화면 밖이면 가장자리 화살표 */
  const drawGateCluster = (world: World, gates: readonly Point[], countdown: Phaser.GameObjects.Text | null, secondsLeft: number, timeMs: number): void => {
    const pulse = 0.45 + 0.55 * Math.abs(Math.sin(timeMs / 220));
    const T = TILE_SIZE;
    const xs = gates.map((g) => g.x);
    const ys = gates.map((g) => g.y);
    const x0 = Math.min(...xs) * T;
    const y0 = Math.min(...ys) * T;
    const x1 = (Math.max(...xs) + 1) * T;
    const y1 = (Math.max(...ys) + 1) * T;
    onMap.fillStyle(RED, 0.35 * pulse);
    onMap.fillRect(x0 - T, y0 - T, x1 - x0 + 2 * T, y1 - y0 + 2 * T);
    onMap.lineStyle(4, RED, pulse);
    onMap.strokeRect(x0 - T, y0 - T, x1 - x0 + 2 * T, y1 - y0 + 2 * T);
    // 안쪽을 가리키는 꺾쇠 셋 (괴물이 들어올 방향)
    const ways = inwardOf(world, gates);
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    for (const inward of ways) {
      const side = { x: -inward.y, y: inward.x };
      for (let i = 1; i <= 3; i++) {
        const d = T * (1.2 + i * 0.9) + ((timeMs / 12) % (T * 0.9));
        const px = cx + inward.x * d;
        const py = cy + inward.y * d;
        const w = T * 0.9;
        onMap.lineStyle(5, RED, pulse * (1 - i * 0.2));
        onMap.lineBetween(px - side.x * w - inward.x * 18, py - side.y * w - inward.y * 18, px, py);
        onMap.lineBetween(px + side.x * w - inward.x * 18, py + side.y * w - inward.y * 18, px, py);
      }
    }
    // 가장자리 입구는 안쪽에, 지도 안 둥지는 둥지 위에 남은 초
    const away = ways.length === 1 ? ways[0]! : { x: 0, y: 0 };
    countdown
      ?.setText(String(Math.ceil(secondsLeft)))
      .setPosition(cx + away.x * T * 5.5, cy + away.y * T * 5.5)
      .setAlpha(pulse)
      .setScale(1 / main.zoom) // 멀리서 봐도 읽히게
      .setVisible(true);

    // 화면 밖이면 가장자리 화살표 (위 줄·아래 판을 피한 안쪽 사각형에서)
    const view = main.worldView;
    if (Phaser.Geom.Rectangle.Contains(view, cx, cy)) return;
    const sx = (cx - view.x) * main.zoom;
    const sy = (cy - view.y) * main.zoom;
    const midX = width / 2;
    const midY = (TOP_BAR_HEIGHT + height - BOTTOM_PANEL_HEIGHT) / 2;
    const dx = sx - midX;
    const dy = sy - midY;
    const halfW = width / 2 - 30;
    const halfH = (height - BOTTOM_PANEL_HEIGHT - TOP_BAR_HEIGHT) / 2 - 30;
    const k = Math.min(halfW / Math.abs(dx || 1e-6), halfH / Math.abs(dy || 1e-6));
    const ax = midX + dx * k;
    const ay = midY + dy * k;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    edge.fillStyle(RED, pulse);
    edge.fillTriangle(ax + ux * 22, ay + uy * 22, ax - uy * 16 - ux * 8, ay + ux * 16 - uy * 8, ax + uy * 16 - ux * 8, ay - ux * 16 - uy * 8);
    edge.lineStyle(2, 0x000000, 0.9);
    edge.strokeTriangle(ax + ux * 22, ay + uy * 22, ax - uy * 16 - ux * 8, ay + ux * 16 - uy * 8, ax + uy * 16 - ux * 8, ay - ux * 16 - uy * 8);
  };

  return {
    update(world, timeMs) {
      onMap.clear();
      edge.clear();
      top.clear();
      hideAll();
      const w = world.waves;
      if (world.outcome !== 'playing') return;
      // 공격이 없는 판(섬멸형)에도 환경 위협은 보인다
      const wavesOn = w.enabled && w.retreatAt === null;
      if (!wavesOn && w.retreatAt !== null) return;
      const now = elapsedSeconds(world);
      const nightSoon = nightWarning(world, now);
      const night = world.night ? { active: world.night.active, left: nextNightChange(now).at - now } : null;
      const floodSoon = floodWarning(world, now);
      const flood = world.flood ? { active: world.flood.active, left: nextFloodChange(now).at - now } : null;
      const coldSoon = coldWarning(world, now);
      const cold = world.cold ? { active: world.cold.active, left: nextColdChange(now).at - now } : null;
      const stormSoon = stormWarning(world, now);
      const storm = world.storm ? { active: world.storm.active, left: nextStormChange(now).at - now } : null;
      const droughtSoon = droughtWarning(world, now);
      const drought = world.drought ? { active: world.drought.active, left: nextDroughtChange(now).at - now } : null;
      const meteorSoon = meteorWarning(world, now);
      const meteorAt = nextMeteorAt(world);
      const meteor = meteorAt !== null ? { left: meteorAt - now, falling: (meteorSoon ?? Infinity) <= METEOR.warnSeconds } : null;

      const warning = wavesOn ? waveWarning(world, now) : null;
      warning?.directions.forEach((d, i) => {
        const gates = world.map.features.entrances[d];
        if (gates.length > 0) drawGateAlert(world, gates, countdowns[i]!, warning.secondsLeft, timeMs);
      });

      // 위 가운데: [모래시계 남은 생존 시간]  [괴물 다음 공격까지 / 공격 중 괴물 수]
      // 혼합형은 괴물이 적 기지도 치므로 내가 볼 수 있는 괴물만 센다 (안개 속 싸움을 알려 주지 않게)
      const mixed = isPrey(world, 'enemy');
      const alive = world.creatures.filter(
        (c) => c.hp > 0 && !c.retreating && (!mixed || isVisibleAt(world, Math.round(c.x), Math.round(c.y))),
      ).length;
      const more = wavesOn && hasMoreWaves(world);
      const survive = wavesOn && w.surviveSeconds !== null ? formatClock(Math.ceil(w.surviveSeconds - now)) : null;
      const waveLabel = !wavesOn ? null : alive > 0 ? `${alive}` : more ? formatClock(Math.ceil(w.nextAt - now)) : null;
      const blocks: number[] = [];
      if (survive !== null) blocks.push(22 + 58);
      if (night) blocks.push(26 + 58);
      if (flood) blocks.push(26 + 58);
      if (cold) blocks.push(26 + 58);
      if (storm) blocks.push(26 + 58);
      if (drought) blocks.push(26 + 58);
      if (meteor) blocks.push(26 + 58);
      if (waveLabel !== null) blocks.push(32 + 58);
      const total = blocks.reduce((a, b) => a + b, 0) + (blocks.length - 1) * 24;
      // 섬멸형은 가운데에 적 기지 칸(enemyHud)이 있어 그 오른쪽에 둔다
      let x = world.objective === 'annihilate' ? width / 2 + ENEMY_HUD_RIGHT : width / 2 - total / 2;
      if (survive !== null) {
        drawHourglass(x, ROW_Y + 1, 0xd9d9d9);
        surviveText.setText(survive).setColor(COLOR.text).setPosition(x + 22, ROW_Y).setVisible(true);
        x += 22 + 58 + 24;
      }
      if (night) {
        // 해/달 + 낮·밤이 바뀌기까지. 밤이 30초 안에 오면 깜박임
        const pulse = nightSoon !== null ? 0.45 + 0.55 * Math.abs(Math.sin(timeMs / 220)) : 1;
        if (night.active) drawMoon(x + 11, ROW_Y + 11, 1);
        else drawSun(x + 11, ROW_Y + 11, pulse);
        nightText
          .setText(formatClock(Math.ceil(night.left)))
          .setColor(night.active ? '#adc6ff' : nightSoon !== null ? COLOR.warning : COLOR.text)
          .setAlpha(pulse)
          .setPosition(x + 26, ROW_Y)
          .setVisible(true);
        x += 26 + 58 + 24;
      }
      if (flood) {
        // 물결 + 잠기거나 빠지기까지. 30초 안에 잠기면 깜박임
        const pulse = floodSoon !== null ? 0.45 + 0.55 * Math.abs(Math.sin(timeMs / 220)) : 1;
        drawWaves(x + 1, ROW_Y + 1, flood.active, pulse);
        floodText
          .setText(formatClock(Math.ceil(flood.left)))
          .setColor(flood.active ? '#69b1ff' : floodSoon !== null ? COLOR.warning : COLOR.text)
          .setAlpha(pulse)
          .setPosition(x + 26, ROW_Y)
          .setVisible(true);
        x += 26 + 58 + 24;
      }
      if (cold) {
        // 눈송이 + 혹한이 오거나 끝나기까지. 30초 안에 오면 깜박임
        const pulse = coldSoon !== null ? 0.45 + 0.55 * Math.abs(Math.sin(timeMs / 220)) : 1;
        drawSnowflake(x + 11, ROW_Y + 11, cold.active, pulse);
        coldText
          .setText(formatClock(Math.ceil(cold.left)))
          .setColor(cold.active ? '#91caff' : coldSoon !== null ? COLOR.warning : COLOR.text)
          .setAlpha(pulse)
          .setPosition(x + 26, ROW_Y)
          .setVisible(true);
        x += 26 + 58 + 24;
      }
      if (storm) {
        // 바람 + 폭풍이 오거나 그치기까지. 30초 안에 오면 깜박임
        const pulse = stormSoon !== null ? 0.45 + 0.55 * Math.abs(Math.sin(timeMs / 220)) : 1;
        drawGust(x, ROW_Y + 1, storm.active, pulse);
        stormText
          .setText(formatClock(Math.ceil(storm.left)))
          .setColor(storm.active ? '#d4b106' : stormSoon !== null ? COLOR.warning : COLOR.text)
          .setAlpha(pulse)
          .setPosition(x + 26, ROW_Y)
          .setVisible(true);
        x += 26 + 58 + 24;
      }
      if (drought) {
        // 가스 방울 + 가뭄이 들거나 끝나기까지. 30초 안에 들면 깜박임
        const pulse = droughtSoon !== null ? 0.45 + 0.55 * Math.abs(Math.sin(timeMs / 220)) : 1;
        drawDrop(x, ROW_Y, drought.active, pulse);
        droughtText
          .setText(formatClock(Math.ceil(drought.left)))
          .setColor(drought.active ? '#d48806' : droughtSoon !== null ? COLOR.warning : COLOR.text)
          .setAlpha(pulse)
          .setPosition(x + 26, ROW_Y)
          .setVisible(true);
        x += 26 + 58 + 24;
      }
      if (meteor) {
        // 운석 + 다음 운석까지. 30초 안이면 깜박임, 떨어질 곳이 보일 때(5초 전부터)는 붉게
        const pulse = meteorSoon !== null || meteor.falling ? 0.45 + 0.55 * Math.abs(Math.sin(timeMs / 220)) : 1;
        drawMeteor(x, ROW_Y, pulse);
        meteorText
          .setText(formatClock(Math.max(0, Math.ceil(meteor.left))))
          .setColor(meteor.falling ? '#ff7a45' : meteorSoon !== null ? COLOR.warning : COLOR.text)
          .setAlpha(pulse)
          .setPosition(x + 26, ROW_Y)
          .setVisible(true);
        x += 26 + 58 + 24;
      }
      if (waveLabel !== null) {
        const hot = alive > 0 || warning !== null;
        const pulse = warning ? 0.55 + 0.45 * Math.abs(Math.sin(timeMs / 220)) : 1;
        monsterIcon.setPosition(x + 13, ROW_Y + 11).setAlpha(pulse).setVisible(true);
        waveText
          .setText(waveLabel)
          .setColor(hot ? COLOR.danger : COLOR.text)
          .setAlpha(pulse)
          .setPosition(x + 32, ROW_Y)
          .setVisible(true);
        if (alive === 0) {
          // 다음 공격까지 차오르는 막대
          const ratio = waveProgress(w.lastAt, w.nextAt, now);
          top.fillStyle(0x000000, 0.6);
          top.fillRect(x - 1, ROW_Y + 27, BAR.width + 2, BAR.height + 2);
          top.fillStyle(warning ? RED : 0xd9d9d9, pulse);
          top.fillRect(x, ROW_Y + 28, BAR.width * ratio, BAR.height);
        }
      }
    },
    layout(w, h) {
      width = w;
      height = h;
    },
  };
}
