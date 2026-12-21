# Nghiệm thu xương sống MVP · Phase 14F

Product Owner đã nghiệm thu ngày 21/12/2026. Đối chiếu [nghiệp vụ](BUSINESS.md), [quy tắc](BUSINESS-RULES.md), [kiến trúc](ARCHITECTURE.md) và [lộ trình](ROADMAP.md).

## Kết quả cần kiểm tra

| Luồng | Tiêu chí đạt | Bài thử chính |
|---|---|---|
| Tìm phòng → hẹn xem → ký | Công khai đúng phòng theo bộ lọc, tải được ảnh. Người xin xem không tự duyệt lịch. Hai yêu cầu ký cùng phiên bản chỉ thành công một lần. Tin, ảnh và khả năng đặt lịch biến mất khi phòng đã cho thuê. | [Hợp đồng](../apps/api/test/contracts.test.mjs), [tin đăng](../apps/api/test/listings.test.mjs), [lịch xem](../apps/api/test/appointments.test.mjs) |
| Cọc → cư trú → trả phòng | Đối chiếu cọc, xác nhận lời mời, nhận phòng, chốt chỉ số trả phòng. Chặn bàn giao khi báo hỏng còn mở. Chủ trọ nhận trách nhiệm có lý do, không được thu lại. Cư dân không còn truy cập như người đang ở sau bàn giao. | [Hợp đồng](../apps/api/test/contracts.test.mjs), [bảo trì](../apps/api/test/maintenance.test.mjs) |
| Chỉ số → hóa đơn → thanh toán | Phân bổ đúng thời gian ở và giá áp dụng. Không trừ báo chuyển tiền đang chờ. Đảo phiếu đúng một lần. So sánh công nợ, dashboard và Excel. | [Đồng hồ](../apps/api/test/meters.test.mjs), [tính tiền](../apps/api/test/billing.test.mjs), [báo cáo](../apps/api/test/dashboard.test.mjs) |
| Quyết toán → thanh lý | Kiểm tra bù cọc, hoàn, phản đối, thu nợ còn lại và khóa hồ sơ sau thanh lý. | [Các tình huống 9D và 9E](../apps/api/test/contracts.test.mjs) |
| Đánh giá → kiểm duyệt | Kiểm tra thời gian thuê, liên kết tài khoản, quyền riêng tư, xử lý báo cáo và cập nhật số liệu Admin. | [Đánh giá](../apps/api/test/reviews.test.mjs), [tin đăng](../apps/api/test/listings.test.mjs), [quản trị](../apps/api/test/admin.test.mjs) |
| Phiên và phân quyền | Kiểm tra người chưa đăng nhập, sai vai trò, sai chủ sở hữu, tài khoản bị khóa và thông báo riêng. | [Xác thực](../apps/api/test/auth.test.mjs), [Admin](../apps/api/test/admin.test.mjs), [thông báo](../apps/api/test/notifications.test.mjs) |
| Kiến trúc và dữ liệu | Kiểm tra import trực tiếp giữa bốn workspace, ràng buộc PostgreSQL và mô tả các thao tác Swagger. | [Kiến trúc](../tests/architecture.test.mjs), [database](../tests/database.test.mjs), [API](../apps/api/test/auth.test.mjs) |

Phòng A01 của bài thử hợp đồng được dùng từ đăng tin, tìm phòng, hẹn xem đến ký, nhận và trả phòng. Khu, phòng, ảnh và hồ sơ ban đầu được tạo trực tiếp trong database thử. Các kịch bản tiền điện nước, hoàn tiền, thanh lý và đánh giá dùng thêm hồ sơ riêng để kiểm soát ngày và số tiền. Tin A02 trong môi trường mẫu dành cho kiểm tra giao diện.

## Chạy lại

1. Cài gói theo lockfile, chạy `pnpm build:local` và `pnpm typecheck:local` ở thư mục gốc.
2. Cấu hình `TEST_DATABASE_URL` cho PostgreSQL thử nghiệm riêng với hai migration và quyền CREATEDB. Không dùng database thật. Chạy `pnpm test:mvp`. Kiểm tra cả số lỗi, số bị hủy và số bị bỏ qua đều bằng 0. Các bài API tạo database tạm riêng và dọn sau khi chạy.
3. Khởi động [môi trường mẫu theo hướng dẫn 14E](../README.md) và chạy `pnpm test:browser` trong terminal khác. Cần Chrome trên máy, tin A02 còn hạn, hợp đồng A01 và yêu cầu sửa vòi nước mẫu. Các thay đổi trong môi trường mẫu được giữ lại sau khởi động.
4. [Bài thử Chrome](../scripts/check-browser.mjs) mở tin công khai, đăng nhập riêng từng vai trò, kiểm tra điều hướng Admin, dashboard, tài chính, hợp đồng, bảo trì và trang cư dân. Đối chiếu chiều rộng nội dung với khung 1280 px và 375 px ở các trang được kiểm tra. Bài thử không ký hợp đồng hay thay đổi giao dịch.
5. Dừng mẫu bằng `node scripts/review.mjs --sample --stop`, đợi dừng rồi chạy `pnpm review:local` để trở lại dữ liệu thường.

## Giới hạn nghiệm thu

Chiều rộng 375 px mô phỏng trình duyệt điện thoại trên Chrome máy tính. Thiết bị vật lý, Safari, kiểm thử tải, đánh giá bảo mật chuyên sâu, sao lưu và khôi phục, hạ tầng triển khai và dịch vụ email thực tế cần kiểm tra riêng trước khi vận hành thật. Không dùng kết quả này để kết luận đã sẵn sàng đưa lên production.
