import { PlusOutlined, UploadOutlined } from '@ant-design/icons';
import Layout from '@app/components/layout/Layout';
import {
  Alert,
  DatePicker,
  Form,
  Modal,
  Tag,
  Upload,
  message,
} from 'antd';
import moment from 'moment';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useIntl } from 'react-intl';
import {
  apiCreateDoc,
  apiSendCredentialReminders,
  apiUpdateDoc,
  fetchMyCredentials,
} from '../staff-credentials/credentialsApi';
import FileThumbnail from '../staff-credentials/FileThumbnail';
import '../staff-credentials/staff-credentials.css';
import {
  AttachmentKind,
  CategoryDef,
  CredentialCategoryId,
  CredentialDoc,
  RoleRequirement,
  STATUS_META,
  StaffProfile,
  assertCredentialFile,
  attachmentKindFromName,
  readFileAsDataUrl,
  statusFromExpiry,
} from '../staff-credentials/types';
import './my-credentials.css';

type UploadFormValues = {
  issueDate?: moment.Moment | null;
  expiryDate?: moment.Moment | null;
};

type UploadTarget = {
  categoryId: CredentialCategoryId;
  categoryName: string;
  doc?: CredentialDoc;
};

const MyCredentialsPage: React.FC = () => {
  const intl = useIntl();
  const [loading, setLoading] = useState(true);
  const [categories, setCategories] = useState<CategoryDef[]>([]);
  const [roleRequirements, setRoleRequirements] = useState<RoleRequirement[]>([]);
  const [staff, setStaff] = useState<StaffProfile | null>(null);
  const [docs, setDocs] = useState<CredentialDoc[]>([]);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchMyCredentials();
      setCategories(data.categories);
      setRoleRequirements(data.roleRequirements);
      setStaff(data.staff);
      setDocs(
        data.docs.map((d) => ({
          ...d,
          status: statusFromExpiry(d.status, d.expiryDate),
        })),
      );
    } catch (e) {
      message.error((e as Error)?.message || 'Could not load credentials');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    if (!staff?.staffId || loading) return;
    const dayKey = new Date().toISOString().slice(0, 10);
    const key = `s360-cred-mail-${staff.staffId}-${dayKey}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
    void apiSendCredentialReminders().then((res) => {
      if (res?.code === 1 && res?.data?.emailed > 0) {
        message.info('A credentials reminder email was sent to you', 5);
      }
    });
  }, [staff?.staffId, loading]);

  const categoryName = (id: CredentialCategoryId) =>
    categories.find((c) => c.id === id)?.name || id;

  const requiredIds = useMemo(() => {
    if (!staff?.role) return [] as CredentialCategoryId[];
    const req = roleRequirements.find((r) => r.role === staff.role);
    if (!req || req.enforced === false) return [] as CredentialCategoryId[];
    return req.categoryIds || [];
  }, [staff?.role, roleRequirements]);

  const docsByCategory = useMemo(() => {
    const map = new Map<CredentialCategoryId, CredentialDoc[]>();
    for (const doc of docs) {
      const list = map.get(doc.category) || [];
      list.push(doc);
      map.set(doc.category, list);
    }
    return map;
  }, [docs]);

  const otherCategoryIds = useMemo(() => {
    const required = new Set(requiredIds);
    return [...docsByCategory.keys()].filter((id) => !required.has(id));
  }, [docsByCategory, requiredIds]);

  const banner = useMemo(() => {
    let missing = 0;
    let expiring = 0;
    let expired = 0;
    let declined = 0;
    for (const id of requiredIds) {
      const list = docsByCategory.get(id) || [];
      if (!list.length) missing += 1;
    }
    for (const doc of docs) {
      if (doc.status === 'expiring_soon') expiring += 1;
      if (doc.status === 'expired') expired += 1;
      if (doc.status === 'declined') declined += 1;
    }
    if (!(missing + expiring + expired + declined)) return null;
    const parts: string[] = [];
    if (missing) parts.push(`${missing} missing`);
    if (expired) parts.push(`${expired} expired`);
    if (expiring) parts.push(`${expiring} expiring soon`);
    if (declined) parts.push(`${declined} declined`);
    return {
      title: 'Action needed',
      detail: `Please update your credentials: ${parts.join(', ')}.`,
    };
  }, [requiredIds, docsByCategory, docs]);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadTarget, setUploadTarget] = useState<UploadTarget | null>(null);
  const [attachmentName, setAttachmentName] = useState<string>();
  const [attachmentUrl, setAttachmentUrl] = useState<string>();
  const [attachmentKind, setAttachmentKind] = useState<AttachmentKind>();
  const [form] = Form.useForm<UploadFormValues>();

  const openUpload = (target: UploadTarget) => {
    setUploadTarget(target);
    setAttachmentName(target.doc?.attachmentName);
    setAttachmentUrl(target.doc?.attachmentUrl);
    setAttachmentKind(target.doc?.attachmentKind);
    form.setFieldsValue({
      issueDate: target.doc?.issueDate
        ? moment(target.doc.issueDate, 'YYYY-MM-DD')
        : null,
      expiryDate: target.doc?.expiryDate
        ? moment(target.doc.expiryDate, 'YYYY-MM-DD')
        : null,
    });
    setUploadOpen(true);
  };

  const closeUpload = () => {
    setUploadOpen(false);
    setUploadTarget(null);
    form.resetFields();
    setAttachmentName(undefined);
    setAttachmentUrl(undefined);
    setAttachmentKind(undefined);
  };

  const handleUploadSave = async () => {
    if (!uploadTarget || !staff?.staffId) return;
    try {
      const values = await form.validateFields();
      if (!attachmentUrl || !attachmentName) {
        message.warning('Attach a file first');
        return;
      }
      const payload: Record<string, unknown> = {
        staffId: staff.staffId,
        category: uploadTarget.categoryId,
        details: uploadTarget.doc?.details,
        issueDate: values.issueDate
          ? values.issueDate.format('YYYY-MM-DD')
          : undefined,
        expiryDate: values.expiryDate
          ? values.expiryDate.format('YYYY-MM-DD')
          : undefined,
        attachmentName,
        attachmentKind,
      };
      if (String(attachmentUrl).startsWith('data:')) {
        payload.attachmentDataUrl = attachmentUrl;
      } else {
        payload.attachmentUrl = attachmentUrl;
      }

      const res = uploadTarget.doc
        ? await apiUpdateDoc(uploadTarget.doc.id, payload)
        : await apiCreateDoc(payload);
      if (res?.code !== 1) {
        message.error(res?.message || 'Upload failed');
        return;
      }
      await reload();
      message.success('Uploaded — pending admin review');
      closeUpload();
    } catch {
      /* validation */
    }
  };

  const renderDocCard = (
    categoryId: CredentialCategoryId,
    name: string,
    doc: CredentialDoc | undefined,
    allowAddAnother: boolean,
  ) => (
    <article key={doc?.id || `gap-${categoryId}`} className="myc-card">
      <div className="myc-card-main">
        <div className="myc-card-thumb">
          {doc ? (
            <FileThumbnail
              name={doc.attachmentName}
              url={doc.attachmentUrl}
              kind={doc.attachmentKind}
            />
          ) : (
            <div className="myc-empty-thumb">No file</div>
          )}
        </div>
        <div className="myc-card-body">
          <div className="myc-card-title-row">
            <h3>{name}</h3>
            <Tag
              color={
                STATUS_META[doc ? doc.status : 'missing'].color
              }
            >
              {STATUS_META[doc ? doc.status : 'missing'].label}
            </Tag>
          </div>
          {doc?.details ? <p className="myc-meta">{doc.details}</p> : null}
          <p className="myc-meta">
            Expiry: {doc?.expiryDate || '—'}
            {doc?.issueDate ? ` · Issued ${doc.issueDate}` : ''}
          </p>
          {doc?.status === 'declined' && doc.verificationNotes ? (
            <Alert
              type="error"
              showIcon
              className="myc-decline-note"
              message="Declined by admin"
              description={doc.verificationNotes}
            />
          ) : null}
        </div>
      </div>
      <div className="myc-card-actions">
        <button
          type="button"
          className="ast-primary"
          onClick={() =>
            openUpload({
              categoryId,
              categoryName: name,
              doc,
            })
          }
        >
          <UploadOutlined /> {doc ? 'Replace' : 'Upload'}
        </button>
        {allowAddAnother && doc ? (
          <button
            type="button"
            className="scr-secondary-btn scr-secondary-btn--sm"
            onClick={() =>
              openUpload({
                categoryId,
                categoryName: name,
              })
            }
          >
            <PlusOutlined /> Add another
          </button>
        ) : null}
      </div>
    </article>
  );

  if (!loading && !staff) {
    return (
      <Layout title="My credentials">
        <div className="ast-page scr-page myc-page">
          <header className="ast-heading">
            <div className="ast-heading-main">
              <div>
                <h1>My credentials</h1>
                <p className="ast-sub">
                  You are not on the credentials register yet. Ask your admin to add
                  you under Staff Credentials.
                </p>
              </div>
            </div>
          </header>
        </div>
      </Layout>
    );
  }

  return (
    <Layout title="My credentials">
      <div className="ast-page scr-page myc-page">
        <header className="ast-heading">
          <div className="ast-heading-main">
            <div>
              <h1>My credentials</h1>
              <p className="ast-sub">
                {loading
                  ? 'Loading…'
                  : intl.formatMessage({ id: 'myCredentials.subtitle' })}
                {!loading && staff?.role ? ` Role: ${staff.role}.` : ''}
              </p>
            </div>
          </div>
        </header>

        {banner ? (
          <Alert
            className="myc-banner"
            type="warning"
            showIcon
            message={banner.title}
            description={banner.detail}
          />
        ) : null}

        <section className="ast-panel myc-list-panel">
          <div className="ast-toolbar">
            <h2>Required for your role</h2>
          </div>
          <div className="myc-list">
            {!requiredIds.length ? (
              <p className="scr-muted">
                {staff?.role &&
                roleRequirements.find((r) => r.role === staff.role)?.enforced ===
                  false
                  ? 'Your role is set to Not required — nothing is required right now.'
                  : 'No required categories for your role yet.'}
              </p>
            ) : (
              requiredIds.flatMap((categoryId) => {
                const name = categoryName(categoryId);
                const list = docsByCategory.get(categoryId) || [];
                if (!list.length) {
                  return [renderDocCard(categoryId, name, undefined, false)];
                }
                return list.map((doc) =>
                  renderDocCard(categoryId, name, doc, true),
                );
              })
            )}
          </div>
        </section>

        {otherCategoryIds.length ? (
          <section className="ast-panel myc-list-panel">
            <div className="ast-toolbar">
              <h2>Other documents</h2>
            </div>
            <div className="myc-list">
              {otherCategoryIds.flatMap((categoryId) => {
                const name = categoryName(categoryId);
                const list = docsByCategory.get(categoryId) || [];
                return list.map((doc) =>
                  renderDocCard(categoryId, name, doc, true),
                );
              })}
            </div>
          </section>
        ) : null}
      </div>

      <Modal
        className="scr-doc-modal"
        title={
          uploadTarget
            ? `${uploadTarget.doc ? 'Replace' : 'Upload'} — ${uploadTarget.categoryName}`
            : 'Upload'
        }
        open={uploadOpen}
        onCancel={closeUpload}
        onOk={handleUploadSave}
        okText="Submit for review"
        width={480}
        centered
        destroyOnClose
      >
        <Form form={form} layout="vertical" requiredMark={false} className="scr-doc-form">
          <Form.Item label="File" required>
            <Upload
              accept="image/*,.pdf,.doc,.docx"
              showUploadList={false}
              beforeUpload={async (file) => {
                const err = assertCredentialFile(file);
                if (err) {
                  message.error(err);
                  return false;
                }
                try {
                  const url = await readFileAsDataUrl(file);
                  setAttachmentName(file.name);
                  setAttachmentUrl(url);
                  setAttachmentKind(attachmentKindFromName(file.name, file.type));
                } catch {
                  message.error('Could not read file');
                }
                return false;
              }}
            >
              <button type="button" className="scr-modal-secondary">
                <UploadOutlined /> Choose file
              </button>
            </Upload>
            {attachmentName ? (
              <div className="myc-upload-preview">
                <FileThumbnail
                  name={attachmentName}
                  url={attachmentUrl}
                  kind={attachmentKind}
                />
                <span>{attachmentName}</span>
              </div>
            ) : null}
          </Form.Item>
          <Form.Item name="issueDate" label="Issue date">
            <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" />
          </Form.Item>
          <Form.Item name="expiryDate" label="Expiry date">
            <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" />
          </Form.Item>
          <p className="scr-muted">
            Max 10 MB. Submitting sets status to pending review.
          </p>
        </Form>
      </Modal>
    </Layout>
  );
};

export default MyCredentialsPage;
