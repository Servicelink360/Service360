import { useCallback, useEffect, useState } from 'react';
import serviceType from '../../constants/serviceType';
import { callAPIAsync } from '../helpers/api';

export type DirectoryListTab = 'active' | 'deleted';

/** Tab items shared by Directory pages (match Assets / Invoices: Active label | Deleted (n)). */
export const directoryTabItems = (activeLabel: string, deletedCount: number) => [
    { key: 'active', label: activeLabel },
    { key: 'deleted', label: `Deleted (${deletedCount})` },
];

/**
 * Assets-style Active | Deleted (n) state for a Directory page.
 * `countEndpoint` is the module root, e.g. `v1/companies` -> GET `v1/companies/deleted/count`.
 * Call `refreshDeletedCount()` after any delete / restore.
 */
export function useDeletedTab(
    countEndpoint: string,
    countParams?: Record<string, string | number | undefined>,
    enabled: boolean = true,
) {
    const [listTab, setListTab] = useState<DirectoryListTab>('active');
    const [deletedCount, setDeletedCount] = useState(0);
    const paramsKey = JSON.stringify(countParams ?? {});

    const refreshDeletedCount = useCallback(async () => {
        if (!enabled) return;
        try {
            const res: any = await callAPIAsync(
                serviceType.COMMON,
                `${countEndpoint}/deleted/count`,
                'GET',
                countParams && Object.keys(countParams).length ? countParams : null,
            );
            setDeletedCount(+res?.data || 0);
        } catch {
            setDeletedCount(0);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [countEndpoint, paramsKey, enabled]);

    useEffect(() => {
        void refreshDeletedCount();
    }, [refreshDeletedCount]);

    return {
        listTab,
        setListTab,
        isDeletedTab: enabled && listTab === 'deleted',
        deletedCount,
        refreshDeletedCount,
    };
}
