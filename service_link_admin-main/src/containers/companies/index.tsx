import {
    BankOutlined,
    CheckCircleOutlined,
    DeleteOutlined,
    EditOutlined,
    EllipsisOutlined,
    EyeOutlined,
    FileAddOutlined,
    SearchOutlined,
    UndoOutlined,
} from '@ant-design/icons'
import Layout from '@app/components/layout/Layout'
import { limitData, pageData } from '@app/config/data.config'
import { Button, Dropdown, Form, Input, Menu, Popconfirm, Tabs, Tooltip } from 'antd'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useIntl } from 'react-intl'
import { useDispatch, useSelector } from 'react-redux'
import TableComponent from '@app/components/common/Table/index'
import { ColDef } from 'ag-grid-community'
import actions from '@app/redux/companies/actions'
import CompanyModal from '@app/components/companies'
import actionType from '../../constants/actionType'
import endPoint from '../../constants/endPoint'
import { useDeletedTab } from '../../library/hooks/useDeletedTab'
import '../shared/directory-s360.css'

const COMPANY_SORT_FIELDS = new Set(['name', 'customerCount', 'siteCount', 'staffCount'])

const serverTableSorter = {
    sorter: () => 0,
    sortDirections: ['ascend', 'descend'] as const,
}

const CompaniesPage: React.FC = () => {
    const [limit, setLimit] = useState(limitData)
    const [page, setPage] = useState(pageData)
    const [listSort, setListSort] = useState({ orderBy: 'name', orderValue: 'ASC' })
    const [form] = Form.useForm()
    const intl = useIntl()
    const { loading, rows, row, success, modalType, count, loadingAction } = useSelector(
        (state: any) => state?.companies,
    )
    const dispatch = useDispatch()
    const appliedSortRef = useRef({ field: '', orderValue: '', at: 0 })
    const { listTab, setListTab, isDeletedTab, deletedCount, refreshDeletedCount } =
        useDeletedTab(endPoint.COMPANIES)

    const sortOrderFor = useCallback(
        (field: string) =>
            listSort.orderBy === field
                ? listSort.orderValue === 'ASC'
                    ? ('ascend' as const)
                    : ('descend' as const)
                : undefined,
        [listSort.orderBy, listSort.orderValue],
    )

    const loadCompanies = useCallback(
        (
            pageNum: number = page,
            limitNum: number = limit,
            orderBy: string = listSort.orderBy,
            orderValue: string = listSort.orderValue,
        ) => {
            const formData = form.getFieldsValue()
            dispatch(
                actions.getData({
                    keyword: formData?.Name ? String(formData.Name).trim() : '',
                    page: pageNum,
                    limit: limitNum,
                    orderBy,
                    orderValue,
                    ...(isDeletedTab ? { status: 'deleted' } : {}),
                }),
            )
        },
        [dispatch, form, isDeletedTab, limit, listSort.orderBy, listSort.orderValue, page],
    )

    const resetFilters = useCallback(() => {
        form.setFieldsValue({ Name: undefined })
        setPage(pageData)
        loadCompanies(pageData, limit)
    }, [form, loadCompanies, limit])

    const handleOnClick = useCallback(
        (data: string, record?: any) => {
            if (data === actionType.ADD) {
                dispatch({ type: actions.MODAL, payload: { modalType: actionType.ADD, row: null } })
            } else if (data === actionType.UPDATE) {
                dispatch({ type: actions.MODAL, payload: { modalType: actionType.UPDATE, row: record } })
            } else {
                loadCompanies(page, limit)
            }
        },
        [dispatch, loadCompanies, page, limit],
    )

    const columns: ColDef[] | any = useMemo(
        () => [
            {
                title: 'Company name',
                key: 'name',
                columnKey: 'name',
                dataIndex: 'name',
                width: 280,
                ...serverTableSorter,
                sortOrder: sortOrderFor('name'),
            },
            {
                title: 'Customers',
                key: 'customerCount',
                columnKey: 'customerCount',
                dataIndex: 'customerCount',
                width: 120,
                ...serverTableSorter,
                sortOrder: sortOrderFor('customerCount'),
            },
            {
                title: 'Job sites',
                key: 'siteCount',
                columnKey: 'siteCount',
                dataIndex: 'siteCount',
                width: 120,
                ...serverTableSorter,
                sortOrder: sortOrderFor('siteCount'),
            },
            {
                title: 'Staff',
                key: 'staffCount',
                columnKey: 'staffCount',
                dataIndex: 'staffCount',
                width: 100,
                ...serverTableSorter,
                sortOrder: sortOrderFor('staffCount'),
            },
            {
                title: intl.formatMessage({ id: 'table.column.action' }),
                dataIndex: 'action',
                width: 90,
                fixed: 'right',
                align: 'right' as const,
                render: (_: string, record: any) => {
                    const moreItems: React.ReactNode[] = []
                    if (isDeletedTab) {
                        moreItems.push(
                            <Menu.Item key="restore" icon={<UndoOutlined />}>
                                <Popconfirm
                                    title="Restore this company?"
                                    okText="Restore"
                                    cancelText={intl.formatMessage({ id: 'button.No' })}
                                    placement="topRight"
                                    onConfirm={() =>
                                        dispatch(
                                            actions.saveInto(
                                                { id: record?.id },
                                                actionType.RESTORE,
                                                false,
                                            ),
                                        )
                                    }
                                >
                                    <span>Restore</span>
                                </Popconfirm>
                            </Menu.Item>,
                        )
                    } else {
                        moreItems.push(
                            <Menu.Item
                                key="edit"
                                icon={<EditOutlined />}
                                onClick={() => handleOnClick(actionType.UPDATE, record)}
                            >
                                Edit
                            </Menu.Item>,
                        )
                    }
                    moreItems.push(
                        <Menu.Item key="delete" icon={<DeleteOutlined />} danger>
                            <Popconfirm
                                title={
                                    isDeletedTab
                                        ? 'Permanently delete this company? This cannot be undone.'
                                        : 'Move this company to Deleted?'
                                }
                                okText={isDeletedTab ? 'Delete permanently' : 'Move to Deleted'}
                                cancelText={intl.formatMessage({ id: 'button.No' })}
                                placement="topRight"
                                onConfirm={() =>
                                    dispatch(
                                        actions.saveInto(
                                            { id: record?.id },
                                            isDeletedTab ? actionType.PURGE : actionType.DELETE,
                                            false,
                                        ),
                                    )
                                }
                            >
                                <span>{isDeletedTab ? 'Delete permanently' : 'Delete'}</span>
                            </Popconfirm>
                        </Menu.Item>,
                    )

                    return (
                        <div className="sv-s360-action-row">
                            {!isDeletedTab ? (
                                <Tooltip title="View / Edit">
                                    <button
                                        type="button"
                                        className="sv-s360-action-btn sv-s360-action-btn--view"
                                        aria-label="View company"
                                        onClick={() => handleOnClick(actionType.UPDATE, record)}
                                    >
                                        <EyeOutlined />
                                    </button>
                                </Tooltip>
                            ) : null}
                            {moreItems.length ? (
                                <Dropdown
                                    overlay={<Menu className="sv-s360-more-menu">{moreItems}</Menu>}
                                    trigger={['click']}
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
                    )
                },
            },
        ],
        [intl, handleOnClick, dispatch, sortOrderFor, isDeletedTab],
    )

    useEffect(() => {
        if (success) {
            loadCompanies(page, limit)
            void refreshDeletedCount()
        }
    }, [success, loadCompanies, page, limit, refreshDeletedCount])

    // Initial load + reload (from page 1) whenever Active / Deleted tab changes.
    useEffect(() => {
        setPage(pageData)
        loadCompanies(pageData, limit)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [listTab])

    useEffect(() => {
        return () => {
            dispatch(actions.clearData())
        }
    }, [dispatch])

    const onTableChange = (
        pagination: any,
        _filters: any,
        sorter: any,
        extra?: { action?: string },
    ) => {
        setPage(pagination.current)
        setLimit(pagination.pageSize)

        if (extra?.action === 'paginate') {
            loadCompanies(pagination.current, pagination.pageSize)
            return
        }
        if (extra?.action !== 'sort') {
            return
        }

        const colSorter = Array.isArray(sorter)
            ? [...sorter].reverse().find((s: { order?: string }) => s?.order) ?? sorter[sorter.length - 1]
            : sorter
        const rawField =
            colSorter?.columnKey ?? colSorter?.column?.key ?? colSorter?.field
        if (rawField == null) {
            return
        }
        const field = String(Array.isArray(rawField) ? rawField[rawField.length - 1] : rawField)
        if (!COMPANY_SORT_FIELDS.has(field)) {
            return
        }

        let orderValue: string
        if (colSorter.order === 'ascend') {
            orderValue = 'ASC'
        } else if (colSorter.order === 'descend') {
            orderValue = 'DESC'
        } else if (listSort.orderBy === field) {
            if (Date.now() - appliedSortRef.current.at < 200 && appliedSortRef.current.field === field) {
                return
            }
            orderValue = listSort.orderValue === 'ASC' ? 'DESC' : 'ASC'
        } else {
            orderValue = 'DESC'
        }

        appliedSortRef.current = { field, orderValue, at: Date.now() }
        setListSort({ orderBy: field, orderValue })
        loadCompanies(pagination.current, pagination.pageSize, field, orderValue)
    }

    const metrics = [
        {
            label: 'Total Companies',
            value: isDeletedTab ? deletedCount : count,
            tone: 'green' as const,
            icon: <BankOutlined />,
        },
        {
            label: 'Active',
            value: !isDeletedTab ? count : 0,
            tone: 'green' as const,
            icon: <CheckCircleOutlined />,
        },
    ]

    return (
        <Layout title="Companies">
            <div className="sv-s360">
                <header className="sv-s360-header">
                    <div className="sv-s360-heading">
                        <span className="sv-s360-emblem" aria-hidden>
                            <BankOutlined />
                        </span>
                        <div>
                            <h1>Companies</h1>
                            <p>Manage companies, customers and staff assignments.</p>
                        </div>
                    </div>
                    {!isDeletedTab ? (
                        <button
                            type="button"
                            className="sv-s360-primary"
                            onClick={() => handleOnClick(actionType.ADD)}
                        >
                            <FileAddOutlined /> New Company
                        </button>
                    ) : null}
                </header>

                <section className="sv-s360-metrics" aria-label="Companies summary">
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
                            setPage(pageData)
                            setListTab(key as 'active' | 'deleted')
                        }}
                        items={[
                            { key: 'active', label: 'Companies' },
                            { key: 'deleted', label: `Deleted (${deletedCount})` },
                        ]}
                    />

                    <Form form={form} layout="vertical" className="sv-s360-toolbar">
                        <Form.Item name="Name" label="Keyword">
                            <Input
                                allowClear
                                maxLength={200}
                                placeholder="Search companies..."
                                prefix={<SearchOutlined style={{ color: '#8aa094' }} />}
                            />
                        </Form.Item>
                        <div className="sv-s360-toolbar-actions">
                            <Button
                                type="primary"
                                className="sv-s360-btn-search"
                                icon={<SearchOutlined />}
                                loading={loading}
                                onClick={() => {
                                    setPage(pageData)
                                    loadCompanies(pageData, limit)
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
                <CompanyModal
                    title={modalType === actionType.ADD ? 'Add company' : 'Edit company'}
                    loadingAction={loadingAction}
                    data={row}
                    modalType={modalType}
                    isSuccess={success}
                />
            ) : null}
        </Layout>
    )
}

export default CompaniesPage
