/**
 * 줄번호 원고 인식.
 *
 * 줄번호는 보통 왼쪽(드물게 오른쪽) 여백에 따로 떨어진 정수 토큰으로 찍힌다.
 * 매 줄마다 찍히기도 하고, 5줄마다 찍히기도 한다.
 * 쪽마다 (줄 순번, 숫자) 후보를 모아, `숫자 - 줄 순번` 이 일정한 후보가 다수면 줄번호로 확정하고
 * 사이의 줄은 같은 오프셋으로 보간한다. 순번이 엇나가는 쪽(표·수식 등)은 인식하지 않는다.
 */

export interface LineNumberCandidate {
  /** 쪽 안의 줄 순번 */
  index: number;
  /** 왼쪽(또는 오른쪽) 여백 토큰에서 읽은 숫자. 없으면 null */
  value: number | null;
}

export interface PageLineNumbers {
  /** 줄 순번 → 줄번호. 인식 실패 시 전부 null */
  lineNos: (number | null)[];
  /** 줄번호 토큰을 본문에서 떼어내야 하는 줄 */
  stripToken: boolean[];
  recognized: boolean;
}

/**
 * 쪽 하나의 줄번호 인식.
 * 기본은 엄격(후보 3개 이상, 60% 이상 일관). 문서 전체가 줄번호 원고로 확인된 뒤
 * 줄이 적은 쪽(마지막 쪽 등)에는 `relaxed` 로 다시 적용한다(후보 1개 이상, 전부 일관).
 */
export function recognizePageLineNumbers(
  candidates: LineNumberCandidate[],
  relaxed = false,
): PageLineNumbers {
  const minCount = relaxed ? 1 : 3;
  const minRatio = relaxed ? 1 : 0.6;
  const n = candidates.length;
  const none: PageLineNumbers = {
    lineNos: Array(n).fill(null),
    stripToken: Array(n).fill(false),
    recognized: false,
  };
  const withValue = candidates.filter((c) => c.value !== null) as {
    index: number;
    value: number;
  }[];
  if (withValue.length < minCount) return none;

  // 가장 많이 나온 오프셋(숫자 - 순번)
  const counts = new Map<number, number>();
  for (const c of withValue)
    counts.set(c.value - c.index, (counts.get(c.value - c.index) ?? 0) + 1);
  let bestOffset = 0;
  let bestCount = 0;
  for (const [off, cnt] of counts) {
    if (cnt > bestCount) [bestOffset, bestCount] = [off, cnt];
  }

  // 오프셋이 같은 후보가 충분해야 한다: 기본은 후보의 60% 이상, 그리고 3개 이상
  if (bestCount < minCount || bestCount / withValue.length < minRatio) {
    return relaxed ? none : (recognizeSparse(withValue, n) ?? none);
  }

  const consistent = new Set(
    withValue.filter((c) => c.value - c.index === bestOffset).map((c) => c.index),
  );
  const first = Math.min(...consistent);
  const last = Math.max(...consistent);
  return {
    // 확인된 첫 줄~마지막 줄 범위 안에서만 보간 (머리말·꼬리말 줄은 제외)
    lineNos: candidates.map((c) =>
      c.index >= first && c.index <= last ? c.index + bestOffset : null,
    ),
    stripToken: candidates.map((c) => consistent.has(c.index)),
    recognized: true,
  };
}

/**
 * 줄번호가 5줄 등 일정 간격으로만 찍혔는데 그 사이에 문단 간격 등으로 순번이 어긋난 경우까지는 다루지 않는다.
 * 대신 숫자가 일정한 간격(k)으로 증가하고 순번 간격도 k 인 경우만 인정한다.
 */
function recognizeSparse(
  withValue: { index: number; value: number }[],
  n: number,
): PageLineNumbers | null {
  if (withValue.length < 3) return null;
  const sorted = [...withValue].sort((a, b) => a.index - b.index);
  let ok = 0;
  for (let i = 1; i < sorted.length; i++) {
    const dv = sorted[i]!.value - sorted[i - 1]!.value;
    const di = sorted[i]!.index - sorted[i - 1]!.index;
    if (dv > 0 && dv === di) ok++;
  }
  if (ok / (sorted.length - 1) < 0.8) return null;
  const offset = sorted[0]!.value - sorted[0]!.index;
  const first = sorted[0]!.index;
  const last = sorted[sorted.length - 1]!.index;
  const strip = new Set(sorted.map((c) => c.index));
  return {
    lineNos: Array.from({ length: n }, (_, i) => (i >= first && i <= last ? i + offset : null)),
    stripToken: Array.from({ length: n }, (_, i) => strip.has(i)),
    recognized: true,
  };
}

/** 문서 전체에서 줄번호 원고로 볼 것인가 — 텍스트가 있는 쪽의 절반 이상에서 인식 */
export function isLineNumberedDoc(pages: PageLineNumbers[]): boolean {
  const relevant = pages.filter((p) => p.lineNos.length > 0);
  if (relevant.length === 0) return false;
  return relevant.filter((p) => p.recognized).length / relevant.length >= 0.5;
}

/** 줄 맨 앞/맨 뒤 조각이 순수 정수(1~5자리)면 줄번호 후보 */
export function marginNumber(itemTexts: string[], side: 'left' | 'right'): number | null {
  const t = (side === 'left' ? itemTexts[0] : itemTexts[itemTexts.length - 1])?.trim();
  if (!t || itemTexts.length < 2) return null;
  return /^\d{1,5}$/.test(t) ? Number(t) : null;
}
