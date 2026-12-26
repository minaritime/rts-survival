import { expect, test } from 'vitest';
import { STAGE9_WAVES } from '../src/data/monsters.ts';
import { MAP9_LAYOUT, simulateDefense } from './defenseModel.ts';

// 9맵 빙하 (12/26): 혹한·밤에도 5:30 에 앞마당을 먹고 본진 동·북 틈과 앞마당 동쪽 틈을 지키면 22분을 버틴다 (시드 1~4 모두)
test('9스테이지: 앞마당까지 넓혀 지키면 22분을 버틴다', () => {
  const r = simulateDefense({ expandAt: 330, turretShare: 0.25 }, 1, STAGE9_WAVES, MAP9_LAYOUT);
  expect(r.survived).toBe(true);
}, 180000);
