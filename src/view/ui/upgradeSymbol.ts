import type Phaser from 'phaser';
import type { UpgradeKind } from '../../data/upgrades.ts';

/** 연구 기호 (연구 단추, 완료 알림) */
export type UpgradeSymbol = 'weapon' | 'shield' | 'cannon' | 'plate' | 'crystal';

export const UPGRADE_SYMBOLS: Readonly<Record<UpgradeKind, UpgradeSymbol>> = {
  infantryAttack: 'weapon',
  infantryArmor: 'shield',
  vehicleAttack: 'cannon',
  vehicleArmor: 'plate',
  crystalRefining: 'crystal',
};

/** 보병 공격: 위로 선 총신 둘 / 보병 방어: 방패 / 차량 공격: 굵은 포신 하나 / 차량 방어: 볼트 박힌 장갑판 */
export function drawUpgradeSymbol(g: Phaser.GameObjects.Graphics, symbol: UpgradeSymbol, cx: number, cy: number, alpha: number): void {
  if (symbol === 'weapon') {
    g.fillStyle(0xff7a45, alpha);
    for (const dx of [-6, 6]) {
      g.fillRect(cx + dx - 2, cy - 15, 4, 20);
      g.fillRect(cx + dx - 4, cy + 3, 8, 6);
    }
    return;
  }
  if (symbol === 'cannon') {
    g.fillStyle(0xff7a45, alpha);
    g.fillRect(cx - 4, cy - 12, 8, 18);
    g.fillRect(cx - 7, cy - 16, 14, 6);
    g.fillRect(cx - 12, cy + 4, 24, 6);
    return;
  }
  if (symbol === 'crystal') {
    // 결정 정제: 보라 결정 하나 + 위로 오르는 화살표
    g.fillStyle(0xb37feb, alpha);
    g.fillTriangle(cx - 8, cy, cx + 8, cy, cx, cy - 16);
    g.fillTriangle(cx - 8, cy, cx + 8, cy, cx, cy + 14);
    g.fillStyle(0xefdbff, alpha);
    g.fillTriangle(cx + 6, cy - 8, cx + 16, cy - 8, cx + 11, cy - 15);
    g.fillRect(cx + 9, cy - 8, 4, 10);
    return;
  }
  if (symbol === 'plate') {
    g.fillStyle(0x69b1ff, alpha);
    g.fillRoundedRect(cx - 14, cy - 13, 28, 24, 4);
    g.fillStyle(0xe6f4ff, alpha);
    for (const dx of [-9, 9]) for (const dy of [-8, 6]) g.fillCircle(cx + dx, cy + dy, 2);
    g.fillRect(cx - 7, cy - 2, 14, 2);
    return;
  }
  g.fillStyle(0x69b1ff, alpha);
  g.fillTriangle(cx - 12, cy - 2, cx + 12, cy - 2, cx, cy + 14);
  g.fillRect(cx - 12, cy - 14, 24, 12);
  g.lineStyle(2, 0xe6f4ff, alpha);
  g.lineBetween(cx, cy - 12, cx, cy + 10);
}
