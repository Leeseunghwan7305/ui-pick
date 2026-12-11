// 확정한 시안을 넣을 프로젝트 살펴보기 — node detect.mjs [프로젝트 폴더] [--json]
// 프레임워크 · 스타일 방식(Tailwind 3/4 · shadcn · CSS 모듈 …) · 디자인 값을 넣을 파일 · 이미 있는 UI 컴포넌트 · 아이콘 · 글꼴 · 개발 서버 주소를 알려 주고,
// tokens.mjs export 에 넘길 형식을 추천한다. 모노레포 루트면 앱 폴더들을 나열한다.
import fs from 'node:fs'
import path from 'node:path'

const args = process.argv.slice(2)
const asJson = args.includes('--json')
const root = path.resolve(args.find((a) => !a.startsWith('--')) || '.')
const read = (f) => { try { return fs.readFileSync(path.join(root, f), 'utf8') } catch { return null } }
const exists = (f) => fs.existsSync(path.join(root, f))
const pkg = JSON.parse(read('package.json') || 'null')

const out = { root, apps: [], framework: null, router: null, styling: [], tailwind: null, shadcn: null, tokensFile: null, exportAs: 'css', ui: [], componentsDir: null, icons: null, font: null, dev: null, pm: null, check: [] }

// 모노레포 — 앱 폴더 찾기
const ws = read('pnpm-workspace.yaml') || (pkg?.workspaces ? 'x' : null)
if (ws) {
  for (const g of ['apps', 'packages', 'web', 'frontend', 'client']) {
    const d = path.join(root, g)
    if (!fs.existsSync(d) || !fs.statSync(d).isDirectory()) continue
    for (const sub of [d, ...fs.readdirSync(d).map((x) => path.join(d, x))]) {
      try { const p = JSON.parse(fs.readFileSync(path.join(sub, 'package.json'), 'utf8')); const deps = { ...p.dependencies, ...p.devDependencies }; const fw = fwOf(deps); if (fw) out.apps.push({ dir: path.relative(root, sub) || '.', name: p.name, framework: fw }) } catch {}
    }
  }
}
for (const lock of [['pnpm-lock.yaml', 'pnpm'], ['yarn.lock', 'yarn'], ['bun.lockb', 'bun'], ['bun.lock', 'bun'], ['package-lock.json', 'npm']]) {
  let d = root; for (let i = 0; i < 4; i++) { if (fs.existsSync(path.join(d, lock[0]))) { out.pm = lock[1]; break } d = path.dirname(d) } if (out.pm) break
}

if (pkg) {
  const deps = { ...pkg.dependencies, ...pkg.devDependencies }
  const major = (n) => { const v = deps[n]; const m = v && String(v).match(/(\d+)/); return m ? +m[1] : null }
  out.framework = fwOf(deps)
  if (deps.next) out.router = exists('app') || exists('src/app') ? 'app' : exists('pages') || exists('src/pages') ? 'pages' : null

  // 스타일
  const cssFiles = findFiles(['app', 'src', 'styles', 'src/styles', 'src/app', 'assets', 'src/assets'], /\.(css|scss)$/, 3)
  const twCss = cssFiles.find((f) => /@import\s+["']tailwindcss["']|@tailwind\s+base/.test(read(f) || ''))
  if (deps.tailwindcss || twCss) {
    const v4 = (major('tailwindcss') ?? 0) >= 4 || /@import\s+["']tailwindcss["']/.test(read(twCss || '') || '')
    out.tailwind = { version: v4 ? 4 : 3, config: ['tailwind.config.ts', 'tailwind.config.js', 'tailwind.config.mjs', 'tailwind.config.cjs'].find(exists) || null, css: twCss || null }
    out.styling.push(`Tailwind ${v4 ? 4 : 3}`)
  }
  const cj = JSON.parse(read('components.json') || 'null')
  if (cj) {
    const uiAlias = cj.aliases?.ui || (cj.aliases?.components ? cj.aliases.components + '/ui' : '@/components/ui')
    const uiDir = [uiAlias.replace(/^@\//, 'src/'), uiAlias.replace(/^@\//, ''), 'src/components/ui', 'components/ui'].find(exists)
    out.shadcn = { style: cj.style, css: cj.tailwind?.css, cssVariables: cj.tailwind?.cssVariables !== false, uiDir: uiDir || null }
    out.styling.push('shadcn/ui')
    if (uiDir) out.ui = fs.readdirSync(path.join(root, uiDir)).filter((f) => /\.(tsx|jsx|vue|svelte)$/.test(f)).map((f) => f.replace(/\.\w+$/, ''))
  }
  if (deps['styled-components']) out.styling.push('styled-components')
  if (deps['@emotion/react'] || deps['@emotion/styled']) out.styling.push('emotion')
  if (deps['@vanilla-extract/css']) out.styling.push('vanilla-extract')
  if (deps.sass) out.styling.push('sass')
  if (findFiles(['src', 'app', 'components'], /\.module\.(css|scss)$/, 4).length) out.styling.push('CSS 모듈')
  if (deps.nativewind) out.styling.push('NativeWind')
  if (!out.styling.length) out.styling.push('일반 CSS')

  // 디자인 값을 넣을 곳 · 형식
  if (out.framework === 'React Native · Expo' && !deps.nativewind) { out.exportAs = 'ts'; out.tokensFile = 'theme.ts (새로)' }
  else if (out.shadcn) { out.exportAs = out.tailwind?.version === 4 ? 'shadcn' : 'shadcn-hsl'; out.tokensFile = out.shadcn.css || twCss }
  else if (out.tailwind) { out.exportAs = out.tailwind.version === 4 ? 'tailwind4' : 'tailwind3'; out.tokensFile = out.tailwind.version === 4 ? twCss : out.tailwind.config }
  else if (out.styling.some((s) => /styled|emotion|vanilla/.test(s))) { out.exportAs = 'ts'; out.tokensFile = 'theme.ts (새로)' }
  else { out.exportAs = 'css'; out.tokensFile = cssFiles.find((f) => /global|index|app|main|style/i.test(path.basename(f))) || 'tokens.css (새로)' }

  out.componentsDir = ['src/components', 'components', 'app/components', 'src/app/components', 'src/lib/components'].find(exists) || null
  out.icons = ['lucide-react', 'lucide-vue-next', '@tabler/icons-react', '@heroicons/react', 'react-icons', '@phosphor-icons/react', '@radix-ui/react-icons', '@expo/vector-icons', 'lucide-react-native'].find((n) => deps[n]) || null

  // 글꼴
  const layout = ['app/layout.tsx', 'src/app/layout.tsx', 'app/layout.jsx', 'src/app/layout.jsx', 'pages/_app.tsx', 'src/pages/_app.tsx', 'index.html'].map(read).filter(Boolean).join('\n')
  const allCss = cssFiles.map(read).join('\n')
  out.font = /pretendard/i.test(layout + allCss) || deps.pretendard ? 'Pretendard 있음' : /next\/font/.test(layout) ? `next/font (${(layout.match(/import\s*\{([^}]+)\}\s*from\s*["']next\/font\/google["']/) || [])[1]?.trim() || 'local'})` : '정해진 글꼴 없음'

  // 개발 서버
  const dev = pkg.scripts?.dev || pkg.scripts?.start || ''
  const port = (dev.match(/(?:-p|--port)[\s=](\d+)/) || [])[1] || (deps.next ? 3000 : deps.vite ? 5173 : deps.astro ? 4321 : deps['@sveltejs/kit'] ? 5173 : deps.nuxt ? 3000 : null)
  out.dev = { script: pkg.scripts?.dev ? 'dev' : pkg.scripts?.start ? 'start' : null, url: port ? `http://localhost:${port}` : null }
  for (const s of ['typecheck', 'lint', 'test', 'check']) if (pkg.scripts?.[s]) out.check.push(s)
}

if (asJson) { console.log(JSON.stringify(out, null, 2)); process.exit(0) }
if (!pkg && !out.apps.length) { console.log(`${root} — package.json 이 없음. 새 프로젝트이거나 웹 프로젝트 폴더가 아님`); process.exit(0) }
const L = [`프로젝트: ${root}`]
if (out.apps.length) L.push(`모노레포 — 앱 폴더: ${out.apps.map((a) => `${a.dir} (${a.framework})`).join(' · ')}  → 넣을 앱 폴더로 다시 실행`)
if (pkg && (out.framework || !out.apps.length)) {
  L.push(`  프레임워크: ${out.framework || '없음(라이브러리 · 백엔드?)'}${out.router ? ` · ${out.router} 라우터` : ''}`)
  L.push(`  스타일: ${out.styling.join(' · ')}${out.tailwind ? ` (설정 ${out.tailwind.config || '없음 — CSS 안 @theme'} · CSS ${out.tailwind.css || '?'})` : ''}`)
  if (out.shadcn) L.push(`  shadcn 컴포넌트(${out.ui.length}): ${out.ui.join(' ') || '없음'}  — ${out.shadcn.uiDir}`)
  L.push(`  디자인 값 넣을 곳: ${out.tokensFile}  → node tokens.mjs export <tokens.json> ${out.exportAs}`)
  L.push(`  컴포넌트 폴더: ${out.componentsDir || '없음'} · 아이콘: ${out.icons || '없음 (시안 SVG 를 그대로 컴포넌트로)'} · 글꼴: ${out.font}`)
  L.push(`  개발 서버: ${out.dev.script ? `${out.pm || 'npm'} run ${out.dev.script}` : '없음'}${out.dev.url ? ` → ${out.dev.url}` : ''} · 검사: ${out.check.join(' · ') || '없음'}`)
}
console.log(L.join('\n'))

function fwOf(deps) {
  if (!deps) return null
  if (deps.next) return 'Next.js'
  if (deps.expo || deps['react-native']) return 'React Native · Expo'
  if (deps.nuxt) return 'Nuxt'
  if (deps['@sveltejs/kit']) return 'SvelteKit'
  if (deps.astro) return 'Astro'
  if (deps['@remix-run/react'] || deps['react-router'] && deps['@react-router/dev']) return 'Remix · React Router'
  if (deps.vite && deps.react) return 'Vite + React'
  if (deps.vite && deps.vue) return 'Vite + Vue'
  if (deps.vite && deps.svelte) return 'Vite + Svelte'
  if (deps.react) return 'React'
  if (deps.vue) return 'Vue'
  return null
}
function findFiles(dirs, re, depth) {
  const res = []
  const walk = (d, n) => { let ents; try { ents = fs.readdirSync(path.join(root, d), { withFileTypes: true }) } catch { return } for (const e of ents) { if (e.name === 'node_modules' || e.name.startsWith('.')) continue; const p = path.join(d, e.name); if (e.isDirectory()) { if (n > 0) walk(p, n - 1) } else if (re.test(e.name)) res.push(p.replace(/\\/g, '/')) } }
  for (const d of dirs) walk(d, depth)
  for (const f of ['index.css', 'globals.css', 'styles.css']) if (exists(f)) res.push(f)
  return [...new Set(res)]
}
