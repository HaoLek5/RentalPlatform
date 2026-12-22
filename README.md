# RentalPlatform · Quản lý nhà trọ

**Phạm vi từ 15D** · Chủ trọ tự quản lý khu, phòng, khách thuê, hợp đồng, điện nước, hóa đơn, công nợ và bảo trì. Bỏ quản lý nhân viên, phân quyền theo khu và cổng cư dân. Khách vẫn xem phòng và đặt lịch qua liên kết riêng.

[Phạm vi sản phẩm](docs/BUSINESS.md) · [Lộ trình chuyển đổi](docs/ROADMAP.md)

**Đã chốt 15A–15D** trên nhánh `refactor/saas-management`. Dùng nhánh này khi làm giao diện quản lý nhà trọ. Các hướng dẫn từ 14F trở về trước mô tả phiên bản cũ.

## Tài liệu dự án

Bắt đầu với [Đặc tả nghiệp vụ](docs/BUSINESS.md) để hiểu các vai trò và luồng sử dụng. Mở [Lộ trình](docs/ROADMAP.md) để xem mốc đã chốt, bản đang nghiệm thu và phần còn lại của MVP.

| Cần tra cứu | Tài liệu |
|---|---|
| Quy tắc tính tiền, quyền truy cập, ngoại lệ | [Quy tắc nghiệp vụ](docs/BUSINESS-RULES.md) |
| Kiến trúc, module, cách chạy và kiểm thử | [Kiến trúc](docs/ARCHITECTURE.md) |
| Thay đổi và commit GitHub theo Phase | [Lịch sử phiên bản](docs/CHANGELOG.md) |
| Thiết kế cơ sở dữ liệu | [Phiếu duyệt Phase 2](docs/phase-2.md) · [Schema hiện tại](packages/database/prisma/schema.prisma) |
| Địa giới và nguồn dữ liệu | [Địa chỉ](docs/locations.md) · [Thông báo nguồn](docs/locations.NOTICE) |
| Quy ước làm việc với Codex | `AGENTS.md` tại thư mục gốc trên máy phát triển (tệp cục bộ) |

## Phase 15D · Nghiệm thu vận hành

Dùng bản sao thử nghiệm đã áp dụng migration đến 006. Tài khoản mẫu mới chỉ gồm admin và landlord. Dữ liệu mẫu cũ có thể vẫn còn tài khoản cũ.

1. Đăng nhập bằng chủ trọ, mở Tổng quan. Kiểm tra việc còn chờ của các khu. Dùng một chủ trọ khác để kiểm tra cách ly dữ liệu. Các API tự phục vụ đã gỡ.
2. Tạo khách thuê không liên kết tài khoản. Vào hợp đồng đang thuê để ghi nhận báo hỏng, cập nhật sửa chữa và phân bổ chi phí. Nhập ngày, căn cứ và kết quả thỏa thuận.
3. Thử tranh chấp bàn giao. Kiểm tra hợp đồng vẫn hoạt động. Khi thống nhất, ghi nhận lại và kiểm tra quyết toán. Chỉ ghi sổ sau khi chốt phương án hiện hành.
4. Kiểm tra các URL `/tenancy`, `/favorites`, `/reviews` trả 404. Đối chiếu các khoản chờ chuyển tiền và chi phí tranh chấp để bảo đảm hệ thống không tự ghi nhận.

## Phase 15C · Kiểm tra liên kết sau chuyển đổi

Chạy `node --test apps/api/test/reviews.test.mjs` với `TEST_DATABASE_URL` riêng để kiểm tra các API đã gỡ và schema sau migration 006. Migration này xóa vĩnh viễn dữ liệu cũ. Xem [phạm vi xóa](docs/ARCHITECTURE.md) trước khi chạy lệnh review hoặc deploy.

Mở lại liên kết `/tin/[slug]` từ 15B. Kiểm tra nội dung, ảnh, liên hệ và đặt lịch. Trong Network của trình duyệt, kiểm tra các yêu cầu chi tiết dùng `/api/room-shares/:slug`. API cũ `/api/market/:slug` và danh sách `/api/room-shares` phải trả 404. Sau khi thu hồi, kiểm tra cả URL ảnh đã mở trước đó.

## Phase 15B · Nghiệm thu trên cơ sở dữ liệu thử nghiệm

1. Chạy `pnpm build:local` và `pnpm test:mvp` với `TEST_DATABASE_URL` trỏ đến PostgreSQL thử nghiệm riêng. Các fixture tạo cơ sở dữ liệu tạm và chạy migration. Bản 15B cần migration 003. Lệnh review tự chạy migration trên dữ liệu tương ứng, vì vậy chỉ dùng bản mẫu tách biệt khi thử.
2. Mở trang chủ và kiểm tra đăng ký, đăng nhập, tra lịch. Không có danh sách phòng công khai. Chủ trọ vào chi tiết phòng đủ điều kiện, chọn **Chia sẻ phòng**. Với tin cũ, bấm **Tạo liên kết riêng** trước khi sao chép.
3. Mở liên kết ở cửa sổ riêng tư và gửi họ tên, số điện thoại, giờ xem. Lưu mã lịch. Thử gửi lại cùng số với đầu +84. Kiểm tra chỉ có một yêu cầu.
4. Vào `/tra-lich` với mã và số điện thoại. Kiểm tra địa chỉ trước và sau khi chủ trọ xác nhận. Thử sai số. Thu hồi liên kết, bật lại và kiểm tra đường dẫn cũ cùng ảnh cũ trả 404.
5. Đối chiếu các quyết định và giới hạn tại [Quy tắc 15B](docs/BUSINESS-RULES.md). Các hướng dẫn từ mốc 14F trở xuống được giữ để đối chiếu lịch sử.

## Phase 14F · Nghiệm thu MVP

Xem [bảng kiểm MVP](docs/MVP-CHECKLIST.md) để đối chiếu các luồng, dữ liệu và giới hạn kiểm thử.

- Sau `pnpm build:local`, chạy `pnpm typecheck:local`. Đặt `TEST_DATABASE_URL` trỏ đến PostgreSQL thử nghiệm đã áp dụng migration, có quyền tạo database tạm rồi chạy `pnpm test:mvp`.
- Chạy `pnpm review:sample` theo hướng dẫn bên dưới. Khi môi trường mẫu hoạt động, dùng terminal thứ hai chạy `pnpm test:browser` với Chrome đã cài. Thử trước khi thay đổi bộ mẫu. Tin A02 phải còn hiển thị.

## Phase 14E · Nghiệm thu Admin và dữ liệu mẫu

Mở [Quản trị](http://localhost:3000/admin) bằng tài khoản ADMIN. Đối chiếu thẻ Tổng quan với các tab Người dùng, Tin đăng, Đánh giá và Nhật ký.

### Chạy riêng với tài khoản mẫu

Hai chế độ dùng chung cổng web và API. Từ thư mục gốc sau khi build, dừng máy chủ thường bằng `node scripts/review.mjs --stop`. Đợi máy chủ dừng rồi chạy `pnpm review:sample`.

1. Mở `.local/sample/accounts.json` trong VS Code để lấy thông tin đăng nhập mẫu. Giữ tệp này trên máy. Dùng cửa sổ riêng tư mới khi chuyển môi trường.
2. Tại [Đăng nhập](http://localhost:3000/login), dùng tài khoản admin. Lần đầu có 3 tài khoản, 1 tin còn hạn và 1 báo cáo đánh giá chờ xử lý. Thử giữ hoặc ẩn đánh giá và đối chiếu Nhật ký.
3. Dùng landlord và tenant để kiểm tra phòng A01, hợp đồng, ba kỳ hóa đơn và báo hỏng. A02 là phòng trống có tin mẫu. Khởi động lại giữ nguyên các thay đổi.
4. Để quay lại dữ liệu thường, dừng bằng `node scripts/review.mjs --sample --stop`, đợi máy chủ dừng rồi chạy `pnpm review:local`.

## Phase 14D · Nghiệm thu bảo trì khi trả phòng

1. Chọn hợp đồng thử đã đến ngày trả phòng, còn báo hỏng mở. Kiểm tra thao tác bàn giao báo cần xử lý bảo trì.
2. Trong [Bảo trì](http://localhost:3000/maintenance), lọc **Cần xử lý trước bàn giao**. Mở yêu cầu, chọn **Nhận trách nhiệm trước bàn giao**, ghi lý do và xác nhận. Thao tác này khóa việc thu chi phí từ người thuê.
3. Kiểm tra lịch sử, bàn giao khi đã hết vướng mắc và tiếp tục cập nhật sửa chữa. Kiểm tra đại diện đã xác nhận của kỳ ở hiện tại có thể duyệt khoản đang chờ, người hết vai trò không còn quyền duyệt.

## Phase 14C · Nghiệm thu tài chính

1. Trong chế độ Chủ trọ, mở [Tài chính](http://localhost:3000/finance), chọn tháng và khu. So sánh doanh thu với Tổng quan, phần còn nợ với hóa đơn cùng kỳ và thực thu với các giao dịch trong tháng.
2. Xuất Excel và đối chiếu bốn trang Tổng hợp, Hóa đơn, Thanh toán và Tiền cọc.
3. Trên dữ liệu thử, đảo một phiếu thu trực tiếp chưa hoàn trước quyết toán, nhập lý do, kiểm tra công nợ tăng và lịch sử giữ cả hai phiếu. Ghi lại khoản đúng ở Tính tiền.
4. Sau khi ghi sổ quyết toán, kiểm tra phiếu bị khóa đảo và khoản thu bổ sung cần lý do, tối đa bằng dư nợ.

## Phase 14B · Nghiệm thu tổng quan vận hành

1. Đăng nhập bằng tài khoản USER, chọn chế độ Chủ trọ và mở [Tổng quan vận hành](http://localhost:3000/dashboard).
2. So sánh tất cả khu với từng khu. Kiểm tra doanh thu sáu kỳ theo hóa đơn đã phát hành, đối chiếu dư nợ tất cả kỳ tại trang Công nợ.
3. Kiểm tra tỷ lệ phòng đang ở, ngày trả phòng trong 30 ngày tới và các báo hỏng khẩn cấp. Bấm Làm mới sau khi cập nhật dữ liệu.

## Phase 14A · Nghiệm thu trung tâm thông báo

1. Mở chuông tại [Tài khoản](http://localhost:3000/account) hoặc vào [Trung tâm thông báo](http://localhost:3000/notifications). Kiểm tra tổng chưa đọc và lọc theo phân hệ, trạng thái.
2. Đánh dấu riêng một tin hoặc các tin trên trang đang xem. So sánh với hộp thông báo lịch hẹn hoặc đánh giá. Tin không nằm trên trang vẫn giữ nguyên trạng thái.
3. Mở một thông báo để kiểm tra trang đích theo vai trò. Thử chuyển tài khoản để kiểm tra dữ liệu riêng biệt. Tài khoản chưa có thông báo sẽ thấy danh sách trống.

## Phase 13E · Nghiệm thu báo cáo và kiểm duyệt

1. Dùng tài khoản khác tác giả, mở đánh giá trên tin công khai hoặc [trang chủ trọ](http://localhost:3000/reviews). Chọn **Báo cáo đánh giá**, chọn lý do và gửi. Tải lại rồi gửi lần nữa để kiểm tra chặn trùng.
2. Trong phiên Admin riêng, mở [Quản trị](http://localhost:3000/admin), chọn **Đánh giá**. Thử giữ hoặc ẩn một bài và nhập lý do. Đối chiếu kết quả tại trang tin sau khi tải lại.
3. Người báo cáo mở [Tài khoản](http://localhost:3000/account), chọn **Thông báo đánh giá**, xem kết quả và đánh dấu đã đọc. Khi Admin ẩn bài, kiểm tra thêm thông báo của tác giả.

## Phase 13D · Nghiệm thu phản hồi, gỡ và khôi phục

1. Dùng hai phiên trình duyệt riêng. Cư dân đăng một bài ẩn danh. Chủ trọ mở [Đánh giá của cư dân](http://localhost:3000/reviews), kiểm tra tên hiển thị và chọn **Phản hồi**. Lưu rồi sửa phản hồi.
2. Cư dân tải lại [Hợp đồng của tôi](http://localhost:3000/tenancy) và kiểm tra phản hồi. Chọn **Gỡ đánh giá**, xác nhận và tải lại trang chủ trọ. Kiểm tra bài và phản hồi đã biến mất trên tin công khai.
3. Cư dân chọn **Khôi phục đánh giá** khi còn đủ điều kiện. Kiểm tra phản hồi cũ, điểm khu trọ và hạn sửa ban đầu.

## Phase 13C · Nghiệm thu đánh giá công khai

1. Trên [trang tìm phòng](http://localhost:3000/), chọn tin của khu đã có đánh giá. Đối chiếu điểm và số bài trên thẻ tin với trang chi tiết. Bấm dòng điểm để tới **Đánh giá khu trọ**.
2. Kiểm tra bài ẩn danh, bài chỉ chấm sao và số lượt chấm Wi-Fi. Từ sáu bài, chuyển trang và xác nhận điểm vẫn tính trên toàn khu.
3. Thử mở đường dẫn đánh giá của một tin đã tạm dừng. Xác nhận API trả 404. Khu chưa có bài sẽ hiện **Chưa có đánh giá**.

## Phase 13B · Nghiệm thu đăng và sửa đánh giá

1. Tại [Hợp đồng của tôi](http://localhost:3000/tenancy), chọn **Viết đánh giá** ở khu đủ điều kiện. Thử gửi thiếu điểm để kiểm tra cảnh báo.
2. Chấm đủ bốn mục bắt buộc. Để Wi-Fi không áp dụng, thêm nhận xét và chọn **Đăng ẩn danh**. Sau khi đăng, tải lại để kiểm tra điểm và lựa chọn hiển thị.
3. Mở **Sửa đánh giá** ở hai tab. Lưu thay đổi Wi-Fi ở tab đầu rồi thử lưu nội dung khác tại tab còn lại. Kiểm tra cảnh báo xung đột và đối chiếu bản mới. Phần hiển thị công khai trên Marketplace thuộc 13C.

## Phase 13A · Nghiệm thu điều kiện đánh giá

1. Đăng nhập tài khoản cư dân và mở [Hợp đồng của tôi](http://localhost:3000/tenancy). Tìm **Điều kiện đánh giá**. Cư dân đã chuyển đi vẫn có thể xem mục này.
2. Đối chiếu số ngày từng khu theo [BR52–BR55](docs/BUSINESS-RULES.md). Kiểm tra ngày xác nhận muộn, ở ghép và đổi phòng. Tại 29 ngày hiển thị còn thiếu một ngày, tại 30 ngày đủ điều kiện nếu còn hạn.
3. Kiểm tra hạn đến hết ngày thứ 180 sau khi rời khu và trạng thái hết hạn từ ngày thứ 181. Nhấn nút cập nhật để tải lại. Biểu mẫu gửi đánh giá thuộc 13B.

## Phase 12E · Nghiệm thu thông báo và vòng đời lịch hẹn

1. Đặt lịch bằng tài khoản người thuê. Chủ trọ mở **Thông báo lịch hẹn** trên [/appointments](http://localhost:3000/appointments), kiểm tra số chưa đọc và đánh dấu đã đọc. Danh sách tự làm mới sau tối đa 30 giây khi trang đang mở.
2. Chủ trọ xác nhận hoặc đề xuất giờ mới. Người thuê kiểm tra [/my-viewings](http://localhost:3000/my-viewings) và email thử. Máy chủ nghiệm thu dùng SMTP cục bộ tại cổng 1025. Khi không có SMTP, thông báo trong ứng dụng vẫn hoạt động.
3. Dùng dữ liệu thử riêng cho từng trường hợp tạm dừng, hết hạn, đóng tin, khóa tin và xác lập hợp đồng. Đối chiếu trạng thái lịch, đề xuất và người nhận theo [BR50–51](docs/BUSINESS-RULES.md).

## Phase 12D · Nghiệm thu lịch tuần, địa chỉ và kết quả

1. Mở **Lịch tuần** tại [/my-viewings](http://localhost:3000/my-viewings) hoặc [/appointments](http://localhost:3000/appointments). Chuyển tuần, đối chiếu nhãn **Đi xem** và **Đón khách** theo giờ Việt Nam.
2. Người đặt chọn **Xem địa chỉ** sau khi được xác nhận. Thử ẩn địa chỉ và kiểm tra lại sau khi hủy hoặc ghi nhận kết quả.
3. Chủ trọ chọn **Đã xác nhận**. Với lịch đã kết thúc, chọn **Ghi nhận đã xem** hoặc **Ghi nhận không đến**, kiểm tra tên khách rồi **Lưu kết quả**. Kiểm tra bộ lọc tương ứng và lịch cá nhân của người đặt.

## Phase 12C · Nghiệm thu đổi giờ và hủy lịch

1. Dùng hai phiên riêng. Khách mở [Lịch xem của tôi](http://localhost:3000/my-viewings). Chủ trọ mở [Lịch xem phòng](http://localhost:3000/appointments).
2. Chủ trọ đề xuất giờ khác cho yêu cầu đang chờ. Khách tải lại và đồng ý. Kiểm tra cả hai bên thấy lịch đã xác nhận theo giờ mới.
3. Khách đề xuất đổi giờ, thử rút hoặc để chủ trọ từ chối. Đối chiếu giờ cũ vẫn giữ nguyên. Thử lại và đồng ý.
4. Hủy lịch trước giờ xem, kiểm tra bắt buộc nhập lý do và cả hai bên xem được lý do. Kiểm thử API riêng bao gồm đề xuất quá hạn và giờ mới bị trùng.

## Phase 12B · Nghiệm thu tiếp nhận lịch

1. Dùng hai phiên riêng. Người tìm thuê gửi lịch theo hướng dẫn 12A. Chủ trọ mở [Lịch xem phòng](http://localhost:3000/appointments) và kiểm tra mục Chờ xác nhận.
2. Từ chối một yêu cầu. Người đặt mở lại tin, xem phản hồi và gửi giờ mới. Chủ trọ xác nhận, người đặt chọn Cập nhật trạng thái.
3. Thử hai người cùng đề xuất một giờ. Sau khi xác nhận một yêu cầu, kiểm tra hệ thống chặn xác nhận yêu cầu còn lại. Đối chiếu bộ lọc và thử hai lịch liền giờ.

## Phase 12A · Nghiệm thu đặt lịch xem phòng

1. Từ [trang chủ](http://localhost:3000/), mở tin đang đăng của một người khác. Chọn Đặt lịch xem phòng. Nếu cần, đăng nhập và thêm số điện thoại ở [hồ sơ](http://localhost:3000/account).
2. Chọn ngày, giờ Việt Nam và lời nhắn tùy chọn. Gửi yêu cầu và đối chiếu giờ kết thúc sau 30 phút cùng hạn phản hồi.
3. Tải lại trang và mở mục đặt lịch để kiểm tra yêu cầu đang chờ. Thử mở tin bằng chính tài khoản chủ trọ để kiểm tra chặn tự đặt.
4. Luồng chủ trọ duyệt lịch thuộc 12B. Đợt 12A chưa gửi email.

## Phase 11E · Nghiệm thu yêu thích và kiểm duyệt

1. Đăng nhập, mở chi tiết một tin công khai rồi chọn Lưu tin. Tải lại trang và mở [Tin đã lưu](http://localhost:3000/favorites).
2. Trong phiên ADMIN riêng, mở [Quản trị](http://localhost:3000/admin), chọn Tin đăng, tìm tiêu đề và khóa tin kèm lý do.
3. Tải lại chi tiết và danh sách đã lưu. Nội dung biến mất nhưng vẫn bỏ lưu được. Chủ trọ xem lý do ở [quản lý tin](http://localhost:3000/listings).
4. Admin gỡ khóa, đối chiếu nhật ký và kiểm tra tin chưa tự đăng. Chủ trọ đăng lại nếu phòng đủ điều kiện.

## Phase 11D · Nghiệm thu tìm gần trường

1. Với khu thử nghiệm, nhập vĩ độ 10.7734 và kinh độ 106.6608 rồi đăng tin từ phòng đủ điều kiện.
2. Mở [tìm quanh Bách khoa TP.HCM](http://localhost:3000/?campus=hcmut-ltk&radius=1&sort=distance). Tin thử nằm trong vòng 1 km. Chuyển qua Khoa học Tự nhiên cơ sở Nguyễn Văn Cừ, thử bán kính 2 km và 3 km.
3. Mở tin, đối chiếu khoảng cách và bấm mở bản đồ. Thử một tin thiếu tọa độ khi bỏ giới hạn bán kính.

## Phase 11C · Nghiệm thu chi tiết tin

1. Mở [trang chủ](http://localhost:3000/) bằng cửa sổ riêng tư và chọn một tin đã đăng từ [quản lý tin](http://localhost:3000/listings).
2. Chuyển ảnh, kiểm tra giá thuê, cọc, dịch vụ và khu vực. Chọn xem số điện thoại, đăng nhập rồi xem lại liên hệ trên chính tin đó.
3. Tạm dừng tin và tải lại trang chi tiết. Kiểm tra tin, ảnh và API liên hệ ngừng hiển thị.

## Phase 11B · Nghiệm thu tìm phòng

1. Đăng tin từ một phòng đủ điều kiện ở 11A. Mở [trang chủ](http://localhost:3000/) trong cửa sổ riêng tư và kiểm tra ảnh bìa, giá cùng khu vực.
2. Lọc theo tỉnh, phường, ngân sách và số người. Chọn giá tăng hoặc giảm, tải lại URL để kiểm tra bộ lọc.
3. Tạm dừng tin ở tài khoản chủ trọ rồi tải lại kết quả và đường dẫn ảnh. Tin phải biến mất và ảnh trả về 404.

## Phase 11A · Nghiệm thu quản lý tin

1. Đăng nhập bằng tài khoản chủ trọ, mở [Tin cho thuê](http://localhost:3000/listings) và chọn phòng. Thử phòng có hợp đồng kế tiếp để kiểm tra lý do chặn.
2. Chọn phòng trống. Nhập tiêu đề, mô tả và giá chào rồi lưu nháp. Kiểm tra giá gợi ý của phòng vẫn giữ nguyên.
3. Chọn ít nhất ba ảnh của phòng hoặc khu, kiểm tra ảnh bìa rồi đăng. Thử tạm dừng, đăng lại và đối chiếu hạn tin.
4. Đóng tin và xem lịch sử. Trang tìm kiếm công khai thuộc 11B.

## Phase 10D · Nghiệm thu thu phí và đóng yêu cầu

1. Dùng yêu cầu mẫu đã xử lý. Người gửi vào [Hợp đồng của tôi](http://localhost:3000/tenancy), chọn **Cập nhật yêu cầu**. Thử yêu cầu xử lý lại kèm lý do. Chủ trọ bắt đầu xử lý lại, gửi kết quả rồi người gửi xác nhận đóng. Kiểm tra **Lịch sử xử lý** từ cả hai tài khoản.
2. Dùng khoản phí người thuê đã xác nhận ở 10C. Trong [Tính tiền](http://localhost:3000/billing), xem trước hợp đồng, chọn khoản trong **Bảo trì đã xác nhận**, chọn **Tính lại**, tạo nháp và phát hành. Kiểm tra có đúng một dòng bảo trì. Không nhập lại khoản này dưới dạng phụ thu.
3. Thử hủy hóa đơn mẫu chưa có giao dịch. Khoản bảo trì phải xuất hiện trở lại khi tính lại. Với hợp đồng đã bàn giao, kiểm tra khoản chưa lên hóa đơn ở bảng quyết toán. Chỉ trừ cọc khi ghi sổ. Không nhập lại vào chi phí khác.
4. Yêu cầu đã xử lý đủ 72 giờ tự đóng nếu không bị mở lại, tranh chấp hoặc chờ duyệt chi phí. Máy chủ API phải chạy để kiểm tra mốc này.

## Phase 10C · Nghiệm thu chi phí bảo trì

1. Dùng một yêu cầu mẫu **Đã xử lý** của hợp đồng đang ở. Tại [Bảo trì](http://localhost:3000/maintenance), chủ trọ mở yêu cầu. Chọn chủ trọ chịu, người thuê chịu hoặc hai bên chia sẻ. Nhập tổng chi phí, phần người thuê trả nếu chia sẻ và căn cứ gửi đại diện.
2. Thử tổng 300.000 đồng, người thuê trả 100.000 đồng. Chủ trọ chịu 200.000 đồng. Gửi đề xuất. Tại [Hợp đồng của tôi](http://localhost:3000/tenancy), tài khoản đại diện chọn **Cập nhật chi phí**. Thử phản đối kèm lý do.
3. Chủ trọ cập nhật chi phí để xem phản đối, sửa phần người thuê thành 50.000 đồng và gửi lại. Đại diện cập nhật để xem đề xuất mới rồi xác nhận. Kiểm tra cả hai bên thấy **Đã xác nhận** và không thể sửa khoản này.
4. Thử người ở ghép báo hỏng. Đại diện xem phần chi phí riêng. Quyền duyệt tiền không cho phép xem ảnh và mô tả riêng của người gửi. Ghi nhận chi phí ở 10C chưa đưa tiền vào hóa đơn hoặc trừ cọc.

## Phase 10B · Nghiệm thu xử lý bảo trì

1. Dùng tài khoản cư dân gửi một yêu cầu mẫu kèm ảnh theo hướng dẫn 10A. Mở [Bảo trì](http://localhost:3000/maintenance) bằng tài khoản chủ trọ của hợp đồng.
2. Tìm theo phòng, tên người gửi, mã hợp đồng hoặc tiêu đề. Lọc theo khu trọ, trạng thái và mức ưu tiên. Mở yêu cầu để xem mô tả, thời gian thuận tiện và từng ảnh.
3. Chọn **Tiếp nhận yêu cầu** → **Bắt đầu xử lý**. Nhập phản hồi rồi chọn **Gửi tiến độ**. Tại [Hợp đồng của tôi](http://localhost:3000/tenancy), cư dân mở mục bảo trì và chọn **Cập nhật yêu cầu** để xem phản hồi mới nhất.
4. Nhập kết quả sửa chữa và chọn **Xác nhận đã xử lý**. Kiểm tra hai bên cùng thấy **Đã xử lý**. Yêu cầu chưa đóng, chưa phát sinh khoản thu. Nếu hai tab cùng cập nhật, tab cũ cần tải lại danh sách.

## Phase 10A · Nghiệm thu báo hỏng

1. Đăng nhập bằng tài khoản cư dân đã xác nhận và đang ở. Mở [Hợp đồng của tôi](http://localhost:3000/tenancy) → hợp đồng cần báo → **Báo hỏng và theo dõi bảo trì**. Người ở ghép cũng gửi được.
2. Nhập tiêu đề, mô tả, chọn hạng mục, vị trí trong phòng hoặc khu vực chung và mức ưu tiên. Có thể ghi thời gian thuận tiện và đính kèm tối đa 5 ảnh tĩnh JPEG, PNG hoặc WebP, mỗi ảnh tối đa 10 MiB.
3. Chọn **Gửi báo hỏng**. Kiểm tra trạng thái **Chờ tiếp nhận** trong **Yêu cầu của tôi**. Tải lại trang, mở lại yêu cầu và chọn xem từng ảnh.
4. Dùng tài khoản khác cùng phòng để kiểm tra danh sách riêng. Thử gửi không ảnh, chọn 6 ảnh hoặc tệp hỏng. Giao diện tiếp nhận của chủ trọ thuộc 10B.

## Phase 9E · Nghiệm thu thanh lý

1. Dùng hợp đồng mẫu đã ghi sổ 9D. Vào [Hợp đồng](http://localhost:3000/contracts) → **Đã nhận lại phòng** → mở hồ sơ → **Xem quyết toán**. Đối chiếu số nợ lúc quyết toán và số nợ hiện tại.
2. Nếu còn nợ, thu đủ trên các hóa đơn rồi chọn **Cập nhật số liệu**. Kiểm tra số dư cọc bằng 0 và không có tranh chấp. Việc thu đủ không tự động thanh lý.
3. Chọn **Kiểm tra và thanh lý hợp đồng**. Đối chiếu thông tin, tích ô đồng ý khóa hồ sơ, chọn **Xác nhận thanh lý**. Thao tác không thể hoàn tác. Chỉ thử trên dữ liệu mẫu.
4. Mở lại hồ sơ đã thanh lý từ trang chủ trọ và từ [Hợp đồng của tôi](http://localhost:3000/tenancy) bằng tài khoản đại diện. Chọn **In biên bản / Lưu PDF** và chọn máy in hoặc lưu PDF trong trình duyệt. Kiểm tra chỉ có biên bản đã chọn xuất hiện trên bản in.

## Phase 9D · Nghiệm thu quyết toán

1. Dùng hợp đồng mẫu đã bàn giao 9C. Tại [Hợp đồng](http://localhost:3000/contracts) mở **Đã nhận lại phòng** → **Xem quyết toán**. Phát hành đủ [hóa đơn](http://localhost:3000/billing) theo tháng, kể cả kỳ trả sau. Xử lý các báo chuyển khoản đang chờ rồi cập nhật số liệu.
2. Đối chiếu từng hóa đơn, phần điều chỉnh do trả sớm và số cọc còn lại. Nếu cần, ghi chi phí chưa lên hóa đơn cùng lý do và căn cứ. Gửi đề xuất.
3. Đăng nhập bằng đại diện tại [Hợp đồng của tôi](http://localhost:3000/tenancy). Thử phản đối, yêu cầu chủ trọ gửi lại, rồi đồng ý. Cập nhật số liệu ở phía chủ trọ.
4. Đối chiếu số thực hoàn, phương thức và biên nhận trước khi ghi sổ. Trên môi trường thử nghiệm chỉ dùng dữ liệu giả. Hệ thống không chuyển tiền. Kiểm tra cọc được trừ một lần, số nợ còn lại và lịch sử thanh toán trên hóa đơn.
5. Thử thu thêm trong lúc chờ xác nhận. Bảng cũ phải mất hiệu lực. Sau khi ghi sổ, nợ chưa trả vẫn có thể thu theo từng hóa đơn.

## Phase 9C · Nghiệm thu trả phòng

1. Tại [Hợp đồng của tôi](http://localhost:3000/tenancy), người đại diện đang ở đã xác nhận mở **Trả phòng**. Chọn ngày và gửi đề nghị. Có thể rút kèm lý do trước khi chủ trọ xác nhận.
2. Tại [Hợp đồng](http://localhost:3000/contracts), chủ trọ mở hợp đồng đang thuê → **Trả phòng** → **Cập nhật lịch trả phòng**. Đồng ý ngày đề nghị hoặc từ chối kèm lý do. Khi chưa có đề nghị, chủ trọ có thể trực tiếp chốt lịch đã thỏa thuận. Hợp đồng vẫn đang thuê cho đến bàn giao.
3. Chốt mốc trả phòng của các dịch vụ tính theo [đồng hồ](http://localhost:3000/meters) đúng ngày. Xử lý chỉ số đang chờ. Khi đã nhận lại phòng, nhập lý do, biên bản kiểm tra rồi xác nhận. Thao tác này kết thúc thời gian ở và có thể cho phép bàn giao khách kế tiếp. Chỉ thử trên hợp đồng mẫu.
4. Kiểm tra mục **Đã nhận lại phòng** ở trang hợp đồng. Đối chiếu ngày, biên bản, số cọc đang giữ khi bàn giao. Hóa đơn và công nợ vẫn còn. Chưa tự động trừ cọc, hoàn tiền hoặc hoàn tất quyết toán.

## Phase 9B · Nghiệm thu gia hạn

1. Mở [Hợp đồng](http://localhost:3000/contracts). Chọn một hợp đồng đang thuê có ngày kết thúc và chưa xác nhận trả phòng. Mở **Gia hạn hợp đồng**, chọn ngày kết thúc mới hoặc để trống cho kỳ không thời hạn. Ngày bắt đầu kỳ mới bằng ngày kết thúc kỳ cũ.
2. Chọn **Tạo nháp gia hạn**. Mở bản nháp vừa tạo, kiểm tra người ở, giá và phí cuối kỳ. Sửa giá thuê hoặc cọc khi cần, giữ đại diện chuyển tiếp rồi chọn **Xem và xác lập**. Gửi lời mời mới cho cư dân. Cọc vẫn nằm ở kỳ cũ đến khi chuyển tiếp.
3. Nếu có điện nước theo đồng hồ, chốt mốc trả phòng của kỳ cũ đúng ngày chuyển tiếp tại [Đồng hồ](http://localhost:3000/meters). Với cùng loại dịch vụ tính theo đồng hồ, mốc cuối được chuyển thành mốc nhận của hợp đồng mới.
4. Từ ngày bắt đầu kỳ mới, mở hợp đồng chờ bàn giao. Đối chiếu số dư hai sổ. Nếu dư, chọn giữ theo thỏa thuận hoặc xác nhận đã hoàn bằng tiền mặt hay chuyển khoản. Ghi rõ căn cứ. Chỉ chọn đã hoàn sau khi đã trả tiền thực tế.
5. **Xác nhận chuyển tiếp** để kết thúc kỳ trước, kích hoạt kỳ mới và chuyển cọc cùng lúc. Mở sổ mới để kiểm tra số đang giữ và thu bổ sung nếu còn thiếu. Công nợ hóa đơn cũ vẫn thuộc hợp đồng cũ.

## Phase 9A · Nghiệm thu sổ tiền cọc

1. Mở [Hợp đồng](http://localhost:3000/contracts) với tài khoản chủ trọ. Mở hợp đồng chờ bàn giao hoặc đang thuê, chọn **Mở sổ cọc**. Kiểm tra số yêu cầu, đã nhận, còn thiếu và đang giữ. Hợp đồng không yêu cầu cọc sẽ không có biểu mẫu thu.
2. Với hợp đồng yêu cầu 3.000.000 đồng, thử thu 1.000.000 đồng tiền mặt. Số còn thiếu là 2.000.000 đồng. Có thể bàn giao khi chưa thu đủ. Thu tiếp 2.000.000 đồng bằng chuyển khoản, nhập mã tham chiếu nếu có. Chỉ ghi nhận sau khi đã nhận tiền.
3. Chọn **Đảo khoản thu** ở khoản thứ hai và nhập lý do. Bút toán gốc vẫn hiện với trạng thái đã đảo. Số đang giữ trở về 1.000.000 đồng. Nếu cần sửa số tiền, ghi khoản đúng bằng giao dịch mới. Đảo khoản thu dùng để sửa ghi nhận sai. Hoàn tiền thực tế thuộc đợt quyết toán.
4. Thử mở sổ ở hai tab. Khi một tab đã ghi, tab còn lại phải đối chiếu lại trước khi ghi tiếp. Chạy `pnpm test:contracts` sau khi build trên PostgreSQL thử nghiệm riêng.

## Phase 8E · Nghiệm thu công nợ

1. Mở [Công nợ](http://localhost:3000/debts) bằng tài khoản chủ trọ. Chọn khu, phòng, hợp đồng hoặc trạng thái và đối chiếu các tổng theo bộ lọc. Mở từng hóa đơn để xem các phiếu thu.
2. So sánh với [Tính tiền](http://localhost:3000/billing). Nháp và chứng từ đã hủy không được tính. Báo chuyển đang chờ không làm giảm số còn thu. Duyệt khoản thu ở trang Tính tiền rồi chọn **Cập nhật** trên báo cáo.
3. Hóa đơn còn thiếu chuyển sang quá hạn từ ngày kế tiếp ngày hạn theo giờ Việt Nam. Có thể lọc đồng thời quá hạn và chờ xác nhận. Không cộng hai số này vào số còn thu.
4. Mở [Hợp đồng của tôi](http://localhost:3000/tenancy) bằng tài khoản đại diện đã xác nhận. Với hợp đồng đã kết thúc hoặc thanh lý, kiểm tra lịch sử chỉ đọc của hóa đơn đứng tên mình. Quy trình thanh lý trên giao diện thuộc Phase 9 dự kiến.

## Phase 8D

Các mục bên dưới ghi lại cách nghiệm thu theo từng đợt, từ mới đến cũ. Giới hạn ở một đợt có thể đã được xử lý trong đợt sau.

## Nghiệm thu ghi nhận thanh toán

1. Chủ trọ mở [Tính tiền](http://localhost:3000/billing), chọn khu, tháng và hóa đơn đã phát hành. Có thể thu một phần hoặc toàn bộ bằng tiền mặt. Chuyển khoản cần có tài khoản nhận trên hóa đơn và mã giao dịch trên sao kê. Mã này khác nội dung chuyển khoản in trên hóa đơn. Chỉ xác nhận sau khi đã kiểm tra tiền vào.
2. Tại [Hợp đồng của tôi](http://localhost:3000/tenancy), người đại diện đang ở đã xác nhận và đứng tên trên hóa đơn có thể xem các khoản thu, in hóa đơn và báo chuyển khoản. Ảnh minh chứng là tùy chọn. Khi đang chờ, số dư chưa giảm. Không chuyển lại khoản đã báo.
3. Chủ trọ chọn **Cập nhật thanh toán** để xem báo chuyển khoản. Có thể xem ảnh riêng tư, xác nhận kèm mã giao dịch hoặc từ chối có lý do. Mỗi hóa đơn chỉ có một yêu cầu đang chờ. Cần xử lý xong yêu cầu này trước khi thu trực tiếp.
4. Hai bên chọn **Cập nhật thanh toán** để xem kết quả. Hệ thống tạo phiếu thu, phân bổ tiền vào hóa đơn và ghi nhật ký trong cùng giao dịch. Mã VietQR và bản in mới sử dụng số tiền còn thiếu. Khi đã thu đủ, ứng dụng ẩn QR. Ảnh hoặc PDF lưu trước đó vẫn chứa số tiền cũ.

Mỗi lần thu áp dụng cho một hóa đơn, không thu vượt số còn lại. Thời điểm ghi nhận là lúc chủ trọ xác nhận. Chưa tích hợp đối soát tự động với ngân hàng, hoàn tiền hay đảo phiếu thu. Hóa đơn đã có lịch sử báo chuyển hoặc thu tiền không thể hủy trong giao diện này.

## Phase 8C

## Nghiệm thu tài khoản nhận tiền, VietQR và bản in

1. Chủ trọ mở [Tính tiền](http://localhost:3000/billing), chọn khu rồi mở **Nhận tiền**. Chọn ngân hàng, nhập số tài khoản dạng chuỗi từ 1 đến 19 chữ số và tên chủ tài khoản. Tên do chủ trọ khai báo, chưa đối soát với ngân hàng.
2. Tài khoản được thêm khi chưa có tài khoản hoạt động sẽ làm mặc định. Có thể đặt mặc định khác hoặc chọn riêng cho khu. Tắt một tài khoản sẽ gỡ lựa chọn đó tại mọi khu đang dùng. Khu không có lựa chọn riêng sẽ dùng mặc định của chủ trọ nếu có.
3. Kiểm tra người nhận trên hộp xác nhận phát hành. Nếu chưa cấu hình tài khoản, vẫn có thể phát hành không kèm QR. Hóa đơn đã phát hành giữ thông tin nhận tiền ban đầu kể cả khi đổi cấu hình hoặc tắt tài khoản. Không tự bổ sung QR vào hóa đơn cũ.
4. Mở hóa đơn đã phát hành. Chọn **In hóa đơn / Lưu PDF** để in riêng chứng từ đó. Hóa đơn đã hủy không hiển thị QR hoặc nút in. Bản giấy và PDF đã lưu trước khi hủy không tự cập nhật.

QR được tạo cục bộ theo [định dạng VietQR](https://kiemtrabank.com/documents/QR_Format_T%26C_v1.0_VN_092021.pdf) với số tiền nguyên dương tối đa 13 chữ số và nội dung chuyển khoản riêng cho từng hóa đơn. Danh mục BIN dùng bản trích từ [VietQR](https://api.vietqr.io/v2/banks) ngày 16/12/2026. Quét mã không cập nhật trạng thái thanh toán. Khi nghiệm thu chỉ đối chiếu dữ liệu, không cần chuyển tiền.

## Phase 8B

## Nghiệm thu hóa đơn định kỳ

1. Mở [Tính tiền](http://localhost:3000/billing) bằng tài khoản chủ trọ. Chọn khu và tháng. Mở **Tạo nháp hàng loạt** để chọn tối đa 50 hợp đồng mỗi lần. Mỗi hợp đồng được xử lý riêng. Phòng thiếu dữ liệu sẽ hiện lỗi để xử lý sau.
2. Với khoản nhập tay, phụ thu hoặc giảm giá, chọn từng hợp đồng, tính lại rồi bấm **Lưu bản nháp**. Thao tác hàng loạt chỉ tính các khoản tự động. Mỗi hợp đồng có tối đa một hóa đơn định kỳ chưa hủy trong tháng.
3. Mở từng hóa đơn bên dưới, kiểm tra các dòng tiền và hạn thanh toán theo hợp đồng. **Phát hành** sẽ tính lại và so sánh dữ liệu với bản nháp. Nếu dữ liệu thay đổi, hủy nháp rồi tạo lại. Hệ thống lưu thông tin khu, phòng và người đại diện gần nhất tính đến cuối tháng thu khi phát hành.
4. **Hủy hóa đơn** cần lý do. Chứng từ đã hủy vẫn nằm trong lịch sử. Hóa đơn có giao dịch liên quan, yêu cầu thanh toán hoặc điều chỉnh sẽ bị chặn hủy. Các thao tác tạo nháp, phát hành và hủy đều ghi nhật ký.

## Phase 8A

## Nghiệm thu bảng tính tiền

1. Đăng nhập bằng tài khoản chủ trọ, mở [Tính tiền](http://localhost:3000/billing), chọn khu, tháng và hợp đồng đã nhận phòng. Hợp đồng đã trả phòng vẫn có thể có khoản trả sau của tháng trước.
2. Đối chiếu khoản trả trước của tháng đang chọn và khoản trả sau của tháng liền trước. Tính cả ngày nhận phòng và loại ngày trả phòng. Khoản theo ngày dùng số ngày thực tế của tháng. Khoản trọn kỳ có nhiều mức giá được chia theo số ngày áp dụng trong thời gian sử dụng để tránh thu trùng. Phí theo người dùng lịch cư trú, kể cả người chưa liên kết tài khoản.
3. Đối chiếu điện nước với [Tiêu thụ](http://localhost:3000/usage). Thiếu mốc hoặc còn cảnh báo cần xác nhận thì bảng vẫn hiện các dòng tính được và để trống kết quả phải thu.
4. Nhập đủ khoản thủ công (có thể nhập 0), thêm phụ thu hoặc giảm giá có tên nếu cần rồi chọn **Tính lại**. Mỗi dòng làm tròn đến đồng gần nhất, từ nửa đồng làm tròn lên. Tổng giảm giá không được vượt tổng trước giảm.

Đổi tháng, đổi hợp đồng hoặc tải lại trang sẽ mất các khoản nhập tay chưa lưu. Hai API tra cứu và tính thử không tạo hóa đơn, không ghi nhận thanh toán. Chạy `pnpm test:billing` sau khi build với `TEST_DATABASE_URL` trỏ tới PostgreSQL kiểm thử riêng.

## Phase 7D

## Nghiệm thu tổng hợp tiêu thụ

1. Chủ trọ mở [Tiêu thụ](http://localhost:3000/usage), chọn khu và tháng. Mỗi dòng tương ứng với một hợp đồng và một loại dịch vụ tính theo đồng hồ. Các khoản cố định hoặc theo đầu người nằm ngoài báo cáo này.
2. Mở chi tiết để đối chiếu thời điểm, sê-ri, hai chỉ số, lượng tiêu thụ và đơn giá mỗi đoạn. Dùng mốc cuối kỳ trước hoặc mốc bắt đầu hợp lệ trong tháng. Khi thay hoặc đặt lại, phải có cặp mốc tháo và lắp được liên kết. Không trừ ngang hai chu kỳ. Khi đổi khách, khoảng phòng trống không thuộc hợp đồng nào. Mốc trả phòng thực tế ngày đầu tháng đóng kỳ trước.
3. Bảng tổng chỉ cộng dòng **Đủ dữ liệu**. Các dòng thiếu mốc, có ảnh chờ duyệt, sai giá hoặc trùng với khoản đã đưa lên hóa đơn chưa hủy được đánh dấu **Chưa thể tính**. Số 0 hợp lệ và có cảnh báo riêng.
4. Mức dùng vượt 200% trung bình ba kỳ liền trước của cùng hợp đồng và loại đồng hồ cần xác nhận. So sánh khi thời lượng kỳ đang xem chênh không quá 20% so với từng kỳ trước. Thiếu kỳ so sánh thì không suy đoán. Bản xác nhận nằm trong AuditLog và gắn với các mốc, phiên bản giá và dữ liệu đối chiếu. Thay đổi dữ liệu sẽ cần kiểm tra lại nếu vẫn vượt ngưỡng.
5. Chạy `pnpm test:meters` sau khi build với PostgreSQL thử nghiệm. Xem GET /api/properties/{id}/usage và POST /api/properties/{id}/usage/confirm trong [Swagger](http://localhost:3001/api/docs). Báo cáo chưa phát hành hóa đơn.

## Nghiệm thu chốt chỉ số định kỳ

1. Dùng hợp đồng ACTIVE đã bàn giao, có phí theo đồng hồ và mốc nhận phòng hoặc lắp mới. Chủ trọ mở [Chốt chỉ số](http://localhost:3000/readings), chọn khu, tháng và giờ ghi theo giờ Việt Nam. Bảng hiển thị các phòng đang thuê có đồng hồ tương ứng.
2. Nhập tối đa 100 ô mỗi lần. Các ô trống được bỏ qua. Một dòng sai hoặc thay đổi ở tab khác sẽ hủy toàn bộ lần lưu. Giờ ghi chung phải sau mốc trước, nằm trong tháng đã chọn và không thuộc tương lai. Chỉ số không giảm trong cùng chu kỳ.
3. Dùng tài khoản thành viên đã xác nhận và còn trong thời gian ở, mở [Hợp đồng của tôi](http://localhost:3000/tenancy). Nhập số và đính kèm ảnh tĩnh JPEG, PNG hoặc WebP tối đa 10 MiB cho tháng hiện tại. Mỗi đồng hồ chỉ nhận một bản chờ duyệt mỗi kỳ. Người ở ghép có thể xem trạng thái, ảnh chỉ dành cho chủ trọ và người gửi còn quyền truy cập.
4. Chủ trọ chọn **Cập nhật**, lọc **Chờ duyệt**, mở ảnh để đối chiếu và duyệt hoặc từ chối. Cần ghi lý do nếu đổi số hoặc từ chối. Người thuê chọn **Cập nhật** để xem kết quả và gửi lại nếu bị từ chối.
5. Với số đã chốt, chọn **Điều chỉnh** để tạo phiên bản thay thế. Hệ thống giữ số gốc và liên kết phiên bản, kiểm tra các mốc trước và sau, khóa số đã tham chiếu trong hóa đơn. Thử `pnpm test:meters` sau khi build với PostgreSQL thử nghiệm.
6. Tổng hợp lượng tiêu thụ và cảnh báo bất thường thuộc 7D. Chưa phát hành hóa đơn trong bước này.

## Nghiệm thu đồng hồ và bàn giao

1. Mở [Đồng hồ](http://localhost:3000/meters) bằng tài khoản USER của chủ trọ. Chọn khu đang hoạt động và phòng sẵn sàng hoặc bảo trì. Mỗi phòng có tối đa một đồng hồ điện và một đồng hồ nước đang hoạt động.
2. Nhập ngày giờ Việt Nam, số sê-ri nếu có và chỉ số đầu, tối đa ba chữ số thập phân. Nếu đồng hồ có trước khi khách vào, ghi riêng mốc nhận phòng đúng ngày bàn giao thực tế sau khi hợp đồng chuyển sang ACTIVE. Đồng hồ mới lắp sau ngày nhận phòng dùng số lúc lắp làm mốc đầu cho dịch vụ tính theo đồng hồ.
3. Thử **Thay đồng hồ** hoặc **Đặt lại**. Ghi số cuối cũ, số đầu mới và lý do. Đặt lại giữ nguyên sê-ri. Kiểm tra hai mốc cùng thời điểm, lịch sử chu kỳ đã đóng và lý do. Không trừ trực tiếp chỉ số của hai chu kỳ khác nhau.
4. Chọn **Chốt đổi giá** khi thay đổi giá giữa tháng. Sau đó mở [Hợp đồng](http://localhost:3000/contracts) để xác nhận giá mới đúng ngày. Chọn **Chốt trả phòng** khi đối chiếu với khách. Mốc này chỉ kết thúc ghi chỉ số cho dịch vụ đó của khách hiện tại, không thanh lý hợp đồng.
5. Chủ trọ nhập trực tiếp thì mốc được duyệt ngay. Chỉ số đang chờ xử lý chặn đóng chu kỳ. Chạy `pnpm test:meters` sau khi build với cơ sở dữ liệu thử nghiệm. Bảng nhập định kỳ, gửi ảnh và quy trình duyệt thuộc 7C.

## Nghiệm thu dịch vụ và phiên bản giá

1. Đăng nhập USER, mở [Dịch vụ](http://localhost:3000/services), chọn khu trọ đang hoạt động và thêm dịch vụ dùng chung. Đổi tên, đơn giá, số lượng hoặc cách thu tại đây. Để thay nhóm, đơn vị hay phương pháp tính, tạo dịch vụ mới và tắt dịch vụ cũ.
2. Chọn một phòng sẵn sàng. Chế độ **Theo khu** nhận mặc định mới nhất. **Giá riêng** lưu riêng giá, số lượng, thời điểm thu và quy tắc tháng lẻ. **Tắt cho phòng** loại dịch vụ khỏi danh sách chọn. Tắt toàn khu ưu tiên hơn mọi tùy chỉnh.
3. Trong [Hợp đồng](http://localhost:3000/contracts), thêm phí từ danh mục phòng hoặc nhập tay. Đổi phòng sẽ bỏ phí đã chọn từ danh mục. Bản nháp giữ giá đã lưu, kiểm tra lại khả năng sử dụng dịch vụ lúc xác lập. Phí riêng nhập tay của 6C được giữ độc lập.
4. Mở hợp đồng đã xác lập, chọn **Điều chỉnh giá dịch vụ**. Nhập giá mới, ngày hiệu lực và lý do, kiểm tra thông tin rồi xác nhận. Chỉ thêm phiên bản sau mốc cuối, từ hôm nay và trước ngày hết hạn. Khoảng giá tính từ ngày đầu đến trước ngày kết thúc. Chủ trọ và người thuê xem được từng khoảng giá.
5. Giá theo đồng hồ đổi giữa tháng cần đúng một chỉ số RATE_CHANGE đã duyệt của đúng hợp đồng, phòng và loại đồng hồ trong ngày hiệu lực theo giờ Việt Nam. Giao diện ghi và duyệt chỉ số thuộc các đợt tiếp theo. Ngày đầu tháng là ranh giới kỳ mặc định.
6. Chạy `pnpm test:contracts` với PostgreSQL thử nghiệm sau khi build. Kiểm tra phân quyền, khôi phục mặc định, cập nhật đồng thời, giữ giá cũ và chốt chỉ số.

## Nghiệm thu xác lập và nhận phòng

1. Chuẩn bị hai tài khoản USER đã xác minh. Chủ trọ tạo hồ sơ cư dân với email tài khoản thứ hai. Có thể ghi nhận thành viên chưa có email và bổ sung sau.
2. Mở [Hợp đồng](http://localhost:3000/contracts), lưu bản nháp và chọn **Xem và xác lập**. Kiểm tra giá, phí, người ở và khoảng ngày trước khi xác lập. Bản đã xác lập giữ lịch SCHEDULED, khóa nội dung và đóng tin đăng. Mỗi khoản phí nhập tay tạo một dịch vụ riêng cho khu trọ. Không tự gộp dịch vụ trùng tên giữa các hợp đồng.
3. Mở hợp đồng chờ bàn giao. Chọn **Gửi lời mời** cho từng khoảng cư trú. Thư thử nghiệm nằm trong [hộp thư cục bộ](http://localhost:8025). Gửi lại, thu hồi hoặc đổi email hồ sơ sẽ vô hiệu hóa liên kết cũ. Mã dùng một lần, hiệu lực 72 giờ. Hệ thống chỉ lưu mã băm trong cơ sở dữ liệu.
4. Dùng trình duyệt riêng đăng nhập đúng email người thuê, mở liên kết, kiểm tra thông tin rồi xác nhận hoặc từ chối. Trước khi nhận phòng, tài khoản chưa thấy hợp đồng trong [Hợp đồng của tôi](http://localhost:3000/tenancy).
5. Khi thực tế đã giao phòng, chủ trọ xác nhận ngày nhận từ ngày bắt đầu đến hôm nay. Khách cũ còn ACTIVE sẽ chặn bàn giao. Người thuê đã xác nhận và đang trong khoảng ở mới thấy hợp đồng ACTIVE. Đại diện thấy thêm tên và ngày ở của các thành viên hiện tại. Để đổi đại diện, khai báo trước các khoảng vai trò nối tiếp trong bản nháp.
6. Chạy `pnpm test:contracts` sau khi build. Các bài thử dùng PostgreSQL riêng và SMTP nội bộ. Đợt này chưa có quy trình sửa hợp đồng đã xác lập, thanh lý, thu cọc hay lập hóa đơn.

## Nghiệm thu hợp đồng nháp

1. Dùng tài khoản USER mở [Hợp đồng](http://localhost:3000/contracts). Chọn khu trọ hoạt động và phòng sẵn sàng. Giá và cọc lấy gợi ý khi chọn phòng. Thử đổi giá, lưu và mở lại để đối chiếu.
2. Thử phòng tối đa hai người. An đại diện suốt kỳ, Bình ra ngày 15 và Chi vào ngày 15. Đổi ngày vào của Chi thành 14 để thấy cảnh báo. Thử thay đại diện bằng hai khoảng nối tiếp. Ngày ra và ngày kết thúc không tính vào thời gian ở.
3. Thử nước theo đồng hồ hoặc đầu người, gửi xe theo số lượng và Internet cố định. Mỗi khoản áp dụng cả kỳ thuê, có tên riêng trong hợp đồng. Tiền đồng truyền dạng chuỗi, đơn giá dịch vụ cho phép bốn chữ số thập phân.
4. Mở cùng bản nháp ở hai tab và lưu lần lượt. Tab thứ hai cần tải lại để đối chiếu. Phòng được cố định sau khi tạo. Bản nháp chưa giữ lịch, chưa gửi lời mời, chưa thu cọc và chưa phát hành hóa đơn.
5. Chạy `pnpm test:contracts` sau khi build với TEST_DATABASE_URL và quyền CREATEDB. Xem GET, POST /api/contracts và GET, PUT /api/contracts/{id} trong [Swagger](http://localhost:3001/api/docs). Giá thuê nằm trong ContractRentPeriod. Phí nhập trực tiếp vào ContractService, chưa có serviceId. Khi xác lập ở 6C cần gắn dịch vụ, kiểm tra lại lịch, cư dân và chốt phiên bản.

## Nghiệm thu hồ sơ cư dân

1. Đăng nhập USER, chọn Chủ trọ rồi mở [Quản lý cư dân](http://localhost:3000/residents). Mỗi chủ có danh sách riêng. Hồ sơ chưa lưu trữ không đồng nghĩa đang thuê.
2. Tạo hồ sơ chỉ với họ tên hoặc nhập thêm điện thoại, email, ngày sinh, liên hệ khẩn cấp và ghi chú. Không nhập CCCD. Thông tin liên hệ không tự tạo hoặc liên kết tài khoản.
3. Thử nhập lại cùng email hoặc số điện thoại. Hệ thống chuẩn hóa chữ hoa trong email, bỏ dấu cách và đổi đầu số +84 thành 0. Có thể mở lại hồ sơ cũ hoặc xác nhận lưu riêng. Hồ sơ lưu trữ cũng được kiểm tra.
4. Thử lọc, sửa, lưu trữ và khôi phục. Người có lịch cư trú chưa kết thúc trong hợp đồng ACTIVE hoặc SCHEDULED không thể lưu trữ. Ngày trả tính theo giờ Việt Nam và không nằm trong thời gian ở.
5. Chạy `pnpm test:residents` với TEST_DATABASE_URL và quyền CREATEDB như test:admin. Xem API ở [Swagger](http://localhost:3001/api/docs). Hợp đồng nháp thuộc 6B, lời mời và xác nhận cư trú thuộc 6C.

Trang chủ chuyển đến đăng nhập. Đợt 4A có đăng ký, gửi lại thư xác minh, xác minh, đăng nhập, đăng xuất phiên hiện tại, quên và đặt lại mật khẩu. Sau đăng nhập, /account cho phép sửa hồ sơ, đổi chế độ, xem và thu hồi phiên đăng nhập. Trang kiểm tra kết nối ở /status.

## Nghiệm thu trên Windows

Sau khi cài dependencies và chạy `pnpm build:local`, mở Terminal tại thư mục RentalPlatform và chạy `node scripts/review.mjs`. Lệnh dùng PostgreSQL 16 ở thư mục cài đặt mặc định của Windows. Nếu cài ở vị trí khác, đặt biến REVIEW_PG_BIN trỏ đến thư mục bin. Trên máy chặn pnpm.exe, dùng `npm.cmd exec --yes --package=pnpm@10.34.10 -- pnpm run build:local`.

1. Mở [đăng ký](http://localhost:3000/register) với địa chỉ giả dạng ten@example.test và mật khẩu thử từ 12 đến 128 ký tự.
2. Mở [hộp thư thử nghiệm](http://127.0.0.1:8025), chọn Tải thư mới rồi Mở liên kết. Bấm Xác nhận email trên trang đích. Khi gửi lại thư, chỉ liên kết mới nhất còn hiệu lực.
3. [Đăng nhập](http://localhost:3000/login), kiểm tra họ tên và đăng xuất. Chọn Quên mật khẩu, lấy liên kết mới từ hộp thư, đặt lại mật khẩu rồi thử cả mật khẩu cũ và mới.
4. Tại [tài khoản](http://localhost:3000/account), sửa họ tên và số điện thoại, chuyển sang Chủ trọ rồi tải lại trang. Chế độ chỉ thay đổi lựa chọn giao diện. Các màn hình vận hành tài sản thuộc Phase 5.
5. Mở thêm một tab /account để thử làm mới phiên. Đăng nhập cùng tài khoản trong cửa sổ ẩn danh để tạo một phiên riêng. Nhấn Tải lại thiết bị và thu hồi phiên ẩn danh. Phiên bị thu hồi không thể gọi API được bảo vệ từ yêu cầu tiếp theo. Trang đang mở sẽ cập nhật khi lấy lại tiêu điểm, tải lại hoặc đến lượt kiểm tra định kỳ.
6. Dừng bằng Ctrl+C trong terminal đang chạy hoặc chạy `node scripts/review.mjs --stop` từ terminal khác.

Chế độ này tạo cluster PostgreSQL riêng ở .local/review, cổng 55875. Chỉ áp dụng migration vào cluster này. Dữ liệu test được giữ giữa các lần chạy. SMTP 1025 và trang hộp thư 8025 chỉ lắng nghe trên loopback, không gửi ra ngoài, giữ tối đa 20 thư trong bộ nhớ. Hộp thư không có xác thực, chỉ dùng thông tin giả trên máy riêng. Không chia sẻ file .local hoặc .env.

Access JWT 10 phút và cookie refresh 30 ngày được cấp khi đăng nhập. Access token chỉ lưu trong bộ nhớ. Khi mở lại /account hoặc access token hết hạn, trình duyệt dùng cookie HttpOnly để xoay refresh token, giữ nguyên ngày hết hạn tuyệt đối. Các tab dùng Web Locks để tránh làm mới đồng thời và BroadcastChannel để thông báo thay đổi. Trình duyệt thiếu Web Locks có thể cần đăng nhập lại nếu nhiều tab làm mới cùng lúc. Dùng lại mã refresh cũ sẽ thu hồi phiên liên quan. Quản trị thuộc 4C. Dev tự sinh khóa tạm khi chưa cấu hình. Production cần WEB_ORIGIN HTTPS, JWT_ACCESS_SECRET và JWT_REFRESH_SECRET độc lập tối thiểu 32 byte ngẫu nhiên, SMTP_HOST, SMTP_PORT, SMTP_SECURE, MAIL_FROM và tùy máy chủ có thêm SMTP_USER, SMTP_PASS. Hạn mức yêu cầu hiện tính trên từng tiến trình API.

## Nghiệm thu khu trọ

1. Đăng nhập bằng USER, chọn **Chủ trọ** ở [tài khoản](http://localhost:3000/account) rồi chọn **Quản lý khu trọ** để mở [danh sách](http://localhost:3000/properties). ADMIN không được quản lý tài sản. Chế độ giao diện không thay đổi quyền của USER.
2. Chọn **Thêm khu trọ**, điền tên, loại hình, địa chỉ và kỳ thu. Mặc định trên biểu mẫu là trả trước và vị trí gần đúng. Chưa có tin công khai. Nếu nhập tọa độ, điền cả cặp. Nguồn [danh mục địa chỉ và cách cập nhật](docs/locations.md).
3. Thử loại **Nhà nguyên căn**. Điền diện tích, sức chứa và giá. Tiền cọc trống nghĩa là chưa xác định, 0 nghĩa là không thu. Lưu thành công tạo đúng một phòng WHOLE. Các loại khác bắt đầu với 0 phòng. Đổi qua lại giữa hai mô hình cho thuê chưa được hỗ trợ.
4. Tìm khu theo tên hoặc dòng địa chỉ, lọc trạng thái, mở chi tiết và sửa thông tin. Thử mở cùng biểu mẫu ở hai tab. Lần lưu sau báo xung đột và giữ bản đang nhập để so sánh.
5. Đăng nhập USER khác ở cửa sổ riêng để kiểm tra danh sách độc lập.

## Nghiệm thu phòng và trạng thái vận hành

1. Mở một khu trong [danh sách khu trọ](http://localhost:3000/properties) và chọn **Quản lý phòng**. Thử thêm phòng với mã `001a`. Hệ thống lưu `001A`, giữ số 0 đầu và từ chối mã trùng trong cùng khu, kể cả khi phòng cũ đã lưu trữ.
2. Mở phòng và chọn **Sao chép** hoặc chọn **Tạo hàng loạt** để nhập mẫu mới. Mỗi dòng một mã, tối đa 50 dòng. Thử `001A`, `002A` và `002a` để xem lỗi. Sửa thành các mã mới khác nhau rồi xem trước và lưu. Máy chủ kiểm tra lại trước khi ghi toàn bộ. Chỉ các thông số trong biểu mẫu được sao chép.
3. Lọc theo mã, tên, trạng thái vận hành hoặc tình trạng thuê. Sẵn sàng, bảo trì và tạm ngưng là trạng thái vận hành. Tình trạng thuê lấy từ hợp đồng. Một phòng đang trống vẫn có thể có khách sắp nhận. Các phòng lưu trữ được giữ trong danh sách và có bộ lọc riêng.
4. Mở phòng để đổi tên, thông số hoặc trạng thái. Mã cố định sau khi có tin hoặc hợp đồng. Bảo trì giữ hợp đồng hiện có. Tin đang đăng chặn bảo trì, tạm ngưng và lưu trữ. Hợp đồng đang thuê hoặc sắp nhận chặn tạm ngưng và lưu trữ.
5. Chọn **Trạng thái khu** để tạm ngưng, bật, lưu trữ hoặc khôi phục. Khu thường cần lưu trữ hết phòng trước. Với nhà nguyên căn, thao tác lưu trữ và khôi phục khu đồng thời cập nhật phòng WHOLE. Khôi phục trả về tạm ngưng. Bật lại khu trước khi bật phòng.

API có trong [Swagger](http://localhost:3001/api/docs). Khi sửa phòng hoặc đổi trạng thái, gửi `updatedAt` từ bản đọc gần nhất. Sau khi ghi phòng, tải lại khu vì phiên bản của khu cũng thay đổi. Các thao tác tạo hàng loạt dùng `POST /api/properties/{id}/units/batch` với `template`, `codes` và `preview`. Xem trước bằng `true`, lưu bằng `false`.

## Nghiệm thu danh mục và ảnh

1. Nếu danh mục còn trống, dùng tài khoản ADMIN thêm lựa chọn tại [quản trị](http://localhost:3000/admin). Có thể mở một cửa sổ riêng tư để đăng nhập USER và giữ nguyên phiên ADMIN.
2. Mở chi tiết một khu và chọn **Tiện ích và quy định**. Thêm tiện ích chung hoặc quy định rồi lưu. Trong **Quản lý phòng**, chọn một phòng và mở cùng mục để kiểm tra phần kế thừa, thêm không gian, nội thất hoặc quy định riêng. Nút **Đang áp dụng** lọc theo kết quả sau chỉnh sửa.
3. Mặc định không cho phép miễn quy định chung. Để thử ngoại lệ với một mã RULE có sẵn, đặt biến môi trường `OVERRIDABLE_RULE_CODES` trong terminal trước khi khởi động API, ví dụ `$env:OVERRIDABLE_RULE_CODES="PETS"` trong PowerShell, rồi chạy lại môi trường nghiệm thu. Tách nhiều mã bằng dấu phẩy. Chỉ quy định thuộc danh sách này và đang được khu áp dụng mới có nút **Miễn áp dụng**. Bỏ quy định tại khu sẽ dọn các ngoại lệ liên quan.
4. Tắt mục ở ADMIN để thử giữ liên kết cũ và ngăn chọn mới. Mục ẩn vẫn được đánh dấu trong giao diện chủ sở hữu để quản lý liên kết, bị loại khỏi kết quả áp dụng và danh mục công khai. Sao chép phòng cho phép chọn có mang theo danh mục riêng và ngoại lệ hợp lệ hay không. Máy chủ kiểm tra lại khi lưu.
5. Trong chi tiết khu hoặc phòng, chọn **Ảnh riêng tư**. Thêm từng tệp JPEG, PNG hoặc WebP tĩnh, tối đa 10 MiB và 40 triệu điểm ảnh. Thử đổi bìa, sắp xếp, phóng to và gỡ ảnh. Chỉ chủ sở hữu được đọc qua API. Ảnh đầu tiên là bìa mặc định. Khi gỡ bìa, ảnh còn lại đầu tiên được chọn thay thế.

API dùng sharp để xoay đúng chiều, bỏ siêu dữ liệu và mã hóa WebP với cạnh dài tối đa 2560 px. Tệp nằm ngoài thư mục web, trong `.local/review/media` khi nghiệm thu, hoặc `.local/media` khi chạy thông thường. Có thể cấu hình `PRIVATE_MEDIA_DIR` cho API chạy riêng. Gỡ ảnh xóa liên kết, tệp được giữ khi còn bất kỳ tham chiếu nào. Khi không còn tham chiếu, đánh dấu xóa trong database và dọn tệp sau khi giao dịch thành công. Cần sao lưu cả thư mục ảnh cùng database. Chưa công khai ảnh trên tin đăng.

## Quản trị

Trong lúc môi trường nghiệm thu đang chạy, mở terminal thứ hai ở thư mục gốc. Dùng `node apps/api/scripts/bootstrap.mjs --review ten@example.test` với email tài khoản đã xác minh. Khi dùng database phát triển riêng, bỏ `--review` và kiểm tra DATABASE_URL trong môi trường hoặc apps/api/.env trước khi chạy. Lệnh chỉ cấp ADMIN đầu tiên, thu hồi phiên và liên kết xác thực cũ, ghi nhật ký và yêu cầu đăng nhập lại. Không có mật khẩu mặc định.

1. Đăng nhập bằng ADMIN để mở [quản trị](http://localhost:3000/admin). Tài khoản USER chỉ có thể xem lựa chọn công khai tại [API danh mục](http://localhost:3001/api/master-options).
2. Thêm hai mục trong cùng nhóm, thử đổi thứ tự, sửa tên và tắt một mục. Mã và nhóm cố định sau khi tạo. Gỡ ẩn trả mục về trạng thái đã tắt. Cần bật lại để cho phép chọn mới. Các thao tác giữ nguyên ID và liên kết. Cách hiển thị trên tài sản cũ sẽ được kiểm tra khi triển khai tài sản.
3. Mở cùng một mục trong hai tab, lưu ở tab thứ nhất rồi thử lưu ở tab thứ hai. Nếu gặp xung đột, đóng hộp thoại và mở lại để xem bản mới nhất.
4. Tại Người dùng, thử khóa và mở khóa một USER. Cả hai thao tác cần lý do. Mở khóa không khôi phục phiên cũ. Đối chiếu trong Nhật ký. Xem hợp đồng API ở [Swagger](http://localhost:3001/api/docs).

## Chạy cục bộ

Dùng Node.js 22.23.4 và pnpm 10.34.10 (phiên bản đã thử). Chạy các lệnh từ thư mục chứa pnpm-workspace.yaml.

1. Chạy `pnpm install --frozen-lockfile`. Nếu pnpm hệ thống khác phiên bản và không tự chuyển được, dùng `npx --yes pnpm@10.34.10` thay cho `pnpm`.
2. Tạo bản sao .env.example thành .env tại packages/database và apps/api. Điền cùng DATABASE_URL của **database PostgreSQL phát triển riêng, trống**. Có thể dùng biến môi trường của terminal thay cho hai file. Không đưa mật khẩu vào git. Web mặc định dùng http://localhost:3001/api, có thể đổi qua apps/web/.env.local trước khi build.
3. Đảm bảo PostgreSQL có btree_gist và tài khoản migration được phép tạo extension này. Kiểm tra URL đích, sau đó chạy `pnpm db:deploy` để áp dụng 001_initial và 002_invariants. Đã thử trên PostgreSQL 19 cục bộ. Không dùng db push thay thế vì sẽ thiếu ràng buộc SQL.
4. Chạy `pnpm build:local` rồi `pnpm typecheck:local`. Dùng `pnpm dev:local` để khởi động hai ứng dụng. Dừng bằng Ctrl+C. Có thể chạy riêng `pnpm --filter @rent/api start` và `pnpm --filter @rent/web start` trong hai terminal sau build.
5. Mở http://localhost:3000 và http://localhost:3001/api/docs. Endpoint /api/health kiểm tra tiến trình API. /api/health/ready đọc thử bảng User. Nếu chưa cấu hình PostgreSQL thì chỉ endpoint thứ hai và chỉ báo database báo lỗi.

## Kiểm thử

Sau khi build, đặt TEST_DATABASE_URL trong terminal trỏ đến database thử nghiệm đã áp dụng cả hai migration rồi chạy `pnpm test` và `pnpm test:auth`. Ba kiểm thử database dùng transaction rollback. Bộ thứ hai chạy API và SMTP tạm, kiểm tra đăng nhập, khôi phục mật khẩu, phân quyền hồ sơ, thu hồi và xoay phiên, rồi dọn tài khoản thử. Không sử dụng database sản xuất.

Chạy thêm `pnpm test:admin` với TEST_DATABASE_URL của PostgreSQL thử nghiệm và quyền CREATEDB. Bộ kiểm thử tạo database riêng tên ngẫu nhiên, áp dụng migration và xóa database vừa tạo sau khi chạy.

Chạy `pnpm test:properties` với cùng điều kiện như test:admin để thử API khu trọ, địa chỉ, phân quyền, xung đột phiên bản, giới hạn sức chứa và hoàn tác giao dịch.

Chạy `pnpm test:units` với cùng điều kiện để kiểm tra phòng đơn, tạo hàng loạt, lưu trữ, phân quyền và các ràng buộc khi đã có tin hoặc hợp đồng.

Chạy `pnpm test:assets` với cùng điều kiện để kiểm tra kế thừa danh mục, quyền xem ảnh, ảnh bìa và dọn tệp. Bộ kiểm thử dùng thư mục ảnh tạm riêng.

## Workspace

- apps/api — NestJS, Swagger, ValidationPipe, exception filter, CORS theo WEB_ORIGIN, AuthModule, UsersModule, Passport JWT, Argon2id, SMTP và kiểm tra Origin cho cookie.
- apps/web — Next App Router, Tailwind CSS, shadcn/ui, Axios và TanStack Query. Chủ trọ quản lý tài sản tại /properties và hóa đơn tại /billing. Cư dân mở /tenancy.
- packages/shared — kiểu dữ liệu, schema Zod, vai trò, chế độ, nghiệp vụ tính tiền, VietQR và tọa độ trường minh họa.
- packages/database — schema Phase 2, Prisma Client 6.19.0, 42 model, 48 enum và migration PostgreSQL. Sau khi sửa schema chạy pnpm db:generate.
- scripts/sync.mjs — chép output hai package nội bộ vào node_modules/@rent sau build do Windows hạn chế tạo liên kết. Chạy lại build khi sửa thư viện. Giữ node-linker=hoisted và injectWorkspacePackages trong cấu hình này.

Trên máy cho phép Turborepo có thể dùng `pnpm build`, `pnpm typecheck`, `pnpm dev`. Windows Application Control trên máy kiểm thử chặn turbo.exe nên các lệnh đã xác minh dùng pnpm trực tiếp với hậu tố :local cho build và typecheck. Không cần thay đổi chính sách máy.

## Giới hạn

Các ràng buộc PostgreSQL và kiểm tra tại service cùng bảo vệ dữ liệu. Một số bảng đã có trong schema nhưng chức năng chưa triển khai. Xem [lộ trình](docs/ROADMAP.md) và [quy tắc nghiệp vụ](docs/BUSINESS-RULES.md) trước khi mở rộng.

