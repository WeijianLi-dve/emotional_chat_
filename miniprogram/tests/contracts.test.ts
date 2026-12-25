import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const root = process.cwd()
const srcRoot = join(root, 'src')

function walk(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry)
    return statSync(path).isDirectory() ? walk(path) : [path]
  })
}

const sourceFiles = walk(srcRoot)
const sourceText = sourceFiles
  .filter((path) => /\.(ts|tsx)$/.test(path))
  .map((path) => readFileSync(path, 'utf8'))
  .join('\n')
const appConfig = readFileSync(join(srcRoot, 'app.config.ts'), 'utf8')

const requiredPages = [
  'pages/chat/index',
  'pages/emotion/index',
  'pages/profile/index',
  'pages/login/index',
  'subpackages/personal/sessions/index',
  'subpackages/personal/growth-plans/index',
  'subpackages/personal/password-reset/index',
  'subpackages/personal/app-lock/index',
  'subpackages/personal/security/index',
  'subpackages/personal/data-privacy/index',
  'subpackages/personal/settings/index'
]

for (const page of requiredPages) {
  const sourcePage =
    page.startsWith('subpackages/')
      ? page.replace('subpackages/personal/', '')
      : page
  const pathInConfig = page.startsWith('subpackages/')
    ? sourcePage
    : page
  assert.ok(
    appConfig.includes(`'${pathInConfig}'`),
    `app.config.ts is missing ${page}`
  )
  const base = join(srcRoot, page)
  assert.ok(existsSync(`${base}.tsx`), `missing page source ${page}.tsx`)
  assert.ok(
    existsSync(`${base}.config.ts`),
    `missing page config ${page}.config.ts`
  )
}

const literalRoutes = new Set<string>()
const routePattern =
  /(?:url|pagePath)\s*:\s*['"`](\/[A-Za-z0-9_?&=./-]+)['"`]/g
for (const match of sourceText.matchAll(routePattern)) {
  literalRoutes.add(match[1].split('?')[0])
}

const declaredRoutes = new Set<string>()
const pagePattern = /'([A-Za-z0-9_/-]+index)'/g
for (const match of appConfig.matchAll(pagePattern)) {
  const page = match[1]
  declaredRoutes.add(
    page.startsWith('pages/') ? `/${page}` : `/subpackages/personal/${page}`
  )
}

for (const route of literalRoutes) {
  if (route.startsWith('/pages/') || route.startsWith('/subpackages/')) {
    assert.ok(
      declaredRoutes.has(route),
      `navigation target is not declared in app.config.ts: ${route}`
    )
  }
}

const apiSource = readFileSync(join(srcRoot, 'services/api.ts'), 'utf8')
const requiredApiContracts = [
  '/auth/refresh',
  '/chat/sessions/',
  '/export?format=',
  '/growth/calendar/day',
  '/growth/plans',
  '/growth/reminders',
  '/memory/users/',
  '/memories/page',
  '/personal/app-lock/reset',
  '/privacy/export',
  '/privacy/account'
]
for (const contract of requiredApiContracts) {
  assert.ok(
    apiSource.includes(contract),
    `API contract missing from miniapp client: ${contract}`
  )
}

const appConfigPath = relative(root, join(srcRoot, 'app.config.ts'))
assert.equal(appConfigPath, 'src/app.config.ts')
console.log('contract tests passed')
