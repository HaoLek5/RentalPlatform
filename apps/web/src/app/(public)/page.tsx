import { Suspense } from "react";
import Market from "./market";
export const metadata = { title: "Tìm phòng và nhà cho thuê" };
export default function Home() {
  return (
    <Suspense fallback={<p>Đang tìm phòng…</p>}>
      <Market />
    </Suspense>
  );
}
