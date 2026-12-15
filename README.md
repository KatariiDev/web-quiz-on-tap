# Quiz ôn tập — Công nghệ thông tin trong chuyển đổi số

Web ôn thi gồm 250 câu từ Luyện tập 1–5 (mỗi bài 50 câu), kèm đáp án đúng và giải thích từng câu.

## Tính năng

- **Ôn từng bài**: chọn Luyện tập 1–5, bấm đáp án hiện đúng/sai ngay kèm giải thích, trộn thứ tự đáp án mỗi lần làm lại, lưu tiến độ.
- **Thi thử**: random 50 câu từ cả 5 bài (khử câu trùng), đếm ngược 60 phút, nộp bài mới chấm điểm thang 10 và xem lại câu sai, lưu điểm cao nhất và lịch sử thi.
- **Ôn câu sai**: tự gom các câu làm sai ở hai chế độ trên, làm đúng thì câu rời khỏi danh sách.
- Responsive cho điện thoại và máy tính, hỗ trợ phím tắt 1–4 / A–D và Enter.
- Tiến độ lưu ở `localStorage` trên trình duyệt, không cần tài khoản hay máy chủ.

## Chạy thử ở máy

Mở trực tiếp `index.html`, hoặc chạy một máy chủ tĩnh:

```bash
python3 -m http.server 8000
# mở http://localhost:8000
```

## Cấu trúc

| File | Vai trò |
| --- | --- |
| `index.html` | Khung trang |
| `styles.css` | Giao diện |
| `app.js` | Logic ba chế độ làm bài |
| `data.js` | Dữ liệu 250 câu (sinh tự động, đừng sửa tay) |
| `data/raw/luyen-tap-*.txt` | Đề gốc và bảng đáp án |
| `data/explanations.json` | Giải thích từng câu |
| `tools/build_data.py` | Sinh lại `data.js` từ đề gốc + giải thích |

Sửa đề hoặc giải thích xong, sinh lại dữ liệu:

```bash
python3 tools/build_data.py
```

## Deploy

Trang tĩnh thuần HTML/CSS/JS, không bước build. Deploy lên Vercel bằng cách import repo này, giữ nguyên cấu hình mặc định (Framework Preset: Other).
