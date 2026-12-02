/**
 * 작업 파일(.json) 데이터 모델 — PRD "데이터 구조(작업 파일)" 표를 그대로 옮긴 단일 소스.
 * IndexedDB 저장, .json 내보내기/불러오기, 화면 상태가 모두 이 타입을 공유한다.
 *
 * manuscript → reviews → comments → findings → history
 */

/** 스키마가 바뀌면 올리고 lib/storage/caseFile.ts 에 마이그레이션을 추가한다. */
export const SCHEMA_VERSION = 1;

/** 심사자 번호 1~3 */
export type ReviewerNo = 1 | 2 | 3;
export const REVIEWER_NOS: readonly ReviewerNo[] = [1, 2, 3];

/**
 * 판정 — 판정 축은 '사실 부합'(지적이 전제한 원고의 사실이 맞는가)이지 학술적 타당성이 아니다.
 * `not_applicable`(판정 대상 아님)은 PRD 미결 사항이므로 설정(AppSettings.enableNotApplicable)으로 켜고 끈다.
 */
export type Verdict = 'exact_match' | 'partial_match' | 'mismatch' | 'not_applicable';
export const CORE_VERDICTS: readonly Verdict[] = ['exact_match', 'partial_match', 'mismatch'];

export interface Manuscript {
  /** 원고번호 (저널 투고번호) */
  manuscriptNo: string;
  title: string;
  /** 심사 라운드 (1부터) */
  round: number;
  /** 파일이 아직 열리지 않았으면 null */
  fileName: string | null;
  fileType: 'pdf' | 'docx' | null;
  pageCount: number | null;
}

export interface Review {
  id: string;
  reviewerNo: ReviewerNo;
  fileName: string | null;
  pageCount: number | null;
  /**
   * 심사의견 추출 원문. 지적사항(Comment)은 이 텍스트의 구간(span)으로 정의되므로
   * 분리·합치기·나누기를 해도 원문은 다시 쓰이지 않는다.
   */
  sourceText: string | null;
  /** 지적사항 자동 분리를 실행한 시각 — 있으면 다시 자동 분리하지 않는다(사용자가 모두 지운 경우 포함) */
  splitAt?: string | null;
  /** 편집위원이 분리 결과를 확인한 시각 (화면 3 → 4 진행 안내용) */
  splitConfirmedAt?: string | null;
}

/** Review.sourceText 안의 [start, end) 문자 구간 */
export interface TextSpan {
  start: number;
  end: number;
}

export interface Comment {
  /** 안정 ID — 합치기·나누기 후에도 findings 연결이 유지되도록 재사용·계보를 기록한다 */
  id: string;
  reviewId: string;
  reviewerNo: ReviewerNo;
  /** 심사의견 내 표시 순서 */
  order: number;
  /** 원문 구간. 합치기 결과는 여러 구간을 가질 수 있다 */
  spans: TextSpan[];
  /** 지적사항 원문 — spans 를 sourceText 에서 잘라 이어 붙인 값 그대로 (요약·재작성 금지) */
  text: string;
  /** 원문에서 인식한 위치 표기 ("p.5", "line 120", "Table 2" …) */
  locationRefs: string[];
  /** 의견형(사실 점검 대상이 아닌 평가성 지적) 여부 */
  isOpinion: boolean;
  /** 합치기·나누기로 생겨났다면 원래 지적사항 ID 들 */
  derivedFrom?: string[];
}

/** 원고 내 위치. 절·줄은 인식된 경우에만 채운다 */
export interface ManuscriptLocation {
  /** PDF 쪽. Word 원고는 쪽 개념이 없어 null (대신 paragraph) */
  page: number | null;
  section?: string;
  /** 줄번호 원고의 인쇄된 줄번호 */
  line?: number;
  /** Word 원고의 문단 순번(1부터) */
  paragraph?: number;
}

/** 근거 = 원고 원문 구절 + 위치 */
export interface Evidence {
  id: string;
  quote: string;
  location: ManuscriptLocation;
  /**
   * 원고 추출 결과(ExtractedDoc)의 줄 ID 범위 — 뷰어 하이라이트용 보조 정보.
   * 원고 파일을 다시 열면 맞지 않을 수 있으므로 근거의 기준은 quote·location 이다.
   */
  lineRange?: { first: number; last: number };
}

export interface Finding {
  id: string;
  commentId: string;
  verdict: Verdict | null;
  evidence: Evidence[];
  /**
   * '다름' 중 원고에 없는 내용을 지적한 경우 — "원고 내 해당 내용 없음".
   * 이때 searchTerms 가 근거를 대체하는 유일한 기록이다.
   */
  noEvidenceInManuscript: boolean;
  /** 근거를 찾을 때 사용한 검색어 (검색 UI가 자동으로 채운다) */
  searchTerms: string[];
  editorNote: string;
  /** 검토 완료 — 리포트에는 true 인 판정만 들어간다 */
  reviewed: boolean;
}

/** Finding 에서 변경 이력을 남기는 필드 */
export type TrackedField =
  'verdict' | 'evidence' | 'noEvidenceInManuscript' | 'editorNote' | 'reviewed';

/** 감사 추적 — append-only. 수정·삭제하지 않는다 */
export interface HistoryEntry {
  id: string;
  /** ISO 8601 */
  at: string;
  target: { kind: 'finding' | 'comment' | 'review'; id: string };
  field: string;
  before: unknown;
  after: unknown;
  /** 편집위원회 공유 확장 대비 (지금은 비워 둔다 — 단일 사용자 가정을 하드코딩하지 않음) */
  actor?: string;
}

export interface CaseFile {
  schemaVersion: number;
  id: string;
  createdAt: string;
  updatedAt: string;
  manuscript: Manuscript;
  reviews: Review[];
  comments: Comment[];
  findings: Finding[];
  history: HistoryEntry[];
  /** 리포트 '수정후 재심사' 근거 문안 — 편집위원이 고친 본문(언어별). 없으면 자동 초안을 보여 준다 */
  reportDrafts?: Partial<Record<ReportLanguage, ReportDraft>>;
  /**
   * 영문 리포트(제출용)에 넣을 편집위원 의견의 영어 문안 — Finding ID 별.
   * 의견은 한국어로 쓰고, 제출할 때 브라우저 내장 번역(기기 안)으로 초안을 만든 뒤 편집위원이 고친다.
   * 판정 기록이 아니라 리포트 문안이므로 history 에 남기지 않는다(reportDrafts 와 같음).
   */
  noteTranslations?: Record<string, NoteTranslation>;
}

/** 편집위원 의견의 영어 문안 */
export interface NoteTranslation {
  /** 이 문안을 만들 때의 한국어 의견 — 지금 의견과 다르면 의견이 그 뒤에 바뀐 것(다시 변환 필요) */
  source: string;
  text: string;
  /** 기계 번역 그대로인가(편집위원이 고치면 false) — 화면 표시용 */
  machine: boolean;
  updatedAt: string;
}

/** 리포트 언어 — 기본값은 국문(설정 AppSettings.defaultReportLanguage, 2026-12-02 결정) */
export type ReportLanguage = 'en' | 'ko';

export interface ReportDraft {
  text: string;
  /** 편집을 시작할 때의 자동 초안 — 지금 초안과 다르면 판정 기록이 그 뒤에 바뀐 것 */
  generatedFrom: string;
  updatedAt: string;
}

/** 작업 목록 화면용 요약 (전체 케이스를 매번 읽지 않도록 함께 저장) */
export interface CaseSummary {
  id: string;
  manuscriptNo: string;
  title: string;
  round: number;
  totalFindings: number;
  reviewedFindings: number;
  updatedAt: string;
}
