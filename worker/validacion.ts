import type { TLRecordAuthorizer } from '@tldraw/sync-core'
import type { TLAsset, TLShape } from '@tldraw/tlschema'

// Una fila de SQLite en Durable Objects admite hasta 2 MB: dejamos margen.
const MAX_CHARS_REGISTRO = 1_500_000
// La pizarra comprime imágenes a <= 500 KB y páginas de PDF a <= 400 KB; en base64 son ~670 mil caracteres.
const MAX_CHARS_SRC = 800_000

type Rango = readonly [min: number, max: number]

// tipo de shape -> prop -> [mín, máx]. Rangos generosos (~2x el slider) para no frenar usos normales.
const RANGOS: Readonly<Record<string, Readonly<Record<string, Rango>>>> = {
  // Slider 2..10; Array.from({ length: nx }) y doble for de prismas.
  'integral-doble-3d': { nx: [2, 20], ny: [2, 20] },
  // Slider 2..50; tope del for de riemann().
  'integral-simple': { n: [2, 100] },
  // Slider 4..48; tope del for de riemannPolar().
  'coordenadas-polares': { n: [4, 96] },
  // Selector 10/15/20/30 cm; for hasta longitud * 10 y Array.from({ length: longitud + 1 }).
  regla: { longitud: [10, 60] },
  // Sin resize (12 cm o 13,86 cm); for con i * PX_POR_MM < w / < h.
  escuadra: { w: [1, 20000], h: [1, 20000] },
  // Botones de zoom 0.25..64; pasoLindo(2 * escala) y ANCHO / (2 * escala): 0 o negativo rompen la grilla.
  'graficador-libre': { escala: [0.25, 128] },
  // Slider 1..10; divisor (q.x / R) y pasoLindo(2 * R) para las marcas.
  'graficador-3d': { rango: [1, 20] },
}

// tipo de shape -> prop -> largo máximo del texto.
const LARGOS: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  'graficador-libre': { exprF: 200, exprG: 200 },
  'graficador-3d': { exprZ: 200 },
  calculadora: { expr: 200, polinomio: 200 },
}

// tipo de shape -> prop (lista de { expr }) -> [máximo de elementos, largo máximo de cada expr].
const LISTAS: Readonly<Record<string, Readonly<Record<string, readonly [maxItems: number, maxExpr: number]>>>> = {
  // HISTORIAL_CALCULADORA = 8 en schemas.ts; la forma de cada elemento ya la revisa T.object.
  calculadora: { historial: [8, 200] },
}

// Devuelve qué está mal, o null si todo bien. Un prop que no cambió respecto de prev no se revisa:
// así un shape viejo con un valor raro se puede seguir moviendo y la sala queda intacta.
function problema(tipo: string, props: object, previos: object | null): string | null {
  for (const [clave, [min, max]] of Object.entries(RANGOS[tipo] ?? {})) {
    const valor: unknown = Reflect.get(props, clave)
    if (previos && Reflect.get(previos, clave) === valor) continue
    if (typeof valor !== 'number' || !Number.isFinite(valor) || valor < min || valor > max) return `${tipo}.${clave} = ${String(valor)}`
  }
  for (const [clave, max] of Object.entries(LARGOS[tipo] ?? {})) {
    const valor: unknown = Reflect.get(props, clave)
    if (previos && Reflect.get(previos, clave) === valor) continue
    if (typeof valor !== 'string' || valor.length > max) return `${tipo}.${clave} demasiado largo`
  }
  for (const [clave, [maxItems, maxExpr]] of Object.entries(LISTAS[tipo] ?? {})) {
    const valor: unknown = Reflect.get(props, clave)
    if (previos && Reflect.get(previos, clave) === valor) continue
    if (!Array.isArray(valor) || valor.length > maxItems) return `${tipo}.${clave} demasiado larga`
    for (const item of valor) {
      const expr: unknown = typeof item === 'object' && item !== null ? Reflect.get(item, 'expr') : undefined
      if (typeof expr !== 'string' || expr.length > maxExpr) return `${tipo}.${clave} con una cuenta demasiado larga`
    }
  }
  return null
}

function demasiadoGrande(registro: object): boolean {
  return JSON.stringify(registro).length > MAX_CHARS_REGISTRO
}

export const autorizarShape: TLRecordAuthorizer<TLShape, void> = (args) => {
  if (args.type === 'delete') return args.prev
  const { next } = args
  const previos = args.type === 'update' ? args.prev.props : null
  const motivo = demasiadoGrande(next) ? `${next.type} demasiado grande` : problema(next.type, next.props, previos)
  if (motivo) {
    console.warn('[validación] escritura rechazada:', motivo)
    return null
  }
  return next
}

export const autorizarAsset: TLRecordAuthorizer<TLAsset, void> = (args) => {
  if (args.type === 'delete') return args.prev
  const { next } = args
  const src: unknown = Reflect.get(next.props, 'src')
  if (demasiadoGrande(next) || (typeof src === 'string' && src.length > MAX_CHARS_SRC)) {
    console.warn('[validación] asset rechazado por tamaño')
    return null
  }
  return next
}
