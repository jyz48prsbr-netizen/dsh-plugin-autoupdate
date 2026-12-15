// dsh-plugin-autoupdater — Client half (1.2.0, selective install + redesigned UI).
// 1) Sidebar-foot badge shows the available-update count at a glance.
// 2) Click opens a polished popover checklist of updatable plugins (name, from→to).
// 3) User ticks the ones they want and presses Confirm — only those are installed.
// 4) Settings section keeps the same clean card style with a refresh control.
window.__ModuleLoader__.load({
  id: 'dsh-plugin-autoupdater',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useRef, useCallback } = React

    const API = '/api/plugin-updater'
    const DICT = {
      zh: {
        badge: '插件更新',
        tip: (n) => n > 0 ? `${n} 个插件可更新 — 点击查看并选择` : '暂无更新 — 点击检查',
        checking: '检查中…', installing: '安装中…',
        none: '已是最新版本', loadFail: '检查失败，请重试',
        section: '插件更新',
        desc: '手动可控的插件更新：侧栏徽章显示可更新数量，点击后逐项勾选、确认后才安装。不会后台自动更新。',
        mode: '更新模式', modeV: '手动 · 逐项确认', interval: '后台检查间隔',
        intervalHint: '仅刷新徽章数字，不自动安装', notify: '更新后通知',
        exclude: '排除', restart: '安装后需重启 DSH 才加载新代码。',
        refresh: '刷新', refreshTip: '重新检查可用更新',
        listTitle: '可用更新', listHint: '勾选要安装的插件', selectAll: '全选', clear: '清空',
        confirm: '确认安装', cancel: '取消', noUpdate: '没有可更新的插件',
        result: (n) => n > 0 ? `已安装 ${n} 个，重启 DSH 生效` : '未安装任何插件',
        from: '当前', to: '更新为',
      },
      en: {
        badge: 'Updates',
        tip: (n) => n > 0 ? `${n} plugin updates — click to review` : 'No updates — click to check',
        checking: 'Checking…', installing: 'Installing…',
        none: 'All up to date', loadFail: 'Check failed, retry',
        section: 'Plugin updates',
        desc: 'Manual, controlled updates: the sidebar badge shows how many plugins can be updated. Click to review, tick the ones you want, then confirm. No background installs.',
        mode: 'Update mode', modeV: 'Manual · confirm each', interval: 'Background scan interval',
        intervalHint: 'Only refreshes the badge; never installs', notify: 'Notify after update',
        exclude: 'Exclusions', restart: 'Restart DSH to load installed code.',
        refresh: 'Refresh', refreshTip: 'Re-check available updates',
        listTitle: 'Available updates', listHint: 'Tick the plugins to install', selectAll: 'All', clear: 'None',
        confirm: 'Install selected', cancel: 'Cancel', noUpdate: 'No updates available',
        result: (n) => n > 0 ? `Installed ${n} — restart DSH` : 'Nothing installed',
        from: 'Current', to: 'To',
      },
    }
    function lang() {
      try { return (navigator.language || 'en').toLowerCase().startsWith('zh') ? 'zh' : 'en' } catch { return 'en' }
    }
    async function call(action, extra) {
      const res = await fetch(API, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, ...(extra || {}) }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || data.success === false) throw new Error(data.error || 'request failed')
      return data
    }
    function fmtTime(iso) {
      if (!iso) return '—'
      try { return new Date(iso).toLocaleString() } catch { return String(iso) }
    }
    // Theme-agnostic colors via CSS vars with sane fallbacks.
    const C = {
      line: 'var(--dsh-line, #e2e8f0)', muted: 'var(--dsh-muted, #8b96a5)',
      surface: 'var(--dsh-surface, #fff)', text: 'var(--dsh-text, inherit)',
      accent: '#e6a23c', danger: '#e5484d', ok: '#2f9e6f',
    }

    function UpdatePopover({ onClose, onInstalled }) {
      const t = DICT[lang()]
      const [items, setItems] = useState([])
      const [selected, setSelected] = useState(new Set())
      const [phase, setPhase] = useState('loading') // loading | ready | installing | done
      const [msg, setMsg] = useState('')
      const alive = useRef(true)
      useEffect(() => {
        alive.current = true
        call('scan').then((s) => {
          if (!alive.current) return
          const list = Array.isArray(s.available) ? s.available : []
          setItems(list); setPhase('ready')
        }).catch(() => { if (alive.current) { setMsg(t.loadFail); setPhase('ready') } })
        return () => { alive.current = false }
      }, [t])
      const toggle = (name) => setSelected((prev) => {
        const next = new Set(prev)
        if (next.has(name)) next.delete(name); else next.add(name)
        return next
      })
      const confirm = useCallback(async () => {
        if (selected.size === 0) return
        setPhase('installing'); setMsg('')
        try {
          const r = await call('apply-selected', { names: Array.from(selected) })
          setMsg(t.result((r.changed || []).length)); setPhase('done')
          onInstalled && onInstalled()
        } catch { setMsg(t.loadFail); setPhase('ready') }
      }, [selected, t, onInstalled])

      const card = {
        position: 'absolute', top: 38, right: 0, width: 340, zIndex: 9999,
        background: C.surface, border: `1px solid ${C.line}`, borderRadius: 14,
        boxShadow: '0 12px 40px rgba(0,0,0,.22)', padding: 16, color: C.text,
      }
      const btnBase = { borderRadius: 8, cursor: 'pointer', fontWeight: 600, fontSize: 12, padding: '7px 12px' }
      return h('div', { style: card, onClick: (e) => e.stopPropagation() },
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 } },
          h('strong', { style: { fontSize: 14 } }, t.listTitle),
          h('button', { type: 'button', onClick: onClose, style: { ...btnBase, border: 'none', background: 'transparent', color: C.muted, fontSize: 16, padding: '0 4px' } }, '×'),
        ),
        h('p', { style: { margin: '0 0 12px', fontSize: 11, color: C.muted } }, t.listHint),
        phase === 'loading' ? h('div', { style: { textAlign: 'center', padding: 20, color: C.muted, fontSize: 12 } }, '◌ ' + t.checking) :
        items.length === 0 ? h('div', { style: { textAlign: 'center', padding: 20, color: C.muted, fontSize: 12 } }, '✓ ' + t.noUpdate) :
        h('div', { style: { maxHeight: 260, overflowY: 'auto', marginBottom: 12 } },
          items.map((it) => h('label', {
            key: it.name,
            style: { display: 'flex', alignItems: 'center', gap: 10, padding: '9px 8px', borderRadius: 9, cursor: 'pointer', background: selected.has(it.name) ? 'rgba(230,162,60,.12)' : 'transparent', border: `1px solid ${selected.has(it.name) ? C.accent : 'transparent'}`, marginBottom: 4 },
          },
            h('input', { type: 'checkbox', checked: selected.has(it.name), onChange: () => toggle(it.name), style: { cursor: 'pointer', accentColor: C.accent } }),
            h('div', { style: { flex: 1, minWidth: 0 } },
              h('div', { style: { fontSize: 12, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, it.name),
              h('div', { style: { fontSize: 10, color: C.muted, marginTop: 2 } }, `${it.from} → ${it.to}`),
            ),
          )),
        ),
        items.length > 0 ? h('div', { style: { display: 'flex', gap: 8, marginBottom: 10 } },
          h('button', { type: 'button', onClick: () => setSelected(new Set(items.map((i) => i.name))), style: { ...btnBase, border: `1px solid ${C.line}`, background: 'transparent', color: C.text } }, t.selectAll),
          h('button', { type: 'button', onClick: () => setSelected(new Set()), style: { ...btnBase, border: `1px solid ${C.line}`, background: 'transparent', color: C.text } }, t.clear),
        ) : null,
        h('div', { style: { display: 'flex', gap: 8, alignItems: 'center' } },
          h('button', {
            type: 'button', onClick: confirm, disabled: phase !== 'ready' || selected.size === 0,
            style: { ...btnBase, border: 'none', background: C.accent, color: '#1a1a1a', opacity: (phase !== 'ready' || selected.size === 0) ? 0.5 : 1 },
          }, phase === 'installing' ? '◌ ' + t.installing : `${t.confirm}${selected.size ? ' (' + selected.size + ')' : ''}`),
          h('button', { type: 'button', onClick: onClose, style: { ...btnBase, border: `1px solid ${C.line}`, background: 'transparent', color: C.text } }, t.cancel),
        ),
        msg ? h('div', { style: { marginTop: 10, fontSize: 11, color: C.ok } }, msg) : null,
      )
    }

    function BadgeButton() {
      const t = DICT[lang()]
      const [count, setCount] = useState(0)
      const [open, setOpen] = useState(false)
      const wrap = useRef(null)
      const alive = useRef(true)
      const refresh = useCallback(async () => {
        try { const s = await call('status'); if (alive.current) setCount(s.count || 0) } catch {}
      }, [])
      useEffect(() => {
        alive.current = true
        refresh()
        const id = setInterval(refresh, 60000)
        return () => { alive.current = false; clearInterval(id) }
      }, [refresh])
      useEffect(() => {
        if (!open) return
        const onDoc = (e) => { if (wrap.current && !wrap.current.contains(e.target)) setOpen(false) }
        document.addEventListener('mousedown', onDoc)
        return () => document.removeEventListener('mousedown', onDoc)
      }, [open])

      return h('div', { ref: wrap, style: { position: 'relative', display: 'inline-flex' } },
        h('button', {
          type: 'button', title: t.tip(count), 'aria-label': t.tip(count),
          onClick: () => setOpen((v) => !v),
          style: {
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            width: 30, height: 30, padding: 0, border: 'none', borderRadius: 8,
            background: 'transparent', color: count > 0 ? C.accent : 'inherit',
            cursor: 'pointer', fontSize: 16, lineHeight: 1,
            transition: 'transform .15s ease, background .15s ease',
          },
          onMouseEnter: (e) => { e.currentTarget.style.background = 'rgba(230,162,60,.12)' },
          onMouseLeave: (e) => { e.currentTarget.style.background = 'transparent' },
        }, '↻'),
        count > 0 ? h('span', {
          style: {
            position: 'absolute', top: -2, right: -2, minWidth: 16, height: 16,
            padding: '0 4px', borderRadius: 8, background: C.danger, color: '#fff',
            fontSize: 10, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center',
            boxShadow: '0 0 0 2px var(--dsh-bg, #fff)', pointerEvents: 'none',
          },
        }, count > 9 ? '9+' : String(count)) : null,
        open ? h(UpdatePopover, { onClose: () => setOpen(false), onInstalled: refresh }) : null,
      )
    }

    function SettingsView() {
      const t = DICT[lang()]
      const [status, setStatus] = useState(null)
      const [busy, setBusy] = useState(false)
      const [msg, setMsg] = useState('')
      const load = useCallback(async () => {
        setBusy(true)
        try { setStatus(await call('status')); setMsg('') }
        catch { setMsg(t.loadFail) }
        finally { setBusy(false) }
      }, [t])
      useEffect(() => { load() }, [load])
      const card = { border: `1px solid ${C.line}`, borderRadius: 12, padding: 18, marginBottom: 14, background: C.surface }
      const row = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', gap: 12 }
      const key = { color: C.muted, fontSize: 13 }
      const val = { fontWeight: 600, fontSize: 13 }
      const iconBtn = {
        display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px',
        borderRadius: 9, border: `1px solid ${C.line}`, background: C.surface, color: C.text,
        cursor: 'pointer', fontWeight: 600, fontSize: 12, transition: 'transform .15s, background .15s',
      }
      return h('div', { style: { maxWidth: 660 } },
        h('p', { style: { color: C.muted, lineHeight: 1.7, fontSize: 13, marginBottom: 18 } }, t.desc),
        h('div', { style: card },
          h('div', { style: row }, h('span', { style: key }, t.mode), h('span', { style: val }, t.modeV)),
          h('div', { style: row }, h('span', { style: key }, t.interval), h('span', { style: val }, (status?.intervalHours ?? 12) + ' h')),
          h('div', { style: { ...row, fontSize: 11, color: C.muted, paddingTop: 0 } }, h('span', {}, t.intervalHint)),
          h('div', { style: row }, h('span', { style: key }, t.notify), h('span', { style: val }, status?.notify ? '✓' : '—')),
          h('div', { style: row }, h('span', { style: key }, t.exclude), h('span', { style: val }, Array.isArray(status?.exclude) ? status.exclude.join(', ') : 'dshmarket')),
          h('div', { style: row }, h('span', { style: key }, t.interval), h('span', { style: val }, '—')),
        ),
        h('div', { style: { display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' } },
          h('button', {
            type: 'button', onClick: load, disabled: busy, title: t.refreshTip,
            style: { ...iconBtn, opacity: busy ? 0.6 : 1 },
            onMouseEnter: (e) => { e.currentTarget.style.background = 'rgba(230,162,60,.10)'; e.currentTarget.style.transform = busy ? '' : 'rotate(30deg)' },
            onMouseLeave: (e) => { e.currentTarget.style.background = C.surface; e.currentTarget.style.transform = '' },
          }, h('span', { style: { fontSize: 15, display: 'inline-block' } }, '↻'), busy ? t.checking : t.refresh),
          msg ? h('span', { style: { color: C.muted, fontSize: 12 } }, msg) : null,
        ),
        h('p', { style: { marginTop: 14, fontSize: 11, color: C.muted } }, t.restart),
      )
    }

    return {
      inject: ['slots'],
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
