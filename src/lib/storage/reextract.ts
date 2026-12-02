import { EXTRACTOR_VERSION, extractFile } from '../extract';
import type { ExtractedDoc } from '../extract/types';
import { loadDocument, saveDocument, type StoredDocument } from './db';

/**
 * 추출 규칙이 바뀐 뒤 기존 작업의 원고를 저장된 원본 파일(Blob)로 다시 추출한다.
 * 모두 브라우저 안에서 처리하며 외부로 보내지 않는다.
 *
 * - **원고만** 다시 추출한다. 심사의견은 추출 원문(Review.sourceText)에 지적사항 경계(span)가 묶여 있어,
 *   다시 추출하면 편집위원이 확인한 분리 결과가 어긋날 수 있다.
 * - 작업 파일(판정·근거·이력)은 건드리지 않는다. 근거의 줄 ID(lineRange)는 뷰어 보조 정보라
 *   줄 구성이 바뀌면 근거 구절로 새 위치를 찾는다(`evidenceLineIds`).
 * - 재추출에 실패하면 기존 추출 결과를 그대로 쓴다(작업을 막지 않음).
 */

export function needsReextract(doc: Pick<ExtractedDoc, 'extractorVersion'>): boolean {
  return (doc.extractorVersion ?? 1) < EXTRACTOR_VERSION;
}

export interface FreshManuscript {
  doc: ExtractedDoc;
  /** 이번에 다시 추출했는가 — 화면 안내용 */
  reextracted: boolean;
  /** 이전 규칙 버전(다시 추출했을 때) */
  fromVersion?: number;
}

type Extract = (file: File, type: ExtractedDoc['source']) => Promise<ExtractedDoc>;
type Save = (doc: Omit<StoredDocument, 'key'>) => Promise<void>;

/** 저장된 원고 1건을 필요하면 다시 추출해 저장한다(순수 흐름 — 추출·저장 함수를 주입) */
export async function refreshStored(
  stored: StoredDocument,
  extract: Extract,
  save: Save,
): Promise<FreshManuscript> {
  const old = stored.extracted;
  if (!needsReextract(old)) return { doc: old, reextracted: false };
  try {
    const file = new File([stored.blob], stored.fileName, { type: stored.mimeType });
    const doc = await extract(file, old.source);
    await save({
      caseId: stored.caseId,
      slot: stored.slot,
      fileName: stored.fileName,
      mimeType: stored.mimeType,
      blob: stored.blob,
      extracted: doc,
    });
    return { doc, reextracted: true, fromVersion: old.extractorVersion ?? 1 };
  } catch {
    return { doc: old, reextracted: false };
  }
}

/** 같은 작업을 두 화면이 동시에 열어도 한 번만 재추출하도록 */
const pending = new Map<string, Promise<FreshManuscript | null>>();

/** 작업의 원고 추출 결과 — 오래된 규칙으로 만든 것이면 다시 추출해 돌려준다. 원고가 없으면 null */
export function loadManuscriptFresh(caseId: string): Promise<FreshManuscript | null> {
  const running = pending.get(caseId);
  if (running) return running;
  const p = (async () => {
    const stored = await loadDocument(caseId, 'manuscript');
    if (!stored) return null;
    return refreshStored(stored, (f, t) => extractFile(f, t), saveDocument);
  })().finally(() => pending.delete(caseId));
  pending.set(caseId, p);
  return p;
}
