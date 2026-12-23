// Production and previews both use same-origin proxies. Check even the
// lazy chunks so navigation to a rarely visited screen cannot contact live.
const { readdirSync, readFileSync } = require('node:fs')
const { join } = require('node:path')

function check(dir) {
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, item.name)
    if (item.isDirectory()) check(path)
    else if (item.name.endsWith('.js') &&
      /quickcric\.online(?::\d+)?\/(mp|sim)\b/i.test(readFileSync(path, 'utf8'))) {
      throw new Error('Live service address embedded in ' + path + '. Use the current origin.')
    }
  }
}
check(join(__dirname, '../.next/static'))
