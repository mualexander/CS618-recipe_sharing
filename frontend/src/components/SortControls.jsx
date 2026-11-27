import { SORT_OPTIONS } from '../lib/sorting.js'

// Two selects: what to sort by, and which end comes first. Choosing a new
// sort resets the order to that sort's natural default.
export function SortControls({ sort, order, onChange }) {
  const option = SORT_OPTIONS[sort]
  return (
    <div className="sort-controls">
      <select
        value={sort}
        onChange={(e) =>
          onChange({ sort: e.target.value, order: SORT_OPTIONS[e.target.value].defaultOrder })
        }
        aria-label="Sort by"
      >
        {Object.entries(SORT_OPTIONS).map(([value, o]) => (
          <option key={value} value={value}>
            {o.label}
          </option>
        ))}
      </select>
      <select
        value={order}
        onChange={(e) => onChange({ sort, order: e.target.value })}
        aria-label="Order"
      >
        {Object.entries(option.orders).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </div>
  )
}
