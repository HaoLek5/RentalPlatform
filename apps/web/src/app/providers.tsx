"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SessionSync } from "@/components/session-sync";
import { useState } from "react";
export default function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={client}>
      <SessionSync />
      {children}
    </QueryClientProvider>
  );
}
