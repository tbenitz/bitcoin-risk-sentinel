'use strict';
function Oracle() {
  const H = [1, 24, 72, 120, 168, 720],
    G = [900, 3600, 86400, 86400, 86400, 86400],
    B = [0.25, 1, 2, 3, 4, 8],
    VERSION = 'ORC-1.0';
  const names = [
    'No change',
    'Mean return',
    'Median return',
    'Local drift',
    'Exponential smoothing',
    'Holt trend',
    'AR(1)',
    'ARIMA(0,1,1)',
    'EWMA risk',
    'GARCH(1,1)',
    'Regime states',
    'Linear',
    'Ridge',
    'Elastic net',
    'Logistic',
    'Neighbors',
    'Volatility ridge',
    'Random forest',
    'Boosted trees',
    'Quantile',
    'Linear SVR',
    'Tanh network',
  ];
  const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length,
    clip = (x, l = -4, h = 4) => Math.min(h, Math.max(l, x)),
    sq = (x) => x * x,
    norm = (a) => {
      let s = a.reduce((m, n) => m + n, 0);
      return a.map((x) => x / s);
    },
    idx = (p) => p.indexOf(Math.max(...p)),
    cat = (y, b) => (y > b / 100 ? 0 : y < -b / 100 ? 2 : 1);
  function sd(a) {
    let m = avg(a);
    return Math.sqrt(avg(a.map((x) => sq(x - m))));
  }
  function quant(a, q = 0.5) {
    let t = (a.length - 1) * q,
      i = Math.floor(t);
    return a[i] + (a[Math.ceil(t)] - a[i]) * (t - i);
  }
  function rng(n) {
    return () => (n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296;
  }
  function C(z) {
    let x = Math.abs(z),
      t = 1 / (1 + 0.2316419 * x),
      p =
        0.3989422804014327 *
        Math.exp(-0.5 * x * x) *
        t *
        (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    return z >= 0 ? 1 - p : p;
  }
  const Z = [0.67448975, 1.281551566, 1.959963985];
  function dist(m, s, b, point = m) {
    s = Math.max(1e-7, s);
    let up = C((m - Math.log1p(b / 100)) / s),
      down = C((Math.log1p(-b / 100) - m) / s);
    return {
      m,
      s,
      point,
      p: norm([up, Math.max(0, 1 - up - down), down]),
      above: C(m / s),
      bands: Z.map((z) => [m - z * s, m + z * s]),
    };
  }
  function grade(d, e) {
    let r = Math.expm1(d.point),
      delta = e.price * (r - e.y),
      err = Math.abs(delta),
      a = cat(e.y, e.b),
      pred = idx(d.p),
      hit = d.bands.map(([l, u]) => +(e.log >= l && e.log <= u)),
      width = [],
      is = [],
      pin = [];
    d.bands.forEach(([l, u], i) => {
      let w = Math.exp(u) - Math.exp(l),
        p = [0.5, 0.2, 0.05][i],
        out = Math.max(0, Math.expm1(l) - e.y, e.y - Math.expm1(u));
      width.push(w);
      is.push(w + (2 * out) / p);
      pin.push(((w * p) / 2 + out) / 2);
    });
    let brier = d.p.reduce((s, x, i) => s + sq(x - +(i === a)), 0),
      ll = -Math.log(Math.max(1e-12, d.p[a])),
      ape = err / (e.price * (1 + e.y));
    return {
      delta,
      err,
      ape,
      re: r - e.y,
      a,
      pred,
      hit,
      width,
      is,
      pin,
      brier,
      ll,
      ok: +(a === pred),
      upB: sq(d.above - +(e.y > 0)),
      meanErr: sq(Math.expm1(d.m + 0.5 * d.s * d.s) - e.y),
      loss: ape + avg(pin),
    };
  }
  function metrics(rows) {
    if (!rows.length) return { n: 0 };
    let s = rows.map(({ d, e }) => grade(d, e)),
      mean = (k) => avg(s.map((a) => a[k])),
      mat = [0, 1, 2].map((k) => [0, 1, 2].map((j) => s.filter((x) => x.a === k && x.pred === j).length)),
      recall = mat.map((r, i) => r[i] / (r.reduce((a, b) => a + b, 0) || NaN)),
      precision = mat.map((r, i) => r[i] / (mat.reduce((a, b) => a + b[i], 0) || NaN));
    let bins = Array.from({ length: 10 }, () => [0, 0, 0]);
    rows.forEach(({ d }, i) =>
      d.p.forEach((v, k) => {
        let z = bins[Math.min(9, Math.floor(v * 10))];
        z[0]++;
        z[1] += v;
        z[2] += +(s[i].a === k);
      }),
    );
    let out = {
      n: s.length,
      quantile: avg(s.map((a) => avg(a.pin))),
      mae: mean('err'),
      bias: mean('re'),
      mape: mean('ape'),
      rmse: Math.sqrt(avg(s.map((a) => sq(a.err)))),
      median: quant(s.map((x) => x.err).sort((a, b) => a - b)),
      accuracy: mean('ok'),
      balanced: recall.every(Number.isFinite) ? avg(recall) : null,
      recall,
      precision,
      mat,
      brier: mean('brier'),
      logloss: mean('ll'),
      bins,
      ece: bins.reduce((a, b) => a + Math.abs(b[1] - b[2]), 0) / (3 * s.length),
      aboveBrier: mean('upB'),
      meanMSE: mean('meanErr'),
      loss: mean('loss'),
    };
    for (let k of ['hit', 'width', 'is', 'pin']) out[k] = Z.map((_, j) => avg(s.map((a) => a[k][j])));
    return out;
  }
  let wasm, buf;
  try {
    wasm = new WebAssembly.Instance(
      new WebAssembly.Module(
        Uint8Array.from(
          atob(
            'AGFzbQEAAAABBgFgAX8BfAMCAQAFAwEAAQcNAgNzc3EAAANtZW0CAAosASoBAnwCQANAIABFDQEgAEEBayIAQQN0KwMAIgEgAaIgAqAhAgwACwsgAgs=',
          ),
          (c) => c.charCodeAt(0),
        ),
      ),
    ).exports;
    buf = new Float64Array(wasm.mem.buffer);
  } catch {}
  function rms(a) {
    if (!buf || a.length > buf.length) return Math.sqrt(avg(a.map(sq)));
    buf.set(a);
    return Math.sqrt(wasm.ssq(a.length) / a.length);
  }
  function valid(a, g) {
    return (
      Array.isArray(a) &&
      a.length === 6 &&
      a.every(Number.isFinite) &&
      a[0] > 0 &&
      a[0] % g === 0 &&
      a[3] > 0 &&
      a[5] >= 0 &&
      a[2] >= Math.max(a[1], a[4]) &&
      a[3] <= Math.min(a[1], a[4])
    );
  }
  function prepare(rows, g) {
    let X = [],
      last = 0,
      run = 0,
      ret = [],
      signals = [],
      prices = [],
      vols = [],
      ema = 0,
      fast = 0,
      slow = 0,
      mac = 0,
      obv = 0,
      risk = 0;
    for (let i = 0; i < rows.length; i++) {
      let [t, o, h, l, p, v] = rows[i];
      run = t - last === g ? run + 1 : 1;
      last = t;
      let r = run > 1 ? Math.log(p / prices[i - 1]) : 0;
      ret.push(r);
      prices.push(p);
      vols.push(v);
      if (run === 1) {
        ema = fast = slow = p;
        mac = risk = obv = 0;
      }
      ema += ((p - ema) * 2) / 21;
      fast += ((p - fast) * 2) / 13;
      slow += ((p - slow) * 2) / 27;
      mac += 0.2 * (fast - slow - mac);
      obv += Math.sign(r) * v;
      risk = 0.94 * risk + 0.06 * r * r;
      if (run < 41) {
        X.push(null);
        signals.push(null);
        continue;
      }
      const move = (n) => Math.log(p / prices[i - n]),
        recent = ret.slice(i - 19, i + 1),
        lag = ret.slice(i - 39, i - 19),
        sig = rms(recent) || 1e-6,
        arr = prices.slice(i - 19, i + 1),
        sma = avg(arr),
        spread = sd(arr),
        rv = v / (avg(vols.slice(i - 19, i + 1)) || 1),
        high = Math.max(...arr),
        low = Math.min(...arr),
        mom = move(20) / (sig * Math.sqrt(20)),
        ratio = sig / (rms(lag) || sig);
      let gains = 0,
        loss = 0,
        atr = 0,
        pos = 0,
        neg = 0,
        hi = 0,
        lo = Infinity,
        vp = 0,
        vt = 0,
        dmP = 0,
        dmM = 0,
        tp = [];
      for (let j = i - 13; j <= i; j++) {
        let [, o, h, l, c, v] = rows[j],
          prev = rows[j - 1],
          m = c - prev[4],
          typ = (h + l + c) / 3,
          w = typ * v;
        gains += Math.max(0, m);
        loss += Math.max(0, -m);
        atr += Math.max(h - l, Math.abs(h - prev[4]), Math.abs(l - prev[4])) / 14;
        let a = h - prev[2],
          b = prev[3] - l;
        if (a > b && a > 0) dmP += a;
        if (b > a && b > 0) dmM += b;
        hi = Math.max(hi, h);
        lo = Math.min(lo, l);
        vp += w;
        vt += v;
        tp.push(typ);
        if (typ > (prev[2] + prev[3] + prev[4]) / 3) pos += w;
        else neg += w;
      }
      const rsi = gains + loss ? (100 * gains) / (gains + loss) : 50,
        regime =
          mom < -2
            ? 'Correction'
            : ratio > 1.6
              ? 'High volatility'
              : ratio < 0.62
                ? 'Low volatility'
                : mom > 1
                  ? 'Uptrend'
                  : mom < -1
                    ? 'Downtrend'
                    : 'Sideways',
        dx = (100 * Math.abs(dmP - dmM)) / (dmP + dmM || 1),
        tpAvg = avg(tp);
      let z = {
        regime,
        rsi,
        dx,
        sma,
        ema,
        macd: fast - slow,
        signal: mac,
        atr,
        sigma: sig,
        ewma: Math.sqrt(risk),
        ratio,
        rv,
        mom,
        obv,
        vwap: vp / (vt || 1),
        roc: Math.expm1(move(10)) * 100,
        drawdown: p / high - 1,
        bollHigh: sma + 2 * spread,
        bollLow: sma - 2 * spread,
        keltnerHigh: ema + 2 * atr,
        keltnerLow: ema - 2 * atr,
        stoch: (100 * (p - lo)) / (hi - lo || 1),
        mfi: (100 * pos) / (pos + neg || 1),
        cci: (tp.at(-1) - tpAvg) / (0.015 * avg(tp.map((x) => Math.abs(x - tpAvg))) || 1),
        vroc: v / (vols[i - 10] || 1) - 1,
      };
      signals.push(z);
      X.push(
        [
          r / sig,
          move(4) / (2 * sig),
          mom,
          (r - ret[i - 1]) / sig,
          Math.log(ratio),
          Math.log(rv || 0.01),
          (rsi - 50) / 25,
          (fast - slow - mac) / (p * sig),
          (p - sma) / (spread || 1),
          (p - ema) / (p * sig * 3),
          z.drawdown / (sig * 4),
          z.dx / 40,
        ].map((x) => clip(x)),
      );
    }
    return { X, signals, ret, prices };
  }
  const subsets = [
    [0, 1, 2, 4],
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    [0, 1, 2, 4, 6, 8, 10],
    [1, 4, 5, 7, 9, 11],
  ];
  function configs(opt) {
    let list = [],
      limit = Math.min(names.length, opt.models),
      trials = opt.trials;
    for (let k = 0; k < limit; k++)
      for (let trial = 0; trial < (k === 0 ? 1 : trials); trial++) {
        const j = trial === 0 ? 0 : 1 + ((trial - 1 + (opt.exploration || 0)) % 5);
        let group = k < 4 ? 'Baselines' : k < 11 ? 'Statistical' : 'Machine learning';
        let window = opt.window || [180, 540, 320, 900, 1200, 420][j % 6],
          look = [12, 36, 24, 60, 18, 40][j % 6],
          lambda = [0.03, 0.2, 0.08, 0.4, 0.15, 0.01][j % 6],
          features = subsets[opt.feature >= 0 ? opt.feature : j % 4];
        list.push({
          id: k + '-' + j + (k >= 11 ? '-r' + (opt.refit || 1) : ''),
          k,
          j,
          refit: opt.refit || 1,
          name: names[k],
          group,
          window,
          look,
          lambda,
          features,
          depth: 2 + (j % 3),
          trees: 5 + j * 2,
          rate: 0.09 + 0.035 * j,
          units: 8 + j * 4,
        });
      }
    return list;
  }
  function dot(a, b) {
    let s = 0;
    for (let i = 0; i < a.length; i++) s += a[i] * b[i];
    return s;
  }
  function solve(X, Y, lambda) {
    let p = X[0].length,
      A = Array.from({ length: p }, () => new Float64Array(p + 1));
    for (let i = 0; i < X.length; i++) {
      let x = X[i];
      for (let j = 0; j < p; j++) {
        for (let k = j; k < p; k++) A[j][k] += x[j] * x[k];
        A[j][p] += x[j] * Y[i];
      }
    }
    for (let j = 0; j < p; j++) {
      for (let k = 0; k < j; k++) A[j][k] = A[k][j];
      A[j][j] += 1e-8 + (j ? lambda * Y.length : 0);
    }
    for (let j = 0; j < p; j++) {
      let den = A[j][j];
      for (let k = j; k <= p; k++) A[j][k] /= den;
      for (let l = 0; l < p; l++)
        if (l !== j) {
          let r = A[l][j];
          for (let k = j; k <= p; k++) A[l][k] -= A[j][k] * r;
        }
    }
    return A.map((a) => a[p]);
  }
  function train(X, Y, k, c) {
    let p = X[0].length,
      n = Y.length;
    if ([11, 12, 16, 21].includes(k)) {
      let w = solve(X, Y, k === 11 ? 0 : c.lambda);
      return (x) => dot(x, w);
    }
    if (k === 15)
      return (x) => {
        let ids = X.map((a, i) => [a.reduce((s, b, j) => s + sq(b - x[j]), 0), i]).sort((a, b) => a[0] - b[0]);
        return avg(ids.slice(0, Math.ceil(Math.sqrt(n)) + c.j * 3).map((a) => Y[a[1]]));
      };
    if (k === 17 || k === 18) {
      let trees = [],
        R = rng(811 + c.j),
        res = Y.slice(),
        bias = k === 17 ? 0 : avg(Y);
      if (k === 18) res = res.map((y) => y - bias);
      function grow(ids, d) {
        let mu = ids.reduce((s, i) => s + res[i], 0) / ids.length;
        if (d === 0 || ids.length < 12) return () => mu;
        let best = -1,
          u = 0,
          v = 0;
        for (let a = 1; a <= (k === 17 ? Math.ceil(Math.sqrt(p)) : p - 1); a++) {
          let j = k === 17 ? 1 + Math.floor(R() * (p - 1)) : a;
          for (let h = 0; h < 3; h++) {
            let cut = X[ids[Math.floor(R() * ids.length)]][j],
              l = 0,
              sum = 0;
            for (let i of ids)
              if (X[i][j] < cut) {
                l++;
                sum += res[i];
              }
            if (l < 4 || l > ids.length - 4) continue;
            let val = sq(sum - l * mu) / (l * (ids.length - l));
            if (val > best) {
              u = j;
              v = cut;
              best = val;
            }
          }
        }
        if (best <= 0) return () => mu;
        let left = grow(
            ids.filter((i) => X[i][u] < v),
            d - 1,
          ),
          right = grow(
            ids.filter((i) => X[i][u] >= v),
            d - 1,
          );
        return (x) => (x[u] < v ? left(x) : right(x));
      }
      for (let i = 0; i < c.trees; i++) {
        let tree = grow(
          Y.map((_, j) => (k === 17 ? Math.floor(R() * n) : j)),
          c.depth,
        );
        trees.push(tree);
        if (k === 18) for (let j = 0; j < n; j++) res[j] -= c.rate * tree(X[j]);
      }
      return (x) => bias + trees.reduce((a, f) => a + f(x), 0) * (k === 17 ? 1 / c.trees : c.rate);
    }
    let w = new Float64Array(p),
      grad = new Float64Array(p);
    for (let epoch = 0; epoch < 22; epoch++) {
      grad.fill(0);
      for (let i = 0; i < n; i++) {
        let z = dot(w, X[i]),
          d = z - Y[i],
          a =
            k === 14
              ? 1 / (1 + Math.exp(-z)) - +(Y[i] > 0)
              : k === 19
                ? Math.sign(d) * 0.5
                : k === 20
                  ? Math.abs(d) > 0.1
                    ? Math.sign(d)
                    : 0
                  : d;
        for (let j = 0; j < p; j++) grad[j] += a * X[i][j];
      }
      for (let j = 0; j < p; j++) {
        w[j] -= 0.07 * (grad[j] / n + (j ? w[j] * c.lambda : 0));
        if (k === 13 && j) w[j] = Math.sign(w[j]) * Math.max(0, Math.abs(w[j]) - 0.02 * c.lambda);
      }
    }
    return (x) => dot(w, x) * (k === 14 ? 0.62 : 1);
  }
  // Single hidden layer with fixed seeded projections and a learned regularized readout.
  async function hidden(F, c, gpu) {
    let R = rng(4972 + c.j),
      W = Array.from({ length: c.units }, () => Array.from({ length: 13 }, () => R() * 1.4 - 0.7)),
      A = F.X.map((x) => [1, ...(x || new Array(12).fill(0)).map((v, i) => (c.features.includes(i) ? v : 0))]);
    if (gpu && globalThis.navigator?.gpu)
      try {
        const adapter = await navigator.gpu.requestAdapter(),
          dev = await adapter.requestDevice();
        try {
          const create = (size, usage) => dev.createBuffer({ size, usage }),
            data = (a) => {
              let b = new Float32Array(a.flat()),
                v = create(b.byteLength, 136);
              dev.queue.writeBuffer(v, 0, b);
              return v;
            };
          let count = A.length * c.units,
            src = data(A),
            w = data(W),
            out = create(count * 4, 132),
            read = create(count * 4, 9);
          let module = dev.createShaderModule({
            code:
              '@group(0) @binding(0) var<storage,read> x: array<f32>; @group(0) @binding(1) var<storage,read> w: array<f32>; @group(0) @binding(2) var<storage,read_write> y: array<f32>; @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3<u32>){let i=id.x; if(i>=arrayLength(&y)){return;} var z=0.0;for(var j=0u;j<13u;j++){z+=x[(i/' +
              c.units +
              'u)*13u+j]*w[(i%' +
              c.units +
              'u)*13u+j];} y[i]=tanh(z);}',
          });
          let pipe = await dev.createComputePipelineAsync({
              layout: 'auto',
              compute: { module, entryPoint: 'main' },
            }),
            enc = dev.createCommandEncoder(),
            pass = enc.beginComputePass();
          pass.setPipeline(pipe);
          pass.setBindGroup(
            0,
            dev.createBindGroup({
              layout: pipe.getBindGroupLayout(0),
              entries: [src, w, out].map((buffer, binding) => ({ binding, resource: { buffer } })),
            }),
          );
          pass.dispatchWorkgroups(Math.ceil(count / 64));
          pass.end();
          enc.copyBufferToBuffer(out, 0, read, 0, count * 4);
          dev.queue.submit([enc.finish()]);
          await read.mapAsync(1);
          let y = new Float32Array(read.getMappedRange());
          if (!y.every(Number.isFinite) || !y.some((a) => a !== 0)) throw Error('GPU unavailable');
          return { backend: 'WebGPU', x: A.map((_, i) => [1, ...y.subarray(i * c.units, (i + 1) * c.units)]) };
        } finally {
          dev.destroy();
        }
      } catch {}
    return { backend: 'CPU', x: A.map((x) => [1, ...W.map((w) => Math.tanh(dot(w, x)))]) };
  }

  function origins(rows, F, g, h, b, opt, after = 0) {
    let L = (h * 3600) / g;
    if (L < 1 || !Number.isInteger(L)) throw Error('Interval must divide the forecast horizon.');
    let valid = [],
      newer = [],
      min = Math.max(120, L + 72, Math.ceil(rows.length * 0.25));
    for (let i = rows.length - 1 - L; i >= min; ) {
      if (F.X[i] && rows[i + L][0] - rows[i][0] === L * g) {
        let y = rows[i + L][4] / rows[i][4] - 1,
          e = {
            i,
            t: rows[i][0],
            target: rows[i + L][0],
            price: rows[i][4],
            actual: rows[i + L][4],
            y,
            log: Math.log1p(y),
            b,
            regime: F.signals[i].regime,
          };
        if (after && e.t >= after) newer.push(e);
        else if (!after || e.target <= after) valid.push(e);
        i -= L;
      } else i--;
    }
    let take = (a, n) =>
      a.length <= n ? a : Array.from({ length: n }, (_, j) => a[Math.round((j * (a.length - 1)) / (n - 1))]);
    let n = Math.min(valid.length, opt.folds * 60),
      m = after ? n : Math.floor(n * 0.76),
      a = Math.floor(m * 0.38),
      c = Math.floor(m * 0.72);
    let r = take(valid.reverse(), n),
      out = {
        tune: r.slice(0, a),
        blend: r.slice(a, c),
        cal: r.slice(c, m),
        test: after ? take(newer.reverse(), opt.folds * 60) : r.slice(m),
      };
    if (Math.min(...Object.values(out).map((x) => x.length)) < 12)
      throw Error('Insufficient non-overlapping history. Expand the date range or wait for 12 fresh targets.');
    // Diagnostic origins inside the training prefix never enter model selection.
    const training = [];
    for (let i = out.tune[0].i - L; i >= Math.max(170, L + 100) && training.length < 12; ) {
      if (F.X[i] && rows[i + L][0] - rows[i][0] === L * g) {
        const price = rows[i][4],
          actual = rows[i + L][4],
          y = actual / price - 1;
        training.unshift({
          i,
          t: rows[i][0],
          target: rows[i + L][0],
          price,
          actual,
          y,
          log: Math.log1p(y),
          b,
          regime: F.signals[i].regime,
        });
        i -= L;
      } else i--;
    }
    return training.length ? { training, ...out } : out;
  }
  async function evaluate(rows, g, F, L, events, c, opt, scenario) {
    let { k, look, window, features } = c,
      z = F.signals,
      P = F.prices,
      T = F.ret;
    let net = k === 21 ? await hidden(F, c, opt.gpu) : null,
      model,
      fitAt = -Infinity;
    let x = (j) => (net ? net.x[j] : [1, ...features.map((v) => F.X[j][v])]);
    let predictions = events.map(({ i }, step) => {
      let start = Math.max(1, i - Math.max(window, L + 40) + 1),
        returns = [],
        tr = [],
        s = z[i],
        root = Math.sqrt(L);
      if (!s) throw Error('Recent candle gap. Need 41 consecutive closed bars.');
      for (let j = start; j <= i; j++) {
        if (rows[j][0] - rows[j - 1][0] === g) returns.push(T[j]);
        if (j >= L && F.X[j - L] && rows[j][0] - rows[j - L][0] === g * L) tr.push(j - L);
      }
      if (tr.length < 25) throw Error('Not enough complete training labels');
      let response = (j) => Math.log(P[j + L] / P[j]),
        long = Math.max(1e-6, rms(returns)),
        sigma = long * root,
        m = 0,
        alpha = 2 / (look + 1),
        short = returns.slice(-look);
      if (k === 1) m = avg(returns) * L;
      if (k === 2) m = quant(tr.map(response).sort((a, b) => a - b));
      if (k === 3) m = avg(short) * L;
      if (k === 4) m = returns.reduce((a, r) => a + alpha * (r - a), 0) * L;
      if (k === 5) {
        let level = 0,
          slope = 0;
        for (let r of returns) {
          let u = level;
          level = alpha * r + (1 - alpha) * (level + slope);
          slope = 0.3 * (level - u) + 0.7 * slope;
        }
        m = L * level + (slope * L * (L + 1)) / 2;
      }
      if (k === 6) {
        let a = 0,
          b = 0;
        for (let j = Math.max(start + 1, 2); j <= i; j++)
          if (rows[j][0] - rows[j - 2][0] === 2 * g) {
            a += T[j] * T[j - 1];
            b += sq(T[j - 1]);
          }
        let phi = clip(a / (b || 1), -0.98, 0.98);
        m = (T[i] * phi * (1 - phi ** L)) / (1 - phi);
      }
      if (k === 7) {
        let best = Infinity;
        for (let theta of [-0.6, -0.3, -0.1, 0, 0.1, 0.3, 0.6]) {
          let a = 0,
            v = 0;
          for (let r of returns) {
            a = r - theta * a;
            v += a * a;
          }
          if (v < best) {
            best = v;
            m = theta * a;
          }
        }
      }
      if (k === 8 || k === 9) {
        let a = k === 8 ? alpha : 0.06 + 0.01 * c.j,
          b = k === 8 ? 1 - a : 0.9 - 0.01 * c.j,
          v = long * long;
        for (let r of returns) v = (1 - a - b) * long * long + a * r * r + b * v;
        sigma = Math.sqrt(Math.max(1e-12, v * L));
      }
      if (k === 10) {
        let ys = tr.filter((j) => z[j].regime === s.regime).map(response);
        if (ys.length >= 12) {
          m = avg(ys);
          sigma = sd(ys);
        }
      }
      if (k >= 11) {
        if (!model || step - fitAt >= (c.refit || opt.refit || 1)) {
          let X = tr.map(x),
            Y = tr.map((j) => response(j) / (k === 16 ? Math.max(1e-6, z[j].sigma * root) : 1));
          model = train(X, Y, k, c);
          fitAt = step;
        }
        let input = x(i);
        if (scenario && !net) {
          input = input.slice();
          for (let j = 0; j < features.length; j++) {
            if (features[j] === 5) input[j + 1] += Math.log(scenario.volume);
            if (features[j] === 2) input[j + 1] += scenario.momentum;
          }
        }
        if (k === 16) sigma = s.sigma * root;
        m = model(input) * (k === 16 ? Math.max(1e-6, sigma) : 1);
      }
      sigma = clip(sigma, 1e-6, 1.5);
      m = clip(m, -2 * sigma, 2 * sigma);
      if (!Number.isFinite(m + sigma)) throw Error('Non-finite output from ' + c.name);
      return [m, sigma];
    });
    return { predictions, backend: net?.backend || (wasm ? 'WASM + CPU' : 'CPU') };
  }
  const makeRows = (arr, events) => events.map((e, i) => ({ e, d: dist(...arr[i], e.b) }));
  function pickWeights(pool, events, loss) {
    let p = pool.length,
      err = pool.map((r) => r.map((a, i) => loss(a, events[i]))),
      best = err.map(avg),
      order = best.map((_, i) => i).sort((a, b) => best[a] - best[b]),
      short = [];
    // Group near-duplicate predictions before averaging.
    for (let j of order) {
      if (short.length >= 6) break;
      if (
        short.every(
          (l) =>
            rms(pool[j].map((a, i) => Math.hypot(a[0] - pool[l][i][0], a[1] - pool[l][i][1]) / (a[1] || 1))) >
            0.025,
        )
      )
        short.push(j);
    }
    let recent = err.map((a) => avg(a.map((v, i) => v * 2 ** (3 * (i / a.length - 1))))),
      ones = pool.map((_, j) => +(j === order[0])),
      weight = (f) => norm(pool.map((_, j) => (short.includes(j) ? f(j) : 0)));
    let ws = [
      ['Best single', ones],
      ['Equal', weight(() => 1)],
      ['Inverse loss', weight((j) => 1 / (best[j] + 1e-9))],
      ['Recent', weight((j) => 1 / (recent[j] + 1e-9))],
    ];
    let stack = ws[2][1].slice(),
      evalW = (w) =>
        avg(
          events.map((e, i) =>
            loss(
              mix(
                pool.map((a) => a[i]),
                w,
              ),
              e,
            ),
          ),
        );
    let val = evalW(stack);
    for (let step = 0; step < 12; step++) {
      let gain = val,
        next = stack;
      for (let j of short) {
        let w = stack.map((v, k) => 0.85 * v + 0.15 * +(k === j));
        if (w[j] > 0.7) continue;
        let cost = evalW(w);
        if (cost < gain) {
          gain = cost;
          next = w;
        }
      }
      if (gain === val) break;
      stack = next;
      val = gain;
    }
    ws.push(['Constrained stack', stack]);
    // Regime weights are estimated on the blend segment alone, with a pooled prior.
    let regimes = {};
    for (let regime of new Set(events.map((e) => e.regime))) {
      let ids = events.map((e, i) => i).filter((i) => events[i].regime === regime);
      if (ids.length < 16) continue;
      let local = weight((j) => 1 / (avg(ids.map((i) => err[j][i])) + 1e-9));
      regimes[regime] = stack.map((v, j) => (v * 24 + ids.length * local[j]) / (24 + ids.length));
    }
    let choices = ws.map(([name, w]) => ({ name, w, cost: evalW(w) })).sort((a, b) => a.cost - b.cost);
    if (Object.keys(regimes).length)
      choices.push({
        name: 'Regime-aware',
        w: stack,
        regimes,
        cost: avg(
          events.map((e, i) =>
            loss(
              mix(
                pool.map((a) => a[i]),
                regimes[e.regime] || stack,
              ),
              e,
            ),
          ),
        ),
      });
    choices.sort((a, b) => a.cost - b.cost);
    return { ...choices[0], choices };
  }
  function mix(a, w) {
    let m = 0,
      s = 0;
    for (let j = 0; j < w.length; j++) {
      m += a[j][0] * w[j];
      s += (sq(a[j][1]) + sq(a[j][0])) * w[j];
    }
    return [m, Math.sqrt(Math.max(1e-12, s - m * m))];
  }
  function predict(config, outs, b, scale = 1) {
    let p = mix(outs, config.price.w),
      [m, s] = mix(outs, config.risk.w);
    return dist(m, s * scale, b, p[0]);
  }
  function combine(pool, events, cal, calEvents, opts) {
    let price = pickWeights(pool, events, (a, e) => Math.abs(Math.expm1(a[0]) - e.y) / (1 + e.y)),
      risk = pickWeights(pool, events, (a, e) => {
        let z = grade(dist(...a, e.b), e);
        return opts.metric === 'interval' ? avg(z.pin) : z.brier;
      });
    let residuals = calEvents.map((e, i) => {
      let [m, s] = mix(
        cal.map((a) => a[i]),
        risk.regimes?.[e.regime] || risk.w,
      );
      return (e.log - m) / s;
    });
    let scale = calibrate(residuals);
    return { price, risk, scale, residuals, n: residuals.length, metric: opts.metric };
  }
  function calibrate(res) {
    return res.length < 20 ? 1 : Math.sqrt((res.reduce((a, x) => a + sq(x), 0) + 10) / (res.length + 10));
  }
  function testGain(a, b, min, looks = 1) {
    let d = b.map((x, i) => x - a[i]),
      se = sd(d) / Math.sqrt(d.length - 1),
      gain = avg(d),
      relative = gain / (avg(b) || 1),
      limit = Math.sqrt(2 * Math.log((4 * looks * (looks + 1)) / 0.05));
    return {
      n: a.length,
      gain,
      relative,
      se,
      limit,
      pass: a.length >= 16 && relative >= min / 100 && gain > limit * se,
    };
  }
  function decide(events, challenger, base, champ, opt, look = 1) {
    const results = {};
    for (let task of ['price', 'risk']) {
      const losses = (a) =>
        a.map((d, i) => {
          let z = grade(d, events[i]);
          return task === 'price' ? z.ape : opt.metric === 'interval' ? avg(z.pin) : z.brier;
        });
      let x = losses(challenger),
        vsBase = testGain(x, losses(base), opt.margin, look),
        vsChamp = champ ? testGain(x, losses(champ), opt.margin, look) : null;
      let fallback = champ ? testGain(losses(base), losses(champ), opt.margin, look) : null;
      let selected =
        vsBase.pass && (!vsChamp || vsChamp.pass)
          ? 'candidate'
          : champ && !fallback.pass
            ? 'incumbent'
            : 'baseline';
      results[task] = { vsBase, vsChamp, fallback, selected };
    }
    return results;
  }
  function simulate(d, price, target, second, n, seed, steps = 48) {
    let R = rng(seed),
      above = 0,
      inside = 0,
      touch = 0;
    for (let i = 0; i < n; i++) {
      let v = 0,
        hit = false;
      for (let j = 0; j < steps; j++) {
        v +=
          d.m / steps + (d.s / Math.sqrt(steps)) * Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(6.283185307 * R());
        if (target >= price ? v >= Math.log(target / price) : v <= Math.log(target / price)) hit = true;
      }
      above += +(price * Math.exp(v) > target);
      inside += +(
        price * Math.exp(v) >= Math.min(target, second) && price * Math.exp(v) <= Math.max(target, second)
      );
      touch += +hit;
    }
    return { above: above / n, inside: inside / n, touch: touch / n };
  }
  return {
    VERSION,
    H,
    G,
    B,
    names,
    avg,
    sd,
    idx,
    norm,
    cat,
    clip,
    C,
    Z,
    dist,
    grade,
    metrics,
    valid,
    prepare,
    configs,
    origins,
    evaluate,
    makeRows,
    mix,
    predict,
    combine,
    decide,
    simulate,
    calibrate,
    testGain,
  };
}
if (typeof module !== 'undefined') module.exports = Oracle;
