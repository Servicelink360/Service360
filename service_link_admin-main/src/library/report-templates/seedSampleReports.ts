import endPoint from '@app/constants/endPoint';
import serviceType from '@app/constants/serviceType';
import { allowSampleSeed } from '@app/config/site.config';
import { callAPIAsync } from '@app/library/helpers/api';
import {
  createCustomReport,
  fetchCustomReportsList,
} from '@app/containers/reports/custom-reports-api';

type SampleTemplate = {
  name: string;
  description: string;
  category: string;
  assignedStaffId?: number;
  items: any[];
};

type SampleFilledReport = {
  templateName: string;
  taskName: string;
  values: Record<string, string | number>;
};

function normalizeItems(items: any[]) {
  return (items || []).map((item: any, index: number) => ({
    ...item,
    label: item.name,
    order: item.order ?? index + 1,
    required: !!item.required,
  }));
}

function sampleValueForItem(item: any, filled: Record<string, string | number>) {
  const name = String(item?.name || '');
  if (filled[name] != null) return filled[name];
  const type = String(item?.type || '').toUpperCase();
  if (type === 'YES_NO') return 'YES';
  if (type === 'SELECT' && Array.isArray(item.options) && item.options.length) {
    return item.options[0];
  }
  if (type === 'DATE') return new Date().toISOString().slice(0, 10);
  if (type === 'NUMBER') return 1;
  if (type === 'IMAGES') return [];
  if (type === '[REPORT_DATETIME]') return new Date().toISOString();
  if (type === '[SITE_NAME]') return filled.__siteName || 'Sample site';
  if (type === '[REPORT_BY]') return filled.__reportBy || 'Sample reporter';
  return '';
}

async function ensureCategory(category: string) {
  try {
    await callAPIAsync(serviceType.COMMON, `${endPoint.REPORT_TEMPLATES}/categories`, 'POST', {
      name: category,
    });
  } catch {
    /* may already exist */
  }
}

async function listTemplates(category: string): Promise<any[]> {
  const list = await callAPIAsync(serviceType.COMMON, endPoint.REPORT_TEMPLATES, 'GET', {
    page: 1,
    limit: 100,
    category,
  });
  return Array.isArray(list?.data?.rows)
    ? list.data.rows
    : Array.isArray(list?.data)
      ? list.data
      : [];
}

async function ensureTemplates(category: string, templates: SampleTemplate[]) {
  await ensureCategory(category);
  let rows = await listTemplates(category);
  for (const tpl of templates) {
    const exists = rows.some(
      (row) =>
        String(row?.category || '').toUpperCase() === category.toUpperCase() &&
        String(row?.name || '').toLowerCase() === String(tpl.name).toLowerCase(),
    );
    if (exists) continue;
    await callAPIAsync(serviceType.COMMON, endPoint.REPORT_TEMPLATES, 'POST', {
      name: tpl.name,
      description: tpl.description,
      category,
      assignedStaffIds: [0],
      serviceIds: [],
      items: normalizeItems(tpl.items),
    });
  }
  rows = await listTemplates(category);
  return rows.filter((row) => String(row?.category || '').toUpperCase() === category.toUpperCase());
}

function readProfile(): any {
  try {
    const raw = localStorage.getItem('profile');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

async function firstJobSite(): Promise<{ id: number; name: string; address?: string } | null> {
  try {
    const res = await callAPIAsync(serviceType.COMMON, `${endPoint.JOB_SITES}/getSites`, 'GET');
    const rows: any[] = Array.isArray(res?.data) ? res.data : [];
    const site = rows[0];
    if (!site?.id) return null;
    return {
      id: +site.id,
      name: String(site.name || site.siteName || 'Sample site'),
      address: String(site.address || site.siteAddress || ''),
    };
  } catch {
    return null;
  }
}

async function seedFilledReports(
  category: string,
  apiTemplates: any[],
  localTemplates: SampleTemplate[],
  samples: SampleFilledReport[],
) {
  const existing = await fetchCustomReportsList({
    page: 1,
    limit: 20,
    tab: 'active',
    includeDrafts: true,
    templateCategory: category,
  });
  // Only seed demo submissions when the category list is empty.
  if ((existing.rows || []).length > 0) return;

  const profile = readProfile();
  const site = await firstJobSite();
  const staffId = Number(profile?.id) || 0;
  const reporter =
    String(profile?.fullName || profile?.username || profile?.email || 'Sample reporter').trim() ||
    'Sample reporter';

  for (const sample of samples) {
    const apiTemplate = apiTemplates.find(
      (row) => String(row?.name || '').toLowerCase() === sample.templateName.toLowerCase(),
    );
    const localTemplate = localTemplates.find(
      (row) => String(row.name).toLowerCase() === sample.templateName.toLowerCase(),
    );
    if (!apiTemplate?.id || !localTemplate) continue;

    const filled: Record<string, string | number> = {
      ...sample.values,
      __siteName: site?.name || 'Sample site',
      __reportBy: reporter,
    };

    const templateItems: any[] = Array.isArray(localTemplate.items) ? localTemplate.items : [];
    const items = templateItems.map((item: any, index: number) => ({
      name: item.name,
      type: item.type,
      order: item.order ?? index + 1,
      value: sampleValueForItem(item, filled),
    }));

    await createCustomReport({
      taskName: sample.taskName,
      description: `Sample ${category} report for demonstration`,
      siteId: site?.id || 0,
      siteName: site?.name || 'Sample site',
      siteLocation: '',
      siteAddress: site?.address || '',
      staffId,
      serviceId: '',
      serviceName: '',
      customerName: String(profile?.companyName || ''),
      companyName: String(profile?.companyName || ''),
      customerId: Number(profile?.companyId) || 0,
      startTime: new Date(),
      endTime: new Date(),
      checkIn: new Date(),
      completed: new Date(),
      status: 1,
      reportTemplateId: +apiTemplate.id,
      notifiesStaff: 0,
      items,
    });
  }
}

export async function seedPpeSampleReports(templates: SampleTemplate[]) {
  if (!allowSampleSeed()) return;
  const rows = await ensureTemplates('PPE', templates);
  await seedFilledReports('PPE', rows, templates, [
    {
      templateName: 'PPE Inspection Report',
      taskName: '[Sample] PPE Inspection — Hard hat check',
      values: {
        'PPE item / type': 'Hard hat',
        'Asset / tag number': 'PPE-HH-014',
        'Issued to': 'Alex Nguyen',
        'Inspection type': 'Routine',
        Condition: 'Good',
        Result: 'Passed',
        'Defects / findings': 'Minor scuff on brim — still serviceable',
        'Actions taken / required': 'Cleaned and returned to service',
        Notes: 'Sample inspection report',
      },
    },
    {
      templateName: 'PPE Allocation Report',
      taskName: '[Sample] PPE Allocation — Safety harness',
      values: {
        'Employee name': 'Jordan Lee',
        'PPE item': 'Safety harness',
        Quantity: 1,
        Size: 'L',
        'Condition at issue': 'New',
        'Employee acknowledgement': 'YES',
        Notes: 'Issued for roof works this week',
      },
    },
    {
      templateName: 'PPE Compliance Report',
      taskName: '[Sample] PPE Compliance — Plant room works',
      values: {
        'Work activity': 'Plant room maintenance',
        'Required PPE': 'Hard hat, safety glasses, gloves, steel-cap boots',
        'PPE worn correctly?': 'YES',
        'Compliance result': 'Compliant',
        'Gaps / observations': 'All workers wearing required PPE',
        'Corrective actions': 'None',
        Notes: 'Sample compliance check',
      },
    },
  ]);
}

export async function seedAssetSampleReports(templates: SampleTemplate[]) {
  if (!allowSampleSeed()) return;
  const rows = await ensureTemplates('ASSET', templates);
  await seedFilledReports('ASSET', rows, templates, [
    {
      templateName: 'Asset Condition Report',
      taskName: '[Sample] Asset Condition — Floor scrubber',
      values: {
        'Asset name': 'Floor Scrubber',
        'Asset tag / ID': 'AST-0001',
        Category: 'Cleaning Equipment',
        'Location on site': 'Plant room',
        'Report type': 'Condition check',
        Condition: 'Good',
        Status: 'Operational',
        'Findings / description': 'Operating normally; brushes worn to about 60%',
        'Recommended actions': 'Replace brushes at next service',
        Notes: 'Sample condition report',
      },
    },
    {
      templateName: 'Asset Maintenance Report',
      taskName: '[Sample] Asset Maintenance — HVAC unit',
      values: {
        'Asset name': 'Air Conditioning Unit',
        'Asset tag / ID': 'AST-0003',
        'Maintenance type': 'Reactive',
        'Work description': 'Replaced capacitor and tested compressor',
        Technician: 'HVAC Tech',
        Result: 'Completed',
        Notes: 'Sample maintenance report',
      },
    },
    {
      templateName: 'Asset Fault Report',
      taskName: '[Sample] Asset Fault — Chainsaw tagged out',
      values: {
        'Asset name': 'Chainsaw',
        'Asset tag / ID': 'AST-0005',
        'Fault severity': 'High',
        'Is the asset still in service?': 'NO',
        'Fault description': 'Chain brake not engaging reliably',
        'Immediate actions taken': 'Tagged out and removed from service',
        'Requested follow-up': 'Repair',
        Notes: 'Sample fault report',
      },
    },
  ]);
}
