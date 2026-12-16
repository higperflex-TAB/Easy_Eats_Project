import { supabase } from '../lib/supabase';
import type { RegionCode } from '../config/regions';

export type CustomerAddress = {
  id: string;
  label: string;
  address: string;
  landmark: string | null;
  latitude: number | null;
  longitude: number | null;
  isDefault: boolean;
  regionCode: RegionCode;
};

type AddressRow = {
  id: string;
  label: string;
  address: string;
  landmark: string | null;
  latitude: number | null;
  longitude: number | null;
  is_default: boolean;
  region_code: RegionCode;
};

function requireClient() {
  if (!supabase) {
    throw new Error('Saved addresses need Supabase configuration.');
  }
  return supabase;
}

function mapAddress(row: AddressRow): CustomerAddress {
  return {
    id: row.id,
    label: row.label,
    address: row.address,
    landmark: row.landmark,
    latitude: row.latitude,
    longitude: row.longitude,
    isDefault: row.is_default,
    regionCode: row.region_code,
  };
}

export async function fetchCustomerAddresses(
  regionCode: RegionCode,
): Promise<CustomerAddress[]> {
  const client = requireClient();
  const { data, error } = await client.rpc('get_customer_addresses', {
    p_region_code: regionCode,
  });

  if (error) throw error;
  return ((data ?? []) as unknown as AddressRow[]).map(mapAddress);
}

export async function saveCustomerAddress(input: {
  id?: string;
  label: string;
  address: string;
  landmark?: string;
  latitude?: number;
  longitude?: number;
  isDefault?: boolean;
  regionCode: RegionCode;
}): Promise<CustomerAddress> {
  const client = requireClient();
  const { data, error } = await client.rpc('save_customer_address', {
    p_address_id: input.id ?? null,
    p_region_code: input.regionCode,
    p_label: input.label,
    p_address: input.address,
    p_landmark: input.landmark ?? null,
    p_latitude: input.latitude ?? null,
    p_longitude: input.longitude ?? null,
    p_is_default: input.isDefault ?? false,
  });

  if (error) throw error;
  return mapAddress(data as AddressRow);
}

export async function deleteCustomerAddress(
  addressId: string,
  regionCode: RegionCode,
): Promise<void> {
  const client = requireClient();
  const { error } = await client.rpc('delete_customer_address', {
    p_address_id: addressId,
    p_region_code: regionCode,
  });
  if (error) throw error;
}
