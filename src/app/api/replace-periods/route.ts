import { NextRequest, NextResponse } from 'next/server'
import { createServerSupabase } from '@/lib/auth'
import { parseGentuCSV, BUCKET_RE, periodEndIndex, sortPeriods } from '@/lib/data'

// Replace ALL referral data (periods + referrer_rows) for a practice in one transaction.
// Validation happens first; the swap itself runs in the replace_referral_periods() SQL function,
// which also stores the previous data in referral_import_log so nothing is lost.
export async function POST(req: NextRequest) {
  try {
    const supabase = createServerSupabase()
    // getUser() validates the token with Supabase (as the reviews/promo routes do), rather than trusting the cookie
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return NextResponse.json({ error: 'Unauthorized: session expired, reload the page or log in again' }, { status: 401 })

    const { data: profile } = await supabase.from('user_profiles').select('practice_id, role').eq('id', user.id).single()
    if (!profile || !['superadmin', 'admin'].includes(profile.role)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const body = await req.json() as { practiceId?: string; periods: { period: string; csvText: string }[] }
    const practiceId = (profile.role === 'superadmin' && body.practiceId) ? body.practiceId : profile.practice_id
    const input = body.periods
    if (!Array.isArray(input) || input.length === 0) return NextResponse.json({ error: 'No periods supplied' }, { status: 400 })
    if (input.length > 40) return NextResponse.json({ error: 'Too many periods' }, { status: 400 })

    const keys = input.map(p => p.period)
    if (keys.some(k => !BUCKET_RE.test(k))) return NextResponse.json({ error: 'Each period must be an end month like 2026-11' }, { status: 400 })
    if (new Set(keys).size !== keys.length) return NextResponse.json({ error: 'Duplicate periods supplied' }, { status: 400 })
    const sorted = sortPeriods(keys)
    for (let i = 1; i < sorted.length; i++) {
      if (periodEndIndex(sorted[i])! - periodEndIndex(sorted[i - 1])! !== 3)
        return NextResponse.json({ error: `Periods must be consecutive 3-month blocks (gap before ${sorted[i]})` }, { status: 400 })
    }

    const payload = []
    let total = 0
    for (const p of input) {
      const rows = parseGentuCSV(p.csvText)
      if (!rows) return NextResponse.json({ error: `${p.period}: not a Referrer Details export` }, { status: 422 })
      total += rows.length
      payload.push({ period: p.period, rows })
    }

    const { data, error } = await supabase.rpc('replace_referral_periods', {
      p_practice: practiceId, p_user: user.id, p_periods: payload,
    })
    if (error) throw error
    return NextResponse.json({ ok: true, periods: payload.length, rows: total, replaced: data?.replaced_periods ?? 0 })
  } catch (err) {
    console.error('POST /api/replace-periods error:', err)
    return NextResponse.json({ error: 'Replace failed; existing data is unchanged' }, { status: 500 })
  }
}
