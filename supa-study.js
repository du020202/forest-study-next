/* ============ Supabase 어댑터 (forest-study-next) ============
   로그인은 가족 대시보드와 같은 세션(fdn.auth)을 쓴다. 권한은 서버의 RLS 가 판단한다.
   study_ 테이블과 study-scans 버킷만 쓰고, family_ 테이블은 읽기만 한다. */
(function () {
  'use strict';
  var cfg = window.STUDY_CONFIG || {};
  var client = null, member = null;

  function sb() {
    if (!client) {
      if (!window.supabase || !cfg.url || !cfg.key) throw new Error('Supabase 설정을 불러오지 못했어요');
      client = window.supabase.createClient(cfg.url, cfg.key, {
        auth: { persistSession: true, autoRefreshToken: true, storageKey: cfg.authKey || 'fdn.auth' }
      });
    }
    return client;
  }
  function data(r) { if (r.error) throw new Error(r.error.message); return r.data; }

  /* ---------- 로그인 ---------- */
  function loginOverlay() {
    return new Promise(function (resolve) {
      var wrap = document.createElement('div');
      wrap.className = 'login';
      wrap.innerHTML =
        '<form class="login-box">' +
        '<div class="login-mark">🌲</div>' +
        '<h1>성취 포트폴리오</h1>' +
        '<p>가족 계정으로 로그인해 주세요. 가족 대시보드에 로그인되어 있으면 자동으로 열립니다.</p>' +
        '<input name="email" type="email" autocomplete="username" placeholder="이메일" required>' +
        '<input name="password" type="password" autocomplete="current-password" placeholder="비밀번호" required>' +
        '<div class="login-err" role="alert"></div>' +
        '<button type="submit" class="btn primary">로그인</button>' +
        '</form>';
      document.body.appendChild(wrap);
      var form = wrap.querySelector('form'), err = wrap.querySelector('.login-err'), btn = wrap.querySelector('button');
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        btn.disabled = true; err.textContent = '';
        sb().auth.signInWithPassword({ email: form.email.value.trim(), password: form.password.value }).then(function (r) {
          btn.disabled = false;
          if (r.error || !r.data || !r.data.session) { err.textContent = '이메일 또는 비밀번호가 맞지 않아요'; return; }
          wrap.remove(); resolve(r.data.session);
        }, function () { btn.disabled = false; err.textContent = '연결에 실패했어요. 잠시 뒤 다시 시도해 주세요'; });
      });
      try { form.email.focus(); } catch (e) {}
    });
  }
  function ensureSession() {
    return sb().auth.getSession().then(function (r) {
      return (r && r.data && r.data.session) || loginOverlay();
    });
  }
  /* 로그인 확인 -> 가족 구성원 확인. 구성원이 아니면 로그아웃시키고 오류를 낸다 */
  function open() {
    return ensureSession().then(function (session) {
      return sb().from('family_members').select('member_key,display_name,role').eq('user_id', session.user.id).maybeSingle();
    }).then(function (r) {
      if (r.error) throw new Error('구성원 확인 실패: ' + r.error.message);
      if (!r.data) {
        return sb().auth.signOut({ scope: 'local' }).then(function () { throw new Error('이 계정은 가족 구성원으로 등록되어 있지 않아요'); });
      }
      member = r.data;
      return member;
    });
  }
  function signOut() {
    var done = function () { member = null; location.reload(); };
    return sb().auth.signOut({ scope: 'local' }).then(done, done);
  }

  /* ---------- 읽기/쓰기 ---------- */
  /* opts: { select, order: 'col' | '-col', eq: {col: v}, limit } */
  function list(table, opts) {
    opts = opts || {};
    var q = sb().from(table).select(opts.select || '*');
    Object.keys(opts.eq || {}).forEach(function (k) { q = q.eq(k, opts.eq[k]); });
    if (opts.order) {
      var desc = opts.order.charAt(0) === '-';
      q = q.order(desc ? opts.order.slice(1) : opts.order, { ascending: !desc });
    }
    if (opts.limit) q = q.limit(opts.limit);
    return q.then(data);
  }
  function count(table, eq) {
    var q = sb().from(table).select('id', { count: 'exact', head: true });
    Object.keys(eq || {}).forEach(function (k) { q = q.eq(k, eq[k]); });
    return q.then(function (r) { if (r.error) throw new Error(r.error.message); return r.count || 0; });
  }
  function insert(table, row) { return sb().from(table).insert(row).select().single().then(data); }
  function update(table, id, patch) { return sb().from(table).update(patch).eq('id', id).select().single().then(data); }
  function upsert(table, rows) { return rows.length ? sb().from(table).upsert(rows).then(data) : Promise.resolve(); }
  /* RLS 가 막은 삭제는 오류 없이 0행이 된다. 지워진 행을 받아 확인한다 */
  function removeMany(table, ids) {
    if (!ids.length) return Promise.resolve();
    return sb().from(table).delete().in('id', ids).select('id').then(data).then(function (rows) {
      if (rows.length !== ids.length) throw new Error('일부를 삭제하지 못했어요. 새로고침 후 다시 확인해 주세요');
    });
  }
  function remove(table, id) { return removeMany(table, [id]); }

  /* 가족 대시보드가 받는 생성 데이터 한 구획. 없으면 null */
  function feed(section) {
    return sb().from('family_feed').select('payload,updated_at').eq('section', section).maybeSingle().then(function (r) {
      if (r.error) throw new Error(r.error.message);
      return r.data ? { payload: r.data.payload, updatedAt: r.data.updated_at } : null;
    });
  }
  function signedUrl(path, seconds) {
    return sb().storage.from(cfg.bucket).createSignedUrl(path, seconds || 600).then(function (r) {
      if (r.error) throw new Error(r.error.message);
      return r.data.signedUrl;
    });
  }

  window.StudySupa = {
    sb: sb, open: open, signOut: signOut,
    member: function () { return member; },
    isParent: function () { return !!member && member.role === 'parent'; },
    list: list, count: count, insert: insert, update: update, remove: remove, upsert: upsert, removeMany: removeMany,
    feed: feed, signedUrl: signedUrl
  };
})();
