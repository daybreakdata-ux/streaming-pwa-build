import { Hero } from '@/components/streaming/Hero'
import { Carousel } from '@/components/streaming/Carousel'
import { KeepWatchingCarousel } from '@/components/streaming/KeepWatchingCarousel'
import { getHomeFeed } from '@/lib/fresh-feed'

export default async function HomePage() {
  const { hero, rows } = await getHomeFeed()
  const hasContent = rows.length > 0

  return (
    <div className="min-h-screen bg-slate-950">
      {hero.length > 0 && <Hero items={hero} />}

      {hasContent ? (
        <div className={hero.length > 0 ? '-mt-20 relative z-10 pb-16 space-y-2' : 'pt-20 pb-16 space-y-2'}>
          <KeepWatchingCarousel />
          {rows.map((row) => (
            <Carousel key={row.title} title={row.title} items={row.items} size={row.size} />
          ))}
        </div>
      ) : (
        <div className="pt-24 pb-16 px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mx-auto text-center">
            <div className="w-20 h-20 mx-auto mb-6 rounded-2xl bg-slate-800 flex items-center justify-center">
              <svg className="w-10 h-10 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
              </svg>
            </div>
            <h2 className="text-2xl font-bold text-white mb-3">Content Loading</h2>
            <p className="text-slate-400 mb-6">
              Please make sure the TMDB_API_KEY environment variable is set in the Vars section of the sidebar to load movies and TV shows.
            </p>
          </div>
        </div>
      )}

      {/* Footer */}
      <footer className="border-t border-slate-800 py-12 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
            <p className="text-slate-400 text-sm">
              StreamHub - Your streaming destination
            </p>
            <p className="text-slate-500 text-xs">
              Powered by TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.
            </p>
          </div>
        </div>
      </footer>
    </div>
  )
}
