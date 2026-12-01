import { useCase } from '../../state/caseContext';

/** 화면 5 — 리포트 (F8, PLAN 9절). 누락 경고·문안 초안·Word/PDF 저장은 5단계에서 구현한다. */
export function ReportPage() {
  const { caseFile } = useCase();
  const reviewed = caseFile.findings.filter((f) => f.reviewed);

  return (
    <section className="page">
      <h1>리포트</h1>
      {reviewed.length === 0 ? (
        <div className="empty">
          <p>리포트에 넣을 판정이 없습니다.</p>
          <p className="muted">
            리포트에는 상세 검토에서 <b>검토 완료</b>로 표시한 판정만 들어갑니다.
          </p>
        </div>
      ) : (
        <p>검토 완료 판정 {reviewed.length}건</p>
      )}
    </section>
  );
}
