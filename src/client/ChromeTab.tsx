/**
 * Chrome 控制面板（conversation.view 会话 Tab）。
 *
 * 左侧实时画面（screencast WebSocket 帧 → canvas），右侧标签页列表，
 * 顶部控制条（打开/关闭/刷新/新建标签/截图）+「截图历史」子视图。
 * 状态以 5s 轮询兜底、WebSocket 事件即时刷新；所有写操作走同源
 * POST API，会话 id 由会话作用域槽位的 inject 回调传入（rc.2 起 owner props 不再携带 sessionId）。
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ConvViewProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { PluginChromeKey } from './index.ts'
import type { ChromeStatus, HostWsMessage, ScreenshotEntry } from '../shared/contract.ts'

/** Host endpoints (relative — same origin as the DSH GUI). */
const API = {
  status: (sessionId: string): string => `/dsh-chrome/api/status?sessionId=${encodeURIComponent(sessionId)}`,
  open: '/dsh-chrome/api/open',
  close: '/dsh-chrome/api/close',
  reload: '/dsh-chrome/api/reload',
  tabs: '/dsh-chrome/api/tabs',
  screenshot: '/dsh-chrome/api/screenshot-file',
  history: (sessionId: string): string => `/dsh-chrome/api/screenshots?sessionId=${encodeURIComponent(sessionId)}`,
  ws: (sessionId: string): string => {
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
    return `${proto}://${window.location.host}/dsh-chrome/ws?sessionId=${encodeURIComponent(sessionId)}`
  },
}

/** One panel sub-view. */
type View = 'live' | 'shots'

/** Locale-bound props (the plugin's own namespace). */
export interface ChromeTabProps {
  t: (key: PluginChromeKey) => string
  /** 当前会话 id, 由会话作用域槽位的 inject 回调提供. */
  sessionId: string
}

/** POST a JSON control message; throws with the server's error text. */
async function post(path: string, body: Record<string, unknown>): Promise<unknown> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    let message = `HTTP ${res.status}`
    try {
      const payload = (await res.json()) as { error?: string }
      if (payload.error !== undefined) message = payload.error
    } catch { /* non-JSON error body: keep the status line */ }
    throw new Error(message)
  }
  return res.json() as Promise<unknown>
}

/** Format an epoch-ms timestamp for the meta line. */
function formatTime(epoch: number | null): string {
  if (epoch === null || epoch === 0) return '—'
  return new Date(epoch).toLocaleTimeString()
}

/** Countdown label for the idle auto-close deadline. */
function idleLabel(deadline: number | null, t: ChromeTabProps['t']): string {
  if (deadline === null) return ''
  const seconds = Math.max(0, Math.round((deadline - Date.now()) / 1000))
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  return ` · ${t('hint.idle')} ${minutes}:${String(rest).padStart(2, '0')}`
}

/** The Chrome session tab. */
export function ChromeTab(props: ConvViewProps & ChromeTabProps): React.JSX.Element {
  return <SessionPanel key={props.sessionId} {...props} />
}

function SessionPanel(props: ChromeTabProps): React.JSX.Element {
  const { sessionId, t } = props
  const [status, setStatus] = useState<ChromeStatus | null>(null)
  const [shots, setShots] = useState<ScreenshotEntry[]>([])
  const [view, setView] = useState<View>('live')
  const [enlarged, setEnlarged] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [retrying, setRetrying] = useState(false)
  const [readError, setReadError] = useState<string | null>(null)
  const [receivedFrame, setReceivedFrame] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const reader = useRef<AbortController | null>(null)
  const revision = useRef(0)
  const mounted = useRef(false)
  const writing = useRef(false)
  const running = status?.running === true
  const activeIndex = status?.pages.find((page) => page.selected)?.index ?? 0

  /** Poll status + history (WebSocket covers instant updates; this is the fallback). */
  const refresh = useCallback(async (): Promise<void> => {
    if (reader.current !== null || !mounted.current || writing.current) return
    const controller = new AbortController()
    reader.current = controller
    const current = revision.current
    const init = { cache: 'no-store', signal: controller.signal } as const
    try {
      const [res, history] = await Promise.all([fetch(API.status(sessionId), init), fetch(API.history(sessionId), init)])
      if (!res.ok || !history.ok) throw new Error(`HTTP ${!res.ok ? res.status : history.status}`)
      const next = await res.json() as ChromeStatus
      const payload = await history.json() as { entries: ScreenshotEntry[] }
      if (controller.signal.aborted || next.sessionId !== sessionId) return
      if (revision.current === current) setStatus(next)
      setShots(previous => [...previous.filter(shot => shot.createdAt > (payload.entries[0]?.createdAt ?? 0) && revision.current !== current), ...payload.entries].slice(0, 50))
      setReadError(null)
    } catch (failure) {
      if (!controller.signal.aborted) setReadError(String(failure))
    } finally {
      if (reader.current === controller) reader.current = null
    }
  }, [sessionId])

  useEffect(() => {
    mounted.current = true
    void refresh()
    const timer = setInterval(() => void refresh(), 5000)
    return () => {
      mounted.current = false
      clearInterval(timer)
      reader.current?.abort()
      reader.current = null
    }
  }, [refresh])

  /** Live stream: WebSocket welcome/status/event/frame handling. */
  useEffect(() => {
    if (view !== 'live') return
    let socket: WebSocket | null = null
    let closed = false
    let reconnect: ReturnType<typeof setTimeout> | undefined
    let sequence = 0
    const retry = (): void => {
      if (closed) return
      setReceivedFrame(false)
      setRetrying(true)
      sequence++
      reconnect = setTimeout(connect, 3000)
    }
    const drawFrame = (data: string, width: number, height: number): void => {
      const canvas = canvasRef.current
      if (canvas === null || closed) return
      const current = ++sequence
      const image = new Image()
      image.onload = () => {
        if (closed || canvasRef.current !== canvas || current !== sequence) return
        const scale = Math.min(1, (canvas.clientWidth || canvas.width) / Math.max(1, width))
        const targetWidth = Math.max(1, Math.round(width * scale))
        const targetHeight = Math.max(1, Math.round(height * scale))
        // Resizing resets the bitmap and flickers; only resize on change.
        if (canvas.width !== targetWidth) canvas.width = targetWidth
        if (canvas.height !== targetHeight) canvas.height = targetHeight
        const context = canvas.getContext('2d')
        context?.drawImage(image, 0, 0, targetWidth, targetHeight)
        setReceivedFrame(true)
      }
      image.src = `data:image/jpeg;base64,${data}`
    }
    const connect = (): void => {
      if (closed) return
      try {
        socket = new WebSocket(API.ws(String(sessionId)))
      } catch {
        retry()
        return
      }
      socket.onopen = () => {
        if (closed) return
        setRetrying(false)
        const ping: { type: 'ping' } = { type: 'ping' }
        socket?.send(JSON.stringify(ping))
      }
      socket.onmessage = (event) => {
        if (closed) return
        let message: HostWsMessage
        try {
          message = JSON.parse(String(event.data)) as HostWsMessage
        } catch {
          return
        }
        if (message.type === 'welcome' || message.type === 'status') {
          if (message.status.sessionId !== sessionId) return
          revision.current++
          setStatus(message.status)
          if (!message.status.running) setReceivedFrame(false)
        }
        else if (message.type === 'frame') drawFrame(message.data, message.width, message.height)
        else if (message.type === 'event' && message.detail.kind === 'screenshot') {
          revision.current++
          const entry = message.detail.entry
          setShots((current) => [entry, ...current.filter(item => item.name !== entry.name)].slice(0, 50))
        } else if (message.type === 'event' && (message.detail.kind === 'closed' || message.detail.kind === 'page-selected' || (message.detail.kind === 'screencast-changed' && !message.detail.active))) {
          sequence++
          setReceivedFrame(false)
          if (message.detail.kind === 'closed') {
            revision.current++
            setStatus(previous => previous && { ...previous, running: false, pages: [], idleDeadline: null, screencastActive: false })
          }
        }
      }
      socket.onclose = retry
      socket.onerror = () => { /* onclose follows; reconnect there */ }
    }
    setReceivedFrame(false)
    connect()
    return () => {
      closed = true
      clearTimeout(reconnect)
      socket?.close()
    }
  }, [sessionId, view, attempt])

  /** Run one control action with busy feedback and error surfacing. */
  const runAction = useCallback(async (fn: () => Promise<unknown>): Promise<void> => {
    if (writing.current) return
    writing.current = true
    reader.current?.abort()
    reader.current = null
    setBusy(true)
    setError(null)
    try {
      await fn()
    } catch (caught) {
      setError(`${t('err.action')}：${caught instanceof Error ? caught.message : String(caught)}`)
    } finally {
      writing.current = false
      if (mounted.current) {
        await refresh()
        setBusy(false)
      }
    }
  }, [refresh, t])

  const openWindow = useCallback(() => {
    void runAction(() => post(API.open, { sessionId: String(sessionId) }))
  }, [runAction, sessionId])
  const closeWindow = useCallback(() => {
    void runAction(() => post(API.close, { sessionId: String(sessionId) }))
  }, [runAction, sessionId])
  const reloadPage = useCallback(() => {
    void runAction(() => post(API.reload, { sessionId: String(sessionId) }))
  }, [runAction, sessionId])
  const newTab = useCallback(() => {
    void runAction(() => post(API.tabs, { sessionId: String(sessionId), action: 'new' }))
  }, [runAction, sessionId])
  const selectTab = useCallback((index: number) => {
    void runAction(() => post(API.tabs, { sessionId: String(sessionId), action: 'select', index }))
  }, [runAction, sessionId])
  const closeTab = useCallback((index: number) => {
    void runAction(() => post(API.tabs, { sessionId: String(sessionId), action: 'close', index }))
  }, [runAction, sessionId])

  const streaming = receivedFrame && !retrying && running
  const currentShot = shots[0]?.name ?? null
  const current = status?.pages.find(page => page.selected)

  return (
    <div className="dsh-chrome-tab">
      <div className="dsh-chrome-tab__bar">
        <span className="dsh-chrome-tab__state" role="status">
          <span className={`dsh-chrome-tab__dot ${running ? 'dsh-chrome-tab__dot--on' : 'dsh-chrome-tab__dot--off'}`} />
          {t(status === null ? 'state.connecting' : running ? 'state.running' : 'state.stopped')}
          {busy ? ` · ${t('hint.busy')}` : ''}
        </span>
        {running
          ? <>
              <button onClick={reloadPage} disabled={busy}>{t('action.reload')}</button>
              <button onClick={newTab} disabled={busy}>{t('action.newTab')}</button>
              <button onClick={closeWindow} disabled={busy} className="dsh-chrome-tab__danger">{t('action.close')}</button>
            </>
          : <button onClick={openWindow} disabled={busy || status === null} className="dsh-chrome-tab__primary">{t('action.open')}</button>}
        <div className="dsh-chrome-tab__views">
          <button onClick={() => { setView('live'); setEnlarged(null) }} aria-pressed={view === 'live'}>{t('state.streaming')}</button>
          <button onClick={() => { setView('shots'); void refresh() }} aria-pressed={view === 'shots'}>{t('state.shots')} ({shots.length})</button>
        </div>
      </div>

      {(error || readError || status?.error) && <div role="alert" className="dsh-chrome-tab__error">{error ?? readError ?? status?.error}</div>}
      {(readError || (retrying && view === 'live')) && <div className="dsh-chrome-tab__bar">
        <span role="status">{t('state.retry')}</span>
        <button onClick={() => { setAttempt(value => value + 1); void refresh() }}>{t('action.retry')}</button>
      </div>}
      {view === 'live' && current && <div className="dsh-chrome-tab__hint" style={{ overflowWrap: 'anywhere' }}>{current.url}</div>}
      {view === 'shots' && shots.length === 0 && <div className="dsh-chrome-tab__hint">{t('state.noShots')}</div>}

      {running && view === 'live' && (
        <div className="dsh-chrome-tab__panel">
          <div className="dsh-chrome-tab__stage">
            <canvas ref={canvasRef} style={streaming ? undefined : { position: 'absolute', visibility: 'hidden' }} width={640} height={360} aria-label={t('state.streaming')} />
            {streaming ? <span className="dsh-chrome-tab__badge">{t('state.streaming')}</span>
              : currentShot !== null ? <>
                <img src={`${API.screenshot}?sessionId=${encodeURIComponent(sessionId)}&name=${encodeURIComponent(currentShot)}`} alt={currentShot} />
                <span className="dsh-chrome-tab__badge">{t('state.shots')}</span>
              </> : <div className="dsh-chrome-tab__empty">{t('state.waiting')}</div>}
          </div>
          <div className="dsh-chrome-tab__tabs">
            {(status?.pages ?? []).map((page) => (
              <div key={page.index} className="dsh-chrome-tab__row">
                <button
                  className={`dsh-chrome-tab__tab ${page.selected ? 'dsh-chrome-tab__tab--active' : ''}`}
                  onClick={() => selectTab(page.index)}
                  disabled={busy}
                  aria-pressed={page.selected}
                  title={`${t('action.select')} [${page.index}] ${page.title || page.url || ''}`}
                >
                  {page.index === activeIndex ? '▶ ' : ''}{page.title || page.url || `[${page.index}]`}
                </button>
                <button
                  className="dsh-chrome-tab__tab dsh-chrome-tab__tabClose"
                  onClick={() => closeTab(page.index)}
                  disabled={busy}
                  title={`${t('action.closeTab')} [${page.index}]`}
                >✕</button>
              </div>
            ))}
          </div>
        </div>
      )}

      {view === 'shots' && shots.length > 0 && (
        <div className="dsh-chrome-tab__shots">
          {shots.map((shot) => (
            <button key={shot.name} className="dsh-chrome-tab__shot" onClick={() => setEnlarged(shot.name)} title={shot.url || shot.name}>
              <img src={`${API.screenshot}?sessionId=${encodeURIComponent(String(sessionId))}&name=${encodeURIComponent(shot.name)}`} alt={shot.pageTitle || shot.name} loading="lazy" />
              <div>{shot.pageTitle || new Date(shot.createdAt).toLocaleString()}</div>
            </button>
          ))}
        </div>
      )}

      {enlarged !== null && (
        <button className="dsh-chrome-tab__stage" onClick={() => setEnlarged(null)}>
          <img src={`${API.screenshot}?sessionId=${encodeURIComponent(String(sessionId))}&name=${encodeURIComponent(enlarged)}`} alt={enlarged} />
        </button>
      )}

      <div className="dsh-chrome-tab__meta">
        <span>{t('meta.started')} {formatTime(status?.startedAt ?? null)}</span>
        <span>{t('meta.lastUsed')} {formatTime(status?.lastUsedAt ?? null)}{idleLabel(status?.idleDeadline ?? null, t)}</span>
        <span>{t('meta.tabs')} {status?.pages.length ?? 0}</span>
        <span>{t('meta.shotCount')} {shots.length}</span>
      </div>
    </div>
  )
}
