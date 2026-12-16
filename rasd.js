(function () {
  var B = 'https://ziivy12.github.io/rasd/';
  function isM(d) { return !!(d.getElementById('ddlExam') || d.querySelector('input[id^="rptrStudentsMarks_"][id$="_tbMark"]')); }
  function find(w) {
    try { if (isM(w.document)) return w; } catch (e) { return null; }
    for (var i = 0; i < w.frames.length; i++) { var r = find(w.frames[i]); if (r) return r; }
    return null;
  }
  var W = find(window);
  if (!W) { alert('رَصْد: افتح صفحة إدخال الدرجات، واختر الصف والمادة والشعبة واضغط «عرض»، ثم اضغط الإشارة مرة ثانية.'); return; }
  if (W.__rasdLoaded) { if (W.RasdOpen) W.RasdOpen(); return; }
  var d = W.document;
  function add(src, cb) {
    var s = d.createElement('script'); s.src = src; s.charset = 'utf-8';
    s.onload = cb || null; s.onerror = function () { alert('رَصْد: تعذّر التحميل، تأكد من الإنترنت وحاول مرة ثانية.'); };
    (d.head || d.body || d.documentElement).appendChild(s);
  }
  var v = '?v=' + Date.now();
  if (W.XLSX && W.XLSX.read) add(B + 'app.js' + v); else add(B + 'xlsx.full.min.js', function () { add(B + 'app.js' + v); });
})();
