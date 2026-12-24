/* 검수: 왼쪽 스캔, 오른쪽 초안. 확정하면 DB 함수 study_confirm_scans 가 기록과 문항을 한 번에 넣는다 */
(function () {
  'use strict';
  var S = window.StudySupa, U = window.StudyUtil, SF = window.StudyScanFile, D = window.StudyDraft, R = window.StudyRecords;
  var LOW = 0.7;    /* AI 확신이 이보다 낮은 문항은 강조한다 */
  var TARGET = [['exam', '새 시험 결과로 등록'], ['record', '새 수상·기록으로 등록'], ['book', '문제집 단원에 넣기'], ['exist', '이미 있는 기록에 붙이기'], ['none', '보관만 하기']];
  var BY_KIND = { exam: 'exam', answer_sheet: 'exam', report_card: 'exam', workbook: 'book', award: 'record', other: 'none' };
  var EV = [['award', '수상'], ['cert', '자격·수료'], ['camp', '캠프'], ['milestone', '이벤트'], ['other', '기타']];

  function opts(list, v) { return list.map(function (o) { return '<option value="' + U.esc(o[0]) + '"' + (String(o[0]) === String(v === null || v === undefined ? '' : v) ? ' selected' : '') + '>' + U.esc(o[1]) + '</option>'; }).join(''); }
  function pairs(o) { return Object.keys(o).map(function (k) { return [k, o[k]]; }); }
  function round(n) { return Math.round(n * 100) / 100; }
  /* 부분점수가 아니면 결과와 배점으로 득점이 정해진다 */
  function earned(i) {
    if (i.earned !== null) return i.earned;
    if (i.points === null || !i.result || i.result === 'partial') return null;
    return i.result === 'correct' ? i.points : 0;
  }

  async function open(el, tools, g, back) {
    el.innerHTML = '<div class="loading">불러오는 중…</div>'; tools.innerHTML = '';
    var ids = g.scans.map(function (s) { return s.id; }), done = g.status === 'confirmed', first = g.scans[0], res, saved = [];
    try {
      res = await Promise.all([R.load(), S.list('study_books', { order: '-updated_at' }), S.list('study_book_units', { order: 'idx' }),
        S.signedUrls(g.scans.map(function (s) { return s.path; })), S.list('study_items', { select: 'id,unit,qtype' }), S.list('study_events'),
        done ? S.sb().from('study_items').select('*').in('scan_id', ids).then(function (r) { if (r.error) throw new Error(r.error.message); return r.data; }) : []]);
    } catch (e) { el.innerHTML = '<div class="empty"><b>불러오지 못했어요</b><p>' + U.esc(e.message) + '</p></div>'; tools.innerHTML = '<button type="button" class="btn">← 목록</button>'; tools.firstChild.onclick = back; return; }
    var recs = res[0].items.filter(function (i) { return i.src !== 'book'; }), books = res[1], units = res[2], urls = res[3];
    saved = res[6];
    var m = D.merge(g), meta = m.meta, items = done ? saved.map(function (i) { return Object.assign(D.cleanItem(i), { scan_id: i.scan_id }); }) : m.items;
    items.sort(function (a, b) { return ids.indexOf(a.scan_id) - ids.indexOf(b.scan_id) || (done ? a.q_no.localeCompare(b.q_no, 'ko', { numeric: true }) : 0); });
    var linkEv = res[5].filter(function (e) { return e.id === first.event_id; })[0];
    var v = { kind: g.kind, target: BY_KIND[g.kind], title: meta.title || '', date: meta.date || first.taken_on || '', subject: meta.subject || '', org: meta.org || '',
      series_key: meta.series_key || '', score: meta.score, max_score: meta.max_score, percentile: meta.percentile, rank_text: meta.rank_text || '', level_text: meta.level_text || '',
      ekind: 'award', result_text: meta.award || '', summary: meta.summary || '', exist: '', book_id: first.book_id || '', unit_id: '', unit_title: '', total_q: null, correct_q: null,
      rec_vis: g.kind === 'award', kid_visible: !!first.kid_visible };
    if (done) {
      v.target = first.book_id ? 'book' : first.assessment_id || linkEv ? 'exist' : 'none';
      v.exist = first.assessment_id ? 'exam:' + first.assessment_id : linkEv ? (linkEv.ach_ref && recs.some(function (r) { return r.src === 'ach' && r.id === linkEv.ach_ref; }) ? 'ach:' + linkEv.ach_ref : 'event:' + linkEv.id) : '';
      v.unit_id = (saved[0] && saved[0].book_unit_id) || '';
    }
    var dirty = false, page = 0, zoom = 1, rot = 0;
    function uniq(a) { return Array.from(new Set(a.filter(Boolean))); }
    var unitNames = uniq(res[4].map(function (i) { return i.unit; }).concat(units.map(function (u) { return u.title; }))), types = uniq(['계산', '문장제', '도형', '서술형', '독해', '어휘'].concat(res[4].map(function (i) { return i.qtype; })));
    var series = uniq(recs.map(function (r) { return r.src === 'exam' && r.row.series_key; }));
    function dl(id, a) { return '<datalist id="' + id + '">' + a.map(function (x) { return '<option value="' + U.esc(x) + '">'; }).join('') + '</datalist>'; }
    function leave() { return !dirty || confirm('저장하지 않은 검수 내용이 있어요. 나갈까요?'); }
    function exit() { dirty = false; window.StudyApp.guard = null; return back(); }
    leave.dirty = function () { return dirty; };
    window.StudyApp.guard = leave;

    tools.innerHTML = '<button type="button" class="btn" data-back>← 목록</button><button type="button" class="btn danger" data-del>묶음 삭제</button>' +
      (done ? '' : '<button type="button" class="btn" data-save>임시 저장</button>') + '<button type="button" class="btn primary" data-ok>' + (done ? '다시 확정' : '확정') + '</button>';
    el.innerHTML = '<div class="rv2"><section class="card rv-l"><div class="rv-b"><div class="chips" data-pages></div><span class="sp"></span>' +
      '<button type="button" class="btn ghost" data-z="-1" aria-label="작게">－</button><button type="button" class="btn ghost" data-z="1" aria-label="크게">＋</button><button type="button" class="btn ghost" data-turn aria-label="돌려 보기">↻</button></div><div class="rv-i"><img alt="스캔"></div></section>' +
      '<div class="rv-r"><p class="nx' + (meta.unreadable ? ' bad' : '') + '">' + (meta.unreadable ? '<b>AI가 인식하지 못했어요.</b> ' + U.esc(meta.unreadable) + ' 직접 적거나, 학습 자료가 아니면 위의 <b>묶음 삭제</b>를 눌러 주세요.' :
        done ? '이미 확정한 스캔이에요. 고친 뒤 <b>다시 확정</b>을 누르면 바뀐 내용이 반영돼요.' : '사진을 보며 아래 칸을 채우고 위의 <b>확정</b>을 누르면 기록에 반영돼요.') + '</p><section class="card" data-form></section><section class="card" data-items></section><div class="frm-err" role="alert"></div></div></div>' + dl('dl-u', unitNames) + dl('dl-t', types) + dl('dl-s', ['수학', '영어', '국어', '과학', '한자']) + dl('dl-k', series);
    var img = el.querySelector('.rv-i img'), form = el.querySelector('[data-form]'), tbl = el.querySelector('[data-items]'), err = el.querySelector('.frm-err');

    function view(n) {
      if (n !== undefined && n !== page) { page = n; rot = 0; }
      var u = urls[g.scans[page].path];
      if (u && img.src !== u) img.src = u;
      img.style.width = zoom * 100 + '%'; img.style.transform = rot ? 'rotate(' + rot + 'deg)' : '';
      el.querySelector('[data-pages]').innerHTML = g.scans.length < 2 ? '' : g.scans.map(function (s, i) { return '<button type="button" class="fchip' + (i === page ? ' on' : '') + '" data-page="' + i + '">' + (i + 1) + '쪽</button>'; }).join('');
    }
    function f(k, label, type, half, extra) {
      return '<div class="fld' + (half ? ' half' : '') + '"><label for="rv-' + k + '">' + label + '</label><input id="rv-' + k + '" data-v="' + k + '" type="' + (type || 'text') + '"' + (type === 'number' ? ' step="any" min="0"' : '') + ' ' + (extra || '') + ' value="' + U.esc(v[k] === null || v[k] === undefined ? '' : v[k]) + '"></div>';
    }
    function sel(k, label, list, half) { return '<div class="fld' + (half ? ' half' : '') + '"><label for="rv-' + k + '">' + label + '</label><select id="rv-' + k + '" data-v="' + k + '">' + opts(list, v[k]) + '</select></div>'; }
    function chk(k, label) { return '<label class="chk"><input type="checkbox" data-v="' + k + '"' + (v[k] ? ' checked' : '') + '>' + label + '</label>'; }
    function takesItems() { return v.target === 'exam' || v.target === 'book' || (v.target === 'exist' && (!v.exist || v.exist.indexOf('exam:') === 0)); }
    function paintForm() {
      var h = sel('kind', '스캔 종류', pairs(SF.KINDS), true) + sel('target', '어디에 넣을까요?', TARGET, true);
      if (v.target === 'exam') h += f('title', '시험 이름') + f('date', '응시일', 'date', true) + f('subject', '과목', '', true, 'list="dl-s"') + f('series_key', '비교 묶음', '', true, 'list="dl-k"') + f('org', '기관', '', true) +
        f('score', '점수', 'number', true) + f('max_score', '만점', 'number', true) + f('percentile', '백분위(%)', 'number', true, 'max="100"') + f('rank_text', '등수·상', '', true) + f('level_text', '등급·레벨', '', true);
      if (v.target === 'record') h += f('title', '제목') + f('date', '날짜', 'date', true) + sel('ekind', '종류', EV, true) + f('result_text', '결과', '', true) + f('subject', '과목', '', true, 'list="dl-s"') + f('org', '기관') + f('summary', '내용');
      if (v.target === 'exam' || v.target === 'record') h += chk('rec_vis', '이 기록을 아이에게 공개');
      if (v.target === 'exist') h += sel('exist', '붙일 기록', [['', '골라 주세요']].concat(recs.map(function (r) { return [r.src + ':' + r.id, R.whenText(r) + ' · ' + r.title + (r.value ? ' · ' + r.value : '')]; })));
      if (v.target === 'book') {
        h += books.length ? sel('book_id', '문제집', [['', '골라 주세요']].concat(books.map(function (b) { return [b.id, b.title]; }))) : '<p class="muted">서재에 문제집이 없어요. 임시 저장한 뒤 서재에서 먼저 추가해 주세요.</p>';
        if (v.book_id) h += sel('unit_id', '단원', [['', '+ 새 단원']].concat(units.filter(function (u) { return u.book_id === v.book_id; }).map(function (u) { return [u.id, u.title]; })), true) +
          (v.unit_id ? '' : f('unit_title', '새 단원 이름', '', true)) + f('correct_q', '단원 전체 맞은 수', 'number', true) + f('total_q', '단원 전체 문항 수', 'number', true) + '<p class="muted hint">' + (v.unit_id ? '비워 두면 서재에 적힌 값을 그대로 둡니다. ' : '') + '오답 페이지만 올렸다면 단원 전체 기준으로 적어 주세요.</p>';
      }
      h += chk('kid_visible', '스캔 이미지를 아이에게 공개');
      form.innerHTML = '<div class="flds">' + h + '</div>';
      tbl.hidden = !takesItems();
      sum();
    }
    function cell(i, k, w, list) { return '<td><input data-i="' + k + '" aria-label="' + ({ q_no: '번호', unit: '단원', qtype: '유형', points: '배점', earned: '득점' })[k] + '" style="width:' + w + '"' + (list ? ' list="' + list + '"' : '') + (k === 'points' || k === 'earned' ? ' type="number" step="any" min="0"' : '') + ' value="' + U.esc(i[k] === null ? '' : i[k]) + '"></td>'; }
    function row(i) {
      return '<tr class="' + (i.confidence !== null && i.confidence !== undefined && i.confidence < LOW ? 'low' : '') + '">' + cell(i, 'q_no', '3rem') +
        '<td><select data-i="result" aria-label="결과">' + opts([['', '선택']].concat(pairs(D.RESULT)), i.result) + '</select></td>' +
        '<td><select data-i="error_cause" aria-label="오답 원인"' + (!i.result || i.result === 'correct' ? ' disabled' : '') + '>' + opts([['', '—']].concat(pairs(D.CAUSE)), i.error_cause) + '</select></td>' +
        cell(i, 'unit', '6rem', 'dl-u') + cell(i, 'qtype', '4.6rem', 'dl-t') + cell(i, 'points', '3.2rem') + cell(i, 'earned', '3.2rem') +
        '<td><button type="button" class="btn ghost" data-rm aria-label="문항 삭제">✕</button></td></tr>';
    }
    function paintItems() {
      tbl.innerHTML = '<div class="ch"><b>문항</b><span class="tag" data-sum></span></div>' +
        '<div class="quick"><label>문항 수<input type="number" min="1" max="200" data-q="n"></label><label class="grow">틀린 번호<input data-q="w" placeholder="예: 3, 7, 12-14"></label><button type="button" class="btn" data-quick>표 만들기</button></div>' +
        (items.length ? '<div class="tblw"><table class="tbl it"><thead><tr><th>번호</th><th>결과</th><th>오답 원인</th><th>단원</th><th>유형</th><th>배점</th><th>득점</th><th></th></tr></thead><tbody>' + items.map(row).join('') + '</tbody></table></div>' : '<p class="muted">문항이 없어도 확정할 수 있어요.</p>') +
        '<div class="frm-b"><button type="button" class="btn" data-add>+ 문항</button></div><p class="muted" data-check></p>';
      sum();
    }
    function check() {
      var ok = 0, bad = 0, none = 0, p = 0, e = 0, full = items.length > 0;
      items.forEach(function (i) { if (!i.result) none++; else if (i.result === 'correct') ok++; else bad++; var x = earned(i); if (i.points === null || x === null) full = false; else { p += i.points; e += x; } });
      var msg = [], s = v.target === 'exam' ? v.score : null, x = v.target === 'exam' ? v.max_score : null;
      if (full && s !== null && s !== undefined && round(e) !== s) msg.push('문항 득점 합 ' + round(e) + '점이 점수 ' + s + '점과 달라요.');
      if (full && x !== null && x !== undefined && round(p) !== x) msg.push('배점 합 ' + round(p) + '점이 만점 ' + x + '점과 달라요.');
      return { ok: ok, bad: bad, none: none, msg: msg, full: full, e: round(e), p: round(p) };
    }
    function sum() {
      var c = check(), t = tbl.querySelector('[data-sum]'), k = tbl.querySelector('[data-check]');
      if (!t) return;
      t.textContent = items.length ? '맞음 ' + c.ok + ' · 틀림 ' + c.bad + (c.none ? ' · 미정 ' + c.none : '') + (c.full ? ' · ' + c.e + '/' + c.p + '점' : '') : '';
      k.textContent = c.msg.length ? '⚠️ ' + c.msg.join(' ') : '';
    }
    /* '3, 7, 12-14' -> {3:1,7:1,12:1,...} */
    function numbers(s, max) {
      var o = {}, bad = false;
      s.split(/[\s,]+/).filter(Boolean).forEach(function (t) {
        var r = /^(\d+)(?:[-~](\d+))?$/.exec(t), a = r && +r[1], b = r && +(r[2] || r[1]);
        if (!r || a < 1 || b < a || b > max) { bad = true; return; }
        for (var n = a; n <= b; n++) o[n] = 1;
      });
      return bad ? null : o;
    }
    function cur() { return g.scans[page].id; }

    el.oninput = function (e) {
      var k = e.target.dataset.v, i = e.target.dataset.i, val = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
      if (e.target.type === 'number') val = val === '' ? null : +val;
      if (k) {
        dirty = true; v[k] = val;
        if (k === 'kind') { v.target = BY_KIND[val]; v.rec_vis = val === 'award'; }
        if (k === 'book_id') v.unit_id = '';
        if (['kind', 'target', 'book_id', 'unit_id', 'exist'].indexOf(k) >= 0) { paintForm(); var n = form.querySelector('[data-v="' + k + '"]'); if (n) n.focus(); } else sum();
      } else if (i) {
        dirty = true;
        var tr = e.target.closest('tr'), it = items[tr.sectionRowIndex];
        it[i] = val === '' && (i === 'result' || i === 'error_cause') ? null : val; it.confidence = null; tr.classList.remove('low');
        if (i === 'result') { var c = tr.querySelector('[data-i=error_cause]'); c.disabled = !it.result || it.result === 'correct'; if (c.disabled) { it.error_cause = null; c.value = ''; } }
        sum();
      }
    };
    el.addEventListener('focusin', function (e) {
      var tr = e.target.closest && e.target.closest('.it tbody tr'); if (!tr) return;
      var n = ids.indexOf(items[tr.sectionRowIndex].scan_id); if (n >= 0 && n !== page) view(n);
    });
    el.onclick = function (e) {
      var t = e.target, p = t.closest('[data-page]'), z = t.closest('[data-z]');
      if (p) view(+p.dataset.page);
      else if (z) { zoom = Math.min(4, Math.max(1, zoom + 0.5 * z.dataset.z)); view(); }
      else if (t.closest('[data-turn]')) { rot = (rot + 90) % 360; view(); }
      else if (t.closest('[data-rm]')) { items.splice(t.closest('tr').sectionRowIndex, 1); dirty = true; paintItems(); }
      else if (t.closest('[data-add]')) {
        var last = items[items.length - 1];
        items.push(Object.assign(D.cleanItem({ q_no: last && /^\d+$/.test(last.q_no) ? +last.q_no + 1 : '', unit: last && last.unit }), { scan_id: cur() }));
        dirty = true; paintItems(); tbl.querySelector('tbody tr:last-child input').focus();
      } else if (t.closest('[data-quick]')) {
        var n = +tbl.querySelector('[data-q=n]').value, w = numbers(tbl.querySelector('[data-q=w]').value, n);
        err.textContent = !(n >= 1 && n <= 200) ? '문항 수를 1~200 사이로 적어 주세요.' : !w ? '틀린 번호를 확인해 주세요. 예: 3, 7, 12-14' : '';
        if (err.textContent || (items.length && !confirm('지금 표를 지우고 새로 만들까요?'))) return;
        items = []; for (var q = 1; q <= n; q++) items.push(Object.assign(D.cleanItem({ q_no: q, result: w[q] ? 'wrong' : 'correct' }), { scan_id: cur() }));
        dirty = true; paintItems();
      }
    };
    function lock(on) { Array.prototype.forEach.call(tools.querySelectorAll('button'), function (b) { b.disabled = on; }); }
    async function run(fn) { lock(true); err.textContent = ''; try { await fn(); } catch (e) { err.textContent = e.message; err.scrollIntoView({ block: 'nearest' }); lock(false); } }

    tools.querySelector('[data-back]').onclick = function () { if (leave()) exit(); };
    tools.querySelector('[data-del]').onclick = function () {
      if (!confirm('스캔 ' + ids.length + '장을 삭제할까요? 되돌릴 수 없습니다.' + (done ? ' 이미 확정한 시험·기록과 문항은 남습니다.' : ''))) return;
      run(async function () {
        var paths = []; g.scans.forEach(function (s) { paths.push(s.path, s.thumb_path); });
        await S.removeFiles(paths); await S.removeMany('study_scans', ids); await exit();
      });
    };
    if (!done) tools.querySelector('[data-save]').onclick = function () {
      run(async function () {
        var mt = { title: v.title, org: v.org, date: v.date, subject: v.subject, score: v.score, max_score: v.max_score, percentile: v.percentile, rank_text: v.rank_text, level_text: v.level_text, award: v.result_text, series_key: v.series_key, summary: v.summary };
        for (var d of D.split(g, mt, items)) await S.update('study_scans', d.id, { draft: d.draft, status: 'drafted', kind: v.kind, taken_on: v.date || null, kid_visible: v.kid_visible, draft_by: S.member().member_key, draft_at: new Date().toISOString() });
        await exit();
      });
    };
    tools.querySelector('[data-ok]').onclick = function () {
      var p = { kind: v.kind, taken_on: v.date || null, kid_visible: v.kid_visible, items: [] }, msg = '';
      if (el.querySelector('input:invalid')) msg = '숫자나 날짜를 확인해 주세요.';
      else if (v.target === 'exam' || v.target === 'record') {
        if (!v.title.trim()) msg = '이름을 적어 주세요.'; else if (!v.date) msg = '날짜를 적어 주세요.';
        else if (v.target === 'exam' && v.score != null && v.max_score != null && v.score > v.max_score) msg = '점수가 만점보다 커요.';
        p.target = v.target === 'exam' ? 'assessment' : 'event';
        p.record = v.target === 'exam' ? { title: v.title.trim(), taken_on: v.date, subject: v.subject, org: v.org, series_key: v.series_key, score: v.score, max_score: v.max_score, percentile: v.percentile, rank_text: v.rank_text, level_text: v.level_text, kid_visible: v.rec_vis }
          : { title: v.title.trim(), event_date: v.date, kind: v.ekind, subject: v.subject, org: v.org, result_text: v.result_text, summary: v.summary, kid_visible: v.rec_vis };
      } else if (v.target === 'exist') {
        if (!v.exist) msg = '붙일 기록을 골라 주세요.';
        else {
          var c = v.exist.indexOf(':'), src = v.exist.slice(0, c), id = v.exist.slice(c + 1), r = recs.filter(function (x) { return x.src === src && x.id === id; })[0];
          p.target = src === 'exam' ? 'assessment' : 'event';
          if (src === 'ach') { p.ach_ref = id; p.record = { title: r.title, event_date: r.when || U.today(), kind: r.kind, result_text: r.value, kid_visible: true }; } else p.target_id = id;
        }
      } else if (v.target === 'book') {
        p.target = 'book_unit'; p.book_id = v.book_id;
        if (!v.book_id) msg = '문제집을 골라 주세요.'; else if (!v.unit_id && !v.unit_title.trim()) msg = '단원 이름을 적어 주세요.';
        else if (v.correct_q !== null && v.total_q === null) msg = '단원 전체 문항 수도 적어 주세요.';
        else if (v.correct_q !== null && v.correct_q > v.total_q) msg = '맞은 수가 전체보다 많아요.';
        p.unit = { id: v.unit_id || null, title: v.unit_title.trim(), total_q: v.total_q, correct_q: v.correct_q };
      } else p.target = 'none';
      if (!msg && takesItems()) {
        items.forEach(function (i, n) { if (msg) return; if (!String(i.q_no).trim()) msg = (n + 1) + '번째 줄의 문항 번호를 적어 주세요.'; else if (!i.result) msg = i.q_no + '번의 결과를 골라 주세요.'; });
        p.items = items.map(function (i) { var o = D.cleanItem(i); delete o.confidence; o.earned = earned(o); o.scan_id = i.scan_id; return o; });
      }
      if (msg) { err.textContent = msg; err.scrollIntoView({ block: 'nearest' }); return; }
      var ck = check();
      if (takesItems() && ck.msg.length && !confirm(ck.msg.join('\n') + '\n그래도 확정할까요?')) return;
      if (!takesItems() && items.length && !confirm('여기에는 문항을 넣을 수 없어 문항 ' + items.length + '개는 저장되지 않아요. 계속할까요?')) return;
      run(async function () { await S.rpc('study_confirm_scans', { p_scans: ids, p_payload: p }); await exit(); });
    };
    paintItems(); paintForm(); view(0);
  }
  window.addEventListener('beforeunload', function (e) { var g = window.StudyApp.guard; if (g && g.dirty && g.dirty()) e.preventDefault(); });
  window.StudyReview = { open: open };
})();
