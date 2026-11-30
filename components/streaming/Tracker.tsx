'use client'

import { useEffect } from 'react'
import { initTracker } from '@/lib/streamhub-tracker'

export function Tracker() {
  useEffect(() => {
    initTracker()
  }, [])
  return null
}
