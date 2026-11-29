# 픽셀게이트 (PixelGate) v0.1.0

피그마 시안 + 요구사항(피그마 주석·텍스트) + 실제 구현 화면(`localhost`·스테이징)을 로컬에서 3중 대조하고, **1px 오탐을 걸러낸 한글 검수 리포트(HTML/PDF)**와 **개발자용 AI 수정 지시서(클로드 코드·커서·경량 MCP)**를 1분 안에 생성하는 도구입니다.

- **랜딩 및 샘플 리포트 미리보기:** https://pixelgate-eta.vercel.app
- **실제 생성 한글 검수 리포트 샘플:** https://pixelgate-eta.vercel.app/samples/commerce-report.html
- **유료 베타 · 무료 1회 진단 신청:** https://github.com/cskwork/pixelgate/issues/new?template=paid-beta.yml

## 핵심 기능
- **1px 오탐 자동 필터링:** `±2px` 표준 허용오차·한글 폰트 보정·심각도 3단계(`치명·주요·참고`)로 잡음 없는 검수 목록 생성.
- **3중 검수 엔진:** Playwright `getComputedStyle`·`getBoundingClientRect` 실측 + 국내 4개 해상도(375·768·1280·1440px) 한글 줄바꿈(`keep-all`)·가로 넘침 검사 + 요구사항 클릭·입력 동작 스모크 테스트.
- **100% 로컬 우선(Local-first):** 미공개 피그마 시안·토큰·사내 개발 서버 화면을 외부 클라우드로 전송하지 않습니다.
- **납품·공유용 한글 리포트 & AI 수정 지시서:** 단일 HTML 저장 + PDF 인쇄 + 클로드 코드/커서용 수정 프롬프트 원클릭 복사.
- **경량 MCP 서버:** 핵심 툴 1종(`run_qa_audit`)만 노출해 툴 정의 토큰 오버헤드를 최소화합니다.

## 빠른 실행
```bash
git clone https://github.com/cskwork/pixelgate.git
cd pixelgate
npm install
npm start
# 브라우저에서 http://127.0.0.1:4173 열기
```
> 로컬에 이미 Playwright Chromium이 설치되어 있다면 `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install`로 바로 실행할 수 있습니다.

## CLI 실행
```bash
node src/cli.mjs \
  --spec demo://commerce-detail \
  --url http://127.0.0.1:4173/demo/commerce \
  --tolerance standard \
  --viewports 375,768,1280,1440 \
  --out reports/demo-commerce.html
```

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

## E2E · DESIGN.md §7 · MCP 통합 검증
```bash
npm run verify
npm run verify:site
```

## 라이선스
MIT License ([LICENSE](./LICENSE))
