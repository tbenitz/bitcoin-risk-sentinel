'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  vm = require('node:vm'),
  zlib = require('node:zlib');
const O = require('../oracle-core.js')(),
  read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8'),
  data = JSON.parse(zlib.gunzipSync(Buffer.from(read('coinbase-history.js').split("'")[1], 'base64'))).series;
const opt = { models: 22, trials: 2, folds: 4, refit: 2, metric: 'brier', margin: 0.5, gpu: false };
function harness() {
  let ctx = vm.createContext({
    setTimeout,
    clearTimeout,
    console,
    atob,
    crypto,
    Blob,
    URL,
    structuredClone,
    TextEncoder,
    performance,
  });
  vm.runInContext(['oracle-core.js', 'research.js', 'store.js'].map(read).join('\n'), ctx);
  vm.runInContext(
    `workerCall=()=>{
   let scope={};self=scope;let post;postMessage=v=>post(v);researchWorker();
   const ask=q=>new Promise((ok,no)=>{post=v=>v.error?no(Error(v.error)):ok(v.out);scope.onmessage({data:q})});ask.stop=()=>{};return ask
 }`,
    ctx,
  );
  return ctx;
}
test('bundled source candles are real-format, sorted and unique, including reported gaps', () => {
  for (let [g, r] of Object.entries(data))
    assert.ok(r.every((a, i) => O.valid(a, +g) && (!i || a[0] > r[i - 1][0])));
  assert.ok(data[86400].length >= 3600);
  assert.ok(data[3600].length >= 8700);
  assert.ok(data[900].length > 5000);
  assert.ok(!O.valid([60, 12, 5, 6, 10, 2], 60));
});
test('all six splits are disjoint, embargo overlapping target intervals and reserve new data', () => {
  for (let [i, h] of O.H.entries()) {
    let g = O.G[i],
      rows = data[g],
      F = O.prepare(rows, g),
      stages = O.origins(rows, F, g, h, O.B[i], opt);
    assert.ok(stages.test.length >= 16);
    let ev = Object.values(stages).flat();
    ev.forEach((e, j) => {
      assert.equal(e.target - e.t, h * 3600);
      if (j) assert.ok(ev[j - 1].target <= e.t);
      assert.ok(F.X[e.i]);
    });
    let next = O.origins(rows, F, g, h, O.B[i], opt, stages.test[0].t);
    assert.ok(next.test.every((e) => e.t >= stages.test[0].t));
    assert.ok(next.cal.at(-1).target <= next.test[0].t);
  }
});
test('every model is invariant to changing all future candles after the origin', async () => {
  const rows = data[86400],
    i = 1200,
    F = O.prepare(rows, 86400),
    end = rows.slice(0, i + 1),
    limited = O.prepare(end, 86400);
  for (let c of O.configs(opt)) {
    let first = await O.evaluate(rows, 86400, F, 7, [{ i }], c, opt),
      second = await O.evaluate(end, 86400, limited, 7, [{ i }], c, opt);
    assert.deepEqual(first, second, c.name);
    assert.ok(first.predictions.flat().every(Number.isFinite));
    assert.ok(first.predictions[0][1] > 0);
  }
});
test('full monthly tournament locks inputs, resumes from checkpoints and traces actual held-out loss', async () => {
  let ctx = harness(),
    a = data[86400];
  let log = [],
    calls = 0;
  let cfg = { ...opt, models: 15, trials: 2 },
    cache = {},
    plan = ctx.reviewPlan(a, 86400, 720, 8, cfg, 0, null),
    hook = {
      getFeatures: () => null,
      features: () => {},
      record: (k) => {
        log.push(k);
        calls++;
      },
      stage: () => {},
      lock: () => log.push('locked'),
    };
  let r = await ctx.tournament(a, plan, cache, hook);
  assert.ok(log.indexOf('locked') < log.findIndex((x) => x.startsWith('test:')));
  assert.equal(calls, r.plan.total);
  assert.ok(r.events.training.at(-1).target <= r.events.tune[0].t);
  assert.equal(r.cache['tune:0-0'].training.metrics.n, r.events.training.length);
  let replay = await ctx.tournament(a, plan, cache, hook);
  assert.equal(calls, r.plan.total);
  assert.ok(r.events.training.at(-1).target <= r.events.tune[0].t);
  assert.equal(r.cache['tune:0-0'].training.metrics.n, r.events.training.length);
  assert.deepEqual(r.decision, replay.decision);
  for (let p of [r.policy.price, r.policy.risk, r.candidate.price, r.candidate.risk]) {
    assert.ok(p.w.every((x) => x >= 0));
    assert.ok(Math.abs(p.w.reduce((a, b) => a + b, 0) - 1) < 1e-9);
  }
  assert.equal(r.metrics.candidate.n, r.events.test.length);
  let actual = O.avg(
    r.events.test.map((e, i) => Math.abs(e.actual - e.price * Math.exp(r.test.candidate[i].point)) / e.actual),
  );
  assert.ok(Math.abs(actual - r.metrics.candidate.mape) < 1e-10);
});
test('calibration, uncertainty, constrained evidence and seeded scenarios', () => {
  for (let b of O.B) {
    let d = O.dist(0.02, 0.11, b);
    assert.ok(Math.abs(d.p.reduce((s, e) => s + e) - 1) < 1e-9);
    assert.ok(d.p.every((x) => x >= 0 && x <= 1));
    assert.ok(d.bands[0][0] > d.bands[2][0]);
    assert.deepEqual(O.simulate(d, 100, 103, 98, 1000, 9), O.simulate(d, 100, 103, 98, 1000, 9));
  }
  assert.equal(O.calibrate([3, 3]), 1);
  assert.ok(O.calibrate(Array(25).fill(1.5)) > 1);
  for (let n of [1, 10, 40]) assert.equal(O.testGain(Array(n).fill(0.04), Array(n).fill(0.04), 0).pass, false);
  assert.equal(O.testGain(Array(12).fill(0.01), Array(12).fill(0.02), 0).pass, false);
});
test('publication requires all six saved studies and a fresh reference', async () => {
  let ctx = harness();
  assert.equal(await ctx.issue(O.H), 0);
  vm.runInContext(
    'reports=Object.fromEntries(H.map(h=>[h,{version:O.VERSION,events:{test:[1]},decision:{},metrics:{chosen:{n:1}}}]));lastSync=0',
    ctx,
  );
  assert.equal(await ctx.issue(O.H), 0);
});
test('settlement uses only exact historical minute closes, never a newer price or another exchange', async () => {
  let ctx = harness(),
    rows = data[60],
    target = rows[80][0],
    ref = rows[20][4];
  ctx.rows = rows;
  ctx.target = target;
  ctx.ref = ref;
  vm.runInContext(
    `candles[60]=[rows[80],rows.at(-1)];let f={id:'a',h:1,source,ref,time:target-3600,target,d:O.dist(0,.01,.25),b:.25};forecasts=[Object.freeze(f),{...f,id:'b',target:target+60},{...f,id:'c',source:'other'}];page=async()=>[];write=async ops=>{if(ops[0][3]!=='add')throw Error('non-append')};`,
    ctx,
  );
  await ctx.settle();
  await ctx.settle();
  assert.equal(vm.runInContext('outcomes.a.e.actual', ctx), rows[80][4]);
  assert.equal(vm.runInContext('Object.keys(outcomes).length', ctx), 1);
  assert.equal(vm.runInContext('f.ref', ctx), ref);
});
test('all application scripts parse and legacy shared links stay accessible', () => {
  for (let s of ['oracle-core.js', 'research.js', 'store.js', 'chart.js', 'oracle.js'])
    assert.doesNotThrow(() => new vm.Script(read(s)));
  assert.match(read('index.html'), /classic.html/);
  assert.match(read('classic.html'), /forecast-core.js/);
});

test('historical research preserves the last market check but cannot renew an expired quote', async () => {
  let ctx = harness();
  ctx.snapshot = data[60];
  vm.runInContext(
    `lastSync=now(); read=async (table,key)=>table==='series'&&key===60?snapshot:table==='kv'?undefined:[];`,
    ctx,
  );
  const stamp = vm.runInContext('lastSync', ctx);
  await ctx.hydrate(true);
  assert.equal(vm.runInContext('lastSync', ctx), stamp);
  assert.equal(vm.runInContext('fresh()', ctx), false);
  await ctx.hydrate(false);
  assert.equal(vm.runInContext('lastSync', ctx), 0);
});
test('idle exploration rotates bounded variants while retaining a stable benchmark', () => {
  let a = O.configs(opt),
    b = O.configs({ ...opt, exploration: 2 });
  assert.equal(a.length, b.length);
  assert.deepEqual(a[0], b[0]);
  assert.notEqual(a[2].id, b[2].id);
  assert.equal(new Set(b.map((c) => c.id)).size, b.length);
});
test('research history loads only the selected audit and keeps older records accessible', async () => {
  let ctx = harness();
  vm.runInContext(
    `let dbMap={
   research:{old:{id:'old',plan:{h:1},policy:{price:{},risk:{}},metrics:{},cache:{}},recent:{id:'recent',plan:{h:1},policy:{price:{},risk:{}},metrics:{},cache:{}}},
   kv:{active1:'recent'}};
 read=async(n,k,cmd)=>cmd==='getAllKeys'?Object.keys(dbMap[n]||{}):k!=null?dbMap[n]?.[k]:[];
 write=async ops=>{for(let [n,k,v] of ops)dbMap[n][k]=v};`,
    ctx,
  );
  await ctx.hydrate();
  assert.equal(vm.runInContext('versions.length', ctx), 2);
  assert.equal(vm.runInContext('reports[1].id', ctx), 'recent');
  assert.equal(vm.runInContext('versions.some(v=>v.cache)', ctx), false);
  assert.equal(vm.runInContext('dbMap.research.old.id', ctx), 'old');
});
