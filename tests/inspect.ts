import axe from 'axe-core'
import type { Frame, Page } from 'playwright'

// What a person would notice on any page: things outside the screen, covered, cut off,
// too small to tap, without a name, or hard to read. Also a main button that is out of
// sight, text under a floating button, texts on top of each other, and cut-off sentences.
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
    // A 3D picture that was drawn for another shape looks squashed in its frame.
    for (const el of document.querySelectorAll<HTMLCanvasElement>('.board canvas, .die canvas')) {
      const shape = el.width / el.height / (el.offsetWidth / el.offsetHeight)
      if (Math.abs(shape - 1) > 0.02)
        issues.push(
          `squashed picture ${el.width}×${el.height} in ${el.offsetWidth}×${el.offsetHeight} ` +
            (el.closest('.die') ? 'die' : 'board'),
        )
    }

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
      if (!hit || el.contains(hit) || hit.contains(el) || el.closest('label')?.contains(hit)) {
        // The middle is free. Something see-through may still take the taps near an edge.
        for (const [u, v] of [
          [0.15, 0.25],
          [0.85, 0.25],
          [0.15, 0.75],
          [0.85, 0.75],
        ]) {
          const over = document.elementFromPoint(b.left + b.width * u, b.top + b.height * v)
          if (!over?.closest('canvas') || el.contains(over) || over.contains(el)) continue
          issues.push('partly covered ' + label(el) + ' by ' + label(over))
          break
        }
        continue
      }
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
    // The part of a control that its own scrolling list shows.
    const shown = (el: Element) => {
      const b = el.getBoundingClientRect()
      let { left, right, top, bottom } = b
      for (let p = el.parentElement; p; p = p.parentElement) {
        const s = getComputedStyle(p)
        if (!/auto|scroll/.test(s.overflowX + s.overflowY)) continue
        const c = p.getBoundingClientRect()
        left = Math.max(left, c.left)
        right = Math.min(right, c.right)
        top = Math.max(top, c.top)
        bottom = Math.min(bottom, c.bottom)
      }
      return { left, right, top, bottom }
    }
    // The whole card of a player is a button with other things on top.
    const solid = controls.filter(
      (el) => !el.matches('.cardMenu, .watchAngle, input') && !el.closest('label'),
    )
    solid.forEach((el, i) => {
      const a = shown(el)
      for (const other of solid.slice(i + 1)) {
        if (el.contains(other) || other.contains(el)) continue
        const b = shown(other)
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
    // A player's card is no button for its owner, but nothing may lie on it either.
    for (const card of [...root.querySelectorAll('.playing .score')].filter(visible)) {
      const a = card.getBoundingClientRect()
      if (a.left < -1 || a.right > innerWidth + 1) issues.push('outside the screen ' + label(card))
      for (const el of solid) {
        if (card.contains(el) || el.matches('.seatDie')) continue
        const b = el.getBoundingClientRect()
        if (
          Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 &&
          Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2
        )
          issues.push('overlap ' + label(card) + ' and ' + label(el))
      }
    }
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
      const hidden = style.fontSize === '0px' && !!el.closest('[aria-label]')
      if (parseFloat(style.fontSize) < 11 && !hidden)
        issues.push('tiny text ' + style.fontSize + ' ' + label(el))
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
    // The button a page is there for must be in sight before anybody scrolls.
    // The staff panel is a long page with many forms, so it may scroll.
    if (!document.querySelector('.admin') || dialogs.length)
      for (const el of controls.filter((e) => e.matches('.gold'))) {
        const b = el.getBoundingClientRect()
        const box = (dialogs.at(-1) ?? document.documentElement).getBoundingClientRect()
        const low = Math.min(innerHeight, dialogs.length ? box.bottom : innerHeight)
        if (b.bottom > low + 1 || b.top < Math.max(0, dialogs.length ? box.top : 0) - 1)
          issues.push('main button hidden ' + label(el))
      }

    // A match has no scrolling, so all its parts must fit.
    if (!dialogs.length)
      for (const el of root.querySelectorAll(
        '.playing :is(.score, .turn, .rollPad, .controls, .choices, header)',
      )) {
        const b = el.getBoundingClientRect()
        if (b.width && (b.top < -1 || b.left < -1 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1))
          issues.push('part of the match outside the window ' + label(el))
      }

    // The open emoji tray leaves the die and the turn in sight.
    const tray = root.querySelector('.reactions')
    if (tray && visible(tray)) {
      const t = tray.getBoundingClientRect()
      for (const el of root.querySelectorAll('.rollPad .die, .turn')) {
        const b = el.getBoundingClientRect()
        const w = Math.min(t.right, b.right) - Math.max(t.left, b.left)
        const h = Math.min(t.bottom, b.bottom) - Math.max(t.top, b.top)
        if (visible(el) && w > 3 && h > 3) issues.push('emoji tray over ' + label(el))
      }
    }
    // In a match, somebody always reads whose turn it is or what to do.
    const turn = root.querySelector('.playing .turn')
    if (turn && !dialogs.length) {
      const said = [...turn.querySelectorAll('span:not(.srOnly), em')].some((e) => {
        const b = e.getBoundingClientRect()
        return visible(e) && b.width > 24 && b.height > 8 && !!e.textContent?.trim()
      })
      if (!said) issues.push('the turn line is empty')
    }
    type Line = { el: Element; box: DOMRect }
    const lines: Line[] = []
    const texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    while (texts.nextNode()) {
      const node = texts.currentNode
      const el = node.parentElement!
      if (!node.textContent?.trim() || !visible(el) || el.closest('svg, script, style, .srOnly, option'))
        continue
      const range = document.createRange()
      range.selectNodeContents(node)
      // Only the part that is drawn. A long name ends in dots at the edge of its box.
      const edge = { left: 0, top: -1e6, right: innerWidth, bottom: 1e6 }
      for (let p: Element | null = el; p && p !== root; p = p.parentElement) {
        const s = getComputedStyle(p)
        if (s.overflowX === 'visible' && s.overflowY === 'visible') continue
        const c = p.getBoundingClientRect()
        edge.left = Math.max(edge.left, c.left)
        edge.top = Math.max(edge.top, c.top)
        edge.right = Math.min(edge.right, c.right)
        edge.bottom = Math.min(edge.bottom, c.bottom)
      }
      for (const b of range.getClientRects()) {
        const left = Math.max(b.left, edge.left),
          top = Math.max(b.top, edge.top)
        const box = new DOMRect(
          left,
          top,
          Math.max(0, Math.min(b.right, edge.right) - left),
          Math.max(0, Math.min(b.bottom, edge.bottom) - top),
        )
        if (box.width > 3 && box.height > 3) lines.push({ el, box })
      }
    }
    const inScreen = (x: number, y: number) => x > 0 && y > 0 && x < innerWidth && y < innerHeight
    const related = (a: Element, b: Element) => a.contains(b) || b.contains(a)
    const solidFill = (el: Element, part?: string) => {
      const s = getComputedStyle(el, part)
      const alpha = /rgba?\(([^)]+)\)/.exec(s.backgroundColor)?.[1].split(/[ ,/]+/)[3]
      return (
        s.backgroundImage !== 'none' ||
        (s.backgroundColor !== 'rgba(0, 0, 0, 0)' && (alpha === undefined || parseFloat(alpha) > 0.8))
      )
    }
    // What floats: the nearest part of the page that does not move with the text.
    const float = (el: Element) => {
      for (let p: Element | null = el; p && p !== root; p = p.parentElement)
        if (/fixed|sticky|absolute/.test(getComputedStyle(p).position)) return p
    }
    for (const { el, box } of lines) {
      if (away(el)) continue
      const y = box.top + box.height / 2
      for (const x of [box.left + 3, box.left + box.width / 2, box.right - 3]) {
        if (!inScreen(x, y)) continue
        const hit = document.elementFromPoint(x, y)
        const over = hit && !related(hit, el) && float(hit)
        // A bar hides what scrolls below it. A lone button leaves half a sentence beside it.
        if (over && !over.contains(el) && over.matches('button, a, label') && solidFill(over)) {
          issues.push('text under a button ' + label(el) + ' under ' + label(over))
          break
        }
      }
    }
    for (const [i, a] of lines.entries())
      for (const b of lines.slice(i + 1)) {
        if (related(a.el, b.el) || a.el.parentElement === b.el.parentElement) continue
        // The logo is lettering with a tall line around it.
        if (a.el.closest('.title') || b.el.closest('.title')) continue
        const w = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left)
        const h = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top)
        if (w < 5 || h < Math.min(a.box.height, b.box.height) * 0.4) continue
        const x = Math.max(a.box.left, b.box.left) + w / 2,
          y = Math.max(a.box.top, b.box.top) + h / 2
        if (!inScreen(x, y) || away(a.el) || away(b.el)) continue
        // With something solid between them, only the upper one can be read. That is a bar or a window.
        const common = (() => {
          let p: Element | null = a.el
          while (p && !p.contains(b.el)) p = p.parentElement
          return p
        })()
        let between = false
        for (const from of [a.el, b.el])
          for (let p: Element | null = from; p && p !== common; p = p.parentElement)
            if (float(p) === p && (solidFill(p) || solidFill(p, '::before'))) between = true
        if (!between) issues.push('text over text ' + label(a.el) + ' and ' + label(b.el))
      }
    // A name may end in dots. A sentence or a button may not.
    for (const el of new Set(lines.map((l) => l.el))) {
      for (let p: Element | null = el; p && p !== root; p = p.parentElement) {
        const s = getComputedStyle(p)
        if (s.overflowX === 'visible' && s.webkitLineClamp === 'none') continue
        if (/auto|scroll/.test(s.overflowX + s.overflowY)) break
        const wide = p.scrollWidth > p.clientWidth + 1 && s.textOverflow === 'ellipsis'
        const tall = s.webkitLineClamp !== 'none' && p.scrollHeight > p.clientHeight + 2
        if ((wide || tall) && !p.closest('[dir=auto], .seat b, .score b, .admin, [data-name]'))
          issues.push('cut off ' + label(p))
        break
      }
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
