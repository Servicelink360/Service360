import { PlusOutlined } from '@ant-design/icons';
import endPoint from '@app/constants/endPoint';
import serviceType from '@app/constants/serviceType';
import { userType } from '@app/constants/statusUser';
import { callAPIAsync } from '@app/library/helpers/api';
import { Button, Divider, Form, Input, Modal, Select, message } from 'antd';
import moment from 'moment';
import React, { useCallback, useEffect, useState } from 'react';

export type StaffPersonOption = {
  id: number;
  name: string;
  email?: string;
};

type Props = {
  value?: number | null;
  onChange?: (value: number | null) => void;
  onPersonChange?: (person: StaffPersonOption | null) => void;
  /** Shown when the current value is not in the loaded staff list (e.g. samples). */
  fallbackLabel?: string;
  disabled?: boolean;
  /** When false, only Directory Staff can be selected — no account create. */
  allowCreate?: boolean;
  /** Hide these staff ids from the dropdown (e.g. already on the register). */
  excludeIds?: number[];
  placeholder?: string;
};

function mapStaffRow(row: any): StaffPersonOption | null {
  const id = Number(row?.id);
  const name = String(row?.fullName || row?.full_name || row?.email || '').trim();
  if (!id || !name) return null;
  return {
    id,
    name,
    email: row?.email ? String(row.email) : undefined,
  };
}

const StaffPersonnelSelect: React.FC<Props> = ({
  value,
  onChange,
  onPersonChange,
  fallbackLabel,
  disabled,
  allowCreate = true,
  excludeIds,
  placeholder,
}) => {
  const [loading, setLoading] = useState(false);
  const [staff, setStaff] = useState<StaffPersonOption[]>([]);
  const [addOpen, setAddOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [addForm] = Form.useForm();

  const loadStaff = useCallback(async () => {
    setLoading(true);
    try {
      const res = await callAPIAsync(serviceType.COMMON, endPoint.USERS, 'GET', {
        type: userType.STAFF,
        limit: 500,
        page: 1,
        keyword: '',
        orderBy: 'fullName',
        orderValue: 'ASC',
      });
      const rows: any[] = Array.isArray(res?.data?.rows)
        ? res.data.rows
        : Array.isArray(res?.data)
          ? res.data
          : [];
      setStaff(
        rows
          .map(mapStaffRow)
          .filter((row): row is StaffPersonOption => Boolean(row)),
      );
    } catch {
      message.error('Failed to load staff');
      setStaff([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStaff();
  }, [loadStaff]);

  const applyPerson = (person: StaffPersonOption) => {
    onChange?.(person.id);
    onPersonChange?.(person);
  };

  const handleSelect = (id: number) => {
    const person = staff.find((s) => s.id === id) || null;
    onChange?.(id);
    onPersonChange?.(person);
  };

  const openAdd = () => {
    addForm.resetFields();
    setAddOpen(true);
  };

  const handleAddStaff = async () => {
    try {
      const values = await addForm.validateFields();
      const firstName = String(values.firstName || '').trim();
      const lastName = String(values.lastName || '').trim();
      const fullName = `${firstName} ${lastName}`.trim();
      const slug = fullName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '.')
        .replace(/^\.+|\.+$/g, '') || 'staff';
      const email = `${slug}.${Date.now()}@staff.local`;
      setSaving(true);
      const res = await callAPIAsync(serviceType.COMMON, endPoint.USERS, 'POST', {
        type: userType.STAFF,
        firstName,
        lastName,
        email,
        username: email,
        phone: String(values.phone || '').trim() || undefined,
        gender: '1',
        startDate: moment().format('YYYY-MM-DD'),
        ratings: '3',
        sendLoginInfo: 0,
        userRoles: [],
      });
      if (res?.code !== 1) {
        message.error(res?.message || 'Could not add staff');
        return;
      }
      message.success('Staff added');
      setAddOpen(false);
      await loadStaff();
      const created = mapStaffRow(res?.data);
      if (created) {
        applyPerson(created);
        return;
      }
      const match = (await callAPIAsync(serviceType.COMMON, endPoint.USERS, 'GET', {
        type: userType.STAFF,
        limit: 500,
        page: 1,
        keyword: firstName,
      })) as any;
      const rows: any[] = Array.isArray(match?.data?.rows) ? match.data.rows : [];
      const found = rows.find((r) => String(r.fullName || '').trim() === fullName);
      const person = found ? mapStaffRow(found) : null;
      if (person) applyPerson(person);
    } catch {
      /* validation */
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Select
        showSearch
        allowClear
        disabled={disabled}
        loading={loading}
        value={value ?? undefined}
        placeholder={
          placeholder || (allowCreate ? 'Select or add staff' : 'Select staff from Directory')
        }
        optionFilterProp="label"
        style={{ width: '100%' }}
        getPopupContainer={() => document.body}
        onChange={(id) => {
          if (id == null) {
            onChange?.(null);
            onPersonChange?.(null);
            return;
          }
          handleSelect(Number(id));
        }}
        options={(() => {
          const excluded = new Set((excludeIds || []).map(Number));
          const opts = staff
            .filter((s) => !excluded.has(s.id) || s.id === value)
            .map((s) => ({
              value: s.id,
              label: s.name,
            }));
          if (
            value != null &&
            fallbackLabel &&
            !opts.some((o) => o.value === value)
          ) {
            opts.unshift({ value, label: fallbackLabel });
          }
          return opts;
        })()}
        dropdownRender={
          allowCreate
            ? (menu) => (
                <div>
                  {menu}
                  <Divider style={{ margin: '8px 0' }} />
                  <div style={{ padding: '0 8px 8px' }}>
                    <Button
                      type="link"
                      icon={<PlusOutlined />}
                      style={{ padding: 0 }}
                      onClick={openAdd}
                    >
                      Add new staff
                    </Button>
                  </div>
                </div>
              )
            : undefined
        }
      />

      {allowCreate ? (
        <Modal
          title="Add new staff"
          open={addOpen}
          onCancel={() => setAddOpen(false)}
          onOk={() => void handleAddStaff()}
          okText="Save"
          confirmLoading={saving}
          destroyOnClose
          zIndex={1100}
        >
          <Form form={addForm} layout="vertical" requiredMark={false}>
            <Form.Item
              name="firstName"
              label="First name"
              rules={[{ required: true, message: 'Enter first name' }]}
            >
              <Input placeholder="First name" />
            </Form.Item>
            <Form.Item name="lastName" label="Last name">
              <Input placeholder="Last name" />
            </Form.Item>
            <Form.Item name="phone" label="Phone">
              <Input placeholder="Phone number" />
            </Form.Item>
          </Form>
        </Modal>
      ) : null}
    </>
  );
};

export default StaffPersonnelSelect;
