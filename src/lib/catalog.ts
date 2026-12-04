import {
  Blocks,
  Bot,
  Code,
  Cpu,
  Layers,
  MessagesSquare,
  Radar,
  Regex,
  Sparkles,
  Workflow,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import type { Extractor, ServiceOrigin, ServiceType } from '../types/api'

export interface CatalogEntry {
  label: string
  color: string
  icon: LucideIcon
}

const ENTRIES: Record<ServiceOrigin | ServiceType | Extractor, CatalogEntry> = {
  n8n: { label: 'n8n', color: '#ea4b71', icon: Workflow },
  dify: { label: 'Dify', color: '#4f7cff', icon: Layers },
  make: { label: 'Make', color: '#b26bff', icon: Blocks },
  zapier: { label: 'Zapier', color: '#ff6a1a', icon: Zap },
  coze: { label: 'Coze', color: '#2cc4e0', icon: MessagesSquare },
  botpress: { label: 'Botpress', color: '#3fd49c', icon: Bot },
  gemini: { label: 'Gemini', color: '#8f8bff', icon: Sparkles },
  custom_agent: { label: 'Agente propio', color: '#9aa7bd', icon: Code },
  internal_scraper: { label: 'Motor interno', color: '#f5b841', icon: Radar },
  openai_compatible: { label: 'OpenAI-compatible', color: '#d5dbe6', icon: Cpu },
  regex: { label: 'Regex interno', color: '#6f7d95', icon: Regex },
}

export function catalog(key: string | null | undefined): CatalogEntry {
  if (key && key in ENTRIES) return ENTRIES[key as keyof typeof ENTRIES]
  return { label: key ?? '—', color: '#6f7d95', icon: Code }
}

export interface ServiceTypeGuide {
  summary: string
  endpointLabel: string
  endpointPlaceholder: string
  endpointRequired: boolean
  keyLabel: string
  keyRequired: boolean
  modelLabel: string
  modelPlaceholder: string
  modelRequired: boolean
  modelSuggestions: string[]
  notes: string
}

export const SERVICE_GUIDES: Record<ServiceType, ServiceTypeGuide> = {
  gemini: {
    summary: 'Google Gemini API (generateContent) con salida JSON estricta.',
    endpointLabel: 'URL base (opcional)',
    endpointPlaceholder: 'https://generativelanguage.googleapis.com/v1beta',
    endpointRequired: false,
    keyLabel: 'API key de Google AI Studio',
    keyRequired: true,
    modelLabel: 'Modelo',
    modelPlaceholder: 'gemini-flash-lite-latest',
    modelRequired: false,
    modelSuggestions: [
      'gemini-flash-lite-latest',
      'gemini-flash-latest',
      'gemini-3.5-flash-lite',
      'gemini-3.6-flash',
      'gemini-3.8-flash',
      'gemini-2.5-flash',
    ],
    notes: 'Cada clave tiene su propia cuota diaria: añade varias claves como servicios distintos para rotarlas.',
  },
  openai_compatible: {
    summary: 'Cualquier API con /chat/completions: OpenAI, OpenRouter, Groq, Ollama, LM Studio…',
    endpointLabel: 'URL base /v1',
    endpointPlaceholder: 'https://api.openai.com/v1',
    endpointRequired: true,
    keyLabel: 'API key (Bearer)',
    keyRequired: false,
    modelLabel: 'Modelo',
    modelPlaceholder: 'gpt-4o-mini',
    modelRequired: true,
    modelSuggestions: [],
    notes: 'Se solicita response_format json_object; si el proveedor no lo admite se reintenta sin él.',
  },
  dify: {
    summary: 'App de Dify: chat (/chat-messages), completion o workflow (/workflows/run).',
    endpointLabel: 'URL de la API',
    endpointPlaceholder: 'https://api.dify.ai/v1',
    endpointRequired: false,
    keyLabel: 'API key de la app',
    keyRequired: true,
    modelLabel: 'Modelo',
    modelPlaceholder: 'No se usa',
    modelRequired: false,
    modelSuggestions: [],
    notes: 'En workflows se envían los inputs url, title, content, candidates e instructions.',
  },
  coze: {
    summary: 'Workflow de Coze (/v1/workflow/run) o bot por chat (/v3/chat).',
    endpointLabel: 'Endpoint',
    endpointPlaceholder: 'https://api.coze.com/v1/workflow/run',
    endpointRequired: false,
    keyLabel: 'Token de acceso personal (PAT)',
    keyRequired: true,
    modelLabel: 'workflow_id o bot_id',
    modelPlaceholder: '7412345678901234567',
    modelRequired: true,
    modelSuggestions: [],
    notes: 'Parámetros del workflow: url, title, content, candidates, instructions. Debe devolver {"contacts": [...]}.',
  },
  n8n: {
    summary: 'Flujo de n8n con nodo Webhook. Responde con "Respond to Webhook".',
    endpointLabel: 'URL del webhook',
    endpointPlaceholder: 'https://tu-n8n.app/webhook/publicity-ton',
    endpointRequired: true,
    keyLabel: 'Token (opcional)',
    keyRequired: false,
    modelLabel: 'Modelo (opcional)',
    modelPlaceholder: 'Se reenvía en el campo model',
    modelRequired: false,
    modelSuggestions: [],
    notes: 'Respuesta síncrona {"contacts": [...]} o 2xx sin contactos y envío posterior a /api/webhook/ingest.',
  },
  make: {
    summary: 'Escenario de Make con Custom webhook + Webhook response.',
    endpointLabel: 'URL del webhook',
    endpointPlaceholder: 'https://hook.eu2.make.com/xxxxxxxx',
    endpointRequired: true,
    keyLabel: 'Token (opcional)',
    keyRequired: false,
    modelLabel: 'Modelo (opcional)',
    modelPlaceholder: 'Se reenvía en el campo model',
    modelRequired: false,
    modelSuggestions: [],
    notes: 'Sin módulo Webhook response, Make responde "Accepted" y la tarea queda delegada.',
  },
  zapier: {
    summary: 'Zap con disparador Catch Hook (Webhooks by Zapier). Siempre asíncrono.',
    endpointLabel: 'URL del Catch Hook',
    endpointPlaceholder: 'https://hooks.zapier.com/hooks/catch/123/abc/',
    endpointRequired: true,
    keyLabel: 'Token (opcional)',
    keyRequired: false,
    modelLabel: 'Modelo (opcional)',
    modelPlaceholder: 'Se reenvía en el campo model',
    modelRequired: false,
    modelSuggestions: [],
    notes: 'Zapier responde al instante: el Zap debe terminar con un POST a /api/webhook/ingest.',
  },
  botpress: {
    summary: 'Bot de Botpress con integración Webhook y tarjeta Execute Code.',
    endpointLabel: 'URL del webhook',
    endpointPlaceholder: 'https://webhook.botpress.cloud/xxxxxxxx',
    endpointRequired: true,
    keyLabel: 'Token (opcional)',
    keyRequired: false,
    modelLabel: 'Modelo (opcional)',
    modelPlaceholder: 'Se reenvía en el campo model',
    modelRequired: false,
    modelSuggestions: [],
    notes: 'Respuesta síncrona o envío posterior al webhook de ingesta con service_origin "botpress".',
  },
}
