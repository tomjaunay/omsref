import { serviceSupabase } from '@/lib/gbp'

// Written (text) reviews per quarter for a report scope: the denominator for
// "% of reviews mentioning a theme". Themes are coded on written reviews only,
// so star-only reviews are excluded. scope = 'all' (selected profiles) or a gbp_locations.id.
export async function writtenReviewsByQuarter(practiceId: string, scope: string): Promise<Map<string, number>> {
  const written = new Map<string, number>()
  try {
    const { data } = await serviceSupabase()
      .from('gbp_review_buckets')
      .select('quarter, location_id, selected, with_text')
      .eq('practice_id', practiceId)
    for (const r of data ?? []) {
      if (scope === 'all' ? !r.selected : r.location_id !== scope) continue
      written.set(r.quarter, (written.get(r.quarter) ?? 0) + Number(r.with_text))
    }
  } catch (e) { console.error('writtenReviewsByQuarter failed', e) }
  return written
}

// Number of reviews the theme scores for a period were coded on.
export function codedReviews(source: string | null | undefined, reviewCount: number, period: string, written: Map<string, number>): number {
  return source === 'gbp' ? (written.get(period) ?? reviewCount) : reviewCount
}
