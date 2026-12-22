# Đặc tả nghiệp vụ RentalPlatform

[Tiến độ](ROADMAP.md) · [Quy tắc và ngoại lệ](BUSINESS-RULES.md) · [Kiến trúc](ARCHITECTURE.md)

## Phạm vi quản lý nhà trọ từ 15D

Chủ trọ trực tiếp quản lý một hoặc nhiều khu từ lúc nhận khách đến khi thanh lý. Khách thuê được lưu trong hồ sơ và hợp đồng. Chủ trọ ghi chỉ số, lập hóa đơn, ghi nhận thanh toán, quản lý bảo trì và quyết toán. Khách thuê không cần đăng ký hoặc đăng nhập.

### Quyết định sản phẩm

Quyết định 05 và 06 dưới đây thay thế lựa chọn ban đầu của 15A. Tham khảo lộ trình để biết trạng thái triển khai.

| Mã | Quyết định | Tác động đến sản phẩm |
|---|---|---|
| 01 | Bỏ Marketplace | Gỡ danh sách tìm phòng toàn hệ thống, tìm gần trường, yêu thích và kiểm duyệt tin toàn sàn. |
| 02 | Chia sẻ từng phòng | Chủ trọ chọn phòng đủ điều kiện và gửi đường dẫn riêng có thông tin, ảnh và giá của phòng đó. |
| 03 | Giữ lịch hẹn | Khách đề nghị lịch từ đường dẫn. Chủ trọ quản lý lịch theo phòng. |
| 04 | Bỏ đánh giá | Gỡ chấm điểm, bình luận đánh giá, phản hồi, báo cáo vi phạm đánh giá và các thống kê liên quan. |
| 05 | Bỏ cổng cư dân | Bỏ chuyển chế độ, mời liên kết và tự phục vụ. Giữ hồ sơ khách, người ở ghép, đại diện hợp đồng và toàn bộ lịch sử. |
| 06 | Bỏ nhân viên và phân quyền nội bộ | Không tạo nhân viên, vai trò tùy chỉnh hoặc phân công theo khu. Mỗi chủ trọ chỉ truy cập dữ liệu thuộc quyền sở hữu của mình. |
| 07 | Bốn loại hình cho thuê | Phòng trọ, chung cư mini, căn hộ và nhà nguyên căn. |
| 08 | Thu chi vận hành | Theo dõi cả chi phí vận hành. Tách doanh thu, tiền thực thu, công nợ và cọc khi tính kết quả kinh doanh. |
| 09 | Trang chủ giới thiệu SaaS | Giới thiệu tính năng quản lý, dẫn đến đăng nhập và đăng ký. |
| 10 | Khả năng mở rộng thuê bao | Dự trù quản lý gói. Giá, hạn mức và cách thu phí sẽ được duyệt riêng. |
| 11 | Kế thừa dữ liệu | Dùng lại PostgreSQL và Prisma. Trình duyệt thay đổi schema, kế hoạch chuyển dữ liệu và khôi phục trước khi áp dụng migration. |
| 12 | Giữ kiến trúc | Modular Monolith, monorepo pnpm và Turborepo, NestJS REST API, Next.js và thư viện dùng chung. |
| 13 | Ưu tiên điện thoại | Tối ưu thao tác ghi chỉ số, thu tiền và tra cứu phòng trên màn hình nhỏ. Dùng thanh điều hướng bên trên desktop. |
| 14 | Nhánh tái cấu trúc | Phát triển trên `refactor/saas-management`, lấy [14F](https://github.com/HaoLek5/RentalPlatform/commit/1649c18afb2e5cc11e41db37e9e5d0f20861e530) làm mốc đối chiếu. |

### Chia sẻ và xem phòng · 15B

Chủ trọ mở chi tiết phòng, chọn **Chia sẻ phòng**, kiểm tra ảnh, giá, ngày nhận và tạo liên kết riêng. Ai có liên kết đều xem được nội dung nên chủ trọ cần tránh đưa địa chỉ cụ thể, số điện thoại và giấy tờ vào ảnh hoặc mô tả. Khách xem khu vực, chọn giờ và gửi họ tên, số điện thoại. Tài khoản đã đăng nhập vẫn có thể dùng lịch cá nhân.

Khách lưu mã lịch, vào **Tra lịch xem phòng** và nhập mã cùng số điện thoại. Chủ trọ xác nhận hoặc từ chối trong **Lịch hẹn**. Khách chỉ thấy địa chỉ cụ thể khi lịch được xác nhận và chưa kết thúc. Chủ trọ liên hệ trực tiếp với khách nếu cần thay đổi. Xem [quy tắc 15B](BUSINESS-RULES.md).

### 15C · Phạm vi đã duyệt

RoomShare giữ các đường dẫn chia sẻ riêng, ảnh, liên hệ, hợp đồng và lịch xem. Migration 006 xóa dữ liệu yêu thích, đánh giá, lịch sử sửa đánh giá và báo cáo đã lưu tạm ở bước 004.

### Chủ trọ vận hành trực tiếp · 15D

Từ Tổng quan, chủ trọ kiểm tra việc còn chờ của tất cả khu. Vào hợp đồng đang thuê để ghi nhận báo hỏng thay cho khách. Chủ trọ ghi nhận thỏa thuận bên ngoài ứng dụng cho chi phí sửa chữa, bàn giao và quyết toán. Tài khoản cũ, hồ sơ khách thuê và lịch sử được bảo toàn. Khách xem phòng vẫn có thể đặt lịch qua liên kết riêng.

### Phạm vi giao diện mới

- Chủ trọ vào Tổng quan, Nhà và phòng, Khách thuê, Hợp đồng, Điện nước và dịch vụ, Tài chính, Bảo trì, Lịch hẹn và Cài đặt. Đặt thao tác chia sẻ tại chi tiết phòng.
- Khách thuê được quản lý tại mục Khách thuê. Không thiết kế trang cư dân hoặc bộ chuyển chế độ.
- Admin hệ thống quản lý tài khoản, danh mục và nhật ký. Không có màn hình phân quyền nhân viên.
- Khách nhận đường dẫn xem một phòng và đề nghị lịch. Xem [các quyết định chi tiết còn mở](BUSINESS-RULES.md) trước khi thay đổi xác thực.

## Đối chiếu với phiên bản 14F

| Luồng 14F | Hướng xử lý |
|---|---|
| UC01–UC17, UC40–UC44 | Giữ nghiệp vụ vận hành. Rà soát các bước cần cư dân xác nhận. |
| UC18, UC20, UC24–UC31 | Chuyển điểm bắt đầu sang đường dẫn riêng của từng phòng. |
| UC19, UC21–UC23, UC32–UC38 | Loại khỏi sản phẩm mới. |
| UC39, UC45–UC46 | Tinh gọn thông báo, quản trị và dữ liệu nghiệm thu theo phạm vi mới. |

Các bảng và ví dụ bên dưới ghi lại hành vi đã triển khai đến 14F. Dùng 14 quyết định phía trên khi xác định phạm vi phát triển tiếp.

### Quyền tại mốc 14F

| Người dùng | Tác vụ | Giới hạn |
|---|---|---|
| USER trong chế độ chủ trọ | Quản lý khu, phòng, cư dân, hợp đồng, chi phí và hóa đơn | Chỉ tài sản thuộc mình và dữ liệu liên quan |
| USER là thành viên đang ở | Xác nhận lời mời, xem hợp đồng, gửi chỉ số | Phải liên kết đúng hồ sơ và còn quyền cư trú |
| USER là đại diện | Xem thêm thành viên hiện tại. Từ bản 8D có thể xem và báo chuyển cho hóa đơn đứng tên mình | Quyền đại diện gắn với khoảng thời gian ở và người trả trên hóa đơn |
| ADMIN | Quản trị tài khoản, danh mục và nhật ký | Tách khỏi các API vận hành dành cho USER |
| Người tìm thuê | Tìm, lọc, xem tin và hẹn xem | Tìm và lọc ở 11B, chi tiết ở 11C, hẹn xem ở Phase 12 |

Một USER có thể vừa đi thuê vừa sở hữu khu trọ. Chuyển chế độ đổi giao diện. API vẫn kiểm tra quan hệ của người gọi với từng tài nguyên.

## Luồng vận hành

| Mã | Bắt đầu | Thao tác và kết quả | Mốc |
|---|---|---|---|
| UC01 | Người dùng có email | Đăng ký, xác minh, đăng nhập, chọn chế độ. Có thể khôi phục mật khẩu và thu hồi phiên. | 4A–4B |
| UC02 | ADMIN quản lý danh mục | Thêm, sửa, sắp xếp, bật hoặc tắt các lựa chọn về không gian, nội thất, quy định và tiện ích. | 4C |
| UC03 | Chủ trọ có tài sản | Tạo khu và địa chỉ, khai báo phòng hoặc nhà nguyên căn, sức chứa, giá gợi ý, tiện ích và ảnh. | 5 |
| UC04 | Có phòng sẵn sàng | Tạo hồ sơ cư dân, kiểm tra trùng, lập nháp, khai báo từng khoảng ở và người đại diện. Xác lập hợp đồng, mời từng người, ghi nhận bàn giao thực tế. | 6 |
| UC05 | Hợp đồng đã nhận phòng | Chọn cách thu dịch vụ, ghi mốc đầu, chốt định kỳ từ bảng hoặc ảnh cư dân. Kiểm tra từng đoạn tiêu thụ và xử lý cảnh báo. | 7 |
| UC06 | Đến kỳ thu | Chọn khu và tháng, xem từng dòng, thêm khoản thủ công, tạo nháp, đối chiếu và phát hành. In hoặc lưu PDF kèm VietQR nếu đủ điều kiện. | 8A–8C |
| UC07 | Hóa đơn đã phát hành | Chủ trọ ghi nhận trực tiếp hoặc duyệt báo chuyển. Phân bổ tiền vào hóa đơn, cập nhật số còn lại và QR. | 8D đã chốt |
| UC08 | Chủ trọ cần đối chiếu | Lọc theo khu, phòng, hợp đồng và trạng thái. Xem số còn thu và phiếu thu. Đại diện đã trả phòng xem lịch sử hóa đơn của mình. | 8E đã chốt |
| UC09 | Hợp đồng đã xác lập | Chủ trọ mở sổ cọc, ghi nhận từng lần thu, đối chiếu số còn thiếu và đảo bút toán sai có lý do. | 9A đã chốt |
| UC10 | Gia hạn cùng phòng | Tạo nháp từ kỳ trước, chỉnh điều khoản, xác lập, mời lại cư dân, đối chiếu cọc và xác nhận chuyển tiếp. | 9B đã chốt |
| UC11 | Kết thúc cư trú | Đại diện đề nghị ngày trả. Chủ trọ chốt lịch, kiểm tra đồng hồ, ghi nhận hiện trạng và nhận lại phòng. Hồ sơ chờ quyết toán. | 9C đã chốt |
| UC12 | Quyết toán | Chủ trọ đối chiếu hóa đơn và cọc. Đại diện xác nhận hoặc phản đối. Chủ trọ ghi nhận tiền đã hoàn, nợ chưa trả tiếp tục theo dõi trên hóa đơn. | 9D đã chốt |
| UC13 | Thanh lý | Sau khi đã ghi sổ, hết nợ, hết cọc và không còn tranh chấp, chủ trọ xác nhận khóa hồ sơ. Hai bên xem lại biên bản và in hoặc lưu PDF. | 9E đã chốt |
| UC14 | Báo hỏng | Cư dân đã xác nhận báo sự cố của phòng hoặc khu vực chung, gửi ảnh nếu cần và theo dõi yêu cầu cá nhân. | 10A đã chốt |
| UC15 | Xử lý bảo trì | Chủ trọ đối chiếu ảnh, tiếp nhận, bắt đầu sửa chữa, gửi tiến độ và xác nhận kết quả. Cư dân xem phản hồi trên yêu cầu. | 10B đã chốt |
| UC16 | Chi phí bảo trì | Chủ trọ phân bổ chi phí của yêu cầu đã xử lý. Đại diện xem căn cứ, xác nhận hoặc phản đối. Chủ trọ có thể sửa và gửi lại khi chưa được xác nhận. | 10C đã chốt |
| UC17 | Hoàn tất bảo trì | Người báo hỏng xác nhận kết quả hoặc yêu cầu xử lý lại. Chủ trọ đưa khoản đã được duyệt vào hóa đơn hoặc đối chiếu khi quyết toán cọc. Hai bên xem lịch sử xử lý. | 10D đã chốt |
| UC18 | Đăng tin từ phòng | Chủ trọ chọn phòng, xem điều kiện, nhập giá và ngày nhận, chọn ảnh rồi lưu nháp hoặc đăng. Có thể sửa, tạm dừng, đăng lại, đóng và xem lịch sử tin. | 11A đã chốt |
| UC19 | Tìm phòng công khai | Khách mở trang chủ, chọn khu vực và điều kiện thuê, sắp xếp theo thời gian hoặc giá. Có thể chia sẻ đường dẫn giữ bộ lọc và trang hiện tại. | 11B đã chốt |
| UC20 | Xem chi tiết và liên hệ | Khách mở một tin từ kết quả, xem ảnh, giá, cọc, dịch vụ, đặc điểm và khu vực. Người đăng nhập có thể yêu cầu xem số điện thoại của chủ trọ. | 11C đã chốt |
| UC21 | Tìm gần trường | Chọn cơ sở đại học, giới hạn bán kính hoặc sắp theo khoảng cách, xem sơ đồ các tin của trang đang mở. Trang chi tiết hiển thị khu vực gần đúng và khoảng cách tới các trường mẫu. | 11D đã chốt |
| UC22 | Lưu tin yêu thích | Người đăng nhập lưu tin từ trang chi tiết và xem hoặc bỏ lưu trong danh sách cá nhân. | 11E đã chốt |
| UC23 | Kiểm duyệt tin | Admin tìm tin theo tiêu đề, mã hoặc trạng thái, xem tin đang đăng, nhập lý do khóa hoặc gỡ khóa. Chủ trọ thấy lý do khóa trong quản lý tin. | 11E đã chốt |
| UC24 | Đề xuất lịch xem phòng | Người tìm thuê mở tin, chọn ngày giờ Việt Nam, nhập lời nhắn tùy chọn và gửi yêu cầu. Mở lại mục đặt lịch trên tin để kiểm tra thời hạn và trạng thái. | 12A đã chốt |
| UC25 | Phản hồi lịch xem phòng | Chủ trọ xem yêu cầu, kiểm tra phòng và thời gian rồi xác nhận hoặc từ chối. Người đặt mở lại lịch trên tin để xem phản hồi và có thể gửi yêu cầu mới sau khi bị từ chối. | 12B đã chốt |
| UC26 | Đổi giờ | Chủ trọ đề xuất giờ khác cho yêu cầu đang chờ. Sau xác nhận, mỗi bên có thể gửi đề xuất, rút đề xuất của mình hoặc trả lời đề xuất của bên kia. | 12C đã chốt |
| UC27 | Hủy và hết hạn | Trước giờ bắt đầu, mỗi bên có thể hủy lịch kèm lý do. Hệ thống xử lý lịch và đề xuất quá hạn, giữ nguyên lịch đã xác nhận nếu chỉ đề xuất hết hạn. | 12C đã chốt |
| UC28 | Lịch tuần và địa chỉ | Tài khoản xem lịch cả hai vai trò. Chỉ người đặt đã được xác nhận được mở địa chỉ của buổi hẹn. | 12D đã chốt |
| UC29 | Kết quả xem phòng | Chủ trọ ghi nhận đã xem hoặc không đến một lần sau giờ kết thúc. Người đặt xem kết quả trong lịch cá nhân. | 12D đã chốt |
| UC30 | Thông báo lịch hẹn | Hai vai trò cùng xem thông báo cá nhân trong trang lịch, đánh dấu đã đọc và nhận email khi bên kia cập nhật lịch. | 12E đã chốt |
| UC31 | Đồng bộ lịch | Hệ thống xử lý lịch và đề xuất còn chờ khi tin thay đổi trạng thái hoặc phòng có hợp đồng mới. | 12E đã chốt |
| UC32 | Điều kiện đánh giá | Cư dân hiện tại hoặc đã chuyển đi xem số ngày cư trú xác nhận, trạng thái và hạn đánh giá tại từng khu trong Hợp đồng của tôi. | 13A đã chốt |
| UC33 | Đăng và sửa đánh giá | Cư dân đủ điều kiện chấm sao, viết nhận xét tùy chọn và chọn ẩn danh. Tác giả xem và chỉnh sửa bài đã đăng trong 30 ngày. Mỗi lần thay đổi lưu phiên bản trước. | 13B đã chốt |
| UC34 | Xem đánh giá khu trọ | Khách xem điểm tổng thể trên thẻ tin, điểm từng tiêu chí và nhận xét của cư dân đã xác minh ở trang chi tiết. | 13C đã chốt |
| UC35 | Phản hồi đánh giá | Chủ trọ xem đánh giá công khai tại khu mình quản lý, đăng và sửa một phản hồi. Cư dân và khách xem phản hồi cùng bài. | 13D đã chốt |
| UC36 | Gỡ và khôi phục | Tác giả gỡ bài khỏi danh sách và điểm công khai, sau đó có thể khôi phục khi vẫn đủ điều kiện. | 13D đã chốt |
| UC37 | Báo cáo đánh giá | Người dùng đăng nhập báo cáo bài công khai của người khác. Admin xem xét và quyết định giữ hoặc ẩn, có ghi lý do. | 13E đã chốt |
| UC38 | Thông báo đánh giá | Chủ trọ nhận tin về bài mới, tác giả nhận tin khi chủ trọ phản hồi hoặc Admin ẩn bài. Người báo cáo nhận kết quả xử lý. | 13E đã chốt |
| UC39 | Trung tâm thông báo | Người dùng mở chuông, lọc thông báo theo phân hệ và trạng thái đọc, đánh dấu từng tin hoặc cả trang và mở màn hình nghiệp vụ tương ứng. | 14A đã chốt |
| UC40 | Tổng quan vận hành | Chủ trọ chọn một khu hoặc toàn bộ, xem doanh thu sáu kỳ, công nợ, tỷ lệ phòng đang ở, hạn hợp đồng và yêu cầu bảo trì. | 14B đã chốt |
| UC41 | Đối chiếu tài chính | Chủ trọ chọn tháng và khu, kiểm tra hóa đơn, thực thu và biến động tiền cọc, xuất Excel. | 14C đã chốt |
| UC42 | Điều chỉnh khoản thu | Chủ trọ đảo toàn bộ phiếu trực tiếp đủ điều kiện trước quyết toán, ghi lại khoản đúng. Sau ghi sổ chỉ thu trong phần nợ còn lại kèm lý do. | 14C đã chốt |
| UC43 | Bảo trì khi trả phòng | Chủ trọ xử lý hoặc nhận trách nhiệm kèm lý do trước bàn giao. Tiếp tục sửa sau khi khách trả phòng và giữ lịch sử. | 14D đã chốt |
| UC44 | Đại diện kế tiếp | Đại diện hiện tại đã xác nhận tiếp tục duyệt các khoản đang chờ theo lịch ở, giữ nguyên người báo và các khoản đã chốt. | 14D đã chốt |
| UC45 | Tổng quan quản trị | Admin xem số tài khoản, tin còn hạn, tin bị khóa, báo cáo đánh giá và hoạt động gần nhất. Chọn thẻ để đi đến danh sách chi tiết. | 14E đã chốt |
| UC46 | Nghiệm thu độc lập | Người kiểm thử đăng nhập bằng ba tài khoản mẫu và kiểm tra liên kết giữa dữ liệu chủ trọ, cư dân và quản trị. | 14E đã chốt |

### Ví dụ nghiệm thu xuyên suốt

Phòng 3.000.000 đồng/tháng, trả trước theo ngày thực tế. Khách nhận phòng ngày 16/04. Điện trả sau, chỉ số đầu 100, cuối tháng 225, giá 3.500 đồng/kWh. Giả sử không có phí khác hay thay đổi giá.

1. Tháng 4 có 15 ngày tính tiền thuê. Dòng tiền phòng là 1.500.000 đồng.
2. Tháng 5, nếu khách ở trọn tháng, thu 3.000.000 đồng tiền phòng và 437.500 đồng tiền điện tháng 4. Tổng là 3.437.500 đồng.
3. Trong 8D, đại diện báo chuyển 1.000.000 đồng. Số còn thu vẫn là 3.437.500 đồng cho đến khi chủ trọ xác nhận. Sau xác nhận còn 2.437.500 đồng.
4. Nếu khách trả phòng ngày 01/05, tháng 5 chỉ còn khoản điện tháng 4 khi đã có mốc trả phòng hợp lệ. Phát hành hóa đơn này trước khi quyết toán. Thanh lý thuộc 9E.

## Các luồng liên phân hệ trong bộ kiểm thử MVP

- **Vận hành** — Xử lý cọc, gia hạn hoặc thanh lý. Cư dân báo hỏng, chủ trọ xác nhận chi phí và chọn cách thu.
- **Tìm thuê** — Chủ trọ bật Listing từ Unit trống hoặc sắp hết hợp đồng. Người tìm thuê lọc theo giá, tiện ích và khoảng cách tới trường, hẹn xem rồi đổi hoặc hủy lịch nếu cần. Hợp đồng mới làm ẩn tin.
- **Đánh giá** — Xác minh lịch sử thuê tại khu trước khi cho chấm tổng thể, chủ trọ, an ninh, Wi-Fi và minh bạch điện nước. Lưu lịch sử sửa và hỗ trợ báo cáo vi phạm.

Xem [bảng kiểm nghiệm thu](MVP-CHECKLIST.md) để tìm các bài thử, [quy tắc nghiệp vụ](BUSINESS-RULES.md) để đối chiếu kết quả và [lộ trình](ROADMAP.md) để tra trạng thái từng mốc.
