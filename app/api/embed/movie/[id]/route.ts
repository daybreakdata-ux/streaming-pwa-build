import { NextRequest, NextResponse } from 'next/server'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const { searchParams } = new URL(request.url)

  if (!id || typeof id !== 'string') {
    return NextResponse.json({ error: 'Invalid title ID' }, { status: 400 })
  }

  try {
    const isImdb = /^tt\d{7,9}$/.test(id)

    // vidsrc.sh takes the id straight in the path (TMDB or IMDb both work)
    let embedUrl = `https://vidsrc.sh/embed/movie/${id}`

    const dsLang = searchParams.get('ds_lang') || 'en'
    const autoplay = searchParams.get('autoplay') ?? '1'

    embedUrl += `?ds_lang=${dsLang}`
    embedUrl += `&autoplay=${autoplay}`

    return NextResponse.json(
      {
        contentType: 'movie',
        id,
        embedUrl,
        idType: isImdb ? 'imdb' : 'tmdb'
      },
      {
        headers: {
          'Cache-Control': 'public, max-age=86400'
        }
      }
    )
  } catch (error) {
    console.error('Embed URL generation error:', error)
    return NextResponse.json({ error: 'Failed to generate embed URL' }, { status: 500 })
  }
}
