// shot.mjs · lint.mjs 가 같이 쓰는 것 — 설치된 브라우저 찾기, 시안 크기, 시안 파일 목록
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/** 크롬 · 엣지 · 크로미움 실행 파일 (UI_PICK_BROWSER 가 먼저) */
export function findBrowser() {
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
  for (const root of [path.join(L, 'ms-playwright'), path.join(os.homedir(), '.cache/ms-playwright'), path.join(os.homedir(), 'Library/Caches/ms-playwright')]) {
    if (!fs.existsSync(root)) continue
    for (const d of fs.readdirSync(root).filter((x) => /^chromium-\d+$/.test(x)).sort().reverse()) {
      c.push(path.join(root, d, 'chrome-win64/chrome.exe'), path.join(root, d, 'chrome-win/chrome.exe'), path.join(root, d, 'chrome-linux/chrome'), path.join(root, d, 'chrome-mac/Chromium.app/Contents/MacOS/Chromium'))
    }
  }
  return c.find((p) => fs.existsSync(p))
}

/** meta.json 의 platform → [너비, 높이] (mobile 390×844 · desktop 1280×800) */
export function viewport(dir) {
  const f = path.join(dir, 'meta.json')
  let platform = 'mobile'
  try { platform = JSON.parse(fs.readFileSync(f, 'utf8')).platform || 'mobile' } catch {}
  return platform === 'mobile' ? [390, 844] : [1280, 800]
}

/** 시안 파일들 — v1.html … 와 흐름 화면 v1-f1.html … (번호 순) */
export function listPages(dir) {
  const key = (f) => { const m = f.match(/^v(\d+)(?:-f(\d+))?\.html$/); return m ? +m[1] * 100 + (m[2] ? +m[2] : 0) : 1e9 }
  return fs.readdirSync(dir).filter((f) => /^v\d+(-f\d+)?\.html$/.test(f)).sort((a, b) => key(a) - key(b))
}
