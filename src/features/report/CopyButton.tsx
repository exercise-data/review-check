import { useEffect, useState } from 'react';
import { copyText } from '../../lib/clipboard';

/**
 * 텍스트를 이 컴퓨터의 클립보드로 복사(외부 전송 없음) — 투고시스템 양식에 맞춰 붙여 넣고 편집하도록.
 * 인쇄물에는 나오지 않는다(no-print).
 */
export function CopyButton({
  text,
  label = '복사',
  title,
}: {
  text: () => string;
  label?: string;
  title?: string;
}) {
  const [state, setState] = useState<'idle' | 'done' | 'error'>('idle');

  useEffect(() => {
    if (state === 'idle') return;
    const t = window.setTimeout(() => setState('idle'), 1800);
    return () => window.clearTimeout(t);
  }, [state]);

  return (
    <button
      type="button"
      className="btn small no-print copy-btn"
      title={title ?? '이 컴퓨터의 클립보드로 복사합니다 — 투고시스템에 붙여 넣고 편집하세요.'}
      onClick={() => {
        copyText(text()).then(
          () => setState('done'),
          () => setState('error'),
        );
      }}
    >
      {state === 'done' ? '복사됨 ✓' : state === 'error' ? '복사 실패' : label}
    </button>
  );
}
