const test = require('node:test')
const assert = require('node:assert/strict')
global.self = global
global.React = require('react')
const { create, act } = require('react-test-renderer')
const { AppRouterContext } = require('next/dist/shared/lib/app-router-context.shared-runtime')
const storage = new Map()
global.localStorage = global.sessionStorage = {
  getItem: k => storage.get(k) ?? null,
  setItem: (k, v) => storage.set(k, v),
  removeItem: k => storage.delete(k),
}
global.window = { addEventListener(){}, removeEventListener(){} }
const Dashboard = require('../src/app/dashboard/page').default
const { advance, createGame, quickSetup, startChase } = require('../src/game/engine')
const { remember } = require('../src/game/save')

const user = { id:'active', email:'player@example.invalid' }
const ok = body => ({ ok:true, json:async () => body })
const profile = { display_name:'Player', matches_played:999 }
const auth = () => ok({ user, profile })
const innings = teamName => ({ teamName, score:48, wickets:2, overs:'5.0', batting:[], bowling:[] })
const tied = {
  id:'tied', format:'T5', played_at:'2025-08-12T00:00:00Z',
  innings:[innings('Blues'), innings('Reds')], winner_name:'Match tied',
}
const won = {
  ...tied, id:'replay', played_at:'2025-08-13T00:00:00Z',
  innings:[{ ...innings('Blues'), score:51 }, innings('Reds')], winner_name:'Blues', margin:'3 runs',
}
const legacy = {
  id:'old', user_id:user.id, format:'T5', created_at:'2025-01-01T00:00:00Z', status:'complete',
  team_a_name:'Stars', team_b_name:'Royals', winner:'B', win_margin:'2 wickets',
  innings1_score:40, innings1_wickets:3, innings2_score:41, innings2_wickets:8,
}
const text = node => typeof node === 'string' ? node : node.children.map(text).join('')
const links = root => root.findAllByType('a').map(a => a.props.href)
test.beforeEach(() => storage.clear())

async function render(t, fetch, router = {}) {
  global.fetch = fetch
  let view
  await act(async () => {
    view = create(React.createElement(AppRouterContext.Provider, { value:router }, React.createElement(Dashboard)))
  })
  t.after(() => act(() => view.unmount()))
  return view.root
}

test('dashboard merges distinct recent matches and opens account scorecards, replays and public summaries', async t => {
  const game = advance(startChase(advance(createGame(quickSetup(), 'replay', 17), 'innings')), 'innings')
  remember(game)
  let lookups = 0
  const root = await render(t, async (url, init) => {
    if (url === '/api/auth/me') { lookups++; return auth() }
    if (url.startsWith('/api/matches?')) return ok([
      { ...legacy, id:'tied', team_a_name:'Duplicate' },
      { ...legacy, is_public:1, share_token:'public-match' },
      { ...legacy, id:'older', winner:'tie', win_margin:null, innings2_score:40 },
      { ...legacy, id:'other', user_id:'other', team_a_name:'Unrelated' },
    ])
    if (url.startsWith('/api/match-history?')) {
      assert.equal(init.headers['X-QuickCric-Account'], user.id)
      return ok([tied, won])
    }
    assert.fail(url)
  })
  assert.equal(lookups, 1)
  assert.equal(root.findAllByType('li').length, 4)
  assert.match(text(root), /4 shown · 4 completed · 2 tied/)
  assert.match(text(root), /Blues won by 3 runs/)
  assert.match(text(root), /Royals won by 2 wickets/)
  assert.equal(text(root).match(/Match tied/g).length, 2)
  assert.doesNotMatch(text(root), /999|Duplicate|Unrelated|tie won|tied won/)
  assert.deepEqual(links(root), ['/', '/matches', '/match/replay', '/result/tied', '/share/public-match'])
})

test('dashboard shows available cards during a failed sync and retries without duplicate rows', async t => {
  let offline = true
  const root = await render(t, async url => {
    if (url === '/api/auth/me') return auth()
    if (url.startsWith('/api/matches?')) return ok([legacy])
    if (offline) throw Error('Network unavailable')
    return ok([tied])
  })
  assert.match(text(root), /Some matches could not sync/)
  assert.match(text(root), /Royals won/)
  assert.doesNotMatch(text(root), /No matches yet/)
  offline = false
  const retry = root.findAllByType('button').find(b => text(b) === 'Try again')
  await act(async () => retry.props.onClick())
  assert.doesNotMatch(text(root), /could not sync/)
  assert.match(text(root), /2 shown · 2 completed · 1 tied/)
  assert.ok(links(root).includes('/result/tied'))
})

test('guest dashboard redirects before requesting either account history', async t => {
  const requests = []
  let route
  const root = await render(t, async url => {
    requests.push(url)
    return ok({ user:null, profile:null })
  }, { replace: path => { route = path } })
  assert.equal(route, '/auth/login')
  assert.deepEqual(requests, ['/api/auth/me'])
  assert.equal(root.findAllByType('li').length, 0)
})

test('a failed sign-out warns the player and the retry clears account results', async t => {
  let first = true, route
  const root = await render(t, async url => {
    if (url === '/api/auth/me') return auth()
    if (url === '/api/auth/logout') {
      if (first) { first = false; throw Error('Offline') }
      return ok({ ok:true })
    }
    return ok(url.startsWith('/api/matches?') ? [] : [won])
  }, { replace: path => { route = path } })
  const signOut = () => root.findAllByType('button').find(b => text(b) === 'Sign out').props.onClick()
  await act(signOut)
  assert.equal(route, undefined)
  assert.match(text(root), /Could not confirm sign-out/)
  await act(signOut)
  assert.equal(route, '/')
  assert.doesNotMatch(text(root), /Could not confirm sign-out|Blues/)
})

test('another tab signing out invalidates in-flight history before a late response arrives', async t => {
  const events = new EventTarget()
  const original = global.window
  global.window = events
  t.after(() => { global.window = original })
  let signedIn = true, finish, route
  const root = await render(t, async url => {
    if (url === '/api/auth/me') return signedIn ? auth() : ok({user:null})
    if (url.startsWith('/api/matches?')) return ok([])
    return new Promise(resolve => { finish = resolve })
  }, { replace: path => { route = path } })
  signedIn = false
  await act(async () => {
    events.dispatchEvent(Object.assign(new Event('storage'), {key:'quickcric.history.owner'}))
    finish(ok([won]))
  })
  assert.equal(route, '/auth/login')
  assert.doesNotMatch(text(root), /Blues|Player/)
})

test('a failed account lookup offers retry without sending a signed-in player to login', async t => {
  let offline = true, route
  const root = await render(t, async url => {
    if (offline) throw Error('Network unavailable')
    if (url === '/api/auth/me') return auth()
    if (url.startsWith('/api/matches?')) throw Error('Old matches unavailable')
    return ok([tied])
  }, { replace: path => { route = path } })
  assert.equal(route, undefined)
  assert.match(text(root), /Could not load your account/)
  offline = false
  const retry = root.findAllByType('button').find(b => text(b) === 'Try again')
  await act(async () => retry.props.onClick())
  assert.doesNotMatch(text(root), /Could not load your account/)
  assert.ok(links(root).includes('/result/tied'))
  assert.match(text(root), /Some matches could not sync/)
})
