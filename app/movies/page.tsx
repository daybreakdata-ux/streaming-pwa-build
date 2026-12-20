import { Carousel } from '@/components/streaming/Carousel'
import { getMoviesFeed } from '@/lib/fresh-feed'

export const metadata = {
  title: 'Movies - StreamHub',
  description: 'Browse and watch the latest movies on StreamHub',
}

export default async function Page() {
  const rows = await getMoviesFeed()
  return (
    <div className="min-h-screen bg-slate-950 pt-20 pb-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <h1 className="text-3xl sm:text-4xl font-bold text-white mb-8">Movies</h1>
      </div>
      <div className="space-y-2">
        {rows.map((row) => (
          <Carousel key={row.title} title={row.title} items={row.items} size={row.size} />
        ))}
      </div>
    </div>
  )
}
