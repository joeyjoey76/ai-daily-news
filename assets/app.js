(function () {
  // ---------- 三语词典：界面、分类名、栏目名；每条新闻的摘要按当前语言取 summaries[lang] ----------
  const I18N = {
    zh: {
      locale: 'zh-CN', hero_title: '今日 AI 要闻', toc_title: '一分钟速览',
      intro: '每天早上 6 点，为你汇总过去 24 小时 AI 领域最重要的新闻 — 模型进展、资本市场、中美竞争与开源动态，每条附摘要与原文链接。',
      archive: '往期归档', empty: '该分类今天暂无新闻。',
      disclaimer: '内容自动采集自公开来源，每条新闻末尾附原文链接。本站仅做新闻汇总，不构成投资建议。',
      loading: '正在加载最新数据…', load_failed: '数据加载失败，请稍后再试。',
      source: '来源', read_more: '阅读原文',
      summary: (date, count, t) => `${date} · 共 ${count} 条 · 更新于 ${t}`,
      summary_archive: (date, count) => `${date}（归档）· 共 ${count} 条`,
      data_date: d => `数据日期 ${d}`, no_data: '（无）',
      cats: { all: '全部', model: '模型进展', capital: '资本市场', us_china: '中美竞争', open_source: '开源模型', policy: '政策监管', industry: '行业应用', general: '行业动态' }
    },
    ja: {
      locale: 'ja-JP', hero_title: '今日のAIニュース', toc_title: '1分で速覧',
      intro: '毎朝6時、過去24時間のAI分野の重要ニュースをまとめます — モデルの進展、資本市場、米中競争、オープンソース動向。各記事に要約と原文リンク付き。',
      archive: '過去のアーカイブ', empty: 'このカテゴリのニュースは今日はありません。',
      disclaimer: 'コンテンツは公開ソースから自動収集し、各ニュースの末尾に原文リンクを付けています。ニュースのまとめであり、投資助言ではありません。',
      loading: '最新データを読み込み中…', load_failed: 'データの読み込みに失敗しました。しばらくしてからお試しください。',
      source: '出典', read_more: '原文を読む',
      summary: (date, count, t) => `${date} · 全 ${count} 件 · ${t} 更新`,
      summary_archive: (date, count) => `${date}（アーカイブ）· 全 ${count} 件`,
      data_date: d => `データ日付 ${d}`, no_data: '（なし）',
      cats: { all: 'すべて', model: 'モデル進展', capital: '資本市場', us_china: '米中競争', open_source: 'オープンソース', policy: '政策・規制', industry: '産業応用', general: '業界動向' }
    },
    en: {
      locale: 'en-US', hero_title: "Today's AI News", toc_title: 'One-Minute Overview',
      intro: 'Every day at 06:00, a digest of the most important AI news of the past 24 hours — model progress, capital markets, US–China rivalry and open source, each with a summary and a link to the original story.',
      archive: 'Archive', empty: 'No news in this category today.',
      disclaimer: 'Content is collected automatically from public sources; each item ends with a link to the original article. This site is a news digest, not investment advice.',
      loading: 'Loading the latest data…', load_failed: 'Failed to load data. Please try again later.',
      source: 'Source', read_more: 'Read the original',
      summary: (date, count, t) => `${date} · ${count} stories · updated ${t}`,
      summary_archive: (date, count) => `${date} (archive) · ${count} stories`,
      data_date: d => `Data date ${d}`, no_data: ' (none)',
      cats: { all: 'All', model: 'Model Progress', capital: 'Capital Markets', us_china: 'US–China Rivalry', open_source: 'Open Source', policy: 'Policy & Regulation', industry: 'Industry Applications', general: 'Industry News' }
    }
  };
  const CAT_ORDER = ['model', 'capital', 'us_china', 'open_source', 'policy', 'industry', 'general'];

  let lang = localStorage.getItem('ai-daily-lang') || 'zh';
  if (!I18N[lang]) lang = 'zh';
  let items = [], currentCat = 'all', currentData = null;

  const $ = id => document.getElementById(id);
  const t = () => I18N[lang];
  const esc = s => (s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtTime = iso => iso ? new Date(iso).toLocaleString(t().locale, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  const catName = key => t().cats[key] || key;
  const summaryOf = item => (item.summaries && (item.summaries[lang] || item.summaries.en)) || item.summary || '';
  const titleOf = item => (item.titles && (item.titles[lang] || item.titles.en)) || item.title || '';
  const itemId = (item, idx) => 'n' + idx;

  function applyStatic() {
    document.documentElement.lang = { zh: 'zh-CN', ja: 'ja-JP', en: 'en' }[lang];
    document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t()[el.dataset.i18n] || el.textContent; });
    document.querySelectorAll('.lang-switch button').forEach(b => b.classList.toggle('active', b.dataset.lang === lang));
    $('today-label').textContent = new Date().toLocaleDateString(t().locale, { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });
  }

  function renderFilters(counts) {
    const keys = ['all', ...CAT_ORDER.filter(k => counts[k])];
    $('filters').innerHTML = keys.map(k =>
      `<button class="chip ${k === currentCat ? 'active' : ''}" data-cat="${k}">${catName(k)}${k === 'all' ? ` ${items.length}` : ` ${counts[k] || 0}`}</button>`).join('');
  }

  function render() {
    applyStatic();
    const counts = {};
    items.forEach(i => { counts[i.category] = (counts[i.category] || 0) + 1; });
    renderFilters(counts);
    const visible = currentCat === 'all' ? items : items.filter(i => i.category === currentCat);
    $('empty').hidden = visible.length > 0;

    // 速览目录：与正文同序，■ + 标题，点击跳到对应条目
    $('toc-box').style.display = visible.length ? '' : 'none';
    $('toc-list').innerHTML = visible.map((item, i) =>
      `<li><a href="#${itemId(item, items.indexOf(item))}">■ ${esc(titleOf(item))}</a></li>`).join('');

    // 正文：按分类分区，编号横幅标题（02 起，01 留给速览）
    const groups = {};
    visible.forEach(i => { (groups[i.category] = groups[i.category] || []).push(i); });
    const order = currentCat === 'all' ? CAT_ORDER : [currentCat];
    let secNo = 1;
    $('sections').innerHTML = order.filter(k => groups[k]).map(k => {
      secNo += 1;
      const no = String(secNo).padStart(2, '0');
      const body = groups[k].map(item => `
        <article class="news-item" id="${itemId(item, items.indexOf(item))}">
          <h3><a href="${esc(item.link)}" target="_blank" rel="noopener">${esc(item.title)}</a></h3>
          <p class="news-summary">${esc(summaryOf(item))}</p>
          <p class="news-source">${t().source}：${esc(item.source)} · ${fmtTime(item.published_at)} · <a href="${esc(item.link)}" target="_blank" rel="noopener">${t().read_more} →</a></p>
        </article>`).join('');
      return `<section class="cat-section">
        <div class="section-banner"><span class="sec-no">${no}</span><h2>${catName(k)}</h2><span class="cat-count">${groups[k].length}</span></div>
        ${body}</section>`;
    }).join('');

    if (currentData) {
      $('update-label').textContent = currentData.archived
        ? t().summary_archive(currentData.date, currentData.count)
        : t().summary(currentData.date, currentData.count, fmtTime(currentData.updated_at));
      $('foot-meta').textContent = t().data_date(currentData.date);
    }
  }

  $('filters').addEventListener('click', e => {
    const btn = e.target.closest('[data-cat]');
    if (!btn) return;
    currentCat = btn.dataset.cat;
    render();
  });
  document.querySelector('.lang-switch').addEventListener('click', e => {
    const btn = e.target.closest('[data-lang]');
    if (!btn) return;
    lang = btn.dataset.lang;
    localStorage.setItem('ai-daily-lang', lang);
    render();
  });

  async function load(path) {
    const res = await fetch(path, { cache: 'no-store' });
    if (!res.ok) throw new Error(res.status);
    return res.json();
  }

  async function init() {
    $('update-label').textContent = t().loading;
    applyStatic();
    try {
      const data = await load('data/latest.json');
      currentData = data; items = data.items || [];
      render();
    } catch (e) { $('update-label').textContent = t().load_failed; }
    const box = $('archive-list'), now = new Date();
    for (let d = 1; d <= 14; d++) {
      const day = new Date(now); day.setDate(day.getDate() - d);
      const key = day.toLocaleDateString('sv-SE');
      const btn = document.createElement('button');
      btn.textContent = key;
      btn.addEventListener('click', async () => {
        try {
          const data = await load(`data/archive/${key}.json`);
          currentData = { ...data, archived: true }; items = data.items || [];
          currentCat = 'all'; render();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } catch (_) { btn.disabled = true; btn.textContent = key + t().no_data; }
      });
      box.appendChild(btn);
    }
  }
  init();
})();
