"use client"

import { useEffect, useState, useCallback } from "react"
import { useParams, useRouter } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { Navbar } from "@/components/Navbar"
import { PageHeader } from "@/components/PageHeader"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Recipe, RecipeIngredient } from "@/lib/types"
import {
  scaleRecipe,
  calcMaterialCost,
  formatCurrency,
  formatAmount,
} from "@/lib/calculations"
import { toast } from "sonner"

export default function RecipeDetailPage() {
  const params = useParams()
  const router = useRouter()
  const supabase = createClient()
  const recipeId = params.id as string

  const [recipe, setRecipe] = useState<Recipe | null>(null)
  const [ingredients, setIngredients] = useState<RecipeIngredient[]>([])
  const [loading, setLoading] = useState(true)

  // Kalkulátor
  const [targetFlourKg, setTargetFlourKg] = useState(1)
  const [piecesPerBatch, setPiecesPerBatch] = useState(6)
  const [overheadPercent, setOverheadPercent] = useState(30)
  const [sellingPrice, setSellingPrice] = useState("")

  const fetchRecipe = useCallback(async () => {
    const [{ data: recipeData }, { data: ingredientsData }] =
      await Promise.all([
        supabase.from("recipes").select("*").eq("id", recipeId).single(),
        supabase
          .from("recipe_ingredients")
          .select("*, ingredient:ingredients(*)")
          .eq("recipe_id", recipeId),
      ])

    if (!recipeData) {
      toast.error("Recept nenalezen")
      router.push("/recipes")
      return
    }

    setRecipe(recipeData)
    setIngredients(ingredientsData || [])
    setTargetFlourKg(recipeData.base_flour_kg)
    setPiecesPerBatch(recipeData.pieces_per_batch || 6)
    setLoading(false)
  }, [supabase, recipeId, router])

  useEffect(() => {
    fetchRecipe()
  }, [fetchRecipe])

  const handleDelete = async () => {
    if (!confirm("Opravdu chcete smazat tento recept?")) return
    const { error } = await supabase
      .from("recipes")
      .delete()
      .eq("id", recipeId)
    if (error) {
      toast.error("Chyba při mazání")
      return
    }
    toast.success("Recept smazán")
    router.push("/recipes")
  }

  // ── Výpočty ────────────────────────────────────────────────────
  const scaled = scaleRecipe(
    ingredients,
    recipe?.base_flour_kg || 1,
    targetFlourKg
  )
  const batchMaterialCost = calcMaterialCost(scaled)
  const costPerPizza = piecesPerBatch > 0 ? batchMaterialCost / piecesPerBatch : 0
  const overheadAmount = costPerPizza * (overheadPercent / 100)
  const totalCostPerPizza = costPerPizza + overheadAmount

  const manualSellingPrice = parseFloat(sellingPrice) || 0
  const marginAmount =
    manualSellingPrice > 0 ? manualSellingPrice - totalCostPerPizza : 0
  const marginPercent =
    manualSellingPrice > 0 ? (marginAmount / manualSellingPrice) * 100 : 0

  const categoryLabel: Record<string, string> = {
    pizza: "Pizza",
    testo: "Těsto",
    omacka: "Omáčka",
    jine: "Jiné",
  }

  if (loading) {
    return (
      <>
        <Navbar />
        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <p className="text-muted-foreground">Načítám recept...</p>
        </main>
      </>
    )
  }

  if (!recipe) return null

  return (
    <>
      <Navbar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <PageHeader
          title={recipe.name}
          description={recipe.description || undefined}
          actions={
            <div className="flex items-center gap-2">
              <Badge variant="secondary">
                {categoryLabel[recipe.category] || recipe.category}
              </Badge>
              <Button
                variant="outline"
                size="sm"
                className="text-destructive"
                onClick={handleDelete}
              >
                Smazat
              </Button>
            </div>
          }
        />

        {/* ── HLAVNÍ KARTA: Náklady na 1 pizzu ─────────────────── */}
        <div className="bg-primary/5 border-2 border-primary/20 rounded-2xl p-6 mb-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-center">
            <div>
              <div className="text-sm text-muted-foreground mb-1">
                Suroviny / 1 pizza
              </div>
              <div className="text-2xl font-bold text-primary">
                {formatCurrency(costPerPizza)}
              </div>
            </div>
            <div>
              <div className="text-sm text-muted-foreground mb-1">
                + režie {overheadPercent}%
              </div>
              <div className="text-2xl font-bold">
                {formatCurrency(totalCostPerPizza)}
              </div>
            </div>
            <div>
              <div className="text-sm text-muted-foreground mb-1">
                Celá dávka ({piecesPerBatch} ks)
              </div>
              <div className="text-2xl font-bold">
                {formatCurrency(batchMaterialCost)}
              </div>
            </div>
            <div>
              <div className="text-sm text-muted-foreground mb-1">
                Marže
              </div>
              <div
                className={`text-2xl font-bold ${
                  marginPercent > 0
                    ? marginPercent >= 50
                      ? "text-green-600"
                      : marginPercent >= 30
                        ? "text-pizza-gold"
                        : "text-destructive"
                    : "text-muted-foreground"
                }`}
              >
                {manualSellingPrice > 0
                  ? `${marginPercent.toFixed(0)}%`
                  : "—"}
              </div>
              {manualSellingPrice > 0 && (
                <div className="text-xs text-muted-foreground">
                  {formatCurrency(marginAmount)} zisk
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* ── LEVÝ SLOUPEC: Nastavení dávky ─────────────────── */}
          <div className="bg-card rounded-xl border shadow-sm p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold">
              Nastavení dávky
            </h2>

            <div>
              <Label htmlFor="flour">Množství mouky (kg)</Label>
              <Input
                id="flour"
                type="number"
                step="0.5"
                min="0.5"
                value={targetFlourKg}
                onChange={(e) =>
                  setTargetFlourKg(parseFloat(e.target.value) || 1)
                }
              />
            </div>

            <div>
              <Label htmlFor="pieces">Počet pizz z dávky</Label>
              <Input
                id="pieces"
                type="number"
                step="1"
                min="1"
                value={piecesPerBatch}
                onChange={(e) =>
                  setPiecesPerBatch(parseInt(e.target.value) || 1)
                }
              />
            </div>

            <Separator />

            <div>
              <Label htmlFor="overhead">Režie (%)</Label>
              <Input
                id="overhead"
                type="number"
                step="5"
                min="0"
                max="200"
                value={overheadPercent}
                onChange={(e) =>
                  setOverheadPercent(parseFloat(e.target.value) || 0)
                }
              />
              <p className="text-xs text-muted-foreground mt-1">
                Energie, nájem, mzdy, odpisy...
              </p>
            </div>

            <div>
              <Label htmlFor="sell-price">Prodejní cena (Kč / pizza)</Label>
              <Input
                id="sell-price"
                type="number"
                step="5"
                min="0"
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                placeholder="Např. 189"
              />
            </div>

            {manualSellingPrice > 0 && (
              <div className="bg-muted rounded-lg p-3 space-y-1 text-sm">
                <div className="flex justify-between">
                  <span>Suroviny / pizza</span>
                  <span>{formatCurrency(costPerPizza)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Režie ({overheadPercent}%)</span>
                  <span>{formatCurrency(overheadAmount)}</span>
                </div>
                <div className="flex justify-between font-semibold border-t pt-1">
                  <span>Celk. náklady / pizza</span>
                  <span>{formatCurrency(totalCostPerPizza)}</span>
                </div>
                <div className="flex justify-between font-semibold">
                  <span>Prodejní cena</span>
                  <span>{formatCurrency(manualSellingPrice)}</span>
                </div>
                <div
                  className={`flex justify-between font-bold border-t pt-1 ${
                    marginPercent >= 50
                      ? "text-green-600"
                      : marginPercent >= 30
                        ? "text-pizza-gold"
                        : "text-destructive"
                  }`}
                >
                  <span>Zisk / pizza</span>
                  <span>
                    {formatCurrency(marginAmount)} ({marginPercent.toFixed(1)}%)
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* ── PRAVÝ SLOUPEC: Rozpis surovin ─────────────────── */}
          <div className="lg:col-span-2 bg-card rounded-xl border shadow-sm p-6">
            <h2 className="font-display text-lg font-semibold mb-4">
              Rozpis surovin
              <span className="text-sm font-normal text-muted-foreground ml-2">
                (na {targetFlourKg} kg mouky = {piecesPerBatch} pizz)
              </span>
            </h2>

            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Surovina</TableHead>
                  <TableHead className="text-right">
                    Celá dávka
                  </TableHead>
                  <TableHead className="text-right">Na 1 pizzu</TableHead>
                  <TableHead className="text-right">
                    Cena / dávku
                  </TableHead>
                  <TableHead className="text-right">
                    Cena / 1 pizzu
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {scaled.map((ing) => {
                  const perPiece =
                    piecesPerBatch > 0
                      ? ing.scaled_amount / piecesPerBatch
                      : 0
                  const costPerPiece =
                    piecesPerBatch > 0
                      ? ing.scaled_cost / piecesPerBatch
                      : 0

                  return (
                    <TableRow key={ing.id}>
                      <TableCell>
                        <div className="font-medium">
                          {ing.ingredient?.name}
                        </div>
                        {ing.notes && (
                          <div className="text-xs text-muted-foreground">
                            {ing.notes}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        {formatAmount(
                          ing.scaled_amount,
                          ing.ingredient?.unit || ""
                        )}
                      </TableCell>
                      <TableCell className="text-right text-muted-foreground">
                        {formatAmount(perPiece, ing.ingredient?.unit || "")}
                      </TableCell>
                      <TableCell className="text-right">
                        {formatCurrency(ing.scaled_cost)}
                      </TableCell>
                      <TableCell className="text-right font-medium">
                        {formatCurrency(costPerPiece)}
                      </TableCell>
                    </TableRow>
                  )
                })}

                <TableRow className="border-t-2 font-bold">
                  <TableCell>CELKEM</TableCell>
                  <TableCell />
                  <TableCell />
                  <TableCell className="text-right">
                    {formatCurrency(batchMaterialCost)}
                  </TableCell>
                  <TableCell className="text-right text-primary">
                    {formatCurrency(costPerPizza)}
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        </div>

        {recipe.notes && (
          <div className="mt-6 bg-card rounded-xl border shadow-sm p-6">
            <h2 className="font-display text-lg font-semibold mb-2">
              Poznámky
            </h2>
            <p className="text-muted-foreground whitespace-pre-wrap">
              {recipe.notes}
            </p>
          </div>
        )}
      </main>
    </>
  )
}
