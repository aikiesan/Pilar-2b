/**
 * Classes hidden from the legend belong to one ramp: the magnitude classes
 * (q1..q5) and the ratio classes (d1..d5) never carry over to each other.
 */
import { act, renderHook } from '@testing-library/react'
import { useHiddenClasses, type Ramp } from '../components/useHiddenClasses'

describe('useHiddenClasses', () => {
  it('toggles a class and shows them all again', () => {
    const { result } = renderHook(() => useHiddenClasses('magnitude'))
    act(() => result.current.toggle('q5'))
    expect([...result.current.hidden]).toEqual(['q5'])
    act(() => result.current.toggle('q5'))
    expect(result.current.hidden.size).toBe(0)
    act(() => result.current.toggle('q1'))
    act(() => result.current.showAll())
    expect(result.current.hidden.size).toBe(0)
  })

  it('clears the hidden classes when the map switches ramp, and does not bring them back', () => {
    const { result, rerender } = renderHook(({ ramp }: { ramp: Ramp }) => useHiddenClasses(ramp), {
      initialProps: { ramp: 'magnitude' },
    })
    act(() => result.current.toggle('q5'))
    rerender({ ramp: 'ratio' })
    expect(result.current.hidden.size).toBe(0)
    rerender({ ramp: 'magnitude' })
    expect(result.current.hidden.size).toBe(0)
  })
})
