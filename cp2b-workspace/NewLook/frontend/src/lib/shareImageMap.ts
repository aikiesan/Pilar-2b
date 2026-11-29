/**
 * The map on the share image (PR 5a design, section 3): the outlines /profile
 * already serves (projected, simplified), drawn as the municipality in
 * terra-600 over its neighbours in grey, with the state border as a line.
 * Labels, the seat dot and the scale are left out: at thumbnail size they are
 * unreadable. No map rather than a broken one.
 */
import type { ProfileMap } from '@/lib/profileData'

export interface ShareMapPath {
  d: string
  fill: string
  stroke: string
  strokeWidth: number
}

// The app's tokens: terra-600, line, ink, paper.
const SELF = '#00573A'
const NEIGHBOUR = '#E3E8EA'
const BORDER = '#1E3E4C'
const PAPER = '#FFFFFF'

export function shareMapShapes(map: ProfileMap | null | undefined): { viewBox: string; paths: ShareMapPath[] } | null {
  if (!map?.self?.d) return null
  return {
    viewBox: map.viewbox,
    paths: [
      ...map.neighbours
        .filter((n) => n.d)
        .map((n) => ({ d: n.d, fill: NEIGHBOUR, stroke: PAPER, strokeWidth: 1.5 })),
      ...map.states.filter((s) => s.d).map((s) => ({ d: s.d, fill: 'none', stroke: BORDER, strokeWidth: 2 })),
      { d: map.self.d, fill: SELF, stroke: PAPER, strokeWidth: 2 },
    ],
  }
}
