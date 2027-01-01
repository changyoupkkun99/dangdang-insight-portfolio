import hashlib
import hmac

import pytest

from insight_collector.userkey import UserKeyer, is_user_key, make_user_key


def test_known_vector_pins_byte_encoding():
    # 위키백과 HMAC_SHA256 예시: key="key", msg="The quick brown fox jumps over the lazy dog"
    assert make_user_key("key", "The quick brown fox jumps over the lazy dog") == (
        "f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8"
    )


def test_pepper_hex_string_is_used_as_utf8_text_not_decoded():
    pepper = "00ff" * 16
    uid = "uid-example-1"
    expected = hmac.new(pepper.encode("utf-8"), uid.encode("utf-8"), hashlib.sha256).hexdigest()
    assert make_user_key(pepper, uid) == expected
    decoded = hmac.new(bytes.fromhex(pepper), uid.encode("utf-8"), hashlib.sha256).hexdigest()
    assert make_user_key(pepper, uid) != decoded


def test_output_is_64_lowercase_hex():
    key = make_user_key("pepper", "한글UID")
    assert is_user_key(key)
    assert key == key.lower() and len(key) == 64


def test_empty_inputs_rejected():
    with pytest.raises(ValueError):
        make_user_key("", "uid")
    with pytest.raises(ValueError):
        make_user_key("p", "")


def test_keyer_memoizes_and_matches():
    keyer = UserKeyer("p")
    assert keyer("a") == make_user_key("p", "a")
    assert keyer("a") is keyer("a")
