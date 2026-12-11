// tokens.mjs · compare.mjs 가 같이 쓰는 것 — 설치된 크롬 · 엣지를 머리 없이 띄워 DevTools 프로토콜로 직접 조종한다.
// 패키지 설치 없음 (Node 22+ 기본 WebSocket). 주소(http://localhost …)에도 측정 코드를 넣을 수 있고, 캡처 · 콘솔 오류도 받는다.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { findBrowser } from './browser.mjs'

/** 파일 경로면 file:// 주소로, 주소면 그대로 */
export function toUrl(x) {
  return /^[a-z]+:\/\//i.test(x) || x.startsWith('about:') || x.startsWith('data:') ? x : pathToFileURL(path.resolve(x)).href
}

export async function launch() {
  const exe = findBrowser()
  if (!exe) throw new Error('크롬 · 엣지 · 크로미움을 찾지 못했습니다. UI_PICK_BROWSER 환경변수로 실행 파일 경로를 알려 주세요.')
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-pick-'))
  const proc = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dataDir}`, '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio', '--disable-gpu', '--force-device-scale-factor=1', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] })
  const wsUrl = await new Promise((res, rej) => {
    let buf = ''
    const t = setTimeout(() => rej(new Error('브라우저가 20초 안에 열리지 않았습니다')), 20000)
    proc.stderr.on('data', (d) => { buf += d; const m = buf.match(/DevTools listening on (ws:\/\/\S+)/); if (m) { clearTimeout(t); res(m[1]) } })
    proc.on('exit', (c) => { clearTimeout(t); rej(new Error(`브라우저가 바로 끝났습니다 (코드 ${c})`)) })
  })
  const ws = new WebSocket(wsUrl)
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('브라우저 연결 실패')) })
  let seq = 0
  const pending = new Map()
  const listeners = new Set()
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data)
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result) }
    else for (const f of listeners) f(m)
  }
  const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params, sessionId })) })

  /** 새 탭 하나 — width × height 화면 */
  async function page(width, height) {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
    const s = (m, p) => send(m, p, sessionId)
    const errors = []
    const onMsg = (m) => {
      if (m.sessionId !== sessionId) return
      if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || '').split('\n')[0])
      if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && !/favicon/.test(m.params.entry.url || '')) errors.push(`${m.params.entry.text}${m.params.entry.url ? ' — ' + m.params.entry.url : ''}`.slice(0, 200))
    }
    listeners.add(onMsg)
    await s('Page.enable'); await s('Runtime.enable'); await s('Log.enable')
    await s('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    const waitEvent = (name, ms) => new Promise((res) => {
      const f = (m) => { if (m.sessionId === sessionId && m.method === name) { done(); res(m.params) } }
      const t = setTimeout(() => { done(); res(null) }, ms)
      const done = () => { clearTimeout(t); listeners.delete(f) }
      listeners.add(f)
    })
    const api = {
      errors,
      async goto(url) {
        errors.length = 0
        const load = waitEvent('Page.loadEventFired', 30000)
        const r = await s('Page.navigate', { url: toUrl(url) })
        if (r.errorText) throw new Error(`${url} 를 열지 못했습니다 (${r.errorText}) — 개발 서버가 켜져 있는지 확인하세요`)
        await load
        await api.eval('document.fonts ? document.fonts.ready.then(() => 1) : 1')
        await new Promise((r2) => setTimeout(r2, 600)) // 늦게 붙는 화면 · 글꼴 교체
      },
      /** 문자열 식 또는 (함수, 인자) — 결과 값을 돌려받는다 */
      async eval(fn, arg) {
        const expression = typeof fn === 'function' ? `(${fn})(${JSON.stringify(arg ?? null)})` : fn
        const r = await s('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text)
        return r.result.value
      },
      async shot() { const r = await s('Page.captureScreenshot', { format: 'png' }); return Buffer.from(r.data, 'base64') },
      async close() { listeners.delete(onMsg); await send('Target.closeTarget', { targetId }).catch(() => {}) },
    }
    return api
  }

  async function close() {
    await send('Browser.close').catch(() => {})
    ws.close()
    proc.kill()
    setTimeout(() => { try { fs.rmSync(dataDir, { recursive: true, force: true }) } catch {} }, 800).unref()
  }
  return { page, close }
}
