"""
translate.py - the "Translation" choice in the model picker.

NVIDIA's Riva Translate 4B Instruct v2 translates between English and 36 other
languages (Hindi is the only Indian one). What it needs, found by testing:
  - the language pair as a short tag in the system message, e.g. "en-fr" or "hi-en"
    (a sentence such as "translate from English to French" gave German);
  - one line at a time: given several lines it quietly drops some of them;
  - English on one side: Spanish -> Hindi directly loses meaning, so such pairs go
    through English (Spanish -> English -> Hindi). For "X -> English" the X in the
    tag hardly matters, so the source language doesn't have to be known exactly.
It answers in well under a second, so the lines are sent one after another.

People pick the language in the chat box ("to French"), or start the message with
it: "to Hindi: good morning", "French: thank you", "translate hello to Japanese".
A picture sent with Translation: the picture reader copies its text, which is then
translated.
"""

import difflib
import logging
import os
import re
import time

import openai
from openai import OpenAI

import llm  # loads backend/.env; knows NVIDIA's "busy" answers
import media  # MediaError (problems in plain words) and the picture reader

ID = "translation"
NAME = os.getenv("TRANSLATION_NAME") or "Translation"
DESCRIPTION = os.getenv("TRANSLATION_DESCRIPTION") or "Translates between English and 36 languages, including Hindi"
BASE_URL = os.getenv("TRANSLATION_BASE_URL") or llm.LLM_BASE_URL
API_KEY = os.getenv("TRANSLATION_API_KEY") or ""
MODEL = os.getenv("TRANSLATION_MODEL") or "nvidia/riva-translate-4b-instruct-v2"

MAX_CHARS = 4000  # per message
MAX_LINES = 40  # lines with words in them
MAX_PIECE = 800  # longer lines are sent in parts, split at sentence ends
TRIES = 4  # per piece, when NVIDIA says it's busy
RETRY_SECONDS = 3  # then 6, 9: NVIDIA's free tier allows about 40 requests a minute

logger = logging.getLogger("nemotron-chat")

# code -> (name shown in the chat box, other names people may type). English and Hindi
# first, then A-Z. The codes are the ones Riva Translate's tags use ("en-zh-cn").
LANGUAGES = {
    "en": ("English", []),
    "hi": ("Hindi", ["हिन्दी", "हिंदी"]),
    "ar": ("Arabic", ["العربية"]),
    "bg": ("Bulgarian", ["български"]),
    "zh-cn": ("Chinese (Simplified)", ["chinese", "simplified chinese", "mandarin", "中文", "简体中文"]),
    "zh-tw": ("Chinese (Traditional)", ["traditional chinese", "繁體中文"]),
    "hr": ("Croatian", ["hrvatski"]),
    "cs": ("Czech", ["čeština"]),
    "da": ("Danish", ["dansk"]),
    "nl": ("Dutch", ["nederlands"]),
    "et": ("Estonian", ["eesti"]),
    "fi": ("Finnish", ["suomi"]),
    "fr": ("French", ["français", "francais"]),
    "de": ("German", ["deutsch"]),
    "el": ("Greek", ["ελληνικά"]),
    "hu": ("Hungarian", ["magyar"]),
    "id": ("Indonesian", ["bahasa indonesia", "bahasa"]),
    "it": ("Italian", ["italiano"]),
    "ja": ("Japanese", ["日本語"]),
    "ko": ("Korean", ["한국어"]),
    "lv": ("Latvian", ["latviešu"]),
    "lt": ("Lithuanian", ["lietuvių"]),
    "no": ("Norwegian", ["norsk"]),
    "pl": ("Polish", ["polski"]),
    "pt-br": ("Portuguese (Brazil)", ["portuguese", "brazilian portuguese", "português", "portugues"]),
    "pt-pt": ("Portuguese (Portugal)", ["european portuguese"]),
    "ro": ("Romanian", ["română", "romana"]),
    "ru": ("Russian", ["русский"]),
    "sk": ("Slovak", ["slovenčina"]),
    "sl": ("Slovenian", ["slovenščina", "slovene"]),
    "es-es": ("Spanish (Spain)", ["european spanish", "castilian"]),
    "es-us": ("Spanish (Latin America)", ["spanish", "español", "espanol", "latin american spanish", "mexican spanish"]),
    "sv": ("Swedish", ["svenska"]),
    "th": ("Thai", ["ไทย"]),
    "tr": ("Turkish", ["türkçe", "turkce"]),
    "uk": ("Ukrainian", ["українська"]),
    "vi": ("Vietnamese", ["tiếng việt", "tieng viet"]),
}

# Languages people may ask for that Riva Translate doesn't know
NOT_SUPPORTED = {
    "tamil": "Tamil", "தமிழ்": "Tamil", "telugu": "Telugu", "తెలుగు": "Telugu", "kannada": "Kannada",
    "ಕನ್ನಡ": "Kannada", "malayalam": "Malayalam", "മലയാളം": "Malayalam", "bengali": "Bengali", "bangla": "Bengali",
    "বাংলা": "Bengali", "marathi": "Marathi", "मराठी": "Marathi", "gujarati": "Gujarati", "ગુજરાતી": "Gujarati",
    "punjabi": "Punjabi", "ਪੰਜਾਬੀ": "Punjabi", "urdu": "Urdu", "اردو": "Urdu", "odia": "Odia", "oriya": "Odia",
    "assamese": "Assamese", "konkani": "Konkani", "sanskrit": "Sanskrit", "sinhala": "Sinhala", "nepali": "Nepali",
    "hebrew": "Hebrew", "persian": "Persian", "farsi": "Persian", "swahili": "Swahili", "malay": "Malay",
    "filipino": "Filipino", "tagalog": "Filipino", "burmese": "Burmese", "khmer": "Khmer", "lao": "Lao",
    "amharic": "Amharic", "armenian": "Armenian", "georgian": "Georgian", "icelandic": "Icelandic",
    "irish": "Irish", "welsh": "Welsh", "latin": "Latin", "serbian": "Serbian", "catalan": "Catalan",
    "basque": "Basque", "afrikaans": "Afrikaans", "albanian": "Albanian", "macedonian": "Macedonian",
}

# Scripts of languages it can't read: (first, last, language)
_OTHER_SCRIPTS = [
    (0x0B80, 0x0BFF, "Tamil"), (0x0C00, 0x0C7F, "Telugu"), (0x0C80, 0x0CFF, "Kannada"),
    (0x0D00, 0x0D7F, "Malayalam"), (0x0980, 0x09FF, "Bengali"), (0x0A00, 0x0A7F, "Punjabi"),
    (0x0A80, 0x0AFF, "Gujarati"), (0x0B00, 0x0B7F, "Odia"), (0x0D80, 0x0DFF, "Sinhala"),
    (0x0590, 0x05FF, "Hebrew"), (0x0530, 0x058F, "Armenian"), (0x10A0, 0x10FF, "Georgian"),
    (0x1000, 0x109F, "Burmese"), (0x1780, 0x17FF, "Khmer"), (0x0E80, 0x0EFF, "Lao"), (0x1200, 0x137F, "Amharic"),
]
# Scripts that tell the source language well enough for the tag
_SOURCE_SCRIPTS = [
    (0x3040, 0x30FF, "ja"), (0xAC00, 0xD7AF, "ko"), (0x1100, 0x11FF, "ko"), (0x4E00, 0x9FFF, "zh"),
    (0x0600, 0x06FF, "ar"), (0x0900, 0x097F, "hi"), (0x0E00, 0x0E7F, "th"), (0x0370, 0x03FF, "el"),
    (0x0400, 0x04FF, "ru"),
]

# Common words that are English and rarely anything else
_ENGLISH = set(
    "the and is are were been be this that these those you your yours he she they them their we our "
    "it its what which who whom how why when where does did doesn't don't didn't isn't aren't not have has "
    "had there here then than just about would should could will shall can't cannot from with for of "
    "my me please thanks thank hello hi yes good morning evening night today tomorrow yesterday "
    "to at love home like want need know get going very much some any all time day work people make "
    "see think look take give tell said say after before because but or".split()
)


def _norm(name):
    return re.sub(r"\s+", " ", re.sub(r"[()]", " ", name.lower())).strip()


_NAMES = {}
for _code, (_name, _aliases) in LANGUAGES.items():
    for _n in (_name, *_aliases):
        _NAMES[_norm(_n)] = _code


def language_code(name):
    """The code for a language name people typed ("french", "Hindi", "日本語"), or None."""
    return _NAMES.get(_norm(name))


def name_of(code):
    return LANGUAGES[code][0]


# ---------------------------------------------------------------------------
# Reading the message: which language, and what text
# ---------------------------------------------------------------------------

# A language name of up to four words: "Hindi", "simplified Chinese", "Portuguese (Brazil)"
_LANG = r"(?P<lang>[^\W\d_][^\W\d_()]*(?:(?: \(| |\()[^\W\d_()]+\)?){0,3})"
_QUOTES = "\"'“”‘’«»「」"
_PATTERNS = [
    # "to French: good morning", "translate into Hindi - hello", "in Japanese, thank you"
    re.compile(r"^\s*(?:please\s+)?(?:translate\s+)?(?:(?:this|it|that|the following)\s+)?(?:to|into|in)\s+"
               + _LANG + r"\s*[:\-–—,]\s*(?P<rest>.+)$", re.I | re.S),
    # "French: good morning"
    re.compile(r"^\s*" + _LANG + r"\s*:\s*(?P<rest>.+)$", re.I | re.S),
    # "translate good morning to French"
    re.compile(r"^\s*(?:please\s+)?translate\s+(?P<rest>.+?)\s+(?:to|into|in)\s+" + _LANG + r"\s*[.!?]?\s*$", re.I | re.S),
    # "how do you say thank you in Japanese?", "what is good morning in Hindi"
    re.compile(r"^\s*(?:how\s+do\s+(?:you|i|we)\s+say|what\s+is|what's)\s+(?P<rest>.+?)\s+in\s+" + _LANG
               + r"\s*[.!?]?\s*$", re.I | re.S),
]


# Only a language, e.g. the words sent with a picture: "to French", "in Hindi please", "Japanese"
_ONLY_LANG = re.compile(r"^\s*(?:please\s+)?(?:translate\s+)?(?:(?:this|it|that)\s+)?(?:(?:to|into|in)\s+)?"
                        + _LANG + r"(?:\s+please)?\s*[.!?]?\s*$", re.I)


def parse(text, target, picture=False):
    """
    (target code, text to translate, unsupported language or None). A language named at
    the start of the message ("to Hindi: ...") wins over the one picked in the chat box.
    With a picture the words are only instructions: "to French" picks the language.
    """
    if picture:
        m = _ONLY_LANG.match(re.sub(r"\s*\bplease\b\s*[.!?]?\s*$", "", text, flags=re.I))
        lang = _norm(m.group("lang")) if m else ""
        if lang in NOT_SUPPORTED:
            return target, "", NOT_SUPPORTED[lang]
        return language_code(lang) or target, "", None
    for pattern in _PATTERNS:
        m = pattern.match(text)
        if not m:
            continue
        lang = _norm(m.group("lang"))
        rest = m.group("rest").strip()
        if len(rest) >= 2 and rest[0] in _QUOTES and rest[-1] in _QUOTES:
            rest = rest[1:-1].strip()
        if lang in NOT_SUPPORTED:
            return target, rest, NOT_SUPPORTED[lang]
        code = language_code(lang)
        if code and rest:
            return code, rest, None
    return target, text.strip(), None


def _letters(text):
    return [ch for ch in text if ch.isalpha()]


def unreadable_script(text):
    """The language whose script most of the letters are in, if Riva Translate can't read it."""
    letters = _letters(text)
    if not letters:
        return None
    for first, last, language in _OTHER_SCRIPTS:
        if sum(1 for ch in letters if first <= ord(ch) <= last) > len(letters) * 0.3:
            return language
    return None


def guess_source(text):
    """A source code for the tag, from the script. Latin text gets "de": for X -> English
    the tag's source hardly matters (tested with French, Japanese, Hindi)."""
    letters = _letters(text)
    best, count = "de", 0
    for first, last, code in _SOURCE_SCRIPTS:
        n = sum(1 for ch in letters if first <= ord(ch) <= last)
        if n > count:
            best, count = code, n
    if best == "zh" and any(0x3040 <= ord(ch) <= 0x30FF for ch in letters):
        best = "ja"  # Japanese mixes kana with Chinese characters
    return best if count >= max(1, len(letters) * 0.3) else "de"


def looks_english(text):
    words = re.findall(r"[^\W\d_]+(?:'[^\W\d_]+)?", text.lower())
    if not words:
        return True
    plain = [w for w in words if w.isascii()]
    if len(plain) < len(words) * 0.85:
        return False
    if len(words) <= 2:
        return True  # "Hello", "Thank you"
    return sum(1 for w in plain if w in _ENGLISH) >= max(1, len(words) // 7)


def _same(a, b):
    """Nearly the same text (the model hands back text that is already in that language)."""
    clean = lambda s: " ".join(re.findall(r"[^\W_]+", s.lower()))  # noqa: E731
    return difflib.SequenceMatcher(None, clean(a), clean(b)).ratio() >= 0.95


# ---------------------------------------------------------------------------
# Talking to the model
# ---------------------------------------------------------------------------

_client = None


def problem():
    if not API_KEY or "your-key-here" in API_KEY:
        return "TRANSLATION_API_KEY is not set. Put the API key in backend/.env, then restart the backend."
    return None


def public():
    """What the browser may know (never the key), with the languages for the chat box."""
    return {"id": ID, "name": NAME, "description": DESCRIPTION, "ready": problem() is None, "kind": "translate",
            "languages": [{"code": code, "name": name} for code, (name, _) in LANGUAGES.items()]}


def ask(tag, text):
    """One piece of text through Riva Translate; asks again when NVIDIA is busy."""
    global _client
    if _client is None:
        _client = OpenAI(base_url=BASE_URL, api_key=API_KEY or "not-set", max_retries=0,
                         timeout=openai.Timeout(60.0, connect=10.0))
    for attempt in range(1, TRIES + 1):
        try:
            r = _client.chat.completions.create(
                model=MODEL, temperature=0, max_tokens=2048,
                messages=[{"role": "system", "content": tag}, {"role": "user", "content": text}])
            return (r.choices[0].message.content or "").strip()
        except openai.APIStatusError as exc:
            if not llm._busy(exc) or attempt == TRIES:
                raise
            logger.warning("Translation is busy (HTTP %s); asking again.", exc.status_code)
            time.sleep(RETRY_SECONDS * attempt)


def _friendly(exc):
    if isinstance(exc, openai.APIStatusError):
        if llm._busy(exc):
            return "Translation is busy right now (NVIDIA's free service). Please try again in a minute."
        if exc.status_code in (401, 403):
            return "The Translation API key isn't accepted. Check TRANSLATION_API_KEY in backend/.env."
        if exc.status_code == 404:
            return f"NVIDIA can't find the translation model ({MODEL}). Check TRANSLATION_MODEL in backend/.env."
        return f"NVIDIA's translation service answered with an error ({exc.status_code}). Please try again."
    return "Couldn't reach NVIDIA's translation service. Please try again."


# A line: its indent and list / heading / quote marks are kept, the words are translated
_LINE = re.compile(r"^(\s*(?:(?:[-*•+]|\d{1,3}[.)])\s+|#{1,6}\s+|>\s*)*)(.*?)(\s*)$")
_SENTENCE_END = re.compile(r"(?<=[.!?।])\s+|(?<=[。！？])")


def _pieces(text):
    """A long line in parts of at most MAX_PIECE characters, split at sentence ends."""
    if len(text) <= MAX_PIECE:
        return [text]
    parts, current = [], ""
    for sentence in _SENTENCE_END.split(text):
        if current and len(current) + len(sentence) + 1 > MAX_PIECE:
            parts.append(current)
            current = ""
        current = f"{current} {sentence}".strip() if current else sentence
        while len(current) > MAX_PIECE:  # one very long sentence
            parts.append(current[:MAX_PIECE])
            current = current[MAX_PIECE:]
    if current:
        parts.append(current)
    return parts


READ_TEXT = (
    "Copy all the text in this picture exactly as it is written, in its own language, keeping the line "
    "breaks. Reply with the text only. If there is no text in the picture, reply with exactly: NO TEXT"
)


def _not_supported(language):
    return (f"Translation can't do {language} yet: it knows English and 36 other languages, and Hindi is "
            f"the only Indian one. For {language}, pick Nemotron 3 Ultra in the model menu and ask "
            f"“Translate to {language}: …”. It's slower, but it knows {language}.")


def run(text, target=None, picture=None):
    """
    Translate a chat message. Yields (kind, text) like llm.stream_chat:
        ("status", "Translating to French")   while working
        ("answer", "...")                       the translation, a line at a time
        ("thinking", "Translated to French")    shown above the answer
    Problems people can act on come as media.MediaError, in plain words.
    """
    target, text, unsupported = parse(text or "", target if target in LANGUAGES else "en", picture is not None)
    if unsupported:
        yield "answer", _not_supported(unsupported)
        return
    if picture is not None:
        yield "status", "Reading the text in your picture"
        found = media._vision([{"type": "text", "text": READ_TEXT}, media._image_part(picture)])
        if found.strip().strip(".").upper() == "NO TEXT":
            raise media.MediaError("I couldn't find any text to translate in that picture.")
        text = found.strip()
    if not _letters(text):
        raise media.MediaError("Please type the words you want to translate.")
    lines = text.split("\n")
    if len(text) > MAX_CHARS or sum(1 for line in lines if _letters(line)) > MAX_LINES:
        raise media.MediaError(f"That's a lot of text. Please send up to about {MAX_CHARS:,} characters "
                               f"({MAX_LINES} lines) at a time.")
    language = unreadable_script(text)
    if language:
        yield "answer", _not_supported(language).replace("can't do", "can't read", 1)
        return

    name = name_of(target)
    yield "status", f"Translating to {name}"
    english = looks_english(text)
    source = guess_source(text)
    joiner = "" if target in ("ja", "zh-cn", "zh-tw") else " "
    done = {}  # the same line twice is translated once

    def translate(words):
        if words not in done:
            parts = []
            for piece in _pieces(words):
                if target == "en":
                    parts.append(ask(f"{source}-en", piece))
                else:
                    if not english:  # through English: Spanish -> English -> Hindi
                        piece = ask(f"{source}-en", piece)
                    parts.append(ask(f"en-{target}", piece))
            done[words] = joiner.join(parts)
        return done[words]

    out, checked, in_code = [], False, False
    try:
        for i, line in enumerate(lines):
            if line.lstrip().startswith("```"):
                in_code = not in_code
            m = _LINE.match(line)
            if in_code or line.lstrip().startswith("```") or not _letters(m.group(2)):
                result = line  # code, numbers, symbols, empty lines: kept as they are
            else:
                result = m.group(1) + translate(m.group(2)) + m.group(3)
                if not checked:
                    checked = True
                    # The first real sentence came back the same: it's already in that language
                    if len(m.group(2).split()) >= 3 and _same(result, line):
                        yield "answer", (f"This already looks like {name}. Pick another language next to the "
                                         f"model name, or start your message with “to Hindi:” (any language).")
                        return
            out.append(result)
            if checked or i == len(lines) - 1:
                yield "answer", "\n".join(out) + ("" if i == len(lines) - 1 else "\n")
                out = []
    except (openai.APIStatusError, openai.APIConnectionError) as exc:
        llm.log_error(exc)
        raise media.MediaError(_friendly(exc)) from None
    yield "thinking", f"Translated to {name}"
