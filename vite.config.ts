import { defineConfig, type Plugin } from 'vitest/config';
import react from '@vitejs/plugin-react';

/**
 * 기밀성 불변조건(CLAUDE.md #1): 빌드 산출물에 CSP를 넣어
 * 실수로 추가된 외부 호출(fetch/XHR/WebSocket/외부 스크립트·폰트)을 브라우저가 차단하게 한다.
 *
 * - connect-src 'self' blob: — 같은 출처(페이지를 내려 준 정적 호스트)와 로컬 blob만 허용.
 *   PDF.js 워커·(추후) OCR 학습 데이터처럼 번들에 포함된 파일을 읽는 데 필요하다. 외부 도메인은 전부 차단.
 * - 개발 서버는 HMR용 WebSocket이 필요하므로 build 시에만 주입한다.
 *   (dev에서도 네트워크 탭 점검은 PLAN.md 11절 절차로 수행)
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self' data:",
  "connect-src 'self' blob:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

function cspPlugin(): Plugin {
  return {
    name: 'inject-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(
        '<meta charset="UTF-8" />',
        `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`,
      );
    },
  };
}

export default defineConfig({
  // GitHub Pages 등 하위 경로 정적 호스팅을 위해 상대 경로로 빌드
  base: './',
  plugins: [react(), cspPlugin()],
  build: {
    // 외부 CDN 없이 모든 의존성을 번들에 포함
    assetsInlineLimit: 0,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
