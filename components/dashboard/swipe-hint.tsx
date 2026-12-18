/** Narrow screens only: tells people that a wide table scrolls sideways. */
export function SwipeHint() {
  return <p className="mb-2 text-sm text-muted-foreground min-[761px]:hidden">표를 옆으로 밀면 나머지 칸이 보입니다 →</p>;
}
