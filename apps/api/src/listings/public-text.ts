export function publicText(value: string, address: string) {
  const text =
    address.trim().length >= 4
      ? value.replaceAll(
          new RegExp(
            address.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
            "gi",
          ),
          "[ẩn địa chỉ]",
        )
      : value;
  return text.replace(/(?:\+?84|0)(?:[ .()-]*\d){9,10}/g, "[ẩn liên hệ]");
}
