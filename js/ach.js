/* 가족 대시보드 성취 데이터 연동. 값은 복사하지 않고 읽어서 합친다.
   - family_feed(section='achievement').payload.records : 피클이 보내는 기본 기록
   - family_ach_records : 화면에서 추가한 기록(seed_edit=false) / 기본 기록 수정본(seed_edit=true)
   - family_hidden(kind='ach') : 숨긴 기록
   합치는 규칙은 family-dashboard-next 의 allRecords() 와 같다. */
(function () {
  'use strict';
  var S = window.StudySupa;
  var CAT = {
    hanja: { label: '한자급수', short: '한자', kind: 'cert' },
    kma: { label: '수학경시', short: 'KMA', kind: 'exam' },
    sr: { label: '영어 읽기', short: 'SR', kind: 'exam' },
    swim: { label: '수영 진도', short: '수영', kind: 'milestone' },
    climb: { label: '클라이밍', short: '클라이밍', kind: 'milestone' },
    note: { label: '기록', short: '기록', kind: 'other' }
  };
  var cache = null;

  function fromRow(r) {
    return { cat: r.cat, date: r.record_date, name: r.name, value: r.value, sub: r.sub, note: r.note,
             emoji: r.emoji, year: r.year, yk: r.yk };
  }
  function merge(seed, rows, hidden) {
    var edits = {}, added = [], gone = {};
    rows.forEach(function (r) {
      if (r.seed_edit) edits[r.id] = fromRow(r);
      else { var o = fromRow(r); o.id = r.id; added.push(o); }
    });
    hidden.forEach(function (h) { gone[h.ref] = true; });
    var out = seed.filter(function (r) { return !gone[r.id]; }).map(function (r) {
      var o = {}, e = edits[r.id], k;
      for (k in r) o[k] = r[k];
      if (e) for (k in e) if (e[k] !== null && e[k] !== undefined) o[k] = e[k];
      o.seed = true;
      return o;
    });
    /* KMA 처럼 날짜 없이 연-월(yk)만 있는 기록은 그 달 1일로 놓고 monthOnly 로 표시한다 */
    return out.concat(added).map(function (r) {
      var ym = /^\d{4}-\d{2}$/.test(String(r.yk || '')) ? r.yk : null;
      r.when = r.date || (ym ? ym + '-01' : (r.year ? r.year + '-12-01' : ''));
      r.monthOnly = !r.date && !!r.when;
      return r;
    }).sort(function (a, b) { return String(b.when).localeCompare(String(a.when)); });
  }
  /* 반환: { linked, updatedAt, records[], srSeries[], ren, readn, swim } */
  function load(force) {
    if (cache && !force) return Promise.resolve(cache);
    return Promise.all([
      S.feed('achievement'),
      S.list('family_ach_records'),
      S.list('family_hidden', { eq: { kind: 'ach' } })
    ]).then(function (r) {
      var p = (r[0] && r[0].payload) || {};
      cache = {
        linked: !!r[0], updatedAt: r[0] ? r[0].updatedAt : null,
        records: merge(p.records || [], r[1], r[2]),
        srSeries: (p.srSeries || []).map(function (x) { return { m: x.m, v: +x.v }; }),
        ren: p.ren || {}, readn: p.readn || {}, swim: p.swim || {}
      };
      return cache;
    });
  }

  window.StudyAch = { load: load, CAT: CAT, cat: function (k) { return CAT[k] || CAT.note; } };
})();
