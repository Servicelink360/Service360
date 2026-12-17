import {
    CheckCircleOutlined,
    CopyOutlined,
    DeleteOutlined,
    EllipsisOutlined,
    EditOutlined,
    FileAddOutlined,
    SearchOutlined,
    TeamOutlined,
    ToolOutlined,
    UndoOutlined,
    UserOutlined,
    UserSwitchOutlined,
} from "@ant-design/icons";
import { StatusTag } from "@app/components/common/Common.styles";
import Layout from "@app/components/layout/Layout";
import { pageData } from "@app/config/data.config";
import { Button, Dropdown, Form, Input, Menu, Popconfirm, Tabs, Tooltip } from "antd";
import moment from "moment";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useIntl } from "react-intl";
import { useDispatch, useSelector } from "react-redux";
import { ColDef } from "ag-grid-community";
import actions from "@app/redux/admins/actions";
import TableComponent from "@app/components/common/Table/index";
import AdminModal from "@app/components/admins";
import CustomerModal from "@app/components/admins/customer";
import ResetPasswordModal from "@app/components/admins/reset-password";
import ChangeStatusModal from "@app/components/admins/change-status";
import AllUserModal from "@app/components/admins/all-user-task";
import { GlobalHotKeys } from "react-hotkeys";
import actionType from "../../constants/actionType";
import { useLocation } from "react-router-dom";
import { userType } from "../../constants/statusUser";
import endPoint from "../../constants/endPoint";
import { useDeletedTab } from "../../library/hooks/useDeletedTab";
import { formatAuDateTime } from "@app/library/helpers/australianDatetime";
import "../shared/directory-s360.css";

const USERS_LIST_PAGE_LIMIT = 100;

function formatListDateTime(value?: string | Date | null): string {
    return formatAuDateTime(value);
}

/** Map URL path to users API type (1 customer, 2 staff, 3 admin). Sidebar uses /admins. */
function userListTypeFromPath(pathname: string): number {
    if (pathname === "/staff" || pathname === "/staffs") {
        return userType.STAFF;
    }
    if (pathname === "/customers" || pathname === "/customer") {
        return userType.CUSTOMER;
    }
    if (pathname === "/admin" || pathname === "/admins") {
        return userType.ADMIN;
    }
    return 0;
}

function directoryChromeForType(type: number): {
    layoutTitle: string;
    title: string;
    subtitle: string;
    newLabel: string;
} {
    if (type === userType.STAFF) {
        return {
            layoutTitle: "sidebar.staff",
            title: "Staff",
            subtitle: "Manage staff accounts and access.",
            newLabel: "New Staff",
        };
    }
    if (type === userType.CUSTOMER) {
        return {
            layoutTitle: "sidebar.customers",
            title: "Customers",
            subtitle: "Manage customer accounts and companies.",
            newLabel: "New Customer",
        };
    }
    return {
        layoutTitle: "sidebar.admins",
        title: "Admins",
        subtitle: "Manage administrator accounts.",
        newLabel: "New Admin",
    };
}

const Index: React.FC = () => {
    const [limit, setLimit] = useState(USERS_LIST_PAGE_LIMIT);
    const [page, setPage] = useState(pageData);
    const [form] = Form.useForm();
    const intl = useIntl();
    const location = useLocation();
    const type = userListTypeFromPath(location.pathname);
    const chrome = directoryChromeForType(type);
    const {
        loading,
        rows,
        row,
        success,
        modalType,
        count,
        loadingAction,
        roles,
        companies,
    } = useSelector((state: any) => state?.admins);
    const dispatch = useDispatch();
    const { listTab, setListTab, isDeletedTab, deletedCount, refreshDeletedCount } =
        useDeletedTab(endPoint.USERS, { type });
    const prevTypeRef = useRef(type);
    const activeTabLabel =
        type === userType.CUSTOMER ? "Customers" : type === userType.STAFF ? "Staff" : "Admins";

    const handleResetSearch = async (
        pageArg: number = 1,
        limitArg: number = USERS_LIST_PAGE_LIMIT,
        orderBy: string = "id",
        orderValue: string = "DESC",
    ) => {
        const formData = await form.validateFields();
        dispatch(
            actions.getData({
                keyword: formData?.Name ? formData?.Name?.trim() : "",
                page: pageArg,
                limit: limitArg,
                type,
                orderBy,
                orderValue,
                // Active tab excludes soft-deleted (status 4); Deleted tab lists only those.
                ...(isDeletedTab ? { status: "deleted" } : {}),
            }),
        );
    };

    const resetFilters = () => {
        form.setFieldsValue({ Name: undefined });
        setPage(pageData);
        void handleResetSearch(pageData, limit, "id", "DESC");
    };

    const onTableChange = (pagination: any, filters, sorter): void => {
        setPage(pagination.current);
        setLimit(pagination.pageSize);
        const sortField =
            sorter?.field ||
            sorter?.columnKey ||
            (Array.isArray(sorter) ? sorter[0]?.field || sorter[0]?.columnKey : null) ||
            "id";
        const sortOrder = Array.isArray(sorter) ? sorter[0]?.order : sorter?.order;
        handleResetSearch(
            pagination.current,
            pagination.pageSize,
            String(sortField || "id"),
            sortOrder ? (sortOrder === "ascend" ? "ASC" : "DESC") : "DESC",
        );
    };

    const handleOnClick = (data: string, rowArg?: any): void => {
        if (data === actionType.ADD) {
            dispatch({ type: actions.MODAL, payload: { modalType: actionType.ADD, row: null } });
        } else if (data === actionType.UPDATE) {
            dispatch({ type: actions.MODAL, payload: { modalType: actionType.UPDATE, row: rowArg } });
        } else if (data === actionType.RESET_PASSWORD) {
            dispatch({
                type: actions.MODAL,
                payload: { modalType: actionType.RESET_PASSWORD, row: rowArg },
            });
        } else if (data === actionType.CHANGE_STATUS) {
            dispatch({
                type: actions.MODAL,
                payload: { modalType: actionType.CHANGE_STATUS, row: rowArg },
            });
        } else if (data === actionType.VIEW_ALL) {
            dispatch({ type: actions.MODAL, payload: { modalType: actionType.VIEW_ALL, row: rowArg } });
        } else {
            handleResetSearch(page, limit);
        }
    };

    const columns: ColDef[] | any = useMemo(
        () => [
            {
                title: "Full Name",
                dataIndex: "fullName",
                width: 200,
                sorter: true,
            },
            {
                title: "Email",
                dataIndex: "email",
                width: 200,
                sorter: true,
            },
            ...(type === userType.CUSTOMER
                ? [
                      {
                          title: "Company",
                          key: "company",
                          width: 200,
                          ellipsis: true,
                          render: (_text: string, record: any) => {
                              const name =
                                  record?.customerInfo?.company?.name ||
                                  record?.customerInfo?.companyName ||
                                  record?.companyName ||
                                  "";
                              return name || "—";
                          },
                      },
                  ]
                : type === userType.STAFF
                  ? [
                        {
                            title: "Customer",
                            key: "customer",
                            dataIndex: "customer",
                            width: 220,
                            ellipsis: true,
                            sorter: true,
                            render: (_text: string, record: any) => {
                                const name =
                                    record?.customerLabel ||
                                    record?.staffInfo?.companyName ||
                                    record?.companyName ||
                                    "";
                                return String(name || "").trim() || "—";
                            },
                        },
                    ]
                  : []),
            {
                title: "Status",
                dataIndex: "status",
                key: "status",
                sorter: true,
                width: 100,
                render: (_text: string, record: any) => {
                    if (+record.status === 4) {
                        return <StatusTag className="draft">Deleted</StatusTag>;
                    }
                    if (+record.status === 1) {
                        return <StatusTag className="publish">Active</StatusTag>;
                    }
                    return <StatusTag className="draft">Inactive</StatusTag>;
                },
            },
            {
                title: "Created by",
                width: 160,
                dataIndex: "createdAt",
                sorter: true,
                render: (_text: string, record: any) => {
                    return (
                        <>
                            <p>{record.createdUser ? record.createdUser?.fullName : ""}</p>
                            <p>{formatListDateTime(record.createdAt)}</p>
                        </>
                    );
                },
            },
            {
                title: "Updated by",
                width: 160,
                dataIndex: "updatedAt",
                sorter: true,
                render: (_text: string, record: any) => {
                    return (
                        <>
                            <p>{record.updatedUser ? record.updatedUser?.fullName : ""}</p>
                            <p>{formatListDateTime(record.updatedAt)}</p>
                        </>
                    );
                },
            },
            {
                title: intl.formatMessage({ id: "table.column.action" }),
                width: 90,
                fixed: "right",
                align: "right" as const,
                dataIndex: "action",
                render: (_text: string, record: any) => {
                    const moreItems: React.ReactNode[] = [];
                    const canDelete =
                        record?.username !== "admin" && +record?.id !== 1;

                    if (isDeletedTab) {
                        moreItems.push(
                            <Menu.Item key="restore" icon={<UndoOutlined />}>
                                <Popconfirm
                                    title="Restore this account?"
                                    okText="Restore"
                                    cancelText={intl.formatMessage({ id: "button.No" })}
                                    placement="topRight"
                                    onConfirm={() => {
                                        dispatch(
                                            actions.saveInto(
                                                { id: record?.id },
                                                actionType.RESTORE,
                                                false,
                                            ),
                                        );
                                    }}
                                >
                                    <span>Restore</span>
                                </Popconfirm>
                            </Menu.Item>,
                        );
                    } else {
                        if (type === userType.CUSTOMER) {
                            moreItems.push(
                                <Menu.Item
                                    key="duplicate"
                                    icon={<CopyOutlined />}
                                    onClick={() => {
                                        dispatch(
                                            actions.saveInto(
                                                { id: record?.id },
                                                actionType.DUPLICATE,
                                                false,
                                            ),
                                        );
                                    }}
                                >
                                    Duplicate
                                </Menu.Item>,
                            );
                        }
                        moreItems.push(
                            <Menu.Item
                                key="reset-password"
                                icon={<UserSwitchOutlined />}
                                onClick={() => handleOnClick(actionType.RESET_PASSWORD, record)}
                            >
                                Reset password
                            </Menu.Item>,
                            <Menu.Item
                                key="change-status"
                                icon={<ToolOutlined />}
                                onClick={() => handleOnClick(actionType.CHANGE_STATUS, record)}
                            >
                                Change status
                            </Menu.Item>,
                        );
                    }

                    if (canDelete) {
                        moreItems.push(
                            <Menu.Item key="delete" icon={<DeleteOutlined />} danger>
                                <Popconfirm
                                    title={
                                        !isDeletedTab
                                            ? "Move this account to Deleted? They can no longer sign in. You can restore them from the Deleted tab."
                                            : +record?.type === userType.CUSTOMER
                                              ? "Permanently delete this customer? Only their job-site lines and reports are removed. Other customers are not affected."
                                              : +record?.type === userType.STAFF
                                                ? "Permanently delete this staff member? Their site assignments and tasks are removed. Other staff are not affected."
                                                : "Permanently delete this admin user?"
                                    }
                                    okText={isDeletedTab ? "Delete permanently" : "Move to Deleted"}
                                    cancelText={intl.formatMessage({ id: "button.No" })}
                                    placement="topRight"
                                    onConfirm={() => {
                                        dispatch(
                                            actions.saveInto(
                                                { id: record?.id },
                                                actionType.DELETE,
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
                            {!isDeletedTab ? (
                                <Tooltip title="Edit">
                                    <button
                                        type="button"
                                        className="sv-s360-action-btn sv-s360-action-btn--view"
                                        aria-label="Edit"
                                        onClick={() => handleOnClick(actionType.UPDATE, record)}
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
        ],
        [type, dispatch, intl, isDeletedTab],
    );

    useEffect(() => {
        if (success) {
            handleResetSearch(page, limit);
            void refreshDeletedCount();
        }
    }, [success]);

    // Loads on mount, when the route type changes (staff / customers / admins), and when the
    // Active | Deleted tab changes. Changing route type always returns to the Active tab.
    useEffect(() => {
        if (prevTypeRef.current !== type) {
            prevTypeRef.current = type;
            if (listTab !== "active") {
                setListTab("active");
                return;
            }
        }
        window.scrollTo({
            top: 0,
            left: 0,
            behavior: "smooth",
        });
        setPage(pageData);
        setLimit(USERS_LIST_PAGE_LIMIT);
        handleResetSearch(pageData, USERS_LIST_PAGE_LIMIT);
        return () => {
            dispatch(actions.clearData());
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [type, listTab]);

    const metrics = [
        {
            label: "Total",
            value: count ?? 0,
            tone: "blue" as const,
            icon: <TeamOutlined />,
        },
        ...(!isDeletedTab
            ? [
                  {
                      label: "Active",
                      value: count ?? 0,
                      tone: "green" as const,
                      icon: <CheckCircleOutlined />,
                  },
              ]
            : []),
    ];

    return (
        <Layout title={chrome.layoutTitle}>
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
                            <UserOutlined />
                        </span>
                        <div>
                            <h1>{chrome.title}</h1>
                            <p>{chrome.subtitle}</p>
                        </div>
                    </div>
                    {!isDeletedTab ? (
                        <button
                            type="button"
                            className="sv-s360-primary"
                            onClick={() => handleOnClick(actionType.ADD)}
                        >
                            <FileAddOutlined /> {chrome.newLabel}
                        </button>
                    ) : null}
                </header>

                <section className="sv-s360-metrics" aria-label={`${chrome.title} summary`}>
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
                            { key: "active", label: activeTabLabel },
                            { key: "deleted", label: `Deleted (${deletedCount})` },
                        ]}
                    />

                    <Form form={form} layout="vertical" className="sv-s360-toolbar">
                        <Form.Item name="disableAutoComplete" style={{ display: "none" }}>
                            <Input autoComplete="off" name="cp" />
                        </Form.Item>
                        <Form.Item name="Name" label="Keyword">
                            <Input
                                allowClear
                                maxLength={200}
                                placeholder={`Search ${activeTabLabel.toLowerCase()}...`}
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
            {modalType ? (
                modalType === actionType.RESET_PASSWORD ? (
                    <ResetPasswordModal
                        title="Change password"
                        loadingAction={loadingAction}
                        data={row}
                        modalType={modalType}
                        isSuccess={success}
                    />
                ) : modalType === actionType.CHANGE_STATUS ? (
                    <ChangeStatusModal
                        title={"Change status"}
                        loadingAction={loadingAction}
                        data={row}
                        modalType={modalType}
                        isSuccess={success}
                    />
                ) : modalType === actionType.VIEW_ALL ? (
                    <AllUserModal
                        title={row.fullName}
                        loadingAction={loadingAction}
                        data={row}
                        modalType={modalType}
                        isSuccess={success}
                        staffId={row.id}
                        roles={undefined}
                    />
                ) : type === 1 ? (
                    <CustomerModal
                        type={type}
                        title={
                            modalType === actionType.ADD ? "Add new customer" : "Update customer"
                        }
                        loadingAction={loadingAction}
                        data={row}
                        roles={roles}
                        companies={companies}
                        modalType={modalType}
                        isSuccess={success}
                    />
                ) : (
                    <AdminModal
                        type={type}
                        title={
                            modalType === actionType.ADD
                                ? type === 2
                                    ? "Add new Staff"
                                    : "Add new Admin"
                                : type === 2
                                  ? "Update Staff"
                                  : "Update Admin"
                        }
                        loadingAction={loadingAction}
                        data={row}
                        roles={roles}
                        companies={companies}
                        modalType={modalType}
                        isSuccess={success}
                    />
                )
            ) : (
                ""
            )}
        </Layout>
    );
};
export default Index;
