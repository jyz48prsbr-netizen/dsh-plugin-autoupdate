/**
 * Host half: a manual, user-triggered in-place updater for profile plugins.
 *
 * No background installs: startup only SCANS and caches the available-update
 * count for the sidebar badge. The user clicks the text "Update" button to
 * check all plugins, then clicks "Install all" to install every detected
 * update through the official `pluginManager` service, which keeps
 * compatibility checks, the profile lock, and rollback the manager's job.
 *
 * A same-origin HTTP route (`/api/plugin-updater`) exposes scan/apply/status
 * to the Client half, mirroring the proven webServer + fetch pattern.
 */
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { execFile } from 'node:child_process'
import { dirname, join } from 'node:path'
import { homedir } from 'node:os'

export const name = 'plugin-autoupdate'
export const inject = ['pluginManager']

/** This bundle never updates itself: replacing its own package would unload it mid-run. */
const SELF = 'dsh-plugin-autoupdater'
const ROUTE = '/api/plugin-updater'

const DEFAULTS = {
  enabled: true,
  autoInstall: false,          // 1.1.0: manual by default; no surprise updates
  allowPrerelease: false,
  intervalHours: 12,           // background SCAN interval (never installs)
  initialDelaySeconds: 20,
  exclude: ['dshmarket'],      // market owns its own updates
  notify: true,
}

function profileDirectory() {
  return process.env.DSH_PROFILE_DIR ?? join(homedir(), '.dsh', 'profiles', 'desktop')
}
function statePath() {
  return join(profileDirectory(), '.plugin-autoupdate', 'status.json')
}
function logPath() {
  return join(profileDirectory(), '.plugin-autoupdate', 'log.ndjson')
}
function appendLog(record) {
  try {
    const path = logPath()
    mkdirSync(dirname(path), { recursive: true })
    appendFileSync(path, `${JSON.stringify({ at: new Date().toISOString(), ...record })}\n`)
  } catch { /* logging never changes the outcome */ }
}
function saveStatus(status) {
  try {
    const path = statePath()
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, JSON.stringify({ at: new Date().toISOString(), ...status }))
  } catch { /* status cache is best-effort */ }
}

/** Resolve a plugin's Chinese title and one-line description from its installed package. */
function pluginMeta(packageName) {
  const base = join(profileDirectory(), 'node_modules', String(packageName || ''))
  let title = ''
  let description = ''
  try {
    const locale = JSON.parse(readFileSync(join(base, 'locale', 'zh.json'), 'utf8'))
    title = String(locale?.meta?.title ?? '')
    description = String(locale?.meta?.description ?? '')
  } catch { /* this plugin has no Chinese locale */ }
  if (!description) {
    try {
      const pkg = JSON.parse(readFileSync(join(base, 'package.json'), 'utf8'))
      description = String(pkg?.description ?? '')
    } catch { /* package metadata unavailable */ }
  }
  return { title: title || String(packageName || ''), description }
}

/** Last 10 completed installs, newest first. The log stays complete; only the view rolls. */
function readHistory(limit = 10) {
  const records = []
  try {
    for (const line of readFileSync(logPath(), 'utf8').split('\n')) {
      if (!line.trim()) continue
      try {
        const r = JSON.parse(line)
        if (r?.event === 'apply' && (r.application === 'applied' || r.application === 'restart-required')) {
          records.push({ name: String(r.name ?? ''), from: r.from, to: r.to, at: String(r.at ?? '') })
        }
      } catch { /* skip a malformed line */ }
    }
  } catch { /* no log yet */ }
  records.sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0))
  return records.slice(0, limit).map((r) => ({ ...r, ...pluginMeta(r.name) }))
}

/** Numeric comparison of `x.y.z[-pre]`; a missing pre-release part sorts higher. */
function compareVersions(left, right) {
  const parse = (value) => {
    const [core, pre = ''] = String(value).split('+')[0].split('-', 2)
    return { core: core.split('.').map((p) => Number.parseInt(p, 10) || 0), pre }
  }
  const a = parse(left); const b = parse(right)
  for (let i = 0; i < 3; i += 1) {
    const d = (a.core[i] ?? 0) - (b.core[i] ?? 0)
    if (d !== 0) return d > 0 ? 1 : -1
  }
  if (a.pre === b.pre) return 0
  if (a.pre === '') return 1
  if (b.pre === '') return -1
  return a.pre > b.pre ? 1 : -1
}
function isPrerelease(version) {
  return String(version ?? '').includes('-')
}

/** Pick the version a market entry recommends, honouring the prerelease setting. */
function chooseMarketVersion(entry, options) {
  const versions = Array.isArray(entry?.versions) ? entry.versions : []
  const compatible = versions.filter((v) => v?.compatibility?.compatible === true)
  if (!compatible.length) return undefined
  let pick = compatible.find((v) => v.version === entry.defaultVersion)
  if (!pick) {
    const stable = compatible.filter((v) => !isPrerelease(v.version))
    const pool = options.allowPrerelease ? compatible : (stable.length ? stable : compatible)
    pick = pool.slice().sort((a, b) => compareVersions(b.version, a.version))[0]
  }
  return pick
}

/** Human-readable reason why a newer version cannot run on this DSH. */
function incompatibilityReason(details) {
  if (!details || typeof details !== 'object') return '不适配当前 DSH'
  const need = details.requirements?.dsh
  const current = details.runtimeVersion
  if (need && current) return `需要 DSH ${need}（当前 ${current}）`
  if (need) return `需要 DSH ${need}`
  return '不适配当前 DSH'
}

/** Build updateBundle options from a market version's install target. */
function marketInstallOptions(bundle, version) {
  const opts = {}
  const install = version?.install ?? {}
  if (typeof install.registry === 'string') opts.registry = install.registry
  // A Git-backed copy is updated by its pinned spec; a registry copy takes `version`.
  if (bundle?.update === 'git' && typeof install.spec === 'string') opts.spec = install.spec
  return opts
}
function notify(title, message) {
  if (process.platform !== 'darwin') return
  const quote = (t) => `"${String(t).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
  execFile('osascript', ['-e', `display notification ${quote(message)} with title ${quote(title)}`], () => {})
}

/** Read the Host connection service, or undefined on a DSH that does not expose one. */
function resolveConnection(ctx) {
  try {
    const candidate = typeof ctx.get === 'function'
      ? (ctx.get('connection', false) ?? ctx.get('connection'))
      : ctx.connection
    if (!candidate) return undefined
    return typeof candidate.admit === 'function' || typeof candidate.requestRejection === 'function'
      ? candidate
      : undefined
  } catch {
    return undefined
  }
}

/**
 * Read the optional DSH plugin-market Host service. It is mounted only when
 * the "custom plugin indexes" bundle is on, so it must never be a hard inject.
 * Returns undefined when absent, letting scan() fall back to registry-only.
 */
function resolvePluginMarket(ctx) {
  try {
    const candidate = typeof ctx.get === 'function'
      ? (ctx.get('pluginMarket', false) ?? ctx.pluginMarket)
      : ctx.pluginMarket
    if (!candidate || typeof candidate.listIndexes !== 'function') return undefined
    return candidate
  } catch {
    return undefined
  }
}

/**
 * Capture connection in a scope that injects connection.authentication.
 * `admit(request)` resolves its authentication provider through the calling
 * fiber, so reading connection from the outer plugin context is not enough.
 */
function captureConnection(ctx) {
  let captured
  try {
    if (typeof ctx.inject === 'function') {
      ctx.inject(['connection', 'connection.authentication'], (scoped) => {
        scoped.effect(() => {
          captured = resolveConnection(scoped)
          return () => { captured = undefined }
        }, 'dsh-plugin-autoupdater: connection trust')
      })
    }
  } catch { /* optional bridge; resolveConnection below is the fallback */ }
  return () => captured ?? resolveConnection(ctx)
}

/**
 * Fail-closed Host/Origin and credential admission for the updater route.
 * Current DSH exposes connection.admit(request) -> { peer } | { rejection };
 * older DSH exposes requestRejection(request) -> 401|403|undefined.
 * Returns true when the request was rejected and the response is already written.
 */
function rejectUntrusted(connection, req, res) {
  const deny = (status) => {
    res.writeHead(status, { 'cache-control': 'no-store' })
    res.end()
    return true
  }
  if (!connection) return deny(503)
  try {
    // Current DSH: admit(request) -> { peer } | { rejection: 401|403|503 }
    if (typeof connection.admit === 'function') {
      const admission = connection.admit(req)
      if (admission && typeof admission.rejection === 'number') return deny(admission.rejection)
      if (admission && admission.peer) return false
      return deny(403)
    }
    // Older DSH: requestRejection(request) -> 401|403|undefined
    const reject = connection.requestRejection
    if (typeof reject === 'function') {
      const r = reject.call(connection, req)
      if (r === undefined || r === null) return false
      if (r === 401 || r === 403 || r === 503) return deny(r)
      return deny(403)
    }
    // DSH <0.2.3 has no admission API: keep the legacy anonymous route behaviour.
    appendLog({ event: 'admission-unavailable', note: 'no admit/requestRejection on this DSH' })
    return false
  } catch (error) {
    appendLog({ event: 'admission-error', error: String(error?.message ?? error) })
    return deny(403)
  }
}

export function apply(ctx, config = {}) {
  const options = { ...DEFAULTS, ...config }
  const exclude = [...new Set([...DEFAULTS.exclude, ...(Array.isArray(options.exclude) ? options.exclude.map(String) : [])])]
  const connection = captureConnection(ctx)
  let running = false
  let cached = { count: 0, available: [], incompatible: [], pending: false, lastScan: null }

  try {
    const saved = JSON.parse(readFileSync(statePath(), 'utf8'))
    if (Array.isArray(saved.available)) cached = {
      count: saved.available.length,
      available: saved.available,
      incompatible: Array.isArray(saved.incompatible) ? saved.incompatible : [],
      pending: Boolean(saved.pending),
      lastScan: saved.at ?? null,
    }
  } catch { /* no cache yet */ }

  /**
   * Scan only: list compatible newer versions from two sources, without installing.
   *  1) npm registry via pluginManager.listVersions (original behaviour).
   *  2) configured DSH plugin indexes via pluginMarket.entry, covering both
   *     registry and Git-backed installs that the registry path cannot see.
   * Results are merged to one target per package, preferring the higher version.
   */
  async function scan() {
    const results = []
    const market = resolvePluginMarket(ctx)
    let marketIndexes = []
    try {
      marketIndexes = market ? (market.listIndexes() || []) : []
    } catch (error) {
      appendLog({ event: 'market-indexes-failed', error: String(error?.message ?? error) })
    }

    const bundles = await ctx.pluginManager.listBundles()
    const isCandidate = (b) =>
      b?.enabled === true && b.error === undefined
      && typeof b.version === 'string' && b.name !== SELF && !exclude.includes(b.name)

    // 1) Registry source (unchanged behaviour).
    const registryUpdateable = bundles.filter((b) => isCandidate(b) && b?.update === 'registry')
    for (const bundle of registryUpdateable) {
      try {
        const listing = await ctx.pluginManager.listVersions(bundle.name)
        if (listing?.status !== 'listed') { results.push({ name: bundle.name, skipped: 'no-versions' }); continue }
        const newer = listing.versions.filter((e) =>
          (options.allowPrerelease || e.prerelease !== true)
          && compareVersions(e.version, bundle.version) > 0)
        const candidate = newer.find((e) => e.incompatible === undefined)
        if (candidate) {
          results.push({ name: bundle.name, from: bundle.version, to: candidate.version, source: 'registry' })
        } else {
          const blocked = newer.find((e) => e.incompatible !== undefined)
          if (blocked) results.push({
            name: bundle.name, from: bundle.version, to: blocked.version,
            incompatible: true, reason: incompatibilityReason(blocked.incompatible), source: 'registry',
          })
        }
      } catch (error) {
        results.push({ name: bundle.name, skipped: 'failed', error: String(error?.message ?? error) })
      }
    }

    // 2) Market source: configured indexes (registry + Git-backed bundles).
    const usableIndexes = marketIndexes.filter((i) => typeof i?.url === 'string' && !i.error)
    if (market && usableIndexes.length) {
      const marketUpdateable = bundles.filter((b) =>
        isCandidate(b) && (b?.update === 'registry' || b?.update === 'git'))
      for (const bundle of marketUpdateable) {
        for (const index of usableIndexes) {
          try {
            const entry = await market.entry(index.url, bundle.name)
            if (!entry || entry?.installation?.status !== 'update-available') continue
            const version = chooseMarketVersion(entry, options)
            if (version && compareVersions(version.version, bundle.version) > 0) {
              results.push({
                name: bundle.name, from: bundle.version, to: version.version,
                source: 'market', index: index.url, ...marketInstallOptions(bundle, version),
              })
            } else {
              const blocked = (Array.isArray(entry.versions) ? entry.versions : [])
                .find((v) => v?.compatibility?.compatible === false && compareVersions(v.version, bundle.version) > 0)
              if (blocked) results.push({
                name: bundle.name, from: bundle.version, to: blocked.version,
                incompatible: true, reason: incompatibilityReason(blocked.compatibility),
                source: 'market', index: index.url,
              })
            }
            break // one market hit per bundle is enough
          } catch (error) {
            results.push({ name: bundle.name, skipped: 'market-failed', index: index.url, error: String(error?.message ?? error) })
          }
        }
      }
    }

    // 3) Merge: one target per package, preferring the higher version; keep skips for the log.
    //    A compatible target always wins over an incompatible one for the same package.
    const merged = new Map()
    const incompatible = new Map()
    const skipped = []
    for (const r of results) {
      if (r.skipped) { skipped.push(r); continue }
      if (r.incompatible) { if (!incompatible.has(r.name)) incompatible.set(r.name, r); continue }
      const prev = merged.get(r.name)
      if (!prev || compareVersions(r.to, prev.to) > 0) merged.set(r.name, r)
    }
    for (const name of merged.keys()) incompatible.delete(name)
    const available = [...merged.values()]
    cached = {
      count: available.length,
      available,
      incompatible: [...incompatible.values()],
      pending: true,
      lastScan: new Date().toISOString(),
      marketIndexes: marketIndexes.length,
    }
    saveStatus(cached)
    appendLog({ event: 'scan', found: available.length, incompatible: cached.incompatible.length, results: available, skipped })
    return cached
  }

  /** Apply: install ALL plugins found in the latest scan. */
  async function applyAll() {
    if (running) return { skipped: 'busy' }
    running = true
    const changed = []
    const failed = []
    try {
      // Only trust targets from the latest scan cache; never install an unscanned target.
      const targets = cached.available.slice()
      for (const item of targets) {
        try {
          const outcome = await ctx.pluginManager.updateBundle(item.name, item.to, {
            ...(item.registry ? { registry: item.registry } : {}),
            ...(item.spec ? { spec: item.spec } : {}),
          })
          const app = outcome?.result?.application
          if (app === 'applied' || app === 'restart-required') changed.push(`${item.name} ${item.from}→${item.to}`)
          else failed.push({ name: item.name, reason: app ?? 'unknown' })
          appendLog({ event: 'apply', name: item.name, from: item.from, to: item.to, source: item.source ?? 'registry', application: app })
        } catch (error) {
          failed.push({ name: item.name, reason: String(error?.message ?? error) })
          appendLog({ event: 'apply-failed', name: item.name, error: String(error?.message ?? error) })
        }
      }
      // Remove installed targets from the cache; keep the rest for the badge.
      const doneNames = new Set(targets.filter((t) => changed.some((c) => c.startsWith(t.name + ' '))).map((t) => t.name))
      cached = {
        count: cached.available.length - doneNames.size,
        available: cached.available.filter((item) => !doneNames.has(item.name)),
        incompatible: [],
        pending: false,
        lastScan: cached.lastScan, marketIndexes: cached.marketIndexes, lastApplied: changed,
      }
      saveStatus(cached)
      if (changed.length && options.notify) notify('DSH 插件已更新', `${changed.join('，')}；重启 DSH 后生效。`)
      return { ok: true, changed, failed }
    } finally { running = false }
  }

  if (options.enabled === false) {
    appendLog({ event: 'disabled' })
    return
  }

  // Background SCAN only (never installs). Keeps the badge fresh without surprise updates.
  const hours = Math.min(24 * 7, Math.max(1 / 60, Number(options.intervalHours) || DEFAULTS.intervalHours))
  const interval = Math.min(hours * 3_600_000, 2_147_000_000)
  const initialDelay = Math.max(5, Number(options.initialDelaySeconds) || DEFAULTS.initialDelaySeconds) * 1_000
  ctx.effect(() => {
    const first = setTimeout(() => void scan().catch((e) => appendLog({ event: 'scan-failed', error: String(e?.message ?? e) })), initialDelay)
    const repeat = setInterval(() => void scan().catch((e) => appendLog({ event: 'scan-failed', error: String(e?.message ?? e) })), interval)
    first.unref?.(); repeat.unref?.()
    return () => { clearTimeout(first); clearInterval(repeat) }
  })

  // Same-origin JSON route for the Client badge button.
  ctx.inject(['webServer'], (scope) => {
    if (!scope.webServer || typeof scope.webServer.register !== 'function') return
    try {
      scope.webServer.register({ kind: 'exact', path: ROUTE, auth: 'required', handler: (req, res) => {
        void (async () => {
          if (rejectUntrusted(connection(), req, res)) return
          if (req.method !== 'GET' && req.method !== 'POST') { res.writeHead(405, { allow: 'GET, POST' }); res.end(); return }
          let action = 'status'
          if (req.method === 'POST') {
            let raw = ''
            for await (const chunk of req) raw += chunk
            try { action = (JSON.parse(raw || '{}').action) || 'status' } catch { action = 'status' }
          }
          let payload
          if (action === 'apply-all') payload = await applyAll()
          else if (action === 'scan') payload = await scan()
          else payload = {
            ...cached,
            autoInstall: options.autoInstall,
            intervalHours: options.intervalHours,
            notify: options.notify,
            exclude,
            marketIndexes: cached.marketIndexes ?? 0,
            history: readHistory(),
          }
          res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
          res.end(JSON.stringify({ success: true, ...payload }))
        })().catch((error) => {
          appendLog({ event: 'route-failed', action, error: String(error?.message ?? error) })
          if (!res.headersSent) {
            res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' })
            res.end(JSON.stringify({ success: false, error: String(error?.message ?? error) }))
          } else res.destroy()
        })
      } })
    } catch { /* route already owned; badge stays on cached status */ }
  })

  appendLog({ event: 'armed', autoInstall: options.autoInstall, exclude, notify: options.notify, note: 'market-aware scan 1.5.0' })
}
