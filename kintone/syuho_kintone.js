/* 週報アプリを kintone の中で開く（PC・スマホ共通）
   ・一覧「週報」に、週報アプリの画面を出す
   ・開いた人の週報を kintone から渡し、直した内容・PDF・日ごとの予定を kintone に残す
   ・朝の通知は、kintone のリマインダー（種別＝予定）が送る
   ・週報アプリの本体（index.html）もこのファイルの中に入っている。外のサーバー（Render など）は通らない
   鍵やパスワードは使わない。開いた人の kintone のログインで動く
   ※ kintone/syuho_kintone.js はひな形。kintone に入れるのは、python3 kintone/build.py で作る kintone/dist/syuho_kintone.js */
(function () {
  "use strict";
  var SYUHO_HTML = "__SYUHO_HTML__";   // 週報アプリの本体（build.py が index.html を入れる）
  var ORIGIN = location.origin, VIEW = "週報";
  var frame = null, appId = null, me = null, rec = null, mobile = false, chain = Promise.resolve();
  var url = function (p) { return kintone.api.url("/k/v1/" + p, true); };
  var api = function (p, m, b) { return kintone.api(url(p), m, b); };
  var v = function (x) { return { value: x }; };
  var q = function (s) { return '"' + String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"'; };
  function upload(name, blob) {
    var f = new FormData(); f.append("__REQUEST_TOKEN__", kintone.getRequestToken()); f.append("file", blob, name);
    return fetch(url("file"), { method: "POST", headers: { "X-Requested-With": "XMLHttpRequest" }, body: f }).then(function (r) { if (!r.ok) throw new Error("upload " + r.status); return r.json(); }).then(function (j) { return j.fileKey; });
  }
  function read() {   // 自分の週報の記録（1人1件）
    return api("records", "GET", { app: appId, query: "ukey = " + q("w:" + me.code) + " limit 1" }).then(function (r) {
      rec = r.records[0] ? { id: r.records[0].$id.value, rev: r.records[0].$revision.value } : null;
      var f = r.records[0] && r.records[0].data.value[0];
      if (!f) return null;
      return fetch(url("file") + "?fileKey=" + encodeURIComponent(f.fileKey), { headers: { "X-Requested-With": "XMLHttpRequest" } }).then(function (x) { if (!x.ok) throw new Error("download " + x.status); return x.json(); });
    });
  }
  function write(fields) {   // ほかの端末で先に直されていたら、上書きせずに知らせる
    if (rec) return api("record", "PUT", { app: appId, id: rec.id, revision: rec.rev, record: fields }).then(function (r) { rec.rev = r.revision; });
    return api("record", "POST", { app: appId, record: Object.assign({ kind: v("週報"), ukey: v("w:" + me.code), user: v([{ code: me.code }]), title: v("週報 " + me.name) }, fields) }).then(function (r) { rec = { id: r.id, rev: r.revision }; });
  }
  function plan(days, today) {   // 日ごとの予定：変わった日だけ直す。過ぎた日は消す
    return api("records", "GET", { app: appId, fields: ["$id", "ukey", "day", "title"], query: 'kind in ("予定") and user in (' + q(me.code) + ") order by day asc limit 500" }).then(function (r) {
      var add = [], put = [], del = [], have = {};
      r.records.forEach(function (x) {
        var d = x.day.value; have[d] = 1;
        if (d < today || !days[d]) del.push(x.$id.value);
        else if (x.title.value !== days[d]) put.push({ id: x.$id.value, record: { title: v(days[d]) } });
      });
      Object.keys(days).forEach(function (d) { if (d >= today && !have[d]) add.push({ kind: v("予定"), ukey: v("d:" + me.code + ":" + d), user: v([{ code: me.code }]), day: v(d), title: v(days[d]) }); });
      return Promise.resolve()
        .then(function () { return add.length && api("records", "POST", { app: appId, records: add.slice(0, 100) }); })
        .then(function () { return put.length && api("records", "PUT", { app: appId, records: put.slice(0, 100) }); })
        .then(function () { return del.length && api("records", "DELETE", { app: appId, ids: del.slice(0, 100) }); });
    });
  }
  var ops = {
    init: function () { return read().then(function (s) { return { state: s, user: { name: me.name } }; }); },
    check: function () { return api("records", "GET", { app: appId, fields: ["$id", "$revision"], query: "ukey = " + q("w:" + me.code) + " limit 1" }).then(function (r) {
      var n = r.records[0]; if (!n || (rec && rec.rev === n.$revision.value)) return { same: true }; return read().then(function (s) { return { state: s }; }); }); },
    save: function (m) { return upload("週報データ.json", new Blob([m.json], { type: "application/json" })).then(function (k) { return write({ data: v([{ fileKey: k }]) }); }).then(function () { return plan(m.days, m.today); }).then(function () { return {}; }); },
    pdf: function (m) { return upload(m.name, new Blob([m.buf], { type: "application/pdf" })).then(function (k) { return write({ pdf: v([{ fileKey: k }]) }); }).then(function () { return {}; }); },
    open: function () { if (rec) setTimeout(function () { location.href = mobile ? "/k/m/" + appId + "/show?record=" + rec.id : "/k/" + appId + "/show#record=" + rec.id; }, 50); return Promise.resolve({}); }
  };
  window.addEventListener("message", function (e) {
    if (!frame || e.source !== frame.contentWindow || e.origin !== ORIGIN) return;
    var m = e.data; if (!m || m.app !== "taiyo-syuho" || !Object.prototype.hasOwnProperty.call(ops, m.op)) return;
    var back = function (o) { frame.contentWindow.postMessage(Object.assign({ app: "taiyo-syuho", id: m.id }, o), ORIGIN); };
    chain = chain.then(function () { return ops[m.op](m); }).then(function (r) { back({ ok: true, r: r }); }, function (x) { back({ ok: false, conflict: !!(x && x.code === "GAIA_CO02"), msg: String((x && x.message) || x) }); });
  });
  kintone.events.on(["app.record.index.show", "mobile.app.record.index.show"], function (event) {
    var box = document.getElementById("taiyo-syuho");
    if (event.viewName !== VIEW || !box || box.firstChild) return event;
    appId = event.appId || (kintone.app.getId() || kintone.mobile.app.getId()); me = kintone.getLoginUser(); mobile = String(event.type || "").indexOf("mobile.") === 0;
    frame = document.createElement("iframe"); frame.title = "週報"; frame.allow = "web-share; clipboard-write";
    frame.style.cssText = "display:block;width:100%;border:0;background:#F7F8FB";
    var fit = function () { frame.style.height = Math.max(520, window.innerHeight - Math.max(0, box.getBoundingClientRect().top + window.scrollY) - 8) + "px"; };
    box.appendChild(frame); fit(); window.addEventListener("resize", fit); frame.srcdoc = SYUHO_HTML;
    return event;
  });
})();
