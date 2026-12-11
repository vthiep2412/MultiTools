(() => {
  const KEY = 'multitools-test-theme';
  const ORDER = ['system', 'dark', 'light'];
  const LABELS = { system: 'Theme: Device', dark: 'Theme: Dark', light: 'Theme: Light' };

  function applyTheme(mode) {
    const valid = ORDER.includes(mode) ? mode : 'system';
    document.documentElement.setAttribute('data-theme', valid);
    const btn = document.getElementById('testThemeBtn');
    if (btn) btn.textContent = LABELS[valid];
    return valid;
  }

  let current = applyTheme(localStorage.getItem(KEY) || 'system');

  const btn = document.getElementById('testThemeBtn');
  if (btn) {
    btn.addEventListener('click', () => {
      const next = ORDER[(ORDER.indexOf(current) + 1) % ORDER.length];
      localStorage.setItem(KEY, next);
      current = applyTheme(next);
    });
  }

  if (new URLSearchParams(location.search).get('tabnab') === '1') {
    const wrap = document.querySelector('.wrap');
    const topbar = document.querySelector('.topbar');
    if (wrap && topbar) {
      const banner = document.createElement('section');
      banner.className = 'card';
      const protectedOpener = window.opener === null;
      banner.innerHTML = `<h2>Reverse Tabnabbing Check</h2><div class="log">${
        protectedOpener
          ? 'PASS: window.opener is null - Reverse Tabnabbing Guard stripped the opener.'
          : 'FAIL: window.opener is PRESENT - Reverse Tabnabbing Guard is OFF or site is trusted.'
      }</div>`;
      wrap.insertBefore(banner, topbar.nextSibling);
    }
  }

  const statuses = new Map();

  function refreshSummary() {
    const countsEl = document.getElementById('mtSummaryCounts');
    if (!countsEl) return;
    let pass = 0;
    let fail = 0;
    let warn = 0;
    let other = 0;
    for (const s of statuses.values()) {
      if (s === 'pass') pass += 1;
      else if (s === 'fail') fail += 1;
      else if (s === 'warn') warn += 1;
      else other += 1;
    }
    countsEl.innerHTML = [
      `<span class="badge badge-pass">Pass: ${pass}</span>`,
      `<span class="badge badge-fail">Fail: ${fail}</span>`,
      warn ? `<span class="badge badge-warn">Warn: ${warn}</span>` : '',
      `<span class="badge badge-manual">Manual/Pending: ${other}</span>`
    ].filter(Boolean).join('');
  }

  function ensureSummaryBar(onRerun) {
    let bar = document.getElementById('mtSummaryBar');
    if (!bar) {
      const wrap = document.querySelector('.wrap');
      const topbar = document.querySelector('.topbar');
      if (!wrap || !topbar) return null;
      bar = document.createElement('div');
      bar.id = 'mtSummaryBar';
      bar.className = 'summary-bar';
      bar.innerHTML = '<div id="mtSummaryCounts" class="summary-counts"></div><div class="btn-row" style="margin:0"><button id="mtRerunBtn" class="primary" type="button">Run All Auto Tests</button></div>';
      wrap.insertBefore(bar, topbar.nextSibling);
    }
    const rerunBtn = document.getElementById('mtRerunBtn');
    if (rerunBtn && typeof onRerun === 'function') {
      rerunBtn.onclick = onRerun;
    }
    refreshSummary();
    return bar;
  }

  function setStatus(cardId, state, detail) {
    const card = document.getElementById(cardId);
    if (!card) return;
    statuses.set(cardId, state);

    let head = card.querySelector('.card-head');
    const h2 = card.querySelector('h2');
    if (!head && h2) {
      head = document.createElement('div');
      head.className = 'card-head';
      h2.parentNode.insertBefore(head, h2);
      head.appendChild(h2);
    }

    let badge = card.querySelector('.card-head > .badge');
    if (!badge && head) {
      badge = document.createElement('span');
      head.appendChild(badge);
    }

    const labels = {
      pass: 'PASS',
      fail: 'FAIL',
      warn: 'WARN',
      manual: 'MANUAL',
      pending: 'PENDING'
    };
    if (badge) {
      badge.className = `badge badge-${state in labels ? state : 'pending'}`;
      badge.textContent = labels[state] || 'PENDING';
    }

    if (detail) {
      let resultEl = card.querySelector('.auto-result');
      if (!resultEl) {
        resultEl = document.createElement('div');
        resultEl.className = 'log auto-result';
        card.appendChild(resultEl);
      }
      resultEl.textContent = detail;
    }

    refreshSummary();
  }

  window.MTTest = {
    ensureSummaryBar,
    setStatus
  };
})();
