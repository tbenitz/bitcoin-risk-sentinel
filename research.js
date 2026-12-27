'use strict';
function researchWorker() {
  const O = Oracle();
  let rows, F, g, L, opt, stages;
  self.onmessage = async ({ data: q }) => {
    try {
      let out;
      if (q.type === 'prepare') {
        rows = q.rows;
        g = q.g;
        L = (q.h * 3600) / g;
        opt = q.opt;
        F = q.cache || O.prepare(rows, g);
        stages = q.live ? { live: [{ i: rows.length - 1 }] } : O.origins(rows, F, g, q.h, q.b, opt, q.after);
        out = { stages, cache: q.cache ? null : F, signal: F.signals.at(-1) };
      } else if (q.type === 'candidate') {
        let a = await O.evaluate(rows, g, F, L, stages[q.phase], q.c, opt, q.scenario);
        out = { ...a, metrics: q.phase === 'live' ? null : O.metrics(O.makeRows(a.predictions, stages[q.phase])) };
        if (q.phase === 'tune' && stages.training?.length) {
          const diag = await O.evaluate(rows, g, F, L, stages.training, q.c, opt);
          out.training = {
            predictions: diag.predictions,
            metrics: O.metrics(O.makeRows(diag.predictions, stages.training)),
          };
        }
      } else if (q.type === 'mix') {
        out = O.combine(q.blend, stages.blend, q.cal, stages.cal, opt);
      } else if (q.type === 'simulate') out = O.simulate(...q.args);
      postMessage({ out });
    } catch (e) {
      postMessage({ error: e.message });
    }
  };
}
function workerCall() {
  let url = URL.createObjectURL(
      new Blob(["'use strict';", Oracle.toString(), ';(', researchWorker.toString(), ')()'], {
        type: 'text/javascript',
      }),
    ),
    w = new Worker(url);
  URL.revokeObjectURL(url);
  let ask = (q) =>
    new Promise((resolve, reject) => {
      w.onmessage = ({ data }) => (data.error ? reject(Error(data.error)) : resolve(data.out));
      w.onerror = (e) => reject(Error(e.message));
      w.postMessage(q);
    });
  ask.stop = () => w.terminate();
  return ask;
}
function outputFor(part, pred, regime) {
  let w = part.regimes?.[regime] || part.w;
  return O.mix(
    part.cs.map((c) => pred[c.id]),
    w,
  );
}
function applyPolicy(policy, pred, b, regime, scale = policy.risk.scale) {
  let [m, s] = outputFor(policy.risk, pred, regime),
    [point] = outputFor(policy.price, pred, regime);
  return O.dist(m, s * scale, b, point);
}
function ingredients(policy) {
  return [...new Map([...policy.price.cs, ...policy.risk.cs].map((c) => [c.id, c])).values()];
}
function trimPolicy(a, cs, extra = {}) {
  let used = cs.map((c, i) => i).filter((i) => a.w[i] > 0 || Object.values(a.regimes || {}).some((w) => w[i] > 0));
  let regimes = Object.fromEntries(Object.entries(a.regimes || {}).map(([k, w]) => [k, used.map((i) => w[i])]));
  return { name: a.name, regimes, w: used.map((i) => a.w[i]), cs: used.map((i) => cs[i]), ...extra };
}
function reviewPlan(rows, g, h, b, opt, after, prior, custom) {
  const cs = O.configs(opt).filter((c) => !custom?.ids || custom.ids.includes(c.k) || !c.k);
  const total = cs.length;
  return {
    h,
    b,
    g,
    opt,
    after,
    prior,
    cs,
    total,
    first: rows[0][0],
    last: rows.at(-1)[0],
    count: rows.length,
    custom: !!custom,
  };
}
async function tournament(rows, plan, cache, hook) {
  let { g, h, b, opt, cs, after, prior, total } = plan,
    ask = workerCall();
  try {
    await hook.stage('Calculating features', 'Closed candles');
    let prep = await ask({ type: 'prepare', rows, g, h, b, opt, after, cache: await hook.getFeatures() });
    if (prep.cache) await hook.features(prep.cache);
    let E = prep.stages;
    await hook.stage('Preparing training windows', 'Non-overlapping targets');
    let done = 0,
      best,
      selected = [];
    async function test(c, phase) {
      let key = phase + ':' + c.id,
        entry = cache[key];
      if (!entry) {
        await hook.stage(
          phase === 'tune'
            ? c.group
            : phase === 'blend'
              ? 'Constructing ensembles'
              : phase === 'cal'
                ? 'Calibrating probabilities'
                : 'Final evaluation',
          c.name + ' · ' + (c.j + 1),
          done,
          best,
          total,
        );
        let a = await ask({ type: 'candidate', phase, c });
        entry = cache[key] = { ...a, phase, c };
        await hook.record(key, entry);
      }
      done++;
      if (phase === 'tune' && (!best || best.metrics.mape > entry.metrics.mape)) best = entry;
      return entry;
    }
    for (let c of cs) await test(c, 'tune');
    await hook.stage('Optimizing parameters', 'Validation only', done, best, total);
    for (let k of new Set(cs.map((c) => c.k))) {
      let list = cs.filter((c) => c.k === k),
        top = (key) =>
          list.slice().sort((a, b) => cache['tune:' + a.id].metrics[key] - cache['tune:' + b.id].metrics[key])[0];
      selected.push(top('mape'));
      let prob = top(opt.metric === 'interval' ? 'quantile' : 'brier');
      if (prob !== selected.at(-1)) selected.push(prob);
    }
    let held = [...new Map([...selected, ...(prior ? ingredients(prior) : [])].map((c) => [c.id, c])).values()];
    total = cs.length + selected.length * 2 + held.length;
    for (let phase of ['blend', 'cal']) for (let c of selected) await test(c, phase);
    let arrays = (phase) => selected.map((c) => cache[phase + ':' + c.id].predictions),
      cal = arrays('cal');
    let mix = await ask({ type: 'mix', blend: arrays('blend'), cal });
    let baselineResiduals = E.cal.map((e, i) => e.log / cal[0][i][1]);
    let base = {
      price: { name: 'No change', cs: [cs[0]], w: [1] },
      risk: {
        name: 'Random walk',
        cs: [cs[0]],
        w: [1],
        scale: O.calibrate(baselineResiduals),
        residuals: baselineResiduals,
      },
    };
    let candidate = {
      price: trimPolicy(mix.price, selected),
      risk: trimPolicy(mix.risk, selected, { scale: mix.scale, residuals: mix.residuals }),
    };
    // Lock selections before reading the untouched final targets.
    await hook.lock({ candidate, base, held, selected, mix });
    for (let c of held) await test(c, 'test');
    let predict = (p) =>
      E.test.map((e, i) =>
        applyPolicy(
          p,
          Object.fromEntries(held.map((c) => [c.id, cache['test:' + c.id].predictions[i]])),
          b,
          e.regime,
        ),
      );
    let trial = predict(candidate),
      ref = predict(base),
      previous = prior ? predict(prior) : null;
    let decision = O.decide(E.test, trial, ref, previous, opt, plan.look);
    let source = { candidate, baseline: base, incumbent: prior };
    let policy = { price: source[decision.price.selected].price, risk: source[decision.risk.selected].risk };
    let score = (a) => O.metrics(a.map((d, i) => ({ d, e: E.test[i] })));
    await hook.stage('Saving research results', 'Audit trail', done, best, total);
    return {
      plan: { ...plan, total },
      events: E,
      selected,
      held,
      mix,
      base,
      candidate,
      decision,
      policy,
      cache,
      version: O.VERSION,
      finished: Date.now(),
      metrics: {
        baseline: score(ref),
        candidate: score(trial),
        incumbent: previous && score(previous),
        chosen: score(predict(policy)),
      },
      test: { candidate: trial, baseline: ref, incumbent: previous, chosen: predict(policy) },
    };
  } finally {
    ask.stop();
  }
}
async function project(rows, r, scenario) {
  let { g, h, b, opt } = r.plan,
    ask = workerCall(),
    outs = {},
    models = [...new Map([...r.held, ...ingredients(r.policy)].map((c) => [c.id, c])).values()];
  try {
    let { signal } = await ask({ type: 'prepare', rows, g, h, b, opt, live: true });
    for (let c of models)
      outs[c.id] = (await ask({ type: 'candidate', phase: 'live', c, scenario })).predictions[0];
    return { outs, signal };
  } finally {
    ask.stop();
  }
}
