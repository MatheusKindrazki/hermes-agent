import './agenda-panel.css'

export function parseTimedAgenda(text: string) {
  if (text.length > 20000 || /[`[\]<>]/.test(text)) {return null}
  const lines = text.trim().split(/\r?\n/).map(line => line.trim().replace(/\*\*/g, '')).filter(Boolean)
  const title = lines.shift()?.replace(/^#{1,4}\s+/, '') ?? ''

  if (!/\b(?:pauta|agenda)\b/i.test(title)) {return null}
  const objective = /^objetivo:/i.test(lines[0] ?? '') ? lines.shift() : undefined
  const items = []
  let end = 0

  for (const line of lines) {
    const match = /^(?:[-*•]\s+|\d+[.)]\s+)?(\d+)\s*[-–—]\s*(\d+)\s*min(?:utos)?\s*[|:–—-]\s*([^:]+):\s*(.+)$/i.exec(line)

    if (!match || Number(match[1]) !== end || Number(match[2]) <= end) {return null}
    items.push({ start: end, end: Number(match[2]), title: match[3], detail: match[4] })
    end = Number(match[2])
  }

  return items.length >= 2 && items.length <= 12 ? { title, objective, items, total: end } : null
}

export function AgendaPanel({ agenda }: { agenda: NonNullable<ReturnType<typeof parseTimedAgenda>> }) {
  return <section aria-label={agenda.title} className="kindra-agenda">
    <h3>{agenda.title}</h3>
    {agenda.objective && <p>{agenda.objective}</p>}
    <div aria-hidden="true" className="kindra-agenda-track">
      {agenda.items.map(item => <span key={item.start} style={{ flexGrow: item.end - item.start }} />)}
    </div>
    {agenda.items.map(item => <details key={item.start} open>
      <summary><time>{item.start}–{item.end} min</time><strong>{item.title}</strong></summary>
      <p>{item.detail}</p>
    </details>)}
  </section>
}
