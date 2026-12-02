// A bounded subset of the Google A2UI 1.0 basic catalog for inline chat.
export interface Binding { '@path': string }
// A model may write a number or a boolean where the catalog says string (an offset, a flag): the
// surface must not fall back to source over that. Scalars read as their text; objects must bind.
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
  dataModel?: Record<string, string>
}
/** The `action` of the reply envelope a button click produces. */
export interface SurfaceAction {
  name: string
  surfaceId: string
  sourceComponentId: string
  timestamp: string
  context: Record<string, string>
}

/** `submit` receives the action and the clicked button's text (the label a reply is shown under). */
export function renderSurface(
  surface: Surface,
  submit: (action: SurfaceAction, buttonLabel: string) => void,
  onEdit?: (field: string, value: string) => void
): HTMLElement {
  const nodes = new Map(surface.components.map(node => [node.id, node]))
  const visited = new Set<string>()
  const model = new Map(Object.entries(surface.dataModel ?? {}))

  function key(binding?: Binding) {
    const path = binding?.['@path']

    if (typeof path !== 'string' || !/^\/[\w-]+$/.test(path)) {throw Error('Unsupported binding')}

    return path.slice(1)
  }

  function read(value?: Value) {
    // A binding to a key the data model forgot reads as empty: the field or button still works.
    const result = typeof value === 'object' && value !== null ? (model.get(key(value)) ?? '') : value

    if (typeof result === 'number' || typeof result === 'boolean') {return String(result)}

    if (typeof result !== 'string') {throw Error('Expected text')}

    return result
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
        // A field the model forgot to bind still edits a key of its own, named after the field.
        const field = node.value ? key(node.value) : node.id
        input.value = read(node.value ?? { '@path': '/' + field })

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

        for (const [, value] of context) {read(value)}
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
