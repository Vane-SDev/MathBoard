// Parser de expresiones en x, y, z, sin eval: tokenizer + descenso recursivo → closures
import { exactos, fraccionPi } from './trig'

type Fn1 = (x: number) => number
type Fn = (x: number, y: number, z: number) => number
export type Variable = 'x' | 'y' | 'z'

const FUNCIONES = {
  sen: Math.sin,
  sin: Math.sin,
  cos: Math.cos,
  tg: Math.tan,
  tan: Math.tan,
  ln: Math.log,
  log: Math.log10,
  raiz: Math.sqrt,
  sqrt: Math.sqrt,
  abs: Math.abs,
  exp: Math.exp,
  arcsen: Math.asin,
  asin: Math.asin,
  arccos: Math.acos,
  acos: Math.acos,
  arctg: Math.atan,
  atan: Math.atan,
  cbrt: Math.cbrt,
} as const satisfies Record<string, Fn1>

type NombreFn = keyof typeof FUNCIONES
type Constante = 'pi' | 'π' | 'e' | 'ans'
type Op = '+' | '-' | '*' | '/' | '^' | '(' | ')' | '|'

type Token =
  | { tipo: 'num'; valor: number; pos: number }
  | { tipo: 'var'; nombre: Variable; pos: number }
  | { tipo: 'const'; nombre: Constante; pos: number }
  | { tipo: 'fn'; nombre: NombreFn; pos: number }
  | { tipo: 'op'; op: Op; pos: number }
  | { tipo: 'fin'; pos: number }

type Nodo =
  | { k: 'num'; v: number }
  | { k: 'var'; nombre: Variable }
  | { k: 'ans' }
  | { k: 'neg'; a: Nodo }
  | { k: 'bin'; op: '+' | '-' | '*' | '/' | '^'; a: Nodo; b: Nodo }
  | { k: 'fn'; nombre: NombreFn; a: Nodo }

export type Parseo = { ok: true; f: (x: number) => number } | { ok: false; error: string; pos: number }
export type Parseo2 = { ok: true; f: (x: number, y: number) => number } | { ok: false; error: string; pos: number }

class ErrorParseo extends Error {
  constructor(
    message: string,
    public pos: number,
  ) {
    super(message)
  }
}

const OPS = '+-*/^()|'
const esFn = (w: string): w is NombreFn => Object.prototype.hasOwnProperty.call(FUNCIONES, w)
const esConst = (w: string): w is Constante => w === 'pi' || w === 'π' || w === 'e' || w === 'ans'
// Teclas de la calculadora: × ÷ − valen como * / -, y √ ∛ como raiz( y cbrt(
const SIMBOLOS: Readonly<Record<string, Op>> = { '×': '*', '÷': '/', '−': '-' }
const RAICES: Readonly<Record<string, NombreFn>> = { '√': 'raiz', '∛': 'cbrt' }

function tokenizar(texto: string): Token[] {
  const tokens: Token[] = []
  let i = 0
  while (i < texto.length) {
    const ch = texto[i]
    if (/\s/.test(ch)) {
      i++
    } else if (/[0-9.,]/.test(ch)) {
      const ini = i
      while (i < texto.length && /[0-9.,]/.test(texto[i])) i++
      const crudo = texto.slice(ini, i).replace(',', '.')
      const valor = Number(crudo)
      if (!/^(\d+\.?\d*|\.\d+)$/.test(crudo) || !Number.isFinite(valor)) {
        throw new ErrorParseo(`No reconozco '${texto.slice(ini, i)}'`, ini)
      }
      tokens.push({ tipo: 'num', valor, pos: ini })
    } else if (ch === 'π') {
      // π suelta: así 'πe' o '2π' no se leen como una palabra desconocida
      tokens.push({ tipo: 'const', nombre: 'π', pos: i })
      i++
    } else if (ch in RAICES) {
      tokens.push({ tipo: 'fn', nombre: RAICES[ch], pos: i })
      i++
    } else if (ch in SIMBOLOS) {
      tokens.push({ tipo: 'op', op: SIMBOLOS[ch], pos: i })
      i++
    } else if (/[a-zA-ZáéíóúñÑ]/.test(ch)) {
      const ini = i
      while (i < texto.length && /[a-zA-ZáéíóúñÑ]/.test(texto[i])) i++
      const w = texto.slice(ini, i).toLowerCase()
      if (esConst(w)) tokens.push({ tipo: 'const', nombre: w, pos: ini })
      else if (esFn(w)) tokens.push({ tipo: 'fn', nombre: w, pos: ini })
      // 'xy' o 'yzz': una variable por letra; la multiplicación implícita las junta
      else if (/^[xyz]+$/.test(w)) {
        for (let k = 0; k < w.length; k++) tokens.push({ tipo: 'var', nombre: w[k] as Variable, pos: ini + k })
      }
      else throw new ErrorParseo(`No reconozco '${texto.slice(ini, i)}'`, ini)
    } else if (OPS.includes(ch)) {
      tokens.push({ tipo: 'op', op: ch as Op, pos: i })
      i++
    } else {
      throw new ErrorParseo(`No reconozco '${ch}'`, i)
    }
  }
  tokens.push({ tipo: 'fin', pos: texto.length })
  return tokens
}

function analizar(tokens: Token[]): Nodo {
  let i = 0
  const actual = () => tokens[i]
  const esOp = (op: Op) => {
    const t = actual()
    return t.tipo === 'op' && t.op === op
  }
  const empiezaPrimary = () => {
    const t = actual()
    return t.tipo === 'num' || t.tipo === 'var' || t.tipo === 'const' || t.tipo === 'fn' || (t.tipo === 'op' && t.op === '(')
  }
  const cerrar = (op: ')' | '|') => {
    if (!esOp(op)) {
      throw new ErrorParseo(op === ')' ? 'Falta cerrar un paréntesis' : "Falta cerrar el valor absoluto '|'", actual().pos)
    }
    i++
  }

  const expr = (): Nodo => {
    let a = term()
    while (esOp('+') || esOp('-')) {
      const op = esOp('+') ? '+' : '-'
      i++
      a = { k: 'bin', op, a, b: term() }
    }
    return a
  }

  const term = (): Nodo => {
    let a = unary()
    for (;;) {
      if (esOp('*') || esOp('/')) {
        const op = esOp('*') ? '*' : '/'
        i++
        a = { k: 'bin', op, a, b: unary() }
      } else if (empiezaPrimary()) {
        a = { k: 'bin', op: '*', a, b: unary() }
      } else {
        return a
      }
    }
  }

  const unary = (): Nodo => {
    if (esOp('-')) {
      i++
      return { k: 'neg', a: unary() }
    }
    if (esOp('+')) {
      i++
      return unary()
    }
    return power()
  }

  const power = (): Nodo => {
    const base = primary()
    if (esOp('^')) {
      i++
      return { k: 'bin', op: '^', a: base, b: unary() }
    }
    return base
  }

  const primary = (): Nodo => {
    const t = actual()
    if (t.tipo === 'num') {
      i++
      return { k: 'num', v: t.valor }
    }
    if (t.tipo === 'var') {
      i++
      return { k: 'var', nombre: t.nombre }
    }
    if (t.tipo === 'const') {
      i++
      if (t.nombre === 'ans') return { k: 'ans' }
      return { k: 'num', v: t.nombre === 'e' ? Math.E : Math.PI }
    }
    if (t.tipo === 'fn') {
      i++
      if (!esOp('(')) throw new ErrorParseo(`Esperaba '(' después de ${t.nombre}`, actual().pos)
      i++
      const a = expr()
      cerrar(')')
      return { k: 'fn', nombre: t.nombre, a }
    }
    if (esOp('(')) {
      i++
      const a = expr()
      cerrar(')')
      return a
    }
    if (esOp('|')) {
      i++
      const a = expr()
      cerrar('|')
      return { k: 'fn', nombre: 'abs', a }
    }
    throw new ErrorParseo("Esperaba un número, una variable o '('", t.pos)
  }

  const raiz = expr()
  const resto = actual()
  if (resto.tipo !== 'fin') {
    const msg = resto.tipo === 'op' && resto.op === ')' ? "Sobra un ')'" : "Esperaba un operador (+ − * / ^)"
    throw new ErrorParseo(msg, resto.pos)
  }
  return raiz
}

type TablaFn = Readonly<Record<NombreFn, Fn1>>

// fns: qué hace cada función (la calculadora cambia las trigonométricas según grados/radianes)
// ans: el último resultado de la calculadora; fuera de ella no se usa
function compilar(n: Nodo, fns: TablaFn = FUNCIONES, ans = 0): Fn {
  switch (n.k) {
    case 'num': {
      const v = n.v
      return () => v
    }
    case 'ans':
      return () => ans
    case 'var':
      return n.nombre === 'x' ? (x) => x : n.nombre === 'y' ? (_x, y) => y : (_x, _y, z) => z
    case 'neg': {
      const a = compilar(n.a, fns, ans)
      return (x, y, z) => -a(x, y, z)
    }
    case 'fn': {
      const g: Fn1 = fns[n.nombre]
      const a = compilar(n.a, fns, ans)
      return (x, y, z) => g(a(x, y, z))
    }
    case 'bin': {
      const a = compilar(n.a, fns, ans)
      const b = compilar(n.b, fns, ans)
      switch (n.op) {
        case '+':
          return (x, y, z) => a(x, y, z) + b(x, y, z)
        case '-':
          return (x, y, z) => a(x, y, z) - b(x, y, z)
        case '*':
          return (x, y, z) => a(x, y, z) * b(x, y, z)
        case '/':
          return (x, y, z) => a(x, y, z) / b(x, y, z)
        case '^':
          return (x, y, z) => Math.pow(a(x, y, z), b(x, y, z))
      }
    }
  }
}

const usaAns = (tokens: Token[]) => tokens.find((t) => t.tipo === 'const' && t.nombre === 'ans')

export function parsear(texto: string): Parseo {
  if (texto.trim() === '') return { ok: false, error: 'Expresión vacía', pos: 0 }
  try {
    const tokens = tokenizar(texto)
    const ans = usaAns(tokens)
    if (ans) return { ok: false, error: 'ans solo existe en la calculadora', pos: ans.pos }
    const otra = tokens.find((t) => t.tipo === 'var' && t.nombre !== 'x')
    if (otra) return { ok: false, error: 'Esta función solo usa x', pos: otra.pos }
    const g = compilar(analizar(tokens))
    return { ok: true, f: (x) => g(x, 0, 0) }
  } catch (e) {
    if (e instanceof ErrorParseo) return { ok: false, error: e.message, pos: e.pos }
    throw e
  }
}

/**
 * Función de dos variables para superficies: vars dice cuáles se permiten y en qué orden,
 * ['x', 'y'] para z = f(x, y), ['y', 'z'] para x = f(y, z). Devuelve f(u, v) con u = vars[0], v = vars[1].
 */
export function parsear2(texto: string, vars: readonly [Variable, Variable] = ['x', 'y']): Parseo2 {
  if (texto.trim() === '') return { ok: false, error: 'Expresión vacía', pos: 0 }
  try {
    const tokens = tokenizar(texto)
    const ans = usaAns(tokens)
    if (ans) return { ok: false, error: 'ans solo existe en la calculadora', pos: ans.pos }
    const otra = tokens.find((t) => t.tipo === 'var' && !vars.includes(t.nombre))
    if (otra) return { ok: false, error: `Usá solo las variables ${vars[0]}, ${vars[1]}`, pos: otra.pos }
    const g = compilar(analizar(tokens))
    // Posición de x, y, z dentro de [u, v, 0]: la variable que no se usa vale 0
    const lugar = (w: Variable) => (w === vars[0] ? 0 : w === vars[1] ? 1 : 2)
    const ix = lugar('x')
    const iy = lugar('y')
    const iz = lugar('z')
    return {
      ok: true,
      f: (u, v) => {
        const t = [u, v, 0]
        return g(t[ix], t[iy], t[iz])
      },
    }
  } catch (e) {
    if (e instanceof ErrorParseo) return { ok: false, error: e.message, pos: e.pos }
    throw e
  }
}

// ── Calculadora científica ──

export type ModoAngulo = 'grados' | 'radianes'
export type OpcionesCalculo = { modo: ModoAngulo; ans: number }
/** El ángulo de la cuenta en las dos unidades: el argumento de sen/cos/tg o el resultado de arcsen/arccos/arctg */
export type AnguloCalculo = { grados: number; radianes: number; es: 'argumento' | 'resultado' }
/** pos = −1: el texto está bien escrito pero el resultado no existe (no hay dónde marcar) */
export type Calculo =
  | { ok: true; valor: number; exacto: string | null; angulo: AnguloCalculo | null }
  | { ok: false; error: string; pos: number }

const RAD = Math.PI / 180
const resto = (a: number, m: number) => ((a % m) + m) % m

// En grados, los múltiplos de 90° van por tabla: sin el 1,22·10⁻¹⁶ de la coma flotante
function senGrados(a: number): number {
  const r = resto(a, 360)
  if (r === 0 || r === 180) return 0
  if (r === 90) return 1
  if (r === 270) return -1
  return Math.sin(a * RAD)
}
const cosGrados = (a: number) => senGrados(a + 90)
function tgGrados(a: number): number {
  const r = resto(a, 180)
  if (r === 90) return NaN // tg(90° + k·180°) no existe
  if (r === 0) return 0
  return Math.tan(a * RAD)
}
// En radianes π/2 no es exacto: si cos θ es casi 0, la tangente no existe
const tgRadianes = (t: number) => (Math.abs(Math.cos(t)) < 1e-12 ? NaN : Math.tan(t))

const TABLA_RADIANES: TablaFn = { ...FUNCIONES, tg: tgRadianes, tan: tgRadianes }
const TABLA_GRADOS: TablaFn = {
  ...FUNCIONES,
  sen: senGrados,
  sin: senGrados,
  cos: cosGrados,
  tg: tgGrados,
  tan: tgGrados,
  arcsen: (v) => Math.asin(v) / RAD,
  asin: (v) => Math.asin(v) / RAD,
  arccos: (v) => Math.acos(v) / RAD,
  acos: (v) => Math.acos(v) / RAD,
  arctg: (v) => Math.atan(v) / RAD,
  atan: (v) => Math.atan(v) / RAD,
}

const DIRECTAS: Partial<Record<NombreFn, 'sen' | 'cos' | 'tan'>> = { sen: 'sen', sin: 'sen', cos: 'cos', tg: 'tan', tan: 'tan' }
const INVERSAS: ReadonlySet<NombreFn> = new Set<NombreFn>(['arcsen', 'asin', 'arccos', 'acos', 'arctg', 'atan'])

/** Valor exacto si la cuenta es UNA trigonométrica de un ángulo notable, o una inversa que da una fracción de π */
function exactoDe(raiz: Nodo, valor: number, opciones: OpcionesCalculo, fns: TablaFn): string | null {
  if (raiz.k !== 'fn') return null
  const directa = DIRECTAS[raiz.nombre]
  if (directa) {
    const arg = compilar(raiz.a, fns, opciones.ans)(0, 0, 0)
    const theta = resto(opciones.modo === 'grados' ? arg * RAD : arg, 2 * Math.PI)
    // exactos() trabaja en [0, 2π]: un θ apenas debajo de 2π por redondeo cuenta como 2π
    const ex = exactos(theta) ?? exactos(theta + 1e-12) ?? exactos(theta - 1e-12)
    return ex ? ex[directa] : null
  }
  if (INVERSAS.has(raiz.nombre) && opciones.modo === 'radianes') {
    const f = fraccionPi(valor)
    return f.includes('π') ? f : null
  }
  return null
}

function anguloDe(raiz: Nodo, valor: number, opciones: OpcionesCalculo, fns: TablaFn): AnguloCalculo | null {
  if (raiz.k !== 'fn') return null
  const enGrados = opciones.modo === 'grados'
  if (DIRECTAS[raiz.nombre]) {
    const arg = compilar(raiz.a, fns, opciones.ans)(0, 0, 0)
    return { grados: enGrados ? arg : arg / RAD, radianes: enGrados ? arg * RAD : arg, es: 'argumento' }
  }
  if (INVERSAS.has(raiz.nombre)) {
    return { grados: enGrados ? valor : valor / RAD, radianes: enGrados ? valor * RAD : valor, es: 'resultado' }
  }
  return null
}

/** Evalúa una cuenta sin variables. Las trigonométricas usan grados o radianes según opciones.modo. */
export function calcular(texto: string, opciones: OpcionesCalculo): Calculo {
  if (texto.trim() === '') return { ok: false, error: 'Expresión vacía', pos: 0 }
  try {
    const tokens = tokenizar(texto)
    const variable = tokens.find((t) => t.tipo === 'var')
    if (variable) return { ok: false, error: 'La calculadora no usa variables', pos: variable.pos }
    const raiz = analizar(tokens)
    const fns = opciones.modo === 'grados' ? TABLA_GRADOS : TABLA_RADIANES
    const valor = compilar(raiz, fns, opciones.ans)(0, 0, 0)
    const exacto = exactoDe(raiz, valor, opciones, fns)
    if (exacto === 'no existe') return { ok: false, error: 'La tangente no existe en ese ángulo', pos: -1 }
    if (Number.isNaN(valor)) return { ok: false, error: 'No existe en los reales', pos: -1 }
    if (!Number.isFinite(valor)) return { ok: false, error: 'No existe (división por cero o número enorme)', pos: -1 }
    // sen(2π) da −2,4·10⁻¹⁶ por redondeo: si el exacto es 0, el valor también
    return { ok: true, valor: exacto === '0' ? 0 : valor, exacto, angulo: anguloDe(raiz, valor, opciones, fns) }
  } catch (e) {
    if (e instanceof ErrorParseo) return { ok: false, error: e.message, pos: e.pos }
    throw e
  }
}

// ── Polinomios: del texto a los coeficientes, sin evaluar en puntos ──

/** Coeficientes de menor a mayor grado: 'x^2 - 5x + 6' → [6, −5, 1] */
export type Polinomio = { ok: true; coef: number[] } | { ok: false; error: string; pos: number }

const GRADO_MAXIMO = 10

class NoPolinomio extends Error {}

const sumar = (a: number[], b: number[], signo = 1) =>
  Array.from({ length: Math.max(a.length, b.length) }, (_, i) => (a[i] ?? 0) + signo * (b[i] ?? 0))

function multiplicar(a: number[], b: number[]): number[] {
  if (a.length + b.length - 2 > GRADO_MAXIMO) throw new NoPolinomio(`El grado no puede pasar de ${GRADO_MAXIMO}`)
  const r = new Array<number>(a.length + b.length - 1).fill(0)
  a.forEach((ai, i) => b.forEach((bj, j) => (r[i + j] += ai * bj)))
  return r
}

const esConstante = (p: number[]) => p.every((c, i) => i === 0 || c === 0)

// Recorre el árbol: suma, resta y producto de polinomios; dividir solo por números; potencias naturales.
function aPolinomio(n: Nodo, ans: number): number[] {
  switch (n.k) {
    case 'num':
      return [n.v]
    case 'ans':
      return [ans]
    case 'var':
      return [0, 1]
    case 'neg':
      return aPolinomio(n.a, ans).map((c) => -c)
    case 'fn': {
      const a = aPolinomio(n.a, ans)
      if (!esConstante(a)) throw new NoPolinomio(`${n.nombre}(x) no es un polinomio`)
      return [FUNCIONES[n.nombre](a[0])]
    }
    case 'bin': {
      const a = aPolinomio(n.a, ans)
      const b = aPolinomio(n.b, ans)
      if (n.op === '+') return sumar(a, b)
      if (n.op === '-') return sumar(a, b, -1)
      if (n.op === '*') return multiplicar(a, b)
      if (n.op === '/') {
        if (!esConstante(b)) throw new NoPolinomio('No se puede dividir por x en un polinomio')
        if (b[0] === 0) throw new NoPolinomio('División por cero')
        return a.map((c) => c / b[0])
      }
      // ^: exponente natural (x^3) o base numérica (2^3)
      if (!esConstante(b)) throw new NoPolinomio('El exponente no puede tener x')
      if (esConstante(a)) return [Math.pow(a[0], b[0])]
      const k = b[0]
      if (!Number.isInteger(k) || k < 0) throw new NoPolinomio('El exponente de x tiene que ser natural: x^2, x^3…')
      let r = [1]
      for (let i = 0; i < k; i++) r = multiplicar(r, a)
      return r
    }
  }
}

export function polinomio(texto: string, ans = 0): Polinomio {
  if (texto.trim() === '') return { ok: false, error: 'Escribí un polinomio en x', pos: 0 }
  try {
    const tokens = tokenizar(texto)
    const otra = tokens.find((t) => t.tipo === 'var' && t.nombre !== 'x')
    if (otra) return { ok: false, error: 'El polinomio solo usa x', pos: otra.pos }
    const coef = aPolinomio(analizar(tokens), ans)
    if (!coef.every(Number.isFinite)) return { ok: false, error: 'Algún coeficiente no existe en los reales', pos: -1 }
    return { ok: true, coef }
  } catch (e) {
    if (e instanceof ErrorParseo) return { ok: false, error: e.message, pos: e.pos }
    if (e instanceof NoPolinomio) return { ok: false, error: e.message, pos: -1 }
    throw e
  }
}
