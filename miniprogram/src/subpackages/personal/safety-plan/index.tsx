import { Button, Text, Textarea, View } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import { useRef, useState } from 'react'
import {
  ApiError,
  friendlyError,
  getSafetyPlan,
  saveSafetyPlan
} from '@/services/api'
import { clearAuth, getToken } from '@/services/storage'
import type { SafetyPlan } from '@/types/api'
import { formatSessionTime } from '@/utils/format'
import './index.scss'

function linesFrom(value: string): string[] {
  const unique = new Set<string>()
  value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .forEach((line) => unique.add(line.slice(0, 200)))
  return [...unique].slice(0, 20)
}

function textFromLines(lines: string[]): string {
  return Array.isArray(lines) ? lines.join('\n') : ''
}

export default function SafetyPlanPage() {
  const [warningText, setWarningText] = useState('')
  const [copingText, setCopingText] = useState('')
  const [environment, setEnvironment] = useState('')
  const [professionalContacts, setProfessionalContacts] = useState<
    Array<Record<string, unknown>>
  >([])
  const [updatedAt, setUpdatedAt] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const hasLoadedPlanRef = useRef(false)
  const hasPlanContent = Boolean(
    warningText.trim() || copingText.trim() || environment.trim()
  )

  const routeToLogin = () => {
    clearAuth()
    Taro.reLaunch({ url: '/pages/login/index' })
  }

  const applyPlan = (plan: SafetyPlan) => {
    setWarningText(textFromLines(plan.warning_signs))
    setCopingText(textFromLines(plan.coping_steps))
    setEnvironment(plan.safe_environment || '')
    setProfessionalContacts(
      Array.isArray(plan.professional_contacts)
        ? plan.professional_contacts
        : []
    )
    setUpdatedAt(plan.updated_at || null)
  }

  const loadPlan = async () => {
    if (!getToken()) {
      routeToLogin()
      return
    }
    if (!hasLoadedPlanRef.current) {
      setLoading(true)
    }
    setLoadFailed(false)
    try {
      const plan = await getSafetyPlan()
      applyPlan(plan)
      hasLoadedPlanRef.current = true
      setNotice('')
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 401) {
        routeToLogin()
        return
      }
      setNotice(friendlyError(error))
      if (!hasLoadedPlanRef.current) {
        setLoadFailed(true)
      }
    } finally {
      setLoading(false)
    }
  }

  useDidShow(() => {
    void loadPlan()
  })

  const save = async () => {
    if (saving) {
      return
    }
    if (!hasPlanContent) {
      setNotice('请至少写下一项内容，再保存安心计划。')
      await Taro.pageScrollTo({ scrollTop: 0, duration: 200 })
      return
    }
    setSaving(true)
    try {
      const plan = await saveSafetyPlan({
        warning_signs: linesFrom(warningText),
        coping_steps: linesFrom(copingText),
        safe_environment: environment.trim(),
        professional_contacts: professionalContacts
      })
      applyPlan(plan)
      Taro.showToast({ title: '安心计划已保存', icon: 'none' })
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 401) {
        routeToLogin()
        return
      }
      Taro.showToast({ title: friendlyError(error), icon: 'none' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <View className='safety-page'>
      <View className='safety-heading'>
        <Text className='safety-heading__kicker'>在难熬之前，先替自己留一盏灯</Text>
        <Text className='safety-heading__title'>安心计划</Text>
        <Text className='safety-heading__copy'>
          写下你可能注意到的信号、能先做的小事，以及让自己更安全的安排。内容只属于当前账号。
        </Text>
      </View>

      {notice && (
        <View className='safety-notice'>
          <Text>{notice}</Text>
          <Button
            className='safety-notice__close'
            onClick={() => setNotice('')}
          >
            知道了
          </Button>
        </View>
      )}

      {loading ? (
        <View className='safety-loading'>正在打开计划</View>
      ) : loadFailed ? (
        <View className='safety-retry'>
          <Text className='safety-retry__title'>还没有读到你的安心计划</Text>
          <Text className='safety-retry__copy'>
            为避免空白内容覆盖已有记录，请先重新加载。
          </Text>
          <Button className='safety-retry__action' onClick={() => void loadPlan()}>
            重新加载
          </Button>
        </View>
      ) : (
        <>
          <View className='safety-purpose'>
            <Text className='safety-purpose__title'>
              它是留给未来自己的行动卡
            </Text>
            <Text className='safety-purpose__copy'>
              保存不会清空这些内容。下次状态不好时，从“我的 → 安心计划”打开，就能直接看见自己的信号、应对步骤和安全安排。
            </Text>
          </View>

          <View className='safety-field'>
            <Text className='safety-field__label'>我可能会出现哪些信号</Text>
            <Text className='safety-field__copy'>
              每行写一个，例如“整晚睡不着”“开始躲着所有人”。
            </Text>
            <Textarea
              className='safety-field__input'
              value={warningText}
              maxlength={2000}
              autoHeight
              placeholder='写下你更容易察觉的信号'
              onInput={(event) => setWarningText(event.detail.value)}
            />
          </View>

          <View className='safety-field'>
            <Text className='safety-field__label'>我可以先做什么</Text>
            <Text className='safety-field__copy'>
              每行写一个足够小、状态不好时也能做到的动作。
            </Text>
            <Textarea
              className='safety-field__input'
              value={copingText}
              maxlength={2000}
              autoHeight
              placeholder='例如：给朋友发一句“你现在方便吗”'
              onInput={(event) => setCopingText(event.detail.value)}
            />
          </View>

          <View className='safety-field'>
            <Text className='safety-field__label'>怎样让环境更安全</Text>
            <Textarea
              className='safety-field__input safety-field__input--short'
              value={environment}
              maxlength={3000}
              autoHeight
              placeholder='例如：把暂时不用的药物交给家人保管'
              onInput={(event) => setEnvironment(event.detail.value)}
            />
          </View>

          <View className='safety-emergency'>
            <View className='safety-emergency__main'>
              <Text className='safety-emergency__label'>如果需要立即帮助</Text>
              <Text className='safety-emergency__copy'>
                有现实中的立即危险时，请联系急救、报警或让可信任的人来到身边。
              </Text>
            </View>
            <View className='safety-emergency__actions'>
              <Button
                className='safety-emergency__call'
                onClick={() => Taro.makePhoneCall({ phoneNumber: '120' })}
              >
                120
              </Button>
              <Button
                className='safety-emergency__call'
                onClick={() => Taro.makePhoneCall({ phoneNumber: '110' })}
              >
                110
              </Button>
            </View>
          </View>

          <View id='safety-save-status' className='safety-save-status'>
            <Text className='safety-save-status__title'>
              {updatedAt ? '安心计划已保存在当前账号' : '安心计划还没有保存'}
            </Text>
            <Text className='safety-save-status__copy'>
              {updatedAt
                ? '内容会保留在这里，方便下次直接查看；不会因为保存而清空。'
                : '至少写下一项内容后即可保存；下次打开本页会自动恢复。'}
            </Text>
          </View>

          <Button
            className={`safety-save ${
              hasPlanContent ? '' : 'safety-save--disabled'
            }`}
            loading={saving}
            disabled={saving || !hasPlanContent}
            onClick={() => void save()}
          >
            {hasPlanContent ? '保存我的安心计划' : '先写下一项内容'}
          </Button>

          <Text className='safety-footnote'>
            {updatedAt
              ? `上次保存于 ${formatSessionTime(updatedAt)}`
              : '安心计划不会替代危机识别和紧急求助。'}
          </Text>
        </>
      )}
    </View>
  )
}
