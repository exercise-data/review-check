# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 현재 상태

`PLAN.md` 로드맵 6단계까지 완료: F1~F9 MVP, 기밀성 검증, 추출 회귀 테스트, GitHub Pages 배포(`https://exercise-data.github.io/review-check/`, `main` 푸시 시 `.github/workflows/deploy.yml`로 lint·test·build·check:offline 통과 후 자동 배포), 예시 논문(`samples/private/`)으로 배포 주소에서 전체 흐름 시험·재점검. 시험에서 나온 개선 후보·원고 자동 재추출·0절 UX 원칙 점검까지 완료. PRD 미결 사항은 2026-12-02 모두 결정·반영(아래 "미결 사항" 절). OCR은 필요할 때 만들기로 보류. 다음 단계는 MVP 실사용 → 그 결과로 7단계(F10~F12) 범위 결정. **작업을 재개할 때는 `PLAN.md` 맨 앞의 "▶ 다음에 시작할 일" 절부터 확인할 것.** React 19 + Vite + TypeScript. 이 저장소는 소유권을 기록하지 않는 드라이브(E:)에 있어 git 명령에 `-c safe.directory=E:/0_Vibe_Coding/Dev_review-check`가 필요할 수 있다. 구현은 `PRD.md`의 기술 구성안과 `PLAN.md` 순서를 기준으로 하고, PRD에 적힌 결정(스택, 판정 기준, 데이터 구조, 미결 사항)을 임의로 바꾸지 말 것.

## 명령

| 명령 | 용도 |
| --- | --- |
| `npm run dev` | 개발 서버 (CSP 미적용 — HMR WebSocket 때문) |
| `npm run build` | 타입 검사 + 프로덕션 빌드(`dist/`, CSP 메타 태그 주입) |
| `npm run preview` | 빌드 결과 로컬 확인 |
| `npm run typecheck` / `npm run lint` | 타입 검사 / ESLint |
| `npm run format` / `npm run format:check` | Prettier |
| `npm test` / `npm run test:watch` | Vitest (`src/**/*.test.ts`), 단일 파일: `npx vitest run src/state/caseModel.test.ts`. 추출·분리 규칙을 의도적으로 바꿨다면 `npx vitest run -u`로 스냅샷(`__snapshots__`) 갱신 후 차이를 검토 |
| `npm run check:offline` | `dist/` 기밀성 자동 점검(CSP·외부 리소스). 빌드 후 실행 |
| `npm run samples` | 합성 샘플 생성 → `samples/generated/` (30쪽 줄번호 원고 PDF·docx, 심사의견 3건). 실제 원고는 `samples/private/`(gitignore)에만 |

## 코드 구조

- `src/types/case.ts` — 작업 파일 데이터 모델의 단일 소스(`SCHEMA_VERSION` 포함). `src/types/settings.ts` — PRD 결정·미결 사항을 담는 설정(`판정 대상 아님` 켜짐, 리포트 기본 국문).
- `src/state/caseModel.ts` — 순수 상태 전이 함수. Finding 추적 필드 변경 시 `history` 자동 append. `caseReducer.ts`는 액션에 `at`(시각)을 담아 결정적으로 유지.
- `src/state/CaseProvider.tsx` — 열린 작업 1건 + IndexedDB debounce 자동 저장. `caseContext.ts`의 `useCase()`/`useSettings()`로 접근.
- `src/lib/storage/` — `db.ts`(idb: `cases`·`summaries`·`settings` 스토어), `caseFile.ts`(.json 직렬화·검증·마이그레이션 자리).
- `src/lib/extract/` — 텍스트 추출. `assemble.ts`·`layout.ts`·`lineNumbers.ts`·`structure.ts`는 PDF.js에 의존하지 않는 순수 함수(줄 묶기, 문단 간격, 줄번호 인식, 절 제목·캡션 판별)이고, `pdf.ts`(PDF.js, 워커는 번들 내 `?url`)·`docx.ts`(mammoth)는 동적 import로 불러온다. 결과는 공통 포맷 `ExtractedDoc`(줄 단위: 쪽·줄번호·절·종류·좌표).
- **추출 규칙 버전** `EXTRACTOR_VERSION`(`lib/extract/index.ts`): 추출 결과 텍스트나 줄 구성이 달라지는 규칙(추출·줄 묶기·절 제목 판별 등)을 바꾸면 올릴 것. 올리면 기존 작업의 **원고만** 저장된 원본 Blob으로 자동 재추출된다(`lib/storage/reextract.ts`, 상세 검토·파일 열기에서). 심사의견은 `sourceText`에 지적사항 span이 묶여 있어 재추출하지 않는다. 작업 파일(판정·근거·이력)은 건드리지 않고, 근거 하이라이트는 `lineRange`가 안 맞으면 근거 구절로 새 위치를 찾는다(`evidenceLineIds`).
- 심사의견 원문은 `toSourceText()`로 `Review.sourceText`가 되며(문단 간격 = 빈 줄), 지적사항 span은 이 문자열 기준이다. 원본 파일 Blob과 `ExtractedDoc`은 IndexedDB `documents` 저장소(작업 파일 .json에는 미포함).
- `src/lib/split/` — `splitComments.ts`(심사의견 원문 → 지적사항 span, 순수 함수; 제외된 원문 계산 `uncoveredSpans`), `locationRefs.ts`(위치 표기 원문 추출 — 해석·이동은 F5).
- `src/state/commentEdits.ts` — 자동 분리·다시 분리·합치기·나누기·삭제/되돌리기·제외 원문 추가. 불변조건: `Comment.text === commentText(sourceText, spans)`, 지적사항당 Finding 1개, 판정 기록 있는 Finding 은 구조 편집으로 잃지 않음(합치기 차단·나누기는 앞부분이 승계), 구조 편집도 `history`에 기록(target `comment`/`review`). `Review.splitAt`이 있으면 자동 분리를 다시 돌리지 않는다.
- `src/lib/search/manuscriptIndex.ts` — MiniSearch 줄 단위 색인(메모리 전용, 줄 끝 하이픈 복원). `searchExpanded`는 `synonyms.ts` 사전으로 검색어 확장(단위 AND·동의어 OR, 4자 미만 약어는 정확 일치).
- `src/lib/locate/` — `locationRef.ts`(위치 표기 해석 → 원고 줄, 못 찾으면 사유), `evidence.ts`(선택 구절 → `Evidence`; `lineRange`는 뷰어 하이라이트 보조이며 `evidenceLineIds`가 구절과 맞을 때만 사용).
- `src/state/reviewRules.ts` — 리포트 누락 기준(`missingForReport`: 부분·다름에 근거·의견 필요, '다름'+원고 내 해당 내용 없음은 검색어가 근거 대체), 필터, 같은 위치 다른 심사자 연결.
- `src/features/review/` — 상세 검토. 원고 뷰어는 추출 텍스트를 그린다(PDF 원본 렌더링 아님). 검색을 실행하면 현재 지적사항의 `searchTerms`에 자동 기록된다.
- `src/test-utils/minipdf.ts` — 테스트·샘플용 최소 PDF 생성기. `pdfNode.ts`는 Node(테스트)에서 PDF.js legacy 빌드로 추출해 브라우저와 같은 `assemblePdf`를 거친다. `sampleDocs.ts`는 합성 원고·심사의견의 단일 소스(`npm run samples`와 `samples.regression.test.ts`가 공유).
- 배포본 점검: `npm run build` → `npx vite preview`(CSP 적용 상태)로 네트워크 탭·콘솔(CSP 위반)을 확인한다. 개발 서버는 CSP가 없어 이 점검을 대신하지 못한다.
- `src/lib/report/` — `reportModel.ts`(검토 완료 판정만 담는 `buildReport`, 리포트 게이트 `checkGate`, 근거 문안 초안 `draftText`), `i18n.ts`(영문·국문 문구), `reportDocx.ts`(docx 동적 import). 미리보기·Word·인쇄가 같은 모델을 그린다. 초안은 판정·근거·의견을 옮길 뿐 새 판단이나 저자 대상 처리 방침("답변 불필요" 등)을 넣지 않는다. 편집한 문안은 `CaseFile.reportDrafts`. `reportText.ts`는 같은 모델의 일반 텍스트(리포트 전체·지적사항별) — 편집위원이 투고시스템 양식에 맞게 복사·편집해 제출하므로 리포트 화면에 "텍스트로 복사"·항목별 복사 버튼(클립보드, 외부 전송 없음)이 있다.
- `src/lib/storage/exportLog.ts` — .json 내보내기와 "백업 권장" 판단. 마지막 내보내기 시각은 작업 파일이 아니라 localStorage(내보내자마자 변경됨이 되지 않도록). 삭제는 작업 목록 한 곳에서 처리(작업 화면은 `/?delete=ID`로 이동).
- `src/lib/translate/translator.ts`·`src/features/shared/Bilingual.tsx` — 지적사항 한국어 병기. **브라우저 내장 번역(Translator API, on-device)만** 쓴다 — 외부 번역 API·서비스 추가 금지(기밀성 불변조건 1). 번역은 참고용 표시일 뿐 작업 파일에 저장하지 않고, 판정·나누기·근거 지정은 원문 기준. 원문이 한국어면 번역하지 않는다. 반대 방향(한국어→영어, `koEnTranslationStore`)은 영문 리포트 제출용 의견 변환에만 쓰며, 이쪽은 제출할 문안이라 `CaseFile.noteTranslations`에 저장하고 편집위원이 고친다(판정 기록이 아니므로 history 에는 남기지 않음).
- `src/lib/locate/autoLocate.ts` — 상세 검토에서 카드를 열 때 원고 위치(근거 → 위치 표기 → 단어 추정). 추정은 "추정"으로 표시하고 `searchTerms`에 기록하지 않는다. 카드는 열림·닫힘 상태가 있고(`ReviewPage`의 `collapsed`·`openSeq`), 수동 이동·안내는 그 카드를 연 동안만 유효하다.
- `src/lib/storage/casePrefs.ts` — 작업별 화면 편의 설정(마지막 리포트 언어)을 localStorage 에.
- `src/app/` — HashRouter 라우팅(`/`, `/new`, `/case/:id/{files,comments,review,report}`), 레이아웃.
- `src/features/<화면>/` — 화면별 컴포넌트.
- 기밀성 장치: ESLint가 앱 코드의 `fetch`/`XMLHttpRequest`/`WebSocket`/`sendBeacon` 사용을 에러로 막고, 빌드 시 CSP(`connect-src 'self' blob:`)가 주입된다. 라이브러리가 외부 리소스를 요구하면 번들/`public/`에 포함시켜 해결할 것(CSP 완화 금지).

## 제품 요약

저널 편집위원이 **심사의견의 각 지적사항이 원고 내용과 실제로 부합하는지**를 점검하는 단일 정적 웹페이지. 원고 1편(PDF/Word)과 심사의견 최대 3건(PDF/Word)을 열어, 지적사항을 원고와 나란히 대조하고 `정확히 일치 / 부분만 일치 / 다름`(+ 채택 미결인 `판정 대상 아님`)으로 판정·기록한 뒤 '수정후 재심사' 근거 리포트를 만든다.

## 반드시 지켜야 하는 아키텍처 불변조건

이 프로젝트의 설계는 두 개의 강한 제약에서 나온다. 기능 추가 시 둘 중 하나를 깨는 선택지는 애초에 후보가 아니다.

**1. 파일 내용은 브라우저를 벗어나지 않는다.** 미출판 원고와 심사보고서는 동료심사 기밀 자료이고, 저널 정책상 외부 AI 도구 업로드가 금지되어 있다(PRD 비기능 요구사항 참조). 즉:

- 서버 업로드, 외부 API 호출, 원격 OCR/번역/요약(외부 번역·AI API 포함), 분석·추적 스크립트 금지. 백엔드를 두지 않는다.
- 원문뿐 아니라 **추출 텍스트·검색 색인·판정 기록 등 파생 데이터도** 전송 대상에서 제외된다.
- 라이브러리는 번들에 포함해 런타임 네트워크 요청이 0건이 되도록 한다(배포 전 개발자 도구 네트워크 탭으로 점검하는 것이 PRD의 검증 절차다).
- **네트워크 요청 기준(2026-12-01 확정, PRD 비기능 요구사항)**: 페이지 코드가 보내는 런타임 네트워크 요청은 0건으로 한다. 단, 브라우저가 자체 내장 기능을 위해 받는 모델 다운로드(예: 번역 언어 팩)는 허용한다. 이 다운로드에는 원고·심사의견과 그 파생 데이터가 포함되지 않으며, 번역 처리는 기기 안에서 이루어져야 한다. 외부 번역·AI API 호출은 계속 금지한다. 검증: 언어 팩을 받은 뒤 인터넷을 끊은 상태에서 번역이 동작하는지 확인한다. 즉 브라우저 내장 기능(번역 등)은 쓸 수 있지만, 그 기능이 기기 밖으로 내용을 보내는 방식이면 안 되고, 앱 코드가 직접 외부와 통신하는 것은 여전히 금지다.
- 정적 호스팅(GitHub Pages 등)은 페이지 코드만 내려주므로 허용된다.

**2. 판정은 사람이 한다.** 웹페이지의 역할은 `파일 열기 → 지적사항 분리 → 위치 이동·키워드 검색`까지이고, 부합도 판정·근거 구절 지정·의견 작성은 편집위원이 직접 한다. 자동 판정·자동 점수화·AI 요약은 MVP 비목표다. 추출/분리/검색 기능을 돕는 휴리스틱은 괜찮지만, 결과를 판정으로 제시하면 안 된다.

## 도메인 규칙 (코드가 강제해야 하는 것)

- **판정 축은 '사실 부합'이다.** 지적의 학술적 타당성이 아니라, "지적사항이 전제한 원고의 사실"이 원고와 맞는지를 본다. UI 문구와 리포트 문안이 이 구분을 흐리지 않게 할 것.
- **모든 판정에는 원고 근거가 붙는다.** 근거는 원문 구절 + 위치(페이지·절·줄). 원고에 없는 내용을 지적한 '다름'은 "원고 내 해당 내용 없음" + **사용한 검색어**를 기록한다(검색어 기록이 근거를 대체하는 유일한 경로이므로 검색 UI와 판정 기록이 연결되어야 한다).
- **리포트 게이트.** 근거나 의견이 빈 '부분만 일치'·'다름'은 리포트 생성 전에 경고로 보여 준다. 리포트에는 편집위원이 **검토 완료로 표시한** 판정만 들어간다.
- **감사 추적.** 판정·의견 변경 이력(일시, 항목, 이전 값, 새 값)을 작업 파일에 보존한다. `history`는 append-only로 다룰 것.

## 데이터 모델 (작업 파일 `.json` = 직렬화 포맷 겸 백업)

`manuscript`(원고번호·제목·라운드·파일명·페이지 수) → `reviews`(심사자 1~3, 파일명) → `comments`(심사자 번호, 지적사항 원문, 위치 표기, 의견형 여부) → `findings`(지적사항 ID, 판정, 근거 구절·위치, 검색어, 편집위원 의견, 검토 완료 여부) → `history`.

- `comments`는 **원문을 보존**한다(자동 분리는 경계만 정하고 텍스트를 다시 쓰지 않는다). 합치기·나누기·삭제 편집이 전제되어 있으므로 ID 안정성과 `findings` 연결 유지에 주의.
- 저장은 IndexedDB(해당 컴퓨터 브라우저에만) + `.json` 내보내기/불러오기. 브라우저 데이터 삭제로 작업이 날아갈 수 있다는 점이 알려진 리스크이므로 자동 저장과 내보내기 안내가 함께 필요하다. 결정 후 삭제 버튼도 요구사항이다.

## 화면 구조

작업 목록 → 파일 열기 → 지적사항 정리 → **상세 검토** → 리포트. 핵심은 상세 검토 화면이며, 왼쪽 위 지적사항 카드(원문·위치 링크·판정 버튼·의견), 왼쪽 아래 키워드 검색 결과, 오른쪽 원고 뷰어(근거 구절 하이라이트), 상단 필터·진행률의 3분할 레이아웃이다. 근거 대조가 한 화면에서 끝나는 것이 이 화면의 존재 이유이므로, 판정에 필요한 정보를 다른 화면으로 밀어내지 말 것.

## 계획된 스택 (PRD 기술 구성안)

| 용도 | 선택 |
| --- | --- |
| 화면 | React(Vite) 또는 단일 HTML |
| PDF 텍스트 추출 | PDF.js (텍스트 레이어, 페이지·좌표) |
| Word 열기 | mammoth.js (docx → 텍스트) |
| 스캔본 OCR | Tesseract.js (브라우저 내, 선택 기능) |
| 지적사항 분리·위치 인식 | 정규식 규칙 (번호·글머리표·`p.`/`line`/`Table` 표기) |
| 원고 검색 | 브라우저 내 전문 검색(MiniSearch 등) + 동의어 목록 |
| 저장 | IndexedDB + `.json` 내보내기 |
| 리포트 | docx.js로 Word 생성, 브라우저 인쇄로 PDF |

## 범위와 성능 기준

- MVP는 F1~F9(파일 열기, 텍스트 추출·색인, 지적사항 자동 분리, 분리 결과 편집, 위치 이동, 키워드 검색, 판정 기록, 리포트, 작업 저장·불러오기). F10~F12(논문별 목록, 심사자 간 교차 비교, 재심사 반영 확인)는 확장이며 MVP를 실제로 써 본 뒤 만든다.
- 목표 성능: 원고 30쪽 + 심사의견 3건의 열기·색인 10초 이내.
- 언어: 원고·심사의견은 영문 기준, **화면은 한국어**, 리포트는 영문·국문 선택.
- 환경: 데스크톱 Chrome·Edge 최신 버전 우선.

## 미결 사항 — 임의로 결정하지 말 것

**결정됨(2026-12-02)**: 사용 범위 = 개인용(공유 기능은 만들지 않되 단일 사용자 가정을 데이터 모델에 못 박지 않음), `판정 대상 아님` = 채택, 리포트 기본 언어 = 국문(화면·편집위원 의견은 한국어, 제출은 영어 — 영문 리포트에서 한국어 의견을 브라우저 내장 번역(한국어→영어, 기기 안)으로 변환해 편집위원이 고치는 기능이 필수. `CaseFile.noteTranslations`, `features/report/NoteTranslations.tsx`), 시험용 논문 = 사용자 제공 예시 파일.

리포트의 저자 결정서 반영 수준 = **리포트 전체**(투고시스템마다 양식이 달라 편집위원이 필요한 부분을 복사·편집해 제출 → 분석 결과를 빠짐없이, 복사하기 쉽게).

새로 열리는 결정 사항이 생기면 한쪽으로 확정해 버리지 말고 사용자에게 확인하거나 양쪽을 수용하는 구조로 남겨 둘 것. 결정이 내려지면 `PRD.md`의 체크리스트도 함께 갱신한다.
