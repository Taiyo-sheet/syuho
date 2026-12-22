/* kintone に「週報」アプリを1つ作る（最初の1回だけ）。
   使い方：kintone にログインした画面で F12 → Console に、このファイルの中身を貼って Enter。
   下書きを作るだけで、公開はしない。ほかのアプリは変えない。同じ名前のアプリがあるときは止まる。 */
(async () => {
  const PROGRAM = `__PROGRAM__` /* syuho_kintone.js の中身が入る */;
  const api = (p, m, b) => kintone.api(kintone.api.url("/k/v1/" + p, true), m, b);
  const had = await api("apps", "GET", { name: "週報（連携）" });
  if (had.apps.some(a => a.name === "週報（連携）")) { console.warn("同じ名前のアプリがもうあります。止めました。"); return; }
  if (!confirm("kintone に「週報（連携）」アプリの下書きを作ります（公開はしません）。よろしいですか？")) return;
  const { app } = await api("preview/app", "POST", { name: "週報（連携）" });
  const F = (type, code, label, o = {}) => ({ type, code, label, ...o });
  await api("preview/app/form/fields", "POST", { app, properties: {
    kind: F("DROP_DOWN", "kind", "種別", { options: { 週報: { label: "週報", index: "0" }, 予定: { label: "予定", index: "1" } } }),
    user: F("USER_SELECT", "user", "担当者"), day: F("DATE", "day", "日付"), title: F("SINGLE_LINE_TEXT", "title", "内容"),
    data: F("FILE", "data", "週報データ"), pdf: F("FILE", "pdf", "提出したPDF"), ukey: F("SINGLE_LINE_TEXT", "ukey", "キー", { unique: true }) } });
  await api("preview/app/settings", "PUT", { app, titleField: { selectionMode: "MANUAL", code: "title" } });
  await api("preview/app/views", "PUT", { app, views: {
    週報: { type: "CUSTOM", name: "週報", index: "0", html: '<div id="taiyo-syuho"></div>', pager: false, device: "ANY" },
    予定: { type: "LIST", name: "予定", index: "1", fields: ["day", "title", "user"], filterCond: 'kind in ("予定")', sort: "day asc" } } });
  await api("preview/app/notifications/reminder", "PUT", { app, timezone: "Asia/Tokyo", notifications: [
    { timing: { code: "day", daysLater: "0", time: "07:30" }, filterCond: 'kind in ("予定")', title: "今日やることはこれです", targets: [{ entity: { type: "FIELD_ENTITY", code: "user" }, includeSubs: false }] }] });
  await api("preview/app/notifications/general", "PUT", { app, notifications: [], notifyToCommenter: true });
  // 自分の記録だけ見える・直せる
  const right = (type, code, ok) => ({ entity: code ? { type, code } : { type }, viewable: ok, editable: ok, deletable: ok, includeSubs: false });
  await api("preview/record/acl", "PUT", { app, rights: [{ filterCond: "", entities: [right("FIELD_ENTITY", "user", true), right("GROUP", "everyone", false)] }] });
  const f = new FormData(); f.append("__REQUEST_TOKEN__", kintone.getRequestToken()); f.append("file", new Blob([PROGRAM], { type: "text/javascript" }), "syuho_kintone.js");
  const up = async () => (await (await fetch(kintone.api.url("/k/v1/file", true), { method: "POST", headers: { "X-Requested-With": "XMLHttpRequest" }, body: f })).json()).fileKey;
  const js = async () => ({ js: [{ type: "FILE", file: { fileKey: await up() } }], css: [] });
  await api("preview/app/customize", "PUT", { app, scope: "ALL", desktop: await js(), mobile: await js() });
  console.log("下書きができました（まだ公開していません）。中を確認して「アプリを公開」を押してください: " + location.origin + "/k/admin/app/flow?app=" + app);
})().catch(e => console.error("途中で止まりました。この文を Claude に送ってください:", JSON.stringify(e.errors || e.message || e)));
