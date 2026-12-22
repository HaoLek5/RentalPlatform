import Link from "next/link";
import {
  House,
  ArrowUpRight,
  CalendarDays,
  ReceiptText,
  Wrench,
} from "lucide-react";
export const metadata = { title: "Nhà thuê · Quản lý nhà trọ" };
export default function Home() {
  return (
    <main className="min-h-screen bg-[#f7f7ef] text-emerald-950">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-6">
        <Link href="/" className="flex gap-2 text-xl font-bold">
          <House /> Nhà thuê
        </Link>
        <Link
          className="rounded-full border border-emerald-900 px-5 py-2 font-semibold"
          href="/login"
        >
          Đăng nhập
        </Link>
      </header>
      <section className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-12 lg:grid-cols-2 lg:py-24">
        <div>
          <p className="mb-6 text-sm font-bold uppercase tracking-widest text-emerald-700">
            Quản lý nhà trọ
          </p>
          <h1 className="text-5xl font-semibold leading-tight tracking-tight sm:text-6xl">
            Nắm rõ từng phòng, <br />
            từng khoản thu.
          </h1>
          <p className="my-7 max-w-md text-lg leading-8 text-stone-700">
            Theo dõi hợp đồng, chốt điện nước và gửi hóa đơn VietQR. Khi có
            phòng trống, gửi liên kết riêng để khách đặt lịch xem.
          </p>
          <div className="flex flex-wrap items-center gap-6">
            <Link
              href="/register"
              className="flex items-center gap-3 rounded-full bg-emerald-900 px-6 py-4 font-semibold text-white"
            >
              Tạo tài khoản <ArrowUpRight size={18} />
            </Link>
            <Link
              href="/account"
              className="font-semibold underline underline-offset-4"
            >
              Vào tài khoản
            </Link>
            <Link href="/tra-lich" className="underline underline-offset-4">
              Tra lịch xem phòng
            </Link>
          </div>
        </div>
        <div className="rounded-[2rem] bg-emerald-950 p-6 text-white shadow-xl sm:p-10">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold">Nhà An Bình</h2>
            <span className="text-sm text-emerald-200">Dữ liệu minh họa</span>
          </div>
          <div className="my-7 rounded-2xl bg-lime-200 p-6 text-emerald-950">
            <p>Tiền phòng đã thu</p>
            <strong className="my-2 block text-3xl">36.000.000 đ</strong>
            <div className="my-4 h-2 rounded-full bg-white">
              <div className="h-full w-3/4 rounded-full bg-emerald-900" />
            </div>
            12 / 16 phòng đã thanh toán
          </div>
          {(
            [
              [CalendarDays, "Xem phòng 203", "09:30"],
              [ReceiptText, "Chốt điện nước", "4 phòng"],
              [Wrench, "Sửa vòi nước", "Phòng 102"],
            ] as const
          ).map(([Icon, title, note]) => (
            <div
              key={title}
              className="flex items-center gap-3 border-t border-white/20 py-4 text-sm"
            >
              <Icon size={19} />
              {title}
              <span className="ml-auto text-emerald-200">{note}</span>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
