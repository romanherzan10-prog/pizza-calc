"use client"

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RecipeIngredient, ScaledIngredient } from "@/lib/types"
import { scaleRecipe, calcMaterialCost, formatCurrency, formatAmount } from "@/lib/calculations"

interface ScaleCalculatorProps {
  ingredients: RecipeIngredient[]
  baseFlourKg: number
  targetFlourKg: number
  onTargetChange: (kg: number) => void
  onScaledChange: (scaled: ScaledIngredient[], materialCost: number) => void
}

export function ScaleCalculator({
  ingredients,
  baseFlourKg,
  targetFlourKg,
  onTargetChange,
  onScaledChange,
}: ScaleCalculatorProps) {
  const scaled = scaleRecipe(ingredients, baseFlourKg, targetFlourKg)
  const materialCost = calcMaterialCost(scaled)

  // Notify parent of changes
  const handleFlourChange = (value: string) => {
    const kg = parseFloat(value) || 0
    onTargetChange(kg)
    const newScaled = scaleRecipe(ingredients, baseFlourKg, kg)
    onScaledChange(newScaled, calcMaterialCost(newScaled))
  }

  return (
    <div className="bg-card rounded-xl border shadow-sm p-6 space-y-4">
      <h2 className="font-display text-lg font-semibold">
        Přepočet surovin
      </h2>

      <div className="flex items-end gap-4">
        <div>
          <Label htmlFor="flour-kg">Množství mouky (kg)</Label>
          <Input
            id="flour-kg"
            type="number"
            step="0.1"
            min="0.1"
            value={targetFlourKg}
            onChange={(e) => handleFlourChange(e.target.value)}
            className="w-40"
          />
        </div>
        <div className="text-sm text-muted-foreground pb-2">
          Poměr: {(targetFlourKg / baseFlourKg).toFixed(2)}x
        </div>
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Surovina</TableHead>
            <TableHead className="text-right">Základ ({baseFlourKg} kg)</TableHead>
            <TableHead className="text-right">Přepočet ({targetFlourKg} kg)</TableHead>
            <TableHead className="text-right">Náklady</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {scaled.map((ing) => (
            <TableRow key={ing.id}>
              <TableCell className="font-medium">
                {ing.ingredient?.name}
              </TableCell>
              <TableCell className="text-right text-muted-foreground">
                {formatAmount(ing.amount_per_base, ing.ingredient?.unit || "")}
              </TableCell>
              <TableCell className="text-right font-medium">
                {formatAmount(ing.scaled_amount, ing.ingredient?.unit || "")}
              </TableCell>
              <TableCell className="text-right">
                {formatCurrency(ing.scaled_cost)}
              </TableCell>
            </TableRow>
          ))}
          <TableRow className="border-t-2">
            <TableCell colSpan={3} className="font-semibold text-right">
              Celkem materiál:
            </TableCell>
            <TableCell className="text-right font-bold text-primary">
              {formatCurrency(materialCost)}
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
  )
}
