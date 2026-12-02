import { useEffect, useMemo, useState } from 'react';
import type { ExtractedDoc } from '../../lib/extract/types';
import { loadManuscriptFresh } from '../../lib/storage/reextract';
import { ManuscriptIndex } from '../../lib/search/manuscriptIndex';

export type ManuscriptState =
  | { status: 'loading' }
  | { status: 'missing' }
  | {
      status: 'ready';
      doc: ExtractedDoc;
      index: ManuscriptIndex;
      /** 추출 규칙이 바뀌어 이번에 원본 파일로 다시 추출했으면 true — 화면 안내용 */
      reextracted: boolean;
    };

/**
 * IndexedDB 에 저장된 원고 추출 결과를 읽고 검색 색인을 메모리에 만든다.
 * 오래된 추출 규칙으로 만든 결과면 저장된 원본 파일로 다시 추출한다(이 브라우저 안에서).
 * 다른 컴퓨터에서 불러온 작업처럼 원고가 없으면 'missing' — 파일 열기에서 다시 열어야 한다.
 */
export function useManuscript(caseId: string, fileName: string | null): ManuscriptState {
  const key = `${caseId}\n${fileName ?? ''}`;
  const [loaded, setLoaded] = useState<{
    key: string;
    doc: ExtractedDoc | null;
    reextracted: boolean;
  } | null>(null);

  useEffect(() => {
    let alive = true;
    loadManuscriptFresh(caseId)
      .then(
        (r) =>
          alive && setLoaded({ key, doc: r?.doc ?? null, reextracted: r?.reextracted ?? false }),
      )
      .catch(() => alive && setLoaded({ key, doc: null, reextracted: false }));
    return () => {
      alive = false;
    };
  }, [caseId, key]);

  const doc = loaded?.key === key ? loaded.doc : undefined;
  const index = useMemo(() => (doc ? new ManuscriptIndex(doc) : null), [doc]);

  if (doc === undefined) return { status: 'loading' };
  if (doc === null || !index) return { status: 'missing' };
  return { status: 'ready', doc, index, reextracted: loaded?.reextracted ?? false };
}
