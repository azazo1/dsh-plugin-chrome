/**
 * Per-session Chrome lifecycle: launch, operation queue, page selection,
 * idle reaping, and change broadcasting.
 *
 * One DSH session owns one visible Chrome window with an isolated profile.
 * All CDP work funnels through a per-session promise queue so agent tool
 * calls and Web UI actions never interleave mid-operation; the window
 * survives between tool calls (the "separate, long-lived browser" model)
 * until chrome_close, an idle timeout, or host shutdown reaps it.
 */
import type { Browser, CDPSession, Extension, Page } from 'puppeteer-core'
import { existsSync, mkdirSync } from 'node:fs'
import { join, sep } from 'node:path'
import type { ChromeEventDetail, ChromeStatus, PageInfo } from '../shared/contract.ts'
import { EXTENSIONS_DIR, SCREENSHOTS_DIR, SESSIONS_DIR, shortSessionId } from '../shared/contract.ts'
import type { UidEntry } from './snapshot.ts'
import { closeBrowserHard, findBrowser, forceWindowVisible, launchBrowser, launchOptions } from './browser.ts'
import { captureScreenshot, navigate, NAV_TIMEOUT_MS, normalizeUrl } from './actions.ts'
import { materializeExtensions, resolveExtensionSources, canonicalPath, SILENT_LOG, type ExtensionLog } from './extensions.ts'
import { latestScreenshot } from './shots.ts'
import type { ResolvedConfig } from './config.ts'

/** Internal Chrome-internal pages never shown or controlled. */
const INTERNAL_URL_RE = /^(chrome|chrome-extension|devtools|edge|view-source):/iu

/** Whether one extension directory sits inside the plugin's own crx cache. */
function isInsideCache(path: string, cacheRoot: string): boolean {
  return path === cacheRoot || path.startsWith(`${cacheRoot}${sep}`)
}

/** Welcome page shown in a freshly launched window (data: URL). */
function welcomePage(sessionId: string): string {
  const short = shortSessionId(sessionId)
  const body = [
    '<title>DSH Chrome</title>',
    '<body style="font-family:system-ui;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;background:#1e1e2e;color:#cdd6f4">',
    '<div style="text-align:center">',
    '<h1>🌐 DSH Chrome</h1>',
    `<p>会话 ${short} 的专属浏览器窗口</p>`,
    '<p style="opacity:.6">Agent 的操作会实时显示在这里</p>',
    '</div></body>',
  ]
  return `data:text/html,${body.join('')}`
}

/** Heartbeat tick: how often the stall watchdog checks for a silent stream. */
const FRAME_HEARTBEAT_MS = 2000

/** A stream is "stalled" after this long without a native frame. */
const FRAME_STALL_MS = 3000

/** One live, session-owned Chrome window. */
export class SessionChrome {
  readonly sessionId: string
  readonly dataDir: string
  readonly screenshotsDir: string
  browser: Browser
  startedAt: number
  lastUsedAt: number
  /** Tab index of the control target (pages array order). */
  selectedIndex = 0
  /** Serial queue: every operation awaits the previous one. */
  private queue: Promise<unknown> = Promise.resolve()
  /** Counts of open operations; nonzero = busy. */
  private busyCount = 0
  private closed = false
  /** Set when the browser process exits on its own. */
  private exited = false
  /** Screencast watchers (bump lastUsedAt so the idle timer never reaps a watched window). */
  private screencastWatchers = new Set<object>()
  private screencastSeq = 0
  /** Frame push callback, wired by the API layer. */
  onFrame: ((frame: { data: string; seq: number; width: number; height: number }) => void) | null = null
  /** Status/event push callback, wired by the API layer. */
  onEvent: ((detail: ChromeEventDetail) => void) | null = null
  /** Page currently producing screencast frames (CDP session). */
  private screencastCdp: CDPSession | null = null
  private streamingPage: Page | undefined
  /** uid → element registry of the most recent snapshot (per this session). */
  uidRegistry: Map<string, UidEntry> = new Map()
  /** Drained once close() finishes (guards double-close races). */
  private closedPromise: Promise<void> | null = null

  constructor(sessionId: string, browser: Browser, dataRoot: string, readonly config: ResolvedConfig, private readonly adopted: boolean) {
    this.sessionId = sessionId
    this.dataDir = join(dataRoot, SESSIONS_DIR, sessionId)
    this.screenshotsDir = join(this.dataDir, SCREENSHOTS_DIR)
    this.browser = browser
    this.startedAt = Date.now()
    this.lastUsedAt = Date.now()
    mkdirSync(this.screenshotsDir, { recursive: true })
    // Watch for the user closing the whole window.
    browser.on('disconnected', () => {
      if (this.closed) return
      this.exited = true
      this.closed = true
      this.stopFrameHeartbeat()
      this.screencastWatchers.clear()
      this.notify({ kind: 'closed' })
    })
    // Keep the status fresh when tabs appear/disappear.
    const tabsChanged = (): void => {
      if (!this.hasScreencastWatchers() || this.closed) return
      void this.run(() => this.updateStream()).catch(() => {})
    }
    browser.on('targetcreated', tabsChanged)
    browser.on('targetdestroyed', tabsChanged)
  }

  /** Human-readable short id for logs. */
  get shortId(): string {
    return shortSessionId(this.sessionId)
  }

  /** Control pages (visible tabs; internal pages filtered). */
  async pages(): Promise<Page[]> {
    if (this.exited || !this.browser.connected) return []
    const all = await this.browser.pages()
    return all.filter((page) => {
      try {
        const url = page.url()
        return url === '' || !INTERNAL_URL_RE.test(url)
      } catch {
        return false
      }
    })
  }

  /** The current control target, or undefined when no usable tab exists. */
  async selected(): Promise<Page | undefined> {
    const pages = await this.pages()
    if (pages.length === 0) return undefined
    return pages[Math.min(this.selectedIndex, pages.length - 1)]
  }

  /**
   * The control target, opening a fresh tab when the window has none
   * usable (e.g. the user closed every web page, leaving chrome:// tabs).
   * Every chrome_* operation funnels through this so a bare window never
   * dead-ends.
   */
  async ensurePage(): Promise<Page> {
    const existing = await this.selected()
    if (existing !== undefined) return existing
    const fresh = await this.browser.newPage()
    // selectedIndex indexes the FILTERED pages list everywhere; find the
    // fresh tab there (about:blank always passes the filter).
    const filtered = await this.pages()
    const idx = filtered.indexOf(fresh)
    this.selectedIndex = idx >= 0 ? idx : filtered.length - 1
    await fresh.bringToFront().catch(() => {})
    return fresh
  }

  /** Open a new tab (optionally navigating it) and select it. */
  async newTab(url?: string): Promise<Page> {
    const page = await this.browser.newPage()
    if (url !== undefined && url.trim() !== '') {
      try {
        await navigate(page, url, NAV_TIMEOUT_MS)
      } catch (error) {
        await page.close().catch(() => {})
        throw error
      }
    }
    const filtered = await this.pages()
    const idx = filtered.indexOf(page)
    this.selectedIndex = idx >= 0 ? idx : filtered.length - 1
    await page.bringToFront().catch(() => {})
    await this.updateStream()
    this.notify({ kind: 'page-selected', index: this.selectedIndex })
    return page
  }

  /** Close a tab by (filtered) index; re-selects a neighbor when needed. */
  async closeTab(index: number): Promise<void> {
    const pages = await this.pages()
    if (index < 0 || index >= pages.length) {
      throw new Error(`标签页序号 ${index} 不存在（当前共 ${pages.length} 个）。`)
    }
    const wasSelected = index === this.selectedIndex
    await pages[index].close().catch(() => {})
    this.notify({ kind: 'page-removed', index })
    if (wasSelected) {
      this.selectedIndex = Math.max(0, Math.min(index, (await this.pages()).length - 1))
      await this.selectPage(this.selectedIndex)
    } else if (index < this.selectedIndex) {
      this.selectedIndex -= 1
    }
  }

  /**
   * Select a tab by zero-based pages-array index (clamped).
   *
   * NOT queued itself: every call site already runs inside {@link run} —
   * wrapping it again would deadlock the serial queue (a queued op waiting
   * on an op queued behind it).
   */
  async selectPage(index: number): Promise<Page | undefined> {
    const pages = await this.pages()
    if (pages.length === 0) return undefined
    const clamped = Math.max(0, Math.min(index, pages.length - 1))
    this.selectedIndex = clamped
    await pages[clamped].bringToFront().catch(() => {})
    await this.updateStream()
    this.notify({ kind: 'page-selected', index: clamped })
    return pages[clamped]
  }

  /** Run one operation on the serial queue. */
  run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.closed || this.closedPromise !== null) return Promise.reject(new Error(`Chrome 窗口已关闭 (会话 ${this.shortId}). 请先调用 chrome_open 重新打开.`))
    const next = this.queue.then(async () => {
      this.busyCount += 1
      try {
        const result = await fn()
        this.touch()
        return result
      } finally {
        this.busyCount -= 1
      }
    })
    // The queue survives one rejected operation: chain a recovery no-op.
    this.queue = next.catch(() => {})
    return next
  }

  /** Record activity (defeats the idle timer). */
  touch(): void {
    this.lastUsedAt = Date.now()
  }

  isBusy(): boolean {
    return this.busyCount > 0
  }

  /**
   * Whether this window can still serve operations: we have not closed it,
   * it has not exited, and puppeteer still holds a live connection.
   *
   * A user closing the window by hand (or the process dying) flips this to
   * false while the manager may still be holding the instance, so the
   * manager consults this before reusing a mapped session.
   */
  isAlive(): boolean {
    return !this.closed && !this.exited && this.browser.connected
  }

  /** Live status snapshot for the Web UI and tools. */
  async status(): Promise<ChromeStatus> {
    const pages: PageInfo[] = []
    if (this.closed || this.exited) {
      return {
        sessionId: this.sessionId, running: false, pages, startedAt: this.startedAt,
        lastUsedAt: this.lastUsedAt, idleDeadline: null, lastScreenshot: null,
        screencastActive: false, error: this.exited ? '浏览器进程已退出' : null,
      }
    }
    // The filtered list is the one index contract the whole plugin shares:
    // internal chrome:// pages are never shown or controlled, and every
    // index (status, tools, API) counts within this list.
    const live = await this.pages()
    for (let index = 0; index < live.length; index += 1) {
      const page = live[index]
      let url = ''
      let title = ''
      try {
        url = page.url()
        title = await page.title()
      } catch {
        // A tab mid-teardown answers neither; report it as inert.
      }
      pages.push({ index, url, title, active: index === this.selectedIndex, selected: index === this.selectedIndex })
    }
    return {
      sessionId: this.sessionId,
      running: true,
      pages,
      startedAt: this.startedAt,
      lastUsedAt: this.lastUsedAt,
      idleDeadline: this.idleDeadlineMs(this.config.idleTimeoutMs),
      lastScreenshot: latestScreenshot(this.screenshotsDir),
      screencastActive: this.screencastCdp !== null,
      error: null,
    }
  }

  // -- screencast ----------------------------------------------------------

  /** Subscribe a Web UI viewer to the live frame stream. */
  async addScreencastWatcher(token: object): Promise<void> {
    this.screencastWatchers.add(token)
    this.touch()
    await this.run(() => this.updateStream())
  }

  /** 在已有会话队列内更新投屏, 切换目标时不重复排队. */
  private async updateStream(): Promise<void> {
    if (this.exited) return
    const page = this.hasScreencastWatchers() ? await this.selected() : undefined
    if (page === this.streamingPage) return
    const previous = this.screencastCdp
    this.screencastCdp = null
    this.streamingPage = undefined
    this.stopFrameHeartbeat()
    if (previous !== null) {
      await previous.send('Page.stopScreencast').catch(() => {})
      await previous.detach().catch(() => {})
      this.notify({ kind: 'screencast-changed', active: false })
    }
    if (page === undefined || !this.hasScreencastWatchers()) return
    await this.startStream(page)
  }

  private async startStream(page: Page): Promise<void> {
      let cdp: CDPSession | null = null
      try {
        cdp = await page.target().createCDPSession()
        cdp.on('Page.screencastFrame', (frame: { sessionId: number; data: string; metadata: { deviceWidth: number; deviceHeight: number } }) => {
          if (this.exited || this.screencastCdp !== cdp) return
          const width = frame.metadata.deviceWidth ?? 0
          const height = frame.metadata.deviceHeight ?? 0
          this.screencastSeq += 1
          this.lastFrameAt = Date.now()
          this.onFrame?.({ data: frame.data, seq: this.screencastSeq, width, height })
          // Acknowledge so Chrome keeps sending.
          cdp?.send('Page.screencastFrameAck', { sessionId: frame.sessionId }).catch(() => {})
        })
        await cdp.send('Page.enable')
        this.screencastCdp = cdp
        this.streamingPage = page
        await cdp.send('Page.startScreencast', {
          format: 'jpeg',
          quality: this.config.screencastQuality,
          everyNthFrame: this.config.screencastFrameSkip,
        })
        if (this.exited) return
        this.notify({ kind: 'screencast-changed', active: true })
        // Chrome only emits screencast frames while the compositor repaints
        // (static or occluded pages go silent). The fallback heartbeat
        // force-captures one JPEG whenever the stream stalls, so the Web UI
        // live view never freezes on an idle page.
        this.startFrameHeartbeat()
      } catch {
        await cdp?.detach().catch(() => {})
        this.screencastCdp = null
        this.streamingPage = undefined
        this.notify({ kind: 'screencast-changed', active: false })
      }
  }

  /** Unsubscribe one viewer; the stream stops when the last leaves. */
  async removeScreencastWatcher(token: object): Promise<void> {
    const wasWatching = this.screencastWatchers.delete(token)
    if (!wasWatching || this.screencastWatchers.size > 0) return
    await this.run(() => this.updateStream())
  }

  hasScreencastWatchers(): boolean {
    return this.screencastWatchers.size > 0
  }

  /** Timestamp of the last real screencast frame (heartbeat decision input). */
  private lastFrameAt = 0
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null

  /**
   * Force one capture when the stream stalls for {@link FRAME_STALL_MS}.
   * The capture itself repaints the page, which usually restarts the native
   * frame flow too.
   */
  private startFrameHeartbeat(): void {
    this.lastFrameAt = Date.now()
    if (this.heartbeatTimer !== null) return
    this.heartbeatTimer = setInterval(() => {
      void this.heartbeatCapture()
    }, FRAME_HEARTBEAT_MS)
    this.heartbeatTimer.unref?.()
  }

  private stopFrameHeartbeat(): void {
    if (this.heartbeatTimer !== null) clearInterval(this.heartbeatTimer)
    this.heartbeatTimer = null
  }

  private async heartbeatCapture(): Promise<void> {
    if (this.hasScreencastWatchers() === false || this.exited) return
    if (Date.now() - this.lastFrameAt < FRAME_STALL_MS) return
    const page = this.streamingPage
    if (page === undefined) return
    try {
      const { buffer, width, height } = await captureScreenshot(page, { fullPage: false, format: 'jpeg', quality: 55 })
      if (this.exited || this.streamingPage !== page) return
      this.screencastSeq += 1
      this.lastFrameAt = Date.now()
      this.onFrame?.({ data: buffer.toString('base64'), seq: this.screencastSeq, width, height })
    } catch {
      // A mid-navigation capture fails; the next tick retries.
    }
  }

  /** Push one state/event notice through the API layer. */
  notify(detail?: ChromeEventDetail): void {
    if (detail !== undefined) this.onEvent?.(detail)
  }

  /** Close the window (idempotent; joins the in-flight queue first). */
  async close(): Promise<void> {
    if (this.closedPromise !== null) return this.closedPromise
    this.closedPromise = this.run(async () => {
      this.closed = true
      this.exited = true
      this.stopFrameHeartbeat()
      this.screencastWatchers.clear()
      if (this.browser.connected) {
        // Adopted instances need a hard CDP Browser.close (browser.close()
        // on a connected browser only disconnects the client and would
        // leave the Chrome process behind).
        if (this.adopted) await closeBrowserHard(this.browser)
        else await this.browser.close().catch(() => {})
      }
      this.notify({ kind: 'closed' })
    }).catch(() => {})
    return this.closedPromise
  }

  /** Recheck whether the idle deadline passed (manager-side policy). */
  idleDeadlineMs(idleTimeoutMs: number): number | null {
    if (idleTimeoutMs <= 0 || this.hasScreencastWatchers()) return null
    return this.lastUsedAt + idleTimeoutMs
  }
}

/**
 * Produces one raw Chrome instance for a session. The production value
 * discovers the user's browser and launches it; tests substitute a fake so
 * window-lifecycle policy is exercised without spawning Chrome.
 * @param sessionId - session owning the window.
 * @param extensionDirs - extension directories the launch must allow.
 */
export type LaunchChrome = (sessionId: string, extensionDirs: readonly string[]) => Promise<{ browser: Browser; adopted: boolean }>

/** Manager owning every session window and the shared launch policy. */
export class ChromeManager {
  private sessions = new Map<string, SessionChrome>()
  /** In-flight launches (single-flight per session: concurrent chrome_open dedupes). */
  private launching = new Map<string, Promise<SessionChrome>>()
  private readonly closing = new Map<string, Promise<void>>()
  private readonly opened = new Set<(session: SessionChrome) => void>()
  private disposal: Promise<void> | undefined
  private executable: { path: string; name: string } | null = null
  private readonly idleTimer: ReturnType<typeof setInterval>
  /** The launch path in force (production launch, or an injected test seam). */
  private readonly launchChrome: LaunchChrome

  constructor(
    readonly config: ResolvedConfig,
    private readonly dataRoot: string,
    launchChrome?: LaunchChrome,
    private readonly log: ExtensionLog = SILENT_LOG,
  ) {
    this.launchChrome = launchChrome ?? ((sessionId: string, dirs: readonly string[]) => this.launchChromeReal(sessionId, dirs))
    // Reap idle windows every 30 seconds.
    this.idleTimer = setInterval(() => this.reapIdle(), 30000)
    this.idleTimer.unref?.()
  }

  /** Shared executable discovery (cached). */
  private resolveExecutable(): { path: string; name: string } {
    this.executable ??= findBrowser(this.config.executablePath)
    return this.executable
  }

  /** Config-level cache holding one unpacked directory per `.crx` source. */
  private get extensionsCacheRoot(): string {
    return join(this.dataRoot, EXTENSIONS_DIR)
  }

  /** Default launcher: discover the user's browser and start one instance. */
  private async launchChromeReal(sessionId: string, dirs: readonly string[]): Promise<{ browser: Browser; adopted: boolean }> {
    const exec = this.resolveExecutable()
    const profileDir = join(this.dataRoot, SESSIONS_DIR, sessionId, 'profile')
    return launchBrowser(exec.path, launchOptions(profileDir, {
      headless: this.config.headless,
      windowWidth: this.config.windowWidth,
      windowHeight: this.config.windowHeight,
      extraArgs: this.config.extraArgs.get(),
      // Extensions load over CDP after the launch, so puppeteer only has to
      // keep `--disable-extensions` out of the command line.
      enableExtensions: dirs.length > 0,
    }))
  }

  /**
   * Resolve the configured extension sources into loadable directories.
   *
   * Runs on every launch so a configuration edit applies to the next window
   * and a crx dropped from the config is pruned from the cache; a deployment
   * that never used the feature (nothing configured, no cache) skips the work
   * entirely.
   * @returns directories to install, empty when no extension is configured.
   * @throws when a configured source is unusable (the launch then fails with
   *   the whole problem list instead of silently dropping extensions).
   */
  private async extensionDirs(): Promise<string[]> {
    const configured = this.config.extensions.get()
    if (configured.length === 0 && !existsSync(this.extensionsCacheRoot)) return []
    const sources = resolveExtensionSources(configured)
    mkdirSync(this.extensionsCacheRoot, { recursive: true })
    return materializeExtensions(sources, this.extensionsCacheRoot, this.log)
  }

  /**
   * Make the running window carry exactly the configured extensions.
   *
   * Chrome does NOT keep an extension installed through `Extensions.loadUnpacked`
   * across a browser restart (verified against a real Chrome: the next launch
   * reports no extensions at all), so every fresh launch installs the
   * configured directories again. The already-installed diff still matters for
   * the adopt path: a window inherited from a previous host is the same
   * process, and installing there again would be pointless churn.
   *
   * The extension's OWN data (`chrome.storage`, cookies, IndexedDB) does live
   * on in the session profile keyed by extension ID, so re-installing finds
   * the user's settings exactly as they were left — as long as the ID stays
   * stable, which the crx path guarantees by writing the publisher key into
   * the manifest.
   *
   * Extensions that point into our own cache but are no longer configured are
   * removed, so a re-parameterized crx (new cache directory) does not leave a
   * broken registration behind.
   * @param browser - the launched or adopted browser.
   * @param dirs - directories the current configuration wants.
   */
  private async syncExtensions(browser: Browser, dirs: readonly string[]): Promise<void> {
    let installed: Map<string, Extension>
    try {
      installed = await browser.extensions()
    } catch (error) {
      if (dirs.length === 0) return
      throw new Error(`无法读取已装扩展, 该 Chrome 可能不支持扩展接口: ${error instanceof Error ? error.message : String(error)}`)
    }
    // Chrome answers with resolved paths: compare canonically on both sides.
    const cacheRoot = canonicalPath(this.extensionsCacheRoot)
    const wanted = dirs.map(dir => canonicalPath(dir))
    const present = new Set<string>()
    const stale: string[] = []
    for (const [id, extension] of installed) {
      const path = canonicalPath(extension.path)
      present.add(path)
      if (isInsideCache(path, cacheRoot) && !wanted.includes(path)) stale.push(id)
    }
    let added = 0
    for (const dir of wanted) {
      if (present.has(dir)) continue
      try {
        await browser.installExtension(dir)
        added += 1
      } catch (error) {
        throw new Error(`扩展装入失败: ${dir}: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
    for (const id of stale) {
      await browser.uninstallExtension(id).catch(() => {})
    }
    if (added > 0 || stale.length > 0) {
      this.log.info(`扩展同步完成: 装入 ${added} 个, 清理 ${stale.length} 个, 当前启用 ${dirs.length} 个`)
    }
  }

  /** Get a live session window, or undefined. */
  get(sessionId: string): SessionChrome | undefined {
    return this.sessions.get(sessionId)
  }

  /** 工具和管理面板共用同一条就绪通知, 观察者无需靠轮询发现窗口. */
  onOpened(listener: (session: SessionChrome) => void): () => void {
    this.opened.add(listener)
    return () => { this.opened.delete(listener) }
  }

  screenshotsDir(sessionId: string): string {
    return join(this.dataRoot, SESSIONS_DIR, sessionId, SCREENSHOTS_DIR)
  }

  private assertOpening(sessionId: string): void {
    if (this.disposal !== undefined || this.closing.has(sessionId)) throw new Error('Chrome 窗口正在关闭')
  }

  /**
   * Get or launch the session window (single-flight per session).
   *
   * A mapped window that is no longer alive is dropped rather than returned:
   * the user may close the window by hand at any time, which leaves a dead
   * instance in the map, and handing that back would fail every later
   * operation with a raw "browser disconnected" error. The next call after a
   * manual close therefore transparently reopens the window.
   */
  async getOrLaunch(sessionId: string, url?: string): Promise<SessionChrome> {
    const closing = this.closing.get(sessionId)
    if (closing !== undefined) await closing
    this.assertOpening(sessionId)
    const existing = this.sessions.get(sessionId)
    if (existing !== undefined) {
      if (existing.isAlive()) {
        existing.touch()
        return existing
      }
      this.sessions.delete(sessionId)
    }
    const inFlight = this.launching.get(sessionId)
    if (inFlight !== undefined) return inFlight
    const launch = this.doLaunch(sessionId, url).finally(() => {
      this.launching.delete(sessionId)
    })
    this.launching.set(sessionId, launch)
    return launch
  }

  /** Launch body (owns failure cleanup). */
  private async doLaunch(sessionId: string, url?: string): Promise<SessionChrome> {
    const dirs = await this.extensionDirs()
    this.assertOpening(sessionId)
    const { browser, adopted } = await this.launchChrome(sessionId, dirs)
    let session: SessionChrome | undefined
    try {
      session = new SessionChrome(sessionId, browser, this.dataRoot, this.config, adopted)
      this.assertOpening(sessionId)
      // Extensions first, so the tab this launch navigates below already has
      // their content scripts.
      await this.syncExtensions(browser, dirs)
      this.assertOpening(sessionId)
      // The whole point of the plugin is a VISIBLE window: a DSH host that
      // itself started hidden (task scheduler / hidden shortcut) passes the
      // hidden state down to Chrome. Force the window onto the desktop.
      await forceWindowVisible(browser)
      // Navigate the default tab to the requested URL (or a welcome page).
      // Adopted windows keep whatever tabs the previous host left behind;
      // a bare new launch gets the welcome page. User/model URLs go through
      // normalizeUrl (https:// defaulting, dangerous-scheme rejection).
      if (!adopted) {
        const page = (await browser.pages())[0]
        if (page !== undefined) {
          const target = url !== undefined ? normalizeUrl(url) : welcomePage(sessionId)
          await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {})
        }
      } else if (url !== undefined) {
        await session.ensurePage().then((page) => page.goto(normalizeUrl(url), { waitUntil: 'domcontentloaded', timeout: 15000 })).catch(() => {})
      }
      this.assertOpening(sessionId)
      if (!session.isAlive()) throw new Error('Chrome 在启动期间已退出')
      this.sessions.set(sessionId, session)
      for (const listen of this.opened) listen(session)
      session.notify({ kind: 'opened' })
      return session
    } catch (error) {
      if (session !== undefined) await session.close()
      else if (adopted) await closeBrowserHard(browser)
      else await browser.close().catch(() => {})
      this.sessions.delete(sessionId)
      throw error
    }
  }

  /** Close one session window (no-op when absent). */
  close(sessionId: string): Promise<void> {
    const pending = this.closing.get(sessionId)
    if (pending !== undefined) return pending
    const session = this.sessions.get(sessionId)
    const launch = this.launching.get(sessionId)
    this.sessions.delete(sessionId)
    const closing = Promise.resolve().then(async () => {
      const target = session ?? await launch?.catch(() => undefined)
      await target?.close()
    }).finally(() => { this.closing.delete(sessionId) })
    this.closing.set(sessionId, closing)
    return closing
  }

  /** Close every window (host shutdown / plugin unload). */
  async closeAll(): Promise<void> {
    const ids = new Set([...this.sessions.keys(), ...this.launching.keys(), ...this.closing.keys()])
    await Promise.all([...ids].map(id => this.close(id)))
  }

  /** Iterate all live sessions (API/status use). */
  all(): SessionChrome[] {
    return [...this.sessions.values()]
  }

  /** Idle-timeout reaper (interval-driven). */
  private reapIdle(): void {
    if (this.config.idleTimeoutMs <= 0) return
    const now = Date.now()
    for (const [sessionId, session] of this.sessions) {
      const deadline = session.idleDeadlineMs(this.config.idleTimeoutMs)
      if (deadline !== null && deadline <= now && !session.isBusy()) {
        void this.close(sessionId)
      }
    }
  }

  /** 卸载时拒绝新启动, 等待所有已经启动或正在关闭的窗口回收. */
  dispose(): Promise<void> {
    clearInterval(this.idleTimer)
    this.opened.clear()
    return this.disposal ??= this.closeAll()
  }
}
