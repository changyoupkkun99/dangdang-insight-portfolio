// 일기 주인공 펫(돌아보기에서 고른 펫 → 앱 짝꿍 → 모찌)을 일기장 화면 곳곳에 내려 준다.
// WalkDiaryView가 provide하고, 묻기 · 하루 · 달력 쪽이 inject한다. 주는 쪽이 없으면(펫 정보 전) 모찌.
import { computed, inject } from 'vue'
import { MOCHI_HERO } from '../../lib/diary.js'

export const HERO_KEY = Symbol('diaryHero')

/** → computed { id, name, portrait } */
export function useHero() {
  return inject(HERO_KEY, computed(() => MOCHI_HERO))
}
