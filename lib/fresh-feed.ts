import type { Title } from '@/lib/types'

const TMDB_API_KEY = process.env.TMDB_API_KEY
const TMDB_BASE_URL = 'https://api.themoviedb.org/3'

// Freshness-first feeds. TMDB's /popular and /top_rated lists are weighted
// toward all-time popularity, so the same older titles sit there for months.
// Everything here is anchored to a recent window (trending day/week, episodes
// that aired this week, titles released in the last few months, current
// provider catalogues) and ranked by *current* popularity, so the rows turn
// over the way Netflix/Hulu home screens do.

type RawTitle = Title & { popularity: number; voteCount: number; date: string }

export interface FeedRow {
  title: string
  items: Title[]
  size?: 'lg'
}

function isoDaysAgo(days: number): string {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() - days)
  return d.toISOString().slice(0, 10)
}

function today(): string {
  return new Date().toISOString().slice(0, 10)
}

async function fetchTitles(
  endpoint: string,
  params: Record<string, string> = {},
  pages = 2,
  typeHint?: 'movie' | 'tv',
  revalidate = 1800,
): Promise<RawTitle[]> {
  if (!TMDB_API_KEY) return []
  try {
    const pageResults = await Promise.all(
      Array.from({ length: pages }, (_, i) => i + 1).map(async (page) => {
        const url = new URL(`${TMDB_BASE_URL}${endpoint}`)
        url.searchParams.set('api_key', TMDB_API_KEY)
        url.searchParams.set('language', 'en-US')
        url.searchParams.set('page', String(page))
        for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
        const res = await fetch(url.toString(), { next: { revalidate } })
        if (!res.ok) return []
        const data = await res.json()
        return (data.results ?? []) as Record<string, unknown>[]
      }),
    )
    const seen = new Set<string>()
    const out: RawTitle[] = []
    for (const item of pageResults.flat()) {
      const type = (item.media_type as string) || typeHint || (endpoint.includes('/tv') ? 'tv' : 'movie')
      if (type !== 'movie' && type !== 'tv') continue
      const key = `${type}:${item.id}`
      if (seen.has(key)) continue
      seen.add(key)
      if (!item.poster_path) continue
      const date = ((item.release_date as string) || (item.first_air_date as string) || '')
      out.push({
        id: item.id as number,
        tmdbId: item.id as number,
        title: (item.title as string) || (item.name as string),
        type: type as 'movie' | 'tv',
        posterUrl: `https://image.tmdb.org/t/p/w500${item.poster_path}`,
        backdropUrl: item.backdrop_path
          ? `https://image.tmdb.org/t/p/w1280${item.backdrop_path}`
          : null,
        year: date.split('-')[0] ?? '',
        rating: (item.vote_average as number) ?? 0,
        description: (item.overview as string) ?? '',
        genreIds: (item.genre_ids as number[]) ?? [],
        popularity: (item.popularity as number) ?? 0,
        voteCount: (item.vote_count as number) ?? 0,
        date,
      })
    }
    return out
  } catch (error) {
    console.error('TMDB fresh-feed fetch error:', endpoint, error)
    return []
  }
}

// Deterministic daily jitter: near-equal titles swap places day to day so the
// order never looks frozen, while clearly-more-popular titles stay on top.
function dailyJitter(id: number, type: string): number {
  const seed = `${today()}:${type}:${id}`
  let hash = 0
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0
  return 0.9 + (hash % 21) / 100 // 0.90 – 1.10
}

function rank(items: RawTitle[], rotate = true): RawTitle[] {
  return [...items].sort((a, b) => {
    const score = (t: RawTitle) =>
      Math.log10(t.popularity + 1) * 2 +
      Math.min(t.rating, 10) / 5 +
      Math.log10(t.voteCount + 1) / 4
    const sa = score(a) * (rotate ? dailyJitter(a.id, a.type) : 1)
    const sb = score(b) * (rotate ? dailyJitter(b.id, b.type) : 1)
    return sb - sa
  })
}

// Remove titles already shown in earlier rows so the same show doesn't repeat
// down the page; each row surfaces the next-best fresh titles instead.
function dedupeRows(rows: FeedRow[], cap = 30): FeedRow[] {
  const seen = new Set<string>()
  return rows
    .map((row) => ({
      ...row,
      items: row.items.filter((item) => {
        const key = `${item.type}:${item.id}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
      }).slice(0, cap),
    }))
    .filter((row) => row.items.length >= 6)
}

const PROVIDERS: { name: string; ids: string }[] = [
  { name: 'Netflix', ids: '8' },
  { name: 'Hulu', ids: '15' },
  { name: 'Max', ids: '1899' },
  { name: 'Disney+', ids: '337' },
  { name: 'Prime Video', ids: '9|119' },
  { name: 'Apple TV+', ids: '350' },
]

async function providerRow(name: string, ids: string): Promise<FeedRow> {
  const common = {
    with_watch_providers: ids,
    watch_region: 'US',
    with_watch_monetization_types: 'flatrate',
    sort_by: 'popularity.desc',
    include_adult: 'false',
  }
  const [tv, movies] = await Promise.all([
    // Shows with episodes in the last year, or premiered in the last 3 years:
    // current catalogue, not decade-old library filler.
    fetchTitles('/discover/tv', {
      ...common,
      'air_date.gte': isoDaysAgo(365),
      'air_date.lte': today(),
      'vote_count.gte': '20',
      without_genres: '10763,10767',
    }, 2, 'tv'),
    fetchTitles('/discover/movie', {
      ...common,
      'primary_release_date.gte': isoDaysAgo(365 * 3),
      'primary_release_date.lte': today(),
      'vote_count.gte': '50',
    }, 1, 'movie'),
  ])
  return { title: `Popular on ${name}`, items: rank([...tv, ...movies]) }
}

export async function getHomeFeed(): Promise<{ hero: Title[]; rows: FeedRow[] }> {
  const [trendingDay, trendingWeek, newEpisodes, newTV, newMovies, ...providers] =
    await Promise.all([
      fetchTitles('/trending/all/day', {}, 2, undefined, 900),
      fetchTitles('/trending/all/week', {}, 3),
      fetchTitles('/discover/tv', {
        sort_by: 'popularity.desc',
        'air_date.gte': isoDaysAgo(7),
        'air_date.lte': today(),
        'vote_count.gte': '10',
        without_genres: '10763,10764,10767',
        include_adult: 'false',
      }, 3, 'tv', 900),
      fetchTitles('/discover/tv', {
        sort_by: 'popularity.desc',
        'first_air_date.gte': isoDaysAgo(180),
        'first_air_date.lte': today(),
        'vote_count.gte': '5',
        without_genres: '10763,10764,10767',
        include_adult: 'false',
      }, 3, 'tv'),
      fetchTitles('/discover/movie', {
        sort_by: 'popularity.desc',
        'primary_release_date.gte': isoDaysAgo(120),
        'primary_release_date.lte': today(),
        'vote_count.gte': '20',
        include_adult: 'false',
      }, 3, 'movie'),
      ...PROVIDERS.map((p) => providerRow(p.name, p.ids)),
    ])

  const rows = dedupeRows([
    { title: 'Trending Today', items: trendingDay, size: 'lg' },
    { title: 'New Episodes This Week', items: rank(newEpisodes) },
    { title: 'Trending This Week', items: trendingWeek },
    { title: 'New & Popular TV', items: rank(newTV) },
    { title: 'New Movies', items: rank(newMovies) },
    ...providers,
  ])
  return { hero: trendingDay.slice(0, 10), rows }
}

export async function getTVFeed(): Promise<FeedRow[]> {
  const [airingToday, newEpisodes, trendingDay, newTV, onAir, ...providers] =
    await Promise.all([
      fetchTitles('/tv/airing_today', {}, 2, 'tv', 900),
      fetchTitles('/discover/tv', {
        sort_by: 'popularity.desc',
        'air_date.gte': isoDaysAgo(7),
        'air_date.lte': today(),
        'vote_count.gte': '10',
        without_genres: '10763,10764,10767',
        include_adult: 'false',
      }, 3, 'tv', 900),
      fetchTitles('/trending/tv/day', {}, 2, 'tv', 900),
      fetchTitles('/discover/tv', {
        sort_by: 'popularity.desc',
        'first_air_date.gte': isoDaysAgo(180),
        'first_air_date.lte': today(),
        'vote_count.gte': '5',
        without_genres: '10763,10764,10767',
        include_adult: 'false',
      }, 3, 'tv'),
      fetchTitles('/tv/on_the_air', {}, 2, 'tv'),
      ...PROVIDERS.slice(0, 4).map((p) => providerRow(p.name, p.ids)),
    ])
  return dedupeRows([
    { title: 'Airing Today', items: rank(airingToday, false), size: 'lg' },
    { title: 'New Episodes This Week', items: rank(newEpisodes) },
    { title: 'Trending TV Today', items: trendingDay },
    { title: 'New & Popular TV', items: rank(newTV) },
    { title: 'Currently On Air', items: rank(onAir) },
    ...providers,
  ])
}

export async function getMoviesFeed(): Promise<FeedRow[]> {
  const [nowPlaying, trendingDay, newMovies, upcoming, popularRecent] =
    await Promise.all([
      fetchTitles('/movie/now_playing', { region: 'US' }, 2, 'movie', 900),
      fetchTitles('/trending/movie/day', {}, 2, 'movie', 900),
      fetchTitles('/discover/movie', {
        sort_by: 'popularity.desc',
        'primary_release_date.gte': isoDaysAgo(60),
        'primary_release_date.lte': today(),
        'vote_count.gte': '10',
        include_adult: 'false',
      }, 3, 'movie'),
      fetchTitles('/movie/upcoming', { region: 'US' }, 2, 'movie'),
      fetchTitles('/discover/movie', {
        sort_by: 'popularity.desc',
        'primary_release_date.gte': isoDaysAgo(365),
        'primary_release_date.lte': today(),
        'vote_count.gte': '100',
        include_adult: 'false',
      }, 3, 'movie'),
    ])
  return dedupeRows([
    { title: 'Now Playing', items: rank(nowPlaying, false), size: 'lg' },
    { title: 'Trending Movies Today', items: trendingDay },
    { title: 'New Movies', items: rank(newMovies) },
    { title: 'Popular This Year', items: rank(popularRecent) },
    { title: 'Coming Soon', items: upcoming },
  ])
}
