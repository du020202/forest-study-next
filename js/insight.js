/* 분석 계산: 시험 시리즈, 단원별 정답률, 오답 원인, 인사이트 3종. 화면은 만들지 않는다.
   판단은 아래 규칙으로만 하고, 자료가 모자라면 비워 둔다. */
(function () {
  'use strict';
  var U = window.StudyUtil;
  var RULE = { minQ: 5, good: 80, weak: 70, cause: 40, srPr: 40 };
  var UNIT = { pct: { name: '전국 백분위', suffix: '%', diff: '%p' }, rate: { name: '득점률', suffix: '%', diff: '%p' }, ge: { name: '학년 수준(GE)', suffix: '', diff: '' } };

  function r1(n) { return Math.round(n * 10) / 10; }
  function num(re, s) { var m = re.exec(s); return m ? +m[1] : null; }
  function has(v) { return v !== null && v !== undefined && v !== ''; }
  function signed(n, suffix) { return (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(r1(n)) + suffix; }

  /* 가족 대시보드의 KMA 기록은 수치가 글 속에 있다. 찾지 못한 값은 null */
  function parseKma(r) {
    var s = [r.sub, r.note].filter(Boolean).join(' · '), units = [], m, re = /(\d+)\.\s*([^·%\d]+?)\s+(\d+(?:\.\d+)?)%/g;
    while ((m = re.exec(s))) units.push({ name: m[2], rate: +m[3] });
    return { score: num(/(\d+(?:\.\d+)?)점/, s), percentile: num(/백분위\s*(\d+(?:\.\d+)?)\s*%/, s), avg: num(/전국\s*평균\s*(\d+(?:\.\d+)?)/, s), units: units };
  }
  /* '25.4' -> '2025-04-01' */
  function srWhen(m) {
    var x = /^(\d{2})\.(\d{1,2})$/.exec(String(m));
    return x && +x[2] >= 1 && +x[2] <= 12 ? '20' + x[1] + '-' + (x[2].length < 2 ? '0' : '') + x[2] + '-01' : '';
  }

  /* ---------- 자료 모으기 ---------- */
  function load(records) {
    var S = window.StudySupa;
    return Promise.all([records || window.StudyRecords.load(), S.list('study_items'), S.list('study_book_units'), S.list('study_books'),
      S.list('study_scans', { eq: { status: 'confirmed' }, order: 'page_no', select: 'id,path,thumb_path,kind,page_no,taken_on,kid_visible,assessment_id,event_id,book_id' })
    ]).then(function (r) { return build(r[0], r[1], r[2], r[3], r[4]); });
  }
  function build(rec, qs, units, books, scans) {
    var ach = rec.ach, exams = [];
    ach.records.forEach(function (x) {
      if (x.cat !== 'kma') return;
      var k = parseKma(x);
      exams.push({ id: x.id, src: 'kma', series: 'kma', name: 'KMA', title: x.name, when: x.when, monthOnly: x.monthOnly, subject: '수학',
        score: k.score, max: null, percentile: k.percentile, avg: k.avg, units: k.units, award: x.value || '' });
    });
    rec.items.forEach(function (i) {
      if (i.src !== 'exam') return;
      var a = i.row;
      exams.push({ id: a.id, src: 'exam', series: a.series_key ? 's:' + a.series_key + '|' + a.subject : '', name: a.series_key, title: a.title, when: a.taken_on, subject: a.subject,
        score: a.score === null ? null : +a.score, max: a.max_score === null ? null : +a.max_score, percentile: a.percentile === null ? null : +a.percentile,
        avg: null, units: null, award: a.rank_text || a.level_text || '', hidden: !a.kid_visible });
    });
    exams.sort(function (a, b) { return a.when.localeCompare(b.when); });
    return { ach: ach, records: rec.items, exams: exams, qs: qs, units: units, books: books, scans: scans, sr: ach.srSeries.map(function (x) {
      return { when: srWhen(x.m), value: x.v, monthOnly: true };
    }).filter(function (x) { return x.when && isFinite(x.value); }) };
  }

  /* ---------- 기간·공개 범위 ---------- */
  function range(kind, from, to) {
    var t = U.today(), y = +t.slice(0, 4);
    if (kind === 'grade') return { from: U.gradeOf(t).schoolYear + '-03-01', to: t };
    if (kind === 'year') return { from: (y - 1) + t.slice(4), to: t };
    if (kind === 'calendar') return { from: y + '-01-01', to: t };
    if (kind === 'custom') return { from: from || '', to: to || '' };
    return { from: '', to: '' };
  }
  /* 날짜 없이 달만 아는 기록은 달끼리 비교한다. 날짜가 없으면 '전체'에만 들어간다 */
  function within(r, when, monthOnly) {
    if (!r.from && !r.to) return true;
    if (!when) return false;
    var n = monthOnly ? 7 : 10, w = when.slice(0, n);
    return (!r.from || w >= r.from.slice(0, n)) && (!r.to || w <= r.to.slice(0, n));
  }
  /* opts: { range, subject, publicOnly } */
  function scope(d, opts) {
    var r = opts.range || range('all'), sub = opts.subject || '', pub = opts.publicOnly;
    var book = {}, exam = {}, unitDate = {}, o = {}, k;
    for (k in d) o[k] = d[k];
    function okSub(s) { return !sub || s === sub; }
    o.range = r; o.subject = sub;
    o.allExams = d.exams.filter(function (e) { return okSub(e.subject) && !(pub && e.hidden); });
    o.exams = o.allExams.filter(function (e) { return within(r, e.when, e.monthOnly); });
    o.exams.forEach(function (e) { exam[e.id] = e; });
    o.books = d.books.filter(function (b) { return okSub(b.subject) && !(pub && !b.kid_visible); });
    o.books.forEach(function (b) { book[b.id] = b; });
    o.units = d.units.filter(function (u) {
      var b = book[u.book_id]; if (!b) return false;
      return (unitDate[u.id] = within(r, u.done_on || b.finished_on || b.started_on));
    });
    o.qs = d.qs.filter(function (q) { return q.assessment_id ? exam[q.assessment_id] : unitDate[q.book_unit_id]; });
    o.srAll = okSub('영어') ? d.sr : [];
    o.records = d.records.filter(function (i) { return within(r, i.when, i.monthOnly) && !(pub && i.hidden); });
    o.scans = d.scans.filter(function (s) { return !(pub && !s.kid_visible); });
    return o;
  }

  /* ---------- 추이 ---------- */
  /* 기간 안의 점 + 비교용으로 바로 앞 점 하나 */
  function cut(points, r) {
    var i = points.findIndex(function (p) { return within(r, p.when, p.monthOnly); });
    if (i < 0) return [];
    return points.slice(Math.max(0, i - 1)).filter(function (p, n) { return (i > 0 && n === 0) || within(r, p.when, p.monthOnly); });
  }
  function series(d) {
    var by = {}, out = [], r = d.range || range('all');
    function add(key, name, subject, unit, pts, exams) {
      var p = cut(pts, r);
      if (p.length) out.push({ key: key, name: name, subject: subject, unit: unit, points: p, exams: exams });
    }
    (d.allExams || d.exams).forEach(function (e) { if (e.series) (by[e.series] = by[e.series] || []).push(e); });
    Object.keys(by).forEach(function (k) {
      var l = by[k], unit = null;
      if (k !== 'kma' && l.every(function (e) { return e.score !== null && e.max > 0; })) unit = 'rate';
      else if (l.every(function (e) { return e.percentile !== null; })) unit = 'pct';
      /* KMA 는 백분위를 못 읽은 회차만 빼고 그린다 */
      else if (k === 'kma') { l = l.filter(function (e) { return e.percentile !== null; }); unit = 'pct'; }
      add(k, l.length ? l[0].name : 'KMA', l.length ? l[0].subject : '', unit, l.map(function (e) {
        return { when: e.when, monthOnly: e.monthOnly, title: e.title, value: unit === 'rate' ? r1(e.score / e.max * 100) : unit === 'pct' ? e.percentile : null,
          note: [e.score !== null ? e.score + (e.max ? '/' + e.max : '') + '점' : '', e.award].filter(Boolean).join(' · ') };
      }), l);
    });
    add('sr', 'SR 읽기', '영어', 'ge', (d.srAll || d.sr).map(function (p) { return { when: p.when, monthOnly: true, title: 'SR', value: p.value, note: '' }; }));
    return out;
  }

  /* ---------- 단원별 정답률 ---------- */
  function unitKey(s) { var t = String(s || '').trim(); return t.replace(/^\d+\s*(단원)?\s*[.):]?\s*/, '').replace(/\s+/g, ' ') || t; }
  function credit(q) { return q.result === 'correct' ? 1 : q.result === 'partial' ? 0.5 : 0; }
  /* 문제집 단원은 적어 둔 '맞은 수/전체'를 먼저 쓴다. 오답 페이지만 스캔하는 일이 많아 문항만 세면 정답률이 낮게 나온다.
     시험도 틀린 문항만 넣은 것(점수는 있는데 맞은 문항이 하나도 없음)은 정답률에서 뺀다. */
  function units(d) {
    var by = {}, exam = {}, book = {}, unit = {}, full = {}, right = {};
    d.exams.forEach(function (e) { exam[e.id] = e; });
    d.books.forEach(function (b) { book[b.id] = b; });
    d.units.forEach(function (u) { unit[u.id] = u; full[u.id] = u.total_q > 0 && u.correct_q !== null; });
    d.qs.forEach(function (q) { if (q.assessment_id && credit(q)) right[q.assessment_id] = true; });
    function row(subject, name) {
      var n = unitKey(name); if (!n) return null;
      var k = subject + '|' + n;
      return by[k] || (by[k] = { key: k, subject: subject, name: n, n: 0, c: 0, src: {}, wrong: [] });
    }
    function put(w, n, c, src) { if (!w) return; w.n += n; w.c += c; w.src[src] = 1; }
    d.units.forEach(function (u) { if (full[u.id]) put(row(book[u.book_id].subject, u.title), +u.total_q, +u.correct_q, book[u.book_id].title); });
    d.qs.forEach(function (q) {
      var w, e;
      if (q.assessment_id) {
        e = exam[q.assessment_id]; if (!e) return;
        w = row(e.subject, q.unit);
        if (right[e.id] || !(e.score > 0)) put(w, 1, credit(q), e.title);
      } else {
        e = unit[q.book_unit_id]; if (!e) return;
        w = row(book[e.book_id].subject, full[e.id] ? e.title : q.unit || e.title);
        if (!full[e.id]) put(w, 1, credit(q), book[e.book_id].title);
      }
      if (w && q.result !== 'correct') w.wrong.push(q);
    });
    return Object.keys(by).map(function (k) {
      var w = by[k]; w.sources = Object.keys(w.src); w.rate = w.n ? Math.round(w.c / w.n * 100) : null; w.enough = w.n >= RULE.minQ;
      w.low = w.enough && w.rate < RULE.weak; return w;
    }).filter(function (w) { return w.rate !== null; }).sort(function (a, b) { return a.rate - b.rate || b.n - a.n; });
  }
  /* 시험 하나의 단원별 정답률 { 단원: % } */
  function examUnits(d, e) {
    var o = {};
    if (e.units) e.units.forEach(function (u) { o[unitKey(u.name)] = u.rate; });
    else units({ exams: [e], books: [], units: [], qs: d.qs.filter(function (q) { return q.assessment_id === e.id; }) }).forEach(function (u) { o[u.name] = u.rate; });
    return o;
  }
  function causes(d) {
    var C = window.StudyDraft.CAUSE, n = {}, wrong = 0, none = 0;
    d.qs.forEach(function (q) { if (q.result === 'correct') return; wrong++; if (q.error_cause) n[q.error_cause] = (n[q.error_cause] || 0) + 1; else none++; });
    var known = wrong - none;
    return { wrong: wrong, none: none, known: known, rows: Object.keys(C).map(function (k) {
      return { key: k, label: C[k], n: n[k] || 0, pct: known ? Math.round((n[k] || 0) / known * 100) : 0 };
    }).sort(function (a, b) { return b.n - a.n; }) };
  }

  /* ---------- 인사이트 ---------- */
  function whenText(p) { return p.monthOnly ? U.fmtMonth(p.when) : U.fmtDate(p.when); }
  function cards(d) {
    var us = units(d), ss = series(d).filter(function (s) { return s.unit; }), r = d.range || range('all'), en = !d.subject || d.subject === '영어';
    var best = [], rise = [], care = [], cs = causes(d);
    var top = us.filter(function (u) { return u.enough && u.rate >= RULE.good; }).sort(function (a, b) { return b.rate - a.rate || b.n - a.n; })[0];
    if (top) best.push({ title: [top.subject, top.name].filter(Boolean).join(' · '), value: '정답률 ' + top.rate + '%', basis: top.n + '문항 · ' + top.sources.join(', ') });
    ss.filter(function (s) { return s.unit === 'pct'; }).map(function (s) { return { s: s, p: s.points[s.points.length - 1] }; })
      .filter(function (x) { return x.p.value >= 50; }).sort(function (a, b) { return b.p.value - a.p.value; }).slice(0, 1).forEach(function (x) {
        best.push({ title: [x.s.subject, x.s.name].filter(Boolean).join(' · '), value: '백분위 ' + x.p.value + '%', basis: [whenText(x.p), x.p.note].filter(Boolean).join(' · ') });
      });
    ss.forEach(function (s) {
      var n = s.points.length; if (n < 2) return;
      var a = s.points[n - 2], b = s.points[n - 1], df = b.value - a.value, x = UNIT[s.unit];
      if (df > 0) rise.push({ rel: a.value ? df / a.value : 1, title: [s.subject, s.name].filter(Boolean).join(' · '), value: signed(df, x.diff),
        basis: x.name + ' ' + a.value + x.suffix + ' (' + whenText(a) + ') → ' + b.value + x.suffix + ' (' + whenText(b) + ')' });
    });
    rise.sort(function (a, b) { return b.rel - a.rel; });
    us.filter(function (u) { return u.low; }).slice(0, 2).forEach(function (u) {
      care.push({ title: [u.subject, u.name].filter(Boolean).join(' · '), value: '정답률 ' + u.rate + '%', basis: u.n + '문항 · ' + u.sources.join(', ') });
    });
    if (cs.known >= RULE.minQ && cs.rows[0].pct >= RULE.cause) care.push({ title: '오답 원인 · ' + cs.rows[0].label, value: cs.rows[0].pct + '%', basis: '원인을 적은 오답 ' + cs.known + '개 중 ' + cs.rows[0].n + '개' });
    var ar = d.ach.ren.ar || {}, sr = d.ach.ren.sr || {}, pr = parseFloat(sr.pr);
    if (en && has(ar.quizAvg) && has(ar.quizGoal) && ar.quizAvg < ar.quizGoal && within(r, ar.asOf)) care.push({ title: '영어 · AR 퀴즈 평균', value: ar.quizAvg + '%', basis: '목표 ' + ar.quizGoal + '%' + (ar.asOf ? ' · ' + U.fmtDate(ar.asOf) : '') });
    if (en && pr < RULE.srPr && within(r, sr.asOf)) care.push({ title: '영어 · SR 백분위(PR)', value: pr + '%', basis: '기준 ' + RULE.srPr + '% 미만' + (sr.asOf ? ' · ' + U.fmtDate(sr.asOf) : '') });
    return [
      { key: 'best', label: '최고 영역', icon: '🌟', items: best.slice(0, 2), need: '정답률 ' + RULE.good + '% 이상인 단원(' + RULE.minQ + '문항 이상)이나 백분위 50% 이상인 시험이 생기면 보여 드려요.' },
      { key: 'rise', label: '상승 영역', icon: '📈', items: rise.slice(0, 2), need: '같은 시험을 두 번 이상 보고 직전보다 오르면 보여 드려요.' },
      { key: 'care', label: '주의 영역', icon: '🔎', items: care.slice(0, 4), need: '정한 기준에 걸리는 항목이 없어요. 문항이나 단원 결과가 쌓이면 더 정확해져요.' }
    ];
  }
  function cardsHtml(d) {
    return '<div class="ins">' + cards(d).map(function (c) {
      return '<section class="card in-' + c.key + '"><div class="ch"><b>' + c.icon + ' ' + c.label + '</b></div>' + (c.items.length ? '<ul>' + c.items.map(function (i) {
        return '<li><div><b>' + U.esc(i.title) + '</b><strong>' + U.esc(i.value) + '</strong></div><p>' + U.esc(i.basis) + '</p></li>';
      }).join('') + '</ul>' : '<p class="muted">' + (c.key === 'care' ? '' : '아직 판단할 자료가 부족해요. ') + c.need + '</p>') + '</section>';
    }).join('') + '</div>';
  }

  window.StudyInsight = { RULE: RULE, UNIT: UNIT, parseKma: parseKma, srWhen: srWhen, load: load, build: build, range: range, within: within, scope: scope, series: series,
    units: units, examUnits: examUnits, causes: causes, cards: cards, cardsHtml: cardsHtml, whenText: whenText, signed: signed };
})();
