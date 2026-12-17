# Lộ trình RentalPlatform

**Cập nhật ngày 17/12/2026.** Đã chốt tài liệu và Phase 8D tại phiên bản chức năng [50f2225](https://github.com/HaoLek5/RentalPlatform/commit/50f2225a178b88a487c13ea0c960f8d8415acf61). Tra từng commit tại [CHANGELOG](CHANGELOG.md).

## Trạng thái hiện tại

| Phase | Kết quả | Trạng thái |
|---|---|---|
| 1–2 | Phạm vi cho thuê, thiết kế dữ liệu và ràng buộc | Đã duyệt thiết kế |
| 3 | Monorepo, ứng dụng web, API và PostgreSQL | Đã chốt |
| 4A–4C | Xác thực, phiên, hồ sơ, quản trị và danh mục | Đã chốt |
| 5A–5C | Khu, phòng, danh mục và ảnh | Đã chốt |
| 6A–6C | Cư dân, hợp đồng nháp, xác lập và bàn giao | Đã chốt |
| 7A–7D | Dịch vụ, đồng hồ, chỉ số và đối soát | Đã chốt |
| 8A–8C | Tính thử, phát hành hóa đơn, ngân hàng và in | Đã chốt |
| 8D | Báo chuyển khoản, xác nhận và ghi nhận tiền | Đã chốt |
| 8E | Công nợ | Thuộc Phase 8 đã duyệt, chưa triển khai |

**Tiếp theo là 8E · Công nợ.** Trước khi triển khai, thống nhất mốc tính quá hạn, cách hiển thị khoản chờ xác nhận và quyền xem nợ khi đã trả phòng. Xem [các điểm cần chốt](BUSINESS-RULES.md).

## Phần còn lại của MVP

Sau 8D còn **8E và 6 phase lớn** theo cách chia dưới đây. Việc đánh số và phạm vi 9–14 là đề xuất để Product Owner xem xét. Các tiêu chí trong bảng là mục tiêu nghiệm thu, chưa phải kết quả kiểm thử.

| Phase | Phạm vi | Điều kiện hoàn thành đề xuất |
|---|---|---|
| 8E | Công nợ | Đối chiếu số dư theo hóa đơn, phòng, hợp đồng và khu. Phân biệt chưa đến hạn, quá hạn và đã tất toán. Tổng khớp các phân bổ đã xác nhận. |
| 9 | Cọc, gia hạn, thanh lý | Theo dõi thu, chuyển, trừ và hoàn cọc. Chốt chỉ số cuối, quyết toán và giải phóng phòng đúng ngày. |
| 10 | Bảo trì | Cư dân báo hỏng. Chủ trọ tiếp nhận, xử lý, xác nhận chi phí. Một khoản chỉ được thu một lần. |
| 11 | Thị trường cho thuê | Bật tin từ phòng đủ điều kiện, tìm kiếm theo vị trí, giá, tiện ích và trường học. Tự ẩn tin khi có hợp đồng mới. |
| 12 | Hẹn xem phòng | Đặt, xác nhận, đổi và hủy lịch. Chặn lịch trùng khi một người tham gia ở hai vai trò. |
| 13 | Đánh giá xác thực | Kiểm tra lịch sử cư trú, chấm năm tiêu chí, sửa có lịch sử, báo cáo và kiểm duyệt. |
| 14 | Hoàn thiện MVP | Hoàn thiện thông báo, báo cáo, quản trị và kiểm thử xuyên suốt từ tìm phòng đến trả phòng. |

## Các mốc kiểm tra

- **Hết 10** — Chủ trọ vận hành trọn một vòng thuê, gồm nhận phòng, thu tiền, bảo trì và trả phòng.
- **Hết 13** — Người thuê tìm phòng, hẹn xem và đánh giá sau khi đủ điều kiện.
- **Hết 14** — Các luồng liên phân hệ cùng hoạt động. Trước khi vận hành thật còn cần đánh giá bảo mật, hiệu năng, sao lưu, khôi phục và triển khai.

Việc có sẵn bảng trong [schema](../packages/database/prisma/schema.prisma) không xác nhận chức năng đã có API hay giao diện. Không dùng số phase để suy ra phần trăm khối lượng đã hoàn thành.
