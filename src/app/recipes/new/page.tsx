"use client"

import { useState, useEffect, useCallback } from "react"
import { useRouter } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { Navbar } from "@/components/Navbar"
import { PageHeader } from "@/components/PageHeader"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Ingredient } from "@/lib/types"
import { formatCurrency } from "@/lib/calculations"
import { toast } from "sonner"

interface RecipeIngredientRow {
  ingredient_id: string
  amount_per_base: number
  ingredient?: Ingredient
}

const CATEGORIES = [
  { value: "pizza", label: "Pizza" },
  { value: "testo", label: "Těsto" },
  { value: "omacka", label: "Omáčka" },
  { value: "jine", label: "Jiné" },
]

export default function NewRecipePage() {
  const router = useRouter()
  const supabase = createClient()

  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [category, setCategory] = useState("pizza")
  const [baseFlourKg, setBaseFlourKg] = useState("1")
  const [piecesPerBatch, setPiecesPerBatch] = useState("6")
  const [notes, setNotes] = useState("")
  const [saving, setSaving] = useState(false)

  const [allIngredients, setAllIngredients] = useState<Ingredient[]>([])
  const [recipeIngredients, setRecipeIngredients] = useState<
    RecipeIngredientRow[]
  >([])
  const [selectedIngredient, setSelectedIngredient] = useState("")
  const [ingredientAmount, setIngredientAmount] = useState("")

  const fetchIngredients = useCallback(async () => {
    const { data } = await supabase
      .from("ingredients")
      .select("*")
      .order("name")
    setAllIngredients(data || [])
  }, [supabase])

  useEffect(() => {
    fetchIngredients()
  }, [fetchIngredients])

  const addIngredient = () => {
    if (!selectedIngredient || !ingredientAmount) return
    const ing = allIngredients.find((i) => i.id === selectedIngredient)
    if (!ing) return

    if (recipeIngredients.some((ri) => ri.ingredient_id === ing.id)) {
      toast.error("Surovina již v receptu je")
      return
    }

    setRecipeIngredients([
      ...recipeIngredients,
      {
        ingredient_id: ing.id,
        amount_per_base: parseFloat(ingredientAmount),
        ingredient: ing,
      },
    ])
    setSelectedIngredient("")
    setIngredientAmount("")
  }

  const removeIngredient = (ingredientId: string) => {
    setRecipeIngredients(
      recipeIngredients.filter((ri) => ri.ingredient_id !== ingredientId)
    )
  }

  const totalCost = recipeIngredients.reduce(
    (sum, ri) =>
      sum + ri.amount_per_base * (ri.ingredient?.cost_per_unit ?? 0),
    0
  )

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (recipeIngredients.length === 0) {
      toast.error("Přidejte alespoň jednu surovinu")
      return
    }

    setSaving(true)

    const { data: recipe, error: recipeError } = await supabase
      .from("recipes")
      .insert({
        name,
        description: description || null,
        category,
        base_flour_kg: parseFloat(baseFlourKg),
        pieces_per_batch: parseInt(piecesPerBatch) || 6,
        notes: notes || null,
      })
      .select()
      .single()

    if (recipeError || !recipe) {
      toast.error("Chyba při vytváření receptu")
      setSaving(false)
      return
    }

    const { error: ingredientsError } = await supabase
      .from("recipe_ingredients")
      .insert(
        recipeIngredients.map((ri) => ({
          recipe_id: recipe.id,
          ingredient_id: ri.ingredient_id,
          amount_per_base: ri.amount_per_base,
        }))
      )

    if (ingredientsError) {
      toast.error("Chyba při ukládání surovin receptu")
      setSaving(false)
      return
    }

    toast.success("Recept vytvořen")
    router.push(`/recipes/${recipe.id}`)
  }

  return (
    <>
      <Navbar />
      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <PageHeader title="Nový recept" />

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Základní info */}
          <div className="bg-card rounded-xl border shadow-sm p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold">
              Základní údaje
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="name">Název receptu</Label>
                <Input
                  id="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Např. Margherita"
                  required
                />
              </div>
              <div>
                <Label htmlFor="category">Kategorie</Label>
                <Select value={category} onValueChange={(v) => v && setCategory(v)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map((c) => (
                      <SelectItem key={c.value} value={c.value}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div>
              <Label htmlFor="description">Popis</Label>
              <Textarea
                id="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Popis receptu..."
                rows={2}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="flour">Základ mouky (kg)</Label>
                <Input
                  id="flour"
                  type="number"
                  step="0.5"
                  min="0.5"
                  value={baseFlourKg}
                  onChange={(e) => setBaseFlourKg(e.target.value)}
                  required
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
                  onChange={(e) => setPiecesPerBatch(e.target.value)}
                  required
                />
              </div>
            </div>

            <div>
              <Label htmlFor="notes">Poznámky</Label>
              <Textarea
                id="notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
              />
            </div>
          </div>

          {/* Suroviny v receptu */}
          <div className="bg-card rounded-xl border shadow-sm p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold">
              Suroviny (na {baseFlourKg} kg mouky)
            </h2>

            <div className="flex gap-2 items-end">
              <div className="flex-1">
                <Label>Surovina</Label>
                <Select
                  value={selectedIngredient}
                  onValueChange={(v) => v && setSelectedIngredient(v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Vyberte surovinu" />
                  </SelectTrigger>
                  <SelectContent>
                    {allIngredients
                      .filter(
                        (i) =>
                          !recipeIngredients.some(
                            (ri) => ri.ingredient_id === i.id
                          )
                      )
                      .map((ing) => (
                        <SelectItem key={ing.id} value={ing.id}>
                          {ing.name} ({ing.unit})
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="w-32">
                <Label>Množství</Label>
                <Input
                  type="number"
                  step="0.001"
                  min="0"
                  value={ingredientAmount}
                  onChange={(e) => setIngredientAmount(e.target.value)}
                  placeholder="0.000"
                />
              </div>
              <Button type="button" variant="secondary" onClick={addIngredient}>
                Přidat
              </Button>
            </div>

            {recipeIngredients.length > 0 && (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Surovina</TableHead>
                    <TableHead className="text-right">Množství</TableHead>
                    <TableHead className="text-right">Cena</TableHead>
                    <TableHead className="w-12"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {recipeIngredients.map((ri) => (
                    <TableRow key={ri.ingredient_id}>
                      <TableCell className="font-medium">
                        {ri.ingredient?.name}
                      </TableCell>
                      <TableCell className="text-right">
                        {ri.amount_per_base} {ri.ingredient?.unit}
                      </TableCell>
                      <TableCell className="text-right">
                        {formatCurrency(
                          ri.amount_per_base *
                            (ri.ingredient?.cost_per_unit ?? 0)
                        )}
                      </TableCell>
                      <TableCell>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => removeIngredient(ri.ingredient_id)}
                          className="text-destructive"
                        >
                          X
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                  <TableRow>
                    <TableCell colSpan={2} className="font-semibold text-right">
                      Celkem suroviny:
                    </TableCell>
                    <TableCell className="text-right font-semibold">
                      {formatCurrency(totalCost)}
                    </TableCell>
                    <TableCell />
                  </TableRow>
                </TableBody>
              </Table>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => router.back()}
            >
              Zrušit
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Vytvářím..." : "Vytvořit recept"}
            </Button>
          </div>
        </form>
      </main>
    </>
  )
}
