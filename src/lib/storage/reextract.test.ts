import { describe, expect, it, vi } from 'vitest';
import { EXTRACTOR_VERSION } from '../extract';
import type { ExtractedDoc } from '../extract/types';
import type { StoredDocument } from './db';
import { needsReextract, refreshStored } from './reextract';

const extracted = (over: Partial<ExtractedDoc> = {}): ExtractedDoc => ({
  source: 'pdf',
  pageCount: 1,
  pages: [],
  lines: [],
  lineNumbered: false,
  elapsedMs: 1,
  ...over,
});

const stored = (doc: ExtractedDoc): StoredDocument => ({
  key: 'case-1:manuscript',
  caseId: 'case-1',
  slot: 'manuscript',
  fileName: 'ms.pdf',
  mimeType: 'application/pdf',
  blob: new Blob(['%PDF-1.4']),
  extracted: doc,
});

describe('원고 재추출', () => {
  it('버전이 없거나(도입 전) 현재보다 낮으면 다시 추출 대상', () => {
    expect(needsReextract({})).toBe(true);
    expect(needsReextract({ extractorVersion: EXTRACTOR_VERSION - 1 })).toBe(true);
    expect(needsReextract({ extractorVersion: EXTRACTOR_VERSION })).toBe(false);
  });

  it('최신 결과는 그대로 쓰고 추출·저장하지 않는다', async () => {
    const doc = extracted({ extractorVersion: EXTRACTOR_VERSION });
    const extract = vi.fn();
    const save = vi.fn();
    const r = await refreshStored(stored(doc), extract, save);
    expect(r).toEqual({ doc, reextracted: false });
    expect(extract).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  it('오래된 결과는 저장된 원본 파일로 다시 추출해 같은 자리에 저장한다', async () => {
    const fresh = extracted({ extractorVersion: EXTRACTOR_VERSION, elapsedMs: 2 });
    const extract = vi.fn(async (file: File, type: ExtractedDoc['source']) => {
      expect(file.name).toBe('ms.pdf');
      expect(file.type).toBe('application/pdf');
      expect(type).toBe('pdf');
      return fresh;
    });
    const save = vi.fn<(doc: Omit<StoredDocument, 'key'>) => Promise<void>>(async () => {});
    const r = await refreshStored(stored(extracted()), extract, save);
    expect(r).toEqual({ doc: fresh, reextracted: true, fromVersion: 1 });
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ caseId: 'case-1', slot: 'manuscript', extracted: fresh }),
    );
    // key 는 저장 함수가 다시 만든다
    expect(save.mock.calls[0]![0]).not.toHaveProperty('key');
  });

  it('재추출에 실패하면 기존 결과로 계속(작업을 막지 않음)', async () => {
    const old = extracted();
    const save = vi.fn();
    const r = await refreshStored(
      stored(old),
      async () => {
        throw new Error('broken');
      },
      save,
    );
    expect(r).toEqual({ doc: old, reextracted: false });
    expect(save).not.toHaveBeenCalled();
  });
});
