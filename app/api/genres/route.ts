import { NextRequest, NextResponse } from 'next/server'

const TMDB_API_KEY = process.env.TMDB_API_KEY
const TMDB_BASE_URL = 'https://api.themoviedb.org/3'

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const type = searchParams.get('type') || 'movie' // 'movie', 'tv', or 'all' for both

  if (!TMDB_API_KEY) {
    return NextResponse.json(
      { error: 'TMDB API key not configured' },
      { status: 500 }
    )
  }

  try {
    const genres: Record<number, string> = {}

    // Fetch movie genres
    if (type === 'movie' || type === 'all') {
      const movieUrl = new URL(`${TMDB_BASE_URL}/genre/movie/list`)
      movieUrl.searchParams.append('api_key', TMDB_API_KEY)

      const movieResponse = await fetch(movieUrl.toString(), {
        next: { revalidate: 86400 } // Cache for 24 hours
      })

      if (movieResponse.ok) {
        const movieData = await movieResponse.json()
        movieData.genres.forEach((genre: { id: number; name: string }) => {
          genres[genre.id] = genre.name
        })
      }
    }

    // Fetch TV genres
    if (type === 'tv' || type === 'all') {
      const tvUrl = new URL(`${TMDB_BASE_URL}/genre/tv/list`)
      tvUrl.searchParams.append('api_key', TMDB_API_KEY)

      const tvResponse = await fetch(tvUrl.toString(), {
        next: { revalidate: 86400 } // Cache for 24 hours
      })

      if (tvResponse.ok) {
        const tvData = await tvResponse.json()
        tvData.genres.forEach((genre: { id: number; name: string }) => {
          genres[genre.id] = genre.name
        })
      }
    }

    // Attach a backdrop image to each genre, taken from the most popular
    // title in that genre, so the Categories page has real art instead of
    // bare text tiles. Images are a nice-to-have: if this fails, the
    // genres still render without them.
    const genreImages: Record<number, string> = {}
    const pickImages = (results: { genre_ids?: number[]; backdrop_path?: string | null }[]) => {
      for (const item of results) {
        if (!item.backdrop_path) continue
        for (const gid of item.genre_ids || []) {
          if (!genreImages[gid]) {
            genreImages[gid] = `https://image.tmdb.org/t/p/w780${item.backdrop_path}`
          }
        }
      }
    }
    try {
      const [popularMovies, popularTv] = await Promise.all([
        fetch(`${TMDB_BASE_URL}/movie/popular?api_key=${TMDB_API_KEY}`, {
          next: { revalidate: 86400 }
        }).then((r) => (r.ok ? r.json() : null)),
        fetch(`${TMDB_BASE_URL}/tv/popular?api_key=${TMDB_API_KEY}`, {
          next: { revalidate: 86400 }
        }).then((r) => (r.ok ? r.json() : null))
      ])
      if (popularMovies?.results) pickImages(popularMovies.results)
      if (popularTv?.results) pickImages(popularTv.results)
    } catch {
      // ignore — genres still render without images
    }

    // Convert to array format
    const genresList = Object.entries(genres)
      .map(([id, name]) => ({
        id: parseInt(id),
        name,
        imageUrl: genreImages[parseInt(id)] || null
      }))
      .sort((a, b) => a.name.localeCompare(b.name))

    return NextResponse.json({ genres: genresList })
  } catch (error) {
    console.error('Genre fetch error:', error)
    return NextResponse.json(
      { error: 'Failed to fetch genres' },
      { status: 500 }
    )
  }
}
