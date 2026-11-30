# Why not just ask ChatGPT or Claude?

[한국어](why-not-just-ask-an-ai.ko.md) · [日本語](why-not-just-ask-an-ai.ja.md) · [中文](why-not-just-ask-an-ai.zh.md)

General-purpose AI assistants are useful for explaining a standard, structuring a method note or drafting the text of a customer reply. They are not designed to produce emission numbers that a customer, verifier or disclosure standard can trace and reproduce. This tool is meant to be used alongside them: **use an AI for wording; take the numbers from a sourced, deterministic calculation.**

The evidence below was collected in November 2026. Vendor-authored benchmarks and preprints are labelled as such; model versions change quickly, so each figure is tied to its year and source.

## Comparison

| Requirement | Unaided AI assistant (evidence) | This tool |
|---|---|---|
| **Accurate factors** | In a 467-question benchmark of five frontier models without tools, 43–65% of answered emission-factor questions were within 10% of the reference value; when a model named the correct publisher, the number was still wrong in 31–58% of cases. With a sourced lookup tool, accuracy rose to 99–100%. *(GreenCalculus 2026, vendor benchmark, not peer reviewed)* [1] In an expert review of 11 LLMs on 22 life-cycle-assessment tasks, 37% of responses contained inaccurate or misleading information and some models fabricated up to 40% of citations. *(Donaldson et al. 2025, preprint)* [2] | Every factor is copied from an official publication and stored with its URL, version and a status (verified, partial, derived). The calculation ledger shows the factor used for each line. |
| **Same input, same result** | At temperature 0, ten identical runs varied in accuracy by up to 15 percentage points. *(Atil et al. 2025, peer-reviewed, Eval4NLP)* [3] Identical configurations of LLM data analysis produced substantively different results, sometimes with different signs. *(Cui & Alexander 2026, preprint)* [4] | The engine is deterministic and unit-tested. A reproducibility code (SHA-256 of the canonical inputs, factors, dataset and engine version) is printed on the report; anyone can recompute it. |
| **Audit trail** | The GHG Protocol Corporate Standard asks for documentation "sufficient to enable a third party to derive the same results if provided with the same source data". [5] IFRS S2 (para 29, B29) and KSSB Standard No. 2 require disclosure of the measurement approach, inputs and emission factors used. [6][7] ISSA 5000 (periods from 15 December 2026) requires the assurance practitioner to check that methods were applied consistently and to reconcile reported figures with underlying records. [8] A chat transcript has no stable version to reconcile against. | The calculation ledger (activity × factor = emissions, with source, version and GWP basis) is on the report, in the Excel file and as CSV. A verification package (JSON) can be re-opened in the app to recalculate and compare, and lists any factor that has changed since. |
| **Confidentiality** | In a 2024 survey of about 2,600 privacy and security professionals, 27% of organisations had banned generative AI at least temporarily and 63% limited what data could be entered. *(Cisco 2024 Data Privacy Benchmark)* [9] Korea's Personal Information Protection Commission (2025) notes that inputs to consumer AI services may be reused by the provider, and the National Intelligence Service AI security guidebook (2025) advises against entering sensitive data into external commercial AI services. [10][11] | There is no backend. Inputs stay in the browser and in files the user saves. An end-to-end test in CI fails if the app makes any request to another origin, including during exports and package checks. |
| **Buyer and disclosure formats** | An assistant can describe a template but does not keep one set of numbers consistent across several templates. | One set of inputs fills a generic supplier template, EFRAG VSME B3, KSSB No. 2 GHG metrics and the CDP SME climate fields this tool computes. Fields the tool does not compute are left blank and marked "not calculated". |

## Where an AI assistant helps

- Explaining a standard or a questionnaire item in plain language.
- Drafting narrative text (method description, reduction plan wording) from numbers taken from this tool's report.
- Mapping a messy description of an activity to a curated factor list. Published systems that do this well work over a fixed factor database rather than generating numbers. [12]

## Limits of this tool

Scope 1·2 and selected Scope 3 categories (activity-based with sourced factors; spend-based only with a factor the user supplies). Scope 2 is reported location-based and market-based; the market-based figure counts only contractual instruments the user enters and confirms against the Scope 2 Quality Criteria. Fuel energy in MWh uses official calorific values for Korea (Energy Act enforcement rule annex) and the US (EPA Hub Table 1); UK liquid fuels, Japan and China stay not calculated. The SBTi SME pre-check is indicative and does not replace SBTi validation. CDP SME question numbers come from CDP's 2026 Bite-Sized Guidance; methodology, exclusions and breakdown by business activity have no number there and are shown as topic names.

## Sources

1. GreenCalculus (2026). *How Accurate Is AI on Emission Factors? 467 Questions, 5 Models.* Vendor benchmark. https://greencalculus.com/guides/ai-emission-factors-accuracy
2. Donaldson, Balaji et al. (2025). *An Expert-grounded Benchmark of General Purpose LLMs in LCA.* Preprint. https://arxiv.org/abs/2510.19886
3. Atil et al. (2025). *Non-Determinism of "Deterministic" LLM System Settings in Hosted Environments.* Eval4NLP 2025. https://aclanthology.org/2025.eval4nlp-1.12.pdf
4. Cui & Alexander (2026). *Same Prompt, Different Outcomes: Evaluating the Reproducibility of Data Analysis by LLMs.* Preprint. https://arxiv.org/abs/2602.14349
5. WRI/WBCSD (2004, revised). *GHG Protocol Corporate Accounting and Reporting Standard*, ch. 1 (transparency). https://ghgprotocol.org/sites/default/files/standards/ghg-protocol-revised.pdf
6. IFRS Foundation (2023, 2025 edition). *IFRS S2 Climate-related Disclosures*, para 29(a)(iii), B26–B29. https://www.ifrs.org/content/dam/ifrs/publications/html-standards-issb/english/2025/issued/issbs2.html
7. KSSB (2026-02-26). 지속가능성 공시기준서 제2호 「기후 관련 공시」, para 29(1), B26–B30. https://www.kasb.or.kr/commonFile/fileDownload.do?fileNo=-49992798&fileSeq=2
8. IAASB (2024). *ISSA 5000 General Requirements for Sustainability Assurance Engagements*. https://ifacweb.blob.core.windows.net/publicfiles/2025-01/IAASB-International-Standard-on-Sustainability-Assurance-ISSA-5000.pdf
9. Cisco (2024). *Data Privacy Benchmark Study 2024.* Industry survey. https://www.cisco.com/c/dam/en_us/about/doing_business/trust-center/docs/cisco-privacy-benchmark-study-2024.pdf
10. 개인정보보호위원회 (2025-08). 생성형 인공지능(AI) 개발·활용을 위한 개인정보 처리 안내서. https://pipc.go.kr/np/cop/bbs/selectBoardArticle.do?bbsId=BS217&mCode=D010030000&nttId=11439
11. 국가정보원 (2025-12). AI보안 가이드북. https://www.nis.go.kr/common/download.do?seq=E6521054BD4487C1CF1FDAADA00F3A07
12. Balaji et al. (2025). *Emission Factor Recommendation for Life Cycle Assessments with Generative AI.* Environ. Sci. Technol. https://pubs.acs.org/doi/10.1021/acs.est.4c12667
