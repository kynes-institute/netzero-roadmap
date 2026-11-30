# Changelog

## 0.4.0-dev — unreleased

### Round 3 (2026-11-30): Scope 3 screening and activity-based categories
- New step 3 "Scope 3": relevance screening for all 15 categories of the GHG Protocol Corporate Value Chain (Scope 3) Standard (descriptions summarised from Table 5.4; criteria from Table 6.1), with relevant / not relevant / not screened and a reason per category. No numeric defaults.
- Activity-based calculation (`data/scope3.json`, `src/core/scope3.ts`) with factors traced to the source row or table:
  - UK DESNZ 2026 flat file v1.2 (OGL v3.0), 56 rows by ID: freight per tonne-km (categories 4, 9), business travel and commuting per passenger-km or vehicle-km, hotel nights (category 6, optional), waste by treatment (category 5), primary materials (category 1, average-data). Aviation factors without the radiative-forcing uplift.
  - US EPA GHG Emission Factors Hub 2025 Tables 8–10 (public domain), 30 factors; CO2e derived from the gas-specific values with the Hub's AR5 GWPs (status `derived`); Table 9 waste factors are AR4-based as published.
  - Fuel-based method (Technical Guidance formula 4.1) for categories 4, 6, 7, 9 using the active profile's Scope 1 mobile-combustion factors, so Korean users can use Korean official fuel factors.
  - Korea: no Korean official distance, waste or material Scope 3 factor was confirmed from a primary source; UK factors can be chosen explicitly and are labelled "[UK proxy]" with status `proxy`.
- Spend-based estimate as a separate, optional path with the user's own factor (kgCO2e per currency unit), its source and price year; no spend factors are bundled.
- Scope 3 in the summary panel, report (screening table and formulas), calculation ledger and CSV (with category), Excel (`Scope 3` sheet), supplier CSV, reproducibility code and verification package (unchanged codes when no Scope 3 is entered), CLI (`scope3` input).
- Questionnaires: CDP SME 20.7, KSSB 29⑴㈎③ and 29⑴㈔①, B38–B40, VSME paragraphs 50–53, generic template G16–G19 are filled when Scope 3 was calculated and stay "not calculated" otherwise.
- SBTi pre-check: the Scope 3 item shows screening progress, calculated vs. relevant-but-missing categories, and the 40% share that FAQ v6.2 Q43 (NT C27) lists as a recalculation trigger. It stays "to check" because the commitment to measure and reduce Scope 3 is declared at submission (FAQ Q2, Q46: no near-term Scope 3 target is required for SMEs).
- Long-term view: optional net-zero pathway across Scope 1, 2 and calculated Scope 3 (FAQ v6.2 Q25: at least 90% by 2050); near-term target stays Scope 1·2. Measures can be marked "Scope 3" and then count only in that view.
- The step order changed (Scope 3 is step 3); saved work files are moved to the same screen on load.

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
