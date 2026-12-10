// 시안 갤러리 — node gallery.mjs <폴더>
// 폴더 안 meta.json + vN.html 들을 읽어 index.html 을 만든다 (모든 시안을 실제 비율로 나란히).
import fs from 'node:fs'
import path from 'node:path'

const dir = path.resolve(process.argv[2] || '.')
const metaFile = path.join(dir, 'meta.json')
if (!fs.existsSync(metaFile)) { console.error(`meta.json 이 없습니다: ${metaFile}`); process.exit(1) }
let meta
try { meta = JSON.parse(fs.readFileSync(metaFile, 'utf8')) } catch (e) { console.error('meta.json 형식 오류: ' + e.message); process.exit(1) }

const errs = []
if (!meta.title) errs.push('title 이 없음')
if (!Array.isArray(meta.variants) || !meta.variants.length) errs.push('variants 가 비었음')
for (const v of meta.variants || []) {
  if (!v.file) errs.push(`시안 ${v.id ?? '?'}: file 이 없음`)
  else if (!fs.existsSync(path.join(dir, v.file))) errs.push(`시안 ${v.id ?? '?'}: ${v.file} 파일이 없음`)
  if (!v.name) errs.push(`시안 ${v.id ?? '?'}: name 이 없음`)
  if (v.pick && !v.why) errs.push(`시안 ${v.id ?? '?'}: 추천 시안은 why(추천 이유)가 필요함`)
}
if (errs.length) { console.error(errs.join('\n')); process.exit(1) }

const mobile = (meta.platform || 'mobile') === 'mobile'
const W = mobile ? 390 : 1280
const H = mobile ? 844 : 800
const S = mobile ? 0.62 : 0.5
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const today = new Date().toISOString().slice(0, 10)

const card = (v) => `
  <figure class="v${v.pick ? ' pick' : ''}${v.interactive ? ' int' : ''}">
    <div class="frame">
      <iframe src="${esc(v.file)}" width="${W}" height="${H}" tabindex="-1" scrolling="no" title="${esc(v.name)}"></iframe>
      <a class="open" href="${esc(v.file)}" target="_blank" aria-label="크게 보기"></a>
    </div>
    <figcaption>
      <div class="row"><span class="num">${esc(v.id)}</span><b>${esc(v.name)}</b>${v.pick ? '<span class="tag">추천</span>' : ''}${v.interactive ? '<button class="try" type="button">눌러 보기</button>' : ''}<a class="big" href="${esc(v.file)}" target="_blank">크게</a></div>
      ${v.note ? `<p>${esc(v.note)}</p>` : ''}
      ${v.pick && v.why ? `<p class="why">${esc(v.why)}</p>` : ''}
      ${v.refs?.length ? `<p class="refs">${v.refs.map(esc).join(' · ')}</p>` : ''}
    </figcaption>
  </figure>`

const refs = (meta.refs || []).map((r) => `<li>${r.url ? `<a href="${esc(r.url)}" target="_blank">${esc(r.name)}</a>` : esc(r.name)}${r.take ? `<span>${esc(r.take)}</span>` : ''}</li>`).join('')
const refNames = (meta.refs || []).map((r) => esc(r.name)).join(' · ')
const base = meta.variants.filter((v) => !v.pick)
const picks = meta.variants.filter((v) => v.pick)

const html = `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(meta.title)} 시안</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css">
<style>
:root{--bg:#f4f4f2;--card:#fff;--ink:#18181b;--sub:#6b6b73;--line:#e3e3df;--accent:#18181b;--pick:#c2410c}
@media (prefers-color-scheme:dark){:root{--bg:#111113;--card:#1b1b1e;--ink:#ededf0;--sub:#9a9aa3;--line:#2c2c31;--accent:#ededf0;--pick:#fb923c}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.5 Pretendard,"Malgun Gothic",system-ui,sans-serif}
.wrap{max-width:1600px;margin:0 auto;padding:28px 16px 64px}
header{display:flex;flex-wrap:wrap;gap:8px 24px;align-items:baseline;margin-bottom:6px}
h1{font-size:22px;margin:0;letter-spacing:-.02em}
.meta{color:var(--sub);font-size:13px}
details.refs{margin-top:8px;font-size:13px;color:var(--sub)}details.refs summary{cursor:pointer;font-weight:600;color:var(--ink)}details.refs summary span{font-weight:400;color:var(--sub);margin-left:6px}
.refs-list{list-style:none;margin:10px 0 0;padding:0;display:flex;flex-wrap:wrap;gap:6px}
.refs-list li{border:1px solid var(--line);background:var(--card);border-radius:6px;padding:3px 9px;font-size:12.5px}
.refs-list a{color:var(--ink);text-decoration:none;font-weight:600}
.refs-list span{color:var(--sub);margin-left:6px}
h2{font-size:13px;color:var(--sub);font-weight:600;margin:32px 0 12px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,${Math.round(W * S)}px);gap:36px 28px}
figure{margin:0}
.frame{display:block;width:${Math.round(W * S)}px;height:${Math.round(H * S)}px;overflow:hidden;border-radius:${mobile ? 18 : 8}px;border:1px solid var(--line);background:#fff;position:relative}
.frame:hover{outline:2px solid var(--accent);outline-offset:2px}
.frame .open{position:absolute;inset:0}
.live .frame .open{display:none}
.live .frame iframe{pointer-events:auto}
.live .frame{outline:2px solid var(--pick);outline-offset:2px}
.try{font:inherit;font-size:12px;font-weight:600;border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:5px;padding:2px 8px;cursor:pointer}
.live .try{background:var(--ink);color:var(--bg);border-color:var(--ink)}
.big{margin-left:auto;font-size:12px;color:var(--sub);text-decoration:none}
.big:hover{color:var(--ink)}
.frame iframe{border:0;transform:scale(${S});transform-origin:0 0;pointer-events:none}
.pick .frame{border-color:var(--pick)}
figcaption{padding:10px 2px 0}
.row{display:flex;align-items:center;gap:8px}
.num{font-weight:700;font-variant-numeric:tabular-nums;min-width:20px}
.tag{font-size:11px;font-weight:700;color:var(--pick);border:1px solid var(--pick);border-radius:4px;padding:0 5px}
figcaption p{margin:3px 0 0;color:var(--sub);font-size:13px}
figcaption .why{color:var(--ink)}
figcaption .refs{font-size:12px}
footer{margin-top:40px;padding-top:16px;border-top:1px solid var(--line);color:var(--sub);font-size:13px}
footer code{background:var(--card);border:1px solid var(--line);border-radius:4px;padding:1px 6px;color:var(--ink)}
</style></head><body><div class="wrap">
<header><h1>${esc(meta.title)}</h1><span class="meta">${[meta.target, meta.screen, mobile ? '모바일' : '데스크톱', meta.round > 1 ? `${meta.round}차` : '', today].filter(Boolean).map(esc).join(' · ')}</span></header>
${refs ? `<details class="refs"><summary>레퍼런스 ${meta.refs.length} <span>${refNames}</span></summary><ul class="refs-list">${refs}</ul></details>` : ''}
${base.length ? `<h2>레퍼런스 시안</h2><div class="grid">${base.map(card).join('')}</div>` : ''}
${picks.length ? `<h2>추천</h2><div class="grid">${picks.map(card).join('')}</div>` : ''}
<footer>답하는 법 &nbsp; <code>2</code> 고르기 · <code>2 더</code> 근처로 더 · <code>2 + 5 색</code> 섞기 · <code>2에서 목록만 바꿔</code> · <code>2 확정</code></footer>
</div>
<script>document.querySelectorAll('.try').forEach(function(b){b.addEventListener('click',function(){var f=b.closest('figure');var on=f.classList.toggle('live');b.textContent=on?'그만 보기':'눌러 보기'})})</script>
</body></html>`

const out = path.join(dir, 'index.html')
fs.writeFileSync(out, html, 'utf8')
console.log(out)
