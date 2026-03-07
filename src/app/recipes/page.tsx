"use client"

import { useEffect, useState, useCallback } from "react"
import { createClient } from "@/lib/supabase/client"
import { Navbar } from "@/components/Navbar"
import { PageHeader } from "@/components/PageHeader"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import Link from "next/link"
import { Recipe } from "@/lib/types"
import { toast } from "sonner"

export default function RecipesPage() {
  const [recipes, setRecipes] = useState<Recipe[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const supabase = createClient()

  const fetchRecipes = useCallback(async () => {
    const { data, error } = await supabase
      .from("recipes")
      .select("*")
      .order("name")

    if (error) {
      toast.error("Chyba při načítání receptů")
      return
    }
    setRecipes(data || [])
    setLoading(false)
  }, [supabase])

  useEffect(() => {
    fetchRecipes()
  }, [fetchRecipes])

  const categoryLabel: Record<string, string> = {
    pizza: "Pizza",
    testo: "Těsto",
    omacka: "Omáčka",
    jine: "Jiné",
  }

  const filtered = recipes.filter((r) =>
    r.name.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <>
      <Navbar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <PageHeader
          title="Recepty"
          description="Vaše recepty s přepočtem surovin"
          actions={
            <Link href="/recipes/new">
              <Button>+ Nový recept</Button>
            </Link>
          }
        />

        <div className="mb-4">
          <Input
            placeholder="Hledat recept..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="max-w-sm"
          />
        </div>

        {loading ? (
          <p className="text-muted-foreground py-8 text-center">Načítám...</p>
        ) : filtered.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">
            {search ? (
              "Žádné recepty nenalezeny"
            ) : (
              <>
                Zatím nemáte žádné recepty.{" "}
                <Link href="/recipes/new" className="text-primary underline">
                  Vytvořte první!
                </Link>
              </>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((recipe) => (
              <Link
                key={recipe.id}
                href={`/recipes/${recipe.id}`}
                className="bg-card rounded-xl border shadow-sm p-5 hover:shadow-md transition-shadow group"
              >
                <div className="flex items-start justify-between mb-2">
                  <h3 className="font-display text-lg font-semibold group-hover:text-primary transition-colors">
                    {recipe.name}
                  </h3>
                  <Badge variant="secondary">
                    {categoryLabel[recipe.category] || recipe.category}
                  </Badge>
                </div>
                {recipe.description && (
                  <p className="text-sm text-muted-foreground line-clamp-2 mb-3">
                    {recipe.description}
                  </p>
                )}
                <div className="text-xs text-muted-foreground">
                  {recipe.base_flour_kg} kg mouky → {recipe.pieces_per_batch || "?"} pizz
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>
    </>
  )
}
