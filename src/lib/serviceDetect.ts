import type { ServiceType } from '../types/api'
import { SERVICE_GUIDES, catalog } from './catalog'

export interface DetectedService {
  type: ServiceType | null
  endpoint: string
  apiKey: string
  model: string
  reason: string | null
}

const GEMINI_KEY = /^AIza[0-9A-Za-z_-]{20,}$/

/**
 * Interpreta una URL y/o clave pegadas y sugiere el tipo de servicio.
 * Extrae la clave (`?key=`) y el modelo de las URL completas de Gemini.
 */
export function detectService(urlInput: string, keyInput: string): DetectedService {
  let endpoint = urlInput.trim()
  let apiKey = keyInput.trim()
  let model = ''
  const url = endpoint.toLowerCase()

  // Si se pegó la clave en el campo de URL
  if (!apiKey && GEMINI_KEY.test(endpoint)) {
    apiKey = endpoint
    endpoint = ''
  }

  if (url.includes('generativelanguage.googleapis.com') || url.includes('aiplatform.googleapis.com') || GEMINI_KEY.test(apiKey)) {
    if (endpoint) {
      try {
        const parsed = new URL(endpoint)
        const key = parsed.searchParams.get('key')
        if (key && !apiKey) apiKey = key
        const match = parsed.pathname.match(/\/models\/([^/:]+)/)
        if (match) model = decodeURIComponent(match[1])
        const base = parsed.pathname.match(/^(.*?)\/models\//)
        endpoint = `${parsed.origin}${base ? base[1] : parsed.pathname.replace(/\/+$/, '')}`
        if (endpoint === 'https://generativelanguage.googleapis.com/v1beta') endpoint = ''
      } catch {
        /* se deja tal cual */
      }
    }
    return { type: 'gemini', endpoint, apiKey, model, reason: GEMINI_KEY.test(apiKey) ? 'clave de Google AI Studio' : 'URL de Gemini' }
  }

  const rules: Array<[RegExp, ServiceType, string]> = [
    [/api\.dify\.ai|\/v1\/(chat-messages|workflows\/run|completion-messages)/, 'dify', 'URL de Dify'],
    [/coze\.(com|cn)/, 'coze', 'URL de Coze'],
    [/hooks\.zapier\.com/, 'zapier', 'Catch Hook de Zapier'],
    [/hook\.[a-z0-9]+\.make\.com|integromat/, 'make', 'webhook de Make'],
    [/botpress/, 'botpress', 'webhook de Botpress'],
    [/n8n|\/webhook(-test)?\//, 'n8n', 'webhook de n8n'],
    [
      /api\.openai\.com|openrouter\.ai|api\.groq\.com|api\.mistral\.ai|api\.together\.xyz|api\.deepseek\.com|api\.x\.ai|:11434|:1234|\/chat\/completions|\/v1\/?$/,
      'openai_compatible',
      'API compatible con OpenAI',
    ],
  ]
  for (const [re, type, reason] of rules) {
    if (re.test(url)) return { type, endpoint, apiKey, model, reason }
  }
  if (/^app-[A-Za-z0-9]{10,}$/.test(apiKey)) return { type: 'dify', endpoint, apiKey, model, reason: 'clave de app de Dify' }
  if (/^pat_[A-Za-z0-9]+/.test(apiKey)) return { type: 'coze', endpoint, apiKey, model, reason: 'token PAT de Coze' }
  if (/^sk-/.test(apiKey)) return { type: 'openai_compatible', endpoint, apiKey, model, reason: 'clave sk-…' }
  return { type: null, endpoint, apiKey, model, reason: null }
}

export interface ServiceDraft {
  name: string
  service_type: ServiceType
  endpoint_url: string
  api_key: string
  model_name: string
}

/** Validación equivalente a la del backend (para avisar antes de enviar). */
export function validateDraft(draft: ServiceDraft, hasStoredKey = false): string[] {
  const guide = SERVICE_GUIDES[draft.service_type]
  const errors: string[] = []
  const endpoint = draft.endpoint_url.trim()
  if (endpoint && !/^https?:\/\//i.test(endpoint)) errors.push('La URL debe empezar por http:// o https://')
  if (guide.endpointRequired && !endpoint) errors.push(`${guide.endpointLabel} es obligatorio para ${catalog(draft.service_type).label}.`)
  if (guide.keyRequired && !draft.api_key.trim() && !hasStoredKey) errors.push(`${guide.keyLabel} es obligatoria.`)
  if (guide.modelRequired && !draft.model_name.trim()) errors.push(`${guide.modelLabel} es obligatorio.`)
  return errors
}
