/* 상담노트(부모 전용): 상담·관찰 메모 등록, 기관·과목·기간·검색, 다음에 할 일 */
(function () {
  'use strict';
  var S = window.StudySupa, U = window.StudyUtil, F = window.StudyForm;
  var KINDS = { academy: { label: '학원 상담', emoji: '🏫' }, school: { label: '학교 상담', emoji: '🎒' }, home: { label: '가정 학습', emoji: '🏠' }, observation: { label: '관찰 메모', emoji: '🔎' } };
  var state = { kind: '', org: '', subject: '', q: '', open: false };

  function split(s) { var o = []; String(s || '').split(/[,\n]/).forEach(function (x) { x = x.trim().replace(/^#/, ''); if (x && o.indexOf(x) < 0) o.push(x); }); return o; }
  function uniq(list) { return list.filter(function (x, i) { return x && list.indexOf(x) === i; }).sort(); }
  function title(n) { return n.title || [n.org, KINDS[n.kind].label].filter(Boolean).join(' '); }
  function todo(n) { return !n.done && !!(n.next_actions || n.follow_up_on); }

  function form(row, notes, done) {
    var v = row ? Object.assign({}, row, { subjects: row.subjects.join(', '), tags: row.tags.join(', ') }) : { note_date: U.today(), kind: 'academy' };
    F.open({
      title: row ? '상담 메모 수정' : '상담 메모 추가', value: v,
      fields: [
        { key: 'note_date', label: '날짜', type: 'date', required: true, half: true },
        { key: 'kind', label: '종류', type: 'select', options: Object.keys(KINDS).map(function (k) { return [k, KINDS[k].label]; }), half: true },
        { key: 'org', label: '기관', half: true, list: uniq(notes.map(function (n) { return n.org; })), placeholder: '예: 위블리스' },
        { key: 'teacher', label: '선생님', half: true, list: uniq(notes.map(function (n) { return n.teacher; })) },
        { key: 'title', label: '제목', placeholder: '비우면 기관과 종류로 표시' },
        { key: 'body', label: '상담 내용', type: 'textarea', rows: 5, hint: '리포트에는 싣지 않아요.' },
        { key: 'strengths', label: '잘하는 점', type: 'textarea', rows: 2 },
        { key: 'cautions', label: '보완할 점', type: 'textarea', rows: 2 },
        { key: 'next_actions', label: '다음에 할 일', type: 'textarea', rows: 2 },
        { key: 'follow_up_on', label: '다시 확인할 날', type: 'date', half: true },
        { key: 'subjects', label: '과목', half: true, placeholder: '쉼표로 구분: 수학, 영어' },
        { key: 'tags', label: '태그', placeholder: '쉼표로 구분: 레벨테스트, 숙제' },
        { key: 'done', label: '다음에 할 일을 마쳤어요', type: 'checkbox' },
        { key: 'pinned', label: '맨 위에 고정', type: 'checkbox' }
      ],
      validate: function (r) { if (!r.title && !r.org && !r.body && !r.strengths && !r.cautions && !r.next_actions) return '제목이나 내용 중 하나는 적어 주세요.'; },
      save: function (r) {
        r.subjects = split(r.subjects); r.tags = split(r.tags);
        return (row ? S.update('study_notes', row.id, r) : S.insert('study_notes', r)).then(done);
      },
      remove: row && function () { return S.remove('study_notes', row.id).then(done); }
    });
  }
  function detail(n, notes, done) {
    var rows = [['날짜', U.fmtDate(n.note_date)], ['종류', KINDS[n.kind].label], ['기관', [n.org, n.teacher].filter(Boolean).join(' · ')], ['과목', n.subjects.join(', ')], ['내용', n.body], ['잘하는 점', n.strengths],
      ['보완할 점', n.cautions], ['다음에 할 일', n.next_actions], ['다시 확인', n.follow_up_on ? U.fmtDate(n.follow_up_on) + (n.done ? '' : ' (' + U.dday(n.follow_up_on) + ')') : ''], ['태그', n.tags.map(function (t) { return '#' + t; }).join(' ')]];
    var d = F.sheet(title(n), '<dl class="info">' + rows.filter(function (r) { return r[1]; }).map(function (r) { return '<dt>' + r[0] + '</dt><dd>' + U.esc(r[1]) + '</dd>'; }).join('') + '</dl>' +
      '<div class="frm-err" role="alert"></div><div class="frm-b">' + (todo(n) ? '<button type="button" class="btn" data-done>할 일 마침</button>' : '') + '<span class="sp"></span><button type="button" class="btn primary" data-edit>수정</button></div>', { wide: true });
    d.querySelector('[data-edit]').onclick = function () { d.close(); form(n, notes, done); };
    var b = d.querySelector('[data-done]');
    if (b) b.onclick = function () {
      b.disabled = true;
      S.update('study_notes', n.id, { done: true }).then(function () { d.close(); return done(); }).catch(function (e) { b.disabled = false; d.querySelector('.frm-err').textContent = '저장하지 못했어요: ' + e.message; });
    };
  }

  function render(el, tools) {
    return S.list('study_notes', { order: '-note_date' }).then(function (notes) {
      function reload() { return render(el, tools); }
      notes.sort(function (a, b) { return (b.pinned - a.pinned) || b.note_date.localeCompare(a.note_date); });
      tools.innerHTML = '<button type="button" class="btn primary">+ 메모 추가</button>';
      tools.firstChild.onclick = function () { form(null, notes, reload); };
      if (!notes.length) { el.onclick = null; el.innerHTML = '<div class="empty"><div class="empty-ic">📝</div><b>아직 메모가 없어요</b><p>학원·학교 상담이나 집에서 관찰한 점을 적어 두세요. 부모만 볼 수 있어요.</p></div>'; return; }
      var orgs = uniq(notes.map(function (n) { return n.org; })), subs = uniq([].concat.apply([], notes.map(function (n) { return n.subjects; })));
      if (orgs.indexOf(state.org) < 0) state.org = ''; if (subs.indexOf(state.subject) < 0) state.subject = '';
      function sel(k, label, list) { return list.length ? '<select data-f="' + k + '" aria-label="' + label + '"><option value="">' + label + ' 전체</option>' + list.map(function (x) { return '<option' + (state[k] === x ? ' selected' : '') + '>' + U.esc(x) + '</option>'; }).join('') + '</select>' : ''; }
      el.innerHTML = '<p class="lead">🔒 부모만 볼 수 있어요. 아이 계정에는 보이지 않습니다.</p><div class="nf"><input type="search" data-f="q" aria-label="메모 검색" placeholder="내용, 선생님, 태그 검색" value="' + U.esc(state.q) + '">' + sel('org', '기관', orgs) + sel('subject', '과목', subs) + '</div><div data-list></div>';
      var box = el.querySelector('[data-list]');
      function draw() {
        var words = state.q.toLowerCase().split(/\s+/).filter(Boolean), kinds = Object.keys(KINDS).filter(function (k) { return notes.some(function (n) { return n.kind === k; }); });
        if (state.kind && kinds.indexOf(state.kind) < 0) state.kind = '';
        var list = notes.filter(function (n) {
          var t = [n.title, n.body, n.org, n.teacher, n.strengths, n.cautions, n.next_actions, n.subjects.join(' '), n.tags.join(' ')].join(' ').toLowerCase();
          return (!state.kind || n.kind === state.kind) && (!state.org || n.org === state.org) && (!state.subject || n.subjects.indexOf(state.subject) >= 0) && (!state.open || todo(n)) && words.every(function (w) { return t.indexOf(w.replace(/^#/, '')) >= 0; });
        });
        if (state.open) list.sort(function (a, b) { return (a.follow_up_on || '9999').localeCompare(b.follow_up_on || '9999'); });
        function chip(k, v, label, n, on) { return '<button type="button" class="fchip' + (on ? ' on' : '') + '" aria-pressed="' + on + '" data-' + k + '="' + v + '">' + label + ' <span>' + n + '</span></button>'; }
        box.innerHTML = '<div class="chips" role="group" aria-label="종류">' + chip('kind', '', '전체', notes.length, !state.kind) + kinds.map(function (k) { return chip('kind', k, KINDS[k].label, notes.filter(function (n) { return n.kind === k; }).length, state.kind === k); }).join('') +
          chip('open', '1', '할 일 남음', notes.filter(todo).length, state.open) + '</div><div class="nl">' + (list.map(function (n) {
            var f = [['👍', n.strengths], ['⚠️', n.cautions], ['➡️', n.next_actions]].filter(function (x) { return x[1]; });
            return '<button type="button" class="card nt" data-n="' + U.esc(n.id) + '"><span class="nt-h"><b>' + (n.pinned ? '📌 ' : '') + KINDS[n.kind].emoji + ' ' + U.esc(title(n)) + '</b>' + (todo(n) && n.follow_up_on ? '<span class="tag' + (U.daysUntil(n.follow_up_on) < 0 ? ' late' : '') + '">확인 ' + U.dday(n.follow_up_on) + '</span>' : n.done ? '<span class="tag">완료</span>' : '') + '</span>' +
              '<span class="nt-m">' + U.esc([U.fmtDate(n.note_date), n.org, n.teacher, n.subjects.join(', ')].filter(Boolean).join(' · ')) + '</span>' + (n.body ? '<span class="nt-b">' + U.esc(n.body) + '</span>' : '') +
              f.map(function (x) { return '<span class="nt-f">' + x[0] + ' ' + U.esc(x[1]) + '</span>'; }).join('') + (n.tags.length ? '<span class="nt-m">' + n.tags.map(function (t) { return '#' + U.esc(t); }).join(' ') + '</span>' : '') + '</button>';
          }).join('') || '<p class="muted">조건에 맞는 메모가 없어요.</p>') + '</div>';
      }
      el.oninput = function (e) { var k = e.target.dataset.f; if (k) { state[k] = e.target.value; draw(); } };
      el.onclick = function (e) {
        var b = e.target.closest('[data-kind],[data-open],[data-n]'); if (!b) return;
        if (b.dataset.n) { detail(notes.filter(function (n) { return n.id === b.dataset.n; })[0], notes, reload); return; }
        var k = 'open' in b.dataset ? 'open' : 'kind';
        if (k === 'open') state.open = !state.open; else state.kind = b.dataset.kind;
        draw(); box.querySelector(k === 'open' ? '[data-open]' : '[data-kind="' + state.kind + '"]').focus();
      };
      draw();
    });
  }
  window.StudyNotes = { KINDS: KINDS, title: title, todo: todo };
  window.StudyApp.tab('notes', { render: render });
})();
