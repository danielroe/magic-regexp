export const playPanels = ['strings', 'explanation', 'diagram'] as const
export type PlayPanel = typeof playPanels[number]
export type Direction = 'left' | 'right' | 'up' | 'down'

export interface PlayArrangement {
  rows: PlayPanel[][]
  collapsed: PlayPanel[]
}

const storageKey = 'regexp.dev:play-layout'

function initial(): PlayArrangement {
  return {
    rows: [
      ['strings', 'explanation'],
      ['diagram'],
    ],
    collapsed: [],
  }
}

function isArrangement(value: unknown): value is PlayArrangement {
  if (!value || typeof value !== 'object')
    return false
  const { rows, collapsed } = value as Partial<PlayArrangement>
  if (!Array.isArray(rows) || !Array.isArray(collapsed))
    return false
  const flat = rows.flat()
  return rows.every(row => Array.isArray(row) && row.length > 0)
    && flat.length === playPanels.length
    && playPanels.every(panel => flat.includes(panel))
    && collapsed.every(panel => playPanels.includes(panel))
}

/** Where each `/play` panel sits and whether it is collapsed, saved on the device. */
export function usePlayLayout() {
  const arrangement = ref<PlayArrangement>(initial())

  onMounted(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
      if (isArrangement(saved))
        arrangement.value = saved
    }
    catch {}
  })

  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(arrangement.value))
    }
    catch {}
  }

  function locate(panel: PlayPanel): [row: number, column: number] {
    const row = arrangement.value.rows.findIndex(cells => cells.includes(panel))
    return [
      row,
      arrangement.value.rows[row]!.indexOf(panel),
    ]
  }

  function moves(panel: PlayPanel): Direction[] {
    const [row, column] = locate(panel)
    const cells = arrangement.value.rows[row]!
    const alone = cells.length === 1
    const directions: Direction[] = []
    if (column > 0)
      directions.push('left')
    if (column < cells.length - 1)
      directions.push('right')
    if (row > 0 || !alone)
      directions.push('up')
    if (row < arrangement.value.rows.length - 1 || !alone)
      directions.push('down')
    return directions
  }

  function move(panel: PlayPanel, direction: Direction) {
    if (!moves(panel).includes(direction))
      return
    const rows = arrangement.value.rows.map(cells => [...cells])
    const [row, column] = locate(panel)
    const cells = rows[row]!
    if (direction === 'left' || direction === 'right') {
      const target = column + (direction === 'left'
        ? -1
        : 1)
      cells[column] = cells[target]!
      cells[target] = panel
    }
    else {
      cells.splice(column, 1)
      const target = row + (direction === 'up'
        ? -1
        : 1)
      if (target < 0)
        rows.unshift([panel])
      else if (target >= rows.length)
        rows.push([panel])
      else
        rows[target]!.push(panel)
    }
    arrangement.value = {
      ...arrangement.value,
      rows: rows.filter(cells => cells.length),
    }
    save()
  }

  function toggle(panel: PlayPanel) {
    const collapsed = arrangement.value.collapsed.includes(panel)
      ? arrangement.value.collapsed.filter(item => item !== panel)
      : [...arrangement.value.collapsed, panel]
    arrangement.value = { ...arrangement.value, collapsed }
    save()
  }

  return {
    arrangement: readonly(arrangement),
    moves,
    move,
    toggle,
  }
}
