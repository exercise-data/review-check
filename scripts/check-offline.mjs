// 빌드 산출물(dist) 기밀성 점검 — PLAN.md 11절의 자동화 가능한 부분.
//  1) index.html 에 CSP 메타 태그가 있고 connect-src 가 외부 도메인을 허용하지 않는가
//  2) index.html 이 외부 스크립트·스타일·폰트를 참조하지 않는가
//  3) 번들 JS/CSS 에서 외부 URL을 로드하는 코드 패턴을 목록으로 보여 준다(수동 검토용, 실패 아님)
// 이 스크립트가 통과해도 배포 전 개발자 도구 Network 탭 점검(전체 플로우)은 반드시 수행한다.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const DIST = 'dist';
let failed = false;
const fail = (msg) => {
  failed = true;
  console.error(`✗ ${msg}`);
};
const ok = (msg) => console.log(`✓ ${msg}`);

if (!existsSync(join(DIST, 'index.html'))) {
  console.error('dist/index.html 이 없습니다. 먼저 `npm run build` 를 실행하세요.');
  process.exit(1);
}

const html = readFileSync(join(DIST, 'index.html'), 'utf8');

const csp = html.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/);
if (!csp) {
  fail('CSP 메타 태그가 없습니다.');
} else {
  const connect = csp[1]
    .split(';')
    .map((s) => s.trim())
    .find((s) => s.startsWith('connect-src'));
  if (!connect) fail('CSP 에 connect-src 가 없습니다(default-src 로 대체되더라도 명시할 것).');
  else if (/https?:|\*|wss?:/.test(connect)) fail(`connect-src 가 외부를 허용합니다: ${connect}`);
  else ok(`CSP ${connect}`);
}

const externalRefs = [...html.matchAll(/\b(?:src|href)="((?:https?:)?\/\/[^"]+)"/g)].map(
  (m) => m[1],
);
if (externalRefs.length > 0) fail(`index.html 외부 리소스 참조: ${externalRefs.join(', ')}`);
else ok('index.html 외부 리소스 참조 없음');

const assetsDir = join(DIST, 'assets');
const assets = existsSync(assetsDir) ? readdirSync(assetsDir) : [];
const cssExternal = [];
for (const f of assets.filter((a) => a.endsWith('.css'))) {
  const css = readFileSync(join(assetsDir, f), 'utf8');
  for (const m of css.matchAll(/(?:url\(|@import\s+)["']?(https?:\/\/[^"')\s]+)/g))
    cssExternal.push(`${f}: ${m[1]}`);
}
if (cssExternal.length > 0) fail(`CSS 외부 리소스: ${cssExternal.join(', ')}`);
else ok('CSS 외부 리소스 없음');

const NETWORK_PATTERNS = /\b(fetch\(|XMLHttpRequest|sendBeacon|new WebSocket|EventSource\()/g;
const notes = [];
for (const f of assets.filter((a) => a.endsWith('.js') || a.endsWith('.mjs'))) {
  const js = readFileSync(join(assetsDir, f), 'utf8');
  const hits = new Set([...js.matchAll(NETWORK_PATTERNS)].map((m) => m[1]));
  if (hits.size > 0) notes.push(`${f}: ${[...hits].join(', ')}`);
}
if (notes.length > 0) {
  console.log(
    'ℹ 번들에 네트워크 API 이름이 포함된 파일(라이브러리 내부 코드일 수 있음 — CSP가 외부 호출을 차단):',
  );
  for (const n of notes) console.log(`   ${n}`);
}

if (failed) {
  console.error('\n기밀성 점검 실패.');
  process.exit(1);
}
console.log('\n기밀성 자동 점검 통과. 배포 전 Network 탭 수동 점검도 수행하세요.');
