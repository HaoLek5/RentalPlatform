// Source details and attribution in docs/locations.md.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";

const directory = process.argv[2];
if (!directory)
  throw new Error("Supply the directory containing tinh.json and xa.json");
const read = (file) => JSON.parse(readFileSync(join(directory, file), "utf8"));
const provinces = read("tinh.json"),
  wards = read("xa.json");
assert.equal(provinces.ngay, wards.ngay);
assert.equal(provinces.du_lieu_den, wards.du_lieu_den);
assert.equal(provinces.dong.length, 34);
assert.equal(wards.dong.length, 3321);
const codes = new Set();
const regions = {};
for (const p of provinces.dong) {
  assert.match(p.ma_tinh, /^\d{2}$/);
  assert.ok(!regions[p.ma_tinh] && p.ten_day_du);
  const items = {};
  for (const w of wards.dong.filter((w) => w.ma_tinh === p.ma_tinh)) {
    assert.match(w.ma_xa, /^\d{5}$/);
    assert.ok(!codes.has(w.ma_xa) && w.ten);
    codes.add(w.ma_xa);
    items[w.ma_xa] = w.ten;
  }
  assert.equal(Object.keys(items).length, p.so_don_vi_cap_xa);
  regions[p.ma_tinh] = { name: p.ten_day_du, wards: items };
}
assert.equal(codes.size, wards.dong.length);
writeFileSync(
  new URL("../src/properties/locations.json", import.meta.url),
  JSON.stringify(
    {
      version: provinces.ngay,
      through: provinces.du_lieu_den,
      source: provinces.nguon,
      license: provinces.giay_phep,
      regions,
    },
    null,
    2,
  ) + "\n",
);
console.log(provinces.ngay, Object.keys(regions).length, codes.size);
