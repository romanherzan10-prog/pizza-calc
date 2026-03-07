// ── Database row types ──────────────────────────────────────────

export interface Ingredient {
  id: string
  name: string
  unit: string
  cost_per_unit: number
  supplier: string | null
  notes: string | null
  created_at: string
  updated_at: string
}

export interface Recipe {
  id: string
  name: string
  description: string | null
  category: string
  base_flour_kg: number
  pieces_per_batch: number
  dough_yield_g: number | null
  notes: string | null
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface RecipeIngredient {
  id: string
  recipe_id: string
  ingredient_id: string
  amount_per_base: number
  notes: string | null
  ingredient?: Ingredient // joined
}

export interface PriceCalculation {
  id: string
  recipe_id: string
  name: string
  flour_kg: number
  pieces_count: number
  material_cost: number | null
  overhead_percent: number
  margin_percent: number
  selling_price: number | null
  selling_price_override: boolean
  notes: string | null
  created_at: string
}

// ── Computed types ──────────────────────────────────────────────

export interface ScaledIngredient extends RecipeIngredient {
  scaled_amount: number
  scaled_cost: number
}

export interface PriceBreakdown {
  materialCost: number
  overheadAmount: number
  totalCost: number
  sellingPrice: number
  marginAmount: number
  marginPercent: number
  markupPercent: number
  pricePerPiece: number | null
}

// ── Form types ──────────────────────────────────────────────────

export interface IngredientFormData {
  name: string
  unit: string
  cost_per_unit: number
  supplier: string
  notes: string
}

export interface RecipeFormData {
  name: string
  description: string
  category: string
  base_flour_kg: number
  dough_yield_g: number | null
  notes: string
}
