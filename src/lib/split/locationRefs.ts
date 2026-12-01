/**
 * 지적사항 원문에서 위치 표기("p. 5", "lines 120-125", "Table 2", "Figure 1", "Section 2.3" …)를
 * 찾아 원문 그대로 돌려준다. 해석(쪽·줄 번호로 바꾸기)과 이동은 4단계(F5)에서 한다.
 */

const RANGE = String.raw`\d+(?:\s*[-–]\s*\d+)?`;

const PATTERNS: readonly RegExp[] = [
  // p. 5 / pp. 5-6 / page 5 / pages 5–6  ("p < 0.05" 같은 통계 표기는 '.' 이 없어 걸리지 않는다)
  new RegExp(String.raw`\b(?:pp?\.|pages?)\s*${RANGE}`, 'gi'),
  // line 120 / lines 120-125, 130 / l. 12 / ll. 12-14
  new RegExp(String.raw`\b(?:lines?|ll?\.)\s*${RANGE}(?:\s*(?:,|and|&)\s*${RANGE})*`, 'gi'),
  /\b(?:Table|Tab\.)\s*S?\d+[A-Za-z]?\b/gi,
  /\b(?:Figure|Figs?\.)\s*S?\d+[A-Za-z]?\b/gi,
  /\b(?:Section|Sect?\.)\s*\d+(?:\.\d+)*/gi,
  /\b(?:Equation|Eqs?\.)\s*\(?\d+\)?/gi,
];

export function extractLocationRefs(text: string): string[] {
  const found: { index: number; ref: string }[] = [];
  for (const re of PATTERNS) {
    for (const m of text.matchAll(re)) {
      found.push({ index: m.index, ref: m[0].replace(/\s+/g, ' ').trim() });
    }
  }
  found.sort((a, b) => a.index - b.index);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const { ref } of found) {
    const key = ref.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(ref);
  }
  return out;
}
