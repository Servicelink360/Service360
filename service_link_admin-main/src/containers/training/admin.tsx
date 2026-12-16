import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  CheckOutlined,
  DeleteOutlined,
  EditOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  SettingOutlined,
  UndoOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import {
  Button,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Switch,
  Table,
  Tabs,
  Tag,
  Upload,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import moment from 'moment';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useHistory, useLocation } from 'react-router-dom';
import endPoint from '../../constants/endPoint';
import serviceType from '../../constants/serviceType';
import { callAPIAsync, callAPIUploadAsync } from '../../library/helpers/api';
import { formatTrainingBody } from './formatTrainingBody';
import { TrainingAdminShell } from './trainingAdminShell';
import './training.css';
import '../shared/directory-s360.css';
import { resolveReportPdfHref } from '../reports/new-reports-display-utils';

const TrainingAdminPage: React.FC = () => {
  const history = useHistory();
  const location = useLocation();
  const [modules, setModules] = useState<any[]>([]);
  const [deletedModules, setDeletedModules] = useState<any[]>([]);
  const [modulesListTab, setModulesListTab] = useState<'active' | 'deleted'>('active');
  const [loading, setLoading] = useState(false);
  const [progressRows, setProgressRows] = useState<any[]>([]);
  const [progressSummary, setProgressSummary] = useState<any>({});
  const [siteOptions, setSiteOptions] = useState<{ label: string; value: number }[]>([]);
  const [moduleQuery, setModuleQuery] = useState('');

  const [qModuleId, setQModuleId] = useState<number | null>(null);
  const [questions, setQuestions] = useState<any[]>([]);
  const [qSummary, setQSummary] = useState<any>({});
  const sectionFromQuery =
    new URLSearchParams(location.search).get('section') === 'progress' ? 'progress' : 'modules';
  const [activeTab, setActiveTab] = useState<'modules' | 'progress'>(sectionFromQuery);

  useEffect(() => {
    setActiveTab(sectionFromQuery);
  }, [sectionFromQuery]);

  const [createOpen, setCreateOpen] = useState(false);
  const [editModule, setEditModule] = useState<any>(null);
  const [contentModule, setContentModule] = useState<any>(null);
  const [contentTopics, setContentTopics] = useState<any[]>([]);
  const [contentLoading, setContentLoading] = useState(false);
  const [editTopic, setEditTopic] = useState<any>(null);
  const [newTopicOpen, setNewTopicOpen] = useState(false);
  const [topicSaving, setTopicSaving] = useState(false);
  const [topicImageUploading, setTopicImageUploading] = useState(false);
  const [createForm] = Form.useForm();
  const [modForm] = Form.useForm();
  const [topicForm] = Form.useForm();
  const [newTopicForm] = Form.useForm();

  const loadModules = useCallback(async () => {
    const [res, deletedRes] = await Promise.all([
      callAPIAsync(serviceType.COMMON, `${endPoint.TRAINING}/admin/modules`, 'GET', null),
      callAPIAsync(serviceType.COMMON, `${endPoint.TRAINING}/admin/modules`, 'GET', { deleted: 1 }),
    ]);
    if (res?.code === 1) setModules(res.data || []);
    if (deletedRes?.code === 1) setDeletedModules(deletedRes.data || []);
  }, []);

  const loadProgress = useCallback(async () => {
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.TRAINING}/admin/progress`,
      'GET',
      null,
    );
    if (res?.code === 1) {
      setProgressRows(res.data?.rows || []);
      setProgressSummary(res.data?.summary || {});
    }
  }, []);

  const loadStaffSites = useCallback(async () => {
    const sitesRes = await callAPIAsync(serviceType.COMMON, endPoint.JOB_SITES, 'GET', {
      limit: 500,
      page: 1,
    });
    const siteRows = sitesRes?.data?.rows || sitesRes?.data || [];
    setSiteOptions(
      (Array.isArray(siteRows) ? siteRows : []).map((s: any) => ({
        value: +s.id,
        label: s.name || s.siteName || `Site #${s.id}`,
      })),
    );
  }, []);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      await Promise.all([loadModules(), loadProgress(), loadStaffSites()]);
    } finally {
      setLoading(false);
    }
  }, [loadModules, loadProgress, loadStaffSites]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const openQuestions = async (moduleId: number) => {
    setQModuleId(moduleId);
    setActiveTab('modules');
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.TRAINING}/admin/modules/${moduleId}/questions`,
      'GET',
      null,
    );
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not load questions');
      return;
    }
    setQuestions(res.data?.questions || []);
    setQSummary(res.data?.summary || {});
  };

  const saveAnswer = async (row: any, correctKey: string) => {
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.TRAINING}/admin/questions/${row.id}`,
      'PATCH',
      { correctKey, answerReviewed: true },
    );
    if (res?.code !== 1) {
      message.error(res?.message || 'Save failed');
      return;
    }
    message.success('Answer saved & marked reviewed');
    if (qModuleId) openQuestions(qModuleId);
    loadModules();
  };

  const setReviewed = async (row: any, reviewed: boolean) => {
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.TRAINING}/admin/questions/${row.id}`,
      'PATCH',
      { answerReviewed: reviewed },
    );
    if (res?.code !== 1) {
      message.error(res?.message || 'Save failed');
      return;
    }
    message.success(reviewed ? 'Marked reviewed' : 'Marked not reviewed');
    if (qModuleId) openQuestions(qModuleId);
    loadModules();
  };

  const markAllReviewed = async () => {
    if (!qModuleId) return;
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.TRAINING}/admin/modules/${qModuleId}/questions/mark-reviewed`,
      'POST',
      {},
    );
    if (res?.code !== 1) {
      message.error(res?.message || 'Failed');
      return;
    }
    message.success('Marked reviewed');
    setQuestions(res.data?.questions || []);
    setQSummary(res.data?.summary || {});
    loadModules();
  };

  const openContent = async (moduleRow: any) => {
    setContentModule(moduleRow);
    setContentLoading(true);
    try {
      const res = await callAPIAsync(
        serviceType.COMMON,
        `${endPoint.TRAINING}/admin/modules/${moduleRow.id}/topics`,
        'GET',
        null,
      );
      if (res?.code !== 1) {
        message.error(res?.message || 'Could not load topics');
        setContentModule(null);
        return;
      }
      setContentTopics(res.data?.topics || []);
    } finally {
      setContentLoading(false);
    }
  };

  const openTopicEditor = (topic: any) => {
    setEditTopic(topic);
    topicForm.setFieldsValue({
      title: topic.title || '',
      body: topic.body || '',
      imageUrl: topic.imageUrl || '',
    });
  };

  const uploadTopicImage = async (file: File) => {
    setTopicImageUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file, file.name || 'topic-image.png');
      const res: any = await callAPIUploadAsync(
        serviceType.COMMON,
        endPoint.UPLOAD_FILE,
        'POST',
        formData,
      );
      const url =
        typeof res?.data === 'string'
          ? res.data
          : res?.data?.url || res?.data?.Location || res?.data?.fileUrl || null;
      if (res?.code !== 1 || !url) {
        message.error(res?.message || 'Upload failed');
        return;
      }
      topicForm.setFieldsValue({ imageUrl: String(url) });
      message.success('Image uploaded');
    } finally {
      setTopicImageUploading(false);
    }
  };

  const saveTopic = async () => {
    if (!editTopic) return;
    const v = await topicForm.validateFields();
    setTopicSaving(true);
    try {
      const res = await callAPIAsync(
        serviceType.COMMON,
        `${endPoint.TRAINING}/admin/topics/${editTopic.id}`,
        'PATCH',
        {
          title: String(v.title || '').trim(),
          body: String(v.body || ''),
          imageUrl: String(v.imageUrl || '').trim() || null,
        },
      );
      if (res?.code !== 1) {
        message.error(res?.message || 'Could not save topic');
        return;
      }
      message.success('Topic saved');
      setContentTopics((prev) =>
        prev.map((t) => (t.id === editTopic.id ? { ...t, ...res.data } : t)),
      );
      setEditTopic(null);
      topicForm.resetFields();
    } finally {
      setTopicSaving(false);
    }
  };

  const reloadTopics = async (moduleId: number) => {
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.TRAINING}/admin/modules/${moduleId}/topics`,
      'GET',
      null,
    );
    if (res?.code === 1) setContentTopics(res.data?.topics || []);
  };

  const createTopic = async () => {
    if (!contentModule) return;
    const v = await newTopicForm.validateFields();
    setTopicSaving(true);
    try {
      const res = await callAPIAsync(
        serviceType.COMMON,
        `${endPoint.TRAINING}/admin/modules/${contentModule.id}/topics`,
        'POST',
        {
          title: String(v.title || '').trim(),
          body: String(v.body || ''),
        },
      );
      if (res?.code !== 1) {
        message.error(res?.message || 'Could not add topic');
        return;
      }
      message.success('Topic added');
      setNewTopicOpen(false);
      newTopicForm.resetFields();
      await reloadTopics(contentModule.id);
    } finally {
      setTopicSaving(false);
    }
  };

  const moveTopic = async (topicId: number, direction: 'up' | 'down') => {
    if (!contentModule) return;
    const res = await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.TRAINING}/admin/topics/${topicId}/move`,
      'POST',
      { direction },
    );
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not reorder topic');
      return;
    }
    await reloadTopics(contentModule.id);
  };

  const deleteModule = (row: any) => {
    const permanent = modulesListTab === 'deleted';
    Modal.confirm({
      title: permanent ? `Permanently delete ${row.title}?` : `Remove ${row.title}?`,
      content: permanent
        ? 'This cannot be undone.'
        : 'You can restore it later from the Deleted tab.',
      okText: permanent ? 'Delete permanently' : 'Move to Deleted',
      okType: 'danger',
      cancelText: 'Cancel',
      onOk: async () => {
        const res = await callAPIAsync(
          serviceType.COMMON,
          `${endPoint.TRAINING}/admin/modules/${row.id}`,
          'DELETE',
          null,
        );
        if (res?.code !== 1) {
          message.error(res?.message || 'Could not delete the module');
          return;
        }
        message.success(permanent ? 'Module permanently deleted' : 'Module moved to Deleted');
        await loadModules();
      },
    });
  };

  const restoreModule = (row: any) => {
    Modal.confirm({
      title: `Restore ${row.title}?`,
      content: 'This module will return to the Modules list.',
      okText: 'Restore',
      cancelText: 'Cancel',
      onOk: async () => {
        const res = await callAPIAsync(
          serviceType.COMMON,
          `${endPoint.TRAINING}/admin/modules/${row.id}/restore`,
          'POST',
          null,
        );
        if (res?.code !== 1) {
          message.error(res?.message || 'Could not restore the module');
          return;
        }
        message.success('Module restored');
        await loadModules();
      },
    });
  };

  const filteredModules = useMemo(() => {
    const source = modulesListTab === 'deleted' ? deletedModules : modules;
    const q = moduleQuery.trim().toLowerCase();
    if (!q) return source;
    return source.filter((row) =>
      `${row.code || ''} ${row.title || ''} ${row.moduleKind || ''} ${row.siteName || ''}`
        .toLowerCase()
        .includes(q),
    );
  }, [deletedModules, moduleQuery, modules, modulesListTab]);

  const moduleCols: ColumnsType<any> = [
    { title: 'Code', dataIndex: 'code', width: 110 },
    { title: 'Title', dataIndex: 'title' },
    {
      title: 'Kind',
      dataIndex: 'moduleKind',
      width: 110,
      render: (v) => (
        <Tag color={String(v).toUpperCase() === 'INDUCTION' ? 'blue' : 'green'}>
          {v || 'TRAINING'}
        </Tag>
      ),
    },
    {
      title: 'Site',
      dataIndex: 'siteName',
      width: 160,
      render: (v) => v || '—',
    },
    ...(modulesListTab === 'active'
      ? ([
          {
            title: 'Validity',
            dataIndex: 'validityDays',
            width: 100,
            render: (v: any) => (v ? `${v}d` : 'Never'),
          },
          {
            title: 'Length',
            dataIndex: 'durationMins',
            width: 90,
            render: (v: any) => (v ? `${v} min` : '—'),
          },
          {
            title: 'Questions',
            width: 120,
            render: (_: any, r: any) => {
              const total = +r.questionTotal || 0;
              const reviewed = +r.questionReviewed || 0;
              const withAnswer = +r.questionWithAnswer || 0;
              const thin = total > 0 && total < 8;
              const gaps = withAnswer < total || reviewed < total;
              return (
                <Tag color={thin || gaps ? 'orange' : 'green'}>
                  {reviewed}/{total} reviewed
                </Tag>
              );
            },
          },
        ] as ColumnsType<any>)
      : []),
    {
      title: 'Action',
      key: 'actions',
      width: modulesListTab === 'deleted' ? 100 : 150,
      align: 'right' as const,
      fixed: 'right' as const,
      render: (_, r) => (
        <Space
          size={4}
          className="new-reports-row-actions"
          style={{ width: '100%', justifyContent: 'flex-end' }}
        >
          {modulesListTab === 'deleted' ? (
            <>
              <Button
                type="link"
                size="small"
                className="ast-icon"
                icon={<UndoOutlined />}
                aria-label="Restore"
                title="Restore"
                onClick={() => restoreModule(r)}
              />
              <Button
                type="link"
                danger
                size="small"
                className="ast-icon"
                icon={<DeleteOutlined />}
                aria-label="Delete permanently"
                title="Delete permanently"
                onClick={() => deleteModule(r)}
              />
            </>
          ) : (
            <>
              <Button
                type="link"
                size="small"
                className="ast-icon"
                icon={<EditOutlined />}
                aria-label="Edit"
                title="Edit"
                onClick={() => void openContent(r)}
              />
              <Button
                type="link"
                size="small"
                className="ast-icon"
                icon={<SettingOutlined />}
                aria-label="Settings"
                title="Settings"
                onClick={() => {
                  setEditModule(r);
                  modForm.setFieldsValue({
                    title: r.title,
                    validityDays: r.validityDays,
                    passPercent: r.passPercent || 80,
                    moduleKind: r.moduleKind || 'TRAINING',
                    siteId: r.siteId || undefined,
                    siteName: r.siteName || undefined,
                  });
                }}
              />
              <Button
                type="link"
                size="small"
                className="ast-icon"
                icon={<CheckOutlined />}
                aria-label="Answers"
                title="Answers"
                onClick={() => openQuestions(r.id)}
              />
              <Button
                type="link"
                danger
                size="small"
                className="ast-icon"
                icon={<DeleteOutlined />}
                aria-label="Delete"
                title="Delete"
                onClick={() => deleteModule(r)}
              />
            </>
          )}
        </Space>
      ),
    },
  ];

  const questionCols: ColumnsType<any> = [
    {
      title: '#',
      dataIndex: 'sortOrder',
      width: 50,
    },
    {
      title: 'Type',
      dataIndex: 'type',
      width: 100,
    },
    {
      title: 'Question',
      dataIndex: 'prompt',
      ellipsis: true,
    },
    {
      title: 'Correct',
      width: 160,
      render: (_, r) => (
        <Select
          size="small"
          style={{ width: 140 }}
          value={r.correctKey || undefined}
          placeholder="Set answer"
          onChange={(v) => saveAnswer(r, v)}
          options={(r.options || []).map((o: any) => ({
            value: o.key,
            label: `${o.key}: ${String(o.text).slice(0, 40)}`,
          }))}
        />
      ),
    },
    {
      title: 'Reviewed',
      width: 110,
      render: (_, r) => (
        <Switch
          size="small"
          checked={!!r.answerReviewed}
          checkedChildren="Yes"
          unCheckedChildren="No"
          onChange={(checked) => setReviewed(r, checked)}
        />
      ),
    },
  ];

  const progressCols: ColumnsType<any> = [
    {
      title: 'Staff',
      dataIndex: 'staffName',
      width: 160,
      render: (name, r) =>
        r.staffId ? (
          <Button
            type="link"
            size="small"
            style={{ padding: 0, height: 'auto', fontWeight: 600, color: '#166534' }}
            onClick={() => history.push(`/training-admin/staff/${r.staffId}`)}
          >
            {name}
          </Button>
        ) : (
          name
        ),
    },
    { title: 'Module', dataIndex: 'moduleTitle' },
    {
      title: 'Status',
      dataIndex: 'status',
      width: 110,
      render: (v, r) => (
        <Space>
          <Tag
            color={
              v === 'passed'
                ? 'green'
                : v === 'expired' || r.overdue
                  ? 'red'
                  : 'orange'
            }
          >
            {v}
          </Tag>
          {r.overdue ? <Tag color="volcano">Overdue</Tag> : null}
        </Space>
      ),
    },
    {
      title: 'Score',
      width: 90,
      render: (_, r) =>
        r.bestScore != null ? `${r.bestScore}/${r.bestTotal}` : '—',
    },
    {
      title: 'Due',
      dataIndex: 'dueAt',
      width: 110,
      render: (v) => (v ? moment(v).format('YYYY-MM-DD') : '—'),
    },
    {
      title: 'Expires',
      dataIndex: 'expiresAt',
      width: 110,
      render: (v) => (v ? moment(v).format('YYYY-MM-DD') : '—'),
    },
    {
      title: 'Certificate',
      width: 120,
      render: (_, r) => {
        const href = r.status === 'passed' ? resolveReportPdfHref(r.certificateUrl) : '';
        if (!href) return '';
        return (
          <a href={href} target="_blank" rel="noreferrer">
            Certificate
          </a>
        );
      },
    },
  ];

  const openNewModule = () => {
    createForm.setFieldsValue({
      moduleKind: 'TRAINING',
      validityDays: 365,
      passPercent: 80,
    });
    setCreateOpen(true);
  };

  const shellMetrics: [string, number, string][] = [
    ['Total Modules', modules.length, ''],
    ['Learners', progressSummary.learners || 0, ''],
    ['Passed', progressSummary.passed || 0, ''],
    ['In Progress', progressSummary.inProgress || 0, 'blue'],
    ['Overdue', progressSummary.overdue || 0, 'amber'],
    ['Expired', progressSummary.expired || 0, 'red'],
  ];

  return (
    <TrainingAdminShell
      active={activeTab}
      primaryLabel="New Module"
      onPrimary={openNewModule}
      metrics={shellMetrics}
    >
        {activeTab === 'modules' ? (
          <section className="ast-panel">
            <div className="ast-toolbar">
              <h2>{qModuleId ? 'Answers' : 'Modules'}</h2>
              <div className="ast-tools">
                {!qModuleId ? (
                  <label className="ast-search">
                    <SearchOutlined />
                    <input
                      value={moduleQuery}
                      onChange={(event) => setModuleQuery(event.target.value)}
                      placeholder="Search modules..."
                    />
                  </label>
                ) : null}
                <button type="button" onClick={() => void refreshAll()} disabled={loading}>
                  <ReloadOutlined /> Refresh
                </button>
              </div>
            </div>

            {qModuleId ? (
              <>
                <Space style={{ marginBottom: 12 }} wrap>
                  <Button onClick={() => setQModuleId(null)}>Back to modules</Button>
                  <strong>
                    {modules.find((m) => +m.id === +qModuleId)?.title || 'Answers'}
                  </strong>
                  <Button onClick={markAllReviewed}>Mark all reviewed</Button>
                  {qSummary?.total != null ? (
                    <Tag>
                      {qSummary.reviewed}/{qSummary.withAnswer} reviewed
                    </Tag>
                  ) : null}
                </Space>
                <div className="ast-scroll ast-register-table-panel">
                  <Table
                    className="ast-register-table"
                    rowKey="id"
                    columns={questionCols}
                    dataSource={questions}
                    pagination={{ pageSize: 15 }}
                    size="middle"
                  />
                </div>
              </>
            ) : (
              <>
                <Tabs
                  className="sv-s360-tabs"
                  activeKey={modulesListTab}
                  onChange={(key) => setModulesListTab(key as 'active' | 'deleted')}
                  items={[
                    { key: 'active', label: 'Modules' },
                    { key: 'deleted', label: `Deleted (${deletedModules.length})` },
                  ]}
                />
                <div className="ast-scroll ast-register-table-panel">
                  <Table
                    className="ast-register-table"
                    rowKey="id"
                    loading={loading}
                    columns={moduleCols}
                    dataSource={filteredModules}
                    pagination={{
                      pageSize: 20,
                      showSizeChanger: true,
                      showTotal: (total) => `${total} records`,
                    }}
                    size="middle"
                    scroll={{ x: modulesListTab === 'active' ? 1100 : 700 }}
                    locale={{
                      emptyText:
                        modulesListTab === 'deleted'
                          ? 'No deleted modules.'
                          : 'No modules match your search.',
                    }}
                  />
                </div>
              </>
            )}
          </section>
        ) : null}

        {activeTab === 'progress' ? (
          <section className="ast-panel">
            <div className="ast-toolbar">
              <h2>Progress</h2>
              <div className="ast-tools">
                <button type="button" onClick={() => void refreshAll()} disabled={loading}>
                  <ReloadOutlined /> Refresh
                </button>
              </div>
            </div>
            <Space style={{ marginBottom: 12 }} wrap>
              <Tag color="green">Passed {progressSummary.passed || 0}</Tag>
              <Tag color="orange">In progress {progressSummary.inProgress || 0}</Tag>
              <Tag color="red">Overdue {progressSummary.overdue || 0}</Tag>
              <Tag color="magenta">Expired {progressSummary.expired || 0}</Tag>
            </Space>
            <div className="ast-scroll ast-register-table-panel">
              <Table
                className="ast-register-table"
                rowKey={(r) => `${r.moduleId}-${r.staffId}`}
                columns={progressCols}
                dataSource={progressRows}
                loading={loading}
                pagination={{ pageSize: 25 }}
                size="middle"
              />
            </div>
          </section>
        ) : null}

        <Modal
          title="New module"
          open={createOpen}
          onCancel={() => setCreateOpen(false)}
          onOk={async () => {
            const v = await createForm.validateFields();
            const site = siteOptions.find((s) => s.value === v.siteId);
            const res = await callAPIAsync(
              serviceType.COMMON,
              `${endPoint.TRAINING}/admin/modules`,
              'POST',
              {
                code: v.code,
                title: v.title,
                moduleKind: v.moduleKind,
                siteId: v.siteId || null,
                siteName: site?.label || null,
                validityDays: v.validityDays ?? null,
                passPercent: v.passPercent,
              },
            );
            if (res?.code !== 1) {
              message.error(res?.message || 'Could not create module');
              return;
            }
            message.success('Module created');
            setCreateOpen(false);
            createForm.resetFields();
            loadModules();
          }}
          okText="Create"
          destroyOnClose
        >
          <Form form={createForm} layout="vertical">
            <Form.Item name="code" label="Code" rules={[{ required: true, message: 'Enter a short code' }]}>
              <Input placeholder="e.g. M7" maxLength={40} />
            </Form.Item>
            <Form.Item name="title" label="Title" rules={[{ required: true, message: 'Enter a title' }]}>
              <Input maxLength={255} />
            </Form.Item>
            <Form.Item name="moduleKind" label="Kind" rules={[{ required: true }]}>
              <Select
                options={[
                  { value: 'TRAINING', label: 'Training' },
                  { value: 'INDUCTION', label: 'Site induction' },
                ]}
              />
            </Form.Item>
            <Form.Item name="siteId" label="Site (inductions)">
              <Select allowClear options={siteOptions} showSearch optionFilterProp="label" />
            </Form.Item>
            <Form.Item
              name="validityDays"
              label="Validity days after pass (blank = never expires)"
            >
              <InputNumber min={1} style={{ width: '100%' }} placeholder="365" />
            </Form.Item>
            <Form.Item name="passPercent" label="Pass mark %" rules={[{ required: true }]}>
              <InputNumber min={1} max={100} style={{ width: '100%' }} />
            </Form.Item>
          </Form>
        </Modal>

        <Modal
          title="Module settings"
          open={!!editModule}
          onCancel={() => setEditModule(null)}
          onOk={async () => {
            const v = await modForm.validateFields();
            const site = siteOptions.find((s) => s.value === v.siteId);
            const res = await callAPIAsync(
              serviceType.COMMON,
              `${endPoint.TRAINING}/admin/modules/${editModule.id}`,
              'PATCH',
              {
                title: v.title,
                validityDays: v.validityDays ?? null,
                passPercent: v.passPercent,
                moduleKind: v.moduleKind,
                siteId: v.siteId || null,
                siteName: site?.label || v.siteName || null,
              },
            );
            if (res?.code !== 1) {
              message.error(res?.message || 'Failed');
              return;
            }
            message.success('Updated');
            setEditModule(null);
            loadModules();
          }}
          destroyOnClose
        >
          <Form form={modForm} layout="vertical">
            <Form.Item name="title" label="Title" rules={[{ required: true }]}>
              <Input />
            </Form.Item>
            <Form.Item name="moduleKind" label="Kind" rules={[{ required: true }]}>
              <Select
                options={[
                  { value: 'TRAINING', label: 'Training' },
                  { value: 'INDUCTION', label: 'Site induction' },
                ]}
              />
            </Form.Item>
            <Form.Item name="siteId" label="Site (inductions)">
              <Select allowClear options={siteOptions} showSearch optionFilterProp="label" />
            </Form.Item>
            <Form.Item
              name="validityDays"
              label="Validity days after pass (blank = never expires)"
            >
              <InputNumber min={1} style={{ width: '100%' }} placeholder="365" />
            </Form.Item>
            <Form.Item name="passPercent" label="Pass mark %" rules={[{ required: true }]}>
              <InputNumber min={1} max={100} style={{ width: '100%' }} />
            </Form.Item>
          </Form>
        </Modal>

        <Modal
          title={
            contentModule
              ? `Edit content · ${contentModule.code} · ${contentModule.title}`
              : 'Edit content'
          }
          open={!!contentModule}
          onCancel={() => {
            setContentModule(null);
            setContentTopics([]);
            setEditTopic(null);
          }}
          footer={
            <Button
              onClick={() => {
                setContentModule(null);
                setContentTopics([]);
                setEditTopic(null);
              }}
            >
              Close
            </Button>
          }
          width={860}
          destroyOnClose
        >
          <div style={{ marginBottom: 12 }}>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => {
                newTopicForm.resetFields();
                setNewTopicOpen(true);
              }}
            >
              Add topic
            </Button>
          </div>
          <Table
            rowKey="id"
            loading={contentLoading}
            dataSource={contentTopics}
            pagination={false}
            size="small"
            columns={[
              { title: '#', dataIndex: 'order', width: 50 },
              {
                title: 'Image',
                width: 90,
                render: (_, t) =>
                  t.imageUrl ? (
                    <img
                      src={t.imageUrl}
                      alt={t.title || 'Topic image'}
                      style={{
                        width: 64,
                        height: 40,
                        objectFit: 'contain',
                        borderRadius: 6,
                        border: '1px solid #e8e8e8',
                        background: '#fff',
                      }}
                    />
                  ) : (
                    <span style={{ color: '#999' }}>—</span>
                  ),
              },
              { title: 'Title', dataIndex: 'title', ellipsis: true },
              {
                title: 'Action',
                key: 'actions',
                width: 130,
                align: 'right' as const,
                render: (_, t, index) => (
                  <Space
                    size={4}
                    className="new-reports-row-actions"
                    style={{ width: '100%', justifyContent: 'flex-end' }}
                  >
                    <Button
                      type="link"
                      size="small"
                      icon={<ArrowUpOutlined />}
                      aria-label="Move up"
                      title="Move up"
                      disabled={index === 0}
                      onClick={() => void moveTopic(t.id, 'up')}
                    />
                    <Button
                      type="link"
                      size="small"
                      icon={<ArrowDownOutlined />}
                      aria-label="Move down"
                      title="Move down"
                      disabled={index === contentTopics.length - 1}
                      onClick={() => void moveTopic(t.id, 'down')}
                    />
                    <Button
                      type="link"
                      size="small"
                      icon={<EditOutlined />}
                      aria-label="Edit"
                      title="Edit"
                      onClick={() => openTopicEditor(t)}
                    />
                  </Space>
                ),
              },
            ]}
          />
        </Modal>

        <Modal
          title={editTopic ? `Edit topic #${editTopic.order}` : 'Edit topic'}
          open={!!editTopic}
          onCancel={() => {
            setEditTopic(null);
            topicForm.resetFields();
          }}
          onOk={() => void saveTopic()}
          confirmLoading={topicSaving}
          okText="Save topic"
          width={720}
          destroyOnClose
        >
          <Form form={topicForm} layout="vertical">
            <Form.Item name="title" label="Title" rules={[{ required: true, message: 'Enter title' }]}>
              <Input maxLength={255} />
            </Form.Item>
            <Form.Item name="body" label="Topic text" rules={[{ required: true, message: 'Enter text' }]}>
              <Input.TextArea rows={12} placeholder="Learning content for this topic" />
            </Form.Item>
            <Form.Item
              noStyle
              shouldUpdate={(prev, next) =>
                prev.body !== next.body || prev.title !== next.title || prev.imageUrl !== next.imageUrl
              }
            >
              {() => (
                <div style={{ marginBottom: 16 }}>
                  <div style={{ fontWeight: 600, marginBottom: 6 }}>Preview</div>
                  <div
                    style={{
                      maxHeight: 280,
                      overflow: 'auto',
                      border: '1px solid #e5e7eb',
                      borderRadius: 8,
                      padding: 12,
                      background: '#fafafa',
                    }}
                  >
                    {formatTrainingBody(topicForm.getFieldValue('body') || '', {
                      title: topicForm.getFieldValue('title'),
                      imagesAfterIntro: topicForm.getFieldValue('imageUrl')
                        ? [topicForm.getFieldValue('imageUrl')]
                        : [],
                    })}
                  </div>
                </div>
              )}
            </Form.Item>
            <Form.Item name="imageUrl" label="Image URL" hidden>
              <Input />
            </Form.Item>
            <Form.Item label="Topic image" extra="Upload a cartoon/illustration or clear to remove.">
              <Space direction="vertical" style={{ width: '100%' }}>
                <Form.Item noStyle shouldUpdate={(prev, next) => prev.imageUrl !== next.imageUrl}>
                  {() => {
                    const url = topicForm.getFieldValue('imageUrl');
                    return url ? (
                      <img
                        src={url}
                        alt={editTopic?.title || 'Topic image'}
                        style={{
                          maxWidth: '100%',
                          maxHeight: 200,
                          objectFit: 'contain',
                          borderRadius: 8,
                          border: '1px solid #eee',
                          background: '#fff',
                        }}
                      />
                    ) : (
                      <div style={{ color: '#999' }}>No image</div>
                    );
                  }}
                </Form.Item>
                <Space wrap>
                  <Upload
                    accept="image/*"
                    showUploadList={false}
                    customRequest={async ({ file, onSuccess, onError }) => {
                      try {
                        await uploadTopicImage(file as File);
                        onSuccess?.({}, new XMLHttpRequest());
                      } catch (e) {
                        onError?.(e as Error);
                      }
                    }}
                  >
                    <Button icon={<UploadOutlined />} loading={topicImageUploading}>
                      Upload image
                    </Button>
                  </Upload>
                  <Form.Item noStyle shouldUpdate={(prev, next) => prev.imageUrl !== next.imageUrl}>
                    {() => (
                      <Button
                        danger
                        disabled={!topicForm.getFieldValue('imageUrl')}
                        onClick={() => topicForm.setFieldsValue({ imageUrl: '' })}
                      >
                        Remove image
                      </Button>
                    )}
                  </Form.Item>
                </Space>
              </Space>
            </Form.Item>
          </Form>
        </Modal>

        <Modal
          title="Add topic"
          open={newTopicOpen}
          onCancel={() => setNewTopicOpen(false)}
          onOk={() => void createTopic()}
          confirmLoading={topicSaving}
          okText="Add topic"
          destroyOnClose
        >
          <Form form={newTopicForm} layout="vertical">
            <Form.Item name="title" label="Title" rules={[{ required: true, message: 'Enter a title' }]}>
              <Input maxLength={255} />
            </Form.Item>
            <Form.Item
              name="body"
              label="Topic text"
              rules={[{ required: true, message: 'Enter topic text' }]}
            >
              <Input.TextArea rows={8} />
            </Form.Item>
          </Form>
        </Modal>
    </TrainingAdminShell>
  );
};

export default TrainingAdminPage;
