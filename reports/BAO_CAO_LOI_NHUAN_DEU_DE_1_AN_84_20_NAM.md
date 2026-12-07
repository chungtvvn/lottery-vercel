# BÁO CÁO NGHIÊN CỨU CHUYÊN SÂU: TỐI ƯU PHƯƠNG PHÁP LOẠI TRỪ ĐỂ CÓ LỢI NHUẬN ĐỀU CHO ĐỀ (1 ĂN 84 · 20 NĂM STRICT-PIT)

- **Phạm vi dữ liệu:** Toàn bộ **7.636 kỳ XSMB** (`01/10/2005 → 06/12/2026`), kiểm toán **100% Strict Point-In-Time (`T ≤ D − 1`)** trên trọn vẹn **20 năm (`01/01/2007 → 06/12/2026` · 7.181 kỳ · 240 tháng · 80 quý)**, **chỉ tính duy nhất tỷ lệ 1 ăn 84**.
- **Mã nguồn tái lập:**
  - Quét trục mới & thử nghiệm 5 kiến trúc mượt hóa: `scripts/research-smooth-profit-1-an-84-20y.js`
  - Tối ưu Ngân Sách Cố Định & Lõi–Lót 70/30 Đa Khung: `scripts/research-smooth-profit-v2-20y.js`
  - Kiểm toán 5 cổng (80 vòng Hoán vị + 40 vòng i.i.d. + Trần `3.5M/số` + Cắt 3 ngày trúng lớn nhất + Vùng bền 8 ngưỡng): `scripts/audit-smooth-1-an-84-perm.js`
- **Tích hợp vận hành trực tiếp:** Trang `/head-tail-chains` (`head-tail-chains-v5-184` · `lib/services/headTailChainService.js`).

---

## 1. Quét Trục Loại Trừ Mới (Chứng Minh Cái Nào Thật · Cái Nào Nhiễu)

| Nhóm đặc trưng kiểm tra trên 20 năm (`7.181` kỳ Strict-PIT) | Tỷ lệ đúng vs NN | `z-score` (`p`) | Disc `07–18` / Hold `19–26` | Kết luận |
|---|---:|---:|---:|---|
| **Tổng nóng Đa Khung (`EMA 5/30 + 7/60 + 10/90`) · Loại 3 Tổng** | `71.33%` vs `70.00%` | **`+2.45`** (`0.014`) | `+1.74` / `+1.76` (cân bằng tuyệt đối!) | ✅ **Tích hợp lõi v5** |
| Tổng chia 3 (`S mod 3`) · Loại 1 lớp nóng | `67.58%` vs `66.45%` | `+2.04` (`0.041`) | `+1.18` / `+1.79` | Cùng nguồn Tổng nóng |
| Hiệu tuyệt đối `|H − T|` · Loại 2 nhóm nóng | `77.66%` vs `76.84%` | `+1.68` (`0.094`) | `+1.85` / `+0.37` | Tín hiệu nhẹ |
| Raw `riskBayes[0..99]` thuần (loại 20s / 50s / 80s) | `49.02%` vs `50.00%` | `-1.66 .. +0.70` | Âm | ❌ Không dùng thẳng trên 100 số |
| Chạm nóng · Chẵn/Lẻ 4 cửa · To/Nhỏ 4 cửa · Lô 27 giải | ~NN | `-0.67 .. +1.18` | Lệch pha | ❌ Nhiễu — Loại bỏ |

---

## 2. Phát Hiện Cốt Lõi Để Tạo "Lợi Nhuận Đều" Ở Tỷ Lệ `1 Ăn 84`

1. **Giải quyết nghịch lý phân bổ vốn (`1M/số` vs `Ngân Sách Cố Định 10M/Ngày · Trần 3.5M/Số`):**
   - Đánh phẳng `1M/số` vô tình đặt **ít tiền** vào ngày dàn siêu chặt (`K=2..3` số — biên lợi nhuận cao nhất) và đặt **nhiều tiền** vào ngày dàn rộng (`K=7..8` số — biên lợi nhuận thấp nhất).
   - Chuyển sang **Ngân Sách Cố Định `10M/ngày` chia đều `min(3.5M, 10M / K)` mỗi số** (mức 1/10x là `1M/ngày`, trần `350k/số`) nâng ngay **ROI `1:84` từ `+10.4%` → `+13.0%`**, **Calmar từ `0.092` → `0.142` (+54%)**, trong khi **trần `3.5M/số` loại bỏ hoàn toàn rủi ro dồn hết tiền vào ngày `K=1`**.
2. **Kiến trúc Phân Tầng Lõi 70% + Lót 30% (`cs50_7030m` — Chống Chuỗi Thua Dài):**
   - Cùng ngân sách cố định đúng **`10M/ngày`**: **`7M` (70%)** chia đều cho **Dàn Lõi `7Đ+8T+4SM`** (`~3.6s`) và **`3M` (30%)** chia đều cho **Dàn Lót `7Đ+7T+3SM \ Lõi`** (`~2.7s`).
   - Kết quả: **Chuỗi thua tối đa giảm gần một nửa (`117` → `61` kỳ)**, `MaxDD` giảm còn `140` ngày ngân sách, đạt **`54.4%` quý lãi**, **`15/20` năm lãi**, **`7/7` năm liên tiếp `2020–2026` lãi đều** (`2026: +20.9%`), **`z = +4.11`**.
3. **Làm mượt tín hiệu bằng Đa Khung EMA (`EMA 5/30 + EMA 7/60 + EMA 10/90`):**
   - Trung bình hóa trên cao nguyên tham số đã kiểm định giúp triệt tiêu nhiễu chọn 1 cửa sổ EMA đơn lẻ.

---

## 3. Bảng Tổng Hợp Kiểm Toán 20 Năm (Production `v5-184` · Chỉ Tính `1 Ăn 84`)

| Chế độ loại trừ (`1 ăn 84`) | 20Y Kỳ (TB dàn · Vốn/kỳ) | 20Y Lãi/Lỗ `1:84` (ROI · `zPay`) | Cắt 3 ngày lớn (`Trim3`) | Vượt Hoán vị 80v (HV `1:84`) | Độ đều (Tháng+ / Quý+ / Năm+) | 7 năm `2020–2026` | MaxDD / Thua max · Calmar | `15Y` / `2026` ROI `1:84` |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| **👑 Quán Quân `fb50_784m_b20`** (`10M/N · Top 50%`) | 3.556k (`3.5s` · `9.4M`) | **`+4.358M (+13.04% · z=+3.83)`** | **`+10.0%`** | **80/80** (`-15.5%`) | `49.4%` / **`54.4%`** / **`15/20`** | **7/7 lãi** *(đều >+10%)* | `1.530M` / `115k` · **`0.142`** | **`+16.5%`** / **`+10.8%`** |
| **💎 Siêu Đều `cs50_7030m`** (`Lõi 70% + Lót 30% · 10M/N`) | 3.565k (`6.3s` · `9.9M`) | **`+2.918M (+8.23% · z=+4.11)`** | **`+5.5%`** | **80/80** (`-15.2%`) | `46.0%` / **`54.4%`** / **`15/20`** | **7/7 lãi** | **`1.399M`** / **`61k`** · **`0.104`** | **`+13.3%`** / **`+20.9%`** |
| **🔥 Đánh Nhiều `fb65_784m_b20`** (`10M/N · Top 65%`) | 4.618k (`3.5s` · `9.4M`) | **`+5.330M (+12.28% · z=+4.25)`** | **`+10.7%`** | **80/80** (`-15.3%`) | **`50.6%`** / **`55.7%`** / `14/20` | `6/7` lãi | `1.513M` / `135k` · **`0.176`** | **`+15.4%`** / `-13.9%` |
| ⚡ Săn Chặt `k5_773` (`≤5s · 1M/số`) | 1.582k (`4.8s` · `4.8M`) | `+1.039M (+13.80% · z=+3.16)` | — | 80/80 (`-16.2%`) | `34.2%` / `50.0%` / `12/20` | `6/7` lãi | **`485M`** / `66k` · `0.107` | `+14.1%` / **`+64.7%`** |
| 🎯 Phẳng v4 `spd50_784` (`1M/số`) | 3.557k (`3.6s` · `3.6M`) | `+1.331M (+10.35% · z=+3.63)` | `+7.5%` | 80/80 (`-15.3%`) | `51.1%` / `46.8%` / `15/20` | `7/7` lãi | `727M` / `117k` · `0.092` | `+11.8%` / `+3.5%` |
| 🔄 Đánh 100% `all_784_b20` (`1M/số`) | 7.168k (`3.5s` · `3.5M`) | `+506M (+2.02% · z=+3.46)` | — | 80/80 (`-15.7%`) | `36.7%` / `55.0%` / `11/20` | `4/7` lãi | `1.224M` / `133k` · `0.021` | `+2.7%` / `+0.3%` |

- **Kiểm chứng chống ảo giác:**
  - Trên **40 vòng mô phỏng ngẫu nhiên i.i.d.**, `zPay` trung bình nằm quanh `-0.16 → -0.27` (0% thiên lệch công thức).
  - Trên **80 vòng xáo trộn thứ tự ngày thực XSMB**, cả 3 chiến lược mới đều sụp về **`-15.2% → -15.5%`** và **0/80 vòng** đạt tới mức `zPay` thực tế (`p_HV = 0.0123`).
  - **Vùng bền ngưỡng lọc (`0% → 75%` bỏ qua):** toàn bộ **8/8** mức ngưỡng của `ĐaKhung 7Đ+8T+4SM+B20 Cố Định 10M` đều dương `1:84` (`+3.2% → +13.5%`); toàn bộ **7/7** mức ngưỡng từ `25% → 75%` của `Lõi–Lót 70/30` đều dương `1:84` (`+2.6% → +9.7%`).

---

## 4. Khuyến Nghị Trực Tiếp Kỳ `07/12/2026` (Strict PIT sau ĐB `06/12 = 49`, Tổng `3`)

- **Chỉ số Biên Tách Đa Khung hôm nay:** **`1.81`** ≥ mốc Top 65% (`1.66`) và ≥ mốc Top 50% (`1.76`, **Phân vị `57.3%` → ĐẠT CHUẨN VÀO LỆNH!**)
- **👑 Siêu Quán Quân (`fb50_784m_b20`) & 🔥 Đánh Nhiều (`fb65_784m_b20`):**
  - **✅ VÀO LỆNH** — Tổng vốn **`10.0M`** (mức 1/10x = `1.0M`): **3 số × `3.33M/số`** → **`17, 23, 47`** (trúng lãi **`+270M`**, 1/10x lãi `+27M`).
- **💎 Siêu Đều Phá Chuỗi Thua (`cs50_7030m` — Lõi 70% + Lót 30%):**
  - **✅ VÀO LỆNH** — Tổng vốn **`10.0M`** (mức 1/10x = `1.0M`), tổng **7 số**:
    - **Tầng LÕI 70% (`7M` → 4 số × `1.75M/số`):** **`17, 23, 27, 47`** (trúng lãi **`+137M`**)
    - **Tầng LÓT 30% (`3M` → 3 số × `1.00M/số`):** **`13, 22, 42`** (trúng lãi **`+74M`**)
- **⚡ Săn Chặt (`k5_773`):** **⏸️ TẠM NGHỈ** (dàn `7s > 5s`).

> **Khuyến nghị chọn chế độ theo khẩu vị rủi ro:** Muốn **lợi nhuận đều & giảm chuỗi thua tối đa** → ưu tiên **💎 Lõi–Lót 70/30 (`cs50_7030m`, MaxThua chỉ 61 kỳ, 15/20 năm & 7/7 năm gần nhất lãi, 2026 +20.9%)**. Muốn **tối đa tăng trưởng ROI & Calmar** → chọn **👑 Quán Quân (`fb50_784m_b20`, +13.0% 20Y, 7/7 năm gần nhất đều >+10%)**. Bắt buộc chuẩn bị quỹ dự phòng tối thiểu **200 ngày ngân sách** (tức `200M` nếu đánh mức `1M/ngày`) và đứng ngoài tuyệt đối ở ngày báo `TẠM NGHỈ`.
