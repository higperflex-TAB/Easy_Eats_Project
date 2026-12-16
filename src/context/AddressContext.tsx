import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { activeRegionCode } from '../config/regions';
import {
  deleteCustomerAddress,
  fetchCustomerAddresses,
  saveCustomerAddress,
} from '../data/addressRepository';
import type { CustomerAddress } from '../data/addressRepository';
import { useCustomer } from './CustomerContext';

type AddressContextValue = {
  addresses: CustomerAddress[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  save: (input: {
    id?: string;
    label: string;
    address: string;
    landmark?: string;
    latitude?: number;
    longitude?: number;
    isDefault?: boolean;
  }) => Promise<CustomerAddress>;
  remove: (addressId: string) => Promise<void>;
};

const AddressContext = createContext<AddressContextValue | null>(null);

export function AddressProvider({ children }: PropsWithChildren) {
  const { session } = useCustomer();
  const [addresses, setAddresses] = useState<CustomerAddress[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const userId = session?.user.id;

  const refresh = useCallback(async () => {
    if (!userId) {
      setAddresses([]);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      setAddresses(await fetchCustomerAddresses(activeRegionCode));
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : 'Could not load saved addresses.',
      );
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (userId) {
        void refresh();
      } else {
        setAddresses([]);
        setError(null);
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [refresh, userId]);

  const save = useCallback(
    async (input: {
      id?: string;
      label: string;
      address: string;
      landmark?: string;
      latitude?: number;
      longitude?: number;
      isDefault?: boolean;
    }) => {
      const saved = await saveCustomerAddress({
        ...input,
        regionCode: activeRegionCode,
      });
      await refresh();
      return saved;
    },
    [refresh],
  );

  const remove = useCallback(
    async (addressId: string) => {
      await deleteCustomerAddress(addressId, activeRegionCode);
      await refresh();
    },
    [refresh],
  );

  const value = useMemo(
    () => ({ addresses, loading, error, refresh, save, remove }),
    [addresses, loading, error, refresh, save, remove],
  );

  return <AddressContext.Provider value={value}>{children}</AddressContext.Provider>;
}

export function useAddresses() {
  const context = useContext(AddressContext);
  if (!context) {
    throw new Error('useAddresses must be used within an AddressProvider');
  }
  return context;
}
