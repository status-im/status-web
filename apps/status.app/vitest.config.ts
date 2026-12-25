import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const fromRoot = (path: string) => fileURLToPath(new URL(path, import.meta.url))

/** Mirrors `paths` in `tsconfig.json`, most specific first. */
export default defineConfig({
  resolve: {
    alias: [
      {
        find: /^~components\//,
        replacement: fromRoot('./src/app/_components/'),
      },
      { find: /^~hooks\//, replacement: fromRoot('./src/app/_hooks/') },
      { find: /^~website\//, replacement: fromRoot('./src/app/(website)/') },
      { find: /^~sharing\//, replacement: fromRoot('./src/app/(sharing)/') },
      { find: /^~server\//, replacement: fromRoot('./src/server/') },
      { find: /^~app\//, replacement: fromRoot('./src/app/') },
      { find: /^~public\//, replacement: fromRoot('./public/') },
      {
        find: /^~content\/metadata\//,
        replacement: fromRoot('./.contentlayer/'),
      },
      {
        find: /^~content$/,
        replacement: fromRoot('./.contentlayer/generated'),
      },
      { find: /^~\//, replacement: fromRoot('./src/') },
    ],
  },
})
