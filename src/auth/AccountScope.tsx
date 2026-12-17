import { createContext, useContext, type ReactNode } from 'react';

const AccountId = createContext<string | null>(null);

export function AccountScope({
  userId,
  children,
}: {
  userId: string;
  children: ReactNode;
}) {
  return <AccountId.Provider value={userId}>{children}</AccountId.Provider>;
}

export function useAccountId() {
  const id = useContext(AccountId);
  if (!id) throw new Error('AccountScope is required');
  return id;
}
