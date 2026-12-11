const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..')
const errors = []

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8')
}

function envValue(source, name) {
  const match = source.match(new RegExp(`^${name}="?([^"\\n]+)"?`, 'm'))
  return match?.[1]?.trim() || ''
}

const productionEnv = read('.env.production')
const apiUrl = envValue(productionEnv, 'TARO_APP_API_URL')
const appId = envValue(productionEnv, 'TARO_APP_ID')
if (!apiUrl.startsWith('https://')) {
  errors.push('生产 TARO_APP_API_URL 必须是 HTTPS 地址')
}
if (/localhost|127\.0\.0\.1|192\.168\.|10\.0\./.test(apiUrl)) {
  errors.push('生产 API 地址不能是本地或局域网地址')
}
if (!/^wx[a-z0-9]{8,}$/i.test(appId)) {
  errors.push('生产 TARO_APP_ID 格式无效')
}

const builtAppPath = path.join(root, 'dist', 'app.json')
if (!fs.existsSync(builtAppPath)) {
  errors.push('缺少 dist/app.json，请先运行微信小程序生产构建')
} else {
  const builtApp = JSON.parse(fs.readFileSync(builtAppPath, 'utf8'))
  const pages = new Set(builtApp.pages || [])
  for (const page of [
    'pages/chat/index',
    'pages/emotion/index',
    'pages/profile/index'
  ]) {
    if (!pages.has(page)) {
      errors.push(`生产构建缺少主页面 ${page}`)
    }
  }
  const personal = (builtApp.subpackages || []).find(
    (item) => item.root === 'subpackages/personal'
  )
  for (const page of [
    'growth-plans/index',
    'app-lock/index',
    'security/index',
    'data-privacy/index',
    'password-reset/index'
  ]) {
    if (!personal?.pages?.includes(page)) {
      errors.push(`生产构建缺少个人中心页面 ${page}`)
    }
  }
}

const appConfig = read('src/app.config.ts')
if (!appConfig.includes("requiredPrivateInfos: ['getLocation']")) {
  errors.push('缺少定位隐私接口声明')
}
const voiceInput = read('src/components/VoiceInputButton.tsx')
if (!voiceInput.includes("Taro.authorize({ scope: 'scope.record' })")) {
  errors.push('语音输入缺少麦克风授权调用')
}

const checklist = read('tests/release-checklist.md')
if (!checklist.includes('iOS 和 Android 微信真机')) {
  errors.push('缺少 iOS/Android 真机验收清单')
}

function walk(directory) {
  return fs.readdirSync(directory).flatMap((entry) => {
    const filePath = path.join(directory, entry)
    return fs.statSync(filePath).isDirectory()
      ? walk(filePath)
      : [filePath]
  })
}

if (fs.existsSync(path.join(root, 'dist'))) {
  for (const filePath of walk(path.join(root, 'dist'))) {
    if (!filePath.endsWith('.js')) {
      continue
    }
    const source = fs.readFileSync(filePath, 'utf8')
    if (/\bprocess\.(env|platform|browser|version)\b/.test(source)) {
      errors.push(
        `构建产物残留 Node process 引用：${path.relative(root, filePath)}`
      )
    }
  }
}

if (errors.length) {
  console.error('发布检查未通过：')
  for (const error of errors) {
    console.error(`- ${error}`)
  }
  process.exit(1)
}

console.log('release checks passed')
