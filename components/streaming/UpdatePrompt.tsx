'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

const DISMISS_KEY = 'streamhub-update-dismissed-version'
const CHECK_INTERVAL_MS = 60 * 60 * 1000

type PromptState = {
  worker: ServiceWorker | null
  version: string
}

/**
 * Registers the service worker and, when a newer version is waiting,
 * shows an unobtrusive "Update available" toast instead of force-reloading
 * (which could interrupt a video). Tapping Update activates the waiting
 * worker (SKIP_WAITING) and reloads once the new worker takes control.
 * Dismissing snoozes the prompt for this browser session; if the update is
 * still waiting on the next visit, the prompt comes back.
 */
export function UpdatePrompt() {
  const [prompt, setPrompt] = useState<PromptState | null>(null)
  const [updating, setUpdating] = useState(false)
  const updateClickedRef = useRef(false)
  const reloadedRef = useRef(false)

  const maybeShowPrompt = useCallback((worker: ServiceWorker | null) => {
    const show = (version: string) => {
      try {
        if (sessionStorage.getItem(DISMISS_KEY) === version) return
      } catch {
        // sessionStorage unavailable: still show the prompt.
      }
      setPrompt((current) =>
        current?.version === version && current.worker === worker
          ? current
          : { worker, version }
      )
    }

    if (!worker) {
      // The controlling worker already changed (e.g. updated in another
      // tab); this page is running old code, so offer a reload.
      show('controller-changed')
      return
    }

    // Ask the waiting worker which version it is so a dismissal only
    // snoozes that specific update, not future ones in the same session.
    let settled = false
    const finish = (version: string) => {
      if (settled) return
      settled = true
      show(version)
    }
    try {
      const channel = new MessageChannel()
      channel.port1.onmessage = (event) => {
        finish(String(event.data?.version || 'waiting'))
      }
      worker.postMessage({ type: 'GET_VERSION' }, [channel.port2])
      window.setTimeout(() => finish('waiting'), 500)
    } catch {
      finish('waiting')
    }
  }, [])

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return

    let registration: ServiceWorkerRegistration | null = null
    let intervalId: number | undefined
    let disposed = false
    // Whether this page was already controlled when it loaded. On first
    // install there is no controller and no prompt: nothing is outdated.
    let hadController = !!navigator.serviceWorker.controller

    const trackInstalling = (worker: ServiceWorker | null) => {
      if (!worker) return
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && hadController) {
          maybeShowPrompt(registration?.waiting || worker)
        }
      })
    }

    const checkForUpdate = () => {
      registration?.update().catch(() => {
        // Offline or transient failure: the next check will retry.
      })
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') checkForUpdate()
    }

    const onControllerChange = () => {
      if (!hadController) {
        // First install just took control; this page is already current.
        hadController = true
        return
      }
      if (updateClickedRef.current) {
        if (!reloadedRef.current) {
          reloadedRef.current = true
          window.location.reload()
        }
        return
      }
      // Updated elsewhere (another tab): offer a reload, don't force it.
      maybeShowPrompt(null)
    }

    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange)

    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => {
        if (disposed) return
        registration = reg

        // An update downloaded on a previous visit may already be waiting.
        if (reg.waiting && hadController) {
          maybeShowPrompt(reg.waiting)
        }
        trackInstalling(reg.installing)

        reg.addEventListener('updatefound', () => {
          trackInstalling(reg.installing)
        })

        checkForUpdate()
        intervalId = window.setInterval(checkForUpdate, CHECK_INTERVAL_MS)
        document.addEventListener('visibilitychange', onVisibilityChange)
        window.addEventListener('focus', checkForUpdate)
        window.addEventListener('online', checkForUpdate)
      })
      .catch((err) => {
        console.log('ServiceWorker registration failed: ', err)
      })

    return () => {
      disposed = true
      if (intervalId) window.clearInterval(intervalId)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('focus', checkForUpdate)
      window.removeEventListener('online', checkForUpdate)
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange)
    }
  }, [maybeShowPrompt])

  const handleUpdate = () => {
    if (!prompt || updating) return
    setUpdating(true)
    updateClickedRef.current = true

    if (prompt.worker) {
      prompt.worker.postMessage({ type: 'SKIP_WAITING' })
      // Fallback: if controllerchange never fires (worker already active,
      // or an older worker without the message handler), reload anyway.
      window.setTimeout(() => {
        if (!reloadedRef.current) {
          reloadedRef.current = true
          window.location.reload()
        }
      }, 3000)
    } else if (!reloadedRef.current) {
      reloadedRef.current = true
      window.location.reload()
    }
  }

  const handleDismiss = () => {
    if (prompt) {
      try {
        sessionStorage.setItem(DISMISS_KEY, prompt.version)
      } catch {
        // Ignore: prompt simply hides until the next check finds it again.
      }
    }
    setPrompt(null)
  }

  if (!prompt) return null

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-3 bottom-3 z-[100] mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-cyan-400/30 bg-slate-900/95 px-4 py-3 shadow-2xl shadow-black/60 backdrop-blur sm:inset-x-auto sm:right-4 sm:mx-0"
    >
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-slate-50">Update available</p>
        <p className="text-xs text-slate-400">
          A new version of StreamHub is ready.
        </p>
      </div>
      <button
        type="button"
        onClick={handleUpdate}
        disabled={updating}
        className="shrink-0 rounded-lg bg-gradient-to-br from-cyan-500 to-blue-600 px-3.5 py-2 text-sm font-semibold text-white transition hover:from-cyan-400 hover:to-blue-500 disabled:opacity-60"
      >
        {updating ? 'Updating…' : 'Update'}
      </button>
      <button
        type="button"
        onClick={handleDismiss}
        aria-label="Dismiss update notification"
        className="shrink-0 rounded-lg px-2 py-2 text-slate-400 transition hover:bg-slate-800 hover:text-slate-200"
      >
        <svg
          className="h-4 w-4"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
          aria-hidden="true"
        >
          <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </div>
  )
}
