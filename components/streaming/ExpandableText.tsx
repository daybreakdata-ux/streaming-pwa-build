'use client'

import { useState } from 'react'
import { cn } from '@/lib/utils'

interface ExpandableTextProps {
  text: string
  className?: string
  collapsedLines?: 2 | 3
  threshold?: number
}

// Long text starts clamped to a few lines with a "Read more" toggle;
// short text renders as-is with no toggle.
export function ExpandableText({ text, className, collapsedLines = 3, threshold = 220 }: ExpandableTextProps) {
  const [expanded, setExpanded] = useState(false)
  const isLong = text.length > threshold

  if (!isLong) {
    return <p className={className}>{text}</p>
  }

  return (
    <div>
      <p className={cn(className, !expanded && (collapsedLines === 2 ? 'line-clamp-2' : 'line-clamp-3'))}>
        {text}
      </p>
      <button
        onClick={() => setExpanded(!expanded)}
        className="mt-1 text-sm font-medium text-cyan-400 hover:text-cyan-300 transition-colors"
      >
        {expanded ? 'Show less' : 'Read more'}
      </button>
    </div>
  )
}
