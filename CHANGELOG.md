# Changelog

## v0.1.0 (2026-11-29)

픽셀게이트(PixelGate) 첫 공개 릴리즈입니다. 피그마 시안·요구사항·실제 구현 화면을 로컬에서 3중 대조하고, `1px` 미세 오탐을 자동 제외한 한글 검수 리포트(HTML/PDF)와 개발자용 AI 수정 지시서·경량 MCP를 제공합니다.

### 포함 기능
- **로컬 3중 검수 엔진 (`src/core/`):** Figma REST API 연동 + 내장 데모 2종(`demo://commerce-detail`, `demo://admin-dashboard`), Playwright 기반 4개 해상도(375·768·1280·1440px) 실측, 한글 줄바꿈(`keep-all`)·가로 넘침 탐지, 요구사항 클릭·입력 동작 시나리오 검증.
- **1px 오탐 필터링:** 허용오차 3단계(`strict ±1px`, `standard ±2px`, `relaxed ±4px`)와 한글 폰트 보정으로 잡음을 제거하고 `치명·주요·참고` 실제 결함만 추립니다.
- **공유·납품용 한글 리포트 & AI 수정 지시서:** 단일 HTML 저장 + `@media print` PDF 출력 + 겹침 방지 번호 핀 오버레이 + 클로드 코드/커서용 구조화 수정 프롬프트 원클릭 복사.
- **진입점 3종:** 로컬 웹 런처(`npm start`), CLI(`node src/cli.mjs`), 핵심 툴 1종(`run_qa_audit`)만 노출하는 stdio JSON-RPC 2.0 경량 MCP 서버(`src/mcp/server.mjs`).
- **100% 로컬 우선 보안:** 미공개 피그마 시안, `FIGMA_TOKEN`, `localhost`·사내 개발 서버 화면을 외부 서버로 전송하지 않습니다.

### 배포 및 체험 링크
- **세일즈 랜딩 & 요금 안내:** https://pixelgate-eta.vercel.app
- **실제 생성 한글 검수 리포트 샘플:** https://pixelgate-eta.vercel.app/samples/commerce-report.html
- **유료 베타 · 에이전시 도입 · 무료 1회 진단 신청:** https://github.com/cskwork/pixelgate/issues/new?template=paid-beta.yml

