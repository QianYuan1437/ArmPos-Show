import { defineConfig } from 'vite'

// Share only the repository's theory chapters and robot parameters with the site.
export default defineConfig({
  server: { fs: { allow: ['.', '../docs/theory', '../armpos/models'] } },
})
