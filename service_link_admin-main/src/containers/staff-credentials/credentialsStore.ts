import { useCallback, useEffect, useState } from 'react';
import {
  CredentialsSnapshot,
  fetchCredentialsSnapshot,
} from './credentialsApi';
import {
  CategoryDef,
  CredentialDoc,
  RoleRequirement,
  StaffProfile,
} from './types';

export type CredentialsStoreState = CredentialsSnapshot;

const empty: CredentialsStoreState = {
  categories: [],
  staffList: [],
  staffNames: [],
  docs: [],
  roleRequirements: [],
};

let memory: CredentialsStoreState = empty;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((fn) => fn());
}

export function getCredentialsState(): CredentialsStoreState {
  return memory;
}

export function setCredentialsState(
  updater:
    | CredentialsStoreState
    | ((prev: CredentialsStoreState) => CredentialsStoreState),
) {
  memory = typeof updater === 'function' ? updater(memory) : updater;
  emit();
}

export function patchCredentials(partial: Partial<CredentialsStoreState>) {
  setCredentialsState((prev) => ({ ...prev, ...partial }));
}

function cloneSnapshot(snap: CredentialsSnapshot): CredentialsStoreState {
  return {
    categories: (snap.categories || []).map((c) => ({ ...c })),
    staffList: (snap.staffList || []).map((s) => ({ ...s })),
    staffNames: (snap.staffNames || []).map((s) => ({ ...s })),
    docs: (snap.docs || []).map((d) => ({ ...d })),
    roleRequirements: (snap.roleRequirements || []).map((r) => ({
      ...r,
      categoryIds: [...(r.categoryIds || [])],
      enforced: r.enforced !== false,
    })),
  };
}

export async function reloadCredentialsFromApi(): Promise<CredentialsStoreState> {
  const snap = cloneSnapshot(await fetchCredentialsSnapshot());
  memory = snap;
  emit();
  return snap;
}

export function useCredentialsStore(): [
  CredentialsStoreState,
  typeof setCredentialsState,
  { loading: boolean; reload: () => Promise<void> },
] {
  const [state, setLocal] = useState<CredentialsStoreState>(() => memory);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      await reloadCredentialsFromApi();
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const onChange = () => setLocal(cloneSnapshot(memory));
    listeners.add(onChange);
    void reload();
    return () => {
      listeners.delete(onChange);
    };
  }, [reload]);

  return [state, setCredentialsState, { loading, reload }];
}

export type { CategoryDef, CredentialDoc, RoleRequirement, StaffProfile };
