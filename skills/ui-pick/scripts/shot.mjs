// 시안 캡처 — node shot.mjs <폴더> [v1.html v2.html …]
// 설치된 크롬 · 엣지 · 크로미움을 머리 없는(headless) 모드로 돌려 시안마다 실제 크기 PNG 를 만든다. 패키지 설치 필요 없음.
// meta.json 의 platform 으로 크기를 정한다 (mobile 390×844 · desktop 1280×800). 결과: <폴더>/shots/vN.png
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

const dir = path.resolve(process.argv[2] || '.')
const metaFile = path.join(dir, 'meta.json')
const meta = fs.existsSync(metaFile) ? JSON.parse(fs.readFileSync(metaFile, 'utf8')) : {}
const mobile = (meta.platform || 'mobile') === 'mobile'
const [W, H] = mobile ? [390, 844] : [1280, 800]

function findBrowser() {
  if (process.env.UI_PICK_BROWSER && fs.existsSync(process.env.UI_PICK_BROWSER)) return process.env.UI_PICK_BROWSER
  const L = process.env.LOCALAPPDATA || ''
  const c = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    path.join(L, 'Google/Chrome/Application/chrome.exe'),
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge',
  ]
  // Playwright 가 받아 둔 크로미움
  const pw = [path.join(L, 'ms-playwright'), path.join(os.homedir(), '.cache/ms-playwright'), path.join(os.homedir(), 'Library/Caches/ms-playwright')]
  for (const root of pw) {
    if (!fs.existsSync(root)) continue
    for (const d of fs.readdirSync(root).filter((x) => /^chromium-\d+$/.test(x)).sort().reverse()) {
      c.push(path.join(root, d, 'chrome-win64/chrome.exe'), path.join(root, d, 'chrome-win/chrome.exe'), path.join(root, d, 'chrome-linux/chrome'), path.join(root, d, 'chrome-mac/Chromium.app/Contents/MacOS/Chromium'))
    }
  }
  return c.find((p) => fs.existsSync(p))
}

const browser = findBrowser()
if (!browser) { console.error('크롬 · 엣지 · 크로미움을 찾지 못했습니다. UI_PICK_BROWSER 환경변수로 실행 파일 경로를 알려 주세요.'); process.exit(1) }

const files = process.argv.slice(3).length ? process.argv.slice(3) : fs.readdirSync(dir).filter((f) => /^v\d+\.html$/.test(f)).sort((a, b) => parseInt(a.slice(1)) - parseInt(b.slice(1)))
if (!files.length) { console.error('캡처할 vN.html 이 없습니다'); process.exit(1) }
const out = path.join(dir, 'shots')
fs.mkdirSync(out, { recursive: true })
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-pick-'))
const made = []
for (const f of files) {
  const png = path.join(out, f.replace(/\.html$/, '.png'))
  const r = spawnSync(browser, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    `--user-data-dir=${profile}`, `--window-size=${W},${H}`, '--virtual-time-budget=2500', '--force-device-scale-factor=1',
    `--screenshot=${png}`, pathToFileURL(path.join(dir, f)).href,
  ], { stdio: 'ignore', timeout: 60000 })
  if (r.status !== 0 || !fs.existsSync(png)) console.error(`${f}: 캡처 실패`)
  else made.push(png)
}
fs.rmSync(profile, { recursive: true, force: true })
console.log(made.join('\n'))
