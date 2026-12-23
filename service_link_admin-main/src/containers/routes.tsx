import React, { Suspense } from 'react';
import asyncComponent from '@app/lib/helpers/AsyncFunc';
import { Redirect, Route, Switch } from 'react-router-dom';
import Loader from '../components/utility/loader';

function RedirectToActivityUsers() {
	return <Redirect to="/activity-audit-users" />;
}

function RedirectToActivityOverview() {
	return <Redirect to="/activity-audit" />;
}

const routes = [
	{
		path: '',
		component: asyncComponent(() => import('@app/containers/dashboard-page')),
		exact: true,
	},
	{ path: 'dashboard', component: asyncComponent(() => import('@app/containers/dashboard-page')), exact: true, },
	{ path: 'my-profile', component: asyncComponent(() => import('@app/containers/profile/profile2')), },
	{ path: 'customer', component: asyncComponent(() => import('@app/containers/admins')), },
	{ path: 'customers', component: asyncComponent(() => import('@app/containers/admins')), },
	{ path: 'staff', component: asyncComponent(() => import('@app/containers/admins')), },
	{ path: 'admin', component: asyncComponent(() => import('@app/containers/admins')), },
	{ path: 'admins', component: asyncComponent(() => import('@app/containers/admins')), },
	{ path: 'roles', component: asyncComponent(() => import('@app/containers/roles')) },
	{ path: 'companies', component: asyncComponent(() => import('@app/containers/companies')) },
	{ path: 'settings', component: asyncComponent(() => import('@app/containers/settings')) },
	{ path: 'how-to', component: asyncComponent(() => import('@app/containers/help/how-to')) },
	{ path: 'services', component: asyncComponent(() => import('@app/containers/services')) },
	{ path: 'positions', component: asyncComponent(() => import('@app/containers/positions')) },
	{ path: 'groups', component: asyncComponent(() => import('@app/containers/groups')) },
	{ path: 'sites', component: asyncComponent(() => import('@app/containers/job-sites')) },
	{ path: 'user-sites', component: asyncComponent(() => import('@app/containers/job-sites/user-job-site')) },
	{ path: 'user-sites-today', component: asyncComponent(() => import('@app/containers/job-sites/user-job-site-today')) },
	{ path: 'site-detail', component: asyncComponent(() => import('@app/containers/job-sites/detail')) },
	{ path: 'report-templates', component: asyncComponent(() => import('@app/containers/report-templates')) },
	{ path: 'safety-audit-templates', component: asyncComponent(() => import('@app/containers/safety-audit-templates')) },
	{ path: 'user-task-today', component: asyncComponent(() => import('@app/containers/tasks/user-task-today')) },
	{ path: 'task-today', component: asyncComponent(() => import('@app/containers/tasks')) },
	{ path: 'schedule-tasks', component: asyncComponent(() => import('@app/containers/schedule-tasks')) },
	{ path: 'user-schedule-tasks', component: asyncComponent(() => import('@app/containers/schedule-tasks')) },


	{ path: 'staff-attendance', component: asyncComponent(() => import('@app/containers/staff-attendance')) },
	{ path: 'staff-credentials', component: asyncComponent(() => import('@app/containers/staff-credentials')) },
	{ path: 'my-credentials', component: asyncComponent(() => import('@app/containers/my-credentials')) },
	{ path: 'site-check-in', component: asyncComponent(() => import('@app/containers/site-check-in')) },


	{ path: 'my-tasks', component: asyncComponent(() => import('@app/containers/staff-my-tasks')) },
	{ path: 'customer-personnel', component: asyncComponent(() => import('@app/containers/customer-personnel')) },
	{ path: 'admin-personnel', component: asyncComponent(() => import('@app/containers/admin-personnel')) },
	{ path: 'tasks-faults', component: asyncComponent(() => import('@app/containers/tasks-faults')) },
	{ path: 'new-reports', component: asyncComponent(() => import('@app/containers/reports/new-reports')) },
	{ path: 'custom-reports', component: asyncComponent(() => import('@app/containers/reports/new-reports')) },
	{ path: 'safety-audits', component: asyncComponent(() => import('@app/containers/reports/safety-audits')) },
	{ path: 'report-faults', component: asyncComponent(() => import('@app/containers/reports/report-faults')) },
	{ path: 'messages', component: asyncComponent(() => import('@app/containers/messages')) },
	{ path: 'monthly-report', component: asyncComponent(() => import('@app/containers/monthly-report')) },
	{ path: 'field-photos', component: asyncComponent(() => import('@app/containers/field-photos')) },
	{ path: 'team-meeting', component: asyncComponent(() => import('@app/containers/meetings/start')), exact: true },
	{ path: 'meeting-history', component: asyncComponent(() => import('@app/containers/meetings/history')), exact: true },
	{ path: 'meetings/:meetingId', component: asyncComponent(() => import('@app/containers/meetings')), exact: true },
	{ path: 'action-plans', component: asyncComponent(() => import('@app/containers/blank')) },
	{ path: 'incident-report', component: asyncComponent(() => import('@app/containers/reports/incident-report')) },
	{ path: 'my-certificates', component: asyncComponent(() => import('@app/containers/training/my-certificates')), exact: true },
	{ path: 'training', component: asyncComponent(() => import('@app/containers/training')) },
	{ path: 'training-admin/certificates/new', component: asyncComponent(() => import('@app/containers/training/admin-certificates')), exact: true },
	{ path: 'training-admin/certificates/:certificateId', component: asyncComponent(() => import('@app/containers/training/admin-certificates')), exact: true },
	{ path: 'training-admin/certificates', component: asyncComponent(() => import('@app/containers/training/admin-certificates')), exact: true },
	{ path: 'training-admin/staff/:staffId', component: asyncComponent(() => import('@app/containers/training/admin-staff')), exact: true },
	{ path: 'training-admin/staff', component: asyncComponent(() => import('@app/containers/training/admin-staff-list')), exact: true },
	{ path: 'training-admin', component: asyncComponent(() => import('@app/containers/training/admin')), exact: true },
	{ path: 'toolbox-admin', component: asyncComponent(() => import('@app/containers/toolbox/ToolboxPage')), exact: true },
	{ path: 'toolbox', component: asyncComponent(() => import('@app/containers/toolbox/ToolboxPage')), exact: true },
	{ path: 'induction', component: asyncComponent(() => import('@app/containers/training/induction')) },
	{ path: 'asset-register', component: asyncComponent(() => import('@app/containers/assets')) },
	{ path: 'assets', component: asyncComponent(() => import('@app/containers/assets')) },
	{ path: 'ppe-management', component: asyncComponent(() => import('@app/containers/ppe-management')) },
	/** Legacy Management PPE URL → PPE Management */
	{ path: 'manageme-PPE', component: asyncComponent(() => import('@app/containers/ppe-management')) },


	{ path: 'tickets', component: asyncComponent(() => import('@app/containers/tickets')) },
	{ path: 'invoices', component: asyncComponent(() => import('@app/containers/invoices')) },
	{ path: 'consumables', component: asyncComponent(() => import('@app/containers/consumables')) },
	{ path: 'library', component: asyncComponent(() => import('@app/containers/library')) },
	{ path: 'library-storage', component: asyncComponent(() => import('@app/containers/library-storage')) },
	{ path: 'activity-audit', component: asyncComponent(() => import('@app/containers/activity-audit')), exact: true },
	{ path: 'activity-audit-users', component: asyncComponent(() => import('@app/containers/activity-audit/users')), exact: true },
	{ path: 'activity-audit-logins', component: asyncComponent(() => import('@app/containers/activity-audit/logins')), exact: true },
	{ path: 'activity-audit-records', component: asyncComponent(() => import('@app/containers/activity-audit/records')), exact: true },
	{ path: 'activity-audit-sessions', component: RedirectToActivityUsers, exact: true },
	{ path: 'activity-audit-security', component: RedirectToActivityOverview, exact: true },
	{ path: 'activity-audit-settings', component: RedirectToActivityOverview, exact: true },
	/** Mock only — proposed grouped sidebar (does not change live nav). */
	{ path: 'nav-mock', component: asyncComponent(() => import('@app/containers/nav-mock')), exact: true },

];

export default function AppRouter() {
	return (
		<Suspense fallback={<Loader />}>
			<Switch>
				{routes.map((route, idx) => (
					<Route exact={route.exact} key={idx} path={`/${route.path}`}>
						<route.component />
					</Route>

				))}
			</Switch>
		</Suspense>
	);
}
