/**
 * Saves part of the page as a PNG (no library): the element is copied with its computed styles (and its ::before /
 * ::after, e.g. the organisation chart's lines) into an SVG, drawn on a canvas at 2x and downloaded.
 * `hide`: selectors left out of the picture (buttons).
 */
export async function downloadNodePng(node: HTMLElement, name: string, hide: string[] = []) {
  const width = Math.ceil(node.scrollWidth)
  const height = Math.ceil(node.scrollHeight)
  const clone = node.cloneNode(true) as HTMLElement
  const pseudo: string[] = []
  let n = 0
  const copy = (src: Element, dst: Element) => {
    const cs = getComputedStyle(src)
    let css = ''
    for (let i = 0; i < cs.length; i++) {
      const p = cs[i]
      css += `${p}:${cs.getPropertyValue(p)};`
    }
    ;(dst as HTMLElement).setAttribute('style', css)
    for (const which of ['::before', '::after'] as const) {
      const ps = getComputedStyle(src, which)
      const content = ps.getPropertyValue('content')
      if (!content || content === 'none' || content === 'normal') continue
      const cls = `np-${n++}`
      dst.classList.add(cls)
      let pcss = ''
      for (let i = 0; i < ps.length; i++) pcss += `${ps[i]}:${ps.getPropertyValue(ps[i])};`
      pseudo.push(`.${cls}${which}{${pcss}}`)
    }
    const a = Array.from(src.children)
    const b = Array.from(dst.children)
    for (let i = 0; i < a.length; i++) if (b[i]) copy(a[i], b[i])
  }
  copy(node, clone)
  clone.style.width = `${width}px`
  clone.style.height = `${height}px`
  clone.style.overflow = 'visible'
  for (const sel of hide) clone.querySelectorAll(sel).forEach((el) => ((el as HTMLElement).style.display = 'none'))
  const style = document.createElement('style')
  style.textContent = pseudo.join('\n')
  clone.prepend(style)

  const xml = new XMLSerializer().serializeToString(clone)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject x="0" y="0" width="100%" height="100%">${xml}</foreignObject></svg>`
  const img = new Image()
  img.decoding = 'async'
  await new Promise<void>((ok, bad) => {
    img.onload = () => ok()
    img.onerror = () => bad(new Error('Could not draw the picture.'))
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  })
  const scale = 2
  const canvas = document.createElement('canvas')
  canvas.width = width * scale
  canvas.height = height * scale
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = getComputedStyle(document.body).backgroundColor || '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.scale(scale, scale)
  ctx.drawImage(img, 0, 0)
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/png'))
  if (!blob) throw new Error('Could not make the PNG.')
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${name}-${new Date().toLocaleDateString('en-CA')}.png`
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 2000)
}
