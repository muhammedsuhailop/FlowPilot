import { Types, type Aggregate, type Query, type Schema } from "mongoose";

/**
 * A tenant id that came from a trusted source (the verified auth context or a freshly created
 * organization). The brand stops raw request input being passed where a tenant scope is required.
 */
export type TenantId = Types.ObjectId & { readonly __brand: "TenantId" };

/** Only call with ids from verified auth context or server-created organizations. */
export function toTenantId(id: Types.ObjectId): TenantId {
  return id as TenantId;
}

export class TenantScopeError extends Error {
  constructor(operation: string, reason: string) {
    super(`Tenant scope violation in ${operation}: ${reason}`);
    this.name = "TenantScopeError";
  }
}

/** Schema fields every tenant-owned collection must spread into its definition. */
export const tenantOwnedFields = {
  tenantId: {
    type: Types.ObjectId,
    ref: "Organization",
    required: true,
    immutable: true,
    index: true,
  },
} as const;

/** Query option that deliberately bypasses the guard. Grep for it during reviews. */
export const SKIP_TENANT_SCOPE = { skipTenantScope: true } as const;

const OBJECT_ID_HEX = /^[0-9a-fA-F]{24}$/;

function isConcreteTenantId(value: unknown): boolean {
  if (value instanceof Types.ObjectId) return true;
  return typeof value === "string" && OBJECT_ID_HEX.test(value);
}

function assertFilterScoped(operation: string, filter: Record<string, unknown> | undefined): void {
  if (!filter || !Object.prototype.hasOwnProperty.call(filter, "tenantId")) {
    throw new TenantScopeError(operation, "filter must include tenantId");
  }
  if (!isConcreteTenantId(filter.tenantId)) {
    throw new TenantScopeError(operation, "tenantId must be a single concrete id, not an operator");
  }
}

function assertUpdateKeepsTenant(operation: string, update: unknown): void {
  if (!update || typeof update !== "object") return;
  if (Array.isArray(update)) {
    // Aggregation-pipeline updates can rewrite any field; disallow them on tenant-owned data.
    throw new TenantScopeError(operation, "pipeline updates are not allowed");
  }
  const doc = update as Record<string, unknown>;
  for (const [key, value] of Object.entries(doc)) {
    if (key === "tenantId") throw new TenantScopeError(operation, "tenantId cannot be updated");
    if (key.startsWith("$") && value && typeof value === "object") {
      if (Object.prototype.hasOwnProperty.call(value, "tenantId")) {
        throw new TenantScopeError(operation, "tenantId cannot be updated");
      }
    }
  }
}

function assertReplacementKeepsTenant(
  operation: string,
  filter: Record<string, unknown> | undefined,
  replacement: unknown,
): void {
  const replacementTenant = (replacement as Record<string, unknown> | null)?.tenantId;
  if (!isConcreteTenantId(replacementTenant)) {
    throw new TenantScopeError(operation, "replacement must include tenantId");
  }
  if (String(replacementTenant) !== String(filter?.tenantId)) {
    throw new TenantScopeError(operation, "replacement tenantId must match the filter");
  }
}

const FILTERED_QUERY_OPS = [
  "find",
  "findOne",
  "countDocuments",
  "distinct",
  "deleteOne",
  "deleteMany",
  "updateOne",
  "updateMany",
  "findOneAndUpdate",
  "findOneAndDelete",
  "replaceOne",
  "findOneAndReplace",
] as const;

const UPDATE_OPS = new Set(["updateOne", "updateMany", "findOneAndUpdate"]);
const REPLACE_OPS = new Set(["replaceOne", "findOneAndReplace"]);

/**
 * Enforces tenant isolation at the data layer for a tenant-owned schema: every read, write and
 * aggregate must be scoped to exactly one tenant, and tenantId can never change after insert.
 * Raw driver access (Model.collection.*) bypasses Mongoose and must not be used for tenant data.
 */
export function tenantScopePlugin(schema: Schema): void {
  if (!schema.path("tenantId")) {
    throw new Error("tenantScopePlugin requires a tenantId path; spread tenantOwnedFields");
  }

  schema.pre(
    [...FILTERED_QUERY_OPS],
    { document: false, query: true },
    function (this: Query<unknown, unknown>) {
      if (this.getOptions().skipTenantScope === true) return;
      // `op` is set on every Mongoose query at runtime but is not part of the public typings.
      const op = (this as unknown as { op?: string }).op ?? "query";
      const filter = this.getFilter() as Record<string, unknown>;
      assertFilterScoped(op, filter);
      if (UPDATE_OPS.has(op)) assertUpdateKeepsTenant(op, this.getUpdate());
      if (REPLACE_OPS.has(op)) assertReplacementKeepsTenant(op, filter, this.getUpdate());
    },
  );

  // Cannot be scoped: it counts the whole collection by definition.
  schema.pre("estimatedDocumentCount", function (this: Query<unknown, unknown>) {
    if (this.getOptions().skipTenantScope === true) return;
    throw new TenantScopeError("estimatedDocumentCount", "use countDocuments with a tenantId");
  });

  schema.pre("aggregate", function (this: Aggregate<unknown>) {
    if ((this.options as Record<string, unknown>).skipTenantScope === true) return;
    const first = this.pipeline()[0] as Record<string, unknown> | undefined;
    assertFilterScoped("aggregate", first?.$match as Record<string, unknown> | undefined);
  });

  // insertMany with { lean: true } skips schema validation, so check tenantId explicitly.
  schema.pre("insertMany", function (_docs: unknown) {
    const docs = Array.isArray(_docs) ? _docs : [_docs];
    for (const doc of docs) {
      const tenantId = (doc as Record<string, unknown> | null)?.tenantId;
      if (!isConcreteTenantId(tenantId)) {
        throw new TenantScopeError("insertMany", "every document must include tenantId");
      }
    }
  });

  schema.pre("bulkWrite", function (ops) {
    for (const op of ops) {
      const [kind, spec] = Object.entries(op)[0] as [string, Record<string, unknown>];
      if (kind === "insertOne") {
        if (!isConcreteTenantId((spec.document as Record<string, unknown>)?.tenantId)) {
          throw new TenantScopeError("bulkWrite.insertOne", "document must include tenantId");
        }
        continue;
      }
      const filter = spec.filter as Record<string, unknown> | undefined;
      assertFilterScoped(`bulkWrite.${kind}`, filter);
      if (kind === "updateOne" || kind === "updateMany") {
        assertUpdateKeepsTenant(`bulkWrite.${kind}`, spec.update);
      }
      if (kind === "replaceOne") {
        assertReplacementKeepsTenant("bulkWrite.replaceOne", filter, spec.replacement);
      }
    }
  });
}
