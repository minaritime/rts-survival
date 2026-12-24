/**
 * 되풀이되는 환경 위협의 시각 계산 (물 차오름·혹한, 기획.md 9장).
 * firstSeconds 에 처음 시작해 intervalSeconds 마다 durationSeconds 동안 이어진다.
 */
export interface PeriodicSpec {
  readonly firstSeconds: number;
  readonly intervalSeconds: number;
  readonly durationSeconds: number;
}

/** 이 시각에 위협이 이어지는 중인지 */
export function isActiveAt(spec: PeriodicSpec, seconds: number): boolean {
  if (seconds < spec.firstSeconds) return false;
  return (seconds - spec.firstSeconds) % spec.intervalSeconds < spec.durationSeconds;
}

/** 다음에 시작하거나 끝나는 시각과, 그 뒤가 시작인지 */
export function nextChange(spec: PeriodicSpec, seconds: number): { at: number; starts: boolean } {
  if (seconds < spec.firstSeconds) return { at: spec.firstSeconds, starts: true };
  const into = (seconds - spec.firstSeconds) % spec.intervalSeconds;
  const start = seconds - into;
  return into < spec.durationSeconds
    ? { at: start + spec.durationSeconds, starts: false }
    : { at: start + spec.intervalSeconds, starts: true };
}

/** warnSeconds 안에 시작하면 남은 초, 아니면 null (화면 경고) */
export function startWarning(spec: PeriodicSpec, warnSeconds: number, seconds: number): number | null {
  const next = nextChange(spec, seconds);
  const left = next.at - seconds;
  return next.starts && left <= warnSeconds ? left : null;
}
