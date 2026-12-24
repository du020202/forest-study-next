/* 성적·분석(부모): 인사이트, 추이, 시험 비교, 단원별 정답률, 오답 원인, 영어 현황 */
(function () {
  'use strict';
  var U = window.StudyUtil, I = window.StudyInsight, C = window.StudyChart, D = window.StudyDraft;
  var PERIOD = [['all', '전체'], ['grade', '이번 학년'], ['year', '최근 1년']];
  var state = { period: 'all', subject: '', a: '', b: '' };

  function card(cls, title, tag, body) { return '<section class="card ' + cls + '"><div class="ch"><b>' + U.esc(title) + '</b>' + (tag ? '<span class="tag">' + U.esc(tag) + '</span>' : '') + '</div>' + body + '</section>'; }
  function tile(l, v, s) { return '<div class="tile"><em>' + U.esc(l) + '</em><b>' + U.esc(v === null || v === undefined || v === '' ? '—' : v) + '</b><span>' + U.esc(s || '') + '</span></div>'; }
  function chips(name, list, cur) {
    return '<div class="chips" role="group">' + list.map(function (x) { return '<button type="button" class="fchip' + (x[0] === cur ? ' on' : '') + '" aria-pressed="' + (x[0] === cur) + '" data-' + name + '="' + U.esc(x[0]) + '">' + U.esc(x[1]) + '</button>'; }).join('') + '</div>';
  }
  function english(ach) {
    var sr = ach.ren.sr || {}, ar = ach.ren.ar || {}, rn = ach.readn || {}, st = rn.stage || {};
    return '<div class="tiles">' + tile('SR 지수(SS)', sr.ss, sr.asOf ? U.fmtDate(sr.asOf) : '') + tile('SR 백분위(PR)', sr.pr, sr.zpd ? 'ZPD ' + sr.zpd : '') +
      tile('AR 퀴즈 평균', ar.quizAvg >= 0 ? ar.quizAvg + '%' : '', ar.quizGoal ? '목표 ' + ar.quizGoal + '%' : '') + tile('AR 통과', ar.pass >= 0 ? ar.pass + '권' : '', ar.attempts ? ar.attempts + '회 응시' : '') +
      tile('리딩앤 레벨', rn.level >= 0 ? 'Lv.' + rn.level : '', st.total ? st.name + ' ' + st.done + '/' + st.total : '') + '</div>';
  }
  function seriesCard(s, i) {
    if (!s.unit) return card('span-6', s.name, s.subject, '<p class="muted">만점이나 백분위가 빠진 회차가 있어 선으로 비교하지 않았어요.</p><table class="ct"><tbody>' + s.exams.map(function (e) {
      return '<tr><td>' + U.fmtDate(e.when) + '</td><td>' + U.esc(e.title) + '</td><td>' + (e.score !== null ? e.score + (e.max ? '/' + e.max : '') + '점' : '—') + '</td></tr>'; }).join('') + '</tbody></table>');
    var x = I.UNIT[s.unit], p = s.points[0];
    return card('span-6', s.name, [s.subject, x.name].filter(Boolean).join(' · '), s.points.length < 2 ? '<div class="tiles">' + tile(I.whenText(p), p.value + x.suffix, p.note) + '</div><p class="muted">한 번 더 보면 추이가 그려져요.</p>' : '<div data-line="' + i + '"></div>');
  }

  /* 시험 비교. 점수 차이는 만점이 같을 때만, 백분위 차이는 같은 시험끼리만 계산한다 */
  function compare(d) {
    var l = d.exams.slice().reverse();
    if (l.length < 2) return card('span-12', '시험 비교', '', '<p class="muted">이 조건에 맞는 시험이 두 개 이상이면 나란히 비교할 수 있어요.</p>');
    function find(id) { return l.filter(function (e) { return e.id === id; })[0]; }
    var b = find(state.b) || l[0], a = find(state.a);
    if (!a || a === b) a = l.filter(function (e) { return e !== b && b.series && e.series === b.series && e.when <= b.when; })[0] || l.filter(function (e) { return e !== b; })[0];
    state.a = a.id; state.b = b.id;
    function pick(k, cur) { return '<select data-pick="' + k + '" aria-label="' + (k === 'a' ? '이전 시험' : '비교할 시험') + '">' + l.map(function (e) { return '<option value="' + U.esc(e.id) + '"' + (e === cur ? ' selected' : '') + '>' + U.esc(I.whenText(e) + ' ' + e.title) + '</option>'; }).join('') + '</select>'; }
    function row(n, x, y, suf, ok, dsuf) {
      if (x === null && y === null) return '';
      return '<tr><th scope="row">' + U.esc(n) + '</th><td>' + (x === null ? '—' : x + suf) + '</td><td>' + (y === null ? '—' : y + suf) + '</td><td>' + (ok && x !== null && y !== null ? I.signed(y - x, dsuf || suf) : '—') + '</td></tr>';
    }
    var same = !!a.series && a.series === b.series, ua = I.examUnits(d, a), ub = I.examUnits(d, b), names = Object.keys(ub).concat(Object.keys(ua).filter(function (k) { return !(k in ub); }));
    return card('span-12', '시험 비교', '', '<div class="tblw"><table class="ct cmp"><thead><tr><th></th><th>' + pick('a', a) + '</th><th>' + pick('b', b) + '</th><th>차이</th></tr></thead><tbody>' +
      row('점수', a.score, b.score, '점', a.max && a.max === b.max) + row('만점', a.max, b.max, '점', false) + row('전국 평균', a.avg, b.avg, '점', false) + row('백분위', a.percentile, b.percentile, '%', same, '%p') +
      names.map(function (n) { return row('단원 · ' + n, n in ua ? ua[n] : null, n in ub ? ub[n] : null, '%', true, '%p'); }).join('') + '</tbody></table></div>' +
      '<p class="muted">시험지가 다르면 점수를 바로 뺄 수 없어서, 점수 차이는 만점이 같을 때만, 백분위 차이는 같은 시험끼리만 계산해요.</p>');
  }
  function openUnit(d, u) {
    var exam = {}, unit = {}, book = {};
    d.exams.forEach(function (e) { exam[e.id] = e.title; }); d.books.forEach(function (b) { book[b.id] = b.title; }); d.units.forEach(function (x) { unit[x.id] = book[x.book_id]; });
    var ids = {}; u.wrong.forEach(function (q) { if (q.scan_id) ids[q.scan_id] = 1; });
    var dlg = window.StudyForm.sheet([u.subject, u.name].filter(Boolean).join(' · '), '<p class="lead">' + u.n + '문항 · 정답률 ' + u.rate + '% · ' + U.esc(u.sources.join(', ')) + '</p>' +
      (u.wrong.length ? '<div class="tblw"><table class="ct"><thead><tr><th>번호</th><th>출처</th><th>결과</th><th>원인</th><th>메모</th></tr></thead><tbody>' + u.wrong.map(function (q) {
        return '<tr><td>' + U.esc(q.q_no || '—') + '</td><td>' + U.esc(exam[q.assessment_id] || unit[q.book_unit_id] || '') + '</td><td>' + D.RESULT[q.result] + '</td><td>' + (D.CAUSE[q.error_cause] || '—') + '</td><td>' + U.esc(q.note) + '</td></tr>'; }).join('') + '</tbody></table></div>'
        : '<p class="muted">문항별 기록은 없어요. 스캔을 검수해 확정하면 틀린 문항이 여기에 보여요.</p>') + '<div data-ev></div>', { wide: true });
    window.StudyRecords.evidence(dlg.querySelector('[data-ev]'), d.scans.filter(function (s) { return ids[s.id]; }));
  }

  function render(el) {
    return I.load().then(function (all) {
      var subs = {}; all.exams.concat(all.books).forEach(function (x) { if (x.subject) subs[x.subject] = 1; }); if (all.sr.length) subs['영어'] = 1;
      if (!subs[state.subject]) state.subject = '';
      function draw() {
        var d = I.scope(all, { range: I.range(state.period), subject: state.subject }), ss = I.series(d), us = I.units(d), cs = I.causes(d);
        var kma = d.exams.filter(function (e) { return e.units && e.units.length; }).pop(), loose = d.exams.filter(function (e) { return !e.series; }).length;
        el.innerHTML = I.cardsHtml(all) + '<div class="flt">' + chips('period', PERIOD, state.period) + chips('subject', [['', '모든 과목']].concat(Object.keys(subs).map(function (s) { return [s, s]; })), state.subject) + '</div><div class="grid">' +
          (ss.map(seriesCard).join('') || card('span-12', '성적 추이', '', '<p class="muted">이 조건에 맞는 시험이 없어요.</p>')) +
          (state.period !== 'all' && ss.length ? '<p class="muted span-12">비교할 수 있도록 기간 바로 앞의 시험 한 번을 함께 그렸어요.</p>' : '') +
          (loose ? '<p class="muted span-12">비교 묶음이 비어 있는 시험이 ' + loose + '개 있어요. 같은 시험끼리 비교 묶음을 똑같이 적으면 추이가 그려져요.</p>' : '') +
          compare(d) +
          card('span-7', '단원별 정답률', '낮은 순', (us.length ? C.bars(us.map(function (u) { return { key: u.key, label: u.name, sub: [u.subject, u.n + '문항', u.enough ? '' : '문항이 적어 참고만'].filter(Boolean).join(' · '), pct: u.rate, value: u.rate + '%', low: u.low }; })) +
            '<p class="muted">부분점수는 반으로 셉니다. ' + I.RULE.minQ + '문항 이상이고 ' + I.RULE.weak + '% 미만이면 주의로 표시해요.</p>' : '<p class="muted">시험 문항을 확정하거나 서재에 단원별 맞은 수를 적으면 여기에 모여요.</p>') +
            (kma ? '<h3 class="sub">KMA ' + U.esc(I.whenText(kma)) + ' 단원별</h3>' + C.bars(kma.units.map(function (u) { return { label: u.name, sub: '문항 수 모름', pct: u.rate, value: u.rate + '%' }; })) : '')) +
          card('span-5', '오답 원인', cs.wrong ? '오답 ' + cs.wrong + '개' : '', cs.known ? C.bars(cs.rows.map(function (r) { return { label: r.label, sub: r.n + '개', pct: r.pct, value: r.pct + '%' }; })) + (cs.none ? '<p class="muted">원인을 적지 않은 오답 ' + cs.none + '개는 비율에서 뺐어요.</p>' : '')
            : '<p class="muted">검수 화면에서 오답 원인을 고르면 비율이 보여요.</p>') +
          (!state.subject || state.subject === '영어' ? card('span-12', '영어 현황', '현재 값 · 기간과 무관', english(all.ach)) : '') + '</div>';
        ss.forEach(function (s, i) { var b = el.querySelector('[data-line="' + i + '"]'); if (b) C.line(b, s); });
        el.onclick = function (e) {
          var t = e.target.closest('[data-period],[data-subject],[data-bar]'); if (!t) return;
          if (t.dataset.bar) { openUnit(d, us.filter(function (u) { return u.key === t.dataset.bar; })[0]); return; }
          var k = 'period' in t.dataset ? 'period' : 'subject'; state[k] = t.dataset[k]; draw();
          el.querySelector('[data-' + k + '][aria-pressed=true]').focus();
        };
        el.onchange = function (e) { var k = e.target.dataset.pick; if (k) { state[k] = e.target.value; draw(); el.querySelector('[data-pick=' + k + ']').focus(); } };
      }
      draw();
    });
  }
  window.StudyApp.tab('analysis', { render: render });
})();
