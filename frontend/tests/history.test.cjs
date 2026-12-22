const test = require('node:test')
const assert = require('node:assert/strict')
global.self = global
global.React = require('react')
const { create, act } = require('react-test-renderer')
const { getMatchHistory, getSavedMatches, saveMatch } = require('../src/lib/matchHistory')
const { auth } = require('../src/lib/api')
const { remember, snapshot, persisted } = require('../src/game/save')
const { createGame, quickSetup, startChase, advance } = require('../src/game/engine')
const { newCup, storeCup, loadCup, finishFixture, gameFor } = require('../src/game/cup')
const MatchesPage = require('../src/app/matches/page').default
const key = 'quickcric_matches'
const cupKey = 'quickcric.cup.v1'
const data = new Map()
global.window = { addEventListener(){}, removeEventListener(){} }
global.localStorage = {
  getItem: k => data.get(k) ?? null,
  setItem: (k,v) => data.set(k,v),
  removeItem: k => data.delete(k),
  get length(){ return data.size },
  key: i => [...data.keys()][i],
}
const ok = json => ({ ok:true, json: async()=>json })
const end = advance(startChase(advance(createGame(quickSetup(), 'finished', 11), 'innings')), 'innings')
const match = snapshot(end)
test.beforeEach(() => {
  data.clear()
  global.fetch = async () => ok({ user:null })
})

test('an aborted session lookup cannot erase the final scorecard on reload', async () => {
  let resolve
  global.fetch = () => new Promise(done => { resolve = done })
  const saving = saveMatch(match)
  assert.deepEqual(JSON.parse(data.get(key)), [match])
  resolve(ok({ user:null }))
  await saving
  global.fetch = async () => ok({ user:null })
  assert.deepEqual(await getSavedMatches(), [match])
})

test('an unreadable scorecard cannot break the remaining list or innings view', async () => {
  const broken = structuredClone(match)
  broken.id = 'bad'
  broken.innings[0].bowling[0].economy = 'NaN'
  data.set(key, JSON.stringify([null, {}, broken, match, match,
    {...match, id:'../bad'}, {...match, id:'other', innings:[match.innings[0],null]}]))
  assert.deepEqual(await getSavedMatches(), [match])
  data.set(key, '{')
  assert.deepEqual(await getSavedMatches(), [])
})

test('failed adoption keeps device results visible alongside account scorecards', async () => {
  await saveMatch(match)
  global.fetch = async (path, init) => {
    if(path === '/api/auth/me') return ok({ user:{ id:'current' } })
    if(init.method === 'POST') throw Error('Offline')
    return ok([null, { id:'incomplete' },
      { id:'cloud', played_at:'2024-01-01T00:00:00Z', innings:match.innings }])
  }
  const { matches, retry } = await getMatchHistory()
  assert.equal(retry, true)
  assert.deepEqual(matches.map(m => m.id), ['finished','cloud'])
  assert.deepEqual(JSON.parse(data.get(key)), [{...match, pendingAccount:'current'}])
})

test('a failed session lookup offers retry and keeps the guest card readable', async () => {
  await saveMatch(match)
  global.fetch = async () => { throw Error('Offline') }
  assert.deepEqual(await getMatchHistory(), { matches:[match], retry:true })
})

test('a pending upload stays with its original account when users switch', async () => {
  let account = 'first'
  const posts = []
  global.fetch = async (path, init) => {
    if (path === '/api/auth/me') return ok({user:account ? {id:account} : null})
    assert.equal(init.headers['X-QuickCric-Account'], account)
    if (init.method !== 'POST') return ok([])
    posts.push(account)
    if (posts.length === 1) throw Error('Offline')
    return ok({ saved:1 })
  }
  await saveMatch(match)
  account = null
  assert.deepEqual(await getSavedMatches(), [])
  account = 'second'
  assert.deepEqual(await getSavedMatches(), [])
  assert.deepEqual(posts, ['first'])
  account = 'first'
  assert.deepEqual(await getMatchHistory(), { matches:[match], retry:false })
  assert.deepEqual(posts, ['first', 'first'])
  assert.equal(data.has(key), false)
})

test('an offline finish belongs to the last confirmed account before the first await', async () => {
  global.fetch = async () => ok({ user:{id:'first'} })
  await auth.getUserAndProfile()
  global.fetch = async () => { throw Error('Offline') }
  const saving = saveMatch(match)
  assert.deepEqual(JSON.parse(data.get(key)), [{ ...match, pendingAccount:'first' }])
  await saving
  let account = 'second'
  const uploads = []
  global.fetch = async (path, init) => {
    if (path === '/api/auth/me') return ok({user:{id:account}})
    if (path === '/api/auth/logout') return ok({})
    if (init.method !== 'POST') return ok([])
    uploads.push(init.headers['X-QuickCric-Account'])
    return ok({ saved:1 })
  }
  assert.deepEqual(await getSavedMatches(), [])
  account = 'first'
  assert.deepEqual(await getSavedMatches(), [match])
  assert.deepEqual(uploads, ['first'])
  await auth.signOut()
  global.fetch = async () => { throw Error('Offline') }
  await saveMatch(match)
  assert.deepEqual(JSON.parse(data.get(key)), [match])
})

test('a second account cannot evict a full queue and retries respect the batch limit', async () => {
  const pending = Array.from({length:101}, (_, i) => ({...match, id:'id-' + i, pendingAccount:'first'}))
  data.set(key, JSON.stringify(pending))
  let account = 'second'
  const sizes = []
  global.fetch = async (path, init) => {
    if (path === '/api/auth/me') return ok({user:{id:account}})
    if (init.method !== 'POST') return ok([])
    const body = JSON.parse(init.body)
    const saved = Array.isArray(body) ? body.length : 1
    sizes.push(saved)
    return ok({ saved })
  }
  await auth.getUser()
  await saveMatch({...match, id:'id-0'})
  assert.deepEqual(JSON.parse(data.get(key)), pending)
  account = 'first'
  const history = await getMatchHistory()
  assert.equal(history.retry, false)
  assert.equal(history.matches.length, 10)
  assert.deepEqual(sizes, [1,100,1])
  assert.equal(data.has(key), false)
})

test('a conflicting match ID leaves only that record pending for retry', async () => {
  await saveMatch(match)
  const other = {...match, id:'other'}
  await saveMatch(other)
  global.fetch = async (path, init) => {
    if (path === '/api/auth/me') return ok({user:{id:'first'}})
    if (init.method !== 'POST') return ok([])
    const body = JSON.parse(init.body)
    if (Array.isArray(body) || body.id === 'other') {
      return {ok:false, status:409, json:async () => ({error:'ID unavailable'})}
    }
    return ok({saved:1})
  }
  const {matches,retry} = await getMatchHistory()
  assert.equal(retry, true)
  assert.equal(matches.length, 2)
  assert.deepEqual(JSON.parse(data.get(key)), [{...other,pendingAccount:'first'}])
})

test('a completing upload preserves a second result written by another tab', async () => {
  await saveMatch(match)
  const second = { ...match, id:'second' }
  global.fetch = async (path, init) => {
    if(path === '/api/auth/me') return ok({ user:{ id:'current' } })
    if(init.method === 'POST') {
      data.set(key, JSON.stringify([second, match]))
      return ok({ saved:1 })
    }
    return ok([])
  }
  const { matches } = await getMatchHistory()
  assert.deepEqual(matches.map(m => m.id).sort(), ['finished','second'])
  assert.deepEqual(JSON.parse(data.get(key)), [second])
})

test('history exposes keyboard links to resume, replay and snapshot-only results', async () => {
  remember(end)
  remember(createGame(quickSetup(), 'paused', 12))
  await saveMatch(match)
  await saveMatch({...match, id:'archive'})
  let page
  await act(async () => { page = create(React.createElement(MatchesPage)) })
  const hrefs = page.root.findAllByType('a').map(a => a.props.href)
  for (const path of ['/', '/setup', '/match/paused', '/match/finished', '/result/archive']) {
    assert.ok(hrefs.includes(path), path)
  }
  act(() => page.unmount())
})

test('malformed cups do not hide a valid match or overwrite the stored bracket', () => {
  const cup = newCup('Cup','T5','League',['MI','CSK','KKR','RCB'])
  remember(createGame(quickSetup(), 'older', 13))
  remember(gameFor(cup,cup.fixtures[0]))
  const f = cup.fixtures[0]
  for (const bad of [{}, {...cup, format:'bad'}, {...cup, fixtures:[]},
    ...[null, {...f,a:'__proto__'}, {...f,b:'MIW'}, {...f,score:[null,null]}].map(f => ({...cup, fixtures:[f]}))]) {
    const original = JSON.stringify(bad)
    data.set(cupKey, original)
    assert.equal(loadCup(), null)
    assert.equal(persisted().id, 'older')
    assert.equal(data.get(cupKey), original)
  }
})

test('knockout draws require a replay fixture before the next round', () => {
  const cup = newCup('Cup','T5','Knockout',['MIW','DCW','GGW','RCBW'])
  const first = cup.fixtures[0]
  const score = { runs:48, wickets:4, balls:30 }
  cup.fixtures[0] = { ...first, score:[score, score], winner:null }
  storeCup(cup)
  assert.equal(loadCup(), null)
  cup.fixtures.push({...first, id:'replay', a:first.b, b:first.a})
  storeCup(cup)
  assert.deepEqual(loadCup(), cup)
})

test('all competition types survive reloading after each result', () => {
  for (const mode of ['League','Groups','Knockout']) {
    const teams = ['MI','CSK','KKR','RCB','GT','DC','RR','SRH'].slice(0, mode==='League' ? 4 : 8)
    let cup = newCup('Cup', 'T5', mode, teams)
    for (let i=0; i<30; i++) {
      const f = cup.fixtures.find(f=>!f.score)
      if (!f) break
      f.seed = 100 + i
      cup = finishFixture(cup, gameFor(cup, f))
      assert.equal(storeCup(cup), true)
      assert.deepEqual(loadCup(), cup)
      cup = loadCup()
    }
    assert.equal(cup.fixtures.at(-1).stage, 'Final')
    assert.ok(cup.fixtures.at(-1).winner)
  }
})
