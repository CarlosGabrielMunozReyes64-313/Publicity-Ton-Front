import type { WebhookOrigin } from '../types/api'

export type PlatformId = Exclude<WebhookOrigin, 'custom_agent'> | 'generic'

export interface Snippet {
  title: string
  language: string
  code: string
}

export interface PlatformGuide {
  id: PlatformId
  label: string
  origin: WebhookOrigin
  intro: string
  steps: string[]
  snippets: Snippet[]
  engine: string
}

interface Ctx {
  url: string
  key: string
  openapiUrl: string
}

const json = (value: unknown) => JSON.stringify(value, null, 2)

export function examplePayload(origin: WebhookOrigin) {
  return {
    service_origin: origin,
    batch_id: `${origin}-lote-001`,
    source_url: 'https://empresa.com/contacto',
    contacts: [
      { email: 'ventas@empresa.com', phone: '+57 300 123 4567' },
      { email: 'soporte@empresa.com', phone: null },
    ],
  }
}

export const RESPONSE_FOR_ENGINE = json({
  contacts: [
    { email: 'ventas@empresa.com', phone: '+573001234567' },
    { email: null, phone: '+576015551234' },
  ],
})

const GEMINI_SCHEMA = {
  type: 'OBJECT',
  properties: {
    contacts: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          email: { type: 'STRING', nullable: true },
          phone: { type: 'STRING', nullable: true },
        },
      },
    },
  },
  required: ['contacts'],
}

export function buildGuides({ url, key, openapiUrl }: Ctx): PlatformGuide[] {
  const curl = (origin: WebhookOrigin) =>
    [
      `curl -X POST "${url}" \\`,
      `  -H "Content-Type: application/json" \\`,
      `  -H "X-API-Key: ${key}" \\`,
      `  -d '${JSON.stringify(examplePayload(origin))}'`,
    ].join('\n')

  return [
    {
      id: 'n8n',
      label: 'n8n',
      origin: 'n8n',
      intro: 'Envía los contactos desde cualquier flujo con un nodo HTTP Request.',
      steps: [
        'Al final del flujo, después del nodo de IA que devuelve los contactos, añade un nodo HTTP Request.',
        'Copia el nodo de abajo y pégalo en el lienzo (Ctrl/Cmd + V): ya trae método POST, URL y cabecera X-API-Key.',
        'Conecta la salida del nodo de IA. El cuerpo usa $json.contacts y $json.url; ajusta los nombres si tu nodo usa otros.',
        'Ejecuta el flujo y revisa en la respuesta los campos saved e ignored_duplicates.',
      ],
      snippets: [
        {
          title: 'Nodo HTTP Request para pegar en n8n',
          language: 'json',
          code: json({
            nodes: [
              {
                parameters: {
                  method: 'POST',
                  url,
                  sendHeaders: true,
                  headerParameters: { parameters: [{ name: 'X-API-Key', value: key }] },
                  sendBody: true,
                  specifyBody: 'json',
                  jsonBody:
                    "={{ JSON.stringify({ service_origin: 'n8n', batch_id: $execution.id, source_url: $json.url, contacts: $json.contacts }) }}",
                  options: {},
                },
                name: 'Publicity-Ton: guardar contactos',
                type: 'n8n-nodes-base.httpRequest',
                typeVersion: 4.2,
                position: [0, 0],
              },
            ],
            connections: {},
          }),
        },
        { title: 'Payload JSON', language: 'json', code: json(examplePayload('n8n')) },
      ],
      engine:
        'Como servicio del motor interno: disparador Webhook (POST) → nodo de IA → Respond to Webhook con el JSON de contactos. Registra la URL del webhook como servicio n8n.',
    },
    {
      id: 'dify',
      label: 'Dify',
      origin: 'dify',
      intro: 'Desde un workflow o chatflow con el nodo HTTP Request, o como herramienta personalizada.',
      steps: [
        'Haz que el nodo LLM responda solo con {"contacts": [{"email": …, "phone": …}]}.',
        'Añade un nodo HTTP Request: método POST y la URL de abajo (ya incluye ?service_origin=dify).',
        'En Headers añade X-API-Key con tu clave. En Body elige JSON y pega la variable de salida del LLM.',
        'Alternativa: Herramientas → Crear herramienta personalizada → importa el OpenAPI desde la URL indicada, con autenticación API Key en la cabecera X-API-Key.',
      ],
      snippets: [
        { title: 'URL del nodo HTTP Request', language: 'text', code: `${url}?service_origin=dify` },
        { title: 'Body (JSON) del nodo HTTP Request', language: 'text', code: '{{#llm.text#}}' },
        { title: 'URL del OpenAPI para herramientas personalizadas', language: 'text', code: openapiUrl },
      ],
      engine:
        'Como servicio del motor interno: crea un servicio Dify con la API key de la app. Los workflows reciben los inputs url, title, content, candidates e instructions.',
    },
    {
      id: 'make',
      label: 'Make',
      origin: 'make',
      intro: 'Con el módulo HTTP › Make a request al final del escenario.',
      steps: [
        'Añade el módulo HTTP › Make a request.',
        'URL: la del webhook. Method: POST. Headers: X-API-Key con tu clave.',
        'Body type: Raw. Content type: JSON (application/json). Pega el Request content y mapea tus campos.',
        'Si la IA devuelve un texto JSON con {"contacts": […]}, mapéalo tal cual en contacts: el backend lo interpreta.',
      ],
      snippets: [
        {
          title: 'Request content (Raw / JSON)',
          language: 'json',
          code: `{
  "service_origin": "make",
  "batch_id": "make-{{timestamp}}",
  "source_url": "{{1.url}}",
  "contacts": {{2.result}}
}`,
        },
        { title: 'Payload de ejemplo', language: 'json', code: json(examplePayload('make')) },
      ],
      engine:
        'Como servicio del motor interno: Webhooks › Custom webhook como disparador y Webhook response devolviendo el JSON de contactos. Sin Webhook response la tarea queda delegada.',
    },
    {
      id: 'zapier',
      label: 'Zapier',
      origin: 'zapier',
      intro: 'Con la acción Webhooks by Zapier (POST) o con Code by Zapier.',
      steps: [
        'Añade la acción Webhooks by Zapier con el evento POST.',
        'URL: la del webhook. Payload Type: json.',
        'Data: service_origin = zapier, source_url y contacts (el texto JSON que devuelve tu paso de IA).',
        'Headers: X-API-Key = tu clave. También puedes usar el paso Code by Zapier de abajo.',
      ],
      snippets: [
        {
          title: 'Code by Zapier (JavaScript)',
          language: 'javascript',
          code: `const res = await fetch('${url}', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'X-API-Key': '${key}' },
  body: JSON.stringify({
    service_origin: 'zapier',
    batch_id: inputData.batch_id || null,
    source_url: inputData.url || null,
    contacts: JSON.parse(inputData.contacts_json || '[]'),
  }),
});
output = await res.json();`,
        },
        { title: 'Payload JSON', language: 'json', code: json(examplePayload('zapier')) },
      ],
      engine:
        'Como servicio del motor interno: disparador Catch Hook. Zapier responde al instante, así que el Zap debe terminar con este POST usando callback.batch_id y callback.source_url del cuerpo recibido.',
    },
    {
      id: 'coze',
      label: 'Coze',
      origin: 'coze',
      intro: 'Con un nodo HTTP en el workflow o importando el webhook como plugin.',
      steps: [
        'Al final del workflow añade un nodo HTTP Request con método POST y la URL del webhook.',
        'Headers: X-API-Key con tu clave. Body JSON con service_origin "coze" y la variable de contactos.',
        'Alternativa: Plugins → Crear plugin → Importar desde OpenAPI con la URL indicada y autenticación por cabecera X-API-Key.',
        'Publica el workflow y prueba con un texto que contenga un correo.',
      ],
      snippets: [
        {
          title: 'Body del nodo HTTP',
          language: 'json',
          code: `{
  "service_origin": "coze",
  "source_url": "{{url}}",
  "contacts": {{contacts}}
}`,
        },
        { title: 'URL del OpenAPI para plugins', language: 'text', code: openapiUrl },
      ],
      engine:
        'Como servicio del motor interno: servicio Coze con token PAT y el workflow_id en "modelo". El workflow recibe url, title, content, candidates e instructions y debe devolver {"contacts": […]}.',
    },
    {
      id: 'botpress',
      label: 'Botpress',
      origin: 'botpress',
      intro: 'Con una tarjeta Execute Code dentro del flujo del bot.',
      steps: [
        'Extrae los contactos con una AI Task y guárdalos en workflow.contacts (lista de {email, phone}).',
        'Guarda la clave como variable de entorno del bot: PUBLICITY_TON_KEY.',
        'Añade una tarjeta Execute Code con el código de abajo.',
        'El resultado (saved, ignored_duplicates) queda en workflow.ingestResult.',
      ],
      snippets: [
        {
          title: 'Execute Code',
          language: 'javascript',
          code: `const response = await axios.post(
  '${url}',
  {
    service_origin: 'botpress',
    batch_id: event.payload?.body?.batch_id ?? null,
    source_url: workflow.sourceUrl ?? event.payload?.body?.url ?? null,
    contacts: workflow.contacts ?? [],
  },
  { headers: { 'X-API-Key': env.PUBLICITY_TON_KEY } }
)
workflow.ingestResult = response.data`,
        },
        { title: 'Payload JSON', language: 'json', code: json(examplePayload('botpress')) },
      ],
      engine:
        'Como servicio del motor interno: usa la URL de la integración Webhook del bot. El evento trae url, content, candidates y callback; responde con los contactos o envíalos con este código.',
    },
    {
      id: 'gemini',
      label: 'Gemini',
      origin: 'gemini',
      intro: 'Agentes y flujos de Gemini (AI Studio, Vertex AI, Gems con Apps Script) que envían contactos al webhook.',
      steps: [
        'Pide a Gemini salida JSON con el esquema de contactos (responseMimeType application/json).',
        'Envía el resultado al webhook con service_origin "gemini".',
        'En agentes con function calling (Vertex AI Agent Builder, ADK), declara la función save_contacts y ejecútala con una llamada HTTP.',
        'Desde Gems o Google Sheets, usa Apps Script con UrlFetchApp.',
      ],
      snippets: [
        {
          title: 'Python (google-genai)',
          language: 'python',
          code: `import json
import requests
from google import genai
from google.genai import types

client = genai.Client(api_key="TU_GEMINI_API_KEY")
texto = open("pagina.txt", encoding="utf-8").read()

respuesta = client.models.generate_content(
    model="gemini-flash-lite-latest",
    contents=f"Extrae solo correos y teléfonos públicos presentes en este texto:\\n{texto}",
    config=types.GenerateContentConfig(
        response_mime_type="application/json",
        response_schema=${JSON.stringify(GEMINI_SCHEMA).replace(/true/g, 'True')},
    ),
)
contactos = json.loads(respuesta.text)["contacts"]

r = requests.post(
    "${url}",
    headers={"X-API-Key": "${key}"},
    json={"service_origin": "gemini", "source_url": "https://empresa.com/contacto", "contacts": contactos},
    timeout=30,
)
print(r.json())  # {"saved": ..., "ignored_duplicates": ...}`,
        },
        {
          title: 'Declaración de función (function calling)',
          language: 'json',
          code: json({
            name: 'save_contacts',
            description:
              'Guarda correos electrónicos y teléfonos públicos en la base de datos común de Publicity-Ton.',
            parameters: {
              type: 'object',
              properties: {
                source_url: { type: 'string', description: 'URL donde se encontraron los contactos' },
                contacts: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      email: { type: 'string', description: 'Correo electrónico público' },
                      phone: { type: 'string', description: 'Teléfono público con prefijo si aparece' },
                    },
                  },
                },
              },
              required: ['contacts'],
            },
          }),
        },
        {
          title: 'Apps Script (Gems, Sheets, Workspace)',
          language: 'javascript',
          code: `function enviarAPublicityTon(contactos, urlFuente) {
  const respuesta = UrlFetchApp.fetch('${url}', {
    method: 'post',
    contentType: 'application/json',
    headers: { 'X-API-Key': '${key}' },
    payload: JSON.stringify({ service_origin: 'gemini', source_url: urlFuente, contacts: contactos }),
    muteHttpExceptions: true,
  });
  return JSON.parse(respuesta.getContentText());
}`,
        },
      ],
      engine:
        'Como servicio del motor interno: añade cada API key de Gemini como servicio tipo Gemini. Cada clave recibe lotes de 10 y, al llegar a su cuota (429), el lote pasa a la siguiente.',
    },
    {
      id: 'generic',
      label: 'cURL y código',
      origin: 'custom_agent',
      intro: 'Para agentes propios o cualquier plataforma que pueda hacer un POST con JSON.',
      steps: [
        'Envía un POST con Content-Type application/json y la cabecera X-API-Key.',
        'Indica service_origin (n8n, dify, make, zapier, coze, botpress, gemini o custom_agent).',
        'Usa "dry_run": true para validar el formato sin guardar.',
      ],
      snippets: [
        { title: 'cURL', language: 'bash', code: curl('custom_agent') },
        {
          title: 'JavaScript (fetch)',
          language: 'javascript',
          code: `await fetch('${url}', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'X-API-Key': '${key}' },
  body: JSON.stringify(${JSON.stringify(examplePayload('custom_agent'))}),
}).then((r) => r.json())`,
        },
        {
          title: 'Python (requests)',
          language: 'python',
          code: `import requests

r = requests.post(
    "${url}",
    headers={"X-API-Key": "${key}"},
    json=${JSON.stringify(examplePayload('custom_agent')).replace(/null/g, 'None')},
    timeout=30,
)
print(r.json())`,
        },
      ],
      engine:
        'Para usar tu agente desde el motor interno, expón un endpoint compatible con /chat/completions y regístralo como servicio OpenAI-compatible.',
    },
  ]
}
