/* 공통 창: 입력 폼(open)과 내용 보기(sheet). <dialog> 를 쓰므로 Esc 로 닫히고 초점이 창 안에 머문다.
   필드: { key, label, type, options, required, half, hint, list, min, max, step, rows, placeholder }
   type: text(기본) date number textarea select checkbox. 빈 날짜/숫자는 null 로 저장한다. */
(function () {
  'use strict';
  var U = window.StudyUtil, seq = 0;

  function sheet(title, html, opts) {
    opts = opts || {};
    var d = document.createElement('dialog'), hid = 'dlg' + (++seq);
    d.className = 'dlg' + (opts.wide ? ' wide' : '');
    d.setAttribute('aria-labelledby', hid);
    d.innerHTML = '<div class="dlg-h"><h2 id="' + hid + '">' + U.esc(title) + '</h2>' +
      '<button type="button" class="btn ghost" data-close aria-label="닫기">✕</button></div>' + html;
    document.body.appendChild(d);
    function tryClose() {
      if (opts.dirty && opts.dirty() && !confirm('저장하지 않은 내용이 있어요. 닫을까요?')) return;
      d.close();
    }
    d.addEventListener('cancel', function (e) { e.preventDefault(); tryClose(); });
    d.addEventListener('close', function () { d.remove(); });
    d.addEventListener('click', function (e) {
      if (e.target === d || e.target.closest('[data-close]')) tryClose();
    });
    d.showModal();
    return d;
  }

  function fieldHtml(f, v, pre) {
    var id = pre + f.key, a = ' id="' + id + '" name="' + f.key + '"' + (f.required ? ' required' : ''), h;
    v = v === null || v === undefined ? '' : v;
    if (f.type === 'checkbox') {
      return '<label class="chk"><input type="checkbox"' + a + (v ? ' checked' : '') + '><span>' + U.esc(f.label) + '</span></label>';
    }
    if (f.type === 'textarea') h = '<textarea' + a + ' rows="' + (f.rows || 3) + '">' + U.esc(v) + '</textarea>';
    else if (f.type === 'select') {
      h = '<select' + a + '>' + f.options.map(function (o) {
        return '<option value="' + U.esc(o[0]) + '"' + (String(o[0]) === String(v) ? ' selected' : '') + '>' + U.esc(o[1]) + '</option>';
      }).join('') + '</select>';
    } else {
      ['min', 'max', 'step', 'placeholder'].forEach(function (k) { if (f[k] !== undefined) a += ' ' + k + '="' + U.esc(f[k]) + '"'; });
      if (f.list) a += ' list="' + id + '-l"';
      h = '<input type="' + (f.type || 'text') + '"' + a + ' value="' + U.esc(v) + '">';
      if (f.list) h += '<datalist id="' + id + '-l">' + f.list.map(function (x) { return '<option value="' + U.esc(x) + '">'; }).join('') + '</datalist>';
    }
    return '<div class="fld' + (f.half ? ' half' : '') + '"><label for="' + id + '">' + U.esc(f.label) + (f.required ? ' <i>필수</i>' : '') + '</label>' + h +
      (f.hint ? '<small>' + U.esc(f.hint) + '</small>' : '') + '</div>';
  }
  function read(form, fields) {
    var o = {};
    fields.forEach(function (f) {
      var el = form.elements[f.key];
      if (f.type === 'checkbox') { o[f.key] = el.checked; return; }
      var v = el.value.trim();
      if (f.type === 'number') o[f.key] = v === '' ? null : +v;
      else if (f.type === 'date' || f.nullable) o[f.key] = v || null;
      else o[f.key] = v;
    });
    return o;
  }

  /* opts: { title, fields, value, validate(row) -> 오류 문구, save(row) -> Promise, remove() -> Promise, removeText } */
  function open(opts) {
    var value = opts.value || {}, pre = 'f' + (++seq) + '-', first;
    var d = sheet(opts.title,
      '<form class="frm"><div class="flds">' + opts.fields.map(function (f) { return fieldHtml(f, value[f.key], pre); }).join('') + '</div>' +
      '<div class="frm-err" role="alert"></div><div class="frm-b">' +
      (opts.remove ? '<button type="button" class="btn danger" data-del>삭제</button>' : '') +
      '<span class="sp"></span><button type="button" class="btn" data-close>취소</button><button type="submit" class="btn primary">저장</button></div></form>',
      { dirty: function () { return JSON.stringify(read(form, opts.fields)) !== first; } });
    var form = d.querySelector('form'), err = d.querySelector('.frm-err'), btns = d.querySelectorAll('.frm-b button');
    first = JSON.stringify(read(form, opts.fields));
    function busy(on) { Array.prototype.forEach.call(btns, function (b) { b.disabled = on; }); }
    function run(fn) {
      busy(true); err.textContent = '';
      Promise.resolve().then(fn).then(function () { d.close(); }, function (e) {
        busy(false); err.textContent = '저장하지 못했어요: ' + (e && e.message || e);
      });
    }
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var row = read(form, opts.fields), msg = opts.validate && opts.validate(row);
      if (msg) { err.textContent = msg; return; }
      run(function () { return opts.save(row); });
    });
    if (opts.remove) d.querySelector('[data-del]').addEventListener('click', function () {
      if (confirm(opts.removeText || '이 기록을 삭제할까요? 되돌릴 수 없습니다.')) run(opts.remove);
    });
    return d;
  }

  window.StudyForm = { open: open, sheet: sheet };
})();
