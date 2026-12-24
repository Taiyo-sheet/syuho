/* kintone「週報（連携）」アプリの道具：下書きを作る → 確かめる → 公開する
   kintone にログインした画面で読み込む。ほかのアプリは変えない。
   program ＝ kintone/dist/syuho_kintone.js の中身
   __syuho.draft(program)        アプリの下書きを新しく作る（公開はしない。途中で止まっても、もう一度呼べば続きから）
   __syuho.update(program, app)  今あるアプリの JavaScript だけを下書きで入れ替える（公開はしない）
   __syuho.check(program)        下書きの中身が予定どおりか見る（読むだけ）
   __syuho.publish()             公開する（人の確認のあとだけ） */
window.__syuho = (() => {
  const NAME = "週報（連携）", KEY = "taiyo-syuho-draft-app";
  const api = (p, m, b) => kintone.api(kintone.api.url("/k/v1/" + p, true), m, b);
  const msg = e => ({ code: (e && e.code) || "", message: (e && e.message) || String(e), errors: (e && e.errors) || undefined });
  const saved = () => { try { return localStorage.getItem(KEY) || ""; } catch (e) { return ""; } };
  const field = (type, code, label, o) => Object.assign({ type, code, label }, o || {});
  const FIELDS = {
    kind: field("DROP_DOWN", "kind", "種別", { options: { 週報: { label: "週報", index: "0" }, 予定: { label: "予定", index: "1" } } }),
    user: field("USER_SELECT", "user", "担当者"), day: field("DATE", "day", "日付"), title: field("SINGLE_LINE_TEXT", "title", "内容"),
    data: field("FILE", "data", "週報データ"), pdf: field("FILE", "pdf", "提出したPDF"), ukey: field("SINGLE_LINE_TEXT", "ukey", "キー", { unique: true }) };
  const right = (type, code, ok) => ({ entity: { type, code }, viewable: ok, editable: ok, deletable: ok, includeSubs: false });
  const program = p => { if (!p.includes("var SYUHO_HTML = ") || p.includes('"__SYUHO_HTML__"') || !p.includes("ver. 20")) throw new Error("kintone/dist/syuho_kintone.js の中身を渡してください"); return p; };
  const upload = async text => {
    const f = new FormData(); f.append("__REQUEST_TOKEN__", kintone.getRequestToken()); f.append("file", new Blob([text], { type: "text/javascript" }), "syuho_kintone.js");
    const r = await fetch(kintone.api.url("/k/v1/file", true), { method: "POST", headers: { "X-Requested-With": "XMLHttpRequest" }, body: f });
    if (!r.ok) throw new Error("ファイルを上げられませんでした " + r.status); return (await r.json()).fileKey; };
  async function draft(p) {
    let app = saved(), step = "確認";
    try {
      const src = program(p);
      const had = (await api("apps", "GET", { name: NAME })).apps.filter(a => a.name === NAME);
      if (had.length) return { ok: false, step, app: had[0].appId, message: "同じ名前の公開ずみアプリがあります。止めました。" };
      if (app) try { await api("preview/app/settings", "GET", { app }); } catch (e) { app = ""; }
      step = "アプリの下書き"; if (!app) { app = (await api("preview/app", "POST", { name: NAME })).app; try { localStorage.setItem(KEY, app); } catch (e) {} }
      step = "項目"; const now = (await api("preview/app/form/fields", "GET", { app })).properties, add = {};
      Object.keys(FIELDS).forEach(k => { if (!now[k]) add[k] = FIELDS[k]; });
      if (Object.keys(add).length) await api("preview/app/form/fields", "POST", { app, properties: add });
      step = "一般設定"; await api("preview/app/settings", "PUT", { app, description: "週報アプリを開く場所です。自分の週報だけが見えます。", titleField: { selectionMode: "MANUAL", code: "title" } });
      step = "朝の通知"; await api("preview/app/notifications/reminder", "PUT", { app, timezone: "Asia/Tokyo", notifications: [{ timing: { code: "day", daysLater: "0", time: "07:30" }, filterCond: 'kind in ("予定")', title: "今日やることはこれです", targets: [{ entity: { type: "FIELD_ENTITY", code: "user" }, includeSubs: false }] }] });
      step = "通知を絞る"; await api("preview/app/notifications/general", "PUT", { app, notifications: [], notifyToCommenter: true });
      step = "見える人"; await api("preview/record/acl", "PUT", { app, rights: [{ filterCond: "", entities: [right("FIELD_ENTITY", "user", true), right("GROUP", "everyone", false)] }] });
      step = "一覧（kintoneシステム管理権限が必要）"; await api("preview/app/views", "PUT", { app, views: {
        週報: { type: "CUSTOM", name: "週報", index: "0", html: '<div id="taiyo-syuho"></div>', pager: false, device: "ANY" },
        予定: { type: "LIST", name: "予定", index: "1", fields: ["day", "title", "user"], filterCond: 'kind in ("予定")', sort: "day asc" } } });
      step = "JavaScript（kintoneシステム管理権限が必要）"; const js = async () => ({ js: [{ type: "FILE", file: { fileKey: await upload(src) } }], css: [] });
      await api("preview/app/customize", "PUT", { app, scope: "ALL", desktop: await js(), mobile: await js() });
      return { ok: true, app, settings: location.origin + "/k/admin/app/flow?app=" + app };
    } catch (e) { return Object.assign({ ok: false, step, app }, msg(e)); }
  }
  async function update(p, app) {
    try { const src = program(p), js = async () => ({ js: [{ type: "FILE", file: { fileKey: await upload(src) } }], css: [] });
      const c = await api("preview/app/customize", "GET", { app });
      if (c.desktop.js.length !== 1 || c.mobile.js.length !== 1 || c.desktop.js[0].file.name !== "syuho_kintone.js" || c.desktop.css.length || c.mobile.css.length) return { ok: false, app, message: "ほかの JavaScript・CSS が入っています。止めました。" };
      await api("preview/app/customize", "PUT", { app, scope: c.scope, desktop: await js(), mobile: await js() });
      try { localStorage.setItem(KEY, app); } catch (e) {} return { ok: true, app };
    } catch (e) { return Object.assign({ ok: false, app }, msg(e)); }
  }
  async function check(p) {
    const app = saved(), out = [], t = (n, ok, x) => out.push((ok ? "OK " : "NG ") + n + (ok || x === undefined ? "" : " → " + JSON.stringify(x)));
    if (!app) return ["NG 下書きがありません"];
    const f = (await api("preview/app/form/fields", "GET", { app })).properties; Object.keys(FIELDS).forEach(k => t("項目 " + FIELDS[k].label, f[k] && f[k].type === FIELDS[k].type, f[k])); t("キーの重複禁止", f.ukey && String(f.ukey.unique) === "true");
    const s = await api("preview/app/settings", "GET", { app }); t("通知に出る題名", s.titleField && s.titleField.code === "title", s.titleField);
    const v = (await api("preview/app/views", "GET", { app })).views; t("一覧 週報（PCとスマホ）", v.週報 && v.週報.type === "CUSTOM" && v.週報.device === "ANY" && v.週報.html.includes("taiyo-syuho"), v.週報);
    const r = await api("preview/app/notifications/reminder", "GET", { app }), n = (r.notifications || [])[0]; t("朝7:30の通知（本人あて）", n && n.timing.time === "07:30" && n.timing.code === "day" && n.targets[0].entity.code === "user" && r.timezone === "Asia/Tokyo", r);
    const a = (await api("preview/record/acl", "GET", { app })).rights[0]; t("自分の分だけ見える", a && a.entities.length === 2 && a.entities[0].entity.code === "user" && a.entities[0].viewable && !a.entities[1].viewable, a);
    const c = await api("preview/app/customize", "GET", { app }), want = program(p);
    for (const k of ["desktop", "mobile"]) { const j = c[k].js[0], q = j && await fetch(kintone.api.url("/k/v1/file", true) + "?fileKey=" + encodeURIComponent(j.file.fileKey), { headers: { "X-Requested-With": "XMLHttpRequest" } }); t("JavaScript " + (k === "mobile" ? "スマホ" : "PC"), q && q.ok && await q.text() === want); }
    return out;
  }
  async function publish() {
    const app = saved(); if (!app) return { ok: false, message: "下書きがありません" };
    try { await api("preview/app/deploy", "POST", { apps: [{ app }] });
      for (let i = 0; i < 40; i++) { await new Promise(r => setTimeout(r, 1500)); const st = (await api("preview/app/deploy", "GET", { apps: [app] })).apps[0].status; if (st !== "PROCESSING") return { ok: st === "SUCCESS", status: st, app, url: location.origin + "/k/" + app + "/" }; }
      return { ok: false, status: "PROCESSING", app };
    } catch (e) { return Object.assign({ ok: false, app }, msg(e)); }
  }
  return { draft, update, check, publish };
})();
