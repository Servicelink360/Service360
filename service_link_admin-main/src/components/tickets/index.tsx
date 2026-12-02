import { CloseCircleOutlined, PlusOutlined, SaveOutlined } from '@ant-design/icons'
import {
    ActionBtn,
    ActionHeaderModalWrap,
    Fieldset,
    FooterModalWrap,
    Label
} from '@app/components/common/Common.styles'
import InputForm from '@app/components/common/FormItem/Input'
import TextArea from '@app/components/common/FormItem/TextArea'
import Input from '@app/components/uielements/input'
import { BodyModalWrap } from '@app/components/common/modal.style'
import { dateTimeFormat } from '@app/config/data.config'
import { getBase64, sprintf } from '@app/lib/helpers/utility'
import actions from '@app/redux/tickets/actions'
import { notificationComponent } from '@app/components/common/Notification/index'
import { Col, Form, Modal, Row, Upload, Image } from 'antd'
import moment from 'moment'
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useIntl } from 'react-intl'
import { useDispatch } from 'react-redux'
import endPoint from '../../constants/endPoint'
import serviceType from '../../constants/serviceType'
import {
    isOtherSiteId,
    OTHER_SITE_ID,
    OTHER_SITE_OPTION,
} from '../../constants/reportFaultSites'
import { callAPIAsync } from '../../library/helpers/api'
import FormSelect from "@app/components/common/FormItem/Select";
import SvCheckBox from '../common/FormItem/Checkbox'
type IProps = {
    loadingAction: boolean
    isSuccess?: boolean
    modalType: string
    data: any
    title: string
    sites: any
}

const Index = (props: IProps) => {
    const { modalType, isSuccess, loadingAction, data, title, sites } = props
    const dispatch = useDispatch()
    const intl = useIntl()
    const [changed, setChanged] = useState(false)
    const [form] = Form.useForm()
    const [services, setServices] = useState([])
    const tmpFileList = [];
    if (data && data.attachFiles) {
        for (const element of JSON.parse(data.attachFiles)) {
            tmpFileList.push({
                uid: element,
                percent: 50,
                name: element.split('/')[element.split('/').length - 1],
                status: 'done',
                url: element,
            })
        }
    }
    const [previewOpen, setPreviewOpen] = useState(false);
    const [previewImage, setPreviewImage] = useState('');
    const [fileList, setFileList] = useState<any>(tmpFileList)
    const [files, setFiles] = useState(data && data.attachFiles ? JSON.parse(data.attachFiles) : [])
    const [isOtherSite, setIsOtherSite] = useState(false)
    const profileRaw = localStorage.getItem('profile');
    let profile = null;
    if (profileRaw) {
        profile = JSON.parse(profileRaw)
    }
    const watchedSiteId = Form.useWatch('siteId', form)
    const siteOptionsWithOther = useMemo(() => {
        let base = sites || [];
        if (data?.siteId != null && !isOtherSiteId(data.siteId)) {
            const siteId = Number(data.siteId);
            if (Number.isFinite(siteId) && siteId > 0 && !base.some((s: any) => Number(s.id) === siteId)) {
                base = [{ id: siteId, name: data.siteName || `Site #${siteId}` }, ...base];
            }
        }
        return [...base, OTHER_SITE_OPTION];
    }, [sites, data])

    const handlePreview = async (file) => {
        if (!file.url && !file.preview) {
            file.preview = await getBase64(file.originFileObj);
        }

        setPreviewImage(file.url || (file.preview as string));
        setPreviewOpen(true);
    };

    useEffect(() => {
        if (isSuccess) {
            form.resetFields();
            setIsOtherSite(false);
        }
    }, [isSuccess, form])

    const handleChangeFile = async ({ fileList }) => {
        setFileList(fileList);
        setChanged(true)
    };

    const handleUpdaloadImage = async (options) => {
        const { onSuccess, onError, onProgress, file } = options;
        const raw = file.originFileObj ?? file;
        try {
            const response: any = await callAPIAsync(
                serviceType.COMMON,
                endPoint.UPLOAD_FILE,
                "POST",
                { file: raw },
                {
                    onUploadProgress: (pct: number) => {
                        onProgress?.({ percent: pct });
                    },
                },
                true,
            );
            if (response?.code === 1) {
                setFiles((prev) => [...prev, response?.data]);
                setChanged(true);
                onSuccess?.(response, file);
            } else {
                onError?.(new Error(response?.message || "Upload failed"));
            }
        } catch (error: any) {
            onError?.(error);
        }
    };

    const loadServicesForSite = useCallback(async (siteId?: number | null) => {
        const params =
            siteId != null && Number(siteId) > 0 ? { siteId: Number(siteId) } : {};
        const res = await callAPIAsync(
            serviceType.COMMON,
            endPoint.JOB_SITES + "/getServicesBySite",
            'GET',
            params,
        );
        if (res && res.data) {
            setServices(res.data)
        } else {
            setServices([])
        }
    }, [])

    useEffect(() => {
        if (!data) return;
        const other = data.siteId == null || isOtherSiteId(data.siteId);
        setIsOtherSite(other);
        form.setFieldsValue({
            ...data,
            siteId: other ? OTHER_SITE_ID : data.siteId,
            otherSiteName: other ? (data.siteName || '') : undefined,
            priority: +data.priority === 1,
        })
        void loadServicesForSite(other ? null : data.siteId)
    }, [data, form, loadServicesForSite])

    const validateMessages = {
        required: intl.formatMessage({ id: 'form.error.Required' }),
        whitespace: intl.formatMessage({ id: 'form.error.Whitespace' }),
    }

    const onFinishSave = async (closeable: boolean = true) => {
        const values = await form.validateFields();
        const otherSite = isOtherSiteId(values.siteId);
        const otherSiteName = values.otherSiteName?.trim() ?? '';
        if (otherSite && !otherSiteName) {
            notificationComponent('error', 3, 'Site name is required', '');
            return;
        }

        let tmp: any = { ...values }
        if (values.priority === true) {
            tmp.priority = 1;
        } else {
            tmp.priority = 2;
        }
        const Service = services.find(c => c.id === values.serviceId);
        if (Service) {
            tmp.serviceName = Service.name
        }
        if (otherSite) {
            tmp.siteId = OTHER_SITE_ID;
            tmp.isOtherSite = true;
            tmp.siteName = otherSiteName;
        } else {
            const site = siteOptionsWithOther.find(c => Number(c.id) === Number(values.siteId));
            if (site) {
                tmp.siteName = site.name
            }
            tmp.isOtherSite = false;
        }
        delete tmp.otherSiteName;

        if (profile && +profile.type === 1) {
            tmp.customerName = profile.fullName || profile.customerName || ''
            tmp.companyName =
                profile.companyName
                || profile.customerInfo?.companyName
                || profile.customerInfo?.company?.name
                || ''
        }

        tmp.attachFiles = JSON.stringify(files)
        if (!data) {
            dispatch(actions.saveInto(tmp, modalType, closeable))
            setChanged(false)
        } else {
            dispatch(actions.saveInto({ ...tmp, id: data?.id }, modalType, closeable));
            setChanged(false)
        }
    }

    const ActionBTN = () => {
        return (<>
            <ActionHeaderModalWrap>
                {
                    profile && +profile.type === 1 ? <ActionBtn
                        type="primary"
                        icon={<SaveOutlined />}
                        onClick={() => {
                            onFinishSave(false)
                            // setChanged(false)
                        }}
                        disabled={!changed}
                        loading={loadingAction}
                    >
                        {intl.formatMessage({ id: 'button.Save' })}
                    </ActionBtn> : ""
                }
                
                <ActionBtn
                    type="secondary"
                    icon={<CloseCircleOutlined />}
                    onClick={() => dispatch({ type: actions.MODAL, payload: '' })}
                >
                    {intl.formatMessage({ id: 'button.Close' })}
                </ActionBtn>
            </ActionHeaderModalWrap>
        </>)
    }

    return (
        <Modal
            visible={modalType ? true : false}
            onCancel={() => dispatch({ type: actions.MODAL, payload: null })}
            title={title}
            closable={false}
            width={900}
            footer={null}
        >
            <BodyModalWrap>
                <Form
                    form={form}
                    onFieldsChange={() => {
                        setChanged(true)
                    }}
                    validateMessages={validateMessages}
                    style={{ width: '100%' }} layout="vertical"
                >
                    <Form.Item name="disableAutoComplete" style={{ display: 'none' }}>
                        <Input autoComplete="off" name="cp" />
                    </Form.Item>
                    <Row>
                        <Col md={12} sm={12} xs={24} className="padding-media-max-576">
                            <Fieldset>
                                <FormSelect
                                    name='siteId'
                                    allowClear={true}
                                    label={"Sites"}
                                    options={siteOptionsWithOther}
                                    className="break-line"
                                    optionValue={'id'}
                                    optionLabel={'name'}
                                    isRequired={true}
                                    onChange={async (value) => {
                                        form.setFieldsValue({ staffId: null, serviceId: null });
                                        if (value == null) {
                                            setIsOtherSite(false);
                                            form.setFieldsValue({ otherSiteName: undefined });
                                            setServices([]);
                                            return;
                                        }
                                        if (isOtherSiteId(value.id)) {
                                            setIsOtherSite(true);
                                            form.setFieldsValue({
                                                siteId: OTHER_SITE_ID,
                                                otherSiteName: undefined,
                                            });
                                            await loadServicesForSite(null);
                                            return;
                                        }
                                        setIsOtherSite(false);
                                        form.setFieldsValue({ otherSiteName: undefined });
                                        await loadServicesForSite(value.id);
                                    }}
                                />
                                {isOtherSite ? (
                                    <InputForm
                                        className="break-line"
                                        name="otherSiteName"
                                        label="Site name"
                                        isRequired={true}
                                        Max={200}
                                    />
                                ) : null}
                            </Fieldset>
                        </Col>
                        {watchedSiteId || data?.serviceId ? <Col md={12} sm={12} xs={24} className="padding-media-max-576">
                            <Fieldset>
                                <FormSelect
                                    name='serviceId'
                                    allowClear={true}
                                    label={"Service"}
                                    options={services}
                                    className="break-line"
                                    optionValue={'id'}
                                    optionLabel={'name'}
                                    isRequired={true}
                                    onChange={async () => {
                                        form.setFieldsValue({ staffId: null });
                                        form.setFieldsValue({ customerId: null });
                                    }}

                                />
                            </Fieldset>
                        </Col> : ""}

                        <Col md={12} sm={12} xs={24} className="padding-media-max-576">
                            <Fieldset>
                                <InputForm
                                    className="break-line"
                                    name="subject"
                                    label={"Subject"}
                                    isRequired={true}
                                    Max={200}
                                />
                            </Fieldset>
                        </Col>

                    </Row>
                    <Row>
                        <Col md={24} sm={24} xs={24} className="padding-media-max-576">
                            <Fieldset>
                                <TextArea
                                    className="break-line"
                                    name="message"
                                    label={"Message"}
                                    isRequired={false}
                                    Max={300}
                                />
                            </Fieldset>
                        </Col>
                    </Row>
                    <Row>
                        <Col md={24} sm={24} xs={24} className="padding-media-max-576">
                            <Fieldset>
                                <SvCheckBox
                                    className="break-line"
                                    name="priority"
                                    label={"Ugrent"}
                                    isRequired={false}
                                // defaultValue={data.priority===1?true:false}
                                />
                            </Fieldset>
                        </Col>
                    </Row>
                    <Row>
                        <Col md={24} sm={24} xs={24} className="r-padding-media-max-576">
                            <Fieldset>
                                <Fieldset style={{}}>
                                    <Label>
                                        Media files
                                        <span style={{ color: "red" }}> *</span>
                                    </Label>
                                    <Upload
                                        fileList={fileList}
                                        multiple={true}
                                        listType="picture-card"
                                        onPreview={handlePreview}
                                        onRemove={(value) => {
                                            const nFiles = [...files].filter(c => c !== value.url);
                                            setFiles(nFiles)
                                            setChanged(true)
                                        }}
                                        customRequest={(option) => {
                                            handleUpdaloadImage(option)
                                        }}
                                        onChange={(info) => {
                                            handleChangeFile(info)
                                        }}
                                    >
                                        <button style={{ border: 0, background: 'none' }} type="button">
                                            <PlusOutlined />
                                            <div style={{ marginTop: 8 }}>Upload</div>
                                        </button>
                                    </Upload>
                                    {previewImage && (
                                        <Image
                                            wrapperStyle={{ display: 'none' }}
                                            preview={{
                                                visible: previewOpen,
                                                onVisibleChange: (visible) => setPreviewOpen(visible),
                                                // afterOpenChange: (visible) => !visible && setPreviewImage(''),
                                            }}
                                            src={previewImage}
                                        />
                                    )}
                                </Fieldset>
                            </Fieldset>
                        </Col>
                    </Row>


                </Form>
            </BodyModalWrap>
            <FooterModalWrap style={{ borderTop: '1px solid rgb(240, 240, 240)' }}>
                <Row justify="start" align="bottom">
                    <Col md={12} sm={12} xs={24} style={{ display: 'flex', alignItems: 'center' }}>
                        {data ? (
                            <div>
                                <p style={{ fontSize: 12 }}>
                                    {data?.createdUser &&
                                        sprintf(intl.formatMessage({ id: 'modal.createdInformation' }), {
                                            name: data?.createdUser?.fullName,
                                            datetime: moment(data?.createdAt).zone("+10:00").format(dateTimeFormat),
                                        })}
                                </p>
                                <p style={{ fontSize: 12 }}>
                                    {data?.updatedUser
                                        ? sprintf(intl.formatMessage({ id: 'modal.updatedInformation' }), {
                                            name: data?.createdUser?.fullName,
                                            datetime: moment(data?.updatedAt).zone("+10:00").format(dateTimeFormat),
                                        })
                                        : null}
                                </p>
                            </div>
                        ) : null}
                    </Col>
                    <Col md={12} sm={12} xs={24} style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end' }}>
                        {/* <Divider  /> */}
                        <Row justify="end">
                            <ActionBTN />
                        </Row>
                    </Col>
                </Row>
            </FooterModalWrap>
        </Modal>
    )
}

export default Index
