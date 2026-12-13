/** The site's one polite status region. Each call announces its message once. */
export function useStatus() {
  const message = useState('announcement', () => '')

  async function announce(text: string) {
    message.value = ''
    await nextTick()
    message.value = text
  }

  return {
    message: readonly(message),
    announce,
  }
}
