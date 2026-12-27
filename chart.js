'use strict';
let chartType = 'line',
  chartScale = 'USD',
  chartDays = 1,
  overlay = false,
  chartState,
  observer;
function bindChart(canvas, arr, f, opts = {}) {
  if (!canvas || !arr?.length) return;
  let ctx = canvas.getContext('2d'),
    tip = canvas.nextElementSibling;
  let w = 0,
    height = 0,
    drag = null,
    cursor = null;
  let t = f?.time || arr.at(-1)[0],
    target = f?.target || t,
    ref = f?.ref || arr.at(-1)[4],
    span = opts.span || Math.max(3600, (target - t) * 2.25),
    start = t - span,
    end = f ? target + span * 0.02 : t;
  const reset = () => {
    start = t - span;
    end = f ? target + span * 0.02 : t;
  };
  function draw() {
    let r = canvas.getBoundingClientRect();
    w = r.width;
    height = r.height;
    if (!w || !height) return;
    let k = settings.graphics === 'High' ? Math.max(1.6, Math.min(2.5, devicePixelRatio)) : 1;
    canvas.width = Math.round(w * k);
    canvas.height = Math.round(height * k);
    ctx.scale(k, k);
    let top = 23,
      bottom = height - 30,
      left = 7,
      right = w - (w < 480 ? 56 : 76),
      x = (a) => left + ((a - start) / (end - start)) * (right - left),
      fmt = (v) =>
        chartScale === 'Return'
          ? ((v / ref - 1) * 100).toFixed(1) + '%'
          : '$' + Math.round(v).toLocaleString('en-US'),
      project = (v) => (chartScale === 'Log' ? Math.log(v) : v),
      inverse = (v) => (chartScale === 'Log' ? Math.exp(v) : v);
    let line = (points, color, size = 1, dash = []) => {
      if (!points.length) return;
      ctx.beginPath();
      ctx.setLineDash(dash);
      ctx.strokeStyle = color;
      ctx.lineWidth = size;
      points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
      ctx.setLineDash([]);
    };
    let label = (s, a, b, col = '#9199ae', align = 'center', font = '12px Arial') => {
      ctx.font = font;
      ctx.textAlign = align;
      ctx.textBaseline = 'middle';
      ctx.fillStyle = col;
      ctx.fillText(s, a, b);
    };
    let dot = (a, b, r, c) => {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(a, b, r, 0, Math.PI * 2);
      ctx.fill();
    };
    let bars = arr.filter((e) => e[0] >= start && e[0] <= Math.min(t, end)),
      prices = bars.flatMap((e) => (chartType === 'line' ? [e[4]] : [e[2], e[3]]));
    if (f) {
      prices.push(ref, ...f.d.bands[2].map((v) => ref * Math.exp(v)));
      if (opts.actual) prices.push(opts.actual);
      if (overlay) prices.push(...Object.values(f.outs).map((a) => ref * Math.exp(a[0])));
    }
    if (!prices.length) return;
    let lo = project(Math.min(...prices)),
      hi = project(Math.max(...prices)),
      pad = (hi - lo) * 0.09 || 0.001;
    lo -= pad;
    hi += pad;
    let y = (v) => bottom - ((bottom - top) * (project(v) - lo)) / (hi - lo);
    let ticks = height > 280 ? 5 : 4;
    for (let i = 0; i <= ticks; i++) {
      let v = inverse(lo + ((hi - lo) * i) / ticks),
        a = y(v);
      line(
        [
          [left, a],
          [right, a],
        ],
        '#2b2e3b',
        0.85,
        [3, 4],
      );
      label(fmt(v), w - 4, a, '#949caf', 'right', '11.5px Arial');
    }
    let n = w > 660 ? 6 : w > 470 ? 5 : 4;
    for (let i = 0; i < n; i++) {
      let u = start + ((end - start) * i) / (n - 1),
        s = new Date(u * 1000),
        str =
          end - start > 3 * 86400
            ? s.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
            : s.toLocaleTimeString('en-US', {
                hour: 'numeric',
                minute: end - start < 72000 ? '2-digit' : undefined,
              });
      label(
        str,
        x(u),
        height - 10,
        '#949caf',
        i === 0 ? 'left' : i === n - 1 ? 'right' : 'center',
        '11.5px Arial',
      );
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, 0, right - left, bottom + 1);
    ctx.clip();
    if (f) {
      let q = x(t),
        a = x(target);
      ctx.fillStyle = '#a48bff08';
      ctx.fillRect(q, top, a - q, bottom - top);
      line(
        [
          [q, top],
          [q, bottom],
        ],
        '#a7a6bf99',
        1,
        [4, 4],
      );
      const path = (m, z = 0) =>
        Array.from({ length: 65 }, (_, i) => [
          q + ((a - q) * i) / 64,
          y(ref * Math.exp((m * i) / 64 + z * f.d.s * Math.sqrt(i / 64))),
        ]);
      for (let j = 2; j >= 0; j--) {
        let upper = path(f.d.m, O.Z[j]),
          lower = path(f.d.m, -O.Z[j]),
          p = upper.concat(lower.reverse());
        ctx.beginPath();
        p.forEach(([a, b]) => ctx.lineTo(a, b));
        ctx.closePath();
        ctx.fillStyle = ['#a98bff47', '#a486ff32', '#977aff22'][j];
        ctx.fill();
        line(upper, '#b699ff50', 0.75);
        line(lower, '#b699ff50', 0.75);
      }
      if (overlay) Object.values(f.outs).forEach((a) => line(path(a[0]), '#b9c7f966', 1));
      line(path(f.d.point), '#c8b6ff', 2.1, [6, 4]);
      dot(a, y(ref * Math.exp(f.d.point)), 4, '#cbb8ff');
      if (opts.actual) {
        let p = arr.filter((c) => c[0] >= t && c[0] <= target).map((r) => [x(r[0]), y(r[4])]);
        line(p, '#4bdfbf', 1.6);
        dot(a, y(opts.actual), 4, '#4bdfbf');
      }
      if (a - q > 94) label('FORECAST', q + 10, 12, '#b29df8', 'left', '600 10px Arial');
    }
    let points = bars.map((c) => [x(c[0]), y(c[4])]);
    if (f && t <= end) points.push([x(t), y(ref)]);
    if (chartType === 'line' || opts.simple) {
      if (points.length) {
        let grad = ctx.createLinearGradient(0, top, 0, bottom);
        grad.addColorStop(0, '#ffaa3938');
        grad.addColorStop(1, '#ffaa3900');
        ctx.beginPath();
        ctx.moveTo(points[0][0], bottom);
        points.forEach((a) => ctx.lineTo(...a));
        ctx.lineTo(points.at(-1)[0], bottom);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.lineJoin = 'round';
        line(points, '#ffb151', 1.8);
      }
    } else {
      let width = O.clip((x(arr[1]?.[0]) - x(arr[0][0])) * 0.76, 1, 15);
      for (let [u, o, h, l, c] of bars) {
        let a = x(u),
          color = c >= o ? '#4dd7b0' : '#fa798c';
        line(
          [
            [a, y(l)],
            [a, y(h)],
          ],
          color,
        );
        ctx.fillStyle = color;
        ctx.fillRect(a - width / 2, Math.min(y(c), y(o)), width, Math.max(1, Math.abs(y(c) - y(o))));
      }
    }
    if (opts.markers)
      for (let a of opts.markers) {
        if (a.time >= start && a.time <= end) dot(x(a.time), y(a.ref), 3, '#bca5ff');
      }
    dot(x(t), y(ref), 8, '#ffa83833');
    dot(x(t), y(ref), 4, '#ffb14c');
    dot(x(t), y(ref), 1.7, 'white');
    ctx.restore();
    if (f && target <= end) {
      let yp = y(ref * Math.exp(f.d.point)),
        s = fmt(ref * Math.exp(f.d.point));
      ctx.fillStyle = '#b5a0ff';
      ctx.beginPath();
      ctx.roundRect(right + 2, yp - 10, w - right - 2, 21, 5);
      ctx.fill();
      label(s, (w + right) / 2 + 1, yp + 1, '#191429', 'center', 'bold 11px Arial');
    }
    if (cursor && tip && cursor.x <= right && cursor.y < bottom) {
      let u = start + ((end - start) * (cursor.x - left)) / (right - left),
        r = bars.reduce((p, v) => (!p || Math.abs(v[0] - u) < Math.abs(p[0] - u) ? v : p), null);
      let future = f && u > t,
        v = O.clip((u - t) / (target - t), 0, 1),
        at = future ? Math.round(u) : r?.[0],
        px = future ? ref * Math.exp(f.d.point * v) : r?.[4];
      if (px) {
        let ax = x(at),
          ay = y(px);
        line(
          [
            [ax, top],
            [ax, bottom],
          ],
          '#858aa7',
          1,
          [3, 3],
        );
        line(
          [
            [left, ay],
            [right, ay],
          ],
          '#858aa7',
          1,
          [3, 3],
        );
        dot(ax, ay, 4, '#fff');
        tip.hidden = false;
        tip.style.left = Math.min(w - 158, Math.max(0, ax + 14 > right - 130 ? ax - 151 : ax + 14)) + 'px';
        tip.style.top = Math.max(0, ay - 76) + 'px';
        tip.innerHTML =
          '<small>' +
          date(at) +
          '</small><br><b>' +
          usd(px) +
          '</b>' +
          (future
            ? '<br>80% · ' +
              [1, -1]
                .reverse()
                .map((a) => usd(ref * Math.exp(f.d.m * v + 1.28155 * a * f.d.s * Math.sqrt(v)), 0))
                .join(' – ')
            : '<br>Volume ' + num(r[5], 1) + ' BTC');
      }
    } else if (tip) tip.hidden = true;
  }
  canvas.onpointermove = (e) => {
    let r = canvas.getBoundingClientRect();
    if (drag) {
      let diff = ((e.clientX - drag.x) * (end - start)) / (w - 80);
      start = drag.start - diff;
      end = drag.end - diff;
      if (start < t - span * 30 || end < arr[0][0] || start >= t) reset();
    }
    cursor = { x: e.clientX - r.left, y: e.clientY - r.top };
    draw();
  };
  canvas.onpointerdown = (e) => {
    drag = { x: e.clientX, start, end };
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointerup = canvas.onpointercancel = () => (drag = null);
  canvas.onpointerleave = () => {
    cursor = null;
    draw();
  };
  canvas.onwheel = (e) => {
    e.preventDefault();
    let a = O.clip(e.offsetX / (w - 70), 0, 1),
      diff = (end - start) * (e.deltaY > 0 ? 0.2 : -0.18);
    if (end - start + diff < 600 || end - start + diff > span * 30) return;
    start -= diff * a;
    end += diff * (1 - a);
    if (start >= t || end < arr[0][0]) reset();
    draw();
  };
  canvas.ondblclick = () => {
    reset();
    draw();
  };
  observer?.disconnect();
  observer = new ResizeObserver(draw);
  observer.observe(canvas);
  draw();
}
