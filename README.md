# AI Daily — 每日 AI 重要新闻

每天早上 **06:00（JST）** 自动更新的 AI 新闻汇总网站，内容覆盖：

- **模型进展**：大模型发布、基准测试、技术突破
- **资本市场**：融资、估值、并购、上市公司动态
- **中美竞争**：中国 AI 企业、芯片与出口管制
- **开源模型**：开源/开放权重模型与工具发布
- **政策监管** 与 **行业应用**

## 它如何自动更新

1. `scripts/collect.py`（纯 Python 标准库，无依赖）从公开 RSS 源（OpenAI、DeepMind、Hugging Face、TechCrunch、The Verge、arXiv 等）抓取最近 48 小时条目，按关键词分类、去重、排序，写入 `data/latest.json` 并按日期归档到 `data/archive/`。
2. **GitHub Actions**（`.github/workflows/daily-update.yml`）每天 21:00 UTC（= 06:00 JST）自动运行采集并提交数据。这一层不依赖服务器，服务器关机也不会断更。
3. **OCI 免费实例** 只负责托管静态站：cron 每天 06:00 执行 `deploy/update.sh` 拉取最新数据，Nginx 对外提供访问。

网站是纯静态页面（HTML/CSS/JS），自适应浏览器窗口大小，深色/浅色自动跟随系统，分类筛选与往期归档都在前端完成。

界面支持 **中文 / 日本語 / English 三种语言**（右上角切换，选择会保存在浏览器中）。新闻按固定顺序**分区分组显示**——模型进展、资本市场、中美竞争、开源模型、政策监管、行业应用、行业动态，每个分区有独立标题和条数，也可以点顶部分类标签只看某一类。新闻标题与摘要保留原文，分类在采集时以稳定英文 key 存储，前端按当前语言翻译分类名，因此切换语言不会打乱数据。

## 本地预览

```bash
python3 scripts/collect.py        # 采集当天数据
python3 -m http.server 8000       # 打开 http://localhost:8000
```

## 部署到 OCI

在 OCI Ubuntu 实例上运行：

```bash
curl -fsSL https://raw.githubusercontent.com/joeyjoey76/ai-daily-news/main/deploy/setup-oci.sh | sudo bash
```

然后在 OCI 控制台安全列表中放行 80 端口，即可通过实例公网 IP 访问。有域名后按 `deploy/nginx.conf` 注释用 certbot 配置 HTTPS。

## 说明

内容自动采集自公开来源，标题与链接均指向原文；本站仅做汇总展示，不构成投资建议。个别信息源临时不可用时脚本会跳过该源，不影响整体更新。
