/* 피드백(부모 전용): 선생님·학원·학교·부모 피드백 타임라인, 출처/과목/태그 필터, 강점·보강점 누적 빈도, 후속 조치 체크.
   기존 study_notes(상담노트)와 같은 테이블을 공유하여 데이터 유실 없이 호환된다. */
(function () {
  'use strict';
  var S = window.StudySupa, U = window.StudyUtil, F = window.StudyForm;
  var SOURCES = {
    homeroom: { label: '담임', emoji: '🎒' },
    english: { label: '영어학원', emoji: '🔤' },
    math: { label: '수학학원', emoji: '🔢' },
    other: { label: '기타', emoji: '💬' }
  };
  var state = { source: '', subject: '', tag: '', open: false, q: '' };

  function split(s) {
    var o = [];
    String(s || '').split(/[,\n]/).forEach(function (x) {
      x = x.trim().replace(/^#/, '');
      if (x && o.indexOf(x) < 0) o.push(x);
    });
    return o;
  }
  function uniq(list) { return list.filter(function (x, i) { return x && list.indexOf(x) === i; }).sort(); }
  function srcOf(n) {
    if (n.source_type && SOURCES[n.source_type]) return n.source_type;
    return n.kind === 'school' ? 'homeroom' : 'other';
  }
  function srcNameOf(n) {
    return n.source_name || [n.org, n.teacher].filter(Boolean).join(' · ');
  }
  function hasTodo(n) { return !!(n.next_actions || n.follow_up_on); }
  function isPending(n) { return !n.done && hasTodo(n); }

  function tagCounts(notes, field) {
    var map = {};
    notes.forEach(function (n) {
      (n[field] || []).forEach(function (t) {
        if (t) map[t] = (map[t] || 0) + 1;
      });
    });
    return Object.keys(map).map(function (k) { return { tag: k, count: map[k] }; })
      .sort(function (a, b) { return (b.count - a.count) || a.tag.localeCompare(b.tag); });
  }

  function form(row, notes, done) {
    var v = row ? {
      note_date: row.note_date,
      source_type: srcOf(row),
      source_name: srcNameOf(row),
      subjects: (row.subjects || []).join(', '),
      body: row.body || '',
      strength_tags: (row.strength_tags || []).join(', '),
      weakness_tags: (row.weakness_tags || []).join(', '),
      next_actions: row.next_actions || '',
      follow_up_on: row.follow_up_on || '',
      done: !!row.done
    } : { note_date: U.today(), source_type: 'homeroom' };

    F.open({
      title: row ? '피드백 수정' : '피드백 추가',
      value: v,
      fields: [
        { key: 'note_date', label: '날짜', type: 'date', required: true, half: true },
        { key: 'source_type', label: '출처', type: 'select', options: Object.keys(SOURCES).map(function (k) { return [k, SOURCES[k].label]; }), half: true },
        { key: 'source_name', label: '선생님 / 기관 이름', half: true, list: uniq(notes.map(srcNameOf)), placeholder: '예: 김OO 담임, 위블리스' },
        { key: 'subjects', label: '과목 / 영역', half: true, placeholder: '쉼표로 구분: 수학, 영어, 태도' },
        { key: 'body', label: '내용 원문', type: 'textarea', rows: 5, required: true, placeholder: '선생님·학원·학교·가정에서 받은 피드백 원문을 적어 주세요.' },
        { key: 'strength_tags', label: '강점 태그', half: true, placeholder: '쉼표로 구분: 집중력, 서술형, 발음' },
        { key: 'weakness_tags', label: '보강점 태그', half: true, placeholder: '쉼표로 구분: 계산실수, 어휘, 시간관리' },
        { key: 'next_actions', label: '후속 조치', type: 'textarea', rows: 2, placeholder: '집에서 챙길 점이나 다음 확인 사항' },
        { key: 'follow_up_on', label: '확인 예정일', type: 'date', half: true },
        { key: 'done', label: '후속 조치를 완료했어요', type: 'checkbox' }
      ],
      validate: function (r) {
        if (!r.body && !r.next_actions) return '피드백 내용이나 후속 조치를 적어 주세요.';
      },
      save: function (r) {
        var payload = {
          note_date: r.note_date,
          source_type: r.source_type,
          source_name: r.source_name,
          kind: r.source_type === 'homeroom' ? 'school' : r.source_type === 'other' ? 'observation' : 'academy',
          teacher: r.source_name,
          subjects: split(r.subjects),
          body: r.body,
          strength_tags: split(r.strength_tags),
          weakness_tags: split(r.weakness_tags),
          next_actions: r.next_actions,
          follow_up_on: r.follow_up_on,
          done: !!r.done
        };
        return (row ? S.update('study_notes', row.id, payload) : S.insert('study_notes', payload)).then(done);
      },
      remove: row && function () { return S.remove('study_notes', row.id).then(done); }
    });
  }

  function detail(n, notes, done) {
    var st = srcOf(n), sLabel = SOURCES[st].label + (srcNameOf(n) ? ' · ' + srcNameOf(n) : '');
    var rows = [
      ['날짜', U.fmtDate(n.note_date)],
      ['출처', sLabel],
      ['과목/영역', (n.subjects || []).join(', ')],
      ['내용 원문', n.body],
      ['강점 태그', (n.strength_tags || []).map(function (t) { return '#' + t; }).join(' ')],
      ['보강점 태그', (n.weakness_tags || []).map(function (t) { return '#' + t; }).join(' ')],
      ['잘하는 점(상담)', n.strengths],
      ['보완할 점(상담)', n.cautions],
      ['후속 조치', n.next_actions],
      ['확인 예정일', n.follow_up_on ? U.fmtDate(n.follow_up_on) + (n.done ? ' (완료)' : ' (' + U.dday(n.follow_up_on) + ')') : '']
    ];
    var d = F.sheet(SOURCES[st].emoji + ' ' + sLabel,
      '<dl class="info">' + rows.filter(function (r) { return r[1]; }).map(function (r) {
        return '<dt>' + U.esc(r[0]) + '</dt><dd>' + U.esc(r[1]) + '</dd>';
      }).join('') + '</dl>' +
      '<div class="frm-err" role="alert"></div><div class="frm-b">' +
      (hasTodo(n) ? '<button type="button" class="btn" data-toggle>' + (n.done ? '미완료로 되돌리기' : '후속 조치 완료') + '</button>' : '') +
      '<span class="sp"></span><button type="button" class="btn primary" data-edit>수정</button></div>',
      { wide: true });
    d.querySelector('[data-edit]').onclick = function () { d.close(); form(n, notes, done); };
    var tb = d.querySelector('[data-toggle]');
    if (tb) tb.onclick = function () {
      tb.disabled = true;
      S.update('study_notes', n.id, { done: !n.done }).then(function () { d.close(); return done(); })
        .catch(function (e) { tb.disabled = false; d.querySelector('.frm-err').textContent = '저장하지 못했어요: ' + e.message; });
    };
  }

  function renderSummaryCard(title, items, isLow, activeTag) {
    var top = items.slice(0, 6), max = top.length ? top[0].count : 1;
    return '<section class="card span-6"><div class="ch"><b>' + title + '</b><span class="tag">' + items.length + '종</span></div>' +
      (top.length ? '<div class="bars">' + top.map(function (it) {
        var pct = Math.max(8, Math.round((it.count / max) * 100));
        var on = activeTag === it.tag;
        return '<button type="button" class="bw' + (isLow ? ' low' : '') + (on ? ' on' : '') + '" data-tag="' + U.esc(it.tag) + '" aria-pressed="' + on + '">' +
          '<span class="bl"><b>#' + U.esc(it.tag) + '</b></span>' +
          '<span class="bt"><i style="width:' + pct + '%"></i></span>' +
          '<span class="bv">' + it.count + '회</span></button>';
      }).join('') + '</div>' : '<p class="muted">아직 등록된 태그가 없어요.</p>') + '</section>';
  }

  function render(el, tools) {
    return S.list('study_notes', { order: '-note_date' }).then(function (notes) {
      function reload() { return render(el, tools); }
      notes.sort(function (a, b) { return b.note_date.localeCompare(a.note_date); });
      tools.innerHTML = '<button type="button" class="btn primary">+ 피드백 추가</button>';
      tools.firstChild.onclick = function () { form(null, notes, reload); };

      if (!notes.length) {
        el.onclick = null;
        el.innerHTML = '<div class="empty"><div class="empty-ic">💬</div><b>아직 피드백이 없어요</b><p>담임 선생님·학원·가정 피드백을 기록하면 강점과 보강점 흐름을 한눈에 볼 수 있어요.</p></div>';
        return;
      }

      var subs = uniq([].concat.apply([], notes.map(function (n) { return n.subjects || []; })));
      var allTags = uniq([].concat.apply([], notes.map(function (n) { return (n.strength_tags || []).concat(n.weakness_tags || []); })));
      if (subs.indexOf(state.subject) < 0) state.subject = '';
      if (allTags.indexOf(state.tag) < 0) state.tag = '';

      function sel(k, label, list) {
        return list.length ? '<select data-f="' + k + '" aria-label="' + label + '"><option value="">' + label + ' 전체</option>' +
          list.map(function (x) { return '<option value="' + U.esc(x) + '"' + (state[k] === x ? ' selected' : '') + '>' + U.esc(x) + '</option>'; }).join('') + '</select>' : '';
      }

      el.innerHTML = '<p class="lead">🔒 부모 전용입니다. 기존 상담노트와 연결되어 함께 관리됩니다.</p>' +
        '<div class="grid" data-sum></div>' +
        '<div class="nf fb-nf"><input type="search" data-f="q" aria-label="피드백 검색" placeholder="내용, 선생님, 태그, 후속 조치 검색" value="' + U.esc(state.q) + '">' +
        sel('subject', '과목/영역', subs) + sel('tag', '태그', allTags) + '</div>' +
        '<div data-list></div>';

      var sumBox = el.querySelector('[data-sum]'), listBox = el.querySelector('[data-list]');

      function draw() {
        var words = state.q.toLowerCase().split(/\s+/).filter(Boolean);
        var filtered = notes.filter(function (n) {
          var st = srcOf(n), sTags = n.strength_tags || [], wTags = n.weakness_tags || [], subsArr = n.subjects || [];
          var text = [srcNameOf(n), SOURCES[st].label, n.title, n.body, n.next_actions, n.strengths, n.cautions,
            subsArr.join(' '), sTags.join(' '), wTags.join(' '), (n.tags || []).join(' ')].join(' ').toLowerCase();
          return (!state.source || st === state.source) &&
            (!state.subject || subsArr.indexOf(state.subject) >= 0) &&
            (!state.tag || sTags.indexOf(state.tag) >= 0 || wTags.indexOf(state.tag) >= 0) &&
            (!state.open || isPending(n)) &&
            words.every(function (w) { return text.indexOf(w.replace(/^#/, '')) >= 0; });
        });

        var sCounts = tagCounts(notes, 'strength_tags'), wCounts = tagCounts(notes, 'weakness_tags');
        sumBox.innerHTML = renderSummaryCard('👍 강점 태그 누적 빈도', sCounts, false, state.tag) +
          renderSummaryCard('⚠️ 보강점 태그 누적 빈도', wCounts, true, state.tag);

        function chip(k, v, label, n, on) {
          return '<button type="button" class="fchip' + (on ? ' on' : '') + '" aria-pressed="' + on + '" data-' + k + '="' + v + '">' + label + ' <span>' + n + '</span></button>';
        }
        var chipsHtml = '<div class="chips" role="group" aria-label="출처">' +
          chip('source', '', '전체', notes.length, !state.source) +
          Object.keys(SOURCES).map(function (k) {
            var cnt = notes.filter(function (n) { return srcOf(n) === k; }).length;
            return chip('source', k, SOURCES[k].emoji + ' ' + SOURCES[k].label, cnt, state.source === k);
          }).join('') +
          chip('open', '1', '후속 조치 남음', notes.filter(isPending).length, state.open) +
          '</div>';

        var months = {}, order = [];
        filtered.forEach(function (n) {
          var m = U.fmtMonth(n.note_date) || '날짜 없음';
          if (!months[m]) { months[m] = []; order.push(m); }
          months[m].push(n);
        });

        var tlHtml = order.map(function (m) {
          return '<section class="tl"><header><h2>' + U.esc(m) + '</h2><span>' + months[m].length + '건</span></header><ol>' +
            months[m].map(function (n) {
              var st = srcOf(n), info = SOURCES[st], sName = srcNameOf(n);
              var sTags = n.strength_tags || [], wTags = n.weakness_tags || [];
              return '<li><div class="card fb-card" role="button" tabindex="0" data-n="' + U.esc(n.id) + '">' +
                '<div class="fb-top"><span class="fb-src">' + info.emoji + ' <b>' + U.esc(info.label) + (sName ? ' · ' + U.esc(sName) : '') + '</b></span>' +
                '<span class="nt-m">' + U.esc(U.fmtDate(n.note_date)) + '</span></div>' +
                ((n.subjects || []).length ? '<div class="fb-subs">' + n.subjects.map(function (s) { return '<span class="tag">' + U.esc(s) + '</span>'; }).join('') + '</div>' : '') +
                (n.body ? '<p class="fb-body">' + U.esc(n.body) + '</p>' : (n.title ? '<p class="fb-body">' + U.esc(n.title) + '</p>' : '')) +
                ((sTags.length || wTags.length) ? '<div class="fb-tags">' +
                  sTags.map(function (t) { return '<span class="chip fb-st">👍 #' + U.esc(t) + '</span>'; }).join('') +
                  wTags.map(function (t) { return '<span class="chip fb-wk">⚠️ #' + U.esc(t) + '</span>'; }).join('') +
                  '</div>' : '') +
                (hasTodo(n) ? '<div class="fb-todo">' +
                  '<label class="chk fb-chk"><input type="checkbox" data-done="' + U.esc(n.id) + '"' + (n.done ? ' checked' : '') + '>' +
                  '<span class="' + (n.done ? 'fb-done' : '') + '">' + U.esc(n.next_actions || '후속 조치 확인') +
                  (n.follow_up_on ? ' · ' + U.fmtDate(n.follow_up_on) + (n.done ? '' : ' (' + U.dday(n.follow_up_on) + ')') : '') +
                  '</span></label></div>' : '') +
                '</div></li>';
            }).join('') + '</ol></section>';
        }).join('') || '<p class="muted">조건에 맞는 피드백이 없어요.</p>';

        listBox.innerHTML = chipsHtml + tlHtml;
      }

      el.oninput = function (e) {
        var k = e.target.dataset.f;
        if (k) { state[k] = e.target.value; draw(); }
      };
      el.onchange = function (e) {
        var id = e.target.dataset.done;
        if (!id) return;
        var cb = e.target, row = notes.filter(function (n) { return n.id === id; })[0];
        if (!row) return;
        cb.disabled = true;
        S.update('study_notes', id, { done: cb.checked }).then(function (updated) {
          row.done = updated.done;
          draw();
        }).catch(function (err) {
          cb.disabled = false;
          cb.checked = !cb.checked;
          alert('후속 조치 상태를 저장하지 못했어요: ' + (err && err.message || err));
        });
      };
      el.onclick = function (e) {
        if (e.target.closest('.fb-chk')) return;
        var tagBtn = e.target.closest('[data-tag]');
        if (tagBtn) {
          var tg = tagBtn.dataset.tag;
          state.tag = state.tag === tg ? '' : tg;
          var selEl = el.querySelector('[data-f="tag"]');
          if (selEl) selEl.value = state.tag;
          draw();
          return;
        }
        var b = e.target.closest('[data-source],[data-open],[data-n]');
        if (!b) return;
        if (b.dataset.n) {
          var item = notes.filter(function (n) { return n.id === b.dataset.n; })[0];
          if (item) detail(item, notes, reload);
          return;
        }
        if ('open' in b.dataset) state.open = !state.open;
        else state.source = b.dataset.source;
        draw();
      };
      el.onkeydown = function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          var card = e.target.closest('[data-n]');
          if (card && !e.target.closest('input,label')) {
            e.preventDefault();
            var item = notes.filter(function (n) { return n.id === card.dataset.n; })[0];
            if (item) detail(item, notes, reload);
          }
        }
      };

      draw();
    });
  }

  window.StudyApp.tab('feedback', { render: render });
})();
