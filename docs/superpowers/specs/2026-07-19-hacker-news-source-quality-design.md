# Hacker News Source Quality Design

日期：2026-07-19  
状态：用户已批准

## 目标

在 Reddit RSS 暂不可用期间，将 Preddit 固定为 Hacker News 优先的手动刷新工具。提高候选覆盖、主题相关性、来源多样性和单次抓取容错，同时保留现有的精确内容翻译缓存：同一 HN 帖子的 ID、频道、标题、正文和更新时间未变化时，不再请求 MiniMax。

## 范围

- 刷新路由只使用 `HackerNewsProvider`；保留 RSS 代码作为未来 Reddit API 迁移参考，但不再参与生产刷新。
- HN 同时读取 Top、Best、New、Ask、Show 五个官方列表。
- 选择阶段优先保证 Ask、Show 和新内容的覆盖，再以全局质量分补足到 15 条。
- 质量分综合主题相关性、故事分数、评论数、发布时间和候选列表位置；同一外部域名限制数量，避免单一站点淹没结果。
- 单个列表或 item 请求失败只降低覆盖，不让可用的 HN 内容整体失败；所有列表不可用时仍返回现有的 HN 不可用错误。
- HN 卡片的稳定频道只区分 `Ask HN`、`Show HN` 和 `Hacker News`，不因其同时出现在 Top/Best/New 而变化，避免无意义的 MiniMax 缓存失效。

## 明确不做

- 不抓取任意 HN 外链正文。本轮不新增对不受控站点的服务端抓取，以避免 SSRF、重定向、版权/robots 和刷新延迟问题。
- 不接入 Reddit、GitHub、Stack Exchange 或数据库。
- 不改变 MiniMax 的缓存协议、原文约束、翻译输出校验或全量简报合成逻辑。

## 数据流

```text
HN 五个列表 -> 去重候选及稳定频道 -> 部分成功 item 拉取
-> 相关性/互动/时效排序 -> 频道与域名多样性选择 -> 15 条
-> 现有 refreshFeed 精确缓存判断 -> 仅翻译新增或变更帖子
```

## 验收条件

1. 刷新路由不再尝试 Reddit RSS。
2. HN 输入覆盖 Top、Best、New、Ask、Show，且 Ask/Show 有可用内容时不会被普通新闻完全挤出。
3. 一个列表或 item 失败时，其他可用内容仍可生成 Feed。
4. 同一 HN 帖子仅因分数、评论数或所处列表变化时，仍复用本地翻译；标题、正文、频道或更新时间改变时仍按现有规则重译。
5. 现有完整测试、TypeScript、ESLint 和生产构建通过。
