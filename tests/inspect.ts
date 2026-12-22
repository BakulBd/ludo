import axe from 'axe-core'
import type { Frame, Page } from 'playwright'

// What a person would notice on any page: things outside the screen, covered, cut off,
// too small to tap, without a name, or hard to read.
export async function inspect(page: Page | Frame): Promise<string[]> {
  const found = await page.evaluate(() => {
    const issues: string[] = []
    const label = (el: Element) =>
      el.tagName.toLowerCase() +
      (typeof el.className === 'string' && el.className
        ? '.' + el.className.trim().split(/\s+/).join('.')
        : '') +
      ' "' +
      (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 32) +
      '"'
    const dialogs = [...document.querySelectorAll('dialog[open]')]
    const root: Element =
      dialogs.at(-1) ?? document.querySelector('.result:not([hidden])')?.parentElement ?? document.body
    const visible = (el: Element) => {
      if (
        !el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true })
      )
        return false
      const b = el.getBoundingClientRect()
      return b.width > 1 && b.height > 1 && !el.closest('[inert], .srOnly, [aria-hidden=true]')
    }
    // Something inside its own sideways scroller may continue past the edge.
    const scroller = (el: Element) => {
      for (let p = el.parentElement; p; p = p.parentElement) {
        const x = getComputedStyle(p).overflowX
        if ((x === 'auto' || x === 'scroll') && p.scrollWidth > p.clientWidth + 1) return p
      }
    }
    // Scrolled out of its own list, so nobody sees or taps it now.
    const away = (el: Element) => {
      const b = el.getBoundingClientRect()
      const y = b.top + b.height / 2
      for (let p = el.parentElement; p; p = p.parentElement) {
        if (getComputedStyle(p).overflowY === 'visible') continue
        const c = p.getBoundingClientRect()
        if (y < c.top || y > c.bottom) return true
      }
    }
    if (document.documentElement.scrollWidth > innerWidth + 1)
      issues.push('page is ' + document.documentElement.scrollWidth + ' wide on ' + innerWidth)

    const controls = [
      ...root.querySelectorAll<HTMLElement>(
        'button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button]',
      ),
    ].filter(visible)
    for (const el of controls) {
      const b = el.getBoundingClientRect()
      const inText = el.matches('a') && getComputedStyle(el).display === 'inline'
      const box = el.matches('input') ? (el.closest('label') ?? el).getBoundingClientRect() : b
      if (!inText && (box.width < 32 || box.height < 32))
        issues.push('small ' + Math.round(box.width) + '×' + Math.round(box.height) + ' ' + label(el))
      if ((b.left < -1 || b.right > innerWidth + 1) && !scroller(el))
        issues.push('outside the screen ' + label(el))
      const x = b.left + b.width / 2,
        y = b.top + b.height / 2
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue
      const hit = document.elementFromPoint(x, y)
      // The die may lie on a player's card.
      if (el.matches('.cardMenu, .seatDie') && hit?.closest('.seatDie, .watchAngle')) continue
      if (!hit || el.contains(hit) || hit.contains(el) || el.closest('label')?.contains(hit)) continue
      // A bar that stays in view may cover what scrolls below it.
      let fixed = false
      for (let p: Element | null = hit; p && p !== root; p = p.parentElement)
        if (/fixed|sticky/.test(getComputedStyle(p).position)) fixed = true
      if (!fixed && !scroller(el) && !away(el)) {
        const clip = el.parentElement!.closest('.messages, section, .audienceList, .guideSections')
        const c = clip?.getBoundingClientRect()
        if (!c || (y > c.top && y < c.bottom)) issues.push('covered ' + label(el) + ' by ' + label(hit))
      }
    }
    // The whole card of a player is a button with other things on top.
    const solid = controls.filter(
      (el) => !el.matches('.cardMenu, .watchAngle, input') && !el.closest('label'),
    )
    solid.forEach((el, i) => {
      const a = el.getBoundingClientRect()
      for (const other of solid.slice(i + 1)) {
        if (el.contains(other) || other.contains(el)) continue
        const b = other.getBoundingClientRect()
        const w = Math.min(a.right, b.right) - Math.max(a.left, b.left)
        const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
        const floats = [el, other].some((e) => {
          for (let p: Element | null = e; p && p !== root; p = p.parentElement)
            if (/fixed|sticky/.test(getComputedStyle(p).position)) return true
        })
        const text = [el, other].every((e) => getComputedStyle(e).display === 'inline')
        if (w > 4 && h > 4 && !floats && !text && !away(el) && !away(other))
          issues.push('overlap ' + label(el) + ' and ' + label(other))
      }
    })
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    const seen = new Set<Element>()
    while (walker.nextNode()) {
      const node = walker.currentNode
      const el = node.parentElement!
      if (!node.textContent?.trim() || seen.has(el) || !visible(el) || el.closest('svg, script, style'))
        continue
      seen.add(el)
      const style = getComputedStyle(el)
      const range = document.createRange()
      range.selectNodeContents(node)
      const t = range.getBoundingClientRect()
      if (parseFloat(style.fontSize) < 11) issues.push('tiny text ' + style.fontSize + ' ' + label(el))
      if (
        (t.left < -1 || t.right > innerWidth + 1) &&
        !scroller(el) &&
        style.textOverflow !== 'ellipsis' &&
        !el.closest('.logo, .title')
      )
        issues.push('text outside the screen ' + label(el))
      const holder = el.closest('button, a, summary, .tile, .score, .toast')
      if (!holder || el.closest('.srOnly')) continue
      const h = holder.getBoundingClientRect()
      let clipped = false
      for (let p: Element | null = el; p && p !== holder.parentElement; p = p.parentElement) {
        const s = getComputedStyle(p)
        if (s.textOverflow === 'ellipsis' || s.webkitLineClamp !== 'none') clipped = true
      }
      if (
        !clipped &&
        (t.left < h.left - 2 || t.right > h.right + 2 || t.top < h.top - 3 || t.bottom > h.bottom + 3)
      )
        issues.push('text leaves its box ' + label(holder))
    }
    return issues
  })
  await page.evaluate(axe.source)
  const rules = await page.evaluate(async () => {
    const run = (window as unknown as Window & { axe: typeof import('axe-core') }).axe
    const dialog = [...document.querySelectorAll('dialog[open]')].at(-1)
    const { violations } = await run.run(dialog ?? document, {
      runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
      resultTypes: ['violations'],
    })
    return violations.flatMap((v) =>
      v.nodes
        // A bar that stays in view covers what scrolls below it, and the die says its number itself.
        .filter((n) => !/partially obscured/.test(n.any[0]?.message ?? '') && !n.html.includes('rollPad'))
        .map((n) => v.id + ' ' + n.target.join(' ') + ' ' + (n.any[0]?.message ?? '').slice(0, 150)),
    )
  })
  return [...new Set([...found, ...rules])]
}
