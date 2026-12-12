import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ApiRequestError, apiPost, describeError } from '@/api/client'
import { saveSession } from '@/shared/session'
import { PrimaryButton, TextField, Wordmark } from '@/shared/ui'

const NICKNAME_MAX = 16

/**
 * Entering a festival: an event code and a nickname, nothing else. A link or QR code can
 * carry the code (`/play?code=BF-DEMO`).
 */
export default function JoinPage() {
  const [params] = useSearchParams()
  const [eventCode, setEventCode] = useState(() => (params.get('code') ?? '').toUpperCase())
  const [nickname, setNickname] = useState('')

  const join = useMutation({
    mutationFn: (request: { eventCode: string; nickname: string }) => apiPost('/api/join', request),
    onSuccess: (response) => saveSession('player', { token: response.token, expiresUtc: response.expiresUtc }),
  })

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
    </main>
  )
}
