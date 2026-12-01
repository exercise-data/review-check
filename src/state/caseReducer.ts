import type { CaseFile, Manuscript, ReviewerNo } from '../types/case';
import {
  removeReviewFile,
  setCommentOpinion,
  setManuscriptFile,
  setReviewFile,
  updateFinding,
  updateManuscript,
  type FindingPatch,
  type ManuscriptFileInfo,
  type ReviewFileInfo,
} from './caseModel';

/**
 * 열려 있는 작업 1건의 상태 전이. `at`(ISO 시각)을 액션에 담아 리듀서를 결정적으로 유지한다.
 * 지적사항 합치기·나누기·삭제 액션은 3단계(PLAN 6절)에서 추가한다.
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
  | { type: 'comment/setOpinion'; commentId: string; isOpinion: boolean; at: string };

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
  }
}
