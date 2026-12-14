// dsh-plugin-autoupdater — Client half (1.1.0, manual-first).
// 1) A sidebar-foot badge button shows the number of available updates at a
//    glance; click it to scan + apply in one step (no background installs).
// 2) A dedicated settings section explains the manual mode and lets the user
//    tune scan interval / notifications. Status comes from the same-origin
//    /api/plugin-updater route owned by our Host half.
window.__ModuleLoader__.load({
  id: 'dsh-plugin-autoupdater',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useRef, useCallback } = React

    const API = '/api/plugin-updater'
    const NS = 'dsh-plugin-autoupdater'

    const DICT = {
      zh: {
        badge: '插件更新', badgeTip: (n) => n > 0 ? `有 ${n} 个插件可更新，点击检查并安装` : '插件均为最新，点击检查更新',
        checking: '正在检查并安装…', done: (n) => n > 0 ? `已更新 ${n} 个插件，重启 DSH 生效` : '已是最新',
        failed: '检查失败，稍后重试', section: '插件更新',
        secDesc: '插件更新改为手动模式：不再后台自动安装。侧栏底部的更新徽章会实时显示可用更新数量，点击即可检查并安装。',
        mode: '更新模式', modeVal: '手动（点击徽章执行）', interval: '后台检查间隔',
        intervalHint: '仅用于刷新徽章数字，不会自动安装', notify: '更新后系统通知',
        exclude: '排除列表', excludeVal: 'dshmarket（市场自更新）', restart: '安装后需重启 DSH 才加载新代码。',
        scan: '刷新状态', apply: '检查并安装', lastScan: '上次检查',
      },
      en: {
        badge: 'Updates', badgeTip: (n) => n > 0 ? `${n} plugin updates available — click to check & install` : 'Plugins up to date — click to check',
        checking: 'Checking & installing…', done: (n) => n > 0 ? `Updated ${n} plugins — restart DSH` : 'Up to date',
        failed: 'Check failed, retry later', section: 'Plugin updates',
        secDesc: 'Updates are manual now: no background installs. The sidebar badge shows how many updates are available; click it to check and install.',
        mode: 'Update mode', modeVal: 'Manual (click the badge)', interval: 'Background scan interval',
        intervalHint: 'Only refreshes the badge count; never installs', notify: 'Notify after update',
        exclude: 'Exclusions', excludeVal: 'dshmarket (self-updating)', restart: 'Restart DSH to load installed code.',
        scan: 'Refresh', apply: 'Check & install', lastScan: 'Last check',
      },
    }
    function lang() {
      try { return (navigator.language || 'en').toLowerCase().startsWith('zh') ? 'zh' : 'en' } catch { return 'en' }
    }
    async function call(action) {
      const res = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action }) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || data.success === false) throw new Error(data.error || 'request failed')
      return data
    }
    function fmtTime(iso) {
      if (!iso) return '—'
      try { return new Date(iso).toLocaleString() } catch { return String(iso) }
    }

    function BadgeButton() {
      const t = DICT[lang()]
      const [count, setCount] = useState(0)
      const [busy, setBusy] = useState(false)
      const [notice, setNotice] = useState('')
      const alive = useRef(true)
      useEffect(() => {
        alive.current = true
        const tick = async () => { try { const s = await call('status'); if (alive.current) setCount(s.count || 0) } catch {} }
        tick()
        const id = setInterval(tick, 60000)
        return () => { alive.current = false; clearInterval(id) }
      }, [])
      const onClick = useCallback(async () => {
        if (busy) return
        setBusy(true); setNotice('')
        try {
          const r = await call('apply')
          const n = (r.changed || []).length
          setNotice(t.done(n)); setCount(0)
        } catch { setNotice(t.failed) }
        finally { setBusy(false); setTimeout(() => setNotice(''), 4000) }
      }, [busy, t])
      return h('span', { style: { position: 'relative', display: 'inline-flex' } },
        h('button', {
          type: 'button', title: notice || t.badgeTip(count), 'aria-label': notice || t.badgeTip(count),
          onClick, disabled: busy,
          style: {
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            width: 30, height: 30, padding: 0, border: 'none', borderRadius: 8,
            background: 'transparent', color: count > 0 ? '#e6a23c' : 'inherit',
            cursor: 'pointer', opacity: busy ? 0.55 : 1, fontSize: 16, lineHeight: 1,
          },
        }, busy ? '◌' : '↻'),
        count > 0 ? h('span', {
          style: {
            position: 'absolute', top: -2, right: -2, minWidth: 16, height: 16,
            padding: '0 4px', borderRadius: 8, background: '#e5484d', color: '#fff',
            fontSize: 10, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center',
            boxShadow: '0 0 0 2px var(--dsh-bg, #fff)', pointerEvents: 'none',
          },
        }, count > 9 ? '9+' : String(count)) : null
      )
    }

    function SettingsView() {
      const t = DICT[lang()]
      const [status, setStatus] = useState(null)
      const [busy, setBusy] = useState(false)
      const [msg, setMsg] = useState('')
      const load = useCallback(async () => {
        try { setStatus(await call('status')) } catch { setMsg(t.failed) }
      }, [t])
      useEffect(() => { load() }, [load])
      const apply = useCallback(async () => {
        setBusy(true); setMsg('')
        try { const r = await call('apply'); setMsg(t.done((r.changed || []).length)); await load() }
        catch { setMsg(t.failed) } finally { setBusy(false) }
      }, [t, load])
      const card = { border: '1px solid var(--dsh-line, #e2e8f0)', borderRadius: 12, padding: 18, marginBottom: 14, background: 'var(--dsh-surface, transparent)' }
      const row = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', gap: 12 }
      const key = { color: 'var(--dsh-muted, #8b96a5)', fontSize: 13 }
      const val = { fontWeight: 600, fontSize: 13 }
      return h('div', { style: { maxWidth: 660 } },
        h('p', { style: { color: 'var(--dsh-muted, #8b96a5)', lineHeight: 1.7, fontSize: 13, marginBottom: 18 } }, t.secDesc),
        h('div', { style: card },
          h('div', { style: row }, h('span', { style: key }, t.mode), h('span', { style: val }, t.modeVal)),
          h('div', { style: row }, h('span', { style: key }, t.interval), h('span', { style: val }, (status?.intervalHours ?? 12) + ' h')),
          h('div', { style: { ...row, fontSize: 11, color: 'var(--dsh-muted, #8b96a5)', paddingTop: 0 } }, h('span', {}, t.intervalHint)),
          h('div', { style: row }, h('span', { style: key }, t.notify), h('span', { style: val }, status?.notify ? '✓' : '—')),
          h('div', { style: row }, h('span', { style: key }, t.exclude), h('span', { style: val }, t.excludeVal)),
          h('div', { style: row }, h('span', { style: key }, t.lastScan), h('span', { style: val }, fmtTime(status?.lastScan))),
        ),
        h('div', { style: { display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' } },
          h('button', { type: 'button', onClick: apply, disabled: busy, style: {
            padding: '9px 18px', borderRadius: 9, border: 'none', cursor: 'pointer',
            background: '#e6a23c', color: '#1a1a1a', fontWeight: 700,
          } }, busy ? t.checking : t.apply),
          h('button', { type: 'button', onClick: load, style: {
            padding: '9px 16px', borderRadius: 9, cursor: 'pointer',
            border: '1px solid var(--dsh-line, #e2e8f0)', background: 'transparent', color: 'inherit',
          } }, t.scan),
          msg ? h('span', { style: { color: 'var(--dsh-muted, #8b96a5)', fontSize: 12 } }, msg) : null,
        ),
        h('p', { style: { marginTop: 14, fontSize: 11, color: 'var(--dsh-muted, #8b96a5)' } }, t.restart)
      )
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
          name: 'sidebar.footer.action', id: 'plugin-updater-badge', order: 95,
          label: () => DICT[lang()].badge,
        }, BadgeButton))
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section', id: 'plugin-updater', order: 92,
          label: () => DICT[lang()].section,
        }, SettingsView))
        return () => {}
      },
    }
  },
})
