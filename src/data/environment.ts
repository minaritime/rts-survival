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
 * 혹한 (기획.md 9장, 5맵 설원): 6분마다 2분, 따뜻한 곳 밖의 생물 유닛이 초당 1 피해.
 * 식량 효과는 식량과 함께 없앴고, 따뜻한 곳은 모닥불·피난소 대신 다 지은 사령부·발전기 둘레 4칸과 벙커 안 (12/24 사용자 확정).
 * 첫 혹한 시각은 기획서에 없어 임시 (첫 공격 4:30 뒤)
 */
/**
 * 폭풍 (기획.md 9장, 6맵 고원): 7분마다 90초. 이동 -30%, 시야 절반, 비행 불가(내 비행 유닛이 내려앉아 못 움직이고 못 쏘며 땅 공격에 맞음).
 * 나와 적 모두 받는다. 첫 폭풍 7:00 은 임시 (기획서에 주기만 있음)
 */
export const STORM = {
  firstSeconds: 420,
  intervalSeconds: 420,
  durationSeconds: 90,
  warnSeconds: 30,
  speedScale: 0.7,
  sightScale: 0.5,
} as const;

/**
 * 가뭄 (기획.md 9장, 7맵 사막): 8분마다 3분. 기획서 효과(농장·열매 절반)는 식량과 함께 빠져서
 * 2026-12-26 사용자 결정으로 "가스가 마름": 분출구에서 한 번에 뜨는 가스가 절반. 나와 적 모두 받는다.
 * 첫 가뭄 6:00 은 임시 (기획서에 주기만 있음)
 */
export const DROUGHT = {
  firstSeconds: 360,
  intervalSeconds: 480,
  durationSeconds: 180,
  warnSeconds: 30,
  gasScale: 0.5,
} as const;

/**
 * 운석 (기획.md 9장, 11맵 화산): 4분마다 3발, 3x3칸에 200 피해, 떨어질 곳을 5초 전에 표시 (기획서 값).
 * 첫 운석 5:00·한 발씩 1.5초 간격·떨어질 곳(건물 둘레 위주, 12/26 사용자 확정: 나와 적 건물 곁 3칸 안 무작위)은 임시.
 * 운석 감지 연구(정찰탑)를 마치면 10초 전에 보이고 표시 지역 내 내 건물 피해 절반 (기획.md 6장 전용 연구)
 */
export const METEOR = {
  firstSeconds: 300,
  intervalSeconds: 240,
  count: 3,
  staggerSeconds: 1.5,
  /** 한 변 칸 수 */
  size: 3,
  damage: 200,
  warnSeconds: 5,
  detectedWarnSeconds: 10,
  detectedBuildingScale: 0.5,
  /** 고른 건물 가운데에서 이만큼 안으로 흩어짐 */
  spread: 3,
  /** 위 줄 경고를 띄우는 시간 */
  alertSeconds: 30,
} as const;

export const COLD = {
  firstSeconds: 330,
  intervalSeconds: 360,
  durationSeconds: 120,
  warnSeconds: 30,
  damagePerSecond: 1,
  warmRange: 4,
  warmBuildings: ['commandCenter', 'generator'],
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
