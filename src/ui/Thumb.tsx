import { useEffect, useRef } from 'react'
import type { Page } from '../core/model'
import { drawPage, extent, THEMES } from '../core/render'
import { useS } from '../store'
export function Thumb({ page, w = 232, h = 132 }: { page: Page; w?: number; h?: number }) {
  const r = useRef<HTMLCanvasElement>(null), dark = useS(s => s.dark)
  useEffect(() => {
    const c = r.current!, d = devicePixelRatio, g = c.getContext('2d')!, b = extent(page), th = THEMES[dark ? 'escuro' : 'claro']
    c.width = w * d; c.height = h * d; g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = th.board; g.fillRect(0, 0, w, h)
    if (!b) return
    const z = Math.min(1, (w - 20) / b.w, (h - 20) / b.h)
    g.translate(w / 2, h / 2); g.scale(z, z); g.translate(-b.x - b.w / 2, -b.y - b.h / 2); drawPage(g, page, { theme: th })
  }, [page, dark, w, h])
  return <canvas ref={r} style={{ width: w, height: h }} aria-hidden />
}
