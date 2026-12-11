import {
  Button,
  Picker,
  Slider,
  Switch,
  Text,
  Textarea,
  View
} from '@tarojs/components'
import Taro, {
  useDidShow,
  usePageScroll,
  usePullDownRefresh
} from '@tarojs/taro'
import { useState } from 'react'
import BackToTopButton from '@/components/BackToTopButton'
import {
  ApiError,
  checkinGrowthPlan,
  createGrowthPlan,
  friendlyError,
  getGrowthPlans,
  getGrowthReminders,
  getWeeklyReport,
  saveGrowthReminder,
  updateGrowthPlan
} from '@/services/api'
import { clearAuth, getToken } from '@/services/storage'
import type {
  GrowthPlan,
  GrowthReminder,
  WeeklyReport
} from '@/types/api'
import { emotionLabel, formatSessionTime } from '@/utils/format'
import './index.scss'

type EditorMode = 'create' | 'edit' | 'checkin' | 'reminder' | null
const BACK_TO_TOP_THRESHOLD = 420

const MOODS = [
  { value: 'calm', label: '平静' },
  { value: 'happy', label: '有力量' },
  { value: 'anxious', label: '焦虑' },
  { value: 'sad', label: '低落' },
  { value: 'angry', label: '烦躁' },
  { value: 'tired', label: '疲惫' }
]

const STATUS_LABELS: Record<string, string> = {
  active: '进行中',
  paused: '已暂停',
  completed: '已完成',
  archived: '已归档'
}

export default function GrowthPlansPage() {
  const [plans, setPlans] = useState<GrowthPlan[]>([])
  const [reminders, setReminders] = useState<GrowthReminder[]>([])
  const [weeklyReport, setWeeklyReport] = useState<WeeklyReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [mode, setMode] = useState<EditorMode>(null)
  const [selectedPlan, setSelectedPlan] = useState<GrowthPlan | null>(null)
  const [title, setTitle] = useState('')
  const [goal, setGoal] = useState('')
  const [motivation, setMotivation] = useState('')
  const [weeklyTarget, setWeeklyTarget] = useState(3)
  const [progress, setProgress] = useState(50)
  const [mood, setMood] = useState('calm')
  const [note, setNote] = useState('')
  const [incompleteReason, setIncompleteReason] = useState('')
  const [scheduleTime, setScheduleTime] = useState('20:30')
  const [frequency, setFrequency] = useState<'once' | 'daily' | 'weekly'>(
    'daily'
  )
  const [reminderEnabled, setReminderEnabled] = useState(true)
  const [backToTopVisible, setBackToTopVisible] = useState(false)

  const routeToLogin = () => {
    clearAuth()
    Taro.reLaunch({ url: '/pages/login/index' })
  }

  const load = async () => {
    if (!getToken()) {
      routeToLogin()
      return
    }
    setLoading(true)
    setError('')
    const [plansResult, remindersResult, reportResult] =
      await Promise.allSettled([
        getGrowthPlans(),
        getGrowthReminders(),
        getWeeklyReport()
      ])
    if (
      plansResult.status === 'rejected' &&
      plansResult.reason instanceof ApiError &&
      plansResult.reason.statusCode === 401
    ) {
      routeToLogin()
      return
    }
    if (plansResult.status === 'fulfilled') {
      setPlans(plansResult.value)
    } else {
      setError(friendlyError(plansResult.reason))
    }
    if (remindersResult.status === 'fulfilled') {
      setReminders(remindersResult.value)
    }
    if (reportResult.status === 'fulfilled') {
      setWeeklyReport(reportResult.value)
    }
    setLoading(false)
    Taro.stopPullDownRefresh()
  }

  useDidShow(() => {
    void load()
  })

  usePullDownRefresh(() => {
    void load()
  })

  usePageScroll(({ scrollTop }) => {
    const shouldShow = scrollTop > BACK_TO_TOP_THRESHOLD
    setBackToTopVisible((current) =>
      current === shouldShow ? current : shouldShow
    )
  })

  const resetEditor = () => {
    setMode(null)
    setSelectedPlan(null)
    setTitle('')
    setGoal('')
    setMotivation('')
    setWeeklyTarget(3)
    setProgress(50)
    setMood('calm')
    setNote('')
    setIncompleteReason('')
    setScheduleTime('20:30')
    setFrequency('daily')
    setReminderEnabled(true)
  }

  const openCreate = () => {
    resetEditor()
    setMode('create')
  }

  const openEdit = (plan: GrowthPlan) => {
    resetEditor()
    setSelectedPlan(plan)
    setTitle(plan.title)
    setGoal(plan.goal || '')
    setMotivation(plan.motivation || '')
    setWeeklyTarget(plan.weekly_target || 3)
    setMode('edit')
  }

  const openCheckin = (plan: GrowthPlan) => {
    resetEditor()
    setSelectedPlan(plan)
    setProgress(Math.max(0, Math.min(100, plan.latest_progress || 0)))
    setMood(plan.latest_mood || 'calm')
    setMode('checkin')
  }

  const openReminder = (plan: GrowthPlan) => {
    resetEditor()
    setSelectedPlan(plan)
    const existing = reminders.find((item) => item.plan_id === plan.plan_id)
    if (existing) {
      setScheduleTime(existing.schedule_time || '20:30')
      setFrequency(existing.frequency || 'daily')
      setReminderEnabled(existing.enabled)
    }
    setMode('reminder')
  }

  const savePlan = async () => {
    if (saving) {
      return
    }
    if (!title.trim()) {
      setNotice('请先写下这周想完成的一件事。')
      return
    }
    setSaving(true)
    setNotice('')
    const wasEditing = mode === 'edit'
    try {
      if (mode === 'edit' && selectedPlan) {
        await updateGrowthPlan(selectedPlan.plan_id, {
          title,
          goal,
          motivation,
          weeklyTarget
        })
      } else {
        await createGrowthPlan({
          title,
          goal,
          motivation,
          weeklyTarget
        })
      }
      resetEditor()
      await load()
      Taro.showToast({
        title: wasEditing ? '计划已更新' : '计划已创建',
        icon: 'none'
      })
    } catch (saveError) {
      setNotice(friendlyError(saveError))
    } finally {
      setSaving(false)
    }
  }

  const submitCheckin = async () => {
    if (!selectedPlan || saving) {
      return
    }
    setSaving(true)
    setNotice('')
    try {
      await checkinGrowthPlan(selectedPlan.plan_id, {
        progress,
        mood,
        note,
        incompleteReason: progress < 100 ? incompleteReason : ''
      })
      resetEditor()
      await load()
      Taro.showToast({ title: '今天的一小步已记下', icon: 'none' })
    } catch (checkinError) {
      setNotice(friendlyError(checkinError))
    } finally {
      setSaving(false)
    }
  }

  const submitReminder = async () => {
    if (!selectedPlan || saving) {
      return
    }
    setSaving(true)
    setNotice('')
    try {
      await saveGrowthReminder(selectedPlan.plan_id, {
        scheduleTime,
        frequency,
        enabled: reminderEnabled
      })
      resetEditor()
      await load()
      Taro.showToast({
        title: reminderEnabled ? '提醒已设置' : '提醒已关闭',
        icon: 'none'
      })
    } catch (reminderError) {
      setNotice(friendlyError(reminderError))
    } finally {
      setSaving(false)
    }
  }

  const changeStatus = async (
    plan: GrowthPlan,
    status: 'active' | 'paused' | 'archived'
  ) => {
    if (status === 'archived') {
      const confirmation = await Taro.showModal({
        title: '归档这个计划？',
        content: '归档后不再显示为当前计划，历史打卡仍会保留。',
        confirmText: '归档',
        confirmColor: '#A35449'
      })
      if (!confirmation.confirm) {
        return
      }
    }
    try {
      await updateGrowthPlan(plan.plan_id, { status })
      await load()
    } catch (statusError) {
      Taro.showToast({
        title: friendlyError(statusError),
        icon: 'none'
      })
    }
  }

  const backToTop = async () => {
    setBackToTopVisible(false)
    await Taro.pageScrollTo({
      scrollTop: 0,
      duration: 300
    })
  }

  return (
    <View className='growth-page'>
      <View className='growth-heading'>
        <Text className='growth-heading__kicker'>把想做的事变小，直到今天可以开始</Text>
        <Text className='growth-heading__title'>成长计划</Text>
        <Text className='growth-heading__copy'>
          计划只用来帮助你，不用变成新的压力。每一天都可以重新调整。
        </Text>
      </View>

      {notice && (
        <View className='growth-notice'>
          <Text>{notice}</Text>
          <Button onClick={() => setNotice('')}>知道了</Button>
        </View>
      )}

      {weeklyReport && (
        <View className='growth-week'>
          <View className='growth-week__top'>
            <View>
              <Text className='growth-week__label'>这一周</Text>
              <Text className='growth-week__title'>
                {weeklyReport.dominant_emotion
                  ? `较常出现「${
                      emotionLabel(weeklyReport.dominant_emotion) ||
                      weeklyReport.dominant_emotion
                    }」`
                  : '正在积累你的记录'}
              </Text>
            </View>
            <Text className='growth-week__range'>
              {weeklyReport.week_start.slice(5)} —{' '}
              {weeklyReport.week_end.slice(5)}
            </Text>
          </View>
          <Text className='growth-week__summary'>
            {weeklyReport.summary}
          </Text>
          <View className='growth-week__stats'>
            <View>
              <Text>{weeklyReport.journal_entries}</Text>
              <Text>次记录</Text>
            </View>
            <View>
              <Text>{weeklyReport.checkins}</Text>
              <Text>次打卡</Text>
            </View>
            <View>
              <Text>{weeklyReport.average_intensity || '—'}</Text>
              <Text>平均强度</Text>
            </View>
          </View>
        </View>
      )}

      <Button className='growth-create' onClick={openCreate}>
        <Text>＋</Text>
        <Text>创建一个小计划</Text>
      </Button>

      {mode && (
        <View className='growth-editor'>
          <View className='growth-editor__top'>
            <Text className='growth-editor__title'>
              {mode === 'create'
                ? '新的小计划'
                : mode === 'edit'
                  ? '修改计划'
                  : mode === 'checkin'
                    ? '今天走到哪里了'
                    : '设置提醒'}
            </Text>
            <Button className='growth-editor__close' onClick={resetEditor}>
              关闭
            </Button>
          </View>

          {(mode === 'create' || mode === 'edit') && (
            <>
              <Text className='growth-field__label'>这周想完成什么</Text>
              <Textarea
                className='growth-field__textarea'
                value={title}
                maxlength={200}
                autoHeight
                placeholder='例如：每天睡前散步 10 分钟'
                onInput={(event) => setTitle(event.detail.value)}
              />
              <Text className='growth-field__label'>希望带来什么变化</Text>
              <Textarea
                className='growth-field__textarea growth-field__textarea--small'
                value={goal}
                maxlength={3000}
                autoHeight
                placeholder='写下你真正想照顾的需要'
                onInput={(event) => setGoal(event.detail.value)}
              />
              <Text className='growth-field__label'>为什么对你重要</Text>
              <Textarea
                className='growth-field__textarea growth-field__textarea--small'
                value={motivation}
                maxlength={2000}
                autoHeight
                placeholder='提醒自己为什么开始'
                onInput={(event) => setMotivation(event.detail.value)}
              />
              <View className='growth-slider__heading'>
                <Text>每周计划几次</Text>
                <Text>{weeklyTarget} 次</Text>
              </View>
              <Slider
                min={1}
                max={7}
                step={1}
                value={weeklyTarget}
                activeColor='#3F7469'
                backgroundColor='#DFEAE5'
                blockColor='#F6FAF8'
                onChange={(event) =>
                  setWeeklyTarget(Number(event.detail.value))
                }
              />
              <Button
                className='growth-editor__submit'
                loading={saving}
                disabled={saving}
                onClick={() => void savePlan()}
              >
                {mode === 'edit' ? '保存修改' : '创建计划'}
              </Button>
            </>
          )}

          {mode === 'checkin' && selectedPlan && (
            <>
              <Text className='growth-editor__plan'>{selectedPlan.title}</Text>
              <View className='growth-checkin__overview'>
                <View className='growth-checkin__progress-row'>
                  <View>
                    <Text className='growth-checkin__eyebrow'>今天的进度</Text>
                    <Text className='growth-checkin__progress-value'>
                      {progress}%
                    </Text>
                  </View>
                  <Text className='growth-checkin__progress-hint'>
                    {progress === 0
                      ? '还没开始也没关系'
                      : progress >= 100
                        ? '今天已经完成'
                        : '每一步都算数'}
                  </Text>
                </View>
                <Slider
                  min={0}
                  max={100}
                  step={5}
                  value={progress}
                  activeColor='#3F7469'
                  backgroundColor='#D7E6E0'
                  blockColor='#F8FCFA'
                  blockSize={24}
                  onChange={(event) =>
                    setProgress(Number(event.detail.value))
                  }
                />
              </View>

              <View className='growth-checkin__section'>
                <View className='growth-checkin__section-heading'>
                  <View>
                    <Text className='growth-checkin__section-title'>
                      此刻的状态
                    </Text>
                    <Text className='growth-checkin__section-copy'>
                      选一个最接近现在的感受
                    </Text>
                  </View>
                  <Text className='growth-checkin__section-mark'>情绪</Text>
                </View>
                <View className='growth-moods'>
                  {MOODS.map((item) => (
                    <Button
                      key={item.value}
                      className={`growth-mood ${
                        mood === item.value ? 'growth-mood--active' : ''
                      }`}
                      onClick={() => setMood(item.value)}
                    >
                      <Text className='growth-mood__dot' />
                      <Text>{item.label}</Text>
                    </Button>
                  ))}
                </View>
              </View>

              <View className='growth-checkin__section'>
                <View className='growth-checkin__section-heading'>
                  <View>
                    <Text className='growth-checkin__section-title'>
                      留一句话
                    </Text>
                    <Text className='growth-checkin__section-copy'>
                      记录现在的感受，也可以留空
                    </Text>
                  </View>
                  <Text className='growth-checkin__counter'>
                    {note.length}/2000
                  </Text>
                </View>
                <Textarea
                  className='growth-checkin__textarea'
                  value={note}
                  maxlength={2000}
                  autoHeight
                  placeholder='比如：今天只走了五分钟，但我还是出门了。'
                  onInput={(event) => setNote(event.detail.value)}
                />
                {progress < 100 && (
                  <>
                    <Text className='growth-checkin__subsection'>
                      卡住你的地方
                    </Text>
                    <Textarea
                      className='growth-checkin__textarea growth-checkin__textarea--reason'
                      value={incompleteReason}
                      maxlength={1000}
                      autoHeight
                      placeholder='如果没完成，写一句原因就好'
                      onInput={(event) =>
                        setIncompleteReason(event.detail.value)
                      }
                    />
                  </>
                )}
              </View>
              <Button
                className='growth-checkin__submit'
                loading={saving}
                disabled={saving}
                onClick={() => void submitCheckin()}
              >
                记下今天
              </Button>
            </>
          )}

          {mode === 'reminder' && selectedPlan && (
            <>
              <Text className='growth-editor__plan'>{selectedPlan.title}</Text>
              <View className='growth-reminder-row'>
                <View>
                  <Text className='growth-reminder-row__title'>应用内提醒</Text>
                  <Text className='growth-reminder-row__copy'>
                    打开心屿时会提醒你今天的小步
                  </Text>
                </View>
                <Switch
                  checked={reminderEnabled}
                  color='#3F7469'
                  onChange={(event) =>
                    setReminderEnabled(event.detail.value)
                  }
                />
              </View>
              <Text className='growth-field__label'>提醒时间</Text>
              <Picker
                mode='time'
                value={scheduleTime}
                onChange={(event) =>
                  setScheduleTime(String(event.detail.value))
                }
              >
                <View className='growth-picker'>{scheduleTime}</View>
              </Picker>
              <Text className='growth-field__label'>重复方式</Text>
              <View className='growth-frequencies'>
                {[
                  ['once', '一次'],
                  ['daily', '每天'],
                  ['weekly', '每周']
                ].map(([value, label]) => (
                  <Button
                    key={value}
                    className={`growth-frequency ${
                      frequency === value ? 'growth-frequency--active' : ''
                    }`}
                    onClick={() =>
                      setFrequency(
                        value as 'once' | 'daily' | 'weekly'
                      )
                    }
                  >
                    {label}
                  </Button>
                ))}
              </View>
              <Button
                className='growth-editor__submit'
                loading={saving}
                disabled={saving}
                onClick={() => void submitReminder()}
              >
                保存提醒
              </Button>
            </>
          )}
        </View>
      )}

      {error && (
        <View className='growth-notice'>
          <Text>{error}</Text>
          <Button onClick={() => void load()}>重试</Button>
        </View>
      )}

      {loading && plans.length === 0 ? (
        <View className='growth-empty'>正在整理你的计划</View>
      ) : plans.length === 0 ? (
        <View className='growth-empty'>
          <Text className='growth-empty__title'>先从一个足够小的计划开始</Text>
          <Text className='growth-empty__copy'>
            不是必须坚持很久，只要今天能迈出一步。
          </Text>
          <Button onClick={openCreate}>创建第一个计划</Button>
        </View>
      ) : (
        <View className='growth-list'>
          {plans.map((plan) => {
            const reminder = reminders.find(
              (item) => item.plan_id === plan.plan_id
            )
            return (
              <View
                key={plan.plan_id}
                className={`growth-card growth-card--${plan.status}`}
              >
                <View className='growth-card__top'>
                  <View>
                    <Text className='growth-card__status'>
                      {STATUS_LABELS[plan.status] || plan.status}
                    </Text>
                    <Text className='growth-card__title'>{plan.title}</Text>
                  </View>
                  <Text className='growth-card__progress'>
                    {Math.round(plan.latest_progress)}%
                  </Text>
                </View>
                {plan.goal && (
                  <Text className='growth-card__goal'>{plan.goal}</Text>
                )}
                <View className='growth-card__track'>
                  <View
                    style={{
                      width: `${Math.max(
                        2,
                        Math.min(100, plan.latest_progress)
                      )}%`
                    }}
                  />
                </View>
                <Text className='growth-card__meta'>
                  每周 {plan.weekly_target} 次 · 累计打卡{' '}
                  {plan.checkin_count} 次
                  {plan.last_checkin_at
                    ? ` · ${formatSessionTime(plan.last_checkin_at)}`
                    : ''}
                </Text>
                <View className='growth-card__actions'>
                  <Button onClick={() => openCheckin(plan)}>今日打卡</Button>
                  <Button onClick={() => openEdit(plan)}>修改</Button>
                  <Button onClick={() => openReminder(plan)}>
                    {reminder?.enabled ? '提醒已开' : '设置提醒'}
                  </Button>
                  {plan.status === 'active' ? (
                    <Button
                      onClick={() => void changeStatus(plan, 'paused')}
                    >
                      暂停
                    </Button>
                  ) : plan.status === 'paused' ? (
                    <Button
                      onClick={() => void changeStatus(plan, 'active')}
                    >
                      继续
                    </Button>
                  ) : null}
                  {plan.status !== 'archived' && (
                    <Button
                      onClick={() => void changeStatus(plan, 'archived')}
                    >
                      归档
                    </Button>
                  )}
                </View>
              </View>
            )
          })}
        </View>
      )}

      <Text className='growth-footnote'>
        计划适合自我照顾，不替代专业治疗或医疗建议。
      </Text>

      <BackToTopButton
        visible={backToTopVisible}
        onClick={() => void backToTop()}
      />
    </View>
  )
}
