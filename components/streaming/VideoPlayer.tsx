'use client'

import { useState, useRef, useEffect } from 'react'
import { Loader2, AlertCircle, RefreshCw, Maximize } from 'lucide-react'
import { trackPlay, startWatchHeartbeat, stopWatchHeartbeat } from '@/lib/streamhub-tracker'

interface VideoPlayerProps {
  contentType: 'movie' | 'tv'
  id: string | number
  season?: number
  episode?: number
  title?: string
  dsLang?: string
  autoplay?: boolean
  autonext?: boolean
  onVideoEnd?: () => void
  onTimeUpdate?: (currentTime: number, duration: number) => void
}

interface StreamData {
  streamUrl: string | null
  embedUrl: string
  server?: string
  quality?: string
}

export function VideoPlayer({
  contentType,
  id,
  season,
  episode,
  title,
  dsLang = 'en',
  autoplay = true,
  autonext = false,
  onVideoEnd,
  onTimeUpdate
}: VideoPlayerProps) {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [streamData, setStreamData] = useState<StreamData | null>(null)
  const [useDirectStream, setUseDirectStream] = useState(false)
  const [playerKey, setPlayerKey] = useState(0)
  const containerRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)

  // Remount the player and re-fetch the stream without reloading the page.
  // The embed player can also fail inside its own frame (e.g. its
  // "Verification failed" screen), which the app cannot see — this is the
  // manual recovery for that too.
  const reloadPlayer = () => {
    setError(null)
    setLoading(true)
    setPlayerKey((k) => k + 1)
  }

  // Fetch stream data from API
  useEffect(() => {
    async function fetchStream() {
      try {
        setLoading(true)
        setError(null)

        const params = new URLSearchParams({
          tmdbId: String(id),
          type: contentType,
        })

        if (contentType === 'tv' && season !== undefined && episode !== undefined) {
          params.append('season', String(season))
          params.append('episode', String(episode))
        }

        console.log('[VideoPlayer] Fetching stream from API')
        const response = await fetch(`/api/stream?${params}`)
        const data = await response.json()

        if (!response.ok) {
          throw new Error(data.error || 'Failed to fetch stream')
        }

        if (data.streams && data.streams.length > 0) {
          const stream = data.streams[0]
          setStreamData({
            streamUrl: stream.streamUrl,
            embedUrl: data.embedUrl || stream.embedUrl,
            server: stream.server,
            quality: stream.quality
          })

          // Use direct stream if available and is .m3u8
          if (stream.streamUrl && stream.streamUrl.includes('.m3u8')) {
            console.log('[VideoPlayer] Using direct HLS stream')
            setUseDirectStream(true)
          } else {
            console.log('[VideoPlayer] Using iframe embed')
            setUseDirectStream(false)
          }
        } else if (data.embedUrl) {
          setStreamData({
            streamUrl: null,
            embedUrl: data.embedUrl
          })
          setUseDirectStream(false)
        }

        // Analytics: record the play + start the watch-time heartbeat.
        // No-ops until NEXT_PUBLIC_STATS_URL is set on the project.
        const playInfo = { titleId: id, title, type: contentType, season, episode }
        trackPlay(playInfo)
        startWatchHeartbeat(playInfo)

        setLoading(false)
      } catch (err) {
        console.error('[VideoPlayer] Error:', err)
        setError(err instanceof Error ? err.message : 'Failed to load stream')
        setLoading(false)
      }
    }

    fetchStream()

    return () => {
      stopWatchHeartbeat()
    }
  }, [id, contentType, season, episode, playerKey])

  const handleFullscreen = async () => {
    if (!containerRef.current) return

    try {
      if (!document.fullscreenElement) {
        await containerRef.current.requestFullscreen()
      } else {
        await document.exitFullscreen()
      }
    } catch (err) {
      console.error('Fullscreen request failed:', err)
    }
  }

  return (
    <div>
      <div
        ref={containerRef}
        className="relative w-full aspect-video bg-black shadow-2xl shadow-black/50"
        style={{ borderRadius: '0.75rem' }}
      >
        <div className="absolute inset-0 rounded-xl overflow-hidden">
        {loading && (
          <div className="absolute inset-0 bg-slate-900 flex items-center justify-center z-10 pointer-events-none">
            <div className="flex flex-col items-center gap-4">
              <Loader2 className="w-12 h-12 text-cyan-500 animate-spin" />
              <p className="text-slate-400">Loading stream...</p>
            </div>
          </div>
        )}
        
        {error && (
          <div className="absolute inset-0 bg-slate-900 flex flex-col items-center justify-center z-10 border border-red-500/30 rounded-xl">
            <AlertCircle className="w-12 h-12 text-red-500 mb-4" />
            <p className="text-red-400 font-semibold mb-2">Playback Error</p>
            <p className="text-slate-400 text-sm mb-6 text-center max-w-md px-4">
              {error}
            </p>
            <button
              onClick={reloadPlayer}
              className="flex items-center gap-2 px-6 py-3 bg-slate-800 hover:bg-slate-700 text-white rounded-lg transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              Retry
            </button>
          </div>
        )}

        {!loading && !error && streamData && (
          <>
            {useDirectStream && streamData.streamUrl ? (
              // Direct HLS video player
              <video
                key={playerKey}
                ref={videoRef}
                className="w-full h-full"
                controls
                autoPlay={autoplay}
                playsInline
                src={streamData.streamUrl}
                onError={(e) => {
                  console.error('[VideoPlayer] Video error, falling back to iframe')
                  setUseDirectStream(false)
                }}
                onPlay={() => startWatchHeartbeat({ titleId: id, title, type: contentType, season, episode })}
                onPause={() => stopWatchHeartbeat()}
                onEnded={() => {
                  stopWatchHeartbeat()
                  if (onVideoEnd) {
                    onVideoEnd()
                  }
                }}
                onTimeUpdate={(e) => {
                  const target = e.target as HTMLVideoElement
                  if (onTimeUpdate) {
                    onTimeUpdate(target.currentTime, target.duration)
                  }
                }}
              />
            ) : (
              // Iframe embed fallback
              <iframe
                key={playerKey}
                src={streamData.embedUrl}
                allowFullScreen
                className="w-full h-full border-0"
                allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
                title={title || 'Video Player'}
                referrerPolicy="origin"
              />
            )}
          </>
        )}
        </div>
      </div>

      {/* Player controls — below the player, never over the video.
          They used to be an always-visible overlay on the player, which
          covered the video 24/7 and stayed on screen in fullscreen on
          mobile. Moving them under the player keeps them out of the
          video and out of fullscreen (fullscreen only shows the player
          container above). Exit fullscreen with the back button/gesture
          or the embed's own fullscreen control. */}
      {!loading && !error && (
        <div className="mt-3 flex items-center justify-end gap-2">
          <button
            onClick={reloadPlayer}
            className="flex items-center gap-2 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-white text-sm rounded-lg transition-colors"
            title="Reload player"
            aria-label="Reload player"
          >
            <RefreshCw className="w-4 h-4" />
            Reload
          </button>
          <button
            onClick={handleFullscreen}
            className="flex items-center gap-2 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-white text-sm rounded-lg transition-colors"
            title="Toggle fullscreen"
            aria-label="Toggle fullscreen"
          >
            <Maximize className="w-4 h-4" />
            Fullscreen
          </button>
        </div>
      )}
    </div>
  )
}
