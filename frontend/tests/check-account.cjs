// After npm run build, run: node --import tsx tests/check-account.cjs
// Requires MySQL 8's mysqld on PATH. Uses a private, fresh data directory
// and socket, no TCP database listener, and an isolated Next.js instance.
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { execFileSync, spawn } = require('node:child_process')
const { once } = require('node:events')
const fs = require('node:fs')
const net = require('node:net')
const path = require('node:path')
const { setTimeout: sleep } = require('node:timers/promises')
const mysql = require('mysql2/promise')
const { advance, createGame, quickSetup, startChase } = require('../src/game/engine')
const { snapshot } = require('../src/game/save')
const { auth } = require('../src/lib/api')
const { savedToRow } = require('../src/lib/scorecard')
const { getMatchHistory, saveMatch } = require('../src/lib/matchHistory')

function scorecard(seed) {
  const game = createGame(quickSetup(), randomUUID(), seed)
  const finished = advance(startChase(advance(game, 'innings')), 'innings')
  return { ...snapshot(finished), playedAt: new Date(1700000000000 + seed * 1000).toISOString() }
}

async function exercise(origin, db) {
  const http = global.fetch
  let cookie = '', loseAck = false
  async function account(signedIn) {
    for (const path of ['/dashboard', '/leaderboard']) {
      const response = await http(origin + path, { headers: {cookie}, redirect: 'manual', signal: AbortSignal.timeout(10000) })
      assert.equal(response.status, signedIn ? 200 : 307, path)
      if (!signedIn) {
        const target = new URL(response.headers.get('location'), origin)
        assert.equal(target.origin, origin)
        assert.equal(target.pathname, '/auth/login')
        assert.equal(target.searchParams.get('redirect'), path)
      }
      await response.text()
    }
  }
  const data = new Map()
  global.window = {}
  global.localStorage = {
    getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: k => data.delete(k),
  }
  // Pass cookies between the real client helper and the standalone HTTP API.
  global.fetch = async (route, init = {}) => {
    assert.ok(route.startsWith('/api/'))
    const response = await http(origin + route, {
      ...init, headers: { ...init.headers, cookie }, redirect: 'error', signal: AbortSignal.timeout(10000),
    })
    const session = response.headers.get('set-cookie')
    if (session) cookie = session.split(';')[0]
    if (loseAck && route === '/api/match-history' && init.method === 'POST') {
      assert.equal(response.status, 200)
      await response.json()
      throw Error('Simulated lost upload acknowledgement')
    }
    return response
  }
  const path = '/api/match-history'
  const email = randomUUID() + '@example.invalid'
  const password = randomUUID()
  const guest = scorecard(1), saved = scorecard(2), retry = scorecard(3)
  assert.equal((await fetch(path)).status, 401)
  await account(false)
  await saveMatch(guest)
  const first = await auth.signUp(email, password)
  await account(true)
  const checkout = await fetch('/api/stripe/checkout', {method:'POST', body:JSON.stringify({plan:'pro'})})
  assert.equal(checkout.status, 410)
  assert.match((await checkout.json()).error, /checkout is closed/i)
  assert.deepEqual(await getMatchHistory(), { matches:[guest], retry:false })
  await saveMatch(saved)
  assert.equal(data.has('quickcric_matches'), false)
  loseAck = true
  await saveMatch(retry)
  assert.equal((await getMatchHistory()).retry, true)
  assert.equal(JSON.parse(data.get('quickcric_matches'))[0].pendingAccount, first.id)
  loseAck = false
  await auth.signOut()
  await account(false)
  assert.equal((await fetch(path)).status, 401)
  assert.deepEqual(await getMatchHistory(), { matches:[], retry:false })

  // A new account cannot inherit another account's queue or update its rows.
  const other = await auth.signUp(randomUUID() + '@quickcric.online', randomUUID())
  assert.deepEqual(await getMatchHistory(), { matches:[], retry:false })
  assert.deepEqual(await getMatchHistory(other, saved.id), { matches:[], retry:false })
  const post = (rows, account = other.id) => fetch(path, {
    method:'POST', body:JSON.stringify(rows), headers:{'Content-Type':'application/json','X-QuickCric-Account':account},
  })
  assert.equal((await post(savedToRow(scorecard(4)), first.id)).status, 409)
  assert.equal((await post({ ...savedToRow(saved), innings:[{}] })).status, 400)
  const collision = { ...savedToRow(saved), stadium:'Changed' }
  assert.equal((await post([savedToRow(scorecard(5)), collision])).status, 409)
  assert.deepEqual(await (await fetch(path)).json(), [])
  const admin = '/api/admin/overview'
  assert.equal((await fetch(admin)).status, 403)
  await db.execute('INSERT INTO admin_users (user_id) VALUES (?)', [other.id])
  assert.equal((await fetch(admin)).status, 200)

  await auth.signOut()
  await auth.signIn(email, password)
  await account(true)
  const expected = { matches:[retry, saved, guest], retry:false }
  assert.deepEqual(await getMatchHistory(), expected)
  assert.equal(data.has('quickcric_matches'), false)
  assert.deepEqual(await getMatchHistory(), expected)
  assert.equal((await fetch(path)).status, 200)
  assert.equal((await (await fetch(path)).json()).length, 3)
  const newer = Array.from({length:10}, (_, i) => savedToRow(scorecard(20 + i)))
  assert.equal((await post(newer, first.id)).status, 200)
  const recent = await getMatchHistory()
  assert.equal(recent.matches.length, 10)
  assert.ok(recent.matches.every(m => m.id !== saved.id))
  assert.deepEqual(await getMatchHistory(undefined, saved.id), {matches:[saved], retry:false})
  console.log('Passed account redirects, closed checkout, guest adoption, save, lost acknowledgement, retry, re-login, both innings, archived lookup, account isolation, rollback and admin grants')
}

async function main() {
  const build = path.resolve(__dirname, '../.next/standalone')
  assert.ok(fs.existsSync(path.join(build, 'server.js')), 'Run npm run build first')
  const dir = fs.mkdtempSync('/tmp/qc-account-')
  const socketPath = path.join(dir, 'mysql.sock')
  const env = { PATH: process.env.PATH, HOME: dir, TMPDIR: dir }
  const children = []
  let db
  function start(exe, args, vars = {}) {
    const child = spawn(exe, args, { cwd:dir, env:{ ...env, ...vars }, stdio:['ignore','pipe','inherit'] })
    children.unshift(child)
    return child
  }
  try {
    const copy = path.join(dir, 'app')
    fs.cpSync(build, copy, {
      recursive:true, filter: source => {
        assert.ok(!fs.lstatSync(source).isSymbolicLink(), 'Expected a self-contained standalone build')
        return !path.basename(source).startsWith('.env')
      },
    })
    const args = ['--no-defaults', '--datadir=' + dir + '/data', '--tmpdir=' + dir, '--secure-file-priv=NULL']
    execFileSync('mysqld', [...args, '--initialize-insecure'], { cwd:dir, env })
    const server = start('mysqld', [...args, '--socket=' + socketPath, '--pid-file=' + dir + '/mysqld.pid',
      '--skip-networking', '--mysqlx=OFF', '--skip-log-bin', '--default-time-zone=+00:00'])
    for (let i = 0; !db; i++) {
      assert.equal(server.exitCode, null, 'Temporary MySQL did not start')
      try {
        db = await mysql.createConnection({socketPath, user:'root', multipleStatements:true})
      } catch (err) {
        if (i >= 100 || !['ENOENT','ECONNREFUSED'].includes(err.code)) throw err
        await sleep(100)
      }
    }
    await db.query('CREATE DATABASE qc_probe; USE qc_probe;')
    await db.query(fs.readFileSync(path.resolve(__dirname, '../../database/mysql/001_schema.sql'), 'utf8'))
    const reserve = net.createServer().listen(0, '127.0.0.1')
    await once(reserve, 'listening')
    const port = reserve.address().port
    reserve.close()
    await once(reserve, 'close')
    const app = start(process.execPath, [path.join(copy, 'server.js')], {
      DB_SOCKET:socketPath, DB_USER:'root', DB_PASSWORD:'', DB_NAME:'qc_probe',
      HOSTNAME:'127.0.0.1', PORT:String(port), NEXT_TELEMETRY_DISABLED:'1',
    })
    let ready = false
    app.stdout.on('data', chunk => { if (chunk.toString().includes('Ready in')) ready = true })
    for (let i = 0; !ready; i++) {
      assert.ok(app.exitCode === null && i < 150, 'Standalone server did not start')
      await sleep(100)
    }
    await exercise('http://127.0.0.1:' + port, db)
  } finally {
    await db?.end()
    for (const child of children) {
      if (child.exitCode === null && child.signalCode === null) {
        const exited = once(child, 'exit')
        child.kill('SIGTERM')
        await exited
      }
    }
    // Only the fresh private directory created by this process.
    fs.rmSync(dir, {recursive:true, force:true})
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
