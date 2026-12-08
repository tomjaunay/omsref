// ── Types ──────────────────────────────────────────────────────────────────────

export interface RawRow {
  period: string
  referrer: string
  practice: string
  specialty: string
  suburb: string
  referrals: number
  income: number
}

export interface PracticePeriodData {
  refs: number
  inc: number
}

export interface PracticeRow {
  practice: string
  pd: Record<string, PracticePeriodData>
  totalRefs: number
  totalIncome: number
  totalComplex: number
  latestRefs: number
  latestIncome: number
  latestComplex: number
  signalRatio: number
}

export interface DentistRow {
  referrer: string
  practice: string
  specialty: string
  pd: Record<string, PracticePeriodData>
  totalRefs: number
  totalIncome: number
  totalComplex: number
  latestRefs: number
  latestIncome: number
  latestComplex: number
  quartersActive: number
  signalRatio: number
}

export type Metric = 'refs' | 'income' | 'complexity'
export type DashTab = 'practices' | 'dentists'
export type SortDir = 'desc' | 'asc'

// ── Sort option definitions ───────────────────────────────────────────────────

export interface SortOption {
  val: string
  label: string
}

export const PRAC_SORTS: SortOption[] = [
  { val: 'totalRefs',     label: 'Total referrals' },
  { val: 'totalIncome',   label: 'Total income' },
  { val: 'totalComplex',  label: 'Avg complexity ($/ref)' },
  { val: 'latestRefs',    label: 'Latest quarter — referrals' },
  { val: 'latestIncome',  label: 'Latest quarter — income' },
  { val: 'latestComplex', label: 'Latest quarter — complexity' },
  { val: 'signalRatio',   label: 'Signal strength' },
  { val: 'practice',      label: 'Practice name A–Z' },
]

export const DENT_SORTS: SortOption[] = [
  { val: 'totalRefs',     label: 'Total referrals' },
  { val: 'totalIncome',   label: 'Total income' },
  { val: 'totalComplex',  label: 'Avg complexity ($/ref)' },
  { val: 'latestRefs',    label: 'Latest quarter — referrals' },
  { val: 'latestIncome',  label: 'Latest quarter — income' },
  { val: 'latestComplex', label: 'Latest quarter — complexity' },
  { val: 'quartersActive', label: 'Consistency (quarters active)' },
  { val: 'signalRatio',   label: 'Signal strength' },
  { val: 'referrer',      label: 'Dentist name A–Z' },
]

// ── Helpers ───────────────────────────────────────────────────────────────────

export const fmt$ = (v: number) => '$' + Math.round(v).toLocaleString()
export const fmtK = (v: number) =>
  v >= 1000 ? '$' + (v / 1000).toFixed(0) + 'k' : '$' + Math.round(v)
export const complexity = (refs: number, inc: number) =>
  refs > 0 ? Math.round(inc / refs) : 0

// ── Rolling 3-month periods ──────────────────────────────────────────────────
// A period is the 3 months ending in the month named by its key: '2026-11' = Sep–Nov 2026.
// Labels shown to users are relative to the newest stored period: Current, Q-1, Q-2 ...
// Legacy calendar-quarter keys ('2026Q3') are still read: they map to the quarter's last month.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export const BUCKET_RE = /^\d{4}-(0[1-9]|1[0-2])$/

/** Absolute month index (year*12 + month0) of a period's end month, or null if unrecognised. */
export function periodEndIndex(key: string): number | null {
  let m = key.match(/^(\d{4})-(0[1-9]|1[0-2])$/)
  if (m) return parseInt(m[1]) * 12 + parseInt(m[2]) - 1
  m = key.match(/^(\d{4})Q([1-4])$/)
  if (m) return parseInt(m[1]) * 12 + parseInt(m[2]) * 3 - 1
  return null
}

export function periodKeyFromIndex(idx: number): string {
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`
}

/** Normalise any stored period key to the rolling 'YYYY-MM' form (legacy quarters become their last month). */
export function normalisePeriod(key: string): string {
  const i = periodEndIndex(key)
  return i === null ? key : periodKeyFromIndex(i)
}

/** The 3-month period n steps (of 3 months) after `key`; negative n goes back. */
export function addPeriods(key: string, n: number): string {
  const i = periodEndIndex(key)
  return i === null ? key : periodKeyFromIndex(i + n * 3)
}

/** Newest complete rolling period as of `now`: the 3 months ending last month. */
export function latestCompletePeriod(now = new Date()): string {
  return periodKeyFromIndex(now.getFullYear() * 12 + now.getMonth() - 1)
}

export function periodRange(key: string): { start: string; end: string } | null {
  const e = periodEndIndex(key)
  if (e === null) return null
  const s = e - 2
  const ey = Math.floor(e / 12), em = e % 12
  const lastDay = new Date(Date.UTC(ey, em + 1, 0)).getUTCDate()
  const iso = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  return { start: iso(Math.floor(s / 12), s % 12, 1), end: iso(ey, em, lastDay) }
}

/** e.g. 'Sep–Nov 2026' (or 'Nov 2025–Jan 2026' across a year end). */
export function periodMonths(key: string): string {
  const e = periodEndIndex(key)
  if (e === null) return key
  const s = e - 2
  const sy = Math.floor(s / 12), ey = Math.floor(e / 12)
  return sy === ey
    ? `${MONTHS[s % 12]}–${MONTHS[e % 12]} ${ey}`
    : `${MONTHS[s % 12]} ${sy}–${MONTHS[e % 12]} ${ey}`
}

/** Relative label against the newest period: 'Current', 'Q-1', 'Q-2' ... Falls back to the key. */
export function periodLabel(key: string, latestKey: string): string {
  const a = periodEndIndex(key), b = periodEndIndex(latestKey)
  if (a === null || b === null) return key
  const d = (b - a) / 3
  if (!Number.isInteger(d) || d < 0) return periodMonths(key)
  return d === 0 ? 'Current' : `Q-${d}`
}

/** The stored-grid period containing `isoDate`, using `anchorKey` to fix the 3-month grid. */
export function periodOfDate(isoDate: string, anchorKey: string): string {
  const d = new Date(isoDate)
  const m = d.getFullYear() * 12 + d.getMonth()
  const a = periodEndIndex(anchorKey) ?? m
  const off = (((a - m) % 3) + 3) % 3 // months from m up to the end month of its bucket
  return periodKeyFromIndex(m + off)
}

export function sortPeriods(arr: string[]): string[] {
  return [...arr].sort((a, b) => (periodEndIndex(a) ?? 0) - (periodEndIndex(b) ?? 0))
}

export function metricVal(metric: Metric, refs: number, inc: number): number {
  if (metric === 'refs') return refs
  if (metric === 'income') return inc
  return complexity(refs, inc)
}

export function metricFmt(metric: Metric, v: number): string {
  if (v === 0) return '—'
  if (metric === 'refs') return String(v)
  if (metric === 'income') return fmtK(v)
  return fmt$(v)
}

export function metricLabel(metric: Metric): string {
  if (metric === 'refs') return 'Referrals'
  if (metric === 'income') return 'Income'
  return '$/ref'
}

// ── Statistical helpers ───────────────────────────────────────────────────────

export interface TrendStats {
  latestVsMedian: number
  cv: number
  cvLabel: 'stable' | 'variable' | 'erratic' | 'insufficient'
  hasEnoughData: boolean
  median: number
  latest: number
  signalRatio: number
}

function median(vals: number[]): number {
  if (vals.length === 0) return 0
  const sorted = [...vals].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 !== 0
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2
}

function stddev(vals: number[], mean: number): number {
  if (vals.length < 2) return 0
  const variance = vals.reduce((s, v) => s + Math.pow(v - mean, 2), 0) / vals.length
  return Math.sqrt(variance)
}

export function calcTrendStats(vals: number[]): TrendStats {
  const active = vals.filter(v => v > 0)

  if (active.length < 4) {
    return {
      latestVsMedian: 0, cv: 0,
      cvLabel: 'insufficient', hasEnoughData: false,
      median: 0, latest: active[active.length - 1] ?? 0,
      signalRatio: 0,
    }
  }

  const latest = active[active.length - 1]
  const previous = active.slice(0, -1)
  const med = median(previous)
  const latestVsMedian = med > 0 ? ((latest - med) / med) * 100 : 0

  const mean = active.reduce((s, v) => s + v, 0) / active.length
  const cv = mean > 0 ? (stddev(active, mean) / mean) * 100 : 0
  const cvLabel: TrendStats['cvLabel'] =
    cv < 30 ? 'stable' : cv < 50 ? 'variable' : 'erratic'

  const signalRatio = cv > 0
    ? Math.round((Math.abs(latestVsMedian) / cv) * 100) / 100
    : 0

  return {
    latestVsMedian: Math.round(latestVsMedian),
    cv: Math.round(cv),
    cvLabel,
    hasEnoughData: true,
    median: Math.round(med * 10) / 10,
    latest,
    signalRatio,
  }
}

// ── Trend bands ───────────────────────────────────────────────────────────────

export interface TrendBand {
  min: number; max: number
  stroke: string; pillClass: string; label: string; swatch: string
}

export const TREND_BANDS: TrendBand[] = [
  { min: 20,        max: Infinity, stroke: '#1a7a35', pillClass: 'pill-up2',  label: 'Strong up',   swatch: '#1a7a35' },
  { min: 5,         max: 20,       stroke: '#6aaa6a', pillClass: 'pill-up1',  label: 'Mild up',     swatch: '#6aaa6a' },
  { min: -5,        max: 5,        stroke: '#c89a00', pillClass: 'pill-flat', label: 'Flat',        swatch: '#c89a00' },
  { min: -20,       max: -5,       stroke: '#d4732a', pillClass: 'pill-dn1',  label: 'Mild down',   swatch: '#d4732a' },
  { min: -Infinity, max: -20,      stroke: '#b33030', pillClass: 'pill-dn2',  label: 'Strong down', swatch: '#b33030' },
]

export function getTrendBand(vals: number[]): TrendBand {
  const active = vals.filter(v => v > 0)
  if (active.length < 4) return TREND_BANDS[2]
  const stats = calcTrendStats(vals)
  const pct = stats.latestVsMedian
  return TREND_BANDS.find(b => pct >= b.min && pct < b.max) ?? TREND_BANDS[4]
}

// ── Aggregation ───────────────────────────────────────────────────────────────

export function buildPracticeTable(
  db: Record<string, RawRow[]>,
  periods: string[],
  sortKey: string,
  sortDir: SortDir
): PracticeRow[] {
  const m: Record<string, Record<string, PracticePeriodData>> = {}
  for (const p of periods) {
    for (const r of db[p] ?? []) {
      if (!r.referrals) continue
      if (!m[r.practice]) m[r.practice] = {}
      if (!m[r.practice][p]) m[r.practice][p] = { refs: 0, inc: 0 }
      m[r.practice][p].refs += r.referrals
      m[r.practice][p].inc += r.income
    }
  }
  const lp = periods[periods.length - 1]
  const rows: PracticeRow[] = Object.entries(m).map(([practice, pd]) => {
    let tr = 0, ti = 0
    for (const p of periods) { tr += pd[p]?.refs ?? 0; ti += pd[p]?.inc ?? 0 }
    const lr = pd[lp]?.refs ?? 0
    const li = pd[lp]?.inc ?? 0
    const refVals = periods.map(p => pd[p]?.refs ?? 0)
    const stats = calcTrendStats(refVals)
    return {
      practice, pd,
      totalRefs: tr, totalIncome: Math.round(ti * 100) / 100,
      totalComplex: complexity(tr, ti),
      latestRefs: lr, latestIncome: li, latestComplex: complexity(lr, li),
      signalRatio: stats.signalRatio,
    }
  })
  return applySortDir(rows, sortKey, sortDir, 'practice')
}

export function buildDentistTable(
  db: Record<string, RawRow[]>,
  periods: string[],
  sortKey: string,
  sortDir: SortDir
): DentistRow[] {
  const m: Record<string, DentistRow> = {}
  for (const p of periods) {
    for (const r of db[p] ?? []) {
      if (!r.referrals) continue
      const key = `${r.referrer}||${r.practice}`
      if (!m[key]) m[key] = {
        referrer: r.referrer, practice: r.practice, specialty: r.specialty,
        pd: {}, totalRefs: 0, totalIncome: 0, totalComplex: 0,
        latestRefs: 0, latestIncome: 0, latestComplex: 0,
        quartersActive: 0, signalRatio: 0,
      }
      if (!m[key].pd[p]) m[key].pd[p] = { refs: 0, inc: 0 }
      m[key].pd[p].refs += r.referrals
      m[key].pd[p].inc += r.income
    }
  }
  const lp = periods[periods.length - 1]
  const rows = Object.values(m).map(d => {
    let tr = 0, ti = 0, qa = 0
    for (const p of periods) {
      const v = d.pd[p]?.refs ?? 0
      tr += v; ti += d.pd[p]?.inc ?? 0
      if (v > 0) qa++
    }
    const lr = d.pd[lp]?.refs ?? 0
    const li = d.pd[lp]?.inc ?? 0
    const refVals = periods.map(p => d.pd[p]?.refs ?? 0)
    const stats = calcTrendStats(refVals)
    return {
      ...d,
      totalRefs: tr, totalIncome: Math.round(ti * 100) / 100,
      totalComplex: complexity(tr, ti),
      latestRefs: lr, latestIncome: li, latestComplex: complexity(lr, li),
      quartersActive: qa,
      signalRatio: stats.signalRatio,
    }
  })
  return applySortDir(rows, sortKey, sortDir, 'referrer')
}

function applySortDir<T extends object>(
  rows: T[],
  key: string,
  dir: SortDir,
  nameKey: string
): T[] {
  const mul = dir === 'desc' ? -1 : 1
  return [...rows].sort((a, b) => {
    const av = (a as Record<string, unknown>)[key]
    const bv = (b as Record<string, unknown>)[key]
    if (typeof av === 'string' && typeof bv === 'string') {
      return mul * av.localeCompare(bv)
    }
    const diff = (Number(bv) - Number(av)) * mul
    if (diff !== 0) return diff
    const an = (a as Record<string, unknown>)[nameKey]
    const bn = (b as Record<string, unknown>)[nameKey]
    return String(an).localeCompare(String(bn))
  })
}

// ── Claude context builder ────────────────────────────────────────────────────

export function buildClaudeContext(
  db: Record<string, RawRow[]>,
  periods: string[]
): string {
  if (periods.length === 0) return 'No referral data available yet.'

  let txt = `You are an analyst assistant for an Oral & Maxillofacial Surgery (OMFS) specialist practice in Sydney, Australia run by Dr Thomas Jaunay. You have been provided the COMPLETE referral dataset below — do not invent or estimate any figures, only use the data provided.\n\n`
  txt += `AVAILABLE PERIODS (rolling 3-month blocks, each keyed by its END month YYYY-MM, e.g. 2026-11 = Sep-Nov 2026; the newest is "Current"): ${periods.join(', ')}\n\nQUARTERLY SUMMARY:\n`

  for (const p of periods) {
    const rows = db[p] ?? []
    const refs = rows.reduce((s, r) => s + r.referrals, 0)
    const inc = rows.reduce((s, r) => s + r.income, 0)
    txt += `${p}: ${refs} referrals, $${Math.round(inc).toLocaleString()} income, avg $${complexity(refs, inc)}/ref, ${rows.length} active referrers\n`
  }

  const dentMap: Record<string, {
    practice: string; specialty: string
    totalRefs: number; totalIncome: number
    byPeriod: Record<string, number>; incByPeriod: Record<string, number>
  }> = {}

  for (const p of periods) {
    for (const r of db[p] ?? []) {
      if (!r.referrals) continue
      const key = `${r.referrer}||${r.practice}`
      if (!dentMap[key]) {
        dentMap[key] = {
          practice: r.practice, specialty: r.specialty,
          totalRefs: 0, totalIncome: 0, byPeriod: {}, incByPeriod: {},
        }
      }
      dentMap[key].totalRefs += r.referrals
      dentMap[key].totalIncome += r.income
      dentMap[key].byPeriod[p] = (dentMap[key].byPeriod[p] ?? 0) + r.referrals
      dentMap[key].incByPeriod[p] = (dentMap[key].incByPeriod[p] ?? 0) + r.income
    }
  }

  const allDents = Object.entries(dentMap)
    .map(([key, d]) => ({ referrer: key.split('||')[0], ...d }))
    .sort((a, b) => b.totalRefs - a.totalRefs)

  txt += `\nCOMPLETE REFERRER LIST (${allDents.length} referrers, sorted by total referrals; per-period figures are referrals/income):\n`
  for (const d of allDents) {
    const byQ = periods.map(p => `${p}:${d.byPeriod[p] ?? 0}/$${Math.round(d.incByPeriod[p] ?? 0)}`).join(' ')
    txt += `${d.referrer} (${d.practice}): ${d.totalRefs} refs, $${Math.round(d.totalIncome).toLocaleString()} income, avg $${complexity(d.totalRefs, d.totalIncome)}/ref | ${byQ}\n`
  }

  const pracMap: Record<string, { totalRefs: number; totalIncome: number; inc: Record<string, number> }> = {}
  for (const p of periods) {
    for (const r of db[p] ?? []) {
      if (!r.referrals) continue
      if (!pracMap[r.practice]) pracMap[r.practice] = { totalRefs: 0, totalIncome: 0, inc: {} }
      pracMap[r.practice].totalRefs += r.referrals
      pracMap[r.practice].totalIncome += r.income
      pracMap[r.practice].inc[p] = (pracMap[r.practice].inc[p] ?? 0) + r.income
    }
  }

  const allPracs = Object.entries(pracMap)
    .map(([practice, d]) => ({ practice, ...d }))
    .sort((a, b) => b.totalRefs - a.totalRefs)

  txt += `\nCOMPLETE PRACTICE LIST (${allPracs.length} practices):\n`
  for (const p of allPracs) {
    txt += `${p.practice}: ${p.totalRefs} refs, $${Math.round(p.totalIncome).toLocaleString()} income, avg $${complexity(p.totalRefs, p.totalIncome)}/ref | income by period: ${periods.map(q => `${q}:$${Math.round(p.inc[q] ?? 0)}`).join(' ')}\n`
  }

  txt += `\nIMPORTANT: Only answer using the data above. Never invent referrer names or figures not present in this dataset.`

  return txt
}
// ── CSV parser ────────────────────────────────────────────────────────────────

export function parseGentuCSV(text: string): Omit<RawRow, 'period'>[] | null {
  const lines = text.trim().split(/\r?\n/)
  if (lines.length < 2) return null
  const headers = lines[0].split(',').map(h => h.trim().replace(/^"|"$/g, ''))
  const rows: Omit<RawRow, 'period'>[] = []
  for (let i = 1; i < lines.length; i++) {
    const cells: string[] = []
    let cur = '', inQ = false
    for (const ch of lines[i]) {
      if (ch === '"') inQ = !inQ
      else if (ch === ',' && !inQ) { cells.push(cur.trim()); cur = '' }
      else cur += ch
    }
    cells.push(cur.trim())
    const obj: Record<string, string> = {}
    headers.forEach((h, idx) => (obj[h] = cells[idx] ?? ''))
    if (!obj['Referrer'] || !obj['Referrals']) continue
    const income = parseFloat((obj['Income Generated'] ?? '0').replace(/[$,]/g, '')) || 0
    const referrals = parseInt(obj['Referrals']) || 0
    if (!referrals) continue
    rows.push({
      referrer: obj['Referrer'].trim(),
      practice: (obj['Practice'] ?? '').trim(),
      specialty: (obj['Specialty'] ?? 'Unknown').trim() || 'Unknown',
      suburb: (obj['Suburb'] ?? '').trim(),
      referrals,
      income: Math.round(income * 100) / 100,
    })
  }
  return rows.length ? rows : null
}
