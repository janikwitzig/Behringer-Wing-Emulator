import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
	test: {
		// Agent worktrees under .claude are full copies of the repository, so their tests would run alongside these.
		exclude: [...configDefaults.exclude, '.claude/**', 'dist/**'],
	},
})
