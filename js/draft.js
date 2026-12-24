/* 초안: AI 작업 묶음(ZIP) 만들기, 결과 JSON 검사, 묶음 단위로 합치기/나누기.
   초안은 study_scans.draft 에 쪽마다 { meta, items } 로 둔다. 확정 전에는 다른 곳에 반영되지 않는다. */
(function () {
  'use strict';
  var S = window.StudySupa, SF = window.StudyScanFile;
  var RESULT = { correct: '정답', wrong: '오답', partial: '부분점수', skipped: '안 풂' };
  var CAUSE = { calc: '계산실수', concept: '개념부족', misread: '문제오해', time: '시간부족', untouched: '손안댐' };
  var META = ['title', 'org', 'date', 'subject', 'score', 'max_score', 'percentile', 'rank_text', 'level_text', 'award', 'series_key', 'summary', 'unreadable'];
  var NUM = { score: 1, max_score: 1, percentile: 1 };

  function num(v) {
    if (v === null || v === undefined || v === '') return null;
    var n = typeof v === 'number' ? v : /^\s*-?\d+(\.\d+)?\s*$/.test(v) ? +v : NaN;
    return isFinite(n) && n >= 0 ? n : null;
  }
  function txt(v) { return v === null || v === undefined || typeof v === 'object' ? '' : String(v).trim().slice(0, 500); }
  function cleanMeta(m) {
    var o = {}; m = m && typeof m === 'object' ? m : {};
    META.forEach(function (k) {
      var v = NUM[k] ? num(m[k]) : k === 'date' ? SF.toDate(m[k]) : txt(m[k]);
      if (v !== null && v !== '') o[k] = v;
    });
    return o;
  }
  function cleanItem(i) {
    var r = RESULT[i.result] ? i.result : null, c = num(i.confidence);
    return { q_no: txt(i.q_no), unit: txt(i.unit), qtype: txt(i.qtype), points: num(i.points), earned: num(i.earned), result: r,
      error_cause: r !== 'correct' && CAUSE[i.error_cause] ? i.error_cause : null, note: txt(i.note), confidence: c === null ? null : Math.min(1, c) };
  }
  /* 묶음의 쪽별 초안을 하나로 */
  function merge(group) {
    var meta = {}, items = [];
    group.scans.forEach(function (s) {
      var d = s.draft || {}, m = cleanMeta(d.meta);
      Object.keys(m).forEach(function (k) { if (meta[k] === undefined) meta[k] = m[k]; });
      (Array.isArray(d.items) ? d.items : []).forEach(function (i) { items.push(Object.assign(cleanItem(i || {}), { scan_id: s.id })); });
    });
    return { meta: meta, items: items };
  }
  function split(group, meta, items) {
    return group.scans.map(function (s, n) {
      return { id: s.id, draft: { meta: n ? {} : meta, items: items.filter(function (i) { return i.scan_id === s.id; }).map(cleanItem) } };
    });
  }

  /* AI 가 준 글에서 JSON 을 꺼낸다 (앞뒤 설명이나 코드 울타리가 있어도 된다) */
  function parse(text) {
    var a = text.indexOf('{'), b = text.lastIndexOf('}');
    if (a < 0 || b < a) throw new Error('JSON 을 찾지 못했어요');
    try { return JSON.parse(text.slice(a, b + 1)); } catch (e) { throw new Error('JSON 형식이 깨져 있어요. 답변 전체를 복사했는지 확인해 주세요'); }
  }
  /* 반환: { updates:[{id,draft}], groups, items, warnings[] } */
  function read(text, groups) {
    var j = parse(text), by = {}, up = [], warn = [], fail = [], nG = 0, nI = 0;
    if (!Array.isArray(j.groups)) throw new Error('groups 목록이 없어요. 내보낸 지시문대로 만든 결과인지 확인해 주세요');
    groups.forEach(function (g) { by[g.id] = g; });
    j.groups.forEach(function (x) {
      var g = by[x && x.group_id], bad = 0;
      if (!g) { warn.push('스캔함에 없는 묶음을 건너뛰었어요: ' + txt(x && x.group_id)); return; }
      if (g.status === 'confirmed') { warn.push('이미 확정한 묶음을 건너뛰었어요: ' + g.title); return; }
      var items = (Array.isArray(x.items) ? x.items : []).filter(function (i) { return i && typeof i === 'object'; }).map(function (i) {
        var s = g.scans.filter(function (y) { return y.id === i.scan_id; })[0];
        if (!s) bad++;
        return Object.assign(cleanItem(i), { scan_id: (s || g.scans[0]).id });
      });
      if (bad) warn.push(g.title + ': 문항 ' + bad + '개는 쪽을 알 수 없어 첫 쪽에 넣었어요');
      /* 읽지 못한 묶음은 성공처럼 넘기지 않고 이유를 남긴다 */
      var m = cleanMeta(x.meta), why = txt(x.unreadable) || m.unreadable || '';
      if (!why && !items.length && !Object.keys(m).some(function (k) { return k !== 'title' && k !== 'date' && k !== 'subject'; })) why = '점수, 문항, 상 이름을 하나도 읽지 못했어요';
      if (why) { m = { unreadable: why }; items = []; fail.push({ title: g.title, why: why }); }
      up = up.concat(split(g, m, items)); nG++; nI += items.length;
    });
    return { updates: up, groups: nG, items: nI, warnings: warn, failed: fail };
  }

  /* 25MB 안에서 담을 수 있는 묶음까지 담는다. 반환: { blob, done:[묶음], left:[묶음] } */
  async function pack(groups, known, onStep) {
    var MAX = 25 * 1048576, zip = new window.JSZip(), size = 0, done = [], left = [], man = { version: 1, known: known, groups: [] };
    var res = await fetch('tools/scan-prompt.md');
    if (!res.ok) throw new Error('지시문 파일을 불러오지 못했어요');
    zip.file('prompt.md', await res.text());
    for (var g of groups) {
      var bytes = g.scans.reduce(function (s, x) { return s + (+x.bytes || 0); }, 0);
      if (left.length || (done.length && size + bytes > MAX)) { left.push(g); continue; }
      var gi = groups.indexOf(g) + 1, pages = [];
      for (var i = 0; i < g.scans.length; i++) {
        if (onStep) onStep(g.title, i + 1, g.scans.length);
        var s = g.scans[i], name = 'g' + (gi < 10 ? '0' : '') + gi + '_p' + (i < 9 ? '0' : '') + (i + 1) + '.' + s.path.split('.').pop();
        zip.file(name, await S.download(s.path), { compression: 'STORE' });
        pages.push({ file: name, scan_id: s.id });
      }
      size += bytes; done.push(g);
      man.groups.push({ group_id: g.id, kind: g.kind, hint: merge(g).meta, taken_on: g.scans[0].taken_on, pages: pages });
    }
    zip.file('manifest.json', JSON.stringify(man, null, 1));
    return { blob: await zip.generateAsync({ type: 'blob' }), done: done, left: left };
  }

  window.StudyDraft = { RESULT: RESULT, CAUSE: CAUSE, merge: merge, split: split, read: read, pack: pack, cleanItem: cleanItem };
})();
