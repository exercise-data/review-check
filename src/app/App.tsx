import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { SettingsProvider } from '../state/SettingsProvider';
import { AppLayout } from './AppLayout';
import { CaseLayout } from './CaseLayout';
import { CaseListPage } from '../features/case-list/CaseListPage';
import { FileOpenPage } from '../features/file-open/FileOpenPage';
import { CommentSplitPage } from '../features/comment-split/CommentSplitPage';
import { ReviewPage } from '../features/review/ReviewPage';
import { ReportPage } from '../features/report/ReportPage';

/**
 * 화면 흐름: 작업 목록 → 파일 열기 → 지적사항 정리 → 상세 검토 → 리포트
 *
 * HashRouter 를 쓰는 이유: 정적 호스팅(GitHub Pages)에서 서버 라우팅 설정 없이 새로고침·직접 링크가 동작하고,
 * 경로 정보(#/case/…)가 서버 요청에 실리지 않는다.
 */
export function App() {
  return (
    <SettingsProvider>
      <HashRouter>
        <Routes>
          <Route element={<AppLayout />}>
            <Route index element={<CaseListPage />} />
            <Route path="new" element={<FileOpenPage />} />
            <Route path="case/:caseId" element={<CaseLayout />}>
              <Route index element={<Navigate to="comments" replace />} />
              <Route path="files" element={<FileOpenPage />} />
              <Route path="comments" element={<CommentSplitPage />} />
              <Route path="review" element={<ReviewPage />} />
              <Route path="report" element={<ReportPage />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </HashRouter>
    </SettingsProvider>
  );
}
