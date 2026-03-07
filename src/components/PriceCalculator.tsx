"use client"

import { useState, useEffect } from "react"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import {
  calculateSellingPrice,
  reverseMargin,
  formatCurrency,
} from "@/lib/calculations"
import { PriceBreakdown } from "@/lib/types"

interface PriceCalculatorProps {
  materialCost: number
}

export function PriceCalculator({ materialCost }: PriceCalculatorProps) {
  const [overheadPercent, setOverheadPercent] = useState(30)
  const [marginPercent, setMarginPercent] = useState(40)
  const [piecesCount, setPiecesCount] = useState(1)
  const [manualPrice, setManualPrice] = useState("")
  const [isOverride, setIsOverride] = useState(false)
  const [breakdown, setBreakdown] = useState<PriceBreakdown | null>(null)

  useEffect(() => {
    if (materialCost <= 0) {
      setBreakdown(null)
      return
    }

    if (isOverride && manualPrice) {
      setBreakdown(
        reverseMargin(
          materialCost,
          overheadPercent,
          parseFloat(manualPrice),
          piecesCount
        )
      )
    } else {
      setBreakdown(
        calculateSellingPrice(
          materialCost,
          overheadPercent,
          marginPercent,
          piecesCount
        )
      )
    }
  }, [materialCost, overheadPercent, marginPercent, piecesCount, manualPrice, isOverride])

  return (
    <div className="bg-card rounded-xl border shadow-sm p-6 space-y-4">
      <h2 className="font-display text-lg font-semibold">
        Kalkulace ceny
      </h2>

      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        <div>
          <Label>Materiál</Label>
          <div className="text-lg font-semibold mt-1">
            {formatCurrency(materialCost)}
          </div>
        </div>
        <div>
          <Label htmlFor="overhead">Režie (%)</Label>
          <Input
            id="overhead"
            type="number"
            step="1"
            min="0"
            max="200"
            value={overheadPercent}
            onChange={(e) => setOverheadPercent(parseFloat(e.target.value) || 0)}
          />
        </div>
        <div>
          <Label htmlFor="margin">Marže (%)</Label>
          <Input
            id="margin"
            type="number"
            step="1"
            min="0"
            max="90"
            value={isOverride ? (breakdown?.marginPercent.toFixed(1) ?? "") : marginPercent}
            onChange={(e) => {
              setIsOverride(false)
              setManualPrice("")
              setMarginPercent(parseFloat(e.target.value) || 0)
            }}
            className={isOverride ? "bg-muted" : ""}
            readOnly={isOverride}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <Label htmlFor="pieces">Počet kusů</Label>
          <Input
            id="pieces"
            type="number"
            step="1"
            min="1"
            value={piecesCount}
            onChange={(e) => setPiecesCount(parseInt(e.target.value) || 1)}
          />
        </div>
        <div>
          <Label htmlFor="manual-price">Prodejní cena (ruční)</Label>
          <Input
            id="manual-price"
            type="number"
            step="1"
            min="0"
            value={manualPrice}
            onChange={(e) => {
              setManualPrice(e.target.value)
              setIsOverride(e.target.value !== "")
            }}
            placeholder="Zadat ručně..."
          />
        </div>
      </div>

      {breakdown && (
        <>
          <Separator />

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <ResultCard
              label="Celk. náklady"
              value={formatCurrency(breakdown.totalCost)}
              sublabel={`materiál + ${overheadPercent}% režie`}
            />
            <ResultCard
              label="Prodejní cena"
              value={formatCurrency(breakdown.sellingPrice)}
              sublabel={
                isOverride ? "zadáno ručně" : `marže ${marginPercent}%`
              }
              highlight
            />
            <ResultCard
              label="Marže"
              value={formatCurrency(breakdown.marginAmount)}
              sublabel={`${breakdown.marginPercent.toFixed(1)}% z ceny`}
            />
            <ResultCard
              label="Cena / kus"
              value={
                breakdown.pricePerPiece
                  ? formatCurrency(breakdown.pricePerPiece)
                  : "—"
              }
              sublabel={`${piecesCount} ks`}
            />
          </div>

          <div className="text-sm text-muted-foreground text-right">
            Markup (přirážka): {breakdown.markupPercent.toFixed(1)}%
          </div>
        </>
      )}
    </div>
  )
}

function ResultCard({
  label,
  value,
  sublabel,
  highlight,
}: {
  label: string
  value: string
  sublabel?: string
  highlight?: boolean
}) {
  return (
    <div
      className={`rounded-lg p-3 ${
        highlight ? "bg-primary/10 border border-primary/20" : "bg-muted"
      }`}
    >
      <div className="text-xs text-muted-foreground mb-1">{label}</div>
      <div
        className={`text-lg font-bold ${highlight ? "text-primary" : ""}`}
      >
        {value}
      </div>
      {sublabel && (
        <div className="text-xs text-muted-foreground mt-0.5">{sublabel}</div>
      )}
    </div>
  )
}
