import { copyFileSync } from 'node:fs'

for (const file of ['wing-definitions.jsonl', 'wing-native-3.1.1.jsonl', 'overlay.json']) {
	copyFileSync(`schema/${file}`, `dist/schema/${file}`)
}
