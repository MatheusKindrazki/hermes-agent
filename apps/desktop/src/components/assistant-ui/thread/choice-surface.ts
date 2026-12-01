// Older gateways can ask for a letter or number without emitting an A2UI block.
export function choiceSurface(text: string): string | undefined {
  if (text.length > 32768 || /(?:```|~~~)/.test(text)) {return}
  const lines = text.trim().split(/\r?\n/).map(line => line.trim().replace(/\*\*|__/g, '')).filter(Boolean)
  const question = lines.at(-1) ?? ''

  if (!/\?/.test(question) || !/\b(?:qual|prefere|escolh\w*|which|choose|prefer)\b/i.test(question)) {return}

  const options = lines.slice(0, -1).flatMap(line => {
    const match = /^(?:[-*] )?([A-H]|[1-8])[.)]\s+(.+)$/.exec(line)

    if (!match) {return []}
    const label = match[2].split(/:\s/)[0]

    return [{ key: match[1], label: label.length <= 72 ? label : match[1] }]
  })

  if (options.length < 2 || options.length > 8) {return}
  const sequence = options[0].key === 'A' ? 'ABCDEFGH' : '12345678'

  if (!options.every(({ key }, index) => key === sequence[index])) {return}

  const components = [
    { id: 'root', component: 'Row', children: options.map(({ key }) => 'pick-' + key) },
    ...options.flatMap(({ key, label }) => [
      { id: 'pick-' + key, component: 'Button', child: 'label-' + key,
        action: { event: { name: 'select_option', context: { option: key, label } } } },
      { id: 'label-' + key, component: 'Text', text: key === label ? key : key + '. ' + label }
    ])
  ]

  const createSurface = { surfaceId: 'reply-options', catalogId: 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json', components }

  return '```a2ui\n' + JSON.stringify([{ version: '1.0', createSurface }]) + '\n```'
}
