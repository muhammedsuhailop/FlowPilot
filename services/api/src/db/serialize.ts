/**
 * Shared toJSON options: expose `id` instead of `_id`, drop `__v`, and strip any fields that
 * must never leave the API (e.g. password hashes), even if a handler forgets to pick fields.
 */
export function publicJson(omit: readonly string[] = []) {
  return {
    versionKey: false,
    // `ret: object` accepts every model's raw shape; the body works on a plain copy.
    transform(_doc: unknown, ret: object): Record<string, unknown> {
      const { _id, ...rest } = ret as Record<string, unknown>;
      for (const key of omit) delete rest[key];
      return { id: String(_id), ...rest };
    },
  };
}
