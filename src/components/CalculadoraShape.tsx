'use client'

import { HTMLContainer, type TLShape } from 'tldraw'
import { LabShapeUtil } from '@/components/LabShapeUtil'
import { calculadoraProps, calculadoraDefaults, HISTORIAL_CALCULADORA, type EntradaCalculadora } from '@/shapes/schemas'
import { calcular, polinomio, type AnguloCalculo, type Calculo, type ModoAngulo } from '@/lib/parser'
import { raicesPolinomio, type Raices } from '@/lib/polinomios'
import { fraccionPi } from '@/lib/trig'

export type CalculadoraShape = TLShape<'calculadora'>

type Props = CalculadoraShape['props']

// Tecla: lo que se ve y lo que agrega al final de la cuenta. Las de acción van aparte.
type Tecla = { ver: string; poner: string; tipo?: 'fn' | 'num' | 'op' }
type Accion = 'borrar' | 'limpiar' | 'igual'

const FILAS: (Tecla | Accion)[][] = [
  [
    { ver: 'sen', poner: 'sen(', tipo: 'fn' },
    { ver: 'cos', poner: 'cos(', tipo: 'fn' },
    { ver: 'tg', poner: 'tg(', tipo: 'fn' },
    { ver: '√', poner: '√(', tipo: 'fn' },
    { ver: '∛', poner: '∛(', tipo: 'fn' },
  ],
  [
    { ver: 'arcsen', poner: 'arcsen(', tipo: 'fn' },
    { ver: 'arccos', poner: 'arccos(', tipo: 'fn' },
    { ver: 'arctg', poner: 'arctg(', tipo: 'fn' },
    { ver: 'x²', poner: '^2', tipo: 'op' },
    { ver: 'xʸ', poner: '^', tipo: 'op' },
  ],
  [
    { ver: 'ln', poner: 'ln(', tipo: 'fn' },
    { ver: 'log', poner: 'log(', tipo: 'fn' },
    { ver: 'π', poner: 'π', tipo: 'fn' },
    { ver: 'e', poner: 'e', tipo: 'fn' },
    { ver: 'ans', poner: 'ans', tipo: 'fn' },
  ],
  [
    { ver: '7', poner: '7' },
    { ver: '8', poner: '8' },
    { ver: '9', poner: '9' },
    { ver: '(', poner: '(', tipo: 'op' },
    { ver: ')', poner: ')', tipo: 'op' },
  ],
  [
    { ver: '4', poner: '4' },
    { ver: '5', poner: '5' },
    { ver: '6', poner: '6' },
    { ver: '×', poner: '×', tipo: 'op' },
    { ver: '÷', poner: '÷', tipo: 'op' },
  ],
  [
    { ver: '1', poner: '1' },
    { ver: '2', poner: '2' },
    { ver: '3', poner: '3' },
    { ver: '+', poner: '+', tipo: 'op' },
    { ver: '−', poner: '−', tipo: 'op' },
  ],
  [{ ver: '0', poner: '0' }, { ver: ',', poner: ',' }, 'borrar', 'limpiar', 'igual'],
]

const ETIQUETA_ACCION: Record<Accion, string> = {
  borrar: '⌫',
  limpiar: 'C',
  igual: '=',
}
const AYUDA = 'Escribí o tocá teclas. Enter calcula. Ej: sen(30), √(2)÷2, 2^10, ans×3'
const AYUDA_RAICES = 'Escribí un polinomio en x. Ej: x^3 − 6x^2 + 11x − 6'

const frenar = (e: { stopPropagation: () => void }) => e.stopPropagation()

const SUPERINDICES: Record<string, string> = {
  '-': '⁻',
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
}

// Coma decimal y sin punto de miles: 1024 y no 1.024, que en clase se confunde con un decimal
const decimales = (v: number, dec: number) => v.toLocaleString('es-AR', { maximumFractionDigits: dec, useGrouping: false })

/** Coma decimal es-AR; números enormes o muy chicos en notación científica: 1,23 × 10⁻⁷ */
export function formatoCalculadora(v: number): string {
  const a = Math.abs(v)
  if (a !== 0 && (a >= 1e12 || a < 1e-6)) {
    const [mantisa, exponente] = v.toExponential(6).split('e')
    const exp = exponente.replace('+', '').replace(/[-0-9]/g, (c) => SUPERINDICES[c])
    return `${decimales(Number(mantisa), 6)} × 10${exp}`
  }
  return decimales(v, 10)
}

// Signo menos tipográfico, como en el resto de la pizarra
const numero = (v: number) => formatoCalculadora(v).replace('-', '−')
const conParentesis = (v: number) => (v < 0 ? `(${numero(v)})` : numero(v))
const SUBINDICES = ['₀', '₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉']
const subindice = (n: number) => String(n).replace(/[0-9]/g, (d) => SUBINDICES[Number(d)])
const NOMBRE_MULTIPLICIDAD = ['', '', 'doble', 'triple']

/** Radianes como fracción de π cuando se puede (π/3), si no en decimal */
const enRadianes = (r: number) => {
  const f = fraccionPi(r)
  return f.includes('π') ? f : numero(r)
}

/** La conversión escrita, para que se vea la cuenta: 60° · π/180° = π/3 rad */
function conversion(a: AnguloCalculo, modo: ModoAngulo): string {
  const g = numero(a.grados)
  const r = enRadianes(a.radianes)
  return modo === 'grados' ? `${g}° · π/180° = ${r} rad` : `${r} rad · 180°/π = ${g}°`
}

/** 'sen(30°) = 1/2 ≈ 0,5' — en grados, el ° se agrega al mostrar (la cuenta se guarda tal cual se escribió) */
function resultado(c: Calculo & { ok: true }): string {
  const decimal = formatoCalculadora(c.valor)
  return c.exacto && c.exacto !== decimal ? `${c.exacto} ≈ ${decimal}` : decimal
}

function Calculadora({ id, props, actualizar }: { id: string; props: Props; actualizar: (p: Partial<Props>) => void }) {
  const { expr, modo, historial, herramienta } = props
  const enRaices = herramienta === 'raices'
  const ans = historial[0]?.valor ?? 0
  const vista = calcular(expr, { modo, ans })
  const poli = enRaices ? polinomio(props.polinomio, ans) : null
  const raices = poli?.ok ? raicesPolinomio(poli.coef) : null

  // El input y el teclado escriben en la cuenta o en el polinomio, según la pestaña
  const texto = enRaices ? props.polinomio : expr
  const fijar = (t: string) => actualizar(enRaices ? { polinomio: t } : { expr: t })
  const poner = (t: string) => fijar((texto + t).slice(0, 200))

  const igual = () => {
    if (enRaices || !vista.ok) return
    const nueva: EntradaCalculadora = { expr, modo, valor: vista.valor }
    actualizar({
      expr: '',
      historial: [nueva, ...historial].slice(0, HISTORIAL_CALCULADORA),
    })
  }

  const accion = (a: Accion) => {
    if (a === 'borrar') fijar(texto.slice(0, -1))
    else if (a === 'limpiar') fijar('')
    else igual()
  }

  const cambiarModo = (m: ModoAngulo) => actualizar({ modo: m })

  const claseTecla = (t: Tecla | Accion) => {
    const base = 'h-10 rounded-lg font-mono cursor-pointer transition-colors whitespace-nowrap'
    if (t === 'igual') return `${base} text-lg bg-fuchsia-600 hover:bg-fuchsia-500 text-white`
    if (t === 'borrar' || t === 'limpiar') return `${base} text-base bg-zinc-800 hover:bg-zinc-700 text-fuchsia-300`
    if (t.tipo === 'fn') return `${base} text-sm bg-purple-900/60 hover:bg-purple-800 text-purple-100`
    if (t.tipo === 'op') return `${base} text-lg bg-indigo-900/60 hover:bg-indigo-800 text-indigo-100`
    return `${base} text-lg bg-zinc-800 hover:bg-zinc-700 text-white`
  }

  const chipModo = (m: ModoAngulo, label: string) => (
    <button
      onClick={() => cambiarModo(m)}
      className={`px-2.5 py-0.5 rounded-full text-xs font-semibold cursor-pointer ${
        modo === m ? 'bg-fuchsia-600 text-white' : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700'
      }`}
    >
      {label}
    </button>
  )

  const pestana = (h: Props['herramienta'], label: string) => (
    <button
      onClick={() => actualizar({ herramienta: h })}
      className={`px-2.5 py-0.5 rounded-full text-xs font-semibold cursor-pointer ${
        herramienta === h ? 'bg-purple-600 text-white' : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700'
      }`}
    >
      {label}
    </button>
  )

  // En Raíces la tecla ans escribe x
  const tecla = (t: Tecla): Tecla => (enRaices && t.poner === 'ans' ? { ver: 'x', poner: 'x', tipo: 'fn' } : t)
  const valido = enRaices ? (poli?.ok ?? false) : vista.ok

  return (
    <HTMLContainer
      id={id}
      style={{ pointerEvents: 'all' }}
      className="w-full h-full bg-zinc-950 border-2 border-purple-500/60 rounded-xl p-3 text-white shadow-2xl flex flex-col gap-2 select-none pointer-events-auto"
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-purple-400">Calculadora</span>
        <div className="flex gap-1" onPointerDown={frenar} onPointerMove={frenar} onPointerUp={frenar}>
          {pestana('cuentas', 'Cuentas')}
          {pestana('raices', 'Raíces')}
          {!enRaices && <span className="w-px bg-zinc-700 mx-0.5" />}
          {!enRaices && chipModo('grados', 'GRA')}
          {!enRaices && chipModo('radianes', 'RAD')}
        </div>
      </div>

      {/* Pantalla */}
      <div
        className="bg-zinc-900 p-2 rounded-lg border border-zinc-800 flex flex-col gap-1"
        onPointerDown={frenar}
        onPointerMove={frenar}
        onPointerUp={frenar}
      >
        <input
          type="text"
          value={texto}
          spellCheck={false}
          maxLength={200}
          placeholder={enRaices ? 'P(x)' : '0'}
          onChange={(e) => fijar(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter') igual()
          }}
          onKeyUp={frenar}
          className={`w-full bg-zinc-950 text-white font-mono text-lg px-2 py-1 rounded border outline-none ${
            valido || texto === '' ? 'border-zinc-700 focus:border-purple-500' : 'border-red-500/70'
          }`}
        />
        <div className="min-h-12 text-right font-mono flex flex-col justify-center">
          {texto === '' ? (
            <span className="text-zinc-600 text-sm">{enRaices ? AYUDA_RAICES : AYUDA}</span>
          ) : enRaices ? (
            poli?.ok ? (
              <span className="text-sm text-purple-200">
                {raices && raices.grado === 0 ? 'Es un número: no tiene x' : `P(x) de grado ${raices?.grado}`}
              </span>
            ) : (
              <span className="text-sm text-red-400">
                {poli?.error}
                {poli && poli.pos >= 0 && ` (posición ${poli.pos + 1})`}
              </span>
            )
          ) : vista.ok ? (
            <>
              {/* Achica la letra si el resultado es largo, así no empuja el historial */}
              <span className={`${resultado(vista).length > 20 ? 'text-lg' : 'text-2xl'} text-fuchsia-200 break-words`}>
                = {resultado(vista)}
              </span>
              {vista.angulo && <span className="text-xs text-purple-300">{conversion(vista.angulo, modo)}</span>}
            </>
          ) : (
            <span className="text-sm text-red-400">
              {vista.error}
              {vista.pos >= 0 && ` (posición ${vista.pos + 1})`}
            </span>
          )}
        </div>
      </div>

      {/* Teclado */}
      <div className="grid grid-cols-5 gap-1.5" onPointerDown={frenar} onPointerMove={frenar} onPointerUp={frenar}>
        {FILAS.flat().map((original) => {
          const t = typeof original === 'string' ? original : tecla(original)
          return (
            <button
              key={typeof t === 'string' ? t : t.ver}
              onClick={() => (typeof t === 'string' ? accion(t) : poner(t.poner))}
              className={`${claseTecla(t)} ${enRaices && t === 'igual' ? 'opacity-30' : ''}`}
            >
              {typeof t === 'string' ? ETIQUETA_ACCION[t] : t.ver}
            </button>
          )
        })}
      </div>

      {enRaices && raices && <PanelRaices r={raices} />}

      {/* Historial: tocar una cuenta la vuelve a cargar */}
      {!enRaices && (
        <div
          className="flex-1 min-h-0 flex flex-col gap-0.5 overflow-hidden"
          onPointerDown={frenar}
          onPointerMove={frenar}
          onPointerUp={frenar}
        >
          <span className="text-[11px] uppercase text-purple-300">Historial</span>
          {historial.length === 0 && <span className="text-xs text-zinc-600">Todavía no hay cuentas.</span>}
          {historial.map((h, i) => {
            // El exacto no se guarda: se recalcula con el ans que tenía esa cuenta
            const c = calcular(h.expr, {
              modo: h.modo,
              ans: historial[i + 1]?.valor ?? 0,
            })
            const texto = c.ok && Math.abs(c.valor - h.valor) < 1e-9 ? resultado(c) : formatoCalculadora(h.valor)
            return (
              <button
                key={i}
                onClick={() => actualizar({ expr: h.expr, modo: h.modo })}
                className="flex items-baseline gap-2 text-left font-mono text-xs px-2 py-0.5 rounded hover:bg-zinc-800 cursor-pointer"
                title="Volver a cargar esta cuenta"
              >
                <span className="text-[10px] text-zinc-500 w-7 shrink-0">{h.modo === 'grados' ? 'GRA' : 'RAD'}</span>
                <span className="text-zinc-300 truncate">{h.expr}</span>
                <span className="ml-auto text-fuchsia-300 whitespace-nowrap">= {texto}</span>
              </button>
            )
          })}
        </div>
      )}
    </HTMLContainer>
  )
}

function PanelRaices({ r }: { r: Raices }) {
  const { bhaskara, raices, grado, factorizada } = r
  const aproximadas = raices.some((x) => x.exacta === null)
  return (
    <div className="flex-1 min-h-0 flex flex-col gap-1 overflow-hidden font-mono text-sm">
      <span className="text-[11px] uppercase text-purple-300 font-sans">Raíces reales</span>
      {bhaskara && (
        <div className="text-xs text-zinc-300 flex flex-col gap-0.5">
          <span>
            Δ = b² − 4ac = {conParentesis(bhaskara.b)}² − 4·
            {conParentesis(bhaskara.a)}·{conParentesis(bhaskara.c)} = {numero(bhaskara.delta)}
          </span>
          {bhaskara.delta >= 0 && (
            <span>
              x = (−b ± √Δ) / 2a = ({numero(-bhaskara.b)} ± √{numero(bhaskara.delta)}) / {numero(2 * bhaskara.a)}
            </span>
          )}
        </div>
      )}
      {grado >= 1 && raices.length === 0 && (
        <span className="text-fuchsia-200">
          No tiene raíces reales
          {bhaskara && bhaskara.delta < 0 ? ' (Δ < 0)' : ''}
        </span>
      )}
      {raices.map((x, i) => (
        <span key={i} className="text-fuchsia-200">
          x{subindice(i + 1)} {x.exacta ? `= ${x.exacta}` : `≈ ${numero(x.valor)}`}
          {x.exacta?.includes('√') && <span className="text-zinc-400"> ≈ {numero(x.valor)}</span>}
          {x.multiplicidad > 1 && (
            <span className="text-purple-300"> ({NOMBRE_MULTIPLICIDAD[x.multiplicidad] ?? `multiplicidad ${x.multiplicidad}`})</span>
          )}
        </span>
      ))}
      {factorizada && <span className="text-indigo-200 break-words">P(x) = {factorizada}</span>}
      {aproximadas && <span className="text-[11px] text-zinc-500 font-sans">Las que tienen ≈ son aproximadas (10 decimales).</span>}
    </div>
  )
}

export class CalculadoraShapeUtil extends LabShapeUtil<CalculadoraShape> {
  static override type = 'calculadora' as const

  static override props = calculadoraProps

  override getDefaultProps(): CalculadoraShape['props'] {
    return { ...calculadoraDefaults, historial: [] }
  }

  override contenido(shape: CalculadoraShape) {
    const actualizar = (props: Partial<Props>) => {
      this.editor.updateShape<CalculadoraShape>({
        id: shape.id,
        type: 'calculadora',
        props,
      })
    }
    return <Calculadora id={shape.id} props={shape.props} actualizar={actualizar} />
  }

  override indicator(shape: CalculadoraShape) {
    return <rect width={shape.props.w} height={shape.props.h} rx={12} ry={12} />
  }

  override getIndicatorPath(shape: CalculadoraShape): Path2D {
    const path = new Path2D()
    path.roundRect(0, 0, shape.props.w, shape.props.h, 12)
    return path
  }
}
