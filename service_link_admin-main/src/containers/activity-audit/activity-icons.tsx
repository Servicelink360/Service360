import {
  CalendarClock,
  CheckCircle2,
  FileText,
  FolderPlus,
  LogIn,
  LogOut,
  Pencil,
  RotateCcw,
  Settings,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import React from 'react';

export function activityIconFor(row: any) {
  const action = String(row?.action || '').toLowerCase();
  const summary = String(row?.summary || '');
  const moduleName = String(row?.module || '');
  const denied = row?.result === 'denied' || row?.result === 'error' || /denied|fail/i.test(summary);
  if (denied) return { icon: <ShieldAlert size={16} />, tone: 'alert' };
  if (action === 'login' || /^signed in$/i.test(summary)) return { icon: <LogIn size={16} />, tone: 'login' };
  if (action === 'logout' || /^signed out$/i.test(summary)) return { icon: <LogOut size={16} />, tone: 'login' };
  if (action === 'restore') return { icon: <RotateCcw size={16} />, tone: 'ok' };
  if (action === 'delete' || action === 'permanent_delete') return { icon: <Trash2 size={16} />, tone: 'alert' };
  if (action === 'settings_change' || moduleName === 'Settings') return { icon: <Settings size={16} />, tone: 'ok' };
  if (/completed a task/i.test(summary) || action === 'complete') return { icon: <CheckCircle2 size={16} />, tone: 'ok' };
  if (moduleName === 'Library' && (action === 'create' || action === 'folder_create' || /created a library (item|folder)|folder/i.test(summary))) {
    return { icon: <FolderPlus size={16} />, tone: 'folder' };
  }
  if (moduleName === 'Library' || action === 'file_upload' || action === 'upload') return { icon: <Upload size={16} />, tone: 'ok' };
  if (moduleName === 'Reports') return { icon: <FileText size={16} />, tone: 'report' };
  if (moduleName === 'Tasks') return { icon: <CalendarClock size={16} />, tone: 'task' };
  if (action === 'update' || action === 'create') return { icon: <Pencil size={16} />, tone: 'ok' };
  return { icon: <FileText size={16} />, tone: 'ok' };
}

export function moduleLabel(moduleName?: string | null) {
  if (moduleName === 'Tasks') return 'Tasks & Scheduling';
  if (moduleName === 'Authentication') return 'Sign-in';
  return moduleName || 'Application';
}
