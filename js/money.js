/* 지출·일정(부모): D-Day 일정(직접 등록 + 연동), 교육 지출과 분기·연간 합계 */
(function () {
  'use strict';
  var S = window.StudySupa, U = window.StudyUtil, F = window.StudyForm, C = window.StudyChart;
  var PLAN = { contest: ['대회', '🏆'], camp: ['캠프', '⛺'], exam: ['시험', '✏️'], academy: ['학원', '🏫'], other: ['기타', '📌'] };
  var CAT = { contest_fee: '응시료', camp: '캠프', academy: '학원', book: '교재', material: '교구·준비물', other: '기타' };
  var ST = { planned: '예정', done: '완료', canceled: '취소' };
  var state = { year: null, cat: '', q: 0, past: false };

  function opts(o) { return Object.keys(o).map(function (k) { return [k, Array.isArray(o[k]) ? o[k][0] : o[k]]; }); }
  function uniq(l) { return l.filter(function (x, i) { return x && l.indexOf(x) === i; }).sort(); }
  function sum(l) { return l.reduce(function (s, x) { return s + (+x.amount || 0); }, 0); }
  function quarter(d) { return Math.ceil(+d.slice(5, 7) / 3); }

  function planForm(row, done) {
    F.open({
      title: row ? '일정 수정' : '일정 추가', value: row || { plan_date: U.today(), kind: 'contest', status: 'planned', kid_visible: true },
      fields: [
        { key: 'plan_date', label: '날짜', type: 'date', required: true, half: true },
        { key: 'kind', label: '종류', type: 'select', options: opts(PLAN), half: true },
        { key: 'title', label: '일정', required: true, placeholder: '예: KMA 본선' },
        { key: 'org', label: '기관', half: true }, { key: 'emoji', label: '아이콘', half: true, placeholder: '비우면 종류별 기본값' },
        { key: 'status', label: '상태', type: 'select', options: opts(ST), half: true },
        { key: 'note', label: '메모', type: 'textarea', hint: '아이에게 공개한 일정이면 이 메모도 아이 계정에서 읽을 수 있어요.' },
        { key: 'kid_visible', label: '아이에게 공개', type: 'checkbox' }
      ],
      save: function (v) { return (row ? S.update('study_plans', row.id, v) : S.insert('study_plans', v)).then(done); },
      remove: row && function () { return S.remove('study_plans', row.id).then(done); }, removeText: '이 일정을 삭제할까요? 연결한 지출은 남습니다.'
    });
  }
  function expForm(row, d, done) {
    var edit = row && row.id;
    F.open({
      title: edit ? '지출 수정' : '지출 추가', value: row || { spent_on: U.today(), category: 'academy' },
      fields: [
        { key: 'spent_on', label: '날짜', type: 'date', required: true, half: true },
        { key: 'category', label: '분류', type: 'select', options: opts(CAT), half: true },
        { key: 'title', label: '항목', required: true, list: uniq(d.exps.map(function (x) { return x.title; })), placeholder: '예: 1월 학원비' },
        { key: 'amount', label: '금액(원)', type: 'number', required: true, min: 0, max: 2000000000, step: 1, half: true },
        { key: 'subject', label: '과목', half: true, list: uniq(d.exps.map(function (x) { return x.subject; })) },
        { key: 'org', label: '기관·구입처', list: uniq(d.exps.map(function (x) { return x.org; })) },
        { key: 'plan_id', label: '연결할 일정', type: 'select', nullable: true, half: true, options: [['', '없음']].concat(d.plans.map(function (p) { return [p.id, U.fmtDate(p.plan_date) + ' ' + p.title]; })) },
        { key: 'book_id', label: '연결할 문제집', type: 'select', nullable: true, half: true, options: [['', '없음']].concat(d.books.map(function (b) { return [b.id, b.title]; })) },
        { key: 'memo', label: '메모', type: 'textarea', rows: 2 }
      ],
      save: function (v) {
        return (edit ? S.update('study_expenses', row.id, v) : S.insert('study_expenses', v)).then(function () {
          /* 방금 적은 지출이 보이도록 그 해로 옮긴다 */
          state.year = +v.spent_on.slice(0, 4); if (state.cat !== v.category) state.cat = ''; if (state.q !== quarter(v.spent_on)) state.q = 0; return done();
        });
      },
      remove: edit && function () { return S.remove('study_expenses', row.id).then(done); }
    });
  }
  function expDetail(x, d, done) {
    var p = d.plans.filter(function (y) { return y.id === x.plan_id; })[0], b = d.books.filter(function (y) { return y.id === x.book_id; })[0];
    var rows = [['날짜', U.fmtDate(x.spent_on)], ['분류', CAT[x.category]], ['금액', U.won(x.amount)], ['과목', x.subject], ['기관', x.org], ['일정', p && p.title], ['문제집', b && b.title], ['메모', x.memo]];
    var s = F.sheet(x.title, '<dl class="info">' + rows.filter(function (r) { return r[1]; }).map(function (r) { return '<dt>' + r[0] + '</dt><dd>' + U.esc(r[1]) + '</dd>'; }).join('') + '</dl><div class="frm-b"><button type="button" class="btn" data-copy>오늘 날짜로 복사</button><span class="sp"></span><button type="button" class="btn primary" data-edit>수정</button></div>');
    s.querySelector('[data-edit]').onclick = function () { s.close(); expForm(x, d, done); };
    s.querySelector('[data-copy]').onclick = function () {
      s.close(); expForm({ spent_on: U.today(), category: x.category, title: x.title, amount: x.amount, org: x.org, subject: x.subject, memo: '' }, d, done);
    };
  }

  /* 직접 등록한 일정 + 가족 D-Day + 위블리스 평가 일정(연동, 읽기만) */
  function schedule(d) {
    var l = d.plans.map(function (p) { return { date: p.plan_date, title: p.title, emoji: p.emoji || PLAN[p.kind][1], sub: [PLAN[p.kind][0], p.org].filter(Boolean).join(' · '), row: p, status: p.status }; });
    d.ddays.forEach(function (x) { l.push({ date: x.dday_date, title: x.label, emoji: x.emoji || '📅', sub: '가족 대시보드 D-Day', status: 'planned' }); });
    d.evals.forEach(function (x) { l.push({ date: x.date, title: String(x.title || '').replace(/^\[위블리스\]\s*/, ''), emoji: '✏️', sub: '위블리스 평가', status: 'planned' }); });
    return l.filter(function (x) { return U.parseDate(x.date); }).sort(function (a, b) { return a.date.localeCompare(b.date); });
  }
  function planRow(x, i) {
    var n = U.daysUntil(x.date), late = x.row && x.status === 'planned' && n < 0;
    return '<li class="row"><span class="seal">' + U.esc(x.emoji) + '</span><div class="rt"><b>' + U.esc(x.title) + '</b><p>' + U.esc(U.fmtDate(x.date) + ' · ' + x.sub) + (x.row && !x.row.kid_visible ? ' · 🔒' : '') + '</p></div>' +
      (x.status === 'planned' ? '<b class="dd' + (late ? ' late' : '') + '">' + U.dday(x.date) + '</b>' : '<span class="tag">' + ST[x.status] + '</span>') +
      (x.row ? '<span class="pa">' + (late ? '<button type="button" class="btn ghost" data-pd="' + i + '">완료</button>' : '') + '<button type="button" class="btn ghost" data-pe="' + i + '" aria-label="' + U.esc(x.title) + ' 수정">수정</button></span>' : '') + '</li>';
  }

  function render(el, tools) {
    return Promise.all([S.list('study_plans', { order: 'plan_date' }), S.list('study_expenses', { order: '-spent_on' }), S.list('study_books', { order: 'title', select: 'id,title' }), S.list('family_ddays'), S.feed('weblis')]).then(function (r) {
      var ev = r[4] && r[4].payload && r[4].payload.evals, d = { plans: r[0], exps: r[1], books: r[2], ddays: r[3], evals: Array.isArray(ev) ? ev : [] };
      var sch = schedule(d), now = +U.today().slice(0, 4);
      function reload() { return render(el, tools); }
      tools.innerHTML = '<button type="button" class="btn" data-plan>+ 일정</button><button type="button" class="btn primary" data-exp>+ 지출</button>';
      tools.querySelector('[data-plan]').onclick = function () { planForm(null, reload); };
      tools.querySelector('[data-exp]').onclick = function () { expForm(null, d, reload); };
      if (!state.year) state.year = now;

      function draw() {
        var up = [], past = [], late = [];
        sch.forEach(function (x, i) {
          var n = U.daysUntil(x.date), h = planRow(x, i);
          if (x.status === 'planned' && n >= 0) up.push(h); else if (x.row && x.status === 'planned') late.push(h); else if (x.row) past.unshift(h);
        });
        var years = uniq(d.exps.map(function (x) { return x.spent_on.slice(0, 4); }).concat([String(now), String(state.year)])).reverse();
        var all = d.exps.filter(function (x) { return +x.spent_on.slice(0, 4) === state.year; }), prev = d.exps.filter(function (x) { return +x.spent_on.slice(0, 4) === state.year - 1; }), total = sum(all);
        var inQ = all.filter(function (x) { return !state.q || quarter(x.spent_on) === state.q; }), cats = Object.keys(CAT).map(function (k) { return { k: k, v: sum(inQ.filter(function (x) { return x.category === k; })) }; }).filter(function (x) { return x.v; }).sort(function (a, b) { return b.v - a.v; });
        if (state.cat && !cats.some(function (c) { return c.k === state.cat; })) state.cat = '';
        var qt = sum(inQ), list = inQ.filter(function (x) { return !state.cat || x.category === state.cat; }), months = [], by = {};
        list.forEach(function (x) { var m = x.spent_on.slice(0, 7); if (!by[m]) { by[m] = []; months.push(m); } by[m].push(x); });
        el.innerHTML = '<div class="grid"><section class="card span-12"><div class="ch"><b>다가오는 일정</b></div>' +
          (late.length ? '<h3 class="sub">날짜가 지났어요. 마쳤는지 확인해 주세요</h3><ul class="rows">' + late.join('') + '</ul><h3 class="sub">앞으로</h3>' : '') +
          (up.length ? '<ul class="rows two">' + up.join('') + '</ul>' : '<p class="muted">등록된 일정이 없어요.</p>') +
          (past.length ? '<details class="tv"' + (state.past ? ' open' : '') + '><summary>지난 일정 ' + past.length + '건</summary><ul class="rows two">' + past.join('') + '</ul></details>' : '') + '</section>' +
          '<section class="card span-12"><div class="ch"><b>교육 지출</b><select data-year aria-label="연도">' + years.map(function (y) { return '<option value="' + y + '"' + (+y === state.year ? ' selected' : '') + '>' + y + '년</option>'; }).join('') + '</select></div>' +
          '<div class="tiles mt"><button type="button" class="tile' + (!state.q ? ' on' : '') + '" aria-pressed="' + !state.q + '" data-q="0"><em>' + state.year + '년 합계</em><b>' + U.won(total) + '</b><span>' + (prev.length ? '작년 ' + U.won(sum(prev)) : all.length + '건') + '</span></button>' +
          [1, 2, 3, 4].map(function (q) { var l = all.filter(function (x) { return quarter(x.spent_on) === q; }); return '<button type="button" class="tile' + (state.q === q ? ' on' : '') + '" aria-pressed="' + (state.q === q) + '" data-q="' + q + '"><em>' + q + '분기 (' + (q * 3 - 2) + '~' + q * 3 + '월)</em><b>' + U.won(sum(l)) + '</b><span>' + l.length + '건</span></button>'; }).join('') + '</div></section>' +
          (all.length ? '<section class="card span-5 cat"><div class="ch"><b>분류별</b><span class="tag">' + (state.q ? state.q + '분기' : '연간') + '</span></div>' + (cats.length ? C.bars(cats.map(function (c) { return { key: c.k, label: CAT[c.k], sub: qt ? Math.round(c.v / qt * 100) + '%' : '', pct: c.v / cats[0].v * 100, value: U.won(c.v) }; })) + '<p class="muted">분류를 누르면 내역만 골라 봐요.</p>' : '<p class="muted">이 분기에는 지출이 없어요.</p>') + '</section>' : '') +
          '<section class="card ' + (all.length ? 'span-7' : 'span-12') + '"><div class="ch"><b>내역</b>' + (state.cat ? '<button type="button" class="fchip on" data-clear>' + CAT[state.cat] + ' ✕</button>' : '<span class="tag">' + list.length + '건</span>') + '</div>' +
          (months.map(function (m) {
            return '<h3 class="sub mh"><span>' + U.fmtMonth(m + '-01') + '</span><span>' + U.won(sum(by[m])) + '</span></h3><ul class="rows">' + by[m].map(function (x) {
              return '<li><button type="button" class="row ex" data-x="' + U.esc(x.id) + '"><span class="rt"><b>' + U.esc(x.title) + '</b><p>' + U.esc([U.fmtDate(x.spent_on), CAT[x.category], x.org].filter(Boolean).join(' · ')) + '</p></span><span class="rv"><b>' + U.won(x.amount) + '</b></span></button></li>'; }).join('') + '</ul>';
          }).join('') || '<p class="muted">지출 내역이 없어요. 오른쪽 위에서 추가해 보세요.</p>') + '</section></div>';
        var det = el.querySelector('details'); if (det) det.ontoggle = function () { state.past = det.open; };
      }
      el.onchange = function (e) { if ('year' in e.target.dataset) { state.year = +e.target.value; state.q = 0; draw(); el.querySelector('[data-year]').focus(); } };
      el.onclick = function (e) {
        var b = e.target.closest('[data-pd],[data-pe],[data-q],[data-bar],[data-clear],[data-x]'); if (!b) return;
        var t = b.dataset;
        if (t.pe) planForm(sch[+t.pe].row, reload);
        else if (t.pd) { b.disabled = true; S.update('study_plans', sch[+t.pd].row.id, { status: 'done' }).then(reload).catch(function (x) { b.disabled = false; alert('저장하지 못했어요: ' + x.message); }); }
        else if (t.x) expDetail(d.exps.filter(function (x) { return x.id === t.x; })[0], d, reload);
        else if (t.q) { state.q = +t.q; draw(); el.querySelector('[data-q="' + state.q + '"]').focus(); }
        else { state.cat = t.bar && t.bar !== state.cat ? t.bar : ''; draw(); }
      };
      draw();
    });
  }
  window.StudyApp.tab('money', { render: render });
})();
