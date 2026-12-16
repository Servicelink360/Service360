import {
  CheckCircleOutlined,
  CheckOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  CloseOutlined,
  CloudUploadOutlined,
  CopyOutlined,
  DownloadOutlined,
  EditOutlined,
  ExclamationCircleOutlined,
  EyeOutlined,
  FileOutlined,
  FilePdfOutlined,
  FileProtectOutlined,
  FolderOutlined,
  InfoCircleOutlined,
  MoreOutlined,
  PlusOutlined,
  SafetyCertificateOutlined,
  UploadOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import Layout from '@app/components/layout/Layout';
import {
  DatePicker,
  Dropdown,
  Form,
  Menu,
  Modal,
  Select,
  Upload,
  message,
} from 'antd';
import moment from 'moment';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  apiCreateDoc,
  apiUpdateDoc,
  fetchMyCredentials,
} from '../staff-credentials/credentialsApi';
import FileThumbnail from '../staff-credentials/FileThumbnail';
import { uploadCredentialFile } from '../staff-credentials/uploadCredentialFile';
import '../staff-credentials/staff-credentials.css';
import {
  AttachmentKind,
  CategoryDef,
  CredentialCategoryId,
  CredentialDoc,
  CredentialStatus,
  RoleRequirement,
  MAX_CREDENTIAL_UPLOAD_BYTES,
  STATUS_META,
  StaffProfile,
  assertCredentialFile,
  requiredCategoriesForStaffRoles,
  staffRoleList,
  staffRolesLabel,
  statusFromExpiry,
} from '../staff-credentials/types';
import './my-credentials.css';

const formatFileSize = (bytes?: number) => {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

type UploadFormValues = {
  category?: CredentialCategoryId;
  issueDate?: moment.Moment | null;
  expiryDate?: moment.Moment | null;
};

type UploadTarget = {
  categoryId?: CredentialCategoryId;
  categoryName?: string;
  doc?: CredentialDoc;
  pickCategory?: boolean;
  categoryOptions?: CredentialCategoryId[];
};

type RowItem = {
  key: string;
  categoryId: CredentialCategoryId;
  name: string;
  doc?: CredentialDoc;
  status: CredentialStatus | 'missing';
};

const formatDate = (iso?: string | null) =>
  iso ? moment(iso, 'YYYY-MM-DD').format('DD MMM YYYY') : '—';

const statusTone = (status: CredentialStatus | 'missing') => {
  if (status === 'pending_verification') return 'scm-pending';
  if (status === 'expiring_soon') return 'scm-expiring';
  if (status === 'declined') return 'scm-rejected';
  if (status === 'expired') return 'scm-expired';
  if (status === 'missing') return 'scm-missing';
  if (status === 'valid') return 'scm-valid';
  return 'scm-pending';
};

const StatusBadge: React.FC<{ status: CredentialStatus | 'missing' }> = ({
  status,
}) => {
  const label =
    status === 'missing' ? 'Missing' : STATUS_META[status]?.label || status;
  const icon =
    status === 'valid' ? (
      <CheckCircleOutlined />
    ) : status === 'pending_verification' ? (
      <ClockCircleOutlined />
    ) : status === 'expiring_soon' ? (
      <ClockCircleOutlined />
    ) : status === 'missing' ? (
      <CloseCircleOutlined />
    ) : (
      <WarningOutlined />
    );
  return (
    <span className={`scm-status ${statusTone(status)}`}>
      {icon}
      {label}
    </span>
  );
};

const MyCredentialsPage: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [categories, setCategories] = useState<CategoryDef[]>([]);
  const [roleRequirements, setRoleRequirements] = useState<RoleRequirement[]>(
    [],
  );
  const [staff, setStaff] = useState<StaffProfile | null>(null);
  const [docs, setDocs] = useState<CredentialDoc[]>([]);
  const [statsExpanded, setStatsExpanded] = useState(false);
  const [expandedDocKey, setExpandedDocKey] = useState<string | null>(null);
  const requiredRef = useRef<HTMLElement | null>(null);
  const otherRef = useRef<HTMLElement | null>(null);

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

  const categoryName = (id: CredentialCategoryId) =>
    categories.find((c) => c.id === id)?.name || id;

  const requiredIds = useMemo(
    () =>
      requiredCategoriesForStaffRoles(
        staffRoleList(staff),
        roleRequirements,
        staff?.dismissedCategorySlugs || [],
      ),
    [staff, roleRequirements],
  );

  const docsByCategory = useMemo(() => {
    const map = new Map<CredentialCategoryId, CredentialDoc[]>();
    for (const doc of docs) {
      const list = map.get(doc.category) || [];
      list.push(doc);
      map.set(doc.category, list);
    }
    return map;
  }, [docs]);

  /** Required categories with no real (non-placeholder) document yet. */
  const missingIds = useMemo(
    () =>
      requiredIds.filter((id) => {
        const list = docsByCategory.get(id) || [];
        if (!list.length) return true;
        return list.every((d) => d.status === 'missing' && !d.attachmentUrl);
      }),
    [requiredIds, docsByCategory],
  );

  const requiredRows = useMemo((): RowItem[] => {
    const rows: RowItem[] = [];
    for (const categoryId of requiredIds) {
      const name = categoryName(categoryId);
      const list = docsByCategory.get(categoryId) || [];
      if (!list.length) {
        rows.push({
          key: `gap-${categoryId}`,
          categoryId,
          name,
          status: 'missing',
        });
        continue;
      }
      for (const doc of list) {
        rows.push({
          key: doc.id,
          categoryId,
          name,
          doc,
          status: doc.status,
        });
      }
    }
    return rows;
  }, [requiredIds, docsByCategory, categories]);

  const otherRows = useMemo((): RowItem[] => {
    const required = new Set(requiredIds);
    const rows: RowItem[] = [];
    for (const [categoryId, list] of docsByCategory.entries()) {
      if (required.has(categoryId)) continue;
      const name = categoryName(categoryId);
      for (const doc of list) {
        rows.push({
          key: doc.id,
          categoryId,
          name,
          doc,
          status: doc.status,
        });
      }
    }
    return rows;
  }, [docsByCategory, requiredIds, categories]);

  const counts = useMemo(() => {
    let valid = 0;
    let expiring = 0;
    let expired = 0;
    let pending = 0;
    let declined = 0;
    let missingPlaceholders = 0;
    for (const doc of docs) {
      if (doc.status === 'valid') valid += 1;
      if (doc.status === 'expiring_soon') expiring += 1;
      if (doc.status === 'expired') expired += 1;
      if (doc.status === 'pending_verification') pending += 1;
      if (doc.status === 'declined') declined += 1;
      if (doc.status === 'missing') missingPlaceholders += 1;
    }
    return {
      total: docs.length,
      valid,
      expiring,
      expired,
      pending,
      declined,
      // Prefer role-gap count (includes dismissed/absent). Fall back to raw
      // placeholders only when no roles are enforced yet.
      missing: missingIds.length
        ? missingIds.length
        : missingPlaceholders,
    };
  }, [docs, missingIds]);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadSaving, setUploadSaving] = useState(false);
  const [uploadTarget, setUploadTarget] = useState<UploadTarget | null>(null);
  const [attachmentName, setAttachmentName] = useState<string>();
  const [attachmentUrl, setAttachmentUrl] = useState<string>();
  const [attachmentKind, setAttachmentKind] = useState<AttachmentKind>();
  const [attachmentSize, setAttachmentSize] = useState<number | undefined>();
  const [form] = Form.useForm<UploadFormValues>();

  const openUpload = (target: UploadTarget) => {
    setUploadTarget(target);
    setAttachmentName(target.doc?.attachmentName);
    setAttachmentUrl(target.doc?.attachmentUrl);
    setAttachmentKind(target.doc?.attachmentKind);
    setAttachmentSize(undefined);
    setUploadSaving(false);
    form.setFieldsValue({
      category: target.categoryId,
      issueDate: target.doc?.issueDate
        ? moment(target.doc.issueDate, 'YYYY-MM-DD')
        : null,
      expiryDate: target.doc?.expiryDate
        ? moment(target.doc.expiryDate, 'YYYY-MM-DD')
        : null,
    });
    setUploadOpen(true);
  };

  const clearAttachment = () => {
    setAttachmentName(undefined);
    setAttachmentUrl(undefined);
    setAttachmentKind(undefined);
    setAttachmentSize(undefined);
  };

  const closeUpload = () => {
    if (uploadSaving) return;
    setUploadOpen(false);
    setUploadTarget(null);
    form.resetFields();
    clearAttachment();
    setUploadSaving(false);
  };

  const handleUploadSave = async () => {
    if (!uploadTarget || !staff?.staffId || uploadSaving) return;
    setUploadSaving(true);
    try {
      const values = await form.validateFields();
      const categoryId =
        values.category || uploadTarget.categoryId || uploadTarget.doc?.category;
      if (!categoryId) {
        message.warning('Select a category');
        return;
      }
      if (!attachmentUrl || !attachmentName) {
        message.warning('Attach a file first');
        return;
      }
      const payload: Record<string, unknown> = {
        staffId: staff.staffId,
        category: categoryId,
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
      setUploadOpen(false);
      setUploadTarget(null);
      form.resetFields();
      clearAttachment();
    } catch {
      /* validation */
    } finally {
      setUploadSaving(false);
    }
  };

  const attachFile = async (file: File) => {
    const err = assertCredentialFile(file);
    if (err) {
      message.error(err);
      return;
    }
    try {
      const uploaded = await uploadCredentialFile(file);
      setAttachmentName(uploaded.attachmentName);
      setAttachmentUrl(uploaded.attachmentUrl);
      setAttachmentKind(uploaded.attachmentKind);
      setAttachmentSize(file.size);
      message.success(`Attached ${file.name}`);
    } catch (e) {
      message.error((e as Error)?.message || 'Could not attach file');
    }
  };

  const openAddRequired = () => {
    const options = missingIds.length ? missingIds : requiredIds;
    if (!options.length) {
      message.info('No required categories to upload');
      return;
    }
    if (options.length === 1) {
      openUpload({
        categoryId: options[0],
        categoryName: categoryName(options[0]),
      });
      return;
    }
    openUpload({
      pickCategory: true,
      categoryOptions: options,
      categoryId: options[0],
      categoryName: categoryName(options[0]),
    });
  };

  const openAddOther = () => {
    const required = new Set(requiredIds);
    const options = categories
      .map((c) => c.id)
      .filter((id) => !required.has(id));
    openUpload({
      pickCategory: true,
      categoryOptions: options.length ? options : categories.map((c) => c.id),
      categoryId: (options[0] || categories[0]?.id) as
        | CredentialCategoryId
        | undefined,
      categoryName: categoryName(
        (options[0] || categories[0]?.id) as CredentialCategoryId,
      ),
    });
  };

  /** Scroll to required docs — Upload stays on each missing row (not this button). */
  const viewMissing = () => {
    requiredRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const categorySelectOptions = (ids?: CredentialCategoryId[]) => {
    const list = ids?.length
      ? categories.filter((c) => ids.includes(c.id))
      : categories;
    return list.map((c) => ({ value: c.id, label: c.name }));
  };

  const initials = (name?: string) =>
    String(name || '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0])
      .join('')
      .toUpperCase() || '?';

  const categoryIcon = (row: RowItem) =>
    row.doc?.attachmentKind === 'pdf' ||
    /\.pdf$/i.test(row.doc?.attachmentName || '') ? (
      <FilePdfOutlined className="scm-file-icon" />
    ) : (
      <FileOutlined className="scm-file-icon" />
    );

  const docMenu = (row: RowItem) => (
    <Menu className="scm-menu">
      <Menu.Item
        key="view"
        icon={<EyeOutlined />}
        onClick={() => {
          if (row.doc?.attachmentUrl) {
            window.open(row.doc.attachmentUrl, '_blank');
          } else {
            message.info('No file attached');
          }
        }}
      >
        View
      </Menu.Item>
      <Menu.Item
        key="edit"
        icon={<EditOutlined />}
        onClick={() =>
          openUpload({
            categoryId: row.categoryId,
            categoryName: row.name,
            doc: row.doc,
          })
        }
      >
        Edit
      </Menu.Item>
      <Menu.Item
        key="another"
        icon={<CopyOutlined />}
        onClick={() =>
          openUpload({
            categoryId: row.categoryId,
            categoryName: row.name,
          })
        }
      >
        Add Another
      </Menu.Item>
      <Menu.Item
        key="details"
        icon={<FileProtectOutlined />}
        onClick={() =>
          setExpandedDocKey((k) => (k === row.key ? null : row.key))
        }
      >
        {expandedDocKey === row.key ? 'Hide details' : 'Show details'}
      </Menu.Item>
    </Menu>
  );

  const renderDesktopActions = (row: RowItem) => {
    if (!row.doc) {
      return (
        <div className="scm-actions">
          <button
            type="button"
            className="scm-btn"
            onClick={() =>
              openUpload({
                categoryId: row.categoryId,
                categoryName: row.name,
              })
            }
          >
            <UploadOutlined /> Upload
          </button>
        </div>
      );
    }
    return (
      <div className="scm-actions">
        {row.doc.attachmentUrl ? (
          <a
            className="scm-icon-btn"
            href={row.doc.attachmentUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Download"
            title="Download"
          >
            <DownloadOutlined />
          </a>
        ) : (
          <button
            type="button"
            className="scm-icon-btn"
            disabled
            aria-label="No file"
          >
            <DownloadOutlined />
          </button>
        )}
        <Dropdown overlay={docMenu(row)} trigger={['click']} placement="bottomRight">
          <button type="button" className="scm-icon-btn" aria-label="More">
            <MoreOutlined />
          </button>
        </Dropdown>
      </div>
    );
  };

  const renderMobileCards = (rows: RowItem[]) => (
    <div className="mc-mobile-list" aria-label="Documents">
      {rows.map((row) => {
        if (!row.doc) {
          return (
            <article key={row.key} className="mc-doc-card mc-doc-card--missing">
              <div className="mc-doc-card-main">
                <span className="mc-doc-card-icon mc-doc-card-icon--missing" aria-hidden>
                  <CloseCircleOutlined />
                </span>
                <div>
                  <strong>{row.name}</strong>
                  <span className="mc-doc-missing-label">Missing document</span>
                </div>
              </div>
              <button
                type="button"
                className="mc-upload-btn"
                onClick={() =>
                  openUpload({
                    categoryId: row.categoryId,
                    categoryName: row.name,
                  })
                }
              >
                <UploadOutlined /> Upload
              </button>
            </article>
          );
        }

        const expanded = expandedDocKey === row.key;
        return (
          <article key={row.key} className="mc-doc-card">
            <div className="mc-doc-card-head">
              <div className="mc-doc-card-main">
                <span className="mc-doc-card-icon" aria-hidden>
                  {categoryIcon(row)}
                </span>
                <strong>{row.name}</strong>
              </div>
              <Dropdown
                overlay={docMenu(row)}
                trigger={['click']}
                placement="bottomRight"
              >
                <button
                  type="button"
                  className="mc-more-btn"
                  aria-label="More actions"
                >
                  <MoreOutlined />
                </button>
              </Dropdown>
            </div>
            <div className="mc-doc-card-status">
              <StatusBadge status={row.status} />
              {row.doc.verified ? (
                <span className="mc-verified">
                  <CheckCircleOutlined /> Verified
                </span>
              ) : (
                <span className="mc-unverified">Not verified</span>
              )}
            </div>
            {row.doc.expiryDate ? (
              <p className="mc-doc-expiry">
                Expires: {formatDate(row.doc.expiryDate)}
              </p>
            ) : null}
            {row.doc.status === 'declined' && row.doc.verificationNotes ? (
              <p className="mc-decline">Declined: {row.doc.verificationNotes}</p>
            ) : null}
            {expanded ? (
              <div className="mc-doc-expand">
                <div>
                  <strong>Issued</strong> {formatDate(row.doc.issueDate)}
                </div>
                <div>
                  <strong>Details</strong> {row.doc.details || '—'}
                </div>
                {(row.doc.attachmentUrl || row.doc.attachmentName) && (
                  <FileThumbnail
                    name={row.doc.attachmentName}
                    url={row.doc.attachmentUrl}
                    kind={row.doc.attachmentKind}
                  />
                )}
              </div>
            ) : null}
            <div className="mc-doc-card-actions">
              <button
                type="button"
                className="mc-text-btn"
                onClick={() => {
                  if (row.doc?.attachmentUrl) {
                    window.open(row.doc.attachmentUrl, '_blank');
                  } else {
                    message.info('No file attached');
                  }
                }}
              >
                <EyeOutlined /> View
              </button>
              <button
                type="button"
                className="mc-text-btn"
                disabled={!row.doc.attachmentUrl}
                onClick={() => {
                  if (row.doc?.attachmentUrl) {
                    window.open(row.doc.attachmentUrl, '_blank');
                  }
                }}
              >
                <DownloadOutlined /> Download
              </button>
            </div>
          </article>
        );
      })}
    </div>
  );

  const renderTable = (rows: RowItem[], emptyText: string) => {
    if (!rows.length) {
      return <div className="scm-empty mc-empty">{emptyText}</div>;
    }
    return (
      <>
        <div className="scm-table-wrap scm-table-wrap--desktop">
          <table className="scm-table">
            <thead>
              <tr>
                <th>Category</th>
                <th>Details</th>
                <th>Status</th>
                <th>Issued Date</th>
                <th>Expiry Date</th>
                <th>File</th>
                <th>Verified</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key}>
                  <td>
                    <div className="scm-category">
                      {categoryIcon(row)}
                      <div>
                        <div>{row.name}</div>
                        {row.doc?.status === 'declined' &&
                        row.doc.verificationNotes ? (
                          <div className="mc-decline">
                            Declined: {row.doc.verificationNotes}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </td>
                  <td>{row.doc?.details || '—'}</td>
                  <td>
                    <StatusBadge status={row.status} />
                  </td>
                  <td>{formatDate(row.doc?.issueDate)}</td>
                  <td>{formatDate(row.doc?.expiryDate)}</td>
                  <td>
                    {row.doc ? (
                      <FileThumbnail
                        name={row.doc.attachmentName}
                        url={row.doc.attachmentUrl}
                        kind={row.doc.attachmentKind}
                      />
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>
                    {row.doc?.verified ? (
                      <span className="scm-status scm-valid">Yes</span>
                    ) : (
                      <span className="scm-status scm-unverified">No</span>
                    )}
                  </td>
                  <td>{renderDesktopActions(row)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {renderMobileCards(rows)}
      </>
    );
  };

  if (!loading && !staff) {
    return (
      <Layout title="My credentials">
        <div className="my-credentials">
          <div className="mc-page-panel">
            <p className="mc-sub">
              You are not on the credentials register yet. Ask your admin to add
              you under <strong>Staff Credentials</strong> (Add to register or
              Sync Directory staff).
            </p>
          </div>
        </div>
      </Layout>
    );
  }

  const uploadCategoryLabel =
    uploadTarget?.categoryName ||
    (uploadTarget?.doc
      ? categoryName(uploadTarget.doc.category)
      : uploadTarget?.categoryId
        ? categoryName(uploadTarget.categoryId)
        : '') ||
    'Select a category';

  const showActionAlert =
    counts.missing + counts.expired + counts.expiring + counts.declined > 0;

  const actionParts: string[] = [];
  if (counts.missing) actionParts.push(`${counts.missing} missing`);
  if (counts.expiring) actionParts.push(`${counts.expiring} expiring soon`);
  if (counts.expired) actionParts.push(`${counts.expired} expired`);
  if (counts.declined) actionParts.push(`${counts.declined} declined`);

  return (
    <Layout title="My credentials">
      <div className="my-credentials">
        <div className="mc-page-panel staff-credentials-modal">
          <header className="scm-header mc-page-header mc-desktop-only">
            <div className="mc-page-title">
              <span className="mc-title-icon" aria-hidden>
                <SafetyCertificateOutlined />
              </span>
              <div>
                <h2>My Credentials</h2>
                <p className="mc-sub">
                  {loading
                    ? 'Loading…'
                    : 'Upload and manage your compliance documents required for your roles.'}
                </p>
              </div>
            </div>
          </header>

          <div className="scm-body mc-body">
            <div className="scm-profile mc-profile">
              <div className="scm-person">
                <div className="scm-avatar" aria-hidden>
                  {initials(staff?.staffName)}
                </div>
                <div>
                  <h3>{staff?.staffName || 'Staff'}</h3>
                  <div className="scm-role">
                    <span>{staffRolesLabel(staff) || 'No roles assigned'}</span>
                  </div>
                </div>
              </div>
              <div className="scm-summary mc-desktop-only">
                <span className="scm-counter scm-valid">
                  <CheckCircleOutlined /> Valid {counts.valid}
                </span>
                <span className="scm-counter scm-expiring">
                  <ClockCircleOutlined /> Expiring {counts.expiring}
                </span>
                <span className="scm-counter scm-expired">
                  <ExclamationCircleOutlined /> Expired {counts.expired}
                </span>
                <span className="scm-counter scm-missing">
                  <WarningOutlined /> Missing {counts.missing}
                </span>
                <span className="scm-counter scm-pending">
                  <ClockCircleOutlined /> Pending {counts.pending}
                </span>
                {counts.declined > 0 ? (
                  <span className="scm-counter scm-rejected">
                    <WarningOutlined /> Declined {counts.declined}
                  </span>
                ) : null}
              </div>
            </div>

            <div className="mc-stats" aria-label="Credential statistics">
              <div className="mc-stat mc-stat--valid">
                <CheckCircleOutlined />
                <span>Valid</span>
                <strong>{counts.valid}</strong>
              </div>
              <div className="mc-stat mc-stat--expiring">
                <ClockCircleOutlined />
                <span>Expiring</span>
                <strong>{counts.expiring}</strong>
              </div>
              <div className="mc-stat mc-stat--missing">
                <CloseCircleOutlined />
                <span>Missing</span>
                <strong>{counts.missing}</strong>
              </div>
              <div className="mc-stat mc-stat--pending">
                <ClockCircleOutlined />
                <span>Pending</span>
                <strong>{counts.pending}</strong>
              </div>
              {statsExpanded ? (
                <>
                  <div className="mc-stat">
                    <FileProtectOutlined />
                    <span>Total</span>
                    <strong>{counts.total}</strong>
                  </div>
                  <div className="mc-stat mc-stat--expired">
                    <ExclamationCircleOutlined />
                    <span>Expired</span>
                    <strong>{counts.expired}</strong>
                  </div>
                  <div className="mc-stat mc-stat--declined">
                    <WarningOutlined />
                    <span>Declined</span>
                    <strong>{counts.declined}</strong>
                  </div>
                </>
              ) : null}
            </div>
            <button
              type="button"
              className="mc-stats-toggle"
              onClick={() => setStatsExpanded((v) => !v)}
            >
              {statsExpanded ? 'Hide extra stats' : 'More stats'}
            </button>

            {showActionAlert ? (
              <>
                <div className="scm-alert mc-desktop-only" role="status">
                  <WarningOutlined />
                  <div className="scm-alert-copy">
                    <strong>
                      {counts.missing
                        ? 'Missing required categories for your roles'
                        : 'Action needed'}
                    </strong>
                    <p>
                      {counts.missing
                        ? missingIds.map((id) => categoryName(id)).join(', ')
                        : 'Please update your credentials.'}
                      {counts.expired ? ` · ${counts.expired} expired` : ''}
                      {counts.expiring
                        ? ` · ${counts.expiring} expiring soon`
                        : ''}
                      {counts.declined
                        ? ` · ${counts.declined} declined`
                        : ''}
                    </p>
                  </div>
                  {counts.missing > 0 ? (
                    <button
                      type="button"
                      className="scm-btn"
                      onClick={viewMissing}
                    >
                      View Missing ({counts.missing}) ›
                    </button>
                  ) : null}
                </div>
                <button
                  type="button"
                  className="mc-action-alert"
                  onClick={viewMissing}
                >
                  <WarningOutlined className="mc-action-alert-icon" />
                  <span className="mc-action-alert-copy">
                    <strong>Action required</strong>
                    <span>{actionParts.join(' · ')}</span>
                    {counts.missing > 0 ? (
                      <span className="mc-action-alert-cats">
                        {missingIds.map((id) => categoryName(id)).join(', ')}
                      </span>
                    ) : null}
                  </span>
                </button>
              </>
            ) : null}

            <div
              className="scm-toolbar mc-section-head"
              ref={requiredRef as React.RefObject<HTMLDivElement>}
            >
              <h3>
                <FileProtectOutlined />{' '}
                <span className="mc-section-title-full">Required for Your Roles</span>
                <span className="mc-section-title-short">Required for your roles</span>
              </h3>
              <button
                type="button"
                className="scm-btn scm-btn-primary mc-desktop-only"
                onClick={openAddRequired}
              >
                <PlusOutlined /> Add Document
              </button>
              <button
                type="button"
                className="mc-add-btn"
                aria-label="Add document"
                onClick={openAddRequired}
              >
                <PlusOutlined />
              </button>
            </div>
            {renderTable(
              requiredRows,
              !requiredIds.length
                ? (() => {
                    const assigned = staffRoleList(staff);
                    if (
                      assigned.length &&
                      assigned.every((name) => {
                        const req = roleRequirements.find(
                          (r) =>
                            String(r.role || '').trim().toLowerCase() ===
                            name.trim().toLowerCase(),
                        );
                        return req && req.enforced === false;
                      })
                    ) {
                      return 'Your roles are set to Not required — nothing is required right now.';
                    }
                    return 'No required categories for your roles yet.';
                  })()
                : 'No required documents yet.',
            )}

            <div
              className="scm-toolbar mc-section-head"
              style={{ marginTop: 20 }}
              ref={otherRef as React.RefObject<HTMLDivElement>}
            >
              <h3>
                <FolderOutlined />{' '}
                <span className="mc-section-title-full">Other Documents</span>
                <span className="mc-section-title-short">Other documents</span>
              </h3>
              <button
                type="button"
                className="scm-btn mc-desktop-only"
                onClick={openAddOther}
              >
                <PlusOutlined /> Add Document
              </button>
              <button
                type="button"
                className="mc-add-btn"
                aria-label="Add other document"
                onClick={openAddOther}
              >
                <PlusOutlined />
              </button>
            </div>
            {renderTable(
              otherRows,
              'No other documents yet — use Add Document to upload one.',
            )}
          </div>
        </div>
      </div>

      <Modal
        className="mc-upload-modal"
        wrapClassName="mc-upload-modal-wrap"
        open={uploadOpen}
        onCancel={closeUpload}
        footer={null}
        closable={false}
        width={480}
        centered
        destroyOnClose
        maskClosable={!uploadSaving}
        keyboard={!uploadSaving}
      >
        <div className="mc-upload-sheet">
          <div className="mc-upload-grabber" aria-hidden />
          <header className="mc-upload-header">
            <span className="mc-upload-header-icon" aria-hidden>
              <CloudUploadOutlined />
            </span>
            <div className="mc-upload-header-copy">
              <h2>
                {uploadTarget?.doc ? 'Edit document' : 'Upload document'}
              </h2>
              <p>{uploadCategoryLabel}</p>
            </div>
            <button
              type="button"
              className="mc-upload-close"
              aria-label="Close"
              disabled={uploadSaving}
              onClick={closeUpload}
            >
              <CloseOutlined />
            </button>
          </header>

          <div className="mc-upload-body">
            <Form
              form={form}
              layout="vertical"
              requiredMark
              className="scr-doc-form mc-upload-form"
            >
              {uploadTarget?.pickCategory || !uploadTarget?.categoryId ? (
                <Form.Item
                  name="category"
                  label="Category"
                  rules={[{ required: true, message: 'Select a category' }]}
                >
                  <Select
                    showSearch
                    optionFilterProp="label"
                    options={categorySelectOptions(
                      uploadTarget?.categoryOptions,
                    )}
                    getPopupContainer={() => document.body}
                    onChange={(id) => {
                      const label = categoryName(id as CredentialCategoryId);
                      setUploadTarget((prev) =>
                        prev
                          ? {
                              ...prev,
                              categoryId: id as CredentialCategoryId,
                              categoryName: label,
                            }
                          : prev,
                      );
                    }}
                  />
                </Form.Item>
              ) : null}

              <Form.Item
                label="Document file"
                required
                className="mc-upload-file-item"
              >
                {!attachmentName ? (
                  <Upload
                    accept="image/*,.pdf,.doc,.docx"
                    showUploadList={false}
                    disabled={uploadSaving}
                    beforeUpload={(file) => {
                      void attachFile(file);
                      return false;
                    }}
                  >
                    <button type="button" className="mc-dropzone">
                      <CloudUploadOutlined className="mc-dropzone-icon" />
                      <strong>Choose file</strong>
                      <span>
                        PDF, image or Word · Max{' '}
                        {Math.round(MAX_CREDENTIAL_UPLOAD_BYTES / (1024 * 1024))}{' '}
                        MB
                      </span>
                    </button>
                  </Upload>
                ) : (
                  <div className="mc-file-selected">
                    <div className="mc-file-selected-main">
                      <FileThumbnail
                        name={attachmentName}
                        url={attachmentUrl}
                        kind={attachmentKind}
                      />
                      <div>
                        <strong>{attachmentName}</strong>
                        {attachmentSize != null ? (
                          <span>{formatFileSize(attachmentSize)}</span>
                        ) : (
                          <span>Ready to submit</span>
                        )}
                      </div>
                    </div>
                    <div className="mc-file-selected-actions">
                      <Upload
                        accept="image/*,.pdf,.doc,.docx"
                        showUploadList={false}
                        disabled={uploadSaving}
                        beforeUpload={(file) => {
                          void attachFile(file);
                          return false;
                        }}
                      >
                        <button type="button" className="mc-file-action">
                          Replace
                        </button>
                      </Upload>
                      <button
                        type="button"
                        className="mc-file-action mc-file-action--danger"
                        disabled={uploadSaving}
                        onClick={clearAttachment}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                )}
              </Form.Item>

              <Form.Item name="issueDate" label="Issue date">
                <DatePicker
                  style={{ width: '100%' }}
                  format="DD/MM/YYYY"
                  inputReadOnly
                  getPopupContainer={() => document.body}
                />
              </Form.Item>
              <Form.Item name="expiryDate" label="Expiry date">
                <DatePicker
                  style={{ width: '100%' }}
                  format="DD/MM/YYYY"
                  inputReadOnly
                  getPopupContainer={() => document.body}
                />
              </Form.Item>

              <div className="mc-upload-notice" role="note">
                <InfoCircleOutlined />
                <span>
                  Your document will be submitted for administrator review.
                </span>
              </div>
            </Form>
          </div>

          <footer className="mc-upload-footer">
            <button
              type="button"
              className="mc-upload-submit"
              disabled={uploadSaving}
              onClick={() => {
                void handleUploadSave();
              }}
            >
              {uploadSaving ? (
                'Submitting…'
              ) : (
                <>
                  <CheckOutlined /> Submit for review
                </>
              )}
            </button>
            <button
              type="button"
              className="mc-upload-cancel"
              disabled={uploadSaving}
              onClick={closeUpload}
            >
              Cancel
            </button>
          </footer>
        </div>
      </Modal>
    </Layout>
  );
};

export default MyCredentialsPage;
