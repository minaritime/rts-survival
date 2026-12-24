import { createGrid, type Grid, type Point } from './grid.ts';

/** 글자 지도 한 칸의 뜻 */
export type TileKind =
  | 'ground'
  | 'cliff'
  | 'start'
  | 'mineral'
  | 'debris'
  | 'geyser'
  | 'entranceNorth'
  | 'entranceEast'
  | 'entranceWest'
  /** 깊은 물: 늘 막힘 (4맵 호수) */
  | 'water'
  /** 여울: 평소엔 걸어서 건너지만 물이 차오르면 막힘 (sim/flood.ts). 짓지는 못함 */
  | 'ford';

export const TILE_LEGEND: Readonly<Record<string, TileKind>> = {
  '.': 'ground',
  '#': 'cliff',
  S: 'start',
  M: 'mineral',
  D: 'debris',
  G: 'geyser',
  N: 'entranceNorth',
  E: 'entranceEast',
  W: 'entranceWest',
  '~': 'water',
  ',': 'ford',
};

export interface MapFeatures {
  readonly start: Point;
  readonly minerals: readonly Point[];
  readonly debris: readonly Point[];
  /** 가스 분출구 (2x2, 왼쪽 위 칸). 정제소를 그 위에 짓는다 */
  readonly geysers: readonly Point[];
  /** 여울 칸 (물이 차면 막힘). 없는 지도는 빈 목록 */
  readonly fords: readonly Point[];
  /** 깊은 물 칸 (늘 막힘, 설명·미니맵용) */
  readonly water: readonly Point[];
  readonly entrances: {
    readonly north: readonly Point[];
    readonly east: readonly Point[];
    readonly west: readonly Point[];
  };
}

export interface MapDef {
  /** 지형만 (절벽·깊은 물만 막힘). 자원·건물이 칸을 막는 것은 규칙 쪽에서 따로 다룬다 */
  readonly grid: Grid;
  readonly features: MapFeatures;
}

function readKinds(rows: readonly string[]): TileKind[][] {
  if (rows.length === 0) throw new Error('지도가 비어 있음');
  const width = rows[0]!.length;
  if (width === 0) throw new Error('지도 첫 줄이 비어 있음');
  return rows.map((row, y) => {
    if (row.length !== width) {
      throw new Error(`지도 ${y}번째 줄 길이가 ${row.length} (첫 줄은 ${width})`);
    }
    return [...row].map((ch, x) => {
      const kind = TILE_LEGEND[ch];
      if (kind === undefined) throw new Error(`지도 (${x}, ${y})에 모르는 글자 '${ch}'`);
      return kind;
    });
  });
}

function collect(kinds: readonly TileKind[][], wanted: TileKind): Point[] {
  const found: Point[] = [];
  kinds.forEach((row, y) =>
    row.forEach((kind, x) => {
      if (kind === wanted) found.push({ x, y });
    }),
  );
  return found;
}

/** G 글자는 2x2 덩어리로만: 덩어리마다 왼쪽 위 칸 */
function collectGeysers(kinds: readonly TileKind[][]): Point[] {
  const isGeyser = (x: number, y: number): boolean => kinds[y]?.[x] === 'geyser';
  const corners = collect(kinds, 'geyser').filter((p) => !isGeyser(p.x - 1, p.y) && !isGeyser(p.x, p.y - 1));
  for (const c of corners) {
    const block = [isGeyser(c.x + 1, c.y), isGeyser(c.x, c.y + 1), isGeyser(c.x + 1, c.y + 1)];
    if (block.includes(false)) throw new Error(`가스 분출구 (${c.x}, ${c.y})가 2x2 가 아님`);
  }
  if (corners.length * 4 !== collect(kinds, 'geyser').length) throw new Error('가스 분출구 G 는 떨어진 2x2 덩어리여야 함');
  return corners;
}

export function parseMap(rows: readonly string[]): MapDef {
  const kinds = readKinds(rows);
  const starts = collect(kinds, 'start');
  if (starts.length !== 1) throw new Error(`시작 지점(S)은 1개여야 하는데 ${starts.length}개`);

  const grid = createGrid(kinds[0]!.length, kinds.length, (x, y) => kinds[y]![x] !== 'cliff' && kinds[y]![x] !== 'water');

  return {
    grid,
    features: {
      start: starts[0]!,
      minerals: collect(kinds, 'mineral'),
      debris: collect(kinds, 'debris'),
      geysers: collectGeysers(kinds),
      fords: collect(kinds, 'ford'),
      water: collect(kinds, 'water'),
      entrances: {
        north: collect(kinds, 'entranceNorth'),
        east: collect(kinds, 'entranceEast'),
        west: collect(kinds, 'entranceWest'),
      },
    },
  };
}
