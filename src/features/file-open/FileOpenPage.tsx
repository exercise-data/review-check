import { useContext, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { REVIEWER_NOS, type CaseFile, type ReviewerNo } from '../../types/case';
import { createCase, setManuscriptFile, setReviewFile } from '../../state/caseModel';
import {
  deleteDocument,
  listDocuments,
  saveCase,
  saveDocument,
  type DocSlot,
} from '../../lib/storage/db';
import { CaseContext } from '../../state/caseContext';
import { checkFile, describeExtractError, extractFile } from '../../lib/extract';
import { toSourceText } from '../../lib/extract/assemble';
import { ManuscriptIndex } from '../../lib/search/manuscriptIndex';
import { loadManuscriptFresh, needsReextract } from '../../lib/storage/reextract';
import { FileSlot, type SlotState } from './FileSlot';

/** 원고 30쪽 + 심사의견 3건 열기·색인 목표 시간 (PRD 성능 요구사항) */
const TARGET_MS = 10_000;

const SLOTS: DocSlot[] = ['manuscript', 'review-1', 'review-2', 'review-3'];
const reviewerOf = (slot: DocSlot): ReviewerNo => Number(slot.slice(-1)) as ReviewerNo;
const EMPTY: Record<DocSlot, SlotState> = {
  manuscript: { status: 'empty' },
  'review-1': { status: 'empty' },
  'review-2': { status: 'empty' },
  'review-3': { status: 'empty' },
};

/**
 * 화면 2 — 파일 열기 (F1·F2).
 * - 새 작업(/new): 파일을 메모리에서 읽어 두었다가 '작업 만들기' 때 한꺼번에 저장한다.
 * - 기존 작업(/case/:id/files): 슬롯을 채우는 즉시 저장한다(늦게 도착한 심사의견 추가).
 */
export function FileOpenPage() {
  const navigate = useNavigate();
  const ctx = useContext(CaseContext);
  const existing = ctx?.caseFile ?? null;
  const [manuscriptNo, setManuscriptNo] = useState('');
  const [title, setTitle] = useState('');
  const [slots, setSlots] = useState<Record<DocSlot, SlotState>>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 같은 슬롯에 파일을 연달아 넣었을 때 늦게 끝난 이전 작업이 덮어쓰지 않도록
  const generation = useRef<Record<DocSlot, number>>({
    manuscript: 0,
    'review-1': 0,
    'review-2': 0,
    'review-3': 0,
  });

  const existingId = existing?.id;
  useEffect(() => {
    if (!existingId) return;
    let alive = true;
    listDocuments(existingId)
      .then((docs) => {
        if (!alive) return;
        const next = { ...EMPTY };
        for (const d of docs) {
          next[d.slot] = {
            status: 'ready',
            fileName: d.fileName,
            blob: d.blob,
            doc: d.extracted,
            indexMs: 0,
          };
        }
        setSlots(next);
        // 원고가 오래된 추출 규칙으로 만든 것이면 다시 추출(상세 검토와 같은 경로·같은 결과)
        const ms = docs.find((d) => d.slot === 'manuscript');
        if (ms && needsReextract(ms.extracted)) {
          return loadManuscriptFresh(existingId).then((r) => {
            if (!alive || !r?.reextracted) return;
            setSlots((prev) => {
              const cur = prev.manuscript;
              return cur.status === 'ready' && cur.fileName === ms.fileName
                ? { ...prev, manuscript: { ...cur, doc: r.doc } }
                : prev;
            });
          });
        }
      })
      .catch(() => setError('저장된 파일 정보를 읽지 못했습니다.'));
    return () => {
      alive = false;
    };
  }, [existingId]);

  const setSlot = (slot: DocSlot, s: SlotState) => setSlots((prev) => ({ ...prev, [slot]: s }));

  async function handleFile(slot: DocSlot, file: File) {
    const gen = ++generation.current[slot];
    const check = checkFile(file, slot === 'manuscript' ? 'manuscript' : 'review');
    if (!check.ok) {
      setSlot(slot, { status: 'error', fileName: file.name, error: check.error });
      return;
    }
    setSlot(slot, { status: 'reading', fileName: file.name, done: 0, total: 0, unit: '쪽' });
    try {
      const doc = await extractFile(file, check.type, (p) => {
        if (generation.current[slot] === gen) {
          setSlot(slot, { status: 'reading', fileName: file.name, ...p });
        }
      });
      const t0 = performance.now();
      if (slot === 'manuscript') new ManuscriptIndex(doc); // 색인 생성 시간 측정 (검색 화면은 4단계)
      const indexMs = performance.now() - t0;
      if (generation.current[slot] !== gen) return;
      setSlot(slot, { status: 'ready', fileName: file.name, blob: file, doc, indexMs });

      if (existing && ctx) {
        // 기존 작업: 즉시 저장
        await saveDocument({
          caseId: existing.id,
          slot,
          fileName: file.name,
          mimeType: file.type,
          blob: file,
          extracted: doc,
        });
        const at = new Date().toISOString();
        if (slot === 'manuscript') {
          ctx.dispatch({
            type: 'manuscript/setFile',
            info: { fileName: file.name, fileType: check.type, pageCount: doc.pageCount },
            at,
          });
        } else {
          ctx.dispatch({
            type: 'review/setFile',
            reviewerNo: reviewerOf(slot),
            info: { fileName: file.name, pageCount: doc.pageCount, sourceText: toSourceText(doc) },
            at,
          });
        }
      }
    } catch (err) {
      if (generation.current[slot] !== gen) return;
      setSlot(slot, { status: 'error', fileName: file.name, error: describeExtractError(err) });
    }
  }

  async function clearSlot(slot: DocSlot) {
    generation.current[slot]++;
    setSlot(slot, { status: 'empty' });
    if (existing && ctx && slot !== 'manuscript') {
      await deleteDocument(existing.id, slot);
      ctx.dispatch({
        type: 'review/remove',
        reviewerNo: reviewerOf(slot),
        at: new Date().toISOString(),
      });
    }
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    if (!manuscriptNo.trim() || anyReading) return;
    setBusy(true);
    setError(null);
    try {
      const at = new Date().toISOString();
      let c: CaseFile = createCase({ manuscriptNo, title }, at);
      const toStore: { slot: DocSlot; s: Extract<SlotState, { status: 'ready' }> }[] = [];
      for (const slot of SLOTS) {
        const s = slots[slot];
        if (s.status !== 'ready') continue;
        toStore.push({ slot, s });
        c =
          slot === 'manuscript'
            ? setManuscriptFile(
                c,
                { fileName: s.fileName, fileType: s.doc.source, pageCount: s.doc.pageCount },
                at,
              )
            : setReviewFile(
                c,
                reviewerOf(slot),
                {
                  fileName: s.fileName,
                  pageCount: s.doc.pageCount,
                  sourceText: toSourceText(s.doc),
                },
                at,
              );
      }
      for (const { slot, s } of toStore) {
        await saveDocument({
          caseId: c.id,
          slot,
          fileName: s.fileName,
          mimeType: s.blob.type,
          blob: s.blob,
          extracted: s.doc,
        });
      }
      await saveCase(c);
      navigate(`/case/${c.id}/comments`);
    } catch {
      setError(
        '브라우저 저장소에 저장하지 못했습니다. 저장 공간이 부족하거나 시크릿 창일 수 있습니다.',
      );
      setBusy(false);
    }
  }

  const anyReading = SLOTS.some((s) => slots[s].status === 'reading');
  const readyStates = SLOTS.map((s) => slots[s]).filter(
    (s): s is Extract<SlotState, { status: 'ready' }> => s.status === 'ready',
  );
  const totalMs = readyStates.reduce((n, s) => n + s.doc.elapsedMs + s.indexMs, 0);
  const manuscriptReady = slots.manuscript.status === 'ready';
  const reviewCount = SLOTS.filter((s) => s !== 'manuscript' && slots[s].status === 'ready').length;

  const lockReason = (slot: DocSlot): string | undefined => {
    if (!existing) return undefined;
    if (slot === 'manuscript') {
      return existing.findings.some((f) => f.evidence.length > 0)
        ? '근거 구절이 지정되어 있어 교체할 수 없습니다'
        : undefined;
    }
    return existing.comments.some((c) => c.reviewerNo === reviewerOf(slot))
      ? '지적사항이 분리되어 있어 교체할 수 없습니다'
      : undefined;
  };

  return (
    <section className="page wide">
      <h1>파일 열기</h1>
      <p className="notice">
        🔒 원고와 심사의견은 이 브라우저 안에서만 읽고, 이 컴퓨터의 브라우저 저장소에만 보관합니다.
        서버 업로드나 외부 전송은 없습니다.
      </p>

      {!existing && (
        <div className="form-row">
          <label>
            <span>
              원고번호 <span className="req">*</span>
            </span>
            <input
              form="create-case"
              value={manuscriptNo}
              onChange={(e) => setManuscriptNo(e.target.value)}
              placeholder="예: JNL-2026-0123"
              autoFocus
            />
          </label>
          <label className="grow">
            제목
            <input form="create-case" value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
        </div>
      )}

      <div className="slots">
        <FileSlot
          title="원고"
          hint="PDF 또는 Word(.docx) 1개"
          accept=".pdf,.docx,application/pdf"
          state={slots.manuscript}
          lockedReason={lockReason('manuscript')}
          showLineInfo
          onFile={(f) => void handleFile('manuscript', f)}
        />
        {REVIEWER_NOS.map((n) => {
          const slot = `review-${n}` as const;
          return (
            <FileSlot
              key={slot}
              title={`심사자 ${n}`}
              hint="PDF 또는 Word(.docx) · 비워 두고 진행 가능"
              accept=".pdf,.docx,application/pdf"
              state={slots[slot]}
              lockedReason={lockReason(slot)}
              onFile={(f) => void handleFile(slot, f)}
              onClear={() => void clearSlot(slot)}
            />
          );
        })}
      </div>

      {readyStates.length > 0 && (
        <p className={`small ${totalMs > TARGET_MS ? 'warn' : 'muted'}`}>
          읽기·색인 합계 {(totalMs / 1000).toFixed(1)}초
          {totalMs > TARGET_MS && ' — 목표(10초)를 넘었습니다. 파일이 크거나 스캔본일 수 있습니다.'}
        </p>
      )}
      {error && <p className="error">{error}</p>}

      <div className="next-step">
        {existing ? (
          <Link to="../comments" className={`btn ${anyReading ? '' : 'primary'}`}>
            다음: 지적사항 정리 →
          </Link>
        ) : (
          // 입력란은 위쪽에 있지만 form 속성으로 이 form 에 묶여 있어 Enter 로 바로 만들 수 있다
          <form id="create-case" onSubmit={onCreate} className="actions">
            <span className="muted small">
              {!manuscriptNo.trim()
                ? '원고번호를 입력하세요.'
                : !manuscriptReady
                  ? '원고 파일 없이도 만들 수 있지만, 근거 대조를 하려면 원고가 필요합니다.'
                  : reviewCount === 0
                    ? '심사의견은 나중에 추가할 수 있습니다.'
                    : `원고 + 심사의견 ${reviewCount}건`}
            </span>
            <button className="btn primary" disabled={busy || anyReading || !manuscriptNo.trim()}>
              {anyReading ? '파일 읽는 중…' : '작업 만들고 지적사항 정리로 →'}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
