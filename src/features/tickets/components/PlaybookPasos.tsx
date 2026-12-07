import { pasosDePlaybook } from '../lib/servicios'

// Pasos del playbook numerados, uno por línea del texto guardado.
export function PlaybookPasos({ pasos }: { pasos: string | null | undefined }) {
  const lista = pasosDePlaybook(pasos)
  if (lista.length === 0) return <p className="text-sm text-muted-foreground">Este playbook no tiene pasos.</p>
  return (
    <ol className="flex flex-col gap-2 text-sm">
      {lista.map((paso, i) => (
        <li key={i} className="flex gap-2.5">
          <span
            className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary tabular-nums"
            aria-hidden="true"
          >
            {i + 1}
          </span>
          <span className="min-w-0">{paso}</span>
        </li>
      ))}
    </ol>
  )
}
