import { Navbar } from "@/components/Navbar"
import { PageHeader } from "@/components/PageHeader"
import Link from "next/link"

export default function DashboardPage() {
  return (
    <>
      <Navbar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <PageHeader
          title="Dashboard"
          description="Přehled receptů a kalkulací"
        />

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
          <DashboardCard
            title="Suroviny"
            icon="📦"
            href="/ingredients"
            description="Správa surovin a cen"
          />
          <DashboardCard
            title="Recepty"
            icon="📋"
            href="/recipes"
            description="Recepty a složení"
          />
          <DashboardCard
            title="Kalkulátor"
            icon="🧮"
            href="/calculator"
            description="Rychlá kalkulace ceny"
          />
        </div>
      </main>
    </>
  )
}

function DashboardCard({
  title,
  icon,
  href,
  description,
}: {
  title: string
  icon: string
  href: string
  description: string
}) {
  return (
    <Link
      href={href}
      className="bg-card rounded-xl border shadow-sm p-6 hover:shadow-md transition-shadow group"
    >
      <div className="text-3xl mb-3">{icon}</div>
      <h3 className="font-display text-lg font-semibold group-hover:text-primary transition-colors">
        {title}
      </h3>
      <p className="text-sm text-muted-foreground mt-1">{description}</p>
    </Link>
  )
}
