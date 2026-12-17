import { CloseCircleOutlined, SaveOutlined } from '@ant-design/icons'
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
import { Checkbox, Col, Form, Modal, Row } from 'antd'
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
import '../common/s360-form-modal.css'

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

const Index = (props: IProps) => {
    const { modalType, isSuccess, loadingAction, data, title, roles, companies = [], type, isDetail } = props
    const dispatch = useDispatch()
    const intl = useIntl()
    const [changed, setChanged] = useState(false)
    const [form] = Form.useForm()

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

        }
    }, [data, form])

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
        }
        if (isNewUser) {
            tmp.sendLoginInfo = values.sendLoginInfo ? 1 : 0
            dispatch(actions.saveInto(tmp, modalType, closeable))
            setChanged(false)
        } else {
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
                        type="secondary"
                        icon={<CloseCircleOutlined />}
                        onClick={() => dispatch(actions.closeModal())}
                    >
                        {intl.formatMessage({ id: 'button.Close' })}
                    </ActionBtn>
                </ActionHeaderModalWrap>
            </div>
        )
    }

    const userContent = () => {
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
                        note={isStaff ? 'Who this staff member is and how to reach them.' : undefined}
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

                    {isStaff ? (
                        <Section
                            title="Role details"
                            note="Job role and employment details for this staff member."
                        >
                            <Row gutter={[16, 0]}>
                                <Col md={12} sm={12} xs={24}>
                                    <Fieldset>
                                        <FormSelect
                                            name="companyName"
                                            allowClear={true}
                                            label="Customer"
                                            options={customerCompanyOptions}
                                            className="break-line"
                                            optionValue="id"
                                            optionLabel="name"
                                            isRequired={false}
                                            placeholder="Select customer company"
                                        />
                                    </Fieldset>
                                </Col>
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
                                <Col md={12} sm={12} xs={24}>
                                    <Fieldset>
                                        <FormDatePicker
                                            className="break-line"
                                            name='startDate'
                                            isRequired={true}
                                            label={'Start date'}
                                            format='DD/MM/YYYY'
                                        />
                                    </Fieldset>
                                </Col>
                                <Col md={12} sm={12} xs={24}>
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
                            </Row>
                        </Section>
                    ) : (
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
                    )}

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
                                <Col md={12} sm={12} xs={24}>
                                    <Fieldset>
                                        <InputForm
                                            className="break-line"
                                            name="state"
                                            label={"State"}
                                            Max={200}
                                            isRequired={false}
                                        />
                                    </Fieldset>
                                </Col>
                                <Col md={12} sm={12} xs={24}>
                                    <Fieldset>
                                        <InputForm
                                            className="break-line"
                                            name="postCode"
                                            label={"Post code"}
                                            Max={200}
                                            isRequired={false}
                                        />
                                    </Fieldset>
                                </Col>
                                <Col md={12} sm={12} xs={24}>
                                    <Fieldset>
                                        <InputForm
                                            className="break-line"
                                            name="country"
                                            label={"Country"}
                                            Max={200}
                                            isRequired={false}
                                        />
                                    </Fieldset>
                                </Col>
                                <Col md={12} sm={12} xs={24}>
                                    <Fieldset>
                                        <InputForm
                                            className="break-line"
                                            name="landLine"
                                            label={"Land line"}
                                            Max={200}
                                            isRequired={false}
                                        />
                                    </Fieldset>
                                </Col>
                                <Col md={12} sm={12} xs={24}>
                                    <Fieldset>
                                        <InputForm
                                            className="break-line"
                                            name="website"
                                            label={"Website"}
                                            Max={200}
                                            isRequired={false}
                                        />
                                    </Fieldset>
                                </Col>
                                <Col md={12} sm={12} xs={24}>
                                    <Fieldset>
                                        <TextArea
                                            className="break-line"
                                            name="description"
                                            label={"Description"}
                                            Max={200}
                                            rows={6}
                                            isRequired={false}
                                        />
                                    </Fieldset>
                                </Col>
                                <Col md={12} sm={12} xs={24}>
                                    <Fieldset>
                                        <FormSelect
                                            name='showQrCode'
                                            allowClear={false}
                                            defaultValue={2}
                                            label={"Show QR code login details"}
                                            options={[{ id: 1, name: 'Yes' }, { id: 2, name: 'No' }]}
                                            className="break-line"
                                            optionValue={'id'}
                                            optionLabel={'name'}
                                            isRequired={false}
                                        />
                                    </Fieldset>
                                </Col>
                            </Row>
                        </Section>
                    ) : null}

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
            className="s360-user-modal"
            visible={!!modalType}
            onCancel={() => dispatch(actions.closeModal())}
            title={title}
            closable
            destroyOnClose
            maskClosable={false}
            style={{ top: type === 1 ? 24 : 48 }}
            width={720}
            footer={null}
        >
            {userContent()}
        </Modal>
    )
}

export default Index
