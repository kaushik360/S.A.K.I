import type { ChatMessage, MemoryItem, MemoryStats } from '../types/chat'

/**
 * Download the current conversation + long-term memories as a JSON file.
 * Everything happens in the browser: the file is built here and saved
 * through a temporary link, nothing is uploaded anywhere.
 */
export function exportData(messages: ChatMessage[], memories: MemoryItem[], stats: MemoryStats | null) {
  const data = {
    exported_at: new Date().toISOString(),
    conversation: messages
      .filter(m => m.role === 'user' || m.role === 'assistant')
      .map(m => ({ role: m.role, text: m.text })),
    memory_stats: stats,
    memories,
  }
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')
  const link = document.createElement('a')
  link.href = url
  link.download = `saki-export-${stamp}.json`
  link.click()
  // Free the memory once the browser has started the download.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
