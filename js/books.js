/* 서재: 진행중 / 완독 / 보류 3단, 책 상세와 단원별 정답률 */
(function () {
  'use strict';
  var S = window.StudySupa, U = window.StudyUtil, F = window.StudyForm;
  var STATUS = [['active', '진행중'], ['done', '완독'], ['hold', '보류']];
  var SUBJECTS = ['수학', '영어', '국어', '과학', '한자'];
  var WEAK = 70;       /* 이 정답률(%) 미만이면 주의 표시 */
  var state = { subject: '' };

  function rate(units) {
    var t = 0, c = 0;
    units.forEach(function (u) { if (u.total_q && u.correct_q !== null) { t += u.total_q; c += u.correct_q; } });
    return t ? Math.round(c / t * 100) : null;
  }
  function days(b) {
    var a = U.parseDate(b.started_on), z = U.parseDate(b.finished_on || (b.status === 'active' ? U.today() : ''));
    return a && z && z >= a ? Math.round((z - a) / 86400000) + 1 : null;
  }
  function period(b) {
    var n = days(b);
    if (!b.started_on && !b.finished_on) return '';
    return (U.fmtDate(b.started_on) || '?') + ' ~ ' + U.fmtDate(b.finished_on) + (n ? ' (' + n + '일' + (b.finished_on ? '' : '째') + ')' : '');
  }
  function stars(n) { return n ? '<span class="stars" aria-label="난이도 5점 중 ' + n + '점">' + '★★★★★'.slice(0, n) + '<i>' + '★★★★★'.slice(n) + '</i></span>' : ''; }
  function info(b) { return [b.publisher, b.series, b.level_text].filter(Boolean).join(' · '); }
  function rateBar(p) {
    return '<div class="rate' + (p < WEAK ? ' low' : '') + '"><div class="bar"><i style="width:' + p + '%"></i></div><b>' + p + '%</b></div>';
  }

  function bookForm(row, books, done) {
    function uniq(k) { var o = {}; books.forEach(function (b) { if (b[k]) o[b[k]] = 1; }); return Object.keys(o); }
    F.open({
      title: row ? '문제집 수정' : '문제집 추가',
      value: row || { status: 'active', started_on: U.today(), kid_visible: true, subject: state.subject },
      fields: [
        { key: 'title', label: '제목', required: true, placeholder: '예: 최상위 수학 4-1' },
        { key: 'subject', label: '과목', list: SUBJECTS, half: true },
        { key: 'status', label: '상태', type: 'select', options: STATUS, half: true },
        { key: 'publisher', label: '출판사', list: uniq('publisher'), half: true },
        { key: 'series', label: '시리즈', list: uniq('series'), half: true },
        { key: 'level_text', label: '단계', half: true, placeholder: '예: 4-1 심화' },
        { key: 'difficulty', label: '난이도', type: 'select', nullable: true, half: true, options: [['', '선택 안 함'], [1, '★ 쉬움'], [2, '★★'], [3, '★★★ 보통'], [4, '★★★★'], [5, '★★★★★ 어려움']] },
        { key: 'started_on', label: '시작일', type: 'date', half: true },
        { key: 'finished_on', label: '완료일', type: 'date', half: true, hint: '완독인데 비우면 오늘로 저장해요.' },
        { key: 'parent_note', label: '부모 한줄평', hint: '공개한 책이면 아이도 볼 수 있어요.' },
        { key: 'kid_note', label: '아이 한줄평' },
        { key: 'next_reco', label: '다음 추천 단계' },
        { key: 'kid_visible', label: '아이에게 공개', type: 'checkbox' }
      ],
      validate: function (v) {
        if (v.status === 'done' && !v.finished_on) v.finished_on = U.today();
        if (v.status !== 'done' && v.finished_on) return '완료일이 있으면 상태를 완독으로 바꾸거나 완료일을 비워 주세요.';
        if (v.started_on && v.finished_on && v.finished_on < v.started_on) return '완료일이 시작일보다 빨라요.';
      },
      save: function (v) {
        if (v.difficulty !== null) v.difficulty = +v.difficulty;
        return (row ? S.update('study_books', row.id, v) : S.insert('study_books', v)).then(done);
      },
      remove: row && function () { return S.remove('study_books', row.id).then(done); },
      removeText: '이 문제집과 단원 기록을 모두 삭제할까요? 되돌릴 수 없습니다.'
    });
  }

  function unitRow(u) {
    function inp(k, type, label, v) {
      return '<td><input type="' + type + '" data-k="' + k + '" aria-label="' + label + '" value="' + U.esc(v === null || v === undefined ? '' : v) + '"' + (type === 'number' ? ' min="0" step="1"' : '') + '></td>';
    }
    return '<tr data-id="' + U.esc(u.id) + '">' + inp('title', 'text', '단원', u.title) + inp('correct_q', 'number', '맞은 수', u.correct_q) +
      inp('total_q', 'number', '전체 문항', u.total_q) + '<td class="pct"></td>' + inp('done_on', 'date', '푼 날', u.done_on) +
      '<td><button type="button" class="btn ghost" data-rm aria-label="단원 삭제">✕</button></td></tr>';
  }
  /* 부모용 단원 편집표. 표 전체를 한 번에 저장한다 */
  function unitEditor(d, b, units, done) {
    var box = d.querySelector('[data-units]');
    box.innerHTML = '<div class="tblw"><table class="tbl"><thead><tr><th>단원</th><th>맞은 수</th><th>전체</th><th>정답률</th><th>푼 날</th><th></th></tr></thead><tbody>' +
      units.map(unitRow).join('') + '</tbody></table></div><div class="frm-err" role="alert"></div>' +
      '<div class="frm-b"><button type="button" class="btn" data-add>+ 단원</button><span class="sp"></span><button type="button" class="btn primary" data-save>단원 저장</button></div>';
    var tb = box.querySelector('tbody'), err = box.querySelector('.frm-err'), save = box.querySelector('[data-save]');
    function rows() {
      return Array.prototype.map.call(tb.rows, function (tr, i) {
        var o = { id: tr.dataset.id, book_id: b.id, idx: i }, bad = false;
        Array.prototype.forEach.call(tr.querySelectorAll('[data-k]'), function (n) {
          var v = n.value.trim(), k = n.dataset.k;
          if (n.validity.badInput || !n.validity.valid) bad = true;
          o[k] = k === 'title' ? v : v === '' ? null : k === 'done_on' ? v : +v;
        });
        return { row: o, tr: tr, bad: bad };
      });
    }
    function paint() {
      rows().forEach(function (r) {
        var o = r.row, p = o.total_q && o.correct_q !== null ? Math.round(o.correct_q / o.total_q * 100) : null, c = r.tr.querySelector('.pct');
        c.textContent = p === null ? '—' : p + '%'; c.classList.toggle('low', p !== null && p < WEAK);
      });
    }
    function snap() { return JSON.stringify(rows().map(function (r) { return r.row; })); }
    var first = snap();
    box.addEventListener('input', paint);
    box.addEventListener('click', function (e) {
      if (e.target.closest('[data-rm]')) { e.target.closest('tr').remove(); return; }
      if (e.target.closest('[data-add]')) {
        tb.insertAdjacentHTML('beforeend', unitRow({ id: crypto.randomUUID(), title: '' })); paint();
        tb.lastElementChild.querySelector('input').focus(); return;
      }
      if (!e.target.closest('[data-save]')) return;
      var list = rows(), msg = '';
      list.forEach(function (r) {
        if (msg) return;
        var n = r.row.title || (r.row.idx + 1) + '번째 단원';
        if (r.bad) msg = n + ': 숫자나 날짜를 확인해 주세요.';
        else if (!r.row.title) msg = n + ': 이름을 적어 주세요.';
        else if (r.row.correct_q !== null && r.row.total_q === null) msg = n + ': 전체 문항 수를 적어 주세요.';
        else if (r.row.correct_q !== null && r.row.correct_q > r.row.total_q) msg = n + ': 맞은 수가 전체보다 많아요.';
      });
      err.textContent = msg;
      if (msg) return;
      var keep = {}; list.forEach(function (r) { keep[r.row.id] = 1; });
      var gone = units.filter(function (u) { return !keep[u.id]; }).map(function (u) { return u.id; });
      if (gone.length && !confirm('단원 ' + gone.length + '개를 삭제하고 저장할까요?')) return;
      save.disabled = true;
      S.upsert('study_book_units', list.map(function (r) { return r.row; }))
        .then(function () { return S.removeMany('study_book_units', gone); })
        .then(function () { first = snap(); d.close(); return done(); })
        .catch(function (x) { save.disabled = false; err.textContent = '저장하지 못했어요: ' + x.message; });
    });
    paint();
    return function () { return snap() !== first; };
  }

  function detail(b, units, books, scans, done) {
    var parent = S.isParent(), p = rate(units), dirty = null;
    var rows = [['과목', b.subject], ['교재', info(b)], ['기간', period(b)], ['부모 한줄평', b.parent_note], ['아이 한줄평', b.kid_note], ['다음 추천', b.next_reco]];
    var d = F.sheet(b.title,
      '<dl class="info">' + rows.filter(function (r) { return r[1]; }).map(function (r) { return '<dt>' + r[0] + '</dt><dd>' + U.esc(r[1]) + '</dd>'; }).join('') +
      (b.difficulty ? '<dt>난이도</dt><dd>' + stars(b.difficulty) + '</dd>' : '') + '</dl>' +
      (parent ? '<div class="frm-b">' + STATUS.filter(function (s) { return s[0] !== b.status; }).map(function (s) {
        return '<button type="button" class="btn" data-to="' + s[0] + '">' + s[1] + (s[0] === 'hold' ? '로' : '으로') + ' 이동</button>';
      }).join('') + '<span class="sp"></span><button type="button" class="btn" data-edit>정보 수정</button></div>' : '') +
      '<h3 class="sub">단원별 정답률' + (p === null ? '' : ' · 전체 ' + p + '%') + '</h3><div data-units>' +
      (parent ? '' : units.length ? '<ul class="units">' + units.map(function (u) {
        var q = rate([u]); return '<li><span>' + U.esc(u.title) + '</span>' + (q === null ? '<span class="muted">기록 없음</span>' : rateBar(q)) + '</li>';
      }).join('') + '</ul>' : '<p class="muted">단원 기록이 없어요.</p>') + '</div><div data-ev></div>',
      { wide: true, dirty: function () { return dirty && dirty(); } });
    window.StudyRecords.evidence(d.querySelector('[data-ev]'), scans);
    if (!parent) return;
    dirty = unitEditor(d, b, units, done);
    d.addEventListener('click', function (e) {
      var to = e.target.closest('[data-to]'), ed = e.target.closest('[data-edit]');
      if (!to && !ed) return;
      if (dirty() && !confirm('저장하지 않은 단원 내용이 있어요. 계속할까요?')) return;
      if (ed) { d.close(); bookForm(b, books, done); return; }
      var patch = { status: to.dataset.to };
      if (patch.status === 'done') patch.finished_on = b.finished_on || U.today(); else patch.finished_on = null;
      if (patch.status === 'active' && !b.started_on) patch.started_on = U.today();
      to.disabled = true;
      S.update('study_books', b.id, patch).then(function () { d.close(); return done(); }).catch(function (x) {
        to.disabled = false; d.querySelector('.frm-err').textContent = '바꾸지 못했어요: ' + x.message;
      });
    });
  }

  function card(b, units) {
    var p = rate(units), weak = units.filter(function (u) { var q = rate([u]); return q !== null && q < WEAK; }).length;
    var note = b.parent_note || b.kid_note;
    return '<button type="button" class="book" data-b="' + b.id + '"><span class="bk-t"><b>' + U.esc(b.title) + '</b>' + (b.kid_visible ? '' : '<span aria-label="부모만">🔒</span>') + '</span>' +
      '<span class="bk-m">' + U.esc([b.subject, info(b)].filter(Boolean).join(' · ')) + ' ' + stars(b.difficulty) + '</span>' +
      (period(b) ? '<span class="bk-m">' + U.esc(period(b)) + '</span>' : '') + (p === null ? '' : rateBar(p)) +
      (units.length ? '<span class="bk-m">단원 ' + units.length + '개' + (weak ? ' · <em>주의 ' + weak + '개</em>' : '') + '</span>' : '') +
      (note ? '<span class="bk-n">“' + U.esc(note) + '”</span>' : '') +
      (b.next_reco ? '<span class="bk-m">다음 → ' + U.esc(b.next_reco) + '</span>' : '') + '</button>';
  }

  function render(el, tools) {
    return Promise.all([S.list('study_books', { order: '-updated_at' }), S.list('study_book_units', { order: 'idx' }),
      S.list('study_scans', { eq: { status: 'confirmed' }, order: 'page_no', select: 'id,path,thumb_path,book_id' })]).then(function (r) {
      var books = r[0], by = {}, parent = S.isParent();
      r[1].forEach(function (u) { (by[u.book_id] = by[u.book_id] || []).push(u); });
      function reload() { return render(el, tools); }
      tools.innerHTML = parent ? '<button type="button" class="btn primary">+ 문제집 추가</button>' : '';
      if (parent) tools.firstChild.onclick = function () { bookForm(null, books, reload); };

      function draw() {
        var subs = []; books.forEach(function (b) { if (b.subject && subs.indexOf(b.subject) < 0) subs.push(b.subject); });
        if (subs.indexOf(state.subject) < 0) state.subject = '';
        var cols = STATUS.filter(function (s) { return parent || s[0] !== 'hold' || books.some(function (b) { return b.status === 'hold'; }); });
        el.innerHTML = (subs.length > 1 ? '<div class="chips" role="group" aria-label="과목">' + [''].concat(subs).map(function (s) {
          return '<button type="button" class="fchip' + (s === state.subject ? ' on' : '') + '" aria-pressed="' + (s === state.subject) + '" data-s="' + U.esc(s) + '">' + U.esc(s || '전체') + '</button>';
        }).join('') + '</div>' : '') +
          '<div class="shelf" style="--cols:' + cols.length + '">' + cols.map(function (s) {
            var list = books.filter(function (b) { return b.status === s[0] && (!state.subject || b.subject === state.subject); });
            if (s[0] === 'done') list.sort(function (a, b) { return String(b.finished_on || '').localeCompare(String(a.finished_on || '')); });
            return '<section class="col"><header><h2>' + s[1] + '</h2><span class="tag">' + list.length + '권</span></header>' +
              (list.map(function (b) { return card(b, by[b.id] || []); }).join('') || '<p class="col-e">비어 있어요</p>') + '</section>';
          }).join('') + '</div>';
      }
      el.onclick = function (e) {
        var c = e.target.closest('[data-s]'), k = e.target.closest('[data-b]');
        if (c) { state.subject = c.dataset.s; draw(); }
        else if (k) { var b = books.filter(function (x) { return x.id === k.dataset.b; })[0]; detail(b, by[b.id] || [], books, r[2].filter(function (s) { return s.book_id === b.id; }), reload); }
      };
      draw();
    });
  }
  window.StudyApp.tab('books', { render: render });
})();
