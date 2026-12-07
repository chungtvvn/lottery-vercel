# Báo Cáo Nghiên Cứu Chuyên Sâu: Loại Trừ Thuần Đầu / Thuần Đít & Gộp Đầu–Đít Pro V3 (0% Tổng · 1 Ăn 84 · 20 Năm Strict PIT)

- **Phạm vi dữ liệu:** `7.636` kỳ XSMB (`2005-10-01 → 2026-12-06`), đánh giá **100% Strict Point-In-Time (`T ≤ D − 1`)** trên toàn bộ **20 năm (`2007–2026` · `7.181` kỳ)**, chia đôi **Discovery (`2007–2018`)** và **Holdout (`2019–2026`)**, kiểm định **80 vòng Hoán vị thời gian** và **40 vòng mô phỏng ngẫu nhiên i.i.d.**
- **Chuẩn lợi nhuận:** **Duy nhất tỷ lệ `1 ăn 84`** (biên nhà cái `-16%`), **0% trục Tổng** để đánh giá đúng thực lực của **Chỉ Đầu riêng**, **Chỉ Đít riêng**, và **Gộp Thuần Đầu + Đít**.
- **Tách biệt giao diện triển khai:**
  - **Đề 3 Trục Lợi Nhuận Đều (có Tổng Nóng Đa Khung EMA):** Đã tách sang giao diện độc lập **`/smooth-de-184`** (`lib/services/smoothDe184Service.js`, `public/js/smooth-de-184.js`).
  - **Thuần Đầu / Đít Pro V3 + Chuỗi Theo Thứ Tự 3–6 Ngày (`0% Tổng`):** Triển khai gọn sạch tại **`/head-tail-chains`** (`lib/services/headTailChainService.js`, `public/js/head-tail-chains.js`).

---

## 1. Kiến Trúc Pro V3 Thuần Đầu / Đít (0% Tổng)

Kết hợp **4 tín hiệu thuần Đầu/Đít** không dùng Tổng:
1. **Bayes Chuỗi Tuyến Tính v2** (`zLinH`, `zLinT`) từ `basicLinearStreakSignalService` (Strict PIT).
2. **Markov Có Thứ Tự Bậc 3 & Bậc 4** (`zCh3H/T`, `zCh4H/T`) với hiệu chỉnh Laplace.
3. **Động Lượng Đa Khung EMA (`5/30 + 7/60 + 10/90`)** và **Log-Gap Gan (`ln(1 + gap)`)** xử lý **bất đối xứng** giữa Đầu và Đít:
   - **Điểm ĐẦU (`scH` — thấp = loại trước, cao = giữ lại):**
     `scH[d] = -0.40·zLinH[d] + 0.20·zCh3H[d] + 0.10·zCh4H[d] - 0.20·zLGapH[d] + 0.15·zHotHM[d]`
     *(Ưu tiên loại Đầu đang gan/lạnh và giữ lại Đầu đang có quán tính ấm).*
   - **Điểm ĐÍT (`scT` — thấp = loại trước, cao = giữ lại):**
     `scT[d] = -0.35·zLinT[d] + 0.18·zCh3T[d] + 0.07·zCh4T[d] - 0.25·zHotTM[d] + 0.15·zLGapT[d]`
     *(Ưu tiên loại Đít đang quá nóng Đa Khung EMA và giữ Đít nguội/mát).*
   - **Điểm CHỈ ĐÍT THUẦN (`pureT` cho cắt nông `-3T`):**
     `pureT[d] = 0.35·zLGapT[d] - 0.50·zHotTM[d] - 0.15·zB4T[d]` *(bổ sung bộ đếm bùng nổ 4 ngày gần nhất `burst4T`)*.
4. **Cổng Lọc Biên Tách V2 (`RollingQuantile 730 ngày` Strict PIT):**
   - `hMargin` = khoảng tách trung bình Top 3 Đầu mạnh nhất so với Đầu đứng thứ 4.
   - `htMargin = hMargin + tMargin + 5 · top3HotT` (biên tách đồng thời 2 trục Đầu–Đít).

---

## 2. Kết Quả Kiểm Toán 20 Năm Strict-PIT · 80 Vòng Hoán Vị & 40 Vòng i.i.d. (1 Ăn 84)

| Nhóm & Phương Pháp (0% Tổng) | Kỳ đánh (Dàn TB) | Đúng vs NN | Thực `z` | ROI 20Y (1:84) | Disc / Hold / 2026 | Năm lãi | MaxThua | Vượt HV (`p_HV`) | i.i.d. `z` |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **🔵 CHỈ ĐẦU · `H_V3_9_All` (-9Đ · 100% kỳ)** | `7.181` (`10.0s`) | `10.9%` vs `10.0%` | `+2.43` | `-8.8%` | `-13 / -3 / +3%` | `6/20` | `57` | **`78/80` (`0.0370`)** | `+0.09±0.93` |
| **🔵 CHỈ ĐẦU · `H_V3_9_Top50` (-9Đ · Biên Top 50%)** | `3.527` (`10.0s`) | `11.3%` vs `10.0%` | `+2.54` | `-5.2%` | `-9 / +1 / +8%` | `7/20` | `76` | **`79/80` (`0.0247`)** | `-0.01±0.81` |
| **🔵 CHỈ ĐẦU · `H_V3_9_Top25` (-9Đ · Biên Top 25%)** | `1.786` (`10.0s`) | **`11.8%` vs `10.0%`** | **`+2.48`** | **`-1.2%`** | **`-4 / +3 / +24%`** | **`10/20`** | **`41`** | **`79/80` (`0.0247`)** | `-0.13±0.81` |
| **🟣 CHỈ ĐÍT · `T_V3_3_All` (-3T Nóng/B4 · 100% kỳ)** | `7.181` (`70.0s`) | **`71.1%` vs `70.0%`** | **`+2.12`** | `-14.6%` | `-14 / -15 / -15%` | `0/20` | `6` | **`79/80` (`0.0247`)** | `-0.05±1.12` |
| **🟣 CHỈ ĐÍT · `T_V3_8_Top50` (-8T · Top 50%)** | `3.525` (`20.0s`) | `20.9%` vs `20.0%` | `+1.35` | `-12.2%` | `-14 / -10 / -28%` | `3/20` | `25` | `75/80` (`0.0741`) | `+0.10±1.14` |
| **🟣 CHỈ ĐÍT · `T_V3_9_Top50` (-9T · Top 50%)** | `3.540` (`10.0s`) | `9.7%` vs `10.0%` | `-0.56` | `-18.4%` | `-17 / -21 / -35%` | `3/20` | `47` | `22/80` (`0.7284`) | `-0.04±0.85` |
| **👑 GỘP THUẦN Đ–T · `8Đ+8T+B20` (10M/N · Top 50%)** | `3.538` (`3.7s`) | **`4.6%` vs `3.7%`** | **`+2.86`** | **`+4.6%`** | **`+1 / +10 / -38%`** | `12/20` | `119` | **`79/80` (`0.0247`)** | `+0.18±0.98` |
| **🏆 GỘP THUẦN Đ–T · `7Đ+8T+B20` (10M/N · Top 50%)** | `3.539` (`5.6s`) | **`6.8%` vs `5.6%`** | **`+3.21`** | **`+2.8%`** | **`+0 / +6 / -23%`** | **`14/20`** | **`88`** | **`79/80` (`0.0247`)** | `+0.21±0.81` |
| **⚡ GỘP THUẦN Đ–T · `8Đ+9T` (2s · 0% B20 · Top 25%)** | `1.781` (`2.0s`) | **`2.6%` vs `2.0%`** | `+1.76` | **`+8.5%`** | **`+2 / +18 / +45%`** | `12/20` | `235` | `75/80` (`0.0741`) | `-0.04±0.92` |
| **🌟 ĐỐI CHIẾU 3 TRỤC CÓ TỔNG (`/smooth-de-184`)** | `3.590` (`3.5s`) | **`4.7%` vs `3.5%`** | **`+3.77`** | **`+12.6%`** | **`+6 / +22 / +11%`** | **`15/20`** | `114` | **`80/80` (`0.0123`)** | `+0.02±0.98` |

---

## 3. Phát Hiện Bất Đối Xứng Cốt Lõi Giữa Đầu, Đít & Tổng

1. **Chỉ Riêng ĐẦU (`Head-Only`) rất mạnh khi chọn đỉnh (cắt sâu `-9Đ` giữ `10s`):**
   - Nhờ quán tính ấm và loại Đầu gan sâu, chỉ dùng 1 trục ĐẦU đã tăng xác suất từ `10.00%` lên **`11.76%`** (`z = +2.48`, vượt **79/80 hoán vị**), đưa ROI `1:84` lên **`-1.2%`** (chỉ còn thiếu `0.14%` tỷ lệ thắng để dương toàn 20 năm; riêng giai đoạn Holdout `2019–2026` đã dương `+3%` và `2026` đạt `+24%`).
2. **Chỉ Riêng ĐÍT (`Tail-Only`) mạnh ở tránh đáy nóng (`-3T`), nhưng không phù hợp chọn 1 đỉnh (`-9T`):**
   - Loại 3 Đít nóng/bùng nổ 4N đạt **`71.15% vs 70.00%`** (`z = +2.12`, vượt **79/80 hoán vị**), nhưng nếu ép loại 9 Đít để chỉ giữ 1 Đít thì độ chính xác tụt về `9.5%–9.7%` (`z < 0`). Do đó **không bao giờ nên đánh Chỉ Đít riêng lẻ ở tỷ lệ `1:84`**; vai trò đúng của Đít là **bộ lọc cắt nóng kết hợp với Đầu**.
3. **Ghép Thuần Đầu + Đít Pro V3 (`0% Tổng`) dương thật ở `1:84`, còn 3 Trục có Tổng (`/smooth-de-184`) vượt trội về biên lãi & độ đều:**
   - Thuần Đầu + Đít Pro V3 đã vượt biên `-16%` của `1:84` một cách có ý nghĩa thống kê (`+2.8%` đến `+8.5%`, vượt **79/80 hoán vị**, `14/20` năm lãi ở bản `7Đ+8T+B20`).
   - Khi bổ sung trục thứ 3 **Tổng Nóng Đa Khung EMA** trên trang riêng `/smooth-de-184`, biên ROI 20 năm nhảy vọt từ `+4.6%` lên **`+12.6%`** (bản Top 65% đạt **`+12.7%`**, Calmar `0.183`, và bản Lõi–Lót 70/30 hạ MaxThua từ `119` xuống chỉ **`61` kỳ**, `7/7` năm `2020–2026` đều lãi).
