import { Link } from 'react-router-dom'

/** Participant entry. Join, avatar and the AR game screen arrive with the next slices. */
export default function PlayHome() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-extrabold">Participant</h1>
      <p className="text-muted-foreground">Intrarea în festival se construiește în felia următoare.</p>
      <Link className="rounded-xl bg-primary px-4 py-4 text-center font-bold text-primary-foreground" to="/play/ar-test">
        Test AR
      </Link>
    </main>
  )
}
