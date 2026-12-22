# Lộ trình RentalPlatform

**Cập nhật ngày 22/12/2026.** Đã chốt 15A, 15B và [14 lựa chọn A](BUSINESS.md) cho phần mềm quản lý nhà trọ. Tra từng commit tại [CHANGELOG](CHANGELOG.md).

## Chuyển sang SaaS quản lý nhà trọ

| Đợt | Kết quả cần đạt | Trạng thái |
|---|---|---|
| 15A | Chuẩn hóa phạm vi, quyền, luồng giữ và bỏ, mốc Git | Đã chốt |
| 15B | Đóng sàn và đánh giá, liên kết riêng, lịch khách, migration 003 | Đã chốt |
| 15C | Tinh gọn API và trình duyệt schema, migration, phương án khôi phục | Tiếp theo |
| 15D | Hoàn thiện tài khoản tùy chọn và phân quyền vận hành | Dự kiến |
| 16 | Trang giới thiệu và giao diện ưu tiên điện thoại, điều hướng desktop | Dự kiến |
| 17 | Sơ đồ phòng và thao tác vận hành theo khu | Dự kiến |
| 18 | Thu chi, lợi nhuận và xử lý tiền trả trước | Dự kiến |
| 19 | Nhân viên theo khu và kiểm tra quyền | Dự kiến |
| 20 | Kiểm thử xuyên suốt và nghiệm thu phiên bản quản lý nhà trọ | Dự kiến |

Khi bàn giao cho Gemini, dùng bản đã nghiệm thu trên nhánh tái cấu trúc làm gốc cho nhánh giao diện. Đối chiếu chức năng đang có trước khi thiết kế các màn hình dự kiến.

## Lịch sử MVP đến 14F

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
| 8E | Công nợ | Đã chốt |

## Phase 9 · Đã chốt

| Đợt | Phạm vi | Trạng thái |
|---|---|---|
| 9A | Thu cọc nhiều lần, thu bổ sung và đảo giao dịch có lý do | Đã chốt |
| 9B | Gia hạn bằng hợp đồng kế tiếp và chuyển số dư cọc | Đã chốt |
| 9C | Thông báo trả phòng và bàn giao thực tế | Đã chốt |
| 9D | Quyết toán, bù trừ nghĩa vụ và hoàn cọc | Đã chốt |
| 9E | Thanh lý và lưu lịch sử sau khi đã giải phóng phòng ở 9C | Đã chốt |

## Phase 10 · Đã chốt nghiệp vụ bảo trì

| Đợt | Phạm vi | Trạng thái |
|---|---|---|
| 10A | Cư dân báo hỏng, đính kèm ảnh và theo dõi yêu cầu | Đã chốt |
| 10B | Chủ trọ tiếp nhận, xử lý và cập nhật tiến độ | Đã chốt |
| 10C | Phân bổ, xác nhận chi phí và xử lý tranh chấp | Đã chốt |
| 10D | Tích hợp hóa đơn và cọc, đóng yêu cầu, lưu lịch sử | Đã chốt |

## Phase 11 · Thị trường cho thuê

| Đợt | Phạm vi | Trạng thái |
|---|---|---|
| 11A | Chủ trọ tạo và quản lý tin từ phòng | Đã chốt |
| 11B | Trang tìm thuê công khai, bộ lọc và sắp xếp | Đã chốt |
| 11C | Chi tiết, thư viện ảnh, giá và liên hệ | Đã chốt |
| 11D | Bản đồ và khoảng cách đến trường | Đã chốt |
| 11E | Tin yêu thích, kiểm duyệt và kiểm thử vòng đời tin | Đã chốt |

## Phase 12 · Lịch hẹn xem phòng · Đã chốt

| Đợt | Phạm vi | Trạng thái |
|---|---|---|
| 12A | Người tìm thuê đề xuất lịch từ tin đang đăng | Đã chốt |
| 12B | Chủ trọ tiếp nhận, xác nhận, từ chối, kiểm tra trùng hai vai trò | Đã chốt |
| 12C | Đề xuất đổi giờ, hủy và tự động hết hạn | Đã chốt |
| 12D | Lịch biểu hai vai trò, địa chỉ, hoàn thành và không đến | Đã chốt |
| 12E | Thông báo trong ứng dụng và email, liên kết hợp đồng và tin, kiểm thử xuyên suốt | Đã chốt |

## Phase 13 · Đánh giá xác thực · Đã chốt

Product Owner đã duyệt toàn bộ phương án A ngày 20/12/2026. Xem [quy tắc BR52–BR63](BUSINESS-RULES.md).

| Đợt | Phạm vi | Trạng thái |
|---|---|---|
| 13A | Xác minh cư trú và tính số ngày theo khu | Đã chốt |
| 13B | Viết, chấm điểm, ẩn danh và sửa có lịch sử | Đã chốt |
| 13C | Hiển thị đánh giá và tổng hợp điểm trên Marketplace | Đã chốt |
| 13D | Chủ trọ phản hồi, tác giả gỡ và khôi phục | Đã chốt |
| 13E | Báo cáo, kiểm duyệt, thông báo và kiểm thử xuyên suốt | Đã chốt |

## Phase 14 · Hoàn thiện MVP

Product Owner đã duyệt toàn bộ phương án A ngày 20/12/2026. Nếu cần thay đổi schema, trình duyệt riêng trước khi triển khai.

| Đợt | Phạm vi | Trạng thái |
|---|---|---|
| 14A | Trung tâm thông báo thống nhất | Đã chốt |
| 14B | Dashboard chủ trọ và báo cáo vận hành | Đã chốt |
| 14C | Báo cáo tài chính, xuất Excel và điều chỉnh giao dịch | Đã chốt |
| 14D | Ngoại lệ liên phân hệ, chuyển trách nhiệm bảo trì và trả phòng | Đã chốt |
| 14E | Dashboard Admin và dữ liệu mẫu nghiệm thu riêng | Đã chốt |
| 14F | [Kiểm thử tổng thể và rà soát MVP](MVP-CHECKLIST.md) | Đã chốt |

## Các mốc kiểm tra

- **Hết 10** — Chủ trọ vận hành trọn một vòng thuê, gồm nhận phòng, thu tiền, bảo trì và trả phòng.
- **Hết 13** — Người thuê tìm phòng, hẹn xem và đánh giá sau khi đủ điều kiện.
- **Hết 14** — Các luồng liên phân hệ cùng hoạt động. Trước khi vận hành thật còn cần đánh giá bảo mật, hiệu năng, sao lưu, khôi phục và triển khai.

Việc có sẵn bảng trong [schema](../packages/database/prisma/schema.prisma) không xác nhận chức năng đã có API hay giao diện. Không dùng số phase để suy ra phần trăm khối lượng đã hoàn thành.
