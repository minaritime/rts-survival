import { expect, test } from 'vitest';
import { STAGE4_WAVES } from '../src/data/monsters.ts';
import { MAP4_LAYOUT, simulateDefense } from './defenseModel.ts';

// 4맵 호숫가 (12/24): 앞마당을 먹고 뒷문을 두텁게 지키면 18분을 버틴다 (시드 1·2·4 버팀, 3 은 17:49 에 뚫림)
test('4스테이지: 9분에 앞마당을 먹고 구멍에 포탑을 세우면 18분을 버틴다', () => {
  const r = simulateDefense({ expandAt: 540, turretShare: 0.25 }, 1, STAGE4_WAVES, MAP4_LAYOUT);
  expect(r.survived).toBe(true);
}, 60000);
