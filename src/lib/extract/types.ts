/**
 * 원고·심사의견 텍스트 추출 결과의 내부 공통 포맷.
 * PDF(PDF.js)와 Word(mammoth) 경로가 모두 이 형태로 수렴하고, 검색 색인·위치 이동·근거 지정이 이것을 쓴다.
 * 이 데이터도 파생 기밀 자료이므로 IndexedDB 에만 저장한다.
 */

export type LineKind = 'body' | 'heading' | 'caption';

export interface Box {
  /** PDF 사용자 공간 좌표(왼쪽 아래 원점, pt). 뷰어 하이라이트용 */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ExtractedLine {
  /** 문서 전체에서 유일한 순번 (0부터) — 검색 색인의 문서 ID */
  id: number;
  /** 1부터. Word 원고는 쪽 개념이 없어 null */
  page: number | null;
  /** 쪽 안에서의 줄 순번(0부터) — Word 는 문단 순번 */
  indexInPage: number;
  /** 줄번호 원고에서 인쇄된 줄번호. 인식되지 않으면 null */
  lineNo: number | null;
  /** 줄번호 토큰을 제외한 본문 */
  text: string;
  kind: LineKind;
  /** 이 줄이 속한 절 제목 (가장 가까운 앞 heading) */
  section: string | null;
  /** 앞 줄과의 간격이 커서 문단이 바뀐 것으로 보이는가 (지적사항 분리의 '빈 줄' 규칙에 사용) */
  gapBefore: boolean;
  box: Box | null;
}

export interface ExtractedPage {
  page: number;
  /** 텍스트 레이어가 없거나 거의 없음 → 스캔본 의심 (OCR 대상) */
  noText: boolean;
  width: number;
  height: number;
}

export interface ExtractedDoc {
  source: 'pdf' | 'docx';
  /** PDF 쪽수, Word 는 null */
  pageCount: number | null;
  pages: ExtractedPage[];
  lines: ExtractedLine[];
  /** 줄번호 원고로 인식되었는가 */
  lineNumbered: boolean;
  /** 추출에 걸린 시간(ms) — 성능 목표(30쪽+3건 10초) 확인용 */
  elapsedMs: number;
  /**
   * 이 결과를 만든 추출 규칙 버전(`EXTRACTOR_VERSION`). 없으면 버전을 붙이기 전(1)에 만든 결과.
   * 저장된 원고 추출이 현재 규칙보다 오래되었으면 원본 파일로 다시 추출한다(`reextract.ts`).
   */
  extractorVersion?: number;
}

export interface ExtractProgress {
  done: number;
  total: number;
  /** '쪽' 또는 '단계' */
  unit: string;
}
