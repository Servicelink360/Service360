import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  DeleteOutlined,
  DownloadOutlined,
  EditOutlined,
  ExclamationCircleOutlined,
  EyeOutlined,
  FileProtectOutlined,
  IdcardOutlined,
  PlusOutlined,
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
  Drawer,
  Form,
  Input,
  Modal,
  Popconfirm,
  Row,
  Select,
  Switch,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Upload,
  message,
} from 'antd';
import moment from 'moment';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useIntl } from 'react-intl';
import '../assets/asset-register.css';
import {
  apiCreateCategory,
  apiCreateDoc,
  apiDeleteCategory,
  apiHardDeleteDoc,
  apiQuickDeclineDoc,
  apiQuickVerifyDoc,
  apiRestoreDoc,
  apiRemoveStaff,
  apiSaveRoles,
  apiSendCredentialReminders,
  apiSoftDeleteDoc,
  apiSyncDirectoryStaff,
  apiUpdateCategory,
  apiUpdateDoc,
  apiUpsertStaff,
} from './credentialsApi';
import { useCredentialsStore } from './credentialsStore';
import FileThumbnail from './FileThumbnail';
import StaffPersonnelSelect, { StaffPersonOption } from './StaffPersonnelSelect';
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
  assertCredentialFile,
  attachmentKindFromName,
  readFileAsDataUrl,
  slugifyCategoryId,
  sortDate,
  summarizeStaffCompliance,
  statusFromExpiry,
} from './types';

type CategoryFormValues = {
  name: string;
  documents: string;
};

type AddStaffFormValues = {
  staffId: number;
  role?: string;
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
        const roleReq = roleRequirements.find((r) => r.role === profile.role);
        const requiredIds =
          roleReq && roleReq.enforced !== false ? roleReq.categoryIds || [] : [];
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
        String(row.role || '')
          .toLowerCase()
          .includes(q)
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

  const detailStaff = useMemo(
    () => staffRegister.find((s) => s.staffId === detailStaffId) || null,
    [staffRegister, detailStaffId],
  );

  const ensureStaffProfile = async (
    person: StaffPersonOption,
    role?: string | null,
  ) => {
    const payload: {
      staffId: number;
      staffName: string;
      role?: string;
    } = {
      staffId: person.id,
      staffName: person.name,
    };
    // Include role key whenever caller passes a string (incl. '') so clears persist
    if (role !== undefined && role !== null) {
      payload.role = String(role).trim();
    }
    const res = await apiUpsertStaff(payload);
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not save staff on register');
      return false;
    }
    await reload();
    return true;
  };

  const openStaffDetail = (staffId: number) => setDetailStaffId(staffId);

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
    addStaffForm.resetFields();
    addStaffForm.setFieldsValue({ staffId: undefined, role: undefined } as any);
    setAddStaffOpen(true);
  };

  const openEditStaff = (row: StaffProfile) => {
    setStaffModalMode('edit');
    setAddStaffPerson({ id: row.staffId, name: row.staffName });
    addStaffForm.setFieldsValue({
      staffId: row.staffId,
      role: row.role || undefined,
    });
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
          role: profile?.role || undefined,
        });
      } else if (staffModalMode === 'add') {
        addStaffForm.setFieldsValue({ staffId: undefined, role: undefined } as any);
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
        return Promise.reject(new Error('staff'));
      }
      if (
        staffModalMode === 'add' &&
        staffList.some((s) => s.staffId === values.staffId)
      ) {
        message.warning('This staff member is already in the register');
        return Promise.reject(new Error('duplicate'));
      }
      // Always send role (including empty) so clear/edit persists
      const role = String(values.role || '').trim();
      setAddStaffSaving(true);
      const ok = await ensureStaffProfile(
        { id: values.staffId, name },
        role,
      );
      if (!ok) {
        setAddStaffSaving(false);
        return Promise.reject(new Error('save'));
      }
      message.success(
        staffModalMode === 'edit' ? 'Staff updated' : 'Staff added to register',
      );
      closeAddStaff();
      setRegisterListTab('active');
      setDetailStaffId(values.staffId);
    } catch (e) {
      setAddStaffSaving(false);
      return Promise.reject(e);
    }
  };

  const openAddForStaff = (staff?: StaffRegisterRow | null) => {
    setEditing(null);
    if (staff) {
      setSelectedStaff({ id: staff.staffId, name: staff.staffName });
      setLockStaff(true);
      form.setFieldsValue({
        staffId: staff.staffId,
        role: staff.role || undefined,
        category: categories[0]?.id || undefined,
        details: '',
        status: 'pending_verification',
        issueDate: null,
        expiryDate: null,
        verified: false,
        verifiedBy: '',
        verifiedAt: null,
        verificationNotes: '',
      } as any);
    } else {
      setSelectedStaff(null);
      setLockStaff(false);
      form.setFieldsValue({
        staffId: undefined,
        role: undefined,
        category: categories[0]?.id || undefined,
        details: '',
        status: 'pending_verification',
        issueDate: null,
        expiryDate: null,
        verified: false,
        verifiedBy: '',
        verifiedAt: null,
        verificationNotes: '',
      } as any);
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
    const profile = staffList.find((s) => s.staffId === doc.staffId);
    setSelectedStaff({ id: doc.staffId, name });
    setLockStaff(true);
    setAttachmentName(doc.attachmentName);
    setAttachmentUrl(doc.attachmentUrl);
    setAttachmentKind(doc.attachmentKind || attachmentKindFromName(doc.attachmentName));
    form.setFieldsValue({
      staffId: doc.staffId,
      role: profile?.role || undefined,
      category: doc.category,
      details: doc.details || '',
      status: doc.status,
      issueDate: doc.issueDate ? moment(doc.issueDate, 'YYYY-MM-DD') : null,
      expiryDate: doc.expiryDate ? moment(doc.expiryDate, 'YYYY-MM-DD') : null,
      attachmentName: doc.attachmentName,
      verified: Boolean(doc.verified),
      verifiedBy: doc.verifiedBy || '',
      verifiedAt: doc.verifiedAt ? moment(doc.verifiedAt, 'YYYY-MM-DD') : null,
      verificationNotes: doc.verificationNotes || '',
    });
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditing(null);
    setSelectedStaff(null);
    setLockStaff(false);
    setAttachmentName(undefined);
    setAttachmentUrl(undefined);
    setAttachmentKind(undefined);
    form.resetFields();
  };

  const handleSave = async () => {
    try {
      const values = await form.validateFields();
      const staffName =
        selectedStaff?.name?.trim() ||
        (editing ? staffNameById(editing.staffId) : '');
      if (!values.staffId || !staffName) {
        message.warning('Select staff from Directory');
        return Promise.reject(new Error('staff'));
      }
      const notes = String(values.verificationNotes || '').trim();
      if (values.status === 'declined' && !notes) {
        message.warning('Add a decline reason in Notes — staff will see it');
        return Promise.reject(new Error('notes'));
      }
      const role = String(values.role || '').trim();
      const ok = await ensureStaffProfile(
        { id: values.staffId, name: staffName },
        role,
      );
      if (!ok) return Promise.reject(new Error('staff-save'));
      const isDeclined = values.status === 'declined';
      const payload: Record<string, unknown> = {
        staffId: values.staffId,
        category: values.category,
        details: String(values.details || '').trim() || undefined,
        status: values.status,
        issueDate: values.issueDate ? values.issueDate.format('YYYY-MM-DD') : undefined,
        expiryDate: values.expiryDate ? values.expiryDate.format('YYYY-MM-DD') : undefined,
        attachmentName: attachmentName || values.attachmentName || undefined,
        attachmentUrl: attachmentUrl || undefined,
        attachmentKind:
          attachmentKind || attachmentKindFromName(attachmentName || values.attachmentName),
        verified: isDeclined ? false : Boolean(values.verified),
        verifiedBy:
          !isDeclined && values.verified
            ? String(values.verifiedBy || '').trim() || undefined
            : undefined,
        verifiedAt:
          !isDeclined && values.verified && values.verifiedAt
            ? values.verifiedAt.format('YYYY-MM-DD')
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
        return Promise.reject(new Error('doc-save'));
      }
      await reload();
      message.success(editing ? 'Document updated' : 'Document added');
      setDetailStaffId(values.staffId);
      closeForm();
      setTab('register');
      setRegisterListTab('active');
    } catch (e) {
      return Promise.reject(e);
    }
  };

  const openAddCategory = () => {
    setEditingCategory(null);
    categoryForm.setFieldsValue({ name: '', documents: '' });
    setCategoryModalOpen(true);
  };

  const openEditCategory = (row: CategoryDef) => {
    setEditingCategory(row);
    categoryForm.setFieldsValue({ name: row.name, documents: row.documents });
    setCategoryModalOpen(true);
  };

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
    // Persist staff role renames that were applied locally in the draft flow
    for (const s of staffList) {
      if (!s.role) continue;
      await apiUpsertStaff({
        staffId: s.staffId,
        staffName: s.staffName,
        role: s.role,
      });
    }
    await reload();
    setRequirementsDirty(false);
    message.success('Required credentials by role saved');
  };

  const openAddRole = () => {
    setEditingRole(null);
    roleForm.setFieldsValue({ role: '', categoryIds: [], enforced: true });
    setRoleModalOpen(true);
  };

  const openEditRole = (role: string) => {
    const row = draftRoleRequirements.find((r) => r.role === role);
    setEditingRole(role);
    roleForm.setFieldsValue({
      role,
      categoryIds: row ? [...row.categoryIds] : [],
      enforced: row ? row.enforced !== false : true,
    });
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
        return Promise.reject(new Error('validation'));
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
        return Promise.reject(new Error('duplicate'));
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
        return Promise.reject(new Error('save'));
      }

      if (editingRole && editingRole !== name) {
        const renamed = staffList.filter((s) => s.role === editingRole);
        for (const s of renamed) {
          await apiUpsertStaff({
            staffId: s.staffId,
            staffName: s.staffName,
            role: name,
          });
        }
      }

      await reload();
      setDraftRoleRequirements(
        nextDraft.map((r) => ({ ...r, categoryIds: [...r.categoryIds] })),
      );
      setRequirementsDirty(false);
      message.success(editingRole ? 'Role updated' : 'Role added');
      closeRoleModal();
    } catch (e) {
      setRoleSaving(false);
      return Promise.reject(e);
    }
  };

  const removeRole = (role: string) => {
    const inUse = staffList.some((s) => s.role === role);
    if (inUse) {
      message.error('Cannot remove — role is assigned to staff on the register');
      return;
    }
    setDraftRoleRequirements((prev) => prev.filter((r) => r.role !== role));
    setRequirementsDirty(true);
    message.success('Role removed');
  };

  const moveToDeleted = async (doc: CredentialDoc) => {
    const res = await apiSoftDeleteDoc(doc.id);
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not move document');
      return;
    }
    await reload();
    message.success('Document moved to Deleted');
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
          Role: s.role || '',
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
      title: 'Role',
      dataIndex: 'role',
      key: 'role',
      width: 160,
      sorter: (a: StaffRegisterRow, b: StaffRegisterRow) =>
        String(a.role || '').localeCompare(String(b.role || ''), undefined, {
          sensitivity: 'base',
        }),
      render: (v?: string) => v || '—',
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
          <Tooltip title="View documents">
            <button
              type="button"
              className="btnEdit"
              aria-label="View"
              onClick={() => openStaffDetail(row.staffId)}
            >
              <EyeOutlined />
            </button>
          </Tooltip>
          <Tooltip title={row.docs?.length ? 'Edit document' : 'Add document'}>
            <button
              type="button"
              className="btnEdit"
              aria-label={row.docs?.length ? 'Edit document' : 'Add document'}
              onClick={() => {
                if (row.docs?.length) {
                  openEdit(row.docs[0]);
                } else {
                  openAddForStaff(row);
                }
              }}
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
              <Popconfirm
                title="Decline this document?"
                okText="Decline"
                onConfirm={async () => {
                  const notes = window.prompt('Decline reason (shown to staff)') || '';
                  if (!notes.trim()) {
                    message.warning('Decline reason is required');
                    return;
                  }
                  const res = await apiQuickDeclineDoc(row.id, notes.trim());
                  if (res?.code !== 1) {
                    message.error(res?.message || 'Decline failed');
                    return;
                  }
                  await reload();
                  message.success('Document declined');
                }}
              >
                <button type="button" className="btnDelete" aria-label="Decline">
                  <WarningOutlined />
                </button>
              </Popconfirm>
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
              title="Move this document to Deleted?"
              okText="Move to Deleted"
              onConfirm={() => moveToDeleted(row)}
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
        <header className="ast-heading">
          <div className="ast-heading-main">
            <span className="ast-emblem" aria-hidden>
              <IdcardOutlined />
            </span>
            <div>
              <h1>Staff Credentials & Compliance</h1>
              <p>
                {intl.formatMessage({ id: 'staffCredentials.subtitle' })}
                {storeLoading ? ' Loading…' : ''}
              </p>
            </div>
          </div>
          <div className="scr-heading-actions">
            <button type="button" className="scr-secondary-btn" onClick={() => void reload()}>
              Refresh
            </button>
            <button
              type="button"
              className="scr-secondary-btn"
              onClick={async () => {
                try {
                  const res = await apiSyncDirectoryStaff();
                  if (res?.code !== 1) {
                    message.error(res?.message || 'Sync failed');
                    return;
                  }
                  // Apply staff list from sync response immediately, then full reload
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
                  message.success(
                    res.message ||
                      (added
                        ? `Added ${added} staff from Directory`
                        : 'Register already includes Directory staff'),
                  );
                } catch {
                  message.error('Sync failed');
                }
              }}
            >
              <TeamOutlined /> Sync Directory staff
            </button>
            <button
              type="button"
              className="scr-secondary-btn"
              onClick={async () => {
                const res = await apiSendCredentialReminders();
                if (res?.code !== 1) {
                  message.error(res?.message || 'Reminders failed');
                  return;
                }
                message.success(res.message || 'Reminders sent');
              }}
            >
              Send reminders
            </button>
            <button type="button" className="scr-secondary-btn" onClick={exportRegister}>
              <DownloadOutlined /> Export
            </button>
          </div>
        </header>

        {reminderItems.length > 0 ? (
          <Alert
            className="scr-reminder"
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
        ) : null}

        <section className="ast-metrics scr-metrics scr-metrics--7" aria-label="Credentials summary">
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
              {!isDeletedTab ? (
                <div className="ast-tools">
                  <button type="button" className="ast-primary" onClick={openAddStaff}>
                    <PlusOutlined /> Add to register
                  </button>
                </div>
              ) : null}
            </div>
            <div className="ast-tools scr-tools" style={{ marginBottom: 12 }}>
              <Input
                allowClear
                prefix={<SearchOutlined />}
                placeholder={isDeletedTab ? 'Search staff or document' : 'Search staff or role'}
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
                </>
              ) : null}
            </div>

            <Tabs
              activeKey={registerListTab}
              onChange={(key) => setRegisterListTab(key as 'active' | 'deleted')}
              style={{ marginBottom: 8 }}
              items={[
                { key: 'active', label: 'Staff' },
                { key: 'deleted', label: `Deleted (${deletedDocs.length})` },
              ]}
            />

            <div className="ast-scroll ast-register-table-panel">
              {isDeletedTab ? (
                <Table
                  rowKey="id"
                  columns={deletedColumns}
                  dataSource={filteredDeletedDocs}
                  pagination={{ pageSize: 20, hideOnSinglePage: true }}
                  locale={{ emptyText: 'No deleted documents.' }}
                />
              ) : (
                <Table
                  rowKey="staffId"
                  columns={staffColumns}
                  dataSource={filteredStaff}
                  pagination={{ pageSize: 20, hideOnSinglePage: true }}
                  locale={{ emptyText: 'No staff in the credentials register yet.' }}
                  onRow={(row) => ({
                    onDoubleClick: () => openStaffDetail(row.staffId),
                  })}
                />
              )}
            </div>
          </section>
        ) : tab === 'categories' ? (
          <section className="ast-panel">
            <div className="ast-toolbar">
              <h2>Internal categories</h2>
              <div className="ast-tools">
                <button type="button" className="ast-primary" onClick={openAddCategory}>
                  <PlusOutlined /> Add category
                </button>
              </div>
            </div>
            <div className="ast-scroll ast-register-table-panel">
              <Table
                rowKey="id"
                pagination={false}
                dataSource={categories}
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
                    title: 'Created',
                    dataIndex: 'createdAt',
                    key: 'createdAt',
                    width: 160,
                    sorter: (a: CategoryDef, b: CategoryDef) =>
                      sortDate(a.createdAt, b.createdAt),
                    render: (v?: string) => (v ? formatAuDateTime(v) : '—'),
                  },
                  {
                    title: 'Updated',
                    dataIndex: 'updatedAt',
                    key: 'updatedAt',
                    width: 160,
                    sorter: (a: CategoryDef, b: CategoryDef) =>
                      sortDate(a.updatedAt, b.updatedAt),
                    render: (v?: string) => (v ? formatAuDateTime(v) : '—'),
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
            <div className="ast-scroll ast-register-table-panel">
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
          </section>
        )}
      </div>

      <Drawer
        title={detailStaff ? detailStaff.staffName : 'Staff credentials'}
        placement="right"
        width={920}
        open={detailStaffId != null}
        onClose={() => setDetailStaffId(null)}
        destroyOnClose
      >
        {detailStaff ? (
          <div className="scr-detail">
            <div className="scr-detail-head">
              <div>
                <div className="scr-detail-role">
                  {detailStaff.role || '—'}
                  <button
                    type="button"
                    className="scr-secondary-btn scr-secondary-btn--sm"
                    style={{ marginLeft: 8 }}
                    onClick={() => openEditStaff(detailStaff)}
                  >
                    <EditOutlined /> Role
                  </button>
                </div>
                <Tag color={OVERALL_META[detailStaff.overall].color}>
                  {OVERALL_META[detailStaff.overall].label}
                </Tag>
              </div>
              <div className="scr-detail-head-right">
                <div className="scr-summary-chips">
                  <Tag color="green">Valid {detailStaff.counts.valid}</Tag>
                  <Tag color="orange">Expiring {detailStaff.counts.expiring_soon}</Tag>
                  <Tag color="red">Expired {detailStaff.counts.expired}</Tag>
                  <Tag>Missing {detailStaff.counts.missing}</Tag>
                  <Tag color="blue">Pending {detailStaff.counts.pending_verification}</Tag>
                  {detailStaff.counts.declined > 0 ? (
                    <Tag color="red">Declined {detailStaff.counts.declined}</Tag>
                  ) : null}
                </div>
                <button
                  type="button"
                  className="ast-primary"
                  onClick={() => openAddForStaff(detailStaff)}
                >
                  <PlusOutlined /> Add document
                </button>
              </div>
            </div>

            {detailStaff.role
              ? (() => {
                  const roleReq = roleRequirements.find((r) => r.role === detailStaff.role);
                  if (!roleReq || roleReq.enforced === false) {
                    return roleReq ? (
                      <Alert
                        type="info"
                        showIcon
                        className="scr-reminder"
                        message="Role set to Not required for staff"
                        description="Staff will not see a required checklist on My credentials for this role."
                      />
                    ) : null;
                  }
                  const req = roleReq.categoryIds || [];
                  const held = new Set(detailStaff.docs.map((d) => d.category));
                  const gaps = req.filter((id) => !held.has(id));
                  return gaps.length ? (
                    <Alert
                      type="info"
                      showIcon
                      className="scr-reminder"
                      message="Missing required categories for role"
                      description={gaps.map((id) => categoryName(id)).join(', ')}
                    />
                  ) : null;
                })()
              : null}

            <Table
              rowKey="id"
              columns={docColumns()}
              dataSource={detailStaff.docs}
              pagination={false}
              locale={{ emptyText: 'No documents yet for this staff member.' }}
            />
          </div>
        ) : null}
      </Drawer>

      <Modal
        className="scr-doc-modal scr-role-modal"
        title={editing ? 'Edit document' : 'Add document'}
        open={formOpen}
        onCancel={closeForm}
        onOk={handleSave}
        okText="Save"
        width={720}
        centered
        destroyOnClose
      >
        <Form form={form} layout="vertical" requiredMark={false} className="scr-doc-form">
          <Row gutter={[12, 0]}>
            <Col span={12}>
              <Form.Item
                name="staffId"
                label="Staff name"
                rules={[{ required: true, message: 'Select staff' }]}
              >
                <StaffPersonnelSelect
                  disabled={lockStaff}
                  allowCreate={false}
                  onPersonChange={(person) => {
                    setSelectedStaff(person);
                    if (!person) {
                      form.setFieldsValue({ role: undefined });
                      return;
                    }
                    const profile = staffList.find((s) => s.staffId === person.id);
                    form.setFieldsValue({ role: profile?.role || undefined });
                    void ensureStaffProfile(person, profile?.role || '');
                  }}
                  fallbackLabel={
                    selectedStaff?.name ||
                    (editing ? staffNameById(editing.staffId) : undefined)
                  }
                />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item
                name="role"
                label="Role"
                extra="Staff compliance role (Required by role)."
              >
                <Select
                  allowClear
                  showSearch
                  optionFilterProp="label"
                  placeholder="Select compliance role"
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
                      const err = assertCredentialFile(file);
                      if (err) {
                        message.error(err);
                        return false;
                      }
                      const kind = attachmentKindFromName(file.name, file.type);
                      void (async () => {
                        try {
                          setAttachmentUrl(await readFileAsDataUrl(file));
                          setAttachmentName(file.name);
                          setAttachmentKind(kind);
                          form.setFieldsValue({ attachmentName: file.name });
                          message.success(`Attached ${file.name}`);
                        } catch {
                          message.error('Could not read file');
                        }
                      })();
                      return false;
                    }}
                  >
                    <button type="button" className="scr-secondary-btn scr-secondary-btn--sm">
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
              <Form.Item name="verified" valuePropName="checked" className="scr-doc-form-check">
                <Checkbox>Verified</Checkbox>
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
                          <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" />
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
        className="scr-doc-modal scr-role-modal"
        title={staffModalMode === 'edit' ? 'Edit staff' : 'Add to register'}
        open={addStaffOpen}
        onCancel={closeAddStaff}
        onOk={handleAddStaff}
        okText={staffModalMode === 'edit' ? 'Save' : 'Add'}
        confirmLoading={addStaffSaving}
        width={480}
        centered
        destroyOnClose
      >
        <Form form={addStaffForm} layout="vertical" requiredMark={false} className="scr-doc-form">
          {staffModalMode === 'add' ? (
            <p className="scr-req-intro" style={{ marginBottom: 12 }}>
              Select an existing staff member from Directory. To create a login account, use{' '}
              <strong>Directory → Staff → New Staff</strong>.
            </p>
          ) : (
            <p className="scr-req-intro" style={{ marginBottom: 12 }}>
              Set the compliance role for this staff member. Roles are managed under{' '}
              <strong>Required by role</strong>.
            </p>
          )}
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
            name="role"
            label="Role"
            extra={
              complianceRoleOptions.length
                ? 'Compliance role for My credentials checklist.'
                : 'No roles yet — add one under Required by role first.'
            }
          >
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder="Select compliance role"
              options={complianceRoleOptions}
              notFoundContent="No roles yet — add one under Required by role"
              getPopupContainer={() => document.body}
              listHeight={320}
            />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        className="scr-doc-modal scr-role-modal"
        title={editingRole ? 'Edit role' : 'Add role'}
        open={roleModalOpen}
        onCancel={closeRoleModal}
        onOk={handleSaveRole}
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
        onOk={handleSaveCategory}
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
    </Layout>
  );
};

export default StaffCredentials;
