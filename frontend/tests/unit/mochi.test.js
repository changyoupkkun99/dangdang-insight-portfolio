import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import CoverPages from '../../src/components/diary/CoverPages.vue'
import DialogueBox from '../../src/components/diary/DialogueBox.vue'
import GrassLoader from '../../src/components/diary/GrassLoader.vue'
import HeroFace from '../../src/components/diary/HeroFace.vue'
import { MOCHI_EXPRESSIONS, MOCHI_PORTRAIT, expressionLabel, normalizeExpression } from '../../src/lib/mochi.js'

describe('모찌 그림과 표정 이름', () => {
  it('그림은 앱과 같은 64×64 PNG다', () => {
    const png = Buffer.from(MOCHI_PORTRAIT.replace('data:image/png;base64,', ''), 'base64')
    expect(png.subarray(1, 4).toString()).toBe('PNG')
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([64, 64])
  })

  it('표정은 6가지이고, 모르는 표정은 기본으로 바꾼다', () => {
    expect(MOCHI_EXPRESSIONS.map((e) => e.id)).toEqual(['neutral', 'happy', 'calm', 'sleepy', 'surprised', 'sad'])
    expect(new Set(MOCHI_EXPRESSIONS.map((e) => e.label)).size).toBe(6)
    for (const bad of ['angry', undefined, 'toString']) expect(normalizeExpression(bad)).toBe('neutral')
    expect(normalizeExpression('sad')).toBe('sad')
    expect(expressionLabel('happy')).toBe('신남')
  })
})

describe('펫 정보를 받기 전의 모찌', () => {
  it('첫 장 · 풀밭 달리기 · 얼굴 · 대화창이 모두 앱 그림을 쓴다', () => {
    const shown = [mount(CoverPages), mount(GrassLoader), mount(HeroFace), mount(DialogueBox, { props: { lines: ['안녕'] } })].map((w) => w.find('img').attributes())
    for (const a of shown) expect(a.src).toBe(MOCHI_PORTRAIT)
    expect(shown.map((a) => Number(a.width))).toEqual([256, 128, 64, 128]) // 64칸의 정수배
  })

  it('대화창의 기분은 초상화 바탕색과 읽어 주는 글로 보여 준다', async () => {
    const w = mount(DialogueBox, { props: { lines: ['안녕'], expression: 'happy' } })
    expect(w.find('.dlg__frame').classes()).toContain('mood--happy')
    expect(w.find('img').attributes('alt')).toBe('모찌, 신남')
    await w.setProps({ expression: 'party' }) // 모르는 표정
    expect(w.find('.dlg__frame').classes()).toContain('mood--neutral')
  })
})
