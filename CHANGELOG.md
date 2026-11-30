# Changelog

## 0.4.0-dev — unreleased
- Calculation ledger (산정 근거표): activity × factor = emissions per line with factor id, value, profile, GWP basis, status, source title, URL and version; on the report, in print, as an Excel sheet and as CSV
- Reproducibility code (재현 확인 코드): SHA-256 of canonical JSON of inputs, factors used, dataset and engine version (Web Crypto, no dependency); shown on the report, Excel and CSV
- Verification package (검증 패키지, `kynes-netzero-verification/1`): save, re-open, recompute and compare; lists factor differences against the current dataset
- Questionnaire sheets in the Excel export: generic supplier template, EFRAG VSME B3, KSSB No. 2 GHG metrics, CDP SME (Module 20) — mappings in `data/questionnaires/`, uncomputed fields marked "not calculated"
- SBTi SME pre-check against SME FAQs v6.2 and Target Validation Checklist v4.1, with clause references; optional company inputs (employees, revenue, total assets, EUR rate, consolidation approach, market-based Scope 2)
- New target option from Checklist v4.1 Table 1 (4.2%/yr linear minimum); the default option is unchanged
- Offline CLI: `npm run calc` and `npm run verify-package`
- Docs: why-not-just-ask-an-ai (EN/KO), cli.md; methodology sections 6–8
- e2e: ledger, code, package round trip, Excel sheets, pre-check, CLI/browser code equality; privacy and accessibility checks extended to the new screens and exports

## 0.3.0 — 2026-11-30
- English interface (Korean/English toggle), English-first README and demo GIF
- Country packs: United Kingdom (DESNZ 2026 v1.2, OGL v3.0) and United States (EPA GHG Emission Factors Hub 2025, eGRID2023), alongside South Korea
- Currency-neutral engine (`capex`, `annualSaving`); work files from v0.2 are migrated automatically
- End-to-end tests in CI: user flows, a no-third-party-request privacy check, and axe accessibility checks; contrast fixes
- Offline support (service worker, web app manifest)
- Guide: docs/add-a-country.md

## 0.2.0 — 2026-11-29
- 2050 넷제로 장기 경로(SBTi 중소기업 넷제로 기준, Scope 1·2 부분) 추가, 다단계 목표 경로 엔진(`buildMilestonePathway`)
- 계산 도우미: 에너지 절감량·연료 전환량과 사용자 입력 단가로 감축량·절감액 계산(`estimateFromEnergy`)
- 작업 파일 저장·불러오기(JSON), 저장값 삭제
- Claude Design v1 화면 구성 반영: 상단 단계 탭, 요약 패널, 단계 머리말
- 데이터 검증 테스트, npm 배포용 라이브러리 빌드(`npm run build:lib`)

## 0.1.0 — 2026-11-29
- 계산 엔진: Scope 1·2 산정, SBTi 중소기업 트랙 목표, 연도별 경로, 회수기간·누적 현금흐름
- 데이터: korea-ghg-factors v0.1.0 계수, 목표 규칙, 지원사업 7건, 감축수단 템플릿 12종
- 웹앱: 단계형 입력, 그래프, A4 보고서(인쇄), 엑셀·CSV 내보내기
