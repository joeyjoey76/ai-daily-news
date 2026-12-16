#!/usr/bin/env python3
"""每日 AI 新闻采集脚本（仅使用 Python 标准库，无第三方依赖）。

- 从一组公开 RSS/Atom 源抓取最近 48 小时条目
- 按关键词分类：模型进展 / 资本市场 / 中美竞争 / 开源模型 / 行业应用 / 政策监管
- 去重、按重要性（多源提及、标题关键词权重、时效）排序
- 输出 data/latest.json（网站读取）并按日期归档 data/archive/YYYY-MM-DD.json

用法：python3 scripts/collect.py [--max 24]
在 GitHub Actions（每天 06:00 JST）和 OCI 实例 cron 上均可运行。
"""
import argparse
import datetime as dt
import hashlib
import html
import json
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
JST = dt.timezone(dt.timedelta(hours=9))

FEEDS = [
    # 官方博客 / 研究机构
    ("OpenAI", "https://openai.com/news/rss.xml"),
    ("Google DeepMind", "https://deepmind.google/blog/rss.xml"),
    ("Hugging Face", "https://huggingface.co/blog/feed.xml"),
    ("MIT News AI", "https://news.mit.edu/rss/topic/artificial-intelligence2"),
    # 科技媒体
    ("TechCrunch AI", "https://techcrunch.com/category/artificial-intelligence/feed/"),
    ("The Verge AI", "https://www.theverge.com/rss/ai-artificial-intelligence/index.xml"),
    ("VentureBeat AI", "https://venturebeat.com/category/ai/feed/"),
    ("Ars Technica AI", "https://arstechnica.com/ai/feed/"),
    # 论文 / 开源
    ("arXiv cs.AI", "http://export.arxiv.org/rss/cs.AI"),
    ("arXiv cs.CL", "http://export.arxiv.org/rss/cs.CL"),
]

# 分类使用稳定的英文 key，前端按 zh/ja/en 三种语言翻译显示，避免数据与语言耦合
CATEGORIES = {
    "open_source": ["open source", "open-source", "open weight", "open-weight",
              "hugging face", "github", "开源", "apache", "mit license",
              "qwen", "llama", "mistral"],
    "us_china": ["china", "chinese", "deepseek", "alibaba", "baidu", "bytedance",
              "huawei", "export control", "chip ban", "semiconductor ban",
              "smuggling", "中美", "中国", "芯片禁令", "出口管制"],
    "capital": ["funding", "raises", "valuation", "ipo", "acquire", "acquisition",
              "investment", "billion", "stock", "shares", "融资", "估值", "收购", "上市"],
    "model": ["model", "gpt", "gemini", "claude", "llama", "llm", "benchmark",
              "release", "launch", "unveil", "模型", "发布", "大模型"],
    "policy": ["regulation", "policy", "law", "eu ai act", "executive order",
              "sec filing", "congress", "senator", "investigation", "probe",
              "testimony", "prosecuted", "safety rules", "evaluator", "safety",
              "监管", "政策", "法案", "安全"],
    "industry": ["robot", "healthcare", "medical", "autonomous", "agent", "coding",
              "codex", "机器人", "医疗", "自动驾驶", "智能体"],
}
DEFAULT_CATEGORY = "general"

IMPORTANCE_WORDS = ["launch", "release", "unveil", "announce", "breakthrough",
                    "billion", "record", "first", "发布", "突破", "首次"]


def fetch(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "ai-daily-news/1.0"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return r.read()


def text_of(el, *names):
    for n in names:
        child = el.find(n)
        if child is not None and child.text:
            return child.text.strip()
    return ""


NS = {"atom": "http://www.w3.org/2005/Atom"}


def parse_feed(source: str, raw: bytes):
    items = []
    try:
        root = ET.fromstring(raw)
    except ET.ParseError:
        return items
    # RSS 2.0
    for it in root.iter("item"):
        items.append({
            "source": source,
            "title": text_of(it, "title"),
            "link": text_of(it, "link"),
            "summary": re.sub("<[^>]+>", "", text_of(it, "description"))[:300],
            "date": text_of(it, "pubDate", "date"),
        })
    # Atom
    if not items:
        for e in root.iter("{http://www.w3.org/2005/Atom}entry"):
            link = ""
            for l in e.findall("atom:link", NS):
                if l.get("rel") in (None, "alternate"):
                    link = l.get("href", "")
                    break
            items.append({
                "source": source,
                "title": text_of(e, "atom:title"),
                "link": link,
                "summary": re.sub("<[^>]+>", "", text_of(e, "atom:summary", "atom:content"))[:300],
                "date": text_of(e, "atom:published", "atom:updated"),
            })
    return [i for i in items if i["title"] and i["link"]]


def parse_date(s: str):
    if not s:
        return None
    s = s.strip()
    for fmt in ("%a, %d %b %Y %H:%M:%S %z", "%a, %d %b %Y %H:%M:%S %Z",
                "%Y-%m-%dT%H:%M:%S%z", "%Y-%m-%dT%H:%M:%SZ", "%Y-%m-%d"):
        try:
            d = dt.datetime.strptime(s.replace("GMT", "+0000").replace("Z", "+0000"), fmt)
            return d if d.tzinfo else d.replace(tzinfo=dt.timezone.utc)
        except ValueError:
            continue
    return None


def categorize(title: str, summary: str) -> str:
    blob = f"{title} {summary}".lower()
    best, best_hits = DEFAULT_CATEGORY, 0
    for cat, words in CATEGORIES.items():
        hits = sum(1 for w in words if w in blob)
        if hits > best_hits:
            best, best_hits = cat, hits
    return best


def score(item, when):
    blob = f"{item['title']} {item['summary']}".lower()
    s = sum(2 for w in IMPORTANCE_WORDS if w in blob)
    age_h = max(0.0, (dt.datetime.now(dt.timezone.utc) - when).total_seconds() / 3600)
    return s + max(0.0, 24 - age_h) / 24  # 时效加分


def source_group(source: str) -> str:
    # arXiv 两个频道合并计数：2026-12-11 每频道各 5 条、合计 10/24，
    # 按频道限额挡不住论文占比过高，改为 arXiv 合计最多 5 条。
    return "arXiv" if source.startswith("arXiv") else source


def select_top(collected, max_items, previous_links=frozenset()):
    """按分数选条目：arXiv 合计上限 5、其他单一来源上限 8；
    昨天已出现过的链接降到队尾，只在新条目不够时才补位（48 小时窗口
    会让同一条新闻连续两天入选，2026-12-11 有 6 条与前一天重复）。"""
    ordered = sorted(
        collected,
        key=lambda i: (i["link"] in previous_links, -i["_score"]),
    )
    caps = {"arXiv": 5}
    counts, top = {}, []
    for it in ordered:
        group = source_group(it["source"])
        if counts.get(group, 0) >= caps.get(group, 8):
            continue
        counts[group] = counts.get(group, 0) + 1
        top.append(it)
        if len(top) >= max_items:
            break
    return top


def load_previous(latest_path, today: str):
    """读旧 latest.json 与最近两天归档：返回 (三语保留表, 近两日链接集合)。
    降权与三语保留都覆盖最近两天：72 小时扩窗会把两天前的条目带回来，
    只看昨天的话它们既不降权、又会丢掉归档里已有的三语摘要。
    旧数据是今天的（同日重跑）时不降权，避免把今天已选条目洗掉。"""
    previous, previous_links = {}, set()
    sources = []
    if latest_path.exists():
        sources.append(latest_path)
    archive_dir = latest_path.parent / "archive"
    if archive_dir.is_dir():
        past = sorted((f for f in archive_dir.glob("*.json") if f.stem < today),
                      reverse=True)[:2]
        sources.extend(past)
    for path in sources:
        try:
            old_payload = json.loads(path.read_text(encoding="utf-8"))
        except Exception:
            continue
        for old in old_payload.get("items", []):
            link = old.get("link", "")
            if not link:
                continue
            if (old.get("summaries") or old.get("titles")) and link not in previous:
                previous[link] = {
                    "summaries": old.get("summaries"), "titles": old.get("titles")}
            if old_payload.get("date") != today:
                previous_links.add(link)
    return previous, previous_links


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--max", type=int, default=24)
    args = ap.parse_args()

    now = dt.datetime.now(JST)
    # 先按 72 小时硬窗口收集，再决定实际窗口：48 小时内供给不足 12 条时
    # （周末常见：arXiv 周末无新公告、各源发稿少）扩到 72 小时补足，
    # 否则维持 48 小时。2026-12-13 周日 48h 供给仅 9 条、72h 有 32 条。
    hard_cutoff = dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=72)
    seen, collected = set(), []
    for source, url in FEEDS:
        try:
            raw = fetch(url)
        except Exception as e:  # 单个源失败不中断整体
            print(f"[warn] {source}: {e}", file=sys.stderr)
            continue
        for item in parse_feed(source, raw):
            when = parse_date(item["date"])
            if when is None or when < hard_cutoff:
                continue
            key = hashlib.sha1(re.sub(r"\W+", "", item["title"].lower()).encode()).hexdigest()
            if key in seen:
                continue
            seen.add(key)
            item["title"] = html.unescape(item["title"])
            item["summary"] = html.unescape(item["summary"]).strip()
            item["category"] = categorize(item["title"], item["summary"])
            item["published_at"] = when.astimezone(JST).isoformat()
            item["_score"] = score(item, when)
            item["_when"] = when
            collected.append(item)

    cutoff48 = dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=48)
    fresh48 = [i for i in collected if i["_when"] >= cutoff48]
    if len(fresh48) >= 12:
        collected = fresh48
        print(f"[info] 48h window: {len(collected)} items", file=sys.stderr)
    else:
        print(f"[info] thin supply ({len(fresh48)} in 48h), widened to 72h: {len(collected)} items", file=sys.stderr)
    for i in collected:
        i.pop("_when", None)

    # 三语摘要：默认用原文摘要兜底；若旧数据里同一链接已有人工/AI 生成的三语摘要则保留，不覆盖
    previous, previous_links = load_previous(
        ROOT / "data" / "latest.json", now.strftime("%Y-%m-%d"))
    top = select_top(collected, args.max, previous_links)
    for i in top:
        i.pop("_score", None)
        prev = previous.get(i["link"]) or {}
        i["summaries"] = prev.get("summaries") or {
            "zh": i["summary"], "ja": i["summary"], "en": i["summary"]}
        # 三语标题（速览目录用）：已有则保留，没有先用原标题兜底，等每日补齐任务生成
        i["titles"] = prev.get("titles") or {
            "zh": i["title"], "ja": i["title"], "en": i["title"]}

    payload = {
        "date": now.strftime("%Y-%m-%d"),
        "updated_at": now.isoformat(),
        "count": len(top),
        "items": top,
    }
    (ROOT / "data").mkdir(exist_ok=True)
    (ROOT / "data" / "archive").mkdir(exist_ok=True)
    (ROOT / "data" / "latest.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    (ROOT / "data" / "archive" / f"{payload['date']}.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"OK {payload['date']}: {len(top)} items")


if __name__ == "__main__":
    main()
