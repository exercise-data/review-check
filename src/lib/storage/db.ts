import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { CaseFile, CaseSummary, ReviewerNo } from '../../types/case';
import type { ExtractedDoc } from '../extract/types';
import { DEFAULT_SETTINGS, type AppSettings } from '../../types/settings';
import { summarize } from '../../state/caseModel';

/**
 * IndexedDB — 이 컴퓨터의 이 브라우저에만 저장된다(외부 전송 없음).
 * 브라우저 데이터 삭제 시 함께 사라지므로 .json 내보내기를 병행 안내한다(PLAN 10절).
 */

/** 원고 = 'manuscript', 심사의견 = 'review-1' | 'review-2' | 'review-3' */
export type DocSlot = 'manuscript' | `review-${ReviewerNo}`;

/**
 * 원본 파일과 추출 결과. 원고 뷰어(4단계)가 원본을 다시 그려야 하므로 Blob 째 보관한다.
 * 작업 파일(.json)에는 들어가지 않는다 — 다른 컴퓨터에서는 파일을 다시 열어야 한다.
 */
export interface StoredDocument {
  key: string;
  caseId: string;
  slot: DocSlot;
  fileName: string;
  mimeType: string;
  blob: Blob;
  extracted: ExtractedDoc;
}

interface ReviewCheckDB extends DBSchema {
  cases: { key: string; value: CaseFile };
  summaries: { key: string; value: CaseSummary };
  settings: { key: 'app'; value: AppSettings };
  documents: { key: string; value: StoredDocument; indexes: { byCase: string } };
}

const DB_NAME = 'review-check';
const DB_VERSION = 2;

let dbPromise: Promise<IDBPDatabase<ReviewCheckDB>> | null = null;

function db() {
  dbPromise ??= openDB<ReviewCheckDB>(DB_NAME, DB_VERSION, {
    upgrade(database, oldVersion) {
      if (oldVersion < 1) {
        database.createObjectStore('cases', { keyPath: 'id' });
        database.createObjectStore('summaries', { keyPath: 'id' });
        database.createObjectStore('settings');
      }
      if (oldVersion < 2) {
        const docs = database.createObjectStore('documents', { keyPath: 'key' });
        docs.createIndex('byCase', 'caseId');
      }
    },
  });
  return dbPromise;
}

export async function listCaseSummaries(): Promise<CaseSummary[]> {
  const all = await (await db()).getAll('summaries');
  return all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function loadCase(id: string): Promise<CaseFile | undefined> {
  return (await db()).get('cases', id);
}

/** 케이스와 목록용 요약을 한 트랜잭션으로 저장 */
export async function saveCase(c: CaseFile): Promise<void> {
  const tx = (await db()).transaction(['cases', 'summaries'], 'readwrite');
  await Promise.all([
    tx.objectStore('cases').put(c),
    tx.objectStore('summaries').put(summarize(c)),
    tx.done,
  ]);
}

/** 결정 후 삭제 — 이 브라우저에서 해당 작업의 모든 기록(원본 파일·추출 텍스트 포함)을 지운다 */
export async function deleteCase(id: string): Promise<void> {
  const tx = (await db()).transaction(['cases', 'summaries', 'documents'], 'readwrite');
  const docKeys = await tx.objectStore('documents').index('byCase').getAllKeys(id);
  await Promise.all([
    tx.objectStore('cases').delete(id),
    tx.objectStore('summaries').delete(id),
    ...docKeys.map((k) => tx.objectStore('documents').delete(k)),
    tx.done,
  ]);
}

export function docKey(caseId: string, slot: DocSlot): string {
  return `${caseId}:${slot}`;
}

export async function saveDocument(doc: Omit<StoredDocument, 'key'>): Promise<void> {
  await (await db()).put('documents', { ...doc, key: docKey(doc.caseId, doc.slot) });
}

export async function loadDocument(
  caseId: string,
  slot: DocSlot,
): Promise<StoredDocument | undefined> {
  return (await db()).get('documents', docKey(caseId, slot));
}

export async function listDocuments(caseId: string): Promise<StoredDocument[]> {
  return (await db()).getAllFromIndex('documents', 'byCase', caseId);
}

export async function deleteDocument(caseId: string, slot: DocSlot): Promise<void> {
  await (await db()).delete('documents', docKey(caseId, slot));
}

export async function loadSettings(): Promise<AppSettings> {
  const stored = await (await db()).get('settings', 'app');
  return { ...DEFAULT_SETTINGS, ...stored };
}

export async function saveSettings(s: AppSettings): Promise<void> {
  await (await db()).put('settings', s, 'app');
}
