import Layout from '@app/components/layout/Layout';
import {
  DeleteOutlined,
  PrinterOutlined,
  ReloadOutlined,
  UndoOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { Button, DatePicker, Form, Input, InputNumber, Modal, Popconfirm, Select, Space, Switch, Table, Tabs, Upload, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import moment from 'moment';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useHistory } from 'react-router-dom';
import endPoint from '../../constants/endPoint';
import serviceType from '../../constants/serviceType';
import { callAPIAsync, callAPIUploadAsync } from '../../library/helpers/api';
import '../assets/asset-register.css';
import {
  IconBadgeCheck,
  IconCalendar,
  IconCalendarClock,
  IconCheckCircle,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconClipboardList,
  IconClock,
  IconDownload,
  IconEye,
  IconFileText,
  IconFilter,
  IconHardHatCrew,
  IconHourglass,
  IconMapPin,
  IconTrash,
  IconPencil,
  IconPlus,
  IconSearch,
  IconUser,
  IconUsers,
} from './toolboxIcons';
import { ProfessorBookIcon } from './ProfessorBookIcon';
import { ToolboxTopic } from './ToolboxTopic';
import { toolboxImageFor } from './toolboxMedia';
import './toolbox-admin.css';
import './toolboxBrief.css';

type Talk = {
  id: number;
  code?: string;
  title: string;
  brief: string;
  points: string[];
  durationMins: number;
  imageUrl?: string | null;
  status?: number;
  signedAt?: string | null;
  signatureName?: string;
  signoffId?: number | null;
  signoffCount?: number;
  minutes?: string;
};

type PrintedPerson = {
  staffId: number;
  name: string;
  signature: string;
  completedAt: moment.Moment | null;
};

type PrintedForm = {
  kind: 'group' | 'single';
  id: number;
  talkTitle: string;
  siteName: string;
  sessionDate: moment.Moment | null;
  ledBy: string;
  minutes: string;
  notes: string;
  people: PrintedPerson[];
};

type SessionRow = {
  id: number;
  talkTitle: string;
  siteName: string;
  deliveredAt: string;
  deliveredByName: string;
  present: number;
  acknowledged: number;
  notes: string;
  assignedNames?: string;
};

function readProfile() {
  try {
    const raw = localStorage.getItem('profile');
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function readProfileType() {
  return +readProfile().type || 0;
}

function readProfileName() {
  const profile = readProfile();
  return profile.fullName || profile.full_name || '';
}

function formatWhen(value?: string | null) {
  if (!value) return '';
  const m = moment(value);
  return m.isValid() ? m.format('YYYY-MM-DD') : '';
}

function TalkBrief({
  talk,
  showTitle = true,
  showDiscussion = false,
}: {
  talk: Talk;
  showTitle?: boolean;
  showDiscussion?: boolean;
}) {
  const image = toolboxImageFor(talk);
  const lines = String(talk.brief || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  const sections: { heading?: string; paragraphs: string[] }[] = [];
  let lead: string | null = null;

  for (const line of lines) {
    const heading = line.length < 72 && !/[.?!]$/.test(line);
    if (heading) {
      sections.push({ heading: line, paragraphs: [] });
      continue;
    }
    if (!lead && sections.length === 0) {
      lead = line;
      continue;
    }
    if (!sections.length) {
      sections.push({ paragraphs: [line] });
    } else {
      sections[sections.length - 1].paragraphs.push(line);
    }
  }

  return (
    <div className="toolbox-brief">
      {image ? (
        <div className="toolbox-brief__hero">
          <img src={image} alt="" />
          {showTitle ? <span className="toolbox-brief__hero-label">{talk.title}</span> : null}
        </div>
      ) : null}
      {showTitle ? (
        <>
          <h3 className="toolbox-brief__title">{talk.title}</h3>
          {talk.durationMins ? (
            <p className="toolbox-brief__meta">{talk.durationMins} minute talk</p>
          ) : null}
        </>
      ) : null}
      {lead ? <p className="toolbox-brief__lead">{lead}</p> : null}
      {sections.map((section, index) => (
        <div key={`${section.heading || 'body'}-${index}`} className="toolbox-brief__section">
          {section.heading ? <h4>{section.heading}</h4> : null}
          {section.paragraphs.map((paragraph, pIndex) => (
            <p key={`${index}-${pIndex}`}>{paragraph}</p>
          ))}
        </div>
      ))}
      {showDiscussion && talk.points?.length ? (
        <div className="toolbox-brief__discussion">
          <h4>Discussion with the crew</h4>
          <ol>
            {talk.points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ol>
        </div>
      ) : null}
    </div>
  );
}

const ToolboxPage: React.FC = () => {
  const history = useHistory();
  const isAdmin = readProfileType() === 3;
  const [talks, setTalks] = useState<Talk[]>([]);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [singleSessions, setSingleSessions] = useState<any[]>([]);
  const [deletedRows, setDeletedRows] = useState<any[]>([]);
  const [deletedTalks, setDeletedTalks] = useState<Talk[]>([]);
  const [mine, setMine] = useState<any[]>([]);
  const [printedForm, setPrintedForm] = useState<PrintedForm | null>(null);
  const [savingForm, setSavingForm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [pageSize, setPageSize] = useState(20);
  const [section, setSection] = useState(isAdmin ? 'schedule' : 'talks');
  const [listTab, setListTab] = useState<'active' | 'deleted'>('active');
  const [scheduleQuery, setScheduleQuery] = useState('');
  const [scheduleSite, setScheduleSite] = useState('all');
  const [scheduleStatus, setScheduleStatus] = useState('all');
  const [scheduleDay, setScheduleDay] = useState(() => moment());
  /** When false, table lists all scheduled talks; calendar click turns day filter on. */
  const [scheduleDayFilter, setScheduleDayFilter] = useState(false);
  const [showCalendar, setShowCalendar] = useState(true);
  const [calendarMonth, setCalendarMonth] = useState(() => moment().startOf('month'));
  const [openTalk, setOpenTalk] = useState<Talk | null>(null);
  const [editTalk, setEditTalk] = useState<Talk | null>(null);
  const [createTalkOpen, setCreateTalkOpen] = useState(false);
  const [talkImageUploading, setTalkImageUploading] = useState(false);
  const [editingSessionId, setEditingSessionId] = useState<number | null>(null);
  const [recordOpen, setRecordOpen] = useState(false);
  const [formPreviewUrl, setFormPreviewUrl] = useState<string | null>(null);
  const [staffOptions, setStaffOptions] = useState<{ label: string; value: number }[]>([]);
  const [siteOptions, setSiteOptions] = useState<{ label: string; value: number }[]>([]);
  const [form] = Form.useForm();
  const [editForm] = Form.useForm();
  const [signName, setSignName] = useState(readProfileName);
  const [signSession, setSignSession] = useState<any>(null);
  const [signing, setSigning] = useState(false);
  const selectedTalkId = Form.useWatch('talkId', form);
  const selectedTalk = talks.find((talk) => talk.id === selectedTalkId) || null;

  useEffect(() => {
    if (!recordOpen || editingSessionId || !selectedTalk) return;
    form.setFieldsValue({ minutes: selectedTalk.brief || '' });
  }, [editingSessionId, form, recordOpen, selectedTalk, selectedTalkId]);

  const loadTalks = useCallback(async () => {
    const path = isAdmin ? `${endPoint.TOOLBOX}/admin/talks` : `${endPoint.TOOLBOX}/talks`;
    const res = await callAPIAsync(serviceType.COMMON, path, 'GET', null);
    if (res?.code === 1) setTalks(res.data || []);
  }, [isAdmin]);

  const loadDeletedTalks = useCallback(async () => {
    if (!isAdmin) {
      setDeletedTalks([]);
      return;
    }
    const res = await callAPIAsync(serviceType.COMMON, `${endPoint.TOOLBOX}/admin/talks`, 'GET', {
      deleted: 1,
    });
    if (res?.code === 1) setDeletedTalks(res.data || []);
  }, [isAdmin]);

  const loadSessions = useCallback(async () => {
    const res = await callAPIAsync(serviceType.COMMON, `${endPoint.TOOLBOX}/admin/sessions`, 'GET', null);
    if (res?.code === 1) setSessions(res.data || []);
  }, []);

  const loadSingleSessions = useCallback(async () => {
    const res = await callAPIAsync(serviceType.COMMON, `${endPoint.TOOLBOX}/admin/signoffs`, 'GET', null);
    if (res?.code === 1) setSingleSessions(res.data || []);
  }, []);

  const loadDeleted = useCallback(async () => {
    const res = await callAPIAsync(serviceType.COMMON, `${endPoint.TOOLBOX}/deleted`, 'GET', null);
    if (res?.code === 1) setDeletedRows(res.data || []);
  }, []);

  const loadMine = useCallback(async () => {
    const res = await callAPIAsync(serviceType.COMMON, `${endPoint.TOOLBOX}/me`, 'GET', null);
    if (res?.code === 1) setMine(res.data || []);
  }, []);

  const loadLookups = useCallback(async () => {
    const [staffRes, sitesRes] = await Promise.all([
      callAPIAsync(serviceType.COMMON, endPoint.USERS, 'GET', { type: 2, limit: 500, page: 1 }),
      callAPIAsync(serviceType.COMMON, endPoint.JOB_SITES, 'GET', { limit: 500, page: 1 }),
    ]);
    const staffRows = staffRes?.data?.rows || staffRes?.data || [];
    setStaffOptions(
      (Array.isArray(staffRows) ? staffRows : []).map((u: any) => ({
        value: +u.id,
        label: u.fullName || u.full_name || u.email || `Staff #${u.id}`,
      })),
    );
    const siteRows = sitesRes?.data?.rows || sitesRes?.data || [];
    setSiteOptions([
      { value: 0, label: 'All sites' },
      ...(Array.isArray(siteRows) ? siteRows : []).map((s: any) => ({
        value: +s.id,
        label: s.name || s.siteName || `Site #${s.id}`,
      })),
    ]);
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      await Promise.all([
        loadTalks(),
        isAdmin ? loadSessions() : loadMine(),
        isAdmin ? loadSingleSessions() : Promise.resolve(),
        isAdmin ? loadLookups() : Promise.resolve(),
        loadDeleted(),
        loadDeletedTalks(),
      ]);
    } finally {
      setLoading(false);
    }
  }, [
    isAdmin,
    loadDeleted,
    loadDeletedTalks,
    loadLookups,
    loadMine,
    loadSessions,
    loadSingleSessions,
    loadTalks,
  ]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const openScheduleEdit = async (id: number) => {
    const res = await callAPIAsync(serviceType.COMMON, `${endPoint.TOOLBOX}/admin/sessions/${id}`, 'GET', null);
    if (res?.code !== 1 || !res.data) {
      message.error(res?.message || 'Could not open this schedule');
      return;
    }
    const data = res.data;
    setEditingSessionId(data.id);
    form.setFieldsValue({
      talkId: data.talkId,
      siteId: data.siteId || 0,
      deliveredAt: data.deliveredAt ? moment(data.deliveredAt) : moment(),
      staffIds: (data.attendance || []).map((person: { staffId: number }) => person.staffId),
      minutes: data.minutes || '',
      notes: data.notes || '',
    });
    setRecordOpen(true);
  };

  const saveSession = async () => {
    let values: any;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    const siteId = values.siteId != null && values.siteId !== '' ? +values.siteId : null;
    const site = siteOptions.find((s) => s.value === siteId);
    const payload = {
      talkId: values.talkId,
      siteId: siteId && siteId > 0 ? siteId : null,
      siteName: siteId === 0 ? 'All sites' : site?.label || '',
      deliveredAt: values.deliveredAt ? values.deliveredAt.toISOString() : new Date().toISOString(),
      notes: values.notes || '',
      minutes: values.minutes || '',
      staffIds: values.staffIds || [],
    };
    const res = editingSessionId
      ? await callAPIAsync(serviceType.COMMON, `${endPoint.TOOLBOX}/admin/sessions/${editingSessionId}`, 'PATCH', payload)
      : await callAPIAsync(serviceType.COMMON, `${endPoint.TOOLBOX}/admin/sessions`, 'POST', payload);
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not save the session');
      return;
    }
    message.success(editingSessionId ? 'Schedule updated' : 'Talk scheduled and assigned');
    setRecordOpen(false);
    setEditingSessionId(null);
    form.resetFields();
    refresh();
  };

  const saveTalk = async () => {
    if (!createTalkOpen && !editTalk) return;
    let values: any;
    try {
      values = await editForm.validateFields();
    } catch {
      return;
    }
    const points = String(values.points || '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    const payload = {
      title: values.title,
      brief: values.brief,
      durationMins: values.durationMins || 10,
      points,
      imageUrl: String(values.imageUrl || '').trim(),
    };
    const res = createTalkOpen
      ? await callAPIAsync(serviceType.COMMON, `${endPoint.TOOLBOX}/admin/talks`, 'POST', payload)
      : await callAPIAsync(serviceType.COMMON, `${endPoint.TOOLBOX}/admin/talks/${editTalk.id}`, 'PATCH', payload);
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not save the talk');
      return;
    }
    message.success(createTalkOpen ? 'Talk created' : 'Talk updated');
    setEditTalk(null);
    setCreateTalkOpen(false);
    loadTalks();
  };

  const uploadTalkImage = async (file: File) => {
    setTalkImageUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file, file.name || 'toolbox-talk.png');
      const res: any = await callAPIUploadAsync(serviceType.COMMON, endPoint.UPLOAD_FILE, 'POST', formData);
      const url =
        typeof res?.data === 'string'
          ? res.data
          : res?.data?.url || res?.data?.Location || res?.data?.fileUrl || null;
      if (res?.code !== 1 || !url) {
        message.error(res?.message || 'Upload failed');
        return;
      }
      editForm.setFieldsValue({ imageUrl: String(url) });
      message.success('Image uploaded');
    } finally {
      setTalkImageUploading(false);
    }
  };

  const loadRecordUrl = async (path: string) => {
    const res = await callAPIAsync(serviceType.COMMON, `${endPoint.TOOLBOX}/${path}`, 'GET', null);
    if (res?.code !== 1 || !res.data?.url) {
      message.error(res?.message || 'Could not open the form');
      return '';
    }
    return String(res.data.url);
  };

  const viewRecord = async (path: string) => {
    const url = await loadRecordUrl(path);
    if (url) setFormPreviewUrl(url);
  };

  const printRecord = async (path: string) => {
    const url = await loadRecordUrl(path);
    if (!url) return;
    const res = { data: { url } };
    const win = window.open(res.data.url, '_blank', 'noopener');
    if (!win) {
      message.warning('Allow pop-ups to print the record');
      return;
    }
    win.addEventListener('load', () => {
      try {
        win.focus();
        win.print();
      } catch {
        /* the opened PDF can still be printed from the browser */
      }
    });
  };

  const submitSignoff = async (talk: Talk) => {
    const name = signName.trim();
    if (!name) {
      message.error('Enter your name to sign');
      return;
    }
    setSigning(true);
    try {
      const res = await callAPIAsync(
        serviceType.COMMON,
        `${endPoint.TOOLBOX}/talks/${talk.id}/signoff`,
        'POST',
        { signatureName: name },
      );
      if (res?.code !== 1) {
        message.error(res?.message || 'Could not save the sign-off');
        return;
      }
      const signedAt = res.data?.signedAt || new Date().toISOString();
      const signatureName = res.data?.signatureName || name;
      setTalks((prev) =>
        prev.map((row) => (row.id === talk.id ? { ...row, signedAt, signatureName } : row)),
      );
      setOpenTalk((current) =>
        current && current.id === talk.id ? { ...current, signedAt, signatureName } : current,
      );
      message.success('Sign-off saved');
      loadMine();
    } finally {
      setSigning(false);
    }
  };

  const submitSessionSignoff = async () => {
    if (!signSession) return;
    const name = signName.trim();
    if (!name) {
      message.error('Enter your name to sign');
      return;
    }
    setSigning(true);
    try {
      const res = await callAPIAsync(
        serviceType.COMMON,
        `${endPoint.TOOLBOX}/sessions/${signSession.sessionId}/acknowledge`,
        'POST',
        { signatureName: name },
      );
      if (res?.code !== 1) {
        message.error(res?.message || 'Could not save the sign-off');
        return;
      }
      message.success('Sign-off saved');
      setSignSession(null);
      refresh();
    } finally {
      setSigning(false);
    }
  };

  const talkColumns: ColumnsType<Talk> = useMemo(
    () => [
      {
        title: '',
        width: 72,
        render: (_, row) => (
          <img
            src={toolboxImageFor(row)}
            alt=""
            style={{ width: 56, height: 40, objectFit: 'cover', borderRadius: 6, display: 'block' }}
          />
        ),
      },
      {
        title: 'Talk',
        dataIndex: 'title',
        render: (title: string) => <ToolboxTopic topic={title || 'Toolbox talk'} />,
      },
      { title: 'Minutes', dataIndex: 'durationMins', width: 100 },
      ...(isAdmin
        ? [
            {
              title: 'Sign-offs',
              dataIndex: 'signoffCount',
              width: 110,
              render: (count: number) => count || 0,
            } as ColumnsType<Talk>[number],
            {
              title: 'Active',
              dataIndex: 'status',
              width: 90,
              align: 'center' as const,
              render: (status: number, row: Talk) => (
                <Switch
                  checked={Number(status) !== 0}
                  aria-label={`Active: ${row.title}`}
                  onChange={async (checked) => {
                    const res = await callAPIAsync(
                      serviceType.COMMON,
                      `${endPoint.TOOLBOX}/admin/talks/${row.id}`,
                      'PATCH',
                      { status: checked ? 1 : 0 },
                    );
                    if (res?.code !== 1) {
                      message.error(res?.message || 'Could not update the talk');
                      return;
                    }
                    loadTalks();
                  }}
                />
              ),
            } as ColumnsType<Talk>[number],
          ]
        : [
            {
              title: 'Sign-off',
              width: 170,
              render: (_: unknown, row: Talk) =>
                row.signedAt ? moment(row.signedAt).format('DD MMM YYYY HH:mm') : 'Not signed',
            } as ColumnsType<Talk>[number],
          ]),
      {
        title: 'Actions',
        width: 160,
        align: 'right' as const,
        render: (_, row) =>
          isAdmin ? (
            <div className="tb-actions">
              <button
                type="button"
                className="tb-icon-btn"
                title="View"
                aria-label="View"
                onClick={() => setOpenTalk(row)}
              >
                <IconEye />
              </button>
              <button
                type="button"
                className="tb-icon-btn"
                title="Present"
                aria-label="Present"
                onClick={() => {
                  setEditingSessionId(null);
                  form.setFieldsValue({
                    talkId: row.id,
                    deliveredAt: moment(),
                    staffIds: [],
                    siteId: undefined,
                    notes: '',
                    minutes: row.brief || '',
                  });
                  setRecordOpen(true);
                }}
              >
                <ProfessorBookIcon size={20} variant="inherit" />
              </button>
              <button
                type="button"
                className="tb-icon-btn"
                title="Edit"
                aria-label="Edit"
                onClick={() => {
                  setCreateTalkOpen(false);
                  setEditTalk(row);
                  editForm.setFieldsValue({
                    title: row.title,
                    durationMins: row.durationMins,
                    brief: row.brief,
                    points: (row.points || []).join('\n'),
                    imageUrl: row.imageUrl || '',
                  });
                }}
              >
                <IconPencil />
              </button>
              <Popconfirm
                title={
                  <span>
                    Move this talk to Deleted?
                    <div style={{ marginTop: 8, fontWeight: 400, fontSize: 12, color: '#595959' }}>
                      You can restore it later from the Deleted tab.
                    </div>
                  </span>
                }
                okText="Move to Deleted"
                okButtonProps={{ danger: true }}
                onConfirm={async () => {
                  const res = await callAPIAsync(
                    serviceType.COMMON,
                    `${endPoint.TOOLBOX}/admin/talks/${row.id}`,
                    'DELETE',
                    null,
                  );
                  if (res?.code !== 1) {
                    message.error(res?.message || 'Could not delete the talk');
                    return;
                  }
                  message.success('Talk moved to Deleted');
                  void loadTalks();
                  void loadDeletedTalks();
                }}
              >
                <button
                  type="button"
                  className="tb-icon-btn tb-icon-btn--danger"
                  title="Delete"
                  aria-label="Delete"
                >
                  <IconTrash />
                </button>
              </Popconfirm>
            </div>
          ) : (
            <div className="tb-actions">
              <button
                type="button"
                className="tb-icon-btn"
                title="View"
                aria-label="View"
                onClick={() => setOpenTalk(row)}
              >
                <IconEye />
              </button>
            </div>
          ),
      },
    ],
    [editForm, form, isAdmin, loadDeletedTalks, loadTalks],
  );

  const sessionColumns: ColumnsType<SessionRow> = [
    { title: 'Date', dataIndex: 'deliveredAt', width: 120, render: (v) => formatWhen(v) },
    {
      title: 'Talk',
      dataIndex: 'talkTitle',
      render: (title: string) => <ToolboxTopic topic={title || 'Toolbox talk'} />,
    },
    { title: 'Site', dataIndex: 'siteName', render: (v) => v || '' },
    { title: 'Led by', dataIndex: 'deliveredByName', render: (v) => v || '' },
    { title: 'Present', dataIndex: 'present', width: 90 },
    { title: 'Confirmed', dataIndex: 'acknowledged', width: 110 },
    {
      title: 'Actions',
      width: 160,
      align: 'right',
      render: (_, row) => (
        <div className="tb-actions">
          <button
            type="button"
            className="tb-icon-btn"
            title="View"
            aria-label="View"
            onClick={() => viewRecord(`sessions/${row.id}/pdf`)}
          >
            <IconEye />
          </button>
          <button
            type="button"
            className="tb-icon-btn"
            title="Edit"
            aria-label="Edit"
            onClick={() => openPrintedGroup(row.id)}
          >
            <IconPencil />
          </button>
          <Popconfirm
            title={
              <span>
                Move this session to Deleted?
                <div style={{ marginTop: 8, fontWeight: 400, fontSize: 12, color: '#595959' }}>
                  You can permanently delete it later from the Deleted tab.
                </div>
              </span>
            }
            okText="Move to Deleted"
            okButtonProps={{ danger: true }}
            onConfirm={async () => {
              const res = await callAPIAsync(
                serviceType.COMMON,
                `${endPoint.TOOLBOX}/admin/sessions/${row.id}`,
                'DELETE',
                null,
              );
              if (res?.code !== 1) {
                message.error(res?.message || 'Could not delete the session');
                return;
              }
              message.success('Session moved to Deleted');
              refresh();
            }}
          >
            <button
              type="button"
              className="tb-icon-btn tb-icon-btn--danger"
              title="Delete"
              aria-label="Delete"
            >
              <IconTrash />
            </button>
          </Popconfirm>
        </div>
      ),
    },
  ];

  const openPrintedGroup = async (id: number) => {
    const res = await callAPIAsync(serviceType.COMMON, `${endPoint.TOOLBOX}/admin/sessions/${id}`, 'GET', null);
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not open the form');
      return;
    }
    const data = res.data;
    setPrintedForm({
      kind: 'group',
      id: data.id,
      talkTitle: data.talkTitle || '',
      siteName: data.siteName || '',
      sessionDate: data.deliveredAt ? moment(data.deliveredAt) : null,
      ledBy: data.deliveredByName || '',
      minutes: data.minutes || data.brief || '',
      notes: data.notes || '',
      people: (data.attendance || []).map((person: any) => ({
        staffId: person.staffId,
        name: person.name || '',
        signature: person.signatureName || '',
        completedAt: person.acknowledgedAt ? moment(person.acknowledgedAt) : null,
      })),
    });
  };

  const openPrintedSingle = (row: any) => {
    const signedAt = row.signedAt ? moment(row.signedAt) : null;
    setPrintedForm({
      kind: 'single',
      id: row.signoffId || row.id,
      talkTitle: row.formTitle || row.talkTitle || row.title || '',
      siteName: '',
      sessionDate: signedAt,
      ledBy: '',
      minutes: row.minutes || row.brief || '',
      notes: '',
      people: [
        {
          staffId: row.staffId,
          name: row.printedName || row.staffName || '',
          signature: row.signatureName || '',
          completedAt: signedAt,
        },
      ],
    });
  };

  const updatePrintedPerson = (index: number, patch: Partial<PrintedPerson>) => {
    setPrintedForm((current) => {
      if (!current) return current;
      const people = current.people.map((person, personIndex) =>
        personIndex === index ? { ...person, ...patch } : person,
      );
      return { ...current, people };
    });
  };

  const savePrintedForm = async () => {
    if (!printedForm) return;
    setSavingForm(true);
    try {
      const person = printedForm.people[0];
      const res =
        printedForm.kind === 'group'
          ? await callAPIAsync(
              serviceType.COMMON,
              `${endPoint.TOOLBOX}/admin/sessions/${printedForm.id}/form`,
              'PATCH',
              {
                talkTitle: printedForm.talkTitle,
                siteName: printedForm.siteName,
                deliveredAt: printedForm.sessionDate ? printedForm.sessionDate.toISOString() : undefined,
                ledBy: printedForm.ledBy,
                minutes: printedForm.minutes,
                notes: printedForm.notes,
                people: printedForm.people.map((row) => ({
                  staffId: row.staffId,
                  name: row.name,
                  signature: row.signature,
                  completedAt: row.completedAt ? row.completedAt.toISOString() : null,
                })),
              },
            )
          : await callAPIAsync(serviceType.COMMON, `${endPoint.TOOLBOX}/signoffs/${printedForm.id}`, 'PATCH', {
              formTitle: printedForm.talkTitle,
              printedName: person?.name || '',
              signatureName: person?.signature || '',
              minutes: printedForm.minutes,
              signedAt: person?.completedAt ? person.completedAt.toISOString() : undefined,
            });
      if (res?.code !== 1) {
        message.error(res?.message || 'Could not save the form');
        return;
      }
      message.success('Printed form updated');
      setPrintedForm(null);
      refresh();
    } finally {
      setSavingForm(false);
    }
  };

  const moveSignoffToDeleted = async (id: number) => {
    const res = await callAPIAsync(serviceType.COMMON, `${endPoint.TOOLBOX}/signoffs/${id}`, 'DELETE', null);
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not delete the sign-off');
      return;
    }
    message.success('Sign-off moved to Deleted');
    refresh();
  };

  const restoreDeleted = async (row: any) => {
    const path =
      row.kind === 'group'
        ? `${endPoint.TOOLBOX}/admin/sessions/${row.id}/restore`
        : `${endPoint.TOOLBOX}/signoffs/${row.id}/restore`;
    const res = await callAPIAsync(serviceType.COMMON, path, 'POST', {});
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not restore');
      return;
    }
    message.success('Restored');
    refresh();
  };

  const purgeDeleted = async (row: any) => {
    const path =
      row.kind === 'group'
        ? `${endPoint.TOOLBOX}/admin/sessions/${row.id}/permanent`
        : `${endPoint.TOOLBOX}/signoffs/${row.id}/permanent`;
    const res = await callAPIAsync(serviceType.COMMON, path, 'DELETE', null);
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not delete');
      return;
    }
    message.success('Permanently deleted');
    refresh();
  };

  const listPagination = {
    pageSize,
    showSizeChanger: true,
    pageSizeOptions: ['10', '20', '50', '100'],
    showTotal: (total: number) => `${total} records`,
    onChange: (_page: number, size?: number) => {
      if (size && size !== pageSize) setPageSize(size);
    },
  };

  const signedOffCount = sessions.reduce((sum, row) => sum + (row.acknowledged || 0), 0);
  const pendingCount = sessions.reduce(
    (sum, row) => sum + Math.max(0, (row.present || 0) - (row.acknowledged || 0)),
    0,
  );

  const openNewTalk = () => {
    setEditTalk(null);
    setCreateTalkOpen(true);
    editForm.setFieldsValue({ title: '', durationMins: 10, brief: '', points: '', imageUrl: '' });
  };

  const openScheduleTalk = () => {
    setEditingSessionId(null);
    form.setFieldsValue({
      deliveredAt: moment(),
      staffIds: [],
      talkId: undefined,
      siteId: undefined,
      notes: '',
      minutes: '',
    });
    setRecordOpen(true);
  };

  const adminTabs = [
    { key: 'schedule', label: 'Schedule', icon: <IconCalendar /> },
    { key: 'talks', label: 'Talks', icon: <IconFileText /> },
    { key: 'sessions', label: 'Group Sessions', icon: <IconUsers /> },
    { key: 'single', label: 'Single Sessions', icon: <IconUser /> },
  ];

  const staffTabs = [
    { key: 'talks', label: 'Talks', icon: <IconFileText /> },
    { key: 'sessions', label: 'Group Sessions', icon: <IconUsers /> },
    { key: 'single', label: 'Single Sessions', icon: <IconUser /> },
  ];

  const showScheduleDeletedTabs = isAdmin && section === 'schedule';
  const showTalkDeletedTabs = isAdmin && section === 'talks';
  const showGroupDeletedTabs = section === 'sessions';
  const showSingleDeletedTabs = section === 'single';
  const showDeletedTabs =
    showScheduleDeletedTabs || showTalkDeletedTabs || showGroupDeletedTabs || showSingleDeletedTabs;

  const deletedGroupRows = deletedRows.filter((row) => row.kind === 'group');
  const deletedSingleRows = deletedRows.filter((row) => row.kind === 'single');
  const deletedCount = showTalkDeletedTabs
    ? deletedTalks.length
    : showSingleDeletedTabs
      ? deletedSingleRows.length
      : deletedGroupRows.length;
  const deletedActiveLabel = showTalkDeletedTabs
    ? 'Talks'
    : showScheduleDeletedTabs
      ? 'Schedule'
      : showGroupDeletedTabs
        ? 'Group Sessions'
        : 'Single Sessions';

  const primaryLabel = !isAdmin
    ? ''
    : listTab === 'deleted' && showDeletedTabs
      ? ''
      : section === 'talks'
        ? 'New talk'
        : section === 'schedule' || section === 'sessions'
          ? 'Schedule talk'
          : '';

  const primaryAction = () => {
    if (section === 'talks') openNewTalk();
    else openScheduleTalk();
  };

  const restoreTalk = async (row: Talk) => {
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.TOOLBOX}/admin/talks/${row.id}/restore`,
      'POST',
      {},
    );
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not restore the talk');
      return;
    }
    message.success('Talk restored');
    void loadTalks();
    void loadDeletedTalks();
  };

  const purgeTalk = async (row: Talk) => {
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.TOOLBOX}/admin/talks/${row.id}`,
      'DELETE',
      null,
    );
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not delete the talk');
      return;
    }
    message.success('Talk permanently deleted');
    void loadDeletedTalks();
  };

  const deletedSessionsColumns: ColumnsType<any> = [
    {
      title: 'Deleted',
      dataIndex: 'deletedAt',
      width: 170,
      render: (value) => (value ? moment(value).format('DD MMM YYYY HH:mm') : '-'),
    },
    {
      title: 'Type',
      dataIndex: 'kind',
      width: 100,
      render: (value) => (value === 'group' ? 'Group' : 'Single'),
    },
    {
      title: 'Talk',
      dataIndex: 'talkTitle',
      render: (title: string) => <ToolboxTopic topic={title || 'Toolbox talk'} />,
    },
    { title: 'Staff / site', dataIndex: 'who', render: (value) => value || '' },
    {
      title: 'Action',
      width: 160,
      align: 'right' as const,
      render: (_, row) => (
        <Space>
          <Button
            type="link"
            icon={<PrinterOutlined />}
            title="Print"
            aria-label="Print"
            onClick={() =>
              printRecord(row.kind === 'group' ? `sessions/${row.id}/pdf` : `signoffs/${row.id}/pdf`)
            }
          />
          <Popconfirm title="Restore this record?" okText="Restore" onConfirm={() => restoreDeleted(row)}>
            <Button type="link" icon={<UndoOutlined />} title="Restore" aria-label="Restore" />
          </Popconfirm>
          {isAdmin ? (
            <Popconfirm
              title={
                <span>
                  Permanently delete this record?
                  <div style={{ marginTop: 8, fontWeight: 400, fontSize: 12, color: '#595959' }}>
                    This cannot be undone.
                  </div>
                </span>
              }
              okText="Delete permanently"
              okButtonProps={{ danger: true }}
              onConfirm={() => purgeDeleted(row)}
            >
              <Button
                type="link"
                danger
                icon={<DeleteOutlined />}
                title="Delete permanently"
                aria-label="Delete permanently"
              />
            </Popconfirm>
          ) : null}
        </Space>
      ),
    },
  ];

  const deletedSessionsTable = (rows: any[]) => (
    <Table
      className="ast-register-table"
      rowKey="key"
      loading={loading}
      dataSource={rows}
      locale={{ emptyText: 'Nothing in Deleted.' }}
      pagination={listPagination}
      columns={deletedSessionsColumns}
    />
  );

  const deletedTalksTable = (
    <Table
      className="ast-register-table"
      rowKey="id"
      loading={loading}
      dataSource={deletedTalks}
      locale={{ emptyText: 'No deleted talks.' }}
      pagination={listPagination}
      columns={[
        {
          title: '',
          width: 72,
          render: (_, row) => (
            <img
              src={toolboxImageFor(row)}
              alt=""
              style={{ width: 56, height: 40, objectFit: 'cover', borderRadius: 6, display: 'block' }}
            />
          ),
        },
        {
          title: 'Talk',
          dataIndex: 'title',
          render: (title: string) => <ToolboxTopic topic={title || 'Toolbox talk'} />,
        },
        { title: 'Minutes', dataIndex: 'durationMins', width: 100 },
        {
          title: 'Deleted',
          dataIndex: 'deletedAt',
          width: 170,
          render: (value) => (value ? moment(value).format('DD MMM YYYY HH:mm') : '-'),
        },
        {
          title: 'Action',
          width: 120,
          align: 'right' as const,
          render: (_, row) => (
            <Space>
              <Button
                type="link"
                icon={<UndoOutlined />}
                title="Restore"
                aria-label="Restore"
                onClick={() => void restoreTalk(row)}
              />
              <Popconfirm
                title={
                  <span>
                    Permanently delete this talk?
                    <div style={{ marginTop: 8, fontWeight: 400, fontSize: 12, color: '#595959' }}>
                      This cannot be undone.
                    </div>
                  </span>
                }
                okText="Delete permanently"
                okButtonProps={{ danger: true }}
                onConfirm={() => void purgeTalk(row)}
              >
                <Button
                  type="link"
                  danger
                  icon={<DeleteOutlined />}
                  title="Delete permanently"
                  aria-label="Delete permanently"
                />
              </Popconfirm>
            </Space>
          ),
        },
      ]}
    />
  );

  const metrics: {
    label: string;
    value: number;
    tone?: 'warning' | 'info';
    icon: React.ReactNode;
  }[] = isAdmin
    ? [
        { label: 'Total Talks', value: talks.length, icon: <IconClipboardList /> },
        { label: 'Scheduled', value: sessions.length, icon: <IconCalendarClock /> },
        { label: 'Single Sessions', value: singleSessions.length, icon: <IconUser /> },
        { label: 'Signed Off', value: signedOffCount, icon: <IconUsers /> },
        { label: 'Pending', value: pendingCount, tone: 'warning', icon: <IconHourglass /> },
        {
          label: 'Fully Signed',
          value: sessions.filter((row) => row.present > 0 && row.acknowledged >= row.present).length,
          tone: 'info',
          icon: <IconBadgeCheck />,
        },
      ]
    : [
        { label: 'Total Talks', value: talks.length, icon: <IconClipboardList /> },
        { label: 'Assigned', value: mine.length, icon: <IconUsers /> },
        {
          label: 'Signed Off',
          value: talks.filter((talk) => talk.signedAt).length,
          icon: <IconUsers />,
        },
        {
          label: 'Pending',
          value: mine.filter((row) => !row.acknowledgedAt).length,
          tone: 'warning',
          icon: <IconHourglass />,
        },
        { label: 'Group Sessions', value: mine.length, tone: 'info', icon: <IconUsers /> },
        {
          label: 'Single Sessions',
          value: talks.filter((talk) => talk.signedAt).length,
          icon: <IconUser />,
        },
      ];

  const sectionTitle =
    section === 'schedule'
      ? 'Schedule'
      : section === 'talks'
        ? 'Talks'
        : section === 'sessions'
          ? 'Group Sessions'
          : 'Single Sessions';

  const sectionTabs = isAdmin ? adminTabs : staffTabs;

  const scheduleRows = useMemo(() => {
    const group = sessions.map((row) => {
      const when = moment(row.deliveredAt);
      const pending = +(row.present || 0) > 0 && +(row.acknowledged || 0) < +(row.present || 0);
      return {
        key: `g-${row.id}`,
        kind: 'group' as const,
        id: row.id,
        when,
        topic: row.talkTitle || 'Toolbox talk',
        siteName: row.siteName || '—',
        lead: row.deliveredByName || '—',
        participants: +(row.present || 0),
        status: pending ? ('pending' as const) : ('scheduled' as const),
        raw: row,
      };
    });
    const singles = singleSessions.map((row: any) => {
      const when = moment(row.signedAt || row.createdAt);
      return {
        key: `s-${row.id}`,
        kind: 'single' as const,
        id: +row.id,
        when,
        topic: row.talkTitle || 'Toolbox talk',
        siteName: row.siteName || '—',
        lead: row.staffName || row.signatureName || '—',
        participants: 1,
        status: row.signedAt ? ('scheduled' as const) : ('pending' as const),
        raw: row,
      };
    });
    return [...group, ...singles]
      .filter((row) => row.when.isValid())
      .sort((a, b) => a.when.valueOf() - b.when.valueOf());
  }, [sessions, singleSessions]);

  const scheduleDayKey = scheduleDay.format('YYYY-MM-DD');

  const scheduleDayRows = useMemo(() => {
    const q = scheduleQuery.trim().toLowerCase();
    return scheduleRows.filter((row) => {
      if (scheduleDayFilter && row.when.format('YYYY-MM-DD') !== scheduleDayKey) return false;
      if (scheduleSite !== 'all' && row.siteName !== scheduleSite) return false;
      if (scheduleStatus !== 'all' && row.status !== scheduleStatus) return false;
      if (!q) return true;
      return (
        row.topic.toLowerCase().includes(q) ||
        row.siteName.toLowerCase().includes(q) ||
        row.lead.toLowerCase().includes(q)
      );
    });
  }, [
    scheduleDayFilter,
    scheduleDayKey,
    scheduleQuery,
    scheduleRows,
    scheduleSite,
    scheduleStatus,
  ]);

  const scheduleSites = useMemo(() => {
    const names = new Set<string>();
    scheduleRows.forEach((row) => {
      if (row.siteName && row.siteName !== '—') names.add(row.siteName);
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [scheduleRows]);

  const eventDays = useMemo(() => {
    const set = new Set<string>();
    scheduleRows.forEach((row) => set.add(row.when.format('YYYY-MM-DD')));
    return set;
  }, [scheduleRows]);

  const calendarCells = useMemo(() => {
    const start = calendarMonth.clone().startOf('month').startOf('week');
    const end = calendarMonth.clone().endOf('month').endOf('week');
    const days: moment.Moment[] = [];
    const cursor = start.clone();
    while (cursor.isSameOrBefore(end, 'day')) {
      days.push(cursor.clone());
      cursor.add(1, 'day');
    }
    return days;
  }, [calendarMonth]);

  useEffect(() => {
    if (!scheduleRows.length) return;
    const today = moment().startOf('day');
    const nearest =
      scheduleRows.find((row) => row.when.isSameOrAfter(today, 'day')) ||
      [...scheduleRows].reverse().find((row) => row.when.isBefore(today, 'day'));
    if (!nearest) return;
    setScheduleDay((prev) =>
      prev.isSame(nearest.when, 'day') ? prev : nearest.when.clone(),
    );
    setCalendarMonth((prev) =>
      prev.isSame(nearest.when, 'month') ? prev : nearest.when.clone().startOf('month'),
    );
  }, [scheduleRows]);

  return (
    <Layout title={isAdmin ? 'Toolbox Admin' : 'Toolbox Talks'}>
      <div className="toolbox-admin ast-page">
        <header className="tb-header">
          <div className="tb-heading">
            <span className="tb-heading-icon" aria-hidden>
              <IconHardHatCrew />
            </span>
            <div>
              <h1>{isAdmin ? 'Toolbox Admin' : 'Toolbox Talks'}</h1>
              <p className="tb-subtitle">
                {isAdmin
                  ? 'Manage toolbox talks, schedules, sign-offs and printed records'
                  : 'Read assigned toolbox talks and complete your sign-offs'}
              </p>
            </div>
          </div>
          <div className="tb-header-actions">
            {isAdmin ? (
              <>
                <button
                  type="button"
                  className={`tb-btn${showCalendar && section === 'schedule' ? ' is-active' : ''}`}
                  aria-pressed={showCalendar && section === 'schedule'}
                  onClick={() => {
                    if (section !== 'schedule') {
                      setSection('schedule');
                      setListTab('active');
                      setShowCalendar(true);
                      return;
                    }
                    setShowCalendar((open) => !open);
                    if (showCalendar) setScheduleDayFilter(false);
                  }}
                >
                  <IconCalendar /> {showCalendar && section === 'schedule' ? 'Hide Calendar' : 'View Calendar'}
                </button>
                <button type="button" className="tb-btn" onClick={() => void refresh()} disabled={loading}>
                  <IconDownload /> Export <IconChevronDown />
                </button>
              </>
            ) : (
              <button type="button" className="tb-btn" onClick={() => void refresh()} disabled={loading}>
                <ReloadOutlined /> Refresh
              </button>
            )}
            {primaryLabel ? (
              <button type="button" className="tb-btn tb-btn-primary" onClick={primaryAction}>
                <IconPlus /> {primaryLabel === 'Schedule talk' ? 'Schedule Talk' : primaryLabel}
              </button>
            ) : null}
          </div>
        </header>

        <section className="tb-metrics" aria-label="Toolbox summary">
          {metrics.map((metric) => (
            <article
              key={metric.label}
              className={['tb-metric', metric.tone ? `tb-metric--${metric.tone}` : '']
                .filter(Boolean)
                .join(' ')}
            >
              <span className="tb-metric-icon">{metric.icon}</span>
              <div className="tb-metric-content">
                <span className="tb-metric-label">{metric.label}</span>
                <span className="tb-metric-value">{metric.value}</span>
              </div>
              <span className="tb-metric-decoration" aria-hidden>
                {metric.icon}
              </span>
            </article>
          ))}
        </section>

        <nav
          className="tb-tabs"
          aria-label="Toolbox sections"
          style={
            sectionTabs.length !== 4
              ? { gridTemplateColumns: `repeat(${sectionTabs.length}, minmax(0, 1fr))` }
              : undefined
          }
        >
          {sectionTabs.map((item) => (
            <button
              key={item.key}
              type="button"
              className={`tb-tab${section === item.key ? ' is-active' : ''}`}
              aria-selected={section === item.key}
              onClick={() => {
                setSection(item.key);
                setListTab('active');
              }}
            >
              {item.icon}
              {item.label}
              {item.key === 'schedule' ? ` (${sessions.length})` : ''}
              {item.key === 'sessions' ? ` (${isAdmin ? sessions.length : mine.length})` : ''}
              {item.key === 'single'
                ? ` (${isAdmin ? singleSessions.length : talks.filter((talk) => talk.signedAt).length})`
                : ''}
            </button>
          ))}
        </nav>

        {isAdmin && section === 'schedule' && listTab === 'active' ? (
          <div className={`tb-workspace${showCalendar ? '' : ' tb-workspace--table-only'}`}>
            {showCalendar ? (
              <aside className="tb-panel" aria-label="Schedule calendar">
                <div className="tb-calendar-header">
                  <h3 className="tb-calendar-title">{calendarMonth.format('MMMM YYYY')}</h3>
                  <div className="tb-actions">
                    <button
                      type="button"
                      className="tb-icon-btn"
                      aria-label="Previous month"
                      onClick={() => setCalendarMonth((m) => m.clone().subtract(1, 'month'))}
                    >
                      <IconChevronLeft />
                    </button>
                    <button
                      type="button"
                      className="tb-icon-btn"
                      aria-label="Today"
                      title="Today"
                      onClick={() => {
                        const today = moment();
                        setCalendarMonth(today.clone().startOf('month'));
                        setScheduleDay(today.clone());
                        setScheduleDayFilter(true);
                      }}
                    >
                      <IconCalendar />
                    </button>
                    <button
                      type="button"
                      className="tb-icon-btn"
                      aria-label="Next month"
                      onClick={() => setCalendarMonth((m) => m.clone().add(1, 'month'))}
                    >
                      <IconChevronRight />
                    </button>
                  </div>
                </div>
                <div className="tb-calendar-grid">
                  {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((day) => (
                    <div key={day} className="tb-weekday">
                      {day}
                    </div>
                  ))}
                  {calendarCells.map((day) => {
                    const key = day.format('YYYY-MM-DD');
                    const outside = !day.isSame(calendarMonth, 'month');
                    const selected = scheduleDayFilter && key === scheduleDayKey;
                    const today = key === moment().format('YYYY-MM-DD');
                    const hasEvent = eventDays.has(key);
                    return (
                      <button
                        key={key}
                        type="button"
                        className={[
                          'tb-day',
                          outside ? 'is-outside' : '',
                          selected ? 'is-selected' : '',
                          today ? 'is-today' : '',
                          hasEvent ? 'has-event' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        aria-selected={selected}
                        title={
                          hasEvent
                            ? `${scheduleRows.filter((r) => r.when.format('YYYY-MM-DD') === key).length} talk(s)`
                            : undefined
                        }
                        onClick={() => {
                          const sameDay = scheduleDayFilter && key === scheduleDayKey;
                          if (sameDay) {
                            // Second click on selected day clears day filter (show all)
                            setScheduleDayFilter(false);
                            return;
                          }
                          setScheduleDay(day.clone());
                          setScheduleDayFilter(true);
                          if (!day.isSame(calendarMonth, 'month')) {
                            setCalendarMonth(day.clone().startOf('month'));
                          }
                        }}
                      >
                        {day.date()}
                      </button>
                    );
                  })}
                </div>
                <div className="tb-calendar-legend">
                  <span>
                    <i className="tb-dot" /> Days with talks
                  </span>
                  <button
                    type="button"
                    className="tb-btn"
                    style={{ minHeight: 34, padding: '6px 10px' }}
                    onClick={() => setScheduleDayFilter(false)}
                    disabled={!scheduleDayFilter}
                  >
                    Show all dates
                  </button>
                </div>
              </aside>
            ) : null}

            <section className="tb-panel">
              <div className="tb-panel-header">
                <h2 className="tb-panel-title">
                  <IconCalendar />
                  {scheduleDayFilter
                    ? `Scheduled Toolbox Talks – ${scheduleDay.format('D MMM YYYY')}`
                    : `Scheduled Toolbox Talks (${scheduleDayRows.length})`}
                </h2>
                <div className="tb-filters">
                  <label className="tb-search">
                    <IconSearch />
                    <input
                      value={scheduleQuery}
                      onChange={(e) => setScheduleQuery(e.target.value)}
                      placeholder="Search talks, topic or site..."
                    />
                  </label>
                  <label className="tb-filter-field">
                    <IconMapPin />
                    <select
                      value={scheduleSite}
                      onChange={(e) => setScheduleSite(e.target.value)}
                      aria-label="Job site filter"
                    >
                      <option value="all">All Job Sites</option>
                      {scheduleSites.map((site) => (
                        <option key={site} value={site}>
                          {site}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="tb-filter-field">
                    <IconFilter />
                    <select
                      value={scheduleStatus}
                      onChange={(e) => setScheduleStatus(e.target.value)}
                      aria-label="Status filter"
                    >
                      <option value="all">All Statuses</option>
                      <option value="scheduled">Scheduled</option>
                      <option value="pending">Pending</option>
                    </select>
                  </label>
                </div>
              </div>

              <div className="tb-table-wrap">
                <table className="tb-table">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Topic</th>
                      <th>Type</th>
                      <th>Job Site</th>
                      <th>Lead</th>
                      <th>Participants</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <tr>
                        <td colSpan={8}>
                          <div className="tb-empty">Loading schedule…</div>
                        </td>
                      </tr>
                    ) : scheduleDayRows.length === 0 ? (
                      <tr>
                        <td colSpan={8}>
                          <div className="tb-empty">
                            {scheduleDayFilter ? (
                              <>
                                No talks on {scheduleDay.format('D MMM YYYY')}.
                                {scheduleRows.length ? (
                                  <>
                                    {' '}
                                    <button
                                      type="button"
                                      className="tb-btn"
                                      style={{ marginTop: 12 }}
                                      onClick={() => setScheduleDayFilter(false)}
                                    >
                                      Show all {scheduleRows.length} scheduled talks
                                    </button>
                                  </>
                                ) : (
                                  ' Use Schedule Talk to assign one.'
                                )}
                              </>
                            ) : (
                              'No talks scheduled yet. Use Schedule Talk to assign one.'
                            )}
                          </div>
                        </td>
                      </tr>
                    ) : (
                      scheduleDayRows.map((row) => (
                        <tr key={row.key}>
                          <td>
                            <strong>{row.when.format('h:mm A')}</strong>
                          </td>
                          <td>
                            <ToolboxTopic topic={row.topic} />
                          </td>
                          <td>
                            <span
                              className={`tb-pill${row.kind === 'single' ? ' tb-pill--single' : ''}`}
                            >
                              {row.kind === 'single' ? <IconUser /> : <IconUsers />}
                              {row.kind === 'single' ? 'Single' : 'Group'}
                            </span>
                          </td>
                          <td>{row.siteName}</td>
                          <td>{row.lead}</td>
                          <td>
                            <span className="tb-person-count">
                              <IconUsers />
                              <strong>{row.participants}</strong>
                            </span>
                          </td>
                          <td>
                            <span
                              className={`tb-pill${
                                row.status === 'pending' ? ' tb-pill--pending' : ''
                              }`}
                            >
                              {row.status === 'pending' ? <IconClock /> : <IconCheckCircle />}
                              {row.status === 'pending' ? 'Pending' : 'Scheduled'}
                            </span>
                          </td>
                          <td>
                            <div className="tb-actions">
                              <button
                                type="button"
                                className="tb-icon-btn"
                                title="View"
                                aria-label="View"
                                onClick={() =>
                                  row.kind === 'group'
                                    ? viewRecord(`sessions/${row.id}/pdf`)
                                    : viewRecord(`signoffs/${row.id}/pdf`)
                                }
                              >
                                <IconEye />
                              </button>
                              <button
                                type="button"
                                className="tb-icon-btn"
                                title="Edit"
                                aria-label="Edit"
                                onClick={() => {
                                  if (row.kind === 'group') void openScheduleEdit(row.id);
                                  else openPrintedSingle(row.raw);
                                }}
                              >
                                <IconPencil />
                              </button>
                              <Popconfirm
                                title={
                                  <span>
                                    Move this scheduled talk to Deleted?
                                    <div
                                      style={{
                                        marginTop: 8,
                                        fontWeight: 400,
                                        fontSize: 12,
                                        color: '#595959',
                                      }}
                                    >
                                      You can permanently delete it later from the Deleted tab.
                                    </div>
                                  </span>
                                }
                                okText="Move to Deleted"
                                okButtonProps={{ danger: true }}
                                cancelText="Cancel"
                                onConfirm={async () => {
                                  if (row.kind === 'single') {
                                    await moveSignoffToDeleted(row.id);
                                    return;
                                  }
                                  const res = await callAPIAsync(
                                    serviceType.COMMON,
                                    `${endPoint.TOOLBOX}/admin/sessions/${row.id}`,
                                    'DELETE',
                                    null,
                                  );
                                  if (res?.code !== 1) {
                                    message.error(res?.message || 'Could not delete the schedule');
                                    return;
                                  }
                                  message.success('Schedule moved to Deleted');
                                  refresh();
                                }}
                              >
                                <button
                                  type="button"
                                  className="tb-icon-btn tb-icon-btn--danger"
                                  title="Delete"
                                  aria-label="Delete"
                                >
                                  <IconTrash />
                                </button>
                              </Popconfirm>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        ) : (
        <section className="ast-panel tb-panel">
          <div className="ast-toolbar tb-panel-header">
            <h2 className="tb-panel-title">{sectionTitle}</h2>
            <div className="ast-tools tb-filters">
              <button type="button" className="tb-btn" onClick={() => void refresh()} disabled={loading}>
                <ReloadOutlined /> Refresh
              </button>
            </div>
          </div>
          {showDeletedTabs ? (
            <Tabs
              activeKey={listTab}
              onChange={(key) => setListTab(key as 'active' | 'deleted')}
              items={[
                { key: 'active', label: deletedActiveLabel },
                { key: 'deleted', label: `Deleted (${deletedCount})` },
              ]}
              style={{ marginBottom: 8 }}
            />
          ) : null}
          <div className="ast-scroll ast-register-table-panel">
            {listTab === 'deleted' && showTalkDeletedTabs ? deletedTalksTable : null}
            {listTab === 'deleted' &&
            (showScheduleDeletedTabs || showGroupDeletedTabs || showSingleDeletedTabs) &&
            !showTalkDeletedTabs
              ? deletedSessionsTable(
                  showSingleDeletedTabs ? deletedSingleRows : deletedGroupRows,
                )
              : null}

            {section === 'talks' && listTab === 'active' ? (
              <Table
                className="ast-register-table"
                rowKey="id"
                loading={loading}
                columns={talkColumns}
                dataSource={talks}
                pagination={listPagination}
              />
            ) : null}

            {isAdmin && section === 'sessions' && listTab === 'active' ? (
              <Table
                className="ast-register-table"
                rowKey="id"
                loading={loading}
                columns={sessionColumns}
                dataSource={sessions}
                pagination={listPagination}
              />
            ) : null}

            {!isAdmin && section === 'sessions' && listTab === 'active' ? (
              <Table
                className="ast-register-table"
                rowKey="attendanceId"
                loading={loading}
                dataSource={mine}
                locale={{ emptyText: 'No talks have been assigned to you yet.' }}
                pagination={listPagination}
                columns={[
                  { title: 'Date', dataIndex: 'deliveredAt', width: 120, render: (v) => formatWhen(v) },
                  {
                    title: 'Talk',
                    dataIndex: 'talkTitle',
                    render: (title: string) => <ToolboxTopic topic={title || 'Toolbox talk'} />,
                  },
                  { title: 'Site', dataIndex: 'siteName', render: (v) => v || '' },
                  {
                    title: 'Actions',
                    width: 160,
                    align: 'right' as const,
                    render: (_, row) => (
                      <div className="tb-actions">
                        {!row.acknowledgedAt ? (
                          <button
                            type="button"
                            className="tb-icon-btn"
                            title="Read and sign"
                            aria-label="Read and sign"
                            onClick={() => history.push('/my-tasks')}
                          >
                            <IconPencil />
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className="tb-icon-btn"
                          title="View"
                          aria-label="View"
                          onClick={() => viewRecord(`sessions/${row.sessionId}/pdf`)}
                        >
                          <IconEye />
                        </button>
                      </div>
                    ),
                  },
                ]}
              />
            ) : null}

            {isAdmin && section === 'single' && listTab === 'active' ? (
              <Table
                className="ast-register-table"
                rowKey="id"
                loading={loading}
                dataSource={singleSessions}
                locale={{ emptyText: 'No single staff sign-offs yet.' }}
                pagination={listPagination}
                columns={[
                  {
                    title: 'Signed',
                    dataIndex: 'signedAt',
                    width: 170,
                    render: (value) => (value ? moment(value).format('DD MMM YYYY HH:mm') : '-'),
                  },
                  { title: 'Staff', dataIndex: 'staffName' },
                  {
                    title: 'Talk',
                    dataIndex: 'talkTitle',
                    render: (title: string) => <ToolboxTopic topic={title || 'Toolbox talk'} />,
                  },
                  {
                    title: 'Actions',
                    width: 160,
                    align: 'right' as const,
                    render: (_, row) => (
                      <div className="tb-actions">
                        <button
                          type="button"
                          className="tb-icon-btn"
                          title="View"
                          aria-label="View"
                          onClick={() => viewRecord(`signoffs/${row.id}/pdf`)}
                        >
                          <IconEye />
                        </button>
                        <button
                          type="button"
                          className="tb-icon-btn"
                          title="Edit"
                          aria-label="Edit"
                          onClick={() => openPrintedSingle(row)}
                        >
                          <IconPencil />
                        </button>
                        <Popconfirm
                          title={
                            <span>
                              Move this sign-off to Deleted?
                              <div style={{ marginTop: 8, fontWeight: 400, fontSize: 12, color: '#595959' }}>
                                You can permanently delete it later from the Deleted tab.
                              </div>
                            </span>
                          }
                          okText="Move to Deleted"
                          okButtonProps={{ danger: true }}
                          onConfirm={() => moveSignoffToDeleted(row.id)}
                        >
                          <button
                            type="button"
                            className="tb-icon-btn tb-icon-btn--danger"
                            title="Delete"
                            aria-label="Delete"
                          >
                            <IconTrash />
                          </button>
                        </Popconfirm>
                      </div>
                    ),
                  },
                ]}
              />
            ) : null}

            {!isAdmin && section === 'single' && listTab === 'active' ? (
              <Table
                className="ast-register-table"
                rowKey="id"
                loading={loading}
                dataSource={talks.filter((talk) => talk.signedAt)}
                locale={{ emptyText: 'You have not signed a toolbox talk yet.' }}
                pagination={listPagination}
                columns={[
                  {
                    title: 'Signed',
                    dataIndex: 'signedAt',
                    width: 170,
                    render: (value) => (value ? moment(value).format('DD MMM YYYY HH:mm') : '-'),
                  },
                  {
                    title: 'Talk',
                    dataIndex: 'title',
                    render: (title: string) => <ToolboxTopic topic={title || 'Toolbox talk'} />,
                  },
                  {
                    title: 'Actions',
                    width: 160,
                    align: 'right' as const,
                    render: (_, row) => (
                      <div className="tb-actions">
                        <button
                          type="button"
                          className="tb-icon-btn"
                          title="View"
                          aria-label="View"
                          onClick={() =>
                            row.signoffId ? viewRecord(`signoffs/${row.signoffId}/pdf`) : setOpenTalk(row)
                          }
                        >
                          <IconEye />
                        </button>
                        {row.signoffId ? (
                          <>
                            <button
                              type="button"
                              className="tb-icon-btn"
                              title="Edit"
                              aria-label="Edit"
                              onClick={() => openPrintedSingle(row)}
                            >
                              <IconPencil />
                            </button>
                            <Popconfirm
                              title={
                                <span>
                                  Remove this sign-off from your list?
                                  <div style={{ marginTop: 8, fontWeight: 400, fontSize: 12, color: '#595959' }}>
                                    It moves to Deleted. You can restore it from the Deleted tab.
                                  </div>
                                </span>
                              }
                              okText="Remove"
                              okButtonProps={{ danger: true }}
                              onConfirm={() => moveSignoffToDeleted(row.signoffId)}
                            >
                              <button
                                type="button"
                                className="tb-icon-btn tb-icon-btn--danger"
                                title="Delete"
                                aria-label="Delete"
                              >
                                <IconTrash />
                              </button>
                            </Popconfirm>
                          </>
                        ) : null}
                      </div>
                    ),
                  },
                ]}
              />
            ) : null}

          </div>
        </section>
        )}

        <Modal
          open={!!openTalk}
          title={openTalk?.title}
          footer={null}
          onCancel={() => setOpenTalk(null)}
          width={820}
        >
          {openTalk ? <TalkBrief talk={openTalk} showDiscussion={isAdmin} /> : null}
          {openTalk && !isAdmin ? (
            <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid #e5e7eb' }}>
              <h4 style={{ marginBottom: 8 }}>Digital sign-off</h4>
              {openTalk.signedAt ? (
                <p style={{ margin: 0 }}>
                  Signed by {openTalk.signatureName || 'you'} on{' '}
                  {moment(openTalk.signedAt).format('DD MMM YYYY HH:mm')}.
                </p>
              ) : (
                <>
                  <p style={{ marginTop: 0 }}>
                    Type your name to confirm you have completed this toolbox talk.
                  </p>
                  <Input
                    value={signName}
                    placeholder="Your name"
                    onChange={(e) => setSignName(e.target.value)}
                    style={{ maxWidth: 360, marginBottom: 12 }}
                  />
                  <div>
                    <Button type="primary" loading={signing} onClick={() => submitSignoff(openTalk)}>
                      Submit acknowledgment
                    </Button>
                  </div>
                </>
              )}
            </div>
          ) : null}
        </Modal>
        <Modal
          open={!!printedForm}
          title="Edit printed form"
          okText="Save"
          confirmLoading={savingForm}
          onOk={savePrintedForm}
          onCancel={() => setPrintedForm(null)}
          width={820}
        >
          {printedForm ? (
            <div>
              <p>Toolbox talk</p>
              <Input
                value={printedForm.talkTitle}
                onChange={(e) => setPrintedForm({ ...printedForm, talkTitle: e.target.value })}
              />
              {printedForm.kind === 'group' ? (
                <>
                  <p style={{ marginTop: 16 }}>Site</p>
                  <Input
                    value={printedForm.siteName}
                    onChange={(e) => setPrintedForm({ ...printedForm, siteName: e.target.value })}
                  />
                  <p style={{ marginTop: 16 }}>Session date</p>
                  <DatePicker
                    showTime
                    style={{ width: '100%' }}
                    value={printedForm.sessionDate}
                    onChange={(value) => setPrintedForm({ ...printedForm, sessionDate: value })}
                  />
                  <p style={{ marginTop: 16 }}>Led by</p>
                  <Input
                    value={printedForm.ledBy}
                    onChange={(e) => setPrintedForm({ ...printedForm, ledBy: e.target.value })}
                  />
                </>
              ) : null}
              <p style={{ marginTop: 16 }}>Staff on the form</p>
              {printedForm.people.map((person, index) => (
                <div key={`${person.staffId}-${index}`} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 180px', gap: 8, marginBottom: 8 }}>
                  <Input
                    placeholder="Staff"
                    value={person.name}
                    onChange={(e) => updatePrintedPerson(index, { name: e.target.value })}
                  />
                  <Input
                    placeholder="Signature"
                    value={person.signature}
                    onChange={(e) => updatePrintedPerson(index, { signature: e.target.value })}
                  />
                  <DatePicker
                    showTime
                    placeholder="Completed"
                    value={person.completedAt}
                    onChange={(value) => updatePrintedPerson(index, { completedAt: value })}
                  />
                </div>
              ))}
              <p style={{ marginTop: 16 }}>Minutes (what was read or discussed)</p>
              <Input.TextArea
                rows={8}
                value={printedForm.minutes}
                onChange={(e) => setPrintedForm({ ...printedForm, minutes: e.target.value })}
              />
              {printedForm.kind === 'group' ? (
                <>
                  <p style={{ marginTop: 16 }}>Notes</p>
                  <Input.TextArea
                    rows={3}
                    value={printedForm.notes}
                    onChange={(e) => setPrintedForm({ ...printedForm, notes: e.target.value })}
                  />
                </>
              ) : null}
            </div>
          ) : null}
        </Modal>
        <Modal
          open={!!signSession}
          title="Digital sign-off"
          okText="Submit acknowledgment"
          confirmLoading={signing}
          onOk={submitSessionSignoff}
          onCancel={() => setSignSession(null)}
        >
          <p>Type your name to confirm you completed {signSession?.talkTitle || 'this toolbox talk'}.</p>
          <Input
            value={signName}
            placeholder="Your name"
            onChange={(e) => setSignName(e.target.value)}
          />
        </Modal>
        <Modal
          open={createTalkOpen || !!editTalk}
          title={createTalkOpen ? 'New talk' : 'Edit talk'}
          onCancel={() => {
            setEditTalk(null);
            setCreateTalkOpen(false);
          }}
          onOk={saveTalk}
          okText="Save"
          width={720}
        >
          <Form form={editForm} layout="vertical">
            <Form.Item name="title" label="Title" rules={[{ required: true, message: 'Enter a title' }]}>
              <Input />
            </Form.Item>
            <Form.Item name="durationMins" label="Minutes">
              <InputNumber min={1} max={120} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="brief" label="Brief" rules={[{ required: true, message: 'Enter the brief' }]}>
              <Input.TextArea rows={8} />
            </Form.Item>
            <Form.Item name="points" label="Discussion points, one per line">
              <Input.TextArea rows={4} />
            </Form.Item>
            <Form.Item name="imageUrl" hidden>
              <Input />
            </Form.Item>
            <Form.Item label="Picture" extra="Upload a new picture to replace the one shown with this talk.">
              <Space direction="vertical" style={{ width: '100%' }}>
                <Form.Item noStyle shouldUpdate={(prev, next) => prev.imageUrl !== next.imageUrl}>
                  {() => {
                    const url = editForm.getFieldValue('imageUrl');
                    const preview = url || (editTalk ? toolboxImageFor({ ...editTalk, imageUrl: '' }) : '');
                    return preview ? (
                      <img
                        src={preview}
                        alt=""
                        style={{
                          maxWidth: '100%',
                          maxHeight: 200,
                          objectFit: 'contain',
                          borderRadius: 8,
                          border: '1px solid #d5e0d8',
                          background: '#fff',
                        }}
                      />
                    ) : (
                      <div style={{ color: '#5a6b62' }}>No picture yet</div>
                    );
                  }}
                </Form.Item>
                <Space wrap>
                  <Upload
                    accept="image/*"
                    showUploadList={false}
                    customRequest={async ({ file, onSuccess, onError }) => {
                      try {
                        await uploadTalkImage(file as File);
                        onSuccess?.({}, new XMLHttpRequest());
                      } catch (err) {
                        onError?.(err as Error);
                      }
                    }}
                  >
                    <Button icon={<UploadOutlined />} loading={talkImageUploading}>
                      Upload picture
                    </Button>
                  </Upload>
                  <Button onClick={() => editForm.setFieldsValue({ imageUrl: '' })}>Clear picture</Button>
                </Space>
              </Space>
            </Form.Item>
          </Form>
        </Modal>
        <Modal
          open={recordOpen}
          title={editingSessionId ? 'Edit scheduled talk' : 'Schedule toolbox talk'}
          onCancel={() => {
            setRecordOpen(false);
            setEditingSessionId(null);
          }}
          onOk={saveSession}
          okText="Save"
          width={820}
        >
          <Form form={form} layout="vertical">
            <Form.Item name="talkId" label="Talk" rules={[{ required: true, message: 'Choose a talk' }]}>
              <Select
                showSearch
                optionFilterProp="label"
                options={talks
                  .filter((t) => t.status !== 0)
                  .map((t) => ({ value: t.id, label: t.title }))}
              />
            </Form.Item>
            {selectedTalk ? (
              <div
                style={{
                  background: '#f7faf8',
                  border: '1px solid #d5e0d8',
                  borderRadius: 10,
                  padding: 12,
                  marginBottom: 16,
                  maxHeight: 520,
                  overflow: 'auto',
                }}
              >
                <TalkBrief talk={selectedTalk} showTitle={false} showDiscussion />
              </div>
            ) : (
              <p style={{ color: '#5a6b62' }}>Choose a talk to open the script and picture for the crew.</p>
            )}
            <Form.Item name="siteId" label="Site">
              <Select
                allowClear
                showSearch
                optionFilterProp="label"
                placeholder="Optional - choose a site or All sites"
                options={siteOptions}
              />
            </Form.Item>
            <Form.Item name="deliveredAt" label="When" rules={[{ required: true, message: 'Choose a date and time' }]}>
              <DatePicker showTime style={{ width: '100%' }} format="DD MMM YYYY HH:mm" />
            </Form.Item>
            <Form.Item
              name="staffIds"
              label="Assign to staff"
              rules={[{ required: true, message: 'Choose at least one person' }]}
            >
              <Select
                mode="multiple"
                showSearch
                optionFilterProp="label"
                placeholder="Select the staff who must attend"
                options={staffOptions}
              />
            </Form.Item>
            <Form.Item name="minutes" label="Minutes (what was read or discussed)">
              <Input.TextArea rows={6} placeholder="The script read with the crew" />
            </Form.Item>
            <Form.Item name="notes" label="Notes">
              <Input.TextArea rows={3} placeholder="Optional notes from the talk" />
            </Form.Item>
          </Form>
        </Modal>
        <Modal
          open={!!formPreviewUrl}
          title="Toolbox talk record"
          footer={null}
          width={920}
          onCancel={() => setFormPreviewUrl(null)}
          bodyStyle={{ padding: 0 }}
        >
          {formPreviewUrl ? (
            <iframe title="Toolbox talk record" src={formPreviewUrl} style={{ width: '100%', height: '78vh', border: 0 }} />
          ) : null}
        </Modal>
      </div>
    </Layout>
  );
};

export default ToolboxPage;
