// A bounded subset of the Google A2UI 1.0 basic catalog for inline chat.
// A binding is this desktop's {"@path": "/a/b"} or the spec's {"path": "/a/b"} and
// {"literalString" | "literalNumber" | "literalBoolean": …}; a path may descend into nested data.
export interface Binding {
  '@path'?: string
  path?: string
  literalString?: string
  literalNumber?: number
  literalBoolean?: boolean
}
// A model may write a number or a boolean where the catalog says string (an offset, a flag), or a
// shape the catalog does not define: the surface must not fall back to source over one value.
export type Scalar = string | number | boolean
export type Value = Scalar | Binding
export interface NodeSpec {
  id: string
  component: string
  children?: string[]
  child?: string
  text?: Value
  label?: Value
  value?: Binding
  action?: { event: { name: string; context?: Record<string, Value> } }
}
export interface Surface {
  surfaceId: string
  components: NodeSpec[]
  dataModel?: Record<string, unknown>
}
/** The `action` of the reply envelope a button click produces. */
export interface SurfaceAction {
  name: string
  surfaceId: string
  sourceComponentId: string
  timestamp: string
  context: Record<string, string>
}

const PATH = /^\/[\w-]+(?:\/[\w-]+)*$/

/** `submit` receives the action and the clicked button's text (the label a reply is shown under). */
export function renderSurface(
  surface: Surface,
  submit: (action: SurfaceAction, buttonLabel: string) => void,
  onEdit?: (field: string, value: string) => void
): HTMLElement {
  const nodes = new Map(surface.components.map(node => [node.id, node]))
  const visited = new Set<string>()
  // The data model flattens to one key per scalar, "a/b" for nested data, so any path reads directly.
  const model = new Map<string, Scalar>()

  const flatten = (value: unknown, prefix: string) => {
    if (value !== null && typeof value === 'object') {
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {flatten(v, prefix ? `${prefix}/${k}` : k)}
    } else if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {model.set(prefix, value)}
  }

  flatten(surface.dataModel ?? {}, '')

  function pathOf(binding?: Binding) {
    const path = binding?.['@path'] ?? binding?.path

    return typeof path === 'string' && PATH.test(path) ? path.slice(1) : undefined
  }

  function read(value?: Value): string {
    if (value === undefined || value === null) {return ''}

    if (typeof value !== 'object') {return String(value)}
    const path = pathOf(value)

    // A binding to a key the data model forgot reads as empty: the field or button still works.
    if (path !== undefined) {return String(model.get(path) ?? '')}
    const literal = value.literalString ?? value.literalNumber ?? value.literalBoolean

    return literal === undefined ? '' : String(literal)
  }

  function build(id?: string): HTMLElement {
    const node = id && nodes.get(id)

    if (!node || visited.has(node.id)) {throw Error('Invalid component tree')}
    visited.add(node.id)

    switch (node.component) {
      case 'Text': {
        const span = document.createElement('span')
        span.textContent = read(node.text)

        return span
      }

      case 'Card':

      case 'Column':
      case 'Row': {
        const group = document.createElement(node.component === 'Card' ? 'article' : 'div')
        group.className = { Card: 'rounded-lg border p-4', Column: 'flex flex-col gap-3', Row: 'flex min-w-0 flex-wrap items-end gap-3 [&>article]:min-w-0 [&>article]:flex-[1_1_16rem] [&>label]:min-w-0 [&>label]:flex-[1_1_14rem]' }[node.component]

        for (const child of node.component === 'Card' ? [node.child] : node.children ?? []) {group.append(build(child))}

        return group
      }

      case 'TextField': {
        const label = document.createElement('label')
        label.textContent = read(node.label)
        const input = document.createElement('input')
        input.className = 'block w-full rounded border bg-transparent p-2'
        // A field the model forgot to bind, or bound to something unreadable, edits a key of its own.
        const field = pathOf(node.value) ?? node.id
        input.value = node.value ? read(node.value) : String(model.get(field) ?? '')

        if (!model.has(field)) {model.set(field, input.value)}

        input.oninput = () => {
          model.set(field, input.value)
          onEdit?.(field, input.value)
        }

        label.append(input)

        return label
      }

      case 'Button': {
        const event = node.action?.event

        if (!event || typeof event.name !== 'string') {throw Error('Unsupported action')}
        const button = document.createElement('button')
        button.type = 'button'
        button.className = 'rounded border px-3 py-1.5 cursor-pointer'
        button.append(build(node.child))
        const context = Object.entries(event.context ?? {})
        button.onclick = () => submit({ name: event.name, surfaceId: surface.surfaceId, sourceComponentId: node.id,
          timestamp: new Date().toISOString(), context: Object.fromEntries(context.map(([k,v]) => [k, read(v)])) }, button.textContent ?? '')

        return button
      }

      default: throw Error('Unsupported component')
    }
  }

  if (!surface.surfaceId || nodes.size !== surface.components.length) {throw Error('Invalid surface')}

  return build('root')
}
