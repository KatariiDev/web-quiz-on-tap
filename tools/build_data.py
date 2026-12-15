#!/usr/bin/env python3
"""Sinh data.js từ đề gốc trong data/raw/ và giải thích trong data/explanations*.json.

Mỗi file đề: phần đầu ghi đáp án đúng, sau đó các dòng câu hỏi dạng
"số | mã câu | nội dung | a. ... | b. ... | c. ... | d. ...".

Luyện tập 1–5 giữ nguyên thành 5 bộ đầu. Câu hỏi tích lũy thêm (vòng đề
LMS bổ sung, bộ PDF chương 6–10) được khử trùng theo nội dung với toàn bộ
ngân hàng đã có, rồi gom thành từng bộ "Đề bổ sung" đủ 50 câu.
Chạy: python3 tools/build_data.py
"""

import json
import re
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "data" / "raw"
DATA_DIR = ROOT / "data"
OUTPUT = ROOT / "data.js"

QUESTIONS_PER_SET = 50

# (file đề, tiền tố id câu, tiêu đề bộ, phụ đề) — 5 bộ gốc giữ nguyên id cũ
# để không mất tiến độ đã lưu trên trình duyệt.
BASE_SETS = [
    ("luyen-tap-1.txt", "lt1", "Luyện tập 1", "CLO1, CLO2"),
    ("luyen-tap-2.txt", "lt2", "Luyện tập 2", "CLO1, CLO2"),
    ("luyen-tap-3.txt", "lt3", "Luyện tập 3", "CLO2, CLO3"),
    ("luyen-tap-4.txt", "lt4", "Luyện tập 4", "CLO2, CLO3"),
    ("luyen-tap-5.txt", "lt5", "Luyện tập 5", "Tổng hợp"),
]

# Nguồn câu tích lũy thêm, theo thứ tự gom vào các bộ bổ sung.
EXTRA_SOURCES = [
    ("luyen-tap-1-r2.txt", "lt1-r2"),
    ("luyen-tap-2-r2.txt", "lt2-r2"),
    ("luyen-tap-3-r2.txt", "lt3-r2"),
    ("luyen-tap-4-r2.txt", "lt4-r2"),
    ("chuong-6.txt", "c6"),
    ("chuong-7.txt", "c7"),
    ("chuong-8.txt", "c8"),
    ("chuong-9.txt", "c9"),
    ("chuong-10.txt", "c10"),
]


def normalize_question(text):
    text = unicodedata.normalize("NFC", text).lower()
    text = re.sub(r"[^\w\s]", " ", text, flags=re.UNICODE)
    return re.sub(r"\s+", " ", text).strip()


def parse_answers(lines, source_name, expected_count):
    """Đọc bảng đáp án ở đầu file, trả về dict {số câu: chỉ số 0-3}."""
    for line in lines:
        if not line.startswith("Đáp án đúng"):
            continue
        if "cả 50 câu đều là b" in line:
            return {n: 1 for n in range(1, QUESTIONS_PER_SET + 1)}
        answers = {}
        for num, letter in re.findall(r"\b(\d{1,3})([a-d])\b", line):
            answers[int(num)] = ord(letter) - ord("a")
        if len(answers) != expected_count:
            raise ValueError(
                f"{source_name}: bảng đáp án có {len(answers)} câu, "
                f"đề có {expected_count} câu"
            )
        return answers
    raise ValueError(f"{source_name}: không tìm thấy dòng đáp án đúng")


def parse_question_line(line, source_name):
    parts = [p.strip() for p in line.split(" | ")]
    if len(parts) < 7:
        raise ValueError(f"{source_name}: dòng câu hỏi thiếu cột: {line[:80]}")
    number = int(parts[0])
    code = parts[1]
    # Bốn phương án là bốn cột bắt đầu bằng a./b./c./d. theo thứ tự;
    # cột thừa phía sau (tick sẵn ở Luyện tập 5) bị bỏ qua.
    option_at = []
    for idx, part in enumerate(parts):
        expected = "abcd"[len(option_at)] + ". " if len(option_at) < 4 else None
        if expected and part.startswith(expected):
            option_at.append(idx)
    if len(option_at) != 4:
        raise ValueError(f"{source_name} câu {number}: không đủ 4 phương án a-d")
    question = " | ".join(parts[2 : option_at[0]]).strip()
    options = []
    for idx in option_at:
        text = parts[idx][3:].strip()
        text = re.sub(r"\s*\[cụt\]\s*$", "", text)
        options.append(text)
    if any(not option for option in options):
        raise ValueError(f"{source_name} câu {number}: có phương án rỗng")
    return number, code, question, options


def load_source(filename, id_prefix, explanations):
    path = RAW_DIR / filename
    lines = path.read_text(encoding="utf-8").splitlines()
    question_lines = [line for line in lines if re.match(r"^\d+ \| ", line)]
    answers = parse_answers(lines, filename, len(question_lines))
    questions = []
    for line in question_lines:
        number, code, question, options = parse_question_line(line, filename)
        qid = f"{id_prefix}-q{number}"
        questions.append(
            {
                "id": qid,
                "number": number,
                "code": code,
                "question": question,
                "options": options,
                "answer": answers[number],
                "explanation": explanations.get(qid, ""),
            }
        )
    numbers = [q["number"] for q in questions]
    if numbers != list(range(1, len(questions) + 1)):
        raise ValueError(f"{filename}: số câu không chạy liên tục từ 1")
    return questions


def main():
    explanations = {}
    for path in sorted(DATA_DIR.glob("explanations*.json")):
        explanations.update(json.loads(path.read_text(encoding="utf-8")))

    sets = []
    seen_texts = set()

    for filename, id_prefix, title, subtitle in BASE_SETS:
        questions = load_source(filename, id_prefix, explanations)
        if len(questions) != QUESTIONS_PER_SET:
            raise ValueError(f"{filename}: đọc được {len(questions)} câu, cần 50")
        set_id = len(sets) + 1
        for q in questions:
            q["set"] = set_id
            seen_texts.add(normalize_question(q["question"]))
        sets.append(
            {"id": set_id, "title": title, "subtitle": subtitle, "questions": questions}
        )

    extra = []
    dropped = 0
    for filename, id_prefix in EXTRA_SOURCES:
        for q in load_source(filename, id_prefix, explanations):
            key = normalize_question(q["question"])
            if key in seen_texts:
                dropped += 1
                continue
            seen_texts.add(key)
            extra.append(q)

    for start in range(0, len(extra), QUESTIONS_PER_SET):
        chunk = extra[start : start + QUESTIONS_PER_SET]
        set_id = len(sets) + 1
        for position, q in enumerate(chunk, start=1):
            q["set"] = set_id
            q["number"] = position
        title = f"Đề bổ sung {set_id - len(BASE_SETS)}"
        subtitle = (
            "Câu hỏi tích lũy thêm"
            if len(chunk) == QUESTIONS_PER_SET
            else "Đang tích lũy thêm câu"
        )
        sets.append(
            {"id": set_id, "title": title, "subtitle": subtitle, "questions": chunk}
        )

    total = sum(len(s["questions"]) for s in sets)
    missing = [q["id"] for s in sets for q in s["questions"] if not q["explanation"]]
    payload = json.dumps({"sets": sets}, ensure_ascii=False, indent=1)
    OUTPUT.write_text(
        "// Sinh tự động bởi tools/build_data.py — đừng sửa tay.\n"
        f"const QUIZ_DATA = {payload};\n",
        encoding="utf-8",
    )
    print(
        f"Đã ghi {OUTPUT}: {len(sets)} bộ, {total} câu "
        f"({len(extra)} câu bổ sung sau khử trùng, bỏ {dropped} câu trùng)."
    )
    for s in sets:
        print(f"  Bộ {s['id']}: {s['title']} — {len(s['questions'])} câu")
    if missing:
        print(f"Cảnh báo: {len(missing)} câu chưa có giải thích: {missing[:5]}...")
    return 0


if __name__ == "__main__":
    sys.exit(main())
