/**
 * 환경 위협 (기획.md 9장). 맵마다 1~2종, 발생 30초 전 경고, 적에게도 똑같이.
 * 밤: 5분 낮 / 3분 밤 되풀이. 시야 절반, 괴물 공격 +25%. 대응 = 정찰탑(기획서의 감지탑, 밤에도 시야 그대로)
 */
export const NIGHT = {
  daySeconds: 300,
  nightSeconds: 180,
  warnSeconds: 30,
  sightScale: 0.5,
  monsterDamage: 1.25,
} as const;

/**
 * 물 차오름 (12/24 사용자 확정, 4맵 호숫가): 기획서의 "배급처가 물길에 막힘"을 식량이 없어져서 바꾼 위협.
 * 4:00 부터 6분마다 2분 동안 여울(지도 글자 ,)이 물에 잠겨 막힌다. 30초 전 경고. 값은 임시
 */
export const FLOOD = {
  firstSeconds: 240,
  intervalSeconds: 360,
  durationSeconds: 120,
  warnSeconds: 30,
} as const;
