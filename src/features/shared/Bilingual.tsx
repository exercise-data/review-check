import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { isKoreanText, translationStore } from '../../lib/translate/translator';

/**
 * 지적사항 원문 + 한국어 번역(참고용) 병기. 원문이 한국어면 원문만 보인다.
 * 원문 영역은 그대로 두어(드래그 선택·나누기 클릭 위치가 원문 기준) 번역은 아래 별도 블록에 둔다.
 */
export function Bilingual({ text, original }: { text: string; original: ReactNode }) {
  const status = useSyncExternalStore(translationStore.subscribe, translationStore.getStatus);
  const korean = isKoreanText(text);

  useEffect(() => {
    if (!korean) void translationStore.check();
  }, [korean]);

  return (
    <div className="bilingual">
      {original}
      {!korean && <Translation text={text} status={status} />}
    </div>
  );
}

function Translation({
  text,
  status,
}: {
  text: string;
  status: ReturnType<typeof translationStore.getStatus>;
}) {
  const [result, setResult] = useState<{ text: string; value: string | null } | null>(() => {
    const hit = translationStore.cached(text);
    return hit !== undefined ? { text, value: hit } : null;
  });
  const progress = useSyncExternalStore(translationStore.subscribe, translationStore.getProgress);

  useEffect(() => {
    if (status !== 'ready') return;
    let alive = true;
    translationStore
      .translate(text)
      .then((v) => alive && setResult({ text, value: v }))
      .catch(() => alive && setResult({ text, value: null }));
    return () => {
      alive = false;
    };
  }, [text, status]);

  const label = (
    <span
      className="ko-label"
      title="브라우저 내장 번역으로 이 컴퓨터 안에서 번역했습니다. 판정은 원문 기준으로 하세요."
    >
      한국어 (기계 번역·참고용)
    </span>
  );

  if (status === 'unsupported' || status === 'unavailable') {
    return (
      <p className="ko-text muted small">
        {label} 이 브라우저는 내장 번역(영어→한국어)을 지원하지 않습니다. Chrome·Edge 최신 버전에서
        한국어 번역이 함께 표시됩니다.
      </p>
    );
  }
  if (status === 'downloadable') {
    return (
      <p className="ko-text small">
        {label}{' '}
        <button
          type="button"
          className="btn small"
          onClick={() => void translationStore.enable()}
          title="브라우저가 번역 모델을 한 번 내려받습니다. 원고·심사의견 내용은 전송되지 않습니다."
        >
          한국어 번역 켜기
        </button>
      </p>
    );
  }
  if (status === 'downloading') {
    return (
      <p className="ko-text muted small">
        {label} 번역 모델 준비 중… {progress > 0 && `${Math.round(progress * 100)}%`}
      </p>
    );
  }
  if (status === 'error') {
    return (
      <p className="ko-text warn small">
        {label} 번역 모델을 준비하지 못했습니다.{' '}
        <button type="button" className="btn small" onClick={() => void translationStore.enable()}>
          다시 시도
        </button>
      </p>
    );
  }
  const current = result?.text === text ? result : null;
  return (
    <div className="ko-text">
      {label}
      {current === null ? (
        <p className="muted small">번역 중…</p>
      ) : current.value === null ? (
        <p className="warn small">이 지적사항은 번역하지 못했습니다.</p>
      ) : (
        <p className="raw-text">{current.value}</p>
      )}
    </div>
  );
}
