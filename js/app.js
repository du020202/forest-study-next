/* 앱 뼈대: 탭 등록, 역할별 메뉴, 주소(#탭) 이동.
   각 탭 파일은 StudyApp.tab(id, { render(el) }) 로 화면을 등록한다.
   메뉴에서 탭을 숨기는 것은 편의일 뿐이고, 실제 차단은 서버 RLS 가 한다. */
(function () {
  'use strict';
  var S = window.StudySupa, U = window.StudyUtil, cfg = window.STUDY_CONFIG || {};
  /* kid: 아이 계정에도 보이는 탭. stage: 아직 만들지 않은 탭이 열리는 단계 */
  var TABS = [
    { id: 'home', icon: '🏠', label: '홈', kid: true },
    { id: 'timeline', icon: '🗓️', label: '타임라인', kid: true },
    { id: 'analysis', icon: '📈', label: '성적·분석', stage: 'M3', desc: 'KMA·학원 평가·SR·리딩앤 추이와 단원별 정답률, 오답 원인을 비교합니다.' },
    { id: 'books', icon: '📚', label: '서재', kid: true },
    { id: 'scans', icon: '🗂️', label: '스캔함' },
    { id: 'notes', icon: '📝', label: '상담노트', stage: 'M4', desc: '학원·학교 상담과 관찰 메모를 날짜·기관·과목별로 찾아봅니다. 부모만 볼 수 있습니다.' },
    { id: 'money', icon: '💳', label: '지출·일정', stage: 'M4', desc: '응시료·캠프·학원·교재 지출과 다가오는 일정을 정리합니다.' },
    { id: 'report', icon: '🖨️', label: '리포트', stage: 'M3', desc: '원하는 항목만 골라 A4 1~2장으로 인쇄하거나 PDF로 저장합니다.' }
  ];
  var views = {}, current = null;

  function $(sel, root) { return (root || document).querySelector(sel); }
  function visibleTabs() { return TABS.filter(function (t) { return S.isParent() || t.kid; }); }
  function tab(id, view) { views[id] = view; }

  function placeholder(t) {
    return '<div class="empty">' +
      '<div class="empty-ic">' + t.icon + '</div>' +
      '<b>' + U.esc(t.label) + '</b>' +
      '<p>' + U.esc(t.desc || '') + '</p>' +
      '<span class="chip">' + U.esc(t.stage) + ' 단계에서 열립니다</span></div>';
  }
  function show(id) {
    var tabs = visibleTabs();
    var t = tabs.filter(function (x) { return x.id === id; })[0] || tabs[0];
    current = t.id;
    Array.prototype.forEach.call(document.querySelectorAll('[data-tab]'), function (a) {
      var on = a.getAttribute('data-tab') === t.id;
      a.classList.toggle('on', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    var main = $('#main');
    main.innerHTML = '<header class="page-h"><h1>' + U.esc(t.label) + '</h1><div class="page-tools" id="pageTools"></div></header><div id="view"></div>';
    var el = $('#view');
    if (!views[t.id]) { el.innerHTML = placeholder(t); return; }
    el.innerHTML = '<div class="loading">불러오는 중…</div>';
    Promise.resolve().then(function () { return views[t.id].render(el, $('#pageTools')); }).catch(function (e) {
      /* 그 사이 다른 탭으로 옮겼으면 덮어쓰지 않는다 */
      if (current === t.id) el.innerHTML = '<div class="empty"><b>불러오지 못했어요</b><p>' + U.esc(e && e.message || e) + '</p></div>';
    });
  }
  /* 저장하지 않은 내용이 있는 화면은 StudyApp.guard 에 확인 함수를 걸어 둔다 */
  function route() {
    var g = window.StudyApp.guard;
    if (g && !g()) { history.replaceState(null, '', '#' + current); return; }
    window.StudyApp.guard = null;
    show((location.hash || '').replace(/^#\/?/, '') || 'home');
  }

  function shell() {
    var m = S.member();
    $('#nav').innerHTML = visibleTabs().map(function (t) {
      return '<a href="#' + t.id + '" data-tab="' + t.id + '"><span class="ic" aria-hidden="true">' + t.icon + '</span><span>' + U.esc(t.label) + '</span></a>';
    }).join('');
    $('#acct').innerHTML = '<b>' + U.esc(m.display_name || m.member_key) + '</b><span>' + (S.isParent() ? '부모 · 전체 관리' : '읽기 전용') + '</span>';
    $('#brandSub').textContent = (cfg.kidName || '') + '의 기록';
    $('#signOut').addEventListener('click', function () {
      if (confirm('이 기기에서 로그아웃할까요? 가족 대시보드도 함께 로그아웃됩니다.')) S.signOut();
    });
    document.body.classList.add(S.isParent() ? 'is-parent' : 'is-kid');
    document.body.classList.remove('booting');
  }
  function start() {
    S.open().then(function () {
      shell();
      window.addEventListener('hashchange', route);
      route();
    }).catch(function (e) {
      document.body.classList.remove('booting');
      $('#main').innerHTML = '<div class="empty"><b>열 수 없어요</b><p>' + U.esc(e && e.message || e) + '</p>' +
        '<button class="btn" onclick="location.reload()">다시 시도</button></div>';
    });
  }

  window.StudyApp = { tab: tab, show: show, current: function () { return current; } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
