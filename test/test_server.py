"""Checks Gemini scoring without calling Google. Run: py -3 -m unittest discover test"""
import io
import json
import re
import sys
import unittest
import urllib.error
from pathlib import Path
from unittest import mock

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import server  # noqa: E402


def questions(name):
    text = (server.ROOT / "content" / name).read_text(encoding="utf-8-sig")
    return re.findall(r"^\? [123]\s*\|\s*(.+?)\s*$", text, re.M)


GENERAL = questions("1-languages.txt")[0]
OWN = questions("6-your-work.txt")[0]


def item(question=GENERAL, answer="The hash picks a bucket.", points=("The hash picks a bucket", "equals finds the key")):
    return {"question": question, "answer": answer, "points": list(points)}


def verdict(number, value, quote="", why="Because."):
    return {"number": number, "quote": quote, "why": why, "verdict": value}


def reply(*items):
    out = {"items": [{"number": n, "points": p, "good": "g", "improve": "i", "followup": "f"} for n, p in enumerate(items, 1)]}
    return {"candidates": [{"content": {"parts": [{"text": "thinking", "thought": True}, {"text": json.dumps(out)}]}}]}


GOOD = [verdict(1, "yes", "The hash picks a bucket."), verdict(2, "no")]


@mock.patch.object(server, "GEMINI_KEY", "test-key")
class Score(unittest.TestCase):
    def score(self, items, answer):
        with mock.patch.object(server, "gemini", return_value=answer) as call:
            return server.score({"items": items})["results"], call

    def test_verdicts_come_back_in_order(self):
        results, _ = self.score([item()], reply(GOOD[::-1]))
        self.assertEqual([p["verdict"] for p in results[0]["points"]], ["yes", "no"])
        self.assertEqual(results[0]["improve"], "i")

    def test_yes_needs_words_from_the_answer(self):
        for quote in ("", "equals finds the key"):
            results, _ = self.score([item()], reply([verdict(1, "yes", quote), verdict(2, "no")]))
            self.assertEqual((results[0]["points"][0]["verdict"], results[0]["points"][0]["quote"]), ("partly", ""))

    def test_own_work_is_never_sent(self):
        results, call = self.score([item(OWN), item("A question that is not in the files")], None)
        self.assertEqual(results, [None, None])
        call.assert_not_called()

    def test_mixed_list_sends_only_general_questions(self):
        results, call = self.score([item(OWN, "secret words"), item()], reply(GOOD))
        self.assertIsNone(results[0])
        self.assertEqual(results[1]["points"][0]["verdict"], "yes")
        self.assertNotIn("secret words", json.dumps(call.call_args.args[0]))

    def test_private_words_stay_here(self):
        real = Path.read_text
        fake = lambda path, *a, **k: "Acme\n" if path.name == "private-words.list" else real(path, *a, **k)
        with mock.patch.object(Path, "read_text", fake):
            self.assertFalse(server.can_share(item(answer="At ACME we did this")))
            self.assertTrue(server.can_share(item(answer="An acmeist poem")))

    def test_unusable_replies_are_refused(self):
        text = lambda t: {"candidates": [{"content": {"parts": [{"text": t}]}}]}
        for bad in ({}, {"candidates": []}, text("not json"), text("[]"), text("{}"), reply(GOOD[:1]), reply([verdict(1, "maybe"), GOOD[1]])):
            with self.assertRaises(server.Problem):
                self.score([item()], bad)

    def test_bad_requests_are_refused(self):
        for bad in ({}, {"items": [1]}, {"items": [{"question": "x"}]}, []):
            with self.assertRaises(server.Problem):
                server.score(bad)


@mock.patch.object(server, "GEMINI_KEY", "test-key")
class Errors(unittest.TestCase):
    def test_errors_never_show_the_key(self):
        for code in (400, 401, 403, 404, 429, 418):
            error = urllib.error.HTTPError("https://x", code, "test-key", {}, io.BytesIO(b"test-key"))
            with mock.patch("urllib.request.urlopen", side_effect=error), self.assertRaises(server.Problem) as caught:
                server.gemini({})
            self.assertNotIn("test-key", str(caught.exception))

    def test_busy_is_tried_twice(self):
        busy = urllib.error.HTTPError("https://x", 503, "busy", {}, io.BytesIO())
        with mock.patch("urllib.request.urlopen", side_effect=[busy, io.BytesIO(b'{"ok": 1}')]), mock.patch("time.sleep"):
            self.assertEqual(server.gemini({}), {"ok": 1})

    def test_no_connection(self):
        with mock.patch("urllib.request.urlopen", side_effect=OSError) as call, mock.patch("time.sleep"), mock.patch("builtins.print"), self.assertRaises(server.Problem):
            server.gemini({})
        self.assertEqual(call.call_count, 2)

    def test_timeout_is_tried_twice_and_named(self):
        for error in (TimeoutError(), urllib.error.URLError(TimeoutError())):
            with mock.patch("urllib.request.urlopen", side_effect=error) as call, mock.patch("time.sleep"), mock.patch("builtins.print"), self.assertRaises(server.Problem) as caught:
                server.gemini({})
            self.assertEqual(call.call_count, 2)
            self.assertIn("too long", str(caught.exception))


class NoKey(unittest.TestCase):
    def test_needs_a_key(self):
        with mock.patch.object(server, "GEMINI_KEY", ""), self.assertRaises(server.Problem):
            server.score({"items": [item()]})


if __name__ == "__main__":
    unittest.main()
