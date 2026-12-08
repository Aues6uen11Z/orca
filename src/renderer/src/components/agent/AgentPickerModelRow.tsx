import { Check } from 'lucide-react'
import { CommandItem } from '@/components/ui/command'

/**
 * One model row in the agent picker, for every agent: the live chat's own list and every other
 * agent's catalog list render through it, so rows, highlight and check look the same.
 */
export function AgentPickerModelRow({
  value,
  label,
  detail,
  description,
  current,
  disabled,
  onSelect
}: {
  value: string
  label: string
  /** Tells apart rows that share a name (one model from two providers). */
  detail?: string
  /** A line under the name: what an agent reports about a model, such as Trae's load and quota. */
  description?: string
  current: boolean
  disabled?: boolean
  onSelect: () => void
}) {
  return (
    <CommandItem
      value={value}
      keywords={[label, ...(detail ? [detail] : []), ...(description ? [description] : [])]}
      selection="palette"
      disabled={disabled}
      data-current={current}
      aria-current={current || undefined}
      onSelect={onSelect}
      // The model list fixes each row's height; a row with a line under its name grows to fit it.
      style={description ? { height: 'auto', paddingTop: 6, paddingBottom: 6 } : undefined}
      // Keep focus in search; a pick that leaves the picker open keeps typing and Shift+Tab working.
      onMouseDown={(event) => event.preventDefault()}
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <span
          className="flex min-w-0 items-baseline gap-2"
          title={detail ? `${label} ${detail}` : undefined}
        >
          <span className="min-w-0 truncate">{label}</span>
          {/* The name gives way first, so long shared names keep their providers apart. */}
          {detail ? (
            <span className="min-w-0 shrink-[0.2] truncate text-xs text-muted-foreground">
              {detail}
            </span>
          ) : null}
        </span>
        {description ? (
          <span className="text-xs font-normal text-balance text-muted-foreground">
            {description}
          </span>
        ) : null}
      </span>
      {/* Reserve the check slot so selecting a model cannot rewrap its label. */}
      <span className="flex size-3.5 shrink-0 items-center justify-center">
        {current ? <Check className="size-3.5 text-muted-foreground" /> : null}
      </span>
    </CommandItem>
  )
}
