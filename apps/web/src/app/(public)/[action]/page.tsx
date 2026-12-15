import { notFound } from "next/navigation";
import Account from "@/components/account";
const actions = [
  "login",
  "register",
  "verify-email",
  "resend-verification",
  "forgot-password",
  "reset-password",
] as const;
export function generateStaticParams() {
  return actions.map((action) => ({ action }));
}
export const dynamicParams = false;
export default async function Page({
  params,
}: {
  params: Promise<{ action: string }>;
}) {
  const { action } = await params;
  const match = actions.find((item) => item === action);
  if (!match) notFound();
  return <Account key={match} action={match} />;
}
