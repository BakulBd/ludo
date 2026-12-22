import test from 'node:test'
import assert from 'node:assert/strict'
import { layoutFor } from '../web/src/layout.ts'

test('the match layout follows the space left beside the board', () => {
  for (const [w, h, expected] of [
    [390, 844, 'tall'],
    [360, 640, 'tall'],
    [320, 568, 'tall'],
    [768, 1024, 'tall'],
    [430, 492, 'compact'],
    [340, 335, 'compact'],
    [660, 655, 'compact'],
    [163, 290, 'compact'],
    [528, 445, 'compact wide'],
    [480, 320, 'side slim'],
    [820, 620, 'side slim'],
    [667, 375, 'side slim'],
    [844, 390, 'side'],
    [1440, 900, 'side'],
    [3840, 2160, 'side'],
  ] as const)
    assert.equal(layoutFor(w, h), expected, w + 'x' + h)
})
