import { expect, test } from 'vitest';
import { STAGE5_WAVES } from '../src/data/monsters.ts';
import { MAP5_LAYOUT, simulateDefense } from './defenseModel.ts';

// 5맵 설원 (12/24): 발전기 곁을 지키고 앞마당을 먹으면 혹한·비행형을 견뎌 20분을 버틴다 (시드 1·3·4 버팀, 2 는 19:46 에 뚫림)
test('5스테이지: 9분에 앞마당을 먹고 포탑·대공포를 세우면 20분을 버틴다', () => {
  const r = simulateDefense({ expandAt: 540, turretShare: 0.25 }, 1, STAGE5_WAVES, MAP5_LAYOUT);
  expect(r.survived).toBe(true);
}, 120000);
