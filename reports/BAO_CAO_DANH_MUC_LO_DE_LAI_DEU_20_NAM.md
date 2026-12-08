# Báo Cáo Nghiên Cứu Danh Mục Lô + Đề Cân Bằng Rủi Ro Lãi Đều Qua Tuần / Tháng / Năm (20 Năm Strict PIT · 2007–2026)

- **Phạm vi dữ liệu:** `7.637` kỳ XSMB (`2005-10-01 → 2026-12-07`), đánh giá **100% Strict Point-In-Time (`T ≤ D − 1`)** trên toàn bộ **20 năm (`2007–2026` · `7.182` kỳ · >`1.040` tuần · `240` tháng · `80` quý · `20` năm)**, chia đôi **Discovery (`2007–2018`)** và **Holdout (`2019–2026`)**, kiểm định **80 vòng Hoán vị thời gian + 80 vòng mô phỏng ngẫu nhiên i.i.d.**
- **Chuẩn trả thưởng:** Đề duy nhất **`1 ăn 84`** (biên `-16%`), Lô chuẩn hệ thống **`22K ăn 80K`** (biên `-1.82%`) và đối chiếu minh bạch với chuẩn bảo thủ **`23K ăn 80K`** (biên `-6.09%`).
- **Trang theo dõi trực tiếp:** **`/lo-de-portfolio`** (`lib/services/loDePortfolioService.js`, `public/js/lo-de-portfolio.js`).

---

## 1. Đột Phá Mảng Lô 20 Năm: Bác Bỏ Ngụy Biện "KHÔNG Rơi" & Khám Phá Động Lượng 4 Khung EMA

Quét độc lập 28 đặc trưng Lô không thiên kiến hòa điểm (tie-free) trên 20 năm chứng minh:
1. **Phân phối tĩnh 100 số hoàn toàn đều:** `Chi2(df=99) = 106.4` (kỳ vọng `~99 ± 14`) — mọi lợi thế tìm thấy đều là **động lực thời gian thực**, không phải thiên kiến bóng cố định.
2. **Bác bỏ quy tắc "Loại Lô Rơi":** Trên toàn 20 năm, nhóm *KHÔNG rơi hôm qua* chỉ đạt `0.2694` nháy/số (`z = -0.87`, `1/40` HV); ngược lại, **Lô Rơi Nháy Kép (`>= 2` nháy hôm qua)** đạt **`0.2792` nháy/số (`z = +2.57`, vượt `40/40` HV, `+1.52%` ở `22K`, dương cả 2 kỷ nguyên)**.
3. **Động cơ Lô Vô Địch 20 Năm — Đà EMA 4 Khung (`LO_M4S`):**
   `score(n) = 0.32·(EMA3 − EMA21) + 0.24·(EMA7 − EMA60) + 0.24·(EMA60 − EMA180) + 0.20·(EMA180 − EMA730)`
   - **Song Thủ 4 Khung (`2 con · 100% kỳ`):** **`+3.6%` (`22K`, `Disc +3.5% / Hold +3.7%`)**, **`z = +3.43`**, vượt **`80/80` hoán vị** (`HV ROI = -1.8%`, `i.i.d. z = +0.06±1.00`), **`56%` tuần lãi · `53%` tháng lãi · `59%` quý lãi · `14/20` năm lãi**, `Calmar = 0.194`.
   - **Tam Thủ Đà EMA + Lô Rơi Nháy Kép (`3 con · 100% kỳ`):** **`+2.2%` (`22K`, `Disc +2.0% / Hold +2.5%`)**, **`z = +3.16`**, vượt **`80/80` hoán vị**, **`55%` tuần lãi · `57%` tháng lãi · `64%` quý lãi (Max quý âm chỉ 3!) · `14/20` năm (`6/7` năm 2020–26)**, `MaxDD` chỉ `50` ngày vốn.

---

## 2. Nguyên Lý "Chén Thánh" Cân Bằng Rủi Ro Lô + Đề (`ρ = 0.014`)

- Hệ số tương quan lợi nhuận ngày giữa **Lô 4 Khung EMA** và **Đề 3 Trục Kim Tự Tháp** trên `7.182` kỳ chỉ là **`ρ = 0.0142`** (gần như độc lập hoàn toàn, vì 26/27 giải Lô không trùng Giải Đặc Biệt).
- Độ biến động ngày của `10M` Đề lớn gấp `~3×` so với `10M` Lô. Do đó, thay vì chia `50/50`, phân bổ **Cân Bằng Rủi Ro (`65%` Lô / `35%` Đề hoặc `75%` Lô / `25%` Đề)** giúp hai dòng tiền bù trừ dao động cho nhau tối ưu qua từng tuần, tháng, quý, năm.

---

## 3. Bảng Kiểm Toán 80 Vòng Hoán Vị & 40–80 Vòng i.i.d. (20 Năm Strict PIT)

| Chiến Lược (Đề `1:84` · Lô `22K` / `23K`) | ROI 22K (`23K`) | Disc / Hold / 2026 | Thực `z` | Tuần / Tháng / Quý Lãi | **Năm Lãi (`20–26`)** | Calmar · MaxDD | Vượt 80 HV (`HV ROI`) | i.i.d. `z` (`ROI`) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| **👑 `RP 65/35` · Lô Song Thủ 4K + Đề Tháp 12s** | **`+4.9%`** (**`+1.5%`**) | **`+4.6 / +5.3 / -9%`** | **`+6.42`** | `46 / 56 / 59%` | **`18/20` (`6/7`)** | **`0.306` · `57N`** | **`80/80`** (`-5.6%`) | `+0.04±0.96` (`-5.4%`) |
| **💎 `RP 75/25` · Lô Song Thủ 4K + Đề Tháp 12s** | **`+4.5%`** (**`+0.7%`**) | **`+4.2 / +4.8 / -10%`** | **`+5.86`** | **`50 / 57 / 60%`** | **`17/20` (`6/7`)** | `0.292` · `55N` | **`80/80`** (`-4.4%`) | `+0.11±1.02` (`-4.1%`) |
| **🛡️ `RP 65/35` · Lô Song Thủ 4K + Đề Tháp 15s** | **`+4.3%`** (**`+0.7%`**) | **`+4.2 / +4.5 / -5%`** | **`+5.72`** | `46 / 53 / 55%` | **`17/20` (`6/7`)** | **`0.300` · `52N`** | **`80/80`** (`-4.9%`) | `+0.05±1.04` (`-4.7%`) |
| **🔥 `RP 65/35` · Lô Song Thủ 4K + Đề Chặt 3.5s** | **`+5.5%`** (**`+1.8%`**) | **`+5.4 / +5.8 / -4%`** | **`+5.18`** | `42 / 50 / 55%` | **`17/20` (`6/7`)** | **`0.331` · `60N`** | **`80/80`** (`-4.7%`) | `+0.09±1.04` (`-4.5%`) |
| **⚡ `RP 65/35` · Lô Tam Thủ+Rơi Kép + Đề 12s** | **`+3.9%`** (**`+0.5%`**) | **`+3.5 / +4.4 / -1%`** | **`+6.38`** | `45 / 49 / 56%` | **`17/20` (`6/7`)** | `0.261` · `53N` | **`80/80`** (`-5.7%`) | `+0.10±0.95` (`-5.3%`) |
| 🔵 *Chỉ Lô:* `Song Thủ 4 Khung EMA (100% kỳ)` | `+3.6%` (`-0.9%`) | `+3.5 / +3.7 / -12%` | `+3.43` | **`56 / 53 / 59%`** | `14/20` (`5/7`) | `0.194` · `66N` | **`80/80`** (`-1.8%`) | `+0.06±1.00` (`-1.7%`) |
| 🟣 *Chỉ Lô:* `Tam Thủ Đà+Rơi Kép (100% kỳ)` | `+2.2%` (`-2.2%`) | `+2.0 / +2.5 / -1%` | `+3.16` | **`55 / 57 / 64%`** | `14/20` (`6/7`) | `0.158` · `50N` | **`80/80`** (`-2.0%`) | `+0.13±1.09` (`-1.7%`) |
| *Đối chiếu Chỉ Đề:* `Đề Tháp 12s Top 65%` | `+8.6%` (`+8.6%`) | `+7.8 / +9.9 / +2%` | `+5.70` | `35 / 47 / 53%` | `15/20` (`6/7`) | `0.170` · `118N` | **`80/80`** (`-16.7%`) | `-0.21±0.91` (`-16.9%`) |

---

## 4. Kết Luận Triển Khai Thực Chiến
1. **Kết hợp Lô + Đề theo Cân Bằng Rủi Ro (`65/35` hoặc `75/25`) vượt trội rõ rệt so với đánh đơn lẻ:**
   - Số năm lãi tăng từ `14–15/20` lên **`17–18/20` năm (`85–90%`)**.
   - **Calmar tăng gần gấp đôi** (`0.170 → 0.306–0.331`), **MaxDD giảm hơn một nửa** theo ngày vốn (`118N → 51–57N`).
   - **Max tháng âm liên tiếp trong 20 năm giảm chỉ còn `5` tháng** (`RP 65/35 P12`), và **toàn bộ 5 danh mục kết hợp đều dương kể cả ở mức giá Lô bảo thủ `23K/80K`!**
2. **Lưu ý kỷ luật vốn:** Dù có `18/20` năm lãi, vẫn có những năm/tháng âm tự nhiên (ví dụ 2026 mảng Lô Song Thủ đang ở nhịp âm ngắn hạn `-12%` trong khi Đề 3 Trục dương mạnh `+20% → +28%`). Cần chuẩn bị vốn dự phòng tối thiểu **`80–100` ngày danh mục** và tuyệt đối tuân thủ ngày Đề `TẠM NGHỈ`.
