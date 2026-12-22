# Quy tắc nghiệp vụ và tình huống kiểm tra

Đối chiếu với [đặc tả](BUSINESS.md), [phiếu thiết kế Phase 2](phase-2.md) và [hướng dẫn nghiệm thu](../README.md). Các mã dưới đây là điểm tham chiếu khi mô tả lỗi hoặc viết kiểm thử.

## Phase 15A · Quy tắc chuyển đổi

[Phạm vi đã duyệt](BUSINESS.md) áp dụng cho các đợt mới. BR01–BR71 bên dưới là mốc kiểm thử 14F.

- Giữ điều kiện phòng đủ khả năng cho thuê và kiểm tra lại khi khách mở đường dẫn, xem ảnh hoặc gửi lịch. Khi ký hợp đồng mới, ngừng nhận lịch và xử lý lịch liên quan theo quy tắc hiện có.
- Gỡ tìm kiếm toàn sàn và đánh giá khỏi các luồng mới. Giữ thông báo vận hành, bảo trì, lịch hẹn và trả phòng. Kiểm tra các liên kết cũ trong thông báo trước khi gỡ màn hình.
- Giữ hồ sơ khách thuê và tư cách đại diện hợp đồng. Từ 15D, mọi thao tác vận hành do chủ trọ thực hiện. Giữ nguyên lịch sử xác nhận trước chuyển đổi.

### 15B · Quy tắc đã duyệt

- Liên kết ngẫu nhiên cho một phòng. Tin cũ không còn truy cập được qua đường dẫn cũ. Chủ trọ chủ động cấp liên kết mới. Cập nhật nội dung giữ nguyên đường dẫn. Thu hồi rồi bật lại tạo đường dẫn khác. Không đặt hạn 30 ngày. Khi ký hợp đồng, xử lý lịch và đóng chia sẻ theo luồng hiện có.
- Lịch có tài khoản hoặc có cả họ tên và số điện thoại khách. Chuẩn hóa đầu +84 về 0. Một số khách chỉ được có một lịch chờ hoặc đã xác nhận trên cùng tin. Hai lịch đã xác nhận của cùng số khách không được chồng giờ.
- Chỉ hiển thị khu vực trước xác nhận. Tra cứu cần mã lịch và số điện thoại. Giới hạn tần suất gửi yêu cầu. Giữ khung giờ và thời hạn trả lời theo BR43 và các quy tắc lịch hẹn 14F.
- Giữ dữ liệu đánh giá và báo cáo cũ. Chỉ xem xét xóa sau khi lưu trữ và duyệt migration riêng.

**Thiết lập thử nghiệm để nghiệm thu** · 10 yêu cầu đặt và tra cứu gộp mỗi phút mỗi IP trên từng tiến trình API, tối đa 5 lịch mới mỗi giờ mỗi số khách. Số khách chưa xác minh bằng OTP. Khi đổi giờ khách vãng lai, chủ trọ liên hệ, hủy lịch và khách gửi lại. Lịch có tài khoản tiếp tục dùng đề xuất đổi giờ.

### 15C · Chuyển dữ liệu đã duyệt

Giữ ID, hợp đồng, lịch hẹn, ảnh và trạng thái chia sẻ. Migration 006 xóa bốn bảng đã tách ở 004, lời mời, liên kết tài khoản khách thuê, chế độ người dùng và thông báo riêng đã ngừng sử dụng.

### 15D · Vận hành trực tiếp

- Mỗi thỏa thuận phải có ngày không nằm trong tương lai, căn cứ, kết quả và người ghi nhận. Khi phiên bản thay đổi, không dùng lại kết quả cũ.
- Chi phí đang tranh chấp chưa được thu. Bàn giao chưa thống nhất giữ hợp đồng đang thuê. Quyết toán bị phản đối cần đề xuất lại và ghi nhận thống nhất trước khi ghi sổ.
- Danh sách việc chờ lấy từ hồ sơ gốc theo chủ trọ. Thành viên đang được mời trở về trạng thái chưa xác nhận. Chủ trọ xử lý chỉ số và báo chuyển tiền cũ theo từng hồ sơ. Giữ lịch sử, không tự duyệt.

### Chi tiết cần chốt trước khi triển khai từng luồng

| Đợt | Quyết định còn mở | Hành vi cần đối chiếu |
|---|---|---|
| 18 | Quy tắc ghi chi, tiền trả trước và lợi nhuận? | Tách tiền cọc khỏi doanh thu. |

## Đã triển khai đến 8C

| Mã | Quy tắc | Trường hợp cần thử |
|---|---|---|
| BR01 | Kiểm tra vai trò, chủ sở hữu và quan hệ giữa các bản ghi trên API. | Thay ID phòng, tài khoản ngân hàng hoặc hợp đồng bằng ID của chủ khác. Không trả dữ liệu chéo. |
| BR02 | Hồ sơ Resident thuộc chủ trọ. Thông tin liên hệ không tự liên kết User. | So trùng cả hồ sơ lưu trữ. Cho phép xác nhận lưu riêng khi hai người dùng chung liên hệ. |
| BR03 | Khoảng ở tính ngày vào, loại ngày ra. Kiểm tra sức chứa và vai trò theo thời gian. | Một người ra ngày 15 và người khác vào ngày 15 không chồng ngày. Thử đổi ngày vào thành 14 khi phòng đã đủ người. |
| BR04 | Nháp chưa giữ lịch. Kiểm tra lại xung đột khi xác lập và trước bàn giao. | Hai nháp cùng phòng có thể tồn tại. Khách cũ còn ACTIVE chặn bàn giao. |
| BR05 | Lời mời theo từng khoảng cư trú, dùng một lần trong 72 giờ. | Gửi lại, thu hồi hoặc đổi email hồ sơ làm liên kết cũ mất hiệu lực. |
| BR06 | Mỗi phòng có tối đa một đồng hồ đang hoạt động cho mỗi loại điện, nước. Không trừ ngang chu kỳ. | Thay hoặc đặt lại cần cặp mốc đóng và mở. Không tính khoảng phòng trống cho khách. |
| BR07 | Bảng chốt chỉ số nhận tối đa 100 ô, bỏ qua ô trống, hoàn tác cả lần lưu khi có lỗi. | Một ô giảm sai trong cùng chu kỳ hoặc có người vừa sửa ở tab khác. |
| BR08 | Cư dân đã xác nhận gửi ảnh tháng hiện tại. Mỗi đồng hồ có tối đa một bản chờ mỗi kỳ. Đổi số hoặc từ chối phải có lý do. | Giữ bản gốc khi điều chỉnh. Chặn chỉnh chỉ số đã được dòng hóa đơn tham chiếu. |
| BR09 | Khi đủ ba kỳ liền trước cùng hợp đồng và loại đồng hồ, thời lượng mỗi kỳ so sánh chênh tối đa 20%, mức dùng vượt 200% trung bình cần xác nhận. | Đúng 200% chưa vượt ngưỡng. Thiếu mốc khác với lượng dùng bằng 0. |
| BR10 | Tháng thu M gồm khoản trả trước của M và trả sau của M−1. Hạn thu lấy ngày hợp đồng, tối đa ngày cuối tháng. | Hạn ngày 31 trong tháng 4 thành ngày 30. Nếu hạn đã qua, giao diện cảnh báo trước khi phát hành. |
| BR11 | Khoản theo ngày chia theo số ngày lịch thực tế. Phí đầu người dựa trên lịch ở, kể cả người chưa liên kết tài khoản. Khoản trọn kỳ chia theo thời gian áp dụng từng giá. | Đổi đại diện không tính trùng một cư dân. Đổi giá giữa kỳ không thu hai lần trọn kỳ. |
| BR12 | Dùng số thập phân, làm tròn từng dòng đến đồng, từ nửa đồng làm tròn lên. Trừ giảm giá sau khi cộng các khoản thu. | Nhập tay 0 hợp lệ. Thiếu phí bắt buộc, thiếu mốc, cảnh báo chưa xử lý hoặc giảm quá tổng khiến số phải thu chưa xác định. |
| BR13 | Tạo nháp tối đa 50 hợp đồng/lần, mỗi hợp đồng một giao dịch. Tối đa một PERIODIC khác VOID cho mỗi hợp đồng và tháng. | Một phòng lỗi không làm mất nháp phòng khác. Hai yêu cầu trùng kỳ chỉ tạo một nháp. |
| BR14 | DRAFT → ISSUED sau khi tính lại và khớp dữ liệu. Có thể chuyển nháp hoặc hóa đơn đủ điều kiện sang VOID kèm lý do. | Giá hoặc hạn thay đổi thì lập lại nháp. Giữ lịch sử hủy. Chặn hủy khi có giao dịch, báo chuyển, chứng từ điều chỉnh hoặc liên kết cọc. |
| BR15 | Ưu tiên tài khoản riêng của khu rồi đến mặc định chủ trọ. Lưu thông tin người trả, khu, phòng và ngân hàng khi phát hành. | Đổi tài khoản giữa lúc xem và phát hành phải kiểm tra lại. Đổi sau phát hành không sửa chứng từ cũ. |
| BR16 | Chỉ hiện VietQR cho hóa đơn đã phát hành, có thông tin nhận hợp lệ và số tiền dương tối đa 13 chữ số. | Giữ số 0 đầu tài khoản. Ẩn QR khi hủy. Bản in đã lưu không tự cập nhật. |

### Tài sản và danh mục

| Mã | Quy tắc | Tình huống kiểm tra |
|---|---|---|
| TS01 | Nhà nguyên căn tạo đúng một Unit mã WHOLE. Các loại khu khác bắt đầu với danh sách phòng trống. | Phân biệt cọc chưa xác định với cọc bằng 0. Không tạo thêm phòng cho nhà nguyên căn. |
| TS02 | Khu thường cần lưu trữ hết phòng trước khi lưu trữ khu. Nhà nguyên căn cập nhật khu và WHOLE cùng lúc. | Khôi phục đưa khu về tạm ngưng. Bật khu trước khi bật phòng. |
| TS03 | Chỉ cho chọn mới MasterOption đang hoạt động và không bị ẩn. Giữ liên kết cũ để chủ trọ đối chiếu trạng thái. | Tắt hoặc ẩn một mục đã gắn. Kiểm tra cả phòng đang dùng và phòng chưa từng chọn mục đó. |
| TS04 | Phòng kế thừa lựa chọn của khu. Chỉ quy định thuộc danh sách ngoại lệ mới được loại khỏi phần kế thừa. | Kiểm tra cờ canExclude trước khi dùng EXCLUDE. Thử loại một tiện ích chung để xác nhận API từ chối. |

## 8D · Đã chốt

| Mã | Quy tắc thanh toán | Tình huống kiểm tra |
|---|---|---|
| BR17 | Đại diện hiện tại phải còn ở, đã xác nhận, liên kết đúng tài khoản và đứng tên trên hóa đơn. | Người ở ghép không xem được hóa đơn qua API này. Chủ trọ mới xem được ảnh báo chuyển qua API ảnh. |
| BR18 | Một báo chuyển đang chờ trên mỗi hóa đơn. Ảnh tùy chọn. Chưa duyệt thì chưa giảm nợ và chưa cho thu trực tiếp. | Từ chối phải ghi lý do. Duyệt đồng thời hai lần chỉ tạo một phiếu thu. |
| BR19 | Thu từng phần trên một hóa đơn đã phát hành. Tiền phải dương và không vượt số còn lại. Ghi phiếu thu, phân bổ và nhật ký cùng giao dịch. | Gửi lại cùng khóa và nội dung trả về phiếu cũ. Tái dùng khóa với số tiền khác bị từ chối. Mã giao dịch duy nhất theo tài khoản nhận. |
| BR20 | Còn thu = tổng hóa đơn trừ các phân bổ từ phiếu RECEIPT đã CONFIRMED. | Sau thu một phần, QR dùng số còn thiếu. Thu đủ thì ẩn QR. Không tự xác nhận từ ảnh. |

## 8E · Đã chốt

| Mã | Quy tắc | Tình huống kiểm tra |
|---|---|---|
| BR21 | Chỉ tính PERIODIC đã ISSUED của đúng chủ, kể cả hợp đồng đã kết thúc. Hết dư nợ là đã tất toán. | Nháp, hóa đơn hủy và dữ liệu chủ khác không làm đổi tổng. |
| BR22 | Nếu còn nợ, quá hạn từ 00 giờ ngày sau ngày hạn theo giờ Việt Nam. | Đúng ngày hạn vẫn chưa quá hạn. Tải lại sau nửa đêm để cập nhật. |
| BR23 | Khoản chờ vẫn nằm trong số còn thu. Tổng chờ và tổng quá hạn có thể trùng. | Hóa đơn quá hạn còn 300.000 đồng, báo chuyển 100.000 đồng chưa duyệt thì vẫn quá hạn 300.000 đồng. |
| BR24 | Với hợp đồng ENDED hoặc TERMINATED đã bàn giao, đại diện từng xác nhận còn liên kết đúng tài khoản được xem hóa đơn đứng tên mình. | Lịch sử chỉ đọc, không trả tài khoản ngân hàng, mã giao dịch hay QR. Không cấp quyền báo chuyển mới. |

## Phase 9 · Quyết định đã duyệt

| Mã | Phạm vi | Quy tắc |
|---|---|---|
| BR25 | 9A | Cho thu cọc nhiều lần. Khách có thể nhận phòng khi còn thiếu cọc. Theo dõi tiền cọc riêng với phiếu thu hóa đơn. |
| BR26 | 9A | Giữ lịch sử gốc, đảo toàn bộ khoản sai một lần có lý do rồi ghi đúng bằng giao dịch mới. |
| BR27 | 9B | Tạo hợp đồng kế tiếp liên kết hợp đồng cũ, kế thừa cư dân và dịch vụ, cho phép chỉnh giá trước xác lập. |
| BR28 | 9B | Chuyển cọc bằng hai bút toán đối ứng cùng khóa. Thu bổ sung nếu thiếu. Hoàn phần dư hoặc giữ theo thỏa thuận có ghi nhận. |
| BR29 | 9C–9E | Tách bàn giao thực tế và quyết toán. Có thể giải phóng phòng khi đã bàn giao dù hợp đồng cũ còn nợ. |
| BR30 | 9D | Trả trước hạn không tự động mất cọc. Khấu trừ cần lý do và căn cứ. Đề xuất số tiền trừ nợ để chủ trọ xác nhận, đồng thời giảm cọc và dư nợ mà không ghi tăng tiền mặt. |
| BR31 | 9D–9E | Hai bên xác nhận hoặc phản đối. Khi không có tài khoản liên kết hoặc không liên hệ được, lưu lý do và bằng chứng ngoại lệ. Giữ tranh chấp khi đã có phản đối. |

Giới hạn của bản 9A là chỉ thu cho hợp đồng chờ bàn giao hoặc đang thuê, tối đa phần cọc còn thiếu. Đã nhận là tổng tiền thu trực tiếp còn hiệu lực. Đang giữ là số dư sau các biến động. Còn thiếu là phần dương của cọc yêu cầu trừ số đang giữ.

### Phạm vi đã chốt 9B

- Hợp đồng trước đang thuê, có ngày kết thúc và chưa chốt trả phòng. Kỳ kế tiếp cùng phòng, bắt đầu đúng ngày kết thúc kỳ trước và giữ đại diện tại thời điểm chuyển tiếp. Không tự xác nhận lời mời cho kỳ mới.
- Ví dụ kỳ cũ giữ 3 triệu, kỳ mới cần 2,5 triệu và đã nhận 500 nghìn thì còn thiếu 2 triệu. Chọn đã hoàn 1 triệu sẽ chuyển 2 triệu. Chọn giữ dư có thỏa thuận sẽ chuyển cả 3 triệu. Hai phương án đều đưa số dư cũ về 0.
- Nếu số dư thay đổi trong khi đối chiếu, phải kiểm tra lại. Thiếu mốc cuối đồng hồ hoặc lỗi chuyển cọc làm hoàn tác toàn bộ bước bàn giao. Tiền chuyển nội bộ không tạo phiếu thu tiền thuê.

### Phạm vi đã chốt 9C

- Đại diện đã xác nhận, còn liên kết và đang ở được gửi đề nghị hoặc rút đề nghị của mình trước xác nhận. Chủ trọ có thể từ chối, xác nhận hoặc chủ động chốt lịch. Không đổi trực tiếp ngày đã chốt. Hủy phải có lý do và không được gây trùng lịch thuê hoặc làm sai mốc trả phòng đã duyệt.
- Ngày trả sau ngày nhận thực tế, tối đa đến ngày kết thúc nếu có. Đề nghị của cư dân không lùi ngày. Chủ trọ có thể ghi nhận ngày đã qua. Chỉ bàn giao theo ngày đã chốt và không ở tương lai. Nếu đã có kỳ gia hạn xác lập thì dùng luồng chuyển tiếp.
- Phải xử lý chỉ số chờ duyệt và chốt mốc cuối đúng ngày cho dịch vụ theo đồng hồ. Bàn giao đúng hạn chuyển sang ENDED. Trả trước hạn hoặc kết thúc kỳ không thời hạn chuyển sang TERMINATED. Lưu số cọc tại bàn giao, không tự thu, hoàn hoặc xóa nợ.

### Phạm vi đã chốt 9D

- Dùng hóa đơn định kỳ. Kiểm tra các tháng thu tiền phòng và dịch vụ, bao gồm khoản trả sau của tháng cuối. Chặn bản nháp và yêu cầu thanh toán đang chờ.
- Giữ hóa đơn gốc. Nếu thời gian đã tính vượt ngày trả, tính lại tiền thuê và dịch vụ tự động theo điều khoản hợp đồng. Giữ nguyên khoản nhập tay, chỉ số, phụ thu và giảm giá. Mức giảm tối đa bằng tổng hóa đơn. Phần đã thu vượt số mới phải hoàn riêng.
- Trừ cọc theo tháng hóa đơn từ cũ đến mới. Chi phí khác chỉ trừ sau cùng, cần lý do và căn cứ. Bản này cho nhập một khoản tổng hợp trong giới hạn cọc còn lại. Chi phí vượt cọc cần đưa vào hóa đơn trước khi phát hành. Không nhập lại khoản đã lên hóa đơn.
- Đại diện tại thời điểm trả phòng có thể đồng ý hoặc phản đối. Khi có phản đối, chủ trọ phải gửi lại đề xuất và chờ đại diện đồng ý. Ngoại lệ theo BR31 lưu lý do và tham chiếu bằng chứng. Nếu số tiền thay đổi phải đối chiếu lại.
- Hoàn cọc và tiền thu thừa cùng một lần, bằng tiền mặt hoặc chuyển khoản. Chủ trọ chỉ ghi sổ sau khi đã hoàn thực tế và có biên nhận. Nợ còn lại tiếp tục thu qua hóa đơn. Thanh lý thuộc 9E.

### Phạm vi đã chốt 9E

- Chỉ chủ trọ được xác nhận thanh lý sau khi đã bàn giao và ghi sổ. Kiểm tra xác nhận hoặc ngoại lệ hợp lệ của 9D, không còn phản đối, báo chuyển khoản chờ duyệt, dư nợ, thu thừa hoặc số dư cọc. Đối chiếu riêng từng hóa đơn. Không tự động thanh lý khi thu đủ tiền.
- Khóa hồ sơ sau khi thanh lý. Giữ nguyên nợ tại thời điểm quyết toán, ghi riêng số dư tại thời điểm thanh lý. Phòng đã được giải phóng từ bước bàn giao 9C. Thanh lý không thay đổi tình trạng cho thuê hiện tại.
- Chủ trọ và tài khoản đại diện đã xác nhận, còn liên kết tại kỳ bàn giao được xem và in biên bản. Chỉ lưu tên các bên, thông tin phòng, ngày ở thực tế, hiện trạng và kết quả quyết toán cần thiết cho biên bản. Không in mã giao dịch ngân hàng hay dữ liệu liên hệ.

## Phase 10 · Quyết định đã duyệt

| Mã | Đợt | Quy tắc |
|---|---|---|
| BR32 | 10A | Mọi cư dân đang ở, có tài khoản liên kết và đã xác nhận được gửi yêu cầu. Phạm vi xem ở 10A gồm người gửi đang ở và chủ trọ của hợp đồng. |
| BR33 | 10A | Ảnh không bắt buộc, tối đa 5 ảnh riêng tư. Yêu cầu bắt đầu ở OPEN. |
| BR34 | 10B | Chủ trọ tiếp nhận, xử lý và cập nhật tiến độ. |
| BR35 | 10C | Chủ trọ chịu, người thuê chịu hoặc chia sẻ chi phí. Đại diện người thuê xác nhận phần phải trả. Tạm khóa thu khoản đang tranh chấp. |
| BR36 | 10D | Mỗi khoản chỉ thu một lần qua hóa đơn hoặc trừ cọc khi quyết toán. |
| BR37 | 10D | Cư dân xác nhận đóng hoặc tự đóng sau 72 giờ kể từ khi báo đã xử lý nếu không có phản đối. |

### Phạm vi đã chốt 10B

- Chỉ chủ trọ của hợp đồng và khu trọ được cập nhật. Trình tự thông thường là OPEN → ACKNOWLEDGED → IN_PROGRESS → RESOLVED. Yêu cầu đã mở lại có thể quay về IN_PROGRESS.
- Trong lúc xử lý, chủ trọ có thể gửi nhiều phản hồi. Cần nhập nội dung khi gửi tiến độ hoặc xác nhận kết quả. Cư dân xem phản hồi mới nhất. Nhật ký lưu từng lần cập nhật.
- Ghi thời điểm xử lý xong khi chuyển sang RESOLVED. Việc này chưa làm phát sinh chi phí hoặc đóng yêu cầu. Hai lần cập nhật cùng phiên bản chỉ được ghi nhận một lần.

### Phạm vi đã chốt 10C

- Với yêu cầu đã xử lý của hợp đồng đang thuê, chủ trọ nhập tổng tiền, phần người thuê trả và căn cứ. Tính bằng đồng nguyên không âm. Phần người thuê không vượt tổng. Phần còn lại do chủ trọ chịu.
- Nếu người thuê không phải trả, không cần xác nhận. Nếu người thuê phải trả, cần đại diện đang ở đã xác nhận và còn liên kết tài khoản. Đại diện chỉ xem chi phí, hạng mục, loại vị trí và căn cứ của yêu cầu do người khác gửi.
- Khi phản đối phải ghi lý do. Muốn thu tiền sau phản đối phải gửi lại đề xuất và được xác nhận. Mọi xác nhận dùng phiên bản mới nhất. Khoản đã xác nhận bị khóa. Việc thu qua hóa đơn hoặc cọc thuộc 10D.
- Bản nghiệm thu giới hạn thay đổi chi phí trong thời gian hợp đồng đang thuê. Khi trả phòng hoặc đổi đại diện, áp dụng BR68.

### Phạm vi đã chốt 10D

- Người gửi đang ở xác nhận kết quả hoặc yêu cầu sửa lại kèm lý do. Mở lại chuyển sang REOPENED. Lần báo đã xử lý tiếp theo bắt đầu lại mốc 72 giờ. Người gửi và chủ trọ xem lịch sử theo quyền của 10A.
- Chi phí đang chờ xác nhận hoặc tranh chấp chặn đóng thủ công và tự động. Chỉ chọn khoản đã xác nhận, có số tiền người thuê trả dương và yêu cầu ở trạng thái RESOLVED hoặc CLOSED.
- Hóa đơn nháp giữ chỗ cho khoản đã chọn. Khi phát hành, chuyển sang BILLED. Hủy hóa đơn theo điều kiện hiện có sẽ giải phóng khoản này. Khoản chưa đưa vào hóa đơn được đề xuất trừ cọc sau khi bù công nợ và trước chi phí nhập tay. Nếu cọc không đủ, cần đưa khoản bảo trì vào hóa đơn trước khi quyết toán.
- Chặn thu trùng theo mã yêu cầu. Phụ thu hoặc chi phí nhập tay không có mã liên kết cần được chủ trọ đối chiếu riêng.

## Phase 11 · Thị trường cho thuê

| Mã | Đợt | Quy tắc đã duyệt |
|---|---|---|
| BR38 | 11A | Chỉ chủ trọ được đăng từ phòng sẵn sàng tại khu đang hoạt động. Phòng trống hoặc còn tối đa 30 ngày đến ngày trả. Ưu tiên ngày trả đã xác nhận. Chặn khi có hợp đồng kế tiếp hoặc đến ngày trả mà chưa bàn giao. |
| BR39 | 11A | Mỗi phòng có tối đa một tin đang đăng. Giá chào và cọc lấy gợi ý từ phòng, sửa riêng trên tin. Cần ít nhất ba ảnh khác nhau của phòng hoặc khu để đăng. |
| BR40 | 11A | Đăng ngay trong 30 ngày. Có thể gia hạn khi hết hạn. Hợp đồng mới chuyển tin đang đăng hoặc tạm dừng sang đã cho thuê và giữ lịch sử. |
| BR41 | 11B–11C | Lọc theo tỉnh, phường, giá, diện tích, loại hình, nội thất, tiện ích, quy định, sức chứa và ngày nhận. Sắp xếp theo tin mới, giá tăng hoặc giảm, khoảng cách. Chỉ hiển thị vị trí gần đúng và yêu cầu đăng nhập để xem điện thoại. |
| BR42 | 11D–11E | Khoảng cách đường thẳng đến trường với bán kính 1, 2, 3, 5 hoặc 10 km. Người đăng nhập có thể lưu tin yêu thích. Admin khóa tin vi phạm. |

### Chi tiết nghiệm thu 11A

Ảnh đầu tiên là ảnh bìa. Cần đổi ảnh hoặc dừng tin trước khi gỡ ảnh đang dùng. Sửa hoặc đăng lại trong hạn giữ nguyên hạn cũ. Khi hủy lịch trả làm ngày nhận phòng đã đăng không còn hợp lệ, hệ thống tạm dừng tin.

### Chi tiết nghiệm thu 11B

- Khách chưa đăng nhập xem ảnh bìa, tiêu đề, loại hình, giá thuê, diện tích, sức chứa, ngày có thể nhận và khu vực đến phường hoặc xã. API không trả trường địa chỉ đường, tọa độ hay thông tin tài khoản.
- Tin phải còn hạn và đang đăng. Khu, chủ trọ và phòng còn hoạt động, phòng đủ điều kiện theo BR38. Kiểm tra lại khi truy cập ảnh bìa.
- Các tiêu chí phải cùng thỏa mãn. Số người ở là sức chứa tối thiểu, ngày cần nhận là ngày muộn nhất có thể dọn vào. Bộ lọc chỉ đưa ra lựa chọn đang bật và hiển thị. Áp dụng cả quy định kế thừa và ngoại lệ hợp lệ của phòng.
- Mỗi trang có tối đa 12 tin. Mặc định xếp mới nhất, khi bằng giá ưu tiên tin mới hơn. Khoảng cách đến trường thuộc 11D.

### Chi tiết nghiệm thu 11C

- Trang chi tiết và từng ảnh chỉ hiển thị khi tin còn đủ điều kiện như 11B. Thứ tự ảnh theo lựa chọn của chủ trọ. Chỉ công khai vị trí đến cấp phường, xã.
- Hiển thị tiền cọc theo tin, đơn giá dịch vụ theo lần đăng hoặc cập nhật gần nhất. Cọc chưa nêu khác với cọc 0 đồng. Không suy ra miễn phí nếu chưa có dữ liệu.
- Khách cần đăng nhập để xem số điện thoại. Sau đăng nhập từ nút liên hệ, khách trở về tin. Nếu chủ trọ chưa nhập số, hiển thị thông báo. Tin ngừng hiển thị không trả liên hệ mới.
- Chủ trọ cần kiểm tra ảnh và nội dung trước khi đăng. Hệ thống che một số định dạng số điện thoại và địa chỉ trùng chuỗi đã khai báo trong văn bản. Ảnh hoặc thông tin viết theo cách khác có thể vẫn chứa thông tin cá nhân.

### Chi tiết nghiệm thu 11D

- Chọn một cơ sở mẫu để bật bán kính 1, 2, 3, 5 hoặc 10 km. Khi chọn trường lần đầu, giao diện ưu tiên tin gần nhất. Có thể chuyển sang giá hoặc tin mới.
- Dùng cùng vị trí gần đúng cho hiển thị, tính khoảng cách và lọc. Khoảng cách đường thẳng có sai số do làm tròn tọa độ và không đại diện cho quãng đường di chuyển.
- Bán kính tính cả điểm trên biên. Tin thiếu tọa độ đứng cuối khi sắp theo khoảng cách và bị loại khi áp dụng bán kính.
- Sơ đồ nhóm các tin trùng vị trí gần đúng trên trang hiện tại. Bản đồ đường phố chỉ tải khi bấm mở trên trang chi tiết.

### Chi tiết nghiệm thu 11E

- Mỗi tài khoản đăng nhập chỉ lưu một lần cho mỗi tin đang hiển thị. Lưu lại hoặc bỏ lưu nhiều lần không tạo bản sao hay gây lỗi. Danh sách riêng xếp theo thời điểm lưu mới nhất.
- Khi tin ngừng hiển thị, danh sách vẫn cho bỏ lưu nhưng ẩn nội dung, giá và ảnh. Khi cùng tin được đăng lại, nội dung hiển thị trở lại nếu người dùng vẫn lưu tin.
- Admin phải nhập lý do khi khóa tin đang đăng và khi gỡ khóa. Lưu người thực hiện, thời điểm, lý do, trạng thái trước và sau trong nhật ký. Chủ trọ thấy lý do khóa và không thể tạo tin thay thế cho phòng đang bị khóa.
- Gỡ khóa không tự đăng lại. Nếu có hợp đồng mới đang thuê hoặc chờ nhận phòng được xác lập trong thời gian khóa, chuyển sang đã cho thuê. Nếu hết hạn, chuyển sang hết hạn. Trường hợp còn lại chuyển sang tạm dừng và giữ hạn cũ.

## Phase 12 · Lịch hẹn xem phòng

Product Owner đã duyệt toàn bộ phương án A. Trạng thái triển khai từng đợt được ghi trong [lộ trình](ROADMAP.md).

| Mã | Đợt | Quy tắc đã duyệt |
|---|---|---|
| BR43 | 12A | USER đăng nhập, email đã xác minh và có số điện thoại trong hồ sơ được đề xuất giờ xem tin còn hiển thị của chủ khác. Không yêu cầu OTP SMS. |
| BR44 | 12A | Mỗi lượt 30 phút, bắt đầu vào phút 00 hoặc 30. Lịch nằm trọn trong 07:00–21:00 giờ Việt Nam. Thời điểm bắt đầu cách lúc gửi từ 2 giờ đến 14 ngày, kể cả hai biên. |
| BR45 | 12A–B | Một người chỉ có một lịch đang chờ hoặc đã xác nhận trên mỗi tin. Yêu cầu chờ không giữ chỗ. Khi xác nhận phải kiểm tra cả hai người ở cả hai vai trò, kể cả khi gửi đồng thời. Cho phép hai lịch liền kề. Chủ trọ có thể xác nhận, từ chối hoặc đề xuất giờ khác. |
| BR46 | 12C | Hạn phản hồi là mốc sớm hơn giữa giờ bắt đầu và 24 giờ sau khi gửi. Tự động hết hạn bằng tác vụ định kỳ. |
| BR47 | 12C | Cả hai bên được đề xuất đổi giờ. Chỉ một đề xuất đang chờ. Giữ lịch đã xác nhận đến khi bên kia chấp thuận và khung giờ mới hợp lệ. Từ chối hoặc hết hạn không thay đổi lịch cũ. |
| BR48 | 12C–D | Trước giờ hẹn hai bên có thể hủy và phải nhập lý do. Sau giờ kết thúc chủ trọ ghi nhận đã xem hoặc không đến. Ghi nhật ký, chưa phạt tự động. |
| BR49 | 12D | Chỉ người đặt có lịch đã xác nhận được xem địa chỉ chính xác của lịch đó. Marketplace vẫn chỉ hiển thị vị trí gần đúng. |
| BR50 | 12E | Khi có hợp đồng mới, admin khóa hoặc chủ trọ đóng tin, tự hủy các lịch tương lai liên quan. Khi tạm dừng, không nhận yêu cầu mới và giữ lịch đã xác nhận. Khi tin hết hạn, giữ lịch đã xác nhận và cho hết hạn yêu cầu đang chờ. |
| BR51 | 12E | Thông báo trong ứng dụng và qua email khi tạo, xác nhận, đổi, từ chối và hủy lịch. Ứng dụng tải lại định kỳ. |

Trong 12A, yêu cầu quá hạn không cản lần đặt mới. Hệ thống chuyển yêu cầu cũ sang EXPIRED khi ghi nhận yêu cầu thay thế. Tác vụ xử lý đồng loạt thuộc 12C.

### Chi tiết nghiệm thu 12B

- Chủ trọ chỉ xem và phản hồi yêu cầu trên phòng của mình. Hiển thị số liên hệ trong mục chờ và đã xác nhận. Các yêu cầu quá hạn được phân loại ngay khi đọc.
- Chỉ xác nhận khi tin còn hiển thị và cả hai tài khoản hoạt động. Một yêu cầu đã xử lý, quá hạn hoặc thay đổi phiên bản không thể ghi đè. Ghi nhật ký trong cùng giao dịch.
- Khi hai lịch trùng nhau, chỉ một lịch có thể được xác nhận. Yêu cầu còn lại vẫn chờ phản hồi đến khi hết hạn hoặc bị từ chối. Sau khi bị từ chối, người đặt có thể gửi yêu cầu mới. Quy trình đề xuất thay đổi giờ thuộc 12C.

### Chi tiết nghiệm thu 12C

- Trong lúc chờ xác nhận, chỉ chủ trọ được đề xuất giờ thay thế. Khi khách đồng ý, lịch được xác nhận theo giờ mới. Từ chối hoặc rút đề xuất giữ nguyên yêu cầu ban đầu nếu còn hạn.
- Khi đã xác nhận, cả hai bên có thể đề xuất giờ khác theo BR44. Không giữ chỗ giờ mới. Kiểm tra trùng giờ cả khi đề xuất và khi chấp thuận. Chỉ bên nhận mới có quyền đồng ý hoặc từ chối. Chỉ bên gửi mới có quyền rút.
- Đề xuất hết hạn ở mốc đến trước giữa 24 giờ sau khi gửi, giờ cũ và giờ mới. Nếu lịch gốc đang chờ, hạn trả lời ban đầu cũng giới hạn thời gian phản hồi.
- Hủy lịch phải nhập lý do. Hủy cả đề xuất đang chờ trong cùng giao dịch. Hai bên xem được lý do. Lịch hủy không chiếm khung giờ.
- Người đặt quản lý lịch qua Lịch xem của tôi, kể cả khi tin tạm dừng. Lịch biểu, địa chỉ và ghi nhận kết quả thuộc 12D.

### Chi tiết nghiệm thu 12D

- Lịch tuần từ thứ Hai đến Chủ nhật gộp lịch đi xem và đón khách, gồm yêu cầu còn hạn, lịch đã xác nhận và kết quả. Đề xuất chưa được chấp thuận không thay giờ trên lịch tuần.
- Địa chỉ chỉ được trả riêng cho người đặt khi lịch còn ở trạng thái CONFIRMED và tin đang đăng, tạm dừng hoặc hết hạn. Khi đã ghi nhận kết quả, địa chỉ không còn khả dụng.
- Máy chủ kiểm tra giờ kết thúc và phiên bản lịch trước khi ghi nhận một kết quả duy nhất. Không tự động phạt khách vắng mặt.

### Chi tiết nghiệm thu 12E

- Bên còn lại nhận thông báo khi người dùng đặt, xác nhận, từ chối, hủy, đề xuất, rút hoặc trả lời đề xuất đổi giờ. Thông báo nêu vai trò và giờ Việt Nam, không chứa địa chỉ, số điện thoại hay nội dung tự nhập.
- Tin tạm dừng vẫn giữ lịch xác nhận. Hết hạn tin chỉ làm hết hạn yêu cầu đang chờ và đề xuất gắn với các yêu cầu này. Đăng lại không khôi phục yêu cầu quá hạn.
- Khi đóng hoặc khóa tin, hủy các lịch tương lai chưa hết hạn của tin. Khi xác lập hợp đồng mới, áp dụng cho toàn phòng kể cả tin cũ. Hủy luôn đề xuất còn chờ, ghi nhật ký và báo cả hai bên. Lịch xác nhận đã bắt đầu và lịch đã có kết quả được giữ nguyên.

## Phase 13 · Đánh giá xác thực

Đã duyệt phương án A ngày 20/12/2026. Trạng thái triển khai từng đợt nằm ở [lộ trình](ROADMAP.md).

| Mã | Đợt | Quy tắc đã duyệt |
|---|---|---|
| BR52 | 13A | Đủ 30 ngày cư trú xác nhận cộng dồn tại cùng khu. Gộp khoảng trùng khi chuyển phòng. Chủ trọ không tự đánh giá khu của mình. |
| BR53 | 13A | Đại diện và người ở ghép đều được tính khi hồ sơ liên kết đúng tài khoản và chính tài khoản đã xác nhận. Bỏ qua thành viên chưa xác nhận, đang tranh chấp, hợp đồng nháp, hủy hoặc chưa nhận phòng. Nợ tiền không tước quyền đánh giá. |
| BR54 | 13A–B | Mỗi người có một bản ghi tại mỗi khu kể cả sau khi gỡ. Các lần thuê tiếp theo không tạo thêm bản ghi. |
| BR55 | 13A–B | Được viết khi đang ở hoặc đến hết ngày thứ 180 sau khi chuyển đi nếu đủ ngày. |
| BR56 | 13B | Bắt buộc điểm tổng thể, chủ trọ, an ninh, minh bạch điện nước. Wi-Fi cho phép không áp dụng. Nhận xét tùy chọn. |
| BR57 | 13B | Từng điểm từ 1 đến 5 sao. Người thuê chấm điểm tổng thể độc lập. |
| BR58 | 13B–C | Có thể ẩn danh với công chúng và chủ trọ. Admin truy được tác giả. Không công khai phòng, hợp đồng hay dữ liệu cá nhân. Cảnh báo khả năng nhận diện từ nội dung. |
| BR59 | 13B | Cho sửa trong 30 ngày kể từ khi đăng, lưu lịch sử mỗi lần sửa. |
| BR60 | 13D | Gỡ mềm, giữ lịch sử. Khi khôi phục phải xét lại điều kiện và tôn trọng quyết định kiểm duyệt. |
| BR61 | 13D | Chủ trọ được phản hồi công khai một lần mỗi đánh giá và sửa có nhật ký. Chủ trọ không có quyền gỡ hay ẩn đánh giá. |
| BR62 | 13E | Mỗi tài khoản chỉ có một báo cáo đang xử lý trên mỗi đánh giá. Admin quyết định ẩn hoặc giữ. Số lượt báo cáo không tự động ẩn đánh giá. |
| BR63 | 13C | Hiển thị số đánh giá và trung bình từng tiêu chí từ các đánh giá công khai. Bỏ qua Wi-Fi không áp dụng khi tính trung bình Wi-Fi. Loại đánh giá ẩn, đã gỡ khỏi số liệu. |

### Cách tính ngày trong 13A

- Dùng ngày Việt Nam. Bắt đầu từ ngày muộn nhất giữa ngày nhận phòng thực tế, ngày thành viên vào ở và ngày xác nhận. Tính đến trước ngày kết thúc sớm nhất của thành viên hoặc hợp đồng, tối đa đến hết hôm qua.
- Ví dụ, nhận phòng ngày 01/01 và xác nhận ngày 05/01 thì đủ 30 ngày vào 04/02 nếu ở liên tục. Nếu trả phòng ngày 04/02, ngày trả không cộng vào số ngày ở.
- Không cộng thời gian giữa hai lần thuê. Nếu không còn ở tại khu, tính hạn theo lần rời khu gần nhất trong các khoảng hợp lệ.

### Chi tiết nghiệm thu 13B

- Chỉ tác giả sửa được bài đang công khai trong 30 × 24 giờ tính từ thời điểm đăng lần đầu. Lần sửa không gia hạn. Hạn 180 ngày sau khi rời khu áp dụng cho lần đăng đầu.
- Biểu mẫu mặc định hiện tên và Wi-Fi không áp dụng. Nhận xét chỉ có khoảng trắng được lưu như bỏ trống. Bản nghiệm thu giới hạn 2.000 ký tự.
- Nếu hai tab sửa cùng phiên bản, lần lưu sau báo xung đột. Hủy bản đang sửa và mở lại để đối chiếu phiên bản mới.

### Chi tiết nghiệm thu 13C

- Các tin cùng khu dùng chung điểm. Chỉ tính bài PUBLISHED chưa gỡ. Tính trên toàn bộ bài phù hợp, kể cả bài chỉ chấm sao. Hiển thị một chữ số thập phân. Điểm tổng thể độc lập với bốn mục còn lại.
- Nếu chưa có người chấm Wi-Fi, hiển thị “Chưa có điểm”. Nếu có, ghi rõ số lượt chấm riêng. Xếp nhận xét mới nhất trước, năm bài mỗi trang.
- Tên hiển thị là “Cư dân ẩn danh” hoặc phần cuối tên tài khoản. Chỉ hiện tháng và năm đăng. Bộ lọc che địa chỉ trùng địa chỉ đã lưu, số điện thoại và email thông dụng. Chi tiết nhận diện do người viết tự nêu vẫn có thể xuất hiện.
- Tin không còn được phép hiển thị thì đường dẫn đánh giá của tin đó trả 404. Các tin khác đang đăng trong cùng khu vẫn có thể hiển thị đánh giá.

### Chi tiết nghiệm thu 13D

- Chủ trọ chỉ được phản hồi bài công khai tại khu mình quản lý. Danh sách tôn trọng lựa chọn ẩn danh. Phản hồi tối đa 2.000 ký tự, không được để trống. Hệ thống lọc thông tin liên hệ và địa chỉ như nội dung công khai trước khi lưu. Mỗi lần sửa thay thế phản hồi cũ và ghi nhật ký.
- Tác giả có thể gỡ bài công khai cả khi đã hết hạn sửa. Gỡ bài đồng thời ẩn phản hồi và loại điểm khỏi trung bình. Bài, các phiên bản cũ và phản hồi vẫn được lưu.
- Chỉ cho khôi phục bài do chính tác giả gỡ, còn đủ điều kiện theo BR52–55 và không bị kiểm duyệt chặn. Phản hồi cũ hiển thị lại, ngày đăng và hạn sửa ban đầu giữ nguyên.

### Chi tiết nghiệm thu 13E

- Người dùng đăng nhập có thể báo cáo đánh giá đang công khai của người khác. Chọn một lý do và có thể nhập thêm mô tả tối đa 1.000 ký tự. Khi báo cáo cũ đã xử lý, người dùng có thể gửi báo cáo mới.
- Admin phải nhập lý do nội bộ. Giữ bài chỉ bác báo cáo đang xem và không khôi phục bài tác giả đã gỡ. Ẩn bài đóng tất cả báo cáo đang mở về bài đó, loại bài và phản hồi khỏi phần công khai, đồng thời loại điểm khỏi trung bình. Tác giả không thể tự khôi phục bài bị Admin ẩn.
- Thông báo trong ứng dụng không chứa danh tính người báo cáo hoặc lý do nội bộ. Trạng thái đã đọc chỉ thuộc tài khoản nhận thông báo. Không tự động xử phạt tài khoản.

## Phase 14 · Quyết định đã duyệt

| Mã | Đợt | Quy tắc |
|---|---|---|
| BR64 | 14A | Tập trung thông báo từng tài khoản. Lọc phân hệ, trạng thái đọc và mở trang nghiệp vụ. Dùng chung trạng thái với các hộp hiện có. |
| BR65 | 14B | Dashboard chủ trọ hiển thị doanh thu, công nợ, tỷ lệ lấp đầy, hợp đồng sắp hết hạn và bảo trì. |
| BR66 | 14C | Tách doanh thu, thực thu, công nợ và tiền cọc. Lọc theo khu, tháng và xuất Excel. |
| BR67 | 14C | Sửa sai bằng giao dịch đảo và điều chỉnh có lý do, giữ lịch sử. |
| BR68 | 14D | Chủ trọ xử lý hoặc chuyển trách nhiệm yêu cầu bảo trì còn mở trước khi quyết toán. |
| BR69 | 14E | Dashboard Admin tổng hợp người dùng, tin đăng, vi phạm và nhật ký. |
| BR70 | 14E | Dữ liệu mẫu riêng gồm chủ trọ, cư dân, phòng, hợp đồng, hóa đơn và đánh giá. |
| BR71 | 14F | [Kiểm thử xuyên suốt](MVP-CHECKLIST.md) từ tìm phòng đến trả phòng, phân quyền, thao tác đồng thời, thiết bị di động và hồi quy. |

### Chi tiết nghiệm thu 14A

- Gom thông báo đã phát sinh từ lịch hẹn, đánh giá, bảo trì và trả phòng hoặc quyết toán. Không tạo bản sao. Chuông hiện tổng chưa đọc, độc lập với bộ lọc. Mỗi trang tối đa 10 tin, mới nhất trước.
- Mở nghiệp vụ đánh dấu tin đã đọc. Có thể đánh dấu riêng từng tin hoặc các tin chưa đọc trên trang đang xem. Tin ngoài trang, ngoài bộ lọc hoặc đến sau lần tải không bị đánh dấu. Giữ thời điểm đọc đầu tiên.
- Xử lý khi trả phòng và thay đại diện được mô tả tại mục 14D.

### Chi tiết nghiệm thu 14B

- Tính ngày theo giờ Việt Nam. Doanh thu gồm hóa đơn định kỳ đã phát hành theo kỳ hóa đơn, trừ phần giảm từ quyết toán. Hiển thị kỳ hiện tại và năm kỳ trước, kể cả kỳ không phát sinh. Chỉ số này có thể gồm khoản chưa thu.
- Công nợ bao gồm mọi kỳ như trang Công nợ, kể cả khu đã lưu trữ. Báo chuyển tiền chờ xác nhận chưa làm giảm số còn phải thu.
- Tỷ lệ phòng đang ở bằng số phòng có hợp đồng ACTIVE chia cho số phòng chưa lưu trữ thuộc các khu chưa lưu trữ. Không có phòng thì hiển thị dấu gạch ngang. Phòng trống sẵn sàng cần trạng thái READY và khu ACTIVE. Hợp đồng tương lai chưa tính vào số phòng đang ở, cần kiểm tra lịch trước khi cho thuê.
- Xét hợp đồng ACTIVE đến hết ngày thứ 30 tính từ hôm nay. Ưu tiên ngày trả phòng đã xác nhận, sau đó mới dùng ngày hết hạn. Đếm riêng quá hạn và hiển thị tối đa năm hợp đồng gần nhất theo thứ tự ngày tăng dần, gồm cả quá hạn.
- Bảo trì tính OPEN, ACKNOWLEDGED, IN_PROGRESS và REOPENED. Hiển thị tối đa năm yêu cầu, ưu tiên khẩn cấp. Bộ lọc khu chỉ áp dụng tại trang tổng quan.

### Chi tiết nghiệm thu 14C

- Báo cáo theo tháng và khu (hoặc toàn bộ). Doanh thu và dư nợ lấy từ hóa đơn định kỳ đã phát hành của kỳ chọn, sau điều chỉnh và các thanh toán đến thời điểm xem. Số nợ có thể thay đổi khi thu ở tháng sau.
- Thực thu ròng theo ngày nhận tiền tại Việt Nam, trừ khoản hoàn trong tháng, bỏ qua bù cọc, phiếu đã đảo và bút toán đảo. Đảo ở tháng sau làm thay đổi thực thu tháng gốc. Từng phiếu vẫn hiện số tiền gốc, phần tính vào thực thu và lý do.
- Cọc tách thu, hoàn và khấu trừ theo ngày giao dịch. Loại cặp đã đảo và điều chuyển nội bộ. Các số này là biến động trong tháng, không phải số dư đang giữ.
- Trước ghi sổ, chỉ đảo toàn bộ một lần với phiếu thu trực tiếp cho một hóa đơn đã phát hành, chưa hoàn tiền. Giữ mã tham chiếu ngân hàng trên phiếu gốc. Khóa phiếu từ báo chuyển của cư dân và bù cọc. Bắt buộc lý do, ghi lịch sử, cho lập phiếu mới theo dư nợ. Đảo chỉ sửa sổ, không chuyển tiền.
- Sau ghi sổ, khóa đảo và giữ nguyên quyết toán. Thu bổ sung hoặc duyệt báo chuyển phải có lý do và không vượt dư nợ. Sau thanh lý, khóa thanh toán như trước.

### Chi tiết nghiệm thu 14D

- Khi bàn giao hoặc chuyển tiếp kỳ thuê, kiểm tra OPEN, ACKNOWLEDGED, IN_PROGRESS, REOPENED và chi phí PENDING_CONFIRMATION hoặc DISPUTED. Nếu chưa nhận trách nhiệm, chủ trọ phải xử lý trước khi tiếp tục. Kiểm tra lại khi lập quyết toán cho hồ sơ đã bàn giao trước đây.

- Chủ trọ có thể nhận toàn bộ trách nhiệm kèm lý do. Giữ tiến độ sửa chữa, ghi lịch sử, thông báo cho người báo và đại diện hiện tại. Khóa phân bổ lại cho người thuê kể cả khi mở lại yêu cầu. Không tự đóng yêu cầu khi trả phòng.
- Giữ các khoản đã xác nhận, đã lên hóa đơn hoặc đã trừ cọc. Nếu yêu cầu có khoản này được mở lại, phải hoàn thành sửa chữa trước khi bàn giao.
- Quyền xác nhận hoặc phản đối chi phí theo đại diện đang ở, đã xác nhận và còn liên kết đúng tài khoản. Dùng lịch thành viên của hợp đồng. Đại diện cũ mất quyền duyệt khi hết vai trò. Giữ người báo, quyền riêng tư của ảnh và mô tả, người đã xác nhận và lịch sử.

### Chi tiết nghiệm thu 14E

- Chỉ ADMIN được xem Tổng quan quản trị. Tài khoản gồm USER và ADMIN chưa xóa, chia theo trạng thái. Tin đăng còn hạn tính PUBLISHED có thời hạn sau lúc xem. Tin BLOCKED đếm riêng theo màn hình Tin đăng.
- Đếm theo từng báo cáo đánh giá. Tổng cần xử lý gồm PENDING và INVESTIGATING. Hiển thị RESOLVED và DISMISSED riêng. Một đánh giá có thể có nhiều báo cáo.
- Nhật ký hiển thị năm thao tác quản trị gần nhất và tổng số theo cùng phạm vi với tab Nhật ký, bao gồm quyết định giữ và ẩn đánh giá. Tổng quan chỉ hiển thị loại thao tác và thời điểm.
- Dữ liệu mẫu được khởi tạo một lần trong cụm PostgreSQL riêng. Giữ thay đổi qua các lần khởi động. Không sao chép tài khoản hoặc dữ liệu từ môi trường thông thường.
