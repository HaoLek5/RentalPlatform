# Danh mục địa chỉ

Nguồn [Địa Chỉ Việt, dữ liệu mở đơn vị hành chính](https://diachiviet.com/du-lieu-mo/), giấy phép [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Xem [ghi nhận nguồn gốc](locations.NOTICE). Dự án rút gọn và nhóm lại tên, mã tỉnh/thành và mã xã/phường/đặc khu để tra cứu nội bộ. Không dùng thông tin dân số hoặc bảng đối chiếu địa giới cũ.

Bản [17bc7dd](https://github.com/HuyChuong/vietnam-administrative-units/tree/17bc7dd44aa71b1aff671664c6ccb2bd21ed5e32) dựng ngày 02/11/2026, phản ánh văn bản có hiệu lực đến 20/09/2026 theo nhà cung cấp. Giữ số 0 ở đầu mã. Danh mục là bản chụp dữ liệu, không tự đồng bộ.

Để tái tạo từ bản nguồn đã tải, chạy `node apps/api/scripts/locations.mjs <đường-dẫn-thư-mục-data>` tại thư mục gốc. Kiểm tra khác biệt, số lượng và mã chuyển địa bàn trước khi nâng phiên bản. Không tự động đổi mã trên tài sản hiện có. Build lại API sau khi cập nhật.
