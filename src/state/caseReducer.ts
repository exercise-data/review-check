import type {
  CaseFile,
  Comment,
  Finding,
  Manuscript,
  NoteTranslation,
  ReportDraft,
  ReportLanguage,
  ReviewerNo,
  TextSpan,
} from '../types/case';
import {
  removeReviewFile,
  setCommentOpinion,
  setManuscriptFile,
  setNoteTranslation,
  setReportDraft,
  setReviewFile,
  updateFinding,
  updateManuscript,
  type FindingPatch,
  type ManuscriptFileInfo,
  type ReviewFileInfo,
} from './caseModel';
import {
  addCommentFromSpan,
  autoSplitReview,
  confirmSplit,
  deleteComment,
  mergeComments,
  resplitReview,
  restoreComment,
  splitComment,
} from './commentEdits';

/**
 * 열려 있는 작업 1건의 상태 전이. `at`(ISO 시각)을 액션에 담아 리듀서를 결정적으로 유지한다.
 */
export type CaseAction =
  | { type: 'case/load'; case: CaseFile }
  | {
      type: 'manuscript/update';
      patch: Partial<Pick<Manuscript, 'manuscriptNo' | 'title' | 'round'>>;
      at: string;
    }
  | { type: 'manuscript/setFile'; info: ManuscriptFileInfo; at: string }
  | { type: 'review/setFile'; reviewerNo: ReviewerNo; info: ReviewFileInfo; at: string }
  | { type: 'review/remove'; reviewerNo: ReviewerNo; at: string }
  | { type: 'finding/update'; findingId: string; patch: FindingPatch; at: string }
  | { type: 'comment/setOpinion'; commentId: string; isOpinion: boolean; at: string }
  | { type: 'review/autoSplit'; reviewId: string; at: string }
  | { type: 'review/resplit'; reviewId: string; at: string }
  | { type: 'review/confirmSplit'; reviewId: string; confirmed: boolean; at: string }
  | { type: 'comment/merge'; commentIds: string[]; at: string }
  | { type: 'comment/split'; commentId: string; textOffset: number; at: string }
  | { type: 'comment/delete'; commentId: string; at: string }
  | { type: 'comment/restore'; comment: Comment; findings: Finding[]; at: string }
  | { type: 'comment/addFromSpan'; reviewId: string; span: TextSpan; at: string }
  | { type: 'report/setDraft'; lang: ReportLanguage; draft: ReportDraft | null; at: string }
  | {
      type: 'report/setNoteTranslation';
      findingId: string;
      translation: NoteTranslation | null;
      at: string;
    };

export function caseReducer(state: CaseFile | null, action: CaseAction): CaseFile | null {
  if (action.type === 'case/load') return action.case;
  if (!state) return state;
  switch (action.type) {
    case 'manuscript/update':
      return updateManuscript(state, action.patch, action.at);
    case 'manuscript/setFile':
      return setManuscriptFile(state, action.info, action.at);
    case 'review/setFile':
      return setReviewFile(state, action.reviewerNo, action.info, action.at);
    case 'review/remove':
      return removeReviewFile(state, action.reviewerNo, action.at);
    case 'finding/update':
      return updateFinding(state, action.findingId, action.patch, action.at);
    case 'comment/setOpinion':
      return setCommentOpinion(state, action.commentId, action.isOpinion, action.at);
    case 'review/autoSplit':
      return autoSplitReview(state, action.reviewId, action.at);
    case 'review/resplit':
      return resplitReview(state, action.reviewId, action.at);
    case 'review/confirmSplit':
      return confirmSplit(state, action.reviewId, action.confirmed, action.at);
    case 'comment/merge':
      return mergeComments(state, action.commentIds, action.at);
    case 'comment/split':
      return splitComment(state, action.commentId, action.textOffset, action.at);
    case 'comment/delete':
      return deleteComment(state, action.commentId, action.at);
    case 'comment/restore':
      return restoreComment(state, action.comment, action.findings, action.at);
    case 'comment/addFromSpan':
      return addCommentFromSpan(state, action.reviewId, action.span, action.at);
    case 'report/setDraft':
      return setReportDraft(state, action.lang, action.draft, action.at);
    case 'report/setNoteTranslation':
      return setNoteTranslation(state, action.findingId, action.translation, action.at);
  }
}
