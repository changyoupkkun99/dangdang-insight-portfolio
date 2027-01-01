"""AI 채팅(F1308): 질문 하나를 받아 답을 고르는 차례.

1. 닉네임으로 묻는 말 → 비슷한 정도(%)를 규칙으로 답한다(mate.py). 닉네임이 든 말은 검색 서버에도 AI에도 보내지 않는다.
2. 정해 둔 말로 답하는 질문(안전 · 인사, fixed.py)
3. 규칙이 조건을 읽고(query.py) 검색 서버가 맞는 날을 고르고 계산한다(answers.py).
4. AI가 기록 전체와 3의 답을 보고 말로 답한다(chat_ai.py). AI를 못 쓰면(키 없음 · 예산 · 한도 · 실패) 3의 답을 그대로 준다.

대화는 서버에 두지 않는다. 화면이 앞에서 주고받은 말(history)을 함께 보내면 그것으로 이어 묻는 말을 알아듣는다.
"""
from __future__ import annotations

from ..errors import NotFound, SearchUnavailable
from . import ai, answers, buddy, chat_ai, fixed, mate, search, stats
from .query import converse, groups


def reply(user, question: str, history: list[tuple[str, str]]) -> dict:
    """history: 앞에서 주고받은 (질문, 답). 답은 빈 글자일 수 있다."""
    key, today, asked = user.user_key, stats.kst_today(), question.rstrip("?!. ")

    def by_rule(said: dict, retrieval: str = "postgres") -> dict:
        return {"question": question, "source": "rule", "answer": said["text"], "facts": said.get("facts"), "sources": [], "total": 0,
                "retrieval": retrieval, "note": None, "understood": [], "conditions": [], "followed": False,
                "suggestions": answers.nexts(None, 0, [], today, asked)}

    talk = mate.talk_names([*(q for q, _ in history), question], today)
    named = isinstance(talk.names, list) and bool(talk.names)
    kind = None if named else fixed.kind_of(question)
    if kind:
        return by_rule({"text": fixed.TEXTS[kind]})
    partner = mate.partner(question)  # '모찌랑 얼마나 걸었어?'
    if partner and not named:
        said = answers.partner_reply(buddy.favorite_buddies(user.uid, key, user.id_token), partner)
        return by_rule(said, "firestore")
    if talk.names is not None:
        return by_rule(mate.reply({"state": talk.names} if talk.names == mate.PRIVATE else stats.compare(key, talk.names), talk.why))
    plan, followed = converse([*talk.kept, question], today)
    if plan.kind == "buddy":  # 함께 걸은 캐릭터는 앱의 본인 기록에서 읽는다
        return by_rule(answers.buddy_reply(buddy.favorite_buddies(user.uid, key, user.id_token)), "firestore")

    rows = stats.day_rows(key)
    ov = stats.overview(key)
    if not ov.get("has_data") or not rows:
        raise NotFound("답할 걸음 기록이 아직 없어요.")
    plain = [history[i] for i in talk.plain if fixed.kind_of(history[i][0]) is None]
    hidden = talk.doubt or bool(mate.nicknames_in(question, stats.nicknames(question)))
    if hidden:
        plan.rest = ""  # 닉네임일 수 있는 낱말은 검색 서버에도 보내지 않고 되묻지도 않는다
    if plan.unsupported:
        matched, retrieval = [], None
    else:
        try:  # 조건에 맞는 날은 검색 서버가 고른다
            matched, retrieval = search.find_days(key, plan), "elasticsearch"
        except SearchUnavailable:  # 멈췄으면 DB에서 같은 조건으로 고른다
            matched, retrieval = [r for r in rows if plan.matches(r)], "postgres"
    computed = answers.answer(plan, matched, rows, ov)
    total = (computed or {}).get("total") or 0

    note, said = None, None
    if not hidden and ai.why_not_ai(key) is None:
        if ai.chat_left(key):
            ai.purge_old()
            plain = [(q, a) for q, a in plain if not mate.nicknames_in(f"{q} {a}", stats.nicknames(f"{q} {a}"))]
            said = chat_ai.answer(key, question, plain, rows, ov, computed, plan.labels, plan.rest)
            note = None if said else "AI 응답을 받지 못해 기록으로만 답했어요."
        else:
            note = "오늘 AI 답변을 모두 써서 기록으로만 답했어요."
    fits = said["fits"] if said else bool(computed)
    out = {
        "question": question, "retrieval": retrieval, "note": note, "understood": plan.labels if fits else [], "conditions": groups(plan) if fits else [],
        "followed": followed and fits, "total": total if fits else len(said["sources"]) if said else 0,
        "suggestions": (said or {}).get("next") or answers.nexts(plan if fits else None, total, rows, today, asked),
    }
    if said:
        return {**out, "source": "rule" if said["refused"] else "ai", "answer": said["answer"], "facts": said["facts"],
                "sources": said["sources"] or (computed["sources"][:5] if fits else [])}
    if not computed:
        return {**out, "source": "rule", "answer": "아직 그 질문은 알아듣지 못했어요. 이렇게 물어보면 답할 수 있어요.", "facts": None, "sources": []}
    if plan.kind and plan.rest and not note:
        out["note"] = f"'{plan.rest}'은(는) 알아듣지 못해 빼고 답했어요."
    return {**out, "source": "rule", "answer": computed["text"], "facts": computed["facts"], "sources": computed["sources"][:5]}
