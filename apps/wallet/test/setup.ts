import { beforeEach, vi } from 'vitest'

// Node shares one Web Locks manager across a process. Model its shared, exclusive
// queue per test instead, including modules loaded independently to represent
// extension contexts.
beforeEach(() => {
  const queues = new Map<string, Promise<unknown>>()
  vi.stubGlobal('navigator', {
    locks: {
      request<T>(name: string, callback: () => T | Promise<T>): Promise<T> {
        const next = (queues.get(name) ?? Promise.resolve()).then(callback)
        queues.set(
          name,
          next.catch(() => {}),
        )
        return next
      },
    },
  })
})
