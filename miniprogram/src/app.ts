import { PropsWithChildren } from 'react'
import Taro, { useLaunch } from '@tarojs/taro'
import { getDueGrowthReminders } from './services/api'
import { getToken } from './services/storage'
import './app.scss'

function App({ children }: PropsWithChildren<any>) {
  useLaunch(() => {
    if (!getToken()) {
      return
    }
    setTimeout(() => {
      void getDueGrowthReminders()
        .then(async (reminders) => {
          const reminder = reminders[0]
          if (!reminder) {
            return
          }
          const result = await Taro.showModal({
            title: '今天的小步',
            content: `${reminder.plan_title || '成长计划'} · ${
              reminder.schedule_time
            }\n做一点也算向前，完成多少都可以。`,
            confirmText: '去打卡',
            cancelText: '稍后'
          })
          if (result.confirm) {
            Taro.navigateTo({
              url: '/subpackages/personal/growth-plans/index'
            })
          }
        })
        .catch(() => undefined)
    }, 600)
  })
  // children 是将要会渲染的页面
  return children
}

export default App
