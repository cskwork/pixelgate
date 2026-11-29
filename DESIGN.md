# DESIGN.md — 픽셀게이트 (PixelGate)

전역 기준 `@~/.agents/rules/DESIGN.md` (§1–§7)를 준수하며, 본 저장소의 §0 프로젝트 오버라이드를 정의한다.

## 0. Project Overrides

- **Theme Mode:** `light`
- **Neutral Tone:** Cool Apple Neutral (`#FFFFFF` / `#F5F5F7`)
- **Brand Accent:** `#0066CC` (주 실행 버튼, 활성 내비게이션, 포커스 링에만 사용; 모든 중립 배경에서 텍스트 대비 `>= 4.5:1` 유지)
- **Brand Finish:** Flat primary fill (그라데이션·글로우·네온 금지)
- **Primary Locale(s):** Korean (`ko`) 우선, 코드·토큰·선택자만 영문 원문 유지
- **Audience:** 국내 20~60대 디자이너·PM·에이전시 대표·프론트엔드 개발자 (본문 `1.0625rem` / 17px, 최소 글자 `0.875rem` / 14px, 인터랙티브 타깃 `>= 44px`, 주 CTA `>= 48px`)
- **UI Stack:** Native HTML5 (`<dialog>`, `<details>`, `:user-invalid`) + Semantic CSS Custom Properties + Vanilla ESM (무거운 프레임워크·폴리필 없음)
- **Baseline Target:** Baseline Widely Available + `@media print` PDF 출력 최적화
