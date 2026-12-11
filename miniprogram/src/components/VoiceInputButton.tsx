import { Button, Text, View } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { useEffect, useRef, useState } from 'react'
import {
  ApiError,
  friendlyError,
  transcribeAudio
} from '../services/api'
import './VoiceInputButton.scss'

interface VoiceInputButtonProps {
  disabled?: boolean
  onTranscript: (text: string) => void
}

interface RecorderManager {
  start: (options: Record<string, unknown>) => void
  stop: () => void
  onStop: (
    callback: (result: { tempFilePath: string }) => void
  ) => void
  onError: (callback: (error: { errMsg?: string }) => void) => void
  offStop?: (
    callback: (result: { tempFilePath: string }) => void
  ) => void
  offError?: (callback: (error: { errMsg?: string }) => void) => void
}

export default function VoiceInputButton({
  disabled = false,
  onTranscript
}: VoiceInputButtonProps) {
  const [recording, setRecording] = useState(false)
  const [transcribing, setTranscribing] = useState(false)
  const recorderRef = useRef<RecorderManager | null>(null)
  const recordingRef = useRef(false)
  const transcriptCallbackRef = useRef(onTranscript)

  useEffect(() => {
    transcriptCallbackRef.current = onTranscript
  }, [onTranscript])

  useEffect(() => {
    try {
      const recorder = Taro.getRecorderManager() as unknown as RecorderManager
      recorderRef.current = recorder
      const handleStop = (result: { tempFilePath: string }) => {
        recordingRef.current = false
        setRecording(false)
        if (!result.tempFilePath) {
          return
        }
        setTranscribing(true)
        void transcribeAudio(result.tempFilePath)
          .then((transcription) => {
            const text = String(transcription.text || '').trim()
            if (!text) {
              Taro.showToast({ title: '没有听清，请再说一次', icon: 'none' })
              return
            }
            transcriptCallbackRef.current(text)
          })
          .catch((error) => {
            if (error instanceof ApiError && error.statusCode === 401) {
              Taro.reLaunch({ url: '/pages/login/index' })
              return
            }
            Taro.showToast({
              title:
                error instanceof ApiError && error.statusCode === 503
                  ? '语音识别暂未配置，可先打字'
                  : friendlyError(error),
              icon: 'none'
            })
          })
          .finally(() => setTranscribing(false))
      }
      const handleError = (error: { errMsg?: string }) => {
        recordingRef.current = false
        setRecording(false)
        setTranscribing(false)
        Taro.showToast({
          title: error.errMsg?.includes('auth')
            ? '请在设置中允许使用麦克风'
            : '录音没有完成，请重试',
          icon: 'none'
        })
      }
      recorder.onStop(handleStop)
      recorder.onError(handleError)
      return () => {
        recorder.offStop?.(handleStop)
        recorder.offError?.(handleError)
        if (recordingRef.current) {
          try {
            recorderRef.current?.stop()
          } catch {
            // The page is leaving; no user-facing error is needed.
          }
        }
      }
    } catch {
      recorderRef.current = null
    }
    return undefined
  }, [])

  const toggleRecording = async () => {
    if (disabled || transcribing) {
      return
    }
    const recorder = recorderRef.current
    if (!recorder) {
      Taro.showToast({ title: '当前环境不支持录音', icon: 'none' })
      return
    }
    if (recording) {
      recorder.stop()
      return
    }
    try {
      await Taro.authorize({ scope: 'scope.record' })
      recordingRef.current = true
      setRecording(true)
      recorder.start({
        duration: 60000,
        format: 'mp3',
        sampleRate: 16000,
        encodeBitRate: 48000,
        numberOfChannels: 1
      })
    } catch {
      recordingRef.current = false
      setRecording(false)
      Taro.showModal({
        title: '需要麦克风权限',
        content: '允许录音后，可以把说出的内容转成文字发给我。',
        confirmText: '去设置',
        success: (result) => {
          if (result.confirm) {
            void Taro.openSetting()
          }
        }
      })
    }
  }

  return (
    <Button
      className={`voice-input ${
        recording ? 'voice-input--recording' : ''
      } ${transcribing ? 'voice-input--busy' : ''}`}
      disabled={disabled || transcribing}
      ariaLabel={recording ? '结束语音输入' : '开始语音输入'}
      onClick={() => void toggleRecording()}
    >
      <View className='voice-input__mark'>
        <View />
      </View>
      <Text className='voice-input__label'>
        {transcribing ? '识别中' : recording ? '结束' : '语音'}
      </Text>
    </Button>
  )
}
