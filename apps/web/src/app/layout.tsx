import "./globals.css";
import Providers from "./providers";
export const metadata = { title: "Nhà thuê · Môi trường phát triển" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
