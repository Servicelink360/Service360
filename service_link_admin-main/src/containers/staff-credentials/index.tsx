import {
  BellOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloseOutlined,
  CopyOutlined,
  DeleteOutlined,
  DownloadOutlined,
  EditOutlined,
  ExclamationCircleOutlined,
  EyeOutlined,
  FileOutlined,
  FilePdfOutlined,
  FileProtectOutlined,
  IdcardOutlined,
  InfoCircleOutlined,
  MoreOutlined,
  PlusOutlined,
  ReloadOutlined,
  RightOutlined,
  SafetyCertificateOutlined,
  SearchOutlined,
  TeamOutlined,
  UndoOutlined,
  UploadOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import Layout from '@app/components/layout/Layout';
import { formatAuDateTime } from '@app/library/helpers/australianDatetime';
import helperFunc from '../../library/helpers/helperFunc';
import {
  Alert,
  Checkbox,
  Col,
  DatePicker,
  Descriptions,
  Dropdown,
  Form,
  Input,
  Menu,
  Modal,
  Popconfirm,
  Row,
  Select,
  Space,
  Switch,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Upload,
  message,
} from 'antd';
import moment from 'moment';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useIntl } from 'react-intl';
import '../assets/asset-register.css';
import '../shared/directory-s360.css';
import {
  apiCreateCategory,
  apiCreateDoc,
  apiDeleteCategory,
  apiHardDeleteDoc,
  apiPurgeDeletedDocs,
  apiQuickDeclineDoc,
  apiQuickVerifyDoc,
  apiRestoreDoc,
  apiRemoveStaff,
  apiSaveRoles,
  apiSendCredentialReminders,
  apiSyncDirectoryStaff,
  apiUpdateCategory,
  apiUpdateDoc,
  apiUpsertStaff,
} from './credentialsApi';
import { useCredentialsStore } from './credentialsStore';
import FileThumbnail from './FileThumbnail';
import StaffPersonnelSelect, { StaffPersonOption } from './StaffPersonnelSelect';
import { uploadCredentialFile } from './uploadCredentialFile';
import './staff-credentials.css';
import {
  AttachmentKind,
  CategoryDef,
  CredentialCategoryId,
  CredentialDoc,
  CredentialFormValues,
  CredentialStatus,
  OverallStatus,
  RoleRequirement,
  StaffProfile,
  StaffRegisterRow,
  STATUS_META,
  OVERALL_META,
  attachmentKindFromName,
  requiredCategoriesForStaffRoles,
  slugifyCategoryId,
  sortDate,
  staffRoleList,
  staffRolesLabel,
  summarizeStaffCompliance,
  statusFromExpiry,
} from './types';

type CategoryFormValues = {
  name: string;
  documents: string;
};

type AddStaffFormValues = {
  staffId: number;
  roles?: string[];
};

type StaffModalMode = 'add' | 'edit';

type RoleFormValues = {
  role: string;
  categoryIds: CredentialCategoryId[];
  enforced: boolean;
};

const StaffCredentials: React.FC = () => {
  const intl = useIntl();
  const [store, setStore, { loading: storeLoading, reload }] = useCredentialsStore();
  const { categories, staffList, staffNames, docs, roleRequirements } = store;

  const setStaffList = useCallback(
    (updater: StaffProfile[] | ((prev: StaffProfile[]) => StaffProfile[])) => {
      setStore((prev) => ({
        ...prev,
        staffList: typeof updater === 'function' ? updater(prev.staffList) : updater,
      }));
    },
    [setStore],
  );

  const [query, setQuery] = useState('');
  const [overallFilter, setOverallFilter] = useState<OverallStatus | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<CredentialStatus | 'all'>('all');
  const [tab, setTab] = useState<'register' | 'categories' | 'requirements'>('register');
  const [registerListTab, setRegisterListTab] = useState<'active' | 'deleted'>('active');
  const [selectedDeletedKeys, setSelectedDeletedKeys] = useState<React.Key[]>([]);
  const [deletedBulkBusy, setDeletedBulkBusy] = useState(false);
  const [draftRoleRequirements, setDraftRoleRequirements] = useState<RoleRequirement[]>(() =>
    roleRequirements.map((r) => ({
      ...r,
      categoryIds: [...r.categoryIds],
      enforced: r.enforced !== false,
    })),
  );
  const [requirementsDirty, setRequirementsDirty] = useState(false);

  useEffect(() => {
    if (requirementsDirty) return;
    setDraftRoleRequirements(
      roleRequirements.map((r) => ({
        ...r,
        categoryIds: [...r.categoryIds],
        enforced: r.enforced !== false,
      })),
    );
  }, [roleRequirements, requirementsDirty]);

  const [detailStaffId, setDetailStaffId] = useState<number | null>(null);
  /** When set, detail list highlights/focuses these missing required categories. */
  const [detailMissingFocus, setDetailMissingFocus] = useState<
    CredentialCategoryId[] | null
  >(null);
  const detailDocsRef = useRef<HTMLDivElement | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [viewOpen, setViewOpen] = useState(false);
  const [editing, setEditing] = useState<CredentialDoc | null>(null);
  const [viewDoc, setViewDoc] = useState<CredentialDoc | null>(null);
  const [selectedStaff, setSelectedStaff] = useState<StaffPersonOption | null>(null);
  const [lockStaff, setLockStaff] = useState(false);
  const [attachmentName, setAttachmentName] = useState<string | undefined>();
  const [attachmentUrl, setAttachmentUrl] = useState<string | undefined>();
  const [attachmentKind, setAttachmentKind] = useState<AttachmentKind | undefined>();
  const [form] = Form.useForm<CredentialFormValues>();

  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<CategoryDef | null>(null);
  const [categoryForm] = Form.useForm<CategoryFormValues>();
  const [addStaffOpen, setAddStaffOpen] = useState(false);
  const [staffModalMode, setStaffModalMode] = useState<StaffModalMode>('add');
  const [addStaffPerson, setAddStaffPerson] = useState<StaffPersonOption | null>(null);
  const [addStaffSaving, setAddStaffSaving] = useState(false);
  const [addStaffForm] = Form.useForm<AddStaffFormValues>();
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<string | null>(null);
  const [roleSaving, setRoleSaving] = useState(false);
  const [roleForm] = Form.useForm<RoleFormValues>();
  const [declineDoc, setDeclineDoc] = useState<CredentialDoc | null>(null);
  const [declineNotes, setDeclineNotes] = useState('');
  const [declineSaving, setDeclineSaving] = useState(false);
  const [addPreferredCategory, setAddPreferredCategory] = useState<
    CredentialCategoryId | undefined
  >();
  const [remindersExpanded, setRemindersExpanded] = useState(false);
  const [categoryQuery, setCategoryQuery] = useState('');

  const complianceRoleOptions = useMemo(() => {
    const names = new Set<string>();
    roleRequirements.forEach((r) => names.add(r.role));
    draftRoleRequirements.forEach((r) => names.add(r.role));
    return [...names]
      .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
      .map((role) => ({ value: role, label: role }));
  }, [roleRequirements, draftRoleRequirements]);

  const isDeletedTab = registerListTab === 'deleted';

  const categoryName = (id: CredentialCategoryId) =>
    categories.find((c) => c.id === id)?.name || id;

  const docLabel = (doc: CredentialDoc) =>
    String(doc.details || '').trim() || categoryName(doc.category);

  const staffNameById = (staffId: number) =>
    staffList.find((s) => s.staffId === staffId)?.staffName ||
    staffNames.find((s) => s.staffId === staffId)?.staffName ||
    `Staff #${staffId}`;

  const activeDocs = useMemo(() => docs.filter((d) => !d.deletedAt), [docs]);
  const deletedDocs = useMemo(() => docs.filter((d) => Boolean(d.deletedAt)), [docs]);

  const staffRegister = useMemo((): StaffRegisterRow[] => {
    const byStaff = new Map<number, CredentialDoc[]>();
    for (const doc of activeDocs) {
      const list = byStaff.get(doc.staffId) || [];
      list.push({
        ...doc,
        status: statusFromExpiry(doc.status, doc.expiryDate),
      });
      byStaff.set(doc.staffId, list);
    }
    return staffList
      .map((profile) => {
        const staffDocs = byStaff.get(profile.staffId) || [];
        const requiredIds = requiredCategoriesForStaffRoles(
          staffRoleList(profile),
          roleRequirements,
          profile.dismissedCategorySlugs || [],
        );
        const summary = summarizeStaffCompliance(staffDocs, requiredIds);
        return { ...profile, docs: staffDocs, ...summary };
      })
      .sort((a, b) => a.staffName.localeCompare(b.staffName, undefined, { sensitivity: 'base' }));
  }, [staffList, activeDocs, roleRequirements]);

  const filteredStaff = useMemo(() => {
    const q = query.trim().toLowerCase();
    return staffRegister.filter((row) => {
      if (overallFilter !== 'all' && row.overall !== overallFilter) return false;
      if (statusFilter !== 'all' && row.counts[statusFilter] === 0) return false;
      if (!q) return true;
      return (
        row.staffName.toLowerCase().includes(q) ||
        staffRolesLabel(row).toLowerCase().includes(q)
      );
    });
  }, [staffRegister, query, overallFilter, statusFilter]);

  const filteredDeletedDocs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return deletedDocs.filter((d) => {
      if (!q) return true;
      const name = staffNameById(d.staffId).toLowerCase();
      return (
        name.includes(q) ||
        docLabel(d).toLowerCase().includes(q) ||
        categoryName(d.category).toLowerCase().includes(q)
      );
    });
  }, [deletedDocs, query, staffList]);

  useEffect(() => {
    if (!selectedDeletedKeys.length) return;
    const alive = new Set(deletedDocs.map((d) => d.id));
    setSelectedDeletedKeys((prev) => {
      const next = prev.filter((k) => alive.has(String(k)));
      return next.length === prev.length ? prev : next;
    });
  }, [deletedDocs, selectedDeletedKeys.length]);

  const summary = useMemo(() => {
    const all = activeDocs;
    return {
      staff: staffRegister.length,
      total: all.length,
      valid: all.filter((r) => r.status === 'valid').length,
      expiringSoon: all.filter((r) => r.status === 'expiring_soon').length,
      expired: all.filter((r) => r.status === 'expired').length,
      // Include role-gap missing (same as row Summary), not only docs with status=missing
      missing: staffRegister.reduce((n, s) => n + (s.counts.missing || 0), 0),
      pending: all.filter((r) => r.status === 'pending_verification').length,
      declined: all.filter((r) => r.status === 'declined').length,
    };
  }, [activeDocs, staffRegister]);

  const reminderItems = useMemo(() => {
    return activeDocs
      .filter((r) => r.status === 'expiring_soon' || r.status === 'expired')
      .sort((a, b) => sortDate(a.expiryDate, b.expiryDate))
      .slice(0, 8);
  }, [activeDocs]);

  const pendingQueue = useMemo(
    () => activeDocs.filter((r) => r.status === 'pending_verification'),
    [activeDocs],
  );

  const filteredCategories = useMemo(() => {
    const q = categoryQuery.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        String(c.documents || '')
          .toLowerCase()
          .includes(q),
    );
  }, [categories, categoryQuery]);

  const syncDirectoryStaff = async () => {
    try {
      const res = await apiSyncDirectoryStaff();
      if (res?.code !== 1) {
        message.error(res?.message || 'Sync failed');
        return;
      }
      if (Array.isArray(res?.data?.staffList)) {
        setStore((prev) => ({
          ...prev,
          staffList: res.data.staffList.map((s: StaffProfile) => ({
            ...s,
          })),
        }));
      }
      await reload();
      setTab('register');
      setRegisterListTab('active');
      setQuery('');
      setOverallFilter('all');
      setStatusFilter('all');
      const added = Number(res?.data?.added || 0);
      const restored = Number(res?.data?.restored || 0);
      message.success(
        res.message ||
          (added || restored
            ? [
                added ? `Added ${added}` : null,
                restored ? `restored ${restored}` : null,
              ]
                .filter(Boolean)
                .join(', ') + ' staff from Directory'
            : 'Register already includes Directory staff'),
      );
    } catch {
      message.error('Sync failed');
    }
  };

  const sendReminders = async () => {
    const res = await apiSendCredentialReminders();
    if (res?.code !== 1) {
      message.error(res?.message || 'Reminders failed');
      return;
    }
    const emailed = Number(res?.data?.emailed || 0);
    if (emailed > 0) {
      message.success(res.message || 'Reminders sent');
    } else {
      message.warning(res.message || 'No reminder emails sent');
    }
    await reload();
  };

  const submitDecline = async () => {
    if (!declineDoc) return;
    const notes = declineNotes.trim();
    if (!notes) {
      message.warning('Decline reason is required — staff will see it');
      return;
    }
    setDeclineSaving(true);
    try {
      const res = await apiQuickDeclineDoc(declineDoc.id, notes);
      if (res?.code !== 1) {
        message.error(res?.message || 'Decline failed');
        return;
      }
      setDeclineDoc(null);
      setDeclineNotes('');
      await reload();
      message.success('Document declined');
    } finally {
      setDeclineSaving(false);
    }
  };

  const purgeAllDeleted = () => {
    Modal.confirm({
      title: 'Permanently delete all Deleted documents?',
      content: 'This cannot be undone. Soft-deleted documents will be removed forever.',
      okText: 'Delete permanently',
      okType: 'danger',
      cancelText: 'Cancel',
      onOk: async () => {
        const res = await apiPurgeDeletedDocs();
        if (res?.code !== 1) {
          message.error(res?.message || 'Could not clear deleted documents');
          return Promise.reject(new Error('purge'));
        }
        setSelectedDeletedKeys([]);
        await reload();
        message.success(res.message || 'Deleted documents cleared');
      },
    });
  };

  const restoreSelectedDeleted = async () => {
    const ids = selectedDeletedKeys.map(String).filter(Boolean);
    if (!ids.length) return;
    setDeletedBulkBusy(true);
    try {
      let okCount = 0;
      for (const id of ids) {
        const res = await apiRestoreDoc(id);
        if (res?.code === 1) okCount += 1;
      }
      setSelectedDeletedKeys([]);
      await reload();
      if (!okCount) {
        message.error('Could not restore selected documents');
        return;
      }
      message.success(
        okCount === ids.length
          ? `Restored ${okCount} document${okCount === 1 ? '' : 's'}`
          : `Restored ${okCount} of ${ids.length} documents`,
      );
    } finally {
      setDeletedBulkBusy(false);
    }
  };

  const hardDeleteSelectedDeleted = async () => {
    const ids = selectedDeletedKeys.map(String).filter(Boolean);
    if (!ids.length) return;
    setDeletedBulkBusy(true);
    try {
      let okCount = 0;
      for (const id of ids) {
        const res = await apiHardDeleteDoc(id);
        if (res?.code === 1) okCount += 1;
      }
      setSelectedDeletedKeys([]);
      await reload();
      if (!okCount) {
        message.error('Could not delete selected documents');
        return;
      }
      message.success(
        okCount === ids.length
          ? `Permanently deleted ${okCount} document${okCount === 1 ? '' : 's'}`
          : `Deleted ${okCount} of ${ids.length} documents`,
      );
    } finally {
      setDeletedBulkBusy(false);
    }
  };

  const detailStaff = useMemo(
    () => staffRegister.find((s) => s.staffId === detailStaffId) || null,
    [staffRegister, detailStaffId],
  );

  const formStaff = useMemo(() => {
    const staffId = selectedStaff?.id || editing?.staffId;
    if (!staffId) return null;
    return staffRegister.find((s) => s.staffId === staffId) || null;
  }, [staffRegister, selectedStaff, editing]);

  const addStaffRegister = useMemo(() => {
    if (!addStaffPerson?.id) return null;
    return staffRegister.find((s) => s.staffId === addStaffPerson.id) || null;
  }, [staffRegister, addStaffPerson]);

  /** Required categories without a real (non-placeholder) document. */
  const detailGapCategoryIds = useMemo(() => {
    if (!detailStaff) return [] as CredentialCategoryId[];
    const req = requiredCategoriesForStaffRoles(
      staffRoleList(detailStaff),
      roleRequirements,
      detailStaff.dismissedCategorySlugs || [],
    );
    const heldReal = new Set(
      detailStaff.docs
        .filter((d) => d.status !== 'missing' || d.attachmentUrl)
        .map((d) => d.category),
    );
    return req.filter((id) => !heldReal.has(id));
  }, [detailStaff, roleRequirements]);

  /** Gap categories with no doc row at all (hard-deleted / not yet synced). */
  const detailAbsentGapIds = useMemo(() => {
    if (!detailStaff) return [] as CredentialCategoryId[];
    const have = new Set(detailStaff.docs.map((d) => d.category));
    return detailGapCategoryIds.filter((id) => !have.has(id));
  }, [detailStaff, detailGapCategoryIds]);

  const detailDocsSorted = useMemo(() => {
    if (!detailStaff) return [] as CredentialDoc[];
    return [...detailStaff.docs].sort((a, b) => {
      if (!detailMissingFocus?.length) return 0;
      const aMiss = detailMissingFocus.includes(a.category) ? 0 : 1;
      const bMiss = detailMissingFocus.includes(b.category) ? 0 : 1;
      return aMiss - bMiss;
    });
  }, [detailStaff, detailMissingFocus]);

  const ensureStaffProfile = async (
    person: StaffPersonOption,
    roles?: string[] | null,
  ) => {
    const payload: {
      staffId: number;
      staffName: string;
      roles?: string[];
      role?: string;
    } = {
      staffId: person.id,
      staffName: person.name,
    };
    // Include roles whenever caller passes an array (incl. []) so clears persist
    if (roles !== undefined && roles !== null) {
      const roleNames = [
        ...new Set(roles.map((r) => String(r || '').trim()).filter(Boolean)),
      ];
      payload.roles = roleNames;
      payload.role = roleNames[0] || '';
    }
    const res = await apiUpsertStaff(payload);
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not save staff on register');
      return false;
    }
    await reload();
    return true;
  };

  const openStaffDetail = (staffId: number) => {
    setDetailMissingFocus(null);
    setDetailStaffId(staffId);
  };

  const viewMissingForStaff = (gaps: CredentialCategoryId[]) => {
    setDetailMissingFocus(gaps.length ? [...gaps] : null);
    window.requestAnimationFrame(() => {
      detailDocsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const removeStaffFromRegister = async (row: StaffRegisterRow) => {
    const docCount = row.total || 0;
    const res = await apiRemoveStaff(row.staffId);
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not remove staff');
      return;
    }
    if (detailStaffId === row.staffId) setDetailStaffId(null);
    await reload();
    message.success(
      res.message ||
        (docCount > 0
          ? 'Staff removed — documents moved to Deleted'
          : 'Staff removed from register'),
    );
  };

  const openAddStaff = () => {
    setStaffModalMode('add');
    setAddStaffPerson(null);
    setAddStaffOpen(true);
  };

  const openEditStaff = (row: StaffProfile) => {
    setStaffModalMode('edit');
    setAddStaffPerson({ id: row.staffId, name: row.staffName });
    setAddStaffOpen(true);
  };

  const closeAddStaff = () => {
    setAddStaffOpen(false);
    setStaffModalMode('add');
    setAddStaffPerson(null);
    setAddStaffSaving(false);
    addStaffForm.resetFields();
  };

  useEffect(() => {
    if (!addStaffOpen) return;
    const t = window.setTimeout(() => {
      if (staffModalMode === 'edit' && addStaffPerson) {
        const profile = staffList.find((s) => s.staffId === addStaffPerson.id);
        addStaffForm.setFieldsValue({
          staffId: addStaffPerson.id,
          roles: staffRoleList(profile),
        });
      } else if (staffModalMode === 'add') {
        addStaffForm.setFieldsValue({ staffId: undefined, roles: [] } as any);
      }
    }, 50);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addStaffOpen, staffModalMode, addStaffForm]);

  const handleAddStaff = async () => {
    try {
      const values = await addStaffForm.validateFields();
      const person =
        addStaffPerson ||
        (values.staffId
          ? {
              id: values.staffId,
              name:
                staffList.find((s) => s.staffId === values.staffId)?.staffName ||
                '',
            }
          : null);
      const name = person?.name?.trim();
      if (!values.staffId || !person || !name) {
        message.warning('Select staff from Directory');
        return;
      }
      if (
        staffModalMode === 'add' &&
        staffList.some((s) => s.staffId === values.staffId)
      ) {
        message.warning('This staff member is already in the register');
        return;
      }
      // Always send roles (including empty) so clear/edit persists
      const roles = Array.isArray(values.roles) ? values.roles : [];
      setAddStaffSaving(true);
      const ok = await ensureStaffProfile(
        { id: values.staffId, name },
        roles,
      );
      if (!ok) {
        setAddStaffSaving(false);
        return;
      }
      message.success(
        staffModalMode === 'edit' ? 'Staff updated' : 'Staff added to register',
      );
      closeAddStaff();
      setRegisterListTab('active');
      setDetailStaffId(values.staffId);
    } catch {
      setAddStaffSaving(false);
    }
  };

  const openAddForStaff = (
    staff?: StaffRegisterRow | null,
    preferredCategory?: CredentialCategoryId,
  ) => {
    setEditing(null);
    setAddPreferredCategory(preferredCategory);
    if (staff) {
      setSelectedStaff({ id: staff.staffId, name: staff.staffName });
      setLockStaff(true);
    } else {
      setSelectedStaff(null);
      setLockStaff(false);
    }
    setAttachmentName(undefined);
    setAttachmentUrl(undefined);
    setAttachmentKind(undefined);
    setFormOpen(true);
  };

  const openView = (doc: CredentialDoc) => {
    setViewDoc(doc);
    setViewOpen(true);
  };

  const openEdit = (doc: CredentialDoc) => {
    setViewOpen(false);
    setViewDoc(null);
    setEditing(doc);
    const name = staffNameById(doc.staffId);
    setSelectedStaff({ id: doc.staffId, name });
    setLockStaff(true);
    setAttachmentName(doc.attachmentName);
    setAttachmentUrl(doc.attachmentUrl);
    setAttachmentKind(doc.attachmentKind || attachmentKindFromName(doc.attachmentName));
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditing(null);
    setSelectedStaff(null);
    setLockStaff(false);
    setAddPreferredCategory(undefined);
    setAttachmentName(undefined);
    setAttachmentUrl(undefined);
    setAttachmentKind(undefined);
    form.resetFields();
  };

  // Hydrate once when the document modal opens (destroyOnClose remounts Form)
  useEffect(() => {
    if (!formOpen) return;
    const doc = editing;
    const lockedPerson = selectedStaff;
    const preferredCategory = addPreferredCategory;
    const t = window.setTimeout(() => {
      if (doc) {
        const profile = staffList.find((s) => s.staffId === doc.staffId);
        form.setFieldsValue({
          staffId: doc.staffId,
          roles: staffRoleList(profile),
          category: doc.category,
          details: doc.details || '',
          status: doc.status,
          issueDate: doc.issueDate ? moment(doc.issueDate, 'YYYY-MM-DD') : null,
          expiryDate: doc.expiryDate
            ? moment(doc.expiryDate, 'YYYY-MM-DD')
            : null,
          attachmentName: doc.attachmentName,
          verified: Boolean(doc.verified),
          verifiedBy: doc.verifiedBy || '',
          verifiedAt: doc.verifiedAt
            ? moment(doc.verifiedAt, 'YYYY-MM-DD')
            : null,
          verificationNotes: doc.verificationNotes || '',
        });
        return;
      }
      const defaultCategory =
        preferredCategory || categories[0]?.id || undefined;
      if (lockedPerson) {
        const profile = staffList.find((s) => s.staffId === lockedPerson.id);
        form.setFieldsValue({
          staffId: lockedPerson.id,
          roles: staffRoleList(profile),
          category: defaultCategory,
          details: '',
          status: 'pending_verification',
          issueDate: null,
          expiryDate: null,
          verified: false,
          verifiedBy: '',
          verifiedAt: null,
          verificationNotes: '',
        } as any);
        return;
      }
      form.setFieldsValue({
        staffId: undefined,
        roles: [],
        category: defaultCategory,
        details: '',
        status: 'pending_verification',
        issueDate: null,
        expiryDate: null,
        verified: false,
        verifiedBy: '',
        verifiedAt: null,
        verificationNotes: '',
      } as any);
    }, 50);
    return () => window.clearTimeout(t);
    // Only when the modal opens — not on every staff/list change mid-edit
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formOpen]);

  useEffect(() => {
    if (!formOpen || addStaffOpen || !formStaff) return;
    form.setFieldsValue({ roles: staffRoleList(formStaff) });
  }, [addStaffOpen, form, formOpen, formStaff]);

  const handleSave = async () => {
    try {
      const values = await form.validateFields();
      const staffId = Number(values.staffId || selectedStaff?.id || editing?.staffId);
      const staffName =
        selectedStaff?.name?.trim() ||
        staffNameById(staffId) ||
        (editing ? staffNameById(editing.staffId) : '');
      if (!staffId || !staffName) {
        message.warning('Select staff from Directory');
        return;
      }
      const notes = String(values.verificationNotes || '').trim();
      if (values.status === 'declined' && !notes) {
        message.warning('Add a decline reason in Notes — staff will see it');
        return;
      }
      const roles = Array.isArray(values.roles) ? values.roles : [];
      const ok = await ensureStaffProfile(
        { id: staffId, name: staffName },
        roles,
      );
      if (!ok) return;
      const isDeclined = values.status === 'declined';
      const verified = isDeclined ? false : Boolean(values.verified);
      // Verified + still Pending → mark Valid (admin intent)
      let status = String(values.status || 'pending_verification');
      if (verified && status === 'pending_verification') {
        status = 'valid';
      }
      const payload: Record<string, unknown> = {
        staffId,
        category: values.category,
        details: String(values.details || '').trim() || undefined,
        status,
        issueDate: values.issueDate ? values.issueDate.format('YYYY-MM-DD') : undefined,
        expiryDate: values.expiryDate ? values.expiryDate.format('YYYY-MM-DD') : undefined,
        attachmentName: attachmentName || values.attachmentName || undefined,
        attachmentUrl: attachmentUrl || undefined,
        attachmentKind:
          attachmentKind || attachmentKindFromName(attachmentName || values.attachmentName),
        verified,
        verifiedBy:
          verified
            ? String(values.verifiedBy || '').trim() || undefined
            : undefined,
        verifiedAt:
          verified && values.verifiedAt
            ? values.verifiedAt.format('YYYY-MM-DD')
            : verified
              ? moment().format('YYYY-MM-DD')
              : undefined,
        verificationNotes: notes || undefined,
      };
      if (attachmentUrl && String(attachmentUrl).startsWith('data:')) {
        payload.attachmentDataUrl = attachmentUrl;
      }
      const res = editing
        ? await apiUpdateDoc(editing.id, payload)
        : await apiCreateDoc(payload);
      if (res?.code !== 1) {
        message.error(res?.message || 'Could not save document');
        return;
      }
      await reload();
      message.success(editing ? 'Document updated' : 'Document added');
      // Stay on the register / pending queue — do not jump into a staff drawer
      closeForm();
      setTab('register');
      setRegisterListTab('active');
    } catch {
      /* form validation / cancelled */
    }
  };

  const openAddCategory = () => {
    setEditingCategory(null);
    setCategoryModalOpen(true);
  };

  const openEditCategory = (row: CategoryDef) => {
    setEditingCategory(row);
    setCategoryModalOpen(true);
  };

  useEffect(() => {
    if (!categoryModalOpen) return;
    const t = window.setTimeout(() => {
      if (editingCategory) {
        categoryForm.setFieldsValue({
          name: editingCategory.name,
          documents: editingCategory.documents,
        });
      } else {
        categoryForm.setFieldsValue({ name: '', documents: '' });
      }
    }, 50);
    return () => window.clearTimeout(t);
  }, [categoryModalOpen, editingCategory, categoryForm]);

  const closeCategoryModal = () => {
    setCategoryModalOpen(false);
    setEditingCategory(null);
    categoryForm.resetFields();
  };

  const handleSaveCategory = async () => {
    try {
      const values = await categoryForm.validateFields();
      const name = values.name.trim();
      const documents = String(values.documents || '').trim();
      const nameTaken = categories.some(
        (c) =>
          c.name.toLowerCase() === name.toLowerCase() &&
          (!editingCategory || c.id !== editingCategory.id),
      );
      if (nameTaken) {
        message.warning('A category with that name already exists');
        return;
      }
      if (editingCategory) {
        const res = await apiUpdateCategory(editingCategory.id, { name, documents });
        if (res?.code !== 1) {
          message.error(res?.message || 'Could not update category');
          return;
        }
        message.success('Category updated');
      } else {
        let id = slugifyCategoryId(name);
        if (categories.some((c) => c.id === id)) id = `${id}_${Date.now()}`;
        const res = await apiCreateCategory({ id, name, documents });
        if (res?.code !== 1) {
          message.error(res?.message || 'Could not add category');
          return;
        }
        message.success('Category added');
      }
      await reload();
      closeCategoryModal();
    } catch {
      /* validation */
    }
  };

  const removeCategory = async (row: CategoryDef) => {
    const res = await apiDeleteCategory(row.id);
    if (res?.code !== 1) {
      message.error(res?.message || 'Cannot remove category');
      return;
    }
    await reload();
    message.success('Category removed');
  };

  const openRequirementsTab = () => {
    setDraftRoleRequirements(
      roleRequirements.map((r) => ({
        ...r,
        categoryIds: [...r.categoryIds],
        enforced: r.enforced !== false,
      })),
    );
    setRequirementsDirty(false);
    setTab('requirements');
  };

  const saveRoleRequirements = async () => {
    const next = draftRoleRequirements.map((r) => ({
      ...r,
      categoryIds: [...r.categoryIds],
      enforced: r.enforced !== false,
    }));
    const res = await apiSaveRoles(next);
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not save roles');
      return;
    }
    // Role renames on staff are handled in handleSaveRole — do not re-upsert
    // every staff here (that can clear dismissedCategorySlugs and recreate
    // hard-deleted missing placeholders).
    await reload();
    setRequirementsDirty(false);
    message.success('Required credentials by role saved');
  };

  const openAddRole = () => {
    setEditingRole(null);
    setRoleModalOpen(true);
  };

  const openEditRole = (role: string) => {
    setEditingRole(role);
    setRoleModalOpen(true);
  };

  useEffect(() => {
    if (!roleModalOpen) return;
    const row = editingRole
      ? draftRoleRequirements.find((r) => r.role === editingRole)
      : null;
    // destroyOnClose remounts fields — set after paint
    const t = window.setTimeout(() => {
      if (editingRole) {
        roleForm.setFieldsValue({
          role: editingRole,
          categoryIds: row ? [...row.categoryIds] : [],
          enforced: row ? row.enforced !== false : true,
        });
      } else {
        roleForm.setFieldsValue({ role: '', categoryIds: [], enforced: true });
      }
    }, 50);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on open / which role
  }, [roleModalOpen, editingRole, roleForm]);

  const closeRoleModal = () => {
    setRoleModalOpen(false);
    setEditingRole(null);
    setRoleSaving(false);
    roleForm.resetFields();
  };

  const handleSaveRole = async () => {
    try {
      const values = await roleForm.validateFields();
      const name = String(values.role || '').trim();
      if (!name) {
        message.warning('Enter a role name');
        return;
      }
      const categoryIds = Array.isArray(values.categoryIds) ? values.categoryIds : [];
      const enforced = values.enforced !== false;
      const taken = draftRoleRequirements.some(
        (r) =>
          r.role.toLowerCase() === name.toLowerCase() &&
          (!editingRole || r.role !== editingRole),
      );
      if (taken) {
        message.warning('A role with that name already exists');
        return;
      }

      const nextDraft = (
        editingRole
          ? draftRoleRequirements.map((r) =>
              r.role === editingRole
                ? { ...r, role: name, categoryIds: [...categoryIds], enforced }
                : r,
            )
          : [...draftRoleRequirements, { role: name, categoryIds: [...categoryIds], enforced }]
      ).sort((a, b) => a.role.localeCompare(b.role, undefined, { sensitivity: 'base' }));

      // Preserve rename so API updates the same row instead of delete+insert
      const payload = nextDraft.map((r) =>
        editingRole && r.role === name && editingRole !== name
          ? { ...r, previousRole: editingRole }
          : r,
      );

      setRoleSaving(true);
      const res = await apiSaveRoles(payload);
      if (res?.code !== 1) {
        message.error(res?.message || 'Could not save role');
        setRoleSaving(false);
        return;
      }

      // Staff role arrays are renamed server-side in saveRoles (before sync).
      // No client re-upsert here — that used to clear dismissedCategorySlugs.

      await reload();
      setDraftRoleRequirements(
        nextDraft.map((r) => ({ ...r, categoryIds: [...r.categoryIds] })),
      );
      setRequirementsDirty(false);
      message.success(editingRole ? 'Role updated' : 'Role added');
      closeRoleModal();
    } catch {
      setRoleSaving(false);
    }
  };

  const removeRole = (role: string) => {
    const key = String(role || '').trim().toLowerCase();
    const inUse = staffList.some((s) =>
      staffRoleList(s).some((r) => r.trim().toLowerCase() === key),
    );
    if (inUse) {
      message.error('Cannot remove — role is assigned to staff on the register');
      return;
    }
    setDraftRoleRequirements((prev) => prev.filter((r) => r.role !== role));
    setRequirementsDirty(true);
    message.success('Role removed');
  };

  /** Document delete is permanent — never soft-move to the Deleted tab. */
  const deleteDocumentPermanently = async (doc: CredentialDoc) => {
    const res = await apiHardDeleteDoc(doc.id);
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not delete document');
      return;
    }
    // Drop from local store immediately so the detail modal updates before reload.
    setStore((prev) => ({
      ...prev,
      docs: prev.docs.filter((d) => d.id !== doc.id),
      staffList: prev.staffList.map((s) => {
        if (s.staffId !== doc.staffId) return s;
        if (doc.status !== 'missing' || doc.attachmentUrl) return s;
        const dismissed = [
          ...new Set([
            ...(s.dismissedCategorySlugs || []),
            doc.category,
          ].filter(Boolean)),
        ];
        return { ...s, dismissedCategorySlugs: dismissed };
      }),
    }));
    await reload();
    message.success(
      doc.status === 'missing' && !doc.attachmentUrl
        ? 'Removed from checklist'
        : 'Document permanently deleted',
    );
  };

  const restoreDoc = async (doc: CredentialDoc) => {
    const res = await apiRestoreDoc(doc.id);
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not restore document');
      return;
    }
    await reload();
    setRegisterListTab('active');
    message.success('Document restored — staff back on register');
  };

  const deletePermanently = async (doc: CredentialDoc) => {
    const res = await apiHardDeleteDoc(doc.id);
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not delete document');
      return;
    }
    await reload();
    message.success('Document permanently deleted');
  };

  const exportRegister = () => {
    if (isDeletedTab) {
      helperFunc.exportToCSV(
        filteredDeletedDocs.map((d) => ({
          Staff: staffNameById(d.staffId),
          Category: categoryName(d.category),
          Details: d.details || '',
          Status: STATUS_META[d.status].label,
          'Issue date': d.issueDate || '',
          Expiry: d.expiryDate || '',
        })),
        `staff-credentials-deleted-${moment().format('YYYY-MM-DD')}`,
      );
    } else {
      helperFunc.exportToCSV(
        filteredStaff.map((s) => ({
          Staff: s.staffName,
          Roles: staffRolesLabel(s) || '',
          Documents: s.total,
          Overall: OVERALL_META[s.overall].label,
          Valid: s.counts.valid,
          'Expiring Soon': s.counts.expiring_soon,
          Expired: s.counts.expired,
          Missing: s.counts.missing,
          Pending: s.counts.pending_verification,
          Declined: s.counts.declined,
        })),
        `staff-credentials-${moment().format('YYYY-MM-DD')}`,
      );
      // Also export document-level rows with attachment links
      helperFunc.exportToCSV(
        activeDocs.map((d) => ({
          Staff: staffNameById(d.staffId),
          Category: categoryName(d.category),
          Details: d.details || '',
          Status: STATUS_META[statusFromExpiry(d.status, d.expiryDate)].label,
          'Issue date': d.issueDate || '',
          Expiry: d.expiryDate || '',
          Verified: d.verified ? 'Yes' : 'No',
          'Verified by': d.verifiedBy || '',
          'Verified date': d.verifiedAt || '',
          Notes: d.verificationNotes || '',
          File: d.attachmentName || '',
          'File URL': d.attachmentUrl || '',
        })),
        `staff-credentials-docs-${moment().format('YYYY-MM-DD')}`,
      );
    }
    message.success('Export started');
  };

  const metrics: [string, number | string, string, React.ReactNode, () => void][] = [
    [
      'Staff',
      summary.staff,
      '',
      <TeamOutlined key="s" />,
      () => {
        setOverallFilter('all');
        setStatusFilter('all');
      },
    ],
    [
      'Total Documents',
      summary.total,
      '',
      <FileProtectOutlined key="t" />,
      () => {
        setOverallFilter('all');
        setStatusFilter('all');
      },
    ],
    [
      'Valid',
      summary.valid,
      '',
      <CheckCircleOutlined key="v" />,
      () => setStatusFilter('valid'),
    ],
    [
      'Expiring Soon',
      summary.expiringSoon,
      'amber',
      <ClockCircleOutlined key="e" />,
      () => setStatusFilter('expiring_soon'),
    ],
    [
      'Expired',
      summary.expired,
      'red',
      <ExclamationCircleOutlined key="x" />,
      () => setStatusFilter('expired'),
    ],
    [
      'Missing',
      summary.missing,
      'amber',
      <WarningOutlined key="m" />,
      () => setStatusFilter('missing'),
    ],
    [
      'Pending review',
      summary.pending,
      'blue',
      <SafetyCertificateOutlined key="p" />,
      () => setStatusFilter('pending_verification'),
    ],
    [
      'Declined',
      summary.declined,
      'red',
      <WarningOutlined key="d" />,
      () => setStatusFilter('declined'),
    ],
  ];

  const staffColumns = [
    {
      title: 'Staff',
      dataIndex: 'staffName',
      key: 'staffName',
      sorter: (a: StaffRegisterRow, b: StaffRegisterRow) =>
        a.staffName.localeCompare(b.staffName, undefined, { sensitivity: 'base' }),
      render: (name: string, row: StaffRegisterRow) => (
        <button type="button" className="scr-staff-link" onClick={() => openStaffDetail(row.staffId)}>
          {name}
        </button>
      ),
    },
    {
      title: 'Roles',
      key: 'roles',
      width: 200,
      sorter: (a: StaffRegisterRow, b: StaffRegisterRow) =>
        staffRolesLabel(a).localeCompare(staffRolesLabel(b), undefined, {
          sensitivity: 'base',
        }),
      render: (_: unknown, row: StaffRegisterRow) => staffRolesLabel(row) || '—',
    },
    {
      title: 'Documents',
      dataIndex: 'total',
      key: 'total',
      width: 110,
      sorter: (a: StaffRegisterRow, b: StaffRegisterRow) => a.total - b.total,
    },
    {
      title: 'Summary',
      key: 'summary',
      render: (_: unknown, row: StaffRegisterRow) => (
        <div className="scr-summary-chips">
          {row.counts.valid > 0 ? <Tag color="green">Valid {row.counts.valid}</Tag> : null}
          {row.counts.expiring_soon > 0 ? (
            <Tag color="orange">Expiring {row.counts.expiring_soon}</Tag>
          ) : null}
          {row.counts.expired > 0 ? <Tag color="red">Expired {row.counts.expired}</Tag> : null}
          {row.counts.missing > 0 ? <Tag>Missing {row.counts.missing}</Tag> : null}
          {row.counts.pending_verification > 0 ? (
            <Tag color="blue">Pending {row.counts.pending_verification}</Tag>
          ) : null}
          {row.counts.declined > 0 ? (
            <Tag color="red">Declined {row.counts.declined}</Tag>
          ) : null}
          {row.total === 0 ? <Tag>No documents</Tag> : null}
        </div>
      ),
    },
    {
      title: 'Overall',
      dataIndex: 'overall',
      key: 'overall',
      width: 160,
      sorter: (a: StaffRegisterRow, b: StaffRegisterRow) =>
        OVERALL_META[a.overall].label.localeCompare(OVERALL_META[b.overall].label),
      render: (overall: OverallStatus) => (
        <Tag color={OVERALL_META[overall].color}>{OVERALL_META[overall].label}</Tag>
      ),
    },
    {
      title: 'Action',
      key: 'action',
      width: 130,
      align: 'center' as const,
      render: (_: unknown, row: StaffRegisterRow) => (
        <div className="scr-row-actions">
          <Tooltip title="Open staff documents">
            <button
              type="button"
              className="btnEdit"
              aria-label="Open staff documents"
              onClick={() => openStaffDetail(row.staffId)}
            >
              <EditOutlined />
            </button>
          </Tooltip>
          <Popconfirm
            title={
              <span>
                Move this staff member to Deleted?
                <div style={{ marginTop: 8, fontWeight: 400, fontSize: 12, color: '#595959' }}>
                  {row.total > 0
                    ? 'Their documents move to Deleted. You can restore them from the Deleted tab.'
                    : 'You can add them again from Directory or Sync Directory staff.'}
                </div>
              </span>
            }
            okText="Move to Deleted"
            okButtonProps={{ danger: true }}
            cancelText="Cancel"
            placement="topRight"
            onConfirm={() => removeStaffFromRegister(row)}
          >
            <button
              type="button"
              className="btnDelete"
              aria-label="Delete"
              title="Delete"
              onClick={(e) => e.stopPropagation()}
            >
              <DeleteOutlined />
            </button>
          </Popconfirm>
        </div>
      ),
    },
  ];

  const docColumns = (opts?: { deleted?: boolean }) => [
    {
      title: 'Category',
      dataIndex: 'category',
      key: 'category',
      sorter: (a: CredentialDoc, b: CredentialDoc) =>
        categoryName(a.category).localeCompare(categoryName(b.category), undefined, {
          sensitivity: 'base',
        }),
      render: (id: CredentialCategoryId) => categoryName(id),
    },
    {
      title: 'Details',
      dataIndex: 'details',
      key: 'details',
      sorter: (a: CredentialDoc, b: CredentialDoc) =>
        docLabel(a).localeCompare(docLabel(b), undefined, { sensitivity: 'base' }),
      render: (_: unknown, row: CredentialDoc) => row.details || '—',
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      sorter: (a: CredentialDoc, b: CredentialDoc) =>
        STATUS_META[a.status].label.localeCompare(STATUS_META[b.status].label),
      render: (status: CredentialStatus) => (
        <Tag color={STATUS_META[status].color}>{STATUS_META[status].label}</Tag>
      ),
    },
    {
      title: 'Issue date',
      dataIndex: 'issueDate',
      key: 'issueDate',
      sorter: (a: CredentialDoc, b: CredentialDoc) => sortDate(a.issueDate, b.issueDate),
      render: (v?: string) => v || '—',
    },
    {
      title: 'Expiry',
      dataIndex: 'expiryDate',
      key: 'expiryDate',
      sorter: (a: CredentialDoc, b: CredentialDoc) => sortDate(a.expiryDate, b.expiryDate),
      render: (v?: string) => v || '—',
    },
    {
      title: 'File',
      key: 'file',
      width: 72,
      align: 'center' as const,
      render: (_: unknown, row: CredentialDoc) => (
        <FileThumbnail name={row.attachmentName} url={row.attachmentUrl} kind={row.attachmentKind} />
      ),
    },
    {
      title: 'Verified',
      dataIndex: 'verified',
      key: 'verified',
      width: 100,
      render: (v?: boolean, row?: CredentialDoc) =>
        v ? <Tag color="green">{row?.verifiedBy || 'Yes'}</Tag> : <Tag>No</Tag>,
    },
    {
      title: 'Action',
      key: 'action',
      width: opts?.deleted ? 140 : 200,
      align: 'center' as const,
      render: (_: unknown, row: CredentialDoc) =>
        opts?.deleted ? (
          <div className="scr-row-actions">
            <Tooltip title="View">
              <button type="button" className="btnEdit" aria-label="View" onClick={() => openView(row)}>
                <EyeOutlined />
              </button>
            </Tooltip>
            <Tooltip title="Restore">
              <button type="button" className="btnEdit" aria-label="Restore" onClick={() => restoreDoc(row)}>
                <UndoOutlined />
              </button>
            </Tooltip>
            <Popconfirm
              title="Permanently delete this document?"
              okText="Delete permanently"
              onConfirm={() => deletePermanently(row)}
            >
              <button type="button" className="btnDelete" aria-label="Delete permanently">
                <DeleteOutlined />
              </button>
            </Popconfirm>
          </div>
        ) : (
          <div className="scr-row-actions">
            <Tooltip title="View">
              <button type="button" className="btnEdit" aria-label="View" onClick={() => openView(row)}>
                <EyeOutlined />
              </button>
            </Tooltip>
            <Tooltip title="Edit">
              <button type="button" className="btnEdit" aria-label="Edit" onClick={() => openEdit(row)}>
                <EditOutlined />
              </button>
            </Tooltip>
            {row.status === 'pending_verification' || !row.verified ? (
              <Tooltip title="Verify">
                <button
                  type="button"
                  className="btnEdit"
                  aria-label="Verify"
                  onClick={async () => {
                    const res = await apiQuickVerifyDoc(row.id);
                    if (res?.code !== 1) {
                      message.error(res?.message || 'Verify failed');
                      return;
                    }
                    await reload();
                    message.success('Document verified');
                  }}
                >
                  <CheckCircleOutlined />
                </button>
              </Tooltip>
            ) : null}
            {row.status !== 'declined' ? (
              <Tooltip title="Decline">
                <button
                  type="button"
                  className="btnDelete"
                  aria-label="Decline"
                  onClick={() => {
                    setDeclineDoc(row);
                    setDeclineNotes(row.verificationNotes || '');
                  }}
                >
                  <WarningOutlined />
                </button>
              </Tooltip>
            ) : null}
            {row.attachmentUrl ? (
              <Tooltip title="Open file">
                <a
                  className="btnEdit"
                  href={row.attachmentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Open file"
                >
                  <DownloadOutlined />
                </a>
              </Tooltip>
            ) : null}
            <Popconfirm
              title="Permanently delete this document?"
              okText="Delete permanently"
              okType="danger"
              onConfirm={() => deleteDocumentPermanently(row)}
            >
              <button type="button" className="btnDelete" aria-label="Delete">
                <DeleteOutlined />
              </button>
            </Popconfirm>
          </div>
        ),
    },
  ];

  const deletedColumns = [
    {
      title: 'Staff',
      key: 'staff',
      sorter: (a: CredentialDoc, b: CredentialDoc) =>
        staffNameById(a.staffId).localeCompare(staffNameById(b.staffId), undefined, {
          sensitivity: 'base',
        }),
      render: (_: unknown, row: CredentialDoc) => staffNameById(row.staffId),
    },
    ...docColumns({ deleted: true }),
  ];

  return (
    <Layout title="Staff Credentials & Compliance">
      <div className="ast-page scr-page">
        <header className="ast-heading scr-heading">
          <div className="ast-heading-main">
            <span className="ast-emblem scr-page-icon" aria-hidden>
              <IdcardOutlined />
            </span>
            <div>
              <h1>
                <span className="scr-title-full">Staff Credentials &amp; Compliance</span>
                <span className="scr-title-short">Staff Credentials</span>
              </h1>
              <p className="scr-subtitle-full">
                {intl.formatMessage({ id: 'staffCredentials.subtitle' })}
                {storeLoading ? ' Loading…' : ''}
              </p>
              <p className="scr-subtitle-short">
                Manage staff compliance
                {storeLoading ? '…' : ''}
              </p>
            </div>
          </div>
          <div className="scr-heading-actions scr-heading-actions--desktop">
            <button type="button" className="scr-secondary-btn" onClick={() => void reload()}>
              Refresh
            </button>
            <button
              type="button"
              className="scr-secondary-btn"
              onClick={() => void syncDirectoryStaff()}
            >
              <TeamOutlined /> Sync Directory staff
            </button>
            <button
              type="button"
              className="scr-secondary-btn"
              onClick={() => void sendReminders()}
            >
              Send reminders
            </button>
            <button type="button" className="scr-secondary-btn" onClick={exportRegister}>
              <DownloadOutlined /> Export
            </button>
          </div>
          <Dropdown
            trigger={['click']}
            overlay={
              <Menu className="scr-overflow-menu">
                <Menu.Item
                  key="refresh"
                  icon={<ReloadOutlined />}
                  onClick={() => void reload()}
                >
                  Refresh
                </Menu.Item>
                <Menu.Item
                  key="sync"
                  icon={<TeamOutlined />}
                  onClick={() => void syncDirectoryStaff()}
                >
                  Sync Directory staff
                </Menu.Item>
                <Menu.Item
                  key="reminders"
                  icon={<BellOutlined />}
                  onClick={() => void sendReminders()}
                >
                  Send reminders
                </Menu.Item>
                <Menu.Item
                  key="export"
                  icon={<DownloadOutlined />}
                  onClick={() => exportRegister()}
                >
                  Export
                </Menu.Item>
              </Menu>
            }
          >
            <button
              type="button"
              className="scr-overflow-btn"
              aria-label="More actions"
            >
              <MoreOutlined />
            </button>
          </Dropdown>
        </header>

        {reminderItems.length > 0 ? (
          <>
            <Alert
              className="scr-reminder scr-reminder--desktop"
              type="warning"
              showIcon
              message="Expiry reminders"
              description={
                <ul className="scr-reminder-list">
                  {reminderItems.map((r) => (
                    <li key={r.id}>
                      <button
                        type="button"
                        className="scr-reminder-link"
                        onClick={() => {
                          setTab('register');
                          setRegisterListTab('active');
                          openStaffDetail(r.staffId);
                        }}
                      >
                        {staffNameById(r.staffId)} — {docLabel(r)} (
                        {STATUS_META[r.status].label}
                        {r.expiryDate ? `, ${r.expiryDate}` : ''})
                      </button>
                    </li>
                  ))}
                </ul>
              }
            />
            <div className="scr-reminder-card">
              <button
                type="button"
                className="scr-reminder-card-main"
                onClick={() => {
                  const first = reminderItems[0];
                  if (!first) return;
                  if (reminderItems.length > 1) {
                    setRemindersExpanded((v) => !v);
                    return;
                  }
                  setTab('register');
                  setRegisterListTab('active');
                  openStaffDetail(first.staffId);
                }}
              >
                <span className="scr-reminder-card-icon" aria-hidden>
                  <BellOutlined />
                </span>
                <span className="scr-reminder-card-copy">
                  <strong>
                    {reminderItems.length === 1
                      ? '1 expiry reminder'
                      : `${reminderItems.length} expiry reminders`}
                  </strong>
                  <span>
                    {staffNameById(reminderItems[0].staffId)} ·{' '}
                    {docLabel(reminderItems[0])}
                  </span>
                  {reminderItems[0].expiryDate ? (
                    <span className="scr-reminder-card-date">
                      Expires{' '}
                      {moment(reminderItems[0].expiryDate, 'YYYY-MM-DD').format(
                        'DD MMM YYYY',
                      )}
                    </span>
                  ) : null}
                </span>
                <RightOutlined className="scr-reminder-card-chevron" />
              </button>
              {remindersExpanded && reminderItems.length > 1 ? (
                <ul className="scr-reminder-card-list">
                  {reminderItems.map((r) => (
                    <li key={r.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setTab('register');
                          setRegisterListTab('active');
                          openStaffDetail(r.staffId);
                        }}
                      >
                        <span>
                          {staffNameById(r.staffId)} · {docLabel(r)}
                        </span>
                        {r.expiryDate ? (
                          <span>
                            {moment(r.expiryDate, 'YYYY-MM-DD').format(
                              'DD MMM YYYY',
                            )}
                          </span>
                        ) : null}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </>
        ) : null}

        <section className="ast-metrics scr-metrics scr-metrics--8" aria-label="Credentials summary">
          {metrics.map(([label, value, tone, icon, onClick]) => (
            <button
              key={label}
              type="button"
              className={`ast-metric ${tone} scr-metric-btn`.trim()}
              onClick={() => {
                setTab('register');
                setRegisterListTab('active');
                onClick();
              }}
            >
              {icon}
              <strong>{value}</strong>
              <span>{label}</span>
            </button>
          ))}
        </section>

        <nav className="ast-tabs" aria-label="Staff credentials sections">
          <button
            type="button"
            className={tab === 'register' ? 'active' : ''}
            onClick={() => setTab('register')}
          >
            <TeamOutlined /> Staff
          </button>
          <button
            type="button"
            className={tab === 'categories' ? 'active' : ''}
            onClick={() => setTab('categories')}
          >
            <SafetyCertificateOutlined /> Categories
          </button>
          <button
            type="button"
            className={tab === 'requirements' ? 'active' : ''}
            onClick={openRequirementsTab}
          >
            <FileProtectOutlined /> Required by role
          </button>
        </nav>

        {tab === 'register' ? (
          <section className="ast-panel">
            <div className="ast-toolbar">
              <h2>{isDeletedTab ? 'Deleted documents' : 'Staff register'}</h2>
              <div className="ast-tools">
                {!isDeletedTab ? (
                  <button type="button" className="ast-primary" onClick={openAddStaff}>
                    <PlusOutlined /> Add to register
                  </button>
                ) : (
                  <button
                    type="button"
                    className="scr-secondary-btn"
                    disabled={!deletedDocs.length}
                    onClick={purgeAllDeleted}
                  >
                    <DeleteOutlined /> Clear deleted
                  </button>
                )}
              </div>
            </div>
            <div className="ast-tools scr-tools" style={{ marginBottom: 12 }}>
              <Input
                allowClear
                prefix={<SearchOutlined />}
                placeholder={isDeletedTab ? 'Search staff or document' : 'Search staff or roles'}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                style={{ width: 220 }}
              />
              {!isDeletedTab ? (
                <>
                  <Select
                    value={overallFilter}
                    onChange={setOverallFilter}
                    style={{ width: 180 }}
                    options={[
                      { value: 'all', label: 'All overall' },
                      ...Object.entries(OVERALL_META).map(([value, meta]) => ({
                        value,
                        label: meta.label,
                      })),
                    ]}
                  />
                  <Select
                    value={statusFilter}
                    onChange={setStatusFilter}
                    style={{ width: 180 }}
                    options={[
                      { value: 'all', label: 'All doc statuses' },
                      ...Object.entries(STATUS_META).map(([value, meta]) => ({
                        value,
                        label: meta.label,
                      })),
                    ]}
                  />
                  {overallFilter !== 'all' || statusFilter !== 'all' ? (
                    <button
                      type="button"
                      className="scr-secondary-btn scr-secondary-btn--sm"
                      onClick={() => {
                        setOverallFilter('all');
                        setStatusFilter('all');
                      }}
                    >
                      Clear filters
                    </button>
                  ) : null}
                </>
              ) : null}
            </div>

            <Tabs
              className="sv-s360-tabs"
              activeKey={registerListTab}
              onChange={(key) => {
                setRegisterListTab(key as 'active' | 'deleted');
                if (key !== 'deleted') setSelectedDeletedKeys([]);
              }}
              items={[
                { key: 'active', label: 'Staff' },
                { key: 'deleted', label: `Deleted (${deletedDocs.length})` },
              ]}
            />

            {isDeletedTab && deletedDocs.length ? (
              <div className="scr-deleted-bulk-bar" style={{ marginBottom: 12 }}>
                <span className="scr-deleted-bulk-hint">
                  {selectedDeletedKeys.length
                    ? `${selectedDeletedKeys.length} selected`
                    : '0 selected · choose rows for bulk actions'}
                </span>
                <Space wrap>
                  <Popconfirm
                    title={`Restore ${selectedDeletedKeys.length} selected document${
                      selectedDeletedKeys.length === 1 ? '' : 's'
                    } to the register?`}
                    okText="Restore"
                    disabled={!selectedDeletedKeys.length || deletedBulkBusy}
                    onConfirm={() => restoreSelectedDeleted()}
                  >
                    <button
                      type="button"
                      className="scr-secondary-btn"
                      disabled={!selectedDeletedKeys.length || deletedBulkBusy}
                    >
                      <UndoOutlined /> Restore selected
                      {selectedDeletedKeys.length
                        ? ` (${selectedDeletedKeys.length})`
                        : ''}
                    </button>
                  </Popconfirm>
                  <Popconfirm
                    title={
                      <span>
                        Permanently delete {selectedDeletedKeys.length} selected
                        document
                        {selectedDeletedKeys.length === 1 ? '' : 's'}?
                        <div
                          style={{
                            marginTop: 8,
                            fontWeight: 400,
                            fontSize: 12,
                            color: '#595959',
                          }}
                        >
                          This cannot be undone.
                        </div>
                      </span>
                    }
                    okText="Delete permanently"
                    okType="danger"
                    disabled={!selectedDeletedKeys.length || deletedBulkBusy}
                    onConfirm={() => hardDeleteSelectedDeleted()}
                  >
                    <button
                      type="button"
                      className="scr-secondary-btn"
                      disabled={!selectedDeletedKeys.length || deletedBulkBusy}
                    >
                      <DeleteOutlined /> Delete selected
                      {selectedDeletedKeys.length
                        ? ` (${selectedDeletedKeys.length})`
                        : ''}
                    </button>
                  </Popconfirm>
                </Space>
              </div>
            ) : null}

            {!isDeletedTab && pendingQueue.length ? (
              <Alert
                className="scr-reminder"
                type="info"
                showIcon
                style={{ marginBottom: 12 }}
                message={`Pending review (${pendingQueue.length})`}
                description={
                  <ul className="scr-reminder-list">
                    {pendingQueue.slice(0, 12).map((doc) => (
                      <li key={doc.id}>
                        <button
                          type="button"
                          className="scr-reminder-link"
                          onClick={() => openStaffDetail(doc.staffId)}
                        >
                          {staffNameById(doc.staffId)} — {docLabel(doc)}
                        </button>
                        <Space style={{ marginLeft: 8 }}>
                          <button
                            type="button"
                            className="scr-secondary-btn scr-secondary-btn--sm"
                            onClick={async () => {
                              const res = await apiQuickVerifyDoc(doc.id);
                              if (res?.code !== 1) {
                                message.error(res?.message || 'Verify failed');
                                return;
                              }
                              await reload();
                              message.success('Document verified');
                            }}
                          >
                            Verify
                          </button>
                          <button
                            type="button"
                            className="scr-secondary-btn scr-secondary-btn--sm"
                            onClick={() => {
                              setDeclineDoc(doc);
                              setDeclineNotes('');
                            }}
                          >
                            Decline
                          </button>
                        </Space>
                      </li>
                    ))}
                  </ul>
                }
              />
            ) : null}

            <div className="ast-scroll ast-register-table-panel scr-register-desktop">
              {isDeletedTab ? (
                <Table
                  rowKey="id"
                  columns={deletedColumns}
                  dataSource={filteredDeletedDocs}
                  pagination={{ pageSize: 20, hideOnSinglePage: true }}
                  locale={{ emptyText: 'No deleted documents.' }}
                  rowSelection={{
                    selectedRowKeys: selectedDeletedKeys,
                    onChange: (keys) => setSelectedDeletedKeys(keys),
                    preserveSelectedRowKeys: true,
                  }}
                />
              ) : (
                <Table
                  rowKey="staffId"
                  columns={staffColumns}
                  dataSource={filteredStaff}
                  pagination={{ pageSize: 20, hideOnSinglePage: true }}
                  locale={{
                    emptyText: staffList.length
                      ? 'No staff match the current filters.'
                      : 'No staff yet — use Add to register or Sync Directory staff.',
                  }}
                  onRow={(row) => ({
                    onDoubleClick: () => openStaffDetail(row.staffId),
                  })}
                />
              )}
            </div>

            {!isDeletedTab ? (
              <div className="scr-register-cards" aria-label="Staff register">
                {!filteredStaff.length ? (
                  <div className="scm-empty">
                    {staffList.length
                      ? 'No staff match the current filters.'
                      : 'No staff yet — use Add to register or Sync Directory staff.'}
                  </div>
                ) : (
                  filteredStaff.map((row) => (
                    <article key={row.staffId} className="scr-register-card">
                      <div className="scr-register-card-top">
                        <button
                          type="button"
                          className="scr-staff-link"
                          onClick={() => openStaffDetail(row.staffId)}
                        >
                          {row.staffName}
                        </button>
                        <Tag color={OVERALL_META[row.overall].color}>
                          {OVERALL_META[row.overall].label}
                        </Tag>
                      </div>
                      <div className="scr-register-card-meta">
                        <span>
                          <strong>Roles</strong> {staffRolesLabel(row) || '—'}
                        </span>
                        <span>
                          <strong>Documents</strong> {row.total}
                        </span>
                      </div>
                      <div className="scr-summary-chips">
                        {row.counts.valid > 0 ? (
                          <Tag color="green">Valid {row.counts.valid}</Tag>
                        ) : null}
                        {row.counts.expiring_soon > 0 ? (
                          <Tag color="orange">
                            Expiring {row.counts.expiring_soon}
                          </Tag>
                        ) : null}
                        {row.counts.expired > 0 ? (
                          <Tag color="red">Expired {row.counts.expired}</Tag>
                        ) : null}
                        {row.counts.missing > 0 ? (
                          <Tag>Missing {row.counts.missing}</Tag>
                        ) : null}
                        {row.counts.pending_verification > 0 ? (
                          <Tag color="blue">
                            Pending {row.counts.pending_verification}
                          </Tag>
                        ) : null}
                        {row.counts.declined > 0 ? (
                          <Tag color="red">Declined {row.counts.declined}</Tag>
                        ) : null}
                        {row.total === 0 ? <Tag>No documents</Tag> : null}
                      </div>
                      <div className="scr-register-card-actions">
                        <button
                          type="button"
                          className="scm-btn scm-btn-primary"
                          onClick={() => openStaffDetail(row.staffId)}
                        >
                          <EditOutlined /> Open
                        </button>
                        <Popconfirm
                          title={
                            <span>
                              Move this staff member to Deleted?
                              <div
                                style={{
                                  marginTop: 8,
                                  fontWeight: 400,
                                  fontSize: 12,
                                  color: '#595959',
                                }}
                              >
                                {row.total > 0
                                  ? 'Their documents move to Deleted. You can restore them from the Deleted tab.'
                                  : 'You can add them again from Directory or Sync Directory staff.'}
                              </div>
                            </span>
                          }
                          okText="Move to Deleted"
                          okButtonProps={{ danger: true }}
                          cancelText="Cancel"
                          onConfirm={() => removeStaffFromRegister(row)}
                        >
                          <button
                            type="button"
                            className="scm-btn"
                            aria-label="Delete"
                          >
                            <DeleteOutlined /> Delete
                          </button>
                        </Popconfirm>
                      </div>
                    </article>
                  ))
                )}
              </div>
            ) : null}
          </section>
        ) : tab === 'categories' ? (
          <section className="ast-panel">
            <div className="ast-toolbar">
              <h2>Internal categories</h2>
              <div className="ast-tools">
                <button
                  type="button"
                  className="ast-primary scr-cat-add-desktop"
                  onClick={openAddCategory}
                >
                  <PlusOutlined /> Add category
                </button>
                <button
                  type="button"
                  className="scr-icon-add"
                  aria-label="Add category"
                  onClick={openAddCategory}
                >
                  <PlusOutlined />
                </button>
              </div>
            </div>
            <div className="scr-cat-search">
              <Input
                allowClear
                prefix={<SearchOutlined />}
                placeholder="Search categories…"
                value={categoryQuery}
                onChange={(e) => setCategoryQuery(e.target.value)}
              />
            </div>
            <div className="ast-scroll ast-register-table-panel scr-register-desktop">
              <Table
                rowKey="id"
                pagination={false}
                dataSource={filteredCategories}
                columns={[
                  {
                    title: 'Category',
                    dataIndex: 'name',
                    key: 'name',
                    width: 220,
                    sorter: (a: CategoryDef, b: CategoryDef) =>
                      a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
                  },
                  {
                    title: 'Description',
                    dataIndex: 'documents',
                    key: 'documents',
                    render: (v?: string) => v || '—',
                  },
                  {
                    title: 'Date',
                    key: 'createdOrUpdated',
                    width: 200,
                    sorter: (a: CategoryDef, b: CategoryDef) =>
                      sortDate(
                        a.updatedAt || a.createdAt,
                        b.updatedAt || b.createdAt,
                      ),
                    render: (_: unknown, row: CategoryDef) => {
                      const wasUpdated =
                        Boolean(row.updatedAt) &&
                        row.updatedAt !== row.createdAt;
                      const at = wasUpdated ? row.updatedAt : row.createdAt;
                      if (!at) return '—';
                      return (
                        <span>
                          <span className="scr-muted">
                            {wasUpdated ? 'Updated' : 'Created'}{' '}
                          </span>
                          {formatAuDateTime(at)}
                        </span>
                      );
                    },
                  },
                  {
                    title: 'Action',
                    key: 'action',
                    width: 110,
                    align: 'center' as const,
                    render: (_: unknown, row: CategoryDef) => (
                      <div className="scr-row-actions">
                        <Tooltip title="Edit">
                          <button
                            type="button"
                            className="btnEdit"
                            aria-label="Edit"
                            onClick={() => openEditCategory(row)}
                          >
                            <EditOutlined />
                          </button>
                        </Tooltip>
                        <Popconfirm
                          title={`Remove category "${row.name}"?`}
                          okText="Remove"
                          onConfirm={() => removeCategory(row)}
                        >
                          <button type="button" className="btnDelete" aria-label="Remove">
                            <DeleteOutlined />
                          </button>
                        </Popconfirm>
                      </div>
                    ),
                  },
                ]}
              />
            </div>

            <div className="scr-cat-list" aria-label="Categories">
              {!filteredCategories.length ? (
                <div className="scm-empty">
                  {categories.length
                    ? 'No categories match your search.'
                    : 'No categories yet.'}
                </div>
              ) : (
                filteredCategories.map((row) => {
                  const wasUpdated =
                    Boolean(row.updatedAt) && row.updatedAt !== row.createdAt;
                  const at = wasUpdated ? row.updatedAt : row.createdAt;
                  const menu = (
                    <Menu className="scr-overflow-menu">
                      <Menu.Item
                        key="edit"
                        icon={<EditOutlined />}
                        onClick={() => openEditCategory(row)}
                      >
                        Edit
                      </Menu.Item>
                      <Menu.Item
                        key="remove"
                        icon={<DeleteOutlined />}
                        className="scm-danger"
                        onClick={() => {
                          Modal.confirm({
                            title: `Remove category "${row.name}"?`,
                            okText: 'Remove',
                            okType: 'danger',
                            onOk: () => removeCategory(row),
                          });
                        }}
                      >
                        Remove
                      </Menu.Item>
                    </Menu>
                  );
                  return (
                    <article key={row.id} className="scr-cat-row">
                      <span className="scr-cat-row-icon" aria-hidden>
                        <FileProtectOutlined />
                      </span>
                      <div className="scr-cat-row-body">
                        <strong>{row.name}</strong>
                        {row.documents ? <span>{row.documents}</span> : null}
                        {at ? (
                          <span className="scr-cat-row-date">
                            {wasUpdated ? 'Updated' : 'Created'}{' '}
                            {formatAuDateTime(at)}
                          </span>
                        ) : null}
                      </div>
                      <Dropdown overlay={menu} trigger={['click']} placement="bottomRight">
                        <button
                          type="button"
                          className="scr-overflow-btn"
                          aria-label={`Actions for ${row.name}`}
                        >
                          <MoreOutlined />
                        </button>
                      </Dropdown>
                    </article>
                  );
                })
              )}
            </div>
          </section>
        ) : (
          <section className="ast-panel">
            <div className="ast-toolbar">
              <h2>Required credentials by role</h2>
              <div className="ast-tools">
                <button type="button" className="scr-secondary-btn scr-secondary-btn--sm" onClick={openAddRole}>
                  <PlusOutlined /> Add role
                </button>
                <button
                  type="button"
                  className="ast-primary"
                  onClick={saveRoleRequirements}
                  disabled={!requirementsDirty}
                >
                  Save
                </button>
              </div>
            </div>
            <p className="scr-req-intro">
              Manage compliance roles here (not Directory login roles). Use Add role or Edit to set the
              name and required categories. Turn Required on so staff see the checklist on My
              credentials. Save to apply. Add to register picks from this list. Soft-deleted documents
              are purged after 90 days.
            </p>
            <div className="ast-scroll ast-register-table-panel scr-register-desktop">
              <Table
                rowKey="role"
                pagination={false}
                dataSource={draftRoleRequirements}
                columns={[
                  {
                    title: 'Role',
                    dataIndex: 'role',
                    key: 'role',
                    width: 160,
                    sorter: (a: RoleRequirement, b: RoleRequirement) =>
                      a.role.localeCompare(b.role, undefined, { sensitivity: 'base' }),
                  },
                  {
                    title: 'Required categories',
                    dataIndex: 'categoryIds',
                    key: 'categoryIds',
                    render: (ids: CredentialCategoryId[]) =>
                      ids.length ? (
                        <div className="scr-tag-row">
                          {ids.map((id) => (
                            <Tag key={id}>{categoryName(id)}</Tag>
                          ))}
                        </div>
                      ) : (
                        <span className="scr-muted">None</span>
                      ),
                  },
                  {
                    title: 'Count',
                    key: 'count',
                    width: 80,
                    render: (_: unknown, row: RoleRequirement) => row.categoryIds.length,
                  },
                  {
                    title: 'Required',
                    dataIndex: 'enforced',
                    key: 'enforced',
                    width: 100,
                    align: 'center' as const,
                    render: (enforced: boolean, row: RoleRequirement) => (
                      <Switch
                        className="scr-required-switch"
                        checked={enforced !== false}
                        onChange={(checked) => {
                          setDraftRoleRequirements((prev) =>
                            prev.map((r) =>
                              r.role === row.role ? { ...r, enforced: checked } : r,
                            ),
                          );
                          setRequirementsDirty(true);
                        }}
                      />
                    ),
                  },
                  {
                    title: 'Action',
                    key: 'action',
                    width: 110,
                    align: 'center' as const,
                    render: (_: unknown, row: RoleRequirement) => (
                      <div className="scr-row-actions">
                        <Tooltip title="Edit role">
                          <button
                            type="button"
                            className="btnEdit"
                            aria-label="Edit role"
                            onClick={() => openEditRole(row.role)}
                          >
                            <EditOutlined />
                          </button>
                        </Tooltip>
                        <Popconfirm
                          title={`Remove role "${row.role}"?`}
                          okText="Remove"
                          onConfirm={() => removeRole(row.role)}
                        >
                          <button type="button" className="btnDelete" aria-label="Remove role">
                            <DeleteOutlined />
                          </button>
                        </Popconfirm>
                      </div>
                    ),
                  },
                ]}
              />
            </div>

            <div className="scr-register-cards" aria-label="Roles">
              {!draftRoleRequirements.length ? (
                <div className="scm-empty">No roles yet — add one above.</div>
              ) : (
                draftRoleRequirements.map((row) => (
                  <article key={row.role} className="scr-register-card">
                    <div className="scr-register-card-top">
                      <strong className="scr-register-card-title">{row.role}</strong>
                      <span className="scr-register-card-meta" style={{ margin: 0 }}>
                        <strong>Required</strong>
                        <Switch
                          className="scr-required-switch"
                          checked={row.enforced !== false}
                          onChange={(checked) => {
                            setDraftRoleRequirements((prev) =>
                              prev.map((r) =>
                                r.role === row.role ? { ...r, enforced: checked } : r,
                              ),
                            );
                            setRequirementsDirty(true);
                          }}
                        />
                      </span>
                    </div>
                    <div className="scr-tag-row" style={{ marginBottom: 10 }}>
                      {row.categoryIds.length ? (
                        row.categoryIds.map((id) => (
                          <Tag key={id}>{categoryName(id)}</Tag>
                        ))
                      ) : (
                        <span className="scr-muted">No categories</span>
                      )}
                    </div>
                    <div className="scr-register-card-actions">
                      <button
                        type="button"
                        className="scm-btn scm-btn-primary"
                        onClick={() => openEditRole(row.role)}
                      >
                        <EditOutlined /> Edit
                      </button>
                      <Popconfirm
                        title={`Remove role "${row.role}"?`}
                        okText="Remove"
                        onConfirm={() => removeRole(row.role)}
                      >
                        <button type="button" className="scm-btn" aria-label="Remove role">
                          <DeleteOutlined /> Remove
                        </button>
                      </Popconfirm>
                    </div>
                  </article>
                ))
              )}
            </div>
          </section>
        )}
      </div>

      <Modal
        className="scm-modal-shell"
        open={detailStaffId != null}
        onCancel={() => {
          setDetailMissingFocus(null);
          setDetailStaffId(null);
        }}
        footer={null}
        closable={false}
        width="auto"
        centered
        destroyOnClose
        zIndex={1000}
      >
        {detailStaff ? (
          <div className="staff-credentials-modal">
            <header className="scm-header">
              <button
                type="button"
                className="scm-close"
                aria-label="Close"
                onClick={() => setDetailStaffId(null)}
              >
                <CloseOutlined />
              </button>
              <h2>{detailStaff.staffName}</h2>
            </header>

            <div className="scm-body">
              <div className="scm-profile">
                <div className="scm-person">
                  <div className="scm-avatar" aria-hidden>
                    {detailStaff.staffName
                      .split(/\s+/)
                      .filter(Boolean)
                      .slice(0, 2)
                      .map((p) => p[0])
                      .join('')
                      .toUpperCase() || '?'}
                  </div>
                  <div>
                    <h3>{detailStaff.staffName}</h3>
                    <div className="scm-role">
                      <span>{staffRolesLabel(detailStaff) || 'No roles'}</span>
                      <button
                        type="button"
                        className="scm-btn"
                        onClick={() => openEditStaff(detailStaff)}
                      >
                        <EditOutlined /> Roles
                      </button>
                    </div>
                  </div>
                </div>
                <div className="scm-summary">
                  <span className="scm-counter scm-valid">
                    <CheckCircleOutlined /> Valid {detailStaff.counts.valid}
                  </span>
                  <span className="scm-counter scm-expiring">
                    <ClockCircleOutlined /> Expiring{' '}
                    {detailStaff.counts.expiring_soon}
                  </span>
                  <span className="scm-counter scm-expired">
                    <ExclamationCircleOutlined /> Expired{' '}
                    {detailStaff.counts.expired}
                  </span>
                  <span className="scm-counter scm-missing">
                    <WarningOutlined /> Missing {detailStaff.counts.missing}
                  </span>
                  <span className="scm-counter scm-pending">
                    <ClockCircleOutlined /> Pending{' '}
                    {detailStaff.counts.pending_verification}
                  </span>
                  {detailStaff.counts.declined > 0 ? (
                    <span className="scm-counter scm-rejected">
                      <WarningOutlined /> Declined {detailStaff.counts.declined}
                    </span>
                  ) : null}
                </div>
              </div>

              {(() => {
                const assigned = staffRoleList(detailStaff);
                if (!assigned.length) return null;
                const req = requiredCategoriesForStaffRoles(
                  assigned,
                  roleRequirements,
                  detailStaff.dismissedCategorySlugs || [],
                );
                const allNotRequired =
                  !req.length &&
                  assigned.every((name) => {
                    const roleReq = roleRequirements.find(
                      (r) =>
                        String(r.role || '').trim().toLowerCase() ===
                        name.trim().toLowerCase(),
                    );
                    return roleReq && roleReq.enforced === false;
                  });
                if (allNotRequired) {
                  return (
                    <div className="scm-alert">
                      <InfoCircleOutlined />
                      <div className="scm-alert-copy">
                        <strong>Roles set to Not required</strong>
                        <p>
                          Staff will not see a required checklist on My
                          credentials for these roles.
                        </p>
                      </div>
                    </div>
                  );
                }
                const gaps = detailGapCategoryIds;
                if (!gaps.length) return null;
                return (
                  <div className="scm-alert">
                    <InfoCircleOutlined />
                    <div className="scm-alert-copy">
                      <strong>Missing required categories for roles</strong>
                      <p>{gaps.map((id) => categoryName(id)).join(', ')}</p>
                    </div>
                    <button
                      type="button"
                      className="scm-btn"
                      onClick={() => viewMissingForStaff(gaps)}
                    >
                      View Missing ({gaps.length}) ›
                    </button>
                  </div>
                );
              })()}

              <div className="scm-toolbar" ref={detailDocsRef}>
                <h3>
                  <FileProtectOutlined /> Compliance Documents
                </h3>
                <button
                  type="button"
                  className="scm-btn scm-btn-primary"
                  onClick={() => openAddForStaff(detailStaff)}
                >
                  <PlusOutlined /> Add Document
                </button>
              </div>

              {detailStaff.docs.length || detailAbsentGapIds.length ? (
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
                        {detailAbsentGapIds.map((categoryId) => {
                          const focusedMissing = Boolean(
                            detailMissingFocus?.includes(categoryId),
                          );
                          return (
                            <tr
                              key={`gap-${categoryId}`}
                              className={
                                focusedMissing ? 'scm-row-missing-focus' : undefined
                              }
                            >
                              <td>
                                <div className="scm-category">
                                  <FileOutlined className="scm-file-icon" />
                                  <div>{categoryName(categoryId)}</div>
                                </div>
                              </td>
                              <td>—</td>
                              <td>
                                <span className="scm-status scm-missing">
                                  <WarningOutlined /> Missing
                                </span>
                              </td>
                              <td>—</td>
                              <td>—</td>
                              <td>—</td>
                              <td>
                                <span className="scm-status scm-unverified">No</span>
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className="scm-btn"
                                  onClick={() =>
                                    openAddForStaff(detailStaff, categoryId)
                                  }
                                >
                                  <PlusOutlined /> Add
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                        {detailDocsSorted.map((row) => {
                          const status = statusFromExpiry(
                            row.status,
                            row.expiryDate,
                          );
                          const statusCls =
                            status === 'pending_verification'
                              ? 'scm-pending'
                              : status === 'expiring_soon'
                                ? 'scm-expiring'
                                : status === 'declined'
                                  ? 'scm-rejected'
                                  : status === 'expired'
                                    ? 'scm-expired'
                                    : status === 'valid'
                                      ? 'scm-valid'
                                      : 'scm-missing';
                          const menu = (
                            <Menu className="scm-menu">
                              <Menu.Item
                                key="view"
                                icon={<EyeOutlined />}
                                onClick={() => openView(row)}
                              >
                                View
                              </Menu.Item>
                            <Menu.Item
                              key="edit"
                              icon={<EditOutlined />}
                              onClick={() => openEdit(row)}
                            >
                              Edit
                            </Menu.Item>
                            <Menu.Item
                              key="another"
                              icon={<CopyOutlined />}
                              onClick={() =>
                                openAddForStaff(detailStaff, row.category)
                              }
                            >
                              Add Another
                            </Menu.Item>
                            {status !== 'expired' ? (
                              <Menu.Item
                                key="expire"
                                icon={<WarningOutlined />}
                                onClick={async () => {
                                  const res = await apiUpdateDoc(row.id, {
                                    status: 'expired',
                                    verified: false,
                                  });
                                  if (res?.code !== 1) {
                                    message.error(
                                      res?.message ||
                                          'Could not mark expired',
                                    );
                                    return;
                                  }
                                  await reload();
                                  message.success('Marked as expired');
                                }}
                              >
                                Mark as Expired
                              </Menu.Item>
                            ) : null}
                            <Menu.Item
                              key="delete"
                              className="scm-danger"
                              icon={<DeleteOutlined />}
                              onClick={() => {
                                Modal.confirm({
                                  title: 'Permanently delete this document?',
                                  content: 'This cannot be undone. The document will not appear in Deleted.',
                                  okText: 'Delete permanently',
                                  okType: 'danger',
                                  onOk: () => deleteDocumentPermanently(row),
                                });
                              }}
                            >
                              Delete
                            </Menu.Item>
                          </Menu>
                          );
                          const actions = (
                            <div className="scm-actions">
                              {row.attachmentUrl ? (
                                <a
                                  className="scm-icon-btn"
                                  href={row.attachmentUrl}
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
                              <Dropdown
                                overlay={menu}
                                trigger={['click']}
                                placement="bottomRight"
                              >
                                <button
                                  type="button"
                                  className="scm-icon-btn"
                                  aria-label="More actions"
                                >
                                  <MoreOutlined />
                                </button>
                              </Dropdown>
                            </div>
                          );
                          const focusedMissing =
                            Boolean(detailMissingFocus?.includes(row.category));
                          return (
                            <tr
                              key={row.id}
                              className={
                                focusedMissing ? 'scm-row-missing-focus' : undefined
                              }
                            >
                              <td>
                                <div className="scm-category">
                                  {row.attachmentKind === 'pdf' ||
                                  /\.pdf$/i.test(row.attachmentName || '') ? (
                                    <FilePdfOutlined className="scm-file-icon" />
                                  ) : (
                                    <FileOutlined className="scm-file-icon" />
                                  )}
                                  <div>{categoryName(row.category)}</div>
                                </div>
                              </td>
                              <td>{row.details || '—'}</td>
                              <td>
                                <span className={`scm-status ${statusCls}`}>
                                  {status === 'pending_verification' ? (
                                    <ClockCircleOutlined />
                                  ) : status === 'valid' ? (
                                    <CheckCircleOutlined />
                                  ) : (
                                    <WarningOutlined />
                                  )}
                                  {STATUS_META[status]?.label || status}
                                </span>
                              </td>
                              <td>
                                {row.issueDate
                                  ? moment(row.issueDate, 'YYYY-MM-DD').format(
                                      'DD MMM YYYY',
                                    )
                                  : '—'}
                              </td>
                              <td>
                                {row.expiryDate
                                  ? moment(row.expiryDate, 'YYYY-MM-DD').format(
                                      'DD MMM YYYY',
                                    )
                                  : '—'}
                              </td>
                              <td>
                                <FileThumbnail
                                  name={row.attachmentName}
                                  url={row.attachmentUrl}
                                  kind={row.attachmentKind}
                                />
                              </td>
                              <td>
                                {row.verified ? (
                                  <span className="scm-status scm-valid">
                                    Yes
                                  </span>
                                ) : (
                                  <span className="scm-status scm-unverified">
                                    No
                                  </span>
                                )}
                              </td>
                              <td>{actions}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div className="scm-card-list" aria-label="Documents">
                    {detailAbsentGapIds.map((categoryId) => {
                      const focusedMissing = Boolean(
                        detailMissingFocus?.includes(categoryId),
                      );
                      return (
                        <article
                          key={`gap-card-${categoryId}`}
                          className={
                            focusedMissing
                              ? 'scm-card scm-row-missing-focus'
                              : 'scm-card'
                          }
                        >
                          <div className="scm-card-top">
                            <div className="scm-category">
                              <FileOutlined className="scm-file-icon" />
                              <div>{categoryName(categoryId)}</div>
                            </div>
                            <span className="scm-status scm-missing">Missing</span>
                          </div>
                          <div className="scm-card-actions">
                            <button
                              type="button"
                              className="scm-btn"
                              onClick={() =>
                                openAddForStaff(detailStaff, categoryId)
                              }
                            >
                              <PlusOutlined /> Add
                            </button>
                          </div>
                        </article>
                      );
                    })}
                    {detailDocsSorted.map((row) => {
                      const status = statusFromExpiry(
                        row.status,
                        row.expiryDate,
                      );
                      const focusedMissing = Boolean(
                        detailMissingFocus?.includes(row.category),
                      );
                      const statusCls =
                        status === 'pending_verification'
                          ? 'scm-pending'
                          : status === 'expiring_soon'
                            ? 'scm-expiring'
                            : status === 'declined'
                              ? 'scm-rejected'
                              : status === 'expired'
                                ? 'scm-expired'
                                : status === 'valid'
                                  ? 'scm-valid'
                                  : 'scm-missing';
                      const menu = (
                        <Menu className="scm-menu">
                          <Menu.Item
                            key="view"
                            icon={<EyeOutlined />}
                            onClick={() => openView(row)}
                          >
                            View
                          </Menu.Item>
                          <Menu.Item
                            key="edit"
                            icon={<EditOutlined />}
                            onClick={() => openEdit(row)}
                          >
                            Edit
                          </Menu.Item>
                          <Menu.Item
                            key="another"
                            icon={<CopyOutlined />}
                            onClick={() =>
                              openAddForStaff(detailStaff, row.category)
                            }
                          >
                            Add Another
                          </Menu.Item>
                          {status !== 'expired' ? (
                            <Menu.Item
                              key="expire"
                              icon={<WarningOutlined />}
                              onClick={async () => {
                                const res = await apiUpdateDoc(row.id, {
                                  status: 'expired',
                                  verified: false,
                                });
                                if (res?.code !== 1) {
                                  message.error(
                                    res?.message || 'Could not mark expired',
                                  );
                                  return;
                                }
                                await reload();
                                message.success('Marked as expired');
                              }}
                            >
                              Mark as Expired
                            </Menu.Item>
                          ) : null}
                          <Menu.Item
                            key="delete"
                            className="scm-danger"
                            icon={<DeleteOutlined />}
                            onClick={() => {
                              Modal.confirm({
                                title: 'Permanently delete this document?',
                                content: 'This cannot be undone. The document will not appear in Deleted.',
                                okText: 'Delete permanently',
                                okType: 'danger',
                                onOk: () => deleteDocumentPermanently(row),
                              });
                            }}
                          >
                            Delete
                          </Menu.Item>
                        </Menu>
                      );
                      return (
                        <article
                          key={`card-${row.id}`}
                          className={
                            focusedMissing
                              ? 'scm-card scm-row-missing-focus'
                              : 'scm-card'
                          }
                        >
                          <div className="scm-card-top">
                            <div className="scm-category">
                              {row.attachmentKind === 'pdf' ||
                              /\.pdf$/i.test(row.attachmentName || '') ? (
                                <FilePdfOutlined className="scm-file-icon" />
                              ) : (
                                <FileOutlined className="scm-file-icon" />
                              )}
                              <div>{categoryName(row.category)}</div>
                            </div>
                            <span className={`scm-status ${statusCls}`}>
                              {STATUS_META[status]?.label || status}
                            </span>
                          </div>
                          <div className="scm-card-meta">
                            <div>
                              <strong>Details</strong>
                              <span>{row.details || '—'}</span>
                            </div>
                            <div>
                              <strong>Verified</strong>
                              <span>{row.verified ? 'Yes' : 'No'}</span>
                            </div>
                            <div>
                              <strong>Issued</strong>
                              <span>
                                {row.issueDate
                                  ? moment(row.issueDate, 'YYYY-MM-DD').format(
                                      'DD MMM YYYY',
                                    )
                                  : '—'}
                              </span>
                            </div>
                            <div>
                              <strong>Expiry</strong>
                              <span>
                                {row.expiryDate
                                  ? moment(row.expiryDate, 'YYYY-MM-DD').format(
                                      'DD MMM YYYY',
                                    )
                                  : '—'}
                              </span>
                            </div>
                          </div>
                          {(row.attachmentUrl || row.attachmentName) && (
                            <div style={{ marginBottom: 10 }}>
                              <FileThumbnail
                                name={row.attachmentName}
                                url={row.attachmentUrl}
                                kind={row.attachmentKind}
                              />
                            </div>
                          )}
                          <div className="scm-card-actions">
                            {row.attachmentUrl ? (
                              <a
                                className="scm-icon-btn"
                                href={row.attachmentUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label="Download"
                              >
                                <DownloadOutlined />
                              </a>
                            ) : null}
                            <Dropdown
                              overlay={menu}
                              trigger={['click']}
                              placement="bottomRight"
                            >
                              <button
                                type="button"
                                className="scm-icon-btn"
                                aria-label="More actions"
                              >
                                <MoreOutlined />
                              </button>
                            </Dropdown>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="scm-empty">
                  No documents yet for this staff member.
                </div>
              )}
            </div>

            <footer className="scm-footer">
              <button
                type="button"
                className="scm-btn"
                onClick={() => {
                  setDetailMissingFocus(null);
                  setDetailStaffId(null);
                }}
              >
                Close
              </button>
            </footer>
          </div>
        ) : null}
      </Modal>

      <Modal
        className="scm-modal-shell"
        open={formOpen}
        onCancel={closeForm}
        footer={null}
        closable={false}
        width="auto"
        centered
        destroyOnClose
        zIndex={1100}
      >
        <div className="staff-credentials-modal scm-doc-modal">
          <header className="scm-header">
            <button
              type="button"
              className="scm-close"
              aria-label="Close"
              onClick={closeForm}
            >
              <CloseOutlined />
            </button>
            <h2>
              {formStaff?.staffName ||
                selectedStaff?.name ||
                (editing ? 'Edit document' : 'Add document')}
            </h2>
          </header>

          <div className="scm-body">
            {formStaff || selectedStaff ? (
              <div className="scm-profile">
                <div className="scm-person">
                  <div className="scm-avatar" aria-hidden>
                    {(formStaff?.staffName || selectedStaff?.name || '')
                      .split(/\s+/)
                      .filter(Boolean)
                      .slice(0, 2)
                      .map((p) => p[0])
                      .join('')
                      .toUpperCase() || '?'}
                  </div>
                  <div>
                    <h3>{formStaff?.staffName || selectedStaff?.name}</h3>
                    <div className="scm-role">
                      <span>
                        {staffRolesLabel(formStaff) ||
                          (selectedStaff ? 'No roles' : '')}
                      </span>
                      {formStaff ? (
                        <button
                          type="button"
                          className="scm-btn"
                          onClick={() => openEditStaff(formStaff)}
                        >
                          <EditOutlined /> Roles
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
                {formStaff ? (
                  <div className="scm-summary">
                    <span className="scm-counter scm-valid">
                      <CheckCircleOutlined /> Valid {formStaff.counts.valid}
                    </span>
                    <span className="scm-counter scm-expiring">
                      <ClockCircleOutlined /> Expiring{' '}
                      {formStaff.counts.expiring_soon}
                    </span>
                    <span className="scm-counter scm-expired">
                      <ExclamationCircleOutlined /> Expired{' '}
                      {formStaff.counts.expired}
                    </span>
                    <span className="scm-counter scm-missing">
                      <WarningOutlined /> Missing {formStaff.counts.missing}
                    </span>
                    <span className="scm-counter scm-pending">
                      <ClockCircleOutlined /> Pending{' '}
                      {formStaff.counts.pending_verification}
                    </span>
                    {formStaff.counts.declined > 0 ? (
                      <span className="scm-counter scm-rejected">
                        <WarningOutlined /> Declined {formStaff.counts.declined}
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="scm-toolbar">
              <h3>
                <FileProtectOutlined /> Compliance Documents
              </h3>
              <span className="scm-doc-mode">
                {editing ? 'Edit document' : 'Add document'}
              </span>
            </div>

            <Form
              form={form}
              layout="vertical"
              requiredMark={false}
              className="scr-doc-form scm-doc-form"
            >
              <Form.Item name="staffId" hidden rules={[{ required: true }]}>
                <Input />
              </Form.Item>
              {!lockStaff ? (
                <Form.Item
                  name="staffId"
                  label="Staff name"
                  rules={[{ required: true, message: 'Select staff' }]}
                >
                  <StaffPersonnelSelect
                    allowCreate={false}
                    onPersonChange={(person) => {
                      setSelectedStaff(person);
                      if (!person) {
                        form.setFieldsValue({ roles: [] });
                        return;
                      }
                      const profile = staffList.find((s) => s.staffId === person.id);
                      const roles = staffRoleList(profile);
                      form.setFieldsValue({ roles });
                      void ensureStaffProfile(person, roles);
                    }}
                    fallbackLabel={selectedStaff?.name}
                  />
                </Form.Item>
              ) : null}
              <Row gutter={[12, 0]}>
                <Col span={24}>
                  <Form.Item name="roles" label="Roles">
                    <Select
                      mode="multiple"
                      allowClear
                      showSearch
                      optionFilterProp="label"
                      placeholder="Select compliance roles"
                      options={complianceRoleOptions}
                      notFoundContent="No roles yet — add one under Required by role"
                      getPopupContainer={() => document.body}
                      listHeight={320}
                    />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item
                    name="category"
                    label="Category"
                    rules={[{ required: true, message: 'Select a category' }]}
                  >
                    <Select
                      showSearch
                      optionFilterProp="label"
                      options={categories.map((c) => ({ value: c.id, label: c.name }))}
                      getPopupContainer={() => document.body}
                    />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item
                    name="status"
                    label="Status"
                    rules={[{ required: true, message: 'Select a status' }]}
                  >
                    <Select
                      options={Object.entries(STATUS_META).map(([value, meta]) => ({
                        value,
                        label: meta.label,
                      }))}
                      getPopupContainer={() => document.body}
                    />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item
                    name="details"
                    label="Details"
                    extra="Optional — only if needed (e.g. White Card under Certificates)"
                  >
                    <Input placeholder="Optional details" />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item name="issueDate" label="Issue date">
                    <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item name="expiryDate" label="Expiry date">
                    <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" />
                  </Form.Item>
                </Col>
                <Col span={24}>
                  <Form.Item label="Attachment" className="scr-doc-form-attach">
                    <div className="scr-attach-row">
                      <FileThumbnail
                        name={attachmentName}
                        url={attachmentUrl}
                        kind={attachmentKind}
                      />
                      <Upload
                        maxCount={1}
                        accept="image/*,.pdf,.doc,.docx"
                        showUploadList={false}
                        beforeUpload={(file) => {
                          void (async () => {
                            try {
                              const uploaded = await uploadCredentialFile(file);
                              setAttachmentUrl(uploaded.attachmentUrl);
                              setAttachmentName(uploaded.attachmentName);
                              setAttachmentKind(uploaded.attachmentKind);
                              form.setFieldsValue({
                                attachmentName: uploaded.attachmentName,
                              });
                              message.success(`Attached ${file.name}`);
                            } catch (e) {
                              message.error(
                                (e as Error)?.message || 'Could not attach file',
                              );
                            }
                          })();
                          return false;
                        }}
                      >
                        <button type="button" className="scm-btn">
                          <UploadOutlined /> {attachmentName ? 'Replace' : 'Attach'}
                        </button>
                      </Upload>
                      {attachmentName ? (
                        <span className="scr-thumb-caption">{attachmentName}</span>
                      ) : null}
                    </div>
                  </Form.Item>
                </Col>
                <Col span={24}>
                  <Form.Item
                    name="verified"
                    valuePropName="checked"
                    className="scr-doc-form-check"
                  >
                    <Checkbox
                      onChange={(e) => {
                        if (e.target.checked) {
                          const status = form.getFieldValue('status');
                          if (
                            status === 'pending_verification' ||
                            status === 'declined'
                          ) {
                            form.setFieldsValue({
                              status: 'valid',
                              verifiedAt: moment(),
                            });
                          }
                        }
                      }}
                    >
                      Verified
                    </Checkbox>
                  </Form.Item>
                </Col>
                <Form.Item
                  noStyle
                  shouldUpdate={(prev, next) =>
                    prev.verified !== next.verified || prev.status !== next.status
                  }
                >
                  {() => (
                    <>
                      {form.getFieldValue('verified') ? (
                        <>
                          <Col span={12}>
                            <Form.Item name="verifiedBy" label="Verified by">
                              <Input placeholder="Name of verifier" />
                            </Form.Item>
                          </Col>
                          <Col span={12}>
                            <Form.Item name="verifiedAt" label="Verified date">
                              <DatePicker
                                style={{ width: '100%' }}
                                format="DD/MM/YYYY"
                              />
                            </Form.Item>
                          </Col>
                        </>
                      ) : null}
                      <Col span={24}>
                        <Form.Item
                          name="verificationNotes"
                          label="Notes"
                          extra="If status is Declined, these notes are shown to the staff member on My credentials."
                        >
                          <Input.TextArea
                            rows={2}
                            placeholder={
                              form.getFieldValue('status') === 'declined'
                                ? 'Decline reason (required)'
                                : 'Optional notes'
                            }
                          />
                        </Form.Item>
                      </Col>
                    </>
                  )}
                </Form.Item>
              </Row>
            </Form>
          </div>

          <footer className="scm-footer">
            <button type="button" className="scm-btn" onClick={closeForm}>
              Close
            </button>
            <button
              type="button"
              className="scm-btn scm-btn-primary"
              onClick={() => {
                void handleSave();
              }}
            >
              Save
            </button>
          </footer>
        </div>
      </Modal>

      <Modal
        title="Document details"
        open={viewOpen}
        onCancel={() => {
          setViewOpen(false);
          setViewDoc(null);
        }}
        footer={
          viewDoc && !viewDoc.deletedAt
            ? [
                <button
                  key="close"
                  type="button"
                  className="scr-modal-secondary"
                  onClick={() => {
                    setViewOpen(false);
                    setViewDoc(null);
                  }}
                >
                  Close
                </button>,
                <button
                  key="edit"
                  type="button"
                  className="ast-primary"
                  onClick={() => viewDoc && openEdit(viewDoc)}
                >
                  <EditOutlined /> Edit
                </button>,
              ]
            : [
                <button
                  key="close"
                  type="button"
                  className="ast-primary"
                  onClick={() => {
                    setViewOpen(false);
                    setViewDoc(null);
                  }}
                >
                  Close
                </button>,
              ]
        }
        destroyOnClose
      >
        {viewDoc ? (
          <Descriptions column={1} size="small" bordered>
            <Descriptions.Item label="Staff">{staffNameById(viewDoc.staffId)}</Descriptions.Item>
            <Descriptions.Item label="Category">{categoryName(viewDoc.category)}</Descriptions.Item>
            <Descriptions.Item label="Details">{viewDoc.details || '—'}</Descriptions.Item>
            <Descriptions.Item label="Status">
              <Tag color={STATUS_META[viewDoc.status].color}>
                {STATUS_META[viewDoc.status].label}
              </Tag>
            </Descriptions.Item>
            <Descriptions.Item label="Issue date">{viewDoc.issueDate || '—'}</Descriptions.Item>
            <Descriptions.Item label="Expiry">{viewDoc.expiryDate || '—'}</Descriptions.Item>
            <Descriptions.Item label="File">
              <div className="scr-attach-row">
                <FileThumbnail
                  name={viewDoc.attachmentName}
                  url={viewDoc.attachmentUrl}
                  kind={viewDoc.attachmentKind}
                  size="lg"
                />
                {viewDoc.attachmentName ? (
                  <span className="scr-thumb-caption">{viewDoc.attachmentName}</span>
                ) : (
                  '—'
                )}
              </div>
            </Descriptions.Item>
            <Descriptions.Item label="Verified">{viewDoc.verified ? 'Yes' : 'No'}</Descriptions.Item>
            <Descriptions.Item label="Verified by">{viewDoc.verifiedBy || '—'}</Descriptions.Item>
            <Descriptions.Item label="Verified date">{viewDoc.verifiedAt || '—'}</Descriptions.Item>
            <Descriptions.Item label="Notes">{viewDoc.verificationNotes || '—'}</Descriptions.Item>
          </Descriptions>
        ) : null}
      </Modal>

      <Modal
        className="scm-modal-shell"
        open={addStaffOpen}
        onCancel={closeAddStaff}
        footer={null}
        closable={false}
        width="auto"
        centered
        destroyOnClose
        zIndex={1200}
      >
        <div className="staff-credentials-modal scm-doc-modal scm-staff-modal">
          <header className="scm-header">
            <button
              type="button"
              className="scm-close"
              aria-label="Close"
              onClick={closeAddStaff}
            >
              <CloseOutlined />
            </button>
            <h2>
              {addStaffPerson?.name ||
                (staffModalMode === 'edit' ? 'Edit staff' : 'Add to register')}
            </h2>
          </header>

          <div className="scm-body">
            {addStaffPerson ? (
              <div className="scm-profile">
                <div className="scm-person">
                  <div className="scm-avatar" aria-hidden>
                    {addStaffPerson.name
                      .split(/\s+/)
                      .filter(Boolean)
                      .slice(0, 2)
                      .map((p) => p[0])
                      .join('')
                      .toUpperCase() || '?'}
                  </div>
                  <div>
                    <h3>{addStaffPerson.name}</h3>
                    <div className="scm-role">
                      <span>
                        {staffRolesLabel(addStaffRegister) ||
                          (staffModalMode === 'edit' ? 'No roles' : 'Directory staff')}
                      </span>
                    </div>
                  </div>
                </div>
                {addStaffRegister ? (
                  <div className="scm-summary">
                    <span className="scm-counter scm-valid">
                      <CheckCircleOutlined /> Valid {addStaffRegister.counts.valid}
                    </span>
                    <span className="scm-counter scm-expiring">
                      <ClockCircleOutlined /> Expiring{' '}
                      {addStaffRegister.counts.expiring_soon}
                    </span>
                    <span className="scm-counter scm-expired">
                      <ExclamationCircleOutlined /> Expired{' '}
                      {addStaffRegister.counts.expired}
                    </span>
                    <span className="scm-counter scm-missing">
                      <WarningOutlined /> Missing {addStaffRegister.counts.missing}
                    </span>
                    <span className="scm-counter scm-pending">
                      <ClockCircleOutlined /> Pending{' '}
                      {addStaffRegister.counts.pending_verification}
                    </span>
                    {addStaffRegister.counts.declined > 0 ? (
                      <span className="scm-counter scm-rejected">
                        <WarningOutlined /> Declined{' '}
                        {addStaffRegister.counts.declined}
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="scm-toolbar">
              <h3>
                <TeamOutlined />{' '}
                {staffModalMode === 'edit' ? 'Staff details' : 'Register staff'}
              </h3>
            </div>

            <p className="scr-req-intro">
              {staffModalMode === 'add' ? (
                <>
                  Select an existing staff member from Directory. To create a
                  login account, use{' '}
                  <strong>Directory → Staff → New Staff</strong>.
                </>
              ) : (
                <>
                  Set compliance roles for this staff member. Roles are managed
                  under <strong>Required by role</strong>. Required docs are the
                  union of all selected roles.
                </>
              )}
            </p>

            <Form
              form={addStaffForm}
              layout="vertical"
              requiredMark={false}
              className="scr-doc-form scm-doc-form"
            >
              <Form.Item
                name="staffId"
                label="Staff name"
                rules={[{ required: true, message: 'Select staff' }]}
              >
                <StaffPersonnelSelect
                  allowCreate={false}
                  disabled={staffModalMode === 'edit'}
                  excludeIds={
                    staffModalMode === 'add'
                      ? staffList.map((s) => s.staffId)
                      : undefined
                  }
                  onPersonChange={setAddStaffPerson}
                  fallbackLabel={addStaffPerson?.name}
                />
              </Form.Item>
              <Form.Item
                name="roles"
                label="Roles"
                extra={
                  complianceRoleOptions.length
                    ? 'Compliance roles for My credentials checklist.'
                    : 'No roles yet — add one under Required by role first.'
                }
              >
                <Select
                  mode="multiple"
                  allowClear
                  showSearch
                  optionFilterProp="label"
                  placeholder="Select compliance roles"
                  options={complianceRoleOptions}
                  notFoundContent="No roles yet — add one under Required by role"
                  getPopupContainer={() => document.body}
                  listHeight={320}
                />
              </Form.Item>
            </Form>
          </div>

          <footer className="scm-footer">
            <button type="button" className="scm-btn" onClick={closeAddStaff}>
              Close
            </button>
            <button
              type="button"
              className="scm-btn scm-btn-primary"
              disabled={addStaffSaving}
              onClick={() => {
                void handleAddStaff();
              }}
            >
              {staffModalMode === 'edit' ? 'Save' : 'Add'}
            </button>
          </footer>
        </div>
      </Modal>

      <Modal
        className="scr-doc-modal scr-role-modal"
        title={editingRole ? 'Edit role' : 'Add role'}
        open={roleModalOpen}
        onCancel={closeRoleModal}
        onOk={() => {
          void handleSaveRole();
        }}
        okText="Save"
        confirmLoading={roleSaving}
        width={520}
        centered
        destroyOnClose
      >
        <Form form={roleForm} layout="vertical" requiredMark={false} className="scr-doc-form">
          <Form.Item
            name="role"
            label="Role name"
            rules={[{ required: true, message: 'Enter a role name' }]}
          >
            <Input placeholder="e.g. Cleaner, Driver, Supervisor" maxLength={80} />
          </Form.Item>
          <Form.Item name="categoryIds" label="Required categories">
            <Select
              mode="multiple"
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder="Select credential categories"
              options={categories.map((c) => ({ value: c.id, label: c.name }))}
              getPopupContainer={() => document.body}
              listHeight={320}
            />
          </Form.Item>
          <Form.Item
            name="enforced"
            label="Required for staff"
            valuePropName="checked"
            extra="When on, staff with this role see these categories on My credentials."
          >
            <Switch className="scr-required-switch" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        className="scr-doc-modal"
        title={editingCategory ? 'Edit category' : 'Add category'}
        open={categoryModalOpen}
        onCancel={closeCategoryModal}
        onOk={() => {
          void handleSaveCategory();
        }}
        okText="Save"
        width={520}
        centered
        destroyOnClose
      >
        <Form form={categoryForm} layout="vertical" requiredMark={false} className="scr-doc-form">
          <Form.Item
            name="name"
            label="Category name"
            rules={[{ required: true, message: 'Enter a category name' }]}
          >
            <Input placeholder="e.g. Fire Safety Certificate" maxLength={120} />
          </Form.Item>
          <Form.Item name="documents" label="Description">
            <Input.TextArea
              rows={3}
              placeholder="What documents belong in this category"
              maxLength={400}
            />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        className="scr-doc-modal"
        title="Decline document"
        open={!!declineDoc}
        onCancel={() => {
          setDeclineDoc(null);
          setDeclineNotes('');
        }}
        onOk={() => {
          void submitDecline();
        }}
        okText="Decline"
        okButtonProps={{ danger: true, loading: declineSaving }}
        width={480}
        centered
        destroyOnClose
      >
        {declineDoc ? (
          <div className="scr-doc-form">
            <p className="scr-req-intro" style={{ marginBottom: 12 }}>
              {staffNameById(declineDoc.staffId)} — {docLabel(declineDoc)}
            </p>
            <Form.Item
              label="Decline reason"
              required
              extra="Staff will see this note on My credentials."
            >
              <Input.TextArea
                rows={4}
                value={declineNotes}
                onChange={(e) => setDeclineNotes(e.target.value)}
                placeholder="e.g. Photo is unclear — please re-upload"
                maxLength={500}
              />
            </Form.Item>
          </div>
        ) : null}
      </Modal>
    </Layout>
  );
};

export default StaffCredentials;
