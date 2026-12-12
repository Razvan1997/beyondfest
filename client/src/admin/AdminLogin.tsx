import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { ApiRequestError, apiPost, describeError } from '@/api/client'
import { saveSession } from '@/shared/session'
import { PrimaryButton, TextField, Wordmark } from '@/shared/ui'

/** The organizer signs in with the password kept in the server configuration. */
export default function AdminLogin() {
  const [password, setPassword] = useState('')

  const login = useMutation({
    mutationFn: (value: string) => apiPost('/api/admin/login', { password: value }),
    onSuccess: (response) => saveSession('admin', { token: response.token, expiresUtc: response.expiresUtc }),
  })

  const wrongPassword = login.error instanceof ApiRequestError && login.error.error?.code === 'WrongPassword'

  function submit(event: FormEvent) {
    event.preventDefault()
    if (password.length > 0 && !login.isPending) login.mutate(password)
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background p-6">
      <form
        className="flex w-full max-w-[380px] flex-col gap-5 rounded-2xl border border-border bg-card p-7 shadow-2xl shadow-black/40"
        noValidate
        onSubmit={submit}
      >
        <div>
          <Wordmark className="text-2xl" />
          <p className="mt-3 text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
            Back-office · BeyondFest Demo
          </p>
        </div>

        <TextField
          autoComplete="current-password"
          autoFocus
          className="h-11 rounded-[10px] text-[15px]"
          disabled={login.isPending}
          error={login.isError ? (wrongPassword ? login.error.message : describeError(login.error)) : null}
          label="Parolă de organizator"
          onChange={(event) => {
            setPassword(event.target.value)
            login.reset()
          }}
          type="password"
          value={password}
        />

        <PrimaryButton busy={login.isPending} className="h-11 rounded-[10px] text-[15px]" disabled={password.length === 0} type="submit">
          Intră
        </PrimaryButton>
      </form>
    </main>
  )
}
