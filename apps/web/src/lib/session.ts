"use client";
import axios, { type AxiosRequestConfig } from "axios";
import { loginResult, type LoginResult, type ApiError } from "@rent/shared";

export const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api",
  withCredentials: true,
  timeout: 12000,
  headers: { "X-Rental-Client": "web" },
});

let session: LoginResult | null = null;
let pending: Promise<LoginResult> | null = null;
let generation = 0;
export const syncEvent = "rental:session";
let channel: BroadcastChannel | undefined;
export function tabChannel() {
  if (typeof BroadcastChannel === "undefined") return;
  return (channel ??= new BroadcastChannel(syncEvent));
}
export function announce(message: "logout" | "login" | "profile") {
  tabChannel()?.postMessage(message);
}
export function forget() {
  generation++;
  pending = null;
  session = null;
  try {
    localStorage.removeItem("rental:signed-in");
  } catch {}
}
export function accept(data: unknown) {
  const parsed = loginResult.parse(data);
  forget();
  session = parsed;
  try {
    localStorage.setItem("rental:signed-in", "1");
  } catch {}
  announce("login");
  return parsed.user;
}

// Cookies are shared across tabs. Serialize writes, including login and logout.
export async function exclusive<T>(operation: () => Promise<T>): Promise<T> {
  return navigator.locks
    ? await navigator.locks.request("rental-auth", operation)
    : operation();
}
// This flag only avoids unnecessary anonymous requests. The API verifies every session.
export function mayHaveSession() {
  if (session) return true;
  try {
    return localStorage.getItem("rental:signed-in") === "1";
  } catch {
    return false;
  }
}
export class SessionExpired extends Error {}
function expired(): never {
  forget();
  window.dispatchEvent(new Event(syncEvent));
  throw new SessionExpired("Vui lòng đăng nhập lại.");
}
function renew() {
  if (pending) return pending;
  const epoch = generation;
  const oldId = session?.user.id;
  const task = exclusive(async () => {
    if (epoch !== generation) throw new Error("Phiên đã thay đổi.");
    const response = await api.post("/auth/refresh", {});
    const next = loginResult.parse(response.data.data);
    if (epoch !== generation) throw new Error("Phiên đã thay đổi.");
    if (oldId && oldId !== next.user.id) return expired();
    session = next;
    return next;
  })
    .catch((err) => {
      if (
        epoch === generation &&
        axios.isAxiosError(err) &&
        err.response?.status === 401
      )
        return expired();
      throw err;
    })
    .finally(() => {
      if (pending === task) pending = null;
    });
  pending = task;
  return task;
}

export async function authenticated(
  url: string,
  config: AxiosRequestConfig = {},
) {
  const epoch = generation;
  const initial = session ?? (await renew());
  const send = async (current: LoginResult) => {
    if (epoch !== generation) throw new Error("Phiên đã thay đổi.");
    const response = await api.request({
      ...config,
      url,
      headers: { Authorization: "Bearer " + current.accessToken },
    });
    if (epoch !== generation) throw new Error("Phiên đã thay đổi.");
    return config.responseType === "blob" ? response.data : response.data?.data;
  };
  try {
    return await send(initial);
  } catch (err) {
    if (
      epoch !== generation ||
      !axios.isAxiosError<ApiError>(err) ||
      err.response?.status !== 401
    )
      throw err;
    if (err.response.data instanceof Blob) {
      err.response.data = JSON.parse(await err.response.data.text());
    }
    if (err.response.data?.error?.reason !== "ACCESS_EXPIRED") return expired();
    const next = session && session !== initial ? session : await renew();
    try {
      return await send(next);
    } catch (retryError) {
      if (
        epoch === generation &&
        axios.isAxiosError(retryError) &&
        retryError.response?.status === 401
      )
        return expired();
      throw retryError;
    }
  }
}
export function errorText(err: unknown) {
  const detail = axios.isAxiosError<ApiError>(err)
    ? err.response?.data?.error
    : undefined;
  return typeof detail?.message === "string"
    ? detail.message
    : "Không thể kết nối. Vui lòng thử lại.";
}
