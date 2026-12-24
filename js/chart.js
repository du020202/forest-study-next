/* 차트: 선(SVG)과 가로 막대(HTML). 한 차트에 축 하나, 시리즈 하나만 그린다. */
(function () {
  'use strict';
  var U = window.StudyUtil, I = window.StudyInsight;
  function text(s) { return U.esc(s); }
  function geo(s, w, h) {
    var v = s.points.map(function (p) { return p.value; }), lo = 0, hi = 100, step = 25, L = 36, R = 18, T = 24, B = 26;
    if (s.unit === 'ge') { lo = Math.floor(Math.min.apply(null, v)); hi = Math.max(lo + 2, Math.ceil(Math.max.apply(null, v))); step = Math.ceil((hi - lo) / 5); }
    var t = s.points.map(function (p) { return +U.parseDate(p.when); }), a = t[0], z = t[t.length - 1];
    var ticks = []; for (var y = lo; y <= hi; y += step) ticks.push(y);
    return { L: L, R: R, T: T, B: B, ticks: ticks, x: t.map(function (n, i) { return L + 8 + (w - L - R - 16) * (z > a ? (n - a) / (z - a) : i / Math.max(1, t.length - 1)); }),
      y: function (n) { return T + (h - T - B) * (1 - (n - lo) / (hi - lo)); } };
  }
  function label(p) { var d = U.parseDate(p.when); return String(d.getFullYear()).slice(2) + '.' + (d.getMonth() + 1); }
  function svg(s, w, h) {
    var g = geo(s, w, h), x = I.UNIT[s.unit], n = s.points.length, last = 1e9, labels = '';
    var pts = s.points.map(function (p, i) { return [g.x[i], g.y(p.value)]; });
    /* 겹치는 달 표시는 최근 것을 남긴다 */
    for (var i = n - 1; i >= 0; i--) if (last - g.x[i] > 34) { labels += '<text x="' + g.x[i].toFixed(1) + '" y="' + (h - 8) + '" text-anchor="middle">' + label(s.points[i]) + '</text>'; last = g.x[i]; }
    return '<svg class="cv" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + text(s.name + ' ' + x.name + ': ' + s.points.map(function (p) { return label(p) + ' ' + p.value + x.suffix; }).join(', ')) + '">' +
      g.ticks.map(function (t) { var y = g.y(t).toFixed(1); return '<line class="gr" x1="' + g.L + '" x2="' + (w - g.R) + '" y1="' + y + '" y2="' + y + '"/><text x="' + (g.L - 7) + '" y="' + (+y + 4) + '" text-anchor="end">' + t + '</text>'; }).join('') + labels +
      '<line class="xh" y1="' + g.T + '" y2="' + (h - g.B) + '" hidden/>' +
      '<polyline class="ln" points="' + pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ') + '"/>' +
      pts.map(function (p) { return '<circle class="pt" cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="4.5"/>'; }).join('') +
      '<text class="ev" x="' + Math.min(pts[n - 1][0] + 6, w - 2).toFixed(1) + '" y="' + (pts[n - 1][1] - 10).toFixed(1) + '" text-anchor="end">' + s.points[n - 1].value + x.suffix + '</text></svg>';
  }
  function table(s) {
    var x = I.UNIT[s.unit];
    return '<details class="tv"><summary>표로 보기</summary><table><thead><tr><th>시기</th><th>' + x.name + '</th><th>내용</th></tr></thead><tbody>' + s.points.map(function (p) {
      return '<tr><td>' + text(I.whenText(p)) + '</td><td>' + p.value + x.suffix + '</td><td>' + text(p.note) + '</td></tr>'; }).join('') + '</tbody></table></details>';
  }
  /* 화면용: 폭에 맞춰 다시 그리고, 마우스·터치·화살표 키로 값을 읽는다 */
  function line(box, s) {
    var H = 210, x = I.UNIT[s.unit], cur = -1, w = 0;
    box.innerHTML = '<div class="plot" tabindex="0" role="group" aria-label="' + text(s.name) + ' 추이. 좌우 화살표로 값을 봅니다"><div></div><div class="tip" role="status" hidden></div></div>' + table(s);
    var plot = box.firstChild, tip = plot.lastChild;
    function draw() { var n = plot.clientWidth; if (n && n !== w) { w = n; plot.firstChild.innerHTML = svg(s, w, H); hide(); } }
    function hide() { cur = -1; tip.hidden = true; var h = plot.querySelector('.xh'); if (h) h.setAttribute('hidden', ''); }
    function at(i) {
      if (i < 0 || i >= s.points.length) return;
      cur = i;
      var p = s.points[i], g = geo(s, w, H), h = plot.querySelector('.xh'), b = document.createElement('b'), t = document.createElement('span');
      h.removeAttribute('hidden'); h.setAttribute('x1', g.x[i]); h.setAttribute('x2', g.x[i]);
      b.textContent = p.value + x.suffix; t.textContent = [I.whenText(p), p.note].filter(Boolean).join(' · ');
      tip.replaceChildren(b, t); tip.hidden = false;
      var half = tip.offsetWidth / 2, y = g.y(p.value);
      tip.style.left = Math.max(half, Math.min(w - half, g.x[i])) + 'px';
      tip.style.top = (y > 80 ? y - tip.offsetHeight - 14 : y + 14) + 'px';
    }
    function near(e) {
      var px = e.clientX - plot.getBoundingClientRect().left, g = geo(s, w, H), k = 0;
      g.x.forEach(function (v, i) { if (Math.abs(v - px) < Math.abs(g.x[k] - px)) k = i; });
      at(k);
    }
    plot.addEventListener('pointermove', near); plot.addEventListener('pointerdown', near);
    plot.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') hide(); });
    plot.addEventListener('blur', hide);
    plot.addEventListener('keydown', function (e) {
      var d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (d) { e.preventDefault(); at(cur < 0 ? s.points.length - 1 : cur + d); } else if (e.key === 'Escape') hide();
    });
    draw(); new ResizeObserver(draw).observe(plot);
  }
  /* rows: { label, sub, pct, value, low, key } key 가 있으면 누를 수 있는 단추 */
  function bars(rows) {
    return '<ul class="bars">' + rows.map(function (r) {
      var t = r.key ? 'button' : 'div';
      return '<li><' + t + (r.key ? ' type="button" data-bar="' + text(r.key) + '"' : '') + ' class="bw' + (r.low ? ' low' : '') + '"><span class="bl"><b>' + text(r.label) + (r.low ? ' <em>주의</em>' : '') + '</b><small>' + text(r.sub || '') + '</small></span>' +
        '<span class="bt"><i style="width:' + Math.max(0, Math.min(100, r.pct)) + '%"></i></span><span class="bv">' + text(r.value) + '</span></' + t + '></li>';
    }).join('') + '</ul>';
  }
  window.StudyChart = { svg: svg, line: line, bars: bars };
})();
