import { Button, Text, View, WebView } from '@tarojs/components'
import Taro, { useRouter } from '@tarojs/taro'
import { useState } from 'react'
import { normalizeExternalUrl } from '../../utils/links'
import './index.scss'

function queryUrl(value?: string): string | null {
  if (!value) {
    return null
  }
  let decoded = value
  try {
    decoded = decodeURIComponent(value)
  } catch {
    decoded = value
  }
  return normalizeExternalUrl(decoded)
}

export default function WebviewPage() {
  const router = useRouter()
  const safeUrl = queryUrl(router.params.url)
  const [failed, setFailed] = useState(false)

  const copyLink = async () => {
    if (!safeUrl) {
      return
    }
    await Taro.setClipboardData({ data: safeUrl })
  }

  if (!safeUrl) {
    return (
      <View className='webview-fallback'>
        <Text className='webview-fallback__title'>这个链接无法打开</Text>
        <Text className='webview-fallback__copy'>
          只支持 http 或 https 网页链接。
        </Text>
      </View>
    )
  }

  if (failed) {
    return (
      <View className='webview-fallback'>
        <Text className='webview-fallback__title'>网页暂时无法打开</Text>
        <Text className='webview-fallback__copy'>
          该域名可能还未加入小程序业务域名，或小程序主体暂不支持 web-view。
        </Text>
        <Button className='webview-fallback__copy-button' onClick={copyLink}>
          复制链接
        </Button>
      </View>
    )
  }

  return (
    <WebView
      src={safeUrl}
      onError={() => {
        setFailed(true)
      }}
    />
  )
}
