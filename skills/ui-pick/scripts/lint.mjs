// AI 티 자동 검사 — node lint.mjs <폴더> [v1.html …]
// 시안을 설치된 크롬 · 엣지(머리 없이)로 열어, 페이지 안에서 직접 재고(색 · 모서리 · 그림자 · 빈 공간 · 넘친 글자 · 문구) 결과를 돌려받는다.
// 결과: 시안마다 ✗(꼭 고칠 것) · △(살펴볼 것) 목록. ✗ 가 하나라도 있으면 종료 코드 1. --json 이면 JSON 으로.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { findBrowser, viewport, listPages } from './browser.mjs'

const args = process.argv.slice(2)
const asJson = args.includes('--json')
const rest = args.filter((a) => a !== '--json')
const dir = path.resolve(rest[0] || '.')
const [W, H] = viewport(dir)
const files = rest.slice(1).length ? rest.slice(1) : listPages(dir)
if (!files.length) { console.error('검사할 시안(vN.html)이 없습니다'); process.exit(1) }
const browser = findBrowser()
if (!browser) { console.error('크롬 · 엣지 · 크로미움을 찾지 못했습니다. UI_PICK_BROWSER 환경변수로 실행 파일 경로를 알려 주세요.'); process.exit(1) }

// ── 페이지 안에서 도는 측정 코드 (문자열로 넣는다) ──
function probe() {
  const out = { errors: [], warns: [], stats: {} }
  const E = (m) => out.errors.push(m)
  const Wn = (m) => out.warns.push(m)
  const vw = innerWidth, vh = innerHeight
  const all = [...document.body.querySelectorAll('*')].filter((el) => !['SCRIPT', 'STYLE', 'META', 'LINK', 'TITLE', 'BR'].includes(el.tagName))
  const vis = all.filter((el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.02 && r.bottom > 0 && r.right > 0 && r.top < vh && r.left < vw })
  const hex = (c) => { const m = String(c).match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/); if (!m || (m[4] !== undefined && +m[4] < 0.05)) return null; return '#' + [m[1], m[2], m[3]].map((x) => Math.round(+x).toString(16).padStart(2, '0')).join('') }
  const short = (el) => { const t = (el.innerText || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 24); return `<${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/)[0] : ''}>${t ? ' 「' + t + '」' : ''}` }

  // 1) 테일윈드 · AI 기본 색
  const BAN = { '#3b82f6': '기본 파랑(blue-500)', '#2563eb': '기본 파랑(blue-600)', '#1d4ed8': '기본 파랑(blue-700)', '#60a5fa': '기본 파랑(blue-400)', '#6366f1': '기본 남보라(indigo-500)', '#4f46e5': '기본 남보라(indigo-600)', '#8b5cf6': '기본 보라(violet-500)', '#7c3aed': '기본 보라(violet-600)', '#a855f7': '기본 보라(purple-500)' }
  const BG = { '#f3f4f6': 'gray-100', '#f9fafb': 'gray-50', '#f1f5f9': 'slate-100', '#f8fafc': 'slate-50' }
  const banHits = {}
  let grayBg = 0
  for (const el of vis) {
    const s = getComputedStyle(el)
    for (const p of ['backgroundColor', 'color', 'borderTopColor']) {
      const h = hex(s[p]); if (h && BAN[h]) (banHits[BAN[h]] ||= []).push(el)
    }
    const r = el.getBoundingClientRect()
    const bh = hex(s.backgroundColor)
    if (bh && BG[bh] && r.width * r.height > vw * vh * 0.3) grayBg++
    if (/gradient/.test(s.backgroundImage)) {
      const cols = [...s.backgroundImage.matchAll(/rgba?\([^)]+\)/g)].map((m) => hex(m[0])).filter(Boolean)
      const hues = cols.map((c) => { const [r1, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255); const mx = Math.max(r1, g, b), mn = Math.min(r1, g, b); if (mx - mn < 0.15) return null; let h = mx === r1 ? (g - b) / (mx - mn) : mx === g ? 2 + (b - r1) / (mx - mn) : 4 + (r1 - g) / (mx - mn); return ((h * 60) + 360) % 360 }).filter((x) => x !== null)
      if (hues.some((h) => h >= 200 && h <= 300) && r.width * r.height > 4000) E(`파랑 · 보라 그라데이션: ${short(el)}`)
    }
    if (s.backdropFilter && s.backdropFilter !== 'none' && /blur/.test(s.backdropFilter)) Wn(`유리 효과(backdrop blur): ${short(el)}`)
  }
  for (const [name, els] of Object.entries(banHits)) (els.length >= 3 ? E : Wn)(`${name} ${els.length}곳 — 직접 고른 색으로 (예: ${short(els[0])})`)
  if (grayBg) Wn(`화면 큰 면적이 테일윈드 기본 회색(${Object.values(BG).join('/')}) 배경 — 흰 카드와 같이 쓰면 템플릿처럼 보임`)

  // 2) 둥근 카드 · 큰 그림자 남발
  const boxes = vis.filter((el) => { const r = el.getBoundingClientRect(); return r.width >= 80 && r.height >= 48 })
  const round = boxes.filter((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius) >= 12)
  if (round.length >= 8) (round.length >= 14 ? E : Wn)(`큰 둥근 모서리(12px 이상) 상자 ${round.length}개 — 모서리를 줄이거나 상자 대신 구분선 · 여백으로`)
  const shadow = boxes.filter((el) => { const s = getComputedStyle(el).boxShadow; if (!s || s === 'none') return false; return [...s.matchAll(/(-?[\d.]+)px\s+(-?[\d.]+)px\s+([\d.]+)px/g)].some((m) => +m[3] >= 20) })
  if (shadow.length >= 4) Wn(`큰 그림자(흐림 20px 이상) 상자 ${shadow.length}개 — 떠 있는 카드 나열은 AI 티`)

  // 3) 숫자 카드 줄 (형제 3~4개가 비슷한 크기 + 큰 숫자)
  const parents = new Set(vis.map((el) => el.parentElement).filter(Boolean))
  for (const p of parents) {
    const kids = [...p.children].filter((k) => vis.includes(k))
    if (kids.length < 3 || kids.length > 5) continue
    const rs = kids.map((k) => k.getBoundingClientRect())
    const sameRow = rs.every((r) => Math.abs(r.top - rs[0].top) < 4) && rs.every((r) => Math.abs(r.height - rs[0].height) < 8 && r.width > 120 && r.height > 70)
    if (!sameRow) continue
    const bigNum = kids.filter((k) => [...k.querySelectorAll('*')].some((d) => parseFloat(getComputedStyle(d).fontSize) >= 26 && /^[\s\d.,%+\-원건개명/:D]+$/.test((d.textContent || '').trim()) && (d.textContent || '').trim().length <= 10))
    if (bigNum.length >= 3) { E(`「숫자 카드 ${kids.length}개 한 줄」 대시보드 — 가장 AI 티 나는 구조. 숫자는 목록 · 표 · 제목 줄 안으로`); break }
  }

  // 4) 글자 넘침 · 화면 밖
  let over = 0
  for (const el of vis) {
    const s = getComputedStyle(el)
    if (!el.childNodes.length || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue
    if (el.scrollWidth > el.clientWidth + 2 && s.textOverflow !== 'ellipsis' && (s.overflowX === 'hidden' || s.overflow === 'hidden' || s.whiteSpace === 'nowrap')) { if (over++ < 4) Wn(`글자가 잘림: ${short(el)}`) }
  }
  const fullW = Math.max(vw, outerWidth || 0) // 세로 스크롤 막대 자리만큼 innerWidth 가 줄어드는 것은 넘침이 아니다
  if (document.documentElement.scrollWidth > fullW + 2) E(`가로로 화면 밖까지 넘침 (${document.documentElement.scrollWidth}px > ${fullW}px)`)

  // 5) 빈 공간 — 32px 칸마다 글자 · 아이콘 · 선 · 색면이 있는지
  const C = 32, cols = Math.ceil(vw / C), rows = Math.ceil(vh / C)
  const marks = vis.filter((el) => {
    const s = getComputedStyle(el); const r = el.getBoundingClientRect()
    const txt = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
    const media = /^(SVG|IMG|CANVAS|INPUT|TEXTAREA|SELECT|BUTTON|PROGRESS|HR|path|rect|circle|line|polyline)$/i.test(el.tagName)
    const small = r.width * r.height < vw * vh * 0.06 && (hex(s.backgroundColor) || (s.borderTopWidth !== '0px' && hex(s.borderTopColor)))
    return txt || media || small
  }).map((el) => el.getBoundingClientRect())
  const filled = Array.from({ length: rows }, () => new Array(cols).fill(false))
  for (const r of marks) for (let y = Math.max(0, Math.floor(r.top / C)); y <= Math.min(rows - 1, Math.floor((r.bottom - 1) / C)); y++) for (let x = Math.max(0, Math.floor(r.left / C)); x <= Math.min(cols - 1, Math.floor((r.right - 1) / C)); x++) filled[y][x] = true
  // 비어 있는 가장 큰 직사각형 (히스토그램 방식)
  let best = 0; const hgt = new Array(cols).fill(0)
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) hgt[x] = filled[y][x] ? 0 : hgt[x] + 1
    const st = []
    for (let x = 0; x <= cols; x++) { const h = x < cols ? hgt[x] : 0; while (st.length && hgt[st[st.length - 1]] >= h) { const top = hgt[st.pop()]; const left = st.length ? st[st.length - 1] + 1 : 0; best = Math.max(best, top * (x - left)) } st.push(x) }
  }
  const emptyRatio = best / (rows * cols)
  out.stats.emptyBlock = Math.round(emptyRatio * 100)
  if (emptyRatio >= 0.25) E(`빈 공간이 화면의 ${Math.round(emptyRatio * 100)}% — 실제 데이터 양으로 채우기`)
  else if (emptyRatio >= 0.15) Wn(`빈 공간이 화면의 ${Math.round(emptyRatio * 100)}%`)

  // 6) 문구 · 이모지
  const text = document.body.innerText
  const PROMO = ['손쉽게', '간편하게', '스마트한', '똑똑한', '혁신적', '완벽한', '최적의', '새로운 경험', '지금 바로', '해보세요!', '경험해 보세요', '한 번에 해결', 'lorem', 'Lorem', '제목입니다', '내용입니다', '텍스트입니다', '사용자1', '사용자 1', '홍길동', '김철수', '예시 텍스트', '샘플']
  const hits = PROMO.filter((p) => text.includes(p))
  if (hits.length) E(`홍보 문구 · 가짜 데이터: ${hits.join(', ')}`)

  // 한국어 AI 티 — 번역투 · 딱딱한 문구 · 말투 섞임 · 느낌표
  const KO = [
    [/를 통해|을 통해/g, '「~를 통해」 → 「~로」'], [/에 대한/g, '「~에 대한」 → 빼거나 「~」'],
    [/하는 것이 가능|할 수 있습니다/g, '「~할 수 있습니다」 → 「~할 수 있어요」 또는 빼기'], [/되어[지집]/g, '「~되어집니다」 이중 피동 → 「~돼요」'],
    [/\d+\s*개의\s/g, '「3개의 항목」 → 「항목 3개」'], [/당신|귀하|사용자님/g, '「당신 · 귀하」 → 주어 생략'],
    [/하시겠습니까\?|주시기 바랍니다/g, '「~하시겠습니까? · ~주시기 바랍니다」 → 「~할까요? · ~해 주세요」'],
    [/제출하기|확인하기|삭제하기|로드 중|로딩 중/g, '버튼 · 상태 말 → 「보내기 · 확인 · 삭제 · 불러오는 중」'],
    [/존재하지 않습니다|발생하였습니다|완료되었습니다/g, '딱딱한 안내 → 「없어요 · 문제가 생겼어요 · 다 됐어요」'],
  ]
  const koHits = []
  for (const [re, fix] of KO) { const m = text.match(re); if (m) koHits.push(`${fix} (${m.length}곳)`) }
  if (koHits.length) (koHits.length >= 3 ? E : Wn)(`한국어 번역투 · 딱딱한 문구: ${koHits.join(' / ')}`)
  const formal = (text.match(/[가-힣](니다|니까|십시오)(?=[.!?]?(\s|$))/g) || []).length
  const polite = (text.match(/[가-힣](요|죠)(?=[.!?]?(\s|$))/g) || []).length
  out.stats.tone = { formal, polite }
  if (formal >= 2 && polite >= 2) Wn(`말투가 섞임 — 「~합니다」 ${formal}곳 · 「~해요」 ${polite}곳. 한 가지로`)
  const bang = (text.match(/!/g) || []).length
  if (bang >= 3) Wn(`느낌표 ${bang}개 — 0~1개로`)
  const emo = text.match(/\p{Extended_Pictographic}/gu) || []
  const emoOnly = emo.filter((c) => !/[©®™✓✔✕✗×→←↑↓▲▼●○◆■□★☆]/.test(c))
  if (emoOnly.length >= 2) E(`이모지 ${emoOnly.length}개 (${[...new Set(emoOnly)].slice(0, 5).join(' ')}) — 아이콘은 SVG 로`)

  // 7) 글자 크기 · 색 가짓수 · 아이콘 유무
  const sizes = new Set(); const accents = new Set()
  for (const el of vis) {
    const s = getComputedStyle(el)
    if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) sizes.add(Math.round(parseFloat(s.fontSize)))
    for (const p of ['backgroundColor', 'color']) {
      const h = hex(s[p]); if (!h) continue
      const [r1, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); const mx = Math.max(r1, g, b), mn = Math.min(r1, g, b)
      if (mx - mn > 60 && mx > 80) accents.add(h)
    }
  }
  out.stats.fontSizes = [...sizes].sort((a, b) => a - b)
  out.stats.accentColors = accents.size
  if (sizes.size > 8) Wn(`글자 크기 ${sizes.size}가지 (${out.stats.fontSizes.join(' · ')}) — 4~6단계로 줄이기`)
  if (accents.size > 10) Wn(`진한 색 ${accents.size}가지 — 메인 1개 + 상태색 몇 개로`)
  const icons = document.querySelectorAll('svg').length
  out.stats.icons = icons
  if (icons < 4) Wn(`아이콘(SVG) ${icons}개 — 메뉴 · 버튼에 아이콘이 없으면 와이어프레임처럼 보임`)
  if (vis.length < 120) Wn(`보이는 요소 ${vis.length}개 — 실제 화면치고 너무 단순함`)
  out.stats.elements = vis.length
  return out
}

const tmpProfile = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-pick-lint-'))
const results = []
for (const f of files) {
  const src = path.join(dir, f)
  if (!fs.existsSync(src)) { results.push({ file: f, errors: ['파일이 없음'], warns: [] }); continue }
  const tmp = path.join(path.dirname(src), `.lint-${path.basename(f)}`)
  const inject = `<script>(function(){function run(){var r;try{r=(${probe.toString()})()}catch(e){r={errors:['검사 실패: '+e.message],warns:[]}}var s=document.createElement('script');s.type='application/json';s.id='__uipick_lint';s.textContent=JSON.stringify(r);document.documentElement.appendChild(s)}if(document.readyState==='complete')setTimeout(run,300);else addEventListener('load',function(){setTimeout(run,300)})})()</script>`
  fs.writeFileSync(tmp, fs.readFileSync(src, 'utf8').replace(/<\/body>(?![\s\S]*<\/body>)/i, inject + '</body>') + (/<\/body>/i.test(fs.readFileSync(src, 'utf8')) ? '' : inject))
  const r = spawnSync(browser, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', `--user-data-dir=${tmpProfile}`, `--window-size=${W},${H}`, '--virtual-time-budget=4000', '--dump-dom', pathToFileURL(tmp).href], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 60000 })
  fs.rmSync(tmp, { force: true })
  const m = (r.stdout || '').match(/<script type="application\/json" id="__uipick_lint">([\s\S]*?)<\/script>/)
  if (!m) { results.push({ file: f, errors: ['검사 결과를 받지 못함 (페이지 오류?)'], warns: [] }); continue }
  const unesc = m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
  results.push({ file: f, ...JSON.parse(unesc) })
}
fs.rmSync(tmpProfile, { recursive: true, force: true })

if (asJson) console.log(JSON.stringify(results, null, 1))
else {
  for (const r of results) {
    const st = r.stats ? ` (빈 공간 ${r.stats.emptyBlock}% · 아이콘 ${r.stats.icons} · 요소 ${r.stats.elements})` : ''
    console.log(`\n${r.file}${r.errors.length ? '  ✗ ' + r.errors.length : ''}${r.warns.length ? '  △ ' + r.warns.length : ''}${!r.errors.length && !r.warns.length ? '  통과' : ''}${st}`)
    for (const e of r.errors) console.log('  ✗ ' + e)
    for (const w of r.warns) console.log('  △ ' + w)
  }
}
process.exit(results.some((r) => r.errors.length) ? 1 : 0)
