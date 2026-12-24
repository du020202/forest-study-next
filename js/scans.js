/* 스캔함: 올리기(끌어다 놓기, PDF, 클리너 ZIP), 묶음 목록, AI 작업 묶음 만들기와 결과 넣기 */
(function () {
  'use strict';
  var S = window.StudySupa, U = window.StudyUtil, F = window.StudyForm, SF = window.StudyScanFile, D = window.StudyDraft;
  var STATUS = { uploaded: '아직 안 읽음', drafted: '확인 필요', failed: '인식 안 됨', confirmed: '확정' };
  var state = { filter: 'todo', fresh: null };
  var SAY = 'ZIP 을 풀고 prompt.md 의 지시대로 drafts.json 을 만들어 줘';

  function group(scans) {
    var by = {}, out = [];
    scans.forEach(function (s) {
      var k = s.group_id || s.id;
      if (!by[k]) { by[k] = { id: k, scans: [] }; out.push(by[k]); }
      by[k].scans.push(s);
    });
    out.forEach(function (g) {
      g.scans.sort(function (a, b) { return (a.page_no || 0) - (b.page_no || 0); });
      var f = g.scans[0], m = D.merge(g).meta;
      g.kind = f.kind; g.title = m.title || '이름 없는 ' + SF.KINDS[f.kind]; g.why = m.unreadable || ''; g.date = m.date || f.taken_on; g.created = f.created_at;
      g.status = g.scans.every(function (s) { return s.status === 'confirmed'; }) ? 'confirmed'
        : g.scans.some(function (s) { return s.status === 'drafted'; }) ? 'drafted' : 'uploaded';
    });
    return out.sort(function (a, b) { return String(b.created).localeCompare(String(a.created)); });
  }

  /* ---------- 올리기 ---------- */
  async function uploadDialog(files, done) {
    var busy = false, d = F.sheet('스캔 올리기', '<div data-body><p class="muted" data-step>파일을 읽는 중…</p></div>', {
      wide: true, dirty: function () { return st && st.pages.length > 0; }
    }), body = d.querySelector('[data-body]'), st = null, groups = [], sent = [];
    d.addEventListener('close', function () { if (st) st.pages.forEach(function (p) { URL.revokeObjectURL(p.thumbUrl); }); });
    try {
      st = await SF.stage(files, function (i, n, name) { d.querySelector('[data-step]').textContent = i + '/' + n + ' ' + name; });
      var have = {};
      for (var i = 0; i < st.pages.length; i += 50) {
        var part = st.pages.slice(i, i + 50).map(function (p) { return p.sha; });
        (await S.sb().from('study_scans').select('sha256').in('sha256', part)).data.forEach(function (r) { have[r.sha256] = 1; });
      }
      var dup = 0;
      st.pages = st.pages.filter(function (p) { if (have[p.sha]) { dup++; return false; } have[p.sha] = 1; return true; });
      if (dup) st.errors.push('이미 올린 파일 ' + dup + '장은 뺐어요');
      if (st.skipped) st.errors.push('깨끗본이 있는 원본 ' + st.skipped + '장은 뺐어요');
    } catch (e) { body.innerHTML = '<p class="frm-err">읽지 못했어요: ' + U.esc(e.message) + '</p>'; return; }
    if (!d.isConnected) return;

    function regroup(each) {
      groups = [];
      st.pages.forEach(function (p) {
        var key = p.source === 'upload' && p.gkey === 'files' && each ? 'one|' + p.sha : p.gkey;
        var g = groups.filter(function (x) { return x.key === key; })[0];
        if (!g) groups.push(g = { key: key, id: crypto.randomUUID(), kind: p.kind || '', date: p.date || '', title: p.title || '', pages: [] });
        g.pages.push(p);
      });
    }
    function paint() {
      var loose = st.pages.filter(function (p) { return p.gkey === 'files'; }).length;
      body.innerHTML = (st.errors.length ? '<ul class="warns">' + st.errors.map(function (e) { return '<li>' + U.esc(e) + '</li>'; }).join('') + '</ul>' : '') +
        (st.pages.length ? '<p class="nx">앱이 사진 내용을 스스로 알아보지는 못해요. <b>종류를 골라 주세요.</b> 시험지·상장이 아닌 사진은 ✕로 빼 주세요.</p><div class="up-o">' + (loose > 1 ? '<label class="chk"><input type="checkbox" data-each> 이미지마다 따로 기록 (상장 여러 장 등)</label>' : '') +
          '<label class="chk"><input type="checkbox" data-gray> 회색조로 저장 (용량 절약, 빨간 채점 색은 사라져요)</label></div><div data-groups></div>' +
          '<div class="frm-err" role="alert"></div><div class="frm-b"><span class="muted" data-step></span><span class="sp"></span><button type="button" class="btn" data-close>취소</button><button type="button" class="btn primary" data-go></button></div>'
          : '<p class="muted">올릴 이미지가 없어요.</p>');
      if (st.pages.length) paintGroups();
    }
    function paintGroups() {
      body.querySelector('[data-go]').textContent = st.pages.length + '장 올리기';
      body.querySelector('[data-groups]').innerHTML = groups.map(function (g, gi) {
        return '<section class="up-g" data-gi="' + gi + '"><div class="up-f">' +
          '<label>종류<select data-f="kind">' + (g.kind ? '' : '<option value="">골라 주세요</option>') + Object.keys(SF.KINDS).map(function (k) { return '<option value="' + k + '"' + (k === g.kind ? ' selected' : '') + '>' + SF.KINDS[k] + '</option>'; }).join('') + '</select></label>' +
          '<label>날짜<input type="date" data-f="date" value="' + U.esc(g.date) + '"></label>' +
          '<label class="grow">이름<input data-f="title" placeholder="예: 12월 월말평가" value="' + U.esc(g.title) + '"></label></div><div class="thumbs">' +
          g.pages.map(function (p) {
            var pi = st.pages.indexOf(p);
            return '<figure><img alt="" src="' + p.thumbUrl + '" style="transform:rotate(' + p.rot + 'deg)"><figcaption>' + (g.pages.indexOf(p) + 1) + '쪽' + (p.q ? ' ' + U.esc(p.q) + '번' : '') +
              '<button type="button" class="btn ghost" data-rot="' + pi + '" aria-label="오른쪽으로 돌리기">↻</button><button type="button" class="btn ghost" data-rm="' + pi + '" aria-label="빼기">✕</button></figcaption></figure>';
          }).join('') + '</div></section>';
      }).join('');
    }
    regroup(false); paint();

    body.addEventListener('input', function (e) {
      var g = e.target.closest('[data-gi]'), f = e.target.dataset.f;
      if (g && f) groups[+g.dataset.gi][f] = e.target.value;
      if (e.target.matches('[data-each]')) { regroup(e.target.checked); paintGroups(); }
    });
    body.addEventListener('click', async function (e) {
      if (busy) return;
      var r = e.target.closest('[data-rot]'), x = e.target.closest('[data-rm]');
      if (r) { var p = st.pages[+r.dataset.rot]; p.rot = (p.rot + 90) % 360; paintGroups(); return; }
      if (x) {
        var q = st.pages[+x.dataset.rm];
        st.pages.splice(+x.dataset.rm, 1);
        groups.forEach(function (g) { g.pages = g.pages.filter(function (y) { return y !== q; }); });
        groups = groups.filter(function (g) { return g.pages.length; });
        if (st.pages.length) paintGroups(); else paint();
        return;
      }
      if (!e.target.closest('[data-go]')) return;
      var miss = groups.findIndex(function (g) { return !g.kind; });
      if (miss >= 0) { body.querySelector('.frm-err').textContent = '종류를 골라 주세요. 학습 자료가 아니면 ✕로 빼 주세요.'; body.querySelectorAll('[data-f=kind]')[miss].focus(); return; }
      busy = true;
      var gray = body.querySelector('[data-gray]').checked, step = body.querySelector('[data-step]'), total = st.pages.length, n = 0, fail = [];
      Array.prototype.forEach.call(body.querySelectorAll('button,input,select'), function (b) { b.disabled = true; });
      body.querySelector('.frm-err').textContent = '';
      for (var g of groups) for (var i = 0; i < g.pages.length; i++) {
        var pg = g.pages[i]; step.textContent = '올리는 중 ' + (++n) + '/' + total;
        if (pg.done) continue;
        /* 다시 시도해도 쪽 순서가 유지되게 번호를 처음에 정한다 */
        pg.no = pg.no || i + 1;
        try { await saveOne(g, pg, pg.no, gray); pg.done = true; if (sent.indexOf(g.id) < 0) sent.push(g.id); } catch (err) { fail.push(pg.name + ': ' + err.message); }
      }
      busy = false;
      if (!fail.length) { st.pages = []; d.close(); state.fresh = sent; state.filter = 'todo'; done(); return; }
      st.pages = st.pages.filter(function (p) { return !p.done; });
      groups.forEach(function (g) { g.pages = g.pages.filter(function (p) { return !p.done; }); });
      groups = groups.filter(function (g) { return g.pages.length; });
      Array.prototype.forEach.call(body.querySelectorAll('button,input,select'), function (b) { b.disabled = false; });
      paintGroups(); step.textContent = '';
      body.querySelector('.frm-err').textContent = fail.length + '장을 올리지 못했어요. 다시 눌러 주세요. (' + fail[0] + ')';
      done();
    });
  }
  /* 파일 두 개를 올리고 행을 넣는다. 행이 실패하면 올린 파일을 지운다 */
  async function saveOne(g, p, no, gray) {
    var e = await SF.encode(p, { gray: gray }), id = crypto.randomUUID(), ext = function (b) { return b.type === 'image/webp' ? '.webp' : '.jpg'; };
    var dir = 's/' + U.today().slice(0, 4) + '/', path = dir + id + ext(e.blob), th = dir + id + '_t' + ext(e.thumb), meta = {};
    if (g.title.trim()) meta.title = g.title.trim();
    if (g.date) meta.date = g.date;
    try {
      await S.upload(path, e.blob); await S.upload(th, e.thumb);
      await S.insert('study_scans', { id: id, path: path, thumb_path: th, kind: g.kind, group_id: g.id, page_no: no, source: p.source, orig_name: p.name,
        w: e.w, h: e.h, bytes: e.blob.size + e.thumb.size, sha256: p.sha, taken_on: g.date || null,
        draft: no === 1 || p.q ? { meta: no === 1 ? meta : {}, items: p.q ? [{ q_no: p.q }] : [] } : null });
    } catch (x) { await S.removeFiles([path, th]).catch(function () {}); throw x; }
  }

  /* ---------- AI 작업 묶음 ---------- */
  async function exportZip(groups, tools) {
    var btn = tools.querySelector('[data-export]'), old = btn.textContent;
    btn.disabled = true;
    try {
      var r = await Promise.all([S.list('study_items', { select: 'id,unit,qtype' }), S.list('study_book_units', { select: 'id,title' })]);
      var uniq = function (a) { return Array.from(new Set(a.filter(Boolean))).slice(0, 200); };
      var out = await D.pack(groups, { units: uniq(r[0].map(function (x) { return x.unit; }).concat(r[1].map(function (x) { return x.title; }))), qtypes: uniq(r[0].map(function (x) { return x.qtype; })) },
        function (t, i, n) { btn.textContent = '담는 중 ' + i + '/' + n; });
      var a = document.createElement('a'); a.href = URL.createObjectURL(out.blob); a.download = 'study-scans-' + U.today() + '.zip'; a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000);
      var sh = F.sheet('파일을 저장했어요. 이제 Claude에 보내세요', '<ol class="steps"><li>Claude 새 대화에 방금 받은 ZIP 을 첨부합니다.</li><li>이 문장을 보냅니다: <b>“' + SAY + '”</b> <button type="button" class="btn" data-say>문장 복사</button></li><li>받은 파일이나 답변을 이 화면의 <b>AI 결과 넣기</b>에 넣습니다.</li></ol><p class="nx">ZIP 에는 사진이 그대로 들어 있어요. 병원 서류나 얼굴 사진처럼 보내고 싶지 않은 것은 먼저 삭제해 주세요.</p>' +
        '<p class="muted">담은 묶음 ' + out.done.length + '개' + (out.left.length ? ' · 25MB 를 넘어 남은 묶음 ' + out.left.length + '개는 이 결과를 가져온 뒤 한 번 더 저장해 주세요.' : '') + '</p>');
      sh.querySelector('[data-say]').onclick = function (e) { var b = e.target; navigator.clipboard.writeText(SAY).then(function () { b.textContent = '복사했어요'; }, function () { b.textContent = '길게 눌러 복사해 주세요'; }); };
    } catch (e) { F.sheet('저장하지 못했어요', '<p>' + U.esc(e.message) + '</p>'); }
    btn.disabled = false; btn.textContent = old;
  }
  function importDialog(groups, done) {
    var d = F.sheet('AI 결과 넣기', '<div class="fld"><label for="imp-f">drafts.json 파일</label><input id="imp-f" type="file" accept=".json,.txt,.md,application/json"></div>' +
      '<div class="fld"><label for="imp-t">또는 답변 붙여넣기</label><textarea id="imp-t" rows="7" placeholder="{ &quot;version&quot;: 1, &quot;groups&quot;: [ … ] }"></textarea></div>' +
      '<div class="frm-err" role="alert"></div><div class="frm-b"><span class="sp"></span><button type="button" class="btn primary">가져오기</button></div>', { wide: true });
    var t = d.querySelector('textarea'), err = d.querySelector('.frm-err'), btn = d.querySelector('.primary');
    d.querySelector('input').onchange = async function (e) { if (e.target.files[0]) t.value = await e.target.files[0].text(); };
    btn.onclick = async function () {
      err.textContent = ''; btn.disabled = true;
      try {
        var r = D.read(t.value, groups), ids = {};
        r.updates.forEach(function (u) { ids[u.id] = u.draft; });
        if (!r.groups) throw new Error(r.warnings[0] || '가져올 묶음이 없어요');
        var over = groups.filter(function (g) { return g.status === 'drafted' && g.scans.some(function (s) { return ids[s.id]; }); });
        if (over.length && !confirm('이미 초안이 있는 묶음 ' + over.length + '개를 새 초안으로 바꿀까요? 검수하며 고친 내용은 사라져요.')) { btn.disabled = false; return; }
        for (var u of r.updates) await S.update('study_scans', u.id, { draft: u.draft, status: 'drafted', draft_by: 'claude', draft_at: new Date().toISOString() });
        d.close(); await done();
        var good = r.groups - r.failed.length;
        F.sheet(good ? 'AI 결과를 넣었어요' : '인식된 것이 없어요', (good ? '<p>읽은 묶음 ' + good + '개, 문항 ' + r.items + '개입니다. <b>확인 필요</b>라고 적힌 묶음을 눌러 확인한 뒤 확정해 주세요.</p>' : '') +
          (r.failed.length ? '<p class="nx bad"><b>인식하지 못한 묶음 ' + r.failed.length + '개</b></p><ul class="warns">' + r.failed.map(function (f) { return '<li>' + U.esc(f.title + ': ' + f.why) + '</li>'; }).join('') + '</ul>' : '') +
          (r.warnings.length ? '<ul class="warns">' + r.warnings.map(function (w) { return '<li>' + U.esc(w) + '</li>'; }).join('') + '</ul>' : ''));
      } catch (e) { err.textContent = e.message; btn.disabled = false; }
    };
  }
  async function mergeGroups(list, done) {
    if (!confirm('묶음 ' + list.length + '개를 한 묶음으로 합칠까요? 고른 순서대로 쪽이 이어집니다.')) return;
    var no = 0, to = list[0].id;
    for (var g of list) for (var s of g.scans) await S.update('study_scans', s.id, { group_id: to, page_no: ++no, kind: list[0].kind });
    await done();
  }

  async function removeGroups(list, done) {
    var ids = [], paths = [];
    list.forEach(function (g) { g.scans.forEach(function (s) { ids.push(s.id); paths.push(s.path, s.thumb_path); }); });
    if (!confirm('고른 묶음 ' + list.length + '개(사진 ' + ids.length + '장)를 삭제할까요? 되돌릴 수 없습니다.')) return;
    await S.removeFiles(paths); await S.removeMany('study_scans', ids); await done();
  }
  /* 올린 직후: 다음에 할 일을 고르게 한다 */
  function nextSheet(list, go) {
    var n = list.reduce(function (s, g) { return s + g.scans.length; }, 0);
    var d = F.sheet(n + '장 올렸어요. 다음은?', '<p class="muted">아직 저장만 된 상태예요. 내용을 채워 확정해야 타임라인과 성적에 나와요.</p><div class="nxt">' +
      '<button type="button" class="btn primary" data-n="hand"><b>✏️ 직접 적기</b><span>사진을 보며 점수와 틀린 번호를 적어요</span></button>' +
      '<button type="button" class="btn" data-n="ai"><b>🤖 AI로 읽기</b><span>파일을 받아 Claude에 보내면 대신 적어 줘요</span></button>' +
      '<button type="button" class="btn ghost" data-close data-later>나중에 하기</button></div>');
    d.addEventListener('click', function (e) { var b = e.target.closest('[data-n]'); if (b) { d.close(); go(b.dataset.n); } });
  }

  /* ---------- 목록 ---------- */
  function render(el, tools) {
    return S.list('study_scans', { order: '-created_at' }).then(async function (scans) {
      var all = group(scans), picked = [];
      function reload() { return render(el, tools); }
      tools.innerHTML = '<button type="button" class="btn" data-import>AI 결과 넣기</button><button type="button" class="btn" data-export></button>' +
        '<label class="btn primary up-b">+ 스캔 올리기<input type="file" multiple accept="image/*,.pdf,.zip,.json"></label>';
      function take(files) { if (files.length) uploadDialog(files, reload); }
      tools.querySelector('input').onchange = function (e) { var f = Array.from(e.target.files); e.target.value = ''; take(f); };
      tools.querySelector('[data-import]').onclick = function () { importDialog(all, reload); };
      tools.querySelector('[data-export]').onclick = function () {
        var list = picked.length ? picked : all.filter(function (g) { return g.status === 'uploaded'; });
        exportZip(list, tools);
      };
      var urls = {}, thumbs = all.map(function (g) { return g.scans[0].thumb_path || g.scans[0].path; });

      function bar() {
        var ex = tools.querySelector('[data-export]'), wait = all.filter(function (g) { return g.status === 'uploaded'; }).length;
        ex.textContent = 'AI로 읽기 (' + (picked.length || wait) + ')'; ex.disabled = !(picked.length || wait);
        var b = el.querySelector('[data-merge]'); if (b) b.hidden = picked.length < 2;
        b = el.querySelector('[data-rmg]'); if (b) { b.hidden = !picked.length; b.textContent = '고른 것 삭제 (' + picked.length + ')'; }
      }
      function draw() {
        var n = { todo: 0, confirmed: 0 }; all.forEach(function (g) { n[g.status === 'confirmed' ? 'confirmed' : 'todo']++; });
        var list = all.filter(function (g) { return (g.status === 'confirmed') === (state.filter === 'confirmed'); });
        el.innerHTML = (state.filter === 'todo' && list.length ? '<p class="nx"><b>사진을 누르면</b> 직접 적고 확정할 수 있어요. 여러 장을 한꺼번에 읽히려면 위의 <b>AI로 읽기</b>를 누르세요.</p>' : '') + '<div class="drop" data-drop>시험지·상장·오답 페이지(이미지, PDF)나 스캔 클리너 결과(ZIP)를 여기로 끌어다 놓으세요</div>' +
          '<div class="chips"><button type="button" class="fchip' + (state.filter === 'todo' ? ' on' : '') + '" data-fl="todo">검수할 것 <span>' + n.todo + '</span></button>' +
          '<button type="button" class="fchip' + (state.filter === 'confirmed' ? ' on' : '') + '" data-fl="confirmed">확정 <span>' + n.confirmed + '</span></button>' +
          '<button type="button" class="btn" data-merge hidden>고른 묶음 합치기</button><button type="button" class="btn danger" data-rmg hidden></button></div>' +
          (list.length ? '<div class="sg">' + list.map(function (g) {
            var u = urls[g.scans[0].thumb_path || g.scans[0].path];
            return '<article class="sg-c"><button type="button" class="sg-b" data-open="' + g.id + '"><span class="sg-t">' + (u ? '<img alt="" loading="lazy" src="' + U.esc(u) + '">' : '🖼️') + '</span>' +
              '<b>' + U.esc(g.title) + '</b><span class="bk-m">' + SF.KINDS[g.kind] + ' · ' + g.scans.length + '쪽' + (g.date ? ' · ' + U.fmtDate(g.date) : '') + '</span>' +
              '<span class="st ' + (g.why ? 'failed' : g.status) + '">' + STATUS[g.why && g.status !== 'confirmed' ? 'failed' : g.status] + '</span>' + (g.why ? '<span class="bk-m">' + U.esc(g.why) + '</span>' : '') +
              '<span class="sg-go">' + (g.status === 'confirmed' ? '열어 보기' : g.status === 'drafted' && !g.why ? '확인하고 확정하기' : '직접 적기') + ' →</span></button>' +
              (g.status === 'confirmed' ? '' : '<input type="checkbox" data-pick="' + g.id + '" aria-label="' + U.esc(g.title) + ' 고르기"' + (picked.indexOf(g) >= 0 ? ' checked' : '') + '>') + '</article>';
          }).join('') + '</div>' : '<p class="col-e">' + (state.filter === 'todo' ? '검수할 스캔이 없어요' : '확정한 스캔이 없어요') + '</p>');
        bar();
      }
      function find(id) { return all.filter(function (g) { return g.id === id; })[0]; }
      el.onclick = function (e) {
        var o = e.target.closest('[data-open]'), f = e.target.closest('[data-fl]');
        if (f) { state.filter = f.dataset.fl; picked = []; draw(); }
        else if (e.target.closest('[data-merge]')) mergeGroups(picked, reload).catch(function (x) { alert('합치지 못했어요: ' + x.message); reload(); });
        else if (e.target.closest('[data-rmg]')) removeGroups(picked, reload).catch(function (x) { alert('삭제하지 못했어요: ' + x.message); reload(); });
        else if (o) { el.onclick = el.onchange = null; window.StudyReview.open(el, tools, find(o.dataset.open), reload); }
      };
      el.onchange = function (e) {
        if (!e.target.dataset.pick) return;
        var g = find(e.target.dataset.pick);
        if (e.target.checked) picked.push(g); else picked = picked.filter(function (x) { return x !== g; });
        bar();
      };
      el.ondragover = function (e) { var z = el.querySelector('[data-drop]'); if (z) { e.preventDefault(); z.classList.add('on'); } };
      el.ondragleave = function () { var z = el.querySelector('[data-drop]'); if (z) z.classList.remove('on'); };
      el.ondrop = function (e) { if (el.querySelector('[data-drop]')) { e.preventDefault(); el.ondragleave(); take(Array.from(e.dataTransfer.files)); } };
      draw();
      if (state.fresh) {
        var fresh = all.filter(function (g) { return state.fresh.indexOf(g.id) >= 0; }); state.fresh = null;
        if (fresh.length) nextSheet(fresh, function (k) {
          if (k === 'ai') exportZip(fresh, tools); else { el.onclick = el.onchange = null; window.StudyReview.open(el, tools, fresh[0], reload); }
        });
      }
      try { urls = await S.signedUrls(thumbs); if (el.querySelector('[data-drop]')) draw(); } catch (x) { /* 썸네일 없이도 쓸 수 있다 */ }
    });
  }
  window.StudyApp.tab('scans', { render: render });
})();
