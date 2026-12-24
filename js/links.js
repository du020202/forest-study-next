/* 수업·숙제 링크: 부모는 전체 관리, 아이는 visible_to_kid = true 인 링크만 읽기 전용으로 본다(RLS).
   보안 원칙: 실제 비밀번호 평문은 절대 저장하거나 입력받지 않는다. */
(function () {
  'use strict';
  var S = window.StudySupa, U = window.StudyUtil, F = window.StudyForm;
  var METHODS = ['구글', '카카오', '네이버', '자체', '애플', '기타'];
  var DEFAULT_CATS = ['수학', '영어', '국어', '과학', '코딩', '학교', '시험', '기타'];
  var state = { cat: '', q: '' };

  function uniq(list) { return list.filter(function (x, i) { return x && list.indexOf(x) === i; }).sort(); }
  function safeUrl(raw) {
    var s = String(raw || '').trim();
    if (!s) return '';
    if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
    try {
      var u = new URL(s);
      return (u.protocol === 'http:' || u.protocol === 'https:') ? u.href : '';
    } catch (e) { return ''; }
  }
  function copyText(text, btn, label) {
    if (!text) return;
    var orig = btn.textContent;
    function ok() { btn.textContent = '복사됨'; setTimeout(function () { btn.textContent = orig; }, 1200); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(ok, function () { fallbackCopy(text, ok, btn, label); });
    } else {
      fallbackCopy(text, ok, btn, label);
    }
  }
  function fallbackCopy(text, ok) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); ok(); } catch (e) {}
    ta.remove();
  }

  function form(row, links, done) {
    var cats = uniq(DEFAULT_CATS.concat(links.map(function (l) { return l.category; })));
    var v = row ? Object.assign({}, row) : { category: '수학', login_method: '구글', visible_to_kid: false };
    F.open({
      title: row ? '링크 수정' : '링크 추가',
      value: v,
      fields: [
        { key: 'site_name', label: '사이트명', required: true, half: true, placeholder: '예: EBS 초등, 클래스팅' },
        { key: 'category', label: '과목 / 카테고리', required: true, half: true, list: cats, placeholder: '예: 수학, 영어, 학교' },
        { key: 'url', label: 'URL', required: true, placeholder: 'https://...' },
        { key: 'login_id', label: '아이디 / 이메일', half: true, placeholder: '예: forest@example.com' },
        { key: 'login_method', label: '로그인 방식', type: 'select', half: true, options: METHODS.map(function (m) { return [m, m]; }) },
        { key: 'memo', label: '메모 / 힌트', type: 'textarea', rows: 2, hint: '비밀번호는 절대 적지 마세요. (예: 엄마 구글 계정으로 로그인)', placeholder: '로그인 방법이나 숙제 확인 위치 등' },
        { key: 'visible_to_kid', label: '아이 화면에도 공개하기', type: 'checkbox' }
      ],
      validate: function (r) {
        if (!r.site_name) return '사이트명을 입력해 주세요.';
        if (!r.category) return '과목/카테고리를 입력해 주세요.';
        if (!safeUrl(r.url)) return '올바른 http(s) 주소를 입력해 주세요.';
      },
      save: function (r) {
        r.url = safeUrl(r.url);
        return (row ? S.update('study_links', row.id, r) : S.insert('study_links', r)).then(done);
      },
      remove: row && function () { return S.remove('study_links', row.id).then(done); }
    });
  }

  function render(el, tools) {
    var isParent = S.isParent();
    return S.list('study_links', { order: 'site_name' }).then(function (links) {
      function reload() { return render(el, tools); }
      if (isParent) {
        tools.innerHTML = '<button type="button" class="btn primary">+ 링크 추가</button>';
        tools.firstChild.onclick = function () { form(null, links, reload); };
      } else {
        tools.innerHTML = '';
      }

      if (!links.length) {
        el.onclick = null;
        el.innerHTML = '<div class="empty"><div class="empty-ic">🔗</div><b>등록된 링크가 없어요</b><p>' +
          (isParent ? '수업·숙제·시험 사이트 주소와 로그인 방식 안내를 안전하게 모아 두세요. (비밀번호는 저장하지 않습니다)' : '부모님이 공개한 수업·숙제 링크가 아직 없어요.') +
          '</p></div>';
        return;
      }

      var cats = uniq(links.map(function (l) { return l.category; }));
      if (state.cat && cats.indexOf(state.cat) < 0) state.cat = '';

      el.innerHTML = '<p class="lead">' +
        (isParent ? '🔒 비밀번호 평문은 저장하지 않고 계정 안내만 보관합니다. 아이 공개 여부를 선택할 수 있어요.' : '📚 수업·숙제에 필요한 사이트 바로가기입니다.') +
        '</p><div class="nf"><input type="search" data-f="q" aria-label="링크 검색" placeholder="사이트명, 과목, 아이디, 메모 검색" value="' + U.esc(state.q) + '"></div>' +
        '<div data-list></div>';

      var box = el.querySelector('[data-list]');

      function draw() {
        var words = state.q.toLowerCase().split(/\s+/).filter(Boolean);
        var filtered = links.filter(function (l) {
          var t = [l.site_name, l.category, l.url, l.login_id, l.login_method, l.memo].join(' ').toLowerCase();
          return (!state.cat || l.category === state.cat) && words.every(function (w) { return t.indexOf(w) >= 0; });
        });

        function chip(v, label, n, on) {
          return '<button type="button" class="fchip' + (on ? ' on' : '') + '" aria-pressed="' + on + '" data-cat="' + U.esc(v) + '">' + U.esc(label) + ' <span>' + n + '</span></button>';
        }
        var chipsHtml = '<div class="chips" role="group" aria-label="카테고리">' +
          chip('', '전체', links.length, !state.cat) +
          cats.map(function (c) {
            return chip(c, c, links.filter(function (l) { return l.category === c; }).length, state.cat === c);
          }).join('') + '</div>';

        var cardsHtml = '<div class="nl">' + (filtered.map(function (l) {
          var href = safeUrl(l.url);
          return '<article class="card lk-card" data-id="' + U.esc(l.id) + '">' +
            '<div class="lk-h"><div><b>' + U.esc(l.site_name) + '</b><span class="tag">' + U.esc(l.category) + '</span></div>' +
            (isParent ? '<span class="tag' + (l.visible_to_kid ? ' lk-pub' : '') + '">' + (l.visible_to_kid ? '아이 공개' : '부모 전용') + '</span>' : '') +
            '</div>' +
            '<div class="lk-meta">' +
            (l.login_method ? '<span class="chip">' + U.esc(l.login_method) + ' 로그인</span>' : '') +
            (l.login_id ? '<span class="lk-id"><code>' + U.esc(l.login_id) + '</code> <button type="button" class="btn ghost lk-cp" data-copy-id="' + U.esc(l.id) + '">아이디 복사</button></span>' : '') +
            '</div>' +
            (l.memo ? '<p class="lk-memo">' + U.esc(l.memo) + '</p>' : '') +
            '<div class="lk-url muted">' + U.esc(l.url) + '</div>' +
            '<div class="lk-act">' +
            (href ? '<a class="btn primary" href="' + U.esc(href) + '" target="_blank" rel="noopener noreferrer">바로 열기 ↗</a>' : '') +
            '<button type="button" class="btn" data-copy-url="' + U.esc(l.id) + '">주소 복사</button>' +
            (isParent ? '<span class="sp"></span><button type="button" class="btn ghost" data-edit="' + U.esc(l.id) + '">수정</button>' : '') +
            '</div></article>';
        }).join('') || '<p class="muted">조건에 맞는 링크가 없어요.</p>') + '</div>';

        box.innerHTML = chipsHtml + cardsHtml;
      }

      el.oninput = function (e) {
        if (e.target.dataset.f === 'q') { state.q = e.target.value; draw(); }
      };
      el.onclick = function (e) {
        var catBtn = e.target.closest('[data-cat]');
        if (catBtn) { state.cat = catBtn.dataset.cat; draw(); return; }
        var cpUrl = e.target.closest('[data-copy-url]');
        if (cpUrl) {
          var item = links.filter(function (l) { return l.id === cpUrl.dataset.copyUrl; })[0];
          if (item) copyText(item.url, cpUrl);
          return;
        }
        var cpId = e.target.closest('[data-copy-id]');
        if (cpId) {
          var item2 = links.filter(function (l) { return l.id === cpId.dataset.copyId; })[0];
          if (item2) copyText(item2.login_id, cpId);
          return;
        }
        var editBtn = e.target.closest('[data-edit]');
        if (editBtn && isParent) {
          var item3 = links.filter(function (l) { return l.id === editBtn.dataset.edit; })[0];
          if (item3) form(item3, links, reload);
        }
      };

      draw();
    });
  }

  window.StudyApp.tab('links', { render: render });
})();
