import { defineConfig, type UserConfigExport } from '@tarojs/cli'
import TsconfigPathsPlugin from 'tsconfig-paths-webpack-plugin'
import devConfig from './dev'
import prodConfig from './prod'

// https://taro-docs.jd.com/docs/next/config#defineconfig-辅助函数
export default defineConfig<'webpack5'>(async (merge) => {
  // 微信运行时没有 Node 的 process 全局。Taro 对未定义的可选环境变量不一定
  // 会做空值内联，因此这里显式定义，避免构建产物残留 process.env。
  const appApiUrl = process.env.TARO_APP_API_URL || ''
  const devtoolsApiUrl = process.env.TARO_APP_DEVTOOLS_API_URL || ''
  const previewApiUrl = process.env.TARO_APP_PREVIEW_API_URL || ''
  const baseConfig: UserConfigExport<'webpack5'> = {
    projectName: 'miniprogram',
    date: '2026-12-9',
    designWidth: 750,
    deviceRatio: {
      640: 2.34 / 2,
      750: 1,
      375: 2,
      828: 1.81 / 2
    },
    sourceRoot: 'src',
    outputRoot: 'dist',
    plugins: [],
    defineConstants: {
      'process.env.TARO_APP_API_URL': JSON.stringify(appApiUrl),
      'process.env.TARO_APP_DEVTOOLS_API_URL': JSON.stringify(devtoolsApiUrl),
      'process.env.TARO_APP_PREVIEW_API_URL': JSON.stringify(previewApiUrl)
    },
    copy: {
      patterns: [
        {
          from: 'src/assets/tabbar',
          to: 'dist/assets/tabbar'
        }
      ],
      options: {
      }
    },
    framework: 'react',
    compiler: {
      type: 'webpack5',
      prebundle: {
        enable: false
      }
    },
    cache: {
      enable: false // Webpack 持久化缓存配置，建议开启。默认配置请参考：https://docs.taro.zone/docs/config-detail#cache
    },
    mini: {
      output: {
        clean: {
          keep: 'project.config.json'
        }
      },
      postcss: {
        pxtransform: {
          enable: true,
          config: {

          }
        },
        cssModules: {
          enable: false, // 默认为 false，如需使用 css modules 功能，则设为 true
          config: {
            namingPattern: 'module', // 转换模式，取值为 global/module
            generateScopedName: '[name]__[local]___[hash:base64:5]'
          }
        }
      },
      webpackChain(chain) {
        chain.plugin('providerPlugin').tap((args) => {
          const definitions = args[0] || {}
          delete definitions.requestAnimationFrame
          delete definitions.cancelAnimationFrame
          return [definitions]
        })
        chain.resolve.plugin('tsconfig-paths').use(TsconfigPathsPlugin)
      }
    },
  }


  if (process.env.NODE_ENV === 'development') {
    // 本地开发构建配置（不混淆压缩）
    return merge({}, baseConfig, devConfig)
  }
  // 生产构建配置（默认开启压缩混淆等）
  return merge({}, baseConfig, prodConfig)
})
