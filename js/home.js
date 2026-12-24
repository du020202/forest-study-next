/* 홈: 최근 성취(가족 대시보드 연동), 다가오는 일정, (부모) 검수 대기와 보관 용량 */
(function () {
  'use strict';
  var S = window.StudySupa, U = window.StudyUtil, A = window.StudyAch, cfg = window.STUDY_CONFIG || {};

  function card(cls, title, tag, body) {
    return '<section class="card ' + cls + '"><div class="ch"><b>' + title + '</b>' +
      (tag ? '<span class="tag">' + tag + '</span>' : '') + '</div>' + body + '</section>';
  }
  function achCard(ach) {
    if (!ach.linked && !ach.records.length) {
      return card('span-7', '최근 성취', '연동 대기',
        '<p class="muted">가족 대시보드 성취 데이터가 아직 도착하지 않았어요. 피클이 다음에 동기화하면 여기에 나타납니다.</p>');
    }
    var rows = ach.records.slice(0, 6).map(function (r) {
      var g = U.gradeOf(r.when), c = A.cat(r.cat);
      return '<li class="row"><span class="seal">' + U.esc(r.emoji || '🏅') + '</span>' +
        '<div class="rt"><b>' + U.esc(r.name) + '</b><p>' + U.esc([c.label, r.sub].filter(Boolean).join(' · ')) + '</p></div>' +
        '<div class="rv"><b>' + U.esc(r.value) + '</b><p>' + U.esc(r.monthOnly ? U.fmtMonth(r.when) : U.fmtDate(r.when)) + (g ? ' · ' + g.label : '') + '</p></div></li>';
    }).join('');
    return card('span-7', '최근 성취', '가족 대시보드 연동 · ' + ach.records.length + '건',
      rows ? '<ul class="rows">' + rows + '</ul>' : '<p class="muted">기록이 없어요.</p>');
  }
  function indexCard(ach) {
    var sr = (ach.ren.sr || {}), ar = (ach.ren.ar || {}), rn = ach.readn || {};
    function tile(label, value, sub) {
      return '<div class="tile"><em>' + label + '</em><b>' + U.esc(value === null || value === undefined || value === '' ? '—' : value) + '</b><span>' + U.esc(sub || '') + '</span></div>';
    }
    return card('span-5', '영어 지수', 'SR · AR · 리딩앤',
      '<div class="tiles">' +
      tile('SR 지수(SS)', sr.ss, sr.asOf ? U.fmtDate(sr.asOf) : '') +
      tile('SR 학년 수준(GE)', sr.ge, sr.zpd ? 'ZPD ' + sr.zpd : '') +
      tile('AR 퀴즈 평균', ar.quizAvg !== undefined && ar.quizAvg !== null ? ar.quizAvg + '%' : '', ar.pass !== undefined ? '통과 ' + ar.pass + '권' : '') +
      tile('리딩앤 레벨', rn.level !== undefined && rn.level !== null ? 'Lv.' + rn.level : '', rn.stage && rn.stage.name ? rn.stage.name : '') +
      '</div>');
  }
  function planCard(plans, ddays) {
    var list = plans.map(function (p) { return { date: p.plan_date, label: p.title, emoji: p.emoji || '📌', sub: p.org }; })
      .concat(ddays.map(function (d) { return { date: d.dday_date, label: d.label, emoji: d.emoji || '📅', sub: '가족 D-Day' }; }))
      .filter(function (x) { var n = U.daysUntil(x.date); return n !== null && n >= 0; })
      .sort(function (a, b) { return a.date.localeCompare(b.date); }).slice(0, 5);
    var rows = list.map(function (x) {
      return '<li class="row"><span class="seal">' + U.esc(x.emoji) + '</span>' +
        '<div class="rt"><b>' + U.esc(x.label) + '</b><p>' + U.esc([U.fmtDate(x.date), x.sub].filter(Boolean).join(' · ')) + '</p></div>' +
        '<div class="rv"><b class="dd">' + U.dday(x.date) + '</b></div></li>';
    }).join('');
    return card('span-5', '다가오는 일정', '', rows ? '<ul class="rows">' + rows + '</ul>' : '<p class="muted">등록된 일정이 없어요.</p>');
  }
  function adminCard(stat) {
    var budget = (cfg.scanBudgetMB || 500) * 1048576, pct = Math.min(100, Math.round(stat.bytes / budget * 100));
    var warn = pct >= 80;
    return card('span-7', '보관 현황', '부모 전용',
      '<div class="tiles">' +
      '<div class="tile"><em>검수 대기</em><b>' + stat.pending + '</b><span>스캔함에서 확인</span></div>' +
      '<div class="tile"><em>스캔</em><b>' + stat.scans + '</b><span>장</span></div>' +
      '<div class="tile"><em>문제집</em><b>' + stat.books + '</b><span>권</span></div>' +
      '<div class="tile"><em>상담 노트</em><b>' + stat.notes + '</b><span>건</span></div>' +
      '</div>' +
      '<div class="meter' + (warn ? ' warn' : '') + '"><div class="meter-h"><span>스캔 보관 용량</span><b>' + U.mb(stat.bytes) + ' / ' + (cfg.scanBudgetMB || 500) + 'MB</b></div>' +
      '<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><i style="width:' + pct + '%"></i></div>' +
      (warn ? '<p class="muted">예산의 80%를 넘었어요. 오래된 오답 페이지를 정리해 주세요.</p>' : '') + '</div>');
  }
  function adminStat() {
    return Promise.all([
      S.count('study_scans', { status: 'uploaded' }), S.count('study_scans', { status: 'drafted' }),
      S.list('study_scans', { select: 'bytes' }), S.count('study_books'), S.count('study_notes')
    ]).then(function (r) {
      return { pending: r[0] + r[1], scans: r[2].length, books: r[3], notes: r[4],
               bytes: r[2].reduce(function (s, x) { return s + (+x.bytes || 0); }, 0) };
    });
  }

  window.StudyApp.tab('home', {
    render: function (el) {
      var parent = S.isParent(), t = U.today();
      return Promise.all([
        A.load(),
        S.list('study_plans', { order: 'plan_date', eq: { status: 'planned' } }),
        S.list('family_ddays', { order: 'dday_date' }),
        parent ? adminStat() : null
      ]).then(function (r) {
        var g = U.gradeOf(t);
        el.innerHTML =
          '<p class="lead">' + U.esc(cfg.kidName || '') + ' · 현재 ' + (g ? g.label : '') +
          (r[0].updatedAt ? ' · 성취 데이터 ' + U.fmtDate(r[0].updatedAt.slice(0, 10)) + ' 갱신' : '') + '</p>' +
          '<div class="grid">' + achCard(r[0]) + indexCard(r[0]) + (parent ? adminCard(r[3]) : '') + planCard(r[1], r[2]) + '</div>';
      });
    }
  });
})();
