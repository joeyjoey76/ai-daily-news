(function () {
  // ---------- 三语词典：界面与分类名全部走这里，新闻标题/摘要保留原文并链接出处 ----------
  const I18N = {
    zh: {
      locale: 'zh-CN', daily_update: '每天 06:00 更新', hero_title: '今日 AI 要闻',
      archive: '往期归档', empty: '该分类今天暂无新闻。', top: '头条',
      disclaimer: '内容自动采集自公开来源，标题链接指向原文。本站仅做新闻汇总，不构成投资建议。',
      loading: '正在加载最新数据…', load_failed: '数据加载失败，请稍后再试。',
      summary: (date, count, t) => `${date} · 共 ${count} 条 · 更新于 ${t}`,
      summary_archive: (date, count) => `${date}（归档）· 共 ${count} 条`,
      data_date: d => `数据日期 ${d}`, no_data: '（无）',
      cats: { all: '全部', model: '模型进展', capital: '资本市场', us_china: '中美竞争', open_source: '开源模型', policy: '政策监管', industry: '行业应用', general: '行业动态' }
    },
    ja: {
      locale: 'ja-JP', daily_update: '毎日 06:00 更新', hero_title: '今日のAIニュース',
      archive: '過去のアーカイブ', empty: 'このカテゴリのニュースは今日はありません。', top: 'トップ',
      disclaimer: 'コンテンツは公開ソースから自動収集し、タイトルは原文へのリンクです。ニュースのまとめであり、投資助言ではありません。',
      loading: '最新データを読み込み中…', load_failed: 'データの読み込みに失敗しました。しばらくしてからお試しください。',
      summary: (date, count, t) => `${date} · 全 ${count} 件 · ${t} 更新`,
      summary_archive: (date, count) => `${date}（アーカイブ）· 全 ${count} 件`,
      data_date: d => `データ日付 ${d}`, no_data: '（なし）',
      cats: { all: 'すべて', model: 'モデル進展', capital: '資本市場', us_china: '米中競争', open_source: 'オープンソース', policy: '政策・規制', industry: '産業応用', general: '業界動向' }
    },
    en: {
      locale: 'en-US', daily_update: 'Updated daily at 06:00', hero_title: "Today's AI News",
      archive: 'Archive', empty: 'No news in this category today.', top: 'Top Story',
      disclaimer: 'Content is collected automatically from public sources; titles link to the original articles. This site is a news digest, not investment advice.',
      loading: 'Loading the latest data…', load_failed: 'Failed to load data. Please try again later.',
      summary: (date, count, t) => `${date} · ${count} stories · updated ${t}`,
      summary_archive: (date, count) => `${date} (archive) · ${count} stories`,
      data_date: d => `Data date ${d}`, no_data: ' (none)',
      cats: { all: 'All', model: 'Model Progress', capital: 'Capital Markets', us_china: 'US–China Rivalry', open_source: 'Open Source', policy: 'Policy & Regulation', industry: 'Industry Applications', general: 'Industry News' }
    }
  };
  // 分类展示顺序固定，页面按此顺序分区分组显示，不混杂
  const CAT_ORDER = ['model', 'capital', 'us_china', 'open_source', 'policy', 'industry', 'general'];

  let lang = localStorage.getItem('ai-daily-lang') || 'zh';
  if (!I18N[lang]) lang = 'zh';
  let items = [], currentCat = 'all', currentData = null;

  const $ = id => document.getElementById(id);
  const t = () => I18N[lang];
  const esc = s => (s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtTime = iso => iso ? new Date(iso).toLocaleString(t().locale, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  const catName = key => t().cats[key] || key;

  function applyStatic() {
    document.documentElement.lang = { zh: 'zh-CN', ja: 'ja-JP', en: 'en' }[lang];
    document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t()[el.dataset.i18n] || el.textContent; });
    document.querySelectorAll('.lang-switch button').forEach(b => b.classList.toggle('active', b.dataset.lang === lang));
    $('today-label').textContent = new Date().toLocaleDateString(t().locale, { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });
  }

  function renderFilters() {
    const counts = {};
    items.forEach(i => { counts[i.category] = (counts[i.category] || 0) + 1; });
    const keys = ['all', ...CAT_ORDER.filter(k => counts[k])];
    $('filters').innerHTML = keys.map(k =>
      `<button class="chip ${k === currentCat ? 'active' : ''}" data-cat="${k}">${catName(k)}${k === 'all' ? ` ${items.length}` : ` ${counts[k] || 0}`}</button>`).join('');
  }

  function card(item, isTop) {
    const meta = `<div class="meta"><span>${esc(item.source)}</span><span>${fmtTime(item.published_at)}</span></div>`;
    if (isTop) return `<article class="top-card"><span class="tag">${t().top} · ${catName(item.category)}</span>
      <h2><a href="${esc(item.link)}" target="_blank" rel="noopener">${esc(item.title)}</a></h2>
      <p>${esc(item.summary)}</p>${meta}</article>`;
    return `<article class="card"><h3><a href="${esc(item.link)}" target="_blank" rel="noopener">${esc(item.title)}</a></h3>
      <p>${esc(item.summary)}</p>${meta}</article>`;
  }

  function render() {
    applyStatic();
    renderFilters();
    const visible = currentCat === 'all' ? items : items.filter(i => i.category === currentCat);
    $('empty').hidden = visible.length > 0;
    // 头条：全部视图时取第一条
    let rest = visible;
    if (currentCat === 'all' && visible.length) {
      $('top-story').innerHTML = card(visible[0], true);
      rest = visible.slice(1);
    } else $('top-story').innerHTML = '';
    // 按分类分区显示：每个分类一个区块（标题+条数+卡片网格）
    const groups = {};
    rest.forEach(i => { (groups[i.category] = groups[i.category] || []).push(i); });
    const order = currentCat === 'all' ? CAT_ORDER : [currentCat];
    $('sections').innerHTML = order.filter(k => groups[k]).map(k => `
      <section class="cat-section">
        <div class="cat-head"><h2>${catName(k)}</h2><span class="cat-count">${groups[k].length}</span></div>
        <div class="grid">${groups[k].map(i => card(i, false)).join('')}</div>
      </section>`).join('');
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
      const key = day.toLocaleDateString('sv-SE'); // YYYY-MM-DD 本地日期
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
