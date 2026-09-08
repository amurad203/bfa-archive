import { useState, type ReactNode } from 'react'

export interface TabItem {
  id: string
  label: string
  render: () => ReactNode // lazy: only the active panel is rendered
}

export function Tabs({ items }: { items: TabItem[] }) {
  const [active, setActive] = useState(items[0]?.id)
  const current = items.find((t) => t.id === active) ?? items[0]

  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-1 overflow-x-auto border-b border-zinc-200">
        {items.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActive(t.id)}
            className={`min-h-11 whitespace-nowrap border-b-2 px-4 text-sm font-medium transition-colors ${
              t.id === current?.id
                ? 'border-brand-600 text-brand-700'
                : 'border-transparent text-zinc-500 hover:text-zinc-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div>{current?.render()}</div>
    </div>
  )
}
