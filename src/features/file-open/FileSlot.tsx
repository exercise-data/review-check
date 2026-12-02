import { useRef, useState } from 'react';
import type { ExtractedDoc } from '../../lib/extract/types';

export type SlotState =
  | { status: 'empty' }
  | { status: 'reading'; fileName: string; done: number; total: number; unit: string }
  | { status: 'ready'; fileName: string; blob: Blob; doc: ExtractedDoc; indexMs: number }
  | { status: 'error'; fileName: string; error: string };

interface Props {
  title: string;
  hint: string;
  accept: string;
  state: SlotState;
  /** 교체·비우기를 막는 이유 (예: 이미 지적사항이 분리됨) */
  lockedReason?: string;
  showLineInfo?: boolean;
  onFile: (file: File) => void;
  onClear?: () => void;
}

/** 파일 슬롯 — 클릭 또는 드래그 앤 드롭. 파일은 브라우저 메모리에서만 읽는다 */
export function FileSlot({
  title,
  hint,
  accept,
  state,
  lockedReason,
  showLineInfo,
  onFile,
  onClear,
}: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const canPick = !lockedReason && state.status !== 'reading';

  return (
    <div
      className={`slot is-${state.status} ${over ? 'drag-over' : ''}`}
      onDragOver={(e) => {
        if (!canPick) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files[0];
        if (f && canPick) onFile(f);
      }}
    >
      <div className="slot-head">
        <strong>{title}</strong>
        <span className="muted small">{hint}</span>
      </div>

      {state.status === 'empty' && (
        <button
          type="button"
          className="slot-drop"
          onClick={() => input.current?.click()}
          disabled={!canPick}
        >
          여기에 파일을 끌어다 놓거나
          <br />
          <u>클릭해서 선택</u>
        </button>
      )}

      {state.status === 'reading' && (
        <div className="slot-body">
          <div className="truncate" title={state.fileName}>
            {state.fileName}
          </div>
          <progress value={state.done} max={state.total || 1} />
          <div className="muted small" role="status">
            {state.total > 0 ? `${state.done}/${state.total}${state.unit} 읽는 중…` : '여는 중…'}
          </div>
        </div>
      )}

      {state.status === 'ready' && <ReadyInfo state={state} showLineInfo={showLineInfo} />}

      {state.status === 'error' && (
        <div className="slot-body">
          <div className="truncate" title={state.fileName}>
            {state.fileName}
          </div>
          <p className="error small">{state.error}</p>
        </div>
      )}

      {(state.status === 'ready' || state.status === 'error') && (
        <div className="slot-actions">
          {lockedReason ? (
            <span className="muted small">{lockedReason}</span>
          ) : (
            <>
              <button type="button" className="btn small" onClick={() => input.current?.click()}>
                다른 파일로 교체
              </button>
              {onClear && (
                <button type="button" className="btn small" onClick={onClear}>
                  비우기
                </button>
              )}
            </>
          )}
        </div>
      )}

      <input
        ref={input}
        type="file"
        accept={accept}
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFile(f);
          e.target.value = '';
        }}
      />
    </div>
  );
}

function ReadyInfo({
  state,
  showLineInfo,
}: {
  state: Extract<SlotState, { status: 'ready' }>;
  showLineInfo?: boolean;
}) {
  const { doc } = state;
  const noTextPages = doc.pages.filter((p) => p.noText).map((p) => p.page);
  const captions = doc.lines.filter((l) => l.kind === 'caption').length;
  const headings = doc.lines.filter((l) => l.kind === 'heading').length;

  return (
    <div className="slot-body">
      <div className="truncate" title={state.fileName}>
        ✓ {state.fileName}
      </div>
      <ul className="facts small">
        <li>
          {/* Word 는 줄바꿈만으로 나눈 문서도 있어 문단 수가 줄 수와 다를 수 있다 — 개수는 아래 줄 수 하나로 */}
          {doc.pageCount !== null ? `${doc.pageCount}쪽` : 'Word · 쪽 구분 없음'}
        </li>
        <li>텍스트 {doc.lines.length}줄</li>
        {showLineInfo && doc.source === 'pdf' && (
          <li>{doc.lineNumbered ? '줄번호 인식됨' : '줄번호 없음(쪽 단위로 위치 표시)'}</li>
        )}
        {showLineInfo && (
          <li>
            절 제목 {headings}개 · 표·그림 캡션 {captions}개
          </li>
        )}
        <li className="muted">{((doc.elapsedMs + state.indexMs) / 1000).toFixed(1)}초</li>
      </ul>
      {noTextPages.length > 0 && (
        <p className="warn small">
          글자를 읽을 수 없는 쪽(스캔본 의심): {noTextPages.join(', ')}쪽 — 이 쪽은 검색되지
          않습니다.
        </p>
      )}
      {doc.lines.length === 0 && (
        <p className="error small">
          텍스트를 하나도 읽지 못했습니다. 스캔본이면 텍스트가 있는 PDF로 다시 받아 주세요.
        </p>
      )}
      <details className="preview">
        <summary className="small">추출 텍스트 확인</summary>
        <ol className="preview-lines">
          {doc.lines.slice(0, 60).map((l) => (
            <li key={l.id} className={`kind-${l.kind} ${l.gapBefore ? 'gap' : ''}`}>
              <span className="loc">
                {l.page !== null ? `p.${l.page}` : `¶${l.indexInPage + 1}`}
                {l.lineNo !== null ? ` l.${l.lineNo}` : ''}
              </span>
              {l.text}
            </li>
          ))}
        </ol>
        {doc.lines.length > 60 && <p className="muted small">… 외 {doc.lines.length - 60}줄</p>}
      </details>
    </div>
  );
}
