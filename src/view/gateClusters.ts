import type { Point } from '../sim/grid.ts';

/** 입구 칸을 붙은 덩이로 나눈다 (가로·세로·대각선으로 닿으면 한 덩이). 12맵 북쪽 수직갱 둘처럼 떨어진 입구를 따로 그리려고 */
export function gateClusters(gates: readonly Point[]): Point[][] {
  let clusters: Point[][] = [];
  for (const g of gates) {
    const touching = clusters.filter((c) => c.some((p) => Math.abs(p.x - g.x) <= 1 && Math.abs(p.y - g.y) <= 1));
    const rest = clusters.filter((c) => !touching.includes(c));
    clusters = [...rest, [...touching.flat(), g]];
  }
  return clusters;
}
