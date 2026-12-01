import { useCase } from '../../state/caseContext';

/**
 * 화면 4 — 상세 검토 (F5·F6·F7, PLAN 7절). 이 프로젝트의 핵심 화면.
 * 3분할 고정: 상단 필터·진행률 / 좌상 지적사항 카드 / 좌하 키워드 검색 결과 / 우 원고 뷰어.
 * 판정·근거·의견에 필요한 정보는 이 화면 안에서 끝나야 한다 — 다른 화면으로 밀어내지 말 것.
 */
export function ReviewPage() {
  const { caseFile } = useCase();
  const hasComments = caseFile.comments.length > 0;

  return (
    <section className="review-layout">
      <div className="review-toolbar">
        <span className="muted">필터(심사자·판정)와 진행률은 4단계에서 연결됩니다.</span>
      </div>
      <div className="review-cards pane">
        <h2>지적사항</h2>
        <p className="muted">
          {hasComments
            ? '지적사항 카드(원문·위치 링크·판정 버튼·의견)가 여기에 표시됩니다.'
            : '지적사항이 없습니다. 지적사항 정리 단계를 먼저 마치세요.'}
        </p>
      </div>
      <div className="review-search pane">
        <h2>키워드 검색</h2>
        <p className="muted">지적사항의 단어를 골라 원고 전체에서 찾은 결과가 여기에 표시됩니다.</p>
      </div>
      <div className="review-viewer pane">
        <h2>원고</h2>
        <p className="muted">
          {caseFile.manuscript.fileName
            ? caseFile.manuscript.fileName
            : '원고 파일이 아직 열리지 않았습니다.'}
        </p>
      </div>
    </section>
  );
}
