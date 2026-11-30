# 为什么不直接问 ChatGPT 或 Claude

[English](why-not-just-ask-an-ai.md) · [한국어](why-not-just-ask-an-ai.ko.md) · [日本語](why-not-just-ask-an-ai.ja.md) · [中文](why-not-just-ask-an-ai.zh.md)

通用 AI 助手可用于解释标准、组织方法说明的结构或起草给客户的答复文字，但其设计目的并不是生成可供客户、核查机构或披露标准追溯和复现的排放数字。本工具的定位是与 AI 助手配合使用：**文字交给 AI 润色，数字取自有来源、结果确定的计算。**

以下证据收集于 2026 年 11 月。厂商自行发布的基准测试和预印本均已注明。模型版本更新较快，因此每个数字均注明年份和来源。

## 对比

| 要求 | 不借助工具的 AI 助手（证据） | 本工具 |
|---|---|---|
| **因子准确** | 在一项针对五个前沿模型、共 467 道题且不使用工具的基准测试中，已作答的排放因子问题有 43–65% 落在参考值 ±10% 以内；即使模型说出了正确的发布机构，数值仍有 31–58% 出错。接入有来源的查询工具后，准确率升至 99–100%。*（GreenCalculus 2026，厂商基准测试，未经同行评审）* [1] 在一项由专家评审 11 个 LLM 完成 22 项生命周期评价任务的研究中，37% 的回答含有不准确或误导性信息，部分模型编造的引用最高达 40%。*（Donaldson 等 2025，预印本）* [2] | 每个因子均摘自官方发布文件，并与其 URL、版本和核实状态（已核实、部分核实、推导值）一并保存。核算依据表显示每一行所用的因子。 |
| **相同输入，相同结果** | 在 temperature 0 条件下，相同的 10 次运行准确率相差最多 15 个百分点。*（Atil 等 2025，经同行评审，Eval4NLP）* [3] 配置完全相同的 LLM 数据分析得出实质不同的结果，有时符号相反。*（Cui & Alexander 2026，预印本）* [4] | 计算引擎是确定性的，并经单元测试验证。报告上打印复现校验码（对规范化输入、因子、数据集和引擎版本计算的 SHA-256），任何人均可重新计算。 |
| **审计线索** | GHG Protocol 企业标准要求文件记录“足以使第三方在获得相同源数据时得出相同结果”。[5] IFRS S2（第 29 段、B29）和 KSSB 第 2 号要求披露计量方法、输入数据和所用排放因子。[6][7] ISSA 5000（适用于 2026 年 12 月 15 日及以后开始的期间）要求鉴证人员确认方法得到一致应用，并将报告数字与基础记录进行核对。[8] 对话记录没有可供核对的固定版本。 | 核算依据表（活动数据 × 因子 = 排放量，附来源、版本和 GWP 基准）载于报告、Excel 文件和 CSV。核验包（JSON）可在应用中重新载入，以重新计算并比对，同时列出此后发生变化的因子。 |
| **保密** | 2024 年一项面向约 2,600 名隐私和安全专业人员的调查显示，27% 的组织曾至少暂时禁止使用生成式 AI，63% 限制了可输入的数据。*（Cisco 2024 Data Privacy Benchmark）* [9] 韩国个人信息保护委员会（2025）指出，输入面向个人用户的 AI 服务的数据可能被服务提供方再利用；韩国国家情报院《AI 安全指南》（2025）建议不要向外部商用 AI 服务输入敏感数据。[10][11] | 无后端。输入数据仅保存在浏览器和用户自行保存的文件中。CI 中的端到端测试在应用向其他来源发出任何请求时即判定失败，导出和核验包检查过程也包括在内。 |
| **客户与披露格式** | AI 助手可以描述模板，但不会在多个模板之间保持同一套数字一致。 | 一套输入可同时填写通用供应商模板、EFRAG VSME B3、KSSB 第 2 号温室气体指标，以及本工具所核算的 CDP SME 气候项目。工具不核算的项目留空并标注为“未核算”。 |

## AI 助手适用的场景

- 用通俗语言解释标准或问卷条目。
- 根据本工具报告中的数字起草说明性文字（方法描述、减排计划措辞）。
- 将杂乱的活动描述对应到经整理的因子清单。已发表的、在这方面表现良好的系统均基于固定的因子数据库运行，而非生成数字。[12]

## 本工具的局限

核算范围为 Scope 1·2 及部分 Scope 3 类别。Scope 3 对已收录有来源因子的类别按活动数据核算；基于支出的核算仅在用户自行填写因子时进行。Scope 2 同时按基于位置和基于市场的方法报告；基于市场的数值仅计入用户填写并确认符合 Scope 2 质量标准（Scope 2 Quality Criteria）的合同工具。燃料能源的 MWh 换算仅适用于韩国和美国，英国液体燃料、日本和中国不予核算。SBTi 中小企业预检仅供参考，不能替代 SBTi 验证。CDP SME 问题编号取自 CDP 2026 年 Bite-Sized Guidance；核算方法、排除项和按业务活动划分的明细在该文件中没有编号，因此以主题名称显示。

## 来源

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
