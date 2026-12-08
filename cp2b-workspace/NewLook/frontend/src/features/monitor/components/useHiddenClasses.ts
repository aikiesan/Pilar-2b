'use client'

import { useCallback, useState } from 'react'
import type { ClassKey } from '../lib/classes'

/** The magnitude classes (q1..q5) or the ratio classes (d1..d5). */
export type Ramp = 'magnitude' | 'ratio'

/**
 * The classes the reader hid in the legend. They belong to the ramp they were hidden on, so a
 * switch between magnitude and ratio starts with every class shown (and switching back does not
 * hide them again).
 */
export function useHiddenClasses(ramp: Ramp) {
  const [state, setState] = useState<{ ramp: Ramp; hidden: ReadonlySet<ClassKey> }>(() => ({ ramp, hidden: new Set() }))
  // Adjusted while rendering (not in an effect), as React advises for state that follows a prop.
  if (state.ramp !== ramp) setState({ ramp, hidden: new Set() })

  const toggle = useCallback((key: ClassKey) => {
    setState(prev => {
      const next = new Set(prev.hidden)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return { ramp: prev.ramp, hidden: next }
    })
  }, [])
  const showAll = useCallback(() => setState(prev => ({ ramp: prev.ramp, hidden: new Set() })), [])

  return { hidden: state.ramp === ramp ? state.hidden : EMPTY, toggle, showAll }
}

const EMPTY: ReadonlySet<ClassKey> = new Set()
