"""DB 없이 도는 계산 시험: 가명 키, 최애 캐릭터 계산, 내 펫들, 규칙 요약, 검색 강조 조각."""
import hashlib
import hmac
import random
from datetime import datetime
from unittest import mock

from django.core.cache import cache
from django.test import SimpleTestCase, override_settings

from insight.auth import user_key_for
from insight.services import ai, buddy, pets, search


class UserKeyTest(SimpleTestCase):
    def test_hmac_sha256_lower_hex(self):
        expected = hmac.new(b"pep", b"uid-1", hashlib.sha256).hexdigest()
        self.assertEqual(user_key_for("uid-1", "pep"), expected)
        self.assertEqual(len(expected), 64)
        self.assertNotEqual(user_key_for("uid-1", "pep"), user_key_for("uid-1", "other"))


Q = buddy.QUARTER_MS


class BuddyWalkTest(SimpleTestCase):
    def test_level_thresholds_and_stars(self):
        self.assertEqual(buddy.level_of(0)["level"], 1)
        self.assertEqual(buddy.level_of(2_999)["level"], 1)
        self.assertEqual(buddy.level_of(3_000)["level"], 2)
        self.assertEqual(buddy.level_of(499_999)["level"], 9)
        top = buddy.level_of(500_000)
        self.assertEqual((top["level"], top["stars"]), (10, 0))
        self.assertEqual(buddy.level_of(580_000)["stars"], 1)
        self.assertEqual(buddy.level_of(-5)["steps"], 0)

    def test_parse_stops_at_broken_entry(self):
        day = {"count": 3, "c0": "mochi", "t0": 1000, "c1": "BAD!", "t1": 2000, "c2": "yopi", "t2": 3000}
        self.assertEqual([m.buddy for m in buddy.parse_marks(day)], ["mochi"])
        self.assertEqual(buddy.parse_marks({"count": "x"}), [])

    def test_quarter_goes_to_last_mark_before_its_end(self):
        base = 1_700_000_000_000
        marks = [buddy.Mark(base + 10, "mochi"), buddy.Mark(base + 2 * Q, "yopi")]
        quarters = {
            base - Q: 500,      # 첫 표시 전: 아무에게도
            base: 100,          # mochi (표시가 칸 안)
            base + Q: 200,      # mochi (yopi 표시는 칸 끝과 같은 시각 → 다음 칸부터)
            base + 2 * Q: 300,  # yopi
            base + 3 * Q: 0,    # 0걸음은 건너뜀
        }
        self.assertEqual(buddy.walk_totals(marks, quarters), {"mochi": 300, "yopi": 300})

    def test_favorite_order_is_steps_then_id(self):
        rows = buddy.favorite_from({"yopi": 300, "mochi": 300, "dino": 900, "lumi": 0})
        self.assertEqual([r["id"] for r in rows], ["dino", "mochi", "yopi"])

    def test_firestore_values(self):
        self.assertEqual(buddy._value({"integerValue": "42"}), 42)
        self.assertEqual(buddy._value({"timestampValue": "1970-01-01T00:00:01.500Z"}), 1500)
        self.assertEqual(buddy._value({"mapValue": {"fields": {"1": {"integerValue": "3"}}}}), {"1": 3})


class BuddyPictureTest(SimpleTestCase):
    """카드 그림: 아틀라스의 3단계 첫 프레임을 64칸 그대로 잘라 가운데로 옮긴다."""

    @staticmethod
    def _atlas():
        import io
        from PIL import Image
        im = Image.new("RGBA", (3 * 64, 2 * 64), (0, 0, 0, 0))
        # 프레임 4번(둘째 줄 둘째 칸) 아래쪽에 10×6 빨간 덩어리
        for x in range(64 + 20, 64 + 30):
            for y in range(64 + 50, 64 + 56):
                im.putpixel((x, y), (255, 0, 0, 255))
        buf = io.BytesIO()
        im.save(buf, "PNG")
        return buf.getvalue()

    def test_picks_first_frame_of_stage_three(self):
        art = {
            "runtime": {"characters": {"mochi": {"atlas": "assets/adaptive/bodies/mochi.png", "columns": 3,
                                                 "frames": [{"stage": 0}, {"stage": 0}, {"stage": 1}, {"stage": 1}, {"stage": 2}, {"stage": 2}]}}},
            "files": {"assets/adaptive/bodies/mochi.png": {"sha256": "a" * 64}},
        }
        self.assertEqual(buddy.card_frame(art, "mochi"), (buddy.ART_BASE + "a" * 64 + ".png", 3, 4))
        self.assertIsNone(buddy.card_frame(art, "nobody"))
        art["files"]["assets/adaptive/bodies/mochi.png"]["sha256"] = "../x"
        self.assertIsNone(buddy.card_frame(art, "mochi"))

    def test_frame_is_cropped_and_centred(self):
        import base64
        import io
        from PIL import Image
        uri = buddy.frame_data_uri(self._atlas(), 3, 4)
        self.assertTrue(uri.startswith("data:image/png;base64,"))
        im = Image.open(io.BytesIO(base64.b64decode(uri.split(",", 1)[1])))
        self.assertEqual(im.size, (64, 64))
        self.assertEqual(im.getbbox(), (27, 29, 37, 35))   # 10×6 덩어리가 칸 가운데로
        self.assertIsNone(buddy.frame_data_uri(self._atlas(), 3, 9))   # 아틀라스 밖
        self.assertIsNone(buddy.frame_data_uri(self._atlas(), 3, 0))   # 빈 칸
        self.assertIsNone(buddy.frame_data_uri(b"not a png" * 0, 3, 4))

    def test_walk_frames_use_buddy_durations_then_shared(self):
        frames = [{"stage": 0}, {"stage": 2}, {"stage": 2}, {"stage": 3}]
        art = {"runtime": {
            "stages": [{}, {}, {"durationsMs": [280, 280]}],
            "characters": {
                "mochi": {"frames": frames},
                "haru": {"frames": frames, "stageDurationsMs": [[700], [180], [130, 130], [100], [100]]},
                "odd": {"frames": frames, "stageDurationsMs": [[700], [180], [130], [100], [100]]},
            },
        }}
        self.assertEqual(buddy.walk_frames(art, "mochi"), ([1, 2], 560))
        self.assertEqual(buddy.walk_frames(art, "haru"), ([1, 2], 260))
        self.assertIsNone(buddy.walk_frames(art, "odd"))      # 프레임 수와 시간 수가 다르면 멈춘 그림으로
        self.assertIsNone(buddy.walk_frames(art, "nobody"))

    def test_walk_strip_keeps_frames_aligned(self):
        import base64
        import io
        from PIL import Image
        im = Image.new("RGBA", (128, 64), (0, 0, 0, 0))
        im.paste((255, 0, 0, 255), (20, 40, 40, 60))            # 첫 프레임
        im.paste((255, 0, 0, 255), (64 + 20, 42, 64 + 40, 60))  # 둘째 프레임은 2칸 낮다
        buf = io.BytesIO()
        im.save(buf, "PNG")
        uri = buddy.walk_strip_uri(buf.getvalue(), 2, [0, 1])
        strip = Image.open(io.BytesIO(base64.b64decode(uri.split(",", 1)[1])))
        self.assertEqual(strip.size, (128, 64))
        first, second = strip.crop((0, 0, 64, 64)).getbbox(), strip.crop((64, 0, 128, 64)).getbbox()
        self.assertEqual(first, (22, 22, 42, 42))
        self.assertEqual(second, (22, 24, 42, 42))              # 발(아래)은 그대로, 몸만 2칸 낮아진다
        self.assertIsNone(buddy.walk_strip_uri(buf.getvalue(), 2, [0, 5]))  # 아틀라스 밖
        self.assertIsNone(buddy.walk_strip_uri(buf.getvalue(), 2, [0]))     # 한 장은 걷기가 아니다


class PetsProfileTest(SimpleTestCase):
    """가진 펫·데리고 다니는 펫: 앱 GameProfile.fromJson과 같은 규칙."""

    def test_empty_profile_is_mochi_only(self):
        self.assertEqual(pets.owned_and_companion(None), ({"mochi"}, "mochi"))

    def test_legacy_indexes_and_new_ids(self):
        owned, companion = pets.owned_and_companion({
            "ownedPuppyIndexes": [1, "3", "0x2", 9, "x", 2.0, True],
            "ownedCharacterIds": ["haru", "Bad!", "walnut", 7],
            "companionId": "haru",
        })
        self.assertEqual(owned, {"mochi", "dino", "yopi", "lumi", "haru", "walnut"})
        self.assertEqual(companion, "haru")

    def test_companion_must_be_owned(self):
        _, companion = pets.owned_and_companion({"ownedCharacterIds": ["dino"], "companionId": "levi", "companionIndex": 1})
        self.assertEqual(companion, "dino")  # 레비는 없으니 예전 번호 1(디노)
        _, companion = pets.owned_and_companion({"companionId": "levi", "companionIndex": 3})
        self.assertEqual(companion, "mochi")  # 요피도 없으면 모찌

    def test_later_legacy_choice_wins_like_app(self):
        profile = {"ownedPuppyIndexes": [1, 3], "companionId": "dino", "companionIdChangedAt": 100,
                   "companionIndex": 3, "companionChangedAt": 200}
        self.assertEqual(pets.owned_and_companion(profile)[1], "yopi")
        profile["companionIdChangedAt"] = 300
        self.assertEqual(pets.owned_and_companion(profile)[1], "dino")


class PetsDayAndListTest(SimpleTestCase):
    def test_daily_pet_is_most_steps_that_day(self):
        day1 = int(datetime(2026, 8, 29, 9, 0, tzinfo=pets.KST).timestamp() * 1000)
        day2 = int(datetime(2026, 8, 30, 9, 0, tzinfo=pets.KST).timestamp() * 1000)
        marks = [buddy.Mark(day1 + 10, "mochi"), buddy.Mark(day1 + 2 * Q, "yopi")]
        quarters = {day1: 100, day1 + Q: 100, day1 + 2 * Q: 500, day2: 50, day2 + Q: 0}
        # 하루 안에서 걸음이 많은 쪽, 다음 날도 마지막에 고른 펫이 이어서 같이 걷는다
        self.assertEqual(pets.daily_pets(marks, quarters), {"2026-08-29": "yopi", "2026-08-30": "yopi"})
        tie = [buddy.Mark(day1 + 10, "yopi"), buddy.Mark(day1 + Q + 10, "dino")]
        self.assertEqual(pets.daily_pets(tie, {day1: 100, day1 + Q: 100}), {"2026-08-29": "dino"})
        self.assertEqual(pets.daily_pets([], quarters), {})

    def test_daily_steps_sum_by_kst_day(self):
        # 지어낸 칸: 8/29 23:45 칸은 한국 시각으로 8/29, 8/30 00:00 칸은 8/30(UTC로는 둘 다 8/29)
        late = int(datetime(2026, 8, 29, 23, 45, tzinfo=pets.KST).timestamp() * 1000)
        self.assertEqual(pets.daily_steps({late: 120, late + Q: 80, late + 2 * Q: 20, late + 3 * Q: 0}),
                         {"2026-08-29": 120, "2026-08-30": 100})
        self.assertEqual(pets.daily_steps({}), {})
        self.assertEqual(pets.daily_steps({10 ** 20: 5, late: 7}), {"2026-08-29": 7})  # 날짜로 읽을 수 없는 칸

    def test_daily_hours_are_kst_and_add_up_to_steps(self):
        # 지어낸 칸: 09:00·09:45는 9시, 23:45는 23시, 다음 칸(00:00)은 다음 날 0시
        nine = int(datetime(2026, 8, 29, 9, 0, tzinfo=pets.KST).timestamp() * 1000)
        late = int(datetime(2026, 8, 29, 23, 45, tzinfo=pets.KST).timestamp() * 1000)
        quarters = {nine: 100, nine + 3 * Q: 50, nine + 4 * Q: 0, late: 30, late + Q: 7, 10 ** 20: 5}
        hours = pets.daily_hours(quarters)
        self.assertEqual(sorted(hours), ["2026-08-29", "2026-08-30"])
        self.assertTrue(all(len(h) == 24 for h in hours.values()))
        self.assertEqual((hours["2026-08-29"][9], hours["2026-08-29"][10], hours["2026-08-29"][23]), (150, 0, 30))
        self.assertEqual(hours["2026-08-30"][0], 7)
        self.assertEqual({day: sum(h) for day, h in hours.items()}, pets.daily_steps(quarters))
        self.assertEqual(pets.daily_hours({}), {})

    def test_roster_order_and_hidden_names(self):
        catalog = {"characters": [
            {"id": "mochi", "displayOrder": 0, "enabled": True}, {"id": "dino", "displayOrder": 1, "enabled": True},
            {"id": "lumi", "displayOrder": 3, "enabled": True}, {"id": "yopi", "displayOrder": 2, "enabled": True}]}
        art = {"adaptiveCompanions": {"characters": [
            {"id": "haru", "displayOrder": 4, "enabled": True}, {"id": "walnut", "displayOrder": 6, "enabled": True},
            {"id": "secret", "displayOrder": 5, "enabled": False}, {"id": "old", "displayOrder": 7, "enabled": False},
            {"id": "Bad!", "displayOrder": 8, "enabled": True}]}}
        roster = pets.roster_from(catalog, art)
        names = {"mochi": {"name": "모찌", "portrait": "p1"}, "walnut": {"name": "호두", "portrait": "p2"}, "old": {"name": "옛친구"}}
        rows = pets.pet_list(roster, {"mochi", "walnut", "old"}, names)
        # 켜진 펫 + 가진 펫(꺼졌어도), 도감 순서. 아직 없는 펫은 이름 없이(도감의 ???)
        self.assertEqual([r["id"] for r in rows], ["mochi", "dino", "yopi", "lumi", "haru", "walnut", "old"])
        self.assertEqual([r["name"] for r in rows], ["모찌", None, None, None, None, "호두", "옛친구"])
        self.assertEqual(rows[5], {"id": "walnut", "name": "호두", "owned": True, "portrait": "p2"})
        # catalog.json을 못 받으면 기본 넷은 앱에 든 순서
        self.assertEqual([c["id"] for c in pets.roster_from(None, art)][:4], ["mochi", "dino", "yopi", "lumi"])

    def test_firestore_array_and_missing_profile(self):
        self.assertEqual(pets._value({"arrayValue": {"values": [{"stringValue": "haru"}, {"integerValue": "2"}]}}), ["haru", 2])
        self.assertEqual(pets._value({"arrayValue": {}}), [])
        session = mock.Mock()
        session.get.return_value = mock.Mock(status_code=404)
        self.assertIsNone(pets._get_document("u", "profile/game_state", "t", session))
        session.get.return_value = mock.Mock(status_code=403)
        with self.assertRaises(PermissionError):
            pets._get_document("u", "profile/game_state", "t", session)


class NicknameTest(SimpleTestCase):
    """앱 닉네임: 최상위 friendProfiles/{본인 uid}를 본인 토큰으로만 읽는다. 이름은 지어낸 것이다."""

    def read(self, status=200, fields=None, error=None):
        session = mock.Mock()
        session.get.side_effect = error
        session.get.return_value = mock.Mock(status_code=status, json=lambda: {"fields": fields or {}})
        return pets._nickname("uid-9", "tok-9", session), session

    def test_reads_own_top_level_document_with_own_token(self):
        name, session = self.read(fields={"nickname": {"stringValue": "  산책  시험이 "}, "code": {"stringValue": "x"}})
        self.assertEqual(name, "산책 시험이")
        url = session.get.call_args.args[0]
        self.assertTrue(url.endswith("/documents/friendProfiles/uid-9"))
        self.assertNotIn("/users/", url)
        self.assertEqual(session.get.call_args.kwargs["headers"], {"Authorization": "Bearer tok-9"})
        session.get.assert_called_once()

    def test_missing_or_odd_is_none(self):
        self.assertIsNone(self.read(status=404)[0])
        self.assertIsNone(self.read(fields={})[0])
        self.assertIsNone(self.read(fields={"nickname": {"stringValue": "   "}})[0])
        self.assertIsNone(self.read(fields={"nickname": {"integerValue": "7"}})[0])

    def test_failure_is_none_and_log_has_no_name(self):
        for kwargs in ({"status": 403}, {"error": ConnectionError("friendProfiles/uid-9 산책시험이")}):
            with self.assertLogs("insight", level="WARNING") as logs:
                self.assertIsNone(self.read(**kwargs)[0])
            text = "\n".join(logs.output)
            self.assertNotIn("산책시험이", text)
            self.assertNotIn("uid-9", text)

    def test_log_says_only_why_the_nickname_is_missing(self):
        """닉네임이 비면 까닭(문서 없음 · 권한 없음 · 칸 없음)만 남긴다. 값과 계정은 남기지 않는다."""
        for kwargs, why in [({"status": 404}, "no document"), ({"status": 403}, "permission denied"), ({"fields": {}}, "no nickname field"),
                            ({"fields": {"nickname": {"stringValue": "  "}, "code": {"stringValue": "비밀코드"}}}, "no nickname field")]:
            with self.assertLogs("insight", level="INFO") as logs:
                self.assertIsNone(self.read(**kwargs)[0])
            text = "\n".join(logs.output)
            self.assertIn(why, text)
            self.assertNotIn("uid-9", text)
            self.assertNotIn("비밀코드", text)


class WalkRecordsTest(SimpleTestCase):
    """_walk_marks: Firestore 목록 읽기만 가짜로 바꾼다(지어낸 걸음)."""

    T0 = int(datetime(2026, 8, 29, 9, 0, tzinfo=pets.KST).timestamp() * 1000)
    DAY = 24 * 60 * 60 * 1000

    def read(self, marks, *step_docs):
        day = {"count": len(marks)}
        for n, (at, bid) in enumerate(marks):
            day.update({f"c{n}": bid, f"t{n}": at})
        docs = {"companionDays": [day] if marks else [], "stepCanonicalDays": [{"buckets": b} for b in step_docs]}
        with mock.patch.object(pets.buddy, "_list_collection", side_effect=lambda uid, name, token, session: docs[name]):
            return pets._walk_marks("u", "t", None)

    def test_reads_steps_without_any_mark(self):
        marks, quarters = self.read([], {str(self.T0): 300, "x": 5, str(self.T0 + Q): 0}, {})
        self.assertEqual(marks, [])
        self.assertEqual(pets.daily_steps(quarters), {"2026-08-29": 300})
        self.assertEqual(pets.daily_pets(marks, quarters), {})

    def test_same_bucket_twice_keeps_the_larger_one(self):
        _, quarters = self.read([], {str(self.T0): 300}, {str(self.T0): 450, str(self.T0 + Q): 50})
        self.assertEqual(pets.daily_steps(quarters), {"2026-08-29": 500})

    def test_steps_before_first_mark_count_for_the_day_but_not_for_the_pet(self):
        buckets = {str(self.T0 - self.DAY): 900, str(self.T0 - Q): 700, str(self.T0): 10, str(self.T0 + self.DAY): 20}
        marks, quarters = self.read([(self.T0 + 60_000, "yopi")], buckets)
        self.assertEqual(pets.daily_steps(quarters), {"2026-08-28": 900, "2026-08-29": 710, "2026-08-30": 20})
        self.assertEqual(pets.daily_pets(marks, quarters), {"2026-08-29": "yopi", "2026-08-30": "yopi"})

    def test_daily_pets_same_as_when_early_steps_were_dropped(self):
        """전에는 첫 표시보다 앞선 칸을 읽을 때 버렸다. 다 넘겨도 그날의 펫은 같아야 한다."""
        rng = random.Random(7)
        for _ in range(300):
            marks = [buddy.Mark(self.T0 + rng.randrange(-self.DAY, 3 * self.DAY), rng.choice(["mochi", "yopi", "dino"])) for _ in range(rng.randrange(0, 5))]
            quarters = {self.T0 + n * Q: rng.randrange(0, 900) for n in rng.sample(range(-200, 300), 60)}
            first = min((m.at_ms for m in marks), default=0)
            before = {k: v for k, v in quarters.items() if marks and k >= first - Q and v > 0}
            self.assertEqual(pets.daily_pets(marks, quarters), pets.daily_pets(marks, before))


class MyPetsTest(SimpleTestCase):
    """Firestore·그림 서버는 가짜로 바꾼다."""

    def setUp(self):
        cache.clear()

    def test_reads_profile_and_days(self):
        t = int(datetime(2026, 8, 29, 9, 0, tzinfo=pets.KST).timestamp() * 1000)
        roster = [{"id": "mochi", "order": 0, "enabled": True}, {"id": "walnut", "order": 6, "enabled": True},
                  {"id": "levi", "order": 9, "enabled": True}]
        names = {"mochi": {"name": "모찌", "portrait": None}, "walnut": {"name": "호두", "portrait": "p"},
                 "levi": {"name": "레비", "portrait": "q"}}
        with mock.patch.object(pets, "_get_document", return_value={"ownedCharacterIds": ["walnut"], "companionId": "walnut"}) as doc, \
                mock.patch.object(pets, "_walk_marks", return_value=([buddy.Mark(t, "walnut")], {t - 86_400_000: 500, t: 300})), \
                mock.patch.object(pets, "_nickname", return_value="산책시험이") as nick, \
                mock.patch.object(pets, "_roster", return_value=roster), \
                mock.patch.object(pets.buddy, "_art_index", return_value=names):
            res = pets.my_pets("uid-1", "key-1", "tok")
        self.assertEqual(doc.call_args.args[:3], ("uid-1", "profile/game_state", "tok"))
        self.assertEqual(res["status"], "ok")
        self.assertEqual(res["companion_id"], "walnut")
        self.assertEqual([(p["id"], p["owned"], p["name"]) for p in res["pets"]],
                         [("mochi", True, "모찌"), ("walnut", True, "호두"), ("levi", False, None)])
        self.assertEqual(res["days"], {"2026-08-29": "walnut"})
        self.assertEqual(res["steps"], {"2026-08-28": 500, "2026-08-29": 300})  # 첫 표시 전날 걸음도 합계에는 들어간다
        self.assertEqual((res["hours"]["2026-08-28"][9], res["hours"]["2026-08-29"][9]), (500, 300))
        self.assertEqual(res["nickname"], "산책시험이")
        self.assertEqual(nick.call_args.args[:2], ("uid-1", "tok"))

    def test_nickname_failure_keeps_the_rest(self):
        t = int(datetime(2026, 8, 29, 9, 0, tzinfo=pets.KST).timestamp() * 1000)
        with mock.patch.object(pets, "_get_document", return_value=None), \
                mock.patch.object(pets, "_walk_marks", return_value=([], {t: 300})), \
                mock.patch.object(pets, "_read_document", side_effect=PermissionError(403)), \
                mock.patch.object(pets, "_roster", return_value=[{"id": "mochi", "order": 0, "enabled": True}]), \
                mock.patch.object(pets.buddy, "_art_index", return_value={"mochi": {"name": "모찌", "portrait": None}}), \
                self.assertLogs("insight", level="WARNING"):
            res = pets.my_pets("uid-4", "key-4", "tok")
        self.assertEqual((res["status"], res["nickname"], res["steps"]), ("ok", None, {"2026-08-29": 300}))

    def test_old_cached_shape_is_not_returned(self):
        cache.set("insight:pets:key-5", {"status": "ok", "companion_id": "mochi", "pets": [], "days": {}, "steps": {}}, 600)
        with mock.patch.object(pets, "_get_document", side_effect=PermissionError(403)):
            res = pets.my_pets("uid-5", "key-5", "tok")
        self.assertEqual((res["status"], res["hours"], res["nickname"]), ("unavailable", {}, None))

    def test_unreadable_is_unavailable(self):
        with mock.patch.object(pets, "_get_document", side_effect=PermissionError(403)):
            res = pets.my_pets("uid-2", "key-2", "tok")
        self.assertEqual((res["status"], res["steps"]), ("unavailable", {}))
        with mock.patch.object(pets, "_get_document", return_value=None), \
                mock.patch.object(pets, "_walk_marks", return_value=([], {})), \
                mock.patch.object(pets, "_roster", return_value=None), \
                mock.patch.object(pets.buddy, "_art_index", return_value={}):
            res = pets.my_pets("uid-3", "key-3", "tok")
        self.assertEqual((res["status"], res["steps"]), ("unavailable", {}))


class RuleSummaryTest(SimpleTestCase):
    def test_peer_and_weekend_lines(self):
        s = ai.rule_summary({
            "avg_steps": 7400, "percentile": 70.0, "vs_peer_pct": 12, "weekend_vs_weekday_pct": -20,
            "peak_day_part": "저녁", "change_pct": 8, "active_days": 20,
        })
        self.assertEqual(len(s["lines"]), 3)
        self.assertIn("또래보다 12% 많이", s["lines"][0])
        self.assertIn("상위 30%", s["lines"][0])
        self.assertIn("20% 덜", s["lines"][1])
        self.assertEqual(s["headline"], "저녁형 산책러")

    def test_no_weekend_data_makes_no_weekend_claim(self):
        text = " ".join(ai.rule_summary({"avg_steps": 5000, "active_days": 3, "peak_day_part": "낮", "weekend_vs_weekday_pct": None})["lines"])
        self.assertNotIn("주말", text)
        self.assertIn("주로 낮에 걸어요", text)

    def test_no_peers_no_comparison(self):
        s = ai.rule_summary({"avg_steps": 3000, "percentile": None, "vs_peer_pct": None, "active_days": 5})
        self.assertNotIn("또래", " ".join(s["lines"]))


class HighlightTest(SimpleTestCase):
    def test_parts_without_html(self):
        parts = search._safe_highlight("12월 20일 <em>토요일</em> 주말, <em>아주</em> 활발")
        self.assertEqual([p["hit"] for p in parts], [False, True, False, True, False])
        self.assertEqual("".join(p["text"] for p in parts), "12월 20일 토요일 주말, 아주 활발")


class BuildCommitTest(SimpleTestCase):
    """자동 배포가 남긴 backend/.build-commit을 health가 짧게 보여 준다. 없거나 이상하면 None."""

    def test_reads_short_commit_or_none(self):
        import tempfile
        from pathlib import Path

        from django.test import override_settings

        from insight.views import _build_commit

        with tempfile.TemporaryDirectory() as tmp, override_settings(BASE_DIR=Path(tmp)):
            self.assertIsNone(_build_commit())
            (Path(tmp) / ".build-commit").write_text("13ea97c0123456789abcdef\n")
            self.assertEqual(_build_commit(), "13ea97c01234")
            (Path(tmp) / ".build-commit").write_text("<script>\n")
            self.assertIsNone(_build_commit())


class DiaryAiCleanTest(SimpleTestCase):
    """산책 일기 AI 도우미: 받는 값은 목록·길이 안에서만, AI가 준 값도 목록 밖이면 버린다(값은 모두 지어낸 시험값)."""

    def setUp(self):
        from insight.services import diary_ai

        self.d = diary_ai

    def test_cells_are_rounded_to_10km_and_deduped(self):
        cells = self.d.clean_cells([{"lat": 34.6937, "lon": 135.5023}, {"lat": 34.71, "lon": 135.49}, {"lat": -0.04, "lon": 0}])
        self.assertEqual(cells, [(34.7, 135.5), (0.0, 0.0)])

    def test_cells_refuse_bad_values(self):
        from insight.errors import BadRequest

        for bad in [[], [{"lat": 91, "lon": 0}], [{"lat": True, "lon": 0}], [{"lat": "34", "lon": 1}], "x",
                    [{"lat": 1, "lon": 1}] * 21]:
            with self.assertRaises(BadRequest):
                self.d.clean_cells(bad)

    def test_scenes_only_from_lists(self):
        from insight.errors import BadRequest

        ok = self.d.clean_scenes([{"key": "s0", "theme": "sea", "season": "autumn", "night": True, "place": " 강릉 ", "date": "2026-09-01"}])
        self.assertEqual(ok, [{"key": "s0", "theme": "sea", "season": "autumn", "night": True, "place": "강릉"}])
        for bad in [[{"key": "s0", "theme": "moon", "season": "autumn", "night": True}],
                    [{"key": "S 0", "theme": "sea", "season": "autumn", "night": True}],
                    [{"key": "s0", "theme": "sea", "season": "autumn", "night": "yes"}],
                    [{"key": "s0", "theme": "sea", "season": "autumn", "night": True}] * 2]:
            with self.assertRaises(BadRequest):
                self.d.clean_scenes(bad)

    def test_ask_keeps_only_known_fields_and_note_kinds(self):
        from insight.errors import BadRequest

        note = {"id": "total", "text": "모두 40일, 300,000걸음"}
        req = self.d.clean_ask({
            "scope": "app", "question": "제일 많이 걸은 날은?", "draft": "{d1}에 15,000걸음 걸었어!", "nick": True, "nickname": "산책이",
            "notes": [{**note, "date": "2026-08-29"}, {"id": "most-1", "text": "많이 걸은 날 1위: {d1}, 15,000걸음"}],
            "history": [{"role": "me", "text": "안녕", "at": "2026-08-29"}, {"role": "pet", "text": "안녕!"}], "lat": 35.1,
        })
        self.assertEqual(req["notes"], [note, {"id": "most-1", "text": "많이 걸은 날 1위: {d1}, 15,000걸음"}])
        self.assertEqual(req["history"], [{"who": "사용자", "text": "안녕"}, {"who": "너", "text": "안녕!"}])
        self.assertEqual(req["names"], {"nick": True, "mate": False})
        for gone in ("2026", "산책이", "35.1"):
            self.assertNotIn(gone, str(req))
        ok = {"scope": "app", "question": "q"}
        for bad in [{**ok, "question": ""}, {**ok, "question": "가" * 201}, {**ok, "draft": "가" * 601}, {**ok, "notes": "x"},
                    {**ok, "notes": [{"id": "home", "text": "x"}]}, {**ok, "notes": [{"id": ["total"], "text": "x"}]}, {**ok, "notes": [note, note]},
                    {**ok, "notes": [{"id": "total", "text": ""}]}, {**ok, "notes": [{"id": f"month-{i}", "text": "x"} for i in range(121)]},
                    {**ok, "history": [{"role": "me", "text": "a"}] * 13}, {**ok, "history": [{"role": "system", "text": "a"}]},
                    {"question": "q"}, {**ok, "scope": "all"}, {**ok, "scope": ["app"]}]:
            with self.assertRaises(BadRequest):
                self.d.clean_ask(bad)

    def test_ai_names_outside_lists_are_dropped(self):
        cells = [(34.7, 135.5), (37.5, 127.0)]
        raw = {"names": [{"i": 0, "name": "오사카", "country": "일본", "kind": "japan"},
                         {"i": 1, "name": "서울", "country": "한국", "kind": "moon"},
                         {"i": 5, "name": "어딘가", "country": "한국", "kind": "city"},
                         {"i": 0, "name": "두 번째", "country": "일본", "kind": "city"}]}
        self.assertEqual(self.d.clean_names(raw, cells), {(34.7, 135.5): {"name": "오사카", "country": "일본", "kind": "japan"}})

    def test_ai_placements_outside_lists_are_dropped(self):
        raw = {"placements": [{"key": "s0", "slot": "path_left", "direction": "left", "pose": "sit", "caption": "파도 소리!"},
                              {"key": "s1", "slot": "sky", "direction": "left", "pose": "sit", "caption": ""},
                              {"key": "s9", "slot": "path_left", "direction": "left", "pose": "sit", "caption": ""},
                              {"key": "s2", "slot": "path_right", "direction": "right", "pose": "walk", "caption": "가" * 41}]}
        self.assertEqual(self.d.clean_placements(raw, ["s0", "s1", "s2"]), {
            "s0": {"slot": "path_left", "direction": "left", "pose": "sit", "caption": "파도 소리!"},
            "s2": {"slot": "path_right", "direction": "right", "pose": "walk", "caption": None},
        })

    def test_answer_keeps_only_sent_refs_and_note_ids(self):
        req = self.d.clean_ask({"scope": "app", "question": "제일 많이 걸은 날은?", "notes": [{"id": "most-1", "text": "1위 {d1}, 9,000걸음"}]})
        out = self.d.clean_answer({"answer": "{d1}랑 {d7}, {m3}에 많이 걸었어!", "expression": "party", "sources": ["d1", "{d1}", "d7"],
                                   "used": ["most-1", "home"], "next": ["다음은?", "다음은?", "그날 누구랑 걸었어?", "또?"]}, req)
        self.assertEqual(out, {"answer": "{d1}랑 그날, 그달에 많이 걸었어!", "expression": "neutral", "sources": ["d1"], "used": ["most-1"],
                               "next": ["다음은?", "그날 누구랑 걸었어?"]})
        self.assertIsNone(self.d.clean_answer({"answer": "  ", "expression": "happy", "sources": []}, req))


class DiaryAiFlowTest(SimpleTestCase):
    """한도·실패·캐시: DB와 GMS는 가짜로 바꾼다."""

    def setUp(self):
        from insight.services import diary_ai

        self.d = diary_ai
        cache.clear()

    def test_no_key_or_user_limit_falls_back_to_rule(self):
        with override_settings(GMS_API_KEY="", ANTHROPIC_API_KEY=""):
            self.assertIn("키", self.d._why_not("k"))
        for keys in ({"GMS_API_KEY": "x", "ANTHROPIC_API_KEY": ""}, {"GMS_API_KEY": "", "ANTHROPIC_API_KEY": "x"}):
            with override_settings(**keys, DIARY_AI_ENABLED=False):
                self.assertFalse(self.d.available())  # 키만 넣어서는 켜지지 않는다
                self.assertIn("스위치", self.d._why_not("k"))
            with override_settings(**keys, DIARY_AI_ENABLED=True, DIARY_AI_USER_DAILY_LIMIT=200, DIARY_AI_MONTHLY_BUDGET_USD=5,
                                   DIARY_AI_DAILY_CALL_LIMIT=500), \
                    mock.patch.object(self.d, "_server_usage", return_value=(4.99, 499)) as usage:
                with mock.patch.object(self.d, "_user_calls", return_value=0):
                    usage.return_value = (5.0, 0)
                    self.assertIn("예산", self.d._why_not("k"))
                    usage.return_value = (0.0, 500)
                    self.assertIn("한도", self.d._why_not("k"))
                    usage.return_value = (4.99, 499)
                with mock.patch.object(self.d, "_user_calls", return_value=200):
                    self.assertIn("내일", self.d._why_not("k"))
                with mock.patch.object(self.d, "_user_calls", return_value=199):
                    self.assertIsNone(self.d._why_not("k"))

    def test_place_names_ask_only_uncached_cells_once(self):
        raw = {"names": [{"i": 0, "name": "교토", "country": "일본", "kind": "japan"}]}
        with mock.patch.object(self.d, "_why_not", return_value=None), \
                mock.patch.object(self.d, "_ask_ai", return_value=raw) as call:
            first = self.d.place_names("k", [(35.0, 135.8)])
            again = self.d.place_names("other", [(35.0, 135.8)])
        self.assertEqual(first["source"], "ai")
        self.assertEqual(first["names"], [{"lat": 35.0, "lon": 135.8, "name": "교토", "country": "일본", "kind": "japan"}])
        self.assertEqual(again["source"], "cache")
        self.assertEqual(call.call_count, 1)
        self.assertEqual(call.call_args.args[3], {"cells": [{"i": 0, "lat": 35.0, "lon": 135.8}]})

    def test_failures_fall_back_without_names(self):
        with mock.patch.object(self.d, "_why_not", return_value=None), \
                mock.patch.object(self.d, "_ask_ai", side_effect=ai.AiCallFailed("status_500")):
            out = self.d.place_names("k", [(33.5, 126.5)])
            pose = self.d.pet_pose("k", [{"key": "s0", "theme": "jeju", "season": "spring", "night": False, "place": "제주"}])
            answer = self.d.ask("k", self.d.clean_ask({"scope": "app", "question": "q"}))
        self.assertEqual((out["source"], out["names"]), ("rule", []))
        self.assertEqual((pose["source"], pose["placements"]), ("rule", {}))
        self.assertEqual((answer["source"], answer["answer"]), ("rule", None))
        with mock.patch.object(self.d, "_why_not", return_value="오늘 일기 AI를 다 썼어요."):
            self.assertEqual(self.d.ask("k", self.d.clean_ask({"scope": "app", "question": "q"}))["note"], "오늘 일기 AI를 다 썼어요.")

    def test_pet_pose_sends_slots_and_caches_combo(self):
        raw = {"placements": [{"key": "s0", "slot": "path_right", "direction": "left", "pose": "sit", "caption": "바다다!"}]}
        scene = {"key": "s0", "theme": "sea", "season": "summer", "night": True, "place": "강릉"}
        with mock.patch.object(self.d, "_why_not", return_value=None), \
                mock.patch.object(self.d, "_ask_ai", return_value=raw) as call:
            first = self.d.pet_pose("k", [scene])
            again = self.d.pet_pose("k", [{**scene, "key": "s2"}])
        self.assertEqual(first["placements"]["s0"]["caption"], "바다다!")
        self.assertEqual(again, {"source": "cache", "placements": {"s2": first["placements"]["s0"]}, "note": None})
        sent = call.call_args.args[3]["scenes"][0]
        self.assertEqual(sent["slots"][2], {"id": "path_right", "note": "바다 쪽 모래밭"})
        self.assertEqual((sent["season"], sent["night"]), ("여름", True))


class DiaryAiScrubTest(SimpleTestCase):
    """서버 한 겹: 글 속 날짜·달·요일·좌표 모양은 지우고, 이름에 섞였으면 받지 않는다. 목록 밖 타입은 400(값은 지어낸 시험값)."""

    def setUp(self):
        from insight.services import diary_ai

        self.d = diary_ai

    def test_scrub_removes_dates_months_and_coordinates(self):
        text = ("2026-08-10이랑 2026.8.11, 2026년 8월 12일, 1월 5일과 11월 5일, 8/14(토) 토요일에 "
                "37.56650, 126.97800 근처 집에서 3.2km 걸었어. 10월엔 {d1}에 15.9km, 12,345걸음")
        out = self.d.scrub(text)
        for bad in ("2026", "8월", "1월", "11월", "5일", "8/14", "(토)", "토요일", "37.5", "126.9", "집에서", "10월"):
            self.assertNotIn(bad, out)
        for keep in ("{d1}", "15.9km", "12,345걸음", "가을엔", "그날"):
            self.assertIn(keep, out)

    def test_scrub_uses_the_same_date_rules_as_the_browser(self):
        # 브라우저(frontend/tests/unit/diaryAi.test.js)의 표와 같은 예시. 서버는 어느 날인지 모르니 늘 "그날"
        for text, want in {
            "10.24에 뭐 했어?": "그날에 뭐 했어?",
            "8.29일 어땠어?": "그날 어땠어?",
            "2026.08.29에 뭐 했어?": "그날에 뭐 했어?",
            "2026.8.29 어땠어?": "그날 어땠어?",
            "20260829에 갔던 곳": "그날에 갔던 곳",
            "2026-08에 많이 걸었어?": "그해 여름에 많이 걸었어?",
            "29일에 어디 갔어?": "그날에 어디 갔어?",
            "8월에는 29일(토)에 걸었어": "여름에는 그날에 걸었어",
            "집에서 약 774km 떨어진 곳": "떨어진 곳",
            "집에서 774km 떨어진 곳": "떨어진 곳",
            "35.1234, 129.0567": "",
            "4월 20,100걸음, 6월 82,500걸음": "봄 20,100걸음, 여름 82,500걸음",
            "2026년 4월 20,100걸음": "그해 봄 20,100걸음",
            "8월 3.5km": "여름 3.5km",
        }.items():
            self.assertEqual(self.d.scrub(text), want, text)
        for keep in ("3.5km", "12.5키로", "1.5시간", "1.5배", "3일 동안", "2박 3일", "오사카에는 3일 있었어", "30일치 일기", "12,345걸음", "{d1}에 15.9km",
                     "3.5km, 12.5키로, 1.5시간, 1.5배, 3일 동안, 2박 3일"):
            self.assertEqual(self.d.scrub(keep), keep)

    def test_ask_never_passes_dotted_dates_to_ai(self):
        req = self.d.clean_ask({"scope": "place", "consent": True, "question": "10.24에 뭐 했어?", "draft": "2026.10.24에는 집에서 약 80km 간 양평에 갔었어!"})
        self.assertEqual(req["question"], "그날에 뭐 했어?")
        self.assertNotRegex(req["draft"], r"2026|10|24|80")
        self.assertIsNone(self.d._name("10.24"))

    def test_ask_scrubs_every_text_but_keeps_weekday_names(self):
        req = self.d.clean_ask({
            "scope": "place", "consent": True, "question": "8월 10일에 37.5665, 126.978 근처 어디 갔어?", "draft": "8월 10일(일)에 집에서 3km 떨어진 곳에 갔어.",
            "notes": [{"id": "weekday", "text": "토요일에 제일 많이 걸어: 평균 9,000걸음. 2026-08-29(토)에 최고"}],
            "history": [{"role": "me", "text": "8월 29일은 어땠어?"}],
        })
        self.assertNotRegex(str(req), r"8월|10일|29일|2026|37\.56|집에서|\(토\)")
        self.assertIn("토요일에 제일 많이 걸어: 평균 9,000걸음", req["notes"][0]["text"])
        scenes = self.d.clean_scenes([{"key": "s0", "theme": "sea", "season": "summer", "night": False, "place": "2026-08-10"}])
        self.assertIsNone(scenes[0]["place"])

    def test_ask_speaker_is_the_diary_hero_or_mochi(self):
        self.assertEqual(self.d.clean_ask({"scope": "app", "question": "안녕", "speaker": "요피"})["speaker"], "요피")
        self.assertEqual(self.d.clean_ask({"scope": "app", "question": "안녕"})["speaker"], "모찌")
        self.assertEqual(self.d.clean_ask({"scope": "app", "question": "안녕", "speaker": "8월 10일"})["speaker"], "모찌")
        self.assertEqual(self.d.clean_ask({"scope": "app", "question": "안녕", "speaker": ["요피"]})["speaker"], "모찌")
        self.assertIn("speaker", self.d.ASK_SYSTEM)
        self.assertNotIn("'모찌'", self.d.ASK_SYSTEM)

    def test_pose_prompt_forbids_place_kind_words(self):
        self.assertIn("장소 종류", self.d.POSE_SYSTEM)

    def test_list_values_of_wrong_type_are_bad_request(self):
        from insight.errors import BadRequest

        for bad in [{"id": {"x": 1}, "text": "a"}, {"id": "total", "text": ["a"]}, ["total"]]:
            with self.assertRaises(BadRequest):
                self.d.clean_ask({"scope": "app", "question": "q", "notes": [bad]})
        for bad in [{"key": "s0", "theme": ["sea"], "season": "summer", "night": False},
                    {"key": "s0", "theme": "sea", "season": ["summer"], "night": False}]:
            with self.assertRaises(BadRequest):
                self.d.clean_scenes([bad])

    def test_odd_ai_shapes_are_dropped_not_raised(self):
        self.assertEqual(self.d.clean_names({"names": "오사카"}, [(34.7, 135.5)]), {})
        self.assertEqual(self.d.clean_names({"names": [{"i": 0, "name": "x", "kind": ["city"]}]}, [(34.7, 135.5)]), {})
        self.assertEqual(self.d.clean_placements({"placements": 3}, ["s0"]), {})
        self.assertEqual(self.d.clean_placements({"placements": [{"key": ["s0"], "slot": "path_left"}]}, ["s0"]), {})
        req = self.d.clean_ask({"scope": "app", "question": "{d1}은 어땠어?"})
        out = self.d.clean_answer({"answer": "좋았어", "expression": ["happy"], "sources": "d1", "used": None, "next": [1]}, req)
        self.assertEqual(out, {"answer": "좋았어", "expression": "neutral", "sources": [], "used": [], "next": []})
        self.assertEqual(self.d.clean_written({"items": [{"id": ["a"]}, "x"]}, {"items": [], "names": {}}), {})


class DiaryAiCallTest(SimpleTestCase):
    """AI 호출(_call)을 네트워크 없이 가짜 클라이언트로(GMS 키만 있을 때): 예외 종류별 이유 코드, 비용 기록, 실패도 계정 횟수에 센다."""

    def setUp(self):
        from insight.services import diary_ai

        self.d = diary_ai
        cache.clear()
        self.enterContext(override_settings(DIARY_AI_ENABLED=True, GMS_API_KEY="gms-test", ANTHROPIC_API_KEY=""))

    def _client(self, result=None, error=None):
        create = mock.Mock(side_effect=error) if error else mock.Mock(return_value=result)
        return mock.Mock(beta=mock.Mock(messages=mock.Mock(create=create))), create

    @staticmethod
    def _response(text, stop="end_turn", usage=(120, 30)):
        usage_obj = mock.Mock(input_tokens=usage[0], output_tokens=usage[1], cache_read_input_tokens=0) if usage else None
        return mock.Mock(model="claude-sonnet-5-5", stop_reason=stop, usage=usage_obj,
                         content=[mock.Mock(type="text", text=text)] if text is not None else [])

    def _run(self, **kw):
        client, create = self._client(**kw)
        with mock.patch.object(self.d, "_get_client", return_value=client), \
                mock.patch.object(self.d, "_record_usage") as usage, mock.patch.object(self.d, "_count_user") as count:
            try:
                out = self.d._ask_ai("key-1", "diary_ask", "sys", {"question": "q"}, {}, 100)
                err = None
            except ai.AiCallFailed as exc:
                out, err = None, str(exc)
        return out, err, usage, count, create

    def test_error_kinds_become_reason_codes_and_still_count(self):
        import anthropic

        try:
            import httpx2 as hx
        except ImportError:  # pragma: no cover - SDK 버전에 따라
            import httpx as hx
        req = hx.Request("POST", "https://example.invalid/v1/messages")
        cases = [
            (anthropic.RateLimitError("r", response=hx.Response(429, request=req), body=None), "rate_limited"),
            (anthropic.APIStatusError("s", response=hx.Response(502, request=req), body=None), "status_502"),
            (anthropic.APITimeoutError(request=req), "timeout"),
            (anthropic.APIConnectionError(request=req), "connection"),
            (anthropic.AnthropicError("odd"), "sdk_error"),
            (ValueError("secret text"), "ValueError"),
        ]
        for error, code in cases:
            cache.clear()
            out, err, usage, count, _ = self._run(error=error)
            self.assertEqual((out, err), (None, code))
            usage.assert_not_called()  # 응답이 없으면 비용도 없다
            count.assert_called_once()  # 그래도 계정 하루 횟수에는 센다

    def test_odd_responses_are_failures_with_cost_recorded(self):
        for response, code in [
            (self._response('{"answer": "a"}', stop="max_tokens"), "stop_max_tokens"),
            (self._response('{"answer": "a"}', stop="refusal"), "stop_refusal"),
            (self._response(None), "empty"),
            (self._response("not json"), "bad_json"),
            (self._response("[1, 2]"), "bad_json"),
            (mock.Mock(model="m", stop_reason="end_turn", usage=None, content=None), "bad_response"),
        ]:
            out, err, usage, count, _ = self._run(result=response)
            self.assertEqual((out, err), (None, code))
            usage.assert_called_once()
            self.assertFalse(usage.call_args.args[4] and code.startswith("stop_"))
            count.assert_called_once()

    def test_success_records_cost_and_count(self):
        out, err, usage, count, create = self._run(result=self._response('{"answer": "좋았어"}'))
        self.assertEqual((out, err), ({"answer": "좋았어"}, None))
        self.assertEqual(usage.call_args.args, ("diary_ask", "claude-sonnet-5-5", 120, 30, True))
        self.assertEqual(count.call_args.args, ("key-1", "claude-sonnet-5-5", 120, 30))
        sent = create.call_args.kwargs
        self.assertEqual(sent["output_config"]["effort"], "low")
        self.assertNotIn("key-1", str(sent))  # 계정 열쇠는 AI에 가지 않는다

    def test_place_names_through_fake_client(self):
        """place_names를 통째로 바꾸지 않고, GMS 클라이언트만 가짜로 바꿔 끝까지 돌린다."""
        text = '{"names": [{"i": 0, "name": "울루루", "country": "호주", "kind": "abroad"}]}'
        client, create = self._client(result=self._response(text))
        with mock.patch.object(self.d, "_get_client", return_value=client), mock.patch.object(self.d, "_why_not", return_value=None), \
                mock.patch.object(self.d, "_record_usage"), mock.patch.object(self.d, "_count_user"):
            out = self.d.place_names("key-1", self.d.clean_cells([{"lat": -25.3444, "lon": 131.0369}]))
        self.assertEqual(out["names"], [{"lat": -25.3, "lon": 131.0, "name": "울루루", "country": "호주", "kind": "abroad"}])
        body = create.call_args.kwargs["messages"][0]["content"]
        self.assertIn('"lat": -25.3', body)
        self.assertNotIn("25.344", body)


class QuestionTest(SimpleTestCase):
    """docs/contract/question-cases.json: 예시로 둘러보기(frontend)와 같은 문장으로 시험한다."""

    def test_shared_cases(self):
        import json
        from datetime import date

        from django.conf import settings

        from insight.services.query import understand

        path = settings.BASE_DIR.parent / "docs" / "contract" / "question-cases.json"
        doc = json.loads(path.read_text(encoding="utf-8"))
        today = date.fromisoformat(doc["today"])
        for case in doc["cases"]:
            plan = understand(case["text"], today)
            got = {**vars(plan), "from": plan.date_from and plan.date_from.isoformat(), "to": plan.date_to and plan.date_to.isoformat()}
            for key, want in case.items():
                if key != "text":
                    with self.subTest(case["text"], key=key):
                        self.assertEqual(got[key], want)


def chat_cases():
    import json

    from django.conf import settings

    return json.loads((settings.BASE_DIR.parent / "docs" / "contract" / "chat-cases.json").read_text(encoding="utf-8"))


class TalkTest(SimpleTestCase):
    """docs/contract/chat-cases.json: '그중 주말만'처럼 이어 묻는 말이 앞 조건을 이어받는지."""

    def test_shared_talks(self):
        from datetime import date

        from insight.services.query import converse

        doc = chat_cases()
        for case in doc["cases"]:
            with self.subTest(case["talk"]):
                plan, followed = converse(case["talk"], date.fromisoformat(doc["today"]))
                self.assertEqual((plan.kind, plan.labels, followed, plan.rest), (case["kind"], case["labels"], case["followed"], case["rest"]))

    def test_every_condition_can_be_taken_off(self):
        """화면의 조건 칩을 누르면 그 조건만 빠진다."""
        from datetime import date

        from insight.services.query import converse, groups

        doc = chat_cases()
        for case in doc["cases"]:
            plan = converse(case["talk"], date.fromisoformat(doc["today"]))[0]
            for one in groups(plan):
                with self.subTest(case["talk"], drop=one["drop"]):
                    left = converse([*case["talk"], one["drop"]], date.fromisoformat(doc["today"]))[0]
                    self.assertEqual([g["key"] for g in groups(left)], [g["key"] for g in groups(plan) if g["key"] != one["key"]])


class AnswerTest(SimpleTestCase):
    """2026-12-22 기준, 평일 8,000걸음·주말 4,000걸음을 56일 걸은 사람(12월 9일만 20,000걸음)."""

    def setUp(self):
        from datetime import date, timedelta

        self.today = date(2026, 12, 22)
        self.rows = []
        for i in range(1, 57):
            d = self.today - timedelta(days=i)
            weekend = d.weekday() >= 5
            steps = 20000 if d == date(2026, 12, 9) else 4000 if weekend else 8000
            self.rows.append({"date": d.isoformat(), "weekday": "월화수목금토일"[d.weekday()], "weekday_no": d.isoweekday(), "steps": steps,
                              "level": "보통", "weekend": weekend, "peak_hour": 14 if weekend else 19, "peak_day_part": "낮" if weekend else "저녁"})
        hourly = [{"hour": h, "avg_steps": 700 if h == 19 else 100 if h in (12, 13, 14) else 0} for h in range(24)]
        self.ov = {"me": {"window_start": "2026-11-24", "window_end": "2026-12-21", "avg_steps": 7500, "percentile": 72.4,
                          "vs_peer_pct": 19, "peer_eligible": True, "streak_days": 56}, "peers": {"peers": 60, "avg_steps": 6300}, "hourly": hourly}

    def ask(self, text):
        from insight.services import answers
        from insight.services.query import understand

        plan = understand(text, self.today)
        return answers.answer(plan, [r for r in self.rows if plan.matches(r)], self.rows, self.ov)

    def test_each_kind_gives_the_right_number(self):
        import json

        from django.conf import settings

        path = settings.BASE_DIR.parent / "docs" / "contract" / "answer-cases.json"
        for case in json.loads(path.read_text(encoding="utf-8"))["cases"]:
            text, part, value = case["text"], case["answer"], case["value"]
            with self.subTest(text):
                got = self.ask(text)
                self.assertIn(part, got["text"])
                self.assertEqual(got["facts"]["value"], value)

    def test_nothing_to_say(self):
        self.assertIsNone(self.ask("고양이"))
        self.assertIn("거리는 기록에 없어서", self.ask("몇 킬로 걸었어?")["text"])
        self.assertEqual(self.ask("3만 보 이상 걸은 날")["total"], 0)

    def test_shared_next_questions(self):
        from insight.services import answers
        from insight.services.query import converse

        for case in chat_cases()["nexts"]:
            with self.subTest(case["talk"]):
                plan, _ = converse(case["talk"], self.today)
                got = answers.answer(plan, [r for r in self.rows if plan.matches(r)], self.rows, self.ov)
                self.assertEqual(answers.nexts(plan if got else None, (got or {}).get("total", 0), self.rows, self.today, case["talk"][-1].rstrip("?!. ")), case["next"])

    def test_buddy_reply(self):
        from insight.services.answers import buddy_reply

        got = buddy_reply({"status": "ok", "buddies": [{"name": "모찌", "steps": 900}, {"name": "당근", "steps": 300}]})
        self.assertEqual((got["text"], got["facts"]["value"]), ("가장 많이 함께 걸은 친구는 모찌예요. 다음은 당근 순서예요.", 900))
        self.assertIn("불러오지 못했어요", buddy_reply({"status": "unavailable", "buddies": []})["text"])


class MateTest(SimpleTestCase):
    """docs/contract/mate-cases.json: 닉네임으로 묻는 말과 답을 예시로 둘러보기와 같은 표로 시험한다."""

    def setUp(self):
        import json

        from django.conf import settings

        self.doc = json.loads((settings.BASE_DIR.parent / "docs" / "contract" / "mate-cases.json").read_text(encoding="utf-8"))

    def test_shared_questions(self):
        from insight.services.mate import mate_names

        for case in self.doc["questions"]:
            with self.subTest(case["text"]):
                got, want = mate_names(case["text"]), case["names"]
                if want and want != "private":  # 후보가 더 있어도 되지만 이 순서로 들어 있어야 한다
                    self.assertEqual([n for n in got if n in want], want)
                else:
                    self.assertEqual(got, want)

    def test_shared_talks(self):
        """닉네임으로 물은 다음의 '그럼 두부는?'도 닉네임으로 알아듣는다."""
        from datetime import date

        from insight.services.mate import talk_names

        for case in self.doc["talks"]:
            with self.subTest(case["talk"]):
                said = talk_names(case["talk"], date(2026, 12, 22))
                got = [n for n in said.names if n in case["names"]] if isinstance(said.names, list) and case["names"] else said.names
                self.assertEqual((got, said.kept, said.why), (case["names"], case["kept"], case.get("why", False)))

    def test_what_may_go_to_ai(self):
        """닉네임일 수 있는 말은 AI에 보내지 않고, 걸음을 묻는 말은 닉네임 이야기 뒤에도 보낸다."""
        from datetime import date

        from insight.services.mate import talk_names

        first, today = "나랑 두부랑 비슷해?", date(2026, 12, 22)
        for text, doubt in (("두부 지난달 기록 알려줘", True), ("음 콩떡콩떡", True), ("왜 이번 달엔 적게 걸었을까", False), ("내 걸음 분석해줘", False), ("우와 신기하다", False)):
            with self.subTest(text):
                self.assertEqual(talk_names([first, text], today).doubt, doubt)
        said = talk_names([first, "지난달에 얼마나 걸었어?", "두부 걷는 거 어때?", "왜 그럴까"], today)
        self.assertEqual((said.plain, said.doubt), ([1], False))

    def test_nicknames_made_of_walking_words_do_not_block(self):
        from insight.services.mate import nicknames_in

        self.assertEqual(nicknames_in("달리는두부는 요즘 어때", ["달리는두부", "요즘", "두"]), ["달리는두부"])
        self.assertEqual(nicknames_in("주말 산책은 얼마나 했어?", ["산책", "주말"]), [])

    def test_partner(self):
        from insight.services.mate import partner

        for text, want in (("모찌랑 얼마나 걸었어?", "모찌"), ("하루랑 얼마나 걸었어?", "하루"), ("당근이랑 같이 몇 걸음 걸었어", "당근"), ("누구랑 제일 많이 걸었어?", None),
                           ("7월이랑 8월에 얼마나 걸었어", None), ("주말이랑 평일에 얼마나 걸었어?", None), ("나랑 두부랑 비슷해?", None)):
            with self.subTest(text):
                self.assertEqual(partner(text), want)

    def test_long_repeats_do_not_hang(self):
        """조사를 되풀이한 200자 질문에도 바로 답한다(정규식이 갈래를 끝없이 나누지 않게)."""
        import time

        from insight.services.mate import mate_names

        started = time.perf_counter()
        for q in ("나랑 밤" + "이랑" * 90 + "x 비슷해?", "두부님" + "이랑" * 90 + "x 비슷해?", "에는" * 95 + "x 비슷해?"):
            mate_names(q)
        self.assertLess(time.perf_counter() - started, 1)

    def test_questions_about_my_records_are_not_taken(self):
        import json

        from django.conf import settings
        from insight.services.mate import mate_names

        for name in ("question-cases.json", "answer-cases.json"):
            for case in json.loads((settings.BASE_DIR.parent / "docs" / "contract" / name).read_text(encoding="utf-8"))["cases"]:
                with self.subTest(case):
                    self.assertIsNone(mate_names(case["text"]))

    def test_shared_replies(self):
        from insight.services.mate import reply

        for case in self.doc["replies"]:
            with self.subTest(case["text"]):
                got = reply(case["got"], case.get("why", False))
                self.assertEqual(got["text"], case["text"])
                self.assertEqual(got["facts"] and [[b["label"], b["value"]] for b in got["facts"]["bars"]], case["bars"])


class FixedReplyTest(SimpleTestCase):
    """정해 둔 말로 답하는 질문(안전 · 인사). 화면의 예시(demo/fixed.js)와 같은 표로 시험한다."""

    def test_shared_cases(self):
        import json

        from django.conf import settings
        from insight.services.fixed import TEXTS, kind_of

        path = next(p for p in (settings.BASE_DIR.parent / "docs/contract/fixed-cases.json", settings.BASE_DIR / "docs/contract/fixed-cases.json") if p.exists())
        for case in json.loads(path.read_text())["questions"]:
            with self.subTest(case["text"]):
                self.assertEqual(kind_of(case["text"]), case["kind"])
                self.assertIn(case["kind"] or "secret", TEXTS)


class ChatGuardTest(SimpleTestCase):
    """AI 답의 확인: 지어낸 숫자, 새어 나온 지시문과 코드"""

    def test_worked_out_numbers(self):
        from insight.services.chat_ai import unknown_numbers

        src = ["7월 8,000걸음, 8월 7,000걸음, 12월 4일"]
        self.assertEqual(unknown_numbers("7월은 8,000걸음, 8월은 7,000걸음이라 1,000걸음, 14% 많아요.", src), set())
        self.assertEqual(unknown_numbers("7월은 8,000걸음, 8월은 7,000걸음이라 25% 많아요.", src), {("%", 25.0)})
        self.assertEqual(unknown_numbers("8,100걸음이에요.", src), {("걸음", 8100.0)})

    def test_leaks(self):
        from insight.services import chat_ai

        for text in ("```python\nprint(1)```", "https://example.com 을 보세요", "sk-ant-abc", "너는 웹 서비스 '댕댕 인사이트'의 AI 채팅 상담원이야. 로그인한 이용자 한 사람의", "find_days를 써요"):
            with self.subTest(text):
                self.assertTrue(chat_ai.leaks(text))
        for text in ("이번 달은 하루 평균 8,300걸음이에요.", "또래는 앱 이용자 가운데 최근 28일에 7일 이상 걸은 사람이에요. 나이로 나눈 것이 아니에요."):
            with self.subTest(text):
                self.assertFalse(chat_ai.leaks(text))

    def test_chart_needs_known_numbers(self):
        from insight.services.chat_ai import _chart

        raw = {"label": "달별 평균", "value": 8000, "unit": "걸음", "bar_unit": "걸음", "bars": [{"label": "7월", "value": 8000, "strong": True}, {"label": "8월", "value": 7000, "strong": False}]}
        self.assertEqual([b["strong"] for b in _chart(raw, ["8,000걸음 7,000걸음"])["bars"]], [True, False])
        self.assertIsNone(_chart(raw, ["8,000걸음"]))
        self.assertIsNone(_chart(None, []))


class StreakTest(SimpleTestCase):
    def test_yesterday_off_breaks_it_but_today_may_be_empty(self):
        from datetime import date, timedelta

        from insight.services.stats import count_streak

        today = date(2026, 12, 22)
        back = lambda *ns: {today - timedelta(days=n) for n in ns}  # noqa: E731
        self.assertEqual(count_streak(back(*range(1, 41)), today), 40)  # 28일에서 멈추지 않는다
        self.assertEqual(count_streak(back(0, 1, 2), today), 3)
        self.assertEqual(count_streak(back(2, 3, 4), today), 0)
