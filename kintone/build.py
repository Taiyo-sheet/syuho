#!/usr/bin/env python3
"""index.html を kintone の JavaScript に入れて、kintone/dist/syuho_kintone.js を作る。index.html を直したら動かす。"""
import json, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
html = (root / "index.html").read_text(encoding="utf-8")
mark = "<head>"
assert html.count(mark) >= 1
html = html.replace(mark, mark + "<script>window.__SYUHO_KINTONE=true</script>", 1)
src = (root / "kintone/syuho_kintone.js").read_text(encoding="utf-8")
assert src.count('"__SYUHO_HTML__"') == 1
out = root / "kintone/dist/syuho_kintone.js"
out.parent.mkdir(exist_ok=True)
out.write_text(src.replace('"__SYUHO_HTML__"', json.dumps(html)), encoding="utf-8", newline="\n")
print(out, out.stat().st_size, "bytes")
