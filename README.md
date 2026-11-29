<p align="center"><img src="docs/social-preview.png" alt="KYNES 감축 로드맵" width="760"></p>

# KYNES 감축 로드맵 (netzero-roadmap-kr)

원청에서 감축목표와 배출량 자료를 요청받은 **중소·중견 협력사**를 위한 오픈소스 도구입니다. 전력·연료 고지서 수치로 Scope 1·2 배출량을 산정하고, SBTi 중소기업 트랙 기준의 감축목표와 연도별 이행 로드맵, 투자 회수기간, 활용 가능한 정부 지원사업을 한 번에 정리합니다.

[English](README.en.md) · [웹앱](https://kynes-institute.github.io/netzero-roadmap-kr/) · [계산 방법](docs/methodology.md) · [배출계수 데이터](https://github.com/kynes-institute/korea-ghg-factors)

## 특징

- **로그인 없음, 서버 전송 없음.** 입력값은 브라우저 안에만 저장됩니다. 외부 분석·추적 코드를 쓰지 않습니다.
- **출처가 붙은 계수.** 배출계수는 [korea-ghg-factors](https://github.com/kynes-institute/korea-ghg-factors)에서 가져오며, 화면과 보고서에 원 출처와 확인 상태를 표시합니다.
- **출처 없는 기본값을 넣지 않음.** 감축수단의 감축량·투자비·절감액은 사용자가 현장 진단·견적 값으로 입력합니다.
- **제출용 결과물.** A4 보고서(PDF 인쇄), 엑셀, 원청 제출용 CSV.
- **2050 넷제로 경로.** 2030 단기 목표와 2050 장기 목표(SBTi 중소기업 넷제로 기준)를 한 그래프에서 비교합니다.
- **계산 도우미.** 설비 진단에서 나온 에너지 절감량과 고지서 단가로 감축량과 절감액을 계산합니다.
- **작업 파일.** 입력 내용을 JSON 파일로 저장하고 다른 PC에서 불러옵니다.
- **계산 엔진 분리.** `src/core`는 의존성 없는 TypeScript 모듈이라 다른 도구에서도 가져다 쓸 수 있습니다(`npm run build:lib`).

## 화면 흐름

회사·기준연도 → 에너지 사용량 → 배출 현황 → 목표 → 감축수단 → 로드맵(경로·현금흐름) → 지원사업 → 보고서

| 배출 현황 | 이행 로드맵 |
|---|---|
| ![배출 현황](docs/screenshot-emissions.png) | ![이행 로드맵](docs/screenshot-roadmap.png) |

화면 디자인은 Claude Design으로 작성했으며 원본은 [`design/claude-design-v1`](design/claude-design-v1)에 있습니다. 화면의 예시정밀(주)는 가상 기업이고 수치는 설명용 예시입니다.

## 계산 엔진 사용

```ts
import { computeEmissions, computeTarget, buildPathway, cashflow } from './src/core/index.ts';
import factors from './data/factors.kr.json' with { type: 'json' };
import rules from './data/target-rules.json' with { type: 'json' };

const f = factors.profiles['kr-ets4-sar'].factors;
const base = computeEmissions([
  { factorId: 'electricity', amount: 3200 },   // MWh
  { factorId: 'city-gas', amount: 210 },       // 천Nm3
], f);
const target = computeTarget(rules[0], 2025, base.total); // SBTi 중소기업 트랙
const path = buildPathway(target, measures);
```

## 개발

```bash
npm install
npm test            # 계산 엔진 테스트 (node:test)
npm run typecheck
npm run dev         # 웹앱 개발 서버
npm run build       # dist/ 정적 빌드
```

Node.js 23.6 이상(TypeScript 직접 실행)을 사용합니다.

## 데이터

| 파일 | 내용 |
|---|---|
| `data/factors.kr.json` | 배출계수 (korea-ghg-factors v0.1.0 사본) |
| `data/target-rules.json` | 목표 규칙. SBTi 중소기업 트랙 2030 단기 목표(기준연도별 감축률, 출처 포함) |
| `data/programs.kr.json` | 정부 지원사업 목록(링크, 마지막 확인일) |
| `data/measures.kr.json` | 감축수단 템플릿(수치 기본값 없음) |

## 한계

- Scope 1·2, 위치 기반 산정입니다. 시장 기반(재생에너지 구매 인정)과 Scope 3는 다루지 않습니다.
- 감축수단 효과는 시작연도부터 전량 반영하는 단순 모형입니다.
- SBTi 2023년 이후 기준연도 감축률(42%)은 원문 확인 전이라 화면에 "확인 필요"로 표시합니다. SBTi 기업 넷제로 표준 v2.0이 2028년부터 의무 적용될 예정입니다.
- 결과는 참고용이며 제3자 검증이나 SBTi 승인을 대체하지 않습니다.

## 로드맵

탄소중립 경로 분석(MACC·시나리오), Scope 3 간이 산정, 자연·생물다양성 모듈로 넓혀 갑니다. 자세한 내용은 [ROADMAP.md](ROADMAP.md)에 있습니다.

## 기여

이슈와 PR을 환영합니다. 수치 기본값을 추가할 때는 원 출처 URL과 판(版)이 필요합니다. [CONTRIBUTING.md](CONTRIBUTING.md)를 참고합니다.

## 라이선스

[Apache-2.0](LICENSE). 배출계수 데이터는 [CC BY 4.0](https://github.com/kynes-institute/korea-ghg-factors/blob/main/LICENSE).

---

운영: [KYNES Institute(카인즈연구소)](https://kynes.institute)

협력사 감축목표 수립, 현장 진단, SBTi 신청, 정부 지원사업 연계 상담이 열려 있습니다. 범위와 일정은 상담을 통해 정합니다. 문의: j.park@kynes.institute
