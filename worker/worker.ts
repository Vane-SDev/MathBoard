export { SalaDurableObject } from './SalaDurableObject'
export { IndiceSalas } from './IndiceSalas'
import { limpiarEtiqueta } from '../src/lib/clausura'

const RUTA_SALA = /^\/api\/connect\/([a-z0-9-]{1,40})$/
const RUTA_ACCION = /^\/api\/salas\/([a-z0-9-]{1,40})\/(abrir|clausurar|actividad|renombrar)$/

// Bearer token: con next dev la web (puerto 3000) llama a wrangler dev (8787), por eso CORS abierto.
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization',
  'Access-Control-Expose-Headers': 'Retry-After',
}

function responder(cuerpo: unknown, status = 200): Response {
  return Response.json(cuerpo, { status, headers: CORS })
}

// Compara contra el secreto CLAVE_PROFE en tiempo constante (hash + timingSafeEqual).
async function esProfe(request: Request, env: Env): Promise<boolean> {
  const esperada = env.CLAVE_PROFE
  const dada = request.headers.get('Authorization')?.replace(/^Bearer /, '') ?? ''
  if (!esperada || !dada) return false
  const codificar = (t: string) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))
  const [a, b] = await Promise.all([codificar(dada), codificar(esperada)])
  return crypto.subtle.timingSafeEqual(a, b)
}

// --- H1: límite de intentos a la clave de profe (en memoria de este isolate) ---
// 5 fallos dentro de 15 min => esa IP queda bloqueada 15 min. Un acierto borra sus fallos.
// Vive en la memoria del isolate: se pierde si Cloudflare lo recicla y no se comparte entre isolates.
// Es un freno, no la defensa principal: la defensa es que la clave sea larga y aleatoria.
const MAX_FALLOS = 5
const VENTANA_MS = 15 * 60 * 1000
const BLOQUEO_MS = 15 * 60 * 1000
const MAX_IPS = 5000

type Intentos = { fallos: number; primero: number; bloqueadoHasta: number }
const intentos = new Map<string, Intentos>()

// IP real del visitante (la pone Cloudflare). En wrangler dev puede faltar.
function ipDe(request: Request): string {
  return request.headers.get('CF-Connecting-IP') ?? 'local'
}

// Segundos de bloqueo que le quedan a esa IP (0 = puede intentar).
function segundosBloqueada(ip: string, ahora: number): number {
  const registro = intentos.get(ip)
  if (!registro || registro.bloqueadoHasta <= ahora) return 0
  return Math.ceil((registro.bloqueadoHasta - ahora) / 1000)
}

function registrarFallo(ip: string, ahora: number): void {
  const previo = intentos.get(ip)
  const vigente = previo && ahora - previo.primero < VENTANA_MS ? previo : { fallos: 0, primero: ahora, bloqueadoHasta: 0 }
  vigente.fallos += 1
  if (vigente.fallos >= MAX_FALLOS) vigente.bloqueadoHasta = ahora + BLOQUEO_MS
  intentos.delete(ip) // reinsertar la deja al final (orden = más reciente)
  intentos.set(ip, vigente)
  if (intentos.size > MAX_IPS) podar(ahora)
}

// Tope de memoria: primero se van los vencidos; si sigue lleno, los más viejos.
function podar(ahora: number): void {
  for (const [ip, r] of intentos) {
    if (r.bloqueadoHasta <= ahora && ahora - r.primero >= VENTANA_MS) intentos.delete(ip)
  }
  for (const ip of intentos.keys()) {
    if (intentos.size <= MAX_IPS) break
    intentos.delete(ip)
  }
}

const indice = (env: Env) => env.INDICE.get(env.INDICE.idFromName('indice'))

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url)

    const coincide = RUTA_SALA.exec(pathname)
    if (coincide) {
      if (request.headers.get('Upgrade') !== 'websocket') return new Response('Se espera WebSocket', { status: 426 })
      // idFromName: todos los que abren la misma sala caen en el mismo Durable Object.
      // Ahí se decide si la sala existe (la creó la profe) o está clausurada.
      const sala = env.SALA.get(env.SALA.idFromName(coincide[1]))
      return sala.fetch(request)
    }

    if (!pathname.startsWith('/api/salas')) return new Response('No encontrado', { status: 404 })
    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS })
    const ip = ipDe(request)
    const ahora = Date.now()
    const espera = segundosBloqueada(ip, ahora)
    if (espera > 0) {
      return Response.json(
        { error: `Demasiados intentos. Probá de nuevo en ${Math.ceil(espera / 60)} min.` },
        { status: 429, headers: { ...CORS, 'Retry-After': String(espera) } }
      )
    }
    if (!(await esProfe(request, env))) {
      registrarFallo(ip, ahora)
      return responder({ error: 'Clave de profe incorrecta' }, 401)
    }
    intentos.delete(ip)

    if (pathname === '/api/salas' && request.method === 'GET') return responder(await indice(env).listar())

    const accion = RUTA_ACCION.exec(pathname)
    if (!accion) return responder({ error: 'Ruta no encontrada' }, 404)
    const [, nombre, verbo] = accion
    const sala = env.SALA.get(env.SALA.idFromName(nombre))

    if (verbo === 'actividad' && request.method === 'GET') return responder(await sala.actividad())

    // Renombrar = solo la etiqueta del índice. El cuerpo es texto plano (sin preflight extra de CORS).
    if (verbo === 'renombrar' && request.method === 'POST') {
      const crudo = await request.text()
      if (crudo.length > 500) return responder({ error: 'Nombre demasiado largo' }, 413)
      const etiqueta = limpiarEtiqueta(crudo)
      await indice(env).renombrar(nombre, etiqueta)
      return responder({ nombre, etiqueta })
    }

    if ((verbo === 'abrir' || verbo === 'clausurar') && request.method === 'POST') {
      const clausurada = verbo === 'clausurar'
      // Primero la sala (guarda su estado y, si clausura, corta a los conectados); después el índice.
      await (clausurada ? sala.clausurar() : sala.abrir())
      await indice(env).marcar(nombre, clausurada)
      return responder({ nombre, clausurada })
    }
    return responder({ error: 'Método no permitido' }, 405)
  },
} satisfies ExportedHandler<Env>
