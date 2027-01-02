// dsh-plugin-autoupdater — Client half (1.3.0, text button + two-step flow).
// A plain text button "Update" in the sidebar foot. Click it to check all
// plugins; after checking, a result line appears with an "Install all" button.
// No popover, no checklist, no icon — just a text button and a clear two-step
// confirm, matching the user's request for a simple, clean control.
window.__ModuleLoader__.load({
  id: 'dsh-plugin-autoupdater',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useRef, useCallback } = React

    const API = '/api/plugin-updater'
    const STATUS_EVENT = 'dsh-plugin-autoupdater:status'
    function emitStatus(data) {
      try {
        window.dispatchEvent(new CustomEvent(STATUS_EVENT, {
          detail: {
            pending: Boolean(data?.pending),
            available: (Array.isArray(data?.available) ? data.available : []).map((x) => x?.name).filter(Boolean),
            incompatible: (Array.isArray(data?.incompatible) ? data.incompatible : []).map((x) => x?.name).filter(Boolean),
          },
        }))
      } catch { /* status event is best-effort */ }
    }
    const DICT = {
      zh: {
        badge: '更新',
        tipIdle: '点击检查插件更新',
        checking: '检查中…',
        found: (n) => n > 0 ? `发现 ${n} 个更新` : '已是最新',
        installAll: '全部安装', installing: '安装中…',
        result: (n) => n > 0 ? `已安装 ${n} 个 · 重启 DSH 生效` : '未安装',
        fail: '检查失败，请重试',
        section: '插件更新',
        desc: '两步式手动更新：点侧栏底部的「更新」先检查所有插件，检查完再点「全部安装」。不会后台自动更新。',
        mode: '更新模式', modeV: '手动 · 两步确认', interval: '检查间隔',
        notify: '更新后通知', exclude: '排除', restart: '安装后需重启 DSH 才加载新代码。',
        market: '市场索引源', marketV: (n) => n > 0 ? `${n} 个 · 已启用市场检查` : '未配置 · 仅查注册表',
        refresh: '刷新状态',
        historyTitle: '最近更新（最多 10 条）', historyEmpty: '暂无更新记录',
        updatedAt: (time) => `${time} 已更新`, noDesc: '暂无描述',
      },
      en: {
        badge: 'Update',
        tipIdle: 'Click to check for plugin updates',
        checking: 'Checking…',
        found: (n) => n > 0 ? `${n} updates found` : 'All up to date',
        installAll: 'Install all', installing: 'Installing…',
        result: (n) => n > 0 ? `Installed ${n} · restart DSH` : 'Nothing installed',
        fail: 'Check failed, retry',
        section: 'Plugin updates',
        desc: 'Two-step manual update: click "Update" in the sidebar foot to check all plugins, then click "Install all". No background installs.',
        mode: 'Update mode', modeV: 'Manual · two-step', interval: 'Check interval',
        notify: 'Notify after update', exclude: 'Exclusions', restart: 'Restart DSH to load installed code.',
        market: 'Market indexes', marketV: (n) => n > 0 ? `${n} · market checks on` : 'None · registry only',
        refresh: 'Refresh',
        historyTitle: 'Recent updates (last 10)', historyEmpty: 'No updates recorded yet',
        updatedAt: (time) => `Updated ${time}`, noDesc: 'No description',
      },
    }
    function lang() {
      try { return (navigator.language || 'en').toLowerCase().startsWith('zh') ? 'zh' : 'en' } catch { return 'en' }
    }
    function fmtTime(iso) {
      try {
        const d = new Date(iso)
        return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
      } catch { return '' }
    }
    async function call(action) {
      const res = await fetch(API, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || data.success === false) throw new Error(data.error || `request failed (HTTP ${res.status})`)
      return data
    }

    function UpdateButton() {
      const t = DICT[lang()]
      const [phase, setPhase] = useState('idle') // idle | checking | checked | installing | done
      const [count, setCount] = useState(0)
      const [msg, setMsg] = useState('')
      const alive = useRef(true)
      useEffect(() => () => { alive.current = false }, [])

      // Step 1: check all plugins
      const check = useCallback(async () => {
        if (phase === 'checking' || phase === 'installing') return
        setPhase('checking'); setMsg('')
        try {
          const s = await call('scan')
          const n = s.count || 0
          if (!alive.current) return
          setCount(n); setPhase('checked'); setMsg(t.found(n))
          emitStatus(s)
        } catch (error) {
          if (alive.current) { setPhase('idle'); setMsg(`${t.fail}：${String(error?.message ?? error).slice(0, 120)}`) }
        }
      }, [phase, t])

      // Step 2: install all found updates
      const installAll = useCallback(async () => {
        if (phase !== 'checked') return
        setPhase('installing')
        try {
          const r = await call('apply-all')
          if (!alive.current) return
          setCount(0); setPhase('done'); setMsg(t.result((r.changed || []).length))
          emitStatus({ pending: false, available: [], incompatible: [] })
          setTimeout(() => { if (alive.current) { setPhase('idle'); setMsg('') } }, 5000)
        } catch (error) {
          if (alive.current) { setPhase('checked'); setMsg(`${t.fail}：${String(error?.message ?? error).slice(0, 120)}`) }
        }
      }, [phase, t])

      const btnStyle = {
        padding: '5px 11px', borderRadius: 7, border: 'none',
        background: phase === 'idle' ? 'transparent' : 'var(--dsw-alias-bg-layer-2, rgba(128,128,128,.12))',
        color: phase === 'idle' ? 'inherit' : 'var(--dsw-alias-brand-primary, #3370ff)',
        cursor: phase === 'checking' || phase === 'installing' ? 'default' : 'pointer',
        fontSize: 12, fontWeight: 600, lineHeight: 1.2,
        opacity: phase === 'checking' || phase === 'installing' ? 0.65 : 1,
        transition: 'background .15s ease',
      }
      const inner = phase === 'checking' ? t.checking
        : phase === 'installing' ? t.installing
        : t.badge

      return h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 6 } },
        h('button', {
          type: 'button', title: t.tipIdle, 'aria-label': t.badge,
          onClick: check, disabled: phase === 'checking' || phase === 'installing',
          style: btnStyle,
          onMouseEnter: (e) => { if (phase === 'idle') e.currentTarget.style.background = 'var(--dsw-alias-bg-layer-2, rgba(128,128,128,.12))' },
          onMouseLeave: (e) => { if (phase === 'idle') e.currentTarget.style.background = 'transparent' },
        }, inner),
        // After checking, show result + Install all button inline in the sidebar foot.
        phase === 'checked' || phase === 'done' ? h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 5 } },
          h('span', { style: { fontSize: 11, color: 'var(--dsw-alias-label-secondary, inherit)' } }, msg),
          phase === 'checked' && count > 0 ? h('button', {
            type: 'button', onClick: installAll,
            style: { padding: '5px 10px', borderRadius: 7, border: 'none', background: 'var(--dsw-alias-brand-primary, #3370ff)', color: '#fff', cursor: 'pointer', fontSize: 11, fontWeight: 700 },
          }, t.installAll) : null,
        ) : null,
        phase === 'idle' && msg ? h('span', { style: { fontSize: 11, color: 'var(--dsw-alias-label-secondary, inherit)' } }, msg) : null,
      )
    }

    function SettingsView() {
      const t = DICT[lang()]
      const [status, setStatus] = useState(null)
      const [history, setHistory] = useState([])
      const [busy, setBusy] = useState(false)
      const [msg, setMsg] = useState('')
      const load = useCallback(async () => {
        setBusy(true)
        try {
          const s = await call('status')
          setStatus(s)
          setHistory(Array.isArray(s?.history) ? s.history : [])
          setMsg('')
        }
        catch { setMsg(t.fail) }
        finally { setBusy(false) }
      }, [t])
      useEffect(() => { load() }, [load])
      const card = { border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.28))', borderRadius: 12, padding: 18, marginBottom: 14, background: 'var(--dsw-alias-bg-layer-1, transparent)' }
      const row = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', gap: 12 }
      const key = { color: 'var(--dsw-alias-label-secondary, inherit)', fontSize: 13 }
      const val = { fontWeight: 600, fontSize: 13 }
      return h('div', { style: { maxWidth: 660 } },
        h('p', { style: { color: 'var(--dsw-alias-label-secondary, inherit)', lineHeight: 1.7, fontSize: 13, marginBottom: 18 } }, t.desc),
        h('div', { style: card },
          h('div', { style: row }, h('span', { style: key }, t.mode), h('span', { style: val }, t.modeV)),
          h('div', { style: row }, h('span', { style: key }, t.interval), h('span', { style: val }, (status?.intervalHours ?? 12) + ' h')),
          h('div', { style: row }, h('span', { style: key }, t.notify), h('span', { style: val }, status?.notify ? '✓' : '—')),
          h('div', { style: row }, h('span', { style: key }, t.exclude), h('span', { style: val }, Array.isArray(status?.exclude) ? status.exclude.join(', ') : 'dshmarket')),
          h('div', { style: row }, h('span', { style: key }, t.market), h('span', { style: val }, t.marketV(status?.marketIndexes ?? 0))),
        ),
        h('button', {
          type: 'button', onClick: load, disabled: busy,
          style: {
            padding: '8px 14px', borderRadius: 9, border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.28))',
            background: 'transparent', color: 'inherit', cursor: 'pointer', fontSize: 12,
          },
        }, busy ? t.checking : t.refresh),
        msg ? h('span', { style: { marginLeft: 10, fontSize: 12, color: 'var(--dsw-alias-label-secondary, inherit)' } }, msg) : null,
        h('p', { style: { marginTop: 14, fontSize: 11, color: 'var(--dsw-alias-label-secondary, inherit)' } }, t.restart),
        h('div', { style: card },
          h('div', { style: { fontWeight: 600, fontSize: 13, marginBottom: 10 } }, t.historyTitle),
          history.length === 0
            ? h('div', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary, inherit)' } }, t.historyEmpty)
            : h('div', null, history.map((item, i) => h('div', {
                key: (item?.name || '') + '@' + (item?.at || '') + '#' + i,
                style: { padding: '10px 0', borderTop: i === 0 ? 'none' : '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.28))' },
              },
                h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 } },
                  h('span', { style: { fontSize: 13, fontWeight: 600 } }, item?.title || item?.name || '—'),
                  h('span', { style: { fontSize: 12, color: 'var(--dsw-alias-brand-primary, #3370ff)', whiteSpace: 'nowrap' } }, t.updatedAt(fmtTime(item?.at))),
                ),
                h('div', { style: { marginTop: 3 } },
                  h('span', { style: { fontSize: 11, color: 'var(--dsw-alias-label-secondary, inherit)' } }, item?.name || '—'),
                  item?.from && item?.to
                    ? h('span', { style: { marginLeft: 8, fontSize: 11, color: 'var(--dsw-alias-label-secondary, inherit)' } }, `${item.from} → ${item.to}`)
                    : null,
                ),
                h('div', { style: { marginTop: 4, fontSize: 12, color: 'var(--dsw-alias-label-secondary, inherit)', lineHeight: 1.5 } }, item?.description || t.noDesc),
              ))),
        ),
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
          name: 'sidebar.footer.action', id: 'plugin-updater-button', order: 95,
          label: () => DICT[lang()].badge,
        }, UpdateButton))
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section', id: 'plugin-updater', order: 92,
          label: () => DICT[lang()].section,
        }, SettingsView))
        return () => {}
      },
    }
  },
})
