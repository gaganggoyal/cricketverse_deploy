const test = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync, existsSync } = require('node:fs')
const { join } = require('node:path')
const { renderToStaticMarkup } = require('react-dom/server')
const { act, create } = require('react-test-renderer')
global.self = global
global.React = require('react')

const retired = {
  '/analytics': '/matches', '/watch': '/match/showcase',
  '/billing': '/', '/referral': '/', '/coach': '/setup', '/fantasy': '/setup',
}

test('retired screens forward to active pages and disappear from the sitemap', async () => {
  const redirects = await require('../next.config').redirects()
  const paths = require('../src/app/sitemap').default().map(entry => new URL(entry.url).pathname)
  for (const [source, destination] of Object.entries(retired)) {
    const rule = redirects.find(entry => entry.source === source)
    assert.equal(rule?.destination, destination, source)
    assert.equal(rule.permanent, false)
    assert.ok(!paths.includes(source), source)
  }
  for (const path of ['/terms', '/privacy', '/match/showcase', '/setup']) assert.ok(paths.includes(path))
  assert.equal(existsSync(join(__dirname, '../public/match3d.html')), false)
})

test('a cached billing screen cannot start checkout for either old offer', async () => {
  const { POST } = require('../src/app/api/stripe/checkout/route')
  for (const priceId of ['price_pro', 'price_elite']) {
    const response = await POST(new Request('https://example.invalid/api/stripe/checkout', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ priceId }),
    }))
    assert.equal(response.status, 410)
    assert.equal(response.headers.get('location'), null)
    assert.match((await response.json()).error, /checkout is closed/i)
  }
})

test('terms and privacy share the readable QuickCric theme and describe guest saves', () => {
  for (const path of ['terms', 'privacy']) {
    const html = renderToStaticMarkup(React.createElement(require('../src/app/' + path + '/page').default))
    assert.match(html, /^<div class="qc">/)
    assert.match(html, /Guest scorecards.*sync to the next account/)
    assert.match(html, /href="\/privacy"/)
    assert.match(html, /href="\/terms"/)
    assert.doesNotMatch(html, /January 2025|Your Address|cricketverse|rgba\(245,240,232|Paid plans/i)
  }
  const css = readFileSync(join(__dirname, '../src/app/arena.css'), 'utf8')
  const theme = css.match(/\.qc\s*,\s*\.qc-wizard\s*\{([^}]+)\}/)[1]
  assert.match(theme, /color:\s*var\(--cream\)/)
  assert.match(theme, /background:\s*var\(--dark\)/)
  const luminance = name => {
    const hex = theme.match(new RegExp('--' + name + ':\\s*#([0-9a-f]{6})', 'i'))[1]
    const [r,g,b] = hex.match(/../g).map(value => {
      const c = parseInt(value, 16) / 255
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    })
    return 0.2126*r + 0.7152*g + 0.0722*b
  }
  for (const name of ['cream', 'muted', 'lime']) {
    const ratio = (luminance(name) + 0.05) / (luminance('dark') + 0.05)
    assert.ok(ratio >= 4.5, name + ' has contrast ' + ratio)
  }
})

test('an unknown address offers Play and saved matches instead of terms', () => {
  const html = renderToStaticMarkup(React.createElement(require('../src/app/not-found').default))
  assert.match(html, /Page not found/)
  assert.match(html, /href="\/">Play QuickCric/)
  assert.match(html, /href="\/matches"/)
  assert.doesNotMatch(html, /Terms of Service/)
})

test('empty and unavailable guest history never fabricate statistics', async () => {
  global.window = { addEventListener() {}, removeEventListener() {} }
  global.localStorage = { getItem: () => null, removeItem() {}, length: 0 }
  const Matches = require('../src/app/matches/page').default
  for (const ok of [true, false]) {
    global.fetch = async () => ({ ok, status: ok ? 200 : 503, json: async () => ({ user: null }) })
    let page
    await act(async () => { page = create(React.createElement(Matches)) })
    const content = JSON.stringify(page.toJSON())
    assert.match(content, ok ? /No completed matches yet/ : /Try again/)
    assert.doesNotMatch(content, /Your cricket stats|win rate|Recent results/i)
    assert.equal(page.root.findAllByType('li').length, 0)
    act(() => page.unmount())
  }
})
