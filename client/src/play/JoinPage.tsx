import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ApiRequestError, apiPost, describeError } from '@/api/client'
import { AvatarPortrait } from '@/play/avatar/AvatarPortrait'
import { saveSession } from '@/shared/session'
import { PrimaryButton, TextField, Wordmark } from '@/shared/ui'

const NICKNAME_MAX = 16

/**
 * Entering a festival: an event code and a nickname, nothing else. A link or QR code can
 * carry the code (`/play?code=BF-DEMO`). In the demo festival, two prepared demo accounts
 * (with fictional tokens and prizes) can be entered in one tap, to show a duel between two phones.
 */
export default function JoinPage() {
  const [params] = useSearchParams()
  const [eventCode, setEventCode] = useState(() => (params.get('code') ?? '').toUpperCase())
  const [nickname, setNickname] = useState('')

  const join = useMutation({
    mutationFn: (request: { eventCode: string; nickname: string }) => apiPost('/api/join', request),
    onSuccess: (response) => saveSession('player', { token: response.token, expiresUtc: response.expiresUtc }),
  })

  // The demo festival's prepared accounts: listed only for its code, labelled as demo accounts.
  const typedCode = eventCode.trim()
  const demoAccounts = useQuery({
    queryKey: ['demo-accounts', typedCode],
    queryFn: () => apiPost('/api/demo-accounts', { eventCode: typedCode }),
    enabled: typedCode.length >= 3,
    staleTime: 60_000,
  })
  const enterDemo = useMutation({
    mutationFn: (account: string) => apiPost('/api/join/demo', { eventCode: typedCode, account }),
    onSuccess: (response) => saveSession('player', { token: response.token, expiresUtc: response.expiresUtc }),
  })
  const accounts = demoAccounts.data ?? []
  const busy = join.isPending || enterDemo.isPending

  const reason = join.error instanceof ApiRequestError ? join.error.error : null
  const codeError = reason?.code === 'EventNotFound' ? reason.message : null
  const nicknameError = reason?.code === 'NicknameTaken' || reason?.code === 'NicknameInvalid' ? reason.message : null
  const otherError = join.isError && !codeError && !nicknameError ? describeError(join.error) : null
  const suggestions = reason?.code === 'NicknameTaken' ? reason.suggestions : []
  const canSubmit = eventCode.trim().length > 0 && nickname.trim().length > 0

  function submit(event: FormEvent) {
    event.preventDefault()
    if (canSubmit && !join.isPending) join.mutate({ eventCode, nickname })
  }

  function pickSuggestion(suggestion: string) {
    setNickname(suggestion)
    join.mutate({ eventCode, nickname: suggestion })
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-6 pt-10 pb-8">
      <header className="flex flex-1 flex-col justify-center py-10">
        <h1>
          <Wordmark className="text-[44px] leading-none" />
        </h1>
        <p className="mt-4 text-[22px] leading-tight font-bold text-muted-foreground">
          Don&apos;t just attend the festival.
          <br />
          Play it.
        </p>
      </header>

      <form className="flex flex-col gap-5" noValidate onSubmit={submit}>
        <TextField
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          disabled={join.isPending}
          error={codeError}
          label="Cod eveniment"
          maxLength={24}
          mono
          onChange={(event) => {
            setEventCode(event.target.value.toUpperCase())
            join.reset()
          }}
          placeholder="BF-DEMO"
          spellCheck={false}
          value={eventCode}
        />

        <div className="flex flex-col gap-3">
          <TextField
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            disabled={join.isPending}
            error={nicknameError}
            label="Nickname"
            maxLength={NICKNAME_MAX}
            onChange={(event) => {
              setNickname(event.target.value)
              join.reset()
            }}
            spellCheck={false}
            trailing={nickname.length > 0 ? `${nickname.length}/${NICKNAME_MAX}` : undefined}
            value={nickname}
          />
          {suggestions.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {suggestions.map((suggestion) => (
                <button
                  className="h-11 rounded-full border border-border bg-surface-2 px-4 text-sm font-semibold"
                  key={suggestion}
                  onClick={() => pickSuggestion(suggestion)}
                  type="button"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          )}
        </div>

        {otherError && (
          <p className="text-sm text-destructive" role="alert">
            {otherError}
          </p>
        )}

        <PrimaryButton busy={join.isPending} disabled={!canSubmit} type="submit">
          {join.isPending ? 'Intrăm în festival…' : 'Intră în festival'}
        </PrimaryButton>

        <p className="text-center text-sm text-muted-foreground">
          Fără cont și fără date personale. Alegi doar un nickname.
        </p>
      </form>

      {accounts.length > 0 && (
        <section aria-labelledby="demo-accounts" className="mt-8 flex flex-col gap-3 rounded-2xl border border-warn/50 bg-surface-2 p-4">
          <div>
            <h2 className="font-extrabold" id="demo-accounts">
              Conturi demo pentru duel
            </h2>
            <p className="mt-1 text-sm leading-snug text-muted-foreground">
              Pentru prezentare: două conturi pregătite, cu jetoane și premii fictive, ca să arătați un duel între două telefoane. Pe fiecare telefon intri cu
              alt cont.
            </p>
          </div>
          {accounts.map((account) => (
            <button
              className="flex min-h-14 items-center gap-3 rounded-xl border border-border bg-background p-3 text-left disabled:opacity-60"
              disabled={busy}
              key={account.key}
              onClick={() => enterDemo.mutate(account.key)}
              type="button"
            >
              <AvatarPortrait look={account.avatar} size={44} />
              <span className="min-w-0 flex-1">
                <span className="block font-bold">
                  {enterDemo.isPending && enterDemo.variables === account.key ? 'Intrăm…' : `Intră ca ${account.nickname}`}
                </span>
                <span className="block text-[13px] leading-snug text-muted-foreground">
                  Cont demo · la prima intrare: {account.tokens} jetoane, {account.prizes.join(', ')} (fictive)
                </span>
              </span>
            </button>
          ))}
          {enterDemo.isError && (
            <p className="text-sm text-destructive" role="alert">
              {describeError(enterDemo.error)}
            </p>
          )}
        </section>
      )}
    </main>
  )
}
