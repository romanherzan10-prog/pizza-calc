"use client"

import { useState, useEffect } from "react"
import { createClient } from "@/lib/supabase/client"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { Ingredient } from "@/lib/types"
import { toast } from "sonner"

interface IngredientDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  ingredient: Ingredient | null
  onSaved: () => void
}

const UNITS = ["kg", "g", "l", "ml", "ks"]

export function IngredientDialog({
  open,
  onOpenChange,
  ingredient,
  onSaved,
}: IngredientDialogProps) {
  const [name, setName] = useState("")
  const [unit, setUnit] = useState("kg")
  const [costPerUnit, setCostPerUnit] = useState("")
  const [supplier, setSupplier] = useState("")
  const [notes, setNotes] = useState("")
  const [saving, setSaving] = useState(false)

  const supabase = createClient()
  const isEditing = !!ingredient

  useEffect(() => {
    if (ingredient) {
      setName(ingredient.name)
      setUnit(ingredient.unit)
      setCostPerUnit(String(ingredient.cost_per_unit))
      setSupplier(ingredient.supplier || "")
      setNotes(ingredient.notes || "")
    } else {
      setName("")
      setUnit("kg")
      setCostPerUnit("")
      setSupplier("")
      setNotes("")
    }
  }, [ingredient, open])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)

    const data = {
      name,
      unit,
      cost_per_unit: parseFloat(costPerUnit),
      supplier: supplier || null,
      notes: notes || null,
      updated_at: new Date().toISOString(),
    }

    if (isEditing) {
      const { error } = await supabase
        .from("ingredients")
        .update(data)
        .eq("id", ingredient.id)

      if (error) {
        toast.error("Chyba při ukládání")
        setSaving(false)
        return
      }
      toast.success("Surovina aktualizována")
    } else {
      const { error } = await supabase.from("ingredients").insert(data)

      if (error) {
        toast.error("Chyba při vytváření")
        setSaving(false)
        return
      }
      toast.success("Surovina vytvořena")
    }

    setSaving(false)
    onOpenChange(false)
    onSaved()
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {isEditing ? "Upravit surovinu" : "Nová surovina"}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label htmlFor="name">Název</Label>
            <Input
              id="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Např. Mouka hladká"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="unit">Jednotka</Label>
              <Select value={unit} onValueChange={(v) => v && setUnit(v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {UNITS.map((u) => (
                    <SelectItem key={u} value={u}>
                      {u}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="cost">Cena / {unit}</Label>
              <Input
                id="cost"
                type="number"
                step="0.01"
                min="0"
                value={costPerUnit}
                onChange={(e) => setCostPerUnit(e.target.value)}
                placeholder="0.00"
                required
              />
            </div>
          </div>

          <div>
            <Label htmlFor="supplier">Dodavatel</Label>
            <Input
              id="supplier"
              value={supplier}
              onChange={(e) => setSupplier(e.target.value)}
              placeholder="Název dodavatele"
            />
          </div>

          <div>
            <Label htmlFor="notes">Poznámky</Label>
            <Textarea
              id="notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Volitelné poznámky..."
              rows={2}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Zrušit
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Ukládám..." : isEditing ? "Uložit" : "Vytvořit"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
