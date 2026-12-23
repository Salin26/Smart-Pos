/**
 * Exact integer arithmetic matching server/money.ts for Smart POS.
 * - Money is stored as integer paisa (100 paisa = 1.00 unit).
 * - Quantities are stored as integer milli-units (1000 milli = 1.000 unit).
 * - Rates/percentages are stored as basis points (100 bps = 1.00%).
 * All multiplication/division uses BigInt half-up rounding to avoid IEEE-754 drift.
 */

export function toPaisa(taka: number | string): number {
  const n = typeof taka === 'string' ? Number(taka.trim()) : taka
  if (!Number.isFinite(n)) throw new Error('Invalid monetary amount')
  const sign = n < 0 ? -1 : 1
  return sign * Math.round((Math.abs(n) + 1e-9) * 100)
}

export function safeToPaisa(taka: number | string): number {
  const n = typeof taka === 'string' ? Number(taka.trim()) : taka
  if (!Number.isFinite(n) || n <= 0) return 0
  return Math.round((n + 1e-9) * 100)
}

export function toMilli(qty: number | string): number {
  const n = typeof qty === 'string' ? Number(qty.trim()) : qty
  if (!Number.isFinite(n)) throw new Error('Invalid quantity')
  const sign = n < 0 ? -1 : 1
  return sign * Math.round((Math.abs(n) + 1e-9) * 1000)
}

export function safeToMilli(qty: number | string): number {
  const n = typeof qty === 'string' ? Number(qty.trim()) : qty
  if (!Number.isFinite(n) || n <= 0) return 0
  return Math.round((n + 1e-9) * 1000)
}

export function roundHalfUpBigInt(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) throw new Error('Denominator must be positive')
  if (numerator >= 0n) {
    return (numerator + denominator / 2n) / denominator
  }
  return -((-numerator + denominator / 2n) / denominator)
}

export function calcLineTotalPaisa(unitPricePaisa: number, qtyMilli: number): number {
  if (unitPricePaisa <= 0 || qtyMilli <= 0) return 0
  const res = roundHalfUpBigInt(BigInt(unitPricePaisa) * BigInt(qtyMilli), 1000n)
  return Number(res)
}

export function calcPercentDiscountPaisa(subtotalPaisa: number, bps: number): number {
  if (subtotalPaisa <= 0 || bps <= 0) return 0
  const res = roundHalfUpBigInt(BigInt(subtotalPaisa) * BigInt(bps), 10000n)
  return Number(res)
}

export function calcTaxPaisa(taxablePaisa: number, taxRateBps: number): number {
  if (taxablePaisa <= 0 || taxRateBps <= 0) return 0
  const res = roundHalfUpBigInt(BigInt(taxablePaisa) * BigInt(taxRateBps), 10000n)
  return Number(res)
}
