import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { CaseFile, CaseSummary } from '../../types/case';
import { DEFAULT_SETTINGS, type AppSettings } from '../../types/settings';
import { summarize } from '../../state/caseModel';

/**
 * IndexedDB — 이 컴퓨터의 이 브라우저에만 저장된다(외부 전송 없음).
 * 브라우저 데이터 삭제 시 함께 사라지므로 .json 내보내기를 병행 안내한다(PLAN 10절).
 */
interface ReviewCheckDB extends DBSchema {
  cases: { key: string; value: CaseFile };
  summaries: { key: string; value: CaseSummary };
  settings: { key: 'app'; value: AppSettings };
}

const DB_NAME = 'review-check';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<ReviewCheckDB>> | null = null;

function db() {
  dbPromise ??= openDB<ReviewCheckDB>(DB_NAME, DB_VERSION, {
    upgrade(database) {
      database.createObjectStore('cases', { keyPath: 'id' });
      database.createObjectStore('summaries', { keyPath: 'id' });
      database.createObjectStore('settings');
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

/** 결정 후 삭제 — 이 브라우저에서 해당 작업의 모든 기록을 지운다 */
export async function deleteCase(id: string): Promise<void> {
  const tx = (await db()).transaction(['cases', 'summaries'], 'readwrite');
  await Promise.all([
    tx.objectStore('cases').delete(id),
    tx.objectStore('summaries').delete(id),
    tx.done,
  ]);
}

export async function loadSettings(): Promise<AppSettings> {
  const stored = await (await db()).get('settings', 'app');
  return { ...DEFAULT_SETTINGS, ...stored };
}

export async function saveSettings(s: AppSettings): Promise<void> {
  await (await db()).put('settings', s, 'app');
}
