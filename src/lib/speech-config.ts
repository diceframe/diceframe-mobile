import type { AppConfig } from '@/api/types'
import type { Locale } from '@/lib/locale'

type SpeechConfig = Pick<AppConfig, 'ai_providers' | 'asr_provider' | 'asr_provider_ref' | 'tts_provider' | 'tts_provider_ref'>

/** 引用必须指向实际服务商；本地免鉴权服务不要求密钥。 */
function hasProvider(config: SpeechConfig, reference: string | undefined): boolean {
  return Boolean(reference?.trim() && config.ai_providers?.some(
    (provider) => provider.id === reference && provider.base_url.trim(),
  ))
}

/** ASR 仅接受新版供应商引用，旧版直填地址不再启用语音输入。 */
export function asrAvailable(config: SpeechConfig): boolean {
  return config.asr_provider === 'openai-compatible' && hasProvider(config, config.asr_provider_ref)
}

const ASR_LANGUAGE_BY_LOCALE: Record<Locale, string> = {
  'zh-CN': 'zh-CN',
  en: 'en-US',
  ja: 'ja-JP',
  de: 'de-DE',
}

/**
 * ASR 语言跟随界面语言；未知界面语言直接使用设备的 BCP-47 标签。
 * 设备未提供标签时返回空串，让服务端执行语言自动检测。
 */
export function asrLanguageFor(locale: string, systemTag = ''): string {
  if (locale.startsWith('en')) return ASR_LANGUAGE_BY_LOCALE.en
  if (locale.startsWith('ja')) return ASR_LANGUAGE_BY_LOCALE.ja
  if (locale.startsWith('zh')) return ASR_LANGUAGE_BY_LOCALE['zh-CN']
  if (locale.startsWith('de')) return ASR_LANGUAGE_BY_LOCALE.de
  return systemTag.trim()
}

/**
 * Edge 与本机 Kokoro 都不需要服务商引用：Edge 用固定服务端点，`local-kokoro` 是服务端
 * 自己跑的本地模型（上游 `config_with_resolved_api_refs` 只在引用未配时把
 * openai-compatible / gpt-sovits 降为 browser，仍不动这两个；管理员设置页选 local-kokoro
 * 时也会把 `tts_provider_ref` 清空）。公开 /api/config 不暴露本地模型的下载状态，
 * 所以本端只能按引擎判定；模型没装好会让合成请求失败，那里才是错的现场。
 * 其余服务器朗读引擎必须绑定服务商。
 */
export function serverTtsAvailable(config: SpeechConfig): boolean {
  if (config.tts_provider === 'edge-tts' || config.tts_provider === 'local-kokoro') return true
  return (config.tts_provider === 'openai-compatible' || config.tts_provider === 'gpt-sovits')
    && hasProvider(config, config.tts_provider_ref)
}
