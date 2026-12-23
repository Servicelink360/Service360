import {
    CloseOutlined,
    IdcardOutlined,
    LockOutlined,
    SaveOutlined,
    UserAddOutlined,
    UserOutlined,
} from '@ant-design/icons'
import {
    ActionBtn,
    ActionHeaderModalWrap,
    Fieldset,
    FooterModalWrap
} from '@app/components/common/Common.styles'
import InputForm from '@app/components/common/FormItem/Input'
import { BodyModalWrap } from '@app/components/common/modal.style'
import { sprintf } from '@app/lib/helpers/utility'
import { formatAuDateTime } from '@app/library/helpers/australianDatetime'
import actions from '@app/redux/admins/actions'
import { Checkbox, Col, Form, Modal, Row, Select } from 'antd'
import moment from 'moment'
import React, { useEffect, useState } from 'react'
import { useIntl } from 'react-intl'
import { useDispatch } from 'react-redux'
import FormSelect from "@app/components/common/FormItem/Select";
import FormDatePicker from '@app/components/common/FormItem/DatePicker'
import TextArea from '@app/components/common/FormItem/TextArea'
import StaffRatingSelect, {
    toRatingsApiValue,
    toRatingsFormValue,
} from './StaffRatingSelect'
import { apiUpsertStaff, fetchCredentialsSnapshot } from '@app/containers/staff-credentials/credentialsApi'
import '../common/s360-form-modal.css'
import './add-staff-modal.css'

type IProps = {
    loadingAction: boolean
    isSuccess?: boolean
    modalType: string
    data: any
    title: string,
    isAnother?: boolean,
    roles: any,
    companies?: Array<{ id: number; name?: string; companyName?: string }>
    type: number,
    isDetail?: boolean
}

const Section = ({
    title,
    note,
    children,
}: {
    title: string
    note?: string
    children: React.ReactNode
}) => (
    <section className="s360-user-section">
        <header className="s360-user-section-head">
            <h3>{title}</h3>
            {note ? <p>{note}</p> : null}
        </header>
        {children}
    </section>
)

const StaffSection = ({
    icon,
    title,
    className,
    children,
}: {
    icon: React.ReactNode
    title: string
    className?: string
    children: React.ReactNode
}) => (
    <section className={`s360-staff-section${className ? ` ${className}` : ''}`}>
        <header className="s360-staff-section-head">
            {icon}
            <h3>{title}</h3>
        </header>
        {children}
    </section>
)

const Index = (props: IProps) => {
    const { modalType, isSuccess, loadingAction, data, title, roles, companies = [], type, isDetail } = props
    const dispatch = useDispatch()
    const intl = useIntl()
    const [changed, setChanged] = useState(false)
    const [form] = Form.useForm()
    const [complianceRoleOptions, setComplianceRoleOptions] = useState<Array<{ value: string; label: string }>>([])

    const customerCompanyOptions = React.useMemo(
        () =>
            (companies || [])
                .map((c) => {
                    const name = String(c.name || c.companyName || '').trim()
                    return name ? { id: name, name } : null
                })
                .filter(Boolean) as Array<{ id: string; name: string }>,
        [companies],
    )

    useEffect(() => {
        dispatch(actions.getDataInit({}))
    }, [dispatch])

    useEffect(() => {
        if (isSuccess) {
            form.resetFields();
        }
    }, [isSuccess, form])

    const isNewUser = !data?.id
    const isStaff = type === 2

    useEffect(() => {
        if (!isStaff) return
        let cancelled = false
        ;(async () => {
            try {
                const snap = await fetchCredentialsSnapshot()
                if (cancelled) return
                setComplianceRoleOptions(
                    (snap.roleRequirements || []).map((row) => ({
                        value: row.role,
                        label: row.role,
                    })),
                )
                if (data?.id) {
                    const current = (snap.staffList || []).find((row) => +row.staffId === +data.id)
                    const selected = current?.roles?.length
                        ? current.roles
                        : current?.role
                          ? [current.role]
                          : []
                    form.setFieldsValue({ complianceRoles: selected })
                }
            } catch {
                if (!cancelled) setComplianceRoleOptions([])
            }
        })()
        return () => {
            cancelled = true
        }
    }, [isStaff, data?.id, form])

    useEffect(() => {
        if (data?.id) {
            let nData = { ...data, ...data?.customerInfo, ...data?.staffInfo };
            if (data?.staffInfo?.startDate) {
                nData.startDate = moment(data?.staffInfo?.startDate);
            }
            nData.ratings = toRatingsFormValue(
                nData.ratings ?? data?.staffInfo?.ratings,
            );
            form.setFieldsValue(nData)
            form.setFieldsValue({ roleId: data?.roles?.[0]?.roleId })
            form.setFieldsValue({
                groups: (data?.groups ?? []).map((r) => r.groupId),
            })
            form.setFieldsValue({
                roleIds: (data?.roles ?? []).map((r) => r.roleId),
            })
            form.setFieldsValue({
                password: ''
            })

        } else if (isStaff) {
            form.setFieldsValue({
                sendInvite: true,
                sendLoginInfo: 1,
                complianceRoles: [],
            })
        }
    }, [data, form, isStaff])

    const validateMessages = {
        required: intl.formatMessage({ id: 'form.error.Required' }),
        whitespace: intl.formatMessage({ id: 'form.error.Whitespace' }),
    }

    const onFinishSave = async (closeable: boolean = true) => {
        const values = await form.validateFields();
        let tmp = { ...values }
        tmp.username = String(values.email ?? '').trim()
        tmp.userRoles = tmp.roleIds
        tmp.type = type;
        if (isStaff) {
            tmp.ratings = toRatingsApiValue(values.ratings)
            tmp.complianceRoles = Array.isArray(values.complianceRoles)
                ? values.complianceRoles
                : []
            if (isNewUser) {
                tmp.sendInvite = values.sendInvite === false ? 0 : 1
                tmp.sendLoginInfo = tmp.sendInvite
                delete tmp.password
            }
        }
        if (isNewUser) {
            if (!isStaff) {
                tmp.sendLoginInfo = values.sendLoginInfo ? 1 : 0
            }
            dispatch(actions.saveInto(tmp, modalType, closeable))
            setChanged(false)
        } else {
            if (isStaff) {
                const staffName = `${values.firstName ?? ''} ${values.lastName ?? ''}`.trim()
                const saved = await apiUpsertStaff({
                    staffId: data.id,
                    staffName: staffName || data.fullName || data.email,
                    roles: tmp.complianceRoles,
                })
                if (saved?.code !== 1) {
                    return
                }
            }
            dispatch(actions.saveInto({ ...tmp, id: data?.id }, modalType, closeable));
            setChanged(false)
        }
    }

    const ActionBTN = () => {
        return (
            <div className="s360-user-modal-actions">
                <ActionHeaderModalWrap>
                    <ActionBtn
                        type="primary"
                        icon={<SaveOutlined />}
                        onClick={() => {
                            onFinishSave(false)
                        }}
                        disabled={!changed}
                        loading={loadingAction}
                    >
                        {intl.formatMessage({ id: 'button.Save' })}
                    </ActionBtn>
                    <ActionBtn
                        type="default"
                        onClick={() => dispatch(actions.closeModal())}
                    >
                        Cancel
                    </ActionBtn>
                </ActionHeaderModalWrap>
            </div>
        )
    }

    const staffForm = () => (
        <>
            <header className="s360-staff-head">
                <span className="s360-staff-head-icon" aria-hidden>
                    <UserAddOutlined />
                </span>
                <div className="s360-staff-head-copy">
                    <h2>{isNewUser ? 'Add new staff' : 'Update staff'}</h2>
                    <p>
                        {isNewUser
                            ? 'Create a staff profile and account'
                            : 'Update this staff profile and account'}
                    </p>
                </div>
                <button
                    type="button"
                    className="s360-staff-close"
                    aria-label="Close"
                    onClick={() => dispatch(actions.closeModal())}
                >
                    <CloseOutlined />
                </button>
            </header>
            <div className="s360-staff-body">
                <Form
                    form={form}
                    onFieldsChange={() => {
                        setChanged(true)
                    }}
                    validateMessages={validateMessages}
                    style={{ width: '100%' }}
                    layout="vertical"
                    requiredMark={false}
                    autoComplete="off"
                >
                    <input className="s360-staff-autofill-trap" type="text" name="staff-username-trap" autoComplete="username" tabIndex={-1} />
                    <input className="s360-staff-autofill-trap" type="password" name="staff-password-trap" autoComplete="current-password" tabIndex={-1} />
                    <StaffSection icon={<UserOutlined />} title="Personal information" className="s360-staff-section-personal">
                        <Row gutter={[12, 0]}>
                            <Col md={12} xs={12}>
                                <Fieldset>
                                    <InputForm
                                        className="break-line"
                                        name="firstName"
                                        label="First name"
                                        isRequired={true}
                                        Max={300}
                                        placeholder="Enter first name"
                                        autoComplete="off"
                                    />
                                </Fieldset>
                            </Col>
                            <Col md={12} xs={12}>
                                <Fieldset>
                                    <InputForm
                                        className="break-line"
                                        name="lastName"
                                        label="Last name (optional)"
                                        isRequired={false}
                                        Max={300}
                                        placeholder="Enter last name"
                                        autoComplete="off"
                                    />
                                </Fieldset>
                            </Col>
                            <Col md={12} xs={12}>
                                <Fieldset>
                                    <InputForm
                                        className="break-line"
                                        name="phone"
                                        label="Phone (optional)"
                                        Max={200}
                                        isRequired={false}
                                        placeholder="Enter phone number"
                                        autoComplete="off"
                                    />
                                </Fieldset>
                            </Col>
                            <Col md={12} xs={12}>
                                <Fieldset>
                                    <FormSelect
                                        name="gender"
                                        allowClear={false}
                                        label="Gender"
                                        options={[{ id: '1', name: 'Male' }, { id: '2', name: 'Female' }]}
                                        className="break-line"
                                        optionValue="id"
                                        optionLabel="name"
                                        isRequired={true}
                                        placeholder="Select gender"
                                    />
                                </Fieldset>
                            </Col>
                            <Col span={24}>
                                <Fieldset>
                                    <InputForm
                                        className="break-line"
                                        name="address"
                                        label="Address (optional)"
                                        Max={200}
                                        isRequired={false}
                                        placeholder="Enter address"
                                        autoComplete="off"
                                    />
                                </Fieldset>
                            </Col>
                        </Row>
                    </StaffSection>

                    <StaffSection icon={<IdcardOutlined />} title="Employment details" className="s360-staff-section-employment">
                        <Row gutter={[12, 0]}>
                            <Col md={12} xs={12}>
                                <Fieldset>
                                    <FormSelect
                                        name="companyName"
                                        allowClear={true}
                                        label="Customer (optional)"
                                        options={customerCompanyOptions}
                                        className="break-line"
                                        optionValue="id"
                                        optionLabel="name"
                                        isRequired={false}
                                        placeholder="Select customer company"
                                    />
                                </Fieldset>
                            </Col>
                            <Col md={12} xs={12}>
                                <Fieldset>
                                    <InputForm
                                        className="break-line"
                                        name="position"
                                        label="Position (optional)"
                                        Max={200}
                                        isRequired={false}
                                        placeholder="Enter position"
                                        autoComplete="off"
                                    />
                                </Fieldset>
                            </Col>
                            <Col md={12} xs={12}>
                                <Fieldset>
                                    <FormDatePicker
                                        className="break-line"
                                        name="startDate"
                                        isRequired={true}
                                        label="Start date"
                                        format="DD/MM/YYYY"
                                    />
                                </Fieldset>
                            </Col>
                            <Col md={12} xs={12}>
                                <Fieldset>
                                    <Form.Item
                                        name="ratings"
                                        label="Rating"
                                        className="break-line"
                                        rules={[
                                            {
                                                required: true,
                                                message: intl.formatMessage({
                                                    id: 'form.error.short.Required',
                                                }),
                                            },
                                        ]}
                                    >
                                        <StaffRatingSelect />
                                    </Form.Item>
                                </Fieldset>
                            </Col>
                            <Col span={24}>
                                <Form.Item
                                    name="complianceRoles"
                                    label="Compliance role"
                                >
                                    <Select
                                        mode="multiple"
                                        allowClear
                                        showSearch
                                        optionFilterProp="label"
                                        placeholder="Select compliance role"
                                        options={complianceRoleOptions}
                                    />
                                </Form.Item>
                                <p className="s360-staff-help">
                                    Determines required credentials, training and PPE.
                                </p>
                            </Col>
                        </Row>
                    </StaffSection>

                    <StaffSection icon={<LockOutlined />} title="Account access" className="s360-staff-section-account">
                        <Row gutter={[12, 0]}>
                            <Col span={24}>
                                <Fieldset>
                                    <InputForm
                                        className="break-line"
                                        name="email"
                                        label="Email address"
                                        Max={200}
                                        isRequired={true}
                                        placeholder="Enter staff email address"
                                        autoComplete="off"
                                        rules={[
                                            { required: true },
                                            {
                                                type: 'email',
                                                message: intl.formatMessage({ id: 'form.error.validEmail' }),
                                            },
                                        ]}
                                    />
                                </Fieldset>
                            </Col>
                            {isNewUser ? (
                                <Col span={24}>
                                    <div className="s360-staff-invite">
                                        <Form.Item
                                            name="sendInvite"
                                            valuePropName="checked"
                                            initialValue={true}
                                            style={{ marginBottom: 0 }}
                                        >
                                            <Checkbox>
                                                <span className="s360-staff-invite-copy">
                                                    <strong>Send secure account invitation</strong>
                                                    <span>
                                                        The staff member will receive an email with a secure link to create their own password.
                                                    </span>
                                                </span>
                                            </Checkbox>
                                        </Form.Item>
                                    </div>
                                </Col>
                            ) : null}
                        </Row>
                    </StaffSection>
                </Form>
            </div>
            <footer className="s360-staff-footer">
                <button
                    type="button"
                    className="s360-staff-btn s360-staff-btn-cancel"
                    onClick={() => dispatch(actions.closeModal())}
                >
                    Cancel
                </button>
                <button
                    type="button"
                    className="s360-staff-btn s360-staff-btn-primary"
                    disabled={loadingAction}
                    onClick={() => {
                        void onFinishSave(false)
                    }}
                >
                    {isNewUser ? 'Create staff' : 'Save'}
                </button>
            </footer>
        </>
    )

    const userContent = () => {
        if (isStaff) return staffForm()
        return <>
            <BodyModalWrap className="s360-user-modal-body">
                <Form
                    form={form}
                    onFieldsChange={() => {
                        setChanged(true)
                    }}
                    validateMessages={validateMessages}
                    style={{ width: '100%' }}
                    layout="vertical"
                    requiredMark="optional"
                >
                    <Section
                        title="Personal information"
                        note={undefined}
                    >
                        <Row gutter={[16, 0]}>
                            <Col md={12} sm={12} xs={24}>
                                <Fieldset>
                                    <InputForm
                                        className="break-line"
                                        name="firstName"
                                        label={"First name"}
                                        isRequired={true}
                                        Max={300}
                                    />
                                </Fieldset>
                            </Col>
                            <Col md={12} sm={12} xs={24}>
                                <Fieldset>
                                    <InputForm
                                        className="break-line"
                                        name="lastName"
                                        label={"Last name"}
                                        isRequired={false}
                                        Max={300}
                                    />
                                </Fieldset>
                            </Col>
                            <Col md={12} sm={12} xs={24}>
                                <Fieldset>
                                    <InputForm
                                        className="break-line"
                                        name="phone"
                                        label={"Phone"}
                                        Max={200}
                                        isRequired={false}
                                    />
                                </Fieldset>
                            </Col>
                            <Col md={12} sm={12} xs={24}>
                                <Fieldset>
                                    <FormSelect
                                        name='gender'
                                        allowClear={false}
                                        label={"Gender"}
                                        options={[{ id: '1', name: 'Male' }, { id: '2', name: 'Female' }]}
                                        className="break-line"
                                        optionValue={'id'}
                                        optionLabel={'name'}
                                        isRequired={true}
                                    />
                                </Fieldset>
                            </Col>
                            <Col span={24}>
                                <Fieldset>
                                    <InputForm
                                        className="break-line"
                                        name="address"
                                        label={"Address"}
                                        Max={200}
                                        isRequired={false}
                                    />
                                </Fieldset>
                            </Col>
                        </Row>
                    </Section>

                    <Section title="Position">
                        <Row gutter={[16, 0]}>
                            <Col md={12} sm={12} xs={24}>
                                <Fieldset>
                                    <InputForm
                                        className="break-line"
                                        name="position"
                                        label={"Position"}
                                        Max={200}
                                        isRequired={false}
                                    />
                                </Fieldset>
                            </Col>
                        </Row>
                    </Section>

                    <Section
                        title="Login information"
                        note={isNewUser ? 'Email is used to sign in. Optionally email the password to them.' : 'Email is used to sign in.'}
                    >
                        <Row gutter={[16, 0]}>
                            <Col md={isNewUser ? 12 : 24} sm={12} xs={24}>
                                <Fieldset>
                                    <InputForm
                                        className="break-line"
                                        name="email"
                                        label={"Email"}
                                        Max={200}
                                        isRequired={true}
                                        rules={[
                                            { required: true },
                                            {
                                                type: 'email',
                                                message: intl.formatMessage({ id: 'form.error.validEmail' }),
                                            },
                                        ]}
                                    />
                                </Fieldset>
                            </Col>
                            {isNewUser ? (
                                <Col md={12} sm={12} xs={24}>
                                    <Fieldset>
                                        <InputForm
                                            className="break-line"
                                            name="password"
                                            type="password"
                                            label={"Password"}
                                            Max={50}
                                            rules={[
                                                { required: true },
                                                { whitespace: true, message: intl.formatMessage({ id: 'form.error.short.Required' }) },
                                                () => ({
                                                    validator(_, value) {
                                                        if (!value || value.length < 6 || value.length > 50) {
                                                            return Promise.reject(new Error(intl.formatMessage({
                                                                id: 'profile.exceed_new_password',
                                                            })));
                                                        }
                                                        return Promise.resolve();
                                                    },
                                                }),
                                            ]}
                                        />
                                    </Fieldset>
                                </Col>
                            ) : null}
                            {isNewUser ? (
                                <Col span={24}>
                                    <div className="s360-user-login-opt">
                                        <Form.Item
                                            name="sendLoginInfo"
                                            valuePropName="checked"
                                            initialValue={true}
                                            getValueFromEvent={(e) => (e?.target?.checked ? 1 : 0)}
                                            getValueProps={(value) => ({
                                                checked: value === 1 || value === true,
                                            })}
                                            style={{ marginBottom: 0 }}
                                        >
                                            <Checkbox>Send login details by email</Checkbox>
                                        </Form.Item>
                                    </div>
                                </Col>
                            ) : null}
                        </Row>
                    </Section>

                    {type === 3 ? (
                        <Section title="Roles" note="Choose one or more admin roles for this user.">
                            <Row gutter={[16, 0]}>
                                <Col md={12} sm={12} xs={24}>
                                    <Fieldset>
                                        <FormSelect
                                            mode="multiple"
                                            name='roleIds'
                                            allowClear={false}
                                            label={"Roles"}
                                            options={roles}
                                            className="break-line"
                                            optionValue={'id'}
                                            optionLabel={'name'}
                                            isRequired={true}
                                        />
                                    </Fieldset>
                                </Col>
                            </Row>
                        </Section>
                    ) : null}

                    {type === 1 ? (
                        <Section title="More information">
                            <Row gutter={[16, 0]}>
                                <Col md={12} sm={12} xs={24}>
                                    <Fieldset>
                                        <InputForm
                                            className="break-line"
                                            name="city"
                                            label={"City"}
                                            Max={200}
                                            isRequired={false}
                                        />
                                    </Fieldset>
                                </Col>
                            </Row>
                        </Section>
                    ) : null}
                </Form>
            </BodyModalWrap>
            <FooterModalWrap className="s360-user-modal-footer">
                <Row justify="space-between" align="middle" gutter={[12, 8]}>
                    <Col xs={24} md={12}>
                        {data?.id ? (
                            <div>
                                <p className="meta">
                                    {data?.createdUser &&
                                        sprintf(intl.formatMessage({ id: 'modal.createdInformation' }), {
                                            name: data?.createdUser?.fullName,
                                            datetime: formatAuDateTime(data?.createdAt),
                                        })}
                                </p>
                                <p className="meta">
                                    {data?.updatedUser
                                        ? sprintf(intl.formatMessage({ id: 'modal.updatedInformation' }), {
                                            name: data?.updatedUser?.fullName || data?.createdUser?.fullName,
                                            datetime: formatAuDateTime(data?.updatedAt),
                                        })
                                        : null}
                                </p>
                            </div>
                        ) : null}
                    </Col>
                    <Col xs={24} md={12}>
                        <ActionBTN />
                    </Col>
                </Row>
            </FooterModalWrap>
        </>
    }
    if (isDetail) {
        return userContent()
    }

    return (
        <Modal
            className={isStaff ? 's360-staff-modal' : 's360-user-modal'}
            visible={!!modalType}
            onCancel={() => dispatch(actions.closeModal())}
            title={isStaff ? null : title}
            closable={!isStaff}
            destroyOnClose
            maskClosable={false}
            style={{ top: isStaff ? 12 : type === 1 ? 24 : 32 }}
            width={isStaff ? 680 : 720}
            footer={null}
        >
            {userContent()}
        </Modal>
    )
}

export default Index
