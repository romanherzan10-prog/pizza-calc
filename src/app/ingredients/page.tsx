"use client"

import { useEffect, useState, useCallback } from "react"
import { createClient } from "@/lib/supabase/client"
import { Navbar } from "@/components/Navbar"
import { PageHeader } from "@/components/PageHeader"
import { IngredientDialog } from "@/components/IngredientDialog"
import { Button } from "@/components/ui/button"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { formatCurrency } from "@/lib/calculations"
import { Ingredient } from "@/lib/types"
import { toast } from "sonner"

export default function IngredientsPage() {
  const [ingredients, setIngredients] = useState<Ingredient[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingIngredient, setEditingIngredient] = useState<Ingredient | null>(
    null
  )

  const supabase = createClient()

  const fetchIngredients = useCallback(async () => {
    const { data, error } = await supabase
      .from("ingredients")
      .select("*")
      .order("name")

    if (error) {
      toast.error("Chyba při načítání surovin")
      return
    }
    setIngredients(data || [])
    setLoading(false)
  }, [supabase])

  useEffect(() => {
    fetchIngredients()
  }, [fetchIngredients])

  const handleDelete = async (id: string) => {
    const { error } = await supabase.from("ingredients").delete().eq("id", id)
    if (error) {
      toast.error("Chyba při mazání suroviny")
      return
    }
    toast.success("Surovina smazána")
    fetchIngredients()
  }

  const filtered = ingredients.filter(
    (ing) =>
      ing.name.toLowerCase().includes(search.toLowerCase()) ||
      (ing.supplier?.toLowerCase().includes(search.toLowerCase()) ?? false)
  )

  return (
    <>
      <Navbar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <PageHeader
          title="Suroviny"
          description="Správa surovin a jejich cen"
          actions={
            <Button
              onClick={() => {
                setEditingIngredient(null)
                setDialogOpen(true)
              }}
            >
              + Nová surovina
            </Button>
          }
        />

        <div className="mb-4">
          <Input
            placeholder="Hledat surovinu nebo dodavatele..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="max-w-sm"
          />
        </div>

        <div className="bg-card rounded-xl border shadow-sm overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Název</TableHead>
                <TableHead>Jednotka</TableHead>
                <TableHead className="text-right">Cena / jednotku</TableHead>
                <TableHead>Dodavatel</TableHead>
                <TableHead className="w-12"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-8">
                    Načítám...
                  </TableCell>
                </TableRow>
              ) : filtered.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={5}
                    className="text-center py-8 text-muted-foreground"
                  >
                    {search
                      ? "Žádné suroviny nenalezeny"
                      : "Zatím nemáte žádné suroviny. Přidejte první!"}
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((ing) => (
                  <TableRow key={ing.id}>
                    <TableCell className="font-medium">{ing.name}</TableCell>
                    <TableCell>{ing.unit}</TableCell>
                    <TableCell className="text-right">
                      {formatCurrency(ing.cost_per_unit)}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {ing.supplier || "—"}
                    </TableCell>
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={<Button variant="ghost" size="sm" />}
                        >
                          ...
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onClick={() => {
                              setEditingIngredient(ing)
                              setDialogOpen(true)
                            }}
                          >
                            Upravit
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            className="text-destructive"
                            onClick={() => handleDelete(ing.id)}
                          >
                            Smazat
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>

        <IngredientDialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          ingredient={editingIngredient}
          onSaved={fetchIngredients}
        />
      </main>
    </>
  )
}
