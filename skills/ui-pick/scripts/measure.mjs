// 페이지 안에서 도는 측정 코드 — 화면에 실제로 쓰인 디자인 값(색 · 글자 크기 · 굵기 · 모서리 · 그림자 · 간격 · 글꼴)과
// :root 변수를 모은다. 색은 캔버스로 칠해 읽어 hex 로 맞춘다 (oklch · hsl · 이름 색 모두 같은 기준).
export function measure() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1
  const cx = cv.getContext('2d', { willReadFrequently: true })
  const cache = new Map()
  const toHex = (c) => {
    if (!c || c === 'transparent' || c === 'none' || c === 'currentcolor') return null
    if (cache.has(c)) return cache.get(c)
    let out = null
    if (CSS.supports('color', c)) {
      cx.clearRect(0, 0, 1, 1); cx.fillStyle = c; cx.fillRect(0, 0, 1, 1)
      const [r, g, b, a] = cx.getImageData(0, 0, 1, 1).data
      if (a >= 13) out = '#' + [r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('') + (a < 250 ? a.toString(16).padStart(2, '0') : '')
    }
    cache.set(c, out); return out
  }
  const px = (v) => { const d = document.createElement('div'); d.style.position = 'absolute'; d.style.width = v; document.body.appendChild(d); const w = d.getBoundingClientRect().width; d.remove(); return w }

  const vw = innerWidth, vh = innerHeight
  const add = (o, k, n = 1) => { o[k] = (o[k] || 0) + n }
  const colors = {}, fontSize = {}, fontWeight = {}, radius = {}, shadow = {}, space = {}, fontFamily = {}
  const short = (el) => { const t = (el.innerText || el.getAttribute?.('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 20); const cls = typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/)[0] : ''; return `<${el.tagName.toLowerCase()}${cls}>${t ? ' 「' + t + '」' : ''}` }
  const col = (hex, role, el, area = 0) => {
    if (!hex) return
    const c = (colors[hex] ||= { count: 0, area: 0, roles: {}, sample: short(el) })
    c.count++; c.area += area; add(c.roles, role)
  }
  const ownText = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())

  let count = 0
  const all = [...document.querySelectorAll('body, body *')].filter((el) => !['SCRIPT', 'STYLE', 'META', 'LINK', 'TITLE', 'BR', 'NOSCRIPT', 'TEMPLATE'].includes(el.tagName))
  for (const el of all) {
    const r = el.getBoundingClientRect(), s = getComputedStyle(el)
    if (r.width <= 0 || r.height <= 0 || s.visibility === 'hidden' || s.display === 'none' || +s.opacity <= 0.02) continue
    if (r.bottom <= 0 || r.right <= 0 || r.top >= vh || r.left >= vw) continue
    count++
    const area = Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0))
    col(toHex(s.backgroundColor), 'bg', el, area)
    if (el instanceof SVGElement) {
      if (s.fill && s.fill !== 'none' && !/url\(/.test(s.fill)) col(toHex(s.fill), 'icon', el)
      if (s.stroke && s.stroke !== 'none') col(toHex(s.stroke), 'icon', el)
      continue
    }
    if (ownText(el) || ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(el.tagName)) {
      col(toHex(s.color), 'text', el)
      add(fontSize, Math.round(parseFloat(s.fontSize) * 2) / 2)
      add(fontWeight, s.fontWeight)
      add(fontFamily, s.fontFamily.split(',')[0].replace(/["']/g, '').trim())
    }
    for (const side of ['Top', 'Right', 'Bottom', 'Left']) if (parseFloat(s[`border${side}Width`]) > 0 && s[`border${side}Style`] !== 'none') { col(toHex(s[`border${side}Color`]), 'border', el); break }
    const rad = parseFloat(s.borderTopLeftRadius)
    if (rad > 0) add(radius, rad >= Math.min(r.width, r.height) / 2 - 0.5 ? 'full' : Math.round(rad * 2) / 2)
    if (s.boxShadow && s.boxShadow !== 'none') {
      // 투명한 층(테일윈드 ring · shadow 기본값 rgba(0,0,0,0) 0 0 0 0)은 빼고 남은 층만
      const layers = s.boxShadow.split(/,(?![^(]*\))/).map((x) => x.trim()).filter((x) => !/rgba\([^)]*,\s*0\)/.test(x) && !/^(rgba?\([^)]*\)\s+)?(0px\s+){3,4}0px/.test(x))
      if (layers.length) add(shadow, layers.join(', '))
    }
    for (const p of ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'rowGap', 'columnGap']) { const v = parseFloat(s[p]); if (v > 0) add(space, Math.round(v * 2) / 2) }
  }

  // :root · html 에 적힌 변수 (같은 출처 스타일시트만 읽힌다)
  const vars = {}
  const walk = (rules) => { for (const r of rules) { if (r.cssRules && !r.selectorText) { try { walk(r.cssRules) } catch {} continue } if (!r.style || !/(^|,)\s*(:root|html)\s*(,|$)/.test(r.selectorText || '')) continue; for (const name of r.style) if (name.startsWith('--')) vars[name] = r.style.getPropertyValue(name).trim() } }
  for (const sh of document.styleSheets) { try { walk(sh.cssRules) } catch {} }
  const typed = {}
  for (const [name, raw] of Object.entries(vars)) {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim() || raw
    if (CSS.supports('color', v) && toHex(v)) typed[name] = { kind: 'color', value: raw, hex: toHex(v) }
    else if (/^-?[\d.]+(px|rem|em)$/.test(v)) typed[name] = { kind: 'length', value: raw, px: Math.round(px(v) * 2) / 2 }
    else if (/(-?[\d.]+px\s+){2,}/.test(v) && /(rgb|#|hsl|oklch)/.test(v)) typed[name] = { kind: 'shadow', value: raw }
    else if (/sans|serif|mono|["']|,/.test(v) && !/\(/.test(v)) typed[name] = { kind: 'font', value: raw }
    else typed[name] = { kind: 'other', value: raw }
  }
  const overflowX = document.documentElement.scrollWidth > innerWidth + 1
  return { count, colors, fontSize, fontWeight, radius, shadow, space, fontFamily, vars: typed, overflowX, area: vw * vh }
}

/** 두 hex(#rrggbb[aa]) 가 거의 같은 색인가 */
export function near(a, b, tol = 6) {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).concat(h.length > 7 ? parseInt(h.slice(7, 9), 16) : 255)
  const A = p(a), B = p(b)
  return Math.abs(A[0] - B[0]) <= tol && Math.abs(A[1] - B[1]) <= tol && Math.abs(A[2] - B[2]) <= tol && Math.abs(A[3] - B[3]) <= 10
}

/** 여러 측정 결과 합치기 */
export function merge(list) {
  const out = { colors: {}, fontSize: {}, fontWeight: {}, radius: {}, shadow: {}, space: {}, fontFamily: {}, vars: {}, area: 0 }
  for (const m of list) {
    for (const [h, c] of Object.entries(m.colors)) { const o = (out.colors[h] ||= { count: 0, area: 0, roles: {}, sample: c.sample }); o.count += c.count; o.area += c.area / m.area; for (const [r, n] of Object.entries(c.roles)) o.roles[r] = (o.roles[r] || 0) + n }
    for (const k of ['fontSize', 'fontWeight', 'radius', 'shadow', 'space', 'fontFamily']) for (const [v, n] of Object.entries(m[k])) out[k][v] = (out[k][v] || 0) + n
    Object.assign(out.vars, Object.fromEntries(Object.entries(m.vars).filter(([k]) => !(k in out.vars))))
  }
  for (const c of Object.values(out.colors)) c.area = +(c.area / list.length).toFixed(4) // 화면 대비 평균 면적 비율
  return out
}
