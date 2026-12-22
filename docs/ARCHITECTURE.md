# Kiến trúc và hướng dẫn đọc mã nguồn

RentalPlatform là **Modular Monolith** trong một monorepo pnpm và Turborepo. NestJS cung cấp REST API dùng chung. Next.js là ứng dụng khách hiện tại. React Native và Expo thuộc định hướng sau MVP. Không triển khai microservices, Kafka, RabbitMQ hoặc WebSocket trong phạm vi này.

## Phạm vi kỹ thuật 15D

Migration 005 thêm `OfflineAgreement`. Khóa duy nhất theo hợp đồng, loại và phiên bản ngăn ghi hai kết quả cho cùng phiên bản. API kiểm tra chủ sở hữu trước khi ghi thỏa thuận và cập nhật nghiệp vụ trong cùng giao dịch. Không đổi danh tính cư dân đã xác nhận từ trước.

`GET /api/owner/pending` đọc các việc chờ trong phạm vi chủ trọ. Đã xóa trang cư dân, API liên kết và tự phục vụ. Giữ kiểm tra quyền sở hữu, Admin nền tảng và lịch xem phòng.

## Phạm vi kỹ thuật từ 15A

Giữ kiến trúc và schema 14F làm cơ sở. Các mục sau mô tả hệ thống đã triển khai. Khi tách Marketplace, đối chiếu [phạm vi nghiệp vụ](BUSINESS.md) và các phụ thuộc sau.

| Thành phần | Điểm cần kiểm tra ở 15B–15C |
|---|---|
| Listings, ảnh và phòng | Tách truy cập một phòng qua đường dẫn khỏi tìm kiếm toàn hệ thống. Kiểm tra quyền tải từng ảnh. |
| Lịch hẹn và hợp đồng | Lịch đang liên kết với tin. Giữ cơ chế đồng bộ trạng thái khi ký hợp đồng và tránh đặt trùng. |
| Đánh giá, Admin và thông báo | Rà API, liên kết cũ, chỉ số, nhật ký và kiểu dữ liệu dùng chung trước khi gỡ. |
| Web và kiểm thử | Thay điểm vào trang chủ. Cập nhật bộ mẫu A02 và hành trình Chrome, giữ các kiểm tra quyền và thao tác đồng thời. |

Trình Product Owner duyệt riêng thay đổi `schema.prisma` và migration. Dùng [bảng kiểm 14F](MVP-CHECKLIST.md) để đối chiếu luồng cũ.

### Thay đổi triển khai 15B

- Migration `003_guest_appointments` cho phép `requesterId` trống, bổ sung `guestName` và `guestPhone`. CHECK bảo đảm đúng một loại người đặt. Chỉ mục duy nhất có điều kiện và ràng buộc loại trừ GiST bảo vệ lịch khách. Khóa giao dịch theo số khi tạo và xác nhận.
- Đã xóa các controller tìm kiếm, yêu thích, đánh giá và kiểm duyệt. Đường dẫn cũ trả 404.
- `POST /api/guest-viewings/:slug` tạo lịch. `POST /api/guest-viewings/receipt/:id` nhận số điện thoại trong body. Không ghi số điện thoại vào nhật ký nghiệp vụ. Mã lịch nằm trong fragment của liên kết tra cứu phía trình duyệt.
- Các controller tìm kiếm, yêu thích, đánh giá và kiểm duyệt đã ngừng phục vụ. Dữ liệu cùng một số mã nguồn cũ được giữ để rà soát ở 15C. Trước khi triển khai ngoài môi trường thử nghiệm, sao lưu và kiểm tra khôi phục. Bản 14F giả định mọi lịch có tài khoản nên cần xử lý lịch khách trước khi quay lại phiên bản đó.

### 15C · Chia sẻ phòng

API chi tiết, ảnh và liên hệ dùng tiền tố `/api/room-shares/:slug`. Web vẫn dùng `/tin/[slug]`. Cập nhật API và web cùng đợt vì đường dẫn `/api/market` cũ trả 404. Không cung cấp danh sách công khai. Bộ lọc địa chỉ và liên hệ dùng chung tại `apps/api/src/listings/public-text.ts`. Phản hồi chi tiết bỏ điểm đánh giá, tọa độ và khoảng cách tới trường.

### Migration 006 · Xóa dữ liệu đã ngừng sử dụng

Prisma dùng `RoomShare`, `RoomShareMedia`, `RoomShareStatus` với `@@map`. Hai trường `roomShareId` và `sourceRoomShareId` dùng `@map`. SQL thuần vẫn dùng tên vật lý 15B. API chủ trọ vẫn là `/api/owner/listings`.

Migration 004 là bước trung gian. Migration 006 xóa `Favorite`, `Review`, `ReviewRevision`, `Report`, ba enum tương ứng và schema `archive`. Lệnh xóa không dùng CASCADE. Cùng giao dịch này xóa `ResidentInvitation`, `Resident.userId`, `Resident.linkedAt`, `User.preferredMode` và thông báo `INVITATION`, `REVIEW`, `MODERATION`. Trạng thái `INVITED` chuyển thành `UNCONFIRMED`. Giữ tài khoản, chứng từ, nhật ký vận hành và người xác nhận lịch sử. Không thể khôi phục bằng cách hạ phiên bản ứng dụng.

## Luồng một yêu cầu

1. Trang Next.js gọi API qua [lớp phiên Axios](../apps/web/src/lib/session.ts). TanStack Query quản lý dữ liệu phía trình duyệt. Tailwind CSS và các thành phần giao diện dùng chung phục vụ hiển thị.
2. [Điểm khởi động NestJS](../apps/api/src/main.ts) cấu hình tiền tố `/api`, CORS, ValidationPipe, xử lý lỗi và Swagger. API nghiệp vụ trả JSON. Các endpoint ảnh riêng tư trả dữ liệu nhị phân sau kiểm tra quyền.
3. Passport JWT xác thực người gọi. Guard kiểm tra vai trò, service kiểm tra sở hữu hoặc quan hệ cư trú. Access token dùng giữa các yêu cầu. Phiên làm mới được lưu để hỗ trợ xoay token và thu hồi thiết bị.
4. Controller kiểm tra dữ liệu đầu vào bằng các schema Zod trong [shared](../packages/shared/src). Service xử lý nghiệp vụ và ghi nhiều bảng liên quan trong giao dịch Prisma.
5. PostgreSQL thực thi khóa ngoại, ràng buộc giá trị, chỉ mục duy nhất có điều kiện và ràng buộc chống chồng lấn. Sau thao tác ghi, giao diện tải lại dữ liệu liên quan.

## Bản đồ mã nguồn

| Khu vực | Điểm vào | Trách nhiệm |
|---|---|---|
| Web | [App Router](../apps/web/src/app) | Nhóm (public), (landlord), (admin). Tên nhóm không xuất hiện trong URL. |
| Danh tính | [auth](../apps/api/src/auth), [users](../apps/api/src/users), [admin](../apps/api/src/admin) | Xác minh, phiên, hồ sơ, chế độ và danh mục |
| Tài sản | [properties](../apps/api/src/properties) | Khu, phòng, tùy chọn, địa chỉ, ảnh |
| Cư trú | [residents](../apps/api/src/residents), [contracts](../apps/api/src/contracts) | Hồ sơ, lịch thành viên và bàn giao |
| Định giá | [services](../apps/api/src/services), [meters](../apps/api/src/meters) | Giá theo thời gian, chỉ số và đối soát |
| Thu tiền | [billing](../apps/api/src/billing) | Dự tính, hóa đơn, tài khoản nhận. Bản 8D bổ sung thu và phân bổ tiền. |
| Dữ liệu | [schema Prisma](../packages/database/prisma/schema.prisma), [migrations](../packages/database/prisma/migrations) | Mô hình quan hệ và SQL bổ sung |
| Kiểm thử | [test API](../apps/api/test), [test database](../tests) | Kiểm thử tích hợp với PostgreSQL riêng |

## Ranh giới dữ liệu

- **Tài sản** — Property chứa Unit. Listing tham chiếu Unit. Trạng thái vận hành, khoảng thuê và tình trạng đăng tin là ba thông tin riêng.
- **Cư trú** — User là danh tính đăng nhập. Resident là hồ sơ do chủ trọ quản lý. ContractMember nối người ở với Contract theo khoảng ngày. ContractRentPeriod và ContractService lưu điều kiện giá theo hiệu lực.
- **Hóa đơn** — [Tính thử](../apps/api/src/billing/calculate.ts) sử dụng kết quả đối soát đồng hồ và thời gian cư trú. [Phát hành](../apps/api/src/billing/invoices.ts) kiểm tra lại từng dòng và lưu dữ liệu tại thời điểm phát hành. InvoiceItem giữ liên kết giá và chỉ số nguồn.
- **Thanh toán 8D** — PaymentClaim là thông báo từ người thuê. Payment lưu khoản đã nhận. PaymentAllocation liên kết khoản thu với hóa đơn. Khi ghi nhận, khóa hóa đơn trước khi kiểm tra số dư. Mã giao dịch ngân hàng khác nội dung chuyển khoản do ứng dụng tạo.
- **Tiền và ngày** — Truyền tiền dưới dạng chuỗi. Dùng Decimal cho đơn giá và phép tính, số nguyên cho tổng tiền đồng. Ngày nghiệp vụ theo giờ Việt Nam. Khoảng cư trú và kỳ dòng hóa đơn loại ngày kết thúc.
- **Riêng tư** — Bảo vệ ảnh bằng quyền tài nguyên. Không ghi mật khẩu, token, dữ liệu thật hoặc đường dẫn lưu ảnh riêng tư vào tài liệu và Git. Tạo VietQR tại trình duyệt.

## Sổ cọc 9A

`GET` và `POST /api/leases/{id}/deposits` dùng [dịch vụ sổ cọc](../apps/api/src/contracts/deposits.service.ts). Khi ghi, khóa hợp đồng, kiểm tra chủ sở hữu và phiên bản theo số bút toán, rồi ghi DepositTransaction cùng AuditLog. UUID của yêu cầu làm ID giao dịch để gửi lại an toàn. Không xóa giao dịch gốc. Khi tính số dư, bỏ qua cả bút toán đã đảo và bút toán đảo tương ứng.

## Gia hạn 9B

`POST /api/leases/{id}/renew` tạo nháp với previousContractId. `GET /api/leases/{id}/carry` dùng ID kỳ mới để đối chiếu hai sổ. Khi bàn giao, [dịch vụ gia hạn](../apps/api/src/contracts/renewal.ts) kiểm tra lại liên kết, số tiền và mốc đồng hồ dưới khóa phòng và hợp đồng. Hai giao dịch TRANSFER_OUT và TRANSFER_IN có chung transferKey. Hoàn cọc dư được lưu ở kỳ cũ.

## Trả phòng 9C

`POST /api/leases/{id}/checkout` kiểm tra vai trò, khóa phòng và hợp đồng, kiểm tra phiên bản rồi ghi đề nghị, chốt lịch, hủy hoặc bàn giao. [Dịch vụ trả phòng](../apps/api/src/contracts/checkout.service.ts) lưu đề nghị trong ContractSettlement dạng DRAFT, ngày chủ trọ xác nhận trong confirmedMoveOutDate và ngày bàn giao thực tế trong actualMoveOutDate. Giao dịch ghi cả AuditLog và Notification cho bên liên kết. `GET /api/handovers` trả hồ sơ đã bàn giao của chủ trọ. Trung tâm thông báo thuộc giai đoạn sau.

## Quyết toán 9D

`GET /api/tenancy/settlements` tìm hồ sơ của đại diện. `GET /api/leases/{id}/settlement` trả bảng đối chiếu và phiên bản. `POST` cùng đường dẫn xử lý PROPOSE, ACCEPT, DISPUTE, EXCEPTION và APPLY. [Dịch vụ quyết toán](../apps/api/src/contracts/settlement.service.ts) khóa hồ sơ rồi khóa hóa đơn theo thứ tự ID, tính lại số dư và kiểm tra phiên bản. Lưu dữ liệu bàn giao cùng bảng điều chỉnh trong ContractSettlement.settlementSnapshot và ghi lịch sử vào AuditLog.

[Ghi sổ](../apps/api/src/contracts/settlement-post.ts) liên kết DEDUCTED với RECEIPT dùng DEPOSIT_OFFSET và PaymentAllocation. Hoàn thu thừa dùng REFUND liên kết phiếu thu gốc. Hoàn cọc dùng REFUNDED. Số dư hóa đơn bằng tổng gốc trừ điều chỉnh và trừ số đã thanh toán ròng. Sau khi áp dụng, khóa tạo và hủy hóa đơn cho hợp đồng. Trạng thái OUTSTANDING phản ánh nợ lúc quyết toán. Tra cứu nợ hiện tại ở sổ công nợ.

## Thanh lý 9E

`POST /api/leases/{id}/settlement` với hành động FINALIZE dùng cùng thứ tự khóa và kiểm tra phiên bản như 9D. [Đối chiếu thanh lý](../apps/api/src/contracts/liquidation.ts) tính lại số dư sau các phiếu thu bổ sung. Lưu biên bản vào settlementSnapshot.liquidation, ghi finalizedAt, AuditLog và thông báo cho đại diện liên kết trong một giao dịch. Phân biệt COMPLETED của quyết toán với finalizedAt của thanh lý.

Sau thanh lý, API trả biên bản đã lưu, chặn ghi sổ hoặc thu thêm. Giao diện dùng chế độ in của trình duyệt để xuất riêng biên bản được chọn.

## Báo hỏng 10A

[MaintenanceModule](../apps/api/src/maintenance/maintenance.module.ts) cung cấp GET và POST tại `/api/leases/{id}/maintenance`. POST nhận multipart với UUID do ứng dụng tạo và tối đa 5 trường tệp cùng tên photos. Gửi trùng UUID trả 409. GET lọc theo người gửi đang cư trú hoặc chủ trọ của hợp đồng. Đường dẫn con `/{requestId}/photos/{mediaId}` kiểm tra quan hệ giữa hợp đồng, yêu cầu và ảnh trước khi trả WebP riêng tư.

[Dịch vụ bảo trì](../apps/api/src/maintenance/maintenance.service.ts) kiểm tra cư trú trước khi xử lý ảnh và kiểm tra lại sau khi khóa hợp đồng. Yêu cầu, liên kết ảnh, nhật ký và thông báo trong cơ sở dữ liệu được ghi chung một giao dịch. Khi có lỗi, dịch vụ xóa các tệp mới đã ghi.

## Xử lý bảo trì 10B

`GET /api/maintenance` trả danh sách theo chủ hợp đồng đồng thời là chủ khu trọ. Trang [Bảo trì](../apps/web/src/app/(landlord)/maintenance/page.tsx) lọc và sắp xếp trên trình duyệt. Hai bên dùng chung đường dẫn ảnh có kiểm tra quyền của 10A.

`PATCH /api/maintenance/{id}` nhận updatedAt và hành động ACKNOWLEDGE, START, UPDATE hoặc RESOLVE. Điều kiện ghi kiểm tra lại chủ trọ, trạng thái và phiên bản. Ghi yêu cầu, AuditLog và Notification trong cùng giao dịch. Khi nhận 409, tải lại dữ liệu trước khi tiếp tục.

## Chi phí bảo trì 10C

`GET /api/leases/{id}/maintenance/costs` trả các trường chi phí tách biệt với ảnh và mô tả báo hỏng. `PATCH /api/leases/{id}/maintenance/{requestId}/cost` nhận hành động PROPOSE, CONFIRM hoặc DISPUTE kèm updatedAt. [Dịch vụ chi phí](../apps/api/src/maintenance/repair-costs.ts) khóa hợp đồng, kiểm tra chủ sở hữu, liên kết của đại diện và phiên bản yêu cầu trước khi cập nhật. Ghi số tiền, trạng thái, nhật ký và thông báo trong một giao dịch. Căn cứ và lý do phản đối lấy từ AuditLog. Chưa phát sinh InvoiceItem hoặc DepositTransaction.

## Hoàn tất bảo trì 10D

[Collection](../apps/api/src/maintenance/collection.ts) kiểm tra trạng thái, số tiền đã xác nhận và liên kết InvoiceItem, DepositTransaction. Hóa đơn nhận repairIds và tính lại trên máy chủ. Mỗi khoản giữ mã yêu cầu gốc. Ghi sổ quyết toán lưu các khoản này trong settlementSnapshot và tạo bút toán trừ cọc trong cùng giao dịch.

[RepairClosure](../apps/api/src/maintenance/repair-closure.ts) xử lý PATCH response và GET history dưới `/api/leases/{id}/maintenance/{requestId}`. API quét khi khởi động và mỗi phút, tối đa 100 yêu cầu mỗi lượt. Điều kiện cập nhật kiểm tra phiên bản và trạng thái trước khi ghi nhật ký và thông báo.

## Tin cho thuê của chủ trọ · 11A

Trang `/listings?unit=<id>` gọi `GET /api/owner/listings` để đọc phòng, ảnh, điều kiện và lịch sử theo chủ sở hữu. `POST /api/owner/listings/:unitId` nhận SAVE, PUBLISH, PAUSE hoặc CLOSE. API khóa phòng, kiểm tra phiên bản tin, ghi nội dung, ảnh và nhật ký trong cùng giao dịch. Khi đăng, hệ thống lưu phí dịch vụ áp dụng cho phòng. API kiểm tra hạn khi khởi động và mỗi phút. Khi triển khai tìm kiếm công khai, truy vấn cần kiểm tra cả trạng thái và hạn tin.

## Tìm phòng công khai · 11B

Trang chủ dùng `GET /api/market` với province, ward, type, minRent, maxRent, minArea, maxArea, people, by, options, sort và page. Giá tính bằng đồng, diện tích theo m², ngày theo YYYY-MM-DD. Truyền danh sách UUID phân cách bằng dấu phẩy cho options. Các giá trị sort gồm new, asc và desc.

`GET /api/market/options` trả danh mục lọc. `GET /api/room-shares/:slug/cover` đọc ảnh qua kho riêng sau khi kiểm tra điều kiện tin. API đặt no-store cho các phản hồi này.

## Chi tiết tin · 11C

Trang `/tin/:slug` đọc `GET /api/room-shares/:slug`. Dữ liệu công khai chỉ gồm các trường đã chọn trong schema dùng chung. `GET /api/room-shares/:slug/photos/:position` đọc ảnh theo vị trí trong tin. `GET /api/room-shares/:slug/contact` yêu cầu JWT và trả số điện thoại hoặc null. Các API đều kiểm tra tin còn hiển thị tại thời điểm truy vấn và đặt no-store.

## Vị trí và khoảng cách · 11D

`packages/shared/src/universities.ts` chứa danh sách cơ sở mẫu và hàm Haversine. Truy vấn `GET /api/market` nhận campus, radius theo km và sort=distance. PostgreSQL làm tròn tọa độ khu theo lưới 0,005 độ trước khi tính khoảng cách, lọc, sắp xếp và phân trang. API công khai trả point gần đúng hoặc null. Chi tiết dùng cùng điểm đó để tính khoảng cách trên trình duyệt.

Sơ đồ chạy tại máy. Khi người xem mở bản đồ, trình duyệt tải [khung bản đồ OpenStreetMap](https://wiki.openstreetmap.org/wiki/Export#Embeddable_HTML) với vị trí gần đúng. Dịch vụ bên ngoài cần mạng. Không truyền mã tin, địa chỉ đường hoặc tọa độ gốc cho khung này.

## Yêu thích và kiểm duyệt · 11E

Trang `/favorites` dùng GET /api/favorites theo trang. GET, PUT và DELETE /api/favorites/:slug đọc trạng thái, lưu và bỏ lưu theo tài khoản trong JWT. Khóa ghép của Favorite chống lưu trùng. Dữ liệu hiển thị dùng lại điều kiện của thị trường tại thời điểm đọc.

Trong `/admin`, GET /api/admin/listings nhận q, status, page. PATCH /api/admin/listings/:id nhận action, reason và updatedAt. Giao dịch khóa phòng, kiểm tra phiên bản, ghi trạng thái và nhật ký. Màn hình chủ trọ dùng moderationReason từ API riêng.

## Đặt lịch xem phòng · 12A

`GET /api/appointments/:slug` trả giờ máy chủ, trạng thái có số điện thoại và lịch đang hiệu lực của người gọi. `POST /api/appointments/:slug` nhận startAt theo ISO UTC có mili giây và message tùy chọn tối đa 500 ký tự. API yêu cầu JWT và đặt private, no-store.

Máy chủ xác định hai bên từ phiên và tin, khóa bản ghi tin trong giao dịch, dùng chung truy vấn hiển thị Marketplace, kiểm tra giờ Việt Nam, lịch trùng và hạn phản hồi. Ghi yêu cầu PENDING và nhật ký cùng giao dịch. Ràng buộc duy nhất có điều kiện bảo vệ cặp tin và người đặt.

## Chủ trọ xử lý lịch · 12B

Trang `/appointments` gọi `GET /api/owner/appointments` với status và page. API trả tối đa 12 lịch mỗi trang. `PATCH /api/owner/appointments/:id` nhận action (CONFIRM hoặc REJECT) và updatedAt. Hai API kiểm tra danh tính và quyền sở hữu.

Khi xác nhận, giao dịch khóa phòng, tin và hai tài khoản theo thứ tự UUID, kiểm tra điều kiện tin rồi đối chiếu cả hai cột landlordId và requesterId trên lịch đã xác nhận. Khoảng thời gian tính từ giờ bắt đầu đến trước giờ kết thúc. Cập nhật trạng thái có điều kiện và ghi nhật ký trong cùng giao dịch.

## Đổi giờ, hủy lịch và hết hạn · 12C

Trang `/my-viewings` gọi `GET /api/viewings?page=1` theo tài khoản người đặt. Trang này và `/appointments` dùng `PATCH /api/viewings/:id` với updatedAt và action. PROPOSE nhận startAt và lý do tùy chọn. ACCEPT, DECLINE và WITHDRAW cần proposalId. CANCEL cần lý do. Tất cả thay đổi được ghi nhật ký cùng giao dịch.

ExpiryWorker chạy khi khởi động và mỗi phút, xử lý tối đa 100 lịch mỗi giao dịch bằng FOR UPDATE SKIP LOCKED. API kiểm tra hạn khi đọc và khi ghi để tránh phụ thuộc vào lần chạy kế tiếp.

## Lịch tuần và kết quả · 12D

- `GET /viewings/calendar?from=YYYY-MM-DD` trả bảy ngày theo UTC+7 từ đầu ngày được chọn, giới hạn theo người đặt và quyền sở hữu. Phản hồi chỉ gồm mã lịch, giờ, vai trò, trạng thái và tiêu đề đã lọc.
- `GET /viewings/:id/address` kiểm tra người đặt, trạng thái lịch, trạng thái tin và chủ tài sản. Hai API đọc dùng `private, no-store`.
- `PATCH /viewings/:id/result` nhận `action` (COMPLETED hoặc NO_SHOW) và `updatedAt`. Cập nhật có điều kiện và ghi nhật ký trong cùng giao dịch. Thời điểm hoàn thành chỉ lưu cho COMPLETED.

## Thông báo lịch hẹn và vòng đời tin · 12E

- `GET /viewings/notices?page=1` trả 10 thông báo mỗi trang, tổng số và số chưa đọc của người đăng nhập. `PATCH /viewings/notices/:id/read` đánh dấu đã đọc, giữ nguyên thời điểm đọc lần đầu. Web tải lại mỗi 30 giây.
- Lưu `Notification` loại APPOINTMENT cùng giao dịch thay đổi lịch. Khóa chống trùng gồm lịch, sự kiện và phiên bản theo từng người nhận. Khi đóng tin hoặc xác lập hợp đồng, khóa lịch theo thứ tự ID trước khi xử lý đề xuất.
- Mỗi 5 giây, tác vụ trong API dùng `SKIP LOCKED` để nhận tối đa 10 thư trong 120 giây. Chỉ gửi cho USER hoạt động có email xác minh. Trạng thái gửi lưu trong `Notification.data`, độc lập với trạng thái đọc. SMTP chạy ngoài giao dịch. Thử tối đa 5 lần, cách lần lượt 1, 2, 4, 8 phút. Sau lần cuối lưu `failedAt`. Có thể gửi trùng nếu tiến trình dừng sau khi SMTP nhận thư và trước khi lưu `sentAt`.

## Điều kiện đánh giá · 13A

- `GET /api/reviews/eligibility` chỉ cho USER đã đăng nhập, đọc theo tài khoản trong JWT và trả `private, no-store`. Dữ liệu gồm mã khu, tên khu, số ngày, hạn và trạng thái ELIGIBLE, INSUFFICIENT, EXPIRED hoặc EXISTING. Các khu không có khoảng cư trú hợp lệ được loại khỏi danh sách.
- [ReviewsModule](../apps/api/src/reviews/reviews.module.ts) đọc trong giao dịch RepeatableRead. [Hàm tính ngày](../apps/api/src/reviews/eligibility.ts) gộp các khoảng nửa mở theo khu. Không trả mã hợp đồng hoặc thông tin người ở cùng.

## Đăng và sửa đánh giá · 13B

- `GET /api/reviews/mine` chỉ trả đánh giá của người đăng nhập, trạng thái, phiên bản và thời hạn sửa. Phản hồi dùng `private, no-store`. Không đưa dữ liệu này vào API công khai.
- `POST /api/reviews/property/:propertyId` kiểm tra lại lịch sử cư trú trong giao dịch Serializable. Lưu tổng số ngày và liên kết một lần ở có đóng góp gần nhất. Ràng buộc duy nhất theo khu và tác giả ngăn tạo trùng. Xung đột trả HTTP 409.
- `PATCH /api/reviews/:id` nhận đủ các điểm bắt buộc, lựa chọn ẩn danh và `updatedAt` gốc. Khóa bản ghi của tác giả, kiểm tra phiên bản, trạng thái và hạn sửa. Mỗi thay đổi lưu điểm, nhận xét và lựa chọn ẩn danh trước đó trong ReviewRevision cùng giao dịch cập nhật và ghi nhật ký. Gửi lại nội dung giống hệt không tạo phiên bản mới.

## Đánh giá trên Marketplace · 13C

- `GET /api/market` lấy điểm tổng thể và số bài theo nhóm khu trong một truy vấn cho trang kết quả. Thẻ tin và `GET /api/room-shares/:slug` trả `rating` bằng null khi chưa có bài công khai.
- `GET /api/room-shares/:slug/reviews?page=1` áp dụng cùng bộ lọc hiển thị tin. Điểm và nhận xét đọc trong giao dịch RepeatableRead. Phản hồi không lưu cache, gồm trung bình năm tiêu chí, tổng số bài, số lượt chấm Wi-Fi và tối đa năm nhận xét mỗi trang.
- Không trả mã người dùng, mã khu, phòng, hợp đồng hay lịch sử sửa. Chỉ trả tháng đăng, tên hiển thị, số sao tổng thể và nội dung đã lọc.

## Quản lý đánh giá · 13D

- `GET /api/reviews/received?page=1` trả tối đa 10 bài công khai mỗi trang theo quyền sở hữu khu. Phản hồi API không chứa mã tác giả, hồ sơ cư dân, phòng hoặc hợp đồng.
- `PATCH /api/reviews/:id/reply` nhận `reply` và `updatedAt`. Cập nhật có điều kiện theo phiên bản, quyền sở hữu và trạng thái công khai. Lưu nội dung trước và sau trong AuditLog cùng giao dịch.
- `PATCH /api/reviews/:id/visibility` nhận `action` (REMOVE hoặc RESTORE) và `updatedAt`. Khóa dòng theo tác giả. Khi khôi phục, đối chiếu removedAt với sự kiện REVIEW_REMOVE của chính tác giả, kiểm tra trạng thái kiểm duyệt và tính lại bằng chứng cư trú, bỏ qua đúng mã bài đang khôi phục khi xét trùng.

## Báo cáo và kiểm duyệt đánh giá · 13E

- API công khai bổ sung mã đánh giá để gửi `POST /api/reviews/:id/reports`. Máy chủ lấy người báo cáo từ JWT. Giao dịch khóa dòng Review trước khi kiểm tra báo cáo PENDING hoặc INVESTIGATING trùng người gửi.
- `GET /api/admin/review-reports?page=1` lấy tối đa 10 báo cáo đang mở, cũ nhất trước. `PATCH /api/admin/review-reports/:id` kiểm tra quyền ADMIN, khóa bài và đối chiếu updatedAt của báo cáo cùng reviewVersion của bài trước khi cập nhật. Ghi quyết định, nhật ký và thông báo trong cùng giao dịch.
- `GET /api/reviews/notices?page=1` và `PATCH /api/reviews/notices/:id/read` chỉ truy cập Notification loại REVIEW của người đăng nhập. Tài khoản tải lại sau 30 giây. Dữ liệu riêng tư dùng private, no-store.

## Trung tâm thông báo · 14A

- `GET /api/notifications/count` trả số chưa đọc toàn tài khoản. `GET /api/notifications` nhận type, state (ALL, UNREAD, READ) và page. Đọc số lượng, phân hệ, danh sách và quyền sở hữu hợp đồng trong giao dịch RepeatableRead. Chỉ dùng tài khoản xác thực từ JWT. Dữ liệu cá nhân trả private, no-store.
- `PATCH /api/notifications/read` nhận ids của tối đa 10 thông báo. Kiểm tra cả nhóm trước khi ghi. Nếu có mã ngoài tài khoản, trả 404 và không cập nhật nhóm. Chỉ cập nhật dòng chưa đọc.
- API trả đường dẫn nội bộ được xác định sẵn theo loại và vai trò, không chuyển tiếp JSON nội bộ. Với thông báo đánh giá cũ chưa có trường destination, dùng tiêu đề do hệ thống tạo. Trang đích vẫn tự kiểm tra quyền.
- TanStack Query tải lại mỗi 30 giây và đồng bộ bộ nhớ đệm với các hộp lịch hẹn, đánh giá. Không thay đổi schema hay tác vụ gửi email.

## Tổng quan chủ trọ · 14B

Trang `/dashboard` gọi `GET /api/owner/dashboard` với `propertyId` tùy chọn. Máy chủ lấy chủ sở hữu từ JWT, trả 404 với khu ngoài quyền và đọc các chỉ số trong cùng giao dịch RepeatableRead. Hàm `issuedDebts` dùng chung với `/debts`. Giá trị tiền truyền dưới dạng chuỗi VND. API đặt private, no-store. Web tách truy vấn theo tài khoản và khu, tự tải lại mỗi phút khi đang xem.

## Báo cáo tài chính · 14C

Web `/finance` và hai API `GET /api/owner/finance`, `GET /api/owner/finance.xlsx` dùng bộ lọc `period=YYYY-MM` và `propertyId` tùy chọn. Mỗi yêu cầu đọc một ảnh chụp RepeatableRead. ExcelJS xuất bốn trang tính. Số tiền trên 15 chữ số được giữ dạng văn bản để tránh làm tròn.

`POST /api/payments/:id/reverse` nhận `reason`. Sau khi khóa hóa đơn, kiểm tra lại quyền và trạng thái. Giao dịch cập nhật phiếu gốc thành REVERSED, tạo REVERSAL liên kết qua reversalOfId, ghi phân bổ và AuditLog. Dư nợ dùng cùng hàm balances với sổ thu. API thu trực tiếp và duyệt báo chuyển yêu cầu reason sau khi có appliedAt.

## Bảo trì và bàn giao · 14D

`PATCH /api/maintenance/:id` nhận hành động `TAKE_OVER` kèm `updatedAt` và `reason`. Khóa hợp đồng trong giao dịch, đọc lại quyền, kiểm tra phiên bản và ghi trạng thái LANDLORD, NOT_REQUIRED, nhật ký, thông báo. Nếu chưa có tổng chi phí, hai trường tiền tiếp tục để trống.

Sự kiện `MAINTENANCE_TAKE_OVER` trong AuditLog phân biệt việc nhận trách nhiệm vĩnh viễn với đề xuất chi phí người thuê bằng 0 có thể sửa. Cần giữ sự kiện này khi lưu trữ dữ liệu. [Kiểm tra bảo trì](../apps/api/src/maintenance/responsibility.ts) dùng chung cho bàn giao, chuyển tiếp và quyết toán. Quyền duyệt chi phí được xác định lại trên máy chủ theo ngày Việt Nam khi đọc và ghi.

## Tổng quan quản trị và dữ liệu mẫu · 14E

`GET /api/admin/dashboard` dùng AccessGuard và AdminGuard. Giao dịch RepeatableRead tính số lượng và đọc tối đa năm sự kiện theo danh sách thao tác quản trị. API trả private, no-store. Tab Tổng quan tải lại mỗi phút khi đang xem.

[Máy chủ mẫu](../scripts/review.mjs) dùng `.local/sample`, PostgreSQL 55877 và thư mục media riêng. [Script dữ liệu mẫu](../scripts/seed-sample.mjs) kiểm tra môi trường development, địa chỉ cơ sở dữ liệu và mật khẩu của cụm mẫu. Giao dịch ghi dữ liệu cùng dấu SAMPLE_INITIALIZED. Nếu đã khởi tạo, bỏ qua bước nạp. Nếu có tài khoản nhưng thiếu dấu, dừng để bảo vệ dữ liệu. Tài khoản và mật khẩu chỉ lưu ở máy cục bộ trong `.local/sample/accounts.json` đã được Git bỏ qua.

## Kiểm tra kiến trúc · 14F

[Bài thử import](../tests/architecture.test.mjs) đọc các tệp TypeScript trong bốn thư mục src. Web dùng thư viện shared và gọi API. Chỉ lớp database nhập trực tiếp Prisma Client. API dùng database và shared. Shared không phụ thuộc NestJS, Next.js hoặc React. Bài thử kiểm tra đường dẫn import trực tiếp, không phát hiện mọi phụ thuộc động hay vòng phụ thuộc giữa module NestJS.

[Kiểm tra Swagger](../apps/api/test/auth.test.mjs) yêu cầu mô tả ngắn cho từng thao tác. Phản hồi ảnh và Excel dùng dữ liệu nhị phân. Đối chiếu luồng người dùng và các giới hạn kiểm thử tại [bảng kiểm MVP](MVP-CHECKLIST.md).

## Chạy và kiểm tra

Trong bản 8E, `GET /api/debts` đọc các hóa đơn định kỳ đã phát hành của chủ trọ trong một giao dịch RepeatableRead. API lấy ngày Việt Nam và tính số dư từ các phân bổ. Web dùng lại hàm tổng hợp trong [debts.ts](../packages/shared/src/debts.ts) sau khi lọc. Báo cáo hiện tải toàn bộ các dòng của chủ trọ. `GET /api/tenancy/invoice-history` kiểm tra người đại diện, liên kết tài khoản và người trả đã lưu trên từng hóa đơn.

Xem [README](../README.md) để chuẩn bị môi trường. Chạy các lệnh dưới đây từ thư mục gốc. Danh sách script chính thức nằm trong [package.json](../package.json).

| Mục đích | Lệnh hoặc địa chỉ |
|---|---|
| Tạo Prisma Client và build các workspace | `pnpm build:local` |
| Kiểm tra kiểu | `pnpm typecheck:local` |
| Hồi quy với PostgreSQL thử nghiệm | `pnpm test:mvp` |
| Chrome trên môi trường mẫu | `pnpm test:browser` |
| Phát triển | `pnpm dev:local` |
| Máy chủ nghiệm thu cục bộ | `pnpm review:local` |
| Kiểm tra API | [Swagger](http://localhost:3001/api/docs) · [Readiness](http://localhost:3001/api/health/ready) |
| Kiểm thử theo phân hệ | `pnpm test:contracts`, `pnpm test:meters`, `pnpm test:billing` |

Các bài tích hợp cần build mới và `TEST_DATABASE_URL` trên PostgreSQL thử nghiệm có quyền tạo database. Tránh trỏ vào dữ liệu vận hành. Trên Windows, [sync.mjs](../scripts/sync.mjs) đồng bộ bản build thư viện nội bộ. Khi sửa shared hoặc database, build lại trước khi kiểm tra ứng dụng phụ thuộc.

## Khi thay đổi thiết kế

Đối chiếu [quy tắc](BUSINESS-RULES.md) và [SQL bảo toàn dữ liệu](../packages/database/prisma/migrations/002_invariants/migration.sql). Trình Product Owner duyệt thay đổi nghiệp vụ hoặc schema trước khi triển khai. Khi sửa API, cập nhật kiểu dùng chung, Swagger, bên gọi và bài thử tương ứng. Kiểm tra thêm sai chủ sở hữu, ghi đồng thời, gửi lặp và hoàn tác khi một bước lỗi.
