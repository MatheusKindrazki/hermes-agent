import { useState } from 'react'

/** What a reader sees when an A2UI reply cannot be built: a short line and the source behind a toggle,
 *  never the raw JSON in the conversation. */
export default function A2uiFallback({ code }: { code: string }) {
  const [open, setOpen] = useState(false)

  return (
    <div className="w-full min-w-0 text-sm text-muted-foreground" data-slot="kindra-a2ui-fallback" role="status">
      <span>Não consegui montar os cards desta resposta.</span>{' '}
      <button
        aria-expanded={open}
        className="cursor-pointer underline"
        onClick={() => setOpen(current => !current)}
        type="button"
      >
        {open ? 'Ocultar detalhes' : 'Ver detalhes'}
      </button>
      {open ? (
        <pre className="mt-2 max-h-64 overflow-auto rounded border p-2 text-xs">
          <code>{code}</code>
        </pre>
      ) : null}
    </div>
  )
}
