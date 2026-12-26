import React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import ptBR from '../../../messages/pt-BR.json'
import MapTour, { MapTourButton, fittingAnchor } from './MapTour'
import { saveConsent } from '@/lib/consent'

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'))

const TOUR = ptBR.Map.tour

/** Mounts the tour with its button and lets the first-visit delay run out. */
async function mount() {
  const view = render(
    <>
      <MapTourButton />
      <MapTour />
    </>,
  )
  await act(async () => {
    jest.advanceTimersByTime(1500)
  })
  return view
}

const click = async (name: string) => {
  fireEvent.click(screen.getByRole('button', { name }))
  await act(async () => {})
}
const offer = () => screen.queryByRole('dialog', { name: TOUR.offer.title })
const tour = () => screen.queryByRole('heading', { name: TOUR.steps.welcome.title })

describe('MapTour', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    window.localStorage.clear()
    window.sessionStorage.clear()
    saveConsent('essential')
  })
  afterEach(() => jest.useRealTimers())

  it('on the first visit Metaninho offers the guide, and the guide opens on accepting', async () => {
    await mount()
    expect(offer()).toHaveTextContent(TOUR.offer.body)
    expect(tour()).not.toBeInTheDocument()
    await click(TOUR.offer.start)
    expect(offer()).not.toBeInTheDocument()
    expect(tour()).toBeInTheDocument()
    // jsdom lays nothing out, so only the centered steps remain: welcome and click.
    expect(screen.getByText('1 de 2')).toBeInTheDocument()
  })

  it('waits for the cookie choice, so the banner never covers the offer', async () => {
    window.localStorage.clear()
    await mount()
    expect(offer()).not.toBeInTheDocument()
    await act(async () => {
      saveConsent('all')
    })
    await act(async () => {
      jest.advanceTimersByTime(1500)
    })
    expect(offer()).toBeInTheDocument()
  })

  it('"Agora não" hides the offer for this visit only', async () => {
    await mount()
    await click(TOUR.offer.later)
    expect(offer()).not.toBeInTheDocument()
    expect(window.sessionStorage.getItem('pilar2b-map-tour-later')).not.toBeNull()
    expect(window.localStorage.getItem('pilar2b-map-tour-done')).toBeNull()
  })

  it('"Não mostrar novamente" stops the offer on later visits', async () => {
    const { unmount } = await mount()
    await click(TOUR.never)
    expect(offer()).not.toBeInTheDocument()
    unmount()
    window.sessionStorage.clear()
    await mount()
    expect(offer()).not.toBeInTheDocument()
  })

  it('the guide button opens the tour at any time, and its close button ends it', async () => {
    window.localStorage.setItem('pilar2b-map-tour-done', '1')
    await mount()
    expect(offer()).not.toBeInTheDocument()
    await click(TOUR.open)
    expect(tour()).toBeInTheDocument()
    await click(TOUR.close)
    expect(tour()).not.toBeInTheDocument()
  })
  it('from a scope without the controls, switches scope first and starts once it has rendered', async () => {
    const prepare = jest.fn()
    const view = render(
      <>
        <MapTourButton />
        <MapTour prepare={prepare} />
      </>,
    )
    await click(TOUR.open)
    expect(prepare).toHaveBeenCalledTimes(1)
    expect(tour()).not.toBeInTheDocument()
    // The host switched scope: prepare is gone, and the tour starts after the controls mount.
    view.rerender(
      <>
        <MapTourButton />
        <MapTour />
      </>,
    )
    await act(async () => {
      jest.advanceTimersByTime(500)
    })
    expect(tour()).toBeInTheDocument()
  })

  it('counts the steps in the closed tabs, and opens the tab each step talks about', async () => {
    window.localStorage.setItem('pilar2b-map-tour-done', '1')
    // jsdom lays nothing out: here an element shows when nothing above it is hidden.
    const rects = jest
      .spyOn(HTMLElement.prototype, 'getClientRects')
      .mockImplementation(function (this: HTMLElement) {
        return (this.closest('[hidden]') ? [] : [{}]) as unknown as DOMRectList
      })
    const onShowTab = jest.fn()
    function Host() {
      const [tab, setTab] = React.useState('layers')
      return (
        <>
          <MapTourButton />
          <aside data-map-dock="">
            <div hidden={tab !== 'potential'}><div data-tour="map-metric" /></div>
            <div hidden={tab !== 'analyses'}><div data-tour="map-tools" /></div>
          </aside>
          <MapTour onShowTab={(next) => { onShowTab(next); setTab(next) }} />
        </>
      )
    }
    render(<Host />)
    await click(TOUR.open)
    // welcome, metric, tools, click and the guide's own button.
    expect(screen.getByText('1 de 5')).toBeInTheDocument()
    await click(TOUR.next)
    await act(async () => {
      jest.advanceTimersByTime(500)
    })
    expect(onShowTab).toHaveBeenLastCalledWith('potential')
    rects.mockRestore()
  })

  it('points at the tab\'s visible part when a control is taller than it', () => {
    render(<div role="tabpanel"><div data-testid="control" /></div>)
    const pane = screen.getByRole('tabpanel')
    const control = screen.getByTestId('control')
    const height = (el: HTMLElement, value: number) => {
      el.getBoundingClientRect = () => ({ height: value }) as DOMRect
    }
    height(pane, 300)
    height(control, 500)
    expect(fittingAnchor(control)).toBe(pane)
    height(control, 200)
    expect(fittingAnchor(control)).toBe(control)
  })
})
