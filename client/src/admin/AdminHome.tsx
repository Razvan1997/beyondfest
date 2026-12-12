/** Organizer console. The map, catalog and Game Master panel arrive with the next slices. */
export default function AdminHome() {
  return (
    <main className="flex min-h-dvh flex-col">
      <header className="flex h-[54px] items-center border-b border-border bg-card px-5">
        <span className="text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
          BeyondFest · Organizator
        </span>
      </header>
      <section className="p-5 text-muted-foreground">Consola organizatorului se construiește în felia următoare.</section>
    </main>
  )
}
