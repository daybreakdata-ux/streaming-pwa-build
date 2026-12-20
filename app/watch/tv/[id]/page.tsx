'use client'

import { useState, useEffect, Suspense } from 'react'
import { useParams, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import Image from 'next/image'
import { ArrowLeft, Star, Calendar, Users, ChevronDown, Tv } from 'lucide-react'
import { VideoPlayer } from '@/components/streaming/VideoPlayer'
import { AutoplayCountdown } from '@/components/streaming/AutoplayCountdown'
import { LoadingSpinner } from '@/components/streaming/LoadingSpinner'
import { ExpandableText } from '@/components/streaming/ExpandableText'
import { trackEpisode } from '@/lib/streamhub-tracker'
import { useWatchHistory } from '@/hooks/use-watch-history'
import { cn } from '@/lib/utils'
import Loading from './loading'

interface Season {
  id: number
  name: string
  season_number: number
  episode_count: number
  air_date: string
  poster_path: string | null
}

interface Episode {
  number: number
  name: string
  overview: string
  stillUrl: string | null
  runtime: number | null
  airDate: string | null
}

interface TVDetails {
  id: number
  title: string
  tagline?: string
  description: string
  posterUrl: string | null
  backdropUrl: string | null
  rating: number
  voteCount: number
  year: string
  genres: { id: number; name: string }[]
  numberOfSeasons: number
  numberOfEpisodes: number
  seasons: Season[]
  cast: { id: number; name: string; character: string; profileUrl: string | null }[]
  similar: { id: number; title: string; posterUrl: string | null; rating: number; type: string }[]
}

function TVWatchContent() {
  const params = useParams()
  const searchParams = useSearchParams()
  const id = params.id as string
  const { updateWatchItem } = useWatchHistory()
  
  const [show, setShow] = useState<TVDetails | null>(null)
  const [loading, setLoading] = useState(true)
  const [season, setSeason] = useState(parseInt(searchParams.get('season') || '1'))
  const [episode, setEpisode] = useState(parseInt(searchParams.get('episode') || '1'))
  const [showSeasonDropdown, setShowSeasonDropdown] = useState(false)
  const [episodes, setEpisodes] = useState<Episode[]>([])
  const [episodesLoading, setEpisodesLoading] = useState(false)
  const [showAutoplay, setShowAutoplay] = useState(false)
  const [nextEpisode, setNextEpisode] = useState<{ season: number; episode: number } | null>(null)

  useEffect(() => {
    async function fetchDetails() {
      try {
        const response = await fetch(`/api/details/tv/${id}`)
        if (response.ok) {
          const data = await response.json()
          setShow(data)
        }
      } catch (error) {
        console.error('Failed to fetch TV details:', error)
      } finally {
        setLoading(false)
      }
    }
    fetchDetails()
  }, [id])

  // Fetch this season's episodes (titles, stills, synopses) for the list
  useEffect(() => {
    async function fetchEpisodes() {
      setEpisodesLoading(true)
      try {
        const response = await fetch(`/api/season?tvId=${id}&season=${season}`)
        if (response.ok) {
          const data = await response.json()
          setEpisodes(data.episodes || [])
        } else {
          setEpisodes([])
        }
      } catch {
        setEpisodes([])
      } finally {
        setEpisodesLoading(false)
      }
    }
    fetchEpisodes()
  }, [id, season])

  // Update watch history when episode changes
  useEffect(() => {
    if (show) {
      updateWatchItem({
        id: parseInt(id),
        title: show.title,
        type: 'tv',
        posterUrl: show.posterUrl,
        currentTime: 0,
        duration: 0,
        season,
        episode,
        totalSeasons: show.numberOfSeasons,
        totalEpisodes: show.numberOfEpisodes,
        lastWatched: Date.now()
      })
    }
  }, [id, show, season, episode, updateWatchItem])

  const handleVideoEnd = () => {
    const currentSeason = show?.seasons?.find(s => s.season_number === season)
    const currentSeasonEpisodes = currentSeason?.episode_count || 0

    // Check if there's a next episode
    if (episode < currentSeasonEpisodes) {
      // Next episode in same season
      setNextEpisode({ season, episode: episode + 1 })
      setShowAutoplay(true)
    } else if (season < (show?.numberOfSeasons || 0)) {
      // Next season, first episode
      setNextEpisode({ season: season + 1, episode: 1 })
      setShowAutoplay(true)
    }
  }

  const handleAutoplayNext = () => {
    if (!nextEpisode) return

    setSeason(nextEpisode.season)
    setEpisode(nextEpisode.episode)
    setShowAutoplay(false)
    setNextEpisode(null)
  }

  const handleCancelAutoplay = () => {
    setShowAutoplay(false)
    setNextEpisode(null)
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 pt-16 flex items-center justify-center">
        <LoadingSpinner size="lg" text="Loading..." />
      </div>
    )
  }

  if (!show) {
    return (
      <div className="min-h-screen bg-slate-950 pt-16 flex items-center justify-center">
        <div className="text-center">
          <Tv className="w-16 h-16 text-slate-600 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-white mb-2">Show Not Found</h1>
          <Link href="/" className="text-cyan-400 hover:text-cyan-300">
            Return to Home
          </Link>
        </div>
      </div>
    )
  }

  const currentSeason = show.seasons?.find(s => s.season_number === season) || show.seasons?.[0]
  const episodeCount = currentSeason?.episode_count || 10

  return (
    <div className="min-h-screen bg-slate-950 pt-16">
      {/* Video Player Section */}
      <div className="bg-black">
        <div className="max-w-7xl mx-auto">
          <VideoPlayer
            contentType="tv"
            id={id}
            season={season}
            episode={episode}
            title={`${show.title} - S${season}E${episode}`}
            autoplay={true}
            onVideoEnd={handleVideoEnd}
          />
        </div>
      </div>

      {/* Autoplay Countdown */}
      {nextEpisode && (
        <AutoplayCountdown
          show={showAutoplay}
          onCancel={handleCancelAutoplay}
          onAutoplay={handleAutoplayNext}
          title={`${show.title} - S${nextEpisode.season}E${nextEpisode.episode}`}
          duration={10}
        />
      )}

      {/* Show Info */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Back Button */}
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-slate-400 hover:text-white transition-colors mb-6"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Home
        </Link>

        {/* Episode Selector */}
        <div className="bg-slate-900/50 rounded-xl p-6 mb-8 border border-slate-800">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6">
            <h2 className="text-xl font-bold text-white">Now Playing</h2>
            
            {/* Season Dropdown */}
            <div className="relative">
              <button
                onClick={() => setShowSeasonDropdown(!showSeasonDropdown)}
                className="flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 rounded-lg text-white transition-colors"
              >
                Season {season}
                <ChevronDown className={cn(
                  'w-4 h-4 transition-transform',
                  showSeasonDropdown && 'rotate-180'
                )} />
              </button>
              
              {showSeasonDropdown && (
                <div className="absolute right-0 mt-2 w-48 bg-slate-800 rounded-lg shadow-xl border border-slate-700 overflow-hidden z-20">
                  {show.seasons?.filter(s => s.season_number > 0).map((s) => (
                    <button
                      key={s.id}
                      onClick={() => {
                        setSeason(s.season_number)
                        setEpisode(1)
                        setShowSeasonDropdown(false)
                      }}
                      className={cn(
                        'w-full px-4 py-3 text-left hover:bg-slate-700 transition-colors',
                        season === s.season_number ? 'bg-cyan-600 text-white' : 'text-slate-300'
                      )}
                    >
                      {s.name}{' '}
                      <span className="text-sm text-slate-400 ml-2">
                        ({s.episode_count} episodes)
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Episode List */}
          {episodesLoading ? (
            <div className="space-y-3">
              {[...Array(3)].map((_, i) => (
                <div key={i} className="flex gap-4 p-3 rounded-lg bg-slate-800/50 animate-pulse">
                  <div className="w-32 sm:w-40 aspect-video rounded bg-slate-700 shrink-0" />
                  <div className="flex-1 space-y-2 py-1">
                    <div className="h-4 bg-slate-700 rounded w-1/3" />
                    <div className="h-3 bg-slate-700 rounded w-full" />
                    <div className="h-3 bg-slate-700 rounded w-2/3" />
                  </div>
                </div>
              ))}
            </div>
          ) : episodes.length > 0 ? (
            <div className="space-y-2 max-h-[640px] overflow-y-auto pr-1">
              {episodes.map((ep) => (
                <button
                  key={ep.number}
                  onClick={() => {
                    trackEpisode({ titleId: id, title: show.title, type: 'tv', season, episode: ep.number })
                    setEpisode(ep.number)
                  }}
                  className={cn(
                    'w-full flex gap-4 p-3 rounded-lg text-left transition-all',
                    episode === ep.number
                      ? 'bg-cyan-600/20 ring-1 ring-cyan-500'
                      : 'bg-slate-800/50 hover:bg-slate-800'
                  )}
                >
                  <div className="relative w-28 sm:w-40 aspect-video rounded overflow-hidden bg-slate-800 shrink-0">
                    {ep.stillUrl ? (
                      <Image
                        src={ep.stillUrl}
                        alt={ep.name || `Episode ${ep.number}`}
                        fill
                        className="object-cover"
                        sizes="160px"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-2xl font-bold text-slate-500">
                        {ep.number}
                      </div>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-base sm:text-lg leading-snug text-white font-semibold line-clamp-2">
                      <span className="text-cyan-400 mr-2">{ep.number}.</span>
                      {ep.name || `Episode ${ep.number}`}
                    </p>
                    <p className="text-sm text-slate-300 mt-0.5 mb-1.5">
                      {ep.runtime ? `${ep.runtime} min` : ''}
                      {ep.runtime && ep.airDate ? ' · ' : ''}
                      {ep.airDate || ''}
                    </p>
                    {ep.overview && (
                      <p className="max-w-3xl text-[15px] sm:text-base leading-relaxed text-slate-200 line-clamp-3">{ep.overview}</p>
                    )}
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-10 gap-2">
              {Array.from({ length: episodeCount }, (_, i) => i + 1).map((ep) => (
                <button
                  key={ep}
                  onClick={() => {
                  trackEpisode({ titleId: id, title: show.title, type: 'tv', season, episode: ep })
                  setEpisode(ep)
                }}
                  className={cn(
                    'flex items-center justify-center h-12 rounded-lg font-medium transition-all',
                    episode === ep
                      ? 'bg-cyan-600 text-white scale-105'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white'
                  )}
                >
                  {ep}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-col lg:flex-row gap-8">
          {/* Poster */}
          {show.posterUrl && (
            <div className="shrink-0 hidden lg:block">
              <div className="relative w-64 aspect-[2/3] rounded-xl overflow-hidden shadow-2xl">
                <Image
                  src={show.posterUrl || "/placeholder.svg"}
                  alt={show.title}
                  fill
                  className="object-cover"
                  sizes="256px"
                  priority
                />
              </div>
            </div>
          )}

          {/* Details */}
          <div className="flex-1">
            <h1 className="text-3xl sm:text-4xl font-bold text-white mb-2">
              {show.title}
            </h1>
            
            {show.tagline && (
              <p className="text-lg text-cyan-400 italic mb-4">{show.tagline}</p>
            )}

            {/* Meta Info */}
            <div className="flex flex-wrap items-center gap-4 text-sm text-slate-300 mb-6">
              {show.rating > 0 && (
                <div className="flex items-center gap-1.5">
                  <Star className="w-4 h-4 text-yellow-500 fill-yellow-500" />
                  <span className="font-semibold">{show.rating.toFixed(1)}</span>
                  <span className="text-slate-500">({show.voteCount?.toLocaleString()} votes)</span>
                </div>
              )}
              {show.year && (
                <div className="flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-slate-500" />
                  <span>{show.year}</span>
                </div>
              )}
              {show.numberOfSeasons && (
                <span className="text-slate-400">
                  {show.numberOfSeasons} Season{show.numberOfSeasons > 1 ? 's' : ''}
                </span>
              )}
              {show.numberOfEpisodes && (
                <span className="text-slate-400">
                  {show.numberOfEpisodes} Episode{show.numberOfEpisodes > 1 ? 's' : ''}
                </span>
              )}
            </div>

            {/* Genres */}
            {show.genres && show.genres.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-6">
                {show.genres.map((genre) => (
                  <span
                    key={genre.id}
                    className="px-3 py-1 rounded-full bg-slate-800 text-slate-300 text-sm"
                  >
                    {genre.name}
                  </span>
                ))}
              </div>
            )}

            {/* Description */}
            {show.description && (
              <div className="mb-8">
                <ExpandableText
                  text={show.description}
                  className="max-w-3xl text-base leading-relaxed text-slate-200"
                />
              </div>
            )}

            {/* Cast */}
            {show.cast && show.cast.length > 0 && (
              <div className="mb-8">
                <h3 className="flex items-center gap-2 text-lg font-semibold text-white mb-4">
                  <Users className="w-5 h-5 text-slate-500" />
                  Cast
                </h3>
                <div className="flex flex-wrap gap-4">
                  {show.cast.slice(0, 6).map((person) => (
                    <div key={person.id} className="flex items-center gap-3">
                      <div className="relative w-12 h-12 rounded-full overflow-hidden bg-slate-800">
                        {person.profileUrl ? (
                          <Image
                            src={person.profileUrl || "/placeholder.svg"}
                            alt={person.name}
                            fill
                            className="object-cover"
                            sizes="48px"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-slate-600">
                            <Users className="w-5 h-5" />
                          </div>
                        )}
                      </div>
                      <div>
                        <p className="text-white text-sm font-medium">{person.name}</p>
                        <p className="text-slate-500 text-xs">{person.character}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default function TVWatchPage() {
  return (
    <Suspense fallback={<Loading />}>
      <TVWatchContent />
    </Suspense>
  )
}
