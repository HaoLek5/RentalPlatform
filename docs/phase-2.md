# Phase 2 · Phiếu duyệt schema cho thuê

**Bản dự thảo 1** · PostgreSQL · Prisma CLI 6.19.0 · 42 model · 48 enum

Đã chạy format, validate và sinh SQL so sánh từ cấu trúc rỗng. SQL có 42 câu lệnh tạo bảng. Chưa áp dụng lên database. Phiên bản CLI dùng để kiểm tra bản thảo, chưa chốt phiên bản cho monorepo.

## Đọc schema theo luồng

| Luồng | Model cần kiểm tra | Quyết định chính |
|---|---|---|
| Đăng nhập | User, AuthSession, VerificationToken | Chế độ giao diện độc lập quyền tài nguyên. Chỉ lưu mã băm của token. |
| Tài sản | Property, Unit, MasterOption, PropertyOption, UnitOption | Cư trú và đăng tin suy ra từ hợp đồng và tin. EXCLUDE chỉ dùng với quy định cho phép ghi đè. |
| Ảnh | MediaAsset và 4 bảng liên kết ảnh | Mặc định riêng tư. Chỉ cho phép công khai ảnh tài sản đã được chọn, kiểm tra quyền trên từng liên kết. |
| Nhận phòng | Resident, ResidentInvitation, Contract, ContractMember | Xác nhận riêng từng người. Lưu hồ sơ theo chủ trọ. Không thu CCCD. |
| Giá và phí | Service, UnitService, ContractRentPeriod, ContractService | Giá thuê chỉ có ở lịch sử giá. Kết thúc phiên bản cũ trước khi mở phiên bản mới. |
| Điện nước | Meter, MeterReading, MeterEvent | Mỗi lần reset mở chu kỳ mới. Mỗi đoạn tiêu thụ có hai mốc đã duyệt. |
| Thu tiền | Invoice, InvoiceItem, BankAccount, PaymentClaim, Payment, PaymentAllocation | Từng dòng có kỳ riêng. Ảnh chuyển tiền chưa làm giảm dư nợ. |
| Trả phòng | ContractSettlement, DepositTransaction | Tách bàn giao khỏi công nợ. Dùng transferKey ghép hai vế chuyển cọc. |
| Tìm khách | Listing, Favorite, Appointment, AppointmentReschedule | Đóng tin khi xác lập hợp đồng kế tiếp. Giữ lịch cũ đến khi duyệt giờ mới. |
| Sửa chữa | MaintenanceRequest, MaintenanceMedia | Khoản đã xác nhận chỉ đi vào một trong hai đường thu qua hóa đơn hoặc cọc. |
| Đánh giá | Review, ReviewRevision, Report | Một bản ghi mỗi người và khu trọ, kể cả sau khi gỡ. Xét lại điều kiện khi khôi phục. |
| Vận hành | Notification, AuditLog | Khóa chống gửi lặp theo người nhận. Lọc dữ liệu nhạy cảm trước khi ghi nhật ký. |

## Migration PostgreSQL cần bổ sung trước khi triển khai

Các quy tắc dưới đây chưa có hiệu lực trong file Prisma. Tên trường dùng theo schema. Khoảng ngày tính từ đầu đến trước mốc cuối. Ngày nghiệp vụ theo Asia/Ho_Chi_Minh, thời điểm lưu bằng timestamptz.

### 1. Unique có điều kiện

| Bảng | Khóa | Điều kiện |
|---|---|---|
| Listing | unitId | PUBLISHED |
| Contract | unitId | ACTIVE, giữ chặn đến khi bàn giao |
| Meter | unitId, type | ACTIVE |
| Invoice | contractId, billingPeriod | PERIODIC và khác VOID |
| Appointment | listingId, requesterId | PENDING hoặc CONFIRMED |
| AppointmentReschedule | appointmentId | PENDING |
| PropertyMedia, UnitMedia, ListingMedia | Khóa tài sản hoặc tin tương ứng | isCover |
| BankAccount | ownerId | isDefault và isActive |
| ResidentInvitation | contractMemberId | PENDING, phải đóng lời mời cũ khi cấp lại |
| Contract | previousContractId | Có hợp đồng trước và đã xác lập, chưa hủy |

Chuẩn hóa email trước khi lưu và kiểm tra ở DB để unique không bị vượt qua bằng chữ hoa hoặc khoảng trắng. Chuẩn hóa billingPeriod về ngày đầu tháng.

### 2. Chống chồng lấn

Đề xuất btree_gist cùng exclusion constraint. Kiểm tra quyền cài extension trước khi chạy migration. Nếu môi trường không hỗ trợ, khóa bản ghi cha theo thứ tự ổn định rồi kiểm tra lại trong transaction.

- Contract theo unitId với SCHEDULED và ACTIVE. Dùng startDate đến confirmedMoveOutDate hoặc endDate, thiếu mốc cuối thì mở vô hạn. Không dùng riêng mốc dự kiến để kích hoạt người kế tiếp. Kiểm tra cả lịch sử bàn giao thực khi nhập lùi ngày.
- ContractMember theo contractId và residentId cho khoảng cư trú. Thêm một kiểm tra theo contractId riêng cho các khoảng PRIMARY. Ràng buộc này chỉ bảo đảm tối đa một người. Service phải kiểm tra đủ một đại diện tại mọi thời điểm cần thiết. Khi đổi vai trò, tách khoảng liên tiếp, giữ bằng chứng xác nhận.
- ContractRentPeriod theo contractId và ContractService theo contractId, serviceId cho khoảng hiệu lực. Yêu cầu serviceId khi xác lập phí định kỳ, tránh trường hợp khóa rỗng bỏ qua kiểm tra. Giá thuê phải phủ kín thời gian thuê.
- Appointment dùng hai ràng buộc độc lập trên các lịch CONFIRMED theo landlordId và requesterId. Khi một USER tham gia hai vai trò, khóa cả hai tài khoản theo UUID rồi kiểm tra cả hai cột để tránh trùng chéo.

### 3. CHECK và bảo toàn dữ liệu

- Giá, chỉ số và cọc không âm. Diện tích, sức chứa, số tiền giao dịch và phân bổ phải dương. tenantCost nằm trong khoảng từ 0 đến totalCost khi được xác nhận.
- Ngày cuối lớn hơn ngày đầu, ngày đến hạn cấu hình 1–31, tháng thiếu ngày thì lấy ngày cuối tháng. Tọa độ phải có đủ cặp, vĩ độ trong ±90 và kinh độ trong ±180.
- Điểm từ 1 đến 5, Wi-Fi có thể trống. Report có đúng một đối tượng. MasterOption đã ẩn thì không hoạt động. Mỗi bản duyệt chỉ số phải có giá trị duyệt, người duyệt và thời điểm.
- Bắt buộc snapshot khi xác lập hợp đồng và phát hành hóa đơn. Chặn chỉnh dòng hóa đơn đã phát hành và chỉ số đã dùng. Điều chỉnh bằng chứng từ liên kết. Không cho xóa nhật ký qua tài khoản chạy ứng dụng.
- Kiểm tra cặp mốc tiêu thụ và kỳ áp dụng theo loại dòng. Không cho dòng giảm giá mang thành tiền dương. Kiểm tra tổng tiền sau làm tròn từng dòng, không tính lại từ số lượng hiển thị đã làm tròn.

## Những điều kiện cần transaction và kiểm thử tích hợp

| Ca thử | Kết quả mong đợi |
|---|---|
| Hai tab xác lập cùng phòng cùng kỳ | Chỉ một giao dịch thành công. Đóng tin, hủy lịch xem tương lai và yêu cầu đổi lịch liên quan trong cùng transaction. |
| Đến ngày nhận nhưng khách cũ chưa trả | Giữ SCHEDULED, cảnh báo chủ trọ, không cấp quyền cư dân mới. |
| Hai người cùng được thêm vào chỗ trống cuối | Khóa hợp đồng và kiểm tra sức chứa theo từng mốc thay đổi. Chỉ một người được thêm. |
| Chủ trọ gửi lời mời sai tài khoản | Kiểm tra người nhận, chủ sở hữu, hồ sơ và thành viên cùng hợp đồng. Từ chối liên kết chéo, không tự chuyển quyền. |
| Đổi khách giữa tháng hoặc thay đồng hồ | Tách đoạn theo chỉ số bàn giao, không tính thời gian phòng trống cho khách. Khóa và kiểm tra khoảng đã thu kể cả hóa đơn quyết toán. |
| Duyệt cùng một claim hai lần | Một Payment duy nhất. Khóa claim và hóa đơn trước khi phân bổ. Khóa theo thứ tự ID khi xử lý nhiều hóa đơn. |
| Nhận thừa, hoàn một phần, đảo giao dịch | refundOf liên kết khoản thu gốc. Chỉ hoàn phần chưa phân bổ hoặc xử lý điều chỉnh trước. Khi đảo, loại khoản gốc đã REVERSED và không trừ thêm lần nữa bằng bản ghi REVERSAL. |
| Gia hạn có chuyển cọc | Hai bản ghi cùng transferKey, ngược chiều, cùng số tiền, cùng chủ sở hữu. Không trừ vượt dư cọc. |
| Trừ cọc trả nợ | Ghi DEDUCTED, Payment DEPOSIT_OFFSET và phân bổ cùng lúc. Không cộng thành dòng tiền mặt mới. |
| Phí sửa chữa được đưa vào hóa đơn và cọc đồng thời | Khóa MaintenanceRequest. Từ chối đường thu thứ hai. Nếu cọc trả hóa đơn đã có phí, chỉ ghi thanh toán hóa đơn. |
| Hợp đồng cũ nhập lùi ngày | Đếm hợp các khoảng cư trú từ ngày muộn hơn giữa ngày vào và ngày xác nhận, không tính ngày trùng, cần đủ 30 ngày. |
| Hai lần chạy tác vụ cuối tháng | Một hóa đơn định kỳ hợp lệ mỗi kỳ. Mỗi hợp đồng một transaction, trả kết quả riêng cho từng lỗi. |

## Điểm cần lưu ý khi duyệt

FK hiện dùng Restrict để bảo toàn lịch sử. Khi xóa dữ liệu nháp, service phải dọn liên kết phụ hợp lệ trước. Việc tham chiếu đúng ID chưa đảm bảo dữ liệu thuộc cùng chủ trọ. Cần kiểm tra phạm vi khi gán ngân hàng, dịch vụ, ảnh, hợp đồng, chỉ số và khoản thu. Không công khai snapshot, giấy tờ hoặc tọa độ chính xác trong API danh sách tin.

Schema không tự chạy tác vụ định kỳ, tạo PDF, tạo QR hay thực hiện phân quyền. Các phần đó thuộc giai đoạn triển khai module sau khi duyệt.
