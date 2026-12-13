/**
 * dsh-plugin-chrome — host half.
 *
 * A pure cordis function plugin (no core changes): it registers the
 * chrome_* tool suite against `ctx.tools`, lazily mounts a Web GUI API
 * (status/control endpoints + live screencast WebSocket) on `webServer`,
 * and owns one visible Chrome window per agent session through
 * {@link ChromeManager}. Every launch applies the configured extension
 * sources and extra Chrome flags, resolved at that moment so a config edit
 * takes effect on the next window. Everything disposes with the plugin fiber
 * — unloading the plugin closes every Chrome window it opened.
 *
 * Model experience: the tools add browser control to the model tool belt;
 * screenshots reach the model as image blocks when the attachment service
 * is mounted, otherwise as saved file paths.
 * @module dsh-plugin-chrome
 */
import type { Context } from '@deepseek-ai/cordis'
import { Config, resolveConfig } from './config.ts'
import type { Config as ConfigShape } from './config.ts'
import { resolveDataRoot } from './browser.ts'
import { LaunchConsent } from './consent.ts'
import { ChromeManager } from './manager.ts'
import { registerTools, type ToolDeps } from './tools.ts'
import { installApi } from './api.ts'

export const name = 'dsh-plugin-chrome'

/** Services required before this plugin mounts. */
export const inject = ['tools']

export { Config }
export type { ConfigShape }

/**
 * Plugin entry: register tools, Web API, and the session-Chrome manager.
 * @param ctx - plugin context (`tools` injected; `webServer`/`attachments`
 *   are optional services probed lazily).
 * @param rawConfig - cordis loader config (schema defaults already applied).
 */
export function apply(ctx: Context, rawConfig: ConfigShape): void {
  const config = resolveConfig(rawConfig)
  const dataRoot = resolveDataRoot(config.dataRoot)
  const manager = new ChromeManager(config, dataRoot, undefined, {
    info: (message) => { ctx.logger.info(message) },
    warn: (message) => { ctx.logger.warn(message) },
  })
  // One consent record for the whole plugin instance: it holds the sessions
  // whose user already approved launching a window (see ./consent.ts).
  const consent = new LaunchConsent()
  ctx.effect(() => () => manager.dispose(), 'dsh-plugin-chrome: chrome manager')
  ctx.on('agent/disposed', ({ agent }) => {
    const id = agent.session.id
    consent.revoke(id)
    return manager.close(id)
  })

  // Optional attachment service (image blocks for the model). Probed per
  // call through ctx.get so tool registration never waits on a service
  // that headless surfaces do not mount.
  const deps: ToolDeps = {
    manager,
    config,
    consent,
    attachImage: async (data, mediaType) => {
      const attachments = ctx.get('attachments')
      if (attachments === undefined) throw new Error('attachment service unavailable')
      return attachments.saveImage({ data, mediaType })
    },
  }

  ctx.effect(() => registerTools(ctx, deps), 'dsh-plugin-chrome: tools')

  // WebServer 统一认证 HTTP 和 WebSocket 请求. 服务重载时重新注册路由.
  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(() => installApi(webCtx, manager), 'dsh-plugin-chrome: web api')
  })

}
