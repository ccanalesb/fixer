import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useScrollToId } from '../useScrollToId'

function Probe({ id }: { id: string }) {
  useScrollToId(id)
  return null
}

let target: HTMLDivElement
let top = 0
const scrolled = vi.fn()

beforeEach(() => {
  vi.useFakeTimers()
  top = 0
  scrolled.mockReset()
  target = document.createElement('div')
  target.id = 'this-app'
  target.getBoundingClientRect = () => ({ top }) as DOMRect
  target.scrollIntoView = () => {
    scrolled()
    top = 0
  }
})

afterEach(() => {
  target.remove()
  vi.useRealTimers()
})

describe('useScrollToId', () => {
  it('scrolls to the element once it is on the page', () => {
    render(<Probe id="this-app" />)
    expect(scrolled).not.toHaveBeenCalled()
    document.body.appendChild(target)
    act(() => void vi.advanceTimersByTime(100))
    expect(scrolled).toHaveBeenCalledTimes(1)
  })

  it('scrolls again when content loading above moves it, then stops once it stays put', () => {
    document.body.appendChild(target)
    render(<Probe id="this-app" />)
    expect(scrolled).toHaveBeenCalledTimes(1)

    top = 2300
    act(() => void vi.advanceTimersByTime(100))
    expect(scrolled).toHaveBeenCalledTimes(2)

    act(() => void vi.advanceTimersByTime(2000))
    top = 500
    act(() => void vi.advanceTimersByTime(100))
    expect(scrolled).toHaveBeenCalledTimes(2)
  })

  it('leaves the page alone once the reader scrolls', () => {
    document.body.appendChild(target)
    render(<Probe id="this-app" />)
    window.dispatchEvent(new Event('wheel'))
    top = 2300
    act(() => void vi.advanceTimersByTime(100))
    expect(scrolled).toHaveBeenCalledTimes(1)
  })
})
