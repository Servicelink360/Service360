import {
    CheckCircleOutlined,
    ClockCircleOutlined,
    CustomerServiceOutlined,
    DeleteOutlined,
    EditOutlined,
    FileDoneOutlined,
    FileSyncOutlined,
    MessageOutlined,
    PlusOutlined,
    SearchOutlined,
    UndoOutlined,
} from "@ant-design/icons";
import {
    TableWrapper,
} from "@app/components/common/Common.styles";
import Layout from "@app/components/layout/Layout";
import { limitData, pageData, dateTimeFormat } from "@app/config/data.config";
import { Popconfirm, Form, Input, Tag, Image, Tabs, message } from "antd";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useIntl } from "react-intl";
import { useDispatch, useSelector } from "react-redux";
import { useHistory, useLocation } from "react-router-dom";
import { ColDef } from "ag-grid-community";
import actions from "@app/redux/tickets/actions";
import dashboardActions from "@app/redux/dashboard/actions";
import TableComponent from "@app/components/common/Table/index";
import { ButtonMR } from "@app/components/common/container.style";
import TicketModal from "@app/components/tickets";
import TicketAnswerModal from "@app/components/tickets/answer";
import { GlobalHotKeys } from "react-hotkeys";
import actionType from "../../constants/actionType";
import { checkRole } from "../../library/helpers/utility";
import endPoint from "../../constants/endPoint";
import serviceType from "../../constants/serviceType";
import { callAPIAsync } from "../../library/helpers/api";
import { ticketStatus, userType } from "../../constants/statusUser";
import moment from "moment";
import "../assets/asset-register.css";
import "../shared/directory-s360.css";

type StatusTab = "2" | "3" | "1";

const STATUS_TABS: { key: StatusTab; label: string; icon: React.ReactNode }[] = [
    { key: "2", label: "New", icon: <ClockCircleOutlined /> },
    { key: "3", label: "In Progress", icon: <FileSyncOutlined /> },
    { key: "1", label: "Completed", icon: <FileDoneOutlined /> },
];

function resolveStatusTab(raw: string | null): StatusTab {
    if (raw === "1" || raw === "3" || raw === "2") return raw;
    return "2";
}

const ticketCustomerLabel = (row: any): string => {
    const company = String(
        row?.companyName
        || row?.customer?.customerInfo?.company?.name
        || row?.customer?.customerInfo?.companyName
        || row?.createdUser?.customerInfo?.companyName
        || "",
    ).trim();
    const person = String(
        row?.customerName
        || row?.customer?.fullName
        || row?.createdUser?.fullName
        || "",
    ).trim();
    return company || person;
};

const ticketAnswerSenderName = (row: any, ticket?: any): string => {
    const fromUser = String(
        row?.createdUser?.fullName
        || row?.user?.fullName
        || row?.createdUser?.username
        || row?.user?.username
        || "",
    ).trim();
    if (fromUser) return fromUser;
    if (+row?.type === 1 && ticket) {
        const person = String(
            ticket.customerName
            || ticket.customer?.fullName
            || ticket.createdUser?.fullName
            || "",
        ).trim();
        if (person) return person;
        return ticketCustomerLabel(ticket) || "Customer";
    }
    if (+row?.type === 2) return "Support";
    return "—";
};

type TicketListTab = "active" | "deleted";

const canDeleteTicket = (profile: any, isDeletedTab: boolean) => {
    if (!profile?.type) return false;
    if (+profile.type === userType.ADMIN) {
        return checkRole("DELETE");
    }
    if (+profile.type === userType.CUSTOMER && !isDeletedTab) {
        return true;
    }
    return false;
};

const Index: React.FC = () => {
    const [limit, setLimit] = useState(limitData);
    const [page, setPage] = useState(pageData);
    const [form] = Form.useForm();
    const [keyword, setKeyword] = useState("");
    const intl = useIntl();
    const history = useHistory();
    const location = useLocation();
    const { loading, rows, row, success, modalType, count, loadingAction } = useSelector((state: any) => state?.tickets);
    const dispatch = useDispatch();
    const [sites, setSites] = useState([]);
    const [ticketListTab, setTicketListTab] = useState<TicketListTab>("active");
    const [deletedTicketCount, setDeletedTicketCount] = useState(0);
    const [clearingDeleted, setClearingDeleted] = useState(false);
    const [statusCounts, setStatusCounts] = useState({
        pending: 0,
        inProgress: 0,
        completed: 0,
        urgent: 0,
    });
    const status = resolveStatusTab(new URLSearchParams(location.search).get("status"));
    const statusTab = STATUS_TABS.find((t) => t.key === status) || STATUS_TABS[0];
    const profileRaw = localStorage.getItem('profile');
    let profile = null;
    if (profileRaw) {
        profile = JSON.parse(profileRaw)
    }
    const profileType = +profile?.type || 0;
    const isAdminUser = profileType === userType.ADMIN;
    const isCustomerUser = profileType === userType.CUSTOMER;
    const showTicketDeletedTabs = isAdminUser || isCustomerUser;
    const isDeletedTicketTab = showTicketDeletedTabs && ticketListTab === "deleted";
    const canCreateTicket = isCustomerUser && status === "2" && !isDeletedTicketTab;
    const getFilter = async () => {
        const res = await callAPIAsync(serviceType.COMMON, endPoint.JOB_SITES + "/getSites", 'GET');
        if (res && res.data) {
            setSites(res.data)
        }
    }

    const loadStatusCounts = useCallback(async () => {
        try {
            const [pendingRes, progressRes, completedRes] = await Promise.all([
                callAPIAsync(serviceType.COMMON, endPoint.TICKETS, "GET", {
                    keyword: "",
                    page: 1,
                    limit: 1,
                    status: ticketStatus.PENDING,
                    orderBy: "createdAt",
                    orderValue: "DESC",
                }),
                callAPIAsync(serviceType.COMMON, endPoint.TICKETS, "GET", {
                    keyword: "",
                    page: 1,
                    limit: 1,
                    status: ticketStatus.INPROGRESS,
                    orderBy: "createdAt",
                    orderValue: "DESC",
                }),
                callAPIAsync(serviceType.COMMON, endPoint.TICKETS, "GET", {
                    keyword: "",
                    page: 1,
                    limit: 1,
                    status: ticketStatus.COMPLETED,
                    orderBy: "createdAt",
                    orderValue: "DESC",
                }),
            ]);
            setStatusCounts((prev) => ({
                ...prev,
                pending: +pendingRes?.data?.count || 0,
                inProgress: +progressRes?.data?.count || 0,
                completed: +completedRes?.data?.count || 0,
            }));
        } catch {
            /* keep prior counts */
        }
    }, []);

    const loadDeletedTicketCount = useCallback(async () => {
        if (!showTicketDeletedTabs) return;
        try {
            const res = await callAPIAsync(serviceType.COMMON, endPoint.TICKETS, "GET", {
                keyword: "",
                page: 1,
                limit: 1,
                status: ticketStatus.DELETED,
                orderBy: "createdAt",
                orderValue: "DESC",
            });
            setDeletedTicketCount(+res?.data?.count || 0);
        } catch {
            setDeletedTicketCount(0);
        }
    }, [showTicketDeletedTabs]);

    const refreshTicketList = useCallback(async (pageNum = page, limitNum = limit) => {
        const listStatus = isDeletedTicketTab ? ticketStatus.DELETED : status;
        dispatch(
            actions.getData({
                keyword: keyword.trim(),
                page: pageNum,
                limit: limitNum,
                orderBy: "createdAt",
                orderValue: "DESC",
                status: listStatus,
            }),
        );
    }, [dispatch, isDeletedTicketTab, keyword, limit, page, status]);

    const restoreTicket = useCallback(async (record: any) => {
        if (!record?.id) return;
        const res = await callAPIAsync(
            serviceType.COMMON,
            `${endPoint.TICKETS}/${record.id}/restore`,
            "PATCH",
            {},
        );
        if (res?.code === 1) {
            message.success(isAdminUser ? "Ticket restored to Tickets" : "Ticket restored");
            await refreshTicketList(page, limit);
            void loadDeletedTicketCount();
        } else {
            message.error(res?.message || "Could not restore this ticket");
        }
    }, [isAdminUser, page, limit, loadDeletedTicketCount, refreshTicketList]);

    const columns: ColDef[] | any = useMemo(() => [
        {
            title: "Customer name",
            dataIndex: "companyName",
            sorter: true,
            render: (_: string, row: any) => ticketCustomerLabel(row),
        },
        {
            title: "Submitted",
            dataIndex: "createdAt",
            sorter: true,
            width: 160,
            className: "noWrapCell",
            render: (_: string, row: any) => {
                if (!row?.createdAt) return "";
                return moment(row.createdAt).utcOffset(600).format(dateTimeFormat);
            },
        },
        {
            title: "Subject",
            dataIndex: "subject",
            sorter: true,
        },
        {
            title: "Message",
            dataIndex: "message",
        },
        {
            title: "Site name",
            dataIndex: "siteName",
            sorter: true,
        },
        {
            title: "Service name",
            dataIndex: "serviceName",
            sorter: true,
        },
        {
            title: 'Status',
            dataIndex: "status",
            width: 160,
            render: (text: string, row: any) => {
                if (+row.status === ticketStatus.DELETED) {
                    return <Tag color="default">Deleted</Tag>
                }
                if (row.status === ticketStatus.PENDING) {
                    return <Tag style={{ cursor: 'pointer' }} color="#ffc107">New</Tag>
                }
                if (row.status === ticketStatus.INPROGRESS) {
                    return <>
                        <Tag style={{ cursor: 'pointer' }} color="#F44336">In progress</Tag>
                        {+row.sender === 1 ? <p>Waiting for customer</p> : null}
                        {+row.sender !== 1 ? <p>Waiting for support</p> : null}
                    </>
                }
                return <Tag style={{ cursor: 'pointer' }} color="#4caf50">Completed</Tag>
            },
        },
        {
            title: "Priority",
            dataIndex: "priority",
            width: 160,
            render: (_: string, row: any) => {
                if (row.priority && +row.priority === 1) {
                    return <div style={{ marginTop: 6 }}><Tag color="#F44336">Urgent</Tag></div>
                }
                if (row.priority && +row.priority === 2) {
                    return <div style={{ marginTop: 6 }}><Tag color="#ffc107">Normal</Tag></div>
                }
                return ""
            },
        },
        // {
        //     title: "Created by",
        //     width: 160,
        //     dataIndex: "createdAt",
        //     sorter: true,
        //     render: (text: string, row: any) => {
        //         return <>
        //             <p>{row.createdUser ? row.createdUser?.fullName : ""}</p>
        //             <p>{moment(row.createdAt).zone("+10:00").format(dateTimeFormat)}</p>
        //         </>
        //     },

        // },
        {
            title: intl.formatMessage({ id: "table.column.action" }),
            width: 120,
            fixed: "right",
            align: 'center',
            dataIndex: "action",
            render: (text: string, record: any) => (
                <div className="ast-actions">
                    {
                        (+profile.type === 1) && !isDeletedTicketTab && (checkRole('ADMIN') || checkRole('EDIT')) ? (
                            <button
                                type="button"
                                className="ast-icon-btn"
                                title="Edit"
                                aria-label="Edit"
                                onClick={() => handleOnClick(actionType.UPDATE, record)}
                            >
                                <EditOutlined />
                            </button>
                        ) : null
                    }

                    {
                        (+profile.type === 3) && !isDeletedTicketTab && record.status === ticketStatus.PENDING &&
                        <Popconfirm
                            title={"Are you sure you want to change to processing status?"}
                            okText={intl.formatMessage({ id: "button.Yes" })}
                            cancelText={intl.formatMessage({ id: "button.No" })}
                            placement="topRight"
                            onConfirm={() => {
                                dispatch(actions.saveInto({ id: record?.id, status: ticketStatus.INPROGRESS }, actionType.CHANGE_STATUS, false));
                            }}
                        >
                            <button type="button" className="ast-icon-btn" title="Start progress" aria-label="Start progress">
                                <FileSyncOutlined />
                            </button>
                        </Popconfirm>
                    }

                    {
                        (+profile.type === 3) && !isDeletedTicketTab && (record.status === ticketStatus.INPROGRESS) &&
                        <Popconfirm
                            title={"Are you sure you want to change to completed status?"}
                            okText={intl.formatMessage({ id: "button.Yes" })}
                            cancelText={intl.formatMessage({ id: "button.No" })}
                            placement="topRight"
                            onConfirm={() => {
                                dispatch(actions.saveInto({ id: record?.id, status: ticketStatus.COMPLETED }, actionType.CHANGE_STATUS, false));
                            }}
                        >
                            <button type="button" className="ast-icon-btn" title="Mark completed" aria-label="Mark completed">
                                <CheckCircleOutlined />
                            </button>
                        </Popconfirm>
                    }

                    {isDeletedTicketTab && (isAdminUser || isCustomerUser) ? (
                        <Popconfirm
                            title="Restore this ticket to the Tickets list?"
                            okText="Restore"
                            cancelText={intl.formatMessage({ id: "button.No" })}
                            placement="topRight"
                            onConfirm={() => void restoreTicket(record)}
                        >
                            <button type="button" className="ast-icon-btn" title="Restore" aria-label="Restore">
                                <UndoOutlined />
                            </button>
                        </Popconfirm>
                    ) : null}

                    {canDeleteTicket(profile, isDeletedTicketTab) ? (
                        <Popconfirm
                            title={
                                isDeletedTicketTab && isAdminUser
                                    ? "Permanently delete this ticket?"
                                    : isAdminUser
                                      ? "Move this ticket to Deleted?"
                                      : "The ticket moves to Deleted. You can restore it from the Deleted tab."
                            }
                            okText={
                                isDeletedTicketTab && isAdminUser
                                    ? "Delete permanently"
                                    : isAdminUser
                                      ? "Move to Deleted"
                                      : intl.formatMessage({ id: "button.Yes" })
                            }
                            cancelText={intl.formatMessage({ id: "button.No" })}
                            placement="topRight"
                            onConfirm={() => {
                                dispatch(actions.saveInto({ id: record?.id }, actionType.DELETE, false));
                            }}
                        >
                            <button
                                type="button"
                                className="ast-icon-btn ast-icon-btn--danger"
                                title="Delete"
                                aria-label="Delete"
                            >
                                <DeleteOutlined />
                            </button>
                        </Popconfirm>
                    ) : null}
                </div>
            ),
        },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    ], [intl, profile, isDeletedTicketTab, isAdminUser, isCustomerUser, restoreTicket]);

    const expandedRowRender = (item) => {
        const columnItems: ColDef[] | any = [
            {
                title: "Sender",
                dataIndex: "type",
                width: 220,
                className: "noWrapCell",
                render: (_text: string, row: any) => {
                    const role = +row.type === 1 ? "Customer" : +row.type === 2 ? "Support" : "";
                    const name = ticketAnswerSenderName(row, item);
                    return (
                        <div>
                            {role ? <Tag color={+row.type === 1 ? "#ffc107" : "#F44336"}>{role}</Tag> : null}
                            <p style={{ margin: "6px 0 0" }}>
                                <strong>Sender:</strong> {name}
                            </p>
                        </div>
                    );
                },
            },
            {
                title: "Sent",
                dataIndex: "createdAt",
                width: 160,
                className: "noWrapCell",
                render: (_text: string, row: any) => {
                    if (!row?.createdAt) return "";
                    return (
                        <p style={{ margin: 0 }}>
                            <strong>Sent:</strong>{" "}
                            {moment(row.createdAt).utcOffset(600).format(dateTimeFormat)}
                        </p>
                    );
                },
            },
            {
                title: "Message",
                dataIndex: "message",
            },
            {
                title: "Media files",
                dataIndex: "attachFiles",
                render: (_text: string, row: any) => {
                    if (!row.attachFiles) return null;
                    try {
                        return JSON.parse(row.attachFiles).map((r: string, idx: number) => (
                            <Image key={`${r}-${idx}`} src={r} width={50} height={50} />
                        ));
                    } catch {
                        return null;
                    }
                },
                width: 220,
            },
        ];

        const data = [];
        for (let i = 0; i < item?.answers?.length; ++i) {
            data.push({
                ...item?.answers[i],
                key: i,
            });
        }
        return <TableWrapper
            columns={columnItems}
            dataSource={data}
            pagination={false}

            footer={() => {
                if (isDeletedTicketTab || +item.status === 1) {
                    return ""
                }
                return ((+item.sender === 1 && +profile.type === 3) || (+item.sender === 2 && +profile.type === 1)) ? <ButtonMR
                    onClick={() => {
                        handleOnClick(actionType.ADD_ITEM, { ticketId: item.id });
                    }}
                    className="btnLink"
                ><MessageOutlined /> Answer</ButtonMR> : ""
            }}
        />;
    }

    const handleOnClick = (action: string, row?: any): void => {
        if (action === actionType.SEARCH) {
            handleResetSearch(page, limit);
        } else {
            dispatch({ type: actions.MODAL, payload: { modalType: action, row } });
        }
    };

    useEffect(() => {
        if (success) {
            handleResetSearch(page, limit);
            if (showTicketDeletedTabs) void loadDeletedTicketCount();
            void loadStatusCounts();
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [success]);

    useEffect(() => {
        handleResetSearch(page, limit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [status]);

    useEffect(() => {
        setPage(1);
        handleResetSearch(1, limit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ticketListTab]);

    useEffect(() => {
        if (showTicketDeletedTabs) void loadDeletedTicketCount();
    }, [showTicketDeletedTabs, loadDeletedTicketCount]);

    useEffect(() => {
        if (!loading && showTicketDeletedTabs) void loadDeletedTicketCount();
        if (!loading) void loadStatusCounts();
    }, [loading, showTicketDeletedTabs, loadDeletedTicketCount, loadStatusCounts]);

    useEffect(() => {
        const urgent = (rows || []).filter((r: any) => +r?.priority === 1).length;
        setStatusCounts((prev) => ({ ...prev, urgent }));
    }, [rows]);

    const handleResetSearch = (pageNum: any = 1, limitNum: any = 100, orderBy: string = 'createdAt', orderValue: string = 'DESC') => {
        const listStatus = isDeletedTicketTab ? ticketStatus.DELETED : status;
        dispatch(
            actions.getData({
                keyword: keyword.trim(),
                page: pageNum,
                limit: limitNum,
                orderBy,
                orderValue,
                status: listStatus,
            })
        );
    };

    const onTableChange = (pagination: any, filters, sorter, extra): void => {
        setPage(pagination.current);
        setLimit(pagination.pageSize);
        handleResetSearch(pagination.current, pagination.pageSize, sorter?.field ?? 'createdAt', sorter?.order ? (sorter?.order === 'ascend' ? "ASC" : "DESC") : 'DESC');
    };
    const refreshDashboard = useCallback(() => {
        dispatch(dashboardActions.getData({ startDate: '', endDate: '' }));
    }, [dispatch]);

    const clearDeletedTickets = useCallback(async () => {
        setClearingDeleted(true);
        try {
            const visibleIds = (rows || [])
                .map((r: any) => +r?.id)
                .filter((n: number) => Number.isFinite(n) && n > 0);
            if (!visibleIds.length) {
                message.success("Deleted folder is already empty");
                return;
            }
            const res = await callAPIAsync(
                serviceType.COMMON,
                `${endPoint.TICKETS}/clear-deleted`,
                "PATCH",
                { ids: visibleIds },
            );
            if (res?.code === 1) {
                const clearedCount = +res?.data?.clearedCount || 0;
                const shownCount = visibleIds.length;
                const safeCount = Math.max(0, Math.min(clearedCount, shownCount));
                message.success(
                    safeCount
                        ? isAdminUser
                            ? `Permanently deleted ${safeCount} ticket${safeCount === 1 ? "" : "s"}`
                            : `Cleared ${safeCount} deleted ticket${safeCount === 1 ? "" : "s"}`
                        : "Deleted folder is already empty",
                );
                await refreshTicketList(page, limit);
                void loadDeletedTicketCount();
                refreshDashboard();
            } else {
                message.error(res?.message || "Could not clear deleted tickets");
            }
        } finally {
            setClearingDeleted(false);
        }
    }, [
        rows,
        isAdminUser,
        page,
        limit,
        refreshTicketList,
        loadDeletedTicketCount,
        refreshDashboard,
    ]);

    useEffect(() => {
        window.scrollTo({
            top: 0,
            left: 0,
            behavior: "smooth",
        });
        getFilter();
        handleResetSearch(page, limit);
        void loadStatusCounts();
        if (isAdminUser || isCustomerUser) {
            void (async () => {
                const res = await callAPIAsync(
                    serviceType.COMMON,
                    `${endPoint.TICKETS}/markAllTicketsOpened`,
                    'PATCH',
                    {},
                );
                if (res?.code === 1) {
                    refreshDashboard();
                }
            })();
        }
        return () => {
            dispatch(actions.clearData());
        };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const metrics: [string, number, string][] = [
        ["New", statusCounts.pending, "amber"],
        ["In Progress", statusCounts.inProgress, ""],
        ["Completed", statusCounts.completed, ""],
        ["Urgent (page)", statusCounts.urgent, "red"],
        ["Showing", +count || 0, ""],
    ];

    return (
        <Layout title="Tickets">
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
            <Form form={form} component={false}>
                <Form.Item name="disableAutoComplete" style={{ display: "none" }}>
                    <Input autoComplete="off" name="cp" />
                </Form.Item>
            </Form>

            <div className="ast-page">
                <header className="ast-heading">
                    <div style={{ display: "flex", alignItems: "center", gap: 16, minWidth: 0 }}>
                        <span className="ast-emblem" aria-hidden>
                            <CustomerServiceOutlined />
                        </span>
                        <div>
                            <h1>Tickets</h1>
                            <p>Track support messages, replies and ticket status across New, In Progress and Completed</p>
                        </div>
                    </div>
                    {canCreateTicket ? (
                        <button type="button" className="ast-primary" onClick={() => handleOnClick(actionType.ADD)}>
                            <PlusOutlined /> New ticket
                        </button>
                    ) : null}
                </header>

                <section className="ast-metrics" aria-label="Ticket summary">
                    {metrics.map(([label, value, tone]) => (
                        <article key={label} className={`ast-metric ${tone}`.trim()}>
                            <span>{label}</span>
                            <strong>{value}</strong>
                        </article>
                    ))}
                </section>

                <nav className="ast-tabs" aria-label="Ticket status sections">
                    {STATUS_TABS.map((tab) => (
                        <button
                            key={tab.key}
                            type="button"
                            className={status === tab.key && !isDeletedTicketTab ? "active" : ""}
                            onClick={() => {
                                setTicketListTab("active");
                                history.push(`/tickets?status=${tab.key}`);
                            }}
                        >
                            {tab.icon} {tab.label}
                            {tab.key === "2" ? ` (${statusCounts.pending})` : ""}
                            {tab.key === "3" ? ` (${statusCounts.inProgress})` : ""}
                            {tab.key === "1" ? ` (${statusCounts.completed})` : ""}
                        </button>
                    ))}
                </nav>

                <section className="ast-panel">
                    <div className="ast-toolbar">
                        <h2>{isDeletedTicketTab ? "Deleted" : statusTab.label}</h2>
                        <div className="ast-tools">
                            <label className="ast-search">
                                <SearchOutlined />
                                <input
                                    value={keyword}
                                    onChange={(e) => setKeyword(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === "Enter") {
                                            e.preventDefault();
                                            setPage(1);
                                            handleResetSearch(1, limit);
                                        }
                                    }}
                                    placeholder="Search tickets..."
                                />
                            </label>
                            <button
                                type="button"
                                onClick={() => {
                                    setPage(1);
                                    handleResetSearch(1, limit);
                                }}
                                disabled={loading}
                            >
                                <SearchOutlined /> Search
                            </button>
                            {isDeletedTicketTab && (isAdminUser || isCustomerUser) ? (
                                <Popconfirm
                                    title={
                                        <span>
                                            {isAdminUser
                                                ? "Permanently delete all tickets on this page?"
                                                : "Clear all deleted tickets?"}
                                            <div style={{ marginTop: 8, fontWeight: 400, fontSize: 12, color: "#595959" }}>
                                                {isAdminUser
                                                    ? "This permanently removes the tickets and cannot be undone. Only admins can hard-delete."
                                                    : "This hides them from your Deleted tab (soft clear). The data stays until an admin permanently deletes it."}
                                            </div>
                                        </span>
                                    }
                                    okText={isAdminUser ? "Delete permanently" : "Clear deleted"}
                                    okButtonProps={{ danger: true }}
                                    cancelText="Cancel"
                                    disabled={clearingDeleted || loading || deletedTicketCount === 0}
                                    onConfirm={() => void clearDeletedTickets()}
                                >
                                    <button
                                        type="button"
                                        disabled={clearingDeleted || loading || deletedTicketCount === 0}
                                    >
                                        <DeleteOutlined />
                                        {isAdminUser ? "Delete all on page" : "Clear deleted"}
                                    </button>
                                </Popconfirm>
                            ) : null}
                        </div>
                    </div>

                    {showTicketDeletedTabs ? (
                        <Tabs
                            className="sv-s360-tabs"
                            activeKey={ticketListTab}
                            onChange={(key) => setTicketListTab(key as TicketListTab)}
                            items={[
                                { key: "active", label: statusTab.label },
                                { key: "deleted", label: `Deleted (${deletedTicketCount})` },
                            ]}
                        />
                    ) : null}

                    <div className="ast-scroll ast-register-table-panel">
                        <TableComponent
                            heightTable="auto"
                            tableClassName="ast-register-table"
                            onTableChange={onTableChange}
                            columns={columns}
                            keys="id"
                            page={page}
                            count={count}
                            limit={limit}
                            data={rows}
                            loading={loading}
                            expandedRowRender={expandedRowRender}
                            totalUnit="tickets"
                        />
                    </div>
                </section>
            </div>

            {modalType && (modalType === actionType.ADD || modalType === actionType.UPDATE) ? (
                <TicketModal
                    title={modalType === actionType.ADD ? "Add new ticket" : "Update ticket"}
                    loadingAction={loadingAction}
                    data={row}
                    modalType={modalType}
                    isSuccess={success}
                    sites={sites}
                />
            ) : modalType && (modalType === actionType.ADD_ITEM || modalType === actionType.UPDATE_ITEM) ? (
                <TicketAnswerModal
                    title={modalType === actionType.ADD_ITEM ? "Add new answer" : "Update answer"}
                    loadingAction={loadingAction}
                    data={row}
                    modalType={modalType}
                    isSuccess={success}
                />
            ) : null}
        </Layout>
    );
};
export default Index;
