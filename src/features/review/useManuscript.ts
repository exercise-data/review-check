import { useEffect, useMemo, useState } from 'react';
import type { ExtractedDoc } from '../../lib/extract/types';
import { loadDocument } from '../../lib/storage/db';
import { ManuscriptIndex } from '../../lib/search/manuscriptIndex';

export type ManuscriptState =
  | { status: 'loading' }
  | { status: 'missing' }
  | { status: 'ready'; doc: ExtractedDoc; index: ManuscriptIndex };

/**
 * IndexedDB 에 저장된 원고 추출 결과를 읽고 검색 색인을 메모리에 만든다.
 * 다른 컴퓨터에서 불러온 작업처럼 원고가 없으면 'missing' — 파일 열기에서 다시 열어야 한다.
 */
export function useManuscript(caseId: string, fileName: string | null): ManuscriptState {
  const key = `${caseId}\n${fileName ?? ''}`;
  const [loaded, setLoaded] = useState<{ key: string; doc: ExtractedDoc | null } | null>(null);

  useEffect(() => {
    let alive = true;
    loadDocument(caseId, 'manuscript')
      .then((d) => alive && setLoaded({ key, doc: d?.extracted ?? null }))
      .catch(() => alive && setLoaded({ key, doc: null }));
    return () => {
      alive = false;
    };
  }, [caseId, key]);

  const doc = loaded?.key === key ? loaded.doc : undefined;
  const index = useMemo(() => (doc ? new ManuscriptIndex(doc) : null), [doc]);

  if (doc === undefined) return { status: 'loading' };
  if (doc === null || !index) return { status: 'missing' };
  return { status: 'ready', doc, index };
}
