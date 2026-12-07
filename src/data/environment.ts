/**
 * 환경 위협 (기획.md 9장). 맵마다 1~2종, 발생 30초 전 경고, 적에게도 똑같이.
 * 밤: 5분 낮 / 3분 밤 되풀이. 시야 절반, 괴물 공격 +25%. 대응 = 모닥불(불빛 시야는 안 줄어듦)·감지탑(아직 없음)
 */
export const NIGHT = {
  daySeconds: 300,
  nightSeconds: 180,
  warnSeconds: 30,
  sightScale: 0.5,
  monsterDamage: 1.25,
} as const;
