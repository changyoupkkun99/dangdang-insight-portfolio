import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import AskPages from '../../src/components/diary/AskPages.vue'

// 추천 질문은 lib/petAsk.js suggestionsFor가 내 일기에서 만든다. 여기서는 지어낸 목록.
const suggestions = ['제일 많이 걸은 날은?', '여행 간 날 알려 줘', '9월엔 얼마나 걸었어?']

describe('AskPages', () => {
  it('빈 칸에서 Tab을 누르면 예시 질문이 쳐진다(내 일기의 달을 쓴다)', async () => {
    const w = mount(AskPages, { props: { suggestions } })
    const input = w.find('.ask__in')
    expect(input.attributes('placeholder')).toContain('예: 9월엔 얼마나 걸었어?')
    await input.trigger('keydown', { key: 'Tab' })
    expect(input.element.value).toBe('9월엔 얼마나 걸었어?')
    // 그대로 묻기
    await w.find('form.ask').trigger('submit')
    expect(w.emitted('ask')[0]).toEqual(['9월엔 얼마나 걸었어?'])
  })

  it('글이 있거나 Shift+Tab · 한글 조합 중이면 Tab은 원래대로(칸을 바꾸지 않는다)', async () => {
    const w = mount(AskPages, { props: { suggestions } })
    const input = w.find('.ask__in')
    await input.setValue('부산')
    const typed = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true })
    input.element.dispatchEvent(typed)
    expect(typed.defaultPrevented).toBe(false)
    expect(input.element.value).toBe('부산')

    await input.setValue('')
    await input.trigger('keydown', { key: 'Tab', shiftKey: true })
    expect(input.element.value).toBe('')
    await input.trigger('keydown', { key: 'Tab', isComposing: true })
    expect(input.element.value).toBe('')
  })

  it('달 질문이 없으면 첫 추천 질문, 추천도 없으면 기본 질문', async () => {
    const a = mount(AskPages, { props: { suggestions: ['제일 많이 걸은 날은?', '여행 간 날 알려 줘'] } })
    await a.find('.ask__in').trigger('keydown', { key: 'Tab' })
    expect(a.find('.ask__in').element.value).toBe('제일 많이 걸은 날은?')
    const b = mount(AskPages)
    await b.find('.ask__in').trigger('keydown', { key: 'Tab' })
    expect(b.find('.ask__in').element.value).toBe('제일 많이 걸은 날은?')
  })

  it('추천 질문을 "나에 대해"와 "우리 일기에서"로 나눈다', async () => {
    const w = mount(AskPages, { props: { suggestions, about: ['내가 누구게?'] } })
    const [me, diary] = w.findAll('.sugs')
    expect(w.text()).toContain('나에 대해')
    expect(w.text()).toContain('우리 일기에서')
    expect(me.findAll('.sug').map((b) => b.text())).toEqual(['내가 누구게?'])
    expect(diary.findAll('.sug')).toHaveLength(3)
    await me.find('.sug').trigger('click')
    expect(w.emitted('ask')[0]).toEqual(['내가 누구게?'])
  })

  it('묶음마다 3개씩 보이고 "다른 질문 보기"로 바꾼다', async () => {
    const list = (n, name) => Array.from({ length: n }, (_, i) => `${name}${i + 1}?`)
    const w = mount(AskPages, { props: { suggestions: list(5, '일기'), about: list(4, '나') } })
    const shown = () => w.findAll('.sug').map((b) => b.text())
    expect(shown()).toEqual(['나1?', '나2?', '나3?', '일기1?', '일기2?', '일기3?'])
    await w.find('.other').trigger('click')
    expect(shown()).toEqual(['나4?', '나1?', '나2?', '일기4?', '일기5?', '일기1?'])
    await w.setProps({ suggestions: list(3, '일기'), about: list(2, '나') })
    expect(w.find('.other').exists()).toBe(false)
  })

  it('AI를 끄는 버튼은 없고, AI가 답할 때는 무엇을 보내는지 적는다', async () => {
    const w = mount(AskPages)
    expect(w.find('[role="switch"]').exists()).toBe(false)
    expect(w.text()).toContain('질문과 답은 이 브라우저 안에만 있어요')
    await w.setProps({ ai: true })
    expect(w.find('[role="switch"]').exists()).toBe(false)
    expect(w.text()).toContain('질문과 걸음 기록 요약을 AI로 보내요. 닉네임과 정확한 날짜는 보내지 않아요.')
    expect(w.text()).toContain('다녀온 곳과 걸은 거리는 보내지 않고')
    expect(w.text()).not.toContain('이 브라우저 밖으로 나가지 않아요')
    await w.setProps({ places: true })
    expect(w.text()).toContain('동의한 도시 이름과 걸은 거리도 함께 보내요')
  })

  it('답을 기다리는 동안은 묻지 못하고, 답 아래에 이어서 물을 질문을 보인다', async () => {
    const me = { id: 1, role: 'me', text: '안녕' }
    const w = mount(AskPages, { props: { suggestions, busy: true, messages: [me, { id: 2, role: 'pet', text: '생각하는 중', waiting: true, local: true }] } })
    await w.find('.ask__in').setValue('심심해')
    await w.find('form.ask').trigger('submit')
    await w.find('.sug').trigger('click')
    expect(w.emitted('ask')).toBeUndefined()
    expect(w.find('.msg--pet').text()).toBe('생각하는 중')
    await w.setProps({ busy: false, next: ['다음은?'], messages: [me, { id: 2, role: 'pet', text: '안녕!', from: 'ai', local: true, evidence: [] }] })
    expect(w.find('.msg--pet').text()).toContain('AI가 내 기록을 보고 답했어요')
    await w.find('.next').trigger('click')
    expect(w.emitted('ask')).toEqual([['다음은?']])
  })

  it('질문 쓰는 칸은 주고받은 말 바로 아래에 있고, 근거 쪽지는 왼쪽 쪽에 쌓인다', () => {
    const w = mount(AskPages, { props: { suggestions, messages: [{ id: 1, role: 'me', text: '안녕' }, { id: 2, role: 'pet', text: '10월 3일이야!', evidence: [{ date: '2026-10-03', label: '10월 3일', note: '9,000걸음' }] }] } })
    const [left, right] = w.findAll('.leaf')
    expect(right.find('.chat').element.lastElementChild).toBe(w.find('form.ask').element)
    expect(right.find('[role="log"]').element.nextElementSibling).toBe(w.find('form.ask').element)
    expect(left.find('.pnote').text()).toContain('10월 3일')
    expect(right.find('.pnote').exists()).toBe(false)
  })

  it('물어보면 대화를 끝까지 올리고, 답이 대화창보다 길면 답의 첫 줄에 맞춘다', async () => {
    const me = { id: 1, role: 'me', text: '안녕' }
    const wait = { id: 2, role: 'pet', text: '생각하는 중', waiting: true, local: true }
    const w = mount(AskPages, { props: { suggestions } })
    const box = w.find('.log').element
    box.scrollTo = vi.fn()
    const show = (w.find('.chat').element.scrollIntoView = vi.fn())
    const size = (scroll, top) => {
      Object.defineProperty(box, 'scrollHeight', { configurable: true, value: scroll })
      Object.defineProperty(box, 'clientHeight', { configurable: true, value: 400 })
      vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockReturnValue(top)
    }
    size(900, 800)
    await w.find('.sug').trigger('click')
    await w.setProps({ busy: true, messages: [me, wait] })
    await flushPromises()
    expect(box.scrollTo).toHaveBeenLastCalledWith({ top: 500, behavior: 'smooth' })
    // 답이 오면 위쪽 펫 칸이 길어질 수 있어 대화창을 한 번 더 화면에 맞춘다
    const before = show.mock.calls.length
    size(1600, 1000)
    await w.setProps({ busy: false, messages: [me, { id: 2, role: 'pet', text: '아주 긴 답', evidence: [] }] })
    await flushPromises()
    expect(box.scrollTo).toHaveBeenLastCalledWith({ top: 984, behavior: 'smooth' })
    expect(show.mock.calls.length).toBe(before + 1)
    // 물어보지 않았는데 이어서 물을 질문만 바뀌면 화면은 옮기지 않는다
    await w.setProps({ next: ['다음은?'] })
    await flushPromises()
    expect(show.mock.calls.length).toBe(before + 1)
    vi.restoreAllMocks()
  })

  it('통계 답에는 쪽지를 붙이고(숫자 칸 · 비교 막대), 근거가 없다는 말은 모르는 답에만 붙인다', () => {
    const w = mount(AskPages, {
      props: {
        messages: [
          { id: 1, role: 'pet', text: '하루 평균 6,900걸음이야.', evidence: [], stat: true, local: true, note: { caption: '최근 4주', tiles: [{ label: '하루 평균', value: '6,900걸음' }] } },
          { id: 2, role: 'pet', text: '또래보다 더 걸어.', evidence: [], stat: true, local: true, note: { caption: '하루 평균', unit: '걸음', bars: [{ label: '나', value: 8000, on: true }, { label: '또래 평균', value: 4000 }] } },
          { id: 3, role: 'pet', text: '모르겠어.', evidence: [] },
        ],
      },
    })
    const [tiles, bars, unknown] = w.findAll('.msg--pet')
    expect(tiles.text()).toContain('내 통계에서 찾았어요, 최근 4주')
    expect(tiles.text()).not.toContain('근거')
    expect(bars.findAll('.snote__track span').map((b) => b.attributes('style'))).toEqual(['width: 100%;', 'width: 50%;'])
    expect(bars.text()).toContain('8,000걸음')
    expect(unknown.text()).toContain('근거 날짜 없음')
  })
})
