import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  bankAction,
  bankNames,
  bankSettings,
  type BankAction,
} from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { field, secondary } from "../properties/labels";
import { Button } from "@/components/ui/button";

export function useBank(owner: string, property: string) {
  const key = ["banks", owner, property],
    url = "/properties/" + property + "/banks";
  const client = useQueryClient();
  const settings = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) =>
      bankSettings.parse(await authenticated(url, { signal })),
    retry: false,
    gcTime: 0,
  });
  const update = useMutation({
    mutationFn: async (input: BankAction) =>
      authenticated(url, { method: "POST", data: input }),
    onSuccess: () => client.invalidateQueries({ queryKey: key }),
  });
  const current = settings.data?.accounts.find(
    (a) =>
      a.isActive &&
      (settings.data?.propertyBankId
        ? a.id === settings.data.propertyBankId
        : a.isDefault),
  );
  return { settings, update, current };
}
export function BankPanel({ bank }: { bank: ReturnType<typeof useBank> }) {
  const { settings, update, current } = bank;
  const data = settings.data;
  if (!data)
    return (
      <p role="status">
        {settings.error ? errorText(settings.error) : "Đang tải ngân hàng…"}
      </p>
    );
  return (
    <details className="min-w-0 rounded-2xl border bg-white p-5">
      <summary className="cursor-pointer font-semibold">
        Nhận tiền ·{" "}
        {current
          ? current.bankName + " · " + current.accountNumber
          : "Chưa chọn tài khoản"}
      </summary>
      <fieldset disabled={update.isPending} className="mt-4 grid min-w-0 gap-4">
        <label>
          Tài khoản của khu này
          <select
            name="propertyBank"
            className={field}
            value={data.propertyBankId ?? ""}
            onChange={(e) =>
              update.mutate({ action: "PROPERTY", id: e.target.value || null })
            }
          >
            <option value="">Dùng mặc định của chủ trọ</option>
            {data.accounts
              .filter((a) => a.isActive)
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.bankName} · {a.accountNumber}
                </option>
              ))}
          </select>
        </label>
        <p className="text-stone-600">
          Tài khoản đầu tiên được đặt làm mặc định. Thay đổi áp dụng cho các lần
          phát hành sau. Hãy kiểm tra tên và số tài khoản trước khi lưu.
        </p>
        {data.accounts.map((a) => (
          <div
            className="flex flex-wrap items-center justify-between gap-3 border-t pt-3"
            key={a.id}
          >
            <p className="break-all">
              {a.bankName} · {a.accountNumber} · {a.accountHolder}{" "}
              {a.isDefault ? " · Mặc định" : !a.isActive ? " · Đã tắt" : ""}
            </p>
            <div className="flex flex-wrap gap-3">
              {a.isActive && !a.isDefault && (
                <button
                  className={secondary}
                  onClick={() => update.mutate({ action: "DEFAULT", id: a.id })}
                >
                  Đặt mặc định
                </button>
              )}
              <button
                className="underline"
                onClick={() => {
                  if (
                    !a.isActive ||
                    window.confirm(
                      "Tắt " +
                        a.accountNumber +
                        " cho mọi khu và gỡ lựa chọn riêng của các khu đang dùng tài khoản này?",
                    )
                  )
                    update.mutate({
                      action: a.isActive ? "DISABLE" : "ENABLE",
                      id: a.id,
                    });
                }}
              >
                {a.isActive ? "Tắt" : "Bật lại"}
              </button>
            </div>
          </div>
        ))}
        <form
          className="grid min-w-0 gap-3 border-t pt-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const result = bankAction.safeParse({
              action: "ADD",
              ...Object.fromEntries(new FormData(form)),
            });
            if (!result.success) {
              window.alert(result.error.issues[0]?.message);
              return;
            }
            update.mutate(result.data, { onSuccess: () => form.reset() });
          }}
        >
          <label className="min-w-0">
            Ngân hàng
            <select required className={field} name="bankBin" defaultValue="">
              <option value="">Chọn ngân hàng</option>
              {Object.entries(bankNames)
                .sort((a, b) => a[1].localeCompare(b[1]))
                .map(([bin, name]) => (
                  <option key={bin} value={bin}>
                    {name} · {bin}
                  </option>
                ))}
            </select>
          </label>
          <label className="min-w-0">
            Số tài khoản
            <input
              required
              className={field}
              name="accountNumber"
              inputMode="numeric"
              pattern="[0-9]{1,19}"
              maxLength={19}
            />
          </label>
          <label className="min-w-0">
            Tên chủ tài khoản
            <input
              required
              className={field}
              name="accountHolder"
              maxLength={100}
            />
          </label>
          <Button className="self-end">Thêm tài khoản</Button>
        </form>
      </fieldset>
      {update.error && <p role="alert">{errorText(update.error)}</p>}
    </details>
  );
}
