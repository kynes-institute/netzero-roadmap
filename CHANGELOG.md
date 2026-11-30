# Changelog

## 0.4.0-dev — unreleased

### Round 2 (2026-11-30): accuracy hardening
- **Default near-term target changed to SBTi SME Target Validation Checklist v4.1 Table 1** (minimum ambition 4.2% × (target year − base year); base years 2015–2026, target years 2030–2037, all 96 cells checked against the PDF). Owner decision, delegated to the assistant (KYNES Institute, round 2 instructions). Effect on the example company: target 2030 changes from −42% (1,183 tCO2e) to −21% (about 1,611 tCO2e). The Corporate Manual v2.1 table stays as a selectable legacy option, labelled as retired.
- Target year selection (2030–2037) for the v4.1 option; base years from 2015
- SBTi facts corrected against the PDFs: Corporate Net-Zero Standard V2.0 published 2026-06-11, effective 2027-02-01 (V2.0 criteria, version history); version 1 open for target setting until end-2027 (V2.0 executive summary). The net-zero rule now cites SME FAQs v6.2 Q25–Q26 and Checklist v4.1 2.1.2–2.1.3 instead of the June 2024 FAQs. Pre-check references now include SME Criteria Assessment Indicators v1.2.
- Market-based Scope 2 (GHG Protocol Scope 2 Guidance 2015): contractual instrument register (REC, green premium, third-party PPA, direct PPA, on-site generation; MWh, vintage, certificate or contract id, quality-criteria confirmation); location-based factor as disclosed fallback where no residual mix exists; shown in the summary, emissions, report, ledger, Excel, CSV, questionnaires (KSSB 29⑴㈓ and B31, CDP 20.5, generic template) and the verification package. Empty register = unchanged reproducibility codes.
- Energy in MWh for VSME B3: `data/energy-content.json` with net calorific values from the Energy Act enforcement rule annex (Korea) and HHV from the EPA GHG Emission Factors Hub 2025 Table 1 (US); renewable / non-renewable split from on-site generation and counted instruments
- CDP SME 2026 question numbers from CDP's Bite-Sized Guidance 2026 (20.4, 20.5, 20.7, 20.8, 20.12, 20.15–20.15.2, 20.16–20.16.2, 20.17–20.17.1)
- GHG Protocol Corporate Standard chapter references in the generic template checked against the PDF (reporting period → ch. 9; GWP → ch. 6)
- Quick links from the summary panel and the report to the instrument register, SBTi pre-check, calculation ledger, questionnaire templates and verification package; A4 print layout fixed (no mid-word breaks, no horizontal overflow, small tables kept on one page) and checked in e2e
- The round-1 free-text "market-based Scope 2" input is replaced by the register (old values in work files are ignored)
- CLI: `instruments` input; market-based Scope 2 and energy in the output

### Round 1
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
