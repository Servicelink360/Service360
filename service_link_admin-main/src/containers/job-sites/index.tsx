import {
    BankOutlined,
    DeleteOutlined,
    EditOutlined,
    EllipsisOutlined,
    EnvironmentOutlined,
    FileAddOutlined,
    SearchOutlined,
    EyeOutlined,
    UserOutlined,
    AppstoreOutlined,
    UndoOutlined,
} from "@ant-design/icons";
import { TableWrapper } from "@app/components/common/Common.styles";
import Layout from "@app/components/layout/Layout";
import { dateTimeFormat, pageData } from "@app/config/data.config";
import { Button, Dropdown, Form, Input, Menu, Popconfirm, Tag, Tabs, Tooltip } from "antd";
import moment from "moment";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useIntl } from "react-intl";
import { useDispatch, useSelector } from "react-redux";
import { ColDef } from "ag-grid-community";
import actions from "@app/redux/sites/actions";
import TableComponent from "@app/components/common/Table/index";
import { checkRole, formatTime } from "../../library/helpers/utility";
import SiteModal from "@app/components/sites";
import { GlobalHotKeys } from "react-hotkeys";
import actionType from "../../constants/actionType";
import endPoint from "../../constants/endPoint";
import serviceType from "../../constants/serviceType";
import { callAPIAsync } from "../../library/helpers/api";
import { useDeletedTab } from "../../library/hooks/useDeletedTab";
import { Link } from "react-router-dom";
import "../shared/directory-s360.css";
import "./job-sites-table.css";
import SiteItemFrequencySection from "@app/components/sites/site-item-frequency-section";
import SiteItemFrequencyPanel from "@app/components/sites/site-item-frequency-panel";
import { isPersistedDbId } from "@app/library/helpers/persistedRecordId";

type SiteCompanySummary = { name: string; count: number };

const COMPANY_METRIC_TONES = ["green", "blue", "neutral"] as const;

type IProps = {
    staffId?: number
}

const SITE_SORT_FIELDS = new Set([
    "name",
    "location",
    "addressName",
    "createdAt",
    "staffCount",
    "serviceCount",
    "customer",
    "checkInDistance",
]);

/** Fetch all sites once, paginate in UI — guarantees 33×2-service sites stay grouped. */
const FULL_LIST_SORT_FIELDS = new Set(["serviceCount", "staffCount", "customer"]);
const FETCH_ALL_SITES_LIMIT = 0;

const usesFullListSort = (orderBy: string) => FULL_LIST_SORT_FIELDS.has(orderBy);

const apiListLimit = (orderBy: string, pageLimit: number) =>
    usesFullListSort(orderBy) ? FETCH_ALL_SITES_LIMIT : pageLimit;

const apiListPage = (orderBy: string, pageNum: number) =>
    usesFullListSort(orderBy) ? 1 : pageNum;

const siteServiceCount = (row: any): number => {
    if (typeof row.serviceCount === "number") {
        return row.serviceCount;
    }
    return (row.items ?? []).filter((item: any) => {
        const hasService = !!(item?.service?.id ?? item?.serviceId ?? item?.Service?.id);
        const hasCustomer = !!(item?.customer?.id ?? item?.customerId ?? item?.customer);
        return hasService && hasCustomer;
    }).length;
};

const siteServiceNames = (row: any): string =>
    (row.items ?? [])
        .map((item: any) => item?.service?.name ?? item?.Service?.name)
        .filter(Boolean)
        .join(", ");

const resolveSortField = (sorter: any): string | null => {
    if (!sorter) {
        return null;
    }
    const raw =
        sorter.columnKey ??
        sorter.field ??
        sorter.column?.key ??
        sorter.column?.dataIndex;
    if (raw == null) {
        return null;
    }
    const field = String(Array.isArray(raw) ? raw[raw.length - 1] : raw);
    if (field === "customers") {
        return "customer";
    }
    return field;
};

const pickActiveSorter = (sorter: any): any => {
    if (!sorter) {
        return null;
    }
    if (Array.isArray(sorter)) {
        return (
            sorter.find((s: { order?: string }) => s?.order) ??
            sorter[sorter.length - 1]
        );
    }
    return sorter;
};

const siteCustomerLabels = (row: any): string => {
    const names = new Set<string>();
    for (const item of row.items ?? []) {
        const name =
            item.customer?.customerInfo?.companyName?.trim() ||
            item.customer?.fullName?.trim();
        if (name) {
            names.add(name);
        }
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b)).join(", ");
};

const sortSiteRowsFullList = (
    siteRows: any[],
    orderBy: string,
    orderValue: string,
): any[] => {
    if (!siteRows?.length) {
        return siteRows;
    }
    const dir = orderValue === "ASC" ? 1 : -1;
    const sorted = [...siteRows];
    sorted.sort((a, b) => {
        let cmp = 0;
        switch (orderBy) {
            case "serviceCount":
                cmp = siteServiceCount(a) - siteServiceCount(b);
                break;
            case "staffCount": {
                const staffA =
                    typeof a.staffCount === "number"
                        ? a.staffCount
                        : new Set(
                              (a.items ?? []).flatMap((it: any) =>
                                  (it.staffs ?? [])
                                      .filter((s: any) => s.staff)
                                      .map((s: any) => s.staffId),
                              ),
                          ).size;
                const staffB =
                    typeof b.staffCount === "number"
                        ? b.staffCount
                        : new Set(
                              (b.items ?? []).flatMap((it: any) =>
                                  (it.staffs ?? [])
                                      .filter((s: any) => s.staff)
                                      .map((s: any) => s.staffId),
                              ),
                          ).size;
                cmp = staffA - staffB;
                break;
            }
            case "customer":
                cmp = siteCustomerLabels(a).localeCompare(siteCustomerLabels(b), undefined, {
                    sensitivity: "base",
                });
                break;
            default:
                return 0;
        }
        if (cmp === 0) {
            cmp = String(a.name ?? "").localeCompare(String(b.name ?? ""), undefined, {
                sensitivity: "base",
            });
        }
        return cmp * dir;
    });
    return sorted;
};

/** Server-side sort only � avoid Ant Design client re-sort; cycle ASC ? DESC only. */
const serverTableSorter = {
    sorter: () => 0,
    sortDirections: ["ascend", "descend"] as const,
};

const serverCountColumnSorter = {
    sorter: () => 0,
    sortDirections: ["descend", "ascend"] as const,
};

const JOB_SITES_LIST_LIMIT = 50;

const JobSite = (props: IProps) => {
    const [limit, setLimit] = useState(JOB_SITES_LIST_LIMIT);
    const [page, setPage] = useState(pageData);
    const [listSort, setListSort] = useState({ orderBy: "createdAt", orderValue: "DESC" });
    const [form] = Form.useForm();
    const intl = useIntl();
    const { staffId } = props;
    const { loading, rows, row, success, modalType, customers, count, loadingAction, services, staffs } = useSelector((state: any) => state?.sites);
    const dispatch = useDispatch();
    // Active | Deleted tabs apply to the admin Job sites directory (not the per-staff view).
    const showDeletedTabs = !staffId;
    const { listTab, setListTab, isDeletedTab, deletedCount, refreshDeletedCount } =
        useDeletedTab(endPoint.JOB_SITES, undefined, showDeletedTabs);
    const [summary, setSummary] = useState<{ total: number; companies: SiteCompanySummary[] }>({
        total: 0,
        companies: [],
    });

    const loadSummary = useCallback(async () => {
        if (!showDeletedTabs) {
            return;
        }
        const res = await callAPIAsync(serviceType.COMMON, `${endPoint.JOB_SITES}/summary`, "GET", {});
        if (res?.code === 1 && res.data) {
            const companies = Array.isArray(res.data.companies)
                ? res.data.companies
                      .map((row: any) => ({
                          name: String(row?.name ?? "").trim(),
                          count: +(row?.count ?? 0),
                      }))
                      .filter((row: SiteCompanySummary) => row.name && row.count > 0)
                : [];
            setSummary({
                total: +(res.data.total ?? 0),
                companies,
            });
        }
    }, [showDeletedTabs]);

    const sortOrderFor = useCallback(
        (field: string) =>
            listSort.orderBy === field
                ? (listSort.orderValue === "ASC" ? ("ascend" as const) : ("descend" as const))
                : undefined,
        [listSort.orderBy, listSort.orderValue],
    );

    const fetchSites = useCallback(
        (
            pageNum: number,
            limitNum: number,
            orderBy: string,
            orderValue: string,
        ) => {
            const keyword = (form.getFieldValue("Name") as string | undefined)?.trim() ?? "";
            dispatch(actions.getData({
                keyword,
                page: apiListPage(orderBy, pageNum),
                limit: apiListLimit(orderBy, limitNum),
                orderBy,
                orderValue,
                staffId: staffId ? staffId : 0,
                ...(isDeletedTab ? { status: "deleted" } : {}),
            }));
        },
        [dispatch, form, staffId, isDeletedTab],
    );

    const loadSites = useCallback(
        (
            pageNum: number = page,
            limitNum: number = limit,
            orderBy: string = listSort.orderBy,
            orderValue: string = listSort.orderValue,
        ) => {
            fetchSites(pageNum, limitNum, orderBy, orderValue);
        },
        [fetchSites, limit, listSort.orderBy, listSort.orderValue, page],
    );

    const canEditSite = checkRole('ADMIN') || checkRole('EDIT');

    const sortedFullList = useMemo(() => {
        if (!usesFullListSort(listSort.orderBy) || !rows?.length) {
            return null;
        }
        return sortSiteRowsFullList(rows, listSort.orderBy, listSort.orderValue);
    }, [rows, listSort.orderBy, listSort.orderValue]);

    const displayRows = useMemo(() => {
        if (sortedFullList) {
            const start = (page - 1) * limit;
            return sortedFullList.slice(start, start + limit);
        }
        return rows ?? [];
    }, [sortedFullList, rows, page, limit]);

    const displayCount = sortedFullList ? sortedFullList.length : count;

    const columns: ColDef[] | any = useMemo(() => [
        {
            title: "Job site name",
            key: "name",
            columnKey: "name",
            dataIndex: "name",
            ...serverTableSorter,
            sortOrder: sortOrderFor("name"),
            width: 200,
            render: (text, row) => {
                return text; //<Link to={"/site-detail?id=" + row.id}>{text}</Link>
            }
        },
        {
            title: 'Location',
            key: 'location',
            columnKey: 'location',
            dataIndex: "location",
            ...serverTableSorter,
            sortOrder: sortOrderFor('location'),
            width: 160,
        },
        {
            title: 'Check-in Distance',
            key: 'checkInDistance',
            columnKey: 'checkInDistance',
            dataIndex: 'checkInDistance',
            ...serverTableSorter,
            sortOrder: sortOrderFor('checkInDistance'),
            width: 130,
            render: (_text: string, row: any) => {
                const metres = row.checkInDistance ?? 500;
                return `${metres}m`;
            },
        },
        {
            title: intl.formatMessage({ id: "table.column.address" }),
            key: "addressName",
            columnKey: "addressName",
            dataIndex: "addressName",
            ...serverTableSorter,
            sortOrder: sortOrderFor("addressName"),
            width: 200,
        },
        {
            title: "Staff",
            key: "staffCount",
            columnKey: "staffCount",
            dataIndex: "staffCount",
            ...serverCountColumnSorter,
            sortOrder: sortOrderFor("staffCount"),
            width: 100,
            render: (_text: string, row: any) => {
                let count = row.staffCount;
                if (typeof count !== "number") {
                    const ids = new Set<number>();
                    for (const item of row.items ?? []) {
                        for (const s of item.staffs ?? []) {
                            if (s.staff) ids.add(s.staffId);
                        }
                    }
                    count = ids.size;
                }
                return (
                    <span style={{ fontSize: 16 }}>
                        {count} <UserOutlined />
                    </span>
                );
            },
        },
        {
            title: "Services",
            key: "serviceCount",
            columnKey: "serviceCount",
            dataIndex: "serviceCount",
            ...serverCountColumnSorter,
            sortOrder: sortOrderFor("serviceCount"),
            width: 100,
            render: (_text: string, row: any) => {
                const count = siteServiceCount(row);
                const names = siteServiceNames(row);
                return (
                    <span style={{ fontSize: 16 }} title={names || undefined}>
                        {count} <AppstoreOutlined />
                    </span>
                );
            },
        },
        {
            title: "Customer",
            key: "customer",
            columnKey: "customer",
            dataIndex: "customers",
            ...serverTableSorter,
            sortOrder: sortOrderFor("customer"),
            width: 200,
            render: (_text: string, row: any) => siteCustomerLabels(row) || "",
        },
        {
            title: "Created by",
            width: 160,
            key: "createdAt",
            columnKey: "createdAt",
            dataIndex: "createdAt",
            ...serverTableSorter,
            sortOrder: sortOrderFor("createdAt"),
            render: (text: string, row: any) => {
                return (
                    <div>
                        <div>{row.createdUser ? row.createdUser?.fullName : ""}</div>
                        <div>{moment(row.createdAt).utcOffset(600).format(dateTimeFormat)}</div>
                    </div>
                );
            },
        },
        {
            title: intl.formatMessage({ id: "table.column.action" }),
            width: 90,
            fixed: "right",
            align: "right" as const,
            dataIndex: "action",
            render: (_text: string, row: any) => {
                const moreItems: React.ReactNode[] = [];
                if (isDeletedTab) {
                    if (checkRole("ADMIN") || checkRole("EDIT")) {
                        moreItems.push(
                            <Menu.Item key="restore" icon={<UndoOutlined />}>
                                <Popconfirm
                                    title="Restore this job site?"
                                    okText="Restore"
                                    cancelText={intl.formatMessage({ id: "button.No" })}
                                    placement="topRight"
                                    onConfirm={() => {
                                        dispatch(actions.saveInto({ id: row?.id }, actionType.RESTORE, false));
                                    }}
                                >
                                    <span>Restore</span>
                                </Popconfirm>
                            </Menu.Item>,
                        );
                    }
                } else if (checkRole("ADMIN") || checkRole("EDIT")) {
                    moreItems.push(
                        <Menu.Item key="view-detail" icon={<EyeOutlined />}>
                            <Link
                                to={"/site-detail?id=" + row.id}
                                target="_blank"
                                style={{ color: "inherit" }}
                            >
                                View site detail
                            </Link>
                        </Menu.Item>,
                    );
                }
                if (checkRole("ADMIN") || checkRole("DELETE")) {
                    moreItems.push(
                        <Menu.Item key="delete" icon={<DeleteOutlined />} danger>
                            <Popconfirm
                                title={
                                    isDeletedTab
                                        ? "Permanently delete this job site? This cannot be undone."
                                        : "Move this job site to Deleted?"
                                }
                                okText={isDeletedTab ? "Delete permanently" : "Move to Deleted"}
                                cancelText={intl.formatMessage({ id: "button.No" })}
                                placement="topRight"
                                onConfirm={() => {
                                    dispatch(
                                        actions.saveInto(
                                            { id: row?.id },
                                            isDeletedTab ? actionType.PURGE : actionType.DELETE,
                                            false,
                                        ),
                                    );
                                }}
                            >
                                <span>{isDeletedTab ? "Delete permanently" : "Delete"}</span>
                            </Popconfirm>
                        </Menu.Item>,
                    );
                }

                return (
                    <div className="sv-s360-action-row">
                        {!isDeletedTab && (checkRole("ADMIN") || checkRole("EDIT")) ? (
                            <Tooltip title="Edit">
                                <button
                                    type="button"
                                    className="sv-s360-action-btn sv-s360-action-btn--view"
                                    aria-label="Edit"
                                    onClick={() => handleOnClick(actionType.UPDATE, row)}
                                >
                                    <EditOutlined />
                                </button>
                            </Tooltip>
                        ) : null}
                        {moreItems.length ? (
                            <Dropdown
                                overlay={<Menu className="sv-s360-more-menu">{moreItems}</Menu>}
                                trigger={["click"]}
                                placement="bottomRight"
                                getPopupContainer={() => document.body}
                            >
                                <button
                                    type="button"
                                    className="sv-s360-action-btn sv-s360-action-btn--more"
                                    aria-label="More actions"
                                >
                                    <EllipsisOutlined />
                                </button>
                            </Dropdown>
                        ) : null}
                    </div>
                );
            },
        },
    ], [intl, sortOrderFor, isDeletedTab]); // eslint-disable-line react-hooks/exhaustive-deps

    const getDataInit = useCallback(
        (payload: string) => {
            dispatch(actions.getDataInit(payload));
        },
        [dispatch],
    );

    const handleOnClick = (modalType: string, row?: any): void => {
        if (modalType === actionType.ADD || modalType === actionType.VIEW || modalType === actionType.UPDATE
            || modalType === actionType.SHIFT_MANAGEMENT) {
            dispatch({ type: actions.MODAL, payload: { modalType, row } });
        } else if (modalType === actionType.SEARCH) {
            setPage(1);
            loadSites(1, limit);
        } else {
            loadSites(page, limit);
        }
    };

    useEffect(() => {
        if (!success) {
            return;
        }
        loadSites(page, limit);
        void refreshDeletedCount();
        void loadSummary();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [success]);

    // Reload from page 1 whenever the Active / Deleted tab changes (also runs on mount).
    useEffect(() => {
        setPage(pageData);
        loadSites(pageData, limit);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [listTab]);

    useEffect(() => {
        void loadSummary();
    }, [loadSummary]);

    const handleResetSearch = async (
        pageNum: any = 1,
        limitNum: any = 100,
        orderBy: string = listSort.orderBy,
        orderValue: string = listSort.orderValue,
    ) => {
        try {
            await form.validateFields();
        } catch {
            return;
        }
        loadSites(pageNum, limitNum, orderBy, orderValue);
    };

    const onTableChange = (
        pagination: any,
        _filters: any,
        sorter: any,
        extra?: { action?: string },
    ): void => {
        const pageNum = pagination?.current ?? page;
        const limitNum = pagination?.pageSize ?? limit;
        setPage(pageNum);
        if (limitNum !== limit) {
            setLimit(limitNum);
        }

        if (extra?.action === "paginate") {
            if (!usesFullListSort(listSort.orderBy)) {
                fetchSites(pageNum, limitNum, listSort.orderBy, listSort.orderValue);
            }
            return;
        }

        const colSorter = pickActiveSorter(sorter);
        const sortField = resolveSortField(colSorter);
        const isSortClick =
            extra?.action === "sort" ||
            (!!colSorter?.order && sortField != null);

        if (!isSortClick || !sortField || !SITE_SORT_FIELDS.has(sortField)) {
            fetchSites(pageNum, limitNum, listSort.orderBy, listSort.orderValue);
            return;
        }

        const orderValue = colSorter.order === "ascend" ? "ASC" : "DESC";
        const nextSort = { orderBy: sortField, orderValue };
        setPage(1);
        setListSort(nextSort);
        fetchSites(1, limitNum, nextSort.orderBy, nextSort.orderValue);
    };

    useEffect(() => {
        window.scrollTo({
            top: 0,
            left: 0,
            behavior: "smooth",
        });
        return () => {
            dispatch(actions.clearData());
        };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const expandedRowRender = (item) => {
        const columnItems: ColDef[] | any = [
            {
                title: "Service",
                dataIndex: "Service",
                render: (text: string, row: any) => {
                    return row.service && row.service.name
                },
                width: 200,
            },
            {
                title: "Customer",
                dataIndex: "customer",
                render: (text: string, row: any) => {
                    return (
                        row.customer?.customerInfo?.companyName ||
                        (row.customer && row.customer.fullName)
                    )
                },
                width: 200,
            },
            {
                title: 'Staffs',
                dataIndex: "staffs",

                render: (text: string, row: any) => {
                    if (row?.staffs && row?.staffs.length > 0)
                        return row.staffs.map((r) => {
                            if (!r.staff)
                                return "";
                            return <Tag key={row.id + "-s"} style={{ marginBottom: 6 }}>{r.staff.fullName}</Tag>
                        })
                    return ""
                },
            },

            {
                title: 'Frequency',
                key: 'frequency',
                width: 220,
                render: (_text: string, row: any) => (
                    <SiteItemFrequencySection
                        row={row}
                        canExpandSchedule={!!row.id}
                    />
                ),
            },

            {
                title: 'Shifts',
                dataIndex: "shifts",

                render: (text: string, row: any) => {
                    if (row?.staffs && row?.staffs.length > 0)
                        return row.staffs.map((r) => {
                            if (!r.staff)
                                return "";
                            return r.staffShifts.map((rr) => {
                                const t = row.type === "E" ? <Tag>Everyday</Tag> : rr.type === "W" ? <Tag>Working day</Tag> : rr?.typeValue && rr?.typeValue.split(',').map((k) => <Tag key={row.id + "-" + r}>{+k === 0 ? "Mon" : +k === 1 ? "Tue" : +k === 2 ? "Wed" : +k === 3 ? "Thu" : +k === 4 ? "Fki" : +k === 5 ? "Sat" : +k === 6 ? "Sun" : ""}</Tag>);
                                return (
                                    <div style={{ marginBottom: 6 }} key={r.id + "-" + rr.id}>
                                        {r.staff.fullName}{" "}
                                        {formatTime(rr.startTime) + "-" + formatTime(rr.endTime)}{" "}
                                        {t}
                                    </div>
                                );
                            })
                        })
                    return ""
                },
            },

            // {
            //     title: 'Action',
            //     align: 'center',
            //     dataIndex: "action",
            //     width: 160,
            //     render: (text: string, row: any) => {
            //         return <>
            //             <ButtonMR onClick={() => { router.push('/schedule-tasks?itemId=' + row.id) }} className="btnLink" ><FileAddOutlined /> View tasks </ButtonMR>
            //         </>
            //     },
            // },

        ];

        const data = (item?.items ?? []).map((siteItem: any, i: number) => ({
            ...siteItem,
            key: siteItem.id ?? i,
            parentSiteId: item.id,
        }));
        return (
            <div className="job-sites-expanded-services">
                <p className="job-sites-expanded-services__title">Services</p>
                <TableWrapper
                    className="job-sites-items-table"
                    columns={columnItems}
                    dataSource={data}
                    pagination={false}
                    expandable={{
                        expandedRowRender: expandedRowRenderTask,
                        rowExpandable: (siteItem: any) => isPersistedDbId(siteItem?.id),
                    }}
                />
            </div>
        );
    }

    const expandedRowRenderTask = (siteItem) => (
        <div className="job-sites-service-expand">
            <SiteItemFrequencyPanel
                siteId={+siteItem.parentSiteId}
                siteItemId={+siteItem.id}
                row={siteItem}
                disabled={!canEditSite || isDeletedTab}
                onUpdated={() => loadSites()}
            />
        </div>
    );

    const resetFilters = useCallback(() => {
        form.setFieldsValue({ Name: undefined });
        setPage(pageData);
        loadSites(pageData, limit);
    }, [form, loadSites, limit]);

    const metrics = useMemo(() => {
        if (isDeletedTab) {
            return [
                {
                    label: "Total",
                    value: deletedCount,
                    tone: "blue" as const,
                    icon: <EnvironmentOutlined />,
                },
            ];
        }
        const totalValue = summary.total > 0 ? summary.total : displayCount;
        const companyMetrics = showDeletedTabs
            ? summary.companies.map((company, index) => ({
                  label: company.name,
                  value: company.count,
                  tone: COMPANY_METRIC_TONES[index % COMPANY_METRIC_TONES.length],
                  icon: <BankOutlined />,
              }))
            : [];
        return [
            {
                label: "Total",
                value: totalValue,
                tone: "blue" as const,
                icon: <EnvironmentOutlined />,
            },
            ...companyMetrics,
        ];
    }, [deletedCount, displayCount, isDeletedTab, showDeletedTabs, summary.companies, summary.total]);

    return (
        <Layout title="sidebar.jobSites">
            <GlobalHotKeys
                keyMap={{ SEARCH_CATEGORIES: "ctrl+alt+f" }}
                handlers={{
                    SEARCH_CATEGORIES: (e: any) => {
                        e.preventDefault();
                        setPage(1);
                        handleResetSearch(1, limit);
                    },
                }}
                allowChanges={true}
            />
            <div className="sv-s360 job-sites-page">
                <header className="sv-s360-header">
                    <div className="sv-s360-heading">
                        <span className="sv-s360-emblem" aria-hidden>
                            <EnvironmentOutlined />
                        </span>
                        <div>
                            <h1>Job Sites</h1>
                            <p>Manage job sites, services and assignments.</p>
                        </div>
                    </div>
                    {!isDeletedTab && (checkRole("ADMIN") || checkRole("EDIT")) ? (
                        <button
                            type="button"
                            className="sv-s360-primary"
                            onClick={() => handleOnClick(actionType.ADD)}
                        >
                            <FileAddOutlined /> New Job Site
                        </button>
                    ) : null}
                </header>

                <section className="sv-s360-metrics" aria-label="Job Sites summary">
                    {metrics.map((metric) => (
                        <article
                            key={metric.label}
                            className={`sv-s360-metric sv-s360-metric--${metric.tone}`}
                        >
                            <span className="sv-s360-metric-icon">{metric.icon}</span>
                            <div>
                                <span className="sv-s360-metric-label">{metric.label}</span>
                                <span className="sv-s360-metric-value">{metric.value}</span>
                            </div>
                        </article>
                    ))}
                </section>

                <div className="sv-s360-panel">
                    {showDeletedTabs ? (
                        <Tabs
                            className="sv-s360-tabs"
                            activeKey={listTab}
                            onChange={(key) => {
                                setPage(pageData);
                                setListTab(key as "active" | "deleted");
                            }}
                            items={[
                                { key: "active", label: "Job Sites" },
                                { key: "deleted", label: `Deleted (${deletedCount})` },
                            ]}
                        />
                    ) : null}

                    <Form form={form} layout="vertical" className="sv-s360-toolbar">
                        <Form.Item name="Name" label="Keyword">
                            <Input
                                allowClear
                                maxLength={200}
                                placeholder="Search job sites..."
                                prefix={<SearchOutlined style={{ color: "#8aa094" }} />}
                            />
                        </Form.Item>
                        <div className="sv-s360-toolbar-actions">
                            <Button
                                type="primary"
                                className="sv-s360-btn-search"
                                icon={<SearchOutlined />}
                                loading={loading}
                                onClick={() => {
                                    setPage(pageData);
                                    handleOnClick(actionType.SEARCH);
                                }}
                            >
                                Search
                            </Button>
                            <Button className="sv-s360-btn-reset" onClick={() => resetFilters()}>
                                Reset
                            </Button>
                        </div>
                    </Form>

                    <div className="sv-s360-table-panel">
                        <TableComponent
                            heightTable="650px"
                            onTableChange={onTableChange}
                            expandedRowRender={expandedRowRender}
                            expandRowByClick={false}
                            pagination={true}
                            columns={columns}
                            keys="id"
                            page={page}
                            count={displayCount}
                            limit={limit}
                            totalUnit="sites"
                            data={displayRows}
                            loading={loading}
                            tableClassName="job-sites-main-table"
                        />
                    </div>
                </div>
            </div>
            {modalType ? (
                <SiteModal
                    title={modalType === actionType.ADD ? "Add new job site" : "Update job site"}
                    loadingAction={loadingAction}
                    data={row}
                    modalType={modalType}
                    isSuccess={success}
                    services={services}
                    customers={customers}
                    staffs={staffs}
                    getDataInit={getDataInit}
                />
            ) : null}
        </Layout>
    );
};
export default JobSite;
