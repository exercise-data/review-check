/**
 * 테스트·샘플용 최소 PDF 생성기 (외부 라이브러리 없음).
 * 표준 Helvetica 폰트로 지정 좌표에 한 줄씩 텍스트를 찍는다. 실제 원고가 아닌 가짜 데이터 전용.
 * Node 24 타입 제거 실행(`node scripts/make-samples.ts`)에서도 쓰이므로 erasable TS 문법만 사용한다.
 */

export interface PdfText {
  x: number;
  y: number;
  text: string;
  size?: number;
}

export interface PdfPageSpec {
  texts: PdfText[];
}

const escapePdf = (s: string) =>
  s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

export function makePdf(pages: PdfPageSpec[], width = 612, height = 792): Uint8Array {
  const objects: string[] = [];
  const add = (body: string) => {
    objects.push(body);
    return objects.length; // 객체 번호 (1부터)
  };

  const catalogNo = add(''); // 나중에 채움
  const pagesNo = add('');
  const fontNo = add(
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  );

  const pageNos: number[] = [];
  for (const page of pages) {
    const stream = page.texts
      .map((t) => `BT /F1 ${t.size ?? 10} Tf ${t.x} ${t.y} Td (${escapePdf(t.text)}) Tj ET`)
      .join('\n');
    const contentNo = add(`<< /Length ${byteLength(stream)} >>\nstream\n${stream}\nendstream`);
    pageNos.push(
      add(
        `<< /Type /Page /Parent ${pagesNo} 0 R /MediaBox [0 0 ${width} ${height}] ` +
          `/Resources << /Font << /F1 ${fontNo} 0 R >> >> /Contents ${contentNo} 0 R >>`,
      ),
    );
  }
  objects[catalogNo - 1] = `<< /Type /Catalog /Pages ${pagesNo} 0 R >>`;
  objects[pagesNo - 1] =
    `<< /Type /Pages /Kids [${pageNos.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageNos.length} >>`;

  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(byteLength(out));
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefAt = byteLength(out);
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) out += `${String(off).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogNo} 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}

function byteLength(s: string): number {
  return new TextEncoder().encode(s).length;
}

/** 본문 줄들을 위에서 아래로 배치. lineNumbers 가 주어지면 왼쪽 여백에 줄번호를 찍는다 */
export function layoutLines(
  lines: string[],
  opts: {
    top?: number;
    step?: number;
    left?: number;
    startLineNo?: number | null;
    every?: number;
  } = {},
): PdfText[] {
  const top = opts.top ?? 740;
  const step = opts.step ?? 14;
  const left = opts.left ?? 72;
  const out: PdfText[] = [];
  let y = top;
  let lineNo = opts.startLineNo ?? null;
  for (const line of lines) {
    if (line === '') {
      y -= step; // 빈 줄 = 문단 간격
      continue;
    }
    if (lineNo !== null) {
      const every = opts.every ?? 1;
      if (lineNo % every === 0) out.push({ x: 40, y, text: String(lineNo), size: 8 });
      lineNo++;
    }
    out.push({ x: left, y, text: line });
    y -= step;
  }
  return out;
}
