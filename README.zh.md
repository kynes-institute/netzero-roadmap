<p align="center"><img src="docs/social-preview-en.png" alt="KYNES Net-Zero Roadmap" width="760"></p>

# KYNES Net-Zero Roadmap

**在浏览器中编制净零路径和 TNFD 方式自然相关报告的开源工具。每个数值均附有来源和版本，相同输入始终得到相同结果。**

[在浏览器中使用](https://kynes.institute/tools/roadmap/) · [English](README.md) · [한국어](README.ko.md) · [日本語](README.ja.md) · [MCP 服务器](docs/mcp.md) · [ROADMAP](ROADMAP.md)

无需账户，没有服务器，输入数据不会离开用户设备。代码采用 Apache-2.0。

<p align="center"><img src="docs/demo.gif" alt="净零路径界面示例" width="820"></p>

## 两个编制领域

**净零路径**：面向被客户企业要求提供排放数据和减排目标的供应商
- 依据电力、燃料和制冷剂缴费单据核算 Scope 1·2 排放量（Scope 2 分基于位置和基于市场），筛查 Scope 3 的15个类别
- SBTi 中小企业路径（目标审核检查清单 v4.1）的近期目标和2050年净零路径，以及中小企业标准预检查
- 按措施汇总减排量、投资额、回收期和累计现金流，形成逐年路线图（数值由用户录入，不含无来源的默认值）

**自然·生物多样性**：TNFD LEAP 方法，限于直接运营场所（界面目前以英文显示）
- 与保护地的距离（韩国国家公园、英格兰指定地区、美国 PAD-US GAP 1·2、日本自然公园地区）、WRI Aqueduct 4.0 水资源压力和 TNFD C3.0 缺水地区标记、各场所位置图
- 优先依赖与影响（用户自有的 ENCORE 文件或核对表，不打分）、按 TNFD 类别的风险与机遇登记表
- TNFD 19项核心全球指标和14项建议披露的草稿

**输出成果**：A4报告（打印为PDF）、Excel 和 CSV、客户企业问卷模板（通用模板、EFRAG VSME B3、KSSB 第2号、CDP 中小企业、TNFD 核心指标），以及第三方可据以重新计算相同结果的核验包和复现校验码

## 与直接询问 AI 的区别

AI 助手适合解释准则和起草文字，但公开基准测试显示，在不借助工具时回答的排放因子有相当部分与参考值不符，相同问题的结果也会变化。建议由 AI 负责文字，由附有来源、结果固定的工具提供数值。详情和来源：[docs/why-not-just-ask-an-ai.zh.md](docs/why-not-just-ask-an-ai.zh.md)

## 支持国家与数据

| 国家 | 排放因子（默认集） | 许可 |
|---|---|---|
| 韩国 | korea-ghg-factors 0.1.0 | CC BY 4.0 |
| 英国 | DESNZ 2026 (v1.2) | OGL v3.0 |
| 美国 | EPA GHG Emission Factors Hub 2025、eGRID2023 | 公有领域 |
| 日本 | 环境省《核算方法·排放因子一览》、电力替代值 0.000416 t-CO2/kWh（仅 CO2） | 公共数据利用规约 第1.0版（与 CC BY 4.0 兼容） |
| 中国（部分核实） | 生态环境部、国家统计局公告2025年第47号（0.5306 kgCO2/kWh），2015年行业指南燃料默认值（仅 CO2） | 未找到开放许可；仅使用数值并注明来源 |

各因子的核实状态（已核实、部分核实、推算值）及自然数据范围见[英文 README](README.md#countries-and-data-coverage)和 [NOTICE](NOTICE)。

## 隐私、MCP 与开发

没有服务器。不加载外部字体、地图或分析代码；任何界面或导出向其他源发出请求时，浏览器测试即失败。首次加载后可离线使用。面向 AI 代理的本地 MCP 服务器（`netzero-roadmap-mcp`）见 [docs/mcp.md](docs/mcp.md)，命令行工具见 [docs/cli.md](docs/cli.md)。

```bash
npm install && npm test && npm run e2e && npm run build
```

## 局限

结果仅供参考，不能替代第三方核查、鉴证或 SBTi 目标审核。目标和路径以 Scope 1·2 为对象。自然领域仅涵盖直接运营场所，保护地仅筛查韩国（国家公园）、英格兰、美国（PAD-US GAP 1·2，1,000 英亩以上）和日本（2015 年版自然公园地区，不含冈山县）。译文尚未经母语人士审校。

## 贡献、引用与许可

欢迎通过 Issue 提交国家数据包（[方法](docs/add-a-country.md)）、译文审校和数值更正。引用请参照 [CITATION.cff](CITATION.cff)。代码采用 [Apache-2.0](LICENSE)，数据沿用各来源的许可。

---

维护方：[KYNES Institute](https://kynes.institute)（韩国）
