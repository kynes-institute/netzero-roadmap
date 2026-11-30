# Contributing / 기여 안내

Issues and pull requests are welcome. The most useful contributions:

| Contribution | Start here |
|---|---|
| Add a country pack (emission factors and bill inputs) | [docs/add-a-country.md](docs/add-a-country.md), issue template "Country pack" |
| Correct a number or a source | issue template "Data correction" |
| Translate or review a translation (ja, zh, and the nature track) | issue template "Translation"; strings in `app/i18n*.ts` |
| Propose a nature dataset (protected areas, water, land cover) | issue template "Nature dataset" |
| Code | a pull request with tests |

## Rules (also in [AGENTS.md](AGENTS.md))

1. **Every number needs a primary source.** Emission factors, rates, thresholds, costs and scores go into a data file with the source URL, version and licence. Values that cannot be checked against a primary source are not merged.
2. **Bundled data must allow redistribution** in an Apache-2.0 / CC BY repository. Record the licence and attribution in the data file and in [NOTICE](NOTICE). Data under non-commercial or no-redistribution terms (for example WDPA, IBAT, KBA) are not bundled.
3. **Nothing leaves the device.** No analytics, trackers, remote logging, CDN fonts, map tiles or remote APIs at runtime. The end-to-end privacy tests must stay green and cover new screens.
4. **`src/core` stays dependency-free**, and every new function has a `node:test` test. No new runtime dependency unless essential and permissively licensed.
5. **UI copy**: Korean headings in noun form without a trailing period, 합니다체 body text, no imperatives, no slogans; English (and where available Japanese and Chinese) strings in parallel.
6. Keep the disclaimers: results are indicative, not SBTi validation, not assurance.

Before a pull request: `npm test`, `npm run typecheck`, `npm run build`, `npm run build:lib`, `npx playwright test`.

Changes to the Korean emission factor values themselves go to [korea-ghg-factors](https://github.com/kynes-institute/korea-ghg-factors) first.

---

- 버그 제보, 기능 제안, 번역, 수치 정정은 이슈로 받습니다(이슈 양식: 국가 묶음, 수치 정정, 번역, 자연 자료).
- 코드 변경은 PR로 받으며 위 검사가 모두 통과해야 합니다.
- 계수·감축률·기준값 등 수치를 추가할 때는 원 출처 URL, 판·날짜, 라이선스를 데이터 파일에 함께 적습니다. 출처 없는 기본값은 반영하지 않습니다.
- 사용자 입력을 외부로 보내는 기능(분석·추적 포함)은 받지 않습니다.
