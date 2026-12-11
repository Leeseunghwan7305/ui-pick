// 시안 ↔ 실제 화면 비교 — node compare.mjs <시안.html> <실제 주소> [--tokens tokens.json] [--out 폴더] [--size 390x844] [--name 이름] [--json]
// 같은 크기로 둘 다 열어 (1) 나란히 · 다른 곳 표시 이미지 (2) 실제 화면에 디자인 값 밖의 색 · 글자 크기 · 모서리가 쓰였는지
// (3) 글꼴 · 가로 넘침 · 스크립트 오류 · 빈 화면을 검사한다. ✗ 가 하나라도 있으면 종료 코드 1.
import fs from 'node:fs'
import path from 'node:path'
import { launch } from './cdp.mjs'
import { measure, merge, near } from './measure.mjs'
import { viewport } from './browser.mjs'

const argv = process.argv.slice(2)
const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined }
const pos = argv.filter((a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--'))
const asJson = argv.includes('--json')
const [mock, real] = pos
if (!mock || !real) { console.error('쓰는 법: node compare.mjs <시안.html> <실제 주소 · 파일> [--tokens tokens.json] [--out 폴더] [--size 390x844] [--name 이름]'); process.exit(1) }
const mockDir = /^[a-z]+:\/\//i.test(mock) ? process.cwd() : path.dirname(path.resolve(mock))
const [W, H] = opt('--size') ? opt('--size').split('x').map(Number) : viewport(mockDir)
const tokFile = opt('--tokens') || path.join(mockDir, 'final', 'tokens.json')
const tokens = fs.existsSync(tokFile) ? JSON.parse(fs.readFileSync(tokFile, 'utf8')) : null
const outDir = path.resolve(opt('--out') || path.join(mockDir, 'final', 'compare'))
const name = opt('--name') || path.basename(mock).replace(/\.html?$/, '')
fs.mkdirSync(outDir, { recursive: true })

const b = await launch().catch((e) => { console.error('✗ ' + e.message); process.exit(2) })
let A, B, mA, mB, errors, d
try {
  const p = await b.page(W, H)
  await p.goto(mock); A = await p.shot(); mA = await p.eval(measure)
  await p.goto(real); B = await p.shot(); mB = await p.eval(measure); errors = [...p.errors]
  await p.goto('about:blank')
  d = await p.eval(diff, { a: A.toString('base64'), b: B.toString('base64'), W, H })
} catch (e) { console.error('✗ ' + e.message); await b.close(); process.exit(2) } finally { await b.close() }
fs.writeFileSync(path.join(outDir, `${name}.png`), Buffer.from(d.png, 'base64'))
fs.writeFileSync(path.join(outDir, `${name}-real.png`), B)

// ── 판정 ──
const E = [], Wn = []
const R = merge([mB]), M = merge([mA])
if (mB.count < 15) E.push(`실제 화면에 보이는 요소가 ${mB.count}개뿐 — 로그인 · 오류 · 빈 화면이 아닌지 (캡처 확인)`)
for (const e of errors) (/Uncaught|Error:|TypeError|ReferenceError|Hydration|hydrat/i.test(e) ? E : Wn).push(`스크립트 오류: ${e}`)
if (mB.overflowX) E.push('가로로 넘침 — 화면 폭보다 넓은 요소가 있음')

const norm = (f) => String(f).toLowerCase().replace(/^__|_[0-9a-f]{4,}$/g, '').replace(/[^a-z가-힣]/g, '')
const fa = Object.entries(M.fontFamily).sort((x, y) => y[1] - x[1])[0]?.[0], fb = Object.entries(R.fontFamily).sort((x, y) => y[1] - x[1])[0]?.[0]
if (fa && fb && !(norm(fb).includes(norm(fa)) || norm(fa).includes(norm(fb)))) E.push(`글꼴이 다름 — 시안 「${fa}」, 실제 「${fb}」 (글꼴을 안 불러왔거나 다른 글꼴)`)

const allowed = [...new Set([...(tokens ? [...Object.values(tokens.color).map((c) => c.hex), ...tokens.unnamedColor.map((u) => u.hex)] : []), ...Object.keys(M.colors)])]
const tokenNames = tokens ? Object.entries(tokens.color).map(([n, c]) => [n, c.hex]) : []
const dist = (x, y) => { const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); const [a, c] = [p(x), p(y)]; return Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]) }
const roleK = { bg: '배경', text: '글자', border: '선', icon: '아이콘' }
for (const [hex, c] of Object.entries(R.colors).sort((x, y) => y[1].count - x[1].count)) {
  if (allowed.some((h) => near(hex, h, 6))) continue
  const closest = tokenNames.sort((x, y) => dist(hex, x[1]) - dist(hex, y[1]))[0]
  const msg = `디자인 값에 없는 색 ${hex} — ${Object.entries(c.roles).map(([k, n]) => `${roleK[k] || k} ${n}`).join(' · ')} · 예 ${c.sample}${closest ? ` → ${closest[0]}(${closest[1]})?` : ''}`
  ;(c.count >= 3 || c.area >= 0.02 ? E : Wn).push(msg)
}
const okSize = new Set([...(tokens ? tokens.fontSize.map((f) => f.px) : []), ...Object.keys(M.fontSize).map(Number)])
for (const [s, n] of Object.entries(R.fontSize)) if (![...okSize].some((x) => Math.abs(x - s) <= 0.5)) (n >= 5 ? E : Wn).push(`디자인 값에 없는 글자 크기 ${s}px ${n}곳 (있는 크기: ${[...okSize].sort((x, y) => x - y).join(' · ')})`)
const okRad = new Set([...(tokens ? tokens.radius.map((r) => String(r.px)) : []), ...Object.keys(M.radius)])
for (const [r, n] of Object.entries(R.radius)) if (r !== 'full' && ![...okRad].some((x) => x !== 'full' && Math.abs(+x - +r) <= 0.5)) Wn.push(`디자인 값에 없는 모서리 ${r}px ${n}곳`)
const okSh = new Set([...(tokens ? tokens.shadow.map((s) => s.value) : []), ...Object.keys(M.shadow)])
for (const [s, n] of Object.entries(R.shadow)) if (!okSh.has(s)) Wn.push(`시안에 없는 그림자 ${n}곳: ${s}`)
if (d.pct > 35) Wn.push(`픽셀이 ${d.pct}% 다름 — 데이터 차이만으로는 너무 큼. 구조 · 간격이 시안과 같은지 캡처로 확인`)

if (asJson) { console.log(JSON.stringify({ name, size: [W, H], errors: E, warns: Wn, diff: { pct: d.pct, bands: d.bands }, image: path.join(outDir, `${name}.png`) }, null, 2)) }
else {
  console.log(`비교: ${path.basename(mock)} ↔ ${real}  (${W}×${H}${tokens ? ` · 디자인 값 ${path.relative(process.cwd(), tokFile) || tokFile}` : ' · 디자인 값 파일 없음 — 시안에 쓰인 값으로만 비교'})`)
  for (const e of E) console.log('  ✗ ' + e)
  for (const w of Wn) console.log('  △ ' + w)
  if (!E.length && !Wn.length) console.log('  통과 — 디자인 값 밖의 값 · 오류 없음')
  console.log(`  픽셀 차이 ${d.pct}% (위→아래 ${d.bands.join(' · ')}) — 데이터 차이 포함, 참고용`)
  console.log(`  → ${path.join(outDir, `${name}.png`)}  (시안 | 실제 | 다른 곳) — 직접 열어 볼 것`)
}
process.exit(E.length ? 1 : 0)

// ── 페이지 안: 두 캡처를 나란히 + 다른 곳 빨강 ──
async function diff({ a, b, W, H }) {
  const load = (s) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('캡처를 읽지 못함')); i.src = 'data:image/png;base64,' + s })
  const [A, B] = await Promise.all([load(a), load(b)])
  const px = (img) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.drawImage(img, 0, 0); return x.getImageData(0, 0, W, H) }
  const da = px(A), db = px(B)
  const gap = 16, head = 44
  const out = document.createElement('canvas'); out.width = W * 3 + gap * 4; out.height = H + head + gap
  const o = out.getContext('2d')
  o.fillStyle = '#dcdcd8'; o.fillRect(0, 0, out.width, out.height)
  const dm = o.createImageData(W, H)
  const N = 8, band = new Array(N).fill(0)
  let bad = 0
  for (let i = 0; i < W * H; i++) {
    const k = i * 4
    const dd = Math.max(Math.abs(da.data[k] - db.data[k]), Math.abs(da.data[k + 1] - db.data[k + 1]), Math.abs(da.data[k + 2] - db.data[k + 2]))
    if (dd > 48) { bad++; band[Math.min(N - 1, Math.floor((i / W) / (H / N)))]++; dm.data[k] = 226; dm.data[k + 1] = 48; dm.data[k + 2] = 38 }
    else { const g = 255 - (255 - (db.data[k] * 0.3 + db.data[k + 1] * 0.59 + db.data[k + 2] * 0.11)) * 0.3; dm.data[k] = dm.data[k + 1] = dm.data[k + 2] = g }
    dm.data[k + 3] = 255
  }
  o.drawImage(A, gap, head); o.drawImage(B, gap * 2 + W, head); o.putImageData(dm, gap * 3 + W * 2, head)
  o.fillStyle = '#1a1a1a'; o.font = '600 20px Pretendard, "Malgun Gothic", sans-serif'
  o.fillText('시안', gap, 30); o.fillText('실제', gap * 2 + W, 30); o.fillText(`다른 곳 ${(bad / (W * H) * 100).toFixed(1)}%`, gap * 3 + W * 2, 30)
  return { png: out.toDataURL('image/png').split(',')[1], pct: +(bad / (W * H) * 100).toFixed(1), bands: band.map((n) => Math.round(n / (W * H / N) * 100)) }
}
