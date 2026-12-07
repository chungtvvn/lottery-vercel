# Báo Cáo Nghiên Cứu Mở Rộng Dàn Số Đánh & Tăng Tỷ Lệ Trúng (Kim Tự Tháp 3 Tầng · 1 Ăn 84 · 20 Năm Strict PIT)

- **Bài toán:** Dàn chặt `~3.5s` (`fb50_784m_b20`) có ROI 20 năm cao (`+12.6%`) nhưng tỷ lệ trúng mỗi kỳ chỉ `4.6%` (`MaxThua = 114` kỳ). Làm sao **mở rộng dàn lên `12s / 15s / 20s / 24s / 30s`** để **trúng gấp `3× → 6.8×` lần và rút ngắn chuỗi thua còn `18–37` kỳ**, mà **vẫn giữ dương thực ở `1 ăn 84`**?
- **Phạm vi kiểm toán:** `7.636` kỳ XSMB (`2005-10-01 → 2026-12-06`), **100% Strict Point-In-Time (`T ≤ D − 1`)** trên toàn bộ **20 năm (`2007–2026` · `7.181` kỳ)**, xác thực **80 vòng Hoán vị thời gian** và **40 vòng mô phỏng ngẫu nhiên i.i.d.**

---

## 1. Giới Hạn Toán Học Của Đánh Phẳng (`1M/Số`) & Đột Phá "Kim Tự Tháp 3 Tầng Có Lãi Mọi Số Trúng"

1. **Tại sao mở rộng dàn đánh phẳng (`1M/số`) bị âm ở `1 ăn 84`?**
   - Ở tỷ lệ `1 ăn 84`, đánh phẳng `K` số cần tỷ lệ trúng `≥ K / 84 = 1.1905 × (K/100)` (cao hơn ngẫu nhiên `+19.05%` tương đối).
   - Thực nghiệm 20 năm Strict-PIT chứng minh: đánh phẳng bằng Bảng Xếp Hạng 100 Số chỉ giữ dương đến **`K = 6–10s`** (tốt nhất là `Phẳng Top-6s Top 25%`: `+7.2%`, `z=+2.94`, vượt `80/80` HV). Từ **`K = 15s → 36s`** đánh phẳng đều âm (`-0.7%` → `-10.8%`), vì các số hạng 13–36 không đủ lợi thế tự vượt biên `-16%` khi đặt bằng tiền với Top 3.

2. **Đột phá Kim Tự Tháp 3 Tầng Có Lãi Mọi Số Trúng (`10M/ngày`, trần `3.5M/số`, sàn `≥ 0.13M/số`):**
   - Với tổng ngân sách cố định **`10M/ngày`** tại tỷ lệ `1 ăn 84`, chỉ cần mỗi số trong tầng Đệm đặt **`≥ 0.12M/số`** thì `84 × 0.12M = 10.08M > 10M` → **100% MỌI SỐ TRÚNG TRONG DÀN ĐỀU ĐEM LẠI LÃI RÒNG TRONG NGÀY!**
   - Cấu trúc 3 tầng xếp hạng trực tiếp từ 3 Trục Đa Khung (`0.38·zĐầu + 0.34·zĐít + 0.28·zTổng − 0.35·I(Bayes20)`):
     - **Tầng 1 — LÕI (`55–60%` ngân sách):** giao 3 trục `7Đ+8T+4SM+B20` (`~3.5s` → `~1.57–1.71M/số`, trúng lãi **`+122M → +134M`**).
     - **Tầng 2 — VỆ TINH (`15–25%` ngân sách):** `4–5` số hạng cao kế tiếp (`~0.30–0.63M/số`, trúng lãi **`+15M → +42M`**).
     - **Tầng 3 — ĐỆM LÃI (`15–30%` ngân sách):** `4.5–15.5` số hạng kế tiếp (`~0.19–0.33M/số`, trúng lãi **`+6M → +18M`**).

---

## 2. Kết Quả Kiểm Toán 80 Vòng Hoán Vị & 40 Vòng i.i.d. (20 Năm Strict PIT · `1 Ăn 84`)

| Chế Độ (Ngân Sách `10M/Ngày`) | Số Đánh | Trúng % (vs Cũ) | Lãi Khi Trúng | Thực `z` | ROI 20Y (`Trim3`) | Disc / Hold / 2026 | Quý+ · Năm+ (20–26) | **MaxThua** | Calmar | Vượt 80 HV (`HV ROI`) | i.i.d. `z` (`ROI`) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| *Mốc cũ:* `Dàn Chặt ~3.5s · Top 50%` | `3.5s` | `4.6%` (`1.0×`) | `100%` | `+3.77` | `+12.6%` (`+10.0`) | `+13 / +12 / +11%` | `54% · 15/20 (7/7)` | `114 kỳ` | `0.129` | **`80/80`** (`-16.8%`) | `+0.14` (`-15.0%`) |
| **🔥 `Tháp 12s · Top 65%` (`60/25/15`)** | **`12.0s`** | **`14.1%` (`3.1×`)** | **`100%`** | **`+5.62`** | **`+8.3%` (`+6.6`)** | **`+8 / +9 / -6%`** | `53% · 14/20 (5/7)` | **`37 kỳ`** | **`0.163`** | **`80/80`** (`-15.9%`) | `+0.24` (`-15.0%`) |
| **💎 `Tháp 15s · Top 50%` (`60/20/20`)** | **`15.0s`** | **`17.1%` (`3.7×`)** | **`100%`** | **`+4.74`** | **`+6.8%` (`+4.6`)** | **`+7 / +6 / +10%`** | **`53% · 13/20 (7/7)`** | **`30 kỳ`** | `0.095` | **`80/80`** (`-16.1%`) | `+0.32` (`-14.5%`) |
| **🌟 `Tháp 20s · Top 50%` (`55/20/25`)** | **`20.0s`** | **`21.7%` (`4.7×`)** | **`100%`** | **`+4.55`** | **`+4.0%` (`+1.9`)** | **`+4 / +4 / +13%`** | `48% · 13/20 (6/7)` | **`24 kỳ`** | `0.062` | **`80/80`** (`-16.0%`) | `+0.28` (`-14.8%`) |
| **🛡️ `Tháp 24s · Top 50%` (`55/15/30`)** | **`24.0s`** | **`25.6%` (`5.6×`)** | **`100%`** | **`+4.39`** | **`+3.0%` (`+0.8`)** | **`+3 / +3 / +9%`** | `48% · 12/20 (6/7)` | **`19 kỳ`** | `0.046` | **`80/80`** (`-16.2%`) | `+0.26` (`-14.9%`) |
| `Tháp 30s · Top 50%` (`50/15/35`) | `30.0s` | `31.5%` (`6.8×`) | `100%` | `+4.23` | `+0.6%` (`-1.4`) | `+1 / -0 / +5%` | `48% · 13/20 (6/7)` | `18 kỳ` | `0.009` | **`80/80`** (`-16.3%`) | `+0.23` (`-15.1%`) |
| `Thuần Đ–T (0% Tổng) Tháp 12s · Top 50%` | `12.0s` | `13.4%` | `100%` | `+3.47` | `+0.3%` (`-1.9`) | `-0 / +1 / -29%` | `46% · 11/20 (4/7)` | `42 kỳ` | `0.003` | **`80/80`** (`-15.4%`) | `+0.28` (`-14.7%`) |

---

## 3. Khuyến Nghị Chọn Dàn Theo Khẩu Vị (Triển Khai Tại `/smooth-de-184`)

1. **Cân bằng tối ưu (Mặc định mới trên `/smooth-de-184`) — `💎 Tháp 15 Số · Top 50%`:** Trúng **`17.1%`** (gấp `3.7×` cũ), **`7/7` năm `2020–2026` đều lãi**, `2026 +10%`, `ROI 20Y +6.8%`, `MaxThua` chỉ **`30` kỳ**.
2. **Đánh nhiều & z-score cao nhất hệ thống — `🔥 Tháp 12 Số · Top 65%` (~20 ngày/tháng):** **`z = +5.62`**, `ROI 20Y +8.3%` (`Trim3 +6.6%`), `Calmar = 0.163`, `MaxThua = 37` kỳ.
3. **Thích trúng dày, chuỗi thua cực ngắn — `🌟 Tháp 20 Số` (`21.7%` · MaxThua `24` kỳ · `+4.0%`) hoặc `🛡️ Tháp 24 Số` (`25.6%` · MaxThua `19` kỳ · `+3.0%`).**
4. **Không nên mở rộng quá `24–30s` ở `1 ăn 84`:** Từ `30s` trở lên biên lãi ròng co về gần `0%` (`Trim3` bắt đầu âm nhẹ), nên **`12s → 24s`** là "vùng vàng" vừa trúng gấp `3×–5.6×` vừa duy trì dương thực ổn định cả 2 kỷ nguyên.
