import Taro from '@tarojs/taro'

interface WechatFileRuntime {
  shareFileMessage?: (options: {
    filePath: string
    fileName: string
    success?: () => void
    fail?: (error: { errMsg?: string }) => void
  }) => void
}

export interface ExportFileResult {
  tempFilePath: string
  fileName: string
}

export async function shareOrCopyExport(
  file: ExportFileResult
): Promise<'shared' | 'copied'> {
  const runtime = (globalThis as unknown as { wx?: WechatFileRuntime }).wx
  if (typeof runtime?.shareFileMessage === 'function') {
    try {
      await new Promise<void>((resolve, reject) => {
        runtime.shareFileMessage?.({
          filePath: file.tempFilePath,
          fileName: file.fileName,
          success: resolve,
          fail: reject
        })
      })
      return 'shared'
    } catch {
      // Fall back to a local copy entry below.
    }
  }

  const content = await Taro.getFileSystemManager().readFile({
    filePath: file.tempFilePath,
    encoding: 'utf8'
  })
  await Taro.setClipboardData({ data: String(content) })
  return 'copied'
}
