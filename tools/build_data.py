#!/usr/bin/env python3
"""Sinh data.js từ đề gốc trong data/raw/ và giải thích trong data/explanations.json.

Mỗi file đề: phần đầu ghi đáp án đúng 50 câu, sau đó 50 dòng câu hỏi dạng
"số | mã câu | nội dung | a. ... | b. ... | c. ... | d. ...".
Chạy: python3 tools/build_data.py
"""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "data" / "raw"
EXPLANATIONS = ROOT / "data" / "explanations.json"
OUTPUT = ROOT / "data.js"

SET_TITLES = {
    1: "Luyện tập 1",
    2: "Luyện tập 2",
    3: "Luyện tập 3",
    4: "Luyện tập 4",
    5: "Luyện tập 5",
}
SET_SUBTITLES = {
    1: "CLO1, CLO2",
    2: "CLO1, CLO2",
    3: "CLO2, CLO3",
    4: "CLO2, CLO3",
    5: "Tổng hợp",
}
QUESTIONS_PER_SET = 50


def parse_answers(lines, set_no):
    """Đọc bảng đáp án ở đầu file, trả về dict {số câu: chỉ số 0-3}."""
    for line in lines:
        if not line.startswith("Đáp án đúng"):
            continue
        if "cả 50 câu đều là b" in line:
            return {n: 1 for n in range(1, QUESTIONS_PER_SET + 1)}
        answers = {}
        for num, letter in re.findall(r"\b(\d{1,2})([a-d])\b", line):
            answers[int(num)] = ord(letter) - ord("a")
        if len(answers) != QUESTIONS_PER_SET:
            raise ValueError(
                f"Luyện tập {set_no}: bảng đáp án chỉ có {len(answers)} câu"
            )
        return answers
    raise ValueError(f"Luyện tập {set_no}: không tìm thấy dòng đáp án đúng")


def parse_question_line(line, set_no):
    parts = [p.strip() for p in line.split(" | ")]
    if len(parts) < 7:
        raise ValueError(f"Luyện tập {set_no}: dòng câu hỏi thiếu cột: {line[:80]}")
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
        raise ValueError(
            f"Luyện tập {set_no} câu {number}: không đủ 4 phương án a-d"
        )
    question = " | ".join(parts[2 : option_at[0]]).strip()
    options = []
    for idx in option_at:
        text = parts[idx][3:].strip()
        text = re.sub(r"\s*\[cụt\]\s*$", "", text)
        options.append(text)
    return number, code, question, options


def main():
    explanations = {}
    if EXPLANATIONS.exists():
        explanations = json.loads(EXPLANATIONS.read_text(encoding="utf-8"))

    sets = []
    total = 0
    for set_no in sorted(SET_TITLES):
        path = RAW_DIR / f"luyen-tap-{set_no}.txt"
        lines = path.read_text(encoding="utf-8").splitlines()
        answers = parse_answers(lines, set_no)
        questions = []
        for line in lines:
            if not re.match(r"^\d+ \| ", line):
                continue
            number, code, question, options = parse_question_line(line, set_no)
            qid = f"lt{set_no}-q{number}"
            questions.append(
                {
                    "id": qid,
                    "set": set_no,
                    "number": number,
                    "code": code,
                    "question": question,
                    "options": options,
                    "answer": answers[number],
                    "explanation": explanations.get(qid, ""),
                }
            )
        if len(questions) != QUESTIONS_PER_SET:
            raise ValueError(
                f"Luyện tập {set_no}: đọc được {len(questions)} câu, cần 50"
            )
        numbers = [q["number"] for q in questions]
        if numbers != list(range(1, QUESTIONS_PER_SET + 1)):
            raise ValueError(f"Luyện tập {set_no}: số câu không chạy 1-50")
        total += len(questions)
        sets.append(
            {
                "id": set_no,
                "title": SET_TITLES[set_no],
                "subtitle": SET_SUBTITLES[set_no],
                "questions": questions,
            }
        )

    missing = [
        q["id"] for s in sets for q in s["questions"] if not q["explanation"]
    ]
    payload = json.dumps({"sets": sets}, ensure_ascii=False, indent=1)
    OUTPUT.write_text(
        "// Sinh tự động bởi tools/build_data.py — đừng sửa tay.\n"
        f"const QUIZ_DATA = {payload};\n",
        encoding="utf-8",
    )
    print(f"Đã ghi {OUTPUT} với {total} câu.")
    if missing:
        print(f"Cảnh báo: {len(missing)} câu chưa có giải thích: {missing[:5]}...")
    return 0


if __name__ == "__main__":
    sys.exit(main())
