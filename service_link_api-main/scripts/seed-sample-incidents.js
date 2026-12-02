/**
 * Seed several completed sample Incident Reports (Bayside / Adam Kay).
 * Run: node scripts/seed-sample-incidents.js
 */
const { Client } = require('pg');
const fs = require('fs');
const path = require('path');

const envPath = path.join(__dirname, '../.env.local');
const env = fs.existsSync(envPath)
  ? Object.fromEntries(
      fs
        .readFileSync(envPath, 'utf8')
        .split(/\r?\n/)
        .filter((line) => line && !line.startsWith('#') && line.includes('='))
        .map((line) => {
          const i = line.indexOf('=');
          return [line.slice(0, i), line.slice(i + 1)];
        }),
    )
  : {};

const ADAM_ID = 140;
const SAMPLE_IMAGE =
  'https://service360basket.s3.ap-southeast-2.amazonaws.com/admin-uploads/2026-09-10/1789003792770-hero-1783906000684.webp';

const site = {
  siteId: 219,
  siteName: 'Ador Avenue Reserve',
  siteAddress: 'West Botany St, Rockdale NSW 2216',
  siteLocation: '-33.95388982603879, 151.1470370239184',
  customerId: 139,
  customerName: 'Jessica Bosevska',
  companyName: 'Bayside Council',
  serviceId: 4,
  serviceName: 'Public Amenities Cleaning',
};

const samples = [
  {
    stamp: 'near-miss-wet-floor',
    taskLabel: 'Near miss — wet floor',
    reportDate: '2026-11-12',
    reportTime: '09:15:00',
    values: {
      'Incident type': 'Near miss',
      Severity: 'Medium',
      'Exact location on site': 'Male amenities entry - wet floor near wash basins',
      'What happened (description)':
        'During morning clean, a contractor almost slipped on a wet section of the tiled floor after mopping. No fall occurred. A caution cone was already in place but partially obscured by the open door.',
      'Weather / environmental conditions': 'Indoor amenities; floor recently mopped; good lighting',
      'Was anyone injured or ill?': 'NO',
      'Injured / affected person name': 'N/A - near miss only',
      'Injured / affected person role': 'Contractor',
      'Witnesses (names & contacts)': 'Adam Kay (site cleaner) - present when the near miss occurred',
      'Nature of injury / illness': 'Other / none',
      'Body part(s) affected': 'None',
      'First aid given?': 'NO',
      'Treatment / first aid details': 'Not required',
      'Medical / hospital treatment required?': 'NO',
      'Worker ceased work / time lost?': 'NO',
      'Property or equipment damaged?': 'NO',
      'Environmental impact?': 'NO',
      'Immediate actions taken to make safe':
        'Repositioned wet-floor sign in doorway line of sight; wiped excess water at threshold; advised contractor of the hazard.',
      'Supervisor / manager notified?': 'YES',
      'Who was notified and when': 'Site supervisor notified by phone at approx. 09:20 on 12 Nov 2026',
      'Emergency services contacted?': 'NO',
      'Regulator / insurer notification required?': 'NO',
      'Likely cause / contributing factors':
        'Wet floor after mopping; warning sign partially hidden by door swing; contractor entered quickly without checking floor condition.',
      'Was a risk assessment / SWMS in place?': 'YES',
      'Corrective / preventive actions required':
        '1) Place two wet-floor signs (entry + basin area). 2) Brief cleaners on door-swing sign placement. 3) Review mopping sequence for peak entry times.',
      'Further investigation required?': 'NO',
      'Investigation / follow-up notes': 'Toolbox talk on wet-floor controls scheduled for next site meeting.',
      'Additional comments': 'Sample near-miss incident for demonstration',
    },
  },
  {
    stamp: 'injury-cut-hand',
    taskLabel: 'Injury — cut hand',
    reportDate: '2026-11-18',
    reportTime: '14:40:00',
    values: {
      'Incident type': 'Injury / illness',
      Severity: 'Low',
      'Exact location on site': 'Cleaners store room - shelving unit',
      'What happened (description)':
        'While restocking consumables, staff member cut the left palm on a sharp edge of a damaged metal shelf. Bleeding was controlled with first aid. Work continued after treatment.',
      'Weather / environmental conditions': 'Indoor store room; dry; adequate light',
      'Was anyone injured or ill?': 'YES',
      'Injured / affected person name': 'Sam Rivera',
      'Injured / affected person role': 'Staff',
      'Contact phone / email': 'sam.rivera@example.com',
      'Witnesses (names & contacts)': 'Adam Kay - assisted with first aid',
      'Nature of injury / illness': 'Cut / laceration',
      'Body part(s) affected': 'Left palm',
      'First aid given?': 'YES',
      'First aider name': 'Adam Kay',
      'Treatment / first aid details': 'Cleaned wound, applied sterile dressing and glove cover',
      'Medical / hospital treatment required?': 'NO',
      'Worker ceased work / time lost?': 'NO',
      'Property or equipment damaged?': 'YES',
      'Damage description': 'Metal shelf edge bent / sharp - tagged for repair',
      'Environmental impact?': 'NO',
      'Immediate actions taken to make safe':
        'Isolated shelf bay, applied first aid, tagged damaged shelf out of use, notified supervisor.',
      'Supervisor / manager notified?': 'YES',
      'Who was notified and when': 'Supervisor called at 14:45 on 18 Nov 2026',
      'Emergency services contacted?': 'NO',
      'Regulator / insurer notification required?': 'NO',
      'Likely cause / contributing factors':
        'Damaged shelf edge; gloves not worn while restocking; rushed restock before afternoon shift.',
      'Was a risk assessment / SWMS in place?': 'YES',
      'Corrective / preventive actions required':
        '1) Repair or replace shelf. 2) Require cut-resistant gloves for store room restock. 3) Add shelf inspection to weekly checklist.',
      'Further investigation required?': 'NO',
      'Investigation / follow-up notes': 'Shelf repair booked with facilities.',
      'Additional comments': 'Sample injury incident for demonstration',
    },
  },
  {
    stamp: 'property-damage-door',
    taskLabel: 'Property damage — door',
    reportDate: '2026-11-25',
    reportTime: '07:55:00',
    values: {
      'Incident type': 'Property damage',
      Severity: 'Medium',
      'Exact location on site': 'Amenities block external entry door',
      'What happened (description)':
        'On arrival, the external entry door was found jammed open with a cracked glass vision panel. No persons were injured. Area was cordoned and facilities notified.',
      'Weather / environmental conditions': 'Outdoor overnight; light rain; windy',
      'Was anyone injured or ill?': 'NO',
      'Injured / affected person name': '',
      'Injured / affected person role': 'Other',
      'Witnesses (names & contacts)': 'None present at discovery',
      'Nature of injury / illness': 'Other / none',
      'Body part(s) affected': 'None',
      'First aid given?': 'NO',
      'Treatment / first aid details': 'N/A',
      'Medical / hospital treatment required?': 'NO',
      'Worker ceased work / time lost?': 'NO',
      'Property or equipment damaged?': 'YES',
      'Damage description': 'Cracked glass vision panel and bent latch plate on external entry door',
      'Environmental impact?': 'NO',
      'Immediate actions taken to make safe':
        'Cordoned door area, locked alternate access where possible, notified council facilities desk.',
      'Supervisor / manager notified?': 'YES',
      'Who was notified and when': 'Facilities and supervisor emailed/called at 08:05 on 25 Nov 2026',
      'Emergency services contacted?': 'NO',
      'Regulator / insurer notification required?': 'NO',
      'Likely cause / contributing factors':
        'Possible forced entry overnight or wind slam on weakened latch; prior wear on closer.',
      'Was a risk assessment / SWMS in place?': 'YES',
      'Corrective / preventive actions required':
        '1) Glazier to replace vision panel. 2) Repair latch/closer. 3) Temporary signage until repaired.',
      'Further investigation required?': 'YES',
      'Investigation / follow-up notes': 'Review CCTV with customer if available.',
      'Additional comments': 'Sample property-damage incident for demonstration',
    },
  },
];

async function main() {
  const client = new Client({
    host: env.DATABASE_HOST || process.env.DATABASE_HOST || 'localhost',
    port: +(env.DATABASE_PORT || process.env.DATABASE_PORT || 5432),
    user: env.DATABASE_USERNAME || process.env.DATABASE_USERNAME || 'postgres',
    password: env.DATABASE_PASSWORD || process.env.DATABASE_PASSWORD || '123456',
    database: env.DATABASE_DB_NAME || process.env.DATABASE_DB_NAME || 'service360',
  });
  await client.connect();

  const adam = await client.query(`SELECT id, full_name FROM users WHERE id = $1`, [ADAM_ID]);
  if (!adam.rows.length) throw new Error('Adam (user 140) not found');
  const adamName = adam.rows[0].full_name || 'Adam Kay';

  const tpl = await client.query(
    `SELECT id FROM report_templates
     WHERE UPPER(TRIM(COALESCE(category,''))) = 'INCIDENT'
     ORDER BY id
     LIMIT 1`,
  );
  if (!tpl.rows.length) throw new Error('No INCIDENT report template found — seed the template first');
  const templateId = +tpl.rows[0].id;

  const tplFields = await client.query(
    `SELECT name, type, "order" FROM report_template_items
     WHERE report_template_id = $1 ORDER BY "order"`,
    [templateId],
  );

  for (const sample of samples) {
    const marker = `Incident Report - sample (${sample.stamp})`;
    const existing = await client.query(
      `SELECT id FROM user_tasks
       WHERE type = 'CUSTOM'
         AND report_template_id = $1
         AND status = 1
         AND task_name ILIKE $2
       LIMIT 1`,
      [templateId, `${marker}%`],
    );
    if (existing.rows.length) {
      console.log('skip existing', existing.rows[0].id, sample.stamp);
      continue;
    }

    const reportDate = sample.reportDate;
    const reportTime = sample.reportTime;
    const reportDateTime = `${reportDate} ${reportTime}`;
    const taskName = `${marker} - ${sample.taskLabel}`;
    const now = new Date(`${reportDate}T${reportTime}+11:00`);

    const byName = new Map(
      Object.entries(sample.values).map(([name, value]) => [name.trim().toLowerCase(), value]),
    );
    byName.set('report date & time', reportDateTime);
    byName.set('report date', reportDate);
    byName.set('report time', reportTime);
    byName.set('date & time of incident', reportDateTime);
    byName.set('date of incident', reportDate);
    byName.set('time of incident', reportTime);
    byName.set('site', site.siteName);
    byName.set('site address', site.siteAddress);
    byName.set('reported by', adamName);
    byName.set('gps location (if captured)', site.siteLocation);
    byName.set('reporter signature', adamName);
    byName.set('sign-off date', reportDate);
    byName.set('incident photos / evidence', JSON.stringify([SAMPLE_IMAGE]));

    const itemsToInsert = tplFields.rows.map((tf) => {
      const key = String(tf.name).trim().toLowerCase();
      let value = byName.get(key) ?? '';
      const type = String(tf.type || '').toUpperCase();
      if ((!value || value === '') && (type === '[REPORT_DATETIME]' || type === 'DATETIME')) {
        value = reportDateTime;
      }
      if ((!value || value === '') && type === '[REPORT_DATE]') value = reportDate;
      if ((!value || value === '') && type === '[REPORT_TIME]') value = reportTime;
      if ((!value || value === '') && type === '[SITE_NAME]') value = site.siteName;
      if ((!value || value === '') && type === '[SITE_ADDRESS]') value = site.siteAddress;
      if ((!value || value === '') && type === '[REPORT_BY]') value = adamName;
      if ((!value || value === '') && type === 'GPS') value = site.siteLocation;
      if ((!value || value === '') && type === 'SIGNATURE') value = adamName;
      if ((!value || value === '') && type.includes('IMAGE')) {
        value = JSON.stringify([SAMPLE_IMAGE]);
      }
      return { name: tf.name, type: tf.type, order: tf.order, value };
    });

    await client.query('BEGIN');
    try {
      const maxTask = await client.query(`SELECT COALESCE(MAX(id), 0)::bigint AS max FROM user_tasks`);
      const taskId = Number(maxTask.rows[0].max) + 1;
      await client.query(
        `INSERT INTO user_tasks (
          id, created_at, updated_at, status, staff_id, task_shift_id, task_id, task_name,
          site_id, site_name, site_address, site_location,
          customer_id, customer_name, company_name,
          service_id, service_name,
          report_template_id, description, start_time, end_time,
          notifies_staff, type, created_by, updated_by,
          check_in, check_out, images, pdf_file, cleared_at
        ) VALUES (
          $1, $2, $2, 1, $3, 0, 0, $4,
          $5, $6, $7, $8,
          $9, $10, $11,
          $12, $13,
          $14, $15, $2, $2,
          1, 'CUSTOM', $3, $3,
          $2, $2, NULL, NULL, NULL
        )`,
        [
          taskId,
          now,
          ADAM_ID,
          taskName,
          site.siteId,
          site.siteName,
          site.siteAddress,
          site.siteLocation,
          site.customerId,
          site.customerName,
          site.companyName,
          site.serviceId,
          site.serviceName,
          templateId,
          `Sample incident: ${sample.taskLabel}`,
        ],
      );

      const maxRep = await client.query(
        `SELECT COALESCE(MAX(id), 0)::bigint AS max FROM user_task_reports`,
      );
      let nextRepId = Number(maxRep.rows[0].max) + 1;
      for (const item of itemsToInsert) {
        await client.query(
          `INSERT INTO user_task_reports (id, created_at, user_task_id, name, type, value, "order")
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [nextRepId++, now, taskId, item.name, item.type, item.value ?? '', item.order],
        );
      }
      await client.query('COMMIT');
      console.log('created', taskId, sample.stamp, itemsToInsert.length, 'fields');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    }
  }

  await client.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
