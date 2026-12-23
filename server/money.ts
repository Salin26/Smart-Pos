/**
 * Exact integer arithmetic for Smart Baki Khata.
 * - Money is stored as integer paisa (100 paisa = ৳1.00).
 * - Quantities are stored as integer milli-units (1000 milli = 1.000 unit).
 * - Percentage discounts are stored as basis points (100 bps = 1.00%).
 * All multiplication/division uses BigInt half-up rounding to avoid IEEE-754 drift.
 */

export function toPaisa(taka: number | string): number {
  const n = typeof taka === 'string' ? Number(taka.trim()) : taka
  if (!Number.isFinite(n)) throw new Error('Invalid monetary amount')
  const sign = n < 0 ? -1 : 1
  return sign * Math.round((Math.abs(n) + 1e-9) * 100)
}

export function fromPaisa(paisa: number): number {
  return paisa / 100
}

export function toMilli(qty: number | string): number {
  const n = typeof qty === 'string' ? Number(qty.trim()) : qty
  if (!Number.isFinite(n)) throw new Error('Invalid quantity')
  const sign = n < 0 ? -1 : 1
  return sign * Math.round((Math.abs(n) + 1e-9) * 1000)
}

export function fromMilli(milli: number): number {
  return milli / 1000
}

export function roundHalfUpBigInt(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) throw new Error('Denominator must be positive')
  if (numerator >= 0n) {
    return (numerator + denominator / 2n) / denominator
  }
  return -((-numerator + denominator / 2n) / denominator)
}

export function calcLineTotalPaisa(unitPricePaisa: number, qtyMilli: number): number {
  const res = roundHalfUpBigInt(BigInt(unitPricePaisa) * BigInt(qtyMilli), 1000n)
  return Number(res)
}

export function calcLineCogsPaisa(unitCostPaisa: number, qtyMilli: number): number {
  const res = roundHalfUpBigInt(BigInt(unitCostPaisa) * BigInt(qtyMilli), 1000n)
  return Number(res)
}

export function calcPercentDiscountPaisa(subtotalPaisa: number, bps: number): number {
  const res = roundHalfUpBigInt(BigInt(subtotalPaisa) * BigInt(bps), 10000n)
  return Number(res)
}

export function splitProportionally(totalPartPaisa: number, weights: number[]): number[] {
  if (weights.length === 0) return []
  const sumWeights = weights.reduce((a, b) => a + b, 0)
  if (sumWeights <= 0) return weights.map(() => 0)
  const out: number[] = []
  let allocated = 0
  for (let i = 0; i < weights.length; i++) {
    if (i === weights.length - 1) {
      out.push(totalPartPaisa - allocated)
    } else {
      const share = Number(roundHalfUpBigInt(BigInt(totalPartPaisa) * BigInt(weights[i]), BigInt(sumWeights)))
      out.push(share)
      allocated += share
    }
  }
  return out
}

export function dayKeyUTCOrLocal(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function addDaysKey(key: string, days: number): string {
  const d = new Date(`${key}T12:00:00`)
  d.setDate(d.getDate() + days)
  return dayKeyUTCOrLocal(d)
}
