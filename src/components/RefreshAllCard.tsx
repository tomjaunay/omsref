'use client'
import { useRef, useState } from 'react'
import {
  BUCKET_RE, parseGentuCSV, periodEndIndex, periodKeyFromIndex, periodLabel, periodMonths, periodRange,
  sortPeriods, fmt$,
} from '@/lib/data'

// Refresh all periods: drop one Gentu "Referrer Details" CSV per 3-month period and replace everything
// in omsref in a single database transaction (the previous data is backed up inside the import log).
// The end month of each period is read from the file name when it contains the date range, e.g.
// referral_2026-09-01_2026-11-30.csv -> 2026-11. It can be edited before saving.

interface Item { id: number; name: string; csv: string; key: string; fromName: boolean; spanOk: boolean }

function keyFromName(name: string): { key: string; spanOk: boolean } | null {
  const m = name.match(/(\d{4})-(\d{2})-(\d{2}).{1,3}(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return null
  const key = `${m[4]}-${m[5]}`
  const r = periodRange(key)
  return { key, spanOk: !!r && r.start === `${m[1]}-${m[2]}-${m[3]}` && r.end === `${m[4]}-${m[5]}-${m[6]}` }
}

export default function RefreshAllCard({ practiceId, onSuccess }: { practiceId?: string; onSuccess: () => void }) {
  const [items, setItems] = useState<Item[]>([])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const ref = useRef<HTMLInputElement>(null)

  async function addFiles(files: FileList | File[]) {
    const next: Item[] = []
    for (const f of Array.from(files)) {
      const k = keyFromName(f.name)
      next.push({ id: Math.random(), name: f.name, csv: await f.text(), key: k?.key ?? '', fromName: !!k, spanOk: k?.spanOk ?? true })
    }
    setItems(prev => [...prev, ...next]); setMsg(null)
  }

  const rows = items.map(it => ({ it, parsed: parseGentuCSV(it.csv) }))
  const keys = rows.map(r => r.it.key)
  const dup = (k: string) => k !== '' && keys.filter(x => x === k).length > 1
  const sortedKeys = sortPeriods(keys.filter(k => BUCKET_RE.test(k)))
  const newest = sortedKeys[sortedKeys.length - 1] ?? ''
  const issues: string[] = []
  rows.forEach(({ it, parsed }) => {
    if (!BUCKET_RE.test(it.key)) issues.push(`${it.name}: set the end month (YYYY-MM)`)
    if (!parsed) issues.push(`${it.name}: not a Referrer Details export`)
    if (dup(it.key)) issues.push(`${it.key} appears more than once`)
    if (!it.spanOk) issues.push(`${it.name}: dates are not a 3-month span ending ${it.key}`)
  })
  for (let i = 1; i < sortedKeys.length; i++) {
    if ((periodEndIndex(sortedKeys[i])! - periodEndIndex(sortedKeys[i - 1])!) !== 3)
      issues.push(`Gap between ${periodMonths(sortedKeys[i - 1])} and ${periodMonths(sortedKeys[i])}: periods should be consecutive 3-month blocks`)
  }
  const ready = items.length > 0 && issues.length === 0

  async function replaceAll() {
    if (!ready) return
    setBusy(true); setMsg(null)
    try {
      const res = await fetch('/api/replace-periods', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ practiceId, periods: items.map(i => ({ period: i.key, csvText: i.csv })) }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error ?? `Failed (${res.status})`)
      setMsg({ type: 'success', text: `Replaced everything: ${d.periods} periods, ${d.rows} referrer rows. Previous data (${d.replaced} periods) saved to the import log.` })
      setItems([]); if (ref.current) ref.current.value = ''
      onSuccess()
    } catch (e) { setMsg({ type: 'error', text: (e as Error).message }) }
    setBusy(false)
  }

  const th: React.CSSProperties = { textAlign: 'right', padding: '4px 6px', color: 'var(--muted)', fontWeight: 500, fontSize: 11 }
  const td: React.CSSProperties = { padding: '4px 6px', textAlign: 'right' }
  return (
    <div style={{ border: '1px solid var(--border)', borderRadius: 10, padding: 16, marginBottom: 20, background: 'var(--surface)' }}>
      <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 4 }}>Refresh all periods</div>
      <div style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.6, marginBottom: 12 }}>
        Drop the Gentu Referrer Details CSVs, one per 3-month period (named like <code>referral_2026-09-01_2026-11-30.csv</code>).
        Saving <strong>deletes all existing referral data for this practice</strong> and replaces it with these periods in one step.
        Google reviews, promo events and other data are not touched.
      </div>
      <div
        onClick={() => ref.current?.click()}
        onDragOver={e => e.preventDefault()}
        onDrop={e => { e.preventDefault(); addFiles(e.dataTransfer.files) }}
        style={{ border: '2px dashed var(--border)', borderRadius: 10, padding: 18, textAlign: 'center', cursor: 'pointer', fontSize: 13, color: 'var(--muted)' }}>
        Drop CSVs here or click to browse
      </div>
      <input ref={ref} type="file" accept=".csv" multiple style={{ display: 'none' }} onChange={e => e.target.files && addFiles(e.target.files)} />

      {items.length > 0 && (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, marginTop: 12 }}>
          <thead><tr>
            <th style={{ ...th, textAlign: 'left' }}>End month</th><th style={th}>Label</th><th style={th}>Referrers</th><th style={th}>Referrals</th><th style={th}>Income</th><th />
          </tr></thead>
          <tbody>
            {rows.map(({ it, parsed }) => {
              const refs = parsed?.reduce((s, r) => s + r.referrals, 0) ?? 0
              const inc = parsed?.reduce((s, r) => s + r.income, 0) ?? 0
              return (
                <tr key={it.id} title={it.name}>
                  <td style={{ ...td, textAlign: 'left' }}>
                    <input value={it.key} placeholder="YYYY-MM"
                      onChange={e => setItems(p => p.map(x => x.id === it.id ? { ...x, key: e.target.value.trim(), spanOk: true } : x))}
                      style={{ width: 80, fontFamily: 'var(--font-mono)', fontSize: 12, padding: '2px 6px', border: '1px solid var(--border)', borderRadius: 5, background: 'var(--surface)', color: 'var(--text)' }} />
                  </td>
                  <td style={td}>{BUCKET_RE.test(it.key) && newest ? periodLabel(it.key, newest) : '—'}</td>
                  <td style={td}>{parsed ? parsed.length : '—'}</td>
                  <td style={td}>{parsed ? refs : '—'}</td>
                  <td style={td}>{parsed ? fmt$(inc) : '—'}</td>
                  <td style={td}><button onClick={() => setItems(p => p.filter(x => x.id !== it.id))} style={{ border: 'none', background: 'transparent', color: 'var(--muted)', cursor: 'pointer' }}>✕</button></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
      {issues.length > 0 && <div style={{ fontSize: 12, color: 'var(--red)', marginTop: 8, lineHeight: 1.5 }}>{[...new Set(issues)].map(i => <div key={i}>{i}</div>)}</div>}
      {items.length > 0 && (
        <button onClick={replaceAll} disabled={!ready || busy}
          style={{ marginTop: 12, width: '100%', padding: 10, fontSize: 14, fontWeight: 600, borderRadius: 8, border: 'none', cursor: ready && !busy ? 'pointer' : 'not-allowed', background: ready && !busy ? 'var(--accent)' : 'var(--border)', color: ready && !busy ? '#fff' : 'var(--muted)' }}>
          {busy ? 'Replacing…' : `Replace all referral data with ${items.length} period${items.length !== 1 ? 's' : ''}`}
        </button>
      )}
      {msg && (
        <div style={{ marginTop: 12, padding: '10px 12px', borderRadius: 8, fontSize: 13, background: msg.type === 'success' ? 'var(--accent-l)' : 'var(--red-l)', color: msg.type === 'success' ? 'var(--accent-d)' : 'var(--red)' }}>{msg.text}</div>
      )}
    </div>
  )
}
