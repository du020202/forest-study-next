/* 리포트(부모): 항목을 골라 A4 로 미리 보고 인쇄하거나 PDF 로 저장한다.
   덩어리(block)를 실제 A4 높이에 채워 쪽을 나누므로 미리보기와 인쇄가 같다.
   기록의 메모 글은 싣지 않는다(KMA 메모에는 수험번호가 있다). */
(function () {
  'use strict';
  var S = window.StudySupa, U = window.StudyUtil, I = window.StudyInsight, C = window.StudyChart, R = window.StudyRecords;
  var SEC = [['insight', '강점·약점', '단원 최대'], ['scores', '성적 추이', '시험 최대'], ['timeline', '성장 타임라인', '최대'], ['books', '완독 문제집', '최대'], ['evidence', '증빙 썸네일', '최대'], ['notes', '상담 메모', '']];
  var PERIOD = [['year', '최근 1년'], ['grade', '이번 학년'], ['calendar', '올해'], ['all', '전체'], ['custom', '직접 지정']];
  var BUILT = {
    meet: { name: '상담용', title: '학습 상담 자료', period: 'year', on: { insight: 1, scores: 1, timeline: 1, books: 1 }, max: { insight: 5, scores: 4, timeline: 6, books: 5, evidence: 6 } },
    year: { name: '연말용', title: '한 해 성장 기록', period: 'calendar', on: { insight: 1, scores: 1, timeline: 1, books: 1 }, max: { insight: 5, scores: 4, timeline: 14, books: 14, evidence: 8 } }
  };
  var st = null, comment = '', picks = {}, seq = 0;

  /* 저장된 설정은 모양을 믿지 않고 아는 값만 옮긴다 */
  function config(c) {
    c = c && typeof c === 'object' ? c : {};
    var o = { title: String(c.title || BUILT.meet.title).slice(0, 80), period: PERIOD.some(function (p) { return p[0] === c.period; }) ? c.period : 'year',
      from: U.parseDate(c.from) ? c.from : '', to: U.parseDate(c.to) ? c.to : '', publicOnly: !!c.publicOnly, on: {}, max: {} };
    SEC.forEach(function (s) { var k = s[0], n = Math.round(+(c.max || {})[k]); o.on[k] = !!(c.on || {})[k]; if (s[2]) o.max[k] = n >= 1 && n <= 60 ? n : BUILT.meet.max[k]; });
    return o;
  }

  /* ---------- 내용 ---------- */
  function section(title, blocks, more) {
    if (!blocks.length) blocks = ['<p class="r-m">이 기간에 해당하는 기록이 없습니다.</p>'];
    if (more > 0) blocks[blocks.length - 1] += '<p class="r-m">외 ' + more + '건</p>';
    /* 제목만 쪽 끝에 남지 않게 첫 덩어리와 묶는다 */
    return ['<h2>' + title + '</h2>' + blocks[0]].concat(blocks.slice(1));
  }
  function rowHtml(a, b, sub, v) { return '<div class="r-row"><span>' + U.esc(a) + '</span><div><b>' + U.esc(b) + '</b>' + (sub ? '<small>' + U.esc(sub) + '</small>' : '') + '</div><strong>' + U.esc(v) + '</strong></div>'; }
  function insight(d) {
    var us = I.units(d).filter(function (u) { return u.enough; }), n = st.max.insight, out = [];
    out.push('<div class="r-ins">' + I.cards(d).map(function (c) {
      return '<div><h3>' + c.label + '</h3>' + (c.items.map(function (i) { return '<p><b>' + U.esc(i.title) + '</b> <strong>' + U.esc(i.value) + '</strong><small>' + U.esc(i.basis) + '</small></p>'; }).join('') ||
        '<p class="r-m">' + (c.key === 'care' ? '기준에 걸리는 항목이 없습니다.' : '판단할 자료가 부족합니다.') + '</p>') + '</div>'; }).join('') + '</div>');
    if (us.length) out.push('<h3>단원별 정답률 (낮은 순)</h3>' + C.bars(us.slice(0, n).map(function (u) { return { label: u.name, sub: [u.subject, u.n + '문항'].filter(Boolean).join(' · '), pct: u.rate, value: u.rate + '%', low: u.low }; })));
    return section('강점·약점', out);
  }
  function scores(d) {
    var ss = I.series(d), n = st.max.scores, lines = ss.filter(function (s) { return s.unit && s.points.length > 1; }), shown = {}, out = [], prev = false;
    lines = lines.slice(0, n);
    for (var i = 0; i < lines.length; i += 2) out.push('<div class="r-two">' + lines.slice(i, i + 2).map(function (s) {
      s.points.forEach(function (p) { if (!I.within(d.range, p.when, p.monthOnly)) prev = true; });
      shown[s.key] = 1;
      return '<div><h3>' + U.esc([s.subject, s.name].filter(Boolean).join(' · ')) + ' <small>' + I.UNIT[s.unit].name + '</small></h3>' + C.svg(s, 330, 150) + '</div>'; }).join('') + '</div>');
    var rest = d.exams.filter(function (e) { return !shown[e.series]; }).reverse();
    rest.slice(0, n).forEach(function (e) {
      out.push(rowHtml(I.whenText(e), e.title, [e.subject, e.percentile !== null ? '백분위 ' + e.percentile + '%' : ''].filter(Boolean).join(' · '), e.score !== null ? e.score + (e.max ? '/' + e.max : '') + '점' : e.award || '—')); });
    var sr = d.ach.ren.sr || {}, ar = d.ach.ren.ar || {}, en = [];
    if (sr.ss && I.within(d.range, sr.asOf)) en.push('SR ' + sr.ss + (sr.pr ? ' (PR ' + sr.pr + ')' : ''));
    if (ar.quizAvg >= 0 && I.within(d.range, ar.asOf)) en.push('AR 퀴즈 평균 ' + ar.quizAvg + '%' + (ar.quizGoal ? ' (목표 ' + ar.quizGoal + '%)' : ''));
    if (en.length) out.push('<p class="r-m">영어 현황: ' + U.esc(en.join(' · ')) + '</p>');
    if (prev) out[out.length - 1] += '<p class="r-m">추이에는 비교를 위해 기간 바로 앞의 시험 한 번을 포함했습니다.</p>';
    return section('성적 추이', out, rest.length - n);
  }
  function timeline(d) {
    var l = d.records.filter(function (i) { return !(st.on.books && i.src === 'book'); }), n = st.max.timeline;
    return section('성장 타임라인', l.slice(0, n).map(function (i) { var g = U.gradeOf(i.when); return rowHtml(R.whenText(i) + (g ? ' ' + g.label : ''), i.title, i.sub, i.value); }), l.length - n);
  }
  function books(d) {
    var by = {}, n = st.max.books, l = d.books.filter(function (b) { return b.status === 'done' && I.within(d.range, b.finished_on); })
      .sort(function (a, b) { return String(b.finished_on || '').localeCompare(String(a.finished_on || '')); });
    d.allUnits.forEach(function (u) { if (u.total_q > 0 && u.correct_q !== null) { var x = by[u.book_id] = by[u.book_id] || [0, 0]; x[0] += u.correct_q; x[1] += u.total_q; } });
    return section('완독 문제집 ' + l.length + '권', l.slice(0, n).map(function (b) {
      return rowHtml(U.fmtDate(b.finished_on) || '날짜 없음', b.title, [b.subject, b.publisher, b.level_text].filter(Boolean).join(' · '), by[b.id] ? '정답률 ' + Math.round(by[b.id][0] / by[b.id][1] * 100) + '%' : '완독'); }), l.length - n);
  }
  function evidenceList(d) {
    var out = [];
    var ok = {}; d.scans.forEach(function (s) { ok[s.id] = 1; });
    d.records.forEach(function (i) { i.scans.forEach(function (s) { if (ok[s.id]) out.push({ s: s, title: i.title }); }); });
    return out;
  }
  function evidence(d, urls) {
    var l = evidenceList(d), n = st.max.evidence, out = [];
    for (var i = 0; i < Math.min(l.length, n); i += 4) out.push('<div class="r-ev">' + l.slice(i, Math.min(i + 4, n)).map(function (x) {
      var u = urls[x.s.thumb_path] || urls[x.s.path];
      return '<figure>' + (u ? '<img alt="" src="' + U.esc(u) + '">' : '<span class="r-m">이미지 없음</span>') + '<figcaption>' + U.esc(x.title) + '</figcaption></figure>'; }).join('') + '</div>');
    return section('증빙', out, l.length - n);
  }
  /* 상담 메모는 고른 것만, 정리한 항목만 싣는다. 본문은 다른 기관이나 사람 이야기가 섞일 수 있어 뺀다 */
  function notesIn(d) { return st.publicOnly ? [] : d.notes.filter(function (n) { return I.within(d.range, n.note_date); }); }
  function picked(d) { return st.on.notes ? notesIn(d).filter(function (n) { return picks[n.id]; }) : []; }
  function notes(d) {
    var N = window.StudyNotes, out = [];
    picked(d).forEach(function (n) {
      var f = [['잘하는 점', n.strengths], ['보완할 점', n.cautions], ['다음에 할 일', n.next_actions]].filter(function (x) { return x[1].trim(); }), first = '<h3>' + U.esc(N.title(n)) + ' <small>' + U.esc([U.fmtDate(n.note_date), n.org, n.subjects.join(', ')].filter(Boolean).join(' · ')) + '</small></h3>';
      f.forEach(function (x) { x[1].trim().split(/\n+/).forEach(function (p, i) { out.push(first + '<div class="r-n"><span>' + (i ? '' : x[0]) + '</span><p>' + U.esc(p) + '</p></div>'); first = ''; }); });
      if (first) out.push(first + '<p class="r-m">정리한 항목이 없습니다.</p>');
    });
    return out.length ? section('상담 메모', out) : [];
  }
  function blocks(d, urls) {
    var g = U.gradeOf(U.today()), r = d.range, name = (window.STUDY_CONFIG || {}).kidName || '';
    var out = ['<header class="r-h"><h1>' + U.esc(st.title) + '</h1><p>' + U.esc([name, g && g.label, r.from || r.to ? (U.fmtDate(r.from) || '처음') + ' ~ ' + (U.fmtDate(r.to) || '오늘') : '전체 기간', '작성 ' + U.fmtDate(U.today())].filter(Boolean).join(' · ')) + '</p></header>'];
    var c = comment.trim().split(/\n+/).filter(Boolean);
    if (c.length) out = out.concat(section('부모 코멘트', c.map(function (p) { return '<p class="r-c">' + U.esc(p) + '</p>'; })));
    var make = { insight: insight, scores: scores, timeline: timeline, books: books, evidence: evidence, notes: notes };
    SEC.forEach(function (s) { if (st.on[s[0]]) out = out.concat(make[s[0]](d, urls)); });
    return out;
  }
  /* 아이에게 비공개인 기록 중 고른 항목이 쓰는 것 */
  function privateCount(d) {
    var n = {}, o = st.on;
    d.records.forEach(function (i) { if (i.hidden && (o.timeline || (i.src === 'exam' && (o.scores || o.insight)))) n[i.id] = 1; });
    d.books.forEach(function (b) { if (!b.kid_visible && ((o.books && b.status === 'done' && I.within(d.range, b.finished_on)) || (o.insight && d.units.some(function (u) { return u.book_id === b.id; })))) n[b.id] = 1; });
    if (o.evidence) evidenceList(d).slice(0, st.max.evidence).forEach(function (x) { var s = d.scans.filter(function (y) { return y.id === x.s.id; })[0]; if (!s.kid_visible) n[s.id] = 1; });
    picked(d).forEach(function (x) { n[x.id] = 1; });
    return Object.keys(n).length;
  }

  /* ---------- 쪽 나누기 ---------- */
  function paginate(box, list) {
    var body;
    box.innerHTML = '';
    function page() { var p = document.createElement('article'); p.className = 'a4'; p.innerHTML = '<div class="a4-b"></div><footer></footer>'; box.appendChild(p); body = p.firstChild; }
    page();
    list.forEach(function (h) {
      var b = document.createElement('div'); b.className = 'r-b'; b.innerHTML = h; body.appendChild(b);
      if (body.scrollHeight > body.clientHeight + 1 && body.children.length > 1) { page(); body.appendChild(b); }
    });
    var pages = box.children;
    Array.prototype.forEach.call(pages, function (p, i) { p.lastChild.textContent = st.title + '  ·  ' + (i + 1) + ' / ' + pages.length; });
    /* 한 덩어리가 한 쪽보다 길면 아래가 잘린다 */
    var cut = Array.prototype.some.call(pages, function (p) { return p.firstChild.scrollHeight > p.firstChild.clientHeight + 1; });
    return { n: pages.length, cut: cut };
  }

  function render(el, tools) {
    return Promise.all([I.load(), S.list('study_report_presets', { order: 'name' }), S.list('study_notes', { order: '-note_date' })]).then(function (r) {
      var all = r[0], presets = r[1], cur = 'meet', timer, urls = {};
      if (!st) st = config(BUILT.meet); else cur = '';
      tools.innerHTML = '<button type="button" class="btn primary" disabled>인쇄 · PDF 저장</button>';
      el.innerHTML = '<div class="rp"><form class="card rp-set"></form><div class="rp-v"><div class="rp-m" role="status"></div><div class="rp-p"></div></div></div>';
      var form = el.querySelector('form'), msg = el.querySelector('.rp-m'), pv = el.querySelector('.rp-p'), print = tools.firstChild;

      function settings() {
        function opt(v, t, on) { return '<option value="' + U.esc(v) + '"' + (on ? ' selected' : '') + '>' + U.esc(t) + '</option>'; }
        form.innerHTML = '<div class="fld"><label for="rp-pre">프리셋</label><select id="rp-pre" name="preset">' + (cur ? '' : opt('', '직접 고른 설정', true)) + Object.keys(BUILT).map(function (k) { return opt(k, BUILT[k].name, cur === k); }).join('') +
          presets.map(function (p) { return opt(p.id, p.name, cur === p.id); }).join('') + '</select></div>' +
          '<div class="frm-b"><button type="button" class="btn" data-save>지금 설정 저장</button>' + (presets.some(function (p) { return p.id === cur; }) ? '<button type="button" class="btn danger" data-del>프리셋 삭제</button>' : '') + '</div>' +
          '<div class="fld"><label for="rp-t">제목</label><input id="rp-t" name="title" maxlength="80" value="' + U.esc(st.title) + '"></div>' +
          '<div class="fld"><label for="rp-p">기간</label><select id="rp-p" name="period">' + PERIOD.map(function (p) { return opt(p[0], p[1], st.period === p[0]); }).join('') + '</select></div>' +
          '<div class="rp-d"' + (st.period === 'custom' ? '' : ' hidden') + '><input type="date" name="from" aria-label="시작일" value="' + U.esc(st.from) + '"><input type="date" name="to" aria-label="종료일" value="' + U.esc(st.to) + '"></div>' +
          '<fieldset><legend>넣을 항목</legend>' + SEC.map(function (s) {
            return '<div class="rp-s"><label class="chk"><input type="checkbox" name="on-' + s[0] + '"' + (st.on[s[0]] ? ' checked' : '') + '><span>' + s[1] + '</span></label>' + (s[2] ? '<label>' + s[2] + ' <input type="number" min="1" max="60" name="max-' + s[0] + '" aria-label="' + s[1] + ' 최대 개수" value="' + st.max[s[0]] + '"></label>' : '') + '</div>'; }).join('') +
          '<div class="rp-n"></div></fieldset>' +
          '<div class="fld"><label for="rp-c">부모 코멘트</label><textarea id="rp-c" name="comment" rows="4" maxlength="1500">' + U.esc(comment) + '</textarea><small>프리셋에는 저장하지 않아요.</small></div>' +
          '<label class="chk"><input type="checkbox" name="publicOnly"' + (st.publicOnly ? ' checked' : '') + '><span>아이에게 비공개인 기록 빼기</span></label><div class="frm-err" role="alert"></div>';
      }
      function fit() { var p = pv.firstChild; if (p) pv.style.zoom = 1; var w = pv.parentNode.clientWidth; pv.style.zoom = Math.min(1, w / 794); }
      /* 기간에 맞는 메모 목록. 같은 목록이면 다시 그리지 않아 초점이 유지된다 */
      function noteList(d) {
        var box = form.querySelector('.rp-n'), l = notesIn(d), key = st.on.notes ? st.publicOnly + '|' + l.map(function (n) { return n.id; }).join() : '';
        if (box.dataset.key === key) return;
        box.dataset.key = key;
        box.innerHTML = !st.on.notes ? '' : (l.length ? '<small>넣을 메모를 골라 주세요. 상담 내용 본문은 싣지 않아요.</small>' + l.map(function (n) {
          return '<label class="chk"><input type="checkbox" name="note-' + U.esc(n.id) + '"' + (picks[n.id] ? ' checked' : '') + '><span>' + U.esc(U.fmtDate(n.note_date) + ' ' + window.StudyNotes.title(n)) + '</span></label>'; }).join('') :
          '<small>' + (st.publicOnly ? '비공개 기록을 빼면 상담 메모도 빠져요.' : '이 기간에 상담 메모가 없어요.') + '</small>');
      }
      function draw() {
        var my = ++seq, rg = I.range(st.period, st.from, st.to);
        print.disabled = true;
        if (rg.from && rg.to && rg.from > rg.to) { pv.innerHTML = ''; msg.textContent = '시작일이 종료일보다 늦어요.'; return; }
        var d = I.scope(all, { range: rg, publicOnly: st.publicOnly }); d.allUnits = all.units; d.notes = r[2]; noteList(d);
        var need = st.on.evidence ? evidenceList(d).slice(0, st.max.evidence).map(function (x) { return x.s.thumb_path || x.s.path; }).filter(function (p) { return p && !urls[p]; }) : [];
        msg.textContent = '준비하는 중…';
        S.signedUrls(need).catch(function () { return {}; }).then(function (u) {
          if (my !== seq || !pv.isConnected) return;
          Object.assign(urls, u);
          var list = blocks(d, urls);
          pv.style.zoom = 1; paginate(pv, list);
          /* 글꼴이 늦게 오면 높이가 달라지므로 다 온 뒤 다시 나눈다 */
          return document.fonts.ready.then(function () {
            if (my !== seq || !pv.isConnected) return;
            pv.style.zoom = 1; var pg = paginate(pv, list), n = pg.n, bad = 0; fit();
            return Promise.all(Array.prototype.map.call(pv.querySelectorAll('img'), function (i) { return i.decode().catch(function () { bad++; }); })).then(function () {
              if (my !== seq || !pv.isConnected) return;
              bad += pv.querySelectorAll('.r-ev figure > span').length;
              var pn = privateCount(d);
              msg.innerHTML = '<b>A4 ' + n + '쪽</b>' + (n > 2 ? '<p class="w">2쪽을 넘었어요. 최대 개수를 줄이거나 항목을 빼 보세요.</p>' : '') +
                (pg.cut ? '<p class="w">너무 긴 문단이 있어 아래가 잘렸어요. 줄을 나눠 주세요.</p>' : '') +
                (pn ? '<p class="w">아이에게 비공개인 기록 ' + pn + '건이 들어 있어요. 밖에 보여 줄 자료라면 확인해 주세요.</p>' : '') +
                (bad ? '<p class="w">증빙 이미지 ' + bad + '장을 불러오지 못했어요. 새로고침 후 다시 시도해 주세요.</p>' : '');
              print.disabled = false;
            });
          });
        }).catch(function (e) { if (my === seq) msg.textContent = '리포트를 만들지 못했어요: ' + e.message; });
      }
      form.addEventListener('submit', function (e) { e.preventDefault(); });
      form.addEventListener('input', function (e) {
        var n = e.target.name, m;
        if (n === 'preset') {
          cur = e.target.value; var p = presets.filter(function (x) { return x.id === cur; })[0];
          st = config(BUILT[cur] || (p && p.config)); settings(); draw(); form.elements.preset.focus(); return;
        }
        if (n.indexOf('note-') === 0) picks[n.slice(5)] = e.target.checked;
        else if (n === 'comment') comment = e.target.value;
        else if ((m = /^on-(.+)/.exec(n))) st.on[m[1]] = e.target.checked;
        else if ((m = /^max-(.+)/.exec(n))) { var v = Math.round(+e.target.value); if (!(v >= 1 && v <= 60)) return; st.max[m[1]] = v; }
        else if (n === 'publicOnly') st.publicOnly = e.target.checked;
        else st[n] = e.target.value;
        if (n === 'period') form.querySelector('.rp-d').hidden = st.period !== 'custom';
        print.disabled = true; clearTimeout(timer); timer = setTimeout(draw, 250);
      });
      form.addEventListener('click', function (e) {
        var err = form.querySelector('.frm-err');
        if (e.target.closest('[data-save]')) {
          window.StudyForm.open({ title: '프리셋 저장', fields: [{ key: 'name', label: '이름', required: true }], value: { name: '' },
            validate: function (v) { return presets.some(function (p) { return p.name === v.name; }) ? '같은 이름이 있어요' : ''; },
            save: function (v) { return S.insert('study_report_presets', { name: v.name, config: config(st) }).then(function (row) { presets.push(row); cur = row.id; settings(); }); } });
        } else if (e.target.closest('[data-del]')) {
          var p = presets.filter(function (x) { return x.id === cur; })[0];
          if (confirm('"' + p.name + '" 프리셋을 삭제할까요?')) S.remove('study_report_presets', p.id).then(function () { presets = presets.filter(function (x) { return x !== p; }); cur = ''; settings(); }, function (x) { err.textContent = '삭제하지 못했어요: ' + x.message; });
        }
      });
      print.onclick = function () {
        /* PDF 파일 이름은 문서 제목을 따른다 */
        var t = document.title; document.title = st.title + ' ' + U.today();
        window.addEventListener('afterprint', function () { document.title = t; }, { once: true });
        window.print();
      };
      settings(); draw(); new ResizeObserver(fit).observe(pv.parentNode);
    });
  }
  window.StudyApp.tab('report', { render: render });
})();
