import {
  SCHEMA_VERSION,
  type CaseFile,
  type CaseSummary,
  type Finding,
  type HistoryEntry,
  type Manuscript,
  type NoteTranslation,
  type ReportDraft,
  type ReportLanguage,
  type Review,
  type ReviewerNo,
  type TrackedField,
} from '../types/case';
import { newId } from '../lib/ids';

export interface NewCaseInput {
  manuscriptNo: string;
  title: string;
  round?: number;
}

export function createCase(input: NewCaseInput, now: string): CaseFile {
  const manuscript: Manuscript = {
    manuscriptNo: input.manuscriptNo.trim(),
    title: input.title.trim(),
    round: input.round ?? 1,
    fileName: null,
    fileType: null,
    pageCount: null,
  };
  return {
    schemaVersion: SCHEMA_VERSION,
    id: newId('case'),
    createdAt: now,
    updatedAt: now,
    manuscript,
    reviews: [],
    comments: [],
    findings: [],
    history: [],
  };
}

export function createFinding(commentId: string): Finding {
  return {
    id: newId('fnd'),
    commentId,
    verdict: null,
    evidence: [],
    noEvidenceInManuscript: false,
    searchTerms: [],
    editorNote: '',
    reviewed: false,
  };
}

/** 판정이 내려진 지적사항 수 / 전체 — 진행률 */
export function summarize(c: CaseFile): CaseSummary {
  return {
    id: c.id,
    manuscriptNo: c.manuscript.manuscriptNo,
    title: c.manuscript.title,
    round: c.manuscript.round,
    totalFindings: c.findings.length,
    reviewedFindings: c.findings.filter((f) => f.reviewed).length,
    updatedAt: c.updatedAt,
  };
}

const TRACKED: readonly TrackedField[] = [
  'verdict',
  'evidence',
  'noEvidenceInManuscript',
  'editorNote',
  'reviewed',
];

export type FindingPatch = Partial<Pick<Finding, TrackedField | 'searchTerms'>>;

function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Finding 을 갱신하고, 바뀐 추적 필드마다 history 에 한 줄씩 덧붙인다(append-only).
 * 값이 실제로 바뀌지 않았으면 원본 객체를 그대로 돌려준다.
 */
export function updateFinding(
  c: CaseFile,
  findingId: string,
  patch: FindingPatch,
  at: string,
): CaseFile {
  const idx = c.findings.findIndex((f) => f.id === findingId);
  const prev = c.findings[idx];
  if (!prev) return c;

  const next: Finding = { ...prev, ...patch };
  const entries: HistoryEntry[] = [];
  for (const field of TRACKED) {
    if (field in patch && !sameValue(prev[field], next[field])) {
      entries.push({
        id: newId('his'),
        at,
        target: { kind: 'finding', id: findingId },
        field,
        before: prev[field],
        after: next[field],
      });
    }
  }
  const searchChanged = 'searchTerms' in patch && !sameValue(prev.searchTerms, next.searchTerms);
  if (entries.length === 0 && !searchChanged) return c;

  const findings = c.findings.slice();
  findings[idx] = next;
  return { ...c, findings, history: [...c.history, ...entries], updatedAt: at };
}

export function setCommentOpinion(
  c: CaseFile,
  commentId: string,
  isOpinion: boolean,
  at: string,
): CaseFile {
  const idx = c.comments.findIndex((x) => x.id === commentId);
  const prev = c.comments[idx];
  if (!prev || prev.isOpinion === isOpinion) return c;
  const comments = c.comments.slice();
  comments[idx] = { ...prev, isOpinion };
  const entry: HistoryEntry = {
    id: newId('his'),
    at,
    target: { kind: 'comment', id: commentId },
    field: 'isOpinion',
    before: prev.isOpinion,
    after: isOpinion,
  };
  return { ...c, comments, history: [...c.history, entry], updatedAt: at };
}

export interface ManuscriptFileInfo {
  fileName: string;
  fileType: 'pdf' | 'docx';
  pageCount: number | null;
}

/** 원고 파일 연결(교체 포함). 추출 결과 자체는 IndexedDB documents 저장소에 따로 둔다 */
export function setManuscriptFile(c: CaseFile, info: ManuscriptFileInfo, at: string): CaseFile {
  return { ...c, manuscript: { ...c.manuscript, ...info }, updatedAt: at };
}

export interface ReviewFileInfo {
  fileName: string;
  pageCount: number | null;
  sourceText: string;
}

/**
 * 심사자 슬롯에 심사의견 파일 연결. 같은 심사자 번호가 이미 있으면 ID 를 유지한 채 교체한다.
 * 이미 지적사항이 분리된 심사의견은 span 이 원문을 가리키므로 교체하지 않는다(호출 측에서 막음).
 */
export function setReviewFile(
  c: CaseFile,
  reviewerNo: ReviewerNo,
  info: ReviewFileInfo,
  at: string,
): CaseFile {
  if (c.comments.some((x) => x.reviewerNo === reviewerNo)) return c;
  const existing = c.reviews.find((r) => r.reviewerNo === reviewerNo);
  const review: Review = {
    id: existing?.id ?? newId('rev'),
    reviewerNo,
    fileName: info.fileName,
    pageCount: info.pageCount,
    sourceText: info.sourceText,
  };
  const reviews = [...c.reviews.filter((r) => r.reviewerNo !== reviewerNo), review].sort(
    (a, b) => a.reviewerNo - b.reviewerNo,
  );
  return { ...c, reviews, updatedAt: at };
}

/** 지적사항이 분리되기 전의 심사의견만 비울 수 있다 */
export function removeReviewFile(c: CaseFile, reviewerNo: ReviewerNo, at: string): CaseFile {
  if (c.comments.some((x) => x.reviewerNo === reviewerNo)) return c;
  if (!c.reviews.some((r) => r.reviewerNo === reviewerNo)) return c;
  return { ...c, reviews: c.reviews.filter((r) => r.reviewerNo !== reviewerNo), updatedAt: at };
}

export function updateManuscript(
  c: CaseFile,
  patch: Partial<Pick<Manuscript, 'manuscriptNo' | 'title' | 'round'>>,
  at: string,
): CaseFile {
  return { ...c, manuscript: { ...c.manuscript, ...patch }, updatedAt: at };
}

/** 영문 리포트용 의견 영어 문안 저장(null = 지움) */
export function setNoteTranslation(
  c: CaseFile,
  findingId: string,
  t: NoteTranslation | null,
  at: string,
): CaseFile {
  const all = { ...c.noteTranslations };
  if (t) all[findingId] = t;
  else if (findingId in all) delete all[findingId];
  else return c;
  return { ...c, noteTranslations: all, updatedAt: at };
}

/** 리포트 근거 문안 저장(null = 편집본을 버리고 자동 초안으로 되돌림) */
export function setReportDraft(
  c: CaseFile,
  lang: ReportLanguage,
  draft: ReportDraft | null,
  at: string,
): CaseFile {
  const drafts = { ...c.reportDrafts };
  if (draft) drafts[lang] = draft;
  else if (lang in drafts) delete drafts[lang];
  else return c;
  return { ...c, reportDrafts: drafts, updatedAt: at };
}

/**
 * 불러온 작업 파일을 이 브라우저의 같은 작업과 별개인 사본으로 만든다(새 ID).
 * 원고·심사의견 원본 파일은 작업 파일에 없으므로 사본에서도 다시 열어야 한다.
 */
export function asImportedCopy(c: CaseFile, at: string): CaseFile {
  return {
    ...c,
    id: newId('case'),
    createdAt: at,
    updatedAt: at,
  };
}
