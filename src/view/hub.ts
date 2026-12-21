/** 게임 모음 첫 화면(메인화면). 로컬 개발 서버에서도 같은 곳으로 가도록 전체 주소를 쓴다 */
const HUB_URL = 'https://minaritime.github.io/';
export const HUB_LABEL = '메인화면';

export function openHub(): void {
  window.location.assign(HUB_URL);
}
