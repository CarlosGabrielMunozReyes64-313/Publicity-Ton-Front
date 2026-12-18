// Chats de WhatsApp y Telegram (/api/chat)

export type ChatChannel = 'whatsapp' | 'telegram'

export interface ChatChannelStatus {
  links: boolean
  api: boolean
  webhook_url: string | null
  sample_link: string | null
  contacts: number
}

export interface ChatStatus {
  whatsapp: ChatChannelStatus & { number: string | null; signature: boolean; verify_token: boolean; sample_link_en?: string | null }
  telegram: ChatChannelStatus & { username: string | null }
  settings: ChatSettings
  unread: number
  legal_hours_now: boolean
  timezone: string
}

export interface ChatSettings {
  auto_reply: boolean
  welcome_text: string
  /** Bienvenida para quien viene de una ruta en inglés */
  welcome_text_en?: string
}

export interface ChatContact {
  id: number
  channel: ChatChannel
  external_id: string
  phone: string | null
  name: string | null
  username: string | null
  email: string | null
  enrollment_id: number | null
  linked_by: 'code' | 'phone' | null
  language?: 'es' | 'en' | null
  opted_in_at: string | null
  opted_out_at: string | null
  last_inbound_at: string | null
  last_outbound_at: string | null
  unread: number
  window_open: boolean
  can_write: boolean
  last_text: string | null
  created_at: string
}

export interface ChatMessage {
  id: number
  direction: 'in' | 'out'
  text: string
  status: 'received' | 'sent' | 'failed'
  error: string | null
  automatic: boolean
  created_at: string
}

export interface ChatSendInput {
  text?: string
  template_name?: string | null
  template_language?: string
}
