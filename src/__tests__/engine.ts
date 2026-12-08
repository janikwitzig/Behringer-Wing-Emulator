import { ENGINE_CHANNEL } from '../native-engine.ts'

export type NativeValue =
	{ type: 'i'; value: number } | { type: 'f'; value: number } | { type: 's'; value: string } | { type: 'click' }

export type EngineMessage =
	| { kind: 'value'; id: number; value: NativeValue }
	| { kind: 'definition'; definition: { id: number; name: string } }
	| { kind: 'end' }

export function escape(bytes: readonly number[]): number[] {
	return bytes.flatMap((b) => (b === 0xdf ? [0xdf, 0xde] : [b]))
}

const frame = (bytes: number[]): Buffer => Buffer.from([0xdf, 0xd0 + ENGINE_CHANNEL, ...escape(bytes)])

function hashToken(id: number): number[] {
	const bytes = Buffer.alloc(5)
	bytes[0] = 0xd7
	bytes.writeInt32BE(id, 1)
	return [...bytes]
}

function valueToken(value: NativeValue): number[] {
	switch (value.type) {
		case 'click':
			return [0xd8]
		case 'f': {
			const bytes = Buffer.alloc(5)
			bytes[0] = 0xd5
			bytes.writeFloatBE(value.value, 1)
			return [...bytes]
		}
		case 'i': {
			if (value.value >= 0 && value.value <= 0x3f) return [value.value]
			const bytes = Buffer.alloc(5)
			bytes[0] = 0xd4
			bytes.writeInt32BE(value.value, 1)
			return [...bytes]
		}
		case 's': {
			const text = [...Buffer.from(value.value, 'latin1')]
			if (text.length === 0) return [0xd0]
			if (text.length <= 64) return [0x80 + text.length - 1, ...text]
			return [0xd1, text.length - 1, ...text]
		}
	}
}

export const encodeNodeSet = (id: number, value: NativeValue): Buffer => frame([...hashToken(id), ...valueToken(value)])

export const encodeNodeRead = (id: number): Buffer => frame([...hashToken(id), 0xdc])

/** Reads engine-channel bytes as the test client hands them over: unframed and unescaped. A record cut off at the end is dropped. */
export function readEngine(bytes: Buffer): EngineMessage[] {
	const found: EngineMessage[] = []
	let node: number | undefined
	let i = 0
	const has = (n: number): boolean => i + n <= bytes.length
	const value = (arg: NativeValue, length: number): void => {
		if (node !== undefined) found.push({ kind: 'value', id: node, value: arg })
		i += length
	}
	while (i < bytes.length) {
		const b = bytes[i]
		if (b <= 0x3f) {
			value({ type: 'i', value: b }, 1)
		} else if (b >= 0x80 && b <= 0xbf) {
			const n = b - 0x7f
			if (!has(1 + n)) break
			value({ type: 's', value: bytes.toString('latin1', i + 1, i + 1 + n) }, 1 + n)
		} else if (b === 0xd0) {
			value({ type: 's', value: '' }, 1)
		} else if (b === 0xd1) {
			if (!has(2)) break
			const n = bytes[i + 1] + 1
			if (!has(2 + n)) break
			value({ type: 's', value: bytes.toString('latin1', i + 2, i + 2 + n) }, 2 + n)
		} else if (b === 0xd3) {
			if (!has(3)) break
			value({ type: 'i', value: bytes.readInt16BE(i + 1) }, 3)
		} else if (b === 0xd4) {
			if (!has(5)) break
			value({ type: 'i', value: bytes.readInt32BE(i + 1) }, 5)
		} else if (b === 0xd5) {
			if (!has(5)) break
			value({ type: 'f', value: bytes.readFloatBE(i + 1) }, 5)
		} else if (b === 0xd7) {
			if (!has(5)) break
			node = bytes.readInt32BE(i + 1)
			i += 5
		} else if (b === 0xde) {
			found.push({ kind: 'end' })
			i += 1
		} else if (b === 0xdf) {
			if (!has(3)) break
			let start = 3
			let length = bytes.readUInt16BE(i + 1)
			if (length === 0) {
				if (!has(7)) break
				length = bytes.readUInt32BE(i + 3)
				start = 7
			}
			if (!has(start + length)) break
			const body = bytes.subarray(i + start, i + start + length)
			const nameLength = body[10]
			found.push({
				kind: 'definition',
				definition: { id: body.readInt32BE(4), name: body.toString('latin1', 11, 11 + nameLength) },
			})
			i += start + length
		} else {
			throw new Error(`Unexpected engine token ${b.toString(16)} at ${i}`)
		}
	}
	return found
}
