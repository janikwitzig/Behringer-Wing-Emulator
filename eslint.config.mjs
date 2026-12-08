import { generateEslintConfig } from '@companion-module/tools/eslint/config.mjs'

const baseConfig = await generateEslintConfig({
	enableTypescript: true,
})

export default [
	...baseConfig,
	{
		// Maps sources to their tsc output, which the bin and exports in package.json point at
		settings: {
			n: { convertPath: { '**/*.ts': ['^(.+)\\.ts$', 'dist/$1.js'] } },
		},
	},
	{
		// Test-only dependencies are not part of the published package
		files: ['**/__tests__/**/*', 'vitest.config.mjs'],
		rules: {
			'n/no-unpublished-import': 'off',
		},
	},
]
