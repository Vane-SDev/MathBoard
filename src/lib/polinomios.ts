// Raíces reales de un polinomio. Coeficientes de menor a mayor grado: [c0, c1, …, cn].
// Grado 2: Bhaskara con radicales exactos. Grado ≥ 3: se separan las raíces con las raíces de la derivada
// (entre dos extremos consecutivos hay a lo sumo una raíz) y se afinan por bisección.

export type Raiz = {
  valor: number
  multiplicidad: number
  /** '2', '−1/3', '(5 − √13)/2'; null si solo se conoce aproximada */
  exacta: string | null
}

export type Bhaskara = { a: number; b: number; c: number; delta: number }

export type Raices = {
  grado: number
  coef: number[]
  raices: Raiz[] // de menor a mayor
  /** Solo grado 2 con coeficientes enteros: para mostrar Δ y la fórmula */
  bhaskara: Bhaskara | null
  /** a(x − r₁)(x − r₂)… si todas las raíces son racionales y alcanzan para el grado */
  factorizada: string | null
}

const MENOS = '−'
const mcd = (a: number, b: number): number => (b === 0 ? Math.abs(a) : mcd(b, a % b))

/** Horner: c0 + x(c1 + x(c2 + …)) */
export const evaluarPolinomio = (coef: number[], x: number) => coef.reduceRight((acc, c) => acc * x + c, 0)

const derivada = (coef: number[]) => coef.slice(1).map((c, i) => c * (i + 1))

/** Saca los coeficientes principales nulos (o casi, por redondeo) */
function limpiar(coef: number[]): number[] {
  const escala = Math.max(...coef.map(Math.abs), 1e-300)
  const c = coef.map((v) => (Math.abs(v) < 1e-12 * escala ? 0 : v))
  while (c.length > 1 && c[c.length - 1] === 0) c.pop()
  return c
}

/** Cota de Cauchy: toda raíz real cumple |x| ≤ 1 + máx |ci / cn| */
const cota = (coef: number[]) => 1 + Math.max(...coef.slice(0, -1).map((c) => Math.abs(c / coef[coef.length - 1])))

/** Tolerancia para decidir "f(x) es 0" según el tamaño de los términos en x */
const tolerancia = (coef: number[], x: number) => 1e-9 * coef.reduce((s, c, i) => s + Math.abs(c) * Math.abs(x) ** i, 0)

function biseccion(coef: number[], a: number, b: number): number {
  let fa = evaluarPolinomio(coef, a)
  for (let i = 0; i < 200 && b - a > 1e-15 * Math.max(1, Math.abs(a)); i++) {
    const m = (a + b) / 2
    const fm = evaluarPolinomio(coef, m)
    if (fm === 0) return m
    if (Math.sign(fm) === Math.sign(fa)) {
      a = m
      fa = fm
    } else {
      b = m
    }
  }
  return (a + b) / 2
}

/** Raíces reales distintas, ordenadas (sin multiplicidad) */
function raicesDistintas(coef: number[]): number[] {
  const n = coef.length - 1
  if (n < 1) return []
  if (n === 1) return [-coef[0] / coef[1]]
  const B = cota(coef)
  const extremos = raicesDistintas(derivada(coef)).filter((x) => Math.abs(x) < B)
  const puntos = [-B, ...extremos, B]
  const encontradas: number[] = []
  for (let i = 0; i < puntos.length; i++) {
    const p = puntos[i]
    // Un extremo donde f vale 0 es una raíz múltiple (la curva toca el eje sin cruzarlo)
    if (i > 0 && i < puntos.length - 1 && Math.abs(evaluarPolinomio(coef, p)) <= tolerancia(coef, p)) encontradas.push(p)
    if (i === puntos.length - 1) break
    const q = puntos[i + 1]
    const fp = evaluarPolinomio(coef, p)
    const fq = evaluarPolinomio(coef, q)
    if (fp * fq < 0 && Math.abs(fp) > tolerancia(coef, p) && Math.abs(fq) > tolerancia(coef, q)) encontradas.push(biseccion(coef, p, q))
  }
  encontradas.sort((a, b) => a - b)
  return encontradas.filter((x, i) => i === 0 || Math.abs(x - encontradas[i - 1]) > 1e-7 * Math.max(1, Math.abs(x)))
}

/** Cuántas derivadas seguidas se anulan en r */
function multiplicidad(coef: number[], r: number): number {
  let m = 1
  let d = derivada(coef)
  // Las derivadas tienen coeficientes más grandes: la tolerancia crece con ellas
  while (d.length > 1 && Math.abs(evaluarPolinomio(d, r)) <= 1e-6 * Math.max(1, tolerancia(d, r) * 1e9)) {
    m++
    d = derivada(d)
  }
  return m
}

const fraccion = (p: number, q: number) => {
  const g = mcd(p, q)
  const [n, d] = [p / g, q / g]
  return `${n < 0 ? MENOS : ''}${Math.abs(n)}${d === 1 ? '' : `/${d}`}`
}

/** Si r es (casi) una fracción con denominador chico que anula el polinomio, la devuelve exacta */
function racional(coef: number[], r: number): { valor: number; texto: string } | null {
  for (let q = 1; q <= 12; q++) {
    const p = Math.round(r * q)
    if (Math.abs(p / q - r) < 1e-6 * Math.max(1, Math.abs(r)) && Math.abs(evaluarPolinomio(coef, p / q)) <= tolerancia(coef, p / q)) {
      return { valor: p / q, texto: fraccion(p, q) }
    }
  }
  return null
}

/** √Δ = k√m con m libre de cuadrados */
function sacarCuadrados(delta: number): [k: number, m: number] {
  let k = 1
  let m = delta
  for (let i = 2; i * i <= m; i++) {
    while (m % (i * i) === 0) {
      m /= i * i
      k *= i
    }
  }
  return [k, m]
}

/** (−b ± k√m)/(2a) simplificado; signo = −1 para la raíz con −, +1 para la de + */
function radical(a: number, b: number, k: number, m: number, signo: 1 | -1): string {
  let [num, coefRaiz, den] = [-b, signo * k, 2 * a]
  if (den < 0) [num, coefRaiz, den] = [-num, -coefRaiz, -den]
  const g = mcd(mcd(Math.abs(num), Math.abs(coefRaiz)), den)
  ;[num, coefRaiz, den] = [num / g, coefRaiz / g, den / g]
  const raiz = `${Math.abs(coefRaiz) === 1 ? '' : Math.abs(coefRaiz)}√${m}`
  const op = coefRaiz < 0 ? MENOS : '+'
  const arriba = num === 0 ? `${coefRaiz < 0 ? MENOS : ''}${raiz}` : `${num < 0 ? MENOS : ''}${Math.abs(num)} ${op} ${raiz}`
  if (den === 1) return arriba
  return num === 0 ? `${arriba}/${den}` : `(${arriba})/${den}`
}

/** 'x − 2', 'x + 1/3' */
const factor = (r: Raiz) => {
  if (r.valor === 0) return 'x'
  const t = r.exacta ?? ''
  return t.startsWith(MENOS) ? `(x + ${t.slice(1)})` : `(x ${MENOS} ${t})`
}
const SUPER = ['', '', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹', '¹⁰']

export function raicesPolinomio(coefOriginal: number[]): Raices {
  const coef = limpiar(coefOriginal)
  const grado = coef.length - 1
  const enteros = coef.every(Number.isInteger)

  const raices: Raiz[] = raicesDistintas(coef).map((x) => {
    const q = racional(coef, x)
    return {
      valor: q ? q.valor : x,
      multiplicidad: multiplicidad(coef, q ? q.valor : x),
      exacta: q ? q.texto : null,
    }
  })

  let bhaskara: Bhaskara | null = null
  if (grado === 2 && enteros) {
    const [c, b, a] = coef
    const delta = b * b - 4 * a * c
    bhaskara = { a, b, c, delta }
    // Raíces irracionales: escritas con radicales
    if (delta > 0 && raices.some((r) => r.exacta === null)) {
      const [k, m] = sacarCuadrados(delta)
      const [menor, mayor] = a > 0 ? ([-1, 1] as const) : ([1, -1] as const)
      raices.forEach((r, i) => {
        r.exacta = radical(a, b, k, m, i === 0 ? menor : mayor)
      })
    }
  }

  const total = raices.reduce((s, r) => s + r.multiplicidad, 0)
  let factorizada: string | null = null
  if (grado >= 1 && total === grado && raices.every((r) => r.exacta !== null && !r.exacta.includes('√'))) {
    const an = coef[grado]
    const lider =
      an === 1
        ? ''
        : an === -1
          ? MENOS
          : `${an < 0 ? MENOS : ''}${Math.abs(an).toLocaleString('es-AR', { maximumFractionDigits: 6, useGrouping: false })}`
    factorizada = lider + raices.map((r) => factor(r) + (SUPER[r.multiplicidad] ?? `^${r.multiplicidad}`)).join('')
  }

  return { grado, coef, raices, bhaskara, factorizada }
}
