import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** The product name with its lime full stop. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn('font-extrabold tracking-tight text-foreground', className)}>
      BeyondFest<span className="text-primary">.</span>
    </span>
  )
}

type TextFieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string
  /** Shown under the field, in the error colour; also turns the border red. */
  error?: string | null
  /** Shown inside the field, on the right (for example a character counter). */
  trailing?: ReactNode
  mono?: boolean
}

/** A labelled text input, tall enough to tap comfortably on a phone. */
export function TextField({ label, error, trailing, mono, className, id, ...input }: TextFieldProps) {
  const fieldId = id ?? `field-${label.replace(/\s+/g, '-').toLowerCase()}`
  return (
    <div className="flex flex-col gap-2">
      <label className="text-[13px] font-semibold text-muted-foreground" htmlFor={fieldId}>
        {label}
      </label>
      <div className="relative">
        <input
          id={fieldId}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${fieldId}-error` : undefined}
          className={cn(
            'h-[54px] w-full rounded-[14px] border bg-surface-2 px-4 text-[17px] font-semibold text-foreground outline-none',
            'placeholder:font-normal placeholder:text-muted-foreground/60 disabled:opacity-50',
            error ? 'border-destructive' : 'border-border focus:border-primary',
            mono && 'font-mono tracking-wide',
            trailing ? 'pr-16' : undefined,
            className,
          )}
          {...input}
        />
        {trailing && (
          <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center font-mono text-xs text-muted-foreground">
            {trailing}
          </span>
        )}
      </div>
      {error && (
        <p className="text-sm text-destructive" id={`${fieldId}-error`} role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

/** The main action of a screen: lime, full width, with a spinner while it works. */
export function PrimaryButton({
  busy,
  children,
  className,
  ...button
}: ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean }) {
  return (
    <button
      className={cn(
        'flex h-14 w-full items-center justify-center gap-3 rounded-2xl bg-primary px-5 text-[17px] font-bold text-primary-foreground',
        'transition-opacity active:opacity-80 disabled:opacity-60',
        className,
      )}
      disabled={busy || button.disabled}
      {...button}
    >
      {busy && <span aria-hidden className="size-5 animate-spin rounded-full border-2 border-primary-foreground/30 border-t-primary-foreground" />}
      {children}
    </button>
  )
}
