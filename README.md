# Nhà thuê · Phase 3

Monorepo nền tảng cho hệ thống cho thuê. Trang chủ hiện là màn hình kiểm tra kết nối dành cho lập trình viên. Chưa có luồng đăng nhập, phân quyền hay nghiệp vụ cho thuê. Ba nhóm route ngoài public mới là thư mục dự phòng.

## Chạy cục bộ

Dùng Node.js 22.23.4 và pnpm 10.34.10 (phiên bản đã thử). Chạy các lệnh từ thư mục chứa pnpm-workspace.yaml.

1. Chạy `pnpm install --frozen-lockfile`. Nếu pnpm hệ thống khác phiên bản và không tự chuyển được, dùng `npx --yes pnpm@10.34.10` thay cho `pnpm`.
2. Tạo bản sao .env.example thành .env tại packages/database và apps/api. Điền cùng DATABASE_URL của **database PostgreSQL phát triển riêng, trống**. Có thể dùng biến môi trường của terminal thay cho hai file. Không đưa mật khẩu vào git. Web mặc định dùng http://localhost:3001/api, có thể đổi qua apps/web/.env.local trước khi build.
3. Đảm bảo PostgreSQL có btree_gist và tài khoản migration được phép tạo extension này. Kiểm tra URL đích, sau đó chạy `pnpm db:deploy` để áp dụng 001_initial và 002_invariants. Đã thử trên PostgreSQL 19 cục bộ. Không dùng db push thay thế vì sẽ thiếu ràng buộc SQL.
4. Chạy `pnpm build:local` rồi `pnpm typecheck:local`. Dùng `pnpm dev:local` để khởi động hai ứng dụng. Dừng bằng Ctrl+C. Có thể chạy riêng `pnpm --filter @rent/api start` và `pnpm --filter @rent/web start` trong hai terminal sau build.
5. Mở http://localhost:3000 và http://localhost:3001/api/docs. Endpoint /api/health kiểm tra tiến trình API. /api/health/ready đọc thử bảng User. Nếu chưa cấu hình PostgreSQL thì chỉ endpoint thứ hai và chỉ báo database báo lỗi.

## Kiểm thử

Sau khi build, đặt TEST_DATABASE_URL trong terminal trỏ đến database thử nghiệm đã áp dụng cả hai migration rồi chạy `pnpm test`. Ba kiểm thử dùng transaction rollback. Khi thiếu biến này, các ca database được đánh dấu bỏ qua. Không sử dụng database sản xuất.

## Workspace

- apps/api — NestJS, Swagger, ValidationPipe, exception filter, CORS cho web local. Passport và JWT đã khai báo dependency, chưa có auth guard.
- apps/web — Next App Router, Tailwind CSS, cấu hình shadcn/ui, Button cục bộ, Axios, TanStack Query. Các thư mục (landlord), (tenant), (admin) chưa có trang.
- packages/shared — hợp đồng health, kiểu lỗi, vai trò, chế độ và hai tọa độ trường minh họa chưa xác minh.
- packages/database — schema Phase 2, Prisma Client 6.19.0, 42 model, 48 enum và migration PostgreSQL. Sau khi sửa schema chạy pnpm db:generate.
- scripts/sync.mjs — chép output hai package nội bộ vào node_modules/@rent sau build do Windows hạn chế tạo liên kết. Chạy lại build khi sửa thư viện. Giữ node-linker=hoisted và injectWorkspacePackages trong cấu hình này.

Trên máy cho phép Turborepo có thể dùng `pnpm build`, `pnpm typecheck`, `pnpm dev`. Windows Application Control trên máy kiểm thử chặn turbo.exe nên các lệnh đã xác minh dùng pnpm trực tiếp với hậu tố :local cho build và typecheck. Không cần thay đổi chính sách máy.

## Giới hạn

002_invariants thêm 12 unique index có điều kiện, ràng buộc CHECK và 7 exclusion constraint. Không thể suy ra toàn bộ quy tắc nghiệp vụ từ migration. Kiểm tra chéo chủ sở hữu, sức chứa theo ngày, khóa tài chính sau phát hành, tính tiền, chống phân bổ vượt dư nợ, kiểm tra chéo hai vai trò hẹn và quyền đánh giá cần làm ở các phase tiếp theo. Xem docs/phase-2.md để đối chiếu yêu cầu trước khi viết service. Chưa có seed, tài khoản mặc định hay dữ liệu người dùng.

