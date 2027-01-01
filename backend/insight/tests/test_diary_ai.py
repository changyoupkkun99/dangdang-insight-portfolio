"""산책 일기 AI: 부르는 순서(GMS → Claude → 규칙), 키와 주소, 숫자 확인, scope, 이름표, 일기 글.

AI는 모두 가짜다. 주소·머리글·기다리는 시간은 이 컴퓨터 안에 띄운 가짜 서버 두 대로 본다. 기록과 이름은 모두 지어낸 값이다.
"""
import json
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest import mock

from django.conf import settings
from django.core.cache import cache
from django.test import SimpleTestCase, override_settings

from insight.errors import BadRequest
from insight.services import ai, diary_ai
from insight.services.diary_numbers import amounts, made_up

NOTES = [
    {"id": "total", "text": "모두 40일 동안 300,000걸음"},
    {"id": "most-1", "text": "많이 걸은 날 1위: {d1}, 15,200걸음"},
    {"id": "most-2", "text": "많이 걸은 날 2위: {d2}, 14,100걸음"},
    {"id": "hour", "text": "가장 많이 걷는 시간은 저녁 7시"},
    {"id": "peer", "text": "또래 41명 중 상위 16%"},
]
GOOD = {"answer": "{d1}이 최고였어! 15,200걸음이나 걸었거든.", "expression": "happy", "sources": ["d1"], "used": ["most-1"], "next": ["다음은?"]}


class FakeServer:
    """요청을 받아 적고, 정한 대로 답하는 이 컴퓨터 안의 서버"""

    def __init__(self):
        self.seen, self.status, self.body, self.wait, self.headers = [], 200, GOOD, 0, {}
        fake = self

        class Handler(BaseHTTPRequestHandler):
            def do_POST(self):
                sent = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                fake.seen.append({"path": self.path, "headers": {k.lower(): v for k, v in self.headers.items()}, "body": sent})
                time.sleep(fake.wait)
                if fake.status == 200:
                    out = {"id": "m", "type": "message", "role": "assistant", "model": sent["model"], "stop_reason": "end_turn", "stop_sequence": None,
                           "content": [{"type": "text", "text": json.dumps(fake.body)}], "usage": {"input_tokens": 100, "output_tokens": 20}}
                else:
                    out = {"type": "error", "error": {"type": "error", "message": fake.body}}
                data = json.dumps(out).encode()
                try:
                    self.send_response(fake.status)
                    for k, v in {"Content-Type": "application/json", "Content-Length": str(len(data)), **fake.headers}.items():
                        self.send_header(k, v)
                    self.end_headers()
                    self.wfile.write(data)
                except OSError:  # 기다리다 먼저 끊은 요청
                    pass

            def log_message(self, *args):
                pass

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.server.daemon_threads = True
        self.url = f"http://127.0.0.1:{self.server.server_port}"
        threading.Thread(target=self.server.serve_forever, kwargs={"poll_interval": 0.01}, daemon=True).start()

    def fail(self, status, message="no", **headers):
        self.status, self.body, self.headers = status, message, headers

    def close(self):
        self.server.shutdown()
        self.server.server_close()


class ProviderOrderTest(SimpleTestCase):
    """GMS → Claude API → 규칙 답. 진짜 SDK로 가짜 서버 두 대를 부른다."""

    def setUp(self):
        cache.clear()
        self.gms, self.claude = FakeServer(), FakeServer()
        self.addCleanup(self.gms.close)
        self.addCleanup(self.claude.close)
        self.enterContext(override_settings(DIARY_AI_ENABLED=True, GMS_API_KEY="gms-key", GMS_BASE_URL=self.gms.url + "/gms", ANTHROPIC_API_KEY="claude-key",
                                            DIARY_AI_MODEL="diary-model", AI_MODEL="claude-model",
                                            DIARY_AI_GMS_TIMEOUT_SECONDS=5, DIARY_AI_TIMEOUT_SECONDS=10))
        self.enterContext(mock.patch.object(diary_ai, "CLAUDE_BASE_URL", self.claude.url))
        self.enterContext(mock.patch.dict(diary_ai._clients, clear=True))
        # 환경변수에 다른 키·주소가 있어도 섞이지 않는다
        self.enterContext(mock.patch.dict("os.environ", {"ANTHROPIC_API_KEY": "env-key", "ANTHROPIC_AUTH_TOKEN": "env-token",
                                                         "ANTHROPIC_BASE_URL": "http://127.0.0.1:9"}))
        self.enterContext(mock.patch.object(diary_ai, "_user_calls", return_value=0))
        self.enterContext(mock.patch.object(diary_ai, "_server_usage", return_value=(0.0, 0)))
        self.usage = self.enterContext(mock.patch.object(diary_ai, "_record_usage"))
        self.count = self.enterContext(mock.patch.object(diary_ai, "_count_user"))

    def ask(self, **more):
        req = diary_ai.clean_ask({"scope": "app", "question": "제일 많이 걸은 날은?", "notes": NOTES, **more})
        with self.assertLogs("insight", level="WARNING") as logs:
            diary_ai.logger.warning("-")
            out = diary_ai.ask("user-key", req)
        self.logs = "\n".join(logs.output)
        return out

    def test_gms_answers_first_and_claude_is_not_called(self):
        out = self.ask()
        self.assertEqual((out["source"], out["answer"], out["used"], out["note"]), ("ai", GOOD["answer"], ["most-1"], None))
        self.assertEqual((len(self.gms.seen), len(self.claude.seen)), (1, 0))
        sent = self.gms.seen[0]
        self.assertTrue(sent["path"].startswith("/gms/v1/messages"))
        self.assertEqual(sent["body"]["model"], "diary-model")
        self.assertEqual(sent["headers"]["x-api-key"], "gms-key")
        self.assertNotIn("authorization", sent["headers"])
        self.assertNotRegex(str(sent), "claude-key|env-key|env-token|user-key")
        self.assertEqual(self.usage.call_args.args, ("diary_ask", "diary-model", 100, 20, True))
        self.count.assert_called_once()

    def test_any_gms_failure_goes_to_claude_and_counts_once(self):
        for status in (400, 404, 500, 503, 529):
            with self.subTest(status):
                self.gms.seen.clear()
                self.claude.seen.clear()
                self.count.reset_mock()
                self.gms.fail(status)
                out = self.ask()
                self.assertEqual(out["source"], "ai")
                self.assertEqual((len(self.gms.seen), len(self.claude.seen)), (1, 1))
                self.count.assert_called_once()  # GMS에서 Claude로 넘어가도 한 번
        sent = self.claude.seen[0]
        self.assertEqual((sent["headers"]["x-api-key"], sent["body"]["model"]), ("claude-key", "claude-model"))
        self.assertNotRegex(str(sent), "gms-key|env-key|env-token|user-key")

    def test_odd_gms_answers_go_to_claude(self):
        self.gms.body = ["모양이 다른 답"]
        self.assertEqual(self.ask()["source"], "ai")
        self.assertEqual(len(self.claude.seen), 1)

    def test_out_of_credit_or_auth_skips_gms_for_ten_minutes(self):
        for status, message in ((429, "slow down"), (401, "bad key"), (402, "pay"), (403, "no"), (400, "Your credit balance is too low"), (500, "크레딧이 부족합니다")):
            with self.subTest(status=status, message=message):
                cache.clear()
                self.gms.seen.clear()
                self.gms.fail(status, message)
                with mock.patch.object(diary_ai.cache, "set", wraps=cache.set) as put:
                    self.assertEqual(self.ask()["source"], "ai")
                self.assertEqual(put.call_args.args[2], 600)
                self.assertEqual(self.ask()["source"], "ai")
                self.assertEqual(len(self.gms.seen), 1)  # 두 번째는 GMS를 부르지 않는다
        cache.delete(diary_ai.GMS_SKIP_KEY)  # 10분이 지나면 다시 GMS부터
        self.gms.status, self.gms.body = 200, GOOD
        self.claude.seen.clear()
        self.assertEqual(self.ask()["source"], "ai")
        self.assertEqual(len(self.claude.seen), 0)

    def test_other_failures_do_not_skip_gms(self):
        self.gms.fail(500, "internal")
        self.ask()
        self.ask()
        self.assertEqual(len(self.gms.seen), 2)

    def test_both_failing_gives_the_rule_answer(self):
        self.gms.fail(500)
        self.claude.fail(500)
        out = self.ask()
        self.assertEqual((out["source"], out["answer"], out["used"], out["next"]), ("rule", None, [], []))
        self.assertTrue(out["note"])
        self.count.assert_called_once()

    @override_settings(DIARY_AI_GMS_TIMEOUT_SECONDS=0.25, DIARY_AI_TIMEOUT_SECONDS=0.6)
    def test_slow_gms_is_cut_and_total_time_is_bounded(self):
        self.gms.wait = 1.5
        self.assertEqual(self.ask()["source"], "ai")  # 늦으면 Claude가 답한다
        self.claude.wait = 1.5
        start = time.monotonic()
        self.assertEqual(self.ask()["source"], "rule")
        self.assertLess(time.monotonic() - start, 1.2)
        self.assertIn("timeout", self.logs)

    @override_settings(DIARY_AI_GMS_TIMEOUT_SECONDS=0.1, DIARY_AI_TIMEOUT_SECONDS=0.2,
                       DIARY_AI_WRITE_GMS_TIMEOUT_SECONDS=0.6, DIARY_AI_WRITE_TIMEOUT_SECONDS=1.0)
    def test_diary_writing_waits_longer_than_questions(self):
        self.gms.wait = self.claude.wait = 0.35
        self.assertEqual(self.ask()["source"], "rule")
        self.gms.body = {"items": [{"id": "w1", "talk": ["안녕!"], "diary": [], "note": "정말 잘했어!"}]}
        req = {"scope": "app", "items": [{"id": "w1", "kind": "award", "speaker": "하루", "draft": ["잘했어!"], "notes": [{"id": "award", "text": "첫 산책상"}]}]}
        self.gms.seen.clear()
        self.assertEqual(diary_ai.write("k", diary_ai.clean_write(req))["source"], "ai")
        self.assertEqual(len(self.gms.seen), 1)
        self.gms.wait = self.claude.wait = 1.5
        start = time.monotonic()
        self.assertEqual(diary_ai.write("k", diary_ai.clean_write(req))["source"], "rule")
        self.assertLess(time.monotonic() - start, 1.4)  # 합쳐서 정한 시간까지만

    def test_defaults_agree_everywhere(self):
        """settings.py · .env.example · docker-compose.yml의 기본값이 서로 같다"""
        root = settings.BASE_DIR.parent
        want = {"DIARY_AI_ENABLED": "0", "DIARY_AI_MONTHLY_BUDGET_USD": "5", "DIARY_AI_DAILY_CALL_LIMIT": "500",
                "DIARY_AI_USER_DAILY_LIMIT": "1000", "DIARY_AI_GMS_TIMEOUT_SECONDS": "8", "DIARY_AI_TIMEOUT_SECONDS": "15",
                "DIARY_AI_WRITE_GMS_TIMEOUT_SECONDS": "20", "DIARY_AI_WRITE_TIMEOUT_SECONDS": "40"}
        for path, form in [("backend/config/settings.py", '"{}", "{}"'), ("backend/.env.example", "{}={}"), ("docker-compose.yml", "{}:-{}}}")]:
            if (root / path).exists():  # 도커 이미지 안에는 없는 파일도 있다
                text = (root / path).read_text(encoding="utf-8")
                for name, value in want.items():
                    self.assertIn(form.format(name, value), text, path)

    def test_only_one_key(self):
        with override_settings(GMS_API_KEY=""):
            self.assertEqual(self.ask()["source"], "ai")
        self.assertEqual((len(self.gms.seen), len(self.claude.seen)), (0, 1))
        with override_settings(ANTHROPIC_API_KEY=""):
            self.gms.fail(429)
            self.assertEqual(self.ask()["source"], "rule")
            self.count.reset_mock()
            self.assertIn("쉬고", self.ask()["note"])  # GMS도 쉬는 중이면 부르지 않고 세지도 않는다
        self.count.assert_not_called()
        self.assertEqual(len(self.claude.seen), 1)

    def test_redirects_are_not_followed(self):
        self.gms.fail(307, "moved", Location=self.claude.url + "/v1/messages")
        self.assertEqual(self.ask()["source"], "ai")
        self.assertEqual([r["headers"]["x-api-key"] for r in self.claude.seen], ["claude-key"])  # GMS 키가 다른 주소로 가지 않았다

    def test_place_names_use_the_same_order(self):
        self.gms.fail(500)
        self.claude.body = {"names": [{"i": 0, "name": "교토", "country": "일본", "kind": "japan"}]}
        with self.assertLogs("insight", level="WARNING"):
            self.assertEqual(diary_ai.place_names("k", [(35.0, 135.8)])["names"][0]["name"], "교토")

    def test_logs_have_only_reason_codes(self):
        self.gms.fail(500, "질문 비밀문장 gms-key")
        self.claude.fail(400, "질문 비밀문장 claude-key")
        self.ask(question="비밀문장이야", history=[{"role": "me", "text": "비밀문장"}])
        self.assertIn("status_500", self.logs)
        self.assertNotRegex(self.logs, "비밀문장|gms-key|claude-key|user-key|15,200")

    def test_made_up_number_is_thrown_away(self):
        self.gms.body = {**GOOD, "answer": "{d1}에 15,300걸음 걸었어!"}
        out = self.ask()
        self.assertEqual((out["source"], out["answer"]), ("rule", None))
        self.assertNotIn("15,300", self.logs)


class NumbersTest(SimpleTestCase):
    def test_same_amounts_in_different_words(self):
        for a, b in [("1만 2,345걸음", "12,345보를"), ("만 보", "10,000걸음"), ("삼십만 걸음", "300,000걸음"), ("세 번째", "3번째"), ("3위", "세 번째"),
                     ("5킬로", "5km"), ("16퍼센트", "16%"), ("사흘", "3일"), ("열두 장", "12장"), ("두 마리", "2마리"), ("일주일", "7일")]:
            self.assertEqual(amounts(a), amounts(b), (a, b))

    def test_words_that_are_not_numbers(self):
        for text in ("너만 보고 싶어", "한 번 더 걷자!", "네 걸음이 좋아", "{d1}이랑 {m12}", "천천히 걷자", "첫 번째 친구", "일이 많았구나", "만보상 받았어"):
            self.assertEqual(amounts(text), set(), text)

    def test_made_up(self):
        notes = [n["text"] for n in NOTES]
        for ok in ("15,200걸음!", "1만 5,200보나 걸었어", "두 번째는 14,100걸음", "저녁 7시쯤", "상위 16%야", "40일 동안", "심심하면 나가자!"):
            self.assertEqual(made_up(ok, notes), set(), ok)
        for bad in ("약 15,000걸음", "세 번째", "저녁 8시", "상위 84%", "41일", "16일", "12km", "상장 3장", "7,400"):
            self.assertTrue(made_up(bad, notes), bad)


class ScopeTest(SimpleTestCase):
    """scope=app이면 장소·여행·km를 받지 않고, scope=place는 선택 동의가 있어야 한다."""

    def test_app_scope_refuses_place_facts(self):
        ok = {"scope": "app", "question": "많이 걸은 날은?"}
        diary_ai.clean_ask(ok)
        for bad in [{"question": "여행 며칠 갔어?"}, {"question": "몇 km 걸었어?"}, {"draft": "3.2km 걸었어"}, {"notes": [{"id": "trips", "text": "2번"}]},
                    {"notes": [{"id": "places-1", "text": "강릉"}]}, {"notes": [{"id": "day", "text": "{d1}: 12키로"}]}]:
            with self.assertRaises(BadRequest):
                diary_ai.clean_ask({**ok, **bad})
            diary_ai.clean_ask({**ok, **bad, "scope": "place", "consent": True})
            with self.assertRaises(BadRequest):
                diary_ai.clean_ask({**ok, **bad, "scope": "place"})

    def test_app_scope_drops_old_talk_about_places(self):
        req = diary_ai.clean_ask({"scope": "app", "question": "다음은?", "history": [{"role": "pet", "text": "{d1}에 12km 걸었어"}, {"role": "me", "text": "우와"}]})
        self.assertEqual(req["history"], [{"who": "사용자", "text": "우와"}])


class NameTokenTest(SimpleTestCase):
    """이름은 {nick} · {mate} 이름표로만. 쓸 수 없다고 알린 이름표는 답에서 지운다."""

    def answer(self, text, **names):
        return (diary_ai.clean_answer({"answer": text}, diary_ai.clean_ask({"scope": "app", "question": "내가 누구게?", **names})) or {}).get("answer")

    def test_tokens_stay_only_when_allowed(self):
        self.assertEqual(self.answer("{nick이잖아}! {nick은} 최고야", nick=True), "{nick이잖아}! {nick은} 최고야")
        self.assertEqual(self.answer("넌 {nick이잖아}! 최고야"), "넌 최고야")
        self.assertEqual(self.answer("{nick아}, 넌 내 짝꿍이야!"), "넌 내 짝꿍이야!")
        self.assertEqual(self.answer("{mate}이랑 닮았어", mate=True), "{mate}이랑 닮았어")
        self.assertEqual(self.answer("{mate}랑 닮았어", nick=True), "닮았어")

    def test_inner_words_become_records_and_diary(self):
        self.assertEqual(self.answer("두 달을 더한 값은 쪽지에 없어서 몰라. 초안을 봐도 이름표가 없어"), "두 달을 더한 값은 일기에 없어서 몰라. 기록을 봐도 일기가 없어")
        self.assertEqual(self.answer("기록 쪽지를 보니 최고야"), "일기를 보니 최고야")
        req = diary_ai.clean_write({"scope": "app", "items": [{"id": "a", "kind": "award", "notes": [{"id": "award", "text": "첫걸음상"}]}]})
        self.assertEqual(diary_ai.clean_written({"items": [{"id": "a", "note": "쪽지에 적힌 대로 최고!"}]}, req)["a"]["note"], "일기에 적힌 대로 최고!")

    def test_prompts_tell_the_ai_not_to_use_inner_words(self):
        for prompt in (diary_ai.ASK_SYSTEM, diary_ai.WRITE_SYSTEM):
            for rule in ('속말이다', '또래 평균보다', '{mate}와 비슷한 사람들이라고 하지 않는다', '상장 받은 까닭으로 잇지 않는다'):
                self.assertIn(rule, prompt)

    def test_prompts_say_how_to_call_and_who_i_am(self):
        for prompt in (diary_ai.ASK_SYSTEM, diary_ai.WRITE_SYSTEM):
            self.assertIn("{nick아}는 부를 때만 쓰고 뒤에 쉼표나 느낌표를 붙인다", prompt)
            self.assertIn('"네 옆"처럼 쓴다', prompt)
            self.assertIn("둘이 엇갈리면 notes에 적힌 까닭", prompt)
        self.assertIn('notes와 question의 "나"는 사용자다. 답에서는 "너"로 바꿔 말한다(예: "너랑 비슷한 산책러 5명")', diary_ai.ASK_SYSTEM)
        self.assertNotIn('question의 "나"는 사용자다', diary_ai.WRITE_SYSTEM)

    def test_unknown_tokens_in_what_the_browser_sends_are_opened(self):
        req = diary_ai.clean_ask({"scope": "app", "question": "{system} {nick} 안녕 {d1} {m2}", "nick": True})
        self.assertEqual(req["question"], "system {nick} 안녕 {d1} {m2}")


class WriteTest(SimpleTestCase):
    """일기 글: 줄 수가 맞고 숫자가 쪽지에 있는 item만 돌려준다."""

    def req(self, **more):
        return diary_ai.clean_write({"scope": "app", "speaker": "보리", "nick": True, "items": [
            {"id": "review", "kind": "review", "notes": [NOTES[0]], "draft": ["40일이나 함께 걸었어!"]},
            {"id": "d1", "kind": "day", "speaker": "콩콩", "notes": [{"id": "why", "text": "왜 특별한 날: 가장 많이 걸은 날"}, {"id": "day", "text": "{d1}: 15,200걸음"}]},
            {"id": "a1", "kind": "award", "notes": [{"id": "award", "text": "만 보상: 하루 10,000걸음을 넘긴 날"}]},
        ], **more})

    def test_good_items_only(self):
        four = ["안녕!", "40일 동안 고마웠어.", "늘 신났어.", "내년에도 같이 걷자, {nick아}!"]
        raw = {"items": [
            {"id": "review", "talk": four, "diary": [], "note": ""},
            {"id": "d1", "talk": ["제일 많이 걸은 날이야!", "15,200걸음이래."], "diary": ["{d1}, 오래 걸었다.", "발이 뿌듯했다."], "note": "x"},
            {"id": "a1", "talk": [], "diary": [], "note": "하루 만 보, 정말 해냈네!"},
            {"id": "zz", "talk": four, "diary": [], "note": ""},
        ]}
        out = diary_ai.clean_written(raw, self.req())
        self.assertEqual(out, {
            "review": {"talk": four, "diary": [], "note": None},
            "d1": {"talk": ["제일 많이 걸은 날이야!", "15,200걸음이래."], "diary": ["{d1}, 오래 걸었다.", "발이 뿌듯했다."], "note": None},
            "a1": {"talk": [], "diary": [], "note": "하루 만 보, 정말 해냈네!"},
        })

    def test_wrong_number_or_too_few_lines_drops_only_that_item(self):
        raw = {"items": [
            {"id": "review", "talk": ["안녕!", "41일이나 걸었네.", "좋았어.", "또 걷자!"], "diary": [], "note": ""},
            {"id": "d1", "talk": ["안녕"], "diary": ["걸었다.", "좋았다."], "note": ""},
            {"id": "a1", "talk": [], "diary": [], "note": "하루 만 보!"},
        ]}
        self.assertEqual(list(diary_ai.clean_written(raw, self.req())), ["a1"])

    def test_bad_shapes_are_refused(self):
        item = {"id": "review", "kind": "review", "notes": [NOTES[0]]}
        for bad in [{"items": []}, {"items": [item, item]}, {"items": [{**item, "kind": "poem"}]}, {"items": [{**item, "id": "2026-08-29"}]},
                    {"items": [{**item, "notes": []}]}, {"items": [{**item, "draft": ["12km 걸었다"]}]}, {"items": [{**item, "notes": [{"id": "far", "text": "멀리"}]}]},
                    {"items": [{**item, "id": f"r{i}"} for i in range(9)]}, {"scope": "place"}]:
            with self.assertRaises(BadRequest):
                self.req(**bad)

    def test_flow(self):
        with mock.patch.object(diary_ai, "_why_not", return_value=None), \
                mock.patch.object(diary_ai, "_ask_ai", return_value={"items": [{"id": "a1", "note": "만 보 축하해!"}]}) as call:
            out = diary_ai.write("k", self.req())
        self.assertEqual((out["source"], list(out["items"])), ("ai", ["a1"]))
        self.assertEqual(call.call_args.args[1], "diary_write")
        self.assertNotIn("k", call.call_args.args[3])
        with mock.patch.object(diary_ai, "_why_not", return_value=None), mock.patch.object(diary_ai, "_ask_ai", side_effect=ai.AiCallFailed("timeout")):
            self.assertEqual(diary_ai.write("k", self.req())["items"], {})
