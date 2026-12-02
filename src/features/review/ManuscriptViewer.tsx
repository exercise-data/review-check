import { memo, useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import type { ExtractedDoc, ExtractedLine } from '../../lib/extract/types';
import type { CharRange } from '../../lib/locate/evidence';

export interface NavTarget {
  anchor: number;
  lineIds: readonly number[];
  /** 같은 위치로 다시 이동해도 스크롤되도록 매번 바뀌는 값 */
  seq: number;
}

/** 줄별 표시: 현재 지적사항의 근거(판정 색), 필터에 보이는 다른 지적사항의 근거 표지 */
export interface LineMark {
  current: boolean;
  /** 판정 색상 CSS 변수 (미판정이면 null) */
  color: string | null;
  labels: string[];
  /**
   * 현재 지적사항 근거 구절이 이 줄에서 차지하는 글자 범위. 있으면 그 부분만 칠하고,
   * 없으면(구절 위치를 못 찾음) 줄 전체를 칠한다
   */
  range?: CharRange;
}

export interface ViewerSelection {
  firstLineId: number;
  lastLineId: number;
  quote: string;
}

interface Props {
  doc: ExtractedDoc;
  nav: NavTarget | null;
  marks: ReadonlyMap<number, LineMark>;
  onSelect: (sel: ViewerSelection | null) => void;
  header?: ReactNode;
}

const lineIdOf = (node: Node | null): number | null => {
  const el = node instanceof Element ? node : node?.parentElement;
  const lineEl = el?.closest<HTMLElement>('[data-line-id]');
  return lineEl ? Number(lineEl.dataset.lineId) : null;
};

/**
 * 원고 뷰어 — 추출된 텍스트를 쪽·줄번호와 함께 보여 준다(PDF·Word 공통).
 * 구절을 드래그해 고르면 onSelect 로 알려 근거 지정·검색에 쓴다.
 */
export const ManuscriptViewer = memo(function ManuscriptViewer({
  doc,
  nav,
  marks,
  onSelect,
  header,
}: Props) {
  const box = useRef<HTMLDivElement>(null);
  const navSet = new Set(nav?.lineIds ?? []);

  // 이동 대상(anchor)이나 이동 요청 번호(seq)가 바뀔 때만 스크롤 — nav 객체는 렌더마다 새로 만들어질 수 있다
  const anchor = nav?.anchor;
  const seq = nav?.seq;
  useEffect(() => {
    if (anchor === undefined) return;
    box.current
      ?.querySelector(`[data-line-id="${anchor}"]`)
      ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [anchor, seq]);

  const handleMouseUp = () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !box.current) return onSelect(null);
    if (!box.current.contains(sel.anchorNode) || !box.current.contains(sel.focusNode)) {
      return onSelect(null);
    }
    const a = lineIdOf(sel.anchorNode);
    const b = lineIdOf(sel.focusNode);
    const quote = sel.toString();
    if (a === null || b === null || !quote.trim()) return onSelect(null);
    onSelect({ firstLineId: Math.min(a, b), lastLineId: Math.max(a, b), quote });
  };

  let prevPage: number | null | undefined;
  const rows: ReactNode[] = [];
  for (const l of doc.lines) {
    if (l.page !== prevPage && l.page !== null) {
      rows.push(
        <div key={`p${l.page}`} className="ms-page" aria-hidden="true">
          {l.page}쪽
        </div>,
      );
    }
    prevPage = l.page;
    rows.push(<Line key={l.id} line={l} nav={navSet.has(l.id)} mark={marks.get(l.id)} />);
  }

  return (
    <div className="ms-viewer">
      {header}
      <div
        ref={box}
        className={`ms-lines${doc.lineNumbered ? ' numbered' : ''}`}
        onMouseUp={handleMouseUp}
      >
        {rows}
      </div>
    </div>
  );
});

function Line({ line, nav, mark }: { line: ExtractedLine; nav: boolean; mark?: LineMark }) {
  const cls = ['ms-line', line.kind, line.gapBefore ? 'gap' : '', nav ? 'nav-target' : ''];
  const range = mark?.current ? mark.range : undefined;
  if (mark?.current) cls.push('ev-current', range ? 'ev-part' : 'ev-whole');
  else if (mark) cls.push('ev-other');
  const t = line.text;
  return (
    <div
      className={cls.filter(Boolean).join(' ')}
      data-line-id={line.id}
      style={mark?.color ? ({ '--mark': `var(${mark.color})` } as CSSProperties) : undefined}
      title={mark ? `근거: ${mark.labels.join(', ')}` : undefined}
    >
      <span className="ln">{line.lineNo ?? ''}</span>
      <span className="lt">
        {range ? (
          <>
            {t.slice(0, range.start)}
            <mark className="ev-quote">{t.slice(range.start, range.end)}</mark>
            {t.slice(range.end)}
          </>
        ) : (
          t
        )}
      </span>
    </div>
  );
}
