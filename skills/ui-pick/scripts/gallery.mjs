// 시안 갤러리 — node gallery.mjs <폴더>
// 폴더 안 meta.json + 시안 html 들을 읽어 index.html 을 만든다.
//  - 시안을 실제 비율로 크게 나란히 (데스크톱 2열)
//  - 시안마다 「기준」 · 가져올 부분(색 · 구조 · 목록 · 글자 · 밀도) · 「별로」를 눌러 고르면 아래 막대에 답 문장이 만들어져 복사된다
//  - interactive 시안은 「눌러 보기」로 그 자리에서 직접 만져 본다
//  - flow(화면 흐름)가 있는 시안은 「화면 흐름」 칸에 첫 화면 → … 순서로 이어서 보여 준다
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
const exists = (f) => fs.existsSync(path.join(dir, f))
for (const v of meta.variants || []) {
  const id = v.id ?? '?'
  if (!v.file) errs.push(`시안 ${id}: file 이 없음`)
  else if (!exists(v.file)) errs.push(`시안 ${id}: ${v.file} 파일이 없음`)
  if (!v.name) errs.push(`시안 ${id}: name 이 없음`)
  if (v.pick && !v.why) errs.push(`시안 ${id}: 추천 시안은 why(추천 이유)가 필요함`)
  for (const s of v.flow || []) {
    if (!s.file || !exists(s.file)) errs.push(`시안 ${id} 흐름: ${s.file || '(file 없음)'} 파일이 없음`)
    if (!s.name) errs.push(`시안 ${id} 흐름: ${s.file} 에 name(화면 이름)이 없음`)
  }
}
if (errs.length) { console.error(errs.join('\n')); process.exit(1) }

const mobile = (meta.platform || 'mobile') === 'mobile'
const W = mobile ? 390 : 1280
const H = mobile ? 844 : 800
const S = mobile ? 0.62 : 0.5 // 시안 칸
const FS = mobile ? 0.5 : 0.3 // 흐름 칸
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const today = new Date().toISOString().slice(0, 10)
const PARTS = meta.parts || ['색', '구조', '목록', '글자', '밀도']

const frame = (file, name, s) => `
    <div class="frame" style="width:${Math.round(W * s)}px;height:${Math.round(H * s)}px">
      <iframe src="${esc(file)}" width="${W}" height="${H}" style="transform:scale(${s})" tabindex="-1" scrolling="no" title="${esc(name)}"></iframe>
      <a class="open" href="${esc(file)}" target="_blank" aria-label="${esc(name)} 크게 보기"></a>
    </div>`

const card = (v) => `
  <figure class="v${v.pick ? ' pick' : ''}" data-id="${esc(v.id)}">
    ${frame(v.file, v.name, S)}
    <figcaption>
      <div class="row">
        <span class="num">${esc(v.id)}</span><b class="name">${esc(v.name)}</b>
        ${v.pick ? '<span class="tag">추천</span>' : ''}
        ${v.flow?.length ? `<a class="tag ghost" href="#flow-${esc(v.id)}">흐름 ${v.flow.length + 1}장</a>` : ''}
        <span class="sp"></span>
        ${v.interactive ? '<button class="try" type="button">눌러 보기</button>' : ''}
        <a class="big" href="${esc(v.file)}" target="_blank">크게</a>
      </div>
      ${v.note ? `<p class="note">${esc(v.note)}</p>` : ''}
      ${v.pick && v.why ? `<p class="why">${esc(v.why)}</p>` : ''}
      ${v.refs?.length ? `<p class="refs">${v.refs.map(esc).join(' · ')}</p>` : ''}
      <div class="pickbar" role="group" aria-label="${esc(v.id)}번 고르기">
        <button class="base" type="button" aria-pressed="false">기준</button>
        <span class="parts">${PARTS.map((p) => `<button class="part" type="button" data-part="${esc(p)}" aria-pressed="false">${esc(p)}</button>`).join('')}</span>
        <button class="nope" type="button" aria-pressed="false">별로</button>
      </div>
    </figcaption>
  </figure>`

const flowRow = (v) => {
  const screens = [{ file: v.file, name: v.flowFirst || '첫 화면' }, ...v.flow]
  return `
  <section class="flow" id="flow-${esc(v.id)}">
    <div class="flowhead"><span class="num">${esc(v.id)}</span><b>${esc(v.name)}</b><span class="sub">화면 흐름 · ${screens.length}장</span></div>
    <div class="strip">${screens.map((s, i) => `${i ? '<span class="arrow" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span>' : ''}
      <figure class="step">${frame(s.file, s.name, FS)}<figcaption><span class="stepn">${i + 1}</span>${esc(s.name)}${s.note ? `<small>${esc(s.note)}</small>` : ''}</figcaption></figure>`).join('')}
    </div>
  </section>`
}

const refs = (meta.refs || []).map((r) => `<li>${r.url ? `<a href="${esc(r.url)}" target="_blank">${esc(r.name)}</a>` : esc(r.name)}${r.take ? `<span>${esc(r.take)}</span>` : ''}</li>`).join('')
const refNames = (meta.refs || []).map((r) => esc(r.name)).join(' · ')
const base = meta.variants.filter((v) => !v.pick)
const picks = meta.variants.filter((v) => v.pick)
const flows = meta.variants.filter((v) => v.flow?.length)
const metaLine = [meta.target, meta.screen, mobile ? '모바일' : '데스크톱', meta.round > 1 ? `${meta.round}차` : '', meta.answers, today].filter(Boolean).map(esc).join('<i>·</i>')
const storeKey = 'ui-pick:' + (meta.title || '') + ':' + (meta.round || 1)

const html = `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(meta.title)} — 시안</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css">
<style>
:root{--bg:#f2f1ee;--card:#fbfbf9;--ink:#17171a;--ink2:#46464d;--sub:#7a7a82;--line:#e2e1dc;--line2:#d2d1cb;--pick:#b5471b;--on:#17171a;--onink:#fbfbf9;--bar:#17171a;--barink:#f2f1ee;--barsub:#9a9aa2;--good:#2d6a4f}
@media (prefers-color-scheme:dark){:root{--bg:#121214;--card:#1a1a1d;--ink:#ececef;--ink2:#c3c3c8;--sub:#8c8c95;--line:#2a2a2f;--line2:#36363c;--pick:#f08a5d;--on:#ececef;--onink:#121214;--bar:#ececef;--barink:#121214;--barsub:#5c5c64;--good:#74c69d}}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.5 Pretendard,"Malgun Gothic",system-ui,sans-serif;-webkit-font-smoothing:antialiased;font-variant-numeric:tabular-nums}
.wrap{max-width:${mobile ? 1480 : 1360}px;margin:0 auto;padding:36px 24px 140px}
header{display:flex;flex-direction:column;gap:6px;padding-bottom:20px;border-bottom:1px solid var(--line)}
h1{font-size:24px;line-height:1.25;margin:0;letter-spacing:-.025em;font-weight:700}
.meta{color:var(--sub);font-size:13px}
.meta i{font-style:normal;margin:0 7px;color:var(--line2)}
details.refs{margin-top:6px;font-size:13px;color:var(--sub)}
details.refs summary{cursor:pointer;list-style:none;display:inline-flex;gap:8px;align-items:center;color:var(--ink2)}
details.refs summary::-webkit-details-marker{display:none}
details.refs summary b{font-weight:600;color:var(--ink)}
details.refs summary::after{content:"";width:6px;height:6px;border-right:1.5px solid var(--sub);border-bottom:1.5px solid var(--sub);transform:rotate(45deg) translateY(-2px);margin-left:2px}
details.refs[open] summary::after{transform:rotate(225deg)}
.refs-list{list-style:none;margin:12px 0 0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:6px 20px}
.refs-list li{font-size:12.5px;padding:6px 0;border-top:1px solid var(--line)}
.refs-list a{color:var(--ink);text-decoration:none;font-weight:600}
.refs-list a:hover{text-decoration:underline}
.refs-list span{color:var(--sub);margin-left:8px}
h2{font-size:12px;letter-spacing:.06em;color:var(--sub);font-weight:600;margin:36px 0 14px;display:flex;align-items:center;gap:10px}
h2::after{content:"";flex:1;height:1px;background:var(--line)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,${Math.round(W * S)}px);gap:40px 32px;justify-content:start}
figure{margin:0}
.frame{position:relative;overflow:hidden;border-radius:${mobile ? 22 : 8}px;background:#fff;box-shadow:0 0 0 1px var(--line2),0 1px 2px rgba(0,0,0,.04),0 8px 24px -12px rgba(0,0,0,.12);transition:box-shadow .15s}
.frame iframe{border:0;transform-origin:0 0;pointer-events:none;display:block}
.frame .open{position:absolute;inset:0}
.frame:hover{box-shadow:0 0 0 2px var(--ink),0 8px 24px -12px rgba(0,0,0,.18)}
.v.pick .frame{box-shadow:0 0 0 1px var(--pick),0 8px 24px -12px rgba(0,0,0,.12)}
.v.live .frame{box-shadow:0 0 0 2px var(--pick)}
.v.live .frame iframe{pointer-events:auto}
.v.live .frame .open{display:none}
.v.isbase .frame{box-shadow:0 0 0 2px var(--ink),0 10px 28px -12px rgba(0,0,0,.22)}
.v.isnope .frame{opacity:.45}
figcaption{padding:12px 2px 0}
.row{display:flex;align-items:center;gap:8px;min-height:26px}
.num{font-weight:700;font-size:13px;min-width:22px;height:22px;border-radius:5px;display:inline-grid;place-items:center;background:var(--ink);color:var(--bg)}
.name{font-size:15px;letter-spacing:-.01em}
.sp{flex:1}
.tag{font-size:11px;font-weight:700;color:var(--pick);border:1px solid currentColor;border-radius:4px;padding:0 5px;line-height:17px;text-decoration:none}
.tag.ghost{color:var(--sub);font-weight:600}
.tag.ghost:hover{color:var(--ink)}
.big{font-size:12px;color:var(--sub);text-decoration:none;padding:3px 4px}
.big:hover{color:var(--ink)}
button{font:inherit;cursor:pointer}
.try{font-size:12px;font-weight:600;border:1px solid var(--line2);background:var(--card);color:var(--ink);border-radius:6px;padding:3px 9px}
.v.live .try{background:var(--pick);border-color:var(--pick);color:#fff}
.note{margin:4px 0 0;color:var(--ink2);font-size:13px}
.why{margin:4px 0 0;font-size:13px;color:var(--ink);padding-left:10px;border-left:2px solid var(--pick)}
.refs{margin:4px 0 0;font-size:12px;color:var(--sub)}
.pickbar{display:flex;align-items:center;gap:4px;margin-top:10px;flex-wrap:wrap}
.pickbar button{font-size:12px;border:1px solid var(--line2);background:transparent;color:var(--ink2);border-radius:999px;padding:3px 10px;line-height:18px;transition:background .12s,color .12s,border-color .12s}
.pickbar button:hover{border-color:var(--ink2);color:var(--ink)}
.pickbar .parts{display:inline-flex;gap:4px;margin:0 6px;padding:0 6px;border-left:1px solid var(--line);border-right:1px solid var(--line)}
.pickbar .base[aria-pressed=true]{background:var(--on);color:var(--onink);border-color:var(--on);font-weight:600}
.pickbar .part[aria-pressed=true]{background:color-mix(in srgb,var(--good) 14%,transparent);color:var(--good);border-color:var(--good);font-weight:600}
.pickbar .nope[aria-pressed=true]{color:var(--sub);text-decoration:line-through;border-style:dashed}
.flow{margin-top:18px;padding:18px 0 8px;border-top:1px solid var(--line)}
.flowhead{display:flex;align-items:center;gap:8px;margin-bottom:12px}
.flowhead .sub{color:var(--sub);font-size:13px}
.strip{display:flex;align-items:flex-start;gap:14px;overflow-x:auto;padding:4px 2px 12px}
.step figcaption{font-size:13px;color:var(--ink2);display:flex;align-items:baseline;gap:6px;flex-wrap:wrap}
.step small{color:var(--sub);font-size:12px;width:100%}
.stepn{font-size:11px;font-weight:700;color:var(--sub)}
.arrow{align-self:center;flex:none;color:var(--line2);margin-top:-28px}
.arrow svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round}
.dock{position:fixed;left:50%;bottom:20px;transform:translateX(-50%);width:min(880px,calc(100% - 32px));background:var(--bar);color:var(--barink);border-radius:12px;padding:10px 10px 10px 16px;display:flex;align-items:center;gap:10px;box-shadow:0 12px 40px -12px rgba(0,0,0,.45);z-index:10}
.dock .say{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.dock .line{font-weight:600;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dock .line.empty{font-weight:400;color:var(--barsub)}
.dock input{all:unset;font-size:12.5px;color:var(--barink);width:100%}
.dock input::placeholder{color:var(--barsub)}
.dock .acts{display:flex;gap:4px;flex:none}
.dock .acts button{border:1px solid color-mix(in srgb,var(--barink) 22%,transparent);background:transparent;color:var(--barink);border-radius:7px;padding:6px 10px;font-size:12.5px}
.dock .acts button:hover{background:color-mix(in srgb,var(--barink) 10%,transparent)}
.dock .acts button:disabled{opacity:.35;cursor:default;background:transparent}
.dock .acts .copy{background:var(--barink);color:var(--bar);border-color:var(--barink);font-weight:700;padding:6px 14px}
.dock .acts .copy:disabled{background:transparent;color:var(--barink)}
.dock .done{position:absolute;right:12px;top:-30px;font-size:12px;background:var(--bar);color:var(--barink);padding:3px 9px;border-radius:6px;opacity:0;transform:translateY(4px);transition:opacity .15s,transform .15s;pointer-events:none}
.dock .done.show{opacity:1;transform:none}
@media (max-width:700px){.dock{flex-wrap:wrap}.dock .acts{width:100%;justify-content:flex-end}}
</style></head><body><div class="wrap">
<header>
  <h1>${esc(meta.title)}</h1>
  <div class="meta">${metaLine}</div>
  ${refs ? `<details class="refs"><summary><b>레퍼런스 ${meta.refs.length}</b>${refNames}</summary><ul class="refs-list">${refs}</ul></details>` : ''}
</header>
${base.length ? `<h2>레퍼런스 시안</h2><div class="grid">${base.map(card).join('')}</div>` : ''}
${picks.length ? `<h2>추천</h2><div class="grid">${picks.map(card).join('')}</div>` : ''}
${flows.length ? `<h2>화면 흐름</h2>${flows.map(flowRow).join('')}` : ''}
</div>
<div class="dock" role="region" aria-label="고른 것">
  <div class="say"><div class="line empty" id="line">시안 아래에서 「기준」과 가져올 부분을 고르세요</div><input id="memo" placeholder="한 줄 메모 (예: 글자 조금 더 크게)" maxlength="80"></div>
  <div class="acts">
    <button type="button" data-cmd="더" disabled title="기준 시안 근처로 더">더 보기</button>
    <button type="button" data-cmd="흐름" disabled title="기준 시안을 첫 화면 → 상세 → 완료까지">흐름</button>
    <button type="button" data-cmd="확정" disabled title="실제 코드로 옮기고 띄워서 시안과 비교">확정</button>
    <button type="button" class="copy" disabled>복사</button>
  </div>
  <span class="done" id="done">복사했어요 — 채팅에 붙여 넣으세요</span>
</div>
<script>
(function(){
  var KEY=${JSON.stringify(storeKey)};
  var st={base:null,parts:{},nope:{},memo:''};
  try{var s=JSON.parse(localStorage.getItem(KEY)||'null');if(s)st=s}catch(e){}
  var figs=[].slice.call(document.querySelectorAll('.v'));
  function save(){try{localStorage.setItem(KEY,JSON.stringify(st))}catch(e){}}
  function sentence(){
    var bits=[];
    if(st.base)bits.push(st.base);
    var from={};Object.keys(st.parts).forEach(function(k){var id=k.split('|')[0],p=k.split('|')[1];if(id===st.base)return;(from[id]=from[id]||[]).push(p)});
    Object.keys(from).forEach(function(id){bits.push(id+' '+from[id].join('·'))});
    var s=bits.join(' + ');
    var no=Object.keys(st.nope);if(no.length)s+=(s?' · ':'')+no.join('·')+' 별로';
    if(st.memo)s+=(s?' · ':'')+st.memo;
    return s;
  }
  function paintLine(){var s=sentence(),line=document.getElementById('line');line.textContent=s||'시안 아래에서 「기준」과 가져올 부분을 고르세요';line.classList.toggle('empty',!s);document.querySelector('.copy').disabled=!s}
  function render(){
    figs.forEach(function(f){
      var id=f.dataset.id;
      f.classList.toggle('isbase',st.base===id);f.classList.toggle('isnope',!!st.nope[id]);
      f.querySelector('.base').setAttribute('aria-pressed',st.base===id);
      f.querySelector('.nope').setAttribute('aria-pressed',!!st.nope[id]);
      [].forEach.call(f.querySelectorAll('.part'),function(b){b.setAttribute('aria-pressed',!!st.parts[id+'|'+b.dataset.part])});
    });
    paintLine();
    [].forEach.call(document.querySelectorAll('[data-cmd]'),function(b){b.disabled=!st.base});
    document.getElementById('memo').value=st.memo||'';
  }
  figs.forEach(function(f){
    var id=f.dataset.id;
    f.querySelector('.base').onclick=function(){st.base=st.base===id?null:id;if(st.base)delete st.nope[id];save();render()};
    f.querySelector('.nope').onclick=function(){if(st.nope[id])delete st.nope[id];else{st.nope[id]=1;if(st.base===id)st.base=null}save();render()};
    [].forEach.call(f.querySelectorAll('.part'),function(b){b.onclick=function(){var k=id+'|'+b.dataset.part;if(st.parts[k])delete st.parts[k];else st.parts[k]=1;save();render()}});
    var t=f.querySelector('.try');if(t)t.onclick=function(){var on=f.classList.toggle('live');t.textContent=on?'그만 보기':'눌러 보기'};
  });
  document.getElementById('memo').oninput=function(e){st.memo=e.target.value.trim();save();paintLine()};
  function fallback(text){var a=document.createElement('textarea');a.value=text;document.body.appendChild(a);a.select();try{document.execCommand('copy')}catch(e){}a.remove()}
  function copy(text){
    var ok=function(){var d=document.getElementById('done');d.classList.add('show');setTimeout(function(){d.classList.remove('show')},1600)};
    if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(text).then(ok,function(){fallback(text);ok()});else{fallback(text);ok()}
  }
  document.querySelector('.copy').onclick=function(){copy(sentence())};
  [].forEach.call(document.querySelectorAll('[data-cmd]'),function(b){b.onclick=function(){
    if(!st.base)return;var s=sentence(),head=st.base+' '+b.dataset.cmd;
    var rest=s.indexOf(st.base)===0?s.slice(st.base.length).replace(/^ (\\+|·) /,''):s;
    copy(rest?head+' · '+rest:head);
  }});
  render();
})();
</script>
</body></html>`

const out = path.join(dir, 'index.html')
fs.writeFileSync(out, html, 'utf8')
console.log(out)
