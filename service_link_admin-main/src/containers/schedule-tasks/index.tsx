import {
    CalendarOutlined,
    ClockCircleOutlined,
    DeleteOutlined,
    EditOutlined,
    EyeOutlined,
    FileAddOutlined,
    FileDoneOutlined,
    FilePdfOutlined,
    FileSyncOutlined,
    MailOutlined,
    SearchOutlined,
    UndoOutlined,
} from "@ant-design/icons";
import { ActionBtn, Fieldset } from "@app/components/common/Common.styles";
import Layout from "@app/components/layout/Layout";
import { dateFormat, dateTimeFormat, pageData } from "@app/config/data.config";
import urlConfig from "@app/config/site.config";
import { FaultMedia, isFaultVideoUrl } from "@app/components/report-faults/fault-media";
import { Button, Col, Form, Image, Modal, Tag, Row, Popconfirm, Tabs, Tooltip, message } from "antd";
import moment from "moment";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Link, useHistory } from "react-router-dom";
import { ColDef } from "ag-grid-community";
import actions from "@app/redux/tasks/actions";
import TableComponent from "@app/components/common/Table/index";
import { ButtonMR } from "@app/components/common/container.style";
import { dJobStatus, userType } from "../../constants/statusUser";
import endPoint from "../../constants/endPoint";
import serviceType from "../../constants/serviceType";
import { callAPIAsync } from "../../library/helpers/api";
import FormSelect from "@app/components/common/FormItem/Select";
import DateTimePicker from "../../components/common/FormItem/DateTimePicker";
import actionType from "../../constants/actionType";
import intl from "../../library/helpers/intlProvider";
import { notification } from "../../components";
import UserTaskModal from "@app/components/schedule-tasks/user-job-create-report";
import TaskModal from "@app/components/schedule-tasks";
import { checkRole } from "../../library/helpers/utility";
import "../shared/directory-s360.css";
import "../staff-my-tasks/staff-my-tasks.css";
import "../assets/asset-register.css";

const closeTaskModal = { modalType: null, row: null };

const cleanText = (value?: string | null) => String(value || "").trim();

const parseMediaUrls = (task: any): string[] => {
    const urls: string[] = [];
    const push = (value: unknown) => {
        if (!value) return;
        if (Array.isArray(value)) {
            value.forEach((item) => {
                if (typeof item === "string" && item.trim()) urls.push(item.trim());
                else if (item && typeof item === "object" && (item as any).url) {
                    urls.push(String((item as any).url).trim());
                }
            });
            return;
        }
        if (typeof value === "string") {
            const raw = value.trim();
            if (!raw) return;
            try {
                push(JSON.parse(raw));
            } catch {
                if (/^https?:\/\//i.test(raw) || raw.startsWith("/")) urls.push(raw);
            }
        }
    };
    push(task?.images);
    push(task?.attachFiles);
    if (Array.isArray(task?.items)) {
        for (const item of task.items) {
            const type = String(item?.type || "").toUpperCase();
            if (type === "IMAGE" || type === "IMAGES" || type === "PHOTO" || type === "MEDIA") {
                push(item?.value);
            }
        }
    }
    return [...new Set(urls.filter(Boolean))];
};

const scheduleWhen = (task: any) => {
    if (!task?.startTime) return "—";
    const day = moment(task.startTime).utcOffset("+10:00").format(dateFormat);
    const from = moment(task.startTime).utcOffset("+10:00").format("HH:mm");
    const to = task.endTime ? moment(task.endTime).utcOffset("+10:00").format("HH:mm") : "";
    return to ? `${day} · ${from}–${to}` : `${day} · ${from}`;
};

const scheduleStatusTag = (status: number) => {
    if (status === dJobStatus.NEW || status === dJobStatus.PENDING) {
        return <Tag color="#ffc107">Pending</Tag>;
    }
    if (status === dJobStatus.INPROGRESS) return <Tag color="#F44336">In progress</Tag>;
    if (status === dJobStatus.COMPLETED) return <Tag color="#4caf50">Completed</Tag>;
    if (status === dJobStatus.DELETED) return <Tag>Deleted</Tag>;
    return <Tag>—</Tag>;
};

const taskStaffName = (task: any) =>
    cleanText(task?.staff?.fullName) ||
    cleanText(task?.updatedUser?.fullName) ||
    '—';

const completedAtLabel = (task: any) => {
    const at = task?.checkOut || task?.updatedAt;
    return at ? moment(at).utcOffset('+10:00').format(dateTimeFormat) : '';
};

const TaskToday: React.FC = () => {
    const [form] = Form.useForm();
    const { loading, count, modalType, row, loadingAction, reportTemplates, success, customers, rows } = useSelector((state: any) => state?.tasks);
    const dispatch = useDispatch();
    const history = useHistory();
    const [sites, setSites] = useState([]);
    const [services, setServices] = useState([]);
    const [limit, setLimit] = useState(100);
    const [page, setPage] = useState(pageData);
    const [date, setDate] = useState(new Date());
    const [pdfBusyId, setPdfBusyId] = useState<number | null>(null);
    const [registerListTab, setRegisterListTab] = useState<'active' | 'deleted'>('active');
    const [deletedCount, setDeletedCount] = useState(0);

    const profile = useMemo(() => {
        try {
            const raw = localStorage.getItem('profile');
            return raw ? JSON.parse(raw) : null;
        } catch {
            return null;
        }
    }, []);
    const canCreate = !!(profile && +profile.type === userType.ADMIN);
    const isDeletedTab = canCreate && registerListTab === 'deleted';

    const openTaskPdfFromDb = useCallback(async (taskId: number) => {
        if (!taskId) return;
        setPdfBusyId(taskId);
        const hide = message.loading('Generating PDF from database…', 0);
        try {
            const token = localStorage.getItem('id_token') || '';
            const res = await fetch(
                `${urlConfig.orderApiURL}${endPoint.USER_TASKS}/${taskId}/pdf`,
                {
                    method: 'GET',
                    headers: { Authorization: `Bearer ${token}` },
                },
            );
            if (!res.ok) {
                let msg = 'Could not generate PDF';
                try {
                    const body = await res.json();
                    if (body?.message) msg = body.message;
                } catch {
                    /* ignore */
                }
                notification('error', msg, '');
                return;
            }
            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            window.open(url, '_blank', 'noopener,noreferrer');
            setTimeout(() => URL.revokeObjectURL(url), 60_000);
        } catch (e) {
            notification('error', (e as Error)?.message || 'Could not generate PDF', '');
        } finally {
            hide();
            setPdfBusyId(null);
        }
    }, []);

    const getFilter = async () => {
        const res = await callAPIAsync(serviceType.COMMON, endPoint.JOB_SITES + "/getSites", 'GET');
        if (res && res.data) {
            setSites(res.data)
        }
    }

    useEffect(() => {
        if (success) {
            handleOnClick(actionType.SEARCH)
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [success]);


    const getUserTasks = async (
        siteId: number,
        serviceId: string,
        month: number,
        year: number,
        ipage?: number,
        ilimit?: number,
        listTab: 'active' | 'deleted' = registerListTab,
    ) => {
        dispatch(
            actions.getData({
                siteId: siteId ? siteId : 0,
                serviceId: serviceId ? serviceId : '',
                month,
                year,
                page: ipage ? ipage : page,
                limit: ilimit ? ilimit : limit,
                ...(listTab === 'deleted' ? { status: 'deleted' } : {}),
            }),
        );
    };

    const loadDeletedCount = useCallback(async () => {
        if (!canCreate) {
            setDeletedCount(0);
            return;
        }
        const siteId = form.getFieldValue('siteId');
        const serviceId = form.getFieldValue('serviceId');
        const res = await callAPIAsync(
            serviceType.COMMON,
            `${endPoint.USER_TASKS}/getCountUserTasksByUserId`,
            'GET',
            {
                siteId: siteId ? siteId : 0,
                serviceId: serviceId ? serviceId : '',
                month: +moment(date).format('MM'),
                year: +moment(date).format('YYYY'),
                status: 'deleted',
            },
        );
        if (res?.code === 1) {
            const n = typeof res.data === 'number' ? res.data : +(res?.data?.count ?? 0);
            setDeletedCount(Number.isFinite(n) ? n : 0);
        } else {
            setDeletedCount(0);
        }
    }, [canCreate, date, form]);

    useEffect(() => {
        getFilter()
        form.setFieldsValue({ month: moment() })
        window.scrollTo({
            top: 0,
            left: 0,
            behavior: "smooth",
        });
        handleOnClick(actionType.SEARCH)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    useEffect(() => {
        if (canCreate) void loadDeletedCount();
    }, [canCreate, loadDeletedCount, success, registerListTab]);

    const restoreTask = async (taskId: number) => {
        const res = await callAPIAsync(
            serviceType.COMMON,
            `${endPoint.USER_TASKS}/${taskId}/restore`,
            'PATCH',
            {},
        );
        if (res?.code !== 1) {
            message.error(res?.message || 'Could not restore task');
            return;
        }
        message.success('Task restored');
        const siteId = form.getFieldValue('siteId');
        const serviceId = form.getFieldValue('serviceId');
        void getUserTasks(
            siteId,
            serviceId,
            +moment(date).format('MM'),
            +moment(date).format('YYYY'),
            page,
            limit,
            registerListTab,
        );
        void loadDeletedCount();
    };

    let userColumn = [];

    if (profile && profile.type === userType.STAFF) {
        userColumn = [{
            title: 'Action',
            align: 'center',
            dataIndex: "action",
            width: 120,
            className: 'nowarp',
            render: (text: string, row: any) => {
                if (+row.status === 0)
                    return <Popconfirm
                        title={"do you want to check in?"}

                        okText={intl.formatMessage({ id: "button.Yes" })}
                        cancelText={intl.formatMessage({ id: "button.No" })}
                        placement="topRight"
                        onConfirm={(e) => { dispatch(actions.saveInto({ ...row, status: 3 }, actionType.CHECK_IN, false)); }}
                    >
                        <ActionBtn type="primary" >Check in</ActionBtn>
                    </Popconfirm>
                else if (row.status === dJobStatus.INPROGRESS)
                    return <>
                        <ActionBtn type="secondary" style={{ marginBottom: 6 }} onClick={() => { handleOnClick(actionType.CREATE_REPORT, row); }} >{row.items && row.items.length > 0 ? "Update report" : "Create report"}</ActionBtn>
                        <Popconfirm
                            title={"Are you sure you want to change to completed?"}
                            okText={intl.formatMessage({ id: "button.Yes" })}
                            cancelText={intl.formatMessage({ id: "button.No" })}
                            placement="topRight"
                            onConfirm={(e) => {
                                if (!row.items || row.items.length === 0) {
                                    notification('error', 'Please create a report first')
                                    return;
                                }
                                dispatch(actions.saveInto({ ...row, status: 1 }, actionType.CHECK_OUT, false));
                            }}
                        >
                            <ActionBtn type="secondary" style={{ backgroundColor: "#F44336" }}>Check out</ActionBtn>
                        </Popconfirm>

                    </>
                else return <ActionBtn type="secondary" style={{ marginBottom: 6 }} onClick={() => { handleOnClick(actionType.VIEW, row); }} >{"View report"}</ActionBtn>

            },
        }];
    } else {
        userColumn = [{
            title: 'Staff',
            dataIndex: "staff.fullName",
            width: 200,
            render: (text: string, row: any) => {
                return row?.staff?.fullName
            }
        }]
    }

    const handleOnClick = (modalType: string, row?: any): void => {
        if (modalType === actionType.CREATE_REPORT || modalType === actionType.VIEW || modalType === actionType.ADD || modalType === actionType.UPDATE) {
            dispatch({ type: actions.MODAL, payload: { modalType, row } });
        } else {
            const siteId = form.getFieldValue('siteId');
            const serviceId = form.getFieldValue('serviceId');
            getUserTasks(siteId, serviceId, +moment(date).format('MM'), +moment(date).format('YYYY'))
        }
    };
    const actionColumn = profile && profile.type !== userType.ADMIN ? [] : [{
        title: intl.formatMessage({ id: "table.column.action" }),
        width: isDeletedTab ? 120 : 160,
        fixed: "right",
        align: 'center',
        dataIndex: "action",
        render: (text: string, record: any) => {
            if (record.type !== 'DYNAMIC')
                return "";
            if (isDeletedTab) {
                return (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                        <Tooltip title="Restore">
                            <Popconfirm
                                title="Restore this task to Schedule?"
                                okText="Restore"
                                cancelText={intl.formatMessage({ id: "button.No" })}
                                placement="topRight"
                                onConfirm={() => void restoreTask(+record.id)}
                            >
                                <Button type="link" icon={<UndoOutlined />} aria-label="Restore task" />
                            </Popconfirm>
                        </Tooltip>
                        <Popconfirm
                            title="Permanently delete this task?"
                            okText="Delete permanently"
                            cancelText={intl.formatMessage({ id: "button.No" })}
                            placement="topRight"
                            onConfirm={() => {
                                dispatch(actions.saveInto({ id: record?.id }, actionType.DELETE, false));
                            }}
                        >
                            <button className="btnDelete"><DeleteOutlined /></button>
                        </Popconfirm>
                    </div>
                );
            }
            return <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                <Tooltip title="View">
                    <ButtonMR
                        className="btnLink"
                        onClick={() => handleOnClick(actionType.VIEW, record)}
                    >
                        <EyeOutlined />
                    </ButtonMR>
                </Tooltip>
                <Tooltip title="Generate PDF from database">
                    <Button
                        type="link"
                        icon={<FilePdfOutlined />}
                        loading={pdfBusyId === +record.id}
                        disabled={!record?.id || pdfBusyId === +record.id}
                        onClick={() => void openTaskPdfFromDb(+record.id)}
                    />
                </Tooltip>
                <Tooltip title="Message about this task">
                    <Link to={`/messages?userTaskId=${record.id}`}>
                        <Button
                            type="link"
                            icon={<MailOutlined />}
                            aria-label="Message about this task"
                        />
                    </Link>
                </Tooltip>
                {
                    checkRole('ADMIN') || checkRole('EDIT') ? (
                        <Tooltip title="Edit assignment">
                            <ButtonMR
                                onClick={() => { handleOnClick(actionType.UPDATE, record); }}
                                className="btnLink"
                            >
                                <EditOutlined />
                            </ButtonMR>
                        </Tooltip>
                    ) : ""
                }
                {+record.status === dJobStatus.COMPLETED &&
                (checkRole('ADMIN') || checkRole('EDIT')) ? (
                    <Tooltip title="Reopen task">
                        <Popconfirm
                            title="Reopen this completed task?"
                            okText={intl.formatMessage({ id: "button.Yes" })}
                            cancelText={intl.formatMessage({ id: "button.No" })}
                            placement="topRight"
                            onConfirm={() => {
                                dispatch(
                                    actions.saveInto(
                                        { id: record?.id, status: dJobStatus.PENDING },
                                        actionType.UPDATE,
                                        false,
                                    ),
                                );
                            }}
                        >
                            <Button type="link" icon={<UndoOutlined />} aria-label="Reopen task" />
                        </Popconfirm>
                    </Tooltip>
                ) : null}
                <Popconfirm
                    title={
                        <div>
                            <div>Move this task to Deleted?</div>
                            <div style={{ marginTop: 6, fontSize: 12, color: '#6b7280' }}>
                                You can restore or permanently delete it later from the Deleted tab.
                            </div>
                        </div>
                    }
                    okText="Move to Deleted"
                    cancelText={intl.formatMessage({ id: "button.No" })}
                    placement="topRight"
                    onConfirm={(e) => {
                        dispatch(actions.saveInto({ id: record?.id }, actionType.DELETE, false));
                    }}
                >
                    <button className="btnDelete"  ><DeleteOutlined /> </button>
                </Popconfirm>
            </div>
        },
    }]
    const columns: ColDef[] | any = useMemo(() => userColumn.concat([
        {
            title: 'Task',
            dataIndex: "taskName",
            width: 250,
            render: (text: string, row: any) => {
                return row.taskName
            },
        },
        {
            title: 'Job Site',
            dataIndex: "siteName",
            width: 250,
            render: (text: string, row: any) => {
                return row.siteName
            },
        },
        {
            title: 'Service',
            dataIndex: "serviceName",
            width: 250,
            render: (text: string, row: any) => {
                return row.serviceName
            },
        },
        {
            title: 'Customer',
            dataIndex: "customerName",
            width: 250,
            render: (text: string, row: any) => {
                return row.customerName
            },
        },
        {
            title: "Time",
            dataIndex: "taskName",
            className: 'noWrapCell',
            render: (text: string, row: any) => {
                if (row.type === 'DYNAMIC') {
                    return <>
                        <p>Start:<b>  {moment(row.startTime).utcOffset("+10:00").format(dateTimeFormat)}</b></p>
                        <p>End:<b>  {moment(row.endTime).utcOffset("+10:00").format(dateTimeFormat)}</b></p>
                    </>
                }
                return <>
                    <p>Day: <b> {moment(row.startTime).utcOffset("+10:00").format(dateFormat)}</b></p>
                    <p>Time:<b> {moment(row.startTime).utcOffset("+10:00").format('HH:mm') + " - " + moment(row.endTime).utcOffset("+10:00").format('HH:mm')}</b></p>
                </>
            },
            width: 180,
        },
        {
            title: 'Status',
            dataIndex: "status",
            width: 100,
            render: (text: string, row: any) => {
                if (+row.status === dJobStatus.NEW)
                    return <Tag style={{ cursor: 'pointer' }} color="gray">New</Tag>
                if (+row.status === dJobStatus.PENDING)
                    return <Tag style={{ cursor: 'pointer' }} color="#ffc107">Pending</Tag>
                if (+row.status === dJobStatus.INPROGRESS)
                    return <Tag style={{ cursor: 'pointer' }} color="#F44336">In progress</Tag>
                if (+row.status === dJobStatus.DELETED)
                    return <Tag style={{ cursor: 'pointer' }} color="default">Deleted</Tag>
                if (+row.status === dJobStatus.COMPLETED)
                    return <Tag style={{ cursor: 'pointer' }} color="#4caf50">Completed</Tag>
                return <Tag>—</Tag>
            },
        }
    ].concat(actionColumn)), [actionColumn, userColumn]);

    const onChange = (date) => {
        setDate(date);

    }

    const onTableChange = (pagination: any, filters, sorter, extra): void => {
        setPage(pagination.current);
        setLimit(pagination.pageSize);
        const siteId = form.getFieldValue('siteId');
        const serviceId = form.getFieldValue('serviceId');
        getUserTasks(siteId, serviceId, +moment(date).format('MM'), +moment(date).format('YYYY'), pagination.current, pagination.pageSize)
    };

    const getDataInit = useCallback(async (payload?: string) => {
        dispatch(actions.getDataInit(payload));
    }, [dispatch]);

    const metrics: [string, number, string][] = [
        ["Showing", +count || 0, ""],
    ];

    return (
        <Layout title="Schedule tasks">
            <div className="ast-page">
                <header className="ast-heading">
                    <div style={{ display: "flex", alignItems: "center", gap: 16, minWidth: 0 }}>
                        <span className="ast-emblem" aria-hidden>
                            <CalendarOutlined />
                        </span>
                        <div>
                            <h1>Schedule tasks</h1>
                            <p>Plan and assign site tasks by month, job site and service</p>
                        </div>
                    </div>
                    {canCreate && !isDeletedTab ? (
                        <button type="button" className="ast-primary" onClick={() => handleOnClick(actionType.ADD)}>
                            <FileAddOutlined /> New
                        </button>
                    ) : null}
                </header>

                <section className="ast-metrics" aria-label="Schedule summary">
                    {metrics.map(([label, value, tone]) => (
                        <article key={label} className={`ast-metric ${tone}`.trim()}>
                            <span>{label}</span>
                            <strong>{value}</strong>
                        </article>
                    ))}
                </section>

                <nav className="ast-tabs" aria-label="Task sections">
                    <button type="button" onClick={() => history.push("/task-today?status=p")}>
                        <ClockCircleOutlined /> Pending
                    </button>
                    <button type="button" onClick={() => history.push("/task-today?status=i")}>
                        <FileSyncOutlined /> In Progress
                    </button>
                    <button type="button" onClick={() => history.push("/task-today?status=s")}>
                        <FileDoneOutlined /> Completed
                    </button>
                    <button type="button" className="active">
                        <CalendarOutlined /> Schedule tasks
                    </button>
                </nav>

                <section className="ast-panel">
                    <div className="ast-toolbar">
                        <h2>{isDeletedTab ? 'Deleted' : 'Schedule'}</h2>
                        <div className="ast-tools">
                            <button
                                type="button"
                                onClick={() => handleOnClick(actionType.SEARCH)}
                                disabled={loading}
                            >
                                <SearchOutlined /> Search
                            </button>
                        </div>
                    </div>

                    {canCreate ? (
                        <Tabs
                            className="sv-s360-tabs"
                            activeKey={registerListTab}
                            onChange={(key) => {
                                const next = key as 'active' | 'deleted';
                                setRegisterListTab(next);
                                setPage(pageData);
                                const siteId = form.getFieldValue('siteId');
                                const serviceId = form.getFieldValue('serviceId');
                                void getUserTasks(
                                    siteId,
                                    serviceId,
                                    +moment(date).format('MM'),
                                    +moment(date).format('YYYY'),
                                    pageData,
                                    limit,
                                    next,
                                );
                                void loadDeletedCount();
                            }}
                            items={[
                                { key: 'active', label: 'Schedule' },
                                { key: 'deleted', label: `Deleted (${deletedCount})` },
                            ]}
                        />
                    ) : null}

                    <Form form={form} layout="vertical" style={{ marginBottom: 12 }}>
                        <Row gutter={[12, 8]}>
                            <Col md={5} xs={24}>
                                <Fieldset>
                                    <DateTimePicker onChange={onChange} picker="month" name={"month"} label={"Month"} className="break-line" format="" />
                                </Fieldset>
                            </Col>
                            <Col md={5} xs={24}>
                                <Fieldset>
                                    <FormSelect
                                        name="siteId"
                                        allowClear={true}
                                        label={"Job Site"}
                                        options={sites}
                                        className="break-line"
                                        optionValue={"id"}
                                        optionLabel={"name"}
                                        isRequired={false}
                                        onChange={async (value) => {
                                            form.setFieldsValue({ serviceId: null });
                                            if (value) {
                                                const res = await callAPIAsync(serviceType.COMMON, endPoint.JOB_SITES + "/getServicesBySite", "GET", { siteId: value.id });
                                                if (res && res.data) {
                                                    setServices(res.data);
                                                }
                                            }
                                        }}
                                    />
                                </Fieldset>
                            </Col>
                            <Col md={5} xs={24}>
                                <Fieldset>
                                    <FormSelect
                                        name="serviceId"
                                        allowClear={true}
                                        label={"Service"}
                                        options={services}
                                        className="break-line"
                                        optionValue={"id"}
                                        optionLabel={"name"}
                                        isRequired={false}
                                    />
                                </Fieldset>
                            </Col>
                        </Row>
                    </Form>

                    <div className="ast-scroll ast-register-table-panel">
                        <TableComponent
                            heightTable="auto"
                            tableClassName="ast-register-table"
                            pagination={true}
                            columns={columns}
                            onTableChange={onTableChange}
                            keys="id"
                            page={page}
                            count={count}
                            limit={limit}
                            data={rows}
                            loading={loading}
                            totalUnit="tasks"
                        />
                    </div>
                </section>
            </div>

            {modalType && (modalType === actionType.ADD || modalType === actionType.UPDATE) ? (
                <TaskModal
                    title={modalType === actionType.UPDATE ? "Update Task" : modalType === actionType.ADD ? "Add new Task" : "Update Task"}
                    loadingAction={loadingAction}
                    data={row}
                    modalType={modalType}
                    isSuccess={success}
                    reportTemplates={reportTemplates}
                    getDataInit={getDataInit}
                    services={services}
                    sites={sites}
                    customers={customers}
                />
            ) : null}

            {modalType === actionType.VIEW && row ? (
                <Modal
                    open
                    title={row.taskName || row.serviceName || "Task"}
                    onCancel={() => dispatch({ type: actions.MODAL, payload: closeTaskModal })}
                    footer={
                        <Button type="primary" onClick={() => dispatch({ type: actions.MODAL, payload: closeTaskModal })}>
                            Close
                        </Button>
                    }
                    width={640}
                >
                    <dl className="staff-my-tasks-view">
                        <div>
                            <dt>Site</dt>
                            <dd>{row.siteName || "—"}</dd>
                        </div>
                        <div>
                            <dt>Service</dt>
                            <dd>{row.serviceName || "—"}</dd>
                        </div>
                        <div>
                            <dt>Description</dt>
                            <dd>{cleanText(row.description) || "—"}</dd>
                        </div>
                        <div>
                            <dt>When</dt>
                            <dd>{scheduleWhen(row)}</dd>
                        </div>
                        <div>
                            <dt>Status</dt>
                            <dd>{scheduleStatusTag(+row.status)}</dd>
                        </div>
                        {+row.status === dJobStatus.COMPLETED ? (
                            <div>
                                <dt>Completed by</dt>
                                <dd>
                                    {taskStaffName(row)}
                                    {completedAtLabel(row) ? ` · ${completedAtLabel(row)}` : ""}
                                </dd>
                            </div>
                        ) : null}
                        {+row.mediaRequired === 1 ? (
                            <div>
                                <dt>Media</dt>
                                <dd><Tag color="orange">Media required</Tag></dd>
                            </div>
                        ) : null}
                    </dl>
                    <div className="staff-my-tasks-media">
                        <div className="staff-my-tasks-media__label">Media files</div>
                        {(() => {
                            const mediaUrls = parseMediaUrls(row);
                            if (!mediaUrls.length) {
                                return <p className="staff-my-tasks-media__empty">No media files</p>;
                            }
                            return (
                                <Image.PreviewGroup>
                                    <div className="staff-my-tasks-media__grid">
                                        {mediaUrls.map((url) =>
                                            isFaultVideoUrl(url) ? (
                                                <FaultMedia key={url} url={url} width={120} height={120} />
                                            ) : (
                                                <Image
                                                    key={url}
                                                    src={url}
                                                    width={88}
                                                    height={88}
                                                    style={{ objectFit: "cover", borderRadius: 4 }}
                                                />
                                            ),
                                        )}
                                    </div>
                                </Image.PreviewGroup>
                            );
                        })()}
                    </div>
                </Modal>
            ) : null}

            {modalType === actionType.CREATE_REPORT && row ? (
                <UserTaskModal
                    title={"Completed task report"}
                    loadingAction={loadingAction}
                    data={row}
                    modalType={modalType}
                    getDataInit={getDataInit}
                    reportTemplate={reportTemplates.find((c) => c.id === row?.reportTemplateId)}
                    isSuccess={success}
                />
            ) : null}
        </Layout>
    );
};
export default TaskToday;
