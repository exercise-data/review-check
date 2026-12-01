import {
  SCHEMA_VERSION,
  type CaseFile,
  type CaseSummary,
  type Finding,
  type HistoryEntry,
  type Manuscript,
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

export function updateManuscript(
  c: CaseFile,
  patch: Partial<Pick<Manuscript, 'manuscriptNo' | 'title' | 'round'>>,
  at: string,
): CaseFile {
  return { ...c, manuscript: { ...c.manuscript, ...patch }, updatedAt: at };
}
