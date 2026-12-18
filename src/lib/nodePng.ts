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
  style.textContent = (await embeddedFonts()) + pseudo.join('\n')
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

/** the page's own fonts (Latin), inlined — a picture drawn from SVG can't load them by itself, and the text would wrap differently */
async function embeddedFonts() {
  const faces: string[] = []
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList
    try {
      rules = sheet.cssRules
    } catch {
      continue
    }
    for (const r of Array.from(rules)) if (r instanceof CSSFontFaceRule && (!r.style.getPropertyValue('unicode-range') || /U\+0+-0*FF\b/i.test(r.cssText))) faces.push(r.cssText)
  }
  const out = await Promise.all(
    faces.map(async (css) => {
      const urls = [...css.matchAll(/url\(["']?([^"')]+)["']?\)/g)].map((m) => m[1])
      for (const u of urls) {
        try {
          const blob = await (await fetch(new URL(u, location.href))).blob()
          const data = await new Promise<string>((ok) => {
            const fr = new FileReader()
            fr.onload = () => ok(String(fr.result))
            fr.readAsDataURL(blob)
          })
          css = css.split(u).join(data)
        } catch {
          /* that font stays out */
        }
      }
      return css
    }),
  )
  return out.join('\n')
}
