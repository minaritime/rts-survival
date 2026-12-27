import { describe, expect, it } from 'vitest';
import { FINALE, FINALES } from '../src/data/finale.ts';
import {
  STAGE12_WAVES,
  STAGE1_WAVES,
  STAGE2_WAVES,
  STAGE4_WAVES,
  STAGE5_WAVES,
  STAGE8_WAVES,
  STAGE9_WAVES,
} from '../src/data/monsters.ts';
import { MAP12_ROWS } from '../src/maps/map12.ts';
import { MAP1_ROWS } from '../src/maps/map1.ts';
import { MAP2_ROWS } from '../src/maps/map2.ts';
import { MAP4_ROWS } from '../src/maps/map4.ts';
import { MAP5_ROWS } from '../src/maps/map5.ts';
import { MAP8_ROWS } from '../src/maps/map8.ts';
import { MAP9_ROWS } from '../src/maps/map9.ts';
import { createCreature } from '../src/sim/entities.ts';
import { finaleDistance, finaleSources, startFinale } from '../src/sim/finale.ts';
import { parseMap } from '../src/sim/mapLoader.ts';
import { createWorld } from '../src/sim/world.ts';
import { run } from './helpers.ts';

/** 생존형 끝 연출 (2026-12-27): 시간이 다 되면 그 판의 장치가 괴물을 쓸어 냄, 판마다 다르게 */
const SURVIVAL = [
  { rows: MAP1_ROWS, plan: STAGE1_WAVES },
  { rows: MAP2_ROWS, plan: STAGE2_WAVES },
  { rows: MAP4_ROWS, plan: STAGE4_WAVES },
  { rows: MAP5_ROWS, plan: STAGE5_WAVES },
  { rows: MAP8_ROWS, plan: STAGE8_WAVES },
  { rows: MAP9_ROWS, plan: STAGE9_WAVES },
  { rows: MAP12_ROWS, plan: STAGE12_WAVES },
];

describe('끝 연출', () => {
  it('생존형 일곱 판이 모두 서로 다른 장치를 쓰고, 그 판에 장치 자리가 있다', () => {
    const kinds = SURVIVAL.map((s) => s.plan.finale);
    expect(new Set(kinds).size).toBe(7);
    for (const { rows, plan } of SURVIVAL) {
      const w = createWorld(parseMap(rows), 1, null, true);
      const kind = plan.finale!;
      const sources = finaleSources(w, FINALES[kind].source);
      const f = w.map.features;
      const fromMap: Record<string, number> = {
        entrances: f.entrances.north.length + f.entrances.east.length + f.entrances.west.length,
        water: f.water.length,
        crystals: f.crystals.length,
      };
      // 장치가 지도에 없어서 내 건물·지도 한가운데로 물러나지 않았다
      expect([kind, sources.length > 0, fromMap[FINALES[kind].source] ?? 1]).not.toContain(0);
    }
  });

  it('물결이 장치에서 가까운 괴물부터 쓰러뜨리고, 지도를 다 덮으면 이긴다', () => {
    const w = createWorld(parseMap(MAP4_ROWS), 1, null, true);
    w.waves.enabled = true;
    const near = { x: 0, y: 0 };
    const far = { x: 0, y: 0 };
    startFinale(w, 'sluice', 0);
    const f = w.finale!;
    // 물에서 가장 가까운 칸과 가장 먼 칸 (걸을 수 있는 곳)
    let lo = Infinity;
    let hi = -1;
    for (let y = 0; y < w.map.grid.height; y++) {
      for (let x = 0; x < w.map.grid.width; x++) {
        const d = finaleDistance(w, f, x, y);
        if (d > 0 && d < lo) [lo, near.x, near.y] = [d, x, y];
        if (d > hi) [hi, far.x, far.y] = [d, x, y];
      }
    }
    const a = createCreature(w.nextId++, 'swarm', near);
    const b = createCreature(w.nextId++, 'swarm', far);
    w.creatures.push(a, b);
    run(w, FINALE.chargeSeconds + 0.5);
    expect([a.hp <= 0, b.hp > 0]).toEqual([true, true]);
    run(w, f.reach / FINALE.speed + FINALE.afterSeconds);
    expect(b.hp).toBeLessThanOrEqual(0);
    expect(w.outcome).toBe('victory');
    expect(w.stats.monstersKilled).toBe(0);
  });

  it('장치가 켜지면 괴물은 얼어붙어 더 때리지 않는다 (버틴 뒤에 지지 않게)', () => {
    const w = createWorld(parseMap(MAP1_ROWS), 1, null, true);
    w.waves.enabled = true;
    const cc = w.buildings.find((b) => b.kind === 'commandCenter')!;
    cc.hp = 1;
    const m = createCreature(w.nextId++, 'swarm', { x: cc.x - 1, y: cc.y });
    w.creatures.push(m);
    startFinale(w, 'wildfire', 0); // 입구에서 시작해 내 기지에는 늦게 닿음
    run(w, FINALE.chargeSeconds);
    expect([cc.hp, m.x, w.outcome]).toEqual([1, cc.x - 1, 'playing']);
  });
});
