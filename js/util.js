/* 공통 도구: 글자 이스케이프, 날짜, 학년 계산 */
(function () {
  'use strict';
  var cfg = window.STUDY_CONFIG || {};

  function esc(v) {
    return String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function today() { return ymd(new Date()); }
  /* 'YYYY-MM-DD' -> 지역 시간 자정의 Date. 형식이 아니면 null */
  function parseDate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ''));
    return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
  }
  function fmtDate(s) {
    var d = parseDate(s);
    return d ? d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '.' : '';
  }
  function fmtMonth(s) {
    var d = parseDate(s);
    return d ? d.getFullYear() + '. ' + (d.getMonth() + 1) + '.' : '';
  }
  /* 오늘부터 그날까지 남은 날 수 (지났으면 음수) */
  function daysUntil(s) {
    var d = parseDate(s), t = parseDate(today());
    return d ? Math.round((d - t) / 86400000) : null;
  }
  function dday(s) {
    var n = daysUntil(s);
    if (n === null) return '';
    return n === 0 ? 'D-DAY' : (n > 0 ? 'D-' + n : 'D+' + (-n));
  }
  /* 학년도는 3월에 시작한다. 반환: { n: 1.., label: '초3' } / 입학 전은 n <= 0 */
  function gradeOf(s) {
    var d = parseDate(s);
    if (!d) return null;
    var schoolYear = d.getFullYear() - (d.getMonth() < 2 ? 1 : 0);
    var n = schoolYear - (cfg.grade1Year || 2024) + 1;
    var label = n < 1 ? '입학 전' : n <= 6 ? '초' + n : n <= 9 ? '중' + (n - 6) : '고' + (n - 9);
    return { n: n, label: label, schoolYear: schoolYear };
  }
  function won(n) { return (Math.round(+n || 0)).toLocaleString('ko-KR') + '원'; }
  function mb(bytes) { return ((+bytes || 0) / 1048576).toFixed(1) + 'MB'; }

  window.StudyUtil = {
    esc: esc, today: today, parseDate: parseDate, fmtDate: fmtDate, fmtMonth: fmtMonth,
    daysUntil: daysUntil, dday: dday, gradeOf: gradeOf, won: won, mb: mb
  };
})();
