"use client"

import { useState } from "react"
import { Navbar } from "@/components/Navbar"
import { PageHeader } from "@/components/PageHeader"
import { PriceCalculator } from "@/components/PriceCalculator"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export default function QuickCalculatorPage() {
  const [materialCost, setMaterialCost] = useState(0)

  return (
    <>
      <Navbar />
      <main className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <PageHeader
          title="Rychlý kalkulátor"
          description="Zadejte náklady na suroviny a spočítejte prodejní cenu"
        />

        <div className="bg-card rounded-xl border shadow-sm p-6 mb-6">
          <Label htmlFor="material-cost">Náklady na suroviny (Kč)</Label>
          <Input
            id="material-cost"
            type="number"
            step="1"
            min="0"
            value={materialCost || ""}
            onChange={(e) => setMaterialCost(parseFloat(e.target.value) || 0)}
            placeholder="Zadejte celkové náklady na suroviny..."
            className="mt-2 text-lg"
          />
        </div>

        <PriceCalculator materialCost={materialCost} />
      </main>
    </>
  )
}
