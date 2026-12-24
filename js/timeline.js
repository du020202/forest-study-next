/* 타임라인: 학년별 연대기, 종류 필터, 기록/시험 결과 등록과 수정 */
(function () {
  'use strict';
  var S = window.StudySupa, U = window.StudyUtil, F = window.StudyForm, R = window.StudyRecords;
  var SUBJECTS = ['수학', '영어', '국어', '과학', '한자', '코딩', '예체능'];
  var state = { kind: 'all', asc: false };

  function eventForm(row, done) {
    var kinds = [['award', '수상'], ['cert', '자격·수료'], ['camp', '캠프'], ['milestone', '이벤트'], ['other', '기타']];
    if (row && row.kind === 'exam') kinds.unshift(['exam', '시험']);
    F.open({
      title: row ? '기록 수정' : '기록 추가',
      value: row || { event_date: U.today(), kind: 'award', kid_visible: true },
      fields: [
        { key: 'event_date', label: '날짜', type: 'date', required: true, half: true },
        { key: 'kind', label: '종류', type: 'select', options: kinds, half: true },
        { key: 'title', label: '제목', required: true, placeholder: '예: 교내 과학 탐구대회' },
        { key: 'result_text', label: '결과', half: true, placeholder: '예: 우수상' },
        { key: 'emoji', label: '아이콘', half: true, placeholder: '비우면 종류별 기본값' },
        { key: 'subject', label: '과목', list: SUBJECTS, half: true },
        { key: 'org', label: '기관', half: true },
        { key: 'summary', label: '내용', type: 'textarea', hint: '공개 기록이면 아이도 볼 수 있어요. 민감한 메모는 상담노트에 적어 주세요.' },
        { key: 'kid_visible', label: '아이에게 공개', type: 'checkbox' }
      ],
      save: function (v) { return (row ? S.update('study_events', row.id, v) : S.insert('study_events', v)).then(done); },
      remove: row && function () { return S.remove('study_events', row.id).then(done); }
    });
  }
  function examForm(row, series, done) {
    F.open({
      title: row ? '시험 결과 수정' : '시험 결과 추가',
      value: row || { taken_on: U.today(), kid_visible: false },
      fields: [
        { key: 'taken_on', label: '응시일', type: 'date', required: true, half: true },
        { key: 'subject', label: '과목', list: SUBJECTS, half: true },
        { key: 'title', label: '시험 이름', required: true, placeholder: '예: 12월 월말평가' },
        { key: 'series_key', label: '비교 묶음', list: series, half: true, placeholder: '예: 학원 월말평가', hint: '같은 이름끼리 추이를 비교합니다.' },
        { key: 'org', label: '기관', half: true },
        { key: 'score', label: '점수', type: 'number', step: 'any', min: 0, half: true },
        { key: 'max_score', label: '만점', type: 'number', step: 'any', min: 0, half: true },
        { key: 'percentile', label: '백분위(%)', type: 'number', step: 'any', min: 0, max: 100, half: true, hint: '높을수록 잘한 값' },
        { key: 'rank_text', label: '등수·상', half: true, placeholder: '예: 반 2등' },
        { key: 'level_text', label: '등급·레벨', half: true },
        { key: 'kid_visible', label: '아이에게 공개', type: 'checkbox' }
      ],
      validate: function (v) {
        if (v.score !== null && v.max_score !== null && v.score > v.max_score) return '점수가 만점보다 커요.';
        if (v.score === null && v.percentile === null && !v.rank_text && !v.level_text) return '점수, 백분위, 등수, 등급 중 하나는 적어 주세요.';
      },
      save: function (v) { return (row ? S.update('study_assessments', row.id, v) : S.insert('study_assessments', v)).then(done); },
      remove: row && function () { return S.remove('study_assessments', row.id).then(done); },
      removeText: '이 시험 결과와 딸린 문항 기록을 삭제할까요? 되돌릴 수 없습니다.'
    });
  }

  function detail(i, series, done) {
    var g = U.gradeOf(i.when), src = { ach: '가족 대시보드', event: '직접 등록', exam: '직접 등록', book: '서재' }[i.src];
    var rows = [['날짜', R.whenText(i) + (g ? ' · ' + g.label : '')], ['종류', R.KINDS[i.kind].label], ['결과', i.value], ['정보', i.sub], ['내용', i.note], ['출처', src]];
    if (S.isParent() && i.src !== 'ach') rows.push(['공개', i.hidden ? '부모만' : '아이도 볼 수 있음']);
    var canEdit = S.isParent() && (i.src === 'event' || i.src === 'exam');
    var d = F.sheet(i.emoji + ' ' + i.title,
      '<dl class="info">' + rows.filter(function (r) { return r[1]; }).map(function (r) {
        return '<dt>' + r[0] + '</dt><dd>' + U.esc(r[1]) + '</dd>';
      }).join('') + '</dl>' +
      '<div data-ev></div>' +
      (i.src === 'ach' && S.isParent() ? '<p class="muted">이 기록은 가족 대시보드 성취 탭에서 고칠 수 있어요.</p>' : '') +
      (i.src === 'book' ? '<p><a class="btn" href="#books" data-close>서재에서 보기</a></p>' : '') +
      (canEdit ? '<div class="frm-b"><span class="sp"></span><button type="button" class="btn primary" data-edit>수정</button></div>' : ''));
    R.evidence(d.querySelector('[data-ev]'), i.scans);
    if (canEdit) d.querySelector('[data-edit]').addEventListener('click', function () {
      d.close();
      if (i.src === 'event') eventForm(i.row, done); else examForm(i.row, series, done);
    });
  }

  function groups(items) {
    var by = {};
    items.forEach(function (i) {
      var g = U.gradeOf(i.when), k = g ? (g.n < 1 ? 0 : g.n) : -1;
      (by[k] = by[k] || { n: k, label: g ? g.label : '날짜 없음', year: g && g.n > 0 ? g.schoolYear : null, items: [] }).items.push(i);
    });
    return Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) {
      if (a.n < 0 || b.n < 0) return b.n - a.n;     /* 날짜 없음은 항상 맨 아래 */
      return state.asc ? a.n - b.n : b.n - a.n;
    });
  }
  /* 초1 부터 중1 까지는 기록이 없어도 자리를 보여 준다 */
  function rail(items) {
    var now = U.gradeOf(U.today()).n, cnt = {}, max = 7, h = '', n, label;
    items.forEach(function (i) { var g = U.gradeOf(i.when); if (g && g.n > 0) { cnt[g.n] = (cnt[g.n] || 0) + 1; max = Math.max(max, g.n); } });
    for (n = 1; n <= Math.max(max, now); n++) {
      label = n <= 6 ? '초' + n : n <= 9 ? '중' + (n - 6) : '고' + (n - 9);
      h += '<button type="button" class="stop' + (n === now ? ' now' : '') + '" data-grade="' + n + '"' + (cnt[n] ? '' : ' disabled') + '>' +
        '<b>' + label + '</b><span>' + (cnt[n] ? cnt[n] + '건' : n > now ? '예정' : '0건') + '</span></button>';
    }
    return '<div class="rail" role="group" aria-label="학년으로 이동">' + h + '</div>';
  }

  function render(el, tools) {
    return R.load().then(function (res) {
      var parent = S.isParent(), all = res.items, series = [];
      all.forEach(function (i) { if (i.src === 'exam' && i.row.series_key && series.indexOf(i.row.series_key) < 0) series.push(i.row.series_key); });
      function reload() { return render(el, tools); }

      tools.innerHTML = '<button type="button" class="btn" data-order></button>' +
        (parent ? '<button type="button" class="btn" data-exam>+ 시험 결과</button><button type="button" class="btn primary" data-event>+ 기록 추가</button>' : '');
      if (parent) {
        tools.querySelector('[data-exam]').onclick = function () { examForm(null, series, reload); };
        tools.querySelector('[data-event]').onclick = function () { eventForm(null, reload); };
      }
      tools.querySelector('[data-order]').onclick = function () { state.asc = !state.asc; draw(); };

      function draw() {
        tools.querySelector('[data-order]').textContent = state.asc ? '오래된 순' : '최신 순';
        var used = Object.keys(R.KINDS).filter(function (k) { return all.some(function (i) { return i.kind === k; }); });
        if (state.kind !== 'all' && used.indexOf(state.kind) < 0) state.kind = 'all';
        var list = all.filter(function (i) { return state.kind === 'all' || i.kind === state.kind; });
        if (state.asc) list = list.slice().reverse();
        el.innerHTML = rail(list) +
          '<div class="chips" role="group" aria-label="종류">' + ['all'].concat(used).map(function (k) {
            var n = k === 'all' ? all.length : all.filter(function (i) { return i.kind === k; }).length;
            return '<button type="button" class="fchip' + (state.kind === k ? ' on' : '') + '" aria-pressed="' + (state.kind === k) + '" data-kind="' + k + '">' +
              (k === 'all' ? '전체' : R.KINDS[k].label) + ' <span>' + n + '</span></button>';
          }).join('') + '</div>' +
          (list.length ? groups(list).map(function (g) {
            return '<section class="tl" data-g="' + g.n + '"><header><h2>' + U.esc(g.label) + '</h2>' + (g.year ? '<span>' + g.year + '학년도</span>' : '') + '</header><ol>' +
              g.items.map(function (i) {
                return '<li><button type="button" class="tl-i" data-i="' + all.indexOf(i) + '"><span class="seal">' + U.esc(i.emoji) + '</span>' +
                  '<span class="rt"><b>' + U.esc(i.title) + '</b><span>' + U.esc(i.sub || R.KINDS[i.kind].label) + '</span></span>' +
                  '<span class="rv"><b>' + U.esc(i.value) + '</b><span>' + (i.scans.length ? '📎' + i.scans.length + ' ' : '') + (i.hidden ? '🔒 ' : '') + U.esc(R.whenText(i)) + '</span></span></button></li>';
              }).join('') + '</ol></section>';
          }).join('') : '<div class="empty"><b>아직 기록이 없어요</b>' + (parent ? '<p>오른쪽 위 버튼으로 첫 기록을 추가해 보세요.</p>' : '') + '</div>');
      }
      el.onclick = function (e) {
        var b = e.target.closest('[data-kind],[data-i],[data-grade]');
        if (!b) return;
        if (b.dataset.kind) { state.kind = b.dataset.kind; draw(); }
        else if (b.dataset.i) detail(all[+b.dataset.i], series, reload);
        else el.querySelector('[data-g="' + b.dataset.grade + '"]').scrollIntoView({ behavior: 'smooth', block: 'start' });
      };
      draw();
    });
  }
  window.StudyApp.tab('timeline', { render: render });
})();
