// 言語の切り替え。文言そのものは lang/<言語>.js にある（端末の言語で自動選択・タイトル画面と ?lang= で切り替え可）
(() => {
  const L = window.TOMATINA_LANGS || {};
  const ORDER = ['ja', 'en', 'es', 'pt', 'de', 'fr', 'it', 'ko', 'zh-TW', 'id', 'ru', 'vi', 'tr', 'th', 'ar'];
  // 端末やURLの言語コードを、用意している言語に寄せる（zh-Hant/zh-HK→zh-TW、in→id など）
  const norm = (c) => {
    if (!c) return null;
    c = String(c).replace('_', '-').toLowerCase();
    if (L[c]) return c;
    if (c.startsWith('zh')) return 'zh-TW';
    if (c === 'in' || c.startsWith('in-')) return 'id';
    const p = c.split('-')[0];
    return L[p] ? p : null;
  };
  const pick = () => {
    try {
      const q = norm(new URLSearchParams(location.search).get('lang'));
      if (q) { localStorage.setItem('tomatina-lang', q); return q; }
    } catch (e) { /* noop */ }
    try { const s = norm(localStorage.getItem('tomatina-lang')); if (s) return s; } catch (e) { /* noop */ }
    for (const l of (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language])) {
      const n = norm(l);
      if (n) return n;
    }
    return 'en';
  };
  let lang = pick();
  const listeners = [];
  const t = (k, v) => {
    let s = (L[lang] && L[lang].t[k]);
    if (s === undefined) s = L.en.t[k];
    if (s === undefined) return k;
    if (v && typeof s === 'string') s = s.replace(/\{(\w+)\}/g, (_, n) => (v[n] !== undefined ? v[n] : ''));
    return s;
  };
  function apply() {
    const html = document.documentElement;
    html.lang = lang;
    html.dir = L[lang].dir || 'ltr';
    document.title = t('doc.title');
    document.querySelectorAll('[data-i18n]').forEach((el) => { el.innerHTML = t(el.dataset.i18n); });
    document.querySelectorAll('[data-i18n-href]').forEach((el) => { el.setAttribute('href', t(el.dataset.i18nHref)); });
    document.querySelectorAll('[data-i18n-label]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.i18nLabel)); });
    const sel = document.getElementById('langSel');
    if (sel) sel.value = lang;
  }
  function setLang(l) {
    l = norm(l);
    if (!l) return;
    lang = l;
    try { localStorage.setItem('tomatina-lang', l); } catch (e) { /* noop */ }
    apply();
    listeners.forEach((f) => f(l));
  }
  window.I18N = { t, setLang, apply, get lang() { return lang; }, get dir() { return L[lang].dir || 'ltr'; }, onChange: (f) => listeners.push(f) };
  if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) document.documentElement.classList.add('touch');
  document.addEventListener('DOMContentLoaded', () => {
    const sel = document.getElementById('langSel');
    if (sel) {
      ORDER.filter((c) => L[c]).forEach((c) => {
        const o = document.createElement('option');
        o.value = c; o.textContent = L[c].name; o.lang = c; o.dir = L[c].dir || 'ltr';
        sel.appendChild(o);
      });
      sel.addEventListener('change', () => setLang(sel.value));
    }
    apply();
  });
})();
