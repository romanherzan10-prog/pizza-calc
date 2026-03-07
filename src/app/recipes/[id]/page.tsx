"use client"

import { useEffect, useState, useCallback } from "react"
import { useParams, useRouter } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { Navbar } from "@/components/Navbar"
import { PageHeader } from "@/components/PageHeader"
import { ScaleCalculator } from "@/components/ScaleCalculator"
import { PriceCalculator } from "@/components/PriceCalculator"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Recipe, RecipeIngredient, ScaledIngredient } from "@/lib/types"
import { scaleRecipe, calcMaterialCost } from "@/lib/calculations"
import { toast } from "sonner"
import Link from "next/link"

export default function RecipeDetailPage() {
  const params = useParams()
  const router = useRouter()
  const supabase = createClient()
  const recipeId = params.id as string

  const [recipe, setRecipe] = useState<Recipe | null>(null)
  const [ingredients, setIngredients] = useState<RecipeIngredient[]>([])
  const [loading, setLoading] = useState(true)
  const [targetFlourKg, setTargetFlourKg] = useState(1)
  const [materialCost, setMaterialCost] = useState(0)

  const fetchRecipe = useCallback(async () => {
    const [{ data: recipeData }, { data: ingredientsData }] = await Promise.all(
      [
        supabase.from("recipes").select("*").eq("id", recipeId).single(),
        supabase
          .from("recipe_ingredients")
          .select("*, ingredient:ingredients(*)")
          .eq("recipe_id", recipeId),
      ]
    )

    if (!recipeData) {
      toast.error("Recept nenalezen")
      router.push("/recipes")
      return
    }

    setRecipe(recipeData)
    setIngredients(ingredientsData || [])
    setTargetFlourKg(recipeData.base_flour_kg)

    // Calculate initial material cost
    const scaled = scaleRecipe(
      ingredientsData || [],
      recipeData.base_flour_kg,
      recipeData.base_flour_kg
    )
    setMaterialCost(calcMaterialCost(scaled))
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

  const handleScaledChange = (
    _scaled: ScaledIngredient[],
    cost: number
  ) => {
    setMaterialCost(cost)
  }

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
              <Link href={`/recipes/new`}>
                <Button variant="outline" size="sm">
                  Duplikovat
                </Button>
              </Link>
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

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <ScaleCalculator
            ingredients={ingredients}
            baseFlourKg={recipe.base_flour_kg}
            targetFlourKg={targetFlourKg}
            onTargetChange={setTargetFlourKg}
            onScaledChange={handleScaledChange}
          />

          <PriceCalculator materialCost={materialCost} />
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
