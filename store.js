'use strict';
const O = Oracle(),
  { G, H, B } = O,
  now = () => Math.floor(Date.now() / 1000),
  wait = (ms) => new Promise((r) => setTimeout(r, ms)),
  exchange = 'https://api.exchange.coinbase.com/products/BTC-USD/',
  source = 'Coinbase Exchange · BTC-USD';
const presets = {
  Quick: { models: 11, trials: 2, folds: 2, refit: 2, sims: 1000 },
  Balanced: { models: 19, trials: 2, folds: 4, refit: 2, sims: 5000 },
  Extensive: { models: 21, trials: 3, folds: 6, refit: 1, sims: 10000 },
  Maximum: { models: 22, trials: 4, folds: 10, refit: 1, sims: 25000 },
};
let db,
  settings = {
    ...presets.Balanced,
    preset: 'Balanced',
    threshold: B.slice(),
    horizons: H.slice(),
    interval: 60,
    refresh: [3, 24, 72, 168, 168, 720],
    auto: true,
    background: false,
    cpu: 'Normal',
    gpu: true,
    memory: 256,
    duration: 10,
    years: 10,
    margin: 0.5,
    metric: 'brier',
    notify: [],
    barrier: 0,
    prob: 70,
    graphics: 'High',
    fixed: [],
  };
const stores = ['kv', 'series', 'forecasts', 'outcomes', 'research', 'features', 'checks', 'actions', 'backtests'];
let candles = {},
  reports = {},
  versions = [],
  forecasts = [],
  outcomes = {},
  archive = [],
  actions = [],
  feeds = {},
  lastSync = 0,
  paused = false,
  lock = false,
  study = null,
  marketError = '',
  running = 0,
  progress = {},
  ready = false;
function openDB() {
  return new Promise((resolve, reject) => {
    let r = indexedDB.open('ORACLE-BTC-USD-1', 1);
    r.onupgradeneeded = () => stores.forEach((n) => r.result.createObjectStore(n));
    r.onsuccess = () => {
      db = r.result;
      resolve();
    };
    r.onerror = () => reject(r.error);
  });
}
function read(n, k, method = k == null ? 'getAll' : 'get') {
  return new Promise((res, rej) => {
    let r = db
      .transaction(n)
      .objectStore(n)
      [method](...(k == null ? [] : [k]));
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
function write(ops) {
  if (!ops.length) return;
  return new Promise((res, rej) => {
    let t = db.transaction([...new Set(ops.map((x) => x[0]))], 'readwrite');
    for (let [n, k, v, cmd = 'put'] of ops) {
      let s = t.objectStore(n);
      if (cmd === 'clear') s.clear();
      else if (cmd === 'delete') s.delete(k);
      else s[cmd](v, k);
    }
    t.oncomplete = res;
    t.onabort = () => rej(t.error || Error('Storage write interrupted'));
  });
}
const put = (n, k, v) => write([[n, k, v]]),
  save = () => put('kv', 'settings', settings),
  log = async (title, detail, h = 0) => {
    let a = { title, detail, h, t: now(), id: crypto.randomUUID() };
    await put('actions', a.id, a);
    actions.unshift(a);
  };
function fresh() {
  let t = candles[60]?.at(-1)?.[0];
  return !!(t && lastSync >= now() - 150 && now() - t <= 150 && now() >= t);
}
function complete() {
  return H.every(
    (h) =>
      reports[h]?.version === O.VERSION &&
      reports[h].events.test.length &&
      reports[h].decision &&
      reports[h].metrics.chosen.n,
  );
}
// Keep only active audit ledgers in memory. Other studies open on demand.
function studyIndex(r) {
  return {
    id: r.id,
    version: r.version,
    finished: r.finished,
    plan: { h: r.plan.h, g: r.plan.g, last: r.plan.last },
    decision: r.decision,
    policy: { price: { name: r.policy.price.name }, risk: { name: r.policy.risk.name } },
    metrics: { candidate: r.metrics.candidate, baseline: r.metrics.baseline, chosen: r.metrics.chosen },
  };
}
async function readIndex(table) {
  const keys = await read(table, null, 'getAllKeys'),
    items = [];
  for (const k of keys) {
    let item = await read('kv', 'index:' + k);
    if (!item) {
      item = studyIndex(await read(table, k));
      await put('kv', 'index:' + k, item);
    }
    items.push(item);
  }
  return items.sort((a, b) => b.finished - a.finished);
}
async function hydrate(keepFeed = false) {
  settings = { ...settings, ...(await read('kv', 'settings')) };
  forecasts = (await read('forecasts')).sort((a, b) => b.created - a.created);
  outcomes = Object.fromEntries((await read('outcomes')).map((x) => [x.id, x]));
  versions = await readIndex('research');
  archive = await readIndex('backtests');
  actions = (await read('actions')).sort((a, b) => b.t - a.t);
  feeds = (await read('kv', 'feeds')) || {};
  for (let h of H) {
    let id = await read('kv', 'active' + h);
    reports[h] = id ? (reports[h]?.id === id ? reports[h] : await read('research', id)) : undefined;
  }
  for (let g of [60, 300, 900, 3600, 86400]) candles[g] = (await read('series', g)) || [];
  paused = !!(await read('kv', 'paused'));
  if (!keepFeed) lastSync = 0;
}
async function seed() {
  if (candles[86400].length && candles[900].length && candles[3600].length) return;
  const bin = Uint8Array.from(atob(historicalData), (x) => x.charCodeAt(0)),
    stream = new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip')),
    s = await new Response(stream).json();
  progress.stage = 'Validating candles';
  progress.detail = 'Coinbase BTC-USD · UTC';
  paintProgress();
  for (let [g, arr] of Object.entries(s.series)) {
    let a = new Map([...arr, ...candles[g]].filter((x) => O.valid(x, +g) && x[0] <= now()).map((x) => [x[0], x]));
    candles[g] = [...a.values()].sort((x, y) => x[0] - y[0]);
    await put('series', +g, candles[g]);
  }
  feeds.snapshot = { time: s.retrieved, label: 'Historical download', value: source };
  await put('kv', 'feeds', feeds);
}
async function getJSON(url, key, retries = 1) {
  let err;
  for (let i = 0; i <= retries; i++)
    try {
      let r = await fetch(url, {
        cache: 'no-store',
        credentials: 'omit',
        signal: AbortSignal.timeout(10000),
        headers: key ? { 'x-cg-demo-api-key': key } : {},
      });
      if (!r.ok) throw Error('HTTP ' + r.status);
      return await r.json();
    } catch (e) {
      err = e;
      if (i < retries) await wait(900 * 2 ** i);
    }
  throw err;
}
let nextRequest = 0;
async function page(g, first, last) {
  let at = Math.max(nextRequest, Date.now());
  nextRequest = at + 170;
  await wait(at - Date.now());
  let r = await getJSON(exchange + 'candles?granularity=' + g + '&start=' + (first - g) + '&end=' + last);
  if (!Array.isArray(r)) throw Error('Invalid market response');
  return r
    .map(([t, l, h, o, c, v]) => [t + g, o, h, l, c, v])
    .filter((x) => O.valid(x, g) && x[0] >= first && x[0] <= last && x[0] <= now());
}
async function updateSeries(g, full, range = null) {
  let end = Math.floor((now() - 4) / g) * g,
    keep = { 60: 1440, 300: 864, 900: 5376, 3600: 8760, 86400: settings.years * 365 }[g],
    start = end - (keep - 1) * g;
  if (range) {
    start = Math.max(g, Math.ceil((range.start - range.g + g) / g) * g);
    end = Math.min(end, Math.floor(range.end / g) * g);
  }
  let map = new Map(candles[g].map((a) => [a[0], a])),
    jobs = [],
    last = map.size ? candles[g].at(-1)[0] : 0;
  for (let t = full ? start : Math.max(start, last + g); t <= end; ) {
    if (map.has(t)) {
      t += g;
      continue;
    }
    let u = t;
    while (u + g <= end && !map.has(u + g) && u - t < 293 * g) u += g;
    jobs.push([t, u]);
    t = u + g;
  }
  let gained = 0;
  try {
    let done = 0;
    for (let [a, b] of jobs.reverse()) {
      if (range) {
        progress.detail = 'Coinbase · ' + ++done + ' / ' + jobs.length + ' missing ranges';
        paintProgress();
        while (paused) await wait(250);
      }
      let rows = await page(g, a, b);
      for (let row of rows) {
        map.set(row[0], row);
        gained++;
      }
    }
  } finally {
    if (gained) {
      candles[g] = [...map.values()].sort((x, y) => x[0] - y[0]);
      await put('series', g, candles[g]);
      feeds['s' + g] = { label: g + ' s candles', time: now(), value: gained + ' added' };
    }
  }
  if (!range && !gained && end > last) throw Error('Latest closed candle unavailable');
}
async function extras() {
  const calls = [
    [
      'book',
      'Coinbase ticker',
      exchange + 'ticker',
      (x) => ({
        time: Math.floor(Date.parse(x.time) / 1000),
        price: +x.price,
        bid: +x.bid,
        ask: +x.ask,
        volume: +x.volume,
      }),
    ],
    [
      'stats',
      'Coinbase 24h',
      exchange + 'stats',
      (x) => ({ time: now(), open: +x.open, low: +x.low, high: +x.high, volume: +x.volume }),
    ],
    [
      'perp',
      'Deribit perpetual',
      'https://www.deribit.com/api/v2/public/ticker?instrument_name=BTC-PERPETUAL',
      (x) => ({
        time: Math.floor(x.result.timestamp / 1000),
        funding: x.result.funding_8h,
        interestUSD_8hDelayed: x.result.open_interest,
        basis: x.result.mark_price - x.result.index_price,
      }),
    ],
    [
      'cap',
      'CoinGecko',
      'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum&vs_currencies=usd&include_market_cap=true&include_24hr_vol=true&include_24hr_change=true&include_last_updated_at=true',
      (x) => ({
        time: x.bitcoin.last_updated_at,
        marketCap: x.bitcoin.usd_market_cap,
        globalVolume: x.bitcoin.usd_24h_vol,
        ethChange: x.ethereum.usd_24h_change,
      }),
    ],
  ];
  await Promise.all(
    calls.map(async ([id, label, url, f]) => {
      try {
        let a = f(await getJSON(url, id === 'cap' ? sessionStorage.getItem('cg-demo') : null, 0));
        if (!Number.isFinite(a.time)) throw Error();
        feeds[id] = { label, ...a };
      } catch {
        feeds[id] = { ...feeds[id], label, error: true };
      }
    }),
  );
  await put('kv', 'feeds', feeds);
}
async function sync() {
  let full = now() - ((await read('kv', 'gapCheck')) || 0) > 86400;
  const t = now();
  marketError = '';
  let result = await Promise.allSettled([60, 900, 3600, 86400, 300].map((g) => updateSeries(g, full)));
  if (result[0].status === 'fulfilled' && candles[60].at(-1)?.[0] >= t - 150) {
    lastSync = now();
    await put('kv', 'last', lastSync);
  } else marketError = 'Coinbase minute close unavailable. Live forecasts paused.';
  if (full && result.every((x) => x.status === 'fulfilled')) await put('kv', 'gapCheck', now());
  await put('kv', 'feeds', feeds);
}
function series(g) {
  if (candles[g]) return candles[g];
  let src = { 1800: 900, 14400: 3600, 604800: 86400 }[g],
    a = [],
    buf = [],
    offset = g === 604800 ? 345600 : 0;
  for (let row of candles[src]) {
    if ((row[0] - src - offset) % g === 0) buf = [];
    buf.push(row);
    if ((row[0] - offset) % g === 0 && buf.length === g / src && row[0] - buf[0][0] === g - src)
      a.push([
        row[0],
        buf[0][1],
        Math.max(...buf.map((r) => r[2])),
        Math.min(...buf.map((r) => r[3])),
        row[4],
        O.avg(buf.map((r) => r[5])) * buf.length,
      ]);
  }
  return a;
}
async function notify(kind, body) {
  if (!settings.notify.includes(kind)) return;
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted')
    try {
      new Notification('ORACLE · ' + kind, { body });
    } catch {}
}
async function settle() {
  let due = forecasts.filter((f) => !outcomes[f.id] && f.target <= now() - 5),
    map = new Map(candles[60].map((a) => [a[0], a])),
    n = 0;
  let todo = [...new Set(due.map((a) => a.target).filter((t) => !map.has(t)))].sort((a, b) => a - b);
  for (let i = 0; i < todo.length; ) {
    let a = todo[i++],
      b = a;
    while (i < todo.length && todo[i] - a < 294 * 60) b = todo[i++];
    try {
      for (let row of await page(60, a, b)) map.set(row[0], row);
    } catch {
      continue;
    }
  }
  for (let f of due) {
    let row = map.get(f.target);
    if (!row || f.source !== source) continue;
    let e = {
      price: f.ref,
      actual: row[4],
      log: Math.log(row[4] / f.ref),
      y: row[4] / f.ref - 1,
      b: f.b,
      t: f.time,
      target: f.target,
    };
    let a = { id: f.id, source, checked: now(), row, e, score: O.grade(f.d, e) };
    await write([['outcomes', f.id, a, 'add']]);
    outcomes[f.id] = a;
    n++;
  }
  if (n && settings.notify.includes('Performance'))
    for (let h of H) {
      let s = disjoint(sample(h));
      if (s.length >= 40) {
        let a = s.slice(-40).map((x) => O.grade(x.d, x.e).ape),
          u = a.slice(0, 20),
          v = a.slice(20);
        if (Math.abs(O.avg(v) - O.avg(u)) > (2 * Math.hypot(O.sd(u), O.sd(v))) / Math.sqrt(19))
          await notify('Performance', h + 'h · Recent error changed over 40 observations.');
      }
    }
  if (n) await notify('Completed', n + ' forecasts scored using target-minute prices.');
}
function sample(h) {
  return forecasts
    .filter((f) => !f.fixed && f.h === h && outcomes[f.id])
    .map((f) => ({ d: f.d, e: outcomes[f.id].e, f }));
}
function disjoint(a) {
  let last = 0;
  return a
    .slice()
    .reverse()
    .filter(({ f }) => {
      if (f.time < last) return false;
      last = f.target;
      return true;
    });
}
function scaleFor(r) {
  let { risk } = r.policy;
  const signature = (p) => JSON.stringify([p.cs.map((c) => c.id), p.w, p.regimes]);
  let live = disjoint(
      sample(r.plan.h).filter(
        (x) => signature(x.f.policy.risk) === signature(risk) && x.f.time >= r.events.cal.at(-1).target,
      ),
    ),
    n = live.length;
  let residuals = live.map(({ f, e }) => (e.log - f.raw.m) / f.raw.s);
  return { n, scale: n < 20 ? risk.scale : O.calibrate([...risk.residuals, ...residuals.slice(-150)]) };
}
function policyId(h) {
  return reports[h]?.id;
}
function trainingRows(g, year = settings.years) {
  return candles[g].slice(-Math.floor({ 900: 56 * 96, 3600: 365 * 24, 86400: 365 * year }[g]));
}
async function runStudy(h, custom = null) {
  let ix = H.indexOf(h),
    g = custom?.g || G[ix],
    opt = custom?.opt || { ...settings, notify: [], fixed: [] },
    after = versions.filter((x) => x.plan.h === h).reduce((v, x) => Math.max(v, x.plan.last), 0);
  let key = custom ? 'lab' : String(h),
    saved = await read('checks', key),
    rows = custom ? series(g).filter((x) => x[0] >= custom.start && x[0] <= custom.end) : trainingRows(g);
  if (saved && !custom) {
    rows = saved.rows;
    opt = saved.plan.opt;
    g = saved.plan.g;
  }
  if (rows.length < 120) throw Error('Not enough observations at this interval.');
  if (!custom && !saved && after && opt.background) {
    // Rotate an extra grid coordinate only between fresh evaluations.
    opt.exploration = versions.filter((x) => x.plan.h === h).length % 5;
  }
  let plan =
    saved && !custom
      ? saved.plan
      : reviewPlan(
          rows,
          g,
          h,
          opt.threshold[ix],
          opt,
          custom ? 0 : after,
          custom ? null : reports[h]?.policy,
          custom,
        );
  plan.look = versions.filter((x) => x.plan.h === h).length + 1;
  if (rows.length * 1800 + opt.folds * opt.models * opt.trials * 60 * 80 > opt.memory * 1048576)
    throw Error('Research memory budget exceeded. Increase it or shorten the window.');
  let cache = saved && !custom ? saved.cache : {},
    start = Date.now(),
    lastCheck = start,
    recordCount = 0;
  let fkey = g + '-' + plan.first + '-' + plan.last + '-' + plan.count,
    checkpoint = () => put('checks', key, { rows, plan, cache });
  if (!custom && !saved) await checkpoint();
  async function hold() {
    if (Date.now() - start > opt.duration * 60000) {
      paused = true;
      await put('kv', 'paused', true);
      start = Date.now();
      progress.detail = 'Time budget reached';
      paintProgress();
    }
    if (paused) {
      await checkpoint();
      while (paused) await wait(250);
      start = Date.now();
    }
  }
  let r = await tournament(rows, plan, cache, {
    stage: async (stage, detail, done = 0, best, total = plan.total) => {
      Object.assign(progress, {
        stage,
        detail,
        h,
        done,
        best,
        total,
        guess: new Set(plan.cs.map((c) => c.k)).size * 3,
      });
      paintProgress();
      await hold();
      if (opt.cpu === 'Low') await wait(45);
    },
    record: async (k, v) => {
      recordCount++;
      if (recordCount % 4 === 0 || Date.now() - lastCheck > 800) {
        await checkpoint();
        lastCheck = Date.now();
      }
    },
    lock: async (detail) => {
      await checkpoint();
      await put('kv', 'lock' + key, { ...detail, cutoff: plan.last, locked: now() });
    },
    getFeatures: async () => {
      let a = await read('features', g);
      return a?.key === fkey ? a.F : null;
    },
    features: (F) => put('features', g, { key: fkey, F }),
  });
  r.id = crypto.randomUUID();
  r.source = source;
  r.data = {
    from: rows[0][0],
    to: rows.at(-1)[0],
    count: rows.length,
    g,
    downloaded: feeds['s' + g]?.time || feeds.snapshot?.time,
  };
  let ops = [
    [custom ? 'backtests' : 'research', r.id, r, 'add'],
    ['kv', 'index:' + r.id, studyIndex(r)],
    ['checks', key, null, 'delete'],
  ];
  if (!custom) ops.push(['kv', 'active' + h, r.id]);
  await write(ops);
  if (custom) {
    archive.unshift(studyIndex(r));
    return r;
  }
  versions.unshift(studyIndex(r));
  reports[h] = r;
  await log(
    'Evaluation complete',
    r.policy.price.name + ' / ' + r.policy.risk.name + ' · ' + r.metrics.chosen.n + ' test cases',
    h,
  );
  if (r.decision.price.selected === 'candidate' || r.decision.risk.selected === 'candidate')
    await notify('Promotion', h + 'h · New model selected');
}
function minNewPeriods(h) {
  const recent = versions.filter((x) => x.plan.h === h).slice(0, 3);
  return recent.length === 3 &&
    recent.every((x) => x.decision.price.selected !== 'candidate' && x.decision.risk.selected !== 'candidate')
    ? 32
    : 16;
}
async function improve(force = false) {
  for (let i = 0; i < 6; i++) {
    let h = H[i],
      r = reports[h],
      newest = versions.find((x) => x.plan.h === h),
      end = candles[G[i]].at(-1)?.[0];
    if (!r || (await read('checks', String(h)))) {
      await runStudy(h);
      continue;
    }
    if (!force && !settings.auto && !settings.background) continue;
    let gap = (end - newest.plan.last) / (3600 * h),
      elapsed = (Date.now() - newest.finished) / 3600000;
    if (gap >= minNewPeriods(h) && (force || elapsed >= settings.refresh[i])) {
      try {
        await runStudy(h);
      } catch (e) {
        await log('Review deferred', e.message, h);
      }
    }
  }
}

function nearest(hours) {
  return H.reduce((a, h) => (Math.abs(Math.log(h / hours)) < Math.abs(Math.log(a / hours)) ? h : a), H[0]);
}
async function issue(horizons, fixed = []) {
  if (!complete() || !fresh()) return 0;
  const [time, , , , ref] = candles[60].at(-1);
  let batch = [],
    preds = {};
  for (let target of [
    ...horizons.map((h) => ({ h, target: time + h * 3600, fixed: false })),
    ...fixed.filter((t) => t > time + 60).map((t) => ({ h: nearest((t - time) / 3600), target: t, fixed: true })),
  ]) {
    let { h, fixed } = target,
      r = reports[h],
      g = r.plan.g,
      rows = trainingRows(g, r.plan.opt.years).filter((a) => a[0] <= time),
      b = settings.threshold[H.indexOf(h)],
      id = [fixed ? 'target' : 'rolling', time, target.target].join('-');
    if (forecasts.some((x) => x.id === id) || time - rows.at(-1)[0] > g + 180) continue;
    let model;
    try {
      model = preds[h] ??= await project(rows, r);
    } catch (e) {
      marketError = h + 'h unavailable · ' + e.message;
      await log('Forecast deferred', e.message, h);
      continue;
    }
    let { signal, outs } = model,
      sc = scaleFor(r),
      duration = (target.target - time) / (3600 * h);
    let baseline = applyPolicy(r.policy, outs, b, signal.regime, 1);
    let raw = O.dist(baseline.m * duration, baseline.s * Math.sqrt(duration), b, baseline.point * duration);
    let d = O.dist(raw.m, raw.s * sc.scale, b, raw.point);
    let policy = Object.fromEntries(
      ['price', 'risk'].map((k) => {
        let v = r.policy[k];
        return [k, { ...v, w: v.regimes?.[signal.regime] || v.w }];
      }),
    );
    let f = {
      ...target,
      id,
      time,
      created: Date.now(),
      ref,
      b,
      raw,
      d,
      source,
      research: r.id,
      version: O.VERSION,
      policy,
      scale: sc,
      cutoff: rows.at(-1)[0],
      first: rows[0][0],
      g,
      signal,
      outs,
      context: { book: feeds.book, perp: feeds.perp, cap: feeds.cap },
      calibration: 'RMS-1',
      duration,
    };
    if (!fresh() || now() >= f.target) return 0;
    batch.push(f);
  }
  if (!batch.length) return 0;
  await write(batch.map((f) => ['forecasts', f.id, f, 'add']));
  for (let f of batch) {
    let prev = forecasts.find((x) => x.h === f.h && !x.fixed);
    if (prev && !f.fixed) {
      if (prev.signal.regime !== f.signal.regime) notify('Regime', f.h + 'h · ' + f.signal.regime);
      if (f.d.s > prev.d.s * 1.15) notify('Uncertainty', f.h + 'h · Estimated volatility rose over 15%');
      if (Math.max(...f.d.p) * 100 >= settings.prob && Math.max(...prev.d.p) * 100 < settings.prob)
        notify('Probability', f.h + 'h · Crossed ' + settings.prob + '%');
      if (settings.barrier && (prev.ref - settings.barrier) * (ref - settings.barrier) <= 0 && prev.ref !== ref)
        notify('Price', 'Bitcoin crossed $' + settings.barrier);
    }
  }
  forecasts.unshift(...batch);
  notify('Forecast', batch.length + ' predictions recorded');
  return batch.length;
}
async function togglePause() {
  paused = !paused;
  await put('kv', 'paused', paused);
  paintProgress();
}
async function cycle(reason = 'manual', custom = null) {
  if (lock) return;
  lock = true;
  running = Date.now();
  progress = {
    custom: !!custom,
    stage: 'Downloading historical data',
    detail: 'Coinbase Exchange',
    h: 0,
    done: 0,
    total: 0,
    prior: versions.length,
  };
  paintProgress();
  let t0 = now();
  let task = async () => {
    try {
      await hydrate(!!custom);
      ready = true;
      await seed();
      if (!complete()) paintProgress();
      if (!custom) {
        await sync();
        extras()
          .then(() => {
            if (!lock && ['Data', 'Overview'].includes(view)) render();
          })
          .catch(() => {});
        await settle();
        let prev = versions.length;
        await improve(reason === 'review');
        if (!complete()) throw Error('Evaluation gate closed. Six complete research records are required.');
        if (reason === 'review' && prev === versions.length)
          toast('No eligible new test period. Current champions retained.');
        if (now() - t0 > 60 || (now() - candles[60].at(-1)[0] >= 65 && fresh())) await sync();
        let n =
          reason === 'idle'
            ? 0
            : await issue(reason === 'timer' ? settings.horizons : reason === 'fixed' ? [] : H, settings.fixed);
        if (reason === 'manual')
          toast(
            n
              ? n + ' forecasts saved'
              : fresh()
                ? 'This market minute is already recorded or a training series is stale.'
                : 'Waiting for a fresh Coinbase minute close.',
          );
      } else {
        const src = { 1800: 900, 14400: 3600, 604800: 86400 }[custom.g] || custom.g;
        const needed = Math.max(210, Math.ceil(((custom.h * 3600) / custom.g) * 85));
        const rangeBars = () => series(custom.g).filter((x) => x[0] >= custom.start && x[0] <= custom.end);
        const available = rangeBars();
        if (
          available.length < needed ||
          custom.start + 2 * custom.g < available[0]?.[0] ||
          Math.min(custom.end, now()) > available.at(-1)?.[0] + 2 * custom.g
        ) {
          try {
            await updateSeries(src, true, custom);
            await put('kv', 'feeds', feeds);
          } catch (e) {
            if (available.length < needed)
              throw Error('Coinbase history unavailable for this interval. Try a cached range.');
          }
        }
        if (rangeBars().length < needed)
          throw Error('Not enough observed candles. Choose a longer period or a different interval.');
        let r = await runStudy(custom.h, custom);
        chosenTest = r.id;
        toast('Walk-forward study saved');
      }
    } catch (e) {
      console.error(e);
      if (!custom) marketError = e.message;
      toast(e.message);
      if (db) await log('Run interrupted', e.message).catch(() => {});
    }
  };
  try {
    if (navigator.locks) await navigator.locks.request('oracle-v1', task);
    else await task();
  } finally {
    lock = false;
    running = 0;
    render();
    sizeInfo();
  }
}
async function backup() {
  if (lock) return toast('Wait for the study to finish before exporting a backup.');
  let data = { product: 'ORACLE', version: 1, created: now(), tables: {} };
  for (let n of stores) {
    let keys = await read(n, null, 'getAllKeys'),
      vals = await read(n);
    data.tables[n] = keys.map((k, i) => [k, vals[i]]);
  }
  download('ORACLE-backup.json', JSON.stringify(data));
}
async function restore(file) {
  if (!file || lock) return;
  try {
    let data = JSON.parse(await file.text());
    if (data.product !== 'ORACLE' || data.version !== 1 || !stores.every((k) => Array.isArray(data.tables[k])))
      throw Error('Unrecognized backup');
    if (JSON.stringify(data).match(/[<>]|(?:javascript:|__proto__)/i)) throw Error('Unsafe backup data');
    const uuid = /^[a-f0-9-]{36}$/i;
    for (const [id, r] of [...data.tables.research, ...data.tables.backtests])
      if (!uuid.test(id) || r.id !== id || !H.includes(r.plan.h)) throw Error('Invalid study identifier');
    for (let [id, r] of data.tables.research)
      if (r.id !== id || r.version !== O.VERSION || !r.events.test.length || r.source !== source)
        throw Error('Invalid research record');
    for (let [id, f] of data.tables.forecasts)
      if (f.id !== id || f.source !== source || !H.includes(f.h) || !f.d?.p?.every(Number.isFinite))
        throw Error('Invalid forecast');
    let ops = [];
    for (let n of stores) {
      let keys = new Set(await read(n, null, 'getAllKeys'));
      for (let [k, v] of data.tables[n]) {
        if (n === 'kv' && String(k).startsWith('index:')) continue;
        if (n === 'series') {
          let m = new Map((candles[k] || []).map((a) => [a[0], a]));
          for (let a of v) if (O.valid(a, k) && a[0] <= now() && !m.has(a[0])) m.set(a[0], a);
          ops.push([n, k, [...m.values()].sort((a, b) => a[0] - b[0])]);
          continue;
        }
        if (n === 'kv' && k === 'settings') {
          v.notify = [];
          ops.push([n, k, v]);
          continue;
        }
        if (!keys.has(k)) ops.push([n, k, v, 'add']);
      }
    }
    await write(ops);
    location.reload();
  } catch (e) {
    toast('Restore failed · ' + e.message);
  }
}
