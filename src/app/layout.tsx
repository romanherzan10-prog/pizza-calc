import type { Metadata } from "next"
import { Playfair_Display, DM_Sans } from "next/font/google"
import { Toaster } from "@/components/ui/sonner"
import "./globals.css"

const playfair = Playfair_Display({
  variable: "--font-display",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700"],
})

const dmSans = DM_Sans({
  variable: "--font-sans",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700"],
})

export const metadata: Metadata = {
  title: "PizzaCalc — Kalkulátor pro pizzerie",
  description: "Kalkulátor surovin, nákladů a marží pro pizzerie",
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="cs">
      <body
        className={`${playfair.variable} ${dmSans.variable} font-sans antialiased min-h-screen`}
      >
        {children}
        <Toaster richColors position="top-right" />
      </body>
    </html>
  )
}
