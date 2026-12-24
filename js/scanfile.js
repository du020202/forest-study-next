/* 스캔 파일 준비: 이미지/PDF/ZIP 읽기, 클리너 파일명 규칙, 줄이기(WebP), 썸네일, 중복 확인용 해시.
   전부 브라우저 안에서 처리하고, 줄인 결과만 올린다. */
(function () {
  'use strict';
  var KINDS = { exam: '시험지', answer_sheet: '채점표', workbook: '문제집', award: '상장', report_card: '성적표', other: '기타' };
  var LONG = 2000, THUMB = 320, LIMIT = 1.9 * 1048576, MAX_PAGES = 200;
  var pdfLib = null;

  /* {YYYYMMDD}_{종류}_{제목}_p{쪽}[_q{문항}][_clean|_orig].확장자. 규칙과 다르면 null */
  function parseName(name) {
    var m = /^(\d{8})_(exam|answer_sheet|workbook|award|report_card|other)_(.+?)_p(\d+)(?:_q([^_]+))?(?:_(clean|orig))?\.\w+$/i.exec(String(name).normalize('NFC'));
    return m && { date: toDate(m[1]), kind: m[2].toLowerCase(), title: m[3].replace(/[-_]+/g, ' '), page: +m[4], q: m[5] || '', role: (m[6] || '').toLowerCase() };
  }
  function toDate(s) {
    var m = /^(\d{4})-?(\d{2})-?(\d{2})$/.exec(String(s || '')); if (!m) return null;
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])), t = m[1] + '-' + m[2] + '-' + m[3];
    return !isNaN(d) && d.toISOString().slice(0, 10) === t ? t : null;
  }
  async function sha(buf) {
    var h = new Uint8Array(await crypto.subtle.digest('SHA-256', buf));
    return Array.prototype.map.call(h, function (b) { return (b < 16 ? '0' : '') + b.toString(16); }).join('');
  }
  function base(p) { return String(p).split(/[\\/]/).pop(); }
  function pdf() {
    if (!pdfLib) pdfLib = import('../vendor/pdfjs/pdf.min.mjs').then(function (lib) {
      lib.GlobalWorkerOptions.workerSrc = new URL('vendor/pdfjs/pdf.worker.min.mjs', document.baseURI).href;
      return lib;
    });
    return pdfLib;
  }
  async function openPdf(buf) {
    var lib = await pdf(), dir = new URL('vendor/pdfjs/', document.baseURI).href;
    return lib.getDocument({ data: new Uint8Array(buf), cMapUrl: dir + 'cmaps/', cMapPacked: true,
      standardFontDataUrl: dir + 'standard_fonts/', wasmUrl: dir + 'wasm/', isEvalSupported: false }).promise;
  }
  function pdfPage(doc, n) {
    return async function (long) {
      var page = await doc.getPage(n), v = page.getViewport({ scale: 1 }), s = long / Math.max(v.width, v.height);
      v = page.getViewport({ scale: s });
      var c = document.createElement('canvas'); c.width = Math.round(v.width); c.height = Math.round(v.height);
      await page.render({ canvas: c, viewport: v, background: '#ffffff' }).promise;
      page.cleanup();
      return c;
    };
  }
  function imagePage(blob) { return function () { return createImageBitmap(blob, { imageOrientation: 'from-image' }); }; }

  function draw(src, long, rot, gray) {
    var k = Math.min(1, long / Math.max(src.width, src.height)), w = Math.max(1, Math.round(src.width * k)), h = Math.max(1, Math.round(src.height * k));
    var turn = rot % 180 !== 0, c = document.createElement('canvas'), x;
    c.width = turn ? h : w; c.height = turn ? w : h; x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    x.imageSmoothingQuality = 'high';
    x.translate(c.width / 2, c.height / 2); x.rotate(rot * Math.PI / 180); x.drawImage(src, -w / 2, -h / 2, w, h);
    if (gray) {
      x.setTransform(1, 0, 0, 1, 0, 0);
      var im = x.getImageData(0, 0, c.width, c.height), d = im.data;
      for (var i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
      x.putImageData(im, 0, 0);
    }
    return c;
  }
  function toBlob(c, q) {
    function one(type) { return new Promise(function (ok) { c.toBlob(ok, type, q); }); }
    /* WebP 저장을 못 하는 브라우저(Safari)는 다른 형식을 돌려주므로 JPEG 로 바꾼다 */
    return one('image/webp').then(function (b) { return b && b.type === 'image/webp' ? b : one('image/jpeg'); })
      .then(function (b) { if (!b) throw new Error('이미지를 저장 형식으로 바꾸지 못했어요'); return b; });
  }
  async function encode(page, opts) {
    var src = await page.get(LONG), long = LONG, q = 0.8, c = draw(src, long, page.rot || 0, opts.gray), blob = await toBlob(c, q);
    while (blob.size > LIMIT && long > 900) {
      if (q > 0.6) q -= 0.1; else { long = Math.round(long * 0.8); c = draw(src, long, page.rot || 0, opts.gray); }
      blob = await toBlob(c, q);
    }
    if (blob.size > LIMIT) throw new Error('2MB 아래로 줄이지 못했어요');
    var th = await toBlob(draw(c, THUMB, 0, false), 0.7);
    if (src.close) src.close();
    return { blob: blob, thumb: th, w: c.width, h: c.height };
  }

  /* ZIP 을 풀어 파일 목록으로 만든다 */
  async function unzip(files, errors) {
    var out = [];
    for (var f of files) {
      if (!/\.zip$/i.test(f.name)) { out.push(f); continue; }
      try {
        var z = await window.JSZip.loadAsync(f);
        for (var e of Object.values(z.files)) {
          if (e.dir || /(^|\/)(__MACOSX|\.)/.test(e.name) || !/\.(jpe?g|png|webp|pdf|json)$/i.test(e.name)) continue;
          out.push(new File([await e.async('blob')], base(e.name)));
          if (out.length > MAX_PAGES * 2) throw new Error('파일이 너무 많아요');
        }
      } catch (x) { errors.push(f.name + ': ZIP 을 열지 못했어요 (' + x.message + ')'); }
    }
    return out;
  }
  /* manifest.json: { files:[{ file, role, kind, date, title, page, q }] }. 파일명보다 우선한다 */
  async function manifest(files, errors) {
    var map = {}, m = files.filter(function (f) { return /^manifest\.json$/i.test(f.name); })[0];
    if (!m) return map;
    try { (JSON.parse(await m.text()).files || []).forEach(function (x) { if (x && x.file) map[base(x.file).normalize('NFC')] = x; }); }
    catch (e) { errors.push('manifest.json 을 읽지 못해 파일명으로 분류했어요'); }
    return map;
  }

  /* 반환: { pages:[{ gkey, name, source, kind, date, title, page, q, sha, rot, get, thumbUrl }], errors:[], skipped } */
  async function stage(input, onStep) {
    var errors = [], files = await unzip(Array.from(input), errors), map = await manifest(files, errors), pages = [], skipped = 0;
    files = files.filter(function (f) { return !/\.json$/i.test(f.name); });
    files.sort(function (a, b) { return a.name.localeCompare(b.name, 'ko', { numeric: true }); });
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      if (onStep) onStep(i + 1, files.length, f.name);
      try {
        var buf = await f.arrayBuffer(), hash = await sha(buf), n = parseName(f.name), x = map[f.name.normalize('NFC')];
        if (x) n = Object.assign({ page: 1, q: '', role: '', title: '', kind: 'other', date: null }, n, {
          kind: KINDS[x.kind] ? x.kind : (n ? n.kind : 'other'), date: toDate(x.date) || (n && n.date) || null,
          title: x.title ? String(x.title) : (n ? n.title : ''), page: +x.page || (n ? n.page : 1),
          q: x.q !== undefined && x.q !== null ? String(x.q) : (n ? n.q : ''), role: x.role || (n ? n.role : '') });
        var meta = n ? { source: 'cleaner', gkey: ['c', n.kind, n.date, n.title].join('|'), kind: n.kind, date: n.date, title: n.title, q: n.q, role: n.role }
          : { source: 'upload', gkey: 'files', kind: null, date: null, title: '', q: '', role: '' };
        var isPdf = /\.pdf$/i.test(f.name) || f.type === 'application/pdf';
        if (isPdf) {
          var doc = await openPdf(buf);
          if (!n) { meta.gkey = 'pdf|' + hash; meta.title = f.name.replace(/\.pdf$/i, ''); }
          if (pages.length + doc.numPages > MAX_PAGES) throw new Error('한 번에 ' + MAX_PAGES + '쪽까지만 올릴 수 있어요');
          for (var p = 1; p <= doc.numPages; p++) {
            pages.push(Object.assign({}, meta, { name: f.name, page: n ? n.page + p - 1 : p, sha: await sha(new TextEncoder().encode(hash + '#p' + p)), rot: 0, get: pdfPage(doc, p) }));
          }
        } else {
          if (pages.length >= MAX_PAGES) throw new Error('한 번에 ' + MAX_PAGES + '쪽까지만 올릴 수 있어요');
          pages.push(Object.assign({}, meta, { name: f.name, page: n ? n.page : null, sha: hash, rot: 0, get: imagePage(f) }));
        }
      } catch (e) {
        errors.push(f.name + ': ' + (/\.hei[cf]$/i.test(f.name) ? '이 브라우저가 HEIC 사진을 열지 못해요. JPG 로 바꿔 주세요' : /password/i.test(e.name + e.message) ? '암호가 걸린 PDF 예요' : e.message));
      }
    }
    /* 깨끗본이 있는 쪽의 원본은 올리지 않는다 */
    var clean = {};
    pages.forEach(function (p) { if (p.role === 'clean') clean[p.gkey + '|' + p.page + '|' + p.q] = 1; });
    pages = pages.filter(function (p) { var drop = p.role === 'orig' && clean[p.gkey + '|' + p.page + '|' + p.q]; if (drop) skipped++; return !drop; });
    var good = [];
    for (var j = 0; j < pages.length; j++) {
      if (onStep) onStep(j + 1, pages.length, '미리보기');
      try {
        var s = await pages[j].get(THUMB), t = await toBlob(draw(s, THUMB, 0, false), 0.7);
        if (s.close) s.close();
        pages[j].thumbUrl = URL.createObjectURL(t); good.push(pages[j]);
      } catch (e) {
        errors.push(pages[j].name + ': ' + (/\.hei[cf]$/i.test(pages[j].name) ? '이 브라우저가 HEIC 사진을 열지 못해요. JPG 로 바꿔 주세요' : '이미지를 열지 못했어요'));
      }
    }
    good.sort(function (a, b) { return a.gkey === b.gkey && a.source === 'cleaner' ? a.page - b.page || a.q.localeCompare(b.q, 'ko', { numeric: true }) : 0; });
    return { pages: good, errors: errors, skipped: skipped };
  }

  window.StudyScanFile = { KINDS: KINDS, parseName: parseName, toDate: toDate, stage: stage, encode: encode };
})();
