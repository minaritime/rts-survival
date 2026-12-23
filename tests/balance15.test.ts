import { expect, test } from 'vitest';
import { FIFTEEN_MINUTES, holdsRecommended, report, runPlaying } from './stage1Model.ts';
import { createWorld } from '../src/sim/world.ts';
import { parseMap } from '../src/sim/mapLoader.ts';
import { MAP1_ROWS } from '../src/maps/map1.ts';

test('시작 기지(사령부 + 일꾼)만이면 15분 안에 진다', () => {
  const world = createWorld(parseMap(MAP1_ROWS));
  world.waves.enabled = true;
  runPlaying(world, FIFTEEN_MINUTES);
  console.info(report('시작 기지만', world));
  expect(world.outcome).toBe('defeat');
});

// 다섯 판을 나눠 두 파일에서 함께 돌린다 (balance15b.test.ts). 전에는 5판 중 4판이면 됐는데 12/21 이동을 고친 뒤 다섯 판 다 버틴다
test('1맵 권장 수비: 15분 버틴다 (1, 2판)', () => {
  expect([0, 1].map(holdsRecommended)).toEqual([true, true]);
}, 15000);
