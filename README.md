# 픽셀게이트 (PixelGate) v0.1.0

디자인과 다르게 만들어진 곳을 찾아 주는 검수 도구입니다. 피그마 시안 + 요구사항(피그마 주석·텍스트) + 실제 구현 화면(`localhost`·스테이징)을 로컬에서 3중 대조하고, **허용오차 안의 차이를 걸러낸 한글 검수 리포트(HTML/PDF)**와 **개발자용 AI 수정 지시서(클로드 코드·커서·경량 MCP)**를 1분 안에 생성하는 도구입니다.

- **랜딩 및 샘플 리포트 미리보기:** https://pixelgate-eta.vercel.app
- **한글 검수 리포트 샘플:** https://pixelgate-eta.vercel.app/samples/commerce-report.html
- **유료 베타 · 무료 1회 진단 신청:** https://github.com/cskwork/pixelgate/issues/new?template=paid-beta.yml

## 핵심 기능
- **화면에 그려진 값으로 비교:** 코드에 적힌 값이 아니라 브라우저가 그린 치수와 색을 잽니다. `9999px` 둥글기, `margin`으로 만든 간격, `oklch()` 색, 반투명 배경처럼 다르게 적었지만 똑같이 보이는 구현은 결함으로 올리지 않습니다.
- **네 가지 판정:** 통과, 허용오차로 제외, 수정 필요(`치명·주요·참고`), **판정 보류**. 근거가 부족한 항목은 보류로 남기고, 비교한 것이 없는 검수는 통과로 처리하지 않습니다.
- **3중 검수:** 시안 치수·색상, 요구사항의 클릭·입력 동작, 해상도별(375·768·1280·1440px) 가로 넘침·한글 단어 중간 줄바꿈·터치 크기를 함께 확인합니다.
- **코드를 몰라도 읽는 리포트:** 결함마다 “쿠폰 적용 버튼의 높이가 시안보다 10px 낮습니다”처럼 한 문장을 먼저 보여 주고, 선택자와 고칠 CSS 값은 개발자용 칸에 따로 적습니다. 그림의 번호를 누르면 설명으로 이동합니다.
- **재검수 비교:** 같은 시안과 화면을 다시 검수하면 해결된 결함, 남은 결함, 새로 생긴 결함을 리포트에 표시합니다. 이번에 다시 확인하지 않은 결함은 해결로 세지 않습니다.
- **로컬 우선:** 시안, 토큰, 사내 화면을 중계 서버로 보내지 않습니다. 로컬 서버는 이 PC의 같은 출처 요청만 받고, 피그마 토큰을 파일에 저장하지 않습니다.
- **납품용 한글 리포트와 AI 수정 지시서:** 단일 HTML 저장, PDF 인쇄, 클로드 코드·커서용 지시서 복사를 지원합니다.
- **경량 MCP 서버:** 도구 하나(`run_qa_audit`)만 노출합니다.

## 빠른 실행
```bash
git clone https://github.com/cskwork/pixelgate.git
cd pixelgate
npm install
npm run setup   # 검수에 쓰는 Chromium을 처음 한 번만 내려받습니다
npm start
# 브라우저에서 http://127.0.0.1:4173 열기
```

## 시안과 구현 요소를 짝짓는 방법
1. 구현 요소의 `data-qa-id`가 피그마 레이어 이름이나 노드 ID와 같으면 그 요소를 씁니다.
2. 글자 레이어는 같은 문구를 직접 그리는 요소를 찾습니다. 같은 문구가 여러 번 나오고 시안과 화면의 개수가 같으면 읽는 순서대로 하나씩 짝짓습니다. 개수가 다르면 글자가 그려진 자리가 시안의 위치와 가장 가까운 요소를 고르고, 모습이 다른 후보가 비슷한 거리에 있으면 판정을 보류합니다. 고른 요소가 시안과 다른데 시안에 더 잘 맞는 후보가 남아 있을 때도 결함으로 올리지 않고 보류합니다. 문구가 더 긴 글의 일부로만 있거나, 웹 컴포넌트 안에 있거나, CSS `content`로 그려져 있을 때도 보류합니다.
3. 버튼 레이어는 안에 있는 문구로 버튼이나 링크를 찾습니다. 보이는 글자 전체가 같을 때만 짝으로 씁니다.
4. 찾지 못한 컨테이너는 판정을 보류하고, 붙여야 할 `data-qa-id`를 알려 줍니다.

치수는 시안 프레임의 너비(320~1920px)에서 비교합니다. 허용오차는 ±1px, ±2px(표준), ±4px 가운데에서 고르며, 글자 크기에는 그 절반을 씁니다.

## 요구사항 형식
```text
[요소] 바로 구매하기 버튼이 화면에 표시되어야 함
[클릭] 장바구니 담기 -> 장바구니에 상품이 담겼습니다
[입력] 수량=0 후 바로 구매하기 -> 수량은 1개 이상 입력해 주세요
```
해석할 수 없는 문장과, 누르기 전부터 기대 문구가 보이는 동작은 판정을 보류합니다. 앞 단계에 이어서 누르면 듣지 않고 화면을 새로 열어야 듣는 버튼도 보류합니다. 피그마 댓글은 위 형식으로 적힌 것만 요구사항으로 씁니다.

## CLI와 CI
```bash
node src/cli.mjs \
  --spec demo://commerce-detail \
  --url http://127.0.0.1:4173/demo/commerce \
  --viewports 375,768,1280,1440 \
  --out reports/demo-commerce.html \
  --json reports/last.json \
  --fail-on major
```
터미널에서는 결함을 한 건씩 문장으로 보여 줍니다. 출력을 파이프나 CI로 넘기면 표준 출력에는 JSON 요약이, 표준 오류에는 같은 문장이 나옵니다. `--fail-on` 기준에 못 미치면 종료 코드 2로 끝납니다. 저장한 `--json` 기록을 다음 실행의 `--baseline`으로 넘기면 비교 결과가 함께 나옵니다. 전체 옵션은 `--help`에 있습니다.

## 저장된 검수 기록
웹과 MCP의 검수 결과는 `reports/`에 `audit-<시각>.html`과 `audit-<시각>.json`으로 남습니다. 로컬 웹의 `리포트` 메뉴에서 지난 검수를 다시 열 수 있습니다. 로컬 서버에서 `GET /api/audits`로 목록을, `GET /api/audits/<id>`로 기록을 읽고 `DELETE /api/audits/<id>`로 지울 수 있습니다. v0.1.0에서 만든 HTML 리포트도 목록에 나옵니다.

## 클로드 코드 · 커서 MCP 등록
```json
{
  "mcpServers": {
    "pixelgate": {
      "command": "node",
      "args": ["/path/to/pixelgate/src/mcp/server.mjs"],
      "env": {
        "FIGMA_TOKEN": "선택_피그마_토큰"
      }
    }
  }
}
```
> 로컬 웹 런처(`npm start`)의 `MCP` 메뉴를 열면 현재 PC의 실제 절대 경로가 자동으로 채워진 JSON을 복사할 수 있습니다.

## 검증
```bash
npm test             # 판정 규칙, 정답이 정해진 검수 화면, 서버, CLI
npm run verify       # 로컬 웹 화면과 MCP 통합 검증
npm run verify:site  # 사이트와 체험판 검증
```
정답 화면은 `test/fixtures/cases.mjs`에 있습니다. 오탐이나 놓친 결함을 발견하면 그 화면을 여기에 먼저 추가하세요. 직접 만든 화면 모음이므로 실제 서비스 전체의 정확도를 뜻하지는 않습니다.

## 코드 구조
| 위치 | 맡은 일 |
|---|---|
| `src/core/rules.mjs`, `plain.mjs`, `color.mjs`, `compare.mjs`, `figmaSpec.mjs`, `requirements.mjs` | 판정, 변환, 쉬운 설명 규칙. 브라우저, 네트워크, 파일에 접근하지 않습니다. |
| `src/core/probe.mjs` | 화면 안에서 실행하는 실측 코드 |
| `src/core/auditor.mjs`, `behavior.mjs`, `figma.mjs` | Playwright 실행과 Figma 통신 |
| `src/reportStore.mjs` | 결과 저장과 이전 검수 찾기 |
| `src/server.mjs`, `cli.mjs`, `mcp/server.mjs` | 진입점 |
| `site/engine/`, `site/samples/` | `npm run build:site`가 만드는 사본과 샘플. 직접 고치지 않습니다. |

## 라이선스
MIT License ([LICENSE](./LICENSE))
