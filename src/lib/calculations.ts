import { RecipeIngredient, ScaledIngredient, PriceBreakdown } from './types'

/**
 * Přepočet surovin dle zadaného množství mouky.
 * base = kolik kg mouky definuje recept (typicky 1)
 * target = kolik kg mouky chceme skutečně použít
 */
export function scaleRecipe(
  ingredients: RecipeIngredient[],
  baseFlourKg: number,
  targetFlourKg: number
): ScaledIngredient[] {
  const ratio = targetFlourKg / baseFlourKg
  return ingredients.map((ing) => ({
    ...ing,
    scaled_amount: ing.amount_per_base * ratio,
    scaled_cost:
      ing.amount_per_base * ratio * (ing.ingredient?.cost_per_unit ?? 0),
  }))
}

/**
 * Celkové náklady na suroviny z přepočtených ingrediencí.
 */
export function calcMaterialCost(scaledIngredients: ScaledIngredient[]): number {
  return scaledIngredients.reduce((sum, ing) => sum + ing.scaled_cost, 0)
}

/**
 * Výpočet prodejní ceny z materiálových nákladů, režie a marže.
 * overheadPercent = přirážka na režii (% z materiálu)
 * marginPercent   = marže na prodejní ceně (%)
 */
export function calculateSellingPrice(
  materialCost: number,
  overheadPercent: number,
  marginPercent: number,
  piecesCount: number = 1
): PriceBreakdown {
  const totalCost = materialCost * (1 + overheadPercent / 100)
  const sellingPrice = totalCost / (1 - marginPercent / 100)
  const marginAmount = sellingPrice - totalCost
  const markupPercent = materialCost > 0 ? (marginAmount / materialCost) * 100 : 0

  return {
    materialCost,
    overheadAmount: totalCost - materialCost,
    totalCost,
    sellingPrice,
    marginAmount,
    marginPercent,
    markupPercent,
    pricePerPiece: piecesCount > 0 ? sellingPrice / piecesCount : null,
  }
}

/**
 * Zpětný výpočet marže ze zadané prodejní ceny.
 */
export function reverseMargin(
  materialCost: number,
  overheadPercent: number,
  sellingPrice: number,
  piecesCount: number = 1
): PriceBreakdown {
  const totalCost = materialCost * (1 + overheadPercent / 100)
  const marginAmount = sellingPrice - totalCost
  const marginPercent = sellingPrice > 0 ? (marginAmount / sellingPrice) * 100 : 0
  const markupPercent = materialCost > 0 ? (marginAmount / materialCost) * 100 : 0

  return {
    materialCost,
    overheadAmount: totalCost - materialCost,
    totalCost,
    sellingPrice,
    marginAmount,
    marginPercent,
    markupPercent,
    pricePerPiece: piecesCount > 0 ? sellingPrice / piecesCount : null,
  }
}

/**
 * Formátování měny (CZK).
 */
export function formatCurrency(value: number): string {
  return new Intl.NumberFormat('cs-CZ', {
    style: 'currency',
    currency: 'CZK',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)
}

/**
 * Formátování množství (gramů, kg, litrů...).
 */
export function formatAmount(value: number, unit: string): string {
  const decimals = value < 1 ? 4 : value < 10 ? 3 : 2
  return `${value.toFixed(decimals)} ${unit}`
}
