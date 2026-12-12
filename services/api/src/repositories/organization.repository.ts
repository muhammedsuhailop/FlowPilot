import { OrganizationModel, type OrganizationDocument } from "../models/organization.model.js";
import { toTenantId, type TenantId } from "../db/tenancy.js";

export interface CreateOrganizationInput {
  name: string;
  slug: string;
}

/** Creates a tenant. The returned tenantId is trusted: it comes from the server-created _id. */
export async function createOrganization(
  input: CreateOrganizationInput,
): Promise<{ organization: OrganizationDocument; tenantId: TenantId }> {
  const organization = await OrganizationModel.create({ name: input.name, slug: input.slug });
  return { organization, tenantId: toTenantId(organization._id) };
}

export function findOrganization(tenantId: TenantId): Promise<OrganizationDocument | null> {
  return OrganizationModel.findById(tenantId).exec();
}
