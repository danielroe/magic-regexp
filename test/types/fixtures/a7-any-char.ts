import type { Input } from 'magic-regexp'
import { expectTypeOf } from 'expect-type'
import { anyChar, createRegExp, exactly } from 'magic-regexp'

declare const input: string

expectTypeOf(anyChar).toExtend<Input<'[\\s\\S]', [], [string], 'atom'>>()
expectTypeOf(anyChar).not.toBeAny()
expectTypeOf(anyChar.times.any()).toEqualTypeOf<Input<'[\\s\\S]*', [], [string], 'quantified'>>()
expectTypeOf(anyChar.optionally()).toEqualTypeOf<Input<'[\\s\\S]?', [], [string], 'quantified'>>()
expectTypeOf(exactly('<script>', anyChar.times.any().groupedAs('code'), '</script>')).toEqualTypeOf<
  Input<'<script>(?<code>[\\s\\S]*)<\\/script>', [['code', string]], ['<script>', string, '</script>'], 'other'>
>()

const script = createRegExp('<script>', anyChar.times.any().groupedAs('code'), '</script>')
expectTypeOf(input.match(script)!.groups).toEqualTypeOf<{ code: string }>()
