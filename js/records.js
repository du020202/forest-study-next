/* 성취 기록 모으기: 가족 대시보드 성취 + study_events + study_assessments + 완독 문제집.
   타임라인과 홈이 같은 목록을 쓴다. 아이 계정에는 RLS 가 공개한 행만 온다. */
(function () {
  'use strict';
  var S = window.StudySupa, U = window.StudyUtil, A = window.StudyAch;
  var KINDS = {
    exam: { label: '시험', emoji: '✏️' }, award: { label: '수상', emoji: '🏆' }, cert: { label: '자격·수료', emoji: '🎓' },
    camp: { label: '캠프', emoji: '⛺' }, book: { label: '완독', emoji: '📗' }, milestone: { label: '이벤트', emoji: '🚩' },
    other: { label: '기타', emoji: '📌' }
  };
  function join(list) { return list.filter(function (x) { return x !== null && x !== undefined && x !== ''; }).join(' · '); }
  function scoreText(a) {
    if (a.score === null || a.score === undefined) return a.level_text || a.rank_text || '';
    return a.score + (a.max_score ? '/' + a.max_score : '') + '점';
  }

  /* 항목: { src: ach|event|exam|book, kind, when, monthOnly, title, value, sub, note, emoji, hidden, row } */
  function load() {
    return Promise.all([
      A.load(), S.list('study_events'), S.list('study_assessments'), S.list('study_books', { eq: { status: 'done' } }),
      S.list('study_scans', { eq: { status: 'confirmed' }, order: 'page_no', select: 'id,path,thumb_path,kind,page_no,assessment_id,event_id,book_id' })
    ]).then(function (r) {
      var items = r[0].records.map(function (x) {
        return { src: 'ach', id: x.id, kind: A.cat(x.cat).kind, when: x.when, monthOnly: x.monthOnly, title: x.name, value: x.value,
                 sub: join([A.cat(x.cat).label, x.sub]), note: x.note, emoji: x.emoji, row: x };
      });
      var byAch = {}, scans = r[4];
      items.forEach(function (i) { byAch[i.id] = i; });
      r[1].forEach(function (x) {
        /* 가족 대시보드 기록에 증빙만 이어 주는 행은 따로 보여 주지 않는다 */
        var a = x.ach_ref && byAch[x.ach_ref];
        if (a) { a.scans = (a.scans || []).concat(scans.filter(function (s) { return s.event_id === x.id; })); return; }
        items.push({ src: 'event', id: x.id, kind: x.kind, when: x.event_date, title: x.title, value: x.result_text,
                     sub: join([x.subject, x.org]), note: x.summary, emoji: x.emoji, hidden: !x.kid_visible, row: x });
      });
      r[2].forEach(function (x) {
        items.push({ src: 'exam', id: x.id, kind: 'exam', when: x.taken_on, title: x.title, value: scoreText(x),
                     sub: join([x.subject, x.org, x.percentile !== null ? '백분위 ' + x.percentile + '%' : '', x.rank_text, x.score !== null ? x.level_text : '']),
                     note: '', hidden: !x.kid_visible, row: x });
      });
      r[3].forEach(function (x) {
        items.push({ src: 'book', id: x.id, kind: 'book', when: x.finished_on || '', title: x.title, value: '완독',
                     sub: join([x.subject, x.publisher, x.level_text]), note: x.parent_note, hidden: !x.kid_visible, row: x });
      });
      items.forEach(function (i) {
        var k = { event: 'event_id', exam: 'assessment_id', book: 'book_id' }[i.src];
        if (k) i.scans = scans.filter(function (s) { return s[k] === i.id; });
        i.scans = i.scans || [];
      });
      items.forEach(function (i) { if (!KINDS[i.kind]) i.kind = 'other'; i.emoji = i.emoji || KINDS[i.kind].emoji; i.when = i.when || ''; });
      items.sort(function (a, b) { return b.when.localeCompare(a.when); });
      return { ach: r[0], items: items };
    });
  }
  function whenText(i) { return !i.when ? '날짜 없음' : i.monthOnly ? U.fmtMonth(i.when) : U.fmtDate(i.when); }

  /* 증빙 썸네일. 누르면 새 탭에서 크게 연다 */
  function evidence(box, scans) {
    if (!scans.length) return Promise.resolve();
    box.innerHTML = '<h3 class="sub">증빙 ' + scans.length + '장</h3><div class="thumbs"><span class="muted">불러오는 중…</span></div>';
    var paths = []; scans.forEach(function (s) { paths.push(s.path, s.thumb_path); });
    return S.signedUrls(paths).then(function (u) {
      box.querySelector('.thumbs').innerHTML = scans.map(function (s, n) {
        var big = u[s.path];
        return big ? '<a href="' + U.esc(big) + '" target="_blank" rel="noopener"><img alt="증빙 ' + (n + 1) + '쪽" src="' + U.esc(u[s.thumb_path] || big) + '"></a>' : '';
      }).join('') || '<span class="muted">이미지를 열 수 없어요.</span>';
    }).catch(function () { box.querySelector('.thumbs').innerHTML = '<span class="muted">이미지를 불러오지 못했어요.</span>'; });
  }

  window.StudyRecords = { evidence: evidence, load: load, KINDS: KINDS, whenText: whenText };
})();
