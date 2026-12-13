export type Theme = 'light' | 'dark'

const storageKey = 'regexp.dev:theme'

/** Light unless the visitor has chosen dark on this device. The choice is applied before paint by a head script. */
export function useTheme() {
  const theme = useState<Theme>('theme', () => 'light')

  function sync() {
    theme.value = document.documentElement.dataset.theme === 'dark'
      ? 'dark'
      : 'light'
  }

  function set(next: Theme) {
    theme.value = next
    if (next === 'dark')
      document.documentElement.dataset.theme = 'dark'
    else
      delete document.documentElement.dataset.theme
    try {
      localStorage.setItem(storageKey, next)
    }
    catch {}
  }

  return {
    theme: readonly(theme),
    sync,
    set,
  }
}
