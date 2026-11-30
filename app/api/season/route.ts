import { NextRequest, NextResponse } from 'next/server'

const TMDB_API_KEY = process.env.TMDB_API_KEY
const TMDB_BASE_URL = 'https://api.themoviedb.org/3'

// GET /api/season?tvId=1399&season=1
// Returns one season's episodes: name, overview, still, runtime, air date.
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const tvId = searchParams.get('tvId')
  const season = searchParams.get('season') || '1'

  if (!TMDB_API_KEY) {
    return NextResponse.json(
      { error: 'TMDB API key not configured' },
      { status: 500 }
    )
  }

  if (!tvId) {
    return NextResponse.json({ error: 'tvId is required' }, { status: 400 })
  }

  try {
    const url = new URL(`${TMDB_BASE_URL}/tv/${tvId}/season/${season}`)
    url.searchParams.append('api_key', TMDB_API_KEY)

    const response = await fetch(url.toString(), {
      next: { revalidate: 3600 }
    })

    if (!response.ok) {
      throw new Error(`TMDB API error: ${response.statusText}`)
    }

    const data = await response.json()

    const episodes = (data.episodes || []).map((ep: Record<string, unknown>) => ({
      number: ep.episode_number,
      name: ep.name,
      overview: ep.overview,
      stillUrl: ep.still_path
        ? `https://image.tmdb.org/t/p/w300${ep.still_path}`
        : null,
      runtime: ep.runtime ?? null,
      airDate: ep.air_date || null
    }))

    return NextResponse.json(
      { season: data.season_number, episodes },
      { headers: { 'Cache-Control': 'public, max-age=3600' } }
    )
  } catch (error) {
    console.error('Season fetch error:', error)
    return NextResponse.json(
      { error: 'Failed to fetch season' },
      { status: 500 }
    )
  }
}
