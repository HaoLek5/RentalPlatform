import { z } from "zod";
import { optionGroups, optionState } from "./admin";
export const assetVersion = z.strictObject({ updatedAt: z.iso.datetime() });
const effect = z.enum(["INCLUDE", "EXCLUDE"]);
export const optionsChange = assetVersion
  .extend({
    propertyUpdatedAt: z.iso.datetime(),
    add: z.array(z.strictObject({ id: z.uuid(), effect })).default([]),
    remove: z.array(z.uuid()).default([]),
  })
  .refine(({ add, remove }) => {
    const ids = [...add.map((a) => a.id), ...remove];
    return ids.length > 0 && new Set(ids).size === ids.length;
  });
export const optionsView = assetVersion.extend({
  propertyUpdatedAt: z.iso.datetime(),
  items: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      group: optionGroups,
      state: optionState,
      description: z.string().nullable(),
      inherited: z.boolean(),
      local: effect.nullable(),
      effective: z.boolean(),
      canExclude: z.boolean(),
    }),
  ),
});
export const gallery = assetVersion.extend({
  items: z.array(
    z.object({
      id: z.uuid(),
      isCover: z.boolean(),
      width: z.number().nullable(),
      height: z.number().nullable(),
    }),
  ),
});
export const galleryEdit = assetVersion
  .extend({ ids: z.array(z.uuid()).min(1), coverId: z.uuid() })
  .refine(
    (v) => new Set(v.ids).size === v.ids.length && v.ids.includes(v.coverId),
  );
export const imageLimit = 10 * 1024 * 1024;
export type OptionsChange = z.infer<typeof optionsChange>;
export type OptionsView = z.infer<typeof optionsView>;
export type Gallery = z.infer<typeof gallery>;
export type GalleryEdit = z.infer<typeof galleryEdit>;
