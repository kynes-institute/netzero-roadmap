# ChatGPT や Claude に聞くこととの違い

[English](why-not-just-ask-an-ai.md) · [한국어](why-not-just-ask-an-ai.ko.md) · [日本語](why-not-just-ask-an-ai.ja.md) · [中文](why-not-just-ask-an-ai.zh.md)

汎用の AI アシスタントは、基準の説明、算定方法メモの構成、取引先への回答文の作成に有用です。ただし、取引先、検証機関、開示基準が追跡し再現できる排出量の数値を作成するようには設計されていません。本ツールはそれらと併用することを前提としています。**文章は AI で整え、数値は出典が付き結果が一意に定まる計算から取得します。**

以下の根拠は2026年11月に収集したものです。ベンダー自身によるベンチマークとプレプリントはその旨を明記しています。モデルの版は短期間で変わるため、各数値には年と出典を併記しています。

## 比較

| 要件 | ツールを使わない AI アシスタント（根拠） | 本ツール |
|---|---|---|
| **正確な係数** | ツールを使わない最先端モデル5種を対象とした467問のベンチマークでは、回答があった排出係数の質問のうち参照値の10%以内に収まった割合は43〜65%でした。モデルが正しい発行機関を挙げた場合でも、数値が誤っていた割合は31〜58%でした。出典付きの検索ツールを用いると、正答率は99〜100%に上がりました。*(GreenCalculus 2026、ベンダーによるベンチマーク、査読なし)* [1] LLM 11種を22のライフサイクルアセスメント課題で専門家が評価した研究では、回答の37%に不正確または誤解を招く情報が含まれ、一部のモデルは引用の最大40%を捏造していました。*(Donaldson et al. 2025、プレプリント)* [2] | すべての係数は公式刊行物から転記し、URL、版、確認状態（確認済み、部分確認、計算値）とともに保存しています。算定根拠表には各行で使用した係数を表示します。 |
| **同じ入力に同じ結果** | temperature 0 で同一の実行を10回行っても、正答率は最大15ポイント変動しました。*(Atil et al. 2025、査読あり、Eval4NLP)* [3] 同一設定の LLM によるデータ分析が実質的に異なる結果を示し、符号が逆になる場合もありました。*(Cui & Alexander 2026、プレプリント)* [4] | 計算エンジンは決定的で、単体テストで確認しています。正規化した入力値、係数、データセット、エンジン版の SHA-256（再現確認コード）をレポートに印字しており、誰でも再計算できます。 |
| **算定根拠の記録** | GHG プロトコル企業基準は、「同じ元データが与えられれば第三者が同じ結果を導き出せる程度に十分な」文書化を求めています。[5] IFRS S2（第29項、B29項）と KSSB 第2号は、測定アプローチ、インプット、使用した排出係数の開示を求めています。[6][7] ISSA 5000（2026年12月15日以降に開始する期間に適用）は、保証業務実施者に対し、方法が一貫して適用されたことの確認と、報告数値と基礎記録との照合を求めています。[8] チャットの記録には、照合の基準となる固定された版がありません。 | 算定根拠表（活動量 × 係数 = 排出量、出典・版・GWP 基準を併記）をレポート、Excel ファイル、CSV で提供します。検証パッケージ（JSON）をアプリで再度読み込むと、再計算して一致を確認し、その後に変更された係数を一覧表示します。 |
| **機密保持** | 約2,600人のプライバシー・セキュリティ専門家を対象とした2024年の調査では、27%の組織が生成 AI を少なくとも一時的に禁止し、63%が入力できるデータを制限していました。*(Cisco 2024 Data Privacy Benchmark)* [9] 韓国の個人情報保護委員会（2025）は、一般消費者向け AI サービスへの入力が提供者によって再利用される可能性があると指摘しており、韓国国家情報院の AI セキュリティガイドブック（2025）は、外部の商用 AI サービスに機微なデータを入力しないよう勧告しています。[10][11] | バックエンドはありません。入力値はブラウザと利用者が保存したファイルにのみ残ります。出力処理やパッケージ確認を含め、アプリが他のオリジンへ一件でもリクエストを送ると、CI のエンドツーエンドテストが失敗します。 |
| **取引先・開示の様式** | アシスタントは様式を説明することはできますが、複数の様式にわたって一組の数値を一貫して保つことはしません。 | 一組の入力から、汎用サプライヤー様式、EFRAG VSME B3、KSSB 第2号 GHG 指標、本ツールが算定する CDP SME 気候項目を作成します。本ツールが算定しない項目は空欄のまま「未算定」と表示します。 |

## AI アシスタントが役立つ場面

- 基準や質問票の項目を平易な言葉で説明すること。
- 本ツールのレポートの数値をもとに、説明文（算定方法の記述、削減計画の文言）を作成すること。
- 活動内容の雑多な記述を、整備された係数リストに対応付けること。これを高い精度で行うと報告されているシステムは、数値を生成するのではなく、固定された係数データベースの上で動作します。[12]

## 本ツールの限界

対象は Scope 1·2 と、一部の Scope 3 カテゴリです。Scope 3 は、出典のある係数を収録したカテゴリについて活動量ベースで算定し、支出ベースは利用者が係数を入力した場合に限り算定します。Scope 2 はロケーション基準とマーケット基準の両方で報告し、マーケット基準の値には、利用者が入力し Scope 2 品質基準（Scope 2 Quality Criteria）を満たすことを確認した契約手段のみを反映します。燃料エネルギーの MWh 換算は韓国と米国のみ対応しており、英国の液体燃料、日本、中国は未算定です。SBTi 中小企業向け事前チェックは参考であり、SBTi のバリデーションに代わるものではありません。CDP SME の設問番号は CDP の2026年版 Bite-Sized Guidance によるものです。算定方法、除外項目、事業活動別の内訳には同資料で番号が付されていないため、トピック名で表示しています。

## 出典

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
