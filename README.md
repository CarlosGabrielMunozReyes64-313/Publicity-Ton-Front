# Publicity-Ton-Front

Panel web de **Publicity-Ton** construido con **Vite + React + TypeScript + Tailwind CSS + Lucide Icons** (React Compiler activado). Se conecta a `Publicity-Ton-Back` (FastAPI) para gestionar la base de datos común de contactos públicos (correos y teléfonos).

## Puesta en marcha

```bash
cd Publicity-Ton-Front
npm install
cp .env.example .env    # opcional
npm run dev             # http://localhost:5173
```

El backend debe estar corriendo (por defecto en `http://127.0.0.1:8000`):

```bash
cd ../Publicity-Ton-Back
fastapi dev app/main.py
```

Otros comandos:

```bash
npm run build     # tsc -b && vite build -> dist/
npm run preview   # sirve dist/ con el mismo proxy hacia el backend
npm run lint      # oxlint
```

## Conexión con el backend

| Variable | Uso |
|---|---|
| `VITE_API_URL` | URL base que usa el navegador para llamar a la API. **Vacía** (recomendado en desarrollo) = rutas relativas `/api/...` a través del proxy de Vite. En producción, por ejemplo `https://api.mi-dominio.com` (añádelo a `CORS_ORIGINS` del backend). |
| `VITE_PROXY_TARGET` | Destino del proxy de `vite.config.ts` para `/api`, `/docs` y `/openapi.json` (por defecto `http://127.0.0.1:8000`). |

### Cambiar la API desde el panel (sin recargar)

En la pestaña **Conexión** se puede pegar o editar la URL base del backend y la clave de administración:

- **Probar conexión** comprueba de verdad: alcance (`/api/health`), CORS para el origen actual, configuración (`/api/meta`), autenticación (`/api/services` con la sesión o `X-Admin-Key`) y el stream de la terminal (`/api/logs/stream`). Cada paso se muestra en la UI y en la terminal en vivo.
- **Guardar y conectar** guarda la URL en `localStorage` (`publicity-ton.api-base`) y la aplica al instante en el cliente HTTP, los datos, los servicios y la terminal. **Restablecer predeterminada** vuelve a `VITE_API_URL` o al mismo origen.
- Se aceptan URL con o sin esquema (`127.0.0.1:8000`) y se ignoran rutas pegadas por error (`/api/health`, `/docs`).
- **Registrar servicio o clave**: pega la URL de un webhook o una API key (Gemini `AIza…`, Dify `app-…`, Coze `pat_…`, `sk-…`), el tipo se detecta solo; **Probar conexión** la prueba en el backend sin guardarla (`POST /api/services/test-config`) y **Guardar servicio** la añade a la rotación con lotes de 10. El formulario de Servicios también tiene **Probar conexión** antes de guardar.

Los tipos de `src/types/api.ts` reflejan exactamente los esquemas Pydantic del backend, y `src/lib/api.ts` cubre todos sus endpoints:

| Pantalla | Endpoints |
|---|---|
| Base de datos | `GET /api/stats`, `GET /api/contacts`, `GET /api/contacts/export`, `DELETE /api/contacts/{id}` |
| Envíos | `GET/PUT /api/mail/status`, `/api/mail/senders`, `/api/mail/routes` (+ `preview`, `test`, `stats`), `GET /api/mail/events`, `GET /api/mail/enrollments` (+ `export`, `mark`) |
| Scraping | `POST /api/scrape/start`, `GET /api/scrape/status` (cada 2 s mientras está activo), `POST /api/scrape/stop`, `GET /api/scrape/pending` |
| Conexión | `GET /api/health`, `GET /api/meta`, `POST /api/services/test-config` |
| Servicios | `GET/POST /api/services`, `PUT /api/services/{id}`, `PATCH /api/services/{id}/toggle`, `POST /api/services/{id}/reset-limit`, `POST /api/services/reset-all`, `POST /api/services/{id}/test`, `DELETE /api/services/{id}` |
| Webhook | `GET /api/webhook/info`, `POST /api/webhook/rotate-key`, `GET /api/webhook/schema`, `POST /api/webhook/ingest` (prueba con `dry_run`) |
| Terminal | `GET /api/logs/stream` (Server-Sent Events), `GET /api/logs` (polling de respaldo), `DELETE /api/logs` |
| General | `GET /api/health`, `GET /api/meta` |

## Usuarios e inicio de sesión

El panel se abre con **correo y contraseña** (tabla `app_users` del backend). Los agentes y servicios
están en la base de datos del backend, así que cualquier usuario aprobado ve los mismos desde
cualquier navegador o dispositivo con solo iniciar sesión.

- **Primera vez**: en la pantalla de inicio, «Crear la cuenta de administrador» (pide la `ADMIN_API_KEY`
  del backend; solo funciona si todavía no existe ningún admin).
- **Solicitar una cuenta**: la persona se registra y queda **pendiente**; no puede entrar hasta que un
  administrador la apruebe en la sección **Usuarios** y elija su rol.
- **Roles**: *Lector* solo ve los servicios y agentes IA · *Operador* usa todo el panel · *Administrador*
  además aprueba solicitudes, suspende, cambia roles, restablece contraseñas y crea cuentas.
- **Mi cuenta** (menú de arriba a la derecha): cambiar la contraseña y cerrar sesión.
- La sesión (token de `/api/auth/login`) se guarda en el navegador junto con la URL del backend; si el
  token caduca, se revoca (cambio de contraseña o de rol) o la cuenta se suspende, el panel vuelve a la
  pantalla de inicio con el motivo. Cambiar la URL del backend cierra la sesión.
- **Entrar con la clave** (acceso de emergencia): sigue disponible la `ADMIN_API_KEY` en `X-Admin-Key`.
- Las credenciales viajan siempre en cabeceras (también el stream de la terminal, leído con `fetch`),
  nunca en la URL.

| Pantalla | Endpoints |
|---|---|
| Inicio de sesión | `POST /api/auth/login`, `POST /api/auth/register`, `POST /api/auth/bootstrap-admin`, `GET /api/meta` |
| Mi cuenta | `GET /api/auth/me`, `POST /api/auth/change-password` |
| Usuarios | `GET/POST /api/users`, `POST /api/users/{id}/approve`, `/deactivate`, `/activate`, `/reset-password`, `PATCH /api/users/{id}`, `DELETE /api/users/{id}` |

## Vistas

1. **Base de datos común**: total de contactos, correos únicos, teléfonos únicos y servicios activos; desglose por origen (n8n, Dify, Make, Zapier, Coze, Botpress, **Gemini**, agente propio, motor interno) y por servicio validador del motor interno; búsqueda instantánea, filtro por `service_origin`, paginación y exportación CSV/JSON con los filtros aplicados.
   - **Envíos**: rutas de correo por sector y país con pasos y botones (cada botón lleva a otro paso o termina la ruta, y «si no hace clic en N días → paso X»); buzones SMTP con límite diario y pausa; interruptor general; actividad en vivo y lista de interesados con exportación CSV.
2. **Centro de scraping**: carga masiva de URLs (pegar o archivo `.txt`/`.csv`), tamaño de lote (10 por defecto), modo de turnos, servicios incluidos, robots.txt y respaldo regex. El monitor muestra el servicio en turno (incluido Gemini), las 10 tareas del lote con su estado, progreso, rotaciones automáticas, uso por servicio, resultados recientes y registro de eventos.
3. **Servicios y turnos**: alta, edición, activación/desactivación, prueba de conexión, reinicio de cuota diaria (individual o de todos) y eliminación de servicios `n8n`, `Dify`, `Make`, `Zapier`, `Coze`, `Botpress`, `Gemini` y `openai_compatible`, con `batch_size = 10` por defecto.
   - **Exportar agentes**: descarga `publicity-ton-agentes-AAAA-MM-DD.json` con la configuración de todos los agentes (claves incluidas, opcional) y, si quieres, la conexión del panel (URL de la API y clave de administración). **El archivo contiene secretos**: guárdalo en privado.
   - **Importar agentes**: carga ese archivo en cualquier navegador. Muestra una vista previa (se crea / se actualiza / sin cambios / se elimina), no duplica los agentes que ya existen y, si el archivo trae la conexión, deja el navegador conectado sin escribir la clave. Modo *Agregar y actualizar* (recomendado) o *Reemplazar todo*.
4. **Webhook para agentes**: URL `POST /api/webhook/ingest`, cabecera `X-API-Key` (mostrar, copiar, regenerar), URL pública para túneles, guías y fragmentos listos para copiar para **n8n, Dify, Make, Zapier, Coze, Botpress y Gemini** (Python, function calling y Apps Script), probador del webhook y JSON Schema del payload.

5. **Terminal en tiempo real**: logs en vivo del backend (servidor, peticiones HTTP, orquestador, rotación de lotes de 10, fallbacks, webhook, servicios) por Server-Sent Events, con respaldo automático a polling cada 2 s, junto a los eventos del frontend (peticiones a la API, cambios de estado del scraping, errores de red, acciones del usuario, avisos y `console.info/warn/error` interceptados sin alterar la consola). Filtros por origen `ALL` / `BACKEND` / `FRONTEND`, nivel `DEBUG` / `INFO` / `WARN` / `ERROR`, categoría y texto; auto-scroll, pausa, descarga `.log` y limpiar.
6. **Conexión**: URL base de la API (y la clave de administración en el modo de emergencia) editables en caliente con prueba real, y registro rápido de URLs/claves de servicios (incluido Gemini) con prueba previa.
7. **Usuarios** (solo administradores): solicitudes pendientes, aprobar con rol, rechazar, suspender, reactivar, cambiar rol, restablecer contraseña y crear cuentas.

## Logo (SVG, PNG o JPG)

La cabecera muestra el logo buscando en `public/`:

| Formato | Archivo |
|---|---|
| SVG | `public/logo.svg` |
| PNG | `public/logo.png` |
| JPG | `public/logo.jpg` (o `logo.jpeg`) |

- Por defecto el orden es SVG → PNG → JPG; si un archivo falta se pasa al siguiente y, si no hay ninguno, se muestra la marca por defecto.
- Pulsa el logo (o el icono de imagen de la cabecera) para elegir el formato preferido, ver cuáles están disponibles o subir un logo propio (SVG, PNG o JPG, hasta 1,5 MB, guardado solo en este navegador).
- Para cambiarlo de forma permanente, reemplaza los archivos de `public/` con el mismo nombre. `index.html` usa `logo.svg` como favicon.

## Estructura

```
src/
├── App.tsx                 # Cabecera con logo, navegación lateral / pestañas móviles
├── main.tsx
├── index.css               # Tailwind v4 + tokens de diseño (modo oscuro)
├── types/api.ts            # Tipos idénticos a los esquemas del backend
├── lib/
│   ├── api.ts              # Cliente HTTP (VITE_API_URL / proxy, sesión en cabeceras)
│   ├── session.ts          # Sesión de usuario (token, rol) y modo clave de administración
│   ├── AppContext.tsx      # Estado global: salud, servicios, estado del scraping (polling)
│   ├── LogsContext.tsx     # Logs del backend en vivo (SSE con respaldo a polling)
│   ├── clientLog.ts        # Registro de eventos del frontend y captura segura de consola
│   ├── logo.ts             # Preferencia de logo (SVG/PNG/JPG/subido) y detección de archivos
│   ├── connection.ts       # Prueba real de una URL de API (alcance, CORS, meta, auth, SSE)
│   ├── serviceDetect.ts    # Detección del tipo de servicio a partir de la URL o la clave pegadas
│   ├── catalog.ts          # Colores, iconos y guías por origen/tipo de servicio
│   ├── snippets.ts         # Guías y fragmentos por plataforma
│   └── format.ts
├── hooks/                  # usePolling, useDebounced, useCopy
├── components/
│   ├── AppLogo.tsx         # Logo con respaldo SVG → PNG → JPG → marca por defecto
│   ├── LogoSettings.tsx    # Selector y subida de logo
│   ├── LoginScreen.tsx     # Iniciar sesión, solicitar cuenta, crear el primer admin
│   ├── AccountMenu.tsx     # Mi cuenta (contraseña) y cerrar sesión
│   └── ui/                 # Botones, campos, modal, toasts, bloques de código…
└── views/                  # ContactsView, EnviosView (+ envios/), ScrapeView, ServicesView, WebhookView, TerminalView, ConnectionView, UsersView
```
