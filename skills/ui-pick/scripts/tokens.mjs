// 확정한 시안의 디자인 값 뽑기 · 내보내기
//   node tokens.mjs <폴더> <번호>                      → <폴더>/final/tokens.json · tokens.md (시안 + 흐름 화면을 실제로 열어 잰다)
//   node tokens.mjs export <tokens.json> <형식>       → 프로젝트에 붙일 코드 (형식: tailwind4 · tailwind3 · shadcn · shadcn-hsl · css · ts)
import fs from 'node:fs'
import path from 'node:path'
import { launch } from './cdp.mjs'
import { measure, merge, near } from './measure.mjs'
import { viewport, listPages } from './browser.mjs'

const args = process.argv.slice(2)
if (args[0] === 'export') { exportTokens(args[1], args[2]); process.exit(0) }

const dir = path.resolve(args[0] || '.')
const id = String(args[1] || '').replace(/^v/, '')
if (!id) { console.error('쓰는 법: node tokens.mjs <폴더> <확정한 시안 번호>'); process.exit(1) }
const files = listPages(dir).filter((f) => f === `v${id}.html` || f.startsWith(`v${id}-f`))
if (!files.length) { console.error(`v${id}.html 이 ${dir} 에 없습니다`); process.exit(1) }
const [W, H] = viewport(dir)

const b = await launch().catch((e) => { console.error('✗ ' + e.message); process.exit(2) })
const results = []
try {
  const p = await b.page(W, H)
  for (const f of files) { await p.goto(path.join(dir, f)); results.push(await p.eval(measure)) }
} catch (e) { console.error('✗ ' + e.message); await b.close(); process.exit(2) } finally { await b.close() }

const m = merge(results)
const vars = m.vars
const named = Object.entries(vars).filter(([, v]) => v.kind === 'color')
const tokens = {
  from: `v${id}`, files, size: `${W}x${H}`,
  color: {}, unnamedColor: [],
  fontSize: sortNum(m.fontSize).map(([px, count]) => ({ px: +px, count })),
  fontWeight: sortNum(m.fontWeight).map(([w, count]) => ({ weight: +w, count })),
  radius: Object.entries(m.radius).sort((a, b2) => (a[0] === 'full') - (b2[0] === 'full') || +a[0] - +b2[0]).map(([px, count]) => ({ px: px === 'full' ? 'full' : +px, count })),
  shadow: Object.entries(m.shadow).sort((a, b2) => b2[1] - a[1]).map(([value, count]) => ({ value, count })),
  space: sortNum(m.space).filter(([, n]) => n >= 2).map(([px, count]) => ({ px: +px, count })),
  fontFamily: Object.entries(m.fontFamily).sort((a, b2) => b2[1] - a[1]).map(([name, count]) => ({ name, count })),
  vars: Object.fromEntries(Object.entries(vars).filter(([, v]) => v.kind !== 'color')),
}
for (const [name, v] of named) {
  const used = Object.entries(m.colors).filter(([h]) => near(h, v.hex, 2))
  const roles = {}; let count = 0, area = 0
  for (const [, c] of used) { count += c.count; area += c.area; for (const [r, n] of Object.entries(c.roles)) roles[r] = (roles[r] || 0) + n }
  tokens.color[cname(name)] = { var: name, value: v.value, hex: v.hex, count, area: +area.toFixed(4), roles }
}
for (const [hex, c] of Object.entries(m.colors).sort((a, b2) => b2[1].count - a[1].count)) {
  if (named.some(([, v]) => near(hex, v.hex, 2))) continue
  const close = named.find(([, v]) => near(hex, v.hex, 10))
  tokens.unnamedColor.push({ hex, count: c.count, area: c.area, roles: c.roles, sample: c.sample, closeTo: close ? cname(close[0]) : undefined })
}

// 정리할 것 — 비슷한 값이 여러 개면 합치라고 알려 준다
const notes = []
const fs2 = tokens.fontSize
if (fs2.length > 8) notes.push(`글자 크기가 ${fs2.length}가지 — 6~8가지로 줄이기`)
// 0.5px 차이로 이어진 크기끼리 한 묶음 → 가장 많이 쓴 크기로
for (let i = 0, group = []; i <= fs2.length; i++) {
  if (i < fs2.length && (!group.length || fs2[i].px - group.at(-1).px <= 0.5)) { group.push(fs2[i]); continue }
  if (group.length > 1) { const top = group.reduce((a, c) => (c.count > a.count ? c : a)); notes.push(`글자 ${group.filter((g) => g !== top).map((g) => `${g.px}px(${g.count}곳)`).join(' · ')} → ${top.px}px 로 합치기`) }
  group = i < fs2.length ? [fs2[i]] : []
}
const rad = tokens.radius.filter((r) => r.px !== 'full')
if (rad.length > 4) notes.push(`모서리가 ${rad.length}가지 (${rad.map((r) => r.px).join(' · ')}px) — 3~4가지로`)
const cn = Object.entries(tokens.color)
for (let i = 0; i < cn.length; i++) for (let j = i + 1; j < cn.length; j++) if (near(cn[i][1].hex, cn[j][1].hex, 4)) notes.push(`색 ${cn[i][0]} · ${cn[j][0]} 가 거의 같음 — 하나로`)
for (const u of tokens.unnamedColor.filter((u) => u.count >= 2)) notes.push(`이름 없는 색 ${u.hex} ${u.count}곳 (${u.sample})${u.closeTo ? ` — ${u.closeTo} 와 비슷 — 합치거나 이름 붙이기` : ' — 변수로 이름 붙이기'}`)
for (const [n, c] of cn) if (!c.count) notes.push(`색 ${n} 는 정의만 있고 화면에 안 쓰임`)
tokens.notes = notes

const out = path.join(dir, 'final')
fs.mkdirSync(out, { recursive: true })
fs.writeFileSync(path.join(out, 'tokens.json'), JSON.stringify(tokens, null, 2))
fs.writeFileSync(path.join(out, 'tokens.md'), md(tokens))
console.log(`디자인 값 → ${path.join(out, 'tokens.json')} · tokens.md  (${files.join(', ')})`)
console.log(`  색 ${cn.length} (+ 이름 없음 ${tokens.unnamedColor.length}) · 글자 크기 ${fs2.map((f) => f.px).join('/')} · 굵기 ${tokens.fontWeight.map((w) => w.weight).join('/')} · 모서리 ${tokens.radius.map((r) => r.px).join('/')} · 그림자 ${tokens.shadow.length} · 글꼴 ${tokens.fontFamily[0]?.name || '-'}`)
if (notes.length) { console.log('\n정리할 것:'); for (const n of notes) console.log('  △ ' + n) }

// ── 도우미 ──
function sortNum(o) { return Object.entries(o).sort((a, b2) => +a[0] - +b2[0]) }
function cname(v) { return v.replace(/^--/, '').replace(/^(color|c|clr)-/, '').toLowerCase().replace(/[^a-z0-9-]/g, '-') }
function md(t) {
  const L = [`# 디자인 값 — ${t.from} (${t.files.join(', ')})`, '', `화면 ${t.size}. 시안을 실제로 열어 잰 값. 코드에서는 이 이름으로만 쓴다.`, '', '## 색', '', '| 이름 | 값 | 쓰인 곳 |', '|---|---|---|']
  const roleK = { bg: '배경', text: '글자', border: '선', icon: '아이콘' }
  const roles = (r) => Object.entries(r).map(([k, n]) => `${roleK[k] || k} ${n}`).join(' · ') || '안 쓰임'
  for (const [n, c] of Object.entries(t.color)) L.push(`| \`${n}\` | \`${c.value}\`${c.value.toLowerCase() !== c.hex ? ` (${c.hex})` : ''} | ${roles(c.roles)} |`)
  if (t.unnamedColor.length) { L.push('', '이름 없이 쓰인 색:', ''); for (const u of t.unnamedColor) L.push(`- \`${u.hex}\` ${u.count}곳 · ${roles(u.roles)} · 예 ${u.sample}${u.closeTo ? ` · ${u.closeTo} 와 비슷` : ''}`) }
  L.push('', '## 글자', '', `- 크기: ${t.fontSize.map((f) => `${f.px}px(${f.count})`).join(' · ')}`, `- 굵기: ${t.fontWeight.map((w) => `${w.weight}(${w.count})`).join(' · ')}`, `- 글꼴: ${t.fontFamily.map((f) => `${f.name}(${f.count})`).join(' · ')}`)
  L.push('', '## 모서리 · 그림자 · 간격', '', `- 모서리: ${t.radius.map((r) => `${r.px === 'full' ? '완전 둥근' : r.px + 'px'}(${r.count})`).join(' · ')}`)
  for (const s of t.shadow) L.push(`- 그림자(${s.count}): \`${s.value}\``)
  L.push(`- 간격(2번 이상 쓰인 것): ${t.space.map((s) => `${s.px}`).join(' · ')}px`)
  const other = Object.entries(t.vars)
  if (other.length) { L.push('', '## 그 밖의 변수', ''); for (const [k, v] of other) L.push(`- \`${k}\`: \`${v.value}\`${v.px !== undefined && String(v.px) + 'px' !== v.value ? ` (${v.px}px)` : ''}`) }
  if (t.notes.length) { L.push('', '## 정리할 것', ''); for (const n of t.notes) L.push(`- ${n}`) }
  return L.join('\n') + '\n'
}

// ── 내보내기 ──
function exportTokens(file, fmt) {
  const FORMATS = ['tailwind4', 'tailwind3', 'shadcn', 'shadcn-hsl', 'css', 'ts']
  if (!file || !FORMATS.includes(fmt)) { console.error(`쓰는 법: node tokens.mjs export <tokens.json> <${FORMATS.join(' | ')}>`); process.exit(1) }
  const t = JSON.parse(fs.readFileSync(file, 'utf8'))
  const colors = Object.entries(t.color).filter(([, c]) => c.count)
  const sizes = t.fontSize.map((f) => [String(f.px).replace('.', '-'), `${f.px}px`])
  const radii = t.radius.filter((r) => r.px !== 'full').map((r) => [String(r.px).replace('.', '-'), `${r.px}px`])
  const shadows = t.shadow.map((s, i) => [String(i + 1), s.value])
  const fam = t.fontFamily[0]?.name
  const stack = fam ? `"${fam}", -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif` : null
  const head = `/* ui-pick 디자인 값 — ${t.from} (${t.files.join(', ')}). 이 값을 바꾸면 화면 전체가 같이 바뀐다 */`
  const unnamed = t.unnamedColor.length ? `/* 이름 없는 색 ${t.unnamedColor.length}개는 넣지 않았다: ${t.unnamedColor.map((u) => u.hex + (u.closeTo ? '→' + u.closeTo : '')).join(' ')} — 위 색으로 합치거나 이름을 붙일 것 */` : ''
  const L = []
  if (fmt === 'tailwind4') {
    L.push(head, unnamed, '@theme {')
    for (const [n, c] of colors) L.push(`  --color-${n}: ${c.value};`)
    for (const [n, v] of sizes) L.push(`  --text-${n}: ${v};`)
    for (const [n, v] of radii) L.push(`  --radius-${n}: ${v};`)
    for (const [n, v] of shadows) L.push(`  --shadow-${n}: ${v};`)
    if (stack) L.push(`  --font-sans: ${stack};`)
    L.push('}', `/* 쓰는 법: bg-${colors[0]?.[0] || 'bg'} · text-${sizes[0]?.[0] || '13'} · rounded-${radii[0]?.[0] || '8'} · shadow-1 */`)
  } else if (fmt === 'tailwind3') {
    const obj = (pairs) => '{ ' + pairs.map(([k, v]) => `'${k}': '${v}'`).join(', ') + ' }'
    L.push(head, unnamed, '// tailwind.config 의 theme.extend 에 합친다', 'theme: { extend: {')
    L.push(`  colors: ${obj(colors.map(([n, c]) => [n, c.value]))},`)
    L.push(`  fontSize: ${obj(sizes)},`, `  borderRadius: ${obj(radii)},`, `  boxShadow: ${obj(shadows)},`)
    if (stack) L.push(`  fontFamily: { sans: [${stack.split(', ').map((s) => `'${s.replace(/"/g, '')}'`).join(', ')}] },`)
    L.push('} }')
  } else if (fmt === 'css') {
    L.push(head, unnamed, ':root {')
    for (const [n, c] of colors) L.push(`  --color-${n}: ${c.value};`)
    for (const [n, v] of sizes) L.push(`  --text-${n}: ${v};`)
    for (const [n, v] of radii) L.push(`  --radius-${n}: ${v};`)
    for (const [n, v] of shadows) L.push(`  --shadow-${n}: ${v};`)
    if (stack) L.push(`  --font-sans: ${stack};`)
    L.push('}')
  } else if (fmt === 'ts') {
    const o = (pairs, num) => '{ ' + pairs.map(([k, v]) => `'${k}': ${num ? parseFloat(v) : `'${v}'`}`).join(', ') + ' }'
    L.push(head.replace('/*', '//').replace(' */', ''), 'export const tokens = {')
    L.push(`  color: ${o(colors.map(([n, c]) => [n, c.hex]))},`, `  fontSize: ${o(sizes, true)},`, `  radius: ${o(radii, true)},`, `  shadow: ${o(shadows)},`)
    if (fam) L.push(`  font: '${fam}',`)
    L.push('} as const')
  } else {
    // shadcn — 역할 이름(--background · --primary …)에 시안 색을 짝지어 준다. 추정한 줄은 꼭 확인.
    const hsl = fmt === 'shadcn-hsl'
    const by = (re, skip = []) => colors.find(([n]) => re.test(n) && !skip.includes(n))
    const taken = () => Object.values(pick).map((p2) => p2.name)
    const pick = {}
    // 이름으로 먼저 찾고, 없으면 쓰인 모양으로 추정 (추정한 줄은 주석에 이유를 남긴다)
    const set = (k, re, guess, how) => { const n = by(re, taken()); const g = n ? null : guess(); const f2 = n || g; if (f2) pick[k] = { name: f2[0], hex: f2[1].hex, how: n ? '' : how } }
    const rest = () => colors.filter(([n]) => !taken().includes(n))
    const sat = (h) => { const [r, g, b2] = rgb(h); return Math.max(r, g, b2) - Math.min(r, g, b2) }
    const contrast = (a, b2) => { const [x, y] = [lum(a), lum(b2)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
    set('background', /^(bg|background|paper|canvas|base|page|bg-?0|bg-?1)$/, () => rest().sort((a, b2) => b2[1].area - a[1].area)[0], '면적이 가장 큰 배경')
    const bgHex = pick.background?.hex || '#ffffff'
    const texts = () => rest().filter(([, c]) => (c.roles.text || 0) > 0)
    set('foreground', /^(ink|text|tx|fg|foreground|fg-?1|text-?1|ink-?1|tx-?1)$/, () => { const tt = texts(); const top = Math.max(0, ...tt.map(([, c]) => c.roles.text)); return tt.filter(([, c]) => c.roles.text >= top * 0.2).sort((a, b2) => contrast(b2[1].hex, bgHex) - contrast(a[1].hex, bgHex))[0] }, '배경과 대비가 가장 큰 글자색')
    set('primary', /^(acc|accent|primary|brand|main|point|key|signature)$/, () => rest().filter(([, c]) => sat(c.hex) > 0.25).sort((a, b2) => b2[1].count - a[1].count)[0], '가장 많이 쓴 채도 높은 색')
    set('muted-foreground', /^(muted-foreground|sub|dim|faint|text-sub|(text|ink|fg|tx)-?2)$/, () => texts().sort((a, b2) => b2[1].roles.text - a[1].roles.text)[0], '그다음 많이 쓴 글자색')
    set('border', /^(line|border|rule|divider|stroke|hairline|line-?1)$/, () => rest().filter(([, c]) => c.roles.border).sort((a, b2) => b2[1].roles.border - a[1].roles.border)[0], '가장 많이 쓴 선 색')
    set('card', /^(surface|surf|card|panel|sheet|raised|bg-?2)$/, () => rest().filter(([, c]) => c.roles.bg && sat(c.hex) < 0.15).sort((a, b2) => b2[1].area - a[1].area)[0], '두 번째로 넓은 무채색 배경')
    set('muted', /^(muted|subtle|raise|soft|wash|tint|bg-?3|surface-?2)$/, () => rest().filter(([, c]) => c.roles.bg && sat(c.hex) < 0.15).sort((a, b2) => b2[1].roles.bg - a[1].roles.bg)[0], '자주 쓴 무채색 면')
    set('destructive', /^(danger|error|red|destructive|negative|hi|flag)$/, () => rest().filter(([, c]) => { const [r, g, b2] = rgb(c.hex); return r > 0.6 && r - Math.max(g, b2) > 0.25 }).sort((a, b2) => b2[1].count - a[1].count)[0], '빨강 계열')
    const v = (h) => (hsl ? toHslChannels(h) : h)
    const on = (h) => (lum(h) > 0.45 ? '#111111' : '#ffffff')
    const row = (k, val, src) => L.push(`  --${k}: ${val};${' '.repeat(Math.max(1, 22 - k.length - String(val).length))}/* ${src} */`)
    const r = (k, fallback) => { const p2 = pick[k]; if (p2) row(k, v(p2.hex), `← ${p2.name}${p2.how ? ' (추정: ' + p2.how + ')' : ''}`); else row(k, v(fallback.hex), `직접 고르기 — ${fallback.why}`) }
    L.push(head, unnamed, hsl ? '/* globals.css 의 :root 값 교체 (tailwind3 · shadcn — H S% L% 형식) */' : '/* globals.css 의 :root 값 교체 (tailwind4 · shadcn) */', ':root {')
    const bg = pick.background || { hex: '#ffffff' }, fg = pick.foreground || { hex: '#111111' }
    r('background', { hex: '#ffffff', why: '배경색을 못 찾음' })
    r('foreground', { hex: '#111111', why: '글자색을 못 찾음' })
    r('card', { hex: bg.hex, why: '카드 색 없음 → 배경과 같게' }); row('card-foreground', v(fg.hex), '= foreground')
    row('popover', v((pick.card || bg).hex), '= card'); row('popover-foreground', v(fg.hex), '= foreground')
    r('primary', { hex: fg.hex, why: '포인트 색 이름을 못 찾음 → 글자색' }); row('primary-foreground', v(on((pick.primary || fg).hex)), '대비로 자동')
    r('muted', { hex: (pick.card || bg).hex, why: '연한 면 색 없음' }); r('muted-foreground', { hex: fg.hex, why: '보조 글자색 없음' })
    row('secondary', v((pick.muted || pick.card || bg).hex), '= muted'); row('secondary-foreground', v(fg.hex), '= foreground')
    row('accent', v((pick.muted || pick.card || bg).hex), '= muted (shadcn 의 accent 는 hover 배경)'); row('accent-foreground', v(fg.hex), '= foreground')
    r('destructive', { hex: '#d92d20', why: '빨강 없음 — 임시값' })
    r('border', { hex: '#e5e5e5', why: '선 색 없음' }); row('input', v((pick.border || { hex: '#e5e5e5' }).hex), '= border'); row('ring', v((pick.primary || fg).hex), '= primary')
    const mainR = radii.sort((a, b2) => (t.radius.find((x) => String(x.px).replace('.', '-') === b2[0])?.count || 0) - (t.radius.find((x) => String(x.px).replace('.', '-') === a[0])?.count || 0))[0]
    if (mainR) row('radius', `${parseFloat(mainR[1]) / 16}rem`, `가장 많이 쓴 모서리 ${mainR[1]}`)
    L.push('}')
    if (!hsl) {
      L.push('/* 시안에만 있는 색 · 글자 크기는 @theme 에 더한다 */', '@theme {')
      const used = new Set(Object.values(pick).map((p2) => p2.name))
      for (const [n, c] of colors) if (!used.has(n)) L.push(`  --color-${n}: ${c.value};`)
      for (const [n, s] of sizes) L.push(`  --text-${n}: ${s};`)
      for (const [n, s] of shadows) L.push(`  --shadow-${n}: ${s};`)
      if (stack) L.push(`  --font-sans: ${stack};`)
      L.push('}')
    }
  }
  console.log(L.filter((x) => x !== '').join('\n'))
}
function rgb(h) { return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) }
function lum(h) { const [r, g, b2] = rgb(h).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b2 }
function toHslChannels(h) {
  const [r, g, b2] = rgb(h), mx = Math.max(r, g, b2), mn = Math.min(r, g, b2), l = (mx + mn) / 2
  let hh = 0, s = 0
  if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); hh = mx === r ? (g - b2) / d + (g < b2 ? 6 : 0) : mx === g ? (b2 - r) / d + 2 : (r - g) / d + 4; hh *= 60 }
  return `${Math.round(hh)} ${Math.round(s * 1000) / 10}% ${Math.round(l * 1000) / 10}%`
}
