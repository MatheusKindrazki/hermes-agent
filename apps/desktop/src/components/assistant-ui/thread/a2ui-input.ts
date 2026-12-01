export function parseReply(text: string, catalogId: string) {
  const source = text.trim()
  if (source.length > 32_768 || !source.startsWith('```a2ui\n') || !source.endsWith('\n```')) throw Error('Invalid A2UI fence')
  const messages = JSON.parse(source.slice(8, -4))
  if (!Array.isArray(messages) || messages.length !== 1) throw Error('Expected one surface')
  const envelope = messages[0]
  const surface = envelope?.createSurface
  const allowed = new Set(['Card', 'Row', 'Column', 'Text', 'Button', 'ChoicePicker', 'TextField'])
  if (envelope.version !== '1.0' || Object.keys(envelope).length !== 2 ||
      !surface || surface.catalogId !== catalogId ||
      !Array.isArray(surface.components) || surface.components.length === 0 || surface.components.length > 80 ||
      !surface.components.every((c: { component: string }) => allowed.has(c.component))) {
    throw Error('Unsupported A2UI surface')
  }
  return messages
}
