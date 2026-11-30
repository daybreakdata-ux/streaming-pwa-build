/**
 * StreamHub tracker — copy this file into the StreamHub repo as
 * `lib/streamhub-tracker.ts` and wire it up per INSTALL.md (in this repo).
 *
 * Sends lightweight anonymous events to the StreamHub Stats app:
 *  - pageview on every navigation
 *  - play when a title starts playing
 *  - heartbeat every 30s while the player is active (= watch time)
 *  - search when the user searches
 *  - episode when the viewer switches season/episode
 *
 * No personal data: a random session id in localStorage, the page path,
 * the title id, and the screen size. No IP is stored (geo comes from
 * Vercel's edge headers on the server side). If the stats app is down
 * or unreachable, every call fails silently — tracking never breaks
 * playback.
 */

export interface PlayInfo {
  titleId: string | number
  title?: string
  type?: 'movie' | 'tv'
  season?: number
  episode?: number
}

type EventType = 'pageview' | 'play' | 'heartbeat' | 'search' | 'episode'

const HEARTBEAT_MS = 30_000
const SESSION_KEY = 'sh_session'

function statsBaseUrl(): string {
  const url =
    typeof process !== 'undefined'
      ? process.env.NEXT_PUBLIC_STATS_URL || ''
      : ''
  return url.replace(/\/$/, '')
}

function getSessionId(): string {
  if (typeof window === 'undefined') return 'server'
  try {
    let id = window.localStorage.getItem(SESSION_KEY)
    if (!id) {
      id =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `s-${Date.now()}-${Math.random().toString(36).slice(2)}`
      window.localStorage.setItem(SESSION_KEY, id)
    }
    return id
  } catch {
    return `s-${Date.now()}-${Math.random().toString(36).slice(2)}`
  }
}

function screenSize(): string | undefined {
  if (typeof window === 'undefined') return undefined
  return `${window.screen.width}x${window.screen.height}`
}

async function send(type: EventType, extra: Record<string, unknown> = {}) {
  if (typeof window === 'undefined') return
  const base = statsBaseUrl()
  if (!base) return
  const payload = JSON.stringify({
    type,
    sessionId: getSessionId(),
    path: window.location.pathname + window.location.search,
    referrer: document.referrer || undefined,
    userAgent: navigator.userAgent,
    screen: screenSize(),
    ts: Date.now(),
    ...extra,
  })
  const url = `${base}/api/events`
  try {
    await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
    })
  } catch {
    try {
      navigator.sendBeacon?.(url, payload)
    } catch {
      // Tracking must never break the site.
    }
  }
}

/** Call once on navigation (or let initTracker() do it automatically). */
export function trackPageview(path?: string) {
  const p =
    path ?? (typeof window !== 'undefined'
      ? window.location.pathname + window.location.search
      : '/')
  void send('pageview', { path: p })
}

/** Call when playback starts for a title. */
export function trackPlay(info: PlayInfo) {
  void send('play', {
    titleId: info.titleId,
    titleType: info.type,
    title: info.title,
    season: info.season,
    episode: info.episode,
  })
}

/** Call when the viewer switches to a different episode. */
export function trackEpisode(info: PlayInfo) {
  void send('episode', {
    titleId: info.titleId,
    titleType: 'tv',
    title: info.title,
    season: info.season,
    episode: info.episode,
  })
}

/** Call when the user submits a search. */
export function trackSearch(query: string) {
  const q = query.trim()
  if (!q) return
  void send('search', { query: q })
}

// ---- Watch-time heartbeats ---------------------------------------------

let heartbeatTimer: ReturnType<typeof setInterval> | null = null
let heartbeatInfo: PlayInfo | null = null
let lastHeartbeatAt = 0

function sendHeartbeat() {
  if (!heartbeatInfo) return
  lastHeartbeatAt = Date.now()
  void send('heartbeat', {
    titleId: heartbeatInfo.titleId,
    titleType: heartbeatInfo.type,
    title: heartbeatInfo.title,
    season: heartbeatInfo.season,
    episode: heartbeatInfo.episode,
  })
}

/**
 * Start the 30s watch-time heartbeat for the current title.
 * Call when the player mounts / playback starts; each heartbeat counts
 * as 30 seconds of watch time on the dashboard.
 */
export function startWatchHeartbeat(info: PlayInfo) {
  stopWatchHeartbeat()
  heartbeatInfo = info
  lastHeartbeatAt = Date.now()
  heartbeatTimer = setInterval(sendHeartbeat, HEARTBEAT_MS)
}

/**
 * Stop heartbeats (pause, end, unmount, episode change). If at least 15s
 * have passed since the last heartbeat, one final heartbeat is sent so
 * short watches still count.
 */
export function stopWatchHeartbeat() {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer)
    heartbeatTimer = null
  }
  if (heartbeatInfo && Date.now() - lastHeartbeatAt >= 15_000) {
    sendHeartbeat()
  }
  heartbeatInfo = null
}

// ---- SPA navigation ------------------------------------------------------

let initialized = false

/**
 * Call once from a client component in the root layout. Sends a pageview
 * on load and on every client-side navigation (Next.js App Router).
 */
export function initTracker() {
  if (typeof window === 'undefined' || initialized) return
  initialized = true

  trackPageview()

  const wrap = (
    original: History['pushState'],
  ): History['pushState'] => {
    return function (
      this: History,
      ...args: Parameters<History['pushState']>
    ) {
      const result = original.apply(this, args)
      trackPageview()
      return result
    }
  }
  window.history.pushState = wrap(window.history.pushState)
  window.history.replaceState = wrap(window.history.replaceState)
  window.addEventListener('popstate', () => trackPageview())
}
