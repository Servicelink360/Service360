import React from 'react';
import { Link } from 'react-router-dom';
import { DownOutlined } from '@ant-design/icons';
import IntlMessages from '@app/components/utility/intlMessages';
import { SidebarIcon, stripTrailingSlash } from './SidebarMenu';
import type { option } from './options';
import './grouped-sidebar-nav.css';

type Props = {
  options: option[];
  url: string;
  pathLeaf: string;
  openKeys: string[];
  onOpenChange: (keys: string[]) => void;
  onNavigate?: () => void;
  /** Optional unread badge for Messages (existing app can pass real count). */
  messagesBadge?: number;
};

const ICON_BY_KEY: Record<string, string> = {
  dashboard: 'svg-dashboard',
  messages: 'icon-messages',
  tickets: 'icon-tickets',
  'field-photos': 'icon-camera',
  'task-today': 'icon-tasks',
  'my-tasks': 'icon-my-tasks',
  'site-check-in': 'icon-checkin',
  'user-sites': 'icon-site',
  'team-meeting': 'icon-meeting',
  'meeting-history': 'icon-history',
  invoices: 'icon-invoice',
  consumables: 'icon-consumables',
  library: 'icon-library',
  services: 'icon-service',
  companies: 'icon-companies',
  staff: 'icon-staff',
  'admin-personnel': 'icon-admin',
  'customer-personnel': 'icon-staff',
  customers: 'icon-contact',
  sites: 'icon-site',
  'new-reports': 'icon-report-new',
  'safety-audits': 'icon-report-safety',
  'report-faults': 'icon-report-fault',
  'monthly-report': 'icon-report-monthly',
  'incident-report': 'icon-report-incident',
  'report-templates-menu': 'icon-report-templates',
  'report-templates': 'icon-report-template',
  'safety-audit-templates': 'icon-report-safety-template',
  'staff-attendance': 'icon-staff',
  training: 'icon-training',
  'training-menu': 'icon-training',
  'training-admin': 'icon-training',
  toolbox: 'icon-toolbox',
  'toolbox-admin': 'icon-toolbox',
  induction: 'icon-ppe',
  'staff-credentials': 'icon-staff',
  'my-credentials': 'icon-staff',
  asset: 'icon-asset',
  'asset-register': 'icon-asset',
  'manageme-PPE': 'icon-ppe',
  'ppe-management': 'icon-ppe',
  'users-roles': 'icon-admin',
  admins: 'icon-admin',
  roles: 'icon-master',
  settings: 'icon-system',
  'admin-settings': 'icon-system',
  'library-storage': 'icon-system',
  'activity-audit': 'icon-system',
  'activity-audit-users': 'icon-system',
  'activity-audit-logins': 'icon-system',
  'activity-audit-records': 'icon-system',
  'how-to': 'icon-help',
  'nav-communication': 'icon-messages',
  'nav-operations': 'icon-tasks',
  'nav-finance-procurement': 'icon-invoice',
  'nav-directory': 'icon-users',
  'nav-reports': 'icon-reports',
  'nav-staff': 'icon-staff',
  'nav-assets': 'icon-asset',
  'nav-admin': 'icon-system',
  'nav-help': 'icon-help',
  'nav-training': 'icon-training',
  'nav-procurement': 'icon-invoice',
  'nav-messages': 'icon-messages',
  'nav-camera': 'icon-camera',
  'nav-field': 'icon-tasks',
  'nav-meeting': 'icon-meeting',
};

function iconNameFor(item: option): string {
  return ICON_BY_KEY[String(item.key)] || item.leftIcon || 'svg-dashboard';
}

/** Parents that are also real pages (click opens route; caret expands children). */
const NAVIGABLE_PARENTS = new Set(['team-meeting']);

function itemMatches(itemKey: string, pathLeaf: string, hasChildren: boolean): boolean {
  const key = String(itemKey);
  const leaf = String(pathLeaf || '');
  if (key === leaf) return true;
  if (key === 'activity-audit' && (leaf.split('?')[0] === 'activity-audit' || leaf.split('?')[0].startsWith('activity-audit-'))) return true;
  const itemPath = key.split('?')[0];
  const leafPath = leaf.split('?')[0];
  if (itemPath !== leafPath) return false;
  if (key.includes('?')) return key === leaf;
  if (leaf.includes('?')) return false;
  return !hasChildren;
}

function childMatchesPath(item: option, pathLeaf: string): boolean {
  if (!item.children?.length) return false;
  return item.children.some((child) => {
    const childKey = String(child.key);
    if (itemMatches(childKey, pathLeaf, Boolean(child.children?.length))) return true;
    return childMatchesPath(child, pathLeaf);
  });
}

const NavItem: React.FC<{
  item: option;
  base: string;
  pathLeaf: string;
  openKeys: string[];
  onToggle: (key: string) => void;
  onNavigate?: () => void;
  nested?: boolean;
  messagesBadge?: number;
}> = ({ item, base, pathLeaf, openKeys, onToggle, onNavigate, nested, messagesBadge }) => {
  const key = String(item.key);
  const hasChildren = Boolean(item.children?.length);
  const expanded = openKeys.includes(key) || childMatchesPath(item, pathLeaf);
  const selected = itemMatches(key, pathLeaf, hasChildren);
  const iconName = iconNameFor(item);
  const panelId = `sl-sub-${key.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  const badge =
    key === 'messages' && messagesBadge && messagesBadge > 0 ? messagesBadge : 0;
  const parentIsRoute = NAVIGABLE_PARENTS.has(key);

  if (hasChildren) {
    return (
      <>
        {parentIsRoute ? (
          <div className={`sl-item sl-item-split${nested ? ' nested' : ''}${selected ? ' selected' : ''}`}>
            <Link
              to={`${base}/${key}`}
              className="sl-item-main"
              onClick={onNavigate}
              aria-current={selected ? 'page' : undefined}
            >
              <span className="sl-icon" aria-hidden>
                <SidebarIcon name={iconName} />
              </span>
              <span className="sl-item-name">
                <IntlMessages id={item.label} />
              </span>
            </Link>
            <button
              type="button"
              className="sl-item-expand"
              onClick={() => onToggle(key)}
              aria-expanded={expanded}
              aria-controls={panelId}
              aria-label="Show subpages"
            >
              <DownOutlined className={`sl-item-caret${expanded ? ' open' : ''}`} aria-hidden />
            </button>
          </div>
        ) : (
          <button
            type="button"
            className={`sl-item${nested ? ' nested' : ''}${selected ? ' selected' : ''}`}
            onClick={() => onToggle(key)}
            aria-expanded={expanded}
            aria-controls={panelId}
          >
            <span className="sl-icon" aria-hidden>
              <SidebarIcon name={iconName} />
            </span>
            <span className="sl-item-name">
              <IntlMessages id={item.label} />
            </span>
            <DownOutlined className={`sl-item-caret${expanded ? ' open' : ''}`} aria-hidden />
          </button>
        )}
        <div id={panelId} className="sl-subitems" hidden={!expanded}>
          {expanded
            ? item.children!.map((child: option) => (
                <NavItem
                  key={String(child.key)}
                  item={child}
                  base={base}
                  pathLeaf={pathLeaf}
                  openKeys={openKeys}
                  onToggle={onToggle}
                  onNavigate={onNavigate}
                  nested
                  messagesBadge={messagesBadge}
                />
              ))
            : null}
        </div>
      </>
    );
  }

  return (
    <Link
      to={`${base}/${key}`}
      className={`sl-item${nested ? ' nested' : ''}${selected ? ' selected' : ''}`}
      onClick={onNavigate}
      aria-current={selected ? 'page' : undefined}
    >
      <span className="sl-icon" aria-hidden>
        <SidebarIcon name={iconName} />
      </span>
      <span className="sl-item-name">
        <IntlMessages id={item.label} />
      </span>
      {badge > 0 ? (
        <span className="sl-count" aria-label={`${badge} unread`}>
          {badge > 99 ? '99+' : badge}
        </span>
      ) : null}
    </Link>
  );
};

export default function GroupedSidebarNav({
  options: menuOptions,
  url,
  pathLeaf,
  openKeys,
  onOpenChange,
  onNavigate,
  messagesBadge,
}: Props) {
  const base = stripTrailingSlash(url);
  /** All groups collapsed by default. */
  const [expandedSections, setExpandedSections] = React.useState<Record<string, boolean>>({});

  const toggleKey = (key: string) => {
    if (openKeys.includes(key)) {
      onOpenChange(openKeys.filter((k) => k !== key));
    } else {
      onOpenChange([...openKeys, key]);
    }
  };

  let lastSection: string | undefined;

  return (
    <div className="sl-nav">
      <nav aria-label="Main">
        {menuOptions.map((group) => {
          const isGroup = Boolean(group.groupColor && group.children?.length);

          // Skip standalone Dashboard chip — logo already goes to /dashboard.
          if (!isGroup) {
            const key = String(group.key);
            if (key === 'dashboard') return null;
            return (
              <NavItem
                key={key}
                item={group}
                base={base}
                pathLeaf={pathLeaf}
                openKeys={openKeys}
                onToggle={toggleKey}
                onNavigate={onNavigate}
                messagesBadge={messagesBadge}
              />
            );
          }

          const sectionKey = String(group.key);
          const isOpen = Boolean(expandedSections[sectionKey]);
          const panelId = `sl-panel-${sectionKey}`;
          const section = group.section;
          const showSectionLabel = Boolean(section && section !== lastSection);
          if (section) lastSection = section;

          return (
            <React.Fragment key={sectionKey}>
              {showSectionLabel ? (
                <div className="sl-label" aria-hidden>
                  <IntlMessages
                    id={section === 'system' ? 'sidebar.navSystem' : 'sidebar.navWorkspace'}
                  />
                </div>
              ) : null}
              <div
                className={`sl-section${isOpen ? ' is-open' : ''}`}
                style={{ ['--g' as string]: group.groupColor }}
              >
                <button
                  type="button"
                  className="sl-heading"
                  onClick={() =>
                    setExpandedSections((prev) => ({
                      ...prev,
                      [sectionKey]: !prev[sectionKey],
                    }))
                  }
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                >
                  <span
                    className="sl-indicator"
                    style={{ background: group.groupColor }}
                    aria-hidden
                  />
                  <span className="sl-heading-ico" style={{ color: group.groupColor }} aria-hidden>
                    <SidebarIcon name={iconNameFor(group)} />
                  </span>
                  <span className="sl-heading-label">
                    <IntlMessages id={group.label} />
                  </span>
                  <DownOutlined className={isOpen ? 'is-open' : ''} aria-hidden />
                </button>

                <div className="sl-panel" id={panelId}>
                  <div className="sl-panel-inner">
                    <div className="sl-items" role="region" aria-label={group.label}>
                      {group.children!.map((item: option) => (
                        <NavItem
                          key={String(item.key)}
                          item={item}
                          base={base}
                          pathLeaf={pathLeaf}
                          openKeys={openKeys}
                          onToggle={toggleKey}
                          onNavigate={onNavigate}
                          messagesBadge={messagesBadge}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </React.Fragment>
          );
        })}
      </nav>
      <footer className="sl-powered">Powered by Service360</footer>
    </div>
  );
}
