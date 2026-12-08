import Layout from '@app/components/layout/Layout';
import PersonnelRoleSelect from '@app/components/customer-personnel/PersonnelRoleSelect';
import {
  CheckCircleOutlined,
  DeleteOutlined,
  EditOutlined,
  EllipsisOutlined,
  EyeOutlined,
  FileAddOutlined,
  SearchOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import { Button, Dropdown, Form, Input, Menu, Modal, Popconfirm, Table, Tag, Tooltip, message } from 'antd';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import endPoint from '../../constants/endPoint';
import serviceType from '../../constants/serviceType';
import { callAPIAsync } from '../../library/helpers/api';
import '../shared/directory-s360.css';

type PersonnelRow = {
  id: number;
  name: string;
  email: string;
  phone?: string;
  role: string;
  isActive: boolean;
};

const AdminPersonnelPage: React.FC = () => {
  const [rows, setRows] = useState<PersonnelRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PersonnelRow | null>(null);
  const [keyword, setKeyword] = useState('');
  const [form] = Form.useForm();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await callAPIAsync(serviceType.COMMON, endPoint.ADMIN_PERSONNEL, 'GET', {});
      setRows(Array.isArray(res?.data) ? res.data : []);
    } catch {
      message.error('Failed to load personnel');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    form.resetFields();
    setModalOpen(true);
  };

  const openEdit = (row: PersonnelRow) => {
    setEditing(row);
    form.setFieldsValue({
      name: row.name,
      email: row.email,
      phone: row.phone,
      role: row.role,
    });
    setModalOpen(true);
  };

  const onSave = async () => {
    const values = await form.validateFields();
    try {
      if (editing) {
        const res = await callAPIAsync(
          serviceType.COMMON,
          `${endPoint.ADMIN_PERSONNEL}/${editing.id}`,
          'PATCH',
          values,
        );
        if (res?.code !== 1) {
          message.error(res?.message || 'Update failed');
          return;
        }
        message.success('Personnel updated');
      } else {
        const res = await callAPIAsync(serviceType.COMMON, endPoint.ADMIN_PERSONNEL, 'POST', values);
        if (res?.code !== 1) {
          message.error(res?.message || 'Save failed');
          return;
        }
        message.success('Personnel added');
      }
      setModalOpen(false);
      load();
    } catch {
      message.error('Save failed');
    }
  };

  const onRemove = async (row: PersonnelRow) => {
    await callAPIAsync(
      serviceType.COMMON,
      `${endPoint.ADMIN_PERSONNEL}/${row.id}`,
      'DELETE',
      {},
    );
    message.success('Personnel removed');
    load();
  };

  const filteredRows = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) =>
      [row.name, row.email, row.phone, row.role]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q)),
    );
  }, [rows, keyword]);

  const activeCount = useMemo(
    () => rows.filter((row) => row.isActive !== false).length,
    [rows],
  );

  const metrics = [
    {
      label: 'Total',
      value: rows.length,
      tone: 'blue' as const,
      icon: <TeamOutlined />,
    },
    {
      label: 'Active',
      value: activeCount,
      tone: 'green' as const,
      icon: <CheckCircleOutlined />,
    },
  ];

  return (
    <Layout>
      <div className="sv-s360">
        <header className="sv-s360-header">
          <div className="sv-s360-heading">
            <span className="sv-s360-emblem" aria-hidden>
              <TeamOutlined />
            </span>
            <div>
              <h1>My personnel</h1>
              <p>Manage personnel linked to your organisation.</p>
            </div>
          </div>
          <button type="button" className="sv-s360-primary" onClick={openCreate}>
            <FileAddOutlined /> Add personnel
          </button>
        </header>

        <section className="sv-s360-metrics" aria-label="Personnel summary">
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
          <Form layout="vertical" className="sv-s360-toolbar">
            <Form.Item label="Keyword">
              <Input
                allowClear
                maxLength={200}
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="Search personnel..."
                prefix={<SearchOutlined style={{ color: '#8aa094' }} />}
              />
            </Form.Item>
            <div className="sv-s360-toolbar-actions">
              <Button className="sv-s360-btn-reset" onClick={() => setKeyword('')}>
                Reset
              </Button>
            </div>
          </Form>

          <div className="sv-s360-table-panel">
            <Table
              rowKey="id"
              loading={loading}
              dataSource={filteredRows}
              pagination={false}
              columns={[
                { title: 'Name', dataIndex: 'name' },
                { title: 'Email', dataIndex: 'email' },
                { title: 'Phone', dataIndex: 'phone', render: (v) => v || '—' },
                {
                  title: 'Type',
                  dataIndex: 'role',
                  render: (v) => <Tag>{v || '—'}</Tag>,
                },
                {
                  title: 'Action',
                  key: 'actions',
                  width: 90,
                  align: 'right' as const,
                  render: (_: unknown, row: PersonnelRow) => (
                    <div className="sv-s360-action-row">
                      <Tooltip title="View / Edit">
                        <button
                          type="button"
                          className="sv-s360-action-btn sv-s360-action-btn--view"
                          aria-label="Edit personnel"
                          onClick={() => openEdit(row)}
                        >
                          <EyeOutlined />
                        </button>
                      </Tooltip>
                      <Dropdown
                        overlay={
                          <Menu className="sv-s360-more-menu">
                            <Menu.Item
                              key="edit"
                              icon={<EditOutlined />}
                              onClick={() => openEdit(row)}
                            >
                              Edit
                            </Menu.Item>
                            <Menu.Item key="delete" icon={<DeleteOutlined />} danger>
                              <Popconfirm
                                title={`Remove ${row.name}? They will no longer appear in fault delegation lists.`}
                                okText="Remove"
                                okButtonProps={{ danger: true }}
                                cancelText="No"
                                placement="topRight"
                                onConfirm={() => onRemove(row)}
                              >
                                <span>Delete</span>
                              </Popconfirm>
                            </Menu.Item>
                          </Menu>
                        }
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
                    </div>
                  ),
                },
              ]}
            />
          </div>
        </div>
      </div>
      <Modal
        title={editing ? 'Edit personnel' : 'Add personnel'}
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        onOk={onSave}
        okText="Save"
        destroyOnClose
      >
        <Form form={form} layout="vertical">
          <Form.Item name="name" label="Name" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item
            name="email"
            label="Email"
            rules={[{ required: true, type: 'email' }]}
          >
            <Input />
          </Form.Item>
          <Form.Item name="phone" label="Phone">
            <Input />
          </Form.Item>
          <Form.Item
            name="role"
            label="Type"
            rules={[{ required: true, message: 'Select or add a type' }]}
          >
            <PersonnelRoleSelect personnelScope="admin" />
          </Form.Item>
        </Form>
      </Modal>
    </Layout>
  );
};

export default AdminPersonnelPage;
