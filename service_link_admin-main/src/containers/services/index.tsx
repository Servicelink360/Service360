import {
    CheckCircleOutlined,
    DeleteOutlined,
    EditOutlined,
    EllipsisOutlined,
    EyeOutlined,
    FileAddOutlined,
    FileTextOutlined,
    SearchOutlined,
    UndoOutlined,
} from "@ant-design/icons";
import Layout from "@app/components/layout/Layout";
import { dateTimeFormat, limitData, pageData } from "@app/config/data.config";
import { Button, Dropdown, Form, Input, Menu, Popconfirm, Select, Tabs, Tooltip } from "antd";
import moment from "moment";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useIntl } from "react-intl";
import { useDispatch, useSelector } from "react-redux";
import { ColDef } from "ag-grid-community";
import actions from "@app/redux/services/actions";
import TableComponent from "@app/components/common/Table/index";
import { checkRole } from "../../library/helpers/utility";
import {
    serviceFrequencyTypeLabel,
    resolveServiceFrequencyType,
} from "@app/library/helpers/serviceFrequencyType";
import ServiceModal from "@app/components/services";
import { ServiceIcon } from "@app/components/service-icon/ServiceIcon";
import { GlobalHotKeys } from "react-hotkeys";
import actionType from "../../constants/actionType";
import endPoint from "../../constants/endPoint";
import serviceType from "../../constants/serviceType";
import { callAPIAsync } from "../../library/helpers/api";
import { useDeletedTab } from "../../library/hooks/useDeletedTab";
import "../shared/directory-s360.css";

const LayersIcon: React.FC = () => (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <polygon points="12 2 2 7 12 12 22 7 12 2" />
        <polyline points="2 17 12 22 22 17" />
        <polyline points="2 12 12 17 22 12" />
    </svg>
);

const Unit: React.FC = () => {
    const [limit, setLimit] = useState(limitData);
    const [page, setPage] = useState(pageData);
    const [form] = Form.useForm();
    const intl = useIntl();
    const { loading, rows, row, success, modalType, sites, count, loadingAction } = useSelector(
        (state: any) => state?.services,
    );
    const dispatch = useDispatch();
    const { listTab, setListTab, isDeletedTab, deletedCount, refreshDeletedCount } = useDeletedTab(
        endPoint.SERVICES,
    );
    const [summary, setSummary] = useState({
        total: 0,
        simple: 0,
        detailed: 0,
    });

    const loadSummary = useCallback(async () => {
        const res = await callAPIAsync(serviceType.COMMON, `${endPoint.SERVICES}/summary`, "GET", {});
        if (res?.code === 1 && res.data) {
            setSummary({
                total: +(res.data.total ?? 0),
                simple: +(res.data.simple ?? 0),
                detailed: +(res.data.detailed ?? 0),
            });
        }
    }, []);

    const handleResetSearch = useCallback(
        async (
            pageArg: any = 1,
            limitArg: any = 100,
            orderBy: string = "id",
            orderValue: string = "DESC",
        ) => {
            const formData = await form.validateFields();
            const frequencyType = String(formData?.frequencyType || "").trim();
            dispatch(
                actions.getData({
                    keyword: formData?.Name ? formData?.Name?.trim() : "",
                    page: pageArg,
                    limit: limitArg,
                    orderBy,
                    orderValue,
                    ...(frequencyType ? { frequencyType } : {}),
                    ...(isDeletedTab ? { status: "deleted" } : {}),
                }),
            );
        },
        [dispatch, form, isDeletedTab],
    );

    const resetFilters = useCallback(() => {
        form.setFieldsValue({ Name: undefined, frequencyType: undefined });
        setPage(pageData);
        void handleResetSearch(pageData, limit, "id", "DESC");
    }, [form, handleResetSearch, limit]);

    const handleOnClick = useCallback(
        (data: string, rowArg?: any): void => {
            if (data === actionType.ADD) {
                dispatch({ type: actions.MODAL, payload: { modalType: actionType.ADD, row: rowArg } });
            } else if (data === actionType.UPDATE) {
                dispatch({ type: actions.MODAL, payload: { modalType: actionType.UPDATE, row: rowArg } });
            } else {
                handleResetSearch(page, limit);
            }
        },
        [dispatch, handleResetSearch, page, limit],
    );

    const columns: ColDef[] | any = useMemo(
        () => [
            {
                title: intl.formatMessage({ id: "table.column.name" }),
                dataIndex: "name",
                width: 250,
                sorter: true,
                render: (_: unknown, record: any) => (
                    <ServiceIcon serviceName={record.name} iconKey={record.iconKey} />
                ),
            },
            {
                title: intl.formatMessage({ id: "table.column.description" }),
                dataIndex: "description",
            },
            {
                title: "Frequency",
                dataIndex: "frequencyType",
                width: 110,
                render: (_: unknown, record: any) => {
                    const type = resolveServiceFrequencyType(record);
                    return (
                        <span
                            className={
                                type === "detailed" ? "sv-s360-freq--detailed" : "sv-s360-freq--simple"
                            }
                        >
                            {serviceFrequencyTypeLabel(type)}
                        </span>
                    );
                },
            },
            {
                title: "Job sites",
                dataIndex: "siteCount",
                width: 100,
                sorter: true,
            },
            {
                title: "Customers",
                dataIndex: "customerCount",
                width: 100,
                sorter: true,
            },
            {
                title: "Companies",
                dataIndex: "companyCount",
                width: 100,
                sorter: true,
            },
            {
                title: "Staff",
                dataIndex: "staffCount",
                width: 90,
                sorter: true,
            },
            {
                title: "Tasks",
                dataIndex: "taskCount",
                width: 90,
                sorter: true,
            },
            {
                title: "Created by",
                width: 160,
                dataIndex: "createdAt",
                sorter: true,
                render: (_text: string, record: any) => (
                    <>
                        <p style={{ margin: 0 }}>{record.createdUser ? record.createdUser?.fullName : ""}</p>
                        <p style={{ margin: 0 }}>
                            {moment(record.createdAt).utcOffset("+10:00").format(dateTimeFormat)}
                        </p>
                    </>
                ),
            },
            {
                title: intl.formatMessage({ id: "table.column.action" }),
                width: 90,
                fixed: "right",
                align: "right" as const,
                dataIndex: "action",
                render: (_text: string, record: any) => {
                    const moreItems: React.ReactNode[] = [];
                    if (isDeletedTab) {
                        if (checkRole("ADMIN") || checkRole("EDIT")) {
                            moreItems.push(
                                <Menu.Item key="restore" icon={<UndoOutlined />}>
                                    <Popconfirm
                                        title="Restore this service?"
                                        okText="Restore"
                                        cancelText={intl.formatMessage({ id: "button.No" })}
                                        placement="topRight"
                                        onConfirm={() => {
                                            dispatch(
                                                actions.saveInto({ id: record?.id }, actionType.RESTORE, false),
                                            );
                                        }}
                                    >
                                        <span>Restore</span>
                                    </Popconfirm>
                                </Menu.Item>,
                            );
                        }
                    } else if (checkRole("ADMIN") || checkRole("EDIT")) {
                        moreItems.push(
                            <Menu.Item
                                key="edit"
                                icon={<EditOutlined />}
                                onClick={() => handleOnClick(actionType.UPDATE, record)}
                            >
                                Edit
                            </Menu.Item>,
                        );
                    }
                    if (checkRole("ADMIN") || checkRole("DELETE")) {
                        moreItems.push(
                            <Menu.Item key="delete" icon={<DeleteOutlined />} danger>
                                <Popconfirm
                                    title={
                                        isDeletedTab
                                            ? "Permanently delete this service? This cannot be undone."
                                            : "Move this service to Deleted?"
                                    }
                                    okText={isDeletedTab ? "Delete permanently" : "Move to Deleted"}
                                    cancelText={intl.formatMessage({ id: "button.No" })}
                                    placement="topRight"
                                    onConfirm={() => {
                                        dispatch(
                                            actions.saveInto(
                                                { id: record?.id },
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
                                <Tooltip title="View / Edit">
                                    <button
                                        type="button"
                                        className="sv-s360-action-btn sv-s360-action-btn--view"
                                        aria-label="View service"
                                        onClick={() => handleOnClick(actionType.UPDATE, record)}
                                    >
                                        <EyeOutlined />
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
        ],
        [intl, handleOnClick, dispatch, isDeletedTab],
    );

    const getDataInit = async () => {
        dispatch(actions.getDataInit());
    };

    useEffect(() => {
        if (success) {
            handleResetSearch(page, limit);
            void refreshDeletedCount();
            void loadSummary();
        }
    }, [success, handleResetSearch, page, limit, refreshDeletedCount, loadSummary]);

    const onTableChange = (pagination: any, _filters: any, sorter: any): void => {
        setPage(pagination.current);
        setLimit(pagination.pageSize);
        handleResetSearch(
            pagination.current,
            pagination.pageSize,
            sorter?.field ?? "id",
            sorter?.order ? (sorter?.order === "ascend" ? "ASC" : "DESC") : "DESC",
        );
    };

    useEffect(() => {
        window.scrollTo({ top: 0, left: 0, behavior: "smooth" });
        handleResetSearch(page, limit);
        void loadSummary();
        return () => {
            dispatch(actions.clearData());
        };
    }, [dispatch, handleResetSearch, page, limit, loadSummary]);

    // Active catalogue only — never show a Deleted metric (Deleted tab covers that).
    const metrics = [
        {
            label: "Total Services",
            value: summary.total,
            tone: "green" as const,
            icon: <LayersIcon />,
        },
        {
            label: "Simple Services",
            value: summary.simple,
            tone: "green" as const,
            icon: <CheckCircleOutlined />,
        },
        {
            label: "Detailed Services",
            value: summary.detailed,
            tone: "blue" as const,
            icon: <FileTextOutlined />,
        },
    ];

    return (
        <Layout title="sidebar.services">
            <GlobalHotKeys
                keyMap={{ SEARCH_CATEGORIES: "ctrl+alt+f" }}
                handlers={{
                    SEARCH_CATEGORIES: (e: any) => {
                        e.preventDefault();
                        handleResetSearch(page, limit);
                    },
                }}
                allowChanges={true}
            />
            <div className="sv-s360">
                <header className="sv-s360-header">
                    <div className="sv-s360-heading">
                        <span className="sv-s360-emblem" aria-hidden>
                            <LayersIcon />
                        </span>
                        <div>
                            <h1>Services</h1>
                            <p>Manage service definitions, job sites and service assignments.</p>
                        </div>
                    </div>
                    {!isDeletedTab && (checkRole("ADMIN") || checkRole("EDIT")) ? (
                        <button
                            type="button"
                            className="sv-s360-primary"
                            onClick={() => handleOnClick(actionType.ADD)}
                        >
                            <FileAddOutlined /> New Service
                        </button>
                    ) : null}
                </header>

                <section className="sv-s360-metrics" aria-label="Services summary">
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
                    <Tabs
                        className="sv-s360-tabs"
                        activeKey={listTab}
                        onChange={(key) => {
                            setPage(pageData);
                            setListTab(key as "active" | "deleted");
                        }}
                        items={[
                            { key: "active", label: "Services" },
                            { key: "deleted", label: `Deleted (${deletedCount})` },
                        ]}
                    />

                    <Form form={form} layout="vertical" className="sv-s360-toolbar">
                        <Form.Item name="Name" label="Keyword">
                            <Input
                                allowClear
                                maxLength={200}
                                placeholder="Search services..."
                                prefix={<SearchOutlined style={{ color: "#8aa094" }} />}
                            />
                        </Form.Item>
                        <Form.Item name="frequencyType" label="Frequency">
                            <Select
                                allowClear
                                placeholder="All frequencies"
                                options={[
                                    { value: "simple", label: "Simple" },
                                    { value: "detailed", label: "Detailed" },
                                ]}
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
                            columns={columns}
                            keys="id"
                            page={page}
                            count={count}
                            limit={limit}
                            data={rows}
                            loading={loading}
                        />
                    </div>
                </div>
            </div>
            {modalType && (
                <ServiceModal
                    title={modalType === actionType.ADD ? "Add new" : "Update"}
                    loadingAction={loadingAction}
                    data={row}
                    modalType={modalType}
                    isSuccess={success}
                    sites={sites}
                    getDataInit={getDataInit}
                />
            )}
        </Layout>
    );
};

export default Unit;
