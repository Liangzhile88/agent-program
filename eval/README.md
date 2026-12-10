# 评测

轻量评测集，覆盖常见梗、偏僻梗、多义梗、无结果和资源检索五类问题。

## 运行

```bash
npm run eval:mock
npm run eval:mock -- --out eval/results/mock-baseline.json
npm run eval:live -- --limit 5
```

- `mock`：使用固定问题、脚本化 Provider 和 fixture 搜索工具，结果可重复，用于检查预算、停止原因和收尾证据选择。
- `live`：使用真实 Provider 和真实搜索工具，只跑前 5 题，适合人工查看回答质量。真实模式会消耗 API 额度。
- `--case <id>`：只运行一个用例。
- `--limit <n>`：限制用例数量；`0` 表示不限制。
- `--out <path>`：指定结果 JSON 路径，默认 `eval/results/<mode>-latest.json`。

## 指标

每题记录搜索次数、被拦截次数、上下文候选 URL 数、收尾原因、收尾证据来源数、步骤数和耗时。自动检查包括：

- 搜索次数不超过问题类型预算。
- 候选 URL 不超过硬上限。
- 预期停止原因与实际收尾原因一致。
- 收尾请求只包含 system 和 user，不包含工具消息或 `tool_calls`。
- 收尾证据来源不超过软上限，且在有候选来源时确实包含结构化来源。
- 无结果题明确说明未能确认。
- 资源题包含可核验链接。

回答正确性、出处准确性和语气仍需要人工查看 `live` 结果。

## 基线对比

修改搜索、预算或收尾逻辑前后，各保存一份结果再比较：

```bash
npm run eval:mock -- --out eval/results/mock-baseline.json
# 修改代码
npm run eval:mock -- --out eval/results/mock-latest.json
```

对比 `summary` 和每个用例的 `finalizationReason`、`executedSearches`、`candidateUrls`、`finalizationEvidenceSources`。