'use strict';
const $ = (id) => document.getElementById(id),
  tabs = [
    'Overview',
    'Forecasts',
    'History',
    'Accuracy',
    'Models',
    'Backtesting',
    'Revisions',
    'Improve',
    'Data',
    'Settings',
    'Methodology',
  ];
let view = 'Overview',
  horizon = 24,
  chosenTest = '',
  rank = 'mape',
  basis = 'test',
  filters = {},
  pageNo = 0,
  warning = '',
  lastPage = '',
  dataBytes = '',
  alertTimer,
  labChart,
  tracked = 0,
  runAt = Date.now(),
  stageAt = 0;
const num = (n, p = 2) =>
    n == null || !Number.isFinite(n)
      ? '—'
      : n.toLocaleString('en-US', { minimumFractionDigits: p, maximumFractionDigits: p }),
  usd = (n, p = 2) => (Number.isFinite(n) ? '$' + num(n, p) : '—'),
  pct = (n, p = 1) => (Number.isFinite(n) ? num(n * 100, p) + '%' : '—'),
  freq = (h) => (h === 1 ? '1 hour' : h === 24 ? '24 hours' : h / 24 + ' days'),
  short = (h) => (h < 48 ? h + 'H' : h / 24 + 'D'),
  date = (t, year = false) =>
    t
      ? new Date(t * 1000).toLocaleString('en-US', {
          month: 'short',
          day: 'numeric',
          year: year ? 'numeric' : undefined,
          hour: 'numeric',
          minute: '2-digit',
        })
      : '—',
  clock = (t) =>
    new Date(t * 1000).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' }),
  local = (t, time = false) =>
    new Date((t - new Date(t * 1000).getTimezoneOffset() * 60) * 1000).toISOString().slice(0, time ? 16 : 10),
  esc = (x) =>
    String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;' })[c]),
  raw = (a) => `<pre>${esc(JSON.stringify(a, null, 2))}</pre>`;
const paths = {
  Overview: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  Forecasts: 'M3 19V5m0 14h18M6 14l4-5 4 2 6-7m-5 0h5v5',
  History: 'M3 12a9 9 0 1 0 2-6M3 3v5h5M12 7v5l3 2',
  Accuracy: 'M4 20V12h3v8zM11 20V4h3v16zM18 20v-11h3v11z',
  Models: 'M12 2 2 7l10 5 10-5zM2 12l10 5 10-5M2 17l10 5 10-5',
  Backtesting: 'M9 3h6M10 3v6l-6 10q-1 2 2 2h12q3 0 2-2l-6-10V3M7 14h10',
  Revisions: 'M6 3v12m0-3c0 5 12 2 12-3V8M6 16a2.5 2.5 0 1 0 .01 0M18 3a2.5 2.5 0 1 0 .01 0',
  Improve: 'M12 2l2.6 7.4L22 12l-7.4 2.6L12 22l-2.6-7.4L2 12l7.4-2.6zM20 2v4m-2-2h4',
  Data: 'M4 6a8 3.5 0 1 0 16 0 8 3.5 0 1 0-16 0v12a8 3.5 0 0 0 16 0V6M4 12a8 3.5 0 0 0 16 0',
  Settings:
    'M3 6h10m4 0h4M3 12h3m4 0h11M3 18h9m4 0h5M13 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0M6 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M12 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  Methodology: 'M12 6q-5-4-10-2v15q5-2 10 2 5-4 10-2V4q-5-2-10 2v15',
  refresh: 'M20 10a8 8 0 0 0-14-4L3 9m0-6v6h6M4 14a8 8 0 0 0 14 4l3-3m0 6v-6h-6',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  chart: 'M6 2v4m-2 0h4v10H4zM6 16v5M12 5v6m-2 0h4v7h-4zM12 18v4M18 2v4m-2 0h4v8h-4zM18 14v6',
  bell: 'M4 17h16l-2-4V9q0-6-6-6T6 9v4zM10 20q2 3 4 0',
  close: 'M6 6l12 12M18 6 6 18',
  pulse: 'M2 12h5l3-8 4 16 3-8h5',
  check: 'M4 12l5 5L20 6',
  expand: 'M3 9V3h6M15 3h6v6M3 15v6h6M21 15v6h-6',
  pause: 'M8 5v14M16 5v14',
  play: 'M6 4v16l14-8z',
  clock: 'M12 3a9 9 0 1 0 .01 0M12 7v5l4 2',
  info: 'M12 3a9 9 0 1 0 .01 0M12 11v5M12 7v.1',
  pin: 'M6 3h12l-2 6 3 5H5l3-5zM12 14v7',
  up: 'M3 16l6-6 4 4 8-9m-6 0h6v6',
  down: 'M3 8l6 6 4-4 8 9m-6 0h6v-6',
  side: 'M3 12h18',
};
const icon = (k, n = 18) =>
    `<svg width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${paths[k]}"/></svg>`,
  btn = (s, cmd, c = '', i = '', title = '') =>
    `<button class="${c}" onclick="${cmd}" title="${esc(title)}" ${title ? 'aria-label="' + esc(title) + '"' : ''}>${i ? icon(i, 17) : ''}${s}</button>`,
  tag = (s, c = '') => `<span class="tag ${c}">${s}</span>`,
  item = (k, v) => `<div class="item"><span>${k}</span><strong>${v}</strong></div>`,
  sectionHead = (title, controls = '') =>
    `<div class="top"><h2>${title}</h2><div class="actions">${controls}</div></div>`,
  box = (title, html, controls = '', cls = 'gap') =>
    `<section class="panel ${cls}">${sectionHead(title, controls)}${html}</section>`,
  empty = (s) => `<div class="empty">${s}</div>`,
  table = (heads, rows) =>
    `<div class="table"><table><thead><tr>${heads.map((x) => '<th>' + x + '</th>').join('')}</tr></thead><tbody>${rows.map((r) => `<tr ${r.click ? `data-click tabindex="0" onclick="${r.click}" onkeydown="if(event.key==='Enter')this.click()"` : ''} class="${r.active ? 'chosen' : ''}">${r.map((x) => '<td>' + x + '</td>').join('')}</tr>`).join('')}</tbody></table></div>`,
  stats = (a) =>
    `<div class="stats">${a.map(([k, v, s]) => `<div class="panel"><div class="sub">${k}</div><strong>${v}</strong><small>${s || ''}</small></div>`).join('')}</div>`,
  select = (opts, val, change = '', id = '') =>
    `<select ${id ? 'id="' + id + '"' : ''} onchange="${change}">${opts
      .map((o) => {
        let [v, n] = Array.isArray(o) ? o : [o, o];
        return `<option value="${esc(v)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(n)}</option>`;
      })
      .join('')}</select>`,
  label = (s, field) => '<label>' + s + field + '</label>',
  numIn = (id, v, min, max, step = 1) =>
    `<input type="number" value="${v}" id="${id}" min="${min}" max="${max}" step="${step}" required>`,
  horizons = () =>
    '<div class="switch">' +
    H.map((h) => btn(short(h), 'horizon=' + h + ';render()', h === horizon ? 'active' : '')).join('') +
    '</div>',
  dirs = ['Bullish', 'Sideways', 'Bearish'],
  colors = ['#4bd5ac', '#828ba3', '#fb778c'],
  dir = (i) => tag(icon(['up', 'side', 'down'][i], 14) + dirs[i], 'c' + i),
  legend = () =>
    '<div class="legends">' +
    dirs.map((d, i) => `<span class="legend"><b style="background:${colors[i]}"></b>${d}</span>`).join('') +
    '</div>',
  bars = (p, cs = colors) =>
    '<div class="bar">' +
    p.map((v, i) => `<i style="width:${v * 100}%;background:${cs[i]}" title="${pct(v, 2)}"></i>`).join('') +
    '</div>';
function probs(p) {
  let parts = p.map((v) => Math.floor(v * 1000));
  let rest = 1000 - parts.reduce((a, b) => a + b, 0);
  p.map((v, i) => [v * 1000 - parts[i], i])
    .sort((a, b) => b[0] - a[0])
    .slice(0, rest)
    .forEach(([, i]) => parts[i]++);
  return (
    '<div class="probs">' +
    parts.map((v, i) => `<span title="${dirs[i]}" class="c${i}">${num(v / 10, 1)}%</span>`).join('') +
    '</div>' +
    bars(p)
  );
}
function toast(text) {
  $('toast').textContent = text;
  clearTimeout(alertTimer);
  alertTimer = setTimeout(() => ($('toast').textContent = ''), 5000);
}
function show(title, body) {
  $('modal').innerHTML =
    sectionHead(title, btn('', "$('modal').close()", 'icon', 'close', 'Close')) +
    '<div class="pad">' +
    body +
    '</div>';
  $('modal').showModal();
  $('modal').scrollTop = 0;
}
function download(name, data, mime = 'application/json') {
  let url = URL.createObjectURL(new Blob([data], { type: mime })),
    a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function csv(name, rows) {
  download(
    name + '.csv',
    rows.map((r) => r.map((x) => '"' + String(x ?? '').replaceAll('"', '""') + '"').join(',')).join('\r\n'),
    'text/csv',
  );
}
function exportRows(mode) {
  let data =
    mode === 'revisions'
      ? forecasts.filter((x) => x.fixed)
      : mode === 'current'
        ? H.map(latest).filter(Boolean)
        : forecasts;
  csv('ORACLE-' + mode, [
    [
      'ID',
      'Generated UTC',
      'Reference UTC',
      'Target UTC',
      'Source',
      'Reference USD',
      'Horizon h',
      'Fixed',
      'Median USD',
      'Band %',
      'Raw bull',
      'Raw flat',
      'Raw bear',
      'Bull',
      'Flat',
      'Bear',
      'Above',
      '50% low',
      '50% high',
      '80% low',
      '80% high',
      '95% low',
      '95% high',
      'Actual',
      'Signed error',
      'APE',
      'Brier',
      'Model record',
      'Cutoff UTC',
      'Regime',
      'Policy',
    ],
    ...data.map((f) => [
      f.id,
      new Date(f.created).toISOString(),
      new Date(f.time * 1000).toISOString(),
      new Date(f.target * 1000).toISOString(),
      source,
      f.ref,
      f.h,
      f.fixed,
      f.ref * Math.exp(f.d.point),
      f.b,
      ...f.raw.p,
      ...f.d.p,
      f.d.above,
      ...f.d.bands.flat().map((x) => f.ref * Math.exp(x)),
      outcomes[f.id]?.e.actual,
      outcomes[f.id]?.score.delta,
      outcomes[f.id]?.score.ape,
      outcomes[f.id]?.score.brier,
      f.research,
      new Date(f.cutoff * 1000).toISOString(),
      f.signal.regime,
      JSON.stringify(f.policy),
    ]),
  ]);
}
async function sizeInfo() {
  let x = await navigator.storage?.estimate?.().catch(() => null);
  if (x?.usage) dataBytes = num(x.usage / 1048576, 1) + ' MB';
  $('capacity').innerHTML =
    `<div class="row">${icon('Data', 15)} Local storage</div><div style="margin:7px 0">${dataBytes || 'Browser database'} · IndexedDB</div><a href="classic.html">Classic Forecast Lab</a>`;
}
function go(v) {
  view = v;
  window.scrollTo(0, 0);
  render();
}
function nav() {
  $('brand').innerHTML =
    `<svg width="36" height="38" viewBox="0 0 40 40"><g fill="none" stroke-width="3.2" transform="rotate(38 20 20)"><ellipse cx="20" cy="20" rx="15.5" ry="18" stroke="#b7a5ff"/><ellipse cx="20" cy="20" rx="9.5" ry="18" stroke="#9379ff"/><ellipse cx="20" cy="20" rx="3.7" ry="18" stroke="#c5b9ff"/></g></svg><span>ORACLE</span>`;
  document.querySelector('nav').innerHTML = tabs
    .map(
      (t, i) =>
        (({ 0: '<h6>Workspace</h6>', 4: '<h6>Research</h6>', 8: '<h6>System</h6>' })[i] || '') +
        btn('<span>' + t + '</span>', `go('${t}')`, view === t ? 'active' : '', t, t),
    )
    .join('');
}
function header() {
  let active = complete(),
    t = candles[60]?.at(-1)?.[0];
  document.querySelector('header').innerHTML =
    `<h1>${view}</h1><div class="actions"><span class="live"><b class="dot ${fresh() ? 'positive' : 'amber'}"></b>${fresh() ? 'Coinbase · ' + clock(t) : t ? 'Cached · ' + date(t) : 'Connecting'}</span>${lock ? btn(paused ? 'Resume' : 'Pause', 'togglePause()', '', paused ? 'play' : 'pause') : btn(active ? 'New forecast' : 'Retry research', 'cycle()', 'primary', 'refresh')}${btn('', "go('Settings');$('alerts')?.scrollIntoView()", 'icon', 'bell', 'Alert settings')}</div>`;
  $('notice').innerHTML = marketError ? `<div class="notice">${icon('info')}${esc(marketError)}</div>` : '';
}
function paintProgress() {
  if (!lock) return;
  header();
  if (complete() && !progress.custom && progress.prior >= 6 && view !== 'Improve' && view !== 'Backtesting') {
    $('notice').innerHTML =
      `<div class="notice">${icon('refresh')} ${paused ? 'Paused' : esc(progress.stage)} · ${esc(progress.detail)}</div>`;
    return;
  }
  if (!['Overview', 'Improve', 'Backtesting'].includes(view) && ready) return;
  let { stage, detail, h, done, total, best } = progress,
    elapsed = (Date.now() - running) / 1000;
  let count = H.filter((k) => reports[k]).length,
    frac = total
      ? ['Baselines', 'Statistical', 'Machine learning', 'Optimizing parameters'].includes(stage)
        ? done / (total + progress.guess)
        : done / total
      : 0,
    pc = count < 6 ? (count + frac) / 6 : frac,
    age = (s) => Math.floor(s / 60) + 'm ' + Math.floor(s % 60) + 's',
    estimate = pc > 0.025 && pc < 1 && elapsed >= 2 ? age((elapsed / pc) * (1 - pc)) : 'Estimating';
  if (!$('stagebox')) {
    $('body').innerHTML =
      `<div class="hero"><section class="panel pad research"><div class="split"><div class="eyebrow">${complete() ? 'Walk-forward research' : 'Initial research'}</div>${tag(settings.preset, 'accent')}</div><div id="stagebox"></div><div class="plot"><canvas id="working"></canvas><div class="tooltip" hidden></div></div><small>BTC-USD · Closed hourly candles · Last 7 days</small></section><section class="panel pad queue"><h2 class="mb">Horizon queue</h2><div id="queue"></div><p class="sub gap">${complete() ? 'Research results stay separate from live outcomes.' : 'Live forecasts unlock after all six evaluations are saved.'}</p></section></div><div id="runStats" class="gap"></div>`;
  }
  let series = candles[3600];
  if (series?.length && (!$('working').dataset.bound || stageAt !== series.length)) {
    stageAt = series.length;
    $('working').dataset.bound = '1';
    bindChart($('working'), series, null, { simple: true, span: 604800 });
  }
  $('stagebox').innerHTML =
    `<div class="stage">${paused ? 'Research paused' : esc(stage)}</div><div class="split gap"><span class="sub">${h ? short(h) + ' · ' : ''}${esc(detail)}</span><strong class="accent">${pct(pc, 0)}</strong></div><div class="bar"><i style="width:${pc * 100}%"></i></div>`;
  $('queue').innerHTML = H.map((k) =>
    item(
      freq(k),
      k === h
        ? tag(paused ? 'Paused' : 'Evaluating', 'accent')
        : reports[k]
          ? tag(icon('check', 14) + ' Saved', 'positive')
          : tag('Queued'),
    ),
  ).join('');
  $('runStats').innerHTML = stats([
    ['Experiments', total ? done + ' / ' + total : '—', 'Current horizon'],
    ['Best validation MAPE', pct(best?.metrics.mape, 2), best?.c.name || 'Awaiting results'],
    ['Elapsed', age(elapsed), 'This session'],
    ['Estimated remaining', paused ? 'Paused' : estimate, 'Estimate from completed work'],
  ]);
}
const latest = (h) => forecasts.find((x) => x.h === h && !x.fixed),
  range = (f, j = 1) => f.d.bands[j].map((v) => usd(f.ref * Math.exp(v), 0)).join(' – '),
  change = (n, p = 2) =>
    `<span class="${n > 0 ? 'positive' : n < 0 ? 'negative' : 'sub'}">${n > 0 ? '+' : ''}${pct(n, p)}</span>`;
function gauge(signal) {
  let r = signal.rsi,
    a = Math.PI * (r / 100 - 1),
    x = 106 + 84 * Math.cos(a),
    y = 98 + 84 * Math.sin(a);
  return `<div class="gauge"><svg viewBox="0 0 212 118"><defs><linearGradient id="grad"><stop stop-color="#fa7489"/><stop offset=".46" stop-color="#f9bc6e"/><stop offset="1" stop-color="#40ddb2"/></linearGradient></defs><path d="M22 98a84 84 0 0 1 168 0" fill="none" stroke="url(#grad)" stroke-width="10" stroke-linecap="round"/>${Array.from({ length: 29 }, (_, i) => `<path d="M106 7v14" stroke="#13161e" stroke-width="2.2" transform="rotate(${(i - 14) * 6} 106 98)"/>`).join('')}<circle cx="${x}" cy="${y}" r="7" stroke="#13161e" stroke-width="2.5" fill="#fff"/><g text-anchor="middle" font-family="Arial"><text x="106" y="78" font-size="30" font-weight="600" fill="#faf9ff">${num(r, 1)}</text><text x="106" y="98" font-size="12" fill="#a9aec2">RSI (14)</text><text x="21" y="117" font-size="11" fill="#9199ae">0</text><text x="190" y="117" font-size="11" fill="#9199ae">100</text></g></svg><div class="row" style="justify-content:center;margin-top:6px">${tag(signal.regime, signal.regime === 'Uptrend' ? 'positive' : signal.regime === 'Downtrend' ? 'negative' : 'accent')}</div></div>`;
}
function chartCard(f) {
  let stats = feeds.stats,
    base =
      candles[60].find((a) => a[0] === f.time - 86400)?.[4] ||
      candles[3600].filter((a) => a[0] <= f.time - 86400).at(-1)?.[4],
    delta = f.ref / base - 1;
  return `<section class="panel market"><div class="top"><div><div class="asset"><span class="coin">₿</span> Bitcoin <span class="sub">BTC / USD</span></div><div class="priceLine"><strong>${usd(f.ref)}</strong>${base ? tag((delta >= 0 ? '+' : '') + pct(delta, 2), delta >= 0 ? 'positive' : 'negative') + '<small>24h</small>' : ''}</div></div><div class="actions">${horizons()}${btn('', 'chartOptions()', 'icon', 'chart', 'Chart settings')}</div></div><div class="plot"><canvas id="price"></canvas><div class="tooltip" hidden></div></div><div class="key"><span><em></em> BTC price</span><span><em class="fore"></em> Forecast median</span>${['50', '80', '95'].map((n, i) => `<span><b style="background:${['#977be7', '#675696', '#403759'][i]}"></b>${n}%</span>`).join('')}</div></section>`;
}
function attachPrice(f, can = 'price', opts = {}) {
  let g = f.h === 1 ? 60 : f.h === 24 ? 300 : f.h <= 72 ? 900 : f.h <= 168 ? 3600 : 14400;
  let arr = series(g);
  if (!arr.length || arr[0][0] > f.time) arr = series(86400);
  bindChart($(can), arr, f, {
    ...opts,
    actual: outcomes[f.id]?.e.actual,
    markers: forecasts.filter((x) => x.h === f.h && !x.fixed).slice(0, 80),
  });
}
function chartOptions() {
  show(
    'Chart settings',
    `<div class="fields">${label(
      'Style',
      select(
        [
          ['line', 'Line'],
          ['candles', 'Candlesticks'],
        ],
        chartType,
        'chartType=this.value',
        'typ',
      ),
    )}${label('Price scale', select(['USD', 'Log', 'Return'], chartScale, 'chartScale=this.value'))}<label class="row"><input type="checkbox" ${overlay ? 'checked' : ''} onchange="overlay=this.checked">Model paths</label></div><p class="gap">Scroll to zoom, drag to pan and double-click to reset. Purple dots mark saved forecasts. Green shows known outcomes. The fan interpolates log drift and variance to the target.</p><div class="actions gap">${btn('Apply', "$('modal').close();render()", 'primary')}${btn('Save chart', `let a=document.createElement('a');a.download='ORACLE.png';a.href=$('price').toDataURL();a.click()`, '', 'download')}</div>`,
  );
}
function overview() {
  let f = latest(horizon) || forecasts.find((x) => !x.fixed);
  if (!f)
    return (
      box(
        'Research saved',
        empty(
          'Waiting for a fresh BTC-USD close to publish the first live forecast. You can inspect the historical evaluations now.',
        ),
        btn('Review research', "go('Improve')"),
        '',
      ) + improvePage()
    );
  let z = f.signal,
    stats24 = feeds.stats,
    info = stats24 && !stats24.error && Math.abs(stats24.time - f.time) < 600;
  let a = candles[3600].filter((x) => x[0] <= f.time).slice(-24);
  let data = info
    ? stats24
    : {
        high: Math.max(...a.map((c) => c[2])),
        low: Math.min(...a.map((c) => c[3])),
        volume: a.reduce((v, c) => v + c[5], 0),
      };
  let html = `<div class="hero">${chartCard(f)}<section class="panel pad conditions"><div class="split"><h2>Market regime</h2><span class="accent">${icon('pulse', 21)}</span></div>${gauge(z)}${item('24h high', usd(data.high))}${item('24h low', usd(data.low))}${item('24h volume', num(data.volume, 0) + ' BTC')}${item('Volatility · ' + short(f.h), pct(f.d.s, 2))}</section></div>`;
  let rows = H.map((h) => {
    let a = latest(h),
      m = O.metrics(sample(h));
    if (!a) return [freq(h), 'Pending'];
    let row = [
      `<strong>${freq(h)}</strong>`,
      `<strong>${usd(a.ref * Math.exp(a.d.point))}</strong>`,
      change(Math.expm1(a.d.point)),
      dir(O.idx(a.d.p)),
      probs(a.d.p),
      range(a),
      m.n ? pct(m.accuracy) + ' <small>n=' + m.n + '</small>' : '<small>Pending</small>',
    ];
    row.click = `horizon=${h};go('Forecasts')`;
    row.active = h === horizon;
    return row;
  });
  let flat = H.filter((h) => latest(h)?.policy.price.name === 'No change').length;
  html += box(
    'Forecast horizons',
    table(
      [
        'Horizon',
        'Median price',
        'Change',
        'Likeliest class',
        'Outcome probability',
        '80% prediction interval',
        'Live accuracy',
      ],
      rows,
    ) +
      (flat
        ? `<div class="pad sub">${flat === 6 ? 'All six horizons' : flat + ' horizons'} retained the unchanged-price baseline. A flat median is the reference price. Compare the risk estimates and intervals separately. ${btn('Compare models', "go('Improve')", 'ghost')}</div>`
        : ''),
    legend() + btn('', "exportRows('current')", 'icon', 'download', 'Export current estimates'),
  );
  html += `<div class="split gap"><small>${source} · Forecast reference ${date(f.time, true)} · Select a row to inspect</small>${btn('Evaluation results', "go('Improve')", 'ghost')}</div>`;
  requestAnimationFrame(() => attachPrice(f));
  return html;
}

function render() {
  nav();
  header();
  if (!ready || (lock && !complete() && view === 'Overview')) {
    if (lock) paintProgress();
    else
      $('body').innerHTML = empty(
        'Research is paused. Retry when browser storage and the market history are available.',
      );
    return;
  }
  if (!fresh() && !marketError)
    $('notice').innerHTML =
      '<div class="notice">Archived data · No fresh Coinbase close. New live forecasts are paused.</div>';
  if (!complete() && !['Settings', 'Data', 'Methodology', 'History'].includes(view)) {
    $('body').innerHTML = empty('All six evaluations must finish before forecasts unlock.');
    return;
  }
  try {
    $('body').innerHTML = [
      overview,
      forecastPage,
      historyPage,
      accuracyPage,
      modelsPage,
      labPage,
      revisionsPage,
      improvePage,
      dataPage,
      settingsPage,
      methods,
    ][tabs.indexOf(view)]();
  } catch (e) {
    console.error(e);
    $('body').innerHTML = empty(esc(e.message));
  }
}
async function boot() {
  nav();
  try {
    await openDB();
    await cycle('launch');
    runAt = Date.now();
  } catch (e) {
    console.error(e);
    $('body').innerHTML = empty(
      'IndexedDB unavailable. Open the app directly with browser storage enabled. ' + esc(e.message),
    );
  }
}
setInterval(() => {
  if (lock || !ready) return;
  if (settings.interval && Date.now() - runAt >= settings.interval * 60000) {
    runAt = Date.now();
    cycle('timer');
    return;
  }
  if (!fresh() && !marketError && $('notice').innerHTML === '') {
    header();
    $('notice').innerHTML = '<div class="notice">Saved estimates · Refresh to obtain a new market close.</div>';
  }
}, 15000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !lock && Date.now() - runAt >= 90000) {
    runAt = Date.now();
    cycle('return');
  }
});
window.addEventListener('online', () => {
  if (ready && !lock) cycle('return');
});
boot();

function weights(part) {
  return part.cs.map((c, i) => esc(c.name) + ' #' + (c.j + 1) + ' ' + pct(part.w[i], 1)).join(' · ');
}
function summary(f) {
  let m = O.metrics(sample(f.h)),
    r = versions.find((x) => x.id === f.research),
    out = outcomes[f.id],
    z = f.signal,
    est = Math.expm1(f.d.point),
    cal = f.policy.risk.residuals.length;
  return (
    stats([
      ['Median estimate', usd(f.ref * Math.exp(f.d.point)), change(est) + ' vs. reference'],
      ['Expected return', change(Math.expm1(f.d.m + f.d.s ** 2 / 2)), 'Distribution mean'],
      ['Above reference', pct(f.d.above), 'Any positive return'],
      ['Live direction', pct(m.accuracy), m.n + ' completed · ' + short(f.h)],
    ]) +
    `<div class="grid gap"><section class="panel pad"><div class="split mb"><h2>Price distribution</h2>${dir(O.idx(f.d.p))}</div>${legend()}<div class="gap">${probs(f.d.p)}</div>${item('Sideways band', '±' + num(f.b, 2) + '%')}${[50, 80, 95].map((n, i) => item(n + '% interval', range(f, i))).join('')}${item('Log return volatility', pct(f.d.s, 2))}</section>
 <section class="panel pad"><h2 class="mb">Probability calibration</h2>${table(
   ['Outcome', 'Raw', 'Calibrated'],
   dirs.map((x, i) => [x, pct(f.raw.p[i]), pct(f.d.p[i])]),
 )}<p class="gap sub">${cal < 20 ? 'Insufficient completed forecasts for reliable calibration.' : cal + ' historical calibration cases · ' + f.scale.n + ' independent live outcomes. Scale ' + num(f.scale.scale, 3) + '×.'}</p>${item('Held-out calibration error', pct(r?.metrics.chosen?.ece) + ' · n=' + r?.metrics.chosen?.n)}</section></div>
 <div class="panel pad gap"><div class="split mb"><h2>Evidence at issue time</h2>${tag(z.regime, 'accent')}</div><p>Over 20 bars, momentum was ${z.mom >= 0 ? 'positive' : 'negative'} (${num(z.mom)} volatility units). Recent volatility was ${num(z.ratio)}× the prior window. Volume was ${num(z.rv)}× its 20-bar average. The standard deviation of individual log-return estimates was ${pct(O.sd(Object.values(f.outs).map((a) => a[0])), 2)}.</p>
 ${item('Price model', weights(f.policy.price))}${item('Probability model', weights(f.policy.risk))}${item('Reference', usd(f.ref) + ' · ' + date(f.time, true))}${item('Issued', date(f.created / 1000, true))}${item('Target', date(f.target, true))}${item('Training cutoff', date(f.cutoff, true))}${out ? item('Actual close', usd(out.e.actual)) + item('Absolute error', usd(out.score.err) + ' · ' + pct(out.score.ape, 2)) + item('Direction', dirs[out.score.a] + ' · ' + (out.score.ok ? 'Correct' : 'Missed')) + item('Inside 50 / 80 / 95%', out.score.hit.map((x) => (x ? 'Yes' : 'No')).join(' / ')) : ''}
 <details class="gap"><summary>Inspect frozen inputs, model outputs and scoring</summary>${raw({ forecast: f, outcome: out || null })}</details></div>`
  );
}
function forecastPage() {
  let f = latest(horizon);
  if (!f) return sectionHead('Rolling forecast', horizons()) + empty('No saved forecast at this horizon.');
  return (
    `<div class="split mb"><h2>${freq(horizon)} · ${date(f.target, true)}</h2>${horizons()}</div>` +
    summary(f) +
    box(
      'Scenario & price targets',
      `<div class="pad"><div class="fields">
 ${label('Assumption', select(['Baseline', 'Higher volatility', 'Lower volatility', 'Positive momentum', 'Negative momentum', 'Reduced volume', 'Increased volume'], 'Baseline', '', 'scenario'))}
 ${label('Target USD', numIn('targetPrice', Math.round(f.ref * 1.02), 1, 1e9, 0.01))}${label('Other range end', numIn('otherPrice', Math.round(f.ref * 0.98), 1, 1e9, 0.01))}
 ${btn('Run simulation', 'simulateScenario()', 'primary', 'play')}</div><div id="scenarioResult" class="gap"></div><p class="sub">Hypothetical paths only. Seeded Gaussian log returns over 48 steps can miss touches between steps. Volume scenarios rerun input-sensitive models at 0.5× or 2× volume. A model without volume features will give the same result.</p></div>`,
    )
  );
}
async function simulateScenario() {
  let f = latest(horizon),
    key = $('scenario').selectedIndex,
    a = +$('targetPrice').value,
    b = +$('otherPrice').value;
  if (!(a > 0 && b > 0)) return toast('Use positive USD prices.');
  let { d } = f,
    m = d.m,
    s = d.s;
  if (key === 1) s *= 1.5;
  if (key === 2) s *= 0.65;
  if (key === 3 || key === 4) m += d.s * (key === 3 ? 0.5 : -0.5);
  if (key >= 5) {
    let rows = candles[f.g].filter((x) => x[0] >= f.first && x[0] <= f.cutoff),
      r = await openStudy(f.research);
    if (rows.at(-1)?.[0] !== f.cutoff) return toast('Historical features unavailable.');
    let { outs } = await project(rows, r, { volume: key === 5 ? 0.5 : 2, momentum: 0 });
    m = outputFor(f.policy.risk, outs)[0];
  }
  let ask = workerCall();
  try {
    let v = await ask({ type: 'simulate', args: [{ m, s }, f.ref, a, b, settings.sims, f.time] });
    if ($('scenarioResult'))
      $('scenarioResult').innerHTML =
        stats([
          ['Ends above', pct(v.above), usd(a)],
          ['Ends below', pct(1 - v.above), usd(a)],
          ['Inside range', pct(v.inside), num(settings.sims, 0) + ' paths'],
          ['Touches target', pct(v.touch), 'Discrete monitoring'],
        ]) +
        item('Hypothetical distribution median', usd(f.ref * Math.exp(m))) +
        item('Assumed volatility', pct(s, 2));
  } finally {
    ask.stop();
  }
}
function inspect(i) {
  let f = forecasts[i];
  show(
    (f.fixed ? 'Fixed target' : 'Rolling · ' + short(f.h)) + ' · ' + date(f.time, true),
    '<div class="plot mb"><canvas id="auditChart"></canvas><div class="tooltip" hidden></div></div>' + summary(f),
  );
  attachPrice(f, 'auditChart');
}
function historyPage() {
  let opts = [['', 'All']],
    filter = (s, k, list) =>
      label(s, select(opts.concat(list), filters[k] || '', `filters.${k}=this.value;pageNo=0;render()`)),
    dates = (s, k) =>
      label(
        s,
        `<input type="date" value="${esc(filters[k])}" onchange="filters.${k}=this.value;pageNo=0;render()">`,
      );
  let items = forecasts
    .map((f, i) => ({ f, i, o: outcomes[f.id] }))
    .filter(({ f, o }) => {
      let a = filters;
      return (
        (!a.issued || local(f.time) === a.issued) &&
        (!a.target || local(f.target) === a.target) &&
        (!a.h || f.h === +a.h) &&
        (!a.regime || a.regime === f.signal.regime) &&
        (!a.model || ingredients(f.policy).some((c) => c.name === a.model)) &&
        (!a.pred || dirs[O.idx(f.d.p)] === a.pred) &&
        (!a.actual || dirs[o?.score.a] === a.actual) &&
        (!a.status || (o ? 'Completed' : f.target > now() ? 'Pending' : 'Awaiting candle') === a.status)
      );
    });
  let rows = items.slice(pageNo * 30, pageNo * 30 + 30).map(({ f, i, o }) => {
    let row = [
      date(f.time, true),
      f.fixed ? 'Fixed' : short(f.h),
      date(f.target, true),
      usd(f.ref),
      usd(f.ref * Math.exp(f.d.point)),
      usd(o?.e.actual),
      o ? usd(o.score.err) + ' · ' + pct(o.score.ape, 2) : '—',
      o ? (o.score.ok ? 'Correct' : 'Missed') : f.target > now() ? 'Pending' : 'Awaiting candle',
      probs(f.d.p),
      o ? o.score.hit.map((x) => (x ? 'Yes' : 'No')).join(' / ') : '—',
      weights(f.policy.price),
    ];
    row.click = 'inspect(' + i + ')';
    return row;
  });
  return (
    `<section class="panel pad"><div class="split mb"><h2>Forecast archive · ${items.length}</h2><div class="actions">${btn('Clear filters', 'filters={};pageNo=0;render()', 'ghost')}${btn('Export CSV', "exportRows('history')", '', 'download')}</div></div><div class="fields">${
      dates('Forecast date', 'issued') +
      dates('Target date', 'target') +
      filter(
        'Horizon',
        'h',
        H.map((h) => [h, freq(h)]),
      ) +
      filter('Status', 'status', ['Completed', 'Pending', 'Awaiting candle']) +
      filter('Model', 'model', O.names) +
      filter('Regime', 'regime', [...new Set(forecasts.map((f) => f.signal.regime))]) +
      filter('Prediction', 'pred', dirs) +
      filter('Actual', 'actual', dirs)
    }</div></section>` +
    box(
      'Saved estimates',
      rows.length
        ? table(
            [
              'Issued',
              'Horizon',
              'Target',
              'Reference',
              'Median',
              'Actual',
              'Absolute error',
              'Result',
              'Bull / Side / Bear',
              '50 / 80 / 95%',
              'Price weights',
            ],
            rows,
          )
        : empty('No forecasts match these filters.'),
      (pageNo ? btn('Previous', 'pageNo--;render()') : '') +
        (items.length > (pageNo + 1) * 30 ? btn('Next', 'pageNo++;render()') : ''),
    )
  );
}
function plot(values, other = [], diag = false) {
  if (values.length < 1) return empty('Waiting for measured outcomes.');
  let a = [...values, ...other].filter(Number.isFinite),
    hi = diag ? 1 : Math.max(...a),
    lo = diag ? 0 : Math.min(...a),
    x = (i) => 28 + (540 * i) / Math.max(1, values.length - 1),
    y = (v) => 120 - (104 * (v - lo)) / (hi - lo || 1);
  let line = (v, c) =>
    `<polyline fill="none" stroke="${c}" stroke-width="2.5" points="${v.map((q, i) => (Number.isFinite(q) ? x(i) + ',' + y(q) : '')).join(' ')}"/>${v.map((q, i) => (Number.isFinite(q) ? `<circle cx="${x(i)}" cy="${y(q)}" r="${v.length < 25 ? 4 : 1.6}" fill="${c}"><title>${pct(q, 2)}</title></circle>` : '')).join('')}`;
  return `<svg class="mini" viewBox="0 0 600 142" role="img" aria-label="Performance chart"><path d="M28 16h540 M28 68h540 M28 120h540" stroke="#343746" fill="none"/>${line(other, '#f5b669') + line(values, '#b29aff')}</svg>`;
}
function metricDetails(m, title) {
  if (!m.n) return empty('No scored predictions yet.');
  return (
    `<h2 class="gap mb">${title} · n=${m.n}</h2>` +
    stats([
      ['MAE', usd(m.mae), 'Mean absolute error'],
      ['RMSE', usd(m.rmse), 'Root mean square'],
      ['Median error', usd(m.median), 'Absolute USD'],
      ['Return bias', change(m.bias), 'Forecast minus actual'],
      ['Balanced accuracy', pct(m.balanced), 'All three classes required'],
      ['Log loss', num(m.logloss, 3), 'Three outcomes'],
    ]) +
    `<div class="grid gap">${box(
      'Actual vs predicted',
      table(
        ['Actual', ...dirs, 'Recall', 'Precision'],
        m.mat.map((row, i) => [dirs[i], ...row, pct(m.recall[i]), pct(m.precision[i])]),
      ),
      '',
      '',
    )}
 ${box(
   'Interval quality',
   table(
     ['Nominal', 'Coverage', 'Mean width', 'Score', 'Quantile loss'],
     [50, 80, 95].map((v, i) => [v + '%', pct(m.hit[i]), pct(m.width[i]), num(m.is[i], 4), num(m.pin[i], 4)]),
   ),
   '',
   '',
 )}</div>` +
    box(
      'Probability reliability',
      `<div class="pad"><p>Observed frequencies in purple against perfect calibration in gold. Each observation contributes three class probabilities. Empty bins have no markers.</p>${plot(
        m.bins.map((a) => (a[0] ? a[2] / a[0] : null)),
        m.bins.map((a, i) => (i + 0.5) / 10),
        true,
      )}${table(
        ['Probability', 'Class observations', 'Mean prediction', 'Observed'],
        m.bins.map((a, i) => [i * 10 + '–' + (i + 1) * 10 + '%', a[0], pct(a[1] / a[0]), pct(a[2] / a[0])]),
      )}</div>`,
      tag('ECE ' + pct(m.ece), 'accent'),
    )
  );
}
function trend(rows) {
  let independent = disjoint(rows);
  if (independent.length < 40) return 'Insufficient data';
  let a = independent.slice(-40).map((x) => O.grade(x.d, x.e).ape),
    first = a.slice(0, 20),
    last = a.slice(-20),
    se = Math.hypot(O.sd(first), O.sd(last)) / Math.sqrt(19),
    delta = O.avg(last) - O.avg(first);
  return Math.abs(delta) <= 2 * se ? 'Inconclusive' : delta > 0 ? 'Deteriorating' : 'Improving';
}
function accuracyRows() {
  return H.map((h) => {
    let s = sample(h),
      m = O.metrics(s),
      base = O.avg(s.map(({ e }) => Math.abs(e.y) / (1 + e.y))),
      r = [
        freq(h),
        m.n,
        forecasts.filter((f) => f.h === h && !f.fixed && !outcomes[f.id]).length,
        pct(m.mape, 2),
        pct(base, 2),
        pct(m.accuracy),
        num(m.brier, 4),
        pct(m.hit?.[1]),
        trend(s),
      ];
    r.click = 'horizon=' + h + ';render()';
    r.active = horizon === h;
    return r;
  });
}
function accuracyPage() {
  let rows = accuracyRows(),
    heads = ['Horizon', 'Scored', 'Pending', 'MAPE', 'Baseline', 'Direction', 'Brier', '80% hit', 'Error trend'],
    a = sample(horizon).reverse(),
    m = O.metrics(a);
  return (
    box(
      'Rolling live forecasts',
      table(heads, rows),
      btn(
        'Export CSV',
        `csv('ORACLE-accuracy',[${esc(JSON.stringify(heads))},...accuracyRows()])`,
        '',
        'download',
      ),
      '',
    ) +
    box(
      'Absolute percentage error · ' + short(horizon),
      `<div class="pad">${plot(
        a.map((x) => O.grade(x.d, x.e).ape),
        a.map(({ e }) => Math.abs(e.y) / (1 + e.y)),
      )}<p class="sub">Purple shows the forecast. Gold shows the unchanged-price baseline. Trends compare the last two blocks of 20 non-overlapping results. Observations closer together can be dependent.</p></div>`,
      horizons(),
    ) +
    metricDetails(m, 'Live · ' + freq(horizon))
  );
}

function scoreTable(r) {
  let t = r.metrics;
  return (
    table(
      ['Method', 'n', 'MAPE', 'MAE', 'Direction', 'Brier', 'Log loss', '80% hit', 'ECE'],
      [
        ['Baseline', t.baseline],
        ['Challenger', t.candidate],
        ['Incumbent', t.incumbent],
        ['Selected¹', t.chosen],
      ]
        .filter((a) => a[1])
        .map(([k, m]) => [
          k,
          m.n,
          pct(m.mape, 2),
          usd(m.mae),
          pct(m.accuracy),
          num(m.brier, 4),
          num(m.logloss, 3),
          pct(m.hit[1]),
          pct(m.ece),
        ]),
    ) +
    '<div class="pad sub">¹ The selected policy uses these results for promotion. Its score here is descriptive. See Accuracy for independent live outcomes.</div>'
  );
}
function decisionText(r, task) {
  let a = r.decision[task],
    m = a.vsBase,
    n = m.n,
    info =
      task === 'price'
        ? 'Price · MAPE'
        : r.plan.opt.metric === 'interval'
          ? 'Risk · quantile loss'
          : 'Risk · Brier';
  return `<h3 class="mb">${info}</h3>${item('Selection', tag(a.selected, a.selected === 'candidate' ? 'positive' : 'accent'))}${item('Relative loss reduction', change(m.relative))}${item('Paired loss change', num(m.gain, 6))}${item('Uncertainty hurdle', num(m.limit, 2) + ' × ' + num(m.se, 6))}${item('New test observations', n)}<p class="gap sub">${a.selected === 'candidate' ? 'Challenger cleared the paired improvement checks.' : a.selected === 'incumbent' ? 'Evidence did not justify replacing the prior champion.' : n < 16 ? 'Fewer than 16 new outcomes.' : m.relative < r.plan.opt.margin / 100 ? 'The challenger fell short of the minimum improvement.' : 'Insufficient evidence of a stable improvement over the baseline.'}</p>`;
}
function studySummary(r) {
  let phases = {
      ...(r.events.training?.length ? { training: 'Training diagnostics' } : {}),
      tune: 'Parameter selection',
      blend: 'Ensemble fitting',
      cal: 'Calibration',
      test: 'Final comparison',
    },
    s = r.events;
  return (
    `<div class="grid gap"><div class="panel pad">${decisionText(r, 'price')}</div><div class="panel pad">${decisionText(r, 'risk')}</div></div>` +
    box(
      'Final comparison',
      scoreTable(r),
      tag(r.plan.custom ? 'Exploratory replay' : 'Held-out · historical', 'accent'),
    ) +
    box(
      'Chronological split',
      table(
        ['Stage', 'Cases', 'First origin', 'Last target'],
        Object.entries(phases).map(([k, v]) => [
          v,
          s[k].length,
          date(s[k][0].t, true),
          date(s[k].at(-1).target, true),
        ]),
      ) +
        `<div class="pad sub">${r.data.count.toLocaleString()} closed candles · ${r.plan.g / 60} min · ${date(r.data.from, true)} to ${date(r.data.to, true)} · Each fit uses only matured labels. Training diagnostics replay earlier origins and do not influence the ranking.</div>`,
    ) +
    box(
      'Forecast errors in time order',
      `<div class="pad">${plot(
        r.test.candidate.map((d, i) => O.grade(d, s.test[i]).ape),
        r.test.baseline.map((d, i) => O.grade(d, s.test[i]).ape),
      )}<p class="sub">Absolute percentage error · purple challenger, gold baseline · n=${s.test.length}</p></div>`,
    ) +
    box(
      'Ensemble experiments',
      table(
        ['Task', 'Combination', 'Development loss', 'Weights'],
        ['price', 'risk'].flatMap((k) =>
          r.mix[k].choices.map((a) => [k, a.name, num(a.cost, 6), weights(trimPolicy(a, r.selected))]),
        ),
      ),
    ) +
    box('Held-out conditions', regimeTable(r)) +
    metricDetails(r.metrics.candidate, 'Challenger results') +
    box(
      'Test ledger',
      table(
        ['Origin', 'Target', 'Reference', 'Candidate', 'Actual', 'Absolute error', 'Bull / side / bear'],
        s.test.map((e, i) => {
          let d = r.test.candidate[i];
          return [
            date(e.t, true),
            date(e.target, true),
            usd(e.price),
            usd(e.price * Math.exp(d.point)),
            usd(e.actual),
            usd(O.grade(d, e).err),
            probs(d.p),
          ];
        }),
      ),
    )
  );
}
function regimeTable(r) {
  let ev = r.events.test,
    rs = [...new Set(ev.map((e) => e.regime))];
  return (
    table(
      ['Regime', 'Cases', 'Lowest observed MAPE', 'MAPE', 'Standard error'],
      rs.map((z) => {
        let models = r.held
            .map((c) => {
              let a = O.makeRows(r.cache['test:' + c.id].predictions, ev)
                .filter((x) => x.e.regime === z)
                .map((x) => O.grade(x.d, x.e).ape);
              return [c.name, a.length, O.avg(a), a.length > 1 ? O.sd(a) / Math.sqrt(a.length - 1) : NaN];
            })
            .sort((a, b) => a[2] - b[2]),
          m = models[0];
        return [z, m[1], m[0], pct(m[2], 2), pct(m[3], 2)];
      }),
    ) +
    '<p class="pad sub">Descriptive ranking only. Small groups and repeated comparisons can make the lowest score unstable.</p>'
  );
}
async function openStudy(id) {
  return await read(versions.some((x) => x.id === id) ? 'research' : 'backtests', id);
}
async function inspectResearch(id) {
  let r = await openStudy(id);
  show(
    'Research record · ' + short(r.plan.h),
    `<div class="split"><p class="sub">${r.version} · ${date(r.finished / 1000, true)}</p>${btn('Export audit JSON', `exportStudy('${id}')`, '', 'download')}</div>` +
      studySummary(r),
  );
}
async function exportStudy(id) {
  let r = await openStudy(id);
  download('ORACLE-' + short(r.plan.h) + '-' + id.slice(0, 8) + '.json', JSON.stringify(r));
}
function modelRows(r) {
  let entries = Object.values(r.cache).filter(
    (v) => v.phase === (['training', 'tune'].includes(basis) ? 'tune' : 'test'),
  );
  return entries
    .map((v) => {
      let c = v.c,
        m = basis === 'training' ? v.training?.metrics || { n: 0 } : v.metrics;
      if (basis === 'live' || basis === 'recent') {
        let live = sample(horizon).filter((a) => a.f.outs[c.id]);
        if (basis === 'recent') live = live.slice(0, 30);
        m = O.metrics(live.map(({ f, e }) => ({ e, d: O.dist(...f.outs[c.id], f.b) })));
      }
      let value = m.n
        ? rank === 'coverage'
          ? Math.abs(m.hit[1] - 0.8)
          : rank === 'accuracy'
            ? -m.accuracy
            : m[rank]
        : Infinity;
      return { c, m, value, backend: v.backend };
    })
    .sort((a, b) => a.value - b.value);
}
function modelsPage() {
  let r = reports[horizon],
    list = modelRows(r),
    getW = (task, c) => {
      let p = r.policy[task];
      return pct(p.w[p.cs.findIndex((a) => a.id === c.id)] || 0, 1);
    },
    base = list.find((v) => v.c.k === 0)?.m;
  return (
    `<div class="split mb">${horizons()}<div class="actions">${select(
      [
        ['test', 'Held-out history'],
        ['tune', 'Parameter validation'],
        ...(r.events.training?.length ? [['training', 'Training diagnostics']] : []),
        ['live', 'All live'],
        ['recent', 'Recent 30 live'],
      ],
      basis,
      'basis=this.value;render()',
    )}${select(
      [
        ['mape', 'Price error'],
        ['accuracy', 'Direction'],
        ['brier', 'Brier score'],
        ['coverage', '80% coverage gap'],
        ['logloss', 'Log loss'],
      ],
      rank,
      'rank=this.value;render()',
    )}</div></div>` +
    box(
      'Model leaderboard',
      table(
        ['Model', 'Cases', 'MAPE', 'vs baseline¹', 'Direction', 'Brier', '80% hit', 'Price weight', 'Risk weight'],
        list.map(({ c, m, backend }, i) => {
          let a = [
            `<strong>${c.name}</strong> <small>v1.${c.j + 1}</small>`,
            m.n,
            pct(m.mape, 3),
            base?.n && m.n ? change(base.mape - m.mape, 3) : '—',
            pct(m.accuracy),
            num(m.brier, 4),
            pct(m.hit?.[1]),
            getW('price', c),
            getW('risk', c),
          ];
          a.click = `modelDetail('${c.id}')`;
          return a;
        }),
      ) +
        '<p class="pad sub">¹ Baseline MAPE minus model MAPE. Select any model to inspect its parameters. Ranks are descriptive. Near ties and different live sample sizes are weak evidence.</p>',
      btn('Export models', `exportStudy('${r.id}')`, '', 'download'),
      '',
    ) +
    box(
      'Eligibility',
      `<div class="pad"><p>${r.plan.opt.preset} tested ${new Set(r.plan.cs.map((c) => c.k)).size} families. ${O.names.slice(r.plan.opt.models).length ? 'Excluded by the candidate limit · ' + O.names.slice(r.plan.opt.models).join(', ') + '.' : ''}</p><p>Recurrent and transformer networks are unavailable in this build. Maximum adds a compact fixed-hidden-layer network with an optional WebGPU projection and a CPU fallback.</p></div>`,
    )
  );
}
function modelDetail(id) {
  let r = reports[horizon],
    a = Object.values(r.cache).filter((v) => v.c.id === id);
  show(
    a[0].c.name,
    table(
      ['Phase', 'n', 'MAPE', 'Brier', 'Accuracy', 'Backend'],
      a.map((v) => [
        v.phase,
        v.metrics.n,
        pct(v.metrics.mape, 3),
        num(v.metrics.brier, 4),
        pct(v.metrics.accuracy),
        v.backend,
      ]),
    ) +
      `<p class="gap">Training uses up to ${a[0].c.window} prior bars per refit. The feature subset applies to supervised models. Family-specific parameters only apply to the matching algorithms.</p>` +
      raw(a[0].c) +
      `<details><summary>All scores and parameters</summary>${raw(a.map(({ predictions, ...rest }) => rest))}</details>`,
  );
}
async function rollback(id) {
  if (lock) return;
  let r = await read('research', id);
  if (!r) return;
  await put('kv', 'active' + r.plan.h, id);
  reports[r.plan.h] = r;
  await log('Manual rollback', id, r.plan.h);
  render();
  toast('Restored model selection for future forecasts.');
}
function improvePage() {
  let r = reports[horizon],
    list = versions.filter((x) => x.plan.h === horizon);
  let rows = H.map((h) => {
    let a = reports[h],
      m = O.metrics(sample(h)),
      best = Object.values(a.cache)
        .filter((x) => x.phase === 'test')
        .sort((x, y) => x.metrics.mape - y.metrics.mape)[0],
      row = [
        freq(h),
        a.policy.price.name,
        a.policy.risk.name,
        best.c.name,
        pct(a.metrics.baseline.mape, 2),
        pct(a.metrics.candidate.mape, 2),
        a.metrics.chosen.n,
        pct(m.mape, 2) + ' · ' + m.n,
        Object.keys(a.cache).length,
      ];
    row.click = 'horizon=' + h + ';render()';
    row.active = horizon === h;
    return row;
  });
  return (
    box(
      'Production selections',
      table(
        [
          'Horizon',
          'Price',
          'Probability',
          'Best test MAPE¹',
          'Baseline',
          'Challenger',
          'Test n',
          'Live MAPE · n',
          'Experiments',
        ],
        rows,
      ) +
        '<p class="pad sub">¹ Lowest individual test error, displayed for comparison only. A price selection of No change means the challenger did not demonstrate a reliable advantage.</p>',
      btn('Check for new evidence', "cycle('review')", '', 'refresh'),
      '',
    ) +
    box(
      'Current champion · ' + short(horizon),
      `<div class="pad">${item('Price', weights(r.policy.price))}${item('Probabilities', weights(r.policy.risk))}${item('Calibration scale', num(scaleFor(r).scale, 3) + '×')}${item('New independent live observations', scaleFor(r).n)}${item('Next review', Math.max(0, minNewPeriods(horizon) - Math.floor((candles[r.plan.g].at(-1)[0] - list[0].plan.last) / (horizon * 3600))) + ' more full periods minimum')}<p class="gap sub">A review needs fresh, non-overlapping targets. After three unsuccessful reviews, the wait doubles. Earlier test data can enter future development windows only.</p></div>`,
      horizons(),
    ) +
    box(
      'Version history',
      table(
        ['Evaluated', 'Price', 'Risk', 'n', 'Review', 'Restore'],
        list.map((a) => [
          date(a.finished / 1000, true),
          a.policy.price.name,
          a.policy.risk.name,
          a.metrics.baseline.n,
          btn('Audit', `inspectResearch('${a.id}')`, 'ghost'),
          a.id === r.id ? tag('Active', 'positive') : btn('Roll back', `rollback('${a.id}')`),
        ]),
      ),
    ) +
    studySummary(r)
  );
}
const intervals = [
  [60, '1 min'],
  [300, '5 min'],
  [900, '15 min'],
  [1800, '30 min'],
  [3600, '1 hour'],
  [14400, '4 hours'],
  [86400, '1 day'],
  [604800, '1 week'],
];
function labPage() {
  let r = archive.find((v) => v.id === chosenTest) || archive[0],
    g = G[H.indexOf(horizon)],
    a = candles[g];
  return (
    box(
      'Historical replay',
      `<form class="pad" onsubmit="runLab(event)"><div class="fields">${label(
        'Horizon',
        select(
          H.map((h) => [h, freq(h)]),
          horizon,
          'horizon=+this.value;render()',
        ),
      )}
 ${label(
   'Candle interval',
   select(
     intervals.filter(([i]) => !((horizon * 3600) % i)),
     g,
     `let a=series(+this.value),end=a.at(-1)[0];$('from').value=local(Math.min(a[0][0],end-Math.max(+this.value*230,horizon*3600*95)));$('end').value=local(end)`,
     'interval',
   ),
 )}
 ${label('Start date', `<input id="from" type="date" required value="${local(a[0][0])}">`)}
 ${label('Through', `<input id="end" type="date" required value="${local(a.at(-1)[0])}">`)}
 ${label('Training bars', numIn('window', 365, 90, 2200))}${label('Refit after origins', numIn('refit', 1, 1, 30))}
 ${label('Input set', select(['Search subsets', 'Returns & momentum', 'All technical', 'Trend & strength', 'Volume & trend'], 'Search subsets', '', 'feature'))}
 ${label('Configurations per family', numIn('trials', settings.trials, 1, 6))}
 </div><details class="gap"><summary>Choose competitors</summary><div class="fields gap">${O.names.map((name, k) => `<label class="row"><input type="checkbox" class="competitor" ${k < settings.models ? 'checked' : ''} ${k === 0 ? 'disabled' : ''} value="${k}">${name}</label>`).join('')}</div></details>
 <div class="split gap"><span class="sub">Missing history downloads on demand. Replays cannot promote production models.</span><button class="primary" type="submit">${icon('play')} Run backtest</button></div></form>`,
      tag('Historical only', 'accent'),
      '',
    ) +
    (r
      ? box(
          'Saved studies',
          table(
            ['Run', 'Horizon', 'Interval', 'n', 'MAPE', 'Brier', 'Report'],
            archive.map((a) => [
              date(a.finished / 1000, true),
              short(a.plan.h),
              a.plan.g / 60 + ' min',
              a.metrics.candidate.n,
              pct(a.metrics.candidate.mape, 2),
              num(a.metrics.candidate.brier, 3),
              btn('Review', `inspectResearch('${a.id}')`, 'ghost') +
                btn('JSON', `exportStudy('${a.id}')`, 'ghost'),
            ]),
          ),
        )
      : empty('Run a study to compare models on your chosen history.'))
  );
}
function runLab(e) {
  e.preventDefault();
  let start = new Date($('from').value + 'T00:00').getTime() / 1000,
    end = new Date($('end').value + 'T23:59:59').getTime() / 1000,
    g = +$('interval').value,
    ids = Array.from(document.querySelectorAll('.competitor:checked')).map((x) => +x.value),
    opt = {
      ...settings,
      models: 22,
      trials: +$('trials').value,
      refit: +$('refit').value,
      window: +$('window').value,
      feature: $('feature').selectedIndex - 1,
    };
  const span = Math.min(end, now()) - start,
    src = { 1800: 900, 14400: 3600, 604800: 86400 }[g] || g;
  if (span / src > Math.min(50000, Math.floor((opt.memory * 1048576) / 2600)))
    return toast('Use a coarser candle interval or a shorter period to fit the local research budget.');
  if (!ids.length || span / g < Math.max(210, Math.ceil(((horizon * 3600) / g) * 85)))
    return toast('Insufficient independent targets. Choose a longer date range or another interval.');
  cycle('lab', { h: horizon, g, start, end, ids, opt });
}
async function track() {
  let t = Date.parse($('fix').value) / 1000;
  if (!Number.isFinite(t) || t < now() + 120 || t > now() + 86400 * 30)
    return toast('Select a target between 2 minutes and 30 days ahead.');
  settings.fixed = [...new Set([...settings.fixed, t])];
  tracked = t;
  await save();
  await cycle('fixed');
}
async function untrack(t) {
  settings.fixed = settings.fixed.filter((x) => x !== t);
  await save();
  render();
}
function revisionsPage() {
  let targets = [...new Set([...settings.fixed, ...forecasts.filter((f) => f.fixed).map((f) => f.target)])].sort(
    (a, b) => b - a,
  );
  if (!targets.includes(tracked)) tracked = targets[0];
  let list = forecasts.filter((f) => f.fixed && f.target === tracked);
  return (
    box(
      'Fixed-target tracking',
      `<div class="pad"><div class="fields">${label('Local target date and time', `<input type="datetime-local" id="fix" value="${local(now() + 3 * 86400, true)}">`)}${btn('Track target', 'track()', 'primary', 'pin')}${btn('Refresh tracked targets', `cycle('fixed')`, '', 'refresh')}</div><p class="gap sub">On refresh, the closest trained horizon supplies the log drift and variance, scaled to the remaining duration. These interpolations are experimental and scored separately. Tracking uses the same in-browser schedule.</p></div>`,
      btn('Export revisions', `exportRows('revisions')`, '', 'download'),
      '',
    ) +
    (targets.length
      ? box(
          'Estimate revisions',
          list.length
            ? table(
                [
                  'Issued',
                  'Model',
                  'Median',
                  'Change¹',
                  'Direction',
                  'Bull / side / bear',
                  '80% interval',
                  'Actual',
                  'Regime',
                  'Price weights',
                ],
                list.map((f, i) => {
                  let prev = list[i + 1],
                    v = f.ref * Math.exp(f.d.point),
                    row = [
                      date(f.time, true),
                      short(f.h),
                      usd(v),
                      prev ? usd(v - prev.ref * Math.exp(prev.d.point)) : '—',
                      dir(O.idx(f.d.p)),
                      probs(f.d.p),
                      range(f),
                      usd(outcomes[f.id]?.e.actual),
                      f.signal.regime,
                      weights(f.policy.price),
                    ];
                  row.click = 'inspect(' + forecasts.indexOf(f) + ')';
                  return row;
                }),
              ) +
                '<p class="pad sub">¹ Median change from the preceding revision. Select a row to inspect both weight sets and outcomes.</p>'
            : empty('Waiting for a fresh price.'),
          select(
            targets.map((t) => [t, date(t, true)]),
            tracked,
            'tracked=+this.value;render()',
          ) + (settings.fixed.includes(tracked) ? btn('Stop tracking', 'untrack(tracked)') : ''),
        )
      : empty('No fixed targets are being tracked.'))
  );
}

function dataPage() {
  let rows = intervals.map(([g, label]) => {
    let a = series(g);
    if (!a?.length) return [label, 'Unavailable'];
    let lo = a[0][0],
      hi = a.at(-1)[0];
    return [
      label,
      num(a.length, 0),
      date(lo, true),
      date(hi, true),
      num((hi - lo) / g + 1 - a.length, 0),
      candles[g] ? 'Coinbase' : 'Aggregated',
      now() - hi < g + 180 ? tag('Current', 'positive') : tag('Stale', 'amber'),
    ];
  });
  let context = ['book', 'stats', 'cap', 'perp'].map((k, i) => {
    let a = feeds[k],
      label = ['Coinbase ticker', 'Coinbase 24h', 'CoinGecko', 'Deribit perpetual'][i],
      q = Object.entries(a || {})
        .filter(([x]) => !['time', 'label', 'error'].includes(x))
        .map(([x, y]) => esc(x) + ' ' + num(y, x === 'funding' ? 7 : 2))
        .join(' · ');
    return [
      label,
      !a?.time
        ? 'Unavailable'
        : a.error || now() - a.time > 900
          ? 'Stale'
          : k === 'perp'
            ? 'Open interest delayed 8h'
            : 'Available',
      date(a?.time, true),
      q || '—',
    ];
  });
  return (
    box(
      'BTC-USD coverage',
      table(['Interval', 'Closed bars', 'Earliest', 'Latest', 'Missing', 'Source', 'Status'], rows) +
        `<p class="pad sub">Only completed candles enter the model. Missing observations are excluded. Weeks start Monday at 00:00 UTC. Embedded history was retrieved ${date(feeds.snapshot?.time, true)}. Source · <a href="https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-candles" target="_blank" rel="noreferrer">Coinbase Exchange</a>.</p>`,
      btn('Refresh', "cycle('data')", '', 'refresh'),
      '',
    ) +
    box(
      'Supplemental feeds',
      table(['Source', 'Status', 'Source or receipt time', 'Latest observations'], context) +
        `<div class="pad"><p class="sub">The ticker supplies best bid and ask. Other feeds show market cap, volume, ETH change, futures basis, funding and delayed open interest. These snapshots have no aligned training history and do not enter the models. Macro, news, on-chain, sentiment and options histories are unavailable.</p><div class="actions gap"><input type="password" id="key" placeholder="CoinGecko demo key (optional)" autocomplete="off" aria-label="CoinGecko demo key">${btn('Use for this session', "sessionStorage.setItem('cg-demo',$('key').value);extras().then(render)")}</div></div>`,
    ) +
    box(
      'Local database',
      `<div class="pad"><p>${dataBytes || 'Storage estimate pending'} in this browser origin. Clearing browser data can erase all records. Export a backup before changing devices. Restore merges missing records and restores settings. Use only your own trusted backups.</p><div class="actions gap">${btn('Backup', 'backup()', 'primary', 'download')}<label class="button">Restore<input type="file" hidden accept=".json" onchange="restore(this.files[0])"></label>${btn('Clear candle cache', 'clearData()')}${btn('Request persistent storage', 'persistStorage()')}</div></div>`,
    ) +
    box(
      'Activity',
      actions.length
        ? table(
            ['Date', 'Event', 'Horizon', 'Detail'],
            actions
              .slice(0, 60)
              .map((a) => [date(a.t, true), esc(a.title), a.h ? short(a.h) : '—', esc(a.detail)]),
          )
        : empty('No recorded activities.'),
    )
  );
}
async function persistStorage() {
  let x = await navigator.storage?.persist?.().catch(() => false);
  toast(x ? 'Persistent storage granted.' : 'Browser did not grant persistent storage. Keep backups.');
}
function clearData() {
  if (lock) return toast('Wait for the current run.');
  show(
    'Clear downloaded candles?',
    `<p>Forecasts, scores and research remain intact. The bundled history will reload and missing prices will be requested again.</p><div class="actions gap">${btn('Cancel', "$('modal').close()")}${btn('Clear cache', "write([['series',null,null,'clear'],['features',null,null,'clear'],['kv','gapCheck',0]]).then(()=>location.reload())", 'primary')}</div>`,
  );
}
const alertLabels = [
  'Forecast',
  'Completed',
  'Uncertainty',
  'Regime',
  'Price',
  'Probability',
  'Promotion',
  'Performance',
];
function check(id, value, on) {
  return `<label class="row"><input id="${id}" type="checkbox" ${on ? 'checked' : ''}>${value}</label>`;
}
function settingsPage() {
  let s = settings;
  return (
    `<form id="preferences" onsubmit="applySettings(event)"><div class="split mb"><span class="sub">Changes apply to future runs. Completed evaluations stay frozen.</span><button class="primary" type="submit">Save settings</button></div>` +
    box(
      'Forecast schedule',
      `<div class="pad"><div class="fields">${label(
        'While open',
        select(
          [
            [0, 'Launch & manual'],
            [15, 'Every 15 minutes'],
            [30, 'Every 30 minutes'],
            [60, 'Hourly'],
            [240, 'Every 4 hours'],
            [1440, 'Daily'],
          ],
          s.interval,
          '',
          'schedule',
        ),
      )}${label('Chart quality', select(['High', 'Light'], s.graphics, '', 'graphics'))}${label('Simulation paths', select([1000, 5000, 10000, 25000, 50000], s.sims, '', 'sims'))}</div><p class="sub gap">All horizons run on launch. Choose recurring horizons below. Your browser can throttle timers while inactive and cannot keep forecasting when closed or asleep.</p></div>${table(
        ['Horizon', 'Scheduled', 'Sideways ± %', 'Review interval (hours)'],
        H.map((h, i) => [
          freq(h),
          check('h' + i, 'Enabled', s.horizons.includes(h)),
          numIn('b' + i, s.threshold[i], 0.01, 60, 0.01),
          numIn('r' + i, s.refresh[i], 1, 8760),
        ]),
      )}`,
      '',
      '',
    ) +
    box(
      'Optimization limits',
      `<div class="pad"><div class="fields">${label('Research preset', select(Object.keys(presets), s.preset, 'choosePreset(this.value)', 'preset'))}
 ${label('Families', numIn('models', s.models, 4, 22))}${label('Trials per family', numIn('trials', s.trials, 1, 6))}${label('Validation blocks (60 origins)', numIn('folds', s.folds, 2, 12))}${label('Refit every N origins', numIn('refit', s.refit, 1, 30))}
 ${label('Daily history (years)', numIn('years', s.years, 7, 10))}${label('Memory estimate limit (MB)', numIn('memory', s.memory, 32, 1024))}${label('Minutes per horizon', numIn('duration', s.duration, 1, 60))}
 ${label('CPU pacing', select(['Low', 'Normal'], s.cpu, '', 'cpu'))}${label(
   'Risk objective',
   select(
     [
       ['brier', 'Brier score'],
       ['interval', 'Quantile loss'],
     ],
     s.metric,
     '',
     'metric',
   ),
 )}${label('Required improvement %', numIn('margin', s.margin, 0, 30, 0.1))}
 </div><div class="actions gap">${check('auto', 'Automatic review', s.auto)}${check('background', 'Idle research', s.background)}${check('gpu', 'Use WebGPU when available', s.gpu)}</div><p class="sub gap">One model runs at a time. A time limit pauses the research queue. The memory check estimates input and result sizes. Presets change the next eligible review. Use Backtesting to experiment now. Idle mode rotates parameter combinations when fresh outcomes permit a review.</p></div>`,
    ) +
    box(
      '<span id="alerts">Local notifications</span>',
      `<div class="pad"><div class="actions">${alertLabels.map((x, i) => check('notify' + i, x, s.notify.includes(x))).join('')}</div><div class="fields gap">${label('Crossing price in USD (0 disables)', numIn('barrier', s.barrier, 0, 1e9, 0.01))}${label('Outcome probability %', numIn('prob', s.prob, 1, 100))}</div><p class="sub gap">Alerts need permission and an open browser. They compare observations at forecast time.</p></div>`,
    ) +
    `<div class="actions gap"><button class="primary" type="submit">Save settings</button>${btn('Storage and backups', "event.preventDefault();go('Data')")}</div></form>`
  );
}
function choosePreset(p) {
  for (let [k, v] of Object.entries(presets[p])) $(k).value = v;
}
async function applySettings(e) {
  e.preventDefault();
  if (lock) return toast('Wait until this run is finished, then save settings.');
  let s = { ...settings };
  for (let id of [
    'models',
    'trials',
    'folds',
    'refit',
    'memory',
    'duration',
    'margin',
    'years',
    'sims',
    'prob',
    'barrier',
  ])
    s[id] = +$(id).value;
  for (let id of ['preset', 'cpu', 'metric', 'graphics']) s[id] = $(id).value;
  for (let id of ['auto', 'background', 'gpu']) s[id] = $(id).checked;
  s.threshold = H.map((_, i) => +$('b' + i).value);
  s.refresh = H.map((_, i) => +$('r' + i).value);
  s.horizons = H.filter((_, i) => $('h' + i).checked);
  s.interval = +$('schedule').value;
  s.notify = alertLabels.filter((x, i) => $('notify' + i).checked);
  if (
    s.notify.length &&
    (typeof Notification === 'undefined' || (await Notification.requestPermission()) !== 'granted')
  ) {
    s.notify = [];
    toast('Notifications unavailable. Other settings saved.');
  }
  settings = s;
  await save();
  runAt = Date.now();
  render();
  toast('Preferences saved.');
}
function methods() {
  let blocks = [
    [
      'Research before publication',
      'The first launch reads Coinbase Exchange history, checks candle timestamps and OHLC consistency, and fetches missing completed observations. Until six research records are saved, ORACLE cannot issue a live forecast. If the exchange is unavailable, cached research remains accessible. No live estimate is issued from stale prices.',
    ],
    [
      'The forecast clock',
      'The reference is the last fully closed BTC-USD minute. Each target is measured from that UTC minute, which may precede the saved generation time slightly. Only the exact target-minute close from the same series counts. If that candle is missing, the outcome stays pending. The 1-hour model uses 15-minute inputs, 24 hours uses hourly inputs and longer models use daily inputs.',
    ],
    [
      'What the tournament measures',
      'A time-ordered training prefix precedes the comparison. Within each study, about 29% of sampled forecast origins select parameters, 26% fit ensemble weights, 21% calibrate volatility and 24% compare locked candidates. A later production comparison uses only new targets after the previous cutoff. Each refit can learn from earlier matured labels. Origins within a horizon never overlap. Training error is not used to rank models.',
    ],
    [
      'Forecast families',
      'The unchanged-price benchmark is a zero-drift log random walk with volatility measured from prior returns. Other competitors include historical return statistics, exponential and Holt smoothing, AR(1), a fitted moving-average model on differences of log price, EWMA, stationary GARCH-style risk and regime-conditioned returns. Supervised models predict forward log returns. Logistic scores use a local logit-to-normal approximation. The Maximum preset adds a tanh random-feature network with a regularized output layer.',
    ],
    [
      'Features and search',
      'At each origin, only closed candles enter the feature calculation. Signals include scaled returns, momentum, acceleration, volatility ratio, relative volume, RSI, MACD histogram, standardized price, EMA gap, drawdown and directional movement. Candidate grids vary windows, feature subsets and family-specific hyperparameters. The lowest validation losses advance. The audit contains each configuration, its forecast outputs and its observed scores.',
    ],
    [
      'Ensembles and uncertainty',
      'Closely matching candidate outputs are grouped before equal, inverse-loss, recency and constrained stacking comparisons. The stack searches nonnegative weights by moving toward one candidate at a time. Its variance includes between-model disagreement. The price channel minimizes absolute percentage error. The risk channel targets Brier score or mean quantile loss. Each channel must independently earn promotion.',
    ],
    [
      'Promotion rule',
      'The decision uses paired out-of-sample loss reductions. The gain must beat the minimum relative margin and a conservative standard-error hurdle that rises with review count. At least 16 comparisons are required. This is a screening heuristic, not a guaranteed significance level. Even non-overlapping returns may remain dependent. If neither challenger nor incumbent demonstrates a reason to change, the existing selection remains. A baseline may replace a deteriorating incumbent.',
    ],
    [
      'Reading probabilities',
      'The median column uses the price model. The probability model fits a Gaussian distribution of log returns and can have a different center. Its mean simple return includes the lognormal variance adjustment. Bullish, sideways and bearish are exclusive outcomes separated by the saved thresholds. The most likely class can differ from the point forecast. Intervals describe assumed coverage. Heavy tails, jumps and structural changes can defeat those assumptions.',
    ],
    [
      'Calibration',
      'Standardized forecast residuals from an independent calibration segment estimate a root-mean-square scale. Ten unit-variance prior observations regularize this estimate. Fewer than 20 cases leave the raw scale unchanged. After 20 non-overlapping resolved live cases from the same version, up to 150 more recent cases update the estimate. A reliability plot compares measured class frequency with predicted probability.',
    ],
    [
      'Scores',
      'MAE and RMSE are dollar errors. MAPE uses actual target price as denominator. Balanced accuracy averages class recalls. Brier sums squared probability errors across the three classes. Log loss penalizes probability assigned away from the outcome. Calibration error averages absolute probability gaps in ten bins. Interval scores penalize width and missed endpoints, relative to the starting price. Lower error scores are preferable.',
    ],
    [
      'Storage and limitations',
      'The application runs on your device. Reopening from a different origin or browser profile creates separate storage. Back up your database in Data. The classic app and its public archive use separate methods, schedules and storage. ORACLE never counts those estimates as its own. No trading orders are placed.',
    ],
  ];
  return box(
    'How ORACLE works',
    blocks
      .map(
        ([k, v], i) =>
          `<details class="pad" ${i === 0 ? 'open' : ''}><summary>${k}</summary><p>${v}</p></details>`,
      )
      .join(''),
    tag(O.VERSION, 'accent'),
    '',
  );
}
setInterval(() => {
  if (lock || !complete() || !settings.background || document.hidden) return;
  if (
    !H.some((h, i) => Date.now() - versions.find((r) => r.plan.h === h).finished >= settings.refresh[i] * 3600000)
  )
    return;
  let launch = () => {
    if (!lock && !document.hidden && settings.background) cycle('idle');
  };
  if (window.requestIdleCallback) requestIdleCallback(launch);
  else launch();
}, 3600000);
